# Progress

Updated after every working step. Newest state first.

## Done
- Project folder, local git repository (branch `main`), packages, Supabase config.
- Database SQL (`supabase/schema.sql`): tables, owner-only row-level security, one-account guard.
  7 database tests pass (`node --test tests/sql.test.js`).

- Food-lookup Edge Function (`supabase/functions/food`): USDA first, Open Food Facts fallback, signed-in
  user only. 8 tests pass under Deno against recorded responses (`node --test tests/function.test.js`).

## In progress
- Food text parser, nutrition, calorie goal, records and progression logic.

## Blocked
- **Real local Supabase stack (Supabase CLI):** needs Docker (or Podman) on Windows; none is installed
  and WSL is not installed either. Installing them needs administrator rights and a restart, so it was
  not attempted. Tests run against a local stand-in instead (see `FAILURE_LOG.md`).
- **Push to GitHub:** no `sumsum` repository exists on the account yet (it is yours to create).

## Waiting for you
- Listed in `README.md` under "Setup steps".
