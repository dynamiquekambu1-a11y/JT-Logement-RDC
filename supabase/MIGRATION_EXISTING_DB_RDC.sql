-- =============================================================================
-- JT-Logement-RDC — MIGRATION_EXISTING_DB_RDC.sql
-- Mise à niveau d'une base Supabase EXISTANTE construite avec l'ancien schéma
-- sud-africain (profiles.university/city/preferred_location, properties.city/
-- suburb/university, rôles student, types de bien en anglais, tables favorites
-- et property_unlocks avec colonne student_id, paiements PayFast/ZAR, quota
-- mensuel « 2 publications gratuites par mois ») vers le schéma JT-Logement-RDC.
--
-- PRINCIPES :
--   * AUCUN DROP TABLE, AUCUNE SUPPRESSION DE DONNÉES MÉTIER.
--   * Les comptes, annonces, photos, paiements, déblocages, favoris, rapports,
--     notifications et journaux admin existants sont conservés.
--   * Les anciennes colonnes (profiles.university/city/preferred_location,
--     properties.city/suburb/university) sont conservées mais ne sont plus
--     obligatoires ni utilisées par l'application.
--   * Script IDEMPOTENT : peut être exécuté plusieurs fois sans erreur ni doublon.
--   * Ne contient PAS le seed de démonstration (003_seed_demo.sql) : aucune
--     annonce de démonstration n'est ajoutée.
--
-- À EXÉCUTER DANS : Supabase > SQL Editor > New query > coller TOUT ce fichier
-- > Run. (L'éditeur exécute le script dans une transaction : en cas d'erreur,
-- rien n'est modifié.)
--
-- CONVERSIONS DE DONNÉES EFFECTUÉES :
--   profiles.role 'student'                 -> 'tenant'
--   profiles.preferred_location             -> preferred_area (si vide)
--   profiles.city                           -> commune (uniquement si la valeur
--                                              correspond à l'une des 24 communes
--                                              de Kinshasa ; sinon inchangé)
--   properties.property_type (anglais)      -> équivalent français
--       Single room -> Chambre simple, Shared room -> Chambre partagée,
--       Apartment -> Appartement, House -> Maison,
--       Student residence -> Résidence, Bachelor room -> Studio
--   properties.city / suburb                -> commune / quartier :
--       * si city (ou suburb) correspond à une commune de Kinshasa, la commune
--         est renseignée et l'annonce garde son statut ;
--       * sinon (ancienne annonce hors Kinshasa, ex. Pietermaritzburg) :
--         commune = 'Kinshasa' (valeur de repli), quartier = ancien suburb,
--         landmark = ancien university, et si l'annonce était publique
--         (active/pending/approved) elle passe en 'draft' avec un motif
--         l'invitant à choisir la bonne commune. Ses données restent intactes.
--   properties.university                   -> landmark (si landmark vide)
--   payments : défauts currency 'USD' et provider 'mobile_money' pour les
--       NOUVEAUX paiements. Les anciens paiements (ZAR, payfast, etc.) sont
--       conservés tels quels (historique inchangé).
--   property_unlocks.student_id             -> user_id (données conservées)
--   favorites.student_id                    -> user_id (données conservées)
--   free_listing_uses : chaque annonce déjà publiée gratuitement (is_free)
--       consomme définitivement 1 crédit → 2 publications gratuites À VIE par
--       compte, jamais réinitialisées.
-- =============================================================================

begin;

-- Filet de sécurité : neutralise les garde-fous pour les mises à jour de données
-- effectuées par ce script (remis à '0' en fin de script).
select set_config('app.bypass_guard', '1', false);

-- =============================================================================
-- 1) Neutraliser temporairement les triggers hérités (recréés plus bas)
-- =============================================================================
drop trigger if exists guard_profile_update on public.profiles;
drop trigger if exists guard_property_update on public.properties;
drop trigger if exists guard_property_insert on public.properties;
drop trigger if exists favorites_likes on public.favorites;
drop function if exists public.sync_likes();

-- =============================================================================
-- 2) PROFILS : nouvelles colonnes, rôles student -> tenant, reprise des données
-- =============================================================================
alter table public.profiles add column if not exists commune text;
alter table public.profiles add column if not exists preferred_area text;
alter table public.profiles alter column role set default 'tenant';

do $mig$
begin
  -- preferred_location (ancien) -> preferred_area (nouveau), sans écraser l'existant
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'profiles' and column_name = 'preferred_location') then
    update public.profiles
       set preferred_area = nullif(btrim(preferred_location), '')
     where preferred_area is null
       and preferred_location is not null
       and btrim(preferred_location) <> '';
  end if;

  -- city (ancien) -> commune uniquement si la valeur est une commune de Kinshasa
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'profiles' and column_name = 'city') then
    update public.profiles p
       set commune = c.canonical
      from (values
        ('gombe','Gombe'), ('barumbu','Barumbu'), ('kinshasa','Kinshasa'), ('lingwala','Lingwala'),
        ('kintambo','Kintambo'), ('ngaliema','Ngaliema'), ('mont-ngafula','Mont-Ngafula'),
        ('bandalungwa','Bandalungwa'), ('kasa-vubu','Kasa-Vubu'), ('kalamu','Kalamu'),
        ('ngiri-ngiri','Ngiri-Ngiri'), ('bumbu','Bumbu'), ('makala','Makala'), ('selembao','Selembao'),
        ('lemba','Lemba'), ('ngaba','Ngaba'), ('matete','Matete'), ('limete','Limete'), ('kisenso','Kisenso'),
        ('kimbanseke','Kimbanseke'), ('maluku','Maluku'), ('masina','Masina'),
        ('n''djili','N''Djili'), ('n''sele','N''Sele')
      ) as c(lname, canonical)
     where p.commune is null
       and lower(btrim(p.city)) = c.lname;
  end if;
