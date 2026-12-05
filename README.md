# stumtum

A personal food, gym and weight tracker for one person. Plain HTML, CSS and JavaScript, installed on
an iPhone from Safari with "Add to Home Screen". Data lives in your own free Supabase project.

## Files

```
docs/                  the website (GitHub Pages publishes this folder)
  config.js            project URL and publishable key: you fill these in
  index.html, styles.css, manifest.webmanifest, icons/
  js/                  main.js, api.js, ui.js, views/ (food, gym, settings, sign-in, chart)
  js/core/             text parser, food list, calorie goal, records, dates (no screen code)
  vendor/              the supabase-js library
supabase/
  schema.sql           tables, row-level security, one-account guard
  functions/food/      the food lookup (USDA, then Open Food Facts); the only place the USDA key is used
  config.jsonc         settings for a local Supabase stack
tests/                 acceptance and other tests, a local stand-in stack, recorded USDA responses
tools/                 local web server, setup check, icon and library copy scripts
PROGRESS.md            what is done, in progress, blocked
FAILURE_LOG.md         what failed and where it stands
```

## Setup steps (yours, in this order)

1. **Create the GitHub repository** named `stumtum`: public (free GitHub Pages needs a public repository)
   and empty (no README, licence or .gitignore).
2. **Push this folder** to it, from this folder:
   ```powershell
   git remote add origin https://github.com/<your-user>/stumtum.git
   ```
   ```powershell
   git push -u origin main
   ```
3. **Create a Supabase project** (free plan) at supabase.com.
4. **Run the SQL:** SQL Editor, New query, paste all of `supabase/schema.sql`, Run.
5. **Add your account:** Authentication, Users, Add user, Create new user: your email and a strong
   password, with "Auto Confirm User" on.
6. **Close sign-up:** Authentication, Sign In / Providers: turn off "Allow new users to sign up".
7. **Deploy the food function** with the name `food`, either:
   - in the dashboard: Edge Functions, Deploy a new function, Via Editor; paste all of
     `supabase/functions/food/index.ts`; deploy; then switch off JWT verification in the function's
     settings (the function checks the signed-in user itself); or
   - from this folder: `npx supabase login`, then
     `npx supabase functions deploy food --remote=<project ref> --use-api` (no Docker needed).
8. **Add the USDA key:** get a free key at https://fdc.nal.usda.gov/api-key-signup.html, then in
   Supabase: Edge Functions, Secrets, add `USDA_API_KEY`. Put it nowhere else (never in this folder:
   USDA disables keys it finds in public code).
9. **Fill in `docs/config.js`:** `SUPABASE_URL` (Project URL) and `SUPABASE_KEY` (the *publishable* key,
   never a secret key), from Settings, API Keys. Then commit and push.
10. **Enable GitHub Pages:** repository Settings, Pages, Deploy from a branch, `main`, folder `/docs`.
11. **Check it:** run `npm run check-live`, open `https://<your-user>.github.io/stumtum/`, sign in, and add
    "2 eggs" (it should log 143 kcal).
12. **iPhone:** open that address in Safari, Share, Add to Home Screen, then sign in inside the app.

Dashboard labels move now and then; the names above are what to look for.

## Free-tier limits

**Supabase (Free plan)**
- Two active projects per account in total.
- 500 MB database, 5 GB egress a month, 500,000 function calls a month. One person uses a small fraction.
- **A project with too little activity for about a week is paused.** A warning email comes first.
  Daily use normally keeps it awake. A paused project can be resumed from the dashboard for up to
  1 year; until then the app only shows its error message.
- No downloadable backups on the free plan.

**GitHub Pages (free account)**
- Public repository only. Site up to 1 GB, about 100 GB of traffic and 10 builds an hour (soft limits).
- All Pages sites of one account share one web address (`<your-user>.github.io`), so they share browser
  storage. Only publish sites you trust there.

**Food data**
- USDA FoodData Central: 1,000 requests an hour by default.
- Open Food Facts: 10 searches a minute. Its data is under the Open Database Licence.

## How it decides

- **Free text:** foods on the list in `docs/js/core/foods.js` with a known amount are logged at once.
  Anything else is offered to pick or search, with a grams box, or takes your own calories.
- **Your own food:** with the Calories box filled in, what you typed is logged as one entry with those
  calories and nothing is looked up. Such entries count calories only, not protein, carbs or fat.
- **Approximate weights:** 1 egg 50 g, 1 slice of bread 30 g, 1 cup cooked rice 158 g, 1 cup cooked pasta
  140 g, 1 cup milk 245 g, 1 tbsp oil 14 g, 1 tbsp peanut butter 16 g. Other amounts in ml count as
  1 g per ml. "Rice", "pasta" and "chicken" mean cooked (chicken: roasted breast).
- **Calorie goal:** Mifflin-St Jeor (male) x 1.375, minus your weekly loss x 7700 / 7. Never below 1500
  and the loss rate at most 1 kg a week (both in `docs/config.js`). Your own target replaces it.
- **Body weight:** one per day. The list under the chart changes or removes a saved one (the newest
  five show; "Show all" lists the rest). Saving the same date again also replaces it.
- **Record:** heavier than before, or as heavy with more reps.
- **Progression:** if every set in an exercise's last session reached 8 reps, +2.5 kg next session.

## Testing on this computer

No keys are needed; the tests use recorded USDA and Open Food Facts responses and a made-up key.

```powershell
npm install
```
```powershell
npm test
```

The browser tests run in headless Microsoft Edge (no window opens; set `BROWSER_CHANNEL=chrome` to use
Chrome). They run against `tests/stack/`: a real Postgres engine running `supabase/schema.sql`, the real
food function under Deno, and a stand-in for Supabase's sign-in and data services.

**Against a real local Supabase stack** (needs Docker): `.github/workflows/stack-tests.yml` does this on
GitHub after each push. To do it yourself, follow the same steps as that file.
