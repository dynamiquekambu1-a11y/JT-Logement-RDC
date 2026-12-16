-- JT Property Rentals: schema, security (RLS), helper functions

-- ---------- helpers ----------
create or replace function public.is_service() returns boolean
language sql stable as $$ select coalesce(auth.role(), '') = 'service_role'; $$;

-- ---------- profiles ----------
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'student' check (role in ('landlord','student','admin')),
  full_name text not null default '',
  email text,
  phone text,
  whatsapp text,
  university text,
  city text,
  preferred_location text,
  status text not null default 'active' check (status in ('active','suspended','pending_verification')),
  verified boolean not null default false,
  created_at timestamptz not null default now()
);

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin' and status = 'active');
$$;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare r text := coalesce(new.raw_user_meta_data->>'role', 'student');
begin
  if r not in ('landlord','student') then r := 'student'; end if;  -- admin can never be self-assigned
  insert into public.profiles (id, role, full_name, email, phone, whatsapp, university, city, preferred_location, status)
  values (new.id, r, coalesce(new.raw_user_meta_data->>'full_name',''), new.email,
          new.raw_user_meta_data->>'phone', new.raw_user_meta_data->>'whatsapp',
          new.raw_user_meta_data->>'university', new.raw_user_meta_data->>'city',
          new.raw_user_meta_data->>'preferred_location',
          case when r = 'landlord' then 'pending_verification' else 'active' end);
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.guard_profile_update() returns trigger
language plpgsql as $$
begin
  if not (public.is_admin() or public.is_service()) then
    new.role := old.role; new.status := old.status; new.verified := old.verified; new.email := old.email;
  end if;
  return new;
end $$;
create trigger guard_profile_update before update on public.profiles
  for each row execute function public.guard_profile_update();

-- ---------- properties ----------
create table public.properties (
  id uuid primary key default gen_random_uuid(),
  landlord_id uuid references public.profiles(id) on delete cascade,
  title text not null,
  property_type text not null check (property_type in ('Single room','Shared room','Apartment','House','Student residence','Bachelor room')),
  monthly_rent numeric(10,2) not null check (monthly_rent > 0),
  city text not null,
  suburb text not null,
  university text,
  bedrooms int not null default 1 check (bedrooms >= 0),
  bathrooms int not null default 1 check (bathrooms >= 0),
  furnished boolean not null default false,
  available_from date,
  description text not null default '',
  status text not null default 'draft' check (status in ('draft','pending','approved','rejected','active','expired','suspended')),
  reject_reason text,
  views int not null default 0,
  likes int not null default 0,
  is_demo boolean not null default false,
  published_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz not null default now()
);
create index properties_status_idx on public.properties (status, published_at desc);
create index properties_landlord_idx on public.properties (landlord_id);

create table public.property_private (
  property_id uuid primary key references public.properties(id) on delete cascade,
  exact_address text not null default '',
  phone text not null default '',
  whatsapp text not null default ''
);

create table public.property_images (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties(id) on delete cascade,
  url text not null,
  storage_path text,
  position int not null default 0
);
create index property_images_property_idx on public.property_images (property_id, position);

-- ---------- payments / unlocks ----------
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete restrict,
  type text not null check (type in ('publication','unlock')),
  property_id uuid references public.properties(id) on delete set null,
  amount numeric(10,2) not null,
  currency text not null default 'ZAR',
  status text not null default 'pending' check (status in ('pending','paid','failed','refunded')),
  provider text not null default 'payfast',
  provider_ref text,
  created_at timestamptz not null default now(),
  paid_at timestamptz
);
create index payments_user_idx on public.payments (user_id, created_at desc);

create table public.property_unlocks (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  property_id uuid not null references public.properties(id) on delete cascade,
  payment_id uuid references public.payments(id) on delete set null,
  status text not null default 'unlocked' check (status in ('locked','unlocked','revoked')),
  created_at timestamptz not null default now(),
  unique (student_id, property_id)
);

-- ---------- engagement ----------
create table public.favorites (
  student_id uuid not null references public.profiles(id) on delete cascade,
  property_id uuid not null references public.properties(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (student_id, property_id)
);

create or replace function public.sync_likes() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then update public.properties set likes = likes + 1 where id = new.property_id;
  else update public.properties set likes = greatest(likes - 1, 0) where id = old.property_id; end if;
  return null;
end $$;
create trigger favorites_likes after insert or delete on public.favorites
  for each row execute function public.sync_likes();

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties(id) on delete cascade,
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  reason text not null,
  details text,
  status text not null default 'open' check (status in ('open','resolved','dismissed')),
  created_at timestamptz not null default now()
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  body text,
  link text,
  read boolean not null default false,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);

create table public.admin_logs (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid references public.profiles(id) on delete set null,
  action text not null,
  target_type text,
  target_id text,
  details jsonb,
  created_at timestamptz not null default now()
);

-- notify admins when a listing is reported
create or replace function public.notify_report() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.notifications (user_id, title, body, link)
  select id, 'Listing reported', new.reason, '/admin/reports' from public.profiles where role = 'admin';
  return new;