end $mig$;

-- Rôle : l'ancien CHECK n'acceptait pas 'tenant' et acceptait 'student'.
alter table public.profiles drop constraint if exists profiles_role_check;
update public.profiles set role = 'tenant' where role = 'student';
alter table public.profiles
  add constraint profiles_role_check check (role in ('landlord','tenant','admin'));

-- Inscription ouverte (équivalent de 005_open_signup.sql) : les comptes hérités
-- restés « en attente de vérification » sont activés et les e-mails non
-- confirmés sont marqués confirmés, comme sur une installation neuve.
update public.profiles set status = 'active' where status = 'pending_verification';
do $mig$
begin
  if to_regclass('auth.users') is not null then
    update auth.users set email_confirmed_at = now() where email_confirmed_at is null;
  end if;
end $mig$;

-- =============================================================================
-- 3) ANNONCES : colonnes RDC, conversion des types, reprise des localisations
-- =============================================================================
alter table public.properties
  add column if not exists currency text not null default 'USD',
  add column if not exists province text not null default 'Kinshasa',
  add column if not exists commune text,
  add column if not exists quartier text not null default '',
  add column if not exists landmark text,
  add column if not exists author_name text,
  add column if not exists comments int not null default 0,
  add column if not exists shares int not null default 0,
  add column if not exists free_submitted_at timestamptz,
  add column if not exists is_free boolean not null default false;

-- Les anciennes colonnes city/suburb étaient NOT NULL : les nouveaux formulaires
-- ne les renseignent plus. On retire la contrainte sans supprimer les colonnes.
do $mig$
begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'properties' and column_name = 'city') then
    execute 'alter table public.properties alter column city drop not null';
  end if;
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'properties' and column_name = 'suburb') then
    execute 'alter table public.properties alter column suburb drop not null';
  end if;
end $mig$;

-- Types de bien anglais -> types français attendus par le frontend et le CHECK.
-- L'ancienne contrainte CHECK n'accepte que les valeurs anglaises : on la retire
-- d'abord, on convertit les données, puis on la recrée avec les valeurs RDC.
alter table public.properties drop constraint if exists properties_property_type_check;

update public.properties
   set property_type = case property_type
     when 'Single room'       then 'Chambre simple'
     when 'Shared room'       then 'Chambre partagée'
     when 'Apartment'         then 'Appartement'
     when 'House'             then 'Maison'
     when 'Student residence' then 'Résidence'
     when 'Bachelor room'     then 'Studio'
     else property_type
   end
 where property_type in ('Single room','Shared room','Apartment','House','Student residence','Bachelor room');

-- Reprise des localisations héritées (city / suburb / university)
do $mig$
declare
  has_city boolean;
  has_suburb boolean;
  has_university boolean;
begin
  select exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'properties' and column_name = 'city') into has_city;
  select exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'properties' and column_name = 'suburb') into has_suburb;
  select exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'properties' and column_name = 'university') into has_university;

  if has_city and has_suburb then
    -- a) city correspond à une commune précise de Kinshasa. La valeur générique
    --    'Kinshasa' (souvent utilisée comme nom de ville/province) est exclue ici
    --    pour laisser suburb désigner la commune (étape b).
    update public.properties p
       set commune = c.canonical,
           quartier = case when btrim(coalesce(p.quartier, '')) = '' then btrim(coalesce(p.suburb, '')) else p.quartier end
      from (values
        ('gombe','Gombe'), ('barumbu','Barumbu'), ('lingwala','Lingwala'),
        ('kintambo','Kintambo'), ('ngaliema','Ngaliema'), ('mont-ngafula','Mont-Ngafula'),
        ('bandalungwa','Bandalungwa'), ('kasa-vubu','Kasa-Vubu'), ('kalamu','Kalamu'),
        ('ngiri-ngiri','Ngiri-Ngiri'), ('bumbu','Bumbu'), ('makala','Makala'), ('selembao','Selembao'),
        ('lemba','Lemba'), ('ngaba','Ngaba'), ('matete','Matete'), ('limete','Limete'), ('kisenso','Kisenso'),
        ('kimbanseke','Kimbanseke'), ('maluku','Maluku'), ('masina','Masina'),
        ('n''djili','N''Djili'), ('n''sele','N''Sele')
      ) as c(lname, canonical)
     where p.commune is null
       and lower(btrim(p.city)) = c.lname;

    -- b) sinon, suburb correspond à une commune de Kinshasa
    --    (couvre city = 'Kinshasa' + suburb = 'Lemba', etc.)
    update public.properties p
       set commune = c.canonical
      from (values
        ('gombe','Gombe'), ('barumbu','Barumbu'), ('kinshasa','Kinshasa'), ('lingwala','Lingwala'),
        ('kintambo','Kintambo'), ('ngaliema','Ngaliema'), ('mont-ngafula','Mont-Ngafula'),
        ('bandalungwa','Bandalungwa'), ('kasa-vubu','Kasa-Vubu'), ('kalamu','Kalamu'),
        ('ngiri-ngiri','Ngiri-Ngiri'), ('bumbu','Bumbu'), ('makala','Makala'), ('selembao','Selembao'),
        ('lemba','Lemba'), ('ngaba','Ngaba'), ('matete','Matete'), ('limete','Limete'), ('kisenso','Kisenso'),
        ('kimbanseke','Kimbanseke'), ('maluku','Maluku'), ('masina','Masina'),
        ('n''djili','N''Djili'), ('n''sele','N''Sele')
      ) as c(lname, canonical)
     where p.commune is null
       and lower(btrim(p.suburb)) = c.lname;

    -- c) localisation hors Kinshasa (ex. anciennes annonces de Pietermaritzburg) :
    --    valeur de repli valide + passage en brouillon si l'annonce était publique,
    --    afin de ne pas afficher une adresse sud-africaine comme étant à Kinshasa.
    --    Aucune donnée n'est supprimée : titre, description, photos, anciens champs
    --    city/suburb/university et historique restent intacts.
    update public.properties p
       set commune = 'Kinshasa',
           quartier = case when btrim(coalesce(p.quartier, '')) = '' then btrim(coalesce(p.suburb, '')) else p.quartier end,
           reject_reason = case when p.status in ('active','pending','approved')
                                then 'Ancienne annonce : commune de Kinshasa à préciser avant publication.'
                                else p.reject_reason end,
           status = case when p.status in ('active','pending','approved') then 'draft' else p.status end
     where p.commune is null;
  end if;

  -- university (ancien) -> landmark si landmark vide
  if has_university then
    update public.properties
       set landmark = btrim(university)
     where landmark is null
       and university is not null
       and btrim(university) <> '';
  end if;
