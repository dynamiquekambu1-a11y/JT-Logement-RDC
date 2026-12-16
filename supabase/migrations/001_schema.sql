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
