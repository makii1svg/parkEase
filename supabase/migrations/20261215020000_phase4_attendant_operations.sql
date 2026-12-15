begin;

create function public.confirm_reservation_entry(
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
  v_code text := upper(btrim(p_reservation_code));
  v_input_code text := upper(btrim(p_reservation_code));
  v_reservation_id uuid;
  v_reservation_status text;
  v_entry_token_used_at timestamptz;
  v_entry_at timestamptz;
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

  if v_code is null
    or (
      v_code !~ '^PW-[A-F0-9]{24}$'
      and v_code !~ '^PWV-[A-F0-9]{32}$'
    ) then
    raise exception 'Invalid reservation or vehicle code';
  end if;

  perform public.expire_unentered_reservations();

  if v_input_code ~ '^PW-' then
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
      v_code,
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
      v_code,
      v_reservation_status,
      v_entry_token_used_at,
      v_start_at,
      v_location_name,
      v_slot_code,
      v_slot_type
    from public.vehicles as vehicle
    join public.reservations as reservation
      on reservation.vehicle_id = vehicle.id
    join public.slots as slot on slot.id = reservation.slot_id
    join public.locations as location on location.id = slot.location_id
    where vehicle.qr_payload = v_input_code
      and vehicle.deleted_at is null
      and reservation.status = 'reserved'
    order by reservation.reserved_at desc
    limit 1
    for update of reservation;
  end if;

  if not found then
    if v_input_code ~ '^PWV-' then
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
        v_code,
        v_reservation_status,
        v_entry_token_used_at,
        v_start_at,
        v_location_name,
        v_slot_code,
        v_slot_type
      from public.vehicles as vehicle
      join public.reservations as reservation
        on reservation.vehicle_id = vehicle.id
      join public.slots as slot on slot.id = reservation.slot_id
      join public.locations as location on location.id = slot.location_id
      where vehicle.qr_payload = v_input_code
        and vehicle.deleted_at is null
        and reservation.status = 'expired'
      order by reservation.reserved_at desc
      limit 1;

      if found then
        return query
        select
          v_reservation_id,
          v_code,
          null::timestamptz,
          v_location_name,
          v_slot_code,
          true;
        return;
      end if;
    end if;

    raise exception 'Reservation not found';
  end if;

  if v_reservation_status = 'expired' then
    return query
    select
      v_reservation_id,
      v_code,
      null::timestamptz,
      v_location_name,
      v_slot_code,
      true;
    return;
  end if;

  if v_reservation_status <> 'reserved'
    or v_entry_token_used_at is not null then
    raise exception 'This entry code has already been used or is no longer valid';
  end if;

  if v_slot_type = 'pwd'
    and coalesce(p_pwd_verified, false) = false then
    raise exception 'PWD eligibility must be verified before entry';
  end if;

  select settings.early_arrival_allowance_minutes
  into v_early_arrival_minutes
  from public.parking_settings as settings
  where settings.id = true;

  if v_start_at is not null
    and v_start_at > clock_timestamp()
      + make_interval(mins => coalesce(v_early_arrival_minutes, 0)) then
    raise exception 'The reservation has not reached its allowed entry time';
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
    v_code,
    v_entry_at,
    v_location_name,
    v_slot_code,
    false;
end;
$$;

create function public.check_in_walk_in(
  p_vehicle_code text,
  p_location_id uuid,
  p_slot_id uuid,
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
  v_code text := upper(btrim(p_vehicle_code));
  v_vehicle_id uuid;
  v_vehicle_owner_id uuid;
  v_vehicle_type text;
  v_location_name text;
  v_location_status text;
  v_slot_code text;
  v_slot_type text;
  v_slot_status text;
  v_hourly_rate_php numeric;
  v_reservation_code text;
  v_reservation_id uuid;
  v_entry_at timestamptz;
begin
  if v_attendant_id is null
    or public.current_profile_role() is distinct from 'attendant' then
    raise exception 'Only attendant accounts can check in walk-ins';
  end if;

  if v_code is null or v_code !~ '^PWV-[A-F0-9]{32}$' then
    raise exception 'Invalid vehicle code';
  end if;

  select vehicle.id, vehicle.owner_id, vehicle.vehicle_type
  into v_vehicle_id, v_vehicle_owner_id, v_vehicle_type
  from public.vehicles as vehicle
  where vehicle.qr_payload = v_code
    and vehicle.deleted_at is null
  for update;

  if not found then
    raise exception 'Vehicle not found';
  end if;

  select
    location.name,
    location.status,
    slot.code,
    slot.slot_type,
    slot.status
  into
    v_location_name,
    v_location_status,
    v_slot_code,
    v_slot_type,
    v_slot_status
  from public.locations as location
  join public.slots as slot on slot.location_id = location.id
  where location.id = p_location_id
    and slot.id = p_slot_id
  for update of location, slot;

  if not found
    or v_location_status <> 'open'
    or v_slot_status <> 'available' then
    raise exception 'The selected location or slot is not available';
  end if;

  if (
    v_vehicle_type = 'motorcycle'
    and v_slot_type <> 'motorcycle'
  ) or (
    v_vehicle_type = 'car'
    and v_slot_type not in ('regular', 'pwd')
  ) then
    raise exception 'This vehicle does not match the selected slot type';
  end if;

  if v_slot_type = 'pwd'
    and coalesce(p_pwd_verified, false) = false then
    raise exception 'PWD eligibility must be verified before entry';
  end if;

  if exists (
    select 1
    from public.reservations as reservation
    where reservation.vehicle_id = v_vehicle_id
      and reservation.status in ('reserved', 'occupied', 'awaiting_payment')
  ) then
    raise exception 'This vehicle already has an active reservation';
  end if;

  select rate.rate_php
  into v_hourly_rate_php
  from public.location_vehicle_rates as rate
  where rate.location_id = p_location_id
    and rate.vehicle_type = v_vehicle_type;

  if v_hourly_rate_php is null then
    raise exception 'A rate has not been configured for this vehicle type';
  end if;

  v_reservation_code :=
    'PW-' || upper(encode(extensions.gen_random_bytes(12), 'hex'));

  insert into public.reservations (
    customer_id,
    slot_id,
    vehicle_id,
    reservation_code,
    entry_token_hash,
    status,
    hourly_rate_php
  )
  values (
    v_vehicle_owner_id,
    p_slot_id,
    v_vehicle_id,
    v_reservation_code,
    encode(extensions.digest(v_reservation_code, 'sha256'), 'hex'),
    'reserved',
    v_hourly_rate_php
  )
  returning id into v_reservation_id;

  v_entry_at := clock_timestamp();

  update public.reservations
  set status = 'occupied',
      entry_at = v_entry_at,
      entry_token_used_at = v_entry_at
  where id = v_reservation_id;

  return query
  select
    v_reservation_id,
    v_reservation_code,
    v_entry_at,
    v_location_name,
    v_slot_code,
    false;
end;
$$;

create function public.complete_reservation_checkout(
  p_reservation_code text,
  p_method text,
  p_reference text
)
returns table (
  created_payment_id uuid,
  created_code text,
  created_amount_php numeric,
  created_method text,
  created_paid_at timestamptz,
  created_location_name text,
  created_slot_code text,
  created_entry_at timestamptz,
  created_exit_at timestamptz,
  created_fee_php numeric
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_attendant_id uuid := auth.uid();
  v_code text := upper(btrim(p_reservation_code));
  v_method text := lower(btrim(p_method));
  v_reference text := nullif(btrim(p_reference), '');
  v_reservation_id uuid;
  v_reservation_status text;
  v_entry_at timestamptz;
  v_hourly_rate_php numeric;
  v_location_name text;
  v_slot_code text;
  v_exit_at timestamptz;
  v_seconds_parked numeric;
  v_billable_hours numeric;
  v_fee_php numeric;
  v_payment_id uuid;
begin
  if v_attendant_id is null
    or public.current_profile_role() is distinct from 'attendant' then
    raise exception 'Only attendant accounts can complete checkout';
  end if;

  if v_code is null
    or (
      v_code !~ '^PW-[A-F0-9]{24}$'
      and v_code !~ '^PWV-[A-F0-9]{32}$'
    ) then
    raise exception 'Invalid reservation or vehicle code';
  end if;

  if v_method is null
    or v_method not in ('cash', 'manual_card', 'other') then
    raise exception 'Invalid payment method';
  end if;

  if v_reference is not null and length(v_reference) > 255 then
    raise exception 'Payment reference is too long';
  end if;

  if v_code ~ '^PW-' then
    select
      reservation.id,
      reservation.reservation_code,
      reservation.status,
      reservation.entry_at,
      reservation.hourly_rate_php,
      location.name,
      slot.code
    into
      v_reservation_id,
      v_code,
      v_reservation_status,
      v_entry_at,
      v_hourly_rate_php,
      v_location_name,
      v_slot_code
    from public.reservations as reservation
    join public.slots as slot on slot.id = reservation.slot_id
    join public.locations as location on location.id = slot.location_id
    where reservation.reservation_code = v_code
    for update of reservation;
  else
    select
      reservation.id,
      reservation.reservation_code,
      reservation.status,
      reservation.entry_at,
      reservation.hourly_rate_php,
      location.name,
      slot.code
    into
      v_reservation_id,
      v_code,
      v_reservation_status,
      v_entry_at,
      v_hourly_rate_php,
      v_location_name,
      v_slot_code
    from public.vehicles as vehicle
    join public.reservations as reservation
      on reservation.vehicle_id = vehicle.id
    join public.slots as slot on slot.id = reservation.slot_id
    join public.locations as location on location.id = slot.location_id
    where vehicle.qr_payload = v_code
      and vehicle.deleted_at is null
      and reservation.status in ('occupied', 'awaiting_payment', 'completed')
    order by reservation.reserved_at desc
    limit 1
    for update of reservation;
  end if;

  if not found then
    raise exception 'Reservation not found';
  end if;

  if v_reservation_status <> 'occupied'
    or v_entry_at is null then
    raise exception 'Checkout is only valid for an occupied reservation';
  end if;

  v_exit_at := clock_timestamp();
  v_seconds_parked := greatest(
    0::numeric,
    extract(epoch from (v_exit_at - v_entry_at))
  );
  v_billable_hours := greatest(1::numeric, ceil(v_seconds_parked / 3600));
  v_fee_php := v_billable_hours * v_hourly_rate_php;

  insert into public.payments (
    reservation_id,
    attendant_id,
    amount_php,
    method,
    reference,
    paid_at
  )
  values (
    v_reservation_id,
    v_attendant_id,
    v_fee_php,
    v_method,
    v_reference,
    v_exit_at
  )
  returning id into v_payment_id;

  update public.reservations
  set status = 'completed',
      exit_at = v_exit_at,
      fee_php = v_fee_php
  where id = v_reservation_id;

  return query
  select
    v_payment_id,
    v_code,
    v_fee_php,
    v_method,
    v_exit_at,
    v_location_name,
    v_slot_code,
    v_entry_at,
    v_exit_at,
    v_fee_php;
end;
$$;

revoke all on function public.confirm_reservation_entry(text, boolean)
  from public, anon;
revoke all on function public.check_in_walk_in(text, uuid, uuid, boolean)
  from public, anon;
revoke all on function public.complete_reservation_checkout(text, text, text)
  from public, anon;

grant execute on function public.confirm_reservation_entry(text, boolean)
  to authenticated;
grant execute on function public.check_in_walk_in(text, uuid, uuid, boolean)
  to authenticated;
grant execute on function public.complete_reservation_checkout(text, text, text)
  to authenticated;

commit;