end $mig$;

alter table public.properties alter column commune set not null;

alter table public.properties
  add constraint properties_property_type_check
  check (property_type in ('Chambre simple','Chambre partagée','Appartement','Maison','Studio','Résidence'));

alter table public.properties drop constraint if exists properties_commune_check;
alter table public.properties
  add constraint properties_commune_check check (commune in (
    'Gombe','Barumbu','Kinshasa','Lingwala','Kintambo','Ngaliema','Mont-Ngafula',
    'Bandalungwa','Kasa-Vubu','Kalamu','Ngiri-Ngiri','Bumbu','Makala','Selembao',
    'Lemba','Ngaba','Matete','Limete','Kisenso','Kimbanseke','Maluku','Masina',
    'N''Djili','N''Sele'
  ));

create index if not exists properties_commune_idx on public.properties (commune);

-- =============================================================================
-- 4) PAIEMENTS : défauts RDC pour les nouveaux paiements, historique inchangé
-- =============================================================================
alter table public.payments add column if not exists payer_phone text;
alter table public.payments alter column currency set default 'USD';
alter table public.payments alter column provider set default 'mobile_money';
create index if not exists payments_status_idx on public.payments (status, created_at desc);

-- =============================================================================
-- 5) DÉBLOCAGES & FAVORIS : student_id -> user_id (contenu conservé)
-- =============================================================================
do $mig$
begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'property_unlocks' and column_name = 'student_id')
     and not exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'property_unlocks' and column_name = 'user_id') then
    alter table public.property_unlocks rename column student_id to user_id;
  end if;
  if exists (select 1 from pg_constraint
             where conname = 'property_unlocks_student_id_property_id_key'
               and conrelid = 'public.property_unlocks'::regclass) then
    alter table public.property_unlocks
      rename constraint property_unlocks_student_id_property_id_key to property_unlocks_user_id_property_id_key;
  end if;
  if exists (select 1 from pg_constraint
             where conname = 'property_unlocks_student_id_fkey'
               and conrelid = 'public.property_unlocks'::regclass) then
    alter table public.property_unlocks
      rename constraint property_unlocks_student_id_fkey to property_unlocks_user_id_fkey;
  end if;

  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'favorites' and column_name = 'student_id')
     and not exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'favorites' and column_name = 'user_id') then
    alter table public.favorites rename column student_id to user_id;
  end if;
  if exists (select 1 from pg_constraint
             where conname = 'favorites_student_id_fkey'
               and conrelid = 'public.favorites'::regclass) then
    alter table public.favorites
      rename constraint favorites_student_id_fkey to favorites_user_id_fkey;
  end if;
end $mig$;

create index if not exists property_unlocks_property_idx on public.property_unlocks (property_id);

-- =============================================================================
-- 6) TABLES COMPLÉMENTAIRES (créées si absentes ; aucun effet sur l'existant)
-- =============================================================================
create table if not exists public.property_likes (
  user_id uuid not null references public.profiles(id) on delete cascade,
  property_id uuid not null references public.properties(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, property_id)
);

create table if not exists public.property_comments (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  author_name text not null default '',
  body text not null check (char_length(body) between 1 and 500),
  created_at timestamptz not null default now()
);
create index if not exists property_comments_idx on public.property_comments (property_id, created_at);

-- Registre immuable du quota À VIE : une ligne par publication gratuite consommée.
create table if not exists public.free_listing_uses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  property_id uuid references public.properties(id) on delete set null,
  used_at timestamptz not null default now()
);
create index if not exists free_listing_uses_user_idx on public.free_listing_uses (user_id);
alter table public.free_listing_uses enable row level security;

revoke all on table public.free_listing_uses from public, anon, authenticated;
grant select on table public.free_listing_uses to authenticated;

