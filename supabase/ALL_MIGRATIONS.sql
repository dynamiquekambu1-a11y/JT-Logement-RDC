-- =============================================================================
-- JT-Logement-RDC — Toutes les migrations dans l'ordre (001 à 008)
-- À coller dans le SQL Editor Supabase d'un projet NEUF, puis exécuter une fois.
-- (Vous pouvez aussi exécuter chaque fichier séparément dans l'ordre.)
-- =============================================================================

-- #############################################################################
-- ### 001_schema.sql
-- #############################################################################

-- =============================================================================
-- JT-Logement-RDC — 001_schema.sql
-- Marketplace de logement à Kinshasa (RDC).
-- Schéma de base, sécurité (RLS), triggers de garde et fonctions RPC de base.
-- À exécuter en premier dans le SQL Editor d'un projet Supabase NEUF.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Helpers
-- -----------------------------------------------------------------------------
create or replace function public.is_service() returns boolean
language sql stable
set search_path = public
as $$
  select coalesce(auth.role(), '')::text = 'service_role';
$$;

-- -----------------------------------------------------------------------------
-- profiles (1 ligne par utilisateur auth.users)
-- -----------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'tenant' check (role in ('landlord','tenant','admin')),
  full_name text not null default '',
  email text,
  phone text,
  whatsapp text,
  commune text,
  preferred_area text,
  status text not null default 'active' check (status in ('active','suspended','pending_verification')),
  verified boolean not null default false,
  created_at timestamptz not null default now()
);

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

-- Création automatique du profil à l'inscription.
-- Le rôle ne peut être que 'landlord' ou 'tenant' : un utilisateur ne peut
-- jamais s'attribuer le rôle 'admin'.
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

  insert into public.profiles (id, role, full_name, email, phone, whatsapp, status)
  values (
    new.id,
    v_role,
    coalesce(new.raw_user_meta_data->>'full_name', ''),
    new.email,
    new.raw_user_meta_data->>'phone',
    new.raw_user_meta_data->>'whatsapp',
    'active'
  )
  on conflict (id) do nothing;

  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Un utilisateur ne peut pas s'auto-promouvoir ni se vérifier lui-même.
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

drop trigger if exists guard_profile_update on public.profiles;
create trigger guard_profile_update
  before update on public.profiles
  for each row execute function public.guard_profile_update();

-- -----------------------------------------------------------------------------
-- properties (annonces)
-- -----------------------------------------------------------------------------
create table if not exists public.properties (
  id uuid primary key default gen_random_uuid(),
  landlord_id uuid references public.profiles(id) on delete cascade,
  title text not null,
  property_type text not null check (property_type in ('Chambre simple','Chambre partagée','Appartement','Maison','Studio','Résidence')),
  monthly_rent numeric(10,2) not null check (monthly_rent > 0),
  currency text not null default 'USD',
  province text not null default 'Kinshasa',
  commune text not null check (commune in (
    'Gombe','Barumbu','Kinshasa','Lingwala','Kintambo','Ngaliema','Mont-Ngafula',
    'Bandalungwa','Kasa-Vubu','Kalamu','Ngiri-Ngiri','Bumbu','Makala','Selembao',
    'Lemba','Ngaba','Matete','Limete','Kisenso','Kimbanseke','Maluku','Masina',
    'N''Djili','N''Sele'
  )),
  quartier text not null default '',
  landmark text,
  bedrooms int not null default 1 check (bedrooms >= 0),
  bathrooms int not null default 1 check (bathrooms >= 0),
  furnished boolean not null default false,
  available_from date,
  description text not null default '',
  status text not null default 'draft' check (status in ('draft','pending','approved','rejected','active','expired','suspended')),
  reject_reason text,
  views int not null default 0,
  likes int not null default 0,
  comments int not null default 0,
  shares int not null default 0,
  is_demo boolean not null default false,
  author_name text,
  free_submitted_at timestamptz,
  is_free boolean not null default false,
  published_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists properties_status_idx on public.properties (status, published_at desc);
create index if not exists properties_landlord_idx on public.properties (landlord_id);
create index if not exists properties_commune_idx on public.properties (commune);

-- Coordonnées privées : visibles uniquement par le propriétaire, un admin,
-- ou un locataire ayant débloqué l'annonce (voir politiques RLS).
create table if not exists public.property_private (
  property_id uuid primary key references public.properties(id) on delete cascade,
  exact_address text not null default '',
  phone text not null default '',
  whatsapp text not null default ''
);

-- Photos d'annonce (4 maximum par annonce).
create table if not exists public.property_images (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties(id) on delete cascade,
  url text not null,
  storage_path text,
  position int not null default 0
);
create index if not exists property_images_property_idx on public.property_images (property_id, position);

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

-- -----------------------------------------------------------------------------
-- payments / property_unlocks
-- -----------------------------------------------------------------------------
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete restrict,
  type text not null check (type in ('publication','unlock')),
  property_id uuid references public.properties(id) on delete set null,
  amount numeric(10,2) not null,
  currency text not null default 'USD',
  status text not null default 'pending' check (status in ('pending','paid','failed','refunded')),
  provider text not null default 'mobile_money',
  provider_ref text,
  payer_phone text,
  created_at timestamptz not null default now(),
  paid_at timestamptz
);
create index if not exists payments_user_idx on public.payments (user_id, created_at desc);
create index if not exists payments_status_idx on public.payments (status, created_at desc);

