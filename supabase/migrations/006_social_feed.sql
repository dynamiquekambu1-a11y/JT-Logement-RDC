-- Facebook-style feed: likes, comments (no replies), shares, max 4 photos, 2 free posts per month.

alter table public.properties
  add column if not exists author_name text,
  add column if not exists comments int not null default 0,
  add column if not exists shares int not null default 0,
  add column if not exists free_submitted_at timestamptz,
  add column if not exists is_free boolean not null default false;

-- ---------- max 4 photos per post ----------
create or replace function public.limit_images() returns trigger
language plpgsql set search_path = public as $$
begin
  if (select count(*) from public.property_images where property_id = new.property_id) >= 4 then
    raise exception 'A post can have at most 4 photos';
  end if;
  return new;
end $$;
create trigger property_images_limit before insert on public.property_images
  for each row execute function public.limit_images();

-- ---------- likes (separate from saves) ----------
create table public.property_likes (
  user_id uuid not null references public.profiles(id) on delete cascade,
  property_id uuid not null references public.properties(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, property_id)
);
alter table public.property_likes enable row level security;
create policy likes_select on public.property_likes for select using (user_id = auth.uid());
create policy likes_insert on public.property_likes for insert with check (user_id = auth.uid() and public.is_public_property(property_id));
create policy likes_delete on public.property_likes for delete using (user_id = auth.uid());

create or replace function public.sync_post_likes() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then update public.properties set likes = likes + 1 where id = new.property_id;
  else update public.properties set likes = greatest(likes - 1, 0) where id = old.property_id; end if;
  return null;
end $$;
create trigger property_likes_sync after insert or delete on public.property_likes
  for each row execute function public.sync_post_likes();
revoke execute on function public.sync_post_likes() from public, anon, authenticated;

-- favorites are now "saved posts" only: they no longer change the like counter
drop trigger if exists favorites_likes on public.favorites;

-- ---------- comments (flat, no replies) ----------
create table public.property_comments (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  author_name text not null default '',
  body text not null check (char_length(body) between 1 and 500),
  created_at timestamptz not null default now()
);
create index property_comments_idx on public.property_comments (property_id, created_at);
alter table public.property_comments enable row level security;
create policy comments_select on public.property_comments for select using (
  public.is_public_property(property_id) or public.owns_property(property_id) or public.is_admin());
create policy comments_insert on public.property_comments for insert with check (
  user_id = auth.uid() and public.is_public_property(property_id)
  and exists (select 1 from public.profiles where id = auth.uid() and status = 'active'));
create policy comments_delete on public.property_comments for delete using (
  user_id = auth.uid() or public.owns_property(property_id) or public.is_admin());

create or replace function public.prepare_comment() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  select full_name into new.author_name from public.profiles where id = new.user_id;
  new.body := btrim(new.body);
  return new;
end $$;
create trigger comments_prepare before insert on public.property_comments
  for each row execute function public.prepare_comment();

create or replace function public.sync_comments() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then update public.properties set comments = comments + 1 where id = new.property_id;
  else update public.properties set comments = greatest(comments - 1, 0) where id = old.property_id; end if;
  return null;
end $$;
create trigger comments_sync after insert or delete on public.property_comments
  for each row execute function public.sync_comments();
revoke execute on function public.prepare_comment() from public, anon, authenticated;
revoke execute on function public.sync_comments() from public, anon, authenticated;

-- ---------- shares ----------
create or replace function public.increment_shares(pid uuid) returns void
language sql security definer set search_path = public as $$
  update public.properties set shares = shares + 1 where id = pid and status = 'active';
$$;

-- ---------- guards (author name, counters, free-post fields) ----------
create or replace function public.guard_property_insert() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not (public.is_admin() or public.is_service() or coalesce(current_setting('app.bypass_guard', true), '') = '1') then
    new.status := 'draft'; new.views := 0; new.likes := 0; new.comments := 0; new.shares := 0; new.is_demo := false;
    new.published_at := null; new.expires_at := null; new.reject_reason := null;
    new.free_submitted_at := null; new.is_free := false;
    select full_name into new.author_name from public.profiles where id = new.landlord_id;
  end if;
  return new;
end $$;

create or replace function public.guard_property_update() returns trigger
language plpgsql set search_path = public as $$
begin
  if public.is_admin() or public.is_service() or coalesce(current_setting('app.bypass_guard', true), '') = '1' then return new; end if;
  new.views := old.views; new.likes := old.likes; new.comments := old.comments; new.shares := old.shares;
  new.published_at := old.published_at; new.expires_at := old.expires_at; new.landlord_id := old.landlord_id;
  new.is_demo := old.is_demo; new.reject_reason := old.reject_reason; new.author_name := old.author_name;
  new.free_submitted_at := old.free_submitted_at; new.is_free := old.is_free;
  if new.status is distinct from old.status then
    if not ((old.status in ('draft','rejected') and new.status = 'draft')
         or (old.status = 'active' and new.status = 'expired')) then
      new.status := old.status;
    end if;
  end if;
  return new;
end $$;

