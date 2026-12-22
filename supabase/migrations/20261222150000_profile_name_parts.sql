begin;

alter table public.profiles
  add column if not exists last_name text,
  add column if not exists middle_name text,
  add column if not exists first_name text;

create or replace function public.create_profile_for_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_last_name text := nullif(btrim(new.raw_user_meta_data ->> 'last_name'), '');
  v_middle_name text := nullif(btrim(new.raw_user_meta_data ->> 'middle_name'), '');
  v_first_name text := nullif(btrim(new.raw_user_meta_data ->> 'first_name'), '');
  v_full_name text;
begin
  v_full_name := nullif(
    concat_ws(' ', v_first_name, v_middle_name, v_last_name),
    ''
  );

  insert into public.profiles (
    user_id,
    email,
    full_name,
    last_name,
    middle_name,
    first_name
  )
  values (
    new.id,
    lower(new.email),
    coalesce(
      v_full_name,
      nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''),
      split_part(new.email, '@', 1)
    ),
    v_last_name,
    v_middle_name,
    v_first_name
  );

  return new;
end;
$$;

notify pgrst, 'reload schema';

commit;
