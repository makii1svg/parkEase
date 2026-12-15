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
      ) then 'reserved'
      else 'available'
    end
  from public.slots as slot
  order by slot.location_id, slot.code
$$;

revoke all on function public.get_public_slot_status() from public;
grant execute on function public.get_public_slot_status() to anon, authenticated;
