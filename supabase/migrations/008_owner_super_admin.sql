-- =============================================================================
-- JT-Logement-RDC — 008_owner_super_admin.sql
-- Compte PROPRIÉTAIRE PRINCIPAL (SUPER ADMIN / OWNER)
--
-- Objectifs :
--   * un registre serveur public.app_owners, inaccessible via l'API
--     (anon/authenticated) : seul le SQL Editor / service_role peut l'écrire ;
--   * public.is_owner() : vrai UNIQUEMENT pour le(s) compte(s) enregistré(s)
--     dans app_owners (clé = auth.users.id, jamais l'e-mail du profil) ;
--   * publications GRATUITES et ILLIMITÉES pour l'owner : submit_free_listing
--     publie directement en ligne (statut active) sans consommer de crédit ;
--   * aucun paiement de publication pour l'owner : start_manual_payment refuse
--     explicitement la publication d'un owner ;
--   * les autres comptes conservent EXACTEMENT le quota de 2 publications
--     gratuites à vie puis le paiement de 5,00 USD ;
--   * l'owner est administrateur (profiles.role = 'admin' + statut actif), donc
--     il accède à toutes les fonctions admin (annonces, utilisateurs, paiements,
--     signalements, paramètres) via les politiques RLS et RPC existantes ;
--   * un utilisateur ne peut PAS devenir owner en modifiant son profil, son
--     rôle ou son e-mail : app_owners n'est pas modifiable par l'API et le
--     trigger guard_profile_update protège le compte owner.
--
-- Script IDEMPOTENT, sans suppression de données, sans changement de prix.
-- À exécuter dans Supabase > SQL Editor après 007_paiement_manuel.sql.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1) Registre des comptes OWNER
--    Aucune politique RLS + privilèges révoqués = invisible/inaccessible via
--    PostgREST (anon/authenticated). Seuls postgres et service_role y accèdent.
-- -----------------------------------------------------------------------------
create table if not exists public.app_owners (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null check (email = lower(email)),
  created_at timestamptz not null default now()
);

comment on table public.app_owners is
  'Comptes SUPER ADMIN / OWNER de JT-Logement-RDC. Gérée uniquement via SQL Editor ou service_role (aucun accès API anon/authenticated).';

alter table public.app_owners enable row level security;
revoke all on table public.app_owners from public, anon, authenticated;
grant select, insert, update, delete on table public.app_owners to service_role;

-- -----------------------------------------------------------------------------
-- 2) Helpers de sécurité
-- -----------------------------------------------------------------------------

-- Vrai uniquement pour le compte connecté présent dans app_owners.
create or replace function public.is_owner() returns boolean
language sql stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.app_owners where user_id = auth.uid()
  );
$$;

revoke execute on function public.is_owner() from public, anon;
grant execute on function public.is_owner() to authenticated;

-- L'owner est toujours administrateur, même si son profil était altéré.
-- (Les autres admins restent admin via profiles.role = 'admin' uniquement.)
create or replace function public.is_admin() returns boolean
language sql stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin' and status = 'active'
  ) or public.is_owner();
$$;

-- -----------------------------------------------------------------------------
-- 3) Protection du profil OWNER
--    Un autre administrateur (ou l'owner lui-même via l'API) ne peut pas
--    rétrograder, suspendre, dé-vérifier ni changer l'e-mail du compte owner.
--    Les autres champs (nom, téléphone, WhatsApp, commune…) restent modifiables.
-- -----------------------------------------------------------------------------
create or replace function public.guard_profile_update() returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists (select 1 from public.app_owners where user_id = old.id) then
    new.role := 'admin';
    new.status := 'active';
    new.verified := true;
    new.email := old.email;
    return new;
  end if;

  if not (public.is_admin() or public.is_service()) then
    new.role := old.role;
    new.status := old.status;
    new.verified := old.verified;
    new.email := old.email;
  end if;
  return new;
end $$;

-- -----------------------------------------------------------------------------
-- 4) Quota de publication
--    Réponse inchangée pour les comptes normaux (2 / à vie / jamais réinitialisé).
--    Réponse "unlimited" uniquement pour l'owner.
-- -----------------------------------------------------------------------------
create or replace function public.landlord_quota() returns json
language plpgsql stable
security definer
set search_path = public
as $$
declare
  v_used int;
begin
  if public.is_owner() then
    return json_build_object(
      'limit', null,
      'used', 0,
      'remaining', null,
      'resets_on', null,
      'unlimited', true
    );
  end if;

  select count(*)::int into v_used
  from public.free_listing_uses
  where user_id = auth.uid();

  return json_build_object(
    'limit', 2,
    'used', v_used,
    'remaining', greatest(0, 2 - v_used),
    'resets_on', null
  );
end $$;

