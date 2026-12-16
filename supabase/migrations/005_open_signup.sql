-- =============================================================================
-- JT-Logement-RDC — 005_open_signup.sql
-- Inscription ouverte : pas de confirmation d'e-mail, pas de vérification
-- préalable par un admin. Le compte est actif immédiatement.
-- =============================================================================

-- Confirme automatiquement l'e-mail à la création du compte.
create or replace function public.auto_confirm_user() returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.email_confirmed_at := coalesce(new.email_confirmed_at, now());
  return new;
end $$;

drop trigger if exists auto_confirm_user on auth.users;
create trigger auto_confirm_user
  before insert on auth.users
  for each row execute function public.auto_confirm_user();

revoke execute on function public.auto_confirm_user() from public, anon, authenticated;

-- Version finale de handle_new_user : rôle 'tenant' par défaut,
-- 'admin' ne peut jamais être auto-attribué, statut 'active' d'emblée,
-- et copie de commune / preferred_area depuis les métadonnées d'inscription.
create or replace function public.handle_new_user() returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text := coalesce(new.raw_user_meta_data->>'role', 'tenant');
begin
  if v_role not in ('landlord','tenant') then
    v_role := 'tenant';
  end if;

  insert into public.profiles (
    id, role, full_name, email, phone, whatsapp, commune, preferred_area, status
  )
  values (
    new.id,
    v_role,
    coalesce(new.raw_user_meta_data->>'full_name', ''),
    new.email,
    new.raw_user_meta_data->>'phone',
    new.raw_user_meta_data->>'whatsapp',
    nullif(btrim(coalesce(new.raw_user_meta_data->>'commune', '')), ''),
    nullif(btrim(coalesce(new.raw_user_meta_data->>'preferred_area', '')), ''),
    'active'
  )
  on conflict (id) do nothing;

  return new;
end $$;

-- Les comptes existants (si la migration est rejouée sur une base déjà peuplée)
-- sont confirmés et activés.
update auth.users set email_confirmed_at = now() where email_confirmed_at is null;
update public.profiles set status = 'active' where status = 'pending_verification';
