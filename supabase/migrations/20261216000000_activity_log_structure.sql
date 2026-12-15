begin;

alter table public.activity_logs
  add column if not exists action_type text,
  add column if not exists actor_name text,
  add column if not exists related_records jsonb not null default '{}'::jsonb,
  add column if not exists old_values jsonb not null default '{}'::jsonb,
  add column if not exists new_values jsonb not null default '{}'::jsonb;

update public.activity_logs
set action_type = case
  when action like 'payment.%' then 'payment'
  when action like 'checkin.%' or action like 'entry.%' then 'check-in'
  when action like 'checkout.%' or action like 'exit.%' then 'check-out'
  when action like 'reservation.%' then 'reservation'
  when action like 'attendant.%' or action like 'profile.%' then 'account'
  when action like 'parking_settings.%'
    or action like 'vehicle_rate.%'
    or action like 'location.%'
    or action like 'slot.%' then 'settings'
  else 'settings'
end
where action_type is null;

update public.activity_logs as log
set actor_name = profile.full_name
from public.profiles as profile
where log.actor_id = profile.user_id
  and log.actor_name is null;

create function public.record_structured_activity(
  p_action text,
  p_action_type text,
  p_entity_type text,
  p_entity_id uuid,
  p_related_records jsonb,
  p_old_values jsonb,
  p_new_values jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_id uuid := auth.uid();
  v_actor_role text;
  v_actor_name text;
  v_log_id uuid;
begin
  if v_actor_id is null then
    raise exception 'Only signed-in accounts can record activity';
  end if;

  select profile.role, profile.full_name
  into v_actor_role, v_actor_name
  from public.profiles as profile
  where profile.user_id = v_actor_id;

  if v_actor_role is null
    or v_actor_role not in ('admin', 'attendant', 'customer') then
    raise exception 'Only PARKWISE accounts can record activity';
  end if;

  if p_action is null
    or btrim(p_action) = ''
    or p_action_type is null
    or p_action_type not in (
      'payment',
      'check-in',
      'check-out',
      'reservation',
      'account',
      'settings'
    )
    or p_entity_type is null
    or btrim(p_entity_type) = '' then
    raise exception 'Invalid activity details';
  end if;

  insert into public.activity_logs (
    actor_id,
    actor_name,
    actor_role,
    action,
    action_type,
    entity_type,
    entity_id,
    details,
    related_records,
    old_values,
    new_values
  )
  values (
    v_actor_id,
    v_actor_name,
    v_actor_role,
    btrim(p_action),
    p_action_type,
    btrim(p_entity_type),
    p_entity_id,
    jsonb_build_object(
      'related_records', coalesce(p_related_records, '{}'::jsonb),
      'old_values', coalesce(p_old_values, '{}'::jsonb),
      'new_values', coalesce(p_new_values, '{}'::jsonb)
    ),
    coalesce(p_related_records, '{}'::jsonb),
    coalesce(p_old_values, '{}'::jsonb),
    coalesce(p_new_values, '{}'::jsonb)
  )
  returning id into v_log_id;

  return v_log_id;
end;
$$;

create or replace function public.record_activity_log(
  p_action text,
  p_entity_type text,
  p_entity_id uuid,
  p_details jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_action_type text;
begin
  v_action_type := case
    when p_action like 'payment.%' then 'payment'
    when p_action like 'checkin.%' or p_action like 'entry.%' then 'check-in'
    when p_action like 'checkout.%' or p_action like 'exit.%' then 'check-out'
    when p_action like 'reservation.%' then 'reservation'
    when p_action like 'attendant.%' or p_action like 'profile.%' then 'account'
    else 'settings'
  end;

  return public.record_structured_activity(
    p_action,
    v_action_type,
    p_entity_type,
    p_entity_id,
    coalesce(p_details, '{}'::jsonb),
    '{}'::jsonb,
    '{}'::jsonb
  );
end;
$$;

revoke all on function public.record_structured_activity(
  text,
  text,
  text,
  uuid,
  jsonb,
  jsonb,
  jsonb
) from public, anon;

grant execute on function public.record_structured_activity(
  text,
  text,
  text,
  uuid,
  jsonb,
  jsonb,
  jsonb
) to authenticated;

commit;
