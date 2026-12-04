// Stand-in for USDA FoodData Central and Open Food Facts: replays recorded responses (tests/fixtures).
// Remembers every request so tests can check where the USDA key travelled.
import http from 'node:http';
import { readFileSync } from 'node:fs';

const load = (name) => JSON.parse(readFileSync(new URL(`../fixtures/${name}`, import.meta.url), 'utf8'));

export function readBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
  });
}

export async function startUpstream({ apiKey, port = 0, host = '127.0.0.1' }) {
  const foods = load('usda-foods.json');
  const salmon = load('usda-search-salmon.json');
  const nothing = load('usda-search-nothing.json');
  const laban = load('off-search-almarai-laban.json');
  const state = { requests: [], usdaDown: false };

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://upstream');
    const text = await readBody(req);
    state.requests.push({ method: req.method, path: url.pathname, search: url.search, headers: req.headers, body: text });
    const send = (status, data) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(data));
    };

    if (url.pathname.startsWith('/fdc/v1/')) {
      if (state.usdaDown) return send(503, { error: 'down' });
      if (req.headers['x-api-key'] !== apiKey) return send(403, { error: { code: 'API_KEY_INVALID' } });
      const body = JSON.parse(text || '{}');
      if (url.pathname === '/fdc/v1/foods') return send(200, foods.filter((f) => body.fdcIds.includes(f.fdcId)));
      if (url.pathname === '/fdc/v1/foods/search') {
        const generic = !body.dataType.includes('Branded');
        return send(200, generic && body.query.toLowerCase() === 'salmon' ? salmon : nothing);
      }
      return send(404, {});
    }
    if (url.pathname === '/cgi/search.pl') {
      const q = (url.searchParams.get('search_terms') || '').toLowerCase();
      return send(200, q === 'almarai laban' ? laban : { count: 0, page: 1, page_size: 12, products: [] });
    }
    return send(404, {});
  });

  await new Promise((resolve) => server.listen(port, host, resolve));
  return {
    state,
    url: `http://127.0.0.1:${server.address().port}`,
    close: () => new Promise((resolve) => { server.closeAllConnections(); server.close(resolve); }),
  };
}
