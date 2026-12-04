# Failure log

Failures worth keeping: what happened, what was tried, where it stands. Not shown in the app.

## 1. `supabase start` cannot run on this PC
- Cause: on Windows the Supabase CLI runs its local services in Docker or Podman. Neither is
  installed, and WSL (needed by both) is not installed. The CLI's newer Docker-free runtime only
  ships for Linux and macOS.
- Tried: checked for `docker`, `podman`, WSL and the CLI's native runtime support.
- Not tried on purpose: installing WSL/Docker (administrator rights, restart, licence terms).
- Status: **blocked here.** The tests run against `tests/stack/` instead: a real Postgres engine
  running `supabase/schema.sql`, the real Edge Function under Deno, the real `supabase-js` library
  in a headless browser, and a small stand-in for the sign-in and data HTTP services.
