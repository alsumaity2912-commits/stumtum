// A tiny web server for the app folder (docs/), the way GitHub Pages serves it.
//   node tools/serve.mjs            -> http://127.0.0.1:4173
// The tests pass their own settings to stand in for docs/config.js.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const SITE = fileURLToPath(new URL('../docs/', import.meta.url));

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
};

export function startAppServer({ port = 0, config = null, prefix = '/stumtum/' } = {}) {
  const server = http.createServer(async (req, res) => {
    const { pathname } = new URL(req.url, 'http://app');
    if (!pathname.startsWith(prefix)) {
      res.writeHead(302, { Location: prefix });
      return res.end();
    }
    let name = decodeURIComponent(pathname.slice(prefix.length)) || 'index.html';
    if (name.endsWith('/')) name += 'index.html';
    const file = path.resolve(SITE, name);
    if (!file.startsWith(path.resolve(SITE) + path.sep)) { res.writeHead(403); return res.end(); }
    try {
      let body;
      if (config && name === 'config.js') {
        body = `export default ${JSON.stringify(config)};\n`;
      } else {
        body = await readFile(file);
        // a local project (tests) lives at another address: let the page's security policy reach it
        if (config && name === 'index.html') {
          body = body.toString('utf8').replace("connect-src 'self'", `connect-src 'self' ${new URL(config.SUPABASE_URL).origin}`);
        }
      }
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      res.end(body);
    } catch {
      res.writeHead(404);
      res.end('not found');
    }
  });
  return new Promise((resolve) => {
    server.listen(port, '127.0.0.1', () => resolve({
      url: `http://127.0.0.1:${server.address().port}${prefix}`,
      close: () => new Promise((done) => { server.closeAllConnections(); server.close(done); }),
    }));
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { url } = await startAppServer({ port: Number(process.env.PORT) || 4173 });
  console.log(`serving docs/ at ${url}`);
}