-- Un déblocage = un locataire qui a payé pour voir les coordonnées privées.
create table if not exists public.property_unlocks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  property_id uuid not null references public.properties(id) on delete cascade,
  payment_id uuid references public.payments(id) on delete set null,
  status text not null default 'unlocked' check (status in ('locked','unlocked','revoked')),
  created_at timestamptz not null default now(),
  unique (user_id, property_id)
);
create index if not exists property_unlocks_property_idx on public.property_unlocks (property_id);

-- -----------------------------------------------------------------------------
-- Engagement : favoris (enregistrements) — ne modifie PAS le compteur de likes
-- -----------------------------------------------------------------------------
create table if not exists public.favorites (
  user_id uuid not null references public.profiles(id) on delete cascade,
  property_id uuid not null references public.properties(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, property_id)
);

-- -----------------------------------------------------------------------------
-- Signalements, notifications, journal admin
-- -----------------------------------------------------------------------------
create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties(id) on delete cascade,
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  reason text not null,
  details text,
  status text not null default 'open' check (status in ('open','resolved','dismissed')),
  created_at timestamptz not null default now()
);
create index if not exists reports_status_idx on public.reports (status, created_at desc);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  body text,
  link text,
  read boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists notifications_user_idx on public.notifications (user_id, created_at desc);

create table if not exists public.admin_logs (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid references public.profiles(id) on delete set null,
  action text not null,
  target_type text,
  target_id text,
  details jsonb,
  created_at timestamptz not null default now()
);
create index if not exists admin_logs_created_idx on public.admin_logs (created_at desc);

-- Prévient les admins lorsqu'une annonce est signalée.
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

drop trigger if exists reports_notify on public.reports;
create trigger reports_notify
  after insert on public.reports
  for each row execute function public.notify_report();

-- -----------------------------------------------------------------------------
-- Garde-fous sur les annonces :
-- un propriétaire ne peut ni s'auto-approuver, ni modifier les compteurs.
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

drop trigger if exists guard_property_insert on public.properties;
create trigger guard_property_insert
  before insert on public.properties
  for each row execute function public.guard_property_insert();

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
    -- Seules transitions autorisées pour le propriétaire :
    -- draft/rejected -> draft (mise en brouillon) et active -> expired (désactivation).
    if not ((old.status in ('draft','rejected') and new.status = 'draft')
         or (old.status = 'active' and new.status = 'expired')) then
      new.status := old.status;
    end if;
  end if;

  return new;
end $$;

drop trigger if exists guard_property_update on public.properties;
create trigger guard_property_update
  before update on public.properties
  for each row execute function public.guard_property_update();

-- -----------------------------------------------------------------------------
-- Fonctions utilitaires de sécurité (utilisées par les politiques RLS)
-- -----------------------------------------------------------------------------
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

-- -----------------------------------------------------------------------------
-- Row Level Security
-- -----------------------------------------------------------------------------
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

-- profiles : chacun lit son propre profil, l'admin lit tout le monde.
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

