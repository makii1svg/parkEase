begin;

drop function if exists public.create_unified_reservation(
  uuid, uuid, timestamptz, timestamptz, boolean
);
drop function if exists public.create_reservation(uuid, uuid);
drop function if exists public.create_scheduled_reservation(
  uuid, uuid, timestamptz, timestamptz
);
drop function if exists public.check_in_walk_in(text, uuid, uuid, boolean);
drop function if exists public.link_attendant_reservation_vehicle(
  text, text, text, boolean
);

create function public.create_unified_reservation(
  p_slot_id uuid,
  p_vehicle_id uuid,
  p_start_at timestamptz,
  p_end_at timestamptz,
  p_start_now boolean
)
returns table (
  created_id uuid,
  created_code text,
  created_reserved_at timestamptz,
  created_location_name text,
  created_slot_code text,
  created_hourly_rate_php numeric,
  created_start_at timestamptz,
  created_end_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_customer_id uuid := auth.uid();
  v_now timestamptz := clock_timestamp();
  v_start_at timestamptz;
  v_location_id uuid;
  v_location_name text;
  v_location_status text;
  v_operating_start time;
  v_operating_end time;
  v_slot_code text;
  v_slot_status text;
  v_vehicle_owner_id uuid;
  v_vehicle_type text;
  v_booking_window_days integer;
  v_hourly_rate_php numeric;
  v_reservation_code text;
  v_reservation_id uuid;
  v_reserved_at timestamptz;
begin
  if v_customer_id is null
    or public.current_profile_role() is distinct from 'customer' then
    raise exception 'Only customer accounts can reserve parking';
  end if;

  if p_end_at is null
    or p_start_now is null
    or (not p_start_now and p_start_at is null) then
    raise exception 'Choose a start and end time';
  end if;

  v_start_at := case when p_start_now then v_now else p_start_at end;

  if p_start_now and p_end_at <= v_start_at then
    raise exception 'Choose a future end time';
  end if;

  if not p_start_now and v_start_at <= v_now then
    raise exception 'Choose a future start time';
  end if;

  if v_start_at >= p_end_at then
    raise exception 'Choose an end time after the start time';
  end if;

  perform public.expire_unentered_reservations();

  select
    location.id,
    location.name,
    location.status,
    location.operating_start_time,
    location.operating_end_time,
    slot.code,
    slot.status
  into
    v_location_id,
    v_location_name,
    v_location_status,
    v_operating_start,
    v_operating_end,
    v_slot_code,
    v_slot_status
  from public.slots as slot
  join public.locations as location on location.id = slot.location_id
  where slot.id = p_slot_id
  for update of slot, location;

  if not found
    or v_location_status <> 'open'
    or v_slot_status <> 'available'
    or v_operating_start is null
    or v_operating_end is null then
    raise exception 'Scheduled booking is not available for this location';
  end if;

  select vehicle.owner_id, vehicle.vehicle_type
  into v_vehicle_owner_id, v_vehicle_type
  from public.vehicles as vehicle
  where vehicle.id = p_vehicle_id
    and vehicle.deleted_at is null
  for update;

  if not found or v_vehicle_owner_id <> v_customer_id then
    raise exception 'Vehicle not found';
  end if;

  select settings.booking_window_days
  into v_booking_window_days
  from public.parking_settings as settings
  where settings.id = true;

  if v_booking_window_days is null then
    raise exception 'The booking window has not been configured';
  end if;

  if v_start_at > v_now + make_interval(days => v_booking_window_days) then
    raise exception 'The reservation is outside the booking window';
  end if;

  if timezone('Asia/Manila', v_start_at)::date
       <> timezone('Asia/Manila', p_end_at)::date
    or timezone('Asia/Manila', v_start_at)::time < v_operating_start then
    raise exception 'The reservation must stay within location operating hours';
  end if;

  if timezone('Asia/Manila', p_end_at)::time > v_operating_end then
    raise exception 'This location closes at %',
      to_char(v_operating_end, 'FMHH12:MI AM');
  end if;

  select rate.rate_php
  into v_hourly_rate_php
  from public.location_vehicle_rates as rate
  where rate.location_id = v_location_id
    and rate.vehicle_type = v_vehicle_type;

  if v_hourly_rate_php is null then
    raise exception 'A rate has not been configured for this vehicle type';
  end if;

  if exists (
    select 1
    from public.reservations as reservation
    where reservation.vehicle_id = p_vehicle_id
      and reservation.status in ('reserved', 'occupied', 'awaiting_payment')
  ) then
    raise exception 'This vehicle already has an active reservation';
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
    hourly_rate_php,
    start_at,
    end_at
  )
  values (
    v_customer_id,
    p_slot_id,
    p_vehicle_id,
    v_reservation_code,
    encode(extensions.digest(v_reservation_code, 'sha256'), 'hex'),
    'reserved',
    v_hourly_rate_php,
    v_start_at,
    p_end_at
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
    v_hourly_rate_php,
    v_start_at,
    p_end_at;
end;
$$;

create function public.create_reservation(
  p_slot_id uuid,
  p_vehicle_id uuid
)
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
  v_vehicle_owner_id uuid;
  v_vehicle_type text;
  v_hourly_rate_php numeric;
  v_reservation_code text;
  v_reservation_id uuid;
  v_reserved_at timestamptz;
begin
  if v_customer_id is null
    or public.current_profile_role() is distinct from 'customer' then
    raise exception 'Only customer accounts can reserve parking';
  end if;

  if p_vehicle_id is null then
    raise exception 'A vehicle is required to reserve a parking slot';
  end if;

  perform public.expire_unentered_reservations();

  select
    location.id,
    location.name,
    location.status,
    slot.code,
    slot.status
  into
    v_location_id,
    v_location_name,
    v_location_status,
    v_slot_code,
    v_slot_status
  from public.slots as slot
  join public.locations as location on location.id = slot.location_id
  where slot.id = p_slot_id
  for update of slot, location;

  if not found
    or v_location_status <> 'open'
    or v_slot_status <> 'available' then
    raise exception 'This parking slot is not available';
  end if;

  select vehicle.owner_id, vehicle.vehicle_type
  into v_vehicle_owner_id, v_vehicle_type
  from public.vehicles as vehicle
  where vehicle.id = p_vehicle_id
    and vehicle.deleted_at is null
  for update;

  if not found or v_vehicle_owner_id <> v_customer_id then
    raise exception 'Vehicle not found';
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

  select rate.rate_php
  into v_hourly_rate_php
  from public.location_vehicle_rates as rate
  where rate.location_id = v_location_id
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
    v_customer_id,
    p_slot_id,
    p_vehicle_id,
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

create function public.create_scheduled_reservation(
  p_slot_id uuid,
  p_vehicle_id uuid,
  p_start_at timestamptz,
  p_end_at timestamptz
)
returns table (
  created_id uuid,
  created_code text,
  created_reserved_at timestamptz,
  created_location_name text,
  created_slot_code text,
  created_hourly_rate_php numeric,
  created_start_at timestamptz,
  created_end_at timestamptz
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
  v_operating_start time;
  v_operating_end time;
  v_slot_code text;
  v_slot_status text;
  v_vehicle_owner_id uuid;
  v_vehicle_type text;
  v_booking_window_days integer;
  v_hourly_rate_php numeric;
  v_reservation_code text;
  v_reservation_id uuid;
  v_reserved_at timestamptz;
begin
  if v_customer_id is null
    or public.current_profile_role() is distinct from 'customer' then
    raise exception 'Only customer accounts can reserve parking';
  end if;

  if p_start_at is null
    or p_end_at is null
    or p_start_at >= p_end_at
    or p_start_at <= clock_timestamp() then
    raise exception 'Enter a valid future start and end time';
  end if;

  select
    location.id,
    location.name,
    location.status,
    location.operating_start_time,
    location.operating_end_time,
    slot.code,
    slot.status
  into
    v_location_id,
    v_location_name,
    v_location_status,
    v_operating_start,
    v_operating_end,
    v_slot_code,
    v_slot_status
  from public.slots as slot
  join public.locations as location on location.id = slot.location_id
  where slot.id = p_slot_id
  for update of slot, location;

  if not found
    or v_location_status <> 'open'
    or v_slot_status <> 'available'
    or v_operating_start is null
    or v_operating_end is null then
    raise exception 'Scheduled booking is not available for this location';
  end if;

  select vehicle.owner_id, vehicle.vehicle_type
  into v_vehicle_owner_id, v_vehicle_type
  from public.vehicles as vehicle
  where vehicle.id = p_vehicle_id
    and vehicle.deleted_at is null
  for update;

  if not found or v_vehicle_owner_id <> v_customer_id then
    raise exception 'Vehicle not found';
  end if;

  select settings.booking_window_days
  into v_booking_window_days
  from public.parking_settings as settings
  where settings.id = true;

  if v_booking_window_days is null then
    raise exception 'The booking window has not been configured';
  end if;

  if p_start_at > clock_timestamp() + make_interval(days => v_booking_window_days) then
    raise exception 'The reservation is outside the booking window';
  end if;

  if timezone('Asia/Manila', p_start_at)::date
       <> timezone('Asia/Manila', p_end_at)::date
    or timezone('Asia/Manila', p_start_at)::time < v_operating_start
    or timezone('Asia/Manila', p_end_at)::time > v_operating_end then
    raise exception 'The reservation must stay within location operating hours';
  end if;

  select rate.rate_php
  into v_hourly_rate_php
  from public.location_vehicle_rates as rate
  where rate.location_id = v_location_id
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
    hourly_rate_php,
    start_at,
    end_at
  )
  values (
    v_customer_id,
    p_slot_id,
    p_vehicle_id,
    v_reservation_code,
    encode(extensions.digest(v_reservation_code, 'sha256'), 'hex'),
    'reserved',
    v_hourly_rate_php,
    p_start_at,
    p_end_at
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
    v_hourly_rate_php,
    p_start_at,
    p_end_at;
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

create function public.link_attendant_reservation_vehicle(
  p_reservation_code text,
  p_plate text,
  p_vehicle_type text,
  p_is_new_vehicle boolean
)
returns table (
  created_reservation_id uuid,
  created_plate text,
  created_vehicle_type text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reservation_id uuid;
  v_customer_id uuid;
  v_existing_vehicle_id uuid;
  v_status text;
  v_location_id uuid;
  v_vehicle_id uuid;
  v_plate text := upper(btrim(p_plate));
  v_vehicle_type text := p_vehicle_type;
  v_vehicle_qr text;
  v_hourly_rate_php numeric;
begin
  if auth.uid() is null
    or public.current_profile_role() is distinct from 'attendant' then
    raise exception 'Only attendant accounts can link reservation vehicles';
  end if;

  select
    reservation.id,
    reservation.customer_id,
    reservation.vehicle_id,
    reservation.status,
    slot.location_id
  into
    v_reservation_id,
    v_customer_id,
    v_existing_vehicle_id,
    v_status,
    v_location_id
  from public.reservations as reservation
  join public.slots as slot on slot.id = reservation.slot_id
  where reservation.reservation_code = upper(btrim(p_reservation_code))
  for update of reservation;

  if not found then
    raise exception 'Reservation not found';
  end if;

  if v_status <> 'reserved' then
    raise exception 'Only reserved bookings can have a vehicle linked';
  end if;

  if v_existing_vehicle_id is not null then
    raise exception 'A vehicle is already linked to this reservation';
  end if;

  if v_plate is null
    or v_plate !~ '^[A-Z0-9 -]{2,20}$'
    or v_vehicle_type is null
    or v_vehicle_type not in ('car', 'motorcycle') then
    raise exception 'Invalid vehicle details';
  end if;

  if p_is_new_vehicle then
    v_vehicle_qr :=
      'PWV-' || upper(encode(extensions.gen_random_bytes(16), 'hex'));

    insert into public.vehicles (
      owner_id,
      plate,
      vehicle_type,
      qr_payload,
      qr_token_hash
    )
    values (
      v_customer_id,
      v_plate,
      v_vehicle_type,
      v_vehicle_qr,
      encode(extensions.digest(v_vehicle_qr, 'sha256'), 'hex')
    )
    returning id into v_vehicle_id;
  else
    select vehicle.id, vehicle.plate, vehicle.vehicle_type
    into v_vehicle_id, v_plate, v_vehicle_type
    from public.vehicles as vehicle
    where vehicle.owner_id = v_customer_id
      and upper(vehicle.plate) = v_plate
      and vehicle.vehicle_type = v_vehicle_type
      and vehicle.deleted_at is null
    for update;

    if not found then
      raise exception 'Vehicle not found for this customer';
    end if;
  end if;

  select rate.rate_php
  into v_hourly_rate_php
  from public.location_vehicle_rates as rate
  where rate.location_id = v_location_id
    and rate.vehicle_type = v_vehicle_type;

  if v_hourly_rate_php is null then
    raise exception 'A rate has not been configured for this vehicle type';
  end if;

  update public.reservations
  set vehicle_id = v_vehicle_id,
      hourly_rate_php = v_hourly_rate_php
  where id = v_reservation_id;

  return query
  select v_reservation_id, v_plate, v_vehicle_type;
end;
$$;

revoke all on function public.create_unified_reservation(
  uuid, uuid, timestamptz, timestamptz, boolean
) from public, anon;
grant execute on function public.create_unified_reservation(
  uuid, uuid, timestamptz, timestamptz, boolean
) to authenticated;

revoke all on function public.create_reservation(uuid, uuid)
  from public, anon;
grant execute on function public.create_reservation(uuid, uuid)
  to authenticated;

revoke all on function public.create_scheduled_reservation(
  uuid, uuid, timestamptz, timestamptz
) from public, anon;
grant execute on function public.create_scheduled_reservation(
  uuid, uuid, timestamptz, timestamptz
) to authenticated;

revoke all on function public.check_in_walk_in(text, uuid, uuid, boolean)
  from public, anon;
grant execute on function public.check_in_walk_in(text, uuid, uuid, boolean)
  to authenticated;

revoke all on function public.link_attendant_reservation_vehicle(
  text, text, text, boolean
) from public, anon;
grant execute on function public.link_attendant_reservation_vehicle(
  text, text, text, boolean
) to authenticated;

notify pgrst, 'reload schema';

commit;
