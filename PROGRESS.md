# Progress

Updated after every working step. Newest state first.

## Done
- Project folder, local git repository (branch `main`), packages, Supabase config.
- Database SQL (`supabase/schema.sql`): tables, owner-only row-level security, one-account guard.
  7 database tests pass (`node --test tests/sql.test.js`).
- Food-lookup Edge Function (`supabase/functions/food`): USDA first, Open Food Facts fallback, signed-in
  user only. 8 tests pass under Deno against recorded responses (`node --test tests/function.test.js`).
- Logic in `docs/js/core/`: text parser, keyword list, nutrition and calorie goal, records, progression,
  week summary, weight averages. 18 unit tests pass (`node --test "tests/unit/*.test.js"`).
- App shell: sign-in (no sign-up), one visible tab, settings (hidden tab, calorie goal, sign out),
  icons, vendored supabase-js. Local stand-in stack in `tests/stack/`. 4 browser tests pass
  (`node --test tests/app.test.js`).
- Food tab: free-text entry, pick/search for unlisted items, Open Food Facts results, totals against the
  calorie goal, water with undo, body weight by date, 90-day chart with 7-day average. 5 browser tests
  pass (`node --test tests/food.test.js`).
- Gym tab: sets by day, preset and own exercises, records flagged when beaten, +2.5 kg after 8 reps on
  every set, cardio, shared body weight, Monday-Sunday summary. 5 browser tests pass
  (`node --test tests/gym.test.js`).
- Acceptance tests (`tests/acceptance.test.js`). Whole suite: 57 pass, 0 fail, 1 marked not met
  (`npm test`): the literal "about 100 kcal" line, see `FAILURE_LOG.md`.

## In progress
- Real-stack run on GitHub, setup check, setup steps and limits.

## Blocked
- **Real local Supabase stack (Supabase CLI):** needs Docker (or Podman) on Windows; none is installed
  and WSL is not installed either. Installing them needs administrator rights and a restart, so it was
  not attempted. Tests run against a local stand-in instead (see `FAILURE_LOG.md`).
- **Push to GitHub:** no `sumsum` repository exists on the account yet (it is yours to create).
- **Acceptance test 1 as written** ("about 100 kcal"): needs your decision, see `FAILURE_LOG.md`.

## Waiting for you
- Listed in `README.md` under "Setup steps".
