create or replace function public.expire_unentered_reservations()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.reservations
  set status = 'expired'
  where status = 'reserved'
    and reserved_at <= clock_timestamp() - interval '30 minutes';
end;
$$;

revoke all on function public.expire_unentered_reservations() from public, anon, authenticated;

create or replace function public.get_public_slot_status()
returns table (
  location_id uuid,
  slot_id uuid,
  slot_code text,
  status text
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform public.expire_unentered_reservations();

  return query
  select
    slot.location_id,
    slot.id,
    slot.code,
    case
      when slot.status = 'maintenance' then 'maintenance'
      when exists (
        select 1
        from public.reservations as reservation
        where reservation.slot_id = slot.id
          and reservation.status in ('occupied', 'awaiting_payment')
      ) then 'occupied'
      when exists (
        select 1
        from public.reservations as reservation
        where reservation.slot_id = slot.id
          and reservation.status = 'reserved'
      ) then 'reserved'
      else 'available'
    end
  from public.slots as slot
  order by slot.location_id, slot.code;
end;
$$;

create or replace function public.confirm_reservation_entry(
  p_reservation_code text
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
  v_reservation_code text := upper(btrim(p_reservation_code));
  v_qr_hash text;
  v_reservation_id uuid;
  v_reservation_status text;
  v_entry_token_used_at timestamptz;
  v_entry_at timestamptz;
  v_location_name text;
  v_slot_code text;
begin
  if v_attendant_id is null
    or public.current_profile_role() is distinct from 'attendant' then
    raise exception 'Only attendant accounts can confirm entry';
  end if;

  if v_reservation_code is null
    or v_reservation_code !~ '^PW-[A-F0-9]{24}$' then
    raise exception 'Invalid reservation code';
  end if;

  perform public.expire_unentered_reservations();

  v_qr_hash := encode(
    extensions.digest(v_reservation_code, 'sha256'),
    'hex'
  );

  select
    reservation.id,
    reservation.status,
    reservation.entry_token_used_at,
    location.name,
    slot.code
  into
    v_reservation_id,
    v_reservation_status,
    v_entry_token_used_at,
    v_location_name,
    v_slot_code
  from public.reservations as reservation
  join public.slots as slot on slot.id = reservation.slot_id
  join public.locations as location on location.id = slot.location_id
  where reservation.entry_token_hash = v_qr_hash
  for update of reservation;

  if not found then
    raise exception 'Reservation not found';
  end if;

  if v_reservation_status = 'expired' then
    return query
    select
      v_reservation_id,
      v_reservation_code,
      null::timestamptz,
      v_location_name,
      v_slot_code,
      true;
    return;
  end if;

  if v_reservation_status <> 'reserved'
    or v_entry_token_used_at is not null then
    raise exception 'This entry QR code has already been used or is no longer valid';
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
    v_reservation_code,
    v_entry_at,
    v_location_name,
    v_slot_code,
    false;
end;
$$;

create or replace function public.create_reservation(p_slot_id uuid)
returns table (
  created_id uuid,
  created_code text,
  created_reserved_at timestamptz,
  created_location_name text,
  created_slot_code text,
  created_hourly_rate_php numeric
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_customer_id uuid := auth.uid();
  v_location_id uuid;
  v_location_name text;
  v_location_status text;
  v_slot_code text;
  v_slot_status text;
  v_hourly_rate_php numeric;
  v_reservation_code text;
  v_reservation_id uuid;
  v_reserved_at timestamptz;
begin
  if v_customer_id is null
    or public.current_profile_role() is distinct from 'customer' then
    raise exception 'Only customer accounts can reserve parking';
  end if;

  perform public.expire_unentered_reservations();

  select
    location.id,
    location.name,
    location.status,
    slot.code,
    slot.status,
    location.hourly_rate_php
  into
    v_location_id,
    v_location_name,
    v_location_status,
    v_slot_code,
    v_slot_status,
    v_hourly_rate_php
  from public.slots as slot
  join public.locations as location on location.id = slot.location_id
  where slot.id = p_slot_id
  for update of slot, location;

  if not found
    or v_location_status <> 'open'
    or v_slot_status <> 'available' then
    raise exception 'This parking slot is not available';
  end if;

  if exists (
    select 1
    from public.reservations as reservation
    where reservation.slot_id = p_slot_id
      and reservation.status in ('reserved', 'occupied', 'awaiting_payment')
  ) then
    raise exception 'This parking slot already has an active reservation';
  end if;

  if exists (
    select 1
    from public.reservations as reservation
    where reservation.customer_id = v_customer_id
      and reservation.status in ('reserved', 'occupied', 'awaiting_payment')
  ) then
    raise exception 'You already have an active reservation';
  end if;

  v_reservation_code :=
    'PW-' || upper(encode(extensions.gen_random_bytes(12), 'hex'));

  insert into public.reservations (
    customer_id,
    slot_id,
    reservation_code,
    entry_token_hash,
    status,
    hourly_rate_php
  )
  values (
    v_customer_id,
    p_slot_id,
    v_reservation_code,
    encode(extensions.digest(v_reservation_code, 'sha256'), 'hex'),
    'reserved',
    v_hourly_rate_php
  )
  returning id, reserved_at
  into v_reservation_id, v_reserved_at;

  return query
  select
    v_reservation_id,
    v_reservation_code,
    v_reserved_at,
    v_location_name,
    v_slot_code,
    v_hourly_rate_php;
end;
$$;

create or replace function public.confirm_reservation_exit(
  p_reservation_code text
)
returns table (
  created_id uuid,
  created_code text,
  created_exit_at timestamptz,
  created_fee_php numeric,
  created_location_name text,
  created_slot_code text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_attendant_id uuid := auth.uid();
  v_reservation_code text := upper(btrim(p_reservation_code));
  v_reservation_id uuid;
  v_reservation_status text;
  v_entry_at timestamptz;
  v_location_name text;
  v_slot_code text;
  v_hourly_rate_php numeric;
  v_exit_at timestamptz;
  v_seconds_parked numeric;
  v_billable_hours numeric;
  v_fee_php numeric;
begin
  if v_attendant_id is null
    or public.current_profile_role() is distinct from 'attendant' then
    raise exception 'Only attendant accounts can confirm exit';
  end if;

  if v_reservation_code is null
    or v_reservation_code !~ '^PW-[A-F0-9]{24}$' then
    raise exception 'Invalid reservation code';
  end if;

  select
    reservation.id,
    reservation.status,
    reservation.entry_at,
    location.name,
    slot.code,
    reservation.hourly_rate_php
  into
    v_reservation_id,
    v_reservation_status,
    v_entry_at,
    v_location_name,
    v_slot_code,
    v_hourly_rate_php
  from public.reservations as reservation
  join public.slots as slot on slot.id = reservation.slot_id
  join public.locations as location on location.id = slot.location_id
  where reservation.reservation_code = v_reservation_code
  for update of reservation;

  if not found then
    raise exception 'Reservation not found';
  end if;

  if v_reservation_status <> 'occupied' or v_entry_at is null then
    raise exception 'Exit is only valid for an occupied reservation';
  end if;

  v_exit_at := clock_timestamp();
  v_seconds_parked := greatest(
    0::numeric,
    extract(epoch from (v_exit_at - v_entry_at))
  );
  v_billable_hours := greatest(1::numeric, ceil(v_seconds_parked / 3600));
  v_fee_php := v_billable_hours * v_hourly_rate_php;

  update public.reservations
  set status = 'awaiting_payment',
      exit_at = v_exit_at,
      fee_php = v_fee_php
  where id = v_reservation_id;

  return query
  select
    v_reservation_id,
    v_reservation_code,
    v_exit_at,
    v_fee_php,
    v_location_name,
    v_slot_code;
end;
$$;

create or replace function public.record_manual_payment(
  p_reservation_code text,
  p_method text,
  p_reference text default null
)
returns table (
  created_payment_id uuid,
  created_code text,
  created_amount_php numeric,
  created_method text,
  created_paid_at timestamptz,
  created_location_name text,
  created_slot_code text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_attendant_id uuid := auth.uid();
  v_reservation_code text := upper(btrim(p_reservation_code));
  v_reservation_id uuid;
  v_reservation_status text;
  v_fee_php numeric;
  v_location_name text;
  v_slot_code text;
  v_payment_id uuid;
  v_paid_at timestamptz;
  v_reference text := nullif(btrim(p_reference), '');
begin
  if v_attendant_id is null
    or public.current_profile_role() is distinct from 'attendant' then
    raise exception 'Only attendant accounts can record payment';
  end if;

  if v_reservation_code is null
    or v_reservation_code !~ '^PW-[A-F0-9]{24}$' then
    raise exception 'Invalid reservation code';
  end if;

  if p_method is null or p_method not in ('cash', 'manual_card', 'other') then
    raise exception 'Invalid manual payment method';
  end if;

  if v_reference is not null and length(v_reference) > 255 then
    raise exception 'Payment reference is too long';
  end if;

  select
    reservation.id,
    reservation.status,
    reservation.fee_php,
    location.name,
    slot.code
  into
    v_reservation_id,
    v_reservation_status,
    v_fee_php,
    v_location_name,
    v_slot_code
  from public.reservations as reservation
  join public.slots as slot on slot.id = reservation.slot_id
  join public.locations as location on location.id = slot.location_id
  where reservation.reservation_code = v_reservation_code
  for update of reservation;

  if not found then
    raise exception 'Reservation not found';
  end if;

  if exists (
    select 1
    from public.payments as payment
    where payment.reservation_id = v_reservation_id
  ) then
    raise exception 'Payment has already been recorded for this reservation';
  end if;

  if v_reservation_status <> 'awaiting_payment' or v_fee_php is null then
    raise exception 'Payment is only valid after a reservation exits';
  end if;

  v_paid_at := clock_timestamp();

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
    p_method,
    v_reference,
    v_paid_at
  )
  returning id into v_payment_id;

  update public.reservations
  set status = 'completed'
  where id = v_reservation_id;

  return query
  select
    v_payment_id,
    v_reservation_code,
    v_fee_php,
    p_method,
    v_paid_at,
    v_location_name,
    v_slot_code;
end;
$$;

revoke all on function public.confirm_reservation_entry(text) from public, anon;
revoke all on function public.confirm_reservation_exit(text) from public, anon;
revoke all on function public.record_manual_payment(text, text, text) from public, anon;

grant execute on function public.confirm_reservation_entry(text) to authenticated;
grant execute on function public.confirm_reservation_exit(text) to authenticated;
grant execute on function public.record_manual_payment(text, text, text) to authenticated;
