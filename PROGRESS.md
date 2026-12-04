# Progress

Updated after every working step.

## Done
- Database SQL (`supabase/schema.sql`): tables, owner-only row-level security, one-account guard.
- Food-lookup Edge Function (`supabase/functions/food`): USDA first, Open Food Facts fallback,
  signed-in user only, USDA key read from the project secret.
- Logic (`docs/js/core/`): text parser, food list, nutrition and calorie goal, records, progression,
  week summary, weight averages.
- App (`docs/`): sign-in without sign-up, one visible tab plus settings, food tab, gym tab.
- App icon: the 🐍 emoji on the app background (`npm run icons` redraws it).
- The app is named **stumtum** (page, Home Screen and sign-in name; project ids; repository name in
  `README.md`). The folder on this computer is still `sumsum`: the name `stumtum` is taken there.
- Tests (`npm test`): **60 pass, 0 fail, 1 marked not met** (61 in all, about a minute).
  Acceptance tests are in `tests/acceptance.test.js`.
- Setup check (`npm run check-live`), setup steps and free-tier limits (`README.md`).
- GitHub workflow for a real `supabase start` stack (`.github/workflows/stack-tests.yml`).

## In progress
- Nothing. Everything left needs you (see "Blocked" and "Waiting for you").

## Not verified
- Nothing has run against a real Supabase project or a real `supabase start` stack. The workflow file
  has never been run (its external-stack code path was run here against the stand-in).
- Not tried on a real iPhone / Safari. Browser tests use headless Microsoft Edge at iPhone size.
- No call has been made with your own USDA key (recorded responses only).

## Blocked
- **Acceptance test 1 as written** ("about 100 kcal"): USDA data gives 143 kcal. Needs your decision,
  see `FAILURE_LOG.md`.
- **Real local Supabase stack:** needs Docker on Windows (not installed, not attempted).
- **Push to `main` on GitHub:** the repository does not exist yet (it is yours to create), and the
  "all tests pass" rule waits on the decision above.

## Waiting for you
Setup steps in `README.md`: create the repository, create the Supabase project, run the SQL, add your
account, close sign-up, deploy the `food` function, add the USDA key, fill `docs/config.js`, enable
GitHub Pages.

## Decisions made without you (change any of them)
- Exactly one of Food and Gym shows at a time; the other is hidden (Food shows at first).
- A food is logged without asking only when it is on the keyword list and its weight is known.
- The calculated calorie target never goes below 1500 kcal, and the loss rate is at most 1 kg a week
  (`docs/config.js`).
- Entries can be removed one by one (food, set, water "Undo"). There is no delete-all.
- A database rule refuses a second account, besides closing sign-up.
- The website is published from `docs/`.

## Not included
- Removing or renaming an exercise you added; deleting a body-weight day (saving again overwrites it).
