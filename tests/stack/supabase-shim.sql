-- The few things a Supabase project provides that a bare Postgres does not.
-- Only used by the local tests (never run on a real project).
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;

create schema if not exists auth;
create table auth.users (
  id            uuid primary key default gen_random_uuid(),
  email         text unique,
  password_hash text,
  created_at    timestamptz not null default now()
);

-- Same definition Supabase uses: the signed-in user's id comes from the request's token.
create function auth.uid() returns uuid language sql stable as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
  )::uuid
$$;

grant usage on schema auth to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;