-- Reprise de l'existant (idempotent) : chaque annonce déjà publiée gratuitement
-- dans l'ancienne application consomme définitivement un crédit à vie.
insert into public.free_listing_uses (user_id, property_id, used_at)
select p.landlord_id, p.id, coalesce(p.free_submitted_at, p.created_at)
from public.properties p
where p.is_free = true
  and p.landlord_id is not null
  and p.free_submitted_at is not null
  and not exists (
    select 1 from public.free_listing_uses f
    where f.property_id = p.id and f.user_id = p.landlord_id
  );

-- =============================================================================
-- 7) FONCTIONS (versions RDC définitives)
-- =============================================================================
create or replace function public.is_service() returns boolean
language sql stable
set search_path = public
as $$
  select coalesce(auth.role(), '')::text = 'service_role';
$$;

create or replace function public.is_admin() returns boolean
language sql stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin' and status = 'active'
  );
$$;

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

create or replace function public.auto_confirm_user() returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.email_confirmed_at := coalesce(new.email_confirmed_at, now());
  return new;
end $$;

create or replace function public.guard_profile_update() returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not (public.is_admin() or public.is_service()) then
    new.role := old.role;
    new.status := old.status;
    new.verified := old.verified;
    new.email := old.email;
  end if;
  return new;
end $$;

create or replace function public.limit_images() returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (select count(*) from public.property_images where property_id = new.property_id) >= 4 then
    raise exception 'Une annonce ne peut pas contenir plus de 4 photos.';
  end if;
  return new;
end $$;

create or replace function public.notify_report() returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.notifications (user_id, title, body, link)
  select id, 'Annonce signalée', new.reason, '/admin/signalements'
  from public.profiles
  where role = 'admin';
  return new;
end $$;

create or replace function public.guard_property_insert() returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.is_admin() or public.is_service()
     or coalesce(current_setting('app.bypass_guard', true), '') = '1' then
    return new;
  end if;

  new.status := 'draft';
  new.views := 0;
  new.likes := 0;
  new.comments := 0;
  new.shares := 0;
  new.is_demo := false;
  new.published_at := null;
  new.expires_at := null;
  new.reject_reason := null;
  new.free_submitted_at := null;
  new.is_free := false;

  select full_name into new.author_name
  from public.profiles
  where id = new.landlord_id;

  return new;
end $$;

create or replace function public.guard_property_update() returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.is_admin() or public.is_service()
     or coalesce(current_setting('app.bypass_guard', true), '') = '1' then
    return new;
  end if;

  new.views := old.views;
  new.likes := old.likes;
  new.comments := old.comments;
  new.shares := old.shares;
  new.published_at := old.published_at;
  new.expires_at := old.expires_at;
  new.landlord_id := old.landlord_id;
  new.is_demo := old.is_demo;
  new.reject_reason := old.reject_reason;
  new.author_name := old.author_name;
  new.free_submitted_at := old.free_submitted_at;
  new.is_free := old.is_free;

  if new.status is distinct from old.status then
    -- Le propriétaire ne peut que : draft/rejected -> draft, ou active -> expired.
    if not ((old.status in ('draft','rejected') and new.status = 'draft')
         or (old.status = 'active' and new.status = 'expired')) then
      new.status := old.status;
    end if;
  end if;

  return new;
end $$;

create or replace function public.has_unlock(pid uuid) returns boolean
language sql stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.property_unlocks
    where property_id = pid and user_id = auth.uid() and status = 'unlocked'
  );
$$;

create or replace function public.owns_property(pid uuid) returns boolean
language sql stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.properties where id = pid and landlord_id = auth.uid()
  );
$$;

create or replace function public.is_public_property(pid uuid) returns boolean
language sql stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.properties
    where id = pid and status = 'active' and expires_at > now()
  );
$$;

create or replace function public.increment_views(pid uuid) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform set_config('app.bypass_guard', '1', true);
  update public.properties
  set views = views + 1
  where id = pid and status = 'active';
  perform set_config('app.bypass_guard', '0', true);
end $$;

create or replace function public.increment_shares(pid uuid) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform set_config('app.bypass_guard', '1', true);
  update public.properties
  set shares = shares + 1
  where id = pid and status = 'active';
  perform set_config('app.bypass_guard', '0', true);
end $$;

create or replace function public.sync_post_likes() returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform set_config('app.bypass_guard', '1', true);
  if tg_op = 'INSERT' then
    update public.properties set likes = likes + 1 where id = new.property_id;
  else
    update public.properties set likes = greatest(likes - 1, 0) where id = old.property_id;
  end if;
  perform set_config('app.bypass_guard', '0', true);
  return null;
end $$;

create or replace function public.prepare_comment() returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  select full_name into new.author_name from public.profiles where id = new.user_id;
  new.body := btrim(new.body);
  return new;
end $$;

create or replace function public.sync_comments() returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform set_config('app.bypass_guard', '1', true);
  if tg_op = 'INSERT' then
    update public.properties set comments = comments + 1 where id = new.property_id;
  else
    update public.properties set comments = greatest(comments - 1, 0) where id = old.property_id;
  end if;
  perform set_config('app.bypass_guard', '0', true);
  return null;
end $$;

create or replace function public.landlord_stats() returns json
language sql stable
security definer
set search_path = public
as $$
  select json_build_object(
    'total', count(*),
    'active', count(*) filter (where status = 'active' and expires_at > now()),
    'pending', count(*) filter (where status = 'pending'),
    'expired', count(*) filter (where status = 'expired' or (status = 'active' and expires_at <= now())),
    'likes', coalesce(sum(likes), 0),
    'views', coalesce(sum(views), 0),
    'unlocks', (
      select count(*)
      from public.property_unlocks u
      join public.properties p2 on p2.id = u.property_id
      where p2.landlord_id = auth.uid() and u.status = 'unlocked'
    )
  )
  from public.properties
  where landlord_id = auth.uid();
