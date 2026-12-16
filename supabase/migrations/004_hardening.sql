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
