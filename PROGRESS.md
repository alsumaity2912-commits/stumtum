# Progress

Updated after every working step.

## Done
- **Online:** https://alsumaity2912-commits.github.io/stumtum/ (GitHub Pages, `main`, folder `/docs`).
- **Supabase project `stumtum`** (Free plan, Mumbai): `supabase/schema.sql` run (7 tables, row-level
  security on all of them, one-account guard, nothing open to signed-out visitors), sign-up closed,
  `food` function deployed (legacy JWT check off; it checks sign-in itself), project URL and
  publishable key in `docs/config.js`. `npm run check-live`: 11 of 11 pass.
- App: sign-in without sign-up, one visible tab plus settings, food tab, gym tab, icon 🐍, named
  **stumtum**. The folder on this computer is still `sumsum` (the name `stumtum` is taken there).
- Database SQL, food function, logic, tests, setup check, setup steps and free-tier limits (`README.md`).
- Tests on this computer (`npm test`): 60 pass, 0 fail, 1 marked not met.
- Tests on GitHub against a real local Supabase stack: 58 pass, 0 fail, 2 skipped (they need the local
  stand-in), 1 marked not met.

## In progress
- Nothing. What is left needs you.

## Waiting for you
1. Add your account: Supabase, Authentication, Users, Add user, Create new user (auto confirm on).
2. Get a USDA key (https://fdc.nal.usda.gov/api-key-signup.html) and save it as the secret
   `USDA_API_KEY` (Supabase, Edge Functions, Secrets).
3. Sign in at the address above and add "2 eggs": it should log 143 kcal.
4. iPhone: open the address in Safari, Share, Add to Home Screen, sign in inside the app.

## Not verified
- Signing in on the live app, and any lookup with your own USDA key (only recorded responses so far).
- A real iPhone / Safari. Browser tests use Edge and Chrome at iPhone size.

## Open
- **Acceptance test 1 as written** ("about 100 kcal"): USDA data gives 143 kcal, see `FAILURE_LOG.md`.
  You approved pushing to `main` with this line unmet.
- A local Supabase stack cannot run on this computer (needs Docker); GitHub runs it instead.

## Decisions made without you (change any of them)
- Exactly one of Food and Gym shows at a time; the other is hidden (Food shows at first).
- A food is logged without asking only when it is on the keyword list and its weight is known.
- The calculated calorie target never goes below 1500 kcal, and the loss rate is at most 1 kg a week
  (`docs/config.js`).
- Entries can be removed one by one (food, set, water "Undo"). There is no delete-all.
- A database rule refuses a second account, besides closing sign-up.
- The website is published from `docs/`. Database region: South Asia (Mumbai).

## Not included
- Removing or renaming an exercise you added; deleting a body-weight day (saving again overwrites it).
