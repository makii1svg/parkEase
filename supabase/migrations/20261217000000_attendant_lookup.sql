begin;

drop function if exists public.lookup_attendant_parking(text);
drop function if exists public.get_attendant_today_payments();
drop function if exists public.search_attendant_today_by_plate(text);
drop function if exists public.confirm_reservation_entry(text, boolean);

create function public.lookup_attendant_parking(p_lookup text)
returns table (
  code_to_use text,
  vehicle_code text,
  reservation_code text,
  reservation_status text,
  plate text,
  vehicle_type text,
  customer_name text,
  slot_code text,
  slot_type text,
  location_name text,
  reserved_at timestamptz,
  start_at timestamptz,
  end_at timestamptz,
  entry_at timestamptz,
  exit_at timestamptz,
  hourly_rate_php numeric,
  fee_php numeric,
  fee_due_php numeric,
  seconds_parked bigint
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_input text := upper(btrim(coalesce(p_lookup, '')));
  v_vehicle_id uuid;
  v_vehicle_code text;
  v_reservation_id uuid;
  v_reservation_code text;
  v_reservation_status text;
  v_plate text;
  v_vehicle_type text;
  v_customer_name text;
  v_slot_code text;
  v_slot_type text;
  v_location_name text;
  v_reserved_at timestamptz;
  v_start_at timestamptz;
  v_end_at timestamptz;
  v_entry_at timestamptz;
  v_exit_at timestamptz;
  v_hourly_rate_php numeric;
  v_fee_php numeric;
  v_now timestamptz;
begin
  if auth.uid() is null
    or public.current_profile_role() is distinct from 'attendant' then
    raise exception 'Only attendant accounts can look up parking records';
  end if;

  if v_input = '' then
    raise exception 'Enter a QR code or plate number';
  end if;

  if v_input ~ '^PW-[A-F0-9]{24}$' then
    select reservation.id, reservation.vehicle_id
    into v_reservation_id, v_vehicle_id
    from public.reservations as reservation
    where reservation.reservation_code = v_input;

    if not found then
      raise exception 'Parking record not found';
    end if;

    v_reservation_code := v_input;
  else
    select vehicle.id, vehicle.qr_payload, vehicle.plate, vehicle.vehicle_type
    into v_vehicle_id, v_vehicle_code, v_plate, v_vehicle_type
    from public.vehicles as vehicle
    where vehicle.deleted_at is null
      and (
        (v_input ~ '^PWV-[A-F0-9]{32}$' and vehicle.qr_payload = v_input)
        or (
          v_input !~ '^PWV-[A-F0-9]{32}$'
          and upper(regexp_replace(vehicle.plate, '[[:space:]]', '', 'g'))
            = upper(regexp_replace(v_input, '[[:space:]]', '', 'g'))
        )
      )
    limit 1;

    if not found then
      raise exception 'Vehicle not found';
    end if;

    select reservation.id, reservation.reservation_code
    into v_reservation_id, v_reservation_code
    from public.reservations as reservation
    where reservation.vehicle_id = v_vehicle_id
    order by
      (reservation.status in ('reserved', 'occupied', 'awaiting_payment')) desc,
      reservation.reserved_at desc
    limit 1;
  end if;

  if v_vehicle_id is not null then
    select
      vehicle.qr_payload,
      vehicle.plate,
      vehicle.vehicle_type,
      profile.full_name
    into
      v_vehicle_code,
      v_plate,
      v_vehicle_type,
      v_customer_name
    from public.vehicles as vehicle
    join public.profiles as profile on profile.user_id = vehicle.owner_id
    where vehicle.id = v_vehicle_id;
  elsif v_reservation_id is not null then
    select profile.full_name
    into v_customer_name
    from public.reservations as reservation
    join public.profiles as profile on profile.user_id = reservation.customer_id
    where reservation.id = v_reservation_id;
  end if;

  if v_reservation_id is not null then
    select
      reservation.reservation_code,
      reservation.status,
      reservation.reserved_at,
      reservation.start_at,
      reservation.end_at,
      reservation.entry_at,
      reservation.exit_at,
      reservation.hourly_rate_php,
      reservation.fee_php,
      slot.code,
      slot.slot_type,
      location.name
    into
      v_reservation_code,
      v_reservation_status,
      v_reserved_at,
      v_start_at,
      v_end_at,
      v_entry_at,
      v_exit_at,
      v_hourly_rate_php,
      v_fee_php,
      v_slot_code,
      v_slot_type,
      v_location_name
    from public.reservations as reservation
    join public.slots as slot on slot.id = reservation.slot_id
    join public.locations as location on location.id = slot.location_id
    where reservation.id = v_reservation_id;
  end if;

  v_now := clock_timestamp();

  return query
  select
    coalesce(v_reservation_code, v_vehicle_code),
    v_vehicle_code,
    v_reservation_code,
    v_reservation_status,
    v_plate,
    v_vehicle_type,
    v_customer_name,
    v_slot_code,
    v_slot_type,
    v_location_name,
    v_reserved_at,
    v_start_at,
    v_end_at,
    v_entry_at,
    v_exit_at,
    v_hourly_rate_php,
    v_fee_php,
    case
      when v_reservation_status = 'occupied' and v_entry_at is not null then
        greatest(
          1::numeric,
          ceil(
            greatest(
              0::numeric,
              extract(epoch from (v_now - v_entry_at))
            ) / 3600
          )
        ) * v_hourly_rate_php
      else v_fee_php
    end,
    case
      when v_entry_at is not null then
        greatest(
          0::numeric,
          floor(extract(epoch from (v_now - v_entry_at)))
        )::bigint
      else null
    end;
end;
$$;

create function public.get_attendant_today_payments()
returns table (
  payment_id uuid,
  plate text,
  location_name text,
  slot_code text,
  amount_php numeric,
  method text,
  paid_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_attendant_id uuid := auth.uid();
  v_today date := (clock_timestamp() at time zone 'Asia/Manila')::date;
begin
  if v_attendant_id is null
    or public.current_profile_role() is distinct from 'attendant' then
    raise exception 'Only attendant accounts can view daily payments';
  end if;

  return query
  select
    payment.id,
    vehicle.plate,
    location.name,
    slot.code,
    payment.amount_php,
    payment.method,
    payment.paid_at
  from public.payments as payment
  join public.reservations as reservation
    on reservation.id = payment.reservation_id
  join public.slots as slot on slot.id = reservation.slot_id
  join public.locations as location on location.id = slot.location_id
  left join public.vehicles as vehicle on vehicle.id = reservation.vehicle_id
  where payment.voided_at is null
    and payment.paid_at >= (v_today::timestamp at time zone 'Asia/Manila')
    and payment.paid_at < ((v_today + 1)::timestamp at time zone 'Asia/Manila')
  order by payment.paid_at desc
  limit 50;
end;
$$;

create function public.search_attendant_today_by_plate(p_plate text)
returns table (
  reservation_code text,
  reservation_status text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_attendant_id uuid := auth.uid();
  v_plate text := upper(btrim(coalesce(p_plate, '')));
  v_today date := (clock_timestamp() at time zone 'Asia/Manila')::date;
begin
  if v_attendant_id is null
    or public.current_profile_role() is distinct from 'attendant' then
    raise exception 'Only attendant accounts can search parking records';
  end if;

  if v_plate = '' then
    raise exception 'Enter a plate number';
  end if;

  return query
  select reservation.reservation_code, reservation.status
  from public.vehicles as vehicle
  join public.reservations as reservation
    on reservation.vehicle_id = vehicle.id
  where upper(regexp_replace(vehicle.plate, '[[:space:]]', '', 'g'))
      = upper(regexp_replace(v_plate, '[[:space:]]', '', 'g'))
    and (
      (
        coalesce(reservation.start_at, reservation.reserved_at)
          at time zone 'Asia/Manila'
      )::date = v_today
      or (
        reservation.end_at is not null
        and (reservation.end_at at time zone 'Asia/Manila')::date = v_today
      )
      or (
        reservation.entry_at is not null
        and (reservation.entry_at at time zone 'Asia/Manila')::date = v_today
      )
      or (
        reservation.exit_at is not null
        and (reservation.exit_at at time zone 'Asia/Manila')::date = v_today
      )
      or (
        reservation.cancelled_at is not null
        and (reservation.cancelled_at at time zone 'Asia/Manila')::date = v_today
      )
      or (
        reservation.status = 'expired'
        and (reservation.updated_at at time zone 'Asia/Manila')::date = v_today
      )
    )
  order by coalesce(
    reservation.entry_at,
    reservation.start_at,
    reservation.reserved_at
  ) desc
  limit 20;
end;
$$;

create or replace function public.confirm_reservation_entry(
  p_reservation_code text,
  p_pwd_verified boolean
)
returns table (
  created_id uuid,
  created_code text,
  created_entry_at timestamptz,
  created_location_name text,
  created_slot_code text,
  created_expired boolean
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_attendant_id uuid := auth.uid();
  v_input_code text := upper(btrim(p_reservation_code));
  v_reservation_id uuid;
  v_vehicle_id uuid;
  v_vehicle_owner_id uuid;
  v_reservation_status text;
  v_entry_token_used_at timestamptz;
  v_entry_at timestamptz;
  v_entry_opens_at timestamptz;
  v_location_name text;
  v_slot_code text;
  v_slot_type text;
  v_start_at timestamptz;
  v_early_arrival_minutes integer;
begin
  if v_attendant_id is null
    or public.current_profile_role() is distinct from 'attendant' then
    raise exception 'Only attendant accounts can confirm entry';
  end if;

  if v_input_code is null
    or (
      v_input_code !~ '^PW-[A-F0-9]{24}$'
      and v_input_code !~ '^PWV-[A-F0-9]{32}$'
    ) then
    raise exception 'ENTRY_UNKNOWN_CODE';
  end if;

  perform public.expire_unentered_reservations();

  if v_input_code ~ '^PW-[A-F0-9]{24}$' then
    select
      reservation.id,
      reservation.reservation_code,
      reservation.status,
      reservation.entry_token_used_at,
      reservation.start_at,
      location.name,
      slot.code,
      slot.slot_type
    into
      v_reservation_id,
      v_input_code,
      v_reservation_status,
      v_entry_token_used_at,
      v_start_at,
      v_location_name,
      v_slot_code,
      v_slot_type
    from public.reservations as reservation
    join public.slots as slot on slot.id = reservation.slot_id
    join public.locations as location on location.id = slot.location_id
    where reservation.reservation_code = v_input_code
    for update of reservation;
  else
    select vehicle.id, vehicle.owner_id
    into v_vehicle_id, v_vehicle_owner_id
    from public.vehicles as vehicle
    where vehicle.qr_payload = v_input_code
      and vehicle.deleted_at is null;

    if not found then
      raise exception 'ENTRY_UNKNOWN_CODE';
    end if;

    select
      reservation.id,
      reservation.reservation_code,
      reservation.status,
      reservation.entry_token_used_at,
      reservation.start_at,
      location.name,
      slot.code,
      slot.slot_type
    into
      v_reservation_id,
      v_input_code,
      v_reservation_status,
      v_entry_token_used_at,
      v_start_at,
      v_location_name,
      v_slot_code,
      v_slot_type
    from public.reservations as reservation
    join public.slots as slot on slot.id = reservation.slot_id
    join public.locations as location on location.id = slot.location_id
    where reservation.vehicle_id = v_vehicle_id
    order by
      (reservation.status in ('reserved', 'occupied', 'awaiting_payment')) desc,
      reservation.reserved_at desc
    limit 1
    for update of reservation;

    if not found then
      if exists (
        select 1
        from public.reservations as reservation
        where reservation.customer_id = v_vehicle_owner_id
          and reservation.status = 'reserved'
          and reservation.vehicle_id is distinct from v_vehicle_id
      ) then
        raise exception 'ENTRY_VEHICLE_MISMATCH';
      end if;
      raise exception 'ENTRY_UNKNOWN_CODE';
    end if;
  end if;

  if not found then
    raise exception 'ENTRY_UNKNOWN_CODE';
  end if;

  if v_reservation_status = 'expired' then
    return query
    select
      v_reservation_id,
      v_input_code,
      null::timestamptz,
      v_location_name,
      v_slot_code,
      true;
    return;
  end if;

  if v_reservation_status = 'cancelled' then
    raise exception 'ENTRY_CANCELLED';
  end if;

  if v_reservation_status in ('occupied', 'awaiting_payment', 'completed')
    or v_entry_token_used_at is not null then
    raise exception 'ENTRY_ALREADY_CHECKED_IN';
  end if;

  if v_reservation_status <> 'reserved' then
    raise exception 'ENTRY_UNKNOWN_CODE';
  end if;

  if v_slot_type = 'pwd'
    and coalesce(p_pwd_verified, false) = false then
    raise exception 'PWD eligibility must be verified before entry';
  end if;

  select settings.early_arrival_allowance_minutes
  into v_early_arrival_minutes
  from public.parking_settings as settings
  where settings.id = true;

  if v_start_at is not null then
    v_entry_opens_at := v_start_at - make_interval(
      mins => coalesce(v_early_arrival_minutes, 0)
    );

    if v_entry_opens_at > clock_timestamp() then
      raise exception 'ENTRY_TOO_EARLY|%',
        extract(epoch from v_entry_opens_at)::bigint;
    end if;
  end if;

  v_entry_at := clock_timestamp();

  update public.reservations
  set status = 'occupied',
      entry_at = v_entry_at,
      entry_token_used_at = v_entry_at
  where id = v_reservation_id;

  return query
  select
    v_reservation_id,
    v_input_code,
    v_entry_at,
    v_location_name,
    v_slot_code,
    false;
end;
$$;

revoke all on function public.lookup_attendant_parking(text) from public, anon;
grant execute on function public.lookup_attendant_parking(text) to authenticated;
revoke all on function public.get_attendant_today_payments() from public, anon;
grant execute on function public.get_attendant_today_payments() to authenticated;
revoke all on function public.search_attendant_today_by_plate(text) from public, anon;
grant execute on function public.search_attendant_today_by_plate(text) to authenticated;
revoke all on function public.confirm_reservation_entry(text, boolean)
  from public, anon;
grant execute on function public.confirm_reservation_entry(text, boolean)
  to authenticated;
revoke all on function public.complete_reservation_checkout(text, text, text)
  from authenticated;

notify pgrst, 'reload schema';

commit;