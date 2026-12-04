// Food data lookup for stumtum. One file, so it can be pasted into the dashboard editor.
//
// USDA FoodData Central first, Open Food Facts (no key) when USDA has nothing.
// The USDA key is the project secret USDA_API_KEY. It is only sent to USDA, in a
// request header, and never appears in any response.
//
// POST { "ids": [171287, ...] }   -> USDA foods by FoodData Central id
// POST { "query": "salmon" }      -> search
// Reply: { "foods": [{ source, id, name, brand, kcal, protein, carbs, fat }] }  (per 100 g)
// Only the signed-in user may call it.

const USDA_BASE = Deno.env.get('USDA_BASE_URL') || 'https://api.nal.usda.gov/fdc/v1';
const OFF_BASE = Deno.env.get('OFF_BASE_URL') || 'https://world.openfoodfacts.org';
const OFF_USER_AGENT = 'personal-food-log/1.0';

const GENERIC_TYPES = ['Foundation', 'SR Legacy', 'Survey (FNDDS)'];
// USDA nutrient numbers: energy (kcal), protein, fat, carbohydrate.
const ENERGY = ['208', '957', '958'];
const PROTEIN = ['203'];
const FAT = ['204'];
const CARBS = ['205', '205.2'];

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type, x-region, x-supabase-api-version, x-retry-count, traceparent, tracestate, baggage',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

type Food = {
  source: 'usda' | 'off';
  id: string;
  name: string;
  brand: string | null;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
};

function reply(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
}

function publishableKey(): string | undefined {
  try {
    const keys = JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS') || 'null');
    if (keys?.default) return keys.default;
  } catch { /* fall through to the older variable */ }
  return Deno.env.get('SUPABASE_ANON_KEY');
}

/** True only for a request that carries a valid signed-in user's token. */
async function isSignedIn(req: Request): Promise<boolean> {
  const auth = req.headers.get('Authorization') || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  const apikey = publishableKey() || req.headers.get('apikey') || '';
  if (!token || !apikey) return false;
  try {
    const res = await fetch(`${Deno.env.get('SUPABASE_URL')}/auth/v1/user`, {
      headers: { Authorization: `Bearer ${token}`, apikey },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) { await res.body?.cancel(); return false; }
    const user = await res.json();
    return Boolean(user?.id) && !user.is_anonymous;
  } catch {
    return false;
  }
}

const num = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : 0;
};

// deno-lint-ignore no-explicit-any
function fromUsda(f: any): Food | null {
  const byNumber: Record<string, number> = {};
  for (const n of f?.foodNutrients ?? []) {
    // search results use nutrientNumber/value, abridged foods number/amount, full foods nutrient.number/amount
    const number = String(n.nutrientNumber ?? n.number ?? n.nutrient?.number ?? '');
    const value = n.value ?? n.amount;
    if (number && typeof value === 'number') byNumber[number] = value;
  }
  const first = (numbers: string[]) => numbers.map((k) => byNumber[k]).find((v) => v !== undefined);
  const kcal = first(ENERGY);
  if (kcal === undefined || !f.description) return null; // useless without energy
  return {
    source: 'usda',
    id: String(f.fdcId),
    name: String(f.description),
    brand: f.brandName || f.brandOwner || null,
    kcal: num(kcal),
    protein: num(first(PROTEIN)),
    carbs: num(first(CARBS)),
    fat: num(first(FAT)),
  };
}

// deno-lint-ignore no-explicit-any
function fromOff(p: any): Food | null {
  const n = p?.nutriments ?? {};
  // energy_100g is in kilojoules
  const kcal = n['energy-kcal_100g'] ?? (n.energy_100g !== undefined ? Number(n.energy_100g) / 4.184 : undefined);
  const name = String(p?.product_name ?? '').trim();
  if (!name || !p.code || kcal === undefined) return null;
  const brands = Array.isArray(p.brands) ? p.brands.join(', ') : p.brands;
  return {
    source: 'off',
    id: String(p.code),
    name,
    brand: brands || null,
    kcal: Math.round(num(kcal) * 100) / 100,
    protein: num(n.proteins_100g),
    carbs: num(n.carbohydrates_100g),
    fat: num(n.fat_100g),
  };
}

const usable = (list: (Food | null)[]): Food[] => list.filter((f): f is Food => f !== null);

async function usda(path: string, body: unknown, key: string) {
  const res = await fetch(`${USDA_BASE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Api-Key': key },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(12_000),
  });
  if (!res.ok) { await res.body?.cancel(); throw new Error(`USDA ${res.status}`); }
  return res.json();
}

async function byIds(ids: number[], key: string): Promise<Food[]> {
  const list = await usda('/foods', { fdcIds: ids, format: 'abridged', nutrients: [203, 204, 205, 208, 957, 958] }, key);
  return usable((Array.isArray(list) ? list : []).map(fromUsda));
}

async function usdaSearch(query: string, dataType: string[], key: string): Promise<Food[]> {
  const found = await usda('/foods/search', { query, dataType, pageSize: 12, requireAllWords: true }, key);
  return usable((found?.foods ?? []).map(fromUsda));
}

async function offSearch(query: string): Promise<Food[]> {
  const params = new URLSearchParams({
    search_terms: query,
    search_simple: '1',
    action: 'process',
    json: '1',
    page_size: '12',
    fields: 'code,product_name,brands,nutriments',
  });
  const res = await fetch(`${OFF_BASE}/cgi/search.pl?${params}`, {
    headers: { 'User-Agent': OFF_USER_AGENT },
    signal: AbortSignal.timeout(12_000),
  });
  if (!res.ok) { await res.body?.cancel(); throw new Error(`Open Food Facts ${res.status}`); }
  const found = await res.json();
  return usable((found?.products ?? []).map(fromOff));
}

/** Plain USDA foods first, then USDA packaged foods, then Open Food Facts. */
async function search(query: string, key: string): Promise<Food[]> {
  try {
    let foods = await usdaSearch(query, GENERIC_TYPES, key);
    if (!foods.length) foods = await usdaSearch(query, ['Branded'], key);
    if (foods.length) return foods;
  } catch (e) {
    console.error('USDA search failed:', (e as Error).message);
  }
  return offSearch(query);
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return reply(405, { error: 'method' });
  if (!(await isSignedIn(req))) return reply(401, { error: 'sign in' });

  let body: { ids?: unknown; query?: unknown };
  try {
    body = await req.json();
  } catch {
    return reply(400, { error: 'body' });
  }

  const ids = body?.ids;
  const query = typeof body?.query === 'string' ? body.query.trim() : '';
  const validIds = Array.isArray(ids) && ids.length >= 1 && ids.length <= 20 &&
    ids.every((i) => Number.isInteger(i) && i > 0);
  if (!validIds && (query.length < 2 || query.length > 100)) return reply(400, { error: 'request' });

  const key = Deno.env.get('USDA_API_KEY');
  if (!key) {
    console.error('The USDA_API_KEY secret is not set.');
    return reply(500, { error: 'not configured' });
  }

  try {
    const foods = validIds ? await byIds(ids as number[], key) : await search(query, key);
    return reply(200, { foods });
  } catch (e) {
    console.error('Lookup failed:', (e as Error).message);
    return reply(502, { error: 'lookup failed' });
  }
});