-- ---------- 2 free posts per month ----------
create or replace function public.landlord_quota() returns json
language sql stable security definer set search_path = public as $$
  with m as (select (date_trunc('month', now() at time zone 'Africa/Johannesburg') at time zone 'Africa/Johannesburg') as start)
  select json_build_object(
    'limit', 2,
    'used', (select count(*) from public.properties p, m where p.landlord_id = auth.uid() and p.free_submitted_at >= m.start),
    'resets_on', (select start + interval '1 month' from m));
$$;

create or replace function public.submit_free_listing(pid uuid) returns void
language plpgsql security definer set search_path = public as $$
declare p public.properties; used int; month_start timestamptz;
begin
  select * into p from public.properties where id = pid and landlord_id = auth.uid();
  if not found then raise exception 'not found'; end if;
  if p.status not in ('draft','rejected','expired') then raise exception 'This listing cannot be submitted right now.'; end if;
  if not exists (select 1 from public.profiles where id = auth.uid() and role = 'landlord' and status = 'active') then raise exception 'Your account cannot post.'; end if;
  if not exists (select 1 from public.property_private where property_id = pid and exact_address <> '' and phone <> '' and whatsapp <> '') then
    raise exception 'Please complete the private contact details first.'; end if;
  if not exists (select 1 from public.property_images where property_id = pid) then raise exception 'Please add at least one photo first.'; end if;
  month_start := date_trunc('month', now() at time zone 'Africa/Johannesburg') at time zone 'Africa/Johannesburg';
  select count(*) into used from public.properties where landlord_id = auth.uid() and free_submitted_at >= month_start and id <> pid;
  if used >= 2 then raise exception 'FREE_LIMIT_REACHED'; end if;
  perform set_config('app.bypass_guard', '1', true);
  update public.properties set status = 'pending', reject_reason = null, free_submitted_at = now(), is_free = true where id = pid;
  perform set_config('app.bypass_guard', '0', true);
  insert into public.notifications (user_id, title, body, link)
    values (auth.uid(), 'Free post submitted', p.title || ' is waiting for approval.', '/landlord/listings');
  insert into public.notifications (user_id, title, body, link)
    select id, 'New listing to review', p.title, '/admin/properties' from public.profiles where role = 'admin';
end $$;

revoke execute on function public.submit_free_listing(uuid) from public, anon;
revoke execute on function public.landlord_quota() from public, anon;

-- ---------- demo content: the real photos (delete before launch: delete from public.properties where is_demo;) ----------
-- NOTE: the insert guard used to reset demo rows to 'draft'; it now honours the bypass flag set below.
select set_config('app.bypass_guard', '1', true);
delete from public.properties where is_demo or landlord_id is null;
with p as (
  insert into public.properties (title, property_type, monthly_rent, city, suburb, university, bedrooms, bathrooms, furnished, available_from, description, status, is_demo, author_name, published_at, expires_at, likes, views, shares)
  values
  ('Furnished garden flat near UKZN','Apartment',4200,'Pietermaritzburg','Scottsville','UKZN',1,1,true,current_date,E'Furnished flat with a kitchen area, washing machine, three wardrobes and a lounge. Shared garden, quiet street and a short walk to the UKZN Pietermaritzburg campus and taxi routes.\n\nPrepaid electricity. Students only.','active',true,'JT Property Rentals',now()-interval '2 hours',now()+interval '10 years',18,240,6),
  ('Bachelor room with kitchenette','Bachelor room',3200,'Pietermaritzburg','Scottsville','UKZN',1,1,true,current_date,E'Private bachelor room with its own fridge, washing machine access and a table to study. Garden view, secure property.','active',true,'JT Property Rentals',now()-interval '1 day',now()+interval '10 years',11,168,3),
  ('Shared room, big garden','Shared room',2400,'Pietermaritzburg','Scottsville','UKZN',1,1,false,current_date,E'Affordable shared room for two students. Lounge, shared kitchen and a large lawn. Close to shops and transport.','active',true,'JT Property Rentals',now()-interval '3 days',now()+interval '10 years',7,121,2)
  returning id, title
)
insert into public.property_images (property_id, url, position)
select p.id, v.url, v.pos from p join (values
  ('Furnished garden flat near UKZN','/photos/house.jpg',0),('Furnished garden flat near UKZN','/photos/lounge.jpg',1),('Furnished garden flat near UKZN','/photos/kitchen.jpg',2),('Furnished garden flat near UKZN','/photos/shower.jpg',3),
  ('Bachelor room with kitchenette','/photos/fridge.jpg',0),('Bachelor room with kitchenette','/photos/garden.jpg',1),('Bachelor room with kitchenette','/photos/toilet.jpg',2),('Bachelor room with kitchenette','/photos/lounge.jpg',3),
  ('Shared room, big garden','/photos/garden.jpg',0),('Shared room, big garden','/photos/lounge.jpg',1),('Shared room, big garden','/photos/house.jpg',2),('Shared room, big garden','/photos/fridge.jpg',3)
) as v(title, url, pos) on v.title = p.title;
