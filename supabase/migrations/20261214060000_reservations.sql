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
begin
  if v_customer_id is null
    or public.current_profile_role() is distinct from 'customer' then
    raise exception 'Only customer accounts can cancel reservations';
  end if;

  select reservation.customer_id, reservation.status
  into v_reservation_customer_id, v_reservation_status
  from public.reservations as reservation
  where reservation.id = p_reservation_id
  for update;

  if not found or v_reservation_customer_id <> v_customer_id then
    raise exception 'Reservation not found';
  end if;

  if v_reservation_status <> 'reserved' then
    raise exception 'Only reservations that have not entered can be cancelled';
  end if;

  update public.reservations
  set status = 'cancelled',
      cancelled_at = now()
  where id = p_reservation_id;

  return true;
end;
$$;

create or replace function public.prevent_active_slot_maintenance()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'maintenance'
    and exists (
      select 1
      from public.reservations as reservation
      where reservation.slot_id = new.id
        and reservation.status in ('reserved', 'occupied', 'awaiting_payment')
    ) then
    raise exception 'A slot with an active reservation cannot be marked for maintenance';
  end if;

  return new;
end;
$$;

create trigger prevent_maintenance_with_active_reservation
  before update of status on public.slots
  for each row execute function public.prevent_active_slot_maintenance();

revoke all on function public.create_reservation(uuid) from public, anon;
revoke all on function public.cancel_reservation(uuid) from public, anon;
grant execute on function public.create_reservation(uuid) to authenticated;
grant execute on function public.cancel_reservation(uuid) to authenticated;
