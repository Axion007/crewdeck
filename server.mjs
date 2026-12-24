import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Studio } from './lib/room.mjs';
import { builtins } from './lib/adapters.mjs';
import { demoAdapters } from './lib/demo.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));
const FILES = { '/': ['index.html', 'text/html'], '/app.js': ['app.js', 'text/javascript'], '/table.js': ['table.js', 'text/javascript'], '/style.css': ['style.css', 'text/css'], '/icon.svg': ['icon.svg', 'image/svg+xml'] };
const ROOM = { say: 'say', topup: 'topUp', stop: 'stop', resume: 'resume', swap: 'swap', decide: 'decide', recheck: 'recheck', remove: 'remove' };

export function createApp({ dir, adapters, demo = false }) {
  const clients = new Set(); let timer = null;
  const frame = () => `data: ${JSON.stringify(studio.view())}\n\n`;
  const studio = new Studio({ dir, adapters, demo, onChange: () => { timer ??= setTimeout(() => { timer = null; const f = frame(); for (const c of clients) c.write(f); }, 80); } });
  const send = (res, code, body) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(body ?? { ok: true })); };

  const server = http.createServer(async (req, res) => {
    res.setHeader('x-content-type-options', 'nosniff');
    res.setHeader('content-security-policy', "default-src 'self'; frame-ancestors 'none'");
    // This server starts programs, so only its own page on this computer may talk to it.
    const host = req.headers.host || '', port = server.address().port;
    if (![`localhost:${port}`, `127.0.0.1:${port}`].includes(host) || (req.headers.origin && req.headers.origin !== `http://${host}`)) return send(res, 403, { error: 'Forbidden' });
    const { pathname } = new URL(req.url, `http://${host}`);
    try {
      if (req.method === 'GET') {
        if (pathname === '/api/events') { res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' }); res.write(frame()); clients.add(res); req.on('close', () => clients.delete(res)); return; }
        const f = Object.hasOwn(FILES, pathname) && FILES[pathname]; if (!f) return send(res, 404, { error: 'Not found' });
        res.writeHead(200, { 'content-type': `${f[1]}; charset=utf-8`, 'cache-control': 'no-cache' }); return res.end(fs.readFileSync(path.join(root, 'public', f[0])));
      }
      if (req.method !== 'POST') return send(res, 405, { error: 'Not allowed' });
      if (!(req.headers['content-type'] || '').startsWith('application/json')) return send(res, 415, { error: 'Send JSON' });
      let raw = ''; for await (const c of req) { raw += c; if (raw.length > 1e5) return send(res, 413, { error: 'That is too long' }); }
      const body = JSON.parse(raw || '{}');
      if (pathname === '/api/rooms') return send(res, 200, { id: studio.create(body) });
      const m = pathname.match(/^\/api\/rooms\/(\w+)\/(\w+)$/), t = pathname.match(/^\/api\/agents\/(\w+)\/test$/);
      if (m && Object.hasOwn(ROOM, m[2])) return send(res, 200, studio[ROOM[m[2]]](m[1], body));
      if (t) return send(res, 200, await studio.test(t[1]));
      send(res, 404, { error: 'Not found' });
    } catch (e) { send(res, 400, { error: e.message }); }
  });
  return { server, studio };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const demo = process.argv.includes('--demo'), port = +(process.env.PORT || (demo ? 4318 : 4317));
  const { server, studio } = createApp({ dir: path.join(root, demo ? 'data-demo' : 'data'), adapters: demo ? demoAdapters : builtins, demo });
  server.on('error', (e) => { console.error(e.code === 'EADDRINUSE' ? `Port ${port} is busy. It may already be open at http://localhost:${port}` : e.message); process.exit(1); });
  server.listen(port, '127.0.0.1', () => console.log(`Open http://localhost:${port}`));
  for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { studio.stopAll(); setTimeout(() => process.exit(0), 400); });
}