-- -----------------------------------------------------------------------------
-- 5) Soumission / publication
--    - owner : publication immédiate en ligne, gratuite, SANS consommer de crédit
--      (aucune ligne dans free_listing_uses) et sans limite de nombre ;
--    - autres comptes : comportement 006 inchangé (2 gratuites à vie max, puis
--      FREE_LIMIT_REACHED, paiement 5 USD).
-- -----------------------------------------------------------------------------
create or replace function public.submit_free_listing(pid uuid) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  p public.properties;
  used int;
  v_owner boolean := false;
begin
  if v_uid is null then
    raise exception 'Connexion requise.';
  end if;

  -- Verrouille la ligne du profil le temps de la transaction : deux appels
  -- simultanés (double clic, appels API parallèles) sont traités l'un après
  -- l'autre et ne peuvent jamais dépasser 2 crédits gratuits.
  perform 1 from public.profiles where id = v_uid for update;

  select * into p from public.properties
  where id = pid and landlord_id = v_uid;
  if not found then
    raise exception 'Annonce introuvable.';
  end if;

  if p.status not in ('draft','rejected','expired') then
    raise exception 'Cette annonce ne peut pas être soumise pour le moment.';
  end if;

  v_owner := public.is_owner();

  if not exists (
    select 1 from public.profiles
    where id = v_uid and status = 'active' and (role = 'landlord' or v_owner)
  ) then
    raise exception 'Votre compte ne peut pas publier d''annonces.';
  end if;

  if not exists (
    select 1 from public.property_private
    where property_id = pid
      and btrim(exact_address) <> ''
      and btrim(phone) <> ''
      and btrim(whatsapp) <> ''
  ) then
    raise exception 'Veuillez compléter vos coordonnées privées avant de soumettre l''annonce.';
  end if;

  if not exists (select 1 from public.property_images where property_id = pid) then
    raise exception 'Veuillez ajouter au moins une photo avant de soumettre l''annonce.';
  end if;

  -- ---------------------------------------------------------------------------
  -- OWNER : publication immédiate, gratuite et illimitée
  -- ---------------------------------------------------------------------------
  if v_owner then
    perform set_config('app.bypass_guard', '1', true);
    update public.properties
    set status = 'active',
        reject_reason = null,
        published_at = coalesce(published_at, now()),
        expires_at = now() + interval '30 days',
        free_submitted_at = now(),
        is_free = true,
        author_name = coalesce(
          nullif(btrim((select full_name from public.profiles where id = v_uid)), ''),
          p.author_name,
          'Propriétaire'
        )
    where id = pid;
    perform set_config('app.bypass_guard', '0', true);

    -- Aucune écriture dans free_listing_uses : le quota à vie n'est pas consommé.
    return;
  end if;

  -- ---------------------------------------------------------------------------
  -- COMPTES NORMAUX : quota à vie de 2 publications gratuites (inchangé)
  -- ---------------------------------------------------------------------------
  select count(*) into used
  from public.free_listing_uses
  where user_id = v_uid;

  if used >= 2 then
    raise exception 'FREE_LIMIT_REACHED';
  end if;

  perform set_config('app.bypass_guard', '1', true);
  update public.properties
  set status = 'pending',
      reject_reason = null,
      free_submitted_at = now(),
      is_free = true
  where id = pid;
  perform set_config('app.bypass_guard', '0', true);

  -- Consomme le crédit gratuit (écriture réservée à cette fonction).
  insert into public.free_listing_uses (user_id, property_id)
  values (v_uid, pid);

  insert into public.notifications (user_id, title, body, link)
  values (
    v_uid,
    'Annonce gratuite soumise',
    p.title || ' est en attente de validation.',
    '/proprietaire/annonces'
  );

  -- Informe le propriétaire qu'il ne lui reste plus de publication gratuite.
  if used + 1 >= 2 then
    insert into public.notifications (user_id, title, body, link)
    values (
      v_uid,
      'Publications gratuites épuisées',
      'Vos 2 publications gratuites ont été utilisées. Les prochaines annonces seront payantes ($5).',
      '/proprietaire/annonces'
    );
  end if;

  insert into public.notifications (user_id, title, body, link)
  select id, 'Nouvelle annonce à valider', p.title, '/admin/annonces'
  from public.profiles
  where role = 'admin';
end $$;