$$;

create or replace function public.admin_stats() returns json
language plpgsql stable
security definer
set search_path = public
as $$
declare
  res json;
begin
  if not public.is_admin() then
    raise exception 'forbidden';
  end if;

  select json_build_object(
    'tenants', (select count(*) from public.profiles where role = 'tenant'),
    'landlords', (select count(*) from public.profiles where role = 'landlord'),
    'properties', (select count(*) from public.properties),
    'available', (select count(*) from public.properties where status = 'active' and expires_at > now()),
    'unlocks', (select count(*) from public.property_unlocks where status = 'unlocked'),
    'revenue', coalesce((select sum(amount) from public.payments where status = 'paid'), 0),
    'revenue_publication', coalesce((select sum(amount) from public.payments where status = 'paid' and type = 'publication'), 0),
    'revenue_unlock', coalesce((select sum(amount) from public.payments where status = 'paid' and type = 'unlock'), 0),
    'pending_review', (select count(*) from public.properties where status = 'pending'),
    'open_reports', (select count(*) from public.reports where status = 'open'),
    'monthly', coalesce((
      select json_agg(m order by m.month) from (
        select
          to_char(date_trunc('month', paid_at), 'YYYY-MM') as month,
          coalesce(sum(amount) filter (where type = 'publication'), 0) as publication,
          coalesce(sum(amount) filter (where type = 'unlock'), 0) as unlock
        from public.payments
        where status = 'paid' and paid_at > now() - interval '6 months'
        group by 1
      ) m
    ), '[]'::json)
  ) into res;

  return res;
end $$;

create or replace function public.admin_set_property_status(pid uuid, new_status text, note text default null) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  p public.properties;
begin
  if not public.is_admin() then
    raise exception 'forbidden';
  end if;
  if new_status not in ('active','rejected','suspended','expired','pending') then
    raise exception 'Statut invalide.';
  end if;

  select * into p from public.properties where id = pid;
  if not found then
    raise exception 'Annonce introuvable.';
  end if;

  update public.properties set
    status = new_status,
    reject_reason = case when new_status = 'rejected' then note else null end,
    published_at = case when new_status = 'active' and published_at is null then now() else published_at end,
    expires_at = case when new_status = 'active' and (expires_at is null or expires_at <= now()) then now() + interval '30 days' else expires_at end
  where id = pid;

  insert into public.admin_logs (admin_id, action, target_type, target_id, details)
  values (auth.uid(), 'property_status', 'property', pid::text,
          json_build_object('from', p.status, 'to', new_status, 'note', note));

  if p.landlord_id is not null and new_status in ('active','rejected','suspended') then
    insert into public.notifications (user_id, title, body, link) values (
      p.landlord_id,
      case new_status
        when 'active' then 'Annonce approuvée'
        when 'rejected' then 'Annonce rejetée'
        else 'Annonce suspendue'
      end,
      p.title || coalesce(' — ' || note, ''),
      '/proprietaire/annonces'
    );
  end if;
end $$;

create or replace function public.admin_set_user_status(uid uuid, new_status text, make_verified boolean default null) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'forbidden';
  end if;
  if new_status not in ('active','suspended','pending_verification') then
    raise exception 'Statut invalide.';
  end if;

  update public.profiles
  set status = new_status,
      verified = coalesce(make_verified, verified)
  where id = uid and role <> 'admin';

  insert into public.admin_logs (admin_id, action, target_type, target_id, details)
  values (auth.uid(), 'user_status', 'user', uid::text,
          json_build_object('status', new_status, 'verified', make_verified));
end $$;

create or replace function public.admin_refund_payment(pay uuid) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  pm public.payments;
begin
  if not public.is_admin() then
    raise exception 'forbidden';
  end if;

  select * into pm from public.payments where id = pay and status = 'paid';
  if not found then
    raise exception 'Paiement non remboursable.';
  end if;

  update public.payments set status = 'refunded' where id = pay;

  if pm.type = 'unlock' then
    update public.property_unlocks set status = 'revoked' where payment_id = pay;
  end if;

  insert into public.admin_logs (admin_id, action, target_type, target_id, details)
  values (auth.uid(), 'refund', 'payment', pay::text,
          json_build_object('amount', pm.amount, 'type', pm.type));

  insert into public.notifications (user_id, title, body)
  values (pm.user_id, 'Paiement remboursé', '$' || pm.amount || ' vous a été remboursé.');
end $$;

create or replace function public.admin_resolve_report(rid uuid, new_status text) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'forbidden';
  end if;
  if new_status not in ('resolved','dismissed') then
    raise exception 'Statut invalide.';
  end if;

  update public.reports set status = new_status where id = rid;

  insert into public.admin_logs (admin_id, action, target_type, target_id, details)
  values (auth.uid(), 'report_' || new_status, 'report', rid::text, null);
end $$;

