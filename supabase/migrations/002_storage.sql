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
