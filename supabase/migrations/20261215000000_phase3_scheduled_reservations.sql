begin;

alter table public.locations
  add column if not exists operating_start_time time,
  add column if not exists operating_end_time time;

alter table public.locations
  add constraint locations_operating_hours_check
  check (
    (operating_start_time is null and operating_end_time is null)
    or (
      operating_start_time is not null
      and operating_end_time is not null
      and operating_start_time < operating_end_time
    )
  );

alter table public.reservations
  add column if not exists vehicle_id uuid
    references public.vehicles (id) on delete restrict,
  add column if not exists start_at timestamptz,
  add column if not exists end_at timestamptz;

alter table public.reservations
  add constraint reservations_scheduled_window_check
  check (
    (start_at is null and end_at is null)
    or (start_at is not null and end_at is not null and start_at < end_at)
  );

drop index if exists public.reservations_one_active_per_slot;
drop index if exists public.reservations_one_active_per_customer;

create unique index reservations_one_active_per_vehicle
  on public.reservations (vehicle_id)
  where vehicle_id is not null
    and status in ('reserved', 'occupied', 'awaiting_payment');

create function public.prevent_scheduled_reservation_overlap()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'reserved'
    and new.start_at is not null
    and new.end_at is not null then
    if exists (
      select 1
      from public.reservations as reservation
      where reservation.id <> new.id
        and reservation.slot_id = new.slot_id
        and reservation.status in ('reserved', 'occupied', 'awaiting_payment')
        and (
          reservation.start_at is null
          or (
            reservation.start_at < new.end_at
            and reservation.end_at > new.start_at
          )
        )
    ) then
      raise exception 'This slot is already booked for the selected time';
    end if;
  end if;

  return new;
end;
$$;

create trigger prevent_scheduled_reservation_overlap
  before insert or update of slot_id, start_at, end_at, status
  on public.reservations
  for each row execute function public.prevent_scheduled_reservation_overlap();

create or replace function public.get_public_slot_status()
returns table (
  location_id uuid,
  slot_id uuid,
  slot_code text,
  status text
)
language sql
stable
security definer
set search_path = ''
as $$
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
          and (
            reservation.start_at is null
            or (
              reservation.start_at <= clock_timestamp()
              and reservation.end_at > clock_timestamp()
            )
          )
      ) then 'reserved'
      else 'available'
    end
  from public.slots as slot
  order by slot.location_id, slot.code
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

create or replace function public.cancel_reservation(p_reservation_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_customer_id uuid := auth.uid();
  v_reservation_customer_id uuid;
  v_reservation_status text;
  v_start_at timestamptz;
  v_cutoff_minutes integer;
begin
  if v_customer_id is null
    or public.current_profile_role() is distinct from 'customer' then
    raise exception 'Only customer accounts can cancel reservations';
  end if;

  select reservation.customer_id, reservation.status, reservation.start_at
  into v_reservation_customer_id, v_reservation_status, v_start_at
  from public.reservations as reservation
  where reservation.id = p_reservation_id
  for update;

  if not found or v_reservation_customer_id <> v_customer_id then
    raise exception 'Reservation not found';
  end if;

  if v_reservation_status <> 'reserved' then
    raise exception 'Only reservations that have not entered can be cancelled';
  end if;

  if v_start_at is not null then
    select settings.cancellation_cutoff_minutes
    into v_cutoff_minutes
    from public.parking_settings as settings
    where settings.id = true;

    if v_cutoff_minutes is not null
      and clock_timestamp() >= v_start_at - make_interval(mins => v_cutoff_minutes) then
      raise exception 'This reservation is within the cancellation cutoff';
    end if;
  end if;

  update public.reservations
  set status = 'cancelled',
      cancelled_at = clock_timestamp()
  where id = p_reservation_id;

  return true;
end;
$$;

revoke all on function public.create_scheduled_reservation(uuid, uuid, timestamptz, timestamptz)
  from public, anon;
grant execute on function public.create_scheduled_reservation(uuid, uuid, timestamptz, timestamptz)
  to authenticated;

commit;
