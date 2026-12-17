begin;

revoke all on function public.create_reservation(uuid)
  from public, anon, authenticated;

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
  v_slot_type text;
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
    slot.slot_type,
    slot.status
  into
    v_location_id,
    v_location_name,
    v_location_status,
    v_slot_code,
    v_slot_type,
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

  if (v_vehicle_type = 'motorcycle' and v_slot_type <> 'motorcycle')
    or (
      v_vehicle_type = 'car'
      and v_slot_type not in ('regular', 'pwd')
    ) then
    raise exception 'This vehicle does not match the selected slot type';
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

revoke all on function public.create_reservation(uuid, uuid)
  from public, anon;
grant execute on function public.create_reservation(uuid, uuid)
  to authenticated;

create function public.get_attendant_reservation_vehicles(
  p_reservation_code text
)
returns table (
  plate text,
  vehicle_type text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_customer_id uuid;
  v_status text;
  v_linked_vehicle_id uuid;
begin
  if auth.uid() is null
    or public.current_profile_role() is distinct from 'attendant' then
    raise exception 'Only attendant accounts can review reservation vehicles';
  end if;

  select
    reservation.customer_id,
    reservation.status,
    reservation.vehicle_id
  into
    v_customer_id,
    v_status,
    v_linked_vehicle_id
  from public.reservations as reservation
  where reservation.reservation_code = upper(btrim(p_reservation_code));

  if not found then
    raise exception 'Reservation not found';
  end if;

  if v_status <> 'reserved' or v_linked_vehicle_id is not null then
    return;
  end if;

  return query
  select vehicle.plate, vehicle.vehicle_type
  from public.vehicles as vehicle
  where vehicle.owner_id = v_customer_id
    and vehicle.deleted_at is null
  order by vehicle.plate;
end;
$$;

create function public.get_attendant_entry_block_reason(
  p_reservation_code text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
  v_vehicle_id uuid;
  v_start_at timestamptz;
  v_early_arrival_minutes integer;
  v_entry_opens_at timestamptz;
begin
  if auth.uid() is null
    or public.current_profile_role() is distinct from 'attendant' then
    raise exception 'Only attendant accounts can review entry status';
  end if;

  perform public.expire_unentered_reservations();

  select reservation.status, reservation.vehicle_id, reservation.start_at
  into v_status, v_vehicle_id, v_start_at
  from public.reservations as reservation
  where reservation.reservation_code = upper(btrim(p_reservation_code));

  if not found then
    return 'ENTRY_UNKNOWN_CODE';
  end if;

  if v_status = 'expired' then
    return 'ENTRY_EXPIRED';
  end if;

  if v_status = 'cancelled' then
    return 'ENTRY_CANCELLED';
  end if;

  if v_status in ('occupied', 'awaiting_payment', 'completed') then
    return 'ENTRY_ALREADY_CHECKED_IN';
  end if;

  if v_status <> 'reserved' then
    return 'ENTRY_UNKNOWN_CODE';
  end if;

  if v_start_at is not null then
    select settings.early_arrival_allowance_minutes
    into v_early_arrival_minutes
    from public.parking_settings as settings
    where settings.id = true;

    v_entry_opens_at := v_start_at - make_interval(
      mins => coalesce(v_early_arrival_minutes, 0)
    );

    if v_entry_opens_at > clock_timestamp() then
      return 'ENTRY_TOO_EARLY|' ||
        extract(epoch from v_entry_opens_at)::bigint::text;
    end if;
  end if;

  if v_vehicle_id is null then
    return 'ENTRY_NO_VEHICLE_LINKED';
  end if;

  return null;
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
  v_slot_type text;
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
    slot.slot_type,
    slot.location_id
  into
    v_reservation_id,
    v_customer_id,
    v_existing_vehicle_id,
    v_status,
    v_slot_type,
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

  if (v_vehicle_type = 'motorcycle' and v_slot_type <> 'motorcycle')
    or (
      v_vehicle_type = 'car'
      and v_slot_type not in ('regular', 'pwd')
    ) then
    raise exception 'This vehicle does not match the selected slot type';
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

create function public.require_vehicle_before_reservation_entry()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.status = 'reserved'
    and new.status = 'occupied'
    and new.vehicle_id is null then
    raise exception 'ENTRY_NO_VEHICLE_LINKED';
  end if;

  return new;
end;
$$;

create trigger require_vehicle_before_reservation_entry
  before update of status on public.reservations
  for each row execute function public.require_vehicle_before_reservation_entry();

revoke all on function public.get_attendant_reservation_vehicles(text)
  from public, anon;
grant execute on function public.get_attendant_reservation_vehicles(text)
  to authenticated;
revoke all on function public.get_attendant_entry_block_reason(text)
  from public, anon;
grant execute on function public.get_attendant_entry_block_reason(text)
  to authenticated;
revoke all on function public.link_attendant_reservation_vehicle(text, text, text, boolean)
  from public, anon;
grant execute on function public.link_attendant_reservation_vehicle(text, text, text, boolean)
  to authenticated;

notify pgrst, 'reload schema';

commit;