create or replace function public.expire_listings() returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  n int;
begin
  insert into public.notifications (user_id, title, body, link)
  select p.landlord_id, 'Annonce bientôt expirée',
         p.title || ' expire dans moins de 3 jours.', '/proprietaire/annonces'
  from public.properties p
  where p.status = 'active'
    and p.landlord_id is not null
    and p.expires_at between now() and now() + interval '3 days'
    and not exists (
      select 1 from public.notifications n
      where n.user_id = p.landlord_id
        and n.title = 'Annonce bientôt expirée'
        and n.body like p.title || '%'
        and n.created_at > now() - interval '4 days'
    );

  with e as (
    update public.properties
    set status = 'expired'
    where status = 'active' and expires_at <= now() and not is_demo
    returning id, landlord_id, title
  ), nf as (
    insert into public.notifications (user_id, title, body, link)
    select landlord_id, 'Annonce expirée',
           title || ' a expiré. Renouvelez-la pour la publier à nouveau.', '/proprietaire/annonces'
    from e
    where landlord_id is not null
  )
  select count(*) into n from e;

  return n;
end $$;

create or replace function public.admin_run_expiry() returns int
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'forbidden';
  end if;
  return public.expire_listings();
end $$;

-- Quota À VIE : { limit: 2, used, remaining, resets_on: null }
create or replace function public.landlord_quota() returns json
language sql stable
security definer
set search_path = public
as $$
  with u as (
    select count(*)::int as used
    from public.free_listing_uses
    where user_id = auth.uid()
  )
  select json_build_object(
    'limit', 2,
    'used', u.used,
    'remaining', greatest(0, 2 - u.used),
    'resets_on', null
  )
  from u;
$$;

-- Soumet une annonce gratuitement : 2 fois AU TOTAL et À VIE par compte.
create or replace function public.submit_free_listing(pid uuid) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  p public.properties;
  used int;
begin
  if v_uid is null then
    raise exception 'Connexion requise.';
  end if;

  -- Verrouille la ligne du profil : deux appels simultanés sont sérialisés.
  perform 1 from public.profiles where id = v_uid for update;

  select * into p from public.properties
  where id = pid and landlord_id = v_uid;
  if not found then
    raise exception 'Annonce introuvable.';
  end if;

  if p.status not in ('draft','rejected','expired') then
    raise exception 'Cette annonce ne peut pas être soumise pour le moment.';
  end if;

  if not exists (
    select 1 from public.profiles
    where id = v_uid and role = 'landlord' and status = 'active'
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

  insert into public.free_listing_uses (user_id, property_id)
  values (v_uid, pid);

  insert into public.notifications (user_id, title, body, link)
  values (
    v_uid,
    'Annonce gratuite soumise',
    p.title || ' est en attente de validation.',
    '/proprietaire/annonces'
  );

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

create or replace function public.admin_confirm_payment(pay uuid, ref text default null) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_pay public.payments;
  v_prop_id uuid;
  v_title text;
begin
  if not public.is_admin() then
    raise exception 'forbidden';
  end if;

  select * into v_pay from public.payments
  where id = pay and status = 'pending'
  for update;
  if not found then
    raise exception 'Paiement introuvable ou déjà traité.';
  end if;

  update public.payments
  set status = 'paid',
      paid_at = now(),
      provider_ref = coalesce(nullif(btrim(ref), ''), provider_ref)
  where id = pay;

  if v_pay.type = 'publication' then
    if v_pay.property_id is not null then
      update public.properties
      set status = 'pending', reject_reason = null
      where id = v_pay.property_id
      returning id, title into v_prop_id, v_title;

      if v_prop_id is not null then
        insert into public.notifications (user_id, title, body, link)
        values (
          v_pay.user_id,
          'Paiement de publication reçu',
          v_title || ' est en attente de validation.',
          '/proprietaire/annonces'
        );

        insert into public.notifications (user_id, title, body, link)
        select id, 'Nouvelle annonce à valider', v_title, '/admin/annonces'
        from public.profiles
        where role = 'admin';
      end if;
    end if;
  elsif v_pay.type = 'unlock' then
    if v_pay.property_id is not null then
      select id, title into v_prop_id, v_title
      from public.properties where id = v_pay.property_id;

      if v_prop_id is not null then
        insert into public.property_unlocks (user_id, property_id, payment_id, status)
        values (v_pay.user_id, v_pay.property_id, pay, 'unlocked')
        on conflict (user_id, property_id) do update
          set status = 'unlocked',
              payment_id = excluded.payment_id;

        insert into public.notifications (user_id, title, body, link)
        values (
          v_pay.user_id,
          'Paiement de $1 confirmé',
          v_title,
          '/locataire/debloques'
        );

        insert into public.notifications (user_id, title, body, link)
        values (
          v_pay.user_id,
          'Coordonnées débloquées',
          v_title,
          '/annonce/' || v_prop_id::text
        );
      end if;
    end if;
  end if;

  insert into public.admin_logs (admin_id, action, target_type, target_id, details)
  values (
    auth.uid(),
    'confirm_payment',
    'payment',
    pay::text,
    jsonb_build_object('amount', v_pay.amount, 'type', v_pay.type)
  );
end $$;

create or replace function public.admin_fail_payment(pay uuid) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_pay public.payments;
begin
  if not public.is_admin() then
    raise exception 'forbidden';
  end if;

  select * into v_pay from public.payments
  where id = pay and status = 'pending'
  for update;
  if not found then
    raise exception 'Paiement introuvable ou déjà traité.';
  end if;

  update public.payments set status = 'failed' where id = pay;

  insert into public.admin_logs (admin_id, action, target_type, target_id, details)
  values (
    auth.uid(),
    'fail_payment',
    'payment',
    pay::text,
    jsonb_build_object('amount', v_pay.amount, 'type', v_pay.type)
  );
end $$;

-- =============================================================================
-- 8) TRIGGERS (recréés avec les fonctions ci-dessus)
-- =============================================================================
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

