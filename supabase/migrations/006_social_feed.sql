-- =============================================================================
-- JT-Logement-RDC — 006_social_feed.sql
-- Fil social façon réseau social : likes, commentaires, partages,
-- 4 photos maximum par annonce, 2 publications gratuites par mois calendaire
-- (fuseau Africa/Kinshasa).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1) Colonnes auteur / compteurs / publication gratuite
--    (déjà présentes dans 001 pour un projet neuf ; IF NOT EXISTS = idempotent)
-- -----------------------------------------------------------------------------
alter table public.properties
  add column if not exists author_name text,
  add column if not exists comments int not null default 0,
  add column if not exists shares int not null default 0,
  add column if not exists free_submitted_at timestamptz,
  add column if not exists is_free boolean not null default false;

-- -----------------------------------------------------------------------------
-- 2) Maximum 4 photos par annonce
-- -----------------------------------------------------------------------------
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

drop trigger if exists property_images_limit on public.property_images;
create trigger property_images_limit
  before insert on public.property_images
  for each row execute function public.limit_images();

revoke execute on function public.limit_images() from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 3) Likes (distincts des favoris / enregistrements)
-- -----------------------------------------------------------------------------
create table if not exists public.property_likes (
  user_id uuid not null references public.profiles(id) on delete cascade,
  property_id uuid not null references public.properties(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, property_id)
);
alter table public.property_likes enable row level security;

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

-- Les compteurs sont protégés par guard_property_update : on pose le drapeau
-- de contournement le temps de la mise à jour interne.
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

drop trigger if exists property_likes_sync on public.property_likes;
create trigger property_likes_sync
  after insert or delete on public.property_likes
  for each row execute function public.sync_post_likes();

revoke execute on function public.sync_post_likes() from public, anon, authenticated;

-- Les favoris sont des « enregistrements » : ils ne modifient PAS le compteur
-- de likes (aucun trigger sur public.favorites). Sécurité si l'ancien trigger
-- existait encore :
drop trigger if exists favorites_likes on public.favorites;

-- -----------------------------------------------------------------------------
-- 4) Commentaires (à plat, sans réponses)
-- -----------------------------------------------------------------------------
create table if not exists public.property_comments (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  author_name text not null default '',
  body text not null check (char_length(body) between 1 and 500),
  created_at timestamptz not null default now()
);
create index if not exists property_comments_idx on public.property_comments (property_id, created_at);
alter table public.property_comments enable row level security;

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

-- Renseigne le nom de l'auteur et nettoie le texte avant insertion.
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

drop trigger if exists comments_prepare on public.property_comments;
create trigger comments_prepare
  before insert on public.property_comments
  for each row execute function public.prepare_comment();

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

drop trigger if exists comments_sync on public.property_comments;
create trigger comments_sync
  after insert or delete on public.property_comments
  for each row execute function public.sync_comments();

revoke execute on function public.prepare_comment() from public, anon, authenticated;
revoke execute on function public.sync_comments() from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 5) Partages
-- -----------------------------------------------------------------------------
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

grant execute on function public.increment_shares(uuid) to anon, authenticated;

-- -----------------------------------------------------------------------------
-- 6) Garde-fous finaux sur les annonces
--    (auteur = full_name du profil, compteurs et champs « gratuit » figés)
-- -----------------------------------------------------------------------------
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

-- -----------------------------------------------------------------------------
-- 7) Quota : 2 publications gratuites par mois calendaire (Africa/Kinshasa)
-- -----------------------------------------------------------------------------
create or replace function public.landlord_quota() returns json
language sql stable
security definer
set search_path = public
as $$
  with m as (
    select (date_trunc('month', now() at time zone 'Africa/Kinshasa') at time zone 'Africa/Kinshasa') as start
  )
  select json_build_object(
    'limit', 2,
    'used', (
      select count(*)
      from public.properties p, m
      where p.landlord_id = auth.uid()
        and p.free_submitted_at >= m.start
    ),
    'resets_on', (select (start + interval '1 month')::date from m)
  );
$$;

-- Soumet une annonce gratuitement (sans paiement) : 2 par mois maximum.
create or replace function public.submit_free_listing(pid uuid) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  p public.properties;
  used int;
  month_start timestamptz;
begin
  select * into p from public.properties
  where id = pid and landlord_id = auth.uid();
  if not found then
    raise exception 'Annonce introuvable.';
  end if;

  if p.status not in ('draft','rejected','expired') then
    raise exception 'Cette annonce ne peut pas être soumise pour le moment.';
  end if;

  if not exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'landlord' and status = 'active'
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

  month_start := date_trunc('month', now() at time zone 'Africa/Kinshasa') at time zone 'Africa/Kinshasa';
  select count(*) into used
  from public.properties
  where landlord_id = auth.uid()
    and free_submitted_at >= month_start
    and id <> pid;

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

  insert into public.notifications (user_id, title, body, link)
  values (
    auth.uid(),
    'Annonce gratuite soumise',
    p.title || ' est en attente de validation.',
    '/proprietaire/annonces'
  );

  insert into public.notifications (user_id, title, body, link)
  select id, 'Nouvelle annonce à valider', p.title, '/admin/annonces'
  from public.profiles
  where role = 'admin';
end $$;

-- -----------------------------------------------------------------------------
-- 8) Droits d'exécution
-- -----------------------------------------------------------------------------
revoke execute on function public.landlord_quota() from public, anon;
revoke execute on function public.submit_free_listing(uuid) from public, anon;
grant execute on function public.landlord_quota() to authenticated;
grant execute on function public.submit_free_listing(uuid) to authenticated;
