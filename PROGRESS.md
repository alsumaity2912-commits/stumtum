# Progress

Updated after every working step.

## Done
- **Online:** https://alsumaity2912-commits.github.io/stumtum/ (GitHub Pages, `main`, folder `/docs`).
- **Supabase project `stumtum`** (Free plan, Mumbai): `supabase/schema.sql` run (7 tables, row-level
  security on all of them, one-account guard, nothing open to signed-out visitors), sign-up closed,
  `food` function deployed (legacy JWT check off; it checks sign-in itself), project URL and
  publishable key in `docs/config.js`. `npm run check-live`: 11 of 11 pass.
- App: sign-in without sign-up, tabs Food, Gym and Settings, icon 🐍, named **stumtum**. The folder
  on this computer is still `sumsum` (the name `stumtum` is taken there).
- **Changed at your request (2026-12-05):**
  - Nothing can be hidden any more. This replaces the brief's "Settings hide Food or Gym".
  - **Your own food and calories:** fill in Calories and the words are logged as typed, with no lookup.
    An item waiting to be picked has its own Calories box, so the list is never forced.
  - The live database was updated for it (food entries may be your own, with no weight; no row existed).
  - **Steps removed:** cardio is calories burned only. Nothing was deleted: the database keeps the old
    `steps` column and whatever was saved in it.
  - **Fixing a weight:** Body weight lists what you saved under the chart, each with **Change** and **×**.
  - The date under Body weight shows in full on narrow phones (the year was cut off).
- Database SQL, food function, logic, tests, setup check, setup steps and free-tier limits (`README.md`).
- Tests on this computer (`npm test`): 66 pass, 0 fail, 1 marked not met.
- Tests on GitHub against a real local Supabase stack: passed for these changes. The published files
  match them and `npm run check-live` passes 11 of 11.

## In progress
- Nothing. What is left needs you.

## Waiting for you
Your account is made and a secret named `USDA_API_KEY` is saved.
1. Sign in at the address above and add "2 eggs": it should log 143 kcal.
2. iPhone: open the address in Safari, Share, Add to Home Screen, sign in inside the app.

## Not verified
- A lookup with your own USDA key (only recorded responses so far), and adding food on the live app.
- A real iPhone / Safari. Browser tests use Edge and Chrome at iPhone size.

## Open
- **Acceptance test 1 as written** ("about 100 kcal"): USDA data gives 143 kcal, see `FAILURE_LOG.md`.
  You approved pushing to `main` with this line unmet.
- A local Supabase stack cannot run on this computer (needs Docker); GitHub runs it instead.

## Decisions made without you (change any of them)
- The app opens on Food.
- The weight list shows the five newest, then "Show all". **×** removes that day at once, like the other
  **×** buttons; a weight typed on the wrong date can only be fixed that way.
- Your own food counts calories only (protein, carbs and fat count as zero) and stores no weight.
  The unused "hidden tab" column stays in the database, so nothing is deleted.
- A food is logged without asking only when it is on the keyword list and its weight is known.
- The calculated calorie target never goes below 1500 kcal, and the loss rate is at most 1 kg a week
  (`docs/config.js`).
- Entries can be removed one by one (food, set, water "Undo"). There is no delete-all.
- A database rule refuses a second account, besides closing sign-up.
- The website is published from `docs/`. Database region: South Asia (Mumbai).

## Not included
- Removing or renaming an exercise you added.