drop trigger if exists auto_confirm_user on auth.users;
create trigger auto_confirm_user
  before insert on auth.users
  for each row execute function public.auto_confirm_user();

drop trigger if exists guard_profile_update on public.profiles;
create trigger guard_profile_update
  before update on public.profiles
  for each row execute function public.guard_profile_update();

drop trigger if exists reports_notify on public.reports;
create trigger reports_notify
  after insert on public.reports
  for each row execute function public.notify_report();

drop trigger if exists guard_property_insert on public.properties;
create trigger guard_property_insert
  before insert on public.properties
  for each row execute function public.guard_property_insert();

drop trigger if exists guard_property_update on public.properties;
create trigger guard_property_update
  before update on public.properties
  for each row execute function public.guard_property_update();

drop trigger if exists property_images_limit on public.property_images;
create trigger property_images_limit
  before insert on public.property_images
  for each row execute function public.limit_images();

drop trigger if exists property_likes_sync on public.property_likes;
create trigger property_likes_sync
  after insert or delete on public.property_likes
  for each row execute function public.sync_post_likes();

drop trigger if exists comments_prepare on public.property_comments;
create trigger comments_prepare
  before insert on public.property_comments
  for each row execute function public.prepare_comment();

drop trigger if exists comments_sync on public.property_comments;
create trigger comments_sync
  after insert or delete on public.property_comments
  for each row execute function public.sync_comments();

-- Les favoris sont des « enregistrements » : ils ne modifient PAS les likes.
drop trigger if exists favorites_likes on public.favorites;

-- =============================================================================
-- 9) ROW LEVEL SECURITY + POLITIQUES (définitions RDC)
-- =============================================================================
alter table public.profiles enable row level security;
alter table public.properties enable row level security;
alter table public.property_private enable row level security;
alter table public.property_images enable row level security;
alter table public.payments enable row level security;
alter table public.property_unlocks enable row level security;
alter table public.favorites enable row level security;
alter table public.reports enable row level security;
alter table public.notifications enable row level security;
alter table public.admin_logs enable row level security;
alter table public.property_likes enable row level security;
alter table public.property_comments enable row level security;
alter table public.free_listing_uses enable row level security;

drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles
  for select using (id = auth.uid() or public.is_admin());

drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles
  for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

drop policy if exists profiles_update_admin on public.profiles;
create policy profiles_update_admin on public.profiles
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists properties_select on public.properties;
create policy properties_select on public.properties
  for select using (
    (status = 'active' and expires_at > now())
    or landlord_id = auth.uid()
    or public.is_admin()
    or public.has_unlock(id)
  );

drop policy if exists properties_insert on public.properties;
create policy properties_insert on public.properties
  for insert to authenticated with check (
    (landlord_id = auth.uid()
      and exists (
        select 1 from public.profiles
        where id = auth.uid() and role = 'landlord' and status <> 'suspended'
      ))
    or public.is_admin()
  );

drop policy if exists properties_update on public.properties;
create policy properties_update on public.properties
  for update to authenticated
  using (landlord_id = auth.uid() or public.is_admin())
  with check (landlord_id = auth.uid() or public.is_admin());

drop policy if exists properties_delete on public.properties;
create policy properties_delete on public.properties
  for delete to authenticated using (
    (landlord_id = auth.uid() and status in ('draft','rejected','expired'))
    or public.is_admin()
  );

drop policy if exists private_select on public.property_private;
create policy private_select on public.property_private
  for select using (
    public.owns_property(property_id) or public.is_admin() or public.has_unlock(property_id)
  );

drop policy if exists private_insert on public.property_private;
create policy private_insert on public.property_private
  for insert to authenticated with check (public.owns_property(property_id));

drop policy if exists private_update on public.property_private;
create policy private_update on public.property_private
  for update to authenticated
  using (public.owns_property(property_id) or public.is_admin())
  with check (public.owns_property(property_id) or public.is_admin());

drop policy if exists images_select on public.property_images;
create policy images_select on public.property_images
  for select using (
    public.is_public_property(property_id) or public.owns_property(property_id)
    or public.is_admin() or public.has_unlock(property_id)
  );

drop policy if exists images_insert on public.property_images;
create policy images_insert on public.property_images
  for insert to authenticated with check (public.owns_property(property_id));

drop policy if exists images_update on public.property_images;
create policy images_update on public.property_images
  for update to authenticated
  using (public.owns_property(property_id))
  with check (public.owns_property(property_id));

drop policy if exists images_delete on public.property_images;
create policy images_delete on public.property_images
  for delete to authenticated using (public.owns_property(property_id) or public.is_admin());

drop policy if exists payments_select on public.payments;
create policy payments_select on public.payments
  for select using (user_id = auth.uid() or public.is_admin());

drop policy if exists unlocks_select on public.property_unlocks;
create policy unlocks_select on public.property_unlocks
  for select using (user_id = auth.uid() or public.is_admin());

drop policy if exists favorites_all on public.favorites;
create policy favorites_all on public.favorites
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists reports_insert on public.reports;
create policy reports_insert on public.reports
  for insert to authenticated with check (reporter_id = auth.uid());

drop policy if exists reports_select on public.reports;
create policy reports_select on public.reports
  for select using (reporter_id = auth.uid() or public.is_admin());

drop policy if exists reports_update on public.reports;
create policy reports_update on public.reports
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists notifications_select on public.notifications;
create policy notifications_select on public.notifications
  for select using (user_id = auth.uid());

drop policy if exists notifications_update on public.notifications;
create policy notifications_update on public.notifications
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists admin_logs_select on public.admin_logs;
create policy admin_logs_select on public.admin_logs
  for select using (public.is_admin());