end $$;
create trigger reports_notify after insert on public.reports
  for each row execute function public.notify_report();

-- ---------- property guard (owners cannot self-approve or edit counters) ----------
create or replace function public.guard_property_update() returns trigger
language plpgsql as $$
begin
  if public.is_admin() or public.is_service() then return new; end if;
  new.views := old.views; new.likes := old.likes; new.published_at := old.published_at;
  new.expires_at := old.expires_at; new.landlord_id := old.landlord_id; new.is_demo := old.is_demo;
  new.reject_reason := old.reject_reason;
  if new.status is distinct from old.status then
    if not ((old.status in ('draft','rejected') and new.status = 'draft')
         or (old.status = 'active' and new.status = 'expired')) then
      new.status := old.status;
    end if;
  end if;
  return new;
end $$;
create trigger guard_property_update before update on public.properties
  for each row execute function public.guard_property_update();

create or replace function public.guard_property_insert() returns trigger
language plpgsql as $$
begin
  if not (public.is_admin() or public.is_service()) then
    new.status := 'draft'; new.views := 0; new.likes := 0; new.is_demo := false;
    new.published_at := null; new.expires_at := null; new.reject_reason := null;
  end if;
  return new;
end $$;
create trigger guard_property_insert before insert on public.properties
  for each row execute function public.guard_property_insert();

-- ---------- Row Level Security ----------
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

create policy profiles_select on public.profiles for select using (id = auth.uid() or public.is_admin());
create policy profiles_update_own on public.profiles for update using (id = auth.uid()) with check (id = auth.uid());
create policy profiles_update_admin on public.profiles for update using (public.is_admin());

create or replace function public.has_unlock(pid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.property_unlocks where property_id = pid and student_id = auth.uid() and status = 'unlocked');
$$;
create or replace function public.owns_property(pid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.properties where id = pid and landlord_id = auth.uid());
$$;
create or replace function public.is_public_property(pid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.properties where id = pid and status = 'active' and expires_at > now());
$$;

create policy properties_select on public.properties for select using (
  (status = 'active' and expires_at > now()) or landlord_id = auth.uid() or public.is_admin() or public.has_unlock(id)
);
create policy properties_insert on public.properties for insert with check (
  landlord_id = auth.uid() and exists (select 1 from public.profiles where id = auth.uid() and role = 'landlord' and status <> 'suspended')
  or public.is_admin()
);
create policy properties_update on public.properties for update using (landlord_id = auth.uid() or public.is_admin());
create policy properties_delete on public.properties for delete using (
  (landlord_id = auth.uid() and status in ('draft','rejected','expired')) or public.is_admin()
);

create policy private_select on public.property_private for select using (
  public.owns_property(property_id) or public.is_admin() or public.has_unlock(property_id)
);
create policy private_insert on public.property_private for insert with check (public.owns_property(property_id));
create policy private_update on public.property_private for update using (public.owns_property(property_id) or public.is_admin());

create policy images_select on public.property_images for select using (
  public.is_public_property(property_id) or public.owns_property(property_id) or public.is_admin() or public.has_unlock(property_id)
);
create policy images_insert on public.property_images for insert with check (public.owns_property(property_id));
create policy images_update on public.property_images for update using (public.owns_property(property_id));
create policy images_delete on public.property_images for delete using (public.owns_property(property_id) or public.is_admin());

-- payments + unlocks are written only by the server (service role); clients can read their own
create policy payments_select on public.payments for select using (user_id = auth.uid() or public.is_admin());
create policy unlocks_select on public.property_unlocks for select using (student_id = auth.uid() or public.is_admin());

create policy favorites_all on public.favorites for all using (student_id = auth.uid()) with check (student_id = auth.uid());

create policy reports_insert on public.reports for insert with check (reporter_id = auth.uid());
create policy reports_select on public.reports for select using (reporter_id = auth.uid() or public.is_admin());
create policy reports_update on public.reports for update using (public.is_admin());

create policy notifications_select on public.notifications for select using (user_id = auth.uid());
create policy notifications_update on public.notifications for update using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy admin_logs_select on public.admin_logs for select using (public.is_admin());

-- ---------- RPC functions ----------
create or replace function public.increment_views(pid uuid) returns void
language sql security definer set search_path = public as $$
  update public.properties set views = views + 1 where id = pid and status = 'active';
$$;

create or replace function public.landlord_stats() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'total', count(*),
    'active', count(*) filter (where status = 'active' and expires_at > now()),
    'pending', count(*) filter (where status = 'pending'),
    'expired', count(*) filter (where status = 'expired' or (status = 'active' and expires_at <= now())),
    'likes', coalesce(sum(likes), 0),
    'views', coalesce(sum(views), 0),
    'unlocks', (select count(*) from public.property_unlocks u join public.properties p2 on p2.id = u.property_id
                where p2.landlord_id = auth.uid() and u.status = 'unlocked'))
  from public.properties where landlord_id = auth.uid();
