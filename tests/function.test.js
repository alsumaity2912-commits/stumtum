// The real Edge Function (supabase/functions/food) under Deno, against recorded USDA and
// Open Food Facts responses. The "USDA key" here is a made-up marker so leaks are easy to spot.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { startUpstream } from './stack/upstream.js';
import { startFunction } from './stack/function-process.js';

const KEY = 'FAKE-USDA-KEY-for-tests-7c1f9a';
const PUBLISHABLE = 'sb_publishable_test';
let upstream, auth, fn, fnNoKey;

// the one call the function makes to Supabase: who does this token belong to?
async function startAuth() {
  const server = http.createServer((req, res) => {
    const ok = req.url === '/auth/v1/user' && req.headers.apikey === PUBLISHABLE &&
      req.headers.authorization === 'Bearer user-token';
    res.writeHead(ok ? 200 : 401, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(ok ? { id: '00000000-0000-4000-8000-000000000001' } : { msg: 'bad token' }));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${server.address().port}`, close: () => new Promise((r) => { server.closeAllConnections(); server.close(r); }) };
}

const env = () => ({
  SUPABASE_URL: auth.url,
  SUPABASE_PUBLISHABLE_KEYS: JSON.stringify({ default: PUBLISHABLE }),
  USDA_BASE_URL: `${upstream.url}/fdc/v1`,
  OFF_BASE_URL: upstream.url,
});

before(async () => {
  upstream = await startUpstream({ apiKey: KEY });
  auth = await startAuth();
  fn = await startFunction({ ...env(), USDA_API_KEY: KEY });
  fnNoKey = await startFunction(env());
});
after(async () => {
  await Promise.all([fn?.close(), fnNoKey?.close()]);
  await Promise.all([upstream?.close(), auth?.close()]);
});

async function call(body, { token = 'user-token', target = fn, method = 'POST' } = {}) {
  upstream.state.requests = [];
  const headers = { apikey: PUBLISHABLE, 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(target.url, { method, headers, body: method === 'POST' ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined });
  const text = await res.text();
  assert.ok(!text.includes(KEY), 'the reply must never contain the USDA key');
  assert.ok(![...res.headers].some(([, v]) => v.includes(KEY)), 'nor may a reply header');
  return { status: res.status, headers: res.headers, data: text ? JSON.parse(text) : null, upstream: upstream.state.requests };
}

test('preflight is answered with CORS headers', async () => {
  const r = await call(null, { method: 'OPTIONS', token: null });
  assert.equal(r.status, 204);
  assert.equal(r.headers.get('access-control-allow-origin'), '*');
  for (const h of ['authorization', 'apikey', 'content-type', 'x-client-info']) {
    assert.match(r.headers.get('access-control-allow-headers'), new RegExp(h));
  }
});

test('strangers are turned away before anything is looked up', async () => {
  for (const token of [null, PUBLISHABLE, 'someone-else']) {
    const r = await call({ ids: [171287] }, { token });
    assert.equal(r.status, 401, String(token));
    assert.equal(r.upstream.length, 0);
  }
});

test('look up by id: per-100 g values from the recorded USDA data, key sent only as a header', async () => {
  const r = await call({ ids: [171287, 174925] });
  assert.equal(r.status, 200);
  const egg = r.data.foods.find((f) => f.id === '171287');
  assert.deepEqual(egg, { source: 'usda', id: '171287', name: 'Egg, whole, raw, fresh', brand: null, kcal: 143, protein: 12.6, carbs: 0.72, fat: 9.51 });
  assert.equal(r.data.foods.length, 2);
  assert.equal(r.upstream.length, 1);
  assert.equal(r.upstream[0].headers['x-api-key'], KEY);
  assert.ok(!r.upstream[0].search.includes(KEY) && !r.upstream[0].body.includes(KEY));
});

test('search: plain USDA foods answer first', async () => {
  const r = await call({ query: 'salmon' });
  assert.equal(r.status, 200);
  assert.ok(r.data.foods.length >= 5);
  assert.ok(r.data.foods.every((f) => f.source === 'usda' && f.kcal >= 0));
  assert.ok(r.data.foods.some((f) => f.name === 'Fish, salmon, raw' && f.kcal === 188));
  assert.deepEqual(r.upstream.map((q) => q.path), ['/fdc/v1/foods/search']);
});

test('search: Open Food Facts when USDA has nothing, and it never sees the key', async () => {
  const r = await call({ query: 'Almarai laban' });
  assert.equal(r.status, 200);
  assert.deepEqual(r.upstream.map((q) => q.path), ['/fdc/v1/foods/search', '/fdc/v1/foods/search', '/cgi/search.pl']);
  const first = r.data.foods[0];
  assert.deepEqual(first, { source: 'off', id: '6281007023122', name: 'Almarai fresh laban full fat', brand: 'Almarai', kcal: 62.22, protein: 3.16, carbs: 4.61, fat: 3.44 });
  const off = r.upstream[2];
  assert.ok(!JSON.stringify(off).includes(KEY));
  assert.equal(off.headers['user-agent'], 'personal-food-log/1.0');
});

test('USDA outage: search falls back to Open Food Facts, id lookup fails cleanly', async () => {
  upstream.state.usdaDown = true;
  try {
    const found = await call({ query: 'almarai laban' });
    assert.equal(found.status, 200);
    assert.equal(found.data.foods[0].source, 'off');
    const lookup = await call({ ids: [171287] });
    assert.equal(lookup.status, 502);
  } finally {
    upstream.state.usdaDown = false;
  }
});

test('without the secret the function says so, without guessing', async () => {
  const r = await call({ ids: [171287] }, { target: fnNoKey });
  assert.equal(r.status, 500);
  assert.equal(r.upstream.length, 0);
});

test('bad requests are refused', async () => {
  for (const body of ['not json', {}, { ids: [] }, { ids: ['1'] }, { ids: Array(21).fill(1) }, { query: 'a' }, { query: 'x'.repeat(101) }]) {
    const r = await call(body);
    assert.equal(r.status, 400, JSON.stringify(body));
    assert.equal(r.upstream.length, 0);
  }
  assert.equal((await call(null, { method: 'GET' })).status, 405);
});
