// A real Postgres engine (PGlite) running supabase/schema.sql on top of a small Supabase shim.
// Used by the SQL tests and by the local stand-in for the Supabase services.
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

export const SCHEMA_SQL = readFileSync(new URL('../../supabase/schema.sql', import.meta.url), 'utf8');
const SHIM_SQL = readFileSync(new URL('./supabase-shim.sql', import.meta.url), 'utf8');

export async function createDatabase() {
  const db = new PGlite();
  await db.exec(SHIM_SQL);
  await db.exec(SCHEMA_SQL);
  return db;
}

/**
 * Run queries the way the Supabase Data API does: in a transaction, as the `authenticated`
 * role with the user's id in the token claims (or as `anon` when userId is null).
 */
export function runAs(db, userId, fn) {
  return db.transaction(async (tx) => {
    const role = userId ? 'authenticated' : 'anon';
    await tx.exec(`set local role ${role}`);
    const claims = JSON.stringify(userId ? { sub: userId, role } : { role });
    await tx.query("select set_config('request.jwt.claims', $1, true)", [claims]);
    return fn(tx);
  });
}
