// supabase/schema.sql in a real (in-memory) Postgres: privacy rules and the one-account guard.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createDatabase, runAs, SCHEMA_SQL } from './stack/db.js';

const TABLES = ['profile', 'food_entries', 'water_entries', 'weights', 'exercises', 'workout_sets', 'cardio'];
const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';

const INSERTS = {
  profile: (uid) => [`insert into public.profile (user_id, hidden_tab) values ($1, 'gym')`, [uid]],
  food_entries: (uid) => [
    `insert into public.food_entries (user_id, day, label, food_name, source, source_id, grams, kcal, protein_g, carbs_g, fat_g)
     values ($1, '2026-12-01', '2 eggs', 'Egg', 'usda', '171287', 100, 143, 12.6, 0.7, 9.5)`, [uid]],
  water_entries: (uid) => [`insert into public.water_entries (user_id, day, ml) values ($1, '2026-12-01', 250)`, [uid]],
  weights: (uid) => [`insert into public.weights (user_id, day, kg) values ($1, '2026-12-01', 80)`, [uid]],
  exercises: (uid) => [`insert into public.exercises (user_id, name) values ($1, 'Lat pulldown')`, [uid]],
  workout_sets: (uid) => [`insert into public.workout_sets (user_id, day, exercise, reps, weight_kg) values ($1, '2026-12-01', 'Bench press', 6, 60)`, [uid]],
  cardio: (uid) => [`insert into public.cardio (user_id, day, steps, kcal) values ($1, '2026-12-01', 8000, 300)`, [uid]],
};

const count = async (tx, table) => (await tx.query(`select count(*)::int as n from public.${table}`)).rows[0].n;

/** Two accounts side by side, to prove they cannot see each other (the guard is lifted for setup only). */
async function twoAccounts() {
  const db = await createDatabase();
  await db.exec('alter table auth.users disable trigger one_account_only');
  await db.exec(`insert into auth.users (id, email) values ('${A}', 'a@example.com'), ('${B}', 'b@example.com')`);
  await db.exec('alter table auth.users enable trigger one_account_only');
  return db;
}

test('schema.sql can be run twice', async () => {
  const db = await createDatabase();
  await db.exec(SCHEMA_SQL);
  await db.close();
});

test('every public table has row-level security and nothing for signed-out visitors', async () => {
  const db = await createDatabase();
  const { rows } = await db.query(
    `select c.relname as name, c.relrowsecurity as rls,
            has_table_privilege('anon', c.oid, 'select, insert, update, delete') as anon
     from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind = 'r' order by 1`);
  assert.deepEqual(rows.map((r) => r.name), [...TABLES].sort());
  for (const r of rows) {
    assert.equal(r.rls, true, `${r.name}: row-level security is off`);
    assert.equal(r.anon, false, `${r.name}: signed-out visitors have a grant`);
  }
  await db.close();
});

test('signed-out visitors can neither read nor write any table', async () => {
  const db = await twoAccounts();
  for (const table of TABLES) {
    await assert.rejects(runAs(db, null, (tx) => tx.query(`select * from public.${table}`)), /permission denied/);
    await assert.rejects(runAs(db, null, (tx) => tx.query(...INSERTS[table](A))), /permission denied/);
  }
  await db.close();
});

test('a user sees, changes and deletes only their own rows', async () => {
  const db = await twoAccounts();
  for (const table of TABLES) {
    await runAs(db, A, (tx) => tx.query(...INSERTS[table](A)));
    assert.equal(await runAs(db, A, (tx) => count(tx, table)), 1, `${table}: owner sees the row`);
    assert.equal(await runAs(db, B, (tx) => count(tx, table)), 0, `${table}: another account sees nothing`);
    // B cannot create a row in A's name, nor touch A's row
    await assert.rejects(runAs(db, B, (tx) => tx.query(...INSERTS[table](A))), /row-level security/, table);
    assert.equal((await runAs(db, B, (tx) => tx.query(`delete from public.${table}`))).affectedRows, 0, table);
    assert.equal(await runAs(db, A, (tx) => count(tx, table)), 1, `${table}: row survived`);
  }
  assert.equal((await runAs(db, B, (tx) => tx.query(`update public.weights set kg = 99`))).affectedRows, 0);
  await db.close();
});

