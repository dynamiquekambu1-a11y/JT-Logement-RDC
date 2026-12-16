-- =============================================================================
-- JT-Logement-RDC — SETUP_OWNER_SUPER_ADMIN.sql
-- Active les privilèges PROPRIÉTAIRE PRINCIPAL (SUPER ADMIN / OWNER) pour le
-- compte : dynamiquekambu1@gmail.com
--
-- PRÉREQUIS :
--   1. Avoir exécuté supabase/migrations/008_owner_super_admin.sql
--      (crée la table public.app_owners et les fonctions is_owner / quota).
--   2. Avoir créé le compte dans l'application (page /inscription) ou dans
--      Supabase > Authentication > Users, avec EXACTEMENT cet e-mail.
--
-- SÉCURITÉ :
--   * Le privilège est lié à l'identifiant auth.users.id (UUID), pas au texte
--     de l'e-mail du profil : modifier son profil/e-mail ne donne jamais owner.
--   * La table app_owners n'est pas accessible via l'API (anon/authenticated).
--   * Le script est IDEMPOTENT : on peut le relancer sans doublon.
--   * Il ne supprime aucune donnée et ne touche ni aux prix ni aux annonces.
--   * Si le compte n'existe pas encore, le script s'arrête sans rien modifier.
--
-- À EXÉCUTER DANS : Supabase > SQL Editor > New query > coller tout ce fichier
-- > Run. Relisez ensuite le résultat affiché en bas (rôle = admin, is_owner).
-- =============================================================================

do $$
declare
  v_email text := 'dynamiquekambu1@gmail.com';
  v_uid uuid;
  v_count int;
begin
  -- Le mécanisme owner doit avoir été installé par la migration 008.
  if to_regclass('public.app_owners') is null
     or to_regprocedure('public.is_owner()') is null then
    raise exception 'Exécutez d''abord supabase/migrations/008_owner_super_admin.sql, puis relancez ce script.';
  end if;

  -- Retrouve le compte Auth par e-mail (insensible à la casse).
  select count(*)
    into v_count
  from auth.users
  where lower(email) = lower(v_email);

  if v_count = 0 then
    raise exception 'Aucun compte trouvé pour %. Créez d''abord le compte via /inscription (ou Supabase > Authentication > Users), puis relancez ce script. Aucune modification n''a été effectuée.', v_email;
  end if;

  if v_count > 1 then
    raise exception 'Plusieurs comptes utilisent l''e-mail % : vérifiez auth.users avant de continuer. Aucune modification n''a été effectuée.', v_email;
  end if;

  select id into v_uid
  from auth.users
  where lower(email) = lower(v_email)
  limit 1;

  -- Au cas où le profil n'aurait pas été créé par le trigger d'inscription.
  insert into public.profiles (id, role, full_name, email, phone, whatsapp, status, verified)
  select
    u.id,
    'admin',
    coalesce(nullif(btrim(u.raw_user_meta_data->>'full_name'), ''), 'Propriétaire JT-Logement-RDC'),
    u.email,
    u.raw_user_meta_data->>'phone',
    u.raw_user_meta_data->>'whatsapp',
    'active',
    true
  from auth.users u
  where u.id = v_uid
  on conflict (id) do nothing;

  -- Enregistre le compte comme OWNER (clé = UUID Auth, pas l'e-mail du profil).
  insert into public.app_owners (user_id, email)
  values (v_uid, lower(v_email))
  on conflict (user_id) do update set email = excluded.email;

  -- Promeut le profil en administrateur actif et vérifié.
  -- Le trigger guard_profile_update protège ensuite ce compte contre toute
  -- rétrogradation/suspension effectuée via l'API, même par un autre admin.
  update public.profiles
  set role = 'admin',
      status = 'active',
      verified = true
  where id = v_uid;

  raise notice 'Compte % promu SUPER ADMIN / OWNER (uid %). Publications gratuites illimitées, aucun paiement de publication.', v_email, v_uid;
end $$;

-- Vérification lisible du résultat.
select
  o.user_id,
  o.email as owner_email,
  p.role,
  p.status,
  p.verified,
  o.created_at as owner_since,
  (select count(*) from public.app_owners) as total_owners
from public.app_owners o
join public.profiles p on p.id = o.user_id
where o.email = lower('dynamiquekambu1@gmail.com');