-- properties : visibles si publiées, propriétaire, admin, ou débloquées.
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

-- property_private : coordonnées privées.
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

-- property_images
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

-- payments : lecture seule par leur auteur ou un admin.
-- Les écritures passent uniquement par les fonctions SECURITY DEFINER.
drop policy if exists payments_select on public.payments;
create policy payments_select on public.payments
  for select using (user_id = auth.uid() or public.is_admin());

-- property_unlocks : lecture seule par le locataire concerné ou un admin.
drop policy if exists unlocks_select on public.property_unlocks;
create policy unlocks_select on public.property_unlocks
  for select using (user_id = auth.uid() or public.is_admin());

-- favorites (enregistrements)
drop policy if exists favorites_all on public.favorites;
create policy favorites_all on public.favorites
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- reports : tout utilisateur connecté peut signaler, seul l'admin traite.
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

-- notifications : chacun ne voit et ne marque que les siennes.
drop policy if exists notifications_select on public.notifications;
create policy notifications_select on public.notifications
  for select using (user_id = auth.uid());

drop policy if exists notifications_update on public.notifications;
create policy notifications_update on public.notifications
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- admin_logs : réservé aux admins.
drop policy if exists admin_logs_select on public.admin_logs;
create policy admin_logs_select on public.admin_logs
  for select using (public.is_admin());

-- -----------------------------------------------------------------------------
-- RPC de base
-- -----------------------------------------------------------------------------

-- Compteur de vues (appelable aussi par les visiteurs non connectés).
-- guard_property_update interdit aux utilisateurs de modifier les compteurs :
-- on pose le drapeau de contournement le temps de l'incrément.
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

-- Statistiques du tableau de bord propriétaire.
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

-- Statistiques du tableau de bord admin.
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

-- Validation / rejet / suspension d'une annonce par un admin.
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

-- Activation / suspension d'un compte utilisateur.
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

-- Remboursement d'un paiement (et révocation du déblocage associé).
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

-- Traitement d'un signalement.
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

-- Expire les annonces échues et prévient les propriétaires 3 jours avant.
-- À planifier une fois par jour (pg_cron) ou à lancer depuis l'admin.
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

-- -----------------------------------------------------------------------------
-- Droits d'exécution
-- -----------------------------------------------------------------------------
-- Fonctions utilisées dans les politiques RLS : exécutables par tous les rôles.
grant execute on function public.is_service() to anon, authenticated;
grant execute on function public.is_admin() to anon, authenticated;
grant execute on function public.has_unlock(uuid) to anon, authenticated;
grant execute on function public.owns_property(uuid) to anon, authenticated;
grant execute on function public.is_public_property(uuid) to anon, authenticated;

-- Compteurs publics (visiteurs non connectés inclus).
grant execute on function public.increment_views(uuid) to anon, authenticated;

-- Fonctions réservées aux utilisateurs connectés.
revoke execute on function public.landlord_stats() from public, anon;
grant execute on function public.landlord_stats() to authenticated;

revoke execute on function public.admin_stats() from public, anon;
revoke execute on function public.admin_set_property_status(uuid, text, text) from public, anon;
revoke execute on function public.admin_set_user_status(uuid, text, boolean) from public, anon;
revoke execute on function public.admin_refund_payment(uuid) from public, anon;
revoke execute on function public.admin_resolve_report(uuid, text) from public, anon;
revoke execute on function public.admin_run_expiry() from public, anon;

grant execute on function public.admin_stats() to authenticated;
grant execute on function public.admin_set_property_status(uuid, text, text) to authenticated;
grant execute on function public.admin_set_user_status(uuid, text, boolean) to authenticated;
grant execute on function public.admin_refund_payment(uuid) to authenticated;
grant execute on function public.admin_resolve_report(uuid, text) to authenticated;
grant execute on function public.admin_run_expiry() to authenticated;

-- expire_listings n'est appelée que par l'admin ou par pg_cron (service_role).
revoke execute on function public.expire_listings() from public, anon, authenticated;
grant execute on function public.expire_listings() to service_role;


-- #############################################################################
-- ### 002_storage.sql
-- #############################################################################