$$;

create or replace function public.admin_stats() returns json
language plpgsql stable security definer set search_path = public as $$
declare res json;
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  select json_build_object(
    'landlords', (select count(*) from public.profiles where role = 'landlord'),
    'students', (select count(*) from public.profiles where role = 'student'),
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
        select to_char(date_trunc('month', paid_at), 'YYYY-MM') as month,
               coalesce(sum(amount) filter (where type = 'publication'), 0) as publication,
               coalesce(sum(amount) filter (where type = 'unlock'), 0) as unlock
        from public.payments where status = 'paid' and paid_at > now() - interval '6 months'
        group by 1) m), '[]'::json)
  ) into res;
  return res;
end $$;

create or replace function public.admin_set_property_status(pid uuid, new_status text, note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare p public.properties;
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  if new_status not in ('active','rejected','suspended','expired','pending') then raise exception 'invalid status'; end if;
  select * into p from public.properties where id = pid;
  if not found then raise exception 'not found'; end if;
  update public.properties set
    status = new_status,
    reject_reason = case when new_status = 'rejected' then note else null end,
    published_at = case when new_status = 'active' and published_at is null then now() else published_at end,
    expires_at = case when new_status = 'active' and (expires_at is null or expires_at <= now()) then now() + interval '30 days' else expires_at end
  where id = pid;
  insert into public.admin_logs (admin_id, action, target_type, target_id, details)
  values (auth.uid(), 'property_status', 'property', pid::text, json_build_object('from', p.status, 'to', new_status, 'note', note));
  if p.landlord_id is not null and new_status in ('active','rejected','suspended') then
    insert into public.notifications (user_id, title, body, link) values (
      p.landlord_id,
      case new_status when 'active' then 'Listing approved' when 'rejected' then 'Listing rejected' else 'Listing suspended' end,
      p.title || coalesce(' — ' || note, ''), '/landlord/listings');
  end if;
end $$;

create or replace function public.admin_set_user_status(uid uuid, new_status text, make_verified boolean default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  if new_status not in ('active','suspended','pending_verification') then raise exception 'invalid status'; end if;
  update public.profiles set status = new_status, verified = coalesce(make_verified, verified) where id = uid and role <> 'admin';
  insert into public.admin_logs (admin_id, action, target_type, target_id, details)
  values (auth.uid(), 'user_status', 'user', uid::text, json_build_object('status', new_status, 'verified', make_verified));
end $$;

create or replace function public.admin_refund_payment(pay uuid) returns void
language plpgsql security definer set search_path = public as $$
declare pm public.payments;
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  select * into pm from public.payments where id = pay and status = 'paid';
  if not found then raise exception 'payment not refundable'; end if;
  update public.payments set status = 'refunded' where id = pay;
  if pm.type = 'unlock' then
    update public.property_unlocks set status = 'revoked' where payment_id = pay;
  end if;
  insert into public.admin_logs (admin_id, action, target_type, target_id, details)
  values (auth.uid(), 'refund', 'payment', pay::text, json_build_object('amount', pm.amount, 'type', pm.type));
  insert into public.notifications (user_id, title, body) values (pm.user_id, 'Payment refunded', 'R' || pm.amount || ' was refunded.');
end $$;

create or replace function public.admin_resolve_report(rid uuid, new_status text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  if new_status not in ('resolved','dismissed') then raise exception 'invalid status'; end if;
  update public.reports set status = new_status where id = rid;
  insert into public.admin_logs (admin_id, action, target_type, target_id, details)
  values (auth.uid(), 'report_' || new_status, 'report', rid::text, null);
end $$;

-- Expire listings and warn landlords 3 days before expiry. Run daily (see README) or by an admin.
create or replace function public.expire_listings() returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  insert into public.notifications (user_id, title, body, link)
  select p.landlord_id, 'Listing expiring soon', p.title || ' expires in less than 3 days.', '/landlord/listings'
  from public.properties p
  where p.status = 'active' and p.landlord_id is not null and p.expires_at between now() and now() + interval '3 days'
    and not exists (select 1 from public.notifications n where n.user_id = p.landlord_id and n.title = 'Listing expiring soon'
                    and n.body like p.title || '%' and n.created_at > now() - interval '4 days');
  with e as (
    update public.properties set status = 'expired' where status = 'active' and expires_at <= now() and not is_demo returning id, landlord_id, title)
  insert into public.notifications (user_id, title, body, link)
  select landlord_id, 'Listing expired', title || ' has expired. Renew it to publish again.', '/landlord/listings' from e where landlord_id is not null;
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function public.admin_run_expiry() returns int
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  return public.expire_listings();
end $$;

revoke execute on function public.expire_listings() from public, anon, authenticated;
revoke execute on function public.admin_run_expiry() from public, anon;
revoke execute on function public.admin_stats(), public.admin_set_property_status(uuid,text,text),
  public.admin_set_user_status(uuid,text,boolean), public.admin_refund_payment(uuid),
  public.admin_resolve_report(uuid,text) from public, anon;
