begin;

create table public.vehicles (
  id uuid primary key default extensions.gen_random_uuid(),
  owner_id uuid not null
    references public.profiles (user_id) on delete restrict,
  plate text not null check (plate ~ '^[A-Z0-9 -]{2,20}$'),
  make text check (make is null or length(make) <= 60),
  model text check (model is null or length(model) <= 60),
  vehicle_type text not null check (vehicle_type in ('car', 'motorcycle')),
  qr_payload text not null unique
    check (qr_payload ~ '^PWV-[A-F0-9]{32}$'),
  qr_token_hash text not null unique
    check (qr_token_hash ~ '^[a-f0-9]{64}$'),
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index vehicles_active_plate_key
  on public.vehicles (lower(plate))
  where deleted_at is null;

create index vehicles_owner_active_idx
  on public.vehicles (owner_id, created_at desc)
  where deleted_at is null;

create trigger vehicles_set_updated_at
  before update on public.vehicles
  for each row execute function public.set_updated_at();

alter table public.vehicles enable row level security;
grant select on public.vehicles to authenticated;

create policy "Customers can read their active vehicles"
  on public.vehicles
  for select
  to authenticated
  using (
    owner_id = (select auth.uid())
    and (select public.current_profile_role()) = 'customer'
    and deleted_at is null
  );

create table public.location_vehicle_rates (
  location_id uuid not null
    references public.locations (id) on delete restrict,
  vehicle_type text not null check (vehicle_type in ('car', 'motorcycle')),
  rate_php numeric(10, 2)
    check (rate_php is null or rate_php >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (location_id, vehicle_type)
);

create trigger location_vehicle_rates_set_updated_at
  before update on public.location_vehicle_rates
  for each row execute function public.set_updated_at();

alter table public.location_vehicle_rates enable row level security;
grant select on public.location_vehicle_rates to anon, authenticated;

create policy "Vehicle rates are publicly readable"
  on public.location_vehicle_rates
  for select
  to anon, authenticated
  using (true);

insert into public.location_vehicle_rates (
  location_id,
  vehicle_type,
  rate_php
)
select location.id, 'car', location.hourly_rate_php
from public.locations as location;

insert into public.location_vehicle_rates (
  location_id,
  vehicle_type,
  rate_php
)
select location.id, 'motorcycle', null
from public.locations as location;

create function public.create_location_vehicle_rates()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.location_vehicle_rates (
    location_id,
    vehicle_type,
    rate_php
  )
  values
    (new.id, 'car', new.hourly_rate_php),
    (new.id, 'motorcycle', null);
  return new;
end;
$$;

create trigger locations_create_vehicle_rates
  after insert on public.locations
  for each row execute function public.create_location_vehicle_rates();

create table public.parking_settings (
  id boolean primary key default true check (id),
  reservation_grace_period_minutes integer not null default 30
    check (reservation_grace_period_minutes >= 0),
  booking_window_days integer
    check (booking_window_days is null or booking_window_days >= 1),
  early_arrival_allowance_minutes integer
    check (
      early_arrival_allowance_minutes is null
      or early_arrival_allowance_minutes >= 0
    ),
  cancellation_cutoff_minutes integer
    check (
      cancellation_cutoff_minutes is null
      or cancellation_cutoff_minutes >= 0
    ),
  slot_limit integer not null default 20 check (slot_limit between 1 and 20),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger parking_settings_set_updated_at
  before update on public.parking_settings
  for each row execute function public.set_updated_at();

insert into public.parking_settings (id)
values (true);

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
    and reserved_at <= clock_timestamp() - make_interval(
      mins => (
        select settings.reservation_grace_period_minutes
        from public.parking_settings as settings
        where settings.id = true
      )
    );
end;
$$;

alter table public.parking_settings enable row level security;
grant select on public.parking_settings to authenticated;

create policy "Admins can read parking settings"
  on public.parking_settings
  for select
  to authenticated
  using ((select public.current_profile_role()) = 'admin');

create or replace function public.enforce_slot_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  existing_slot_count integer;
  configured_slot_limit integer;
begin
  perform 1
  from public.locations
  where id = new.location_id
  for update;

  if not found then
    raise exception 'Parking location not found';
  end if;

  select count(*)::integer
  into existing_slot_count
  from public.slots
  where location_id = new.location_id;

  if existing_slot_count >= 20 then
    raise exception 'A location cannot have more than 20 slots';
  end if;

  select settings.slot_limit
  into configured_slot_limit
  from public.parking_settings as settings
  where settings.id = true;

  if pg_trigger_depth() = 1
    and existing_slot_count >= coalesce(configured_slot_limit, 20) then
    raise exception 'The configured slot limit has been reached';
  end if;

  return new;
end;
$$;

create function public.create_customer_vehicle(
  p_plate text,
  p_make text,
  p_model text,
  p_vehicle_type text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner_id uuid := auth.uid();
  v_plate text := upper(btrim(p_plate));
  v_qr_payload text;
  v_vehicle_id uuid;
begin
  if v_owner_id is null
    or public.current_profile_role() is distinct from 'customer' then
    raise exception 'Only customers can manage vehicles';
  end if;

  if v_plate is null
    or v_plate !~ '^[A-Z0-9 -]{2,20}$'
    or p_vehicle_type is null
    or p_vehicle_type not in ('car', 'motorcycle')
    or (p_make is not null and length(btrim(p_make)) > 60)
    or (p_model is not null and length(btrim(p_model)) > 60) then
    raise exception 'Invalid vehicle details';
  end if;

  v_qr_payload :=
    'PWV-' || upper(encode(extensions.gen_random_bytes(16), 'hex'));

  insert into public.vehicles (
    owner_id,
    plate,
    make,
    model,
    vehicle_type,
    qr_payload,
    qr_token_hash
  )
  values (
    v_owner_id,
    v_plate,
    nullif(btrim(p_make), ''),
    nullif(btrim(p_model), ''),
    p_vehicle_type,
    v_qr_payload,
    encode(extensions.digest(v_qr_payload, 'sha256'), 'hex')
  )
  returning id into v_vehicle_id;

  return v_vehicle_id;
end;
$$;

create function public.update_customer_vehicle(
  p_vehicle_id uuid,
  p_plate text,
  p_make text,
  p_model text,
  p_vehicle_type text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner_id uuid := auth.uid();
  v_plate text := upper(btrim(p_plate));
begin
  if v_owner_id is null
    or public.current_profile_role() is distinct from 'customer' then
    raise exception 'Only customers can manage vehicles';
  end if;

  if v_plate is null
    or v_plate !~ '^[A-Z0-9 -]{2,20}$'
    or p_vehicle_type is null
    or p_vehicle_type not in ('car', 'motorcycle')
    or (p_make is not null and length(btrim(p_make)) > 60)
    or (p_model is not null and length(btrim(p_model)) > 60) then
    raise exception 'Invalid vehicle details';
  end if;

  update public.vehicles
  set plate = v_plate,
      make = nullif(btrim(p_make), ''),
      model = nullif(btrim(p_model), ''),
      vehicle_type = p_vehicle_type
  where id = p_vehicle_id
    and owner_id = v_owner_id
    and deleted_at is null;

  if not found then
    raise exception 'Vehicle not found';
  end if;

  return true;
end;
$$;

create function public.delete_customer_vehicle(p_vehicle_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner_id uuid := auth.uid();
begin
  if v_owner_id is null
    or public.current_profile_role() is distinct from 'customer' then
    raise exception 'Only customers can manage vehicles';
  end if;

  update public.vehicles
  set deleted_at = clock_timestamp()
  where id = p_vehicle_id
    and owner_id = v_owner_id
    and deleted_at is null;

  if not found then
    raise exception 'Vehicle not found';
  end if;

  return true;
end;
$$;

create function public.regenerate_customer_vehicle_qr(p_vehicle_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner_id uuid := auth.uid();
  v_qr_payload text :=
    'PWV-' || upper(encode(extensions.gen_random_bytes(16), 'hex'));
begin
  if v_owner_id is null
    or public.current_profile_role() is distinct from 'customer' then
    raise exception 'Only customers can manage vehicles';
  end if;

  update public.vehicles
  set qr_payload = v_qr_payload,
      qr_token_hash = encode(extensions.digest(v_qr_payload, 'sha256'), 'hex')
  where id = p_vehicle_id
    and owner_id = v_owner_id
    and deleted_at is null;

  if not found then
    raise exception 'Vehicle not found';
  end if;

  return v_qr_payload;
end;
$$;

create function public.set_location_vehicle_rate(
  p_location_id uuid,
  p_vehicle_type text,
  p_rate_php numeric
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null
    or public.current_profile_role() is distinct from 'admin' then
    raise exception 'Only admins can update vehicle rates';
  end if;

  if p_vehicle_type not in ('car', 'motorcycle')
    or p_rate_php is null
    or p_rate_php < 0
    or p_rate_php > 99999999.99 then
    raise exception 'Invalid vehicle rate';
  end if;

  insert into public.location_vehicle_rates (
    location_id,
    vehicle_type,
    rate_php
  )
  values (p_location_id, p_vehicle_type, p_rate_php)
  on conflict (location_id, vehicle_type)
  do update set rate_php = excluded.rate_php;

  if p_vehicle_type = 'car' then
    update public.locations
    set hourly_rate_php = p_rate_php
    where id = p_location_id;

    if not found then
      raise exception 'Parking location not found';
    end if;
  end if;

  return true;
end;
$$;

create function public.update_parking_settings(
  p_reservation_grace_period_minutes integer,
  p_booking_window_days integer,
  p_early_arrival_allowance_minutes integer,
  p_cancellation_cutoff_minutes integer,
  p_slot_limit integer
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null
    or public.current_profile_role() is distinct from 'admin' then
    raise exception 'Only admins can update parking settings';
  end if;

  update public.parking_settings
  set reservation_grace_period_minutes =
        p_reservation_grace_period_minutes,
      booking_window_days = p_booking_window_days,
      early_arrival_allowance_minutes = p_early_arrival_allowance_minutes,
      cancellation_cutoff_minutes = p_cancellation_cutoff_minutes,
      slot_limit = p_slot_limit
  where id = true;

  if not found then
    raise exception 'Parking settings are not initialized';
  end if;

  return true;
end;
$$;

revoke all on function public.create_customer_vehicle(text, text, text, text)
  from public, anon;
revoke all on function public.update_customer_vehicle(uuid, text, text, text, text)
  from public, anon;
revoke all on function public.delete_customer_vehicle(uuid) from public, anon;
revoke all on function public.regenerate_customer_vehicle_qr(uuid) from public, anon;
revoke all on function public.set_location_vehicle_rate(uuid, text, numeric)
  from public, anon;
revoke all on function public.update_parking_settings(integer, integer, integer, integer, integer)
  from public, anon;

grant execute on function public.create_customer_vehicle(text, text, text, text)
  to authenticated;
grant execute on function public.update_customer_vehicle(uuid, text, text, text, text)
  to authenticated;
grant execute on function public.delete_customer_vehicle(uuid) to authenticated;
grant execute on function public.regenerate_customer_vehicle_qr(uuid)
  to authenticated;
grant execute on function public.set_location_vehicle_rate(uuid, text, numeric)
  to authenticated;
grant execute on function public.update_parking_settings(integer, integer, integer, integer, integer)
  to authenticated;

commit;