-- -----------------------------------------------------------------------------
-- 6) Paiement manuel : l'owner ne paie jamais une publication
--    (prix inchangés : publication 5,00 USD / déblocage 1,00 USD)
-- -----------------------------------------------------------------------------
create or replace function public.start_manual_payment(p_type text, p_property_id uuid) returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_profile public.profiles;
  v_prop public.properties;
  v_amount numeric(10,2);
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'Connexion requise.';
  end if;

  select * into v_profile from public.profiles where id = v_uid;
  if not found then
    raise exception 'Connexion requise.';
  end if;

  if v_profile.status = 'suspended' then
    raise exception 'Votre compte ne peut pas effectuer de paiement.';
  end if;

  if p_type is null or p_type not in ('publication','unlock') then
    raise exception 'Requête invalide.';
  end if;

  -- Le compte owner publie gratuitement et sans limite : aucun paiement.
  if p_type = 'publication' and public.is_owner() then
    raise exception 'Votre compte propriétaire publie gratuitement et sans limite : aucun paiement n''est nécessaire.';
  end if;

  -- Prix fixes côté serveur : le client ne peut jamais les influencer.
  if p_type = 'publication' then
    v_amount := 5.00;
  else
    v_amount := 1.00;
  end if;

  select * into v_prop from public.properties where id = p_property_id;
  if not found then
    raise exception 'Annonce introuvable.';
  end if;

  if p_type = 'publication' then
    -- Publication d'annonce (30 jours)
    if v_profile.role <> 'landlord' or v_prop.landlord_id is distinct from v_uid then
      raise exception 'Cette annonce ne vous appartient pas.';
    end if;

    if v_prop.status not in ('draft','rejected','expired') then
      raise exception 'Cette annonce ne peut pas être payée pour le moment.';
    end if;

    if not exists (
      select 1 from public.property_private pp
      where pp.property_id = v_prop.id
        and btrim(pp.exact_address) <> ''
        and btrim(pp.phone) <> ''
        and btrim(pp.whatsapp) <> ''
    ) then
      raise exception 'Veuillez compléter vos coordonnées privées.';
    end if;

    if not exists (select 1 from public.property_images pi where pi.property_id = v_prop.id) then
      raise exception 'Veuillez ajouter au moins une photo.';
    end if;
  else
    -- Déblocage des coordonnées
    if v_profile.role <> 'tenant' then
      raise exception 'Seuls les comptes locataires peuvent débloquer les coordonnées.';
    end if;

    if coalesce(v_prop.is_demo, false) then
      raise exception 'Ceci est une annonce de démonstration. Les coordonnées ne sont pas en vente.';
    end if;

    if v_prop.status <> 'active' or v_prop.expires_at is null or v_prop.expires_at <= now() then
      raise exception 'Cette annonce n''est plus disponible.';
    end if;

    if exists (
      select 1 from public.property_unlocks u
      where u.user_id = v_uid and u.property_id = v_prop.id and u.status = 'unlocked'
    ) then
      raise exception 'Vous avez déjà débloqué cette annonce.';
    end if;
  end if;

  insert into public.payments (user_id, type, property_id, amount, currency, status, provider)
  values (v_uid, p_type, v_prop.id, v_amount, 'USD', 'pending', 'mobile_money')
  returning id into v_id;

  return json_build_object('payment_id', v_id, 'amount', v_amount, 'currency', 'USD');
end $$;

-- -----------------------------------------------------------------------------
-- 7) Gestion de TOUTES les annonces par l'owner/admin
--    Les politiques existantes autorisaient déjà l'admin à modifier/supprimer
--    n'importe quelle annonce. On étend de la même manière l'insertion et la
--    mise à jour des photos et des coordonnées privées, pour que l'owner puisse
--    réellement modifier une annonce qui ne lui appartient pas.
-- -----------------------------------------------------------------------------
drop policy if exists private_insert on public.property_private;
create policy private_insert on public.property_private
  for insert to authenticated with check (
    public.owns_property(property_id) or public.is_admin()
  );

drop policy if exists images_insert on public.property_images;
create policy images_insert on public.property_images
  for insert to authenticated with check (
    public.owns_property(property_id) or public.is_admin()
  );

drop policy if exists images_update on public.property_images;
create policy images_update on public.property_images
  for update to authenticated
  using (public.owns_property(property_id) or public.is_admin())
  with check (public.owns_property(property_id) or public.is_admin());

-- -----------------------------------------------------------------------------
-- 8) Droits d'exécution (rappel ; create or replace conserve les droits)
-- -----------------------------------------------------------------------------
revoke execute on function public.is_owner() from public, anon;
grant execute on function public.is_owner() to authenticated;

revoke execute on function public.landlord_quota() from public, anon;
grant execute on function public.landlord_quota() to authenticated;

revoke execute on function public.submit_free_listing(uuid) from public, anon;
grant execute on function public.submit_free_listing(uuid) to authenticated;

revoke execute on function public.start_manual_payment(text, uuid) from public, anon;
grant execute on function public.start_manual_payment(text, uuid) to authenticated;

revoke execute on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated;

-- Le registre owner n'est jamais modifiable via l'API.
revoke insert, update, delete, truncate on table public.app_owners from public, anon, authenticated;

-- =============================================================================
-- FIN — 008_owner_super_admin.sql
-- =============================================================================
