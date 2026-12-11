-- 1. Create a function that handles new user insertion
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (
    id,
    email,
    name,
    profession,
    company_name,
    job_role,
    phone,
    country,
    company_address,
    role,
    plan,
    token_balance,
    purchased_tokens,
    onboarding_completed,
    trial_start_date
  )
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'name', ''),
    coalesce(new.raw_user_meta_data->>'profession', new.raw_user_meta_data->>'job_role', ''),
    coalesce(new.raw_user_meta_data->>'company_name', ''),
    coalesce(new.raw_user_meta_data->>'job_role', new.raw_user_meta_data->>'profession', ''),
    coalesce(new.raw_user_meta_data->>'phone', ''),
    coalesce(new.raw_user_meta_data->>'country', ''),
    coalesce(new.raw_user_meta_data->>'company_address', ''),
    'user',
    'Free',
    1000,
    0,
    false,
    now()
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

-- 2. Attach the trigger to the auth.users table
drop trigger if exists on_auth_user_created on auth.users;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();
