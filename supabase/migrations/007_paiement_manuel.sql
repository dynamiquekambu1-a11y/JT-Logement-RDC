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