-- =============================================================================
-- JT-Logement-RDC — 002_storage.sql
-- Bucket public « property-images » + politiques d'accès.
-- Chaque propriétaire range ses fichiers dans un dossier portant son uuid :
--   property-images/<uuid_utilisateur>/<fichier>
-- =============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'property-images',
  'property-images',
  true,
  5242880, -- 5 Mo
  array['image/jpeg','image/png','image/webp']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Lecture publique des fichiers (bucket public) : les URLs servies par
-- Supabase Storage ne nécessitent pas de politique supplémentaire.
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

-- Les administrateurs peuvent supprimer une image litigieuse.
drop policy if exists "admins delete property images" on storage.objects;
create policy "admins delete property images" on storage.objects
  for delete to authenticated
  using (bucket_id = 'property-images' and public.is_admin());


-- #############################################################################
-- ### 003_seed_demo.sql
-- #############################################################################

-- =============================================================================
-- JT-Logement-RDC — 003_seed_demo.sql
-- 8 annonces de démonstration réalistes à Kinshasa (is_demo = true).
-- Elles ne sont pas achetables : start_manual_payment refuse les annonces de
-- démonstration. Pour les retirer avant le lancement :
--   delete from public.properties where is_demo;
-- =============================================================================

-- Idempotent : on repart d'un seed propre.
delete from public.properties where is_demo = true;

-- Le trigger guard_property_insert force normalement status = 'draft' et
-- remet les compteurs à zéro : on le contourne pour ce contenu de démo.
select set_config('app.bypass_guard', '1', false);

