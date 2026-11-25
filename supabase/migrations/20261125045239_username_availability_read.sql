-- The authenticated, rate-limited availability endpoint checks names across private profiles.
grant select (id, username) on public.profiles to service_role;