drop policy if exists likes_select on public.property_likes;
create policy likes_select on public.property_likes
  for select using (user_id = auth.uid());

drop policy if exists likes_insert on public.property_likes;
create policy likes_insert on public.property_likes
  for insert to authenticated with check (
    user_id = auth.uid() and public.is_public_property(property_id)
  );

drop policy if exists likes_delete on public.property_likes;
create policy likes_delete on public.property_likes
  for delete to authenticated using (user_id = auth.uid());

drop policy if exists comments_select on public.property_comments;
create policy comments_select on public.property_comments
  for select using (
    public.is_public_property(property_id)
    or public.owns_property(property_id)
    or public.is_admin()
  );

drop policy if exists comments_insert on public.property_comments;
create policy comments_insert on public.property_comments
  for insert to authenticated with check (
    user_id = auth.uid()
    and public.is_public_property(property_id)
    and exists (
      select 1 from public.profiles
      where id = auth.uid() and status = 'active'
    )
  );

drop policy if exists comments_delete on public.property_comments;
create policy comments_delete on public.property_comments
  for delete to authenticated using (
    user_id = auth.uid() or public.owns_property(property_id) or public.is_admin()
  );

drop policy if exists free_listing_uses_select on public.free_listing_uses;
create policy free_listing_uses_select on public.free_listing_uses
  for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

-- =============================================================================
-- 10) STORAGE : bucket « property-images » + politiques (idempotent)
-- =============================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'property-images',
  'property-images',
  true,
  5242880,
  array['image/jpeg','image/png','image/webp']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "owners upload property images" on storage.objects;
create policy "owners upload property images" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'property-images'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "owners read own property images" on storage.objects;
create policy "owners read own property images" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'property-images'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "owners update property images" on storage.objects;
create policy "owners update property images" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'property-images'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'property-images'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "owners delete property images" on storage.objects;
create policy "owners delete property images" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'property-images'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "admins delete property images" on storage.objects;
create policy "admins delete property images" on storage.objects
  for delete to authenticated
  using (bucket_id = 'property-images' and public.is_admin());

-- =============================================================================
-- 11) DROITS D'EXÉCUTION
-- =============================================================================
-- Helpers utilisés dans les politiques RLS
grant execute on function public.is_service() to anon, authenticated;
grant execute on function public.is_admin() to anon, authenticated;
grant execute on function public.has_unlock(uuid) to anon, authenticated;
grant execute on function public.owns_property(uuid) to anon, authenticated;
grant execute on function public.is_public_property(uuid) to anon, authenticated;

-- Compteurs publics
grant execute on function public.increment_views(uuid) to anon, authenticated;
grant execute on function public.increment_shares(uuid) to anon, authenticated;

-- Fonctions de trigger : jamais appelables via l'API
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.auto_confirm_user() from public, anon, authenticated;
revoke execute on function public.notify_report() from public, anon, authenticated;
revoke execute on function public.limit_images() from public, anon, authenticated;
revoke execute on function public.guard_profile_update() from public, anon, authenticated;
revoke execute on function public.guard_property_insert() from public, anon, authenticated;
revoke execute on function public.guard_property_update() from public, anon, authenticated;
revoke execute on function public.sync_post_likes() from public, anon, authenticated;
revoke execute on function public.prepare_comment() from public, anon, authenticated;
revoke execute on function public.sync_comments() from public, anon, authenticated;

-- RPC réservées aux utilisateurs connectés
revoke execute on function public.landlord_stats() from public, anon;
grant execute on function public.landlord_stats() to authenticated;

revoke execute on function public.landlord_quota() from public, anon;
grant execute on function public.landlord_quota() to authenticated;

revoke execute on function public.submit_free_listing(uuid) from public, anon;
grant execute on function public.submit_free_listing(uuid) to authenticated;

revoke execute on function public.start_manual_payment(text, uuid) from public, anon;
grant execute on function public.start_manual_payment(text, uuid) to authenticated;

revoke execute on function public.admin_stats() from public, anon;
revoke execute on function public.admin_set_property_status(uuid, text, text) from public, anon;
revoke execute on function public.admin_set_user_status(uuid, text, boolean) from public, anon;
revoke execute on function public.admin_refund_payment(uuid) from public, anon;
revoke execute on function public.admin_resolve_report(uuid, text) from public, anon;
revoke execute on function public.admin_run_expiry() from public, anon;
revoke execute on function public.admin_confirm_payment(uuid, text) from public, anon;
revoke execute on function public.admin_fail_payment(uuid) from public, anon;

grant execute on function public.admin_stats() to authenticated;
grant execute on function public.admin_set_property_status(uuid, text, text) to authenticated;
grant execute on function public.admin_set_user_status(uuid, text, boolean) to authenticated;
grant execute on function public.admin_refund_payment(uuid) to authenticated;
grant execute on function public.admin_resolve_report(uuid, text) to authenticated;
grant execute on function public.admin_run_expiry() to authenticated;
grant execute on function public.admin_confirm_payment(uuid, text) to authenticated;
grant execute on function public.admin_fail_payment(uuid) to authenticated;

-- expire_listings : admin (via admin_run_expiry) ou pg_cron (service_role)
revoke execute on function public.expire_listings() from public, anon, authenticated;
grant execute on function public.expire_listings() to service_role;

-- =============================================================================
-- FIN
-- =============================================================================
select set_config('app.bypass_guard', '0', false);

commit;