with p as (
  insert into public.properties (
    title, property_type, monthly_rent, commune, quartier, landmark,
    bedrooms, bathrooms, furnished, available_from, description,
    status, is_demo, author_name, published_at, expires_at,
    likes, views, shares
  )
  values
  (
    'Studio meublé au cœur de la Gombe', 'Studio', 450.00, 'Gombe', 'Golf',
    'Boulevard du 30 Juin', 1, 1, true, current_date,
    'Studio entièrement meublé avec cuisine équipée et climatisation. Immeuble sécurisé avec gardien 24h/24, à deux pas des banques et des restaurants du boulevard. Eau et électricité incluses dans les charges.',
    'active', true, 'JT-Logement-RDC', now() - interval '3 hours', now() + interval '10 years',
    48, 512, 12
  ),
  (
    'Appartement 2 chambres à Ngaliema', 'Appartement', 600.00, 'Ngaliema', 'Ma Campagne',
    'Marché de Ma Campagne', 2, 1, false, current_date,
    'Bel appartement de deux chambres avec salon spacieux et balcon. Quartier calme et résidentiel, proche des écoles et du marché. Parking privé pour une voiture.',
    'active', true, 'JT-Logement-RDC', now() - interval '1 day', now() + interval '10 years',
    35, 402, 8
  ),
  (
    'Chambre simple près de l''UNIKIN', 'Chambre simple', 50.00, 'Lemba', 'Super Lemba',
    'Université de Kinshasa (UNIKIN)', 1, 1, false, current_date,
    'Chambre simple dans une parcelle familiale, idéale pour un étudiant. Douche et toilettes partagées, eau courante disponible. À dix minutes à pied du campus de l''UNIKIN.',
    'active', true, 'JT-Logement-RDC', now() - interval '2 days', now() + interval '10 years',
    22, 268, 5
  ),
  (
    'Chambre partagée à Masina', 'Chambre partagée', 60.00, 'Masina', 'Sans-Fil',
    'Marché de la Liberté', 1, 1, false, current_date,
    'Chambre partagée pour deux personnes, loyer par personne. Cour commune avec espace pour étendre le linge. Accès facile au marché de la Liberté et aux bus du boulevard Lumumba.',
    'active', true, 'JT-Logement-RDC', now() - interval '3 days', now() + interval '10 years',
    14, 187, 3
  ),
  (
    'Maison 3 chambres à Limete', 'Maison', 250.00, 'Limete', 'Industriel',
    'Boulevard Lumumba', 3, 2, false, current_date,
    'Maison individuelle avec trois chambres, salon, cuisine et deux salles d''eau. Grande parcelle clôturée avec place de parking. Convient à une famille, quartier desservi par les bus.',
    'active', true, 'JT-Logement-RDC', now() - interval '4 days', now() + interval '10 years',
    41, 620, 15
  ),
  (
    'Studio moderne à Kintambo', 'Studio', 120.00, 'Kintambo', 'Jamaïque',
    'Marché de Kintambo', 1, 1, true, current_date,
    'Studio meublé récemment rénové avec kitchenette et salle d''eau privée. Compteur prépayé, quartier animé et bien desservi. Idéal pour un jeune professionnel.',
    'active', true, 'JT-Logement-RDC', now() - interval '6 days', now() + interval '10 years',
    19, 233, 4
  ),
  (
    'Résidence meublée à Bandalungwa', 'Résidence', 180.00, 'Bandalungwa', 'Bandal',
    'Marché de Bandalungwa', 1, 1, true, current_date,
    'Chambre en résidence meublée avec sécurité et ménage des parties communes. Eau et internet inclus. À quelques minutes du stade Tata Raphaël et du centre-ville.',
    'active', true, 'JT-Logement-RDC', now() - interval '8 days', now() + interval '10 years',
    27, 341, 6
  ),
  (
    'Appartement 1 chambre à Matete', 'Appartement', 90.00, 'Matete', 'Tomba',
    'Marché de Matete', 1, 1, false, current_date,
    'Appartement d''une chambre avec salon et cuisine séparée. Parcelle calme avec cour, proche du marché de Matete. Eau disponible tous les jours, électricité prépayée.',
    'active', true, 'JT-Logement-RDC', now() - interval '9 days', now() + interval '10 years',
    11, 154, 2
  )
  returning id, title
)
insert into public.property_images (property_id, url, position)
select p.id, v.url, v.pos
from p
join (values
  ('Studio meublé au cœur de la Gombe', '/photos/house.jpg', 0),
  ('Studio meublé au cœur de la Gombe', '/photos/lounge.jpg', 1),
  ('Studio meublé au cœur de la Gombe', '/photos/kitchen.jpg', 2),
  ('Studio meublé au cœur de la Gombe', '/photos/shower.jpg', 3),

  ('Appartement 2 chambres à Ngaliema', '/photos/lounge.jpg', 0),
  ('Appartement 2 chambres à Ngaliema', '/photos/kitchen.jpg', 1),
  ('Appartement 2 chambres à Ngaliema', '/photos/shower.jpg', 2),
  ('Appartement 2 chambres à Ngaliema', '/photos/garden.jpg', 3),

  ('Chambre simple près de l''UNIKIN', '/photos/house.jpg', 0),
  ('Chambre simple près de l''UNIKIN', '/photos/toilet.jpg', 1),
  ('Chambre simple près de l''UNIKIN', '/photos/shower.jpg', 2),

  ('Chambre partagée à Masina', '/photos/garden.jpg', 0),
  ('Chambre partagée à Masina', '/photos/house.jpg', 1),
  ('Chambre partagée à Masina', '/photos/toilet.jpg', 2),

  ('Maison 3 chambres à Limete', '/photos/house.jpg', 0),
  ('Maison 3 chambres à Limete', '/photos/lounge.jpg', 1),
  ('Maison 3 chambres à Limete', '/photos/kitchen.jpg', 2),
  ('Maison 3 chambres à Limete', '/photos/garden.jpg', 3),

  ('Studio moderne à Kintambo', '/photos/fridge.jpg', 0),
  ('Studio moderne à Kintambo', '/photos/lounge.jpg', 1),
  ('Studio moderne à Kintambo', '/photos/shower.jpg', 2),

  ('Résidence meublée à Bandalungwa', '/photos/lounge.jpg', 0),
  ('Résidence meublée à Bandalungwa', '/photos/kitchen.jpg', 1),
  ('Résidence meublée à Bandalungwa', '/photos/shower.jpg', 2),
  ('Résidence meublée à Bandalungwa', '/photos/toilet.jpg', 3),

  ('Appartement 1 chambre à Matete', '/photos/house.jpg', 0),
  ('Appartement 1 chambre à Matete', '/photos/kitchen.jpg', 1),
  ('Appartement 1 chambre à Matete', '/photos/lounge.jpg', 2)
) as v(title, url, pos) on v.title = p.title;

select set_config('app.bypass_guard', '0', false);


