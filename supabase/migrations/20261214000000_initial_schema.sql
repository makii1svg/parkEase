create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  full_name text not null,
  role text not null default 'customer'
    check (role in ('admin', 'attendant', 'customer')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index profiles_email_case_insensitive_key
  on public.profiles (lower(email));

create table public.locations (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z0-9-]+$'),
  name text not null,
  address text not null check (address ilike '%Davao City%'),
  parking_type text not null,
  operating_hours text not null default 'To be configured',
  status text not null default 'closed'
    check (status in ('open', 'closed', 'maintenance')),
  photo_path text,
  hourly_rate_php numeric(10, 2) not null default 0
    check (hourly_rate_php >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.slots (
  id uuid primary key default gen_random_uuid(),
  location_id uuid not null references public.locations (id) on delete restrict,
  code text not null check (code ~ '^S(0[1-9]|1[0-9]|20)$'),
  status text not null default 'available'
    check (status in ('available', 'maintenance')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (location_id, code)
);

create table public.reservations (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.profiles (user_id) on delete restrict,
  slot_id uuid not null references public.slots (id) on delete restrict,
  reservation_code text not null unique,
  entry_token_hash text not null unique,
  entry_token_used_at timestamptz,
  status text not null default 'reserved'
    check (
      status in (
        'reserved',
        'occupied',
        'awaiting_payment',
        'completed',
        'cancelled',
        'expired'
      )
    ),
  hourly_rate_php numeric(10, 2) not null check (hourly_rate_php >= 0),
  fee_php numeric(10, 2) check (fee_php >= 0),
  reserved_at timestamptz not null default now(),
  entry_at timestamptz,
  exit_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    (
      status = 'reserved'
      and entry_at is null
      and exit_at is null
      and entry_token_used_at is null
      and fee_php is null
      and cancelled_at is null
    )
    or (
      status = 'occupied'
      and entry_at is not null
      and exit_at is null
      and entry_token_used_at is not null
      and fee_php is null
      and cancelled_at is null
    )
    or (
      status in ('awaiting_payment', 'completed')
      and entry_at is not null
      and exit_at is not null
      and fee_php is not null
      and entry_token_used_at is not null
      and cancelled_at is null
    )
    or (
      status = 'cancelled'
      and entry_at is null
      and exit_at is null
      and fee_php is null
      and cancelled_at is not null
    )
    or (
      status = 'expired'
      and entry_at is null
      and exit_at is null
      and fee_php is null
      and cancelled_at is null
    )
  )
);

create unique index reservations_one_active_per_slot
  on public.reservations (slot_id)
  where status in ('reserved', 'occupied', 'awaiting_payment');

create unique index reservations_one_active_per_customer
  on public.reservations (customer_id)
  where status in ('reserved', 'occupied', 'awaiting_payment');

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  reservation_id uuid not null unique
    references public.reservations (id) on delete restrict,
  attendant_id uuid not null references public.profiles (user_id) on delete restrict,
  amount_php numeric(10, 2) not null check (amount_php >= 0),
  method text not null check (method in ('cash', 'manual_card', 'other')),
  reference text,
  paid_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create function public.current_profile_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select profile.role
  from public.profiles as profile
  where profile.user_id = (select auth.uid())
$$;

create function public.create_profile_for_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (user_id, email, full_name)
  values (
    new.id,
    lower(new.email),
    coalesce(
      nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''),
      split_part(new.email, '@', 1)
    )
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.create_profile_for_new_user();

alter table public.profiles enable row level security;
alter table public.locations enable row level security;
alter table public.slots enable row level security;
alter table public.reservations enable row level security;
alter table public.payments enable row level security;

create function public.create_location_slots()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.slots (location_id, code)
  select new.id, 'S' || lpad(slot_number::text, 2, '0')
  from generate_series(1, 20) as generated_slots(slot_number);
  return new;
end;
$$;

create trigger on_location_created
  after insert on public.locations
  for each row execute function public.create_location_slots();

create function public.prevent_slot_reassignment()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.location_id <> old.location_id or new.code <> old.code then
    raise exception 'A slot location and code cannot be changed';
  end if;
  return new;
end;
$$;

create trigger prevent_slot_reassignment
  before update on public.slots
  for each row execute function public.prevent_slot_reassignment();

create function public.assert_twenty_slots_per_location()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  target_location_id uuid;
begin
  if tg_op = 'DELETE' then
    target_location_id := old.location_id;
  else
    target_location_id := new.location_id;
  end if;

  if exists (
    select 1
    from public.locations
    where id = target_location_id
  ) and (
    select count(*)
    from public.slots
    where location_id = target_location_id
  ) <> 20 then
    raise exception 'Each location must have exactly 20 slots';
  end if;
  return null;
end;
$$;

create constraint trigger locations_must_have_twenty_slots
  after insert or delete on public.slots
  deferrable initially deferred
  for each row execute function public.assert_twenty_slots_per_location();

create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

create trigger locations_set_updated_at
  before update on public.locations
  for each row execute function public.set_updated_at();

create trigger slots_set_updated_at
  before update on public.slots
  for each row execute function public.set_updated_at();

insert into public.locations (
  code,
  name,
  address,
  parking_type,
  status,
  hourly_rate_php
)
values
  (
    'CITY-PUBLIC',
    'City Public Parking',
    'Davao City, Philippines',
    'public',
    'closed',
    0
  ),
  (
    'COMMERCIAL-AREA',
    'Commercial Area Parking',
    'Davao City, Philippines',
    'surface lot',
    'closed',
    0
  ),
  (
    'CENTRAL-BUILDING',
    'Central Parking Building',
    'Davao City, Philippines',
    'parking building',
    'closed',
    0
  );

grant execute on function public.current_profile_role() to anon, authenticated;
grant select on public.profiles to authenticated;
grant select, insert, update on public.locations to authenticated;
grant select, update on public.slots to authenticated;
grant select on public.reservations, public.payments to authenticated;
grant select on public.locations, public.slots to anon;

create policy "Profiles are visible to their owner and admins"
  on public.profiles
  for select
  to authenticated
  using (
    user_id = (select auth.uid())
    or (select public.current_profile_role()) = 'admin'
  );

create policy "Locations are publicly readable"
  on public.locations
  for select
  to anon, authenticated
  using (true);

create policy "Admins can manage locations"
  on public.locations
  for all
  to authenticated
  using ((select public.current_profile_role()) = 'admin')
  with check ((select public.current_profile_role()) = 'admin');

create policy "Slots are publicly readable"
  on public.slots
  for select
  to anon, authenticated
  using (true);

create policy "Admins can update slot status"
  on public.slots
  for update
  to authenticated
  using ((select public.current_profile_role()) = 'admin')
  with check ((select public.current_profile_role()) = 'admin');

create policy "Customers and staff can read permitted reservations"
  on public.reservations
  for select
  to authenticated
  using (
    customer_id = (select auth.uid())
    or (select public.current_profile_role()) in ('admin', 'attendant')
  );

create policy "Customers and staff can read permitted payments"
  on public.payments
  for select
  to authenticated
  using (
    (select public.current_profile_role()) in ('admin', 'attendant')
    or exists (
      select 1
      from public.reservations as reservation
      where reservation.id = reservation_id
        and reservation.customer_id = (select auth.uid())
    )
  );

insert into storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
)
values (
  'parking-lots',
  'parking-lots',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

grant select on storage.objects to anon, authenticated;
grant insert, update, delete on storage.objects to authenticated;

create policy "Parking lot photos are publicly readable"
  on storage.objects
  for select
  to anon, authenticated
  using (bucket_id = 'parking-lots');

create policy "Admins can manage parking lot photos"
  on storage.objects
  for all
  to authenticated
  using (
    bucket_id = 'parking-lots'
    and (select public.current_profile_role()) = 'admin'
  )
  with check (
    bucket_id = 'parking-lots'
    and (select public.current_profile_role()) = 'admin'
  );
