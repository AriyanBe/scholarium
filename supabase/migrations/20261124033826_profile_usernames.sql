alter table public.profiles add column username text
  constraint profiles_username_valid check (
    username ~ '^[A-Za-z0-9_-]{3,30}$' and lower(username) not in
    ('admin','administrator','scholarium','support','moderator','root','system','security','staff','official')
  );
create unique index profiles_username_ci on public.profiles (lower(username)) where username is not null;
