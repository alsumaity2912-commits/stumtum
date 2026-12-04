// One local copy of everything the app talks to, plus the app itself.
//
// Default: a stand-in for Supabase (real Postgres engine + real Edge Function under Deno).
// With STACK_URL set: a real `supabase start` stack, for machines that have Docker
// (see .github/workflows/stack-tests.yml for the variables). Recorded USDA and Open Food
// Facts responses are used either way; no real key is ever involved.
import config from '../../docs/config.js';
import { startAppServer } from '../../tools/serve.mjs';
import { startFunction } from './function-process.js';
import { startStandin } from './standin.js';
import { startUpstream } from './upstream.js';

export const EMAIL = 'me@example.com';
export const PASSWORD = 'correct horse battery';
export const REAL = Boolean(process.env.STACK_URL);

export async function startStack({ signupEnabled = false } = {}) {
  const usdaKey = process.env.STACK_USDA_KEY || 'FAKE-USDA-KEY-for-tests-7c1f9a';
  const closers = [];
  let url, anonKey, serviceKey, upstream, standin = null;

  if (REAL) {
    url = process.env.STACK_URL;
    anonKey = process.env.STACK_ANON_KEY;
    serviceKey = process.env.STACK_SERVICE_KEY;
    // the function inside Docker reaches this replay server on the host
    upstream = await startUpstream({ apiKey: usdaKey, port: Number(process.env.FIXTURE_PORT || 4999), host: '0.0.0.0' });
    closers.push(upstream.close);
  } else {
    anonKey = 'sb_publishable_local_test';
    serviceKey = 'sb_secret_local_test';
    upstream = await startUpstream({ apiKey: usdaKey });
    let functionUrl = null;
    standin = await startStandin({ anonKey, serviceKey, signupEnabled, functionUrl: (name) => (name === 'food' ? functionUrl : null) });
    url = standin.url;
    const fn = await startFunction({
      SUPABASE_URL: url,
      SUPABASE_PUBLISHABLE_KEYS: JSON.stringify({ default: anonKey }),
      USDA_API_KEY: usdaKey,
      USDA_BASE_URL: `${upstream.url}/fdc/v1`,
      OFF_BASE_URL: upstream.url,
    });
    functionUrl = fn.url;
    closers.push(fn.close, standin.close, upstream.close);
  }

  const app = await startAppServer({ config: { ...config, SUPABASE_URL: url, SUPABASE_KEY: anonKey } });
  closers.unshift(app.close);

  async function api(path, { method = 'GET', key = anonKey, token, body, headers = {} } = {}) {
    const res = await fetch(`${url}${path}`, {
      method,
      headers: { apikey: key, ...(token ? { Authorization: `Bearer ${token}` } : {}), 'Content-Type': 'application/json', ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    return { status: res.status, data: text ? JSON.parse(text) : null };
  }
  const admin = (path, options = {}) => api(`/auth/v1/admin/users${path}`, { ...options, key: serviceKey, token: serviceKey });

  /** Start over with exactly one account (and none of its old data: rows go with the account). */
  async function resetAccount() {
    const { data } = await admin('');
    for (const user of data.users) await admin(`/${user.id}`, { method: 'DELETE' });
    const made = await admin('', { method: 'POST', body: { email: EMAIL, password: PASSWORD, email_confirm: true } });
    if (made.status !== 200) throw new Error(`could not create the test account: ${JSON.stringify(made.data)}`);
    return made.data;
  }

  async function token() {
    const r = await api('/auth/v1/token?grant_type=password', { method: 'POST', body: { email: EMAIL, password: PASSWORD } });
    return r.data.access_token;
  }

  /** Rows of a table as the signed-in user sees them. */
  async function rows(table, query = '') {
    return (await api(`/rest/v1/${table}?select=*${query}`, { token: await token() })).data;
  }

  return {
    url, anonKey, serviceKey, usdaKey, upstream, standin, appUrl: app.url,
    api, admin, token, rows, resetAccount,
    close: async () => { for (const close of closers) await close(); },
  };
}
