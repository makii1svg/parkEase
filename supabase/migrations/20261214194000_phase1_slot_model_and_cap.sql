begin;

alter table public.slots
  add column slot_type text not null default 'regular',
  add column floor text;

alter table public.slots
  add constraint slots_slot_type_check
  check (slot_type in ('regular', 'motorcycle', 'pwd'));

drop trigger if exists locations_must_have_twenty_slots on public.slots;
drop function if exists public.assert_twenty_slots_per_location();

create function public.enforce_slot_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  existing_slot_count integer;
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

  return new;
end;
$$;

create trigger enforce_location_slot_limit
  before insert on public.slots
  for each row execute function public.enforce_slot_limit();

commit;
