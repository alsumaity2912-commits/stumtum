// A local stand-in for a Supabase project's HTTP services, for machines without Docker.
//   Sign-in  /auth/v1/*       (a small imitation of Supabase Auth)
//   Data     /rest/v1/<table> (the PostgREST requests supabase-js sends, run in a REAL Postgres
//                              as the signed-in user, so schema.sql's row-level security decides)
//   Functions /functions/v1/* (forwarded to the real Edge Function running under Deno)
// It covers what this app and its tests use, not everything Supabase does.
import http from 'node:http';
import { createHmac, randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { createDatabase, runAs } from './db.js';
import { readBody } from './upstream.js';

const b64 = (v) => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64url');
const IDENT = /^[a-z_][a-z0-9_]*$/;
const OPERATORS = { eq: '=', neq: '<>', gt: '>', gte: '>=', lt: '<', lte: '<=' };

class HttpError extends Error {
  constructor(status, body) { super(body.message || body.msg); this.status = status; this.body = body; }
}
const restError = (status, code, message) => new HttpError(status, { code, message, details: null, hint: null });
const authError = (status, code, msg) => new HttpError(status, { code: status, error_code: code, msg });
const ident = (name) => {
  if (!IDENT.test(name)) throw restError(400, 'PGRST100', `bad name ${name}`);
  return `"${name}"`;
};

export async function startStandin({ anonKey, serviceKey, signupEnabled = false, functionUrl = () => null }) {
  const db = await createDatabase();
  const secret = randomBytes(32);
  const refreshTokens = new Map();
  const log = []; // every request and reply, for the tests to inspect
  const tables = new Set((await db.query(
    "select table_name from information_schema.tables where table_schema = 'public'")).rows.map((r) => r.table_name));

  // ---------------------------------------------------------------- tokens and users
  const sign = (claims) => {
    const head = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64(claims)}`;
    return `${head}.${createHmac('sha256', secret).update(head).digest('base64url')}`;
  };
  const verify = (token) => {
    const [h, p, s] = String(token).split('.');
    if (!s) return null;
    const expected = createHmac('sha256', secret).update(`${h}.${p}`).digest();
    const given = Buffer.from(s, 'base64url');
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
    const claims = JSON.parse(Buffer.from(p, 'base64url').toString());
    return claims.exp > Date.now() / 1000 ? claims : null;
  };
  const hash = (password, salt = randomBytes(8).toString('hex')) => `${salt}:${scryptSync(password, salt, 32).toString('hex')}`;
  const matches = (password, stored) => hash(password, stored.split(':')[0]) === stored;
  const userJson = (u) => ({
    id: u.id, aud: 'authenticated', role: 'authenticated', email: u.email,
    app_metadata: { provider: 'email' }, user_metadata: {}, is_anonymous: false,
    created_at: new Date(u.created_at).toISOString(),
  });
  const userById = async (id) => (await db.query('select * from auth.users where id = $1', [id])).rows[0];

  function session(u) {
    const now = Math.floor(Date.now() / 1000);
    const access_token = sign({ sub: u.id, email: u.email, role: 'authenticated', aud: 'authenticated', iat: now, exp: now + 3600, session_id: randomUUID() });
    const refresh_token = randomBytes(16).toString('hex');
    refreshTokens.set(refresh_token, u.id);
    return { access_token, token_type: 'bearer', expires_in: 3600, expires_at: now + 3600, refresh_token, user: userJson(u) };
  }

  async function createUser(email, password) {
    try {
      const { rows } = await db.query('insert into auth.users (email, password_hash) values ($1, $2) returning *', [email, hash(password)]);
      return userJson(rows[0]);
    } catch (e) {
      throw authError(500, 'unexpected_failure', `Database error creating new user: ${e.message}`);
    }
  }

  // ---------------------------------------------------------------- sign-in service
  async function auth(req, url, body, caller) {
    const path = url.pathname.slice('/auth/v1'.length);
    if (path === '/token' && url.searchParams.get('grant_type') === 'password') {
      const u = (await db.query('select * from auth.users where email = $1', [body?.email])).rows[0];
      if (!u || !matches(String(body?.password), u.password_hash)) throw authError(400, 'invalid_credentials', 'Invalid login credentials');
      return [200, session(u)];
    }
    if (path === '/token' && url.searchParams.get('grant_type') === 'refresh_token') {
      const u = await userById(refreshTokens.get(body?.refresh_token) ?? null);
      if (!u) throw authError(400, 'refresh_token_not_found', 'Invalid Refresh Token');
      refreshTokens.delete(body.refresh_token);
      return [200, session(u)];
    }
    if (path === '/user' && req.method === 'GET') {
      const u = caller.userId && await userById(caller.userId);
      if (!u) throw authError(401, 'bad_jwt', 'invalid token');
      return [200, userJson(u)];
    }
    if (path === '/logout') {
      for (const [token, id] of refreshTokens) if (id === caller.userId) refreshTokens.delete(token);
      return [204, null];
    }
    if (path === '/signup') {
      if (!signupEnabled) throw authError(422, 'signup_disabled', 'Signups not allowed for this instance');
      return [200, session(await userById((await createUser(body.email, body.password)).id))];
    }
    if (path === '/settings') return [200, { disable_signup: !signupEnabled, external: { email: true } }];
    if (path.startsWith('/admin/users')) {
      if (!caller.service) throw authError(403, 'not_admin', 'User not allowed');
      if (req.method === 'GET') return [200, { users: (await db.query('select * from auth.users')).rows.map(userJson) }];
      if (req.method === 'POST') return [200, await createUser(body.email, body.password)];
      if (req.method === 'DELETE') {
        await db.query('delete from auth.users where id = $1', [path.split('/')[3]]);
        return [200, {}];
      }
    }
    throw authError(404, 'not_found', 'not found');
  }

  // ---------------------------------------------------------------- data service
  function filters(url, params) {
    const where = [];
    for (const [key, value] of url.searchParams) {
      if (['select', 'order', 'limit', 'offset', 'on_conflict', 'columns'].includes(key)) continue;
      const [op, ...rest] = value.split('.');
      const operand = rest.join('.');
      if (op === 'in') {
        params.push(operand.replace(/^\(|\)$/g, '').split(',').map((v) => v.replace(/^"|"$/g, '')));
        where.push(`t.${ident(key)}::text = any($${params.length})`);
      } else if (OPERATORS[op]) {
        params.push(operand);
        where.push(`t.${ident(key)} ${OPERATORS[op]} $${params.length}`);
      } else throw restError(400, 'PGRST100', `unsupported filter ${value}`);
    }
    return where.length ? ` where ${where.join(' and ')}` : '';
  }
  const columnsOf = (url) => {
    const select = url.searchParams.get('select') || '*';
    return select === '*' ? '*' : select.split(',').map((c) => ident(c.trim())).join(', ');
  };

  async function rest(req, url, body, caller) {
    const table = url.pathname.slice('/rest/v1/'.length);
    if (!tables.has(table)) throw restError(404, '42P01', `relation "public.${table}" does not exist`);
    const T = `public.${ident(table)}`;
    const prefer = String(req.headers.prefer || '');
    const wantsRows = prefer.includes('return=representation');
    const params = [];
    let statement;

    if (req.method === 'GET') {
      const order = (url.searchParams.get('order') || '').split(',').filter(Boolean).map((part) => {
        const [col, dir] = part.split('.');
        return `t.${ident(col)} ${dir === 'desc' ? 'desc' : 'asc'}`;
      });
      statement = `select ${columnsOf(url)} from ${T} as t${filters(url, params)}`
        + (order.length ? ` order by ${order.join(', ')}` : '')
        + (url.searchParams.has('limit') ? ` limit ${Number(url.searchParams.get('limit'))}` : '')
        + (url.searchParams.has('offset') ? ` offset ${Number(url.searchParams.get('offset'))}` : '');
    } else if (req.method === 'POST') {
      const rows = Array.isArray(body) ? body : [body];
      const cols = Object.keys(rows[0] || {});
      const list = cols.map(ident).join(', ');
      params.push(JSON.stringify(rows));
      statement = `insert into ${T} (${list}) select ${list} from json_populate_recordset(null::${T}, $1::text::json)`;
      if (prefer.includes('resolution=')) {
        const target = (url.searchParams.get('on_conflict') || '').split(',').filter(Boolean).map(ident);
        if (!target.length) throw restError(400, 'PGRST100', 'upsert without on_conflict is not supported here');
        const updates = cols.filter((c) => !target.includes(ident(c))).map((c) => `${ident(c)} = excluded.${ident(c)}`);
        statement += ` on conflict (${target.join(', ')}) do ` +
          (prefer.includes('ignore-duplicates') || !updates.length ? 'nothing' : `update set ${updates.join(', ')}`);
      }
      statement += ' returning *';
    } else if (req.method === 'PATCH') {
      params.push(JSON.stringify(body));
      const set = Object.keys(body).map((c) => `${ident(c)} = p.${ident(c)}`).join(', ');
      statement = `update ${T} as t set ${set} from json_populate_record(null::${T}, $1::text::json) as p${filters(url, params)} returning t.*`;
    } else if (req.method === 'DELETE') {
      statement = `delete from ${T} as t${filters(url, params)} returning t.*`;
    } else throw restError(405, 'PGRST105', 'method not allowed');

    let rows;
    try {
      const sql = `with r as (${statement}) select coalesce(json_agg(r), '[]'::json)::text as body from r`;
      rows = JSON.parse((await runAs(db, caller.userId, (tx) => tx.query(sql, params))).rows[0].body);
    } catch (e) {
      const status = e.code === '42501' ? (caller.userId ? 403 : 401) : e.code === '23505' ? 409 : 400;
      throw restError(status, e.code || 'XX000', e.message);
    }

    if (req.method !== 'GET' && !wantsRows) return [req.method === 'POST' ? 201 : 204, null];
    if (String(req.headers.accept || '').includes('vnd.pgrst.object')) {
      if (rows.length !== 1) throw restError(406, 'PGRST116', 'JSON object requested, multiple (or no) rows returned');
      return [200, rows[0]];
    }
    return [req.method === 'POST' ? 201 : 200, rows];
  }

  // ---------------------------------------------------------------- gateway
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://standin');
    const cors = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': req.headers['access-control-request-headers'] || '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    };
    const text = await readBody(req);
    const entry = { method: req.method, url: req.url, headers: req.headers, body: text, status: 0, reply: '' };
    log.push(entry);
    const send = (status, body, headers = {}) => {
      entry.status = status;
      entry.reply = body === null || body === undefined ? '' : typeof body === 'string' ? body : JSON.stringify(body);
      res.writeHead(status, { ...cors, 'Content-Type': 'application/json', ...headers });
      res.end(entry.reply);
    };

    try {
      // Edge Functions answer their own preflight and check their own callers
      if (url.pathname.startsWith('/functions/v1/')) {
        const target = functionUrl(url.pathname.slice('/functions/v1/'.length));
        if (!target) return send(404, { message: 'Function not found' });
        const headers = { ...req.headers };
        delete headers.host;
        delete headers.connection;
        delete headers['content-length'];
        const reply = await fetch(target, { method: req.method, headers, body: ['GET', 'HEAD', 'OPTIONS'].includes(req.method) ? undefined : text });
        const out = await reply.text();
        entry.status = reply.status;
        entry.reply = out;
        res.writeHead(reply.status, Object.fromEntries(reply.headers));
        return res.end(out);
      }
      if (req.method === 'OPTIONS') return send(204, null);

      const apikey = req.headers.apikey;
      if (apikey !== anonKey && apikey !== serviceKey) return send(401, { message: 'Invalid API key' });
      const bearer = String(req.headers.authorization || '').replace(/^Bearer /, '');
      let userId = null;
      if (bearer && bearer !== anonKey && bearer !== serviceKey) {
        const claims = verify(bearer);
        if (!claims) return send(401, { code: 'PGRST301', message: 'JWT expired or invalid', msg: 'invalid token', error_code: 'bad_jwt' });
        userId = claims.sub;
      }
      const caller = { userId, service: apikey === serviceKey };
      const body = text ? JSON.parse(text) : null;
      if (url.pathname.startsWith('/auth/v1/')) return send(...await auth(req, url, body, caller));
      if (url.pathname.startsWith('/rest/v1/')) return send(...await rest(req, url, body, caller));
      return send(404, { message: 'not found' });
    } catch (e) {
      if (e instanceof HttpError) return send(e.status, e.body);
      console.error('stand-in error:', e);
      return send(500, { message: e.message });
    }
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    db,
    log,
    close: async () => {
      await new Promise((resolve) => { server.closeAllConnections(); server.close(resolve); });
      await db.close();
    },
  };
}
