-- Open sign-up: no email confirmation and no admin verification needed to create an account.
create or replace function public.auto_confirm_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.email_confirmed_at := coalesce(new.email_confirmed_at, now());
  return new;
end $$;
drop trigger if exists auto_confirm_user on auth.users;
create trigger auto_confirm_user before insert on auth.users
  for each row execute function public.auto_confirm_user();
revoke execute on function public.auto_confirm_user() from public, anon, authenticated;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare r text := coalesce(new.raw_user_meta_data->>'role', 'student');
begin
  if r not in ('landlord','student') then r := 'student'; end if;
  insert into public.profiles (id, role, full_name, email, phone, whatsapp, university, city, preferred_location, status)
  values (new.id, r, coalesce(new.raw_user_meta_data->>'full_name',''), new.email,
          new.raw_user_meta_data->>'phone', new.raw_user_meta_data->>'whatsapp',
          new.raw_user_meta_data->>'university', new.raw_user_meta_data->>'city',
          new.raw_user_meta_data->>'preferred_location', 'active');
  return new;
end $$;

-- existing accounts: confirm and activate
update auth.users set email_confirmed_at = now() where email_confirmed_at is null;
update public.profiles set status = 'active' where status = 'pending_verification';
