begin;

alter table public.reservations
  add column if not exists cancellation_reason text;

alter table public.payments
  add column if not exists voided_at timestamptz,
  add column if not exists voided_by uuid
    references public.profiles (user_id) on delete set null,
  add column if not exists void_reason text,
  add column if not exists replacement_for_id uuid
    references public.payments (id) on delete restrict;

alter table public.payments
  drop constraint if exists payments_reservation_id_key;

create unique index payments_one_active_per_reservation
  on public.payments (reservation_id)
  where voided_at is null;

create table public.activity_logs (
  id uuid primary key default extensions.gen_random_uuid(),
  actor_id uuid references public.profiles (user_id) on delete set null,
  actor_role text,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.activity_logs enable row level security;
grant select on public.activity_logs to authenticated;

create policy "Admins can read activity logs"
  on public.activity_logs
  for select
  to authenticated
  using ((select public.current_profile_role()) = 'admin');

create policy "Admins can read all vehicles"
  on public.vehicles
  for select
  to authenticated
  using ((select public.current_profile_role()) = 'admin');

create function public.record_activity_log(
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
  v_actor_id uuid := auth.uid();
  v_actor_role text;
  v_log_id uuid;
begin
  if v_actor_id is null
    or public.current_profile_role() is distinct from 'admin' then
    raise exception 'Only admins can record activity logs';
  end if;

  if p_action is null
    or btrim(p_action) = ''
    or p_entity_type is null
    or btrim(p_entity_type) = '' then
    raise exception 'Invalid activity log details';
  end if;

  v_actor_role := public.current_profile_role();

  insert into public.activity_logs (
    actor_id,
    actor_role,
    action,
    entity_type,
    entity_id,
    details
  )
  values (
    v_actor_id,
    v_actor_role,
    btrim(p_action),
    btrim(p_entity_type),
    p_entity_id,
    coalesce(p_details, '{}'::jsonb)
  )
  returning id into v_log_id;

  return v_log_id;
end;
$$;

create function public.cancel_reservation_by_admin(
  p_reservation_id uuid,
  p_reason text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin_id uuid := auth.uid();
  v_reason text := nullif(btrim(p_reason), '');
  v_status text;
  v_entry_at timestamptz;
begin
  if v_admin_id is null
    or public.current_profile_role() is distinct from 'admin' then
    raise exception 'Only admins can cancel reservations';
  end if;

  if v_reason is null or length(v_reason) > 500 then
    raise exception 'Enter a cancellation reason of 500 characters or fewer';
  end if;

  select reservation.status, reservation.entry_at
  into v_status, v_entry_at
  from public.reservations as reservation
  where reservation.id = p_reservation_id
  for update;

  if not found then
    raise exception 'Reservation not found';
  end if;

  if v_status <> 'reserved' or v_entry_at is not null then
    raise exception 'Only reservations that have not entered can be cancelled';
  end if;

  update public.reservations
  set status = 'cancelled',
      cancelled_at = clock_timestamp(),
      cancellation_reason = v_reason
  where id = p_reservation_id;

  perform public.record_activity_log(
    'reservation.cancelled',
    'reservation',
    p_reservation_id,
    jsonb_build_object('reason', v_reason)
  );

  return true;
end;
$$;

create function public.void_payment(
  p_payment_id uuid,
  p_reason text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin_id uuid := auth.uid();
  v_reason text := nullif(btrim(p_reason), '');
  v_reservation_id uuid;
  v_voided_at timestamptz;
begin
  if v_admin_id is null
    or public.current_profile_role() is distinct from 'admin' then
    raise exception 'Only admins can void payments';
  end if;

  if v_reason is null or length(v_reason) > 500 then
    raise exception 'Enter a void reason of 500 characters or fewer';
  end if;

  select payment.reservation_id, payment.voided_at
  into v_reservation_id, v_voided_at
  from public.payments as payment
  where payment.id = p_payment_id
  for update;

  if not found then
    raise exception 'Payment not found';
  end if;

  if v_voided_at is not null then
    raise exception 'Payment has already been voided';
  end if;

  update public.payments
  set voided_at = clock_timestamp(),
      voided_by = v_admin_id,
      void_reason = v_reason
  where id = p_payment_id;

  update public.reservations
  set status = 'awaiting_payment'
  where id = v_reservation_id
    and status = 'completed';

  perform public.record_activity_log(
    'payment.voided',
    'payment',
    p_payment_id,
    jsonb_build_object('reason', v_reason, 'reservation_id', v_reservation_id)
  );

  return true;
end;
$$;

create function public.record_replacement_payment(
  p_voided_payment_id uuid,
  p_method text,
  p_reference text
)
returns table (
  created_payment_id uuid,
  created_amount_php numeric,
  created_method text,
  created_paid_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin_id uuid := auth.uid();
  v_method text := lower(btrim(p_method));
  v_reference text := nullif(btrim(p_reference), '');
  v_reservation_id uuid;
  v_voided_at timestamptz;
  v_fee_php numeric;
  v_payment_id uuid;
  v_paid_at timestamptz;
begin
  if v_admin_id is null
    or public.current_profile_role() is distinct from 'admin' then
    raise exception 'Only admins can replace voided payments';
  end if;

  if v_method is null
    or v_method not in ('cash', 'manual_card', 'other') then
    raise exception 'Invalid payment method';
  end if;

  if v_reference is not null and length(v_reference) > 255 then
    raise exception 'Payment reference is too long';
  end if;

  select payment.reservation_id, payment.voided_at
  into v_reservation_id, v_voided_at
  from public.payments as payment
  where payment.id = p_voided_payment_id
  for update;

  if not found or v_voided_at is null then
    raise exception 'Voided payment not found';
  end if;

  if exists (
    select 1
    from public.payments as payment
    where payment.reservation_id = v_reservation_id
      and payment.voided_at is null
  ) then
    raise exception 'An active payment already exists for this reservation';
  end if;

  select reservation.fee_php
  into v_fee_php
  from public.reservations as reservation
  where reservation.id = v_reservation_id
    and reservation.status = 'awaiting_payment'
  for update;

  if not found or v_fee_php is null then
    raise exception 'The reservation is not ready for replacement payment';
  end if;

  v_paid_at := clock_timestamp();

  insert into public.payments (
    reservation_id,
    attendant_id,
    amount_php,
    method,
    reference,
    paid_at,
    replacement_for_id
  )
  values (
    v_reservation_id,
    v_admin_id,
    v_fee_php,
    v_method,
    v_reference,
    v_paid_at,
    p_voided_payment_id
  )
  returning id into v_payment_id;

  update public.reservations
  set status = 'completed'
  where id = v_reservation_id;

  perform public.record_activity_log(
    'payment.replaced',
    'payment',
    v_payment_id,
    jsonb_build_object(
      'voided_payment_id',
      p_voided_payment_id,
      'reservation_id',
      v_reservation_id
    )
  );

  return query
  select v_payment_id, v_fee_php, v_method, v_paid_at;
end;
$$;

revoke all on function public.record_activity_log(text, text, uuid, jsonb)
  from public, anon;
revoke all on function public.cancel_reservation_by_admin(uuid, text)
  from public, anon;
revoke all on function public.void_payment(uuid, text) from public, anon;
revoke all on function public.record_replacement_payment(uuid, text, text)
  from public, anon;

grant execute on function public.record_activity_log(text, text, uuid, jsonb)
  to authenticated;
grant execute on function public.cancel_reservation_by_admin(uuid, text)
  to authenticated;
grant execute on function public.void_payment(uuid, text) to authenticated;
grant execute on function public.record_replacement_payment(uuid, text, text)
  to authenticated;

commit;