-- #############################################################################
-- ### 004_hardening.sql
-- #############################################################################

-- =============================================================================
-- JT-Logement-RDC — 004_hardening.sql
-- Durcissement : search_path figé, droits d'exécution resserrés,
-- rappel de l'activation de RLS sur toutes les tables.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1) search_path figé (protection contre le détournement de schéma)
-- -----------------------------------------------------------------------------
alter function public.is_service() set search_path = public;
alter function public.is_admin() set search_path = public;
alter function public.handle_new_user() set search_path = public;
alter function public.guard_profile_update() set search_path = public;
alter function public.guard_property_insert() set search_path = public;
alter function public.guard_property_update() set search_path = public;
alter function public.limit_images() set search_path = public;
alter function public.notify_report() set search_path = public;
alter function public.has_unlock(uuid) set search_path = public;
alter function public.owns_property(uuid) set search_path = public;
alter function public.is_public_property(uuid) set search_path = public;
alter function public.increment_views(uuid) set search_path = public;
alter function public.landlord_stats() set search_path = public;
alter function public.admin_stats() set search_path = public;
alter function public.admin_set_property_status(uuid, text, text) set search_path = public;
alter function public.admin_set_user_status(uuid, text, boolean) set search_path = public;
alter function public.admin_refund_payment(uuid) set search_path = public;
alter function public.admin_resolve_report(uuid, text) set search_path = public;
alter function public.expire_listings() set search_path = public;
alter function public.admin_run_expiry() set search_path = public;

-- -----------------------------------------------------------------------------
-- 2) Fonctions uniquement appelées par des triggers : jamais via l'API
-- -----------------------------------------------------------------------------
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.notify_report() from public, anon, authenticated;
revoke execute on function public.limit_images() from public, anon, authenticated;
revoke execute on function public.guard_profile_update() from public, anon, authenticated;
revoke execute on function public.guard_property_insert() from public, anon, authenticated;
revoke execute on function public.guard_property_update() from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 3) RPC réservées aux utilisateurs connectés
-- -----------------------------------------------------------------------------
revoke execute on function public.landlord_stats() from public, anon;
grant execute on function public.landlord_stats() to authenticated;

revoke execute on function public.admin_stats() from public, anon;
revoke execute on function public.admin_set_property_status(uuid, text, text) from public, anon;
revoke execute on function public.admin_set_user_status(uuid, text, boolean) from public, anon;
revoke execute on function public.admin_refund_payment(uuid) from public, anon;
revoke execute on function public.admin_resolve_report(uuid, text) from public, anon;
revoke execute on function public.admin_run_expiry() from public, anon;

grant execute on function public.admin_stats() to authenticated;
grant execute on function public.admin_set_property_status(uuid, text, text) to authenticated;
grant execute on function public.admin_set_user_status(uuid, text, boolean) to authenticated;
grant execute on function public.admin_refund_payment(uuid) to authenticated;
grant execute on function public.admin_resolve_report(uuid, text) to authenticated;
grant execute on function public.admin_run_expiry() to authenticated;

-- expire_listings : jamais appelée directement par un client.
revoke execute on function public.expire_listings() from public, anon, authenticated;
grant execute on function public.expire_listings() to service_role;

-- -----------------------------------------------------------------------------
-- 4) Rappel : RLS active sur toutes les tables métier
-- -----------------------------------------------------------------------------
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


-- #############################################################################
-- ### 005_open_signup.sql
-- #############################################################################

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


-- #############################################################################
-- ### 006_social_feed.sql
-- #############################################################################

-- =============================================================================
-- JT-Logement-RDC — 006_social_feed.sql
-- Fil social façon réseau social : likes, commentaires, partages,
-- 4 photos maximum par annonce, 2 publications gratuites PAR COMPTE pour toute
-- la durée de vie du compte (jamais réinitialisées : ni par changement de mois,
-- ni par déconnexion/reconnexion). Au-delà, la publication est payante.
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
-- 7) Quota À VIE : 2 publications gratuites par compte, jamais réinitialisées
--
--    Registre immuable `free_listing_uses` : une ligne par publication
--    gratuite consommée. Le quota ne dépend d'aucune date (changement de mois
--    sans effet), ni de la session (déconnexion/reconnexion sans effet), ni
--    des annonces encore présentes (supprimer ou voir expirer/refuser une
--    annonce ne rend JAMAIS un crédit gratuit).
--    Seule la fonction submit_free_listing (SECURITY DEFINER) peut y écrire ;
--    les utilisateurs n'ont qu'un droit de lecture sur leurs propres lignes.
-- -----------------------------------------------------------------------------
create table if not exists public.free_listing_uses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  property_id uuid references public.properties(id) on delete set null,
  used_at timestamptz not null default now()
);

