// After setup: checks the live project from the outside, the way a stranger would see it.
// Read-only. Uses the public values in docs/config.js and no password.
//   npm run check-live
import { pathToFileURL } from 'node:url';

const TABLES = ['profile', 'food_entries', 'water_entries', 'weights', 'exercises', 'workout_sets', 'cardio'];

export async function checkProject({ url, key }) {
  const results = [];
  const note = (ok, what, detail = '') => results.push({ ok, what, detail });
  const get = (path, options = {}) => fetch(`${url}${path}`, { ...options, headers: { apikey: key, ...options.headers } });

  const settings = await get('/auth/v1/settings');
  if (!settings.ok) {
    note(false, 'project reachable with the key in docs/config.js', `HTTP ${settings.status}`);
    return results;
  }
  note(true, 'project reachable with the key in docs/config.js');
  note((await settings.json()).disable_signup === true, 'sign-up is closed');

  for (const table of TABLES) {
    const r = await get(`/rest/v1/${table}?select=*&limit=1`);
    const detail = r.status === 404 ? 'table missing: run supabase/schema.sql'
      : r.ok ? 'signed-out visitors can query it: run supabase/schema.sql again' : '';
    note(r.status === 401 || r.status === 403, `table ${table} exists and refuses signed-out visitors`, detail);
  }

  const preflight = await get('/functions/v1/food', { method: 'OPTIONS' });
  note(preflight.ok && preflight.headers.get('access-control-allow-origin') !== null, 'food function is deployed and answers the browser',
    preflight.ok ? '' : `HTTP ${preflight.status}`);
  const stranger = await get('/functions/v1/food', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"query":"egg"}' });
  note(stranger.status === 401, 'food function refuses signed-out visitors', stranger.status === 401 ? '' : `HTTP ${stranger.status}`);
  return results;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { default: config } = await import('../docs/config.js');
  if (!config.SUPABASE_URL || !config.SUPABASE_KEY) {
    console.log('docs/config.js has no project URL and key yet.');
    process.exit(1);
  }
  const results = await checkProject({ url: config.SUPABASE_URL.replace(/\/$/, ''), key: config.SUPABASE_KEY });
  for (const r of results) console.log(`${r.ok ? 'ok  ' : 'FAIL'}  ${r.what}${r.detail ? `  (${r.detail})` : ''}`);
  console.log('\nNot checked here: the USDA key. Sign in and add "2 eggs": it should log 143 kcal.');
  process.exit(results.every((r) => r.ok) ? 0 : 1);
}
