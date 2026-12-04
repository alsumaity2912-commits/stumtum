# Failure log

What failed, what was tried, where it stands. Not shown in the app.
No problem reached the limit of 5 fix attempts.

## Open

### A. Acceptance test: "2 eggs" adds about 100 kcal
- The brief says: `"2 eggs" adds about 100 kcal (2 x 50 g eggs, USDA data)`.
- USDA FoodData Central, whole raw egg (id 171287): **143 kcal per 100 g**. So 2 x 50 g = 143 kcal.
  No USDA whole-egg entry is near 100 kcal per 100 g (boiled 155, scrambled 149, fried 196).
- Not changed on purpose: the 50 g conversion and the USDA values. Making the number 100 would mean
  inventing data (it would take a 35 g egg).
- In the tests: the real behaviour (100 g, 143 kcal) is tested and passes. The sentence as written is
  kept as a second test marked `todo`, so it stays visible as **not met**.
- Status: **needs your decision.** Probably "about 143 kcal" was meant.

### B. `supabase start` cannot run on this PC
- On Windows the Supabase CLI runs its local services in Docker or Podman. Neither is installed, and
  WSL (needed by both) is not installed. The CLI's Docker-free runtime only ships for Linux and macOS.
- Tried: looked for `docker`, `podman`, WSL, and a native runtime for Windows.
- Not tried on purpose: installing WSL or Docker (administrator rights, restart, licence terms).
- Status: **solved on GitHub, still not possible on this PC.** Here the tests run against `tests/stack/`:
  a real Postgres engine running `supabase/schema.sql`, the real Edge Function under Deno, the real
  `supabase-js` in headless Edge, and a small stand-in for sign-in and data. Since the first push, the
  GitHub workflow also runs them against a real `supabase start` stack, and they pass (58 pass, 0 fail,
  2 stand-in-only tests skipped, line A not met).

## Fixed along the way
- Browser tests checked the screen before saves had finished (the "network idle" wait only fires once
  per page). Replaced with a wait for no request in flight. Fixed on the 1st attempt.
- Three expected numbers in the food tests were wrong (rounding of stored values, calorie arithmetic).
  The app was right; the tests were corrected.
- Two tests read the bundled library as app code because of Windows path separators. Fixed on the 1st attempt.
- A parser test expected one item from `???`; the correct result is none.