test('user_id defaults to the signed-in user', async () => {
  const db = await twoAccounts();
  await runAs(db, A, (tx) => tx.query(`insert into public.water_entries (day, ml) values ('2026-12-01', 500)`));
  const { rows } = await db.query('select user_id from public.water_entries');
  assert.equal(rows[0].user_id, A);
  await db.close();
});

test('a second account cannot be created, even with sign-ups left open', async () => {
  const db = await createDatabase();
  await db.query(`insert into auth.users (id, email) values ($1, 'me@example.com')`, [A]);
  await assert.rejects(
    db.query(`insert into auth.users (id, email) values ($1, 'stranger@example.com')`, [B]),
    /sign-up is closed/);
  assert.equal((await db.query('select count(*)::int as n from auth.users')).rows[0].n, 1);
  // deleting the account by hand frees the slot again
  await db.query('delete from auth.users where id = $1', [A]);
  await db.query(`insert into auth.users (id, email) values ($1, 'me-again@example.com')`, [B]);
  await db.close();
});

test('the guard works when the sign-in service itself adds the account (not a superuser)', async () => {
  const db = await createDatabase();
  // like Supabase: auth.users belongs to the sign-in service's own role
  await db.exec(`
    create role supabase_auth_admin nologin;
    grant usage on schema auth to supabase_auth_admin;
    grant select, insert, delete on auth.users to supabase_auth_admin;
    set role supabase_auth_admin;`);
  await db.query(`insert into auth.users (id, email) values ($1, 'me@example.com')`, [A]); // the first account works
  await assert.rejects(db.query(`insert into auth.users (id, email) values ($1, 'second@example.com')`, [B]), /sign-up is closed/);
  await db.close();
});

const OWN_FOOD = `insert into public.food_entries (day, label, food_name, source, source_id, kcal, protein_g, carbs_g, fat_g)
  values ('2026-12-01', 'shawarma', 'shawarma', 'own', 'own', 450, 0, 0, 0)`;

test('your own food needs no weight; looked-up food still does', async () => {
  const db = await twoAccounts();
  await runAs(db, A, (tx) => tx.query(OWN_FOOD));
  for (const [source, grams] of [['usda', null], ['off', null], ['homemade', 100]]) {
    await assert.rejects(runAs(db, A, (tx) => tx.query(
      `insert into public.food_entries (day, label, food_name, source, source_id, grams, kcal, protein_g, carbs_g, fat_g)
       values ('2026-12-01', 'x', 'x', $1, '1', $2, 1, 0, 0, 0)`, [source, grams])), /violates check constraint/, source);
  }
  await db.close();
});

test('running schema.sql over the first food table allows your own food and keeps every row', async () => {
  const db = await twoAccounts();
  // the table as the first version made it
  await db.exec(`alter table public.food_entries
    drop constraint food_entries_weighed,
    drop constraint food_entries_source_check,
    add constraint food_entries_source_check check (source in ('usda', 'off')),
    alter column grams set not null`);
  await runAs(db, A, (tx) => tx.query(...INSERTS.food_entries(A)));
  await assert.rejects(runAs(db, A, (tx) => tx.query(OWN_FOOD)), /violates/);
  await db.exec(SCHEMA_SQL);
  await db.exec(SCHEMA_SQL); // and again
  await runAs(db, A, (tx) => tx.query(OWN_FOOD));
  const { rows } = await db.query('select source, grams::float8 as grams, kcal::float8 as kcal from public.food_entries order by kcal');
  assert.deepEqual(rows, [{ source: 'usda', grams: 100, kcal: 143 }, { source: 'own', grams: null, kcal: 450 }]);
  await db.close();
});

test('the database refuses nonsense values', async () => {
  const db = await twoAccounts();
  const bad = [
    `insert into public.water_entries (day, ml) values ('2026-12-01', -250)`,
    `insert into public.weights (day, kg) values ('2026-12-01', 5)`,
    `insert into public.workout_sets (day, exercise, reps, weight_kg) values ('2026-12-01', 'Squat', 0, 60)`,
    `insert into public.profile (hidden_tab) values ('settings')`,
    `insert into public.exercises (name) values ('')`,
  ];
  for (const sql of bad) await assert.rejects(runAs(db, A, (tx) => tx.query(sql)), /violates check constraint/, sql);
  await runAs(db, A, (tx) => tx.query(`insert into public.exercises (name) values ('Hip thrust')`));
  await assert.rejects(runAs(db, A, (tx) => tx.query(`insert into public.exercises (name) values ('hip THRUST')`)), /duplicate key/);
  await db.close();
});
