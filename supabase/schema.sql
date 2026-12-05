-- =====================================================================================
-- stumtum database setup.
--
-- Run it once:  Supabase dashboard -> SQL Editor -> New query -> paste all -> Run.
-- Safe to run again: it only adds what is missing (and brings an older food table up to date).
-- It never deletes data.
--
-- 1. Tables for food, water, body weight, workouts, cardio and settings.
-- 2. Row-level security: a signed-in user reads and writes only their own rows;
--    signed-out visitors get nothing.
-- 3. A guard that refuses a second account (on top of turning sign-ups off).
-- =====================================================================================


-- 1. TABLES ---------------------------------------------------------------------------

create table if not exists public.profile (
  user_id          uuid         primary key default auth.uid() references auth.users (id) on delete cascade,
  hidden_tab       text         not null default 'gym' check (hidden_tab in ('food', 'gym')),  -- unused: nothing can be hidden
  height_cm        numeric(4,1) check (height_cm between 100 and 250),
  age_years        int          check (age_years between 10 and 110),
  loss_kg_per_week numeric(3,2) not null default 0 check (loss_kg_per_week between 0 and 2),
  calorie_target   int          check (calorie_target between 1000 and 10000)  -- null = calculated
);

create table if not exists public.food_entries (
  id         uuid         primary key default gen_random_uuid(),
  user_id    uuid         not null default auth.uid() references auth.users (id) on delete cascade,
  day        date         not null,
  label      text         not null check (char_length(label) between 1 and 200),  -- what was typed
  food_name  text         not null check (char_length(food_name) between 1 and 300),
  source     text         not null check (source in ('usda', 'off', 'own')),      -- own: your food, your calories
  source_id  text         not null check (char_length(source_id) between 1 and 80),
  grams      numeric(7,1) check (grams > 0 and grams <= 10000),                   -- empty only for your own food
  kcal       numeric(7,1) not null check (kcal >= 0),
  protein_g  numeric(7,1) not null check (protein_g >= 0),
  carbs_g    numeric(7,1) not null check (carbs_g >= 0),
  fat_g      numeric(7,1) not null check (fat_g >= 0),
  created_at timestamptz  not null default now(),
  constraint food_entries_weighed check (source = 'own' or grams is not null)
);

-- A food table made before "your own food" existed: allow it. No row is changed or removed.
do $$
begin
  if not exists (select 1 from pg_constraint
                 where conname = 'food_entries_weighed' and conrelid = 'public.food_entries'::regclass) then
    alter table public.food_entries
      drop constraint food_entries_source_check,
      add constraint food_entries_source_check check (source in ('usda', 'off', 'own')),
      alter column grams drop not null,
      add constraint food_entries_weighed check (source = 'own' or grams is not null);
  end if;
end
$$;

create table if not exists public.water_entries (
  id         uuid        primary key default gen_random_uuid(),
  user_id    uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  day        date        not null,
  ml         int         not null check (ml between 1 and 5000),
  created_at timestamptz not null default now()
);

-- One body weight per day. Used by both the food and the gym tab.
create table if not exists public.weights (
  user_id uuid         not null default auth.uid() references auth.users (id) on delete cascade,
  day     date         not null,
  kg      numeric(5,2) not null check (kg between 20 and 400),
  primary key (user_id, day)
);

-- Exercises you add yourself. The preset ones live in the app.
create table if not exists public.exercises (
  id         uuid        primary key default gen_random_uuid(),
  user_id    uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  name       text        not null check (char_length(name) between 1 and 60),
  created_at timestamptz not null default now()
);
create unique index if not exists exercises_name_once on public.exercises (user_id, lower(name));

-- One row per set.
create table if not exists public.workout_sets (
  id         uuid         primary key default gen_random_uuid(),
  user_id    uuid         not null default auth.uid() references auth.users (id) on delete cascade,
  day        date         not null,
  exercise   text         not null check (char_length(exercise) between 1 and 60),
  reps       int          not null check (reps between 1 and 1000),
  weight_kg  numeric(6,2) not null check (weight_kg between 0 and 1000),
  created_at timestamptz  not null default now()
);

-- Calories burned, one row per day. (The app no longer uses `steps`; the column stays.)
create table if not exists public.cardio (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  day     date not null,
  steps   int  check (steps between 0 and 200000),
  kcal    int  check (kcal between 0 and 20000),
  primary key (user_id, day)
);

create index if not exists food_entries_by_day  on public.food_entries (user_id, day);
create index if not exists water_entries_by_day on public.water_entries (user_id, day);
create index if not exists workout_sets_by_day  on public.workout_sets (user_id, day);


-- 2. ROW-LEVEL SECURITY ---------------------------------------------------------------
-- Every table: signed-out visitors get no access at all; a signed-in user only their own rows.

do $$
declare
  t text;
begin
  foreach t in array array['profile', 'food_entries', 'water_entries', 'weights', 'exercises', 'workout_sets', 'cardio']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on table public.%I to authenticated', t);
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t and policyname = 'owner_only') then
      execute format(
        'create policy owner_only on public.%I for all to authenticated '
        'using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)', t);
    end if;
  end loop;
end
$$;


-- 3. ONE ACCOUNT ONLY -----------------------------------------------------------------
-- Turning sign-ups off in the dashboard is the first lock. This is the second one:
-- once an account exists, the database refuses to create another, by any route.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create or replace function private.reject_second_account()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from auth.users) then
    raise exception 'sign-up is closed: this app has one account';
  end if;
  return new;
end
$$;
revoke execute on function private.reject_second_account() from public, anon, authenticated;

do $$
begin
  if not exists (
    select 1 from pg_trigger
    where tgname = 'one_account_only' and tgrelid = 'auth.users'::regclass
  ) then
    create trigger one_account_only
      before insert on auth.users
      for each row execute function private.reject_second_account();
  end if;
end
$$;