create index if not exists free_listing_uses_user_idx
  on public.free_listing_uses (user_id);

alter table public.free_listing_uses enable row level security;

-- Aucun droit d'écriture direct (API REST/PostgREST) : lecture seule de ses propres lignes.
revoke all on table public.free_listing_uses from public, anon, authenticated;
grant select on table public.free_listing_uses to authenticated;

drop policy if exists free_listing_uses_select on public.free_listing_uses;
create policy free_listing_uses_select on public.free_listing_uses
  for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

-- Reprise de l'existant (idempotent) : chaque annonce déjà publiée gratuitement
-- consomme définitivement un crédit, même si la migration 006 est rejouée.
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

-- Quota du compte connecté : { limit: 2, used: 0..N, remaining: 0..2 }.
-- Aucune notion de mois : il n'y a pas de réinitialisation (resets_on = null).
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
-- Chaque appel réussi consomme définitivement un crédit (même si l'annonce est
-- ensuite refusée, expire ou est supprimée). Au 3e appel : FREE_LIMIT_REACHED.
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

  -- Comptage À VIE : toutes les consommations du compte, sans filtre de date.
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
-- 8) Droits d'exécution
-- -----------------------------------------------------------------------------
revoke execute on function public.landlord_quota() from public, anon;
revoke execute on function public.submit_free_listing(uuid) from public, anon;
grant execute on function public.landlord_quota() to authenticated;
grant execute on function public.submit_free_listing(uuid) to authenticated;

-- Le registre n'est jamais modifiable via l'API : uniquement via les fonctions
-- SECURITY DEFINER ci-dessus (et le rôle service_role côté serveur).
revoke insert, update, delete, truncate on table public.free_listing_uses from public, anon, authenticated;


-- #############################################################################
-- ### 007_paiement_manuel.sql
-- #############################################################################

-- =============================================================================
-- JT-Logement-RDC — 007_paiement_manuel.sql
-- Paiement manuel par mobile money (sans passerelle de paiement) :
--   1. L'utilisateur initie un paiement (start_manual_payment) -> ligne
--      « pending » dans public.payments (5 USD publication, 1 USD déblocage).
--   2. Il paie le montant par mobile money au numéro communiqué par la
--      plateforme (hors base de données).
--   3. Un admin vérifie la réception puis confirme (admin_confirm_payment)
--      ou marque le paiement en échec (admin_fail_payment).
-- Toutes les écritures passent par des fonctions SECURITY DEFINER.
-- =============================================================================

-- Prix fixes (USD)
--   publication : 5.00
--   unlock      : 1.00

-- -----------------------------------------------------------------------------
-- 1) Initier un paiement manuel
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
-- 2) Confirmer un paiement (admin) — effet métier selon le type
-- -----------------------------------------------------------------------------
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

-- -----------------------------------------------------------------------------
-- 3) Marquer un paiement en échec (admin)
-- -----------------------------------------------------------------------------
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

-- -----------------------------------------------------------------------------
-- 4) Droits d'exécution
--    Les fonctions admin vérifient elles-mêmes is_admin().
-- -----------------------------------------------------------------------------
revoke execute on function public.start_manual_payment(text, uuid) from public, anon;
grant execute on function public.start_manual_payment(text, uuid) to authenticated;

revoke execute on function public.admin_confirm_payment(uuid, text) from public, anon;
grant execute on function public.admin_confirm_payment(uuid, text) to authenticated;

revoke execute on function public.admin_fail_payment(uuid) from public, anon;
grant execute on function public.admin_fail_payment(uuid) to authenticated;


-- #############################################################################
-- ### 008_owner_super_admin.sql
-- #############################################################################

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

