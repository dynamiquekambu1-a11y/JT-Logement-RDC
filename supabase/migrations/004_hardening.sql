alter function public.is_service() set search_path = public;
alter function public.guard_profile_update() set search_path = public;
alter function public.guard_property_update() set search_path = public;
alter function public.guard_property_insert() set search_path = public;

-- trigger-only functions: never callable through the API
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.notify_report() from public, anon, authenticated;
revoke execute on function public.sync_likes() from public, anon, authenticated;

-- signed-in only
revoke execute on function public.landlord_stats() from public, anon;
