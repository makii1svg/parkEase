begin;

create or replace function public.create_unified_reservation(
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
  v_slot_type text;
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
    slot.slot_type,
    slot.status
  into
    v_location_id,
    v_location_name,
    v_location_status,
    v_operating_start,
    v_operating_end,
    v_slot_code,
    v_slot_type,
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

  if (v_vehicle_type = 'motorcycle' and v_slot_type <> 'motorcycle')
    or (
      v_vehicle_type = 'car'
      and v_slot_type not in ('regular', 'pwd')
    ) then
    raise exception 'This vehicle does not match the selected slot type';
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

revoke all on function public.create_unified_reservation(
  uuid, uuid, timestamptz, timestamptz, boolean
) from public, anon;
grant execute on function public.create_unified_reservation(
  uuid, uuid, timestamptz, timestamptz, boolean
) to authenticated;

commit;
