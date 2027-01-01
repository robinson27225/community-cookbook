// Run the app on this computer with stand-ins for WikiTree and Google: npm run serve
// On the editors' page, sign in as Demo-Editor-3 (or use the backup code, test-editor-code). Nothing is saved after the server stops.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadBackend } from './gas-stubs.mjs';
import { answer } from './mock-wikitree.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.json': 'application/json' };

export function createServer({ today, onReport } = {}) {
  // MOCK_TODAY=2027-02-01 npm run serve shows the closed state. With MOCK_CLOSES=2026-12-30 as well,
  // MOCK_TODAY=2027-01-02 shows the week when only changes are open.
  const backend = loadBackend({ today: today ?? process.env.MOCK_TODAY ?? '2026-12-10', closes: process.env.MOCK_CLOSES, editors: 'Demo-Editor-3', proofreaders: ['Demo-Proofreader-4', 'Demo-Proofreader-5'] });
  const bodyOf = async (req) => {
    const parts = [];
    for await (const part of req) parts.push(part);
    return Buffer.concat(parts).toString('utf8');
  };
  const send = (res, status, type, body, headers = {}) => { res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', ...headers }); res.end(body); };

  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname === '/mock/backend') return send(res, 200, TYPES['.json'], JSON.stringify(backend.post(await bodyOf(req))));
      if (url.pathname === '/mock/report' && onReport) { onReport(JSON.parse(await bodyOf(req))); return send(res, 200, TYPES['.json'], '{}'); }
      if (url.pathname === '/mock/wikitree') {
        const params = Object.fromEntries(req.method === 'POST' ? new URLSearchParams(await bodyOf(req)) : url.searchParams);
        const cookie = req.headers.cookie ?? '';
        const session = cookie.match(/mock_session=([^;]+)/)?.[1] ?? '';
        if (params.action === 'clientLogin') {
          if (params.returnURL) {
            // A pretend login page: choose who to be.
            const link = (who, label) => {
              const back = new URL(params.returnURL);
              back.searchParams.set('authcode', ['/editor.html', '/proofread.html', '/preview.html'].includes(new URL(params.returnURL).pathname) ? `code-${who}~${Date.now()}` : who);
              return `<p><a href="${back.toString().replace(/"/g, '%22')}">${label}</a></p>`;
            };
            return send(res, 200, TYPES['.html'], `<!doctype html><title>Stand-in login</title><h1>Stand-in login</h1>${link('Demo-Member-1', 'Demo-Member-1 (on the Trusted Lists)')}${link('Demo-Visitor-2', 'Demo-Visitor-2 (not trusted)')}${link('Demo-Editor-3', 'Demo-Editor-3 (on the list of editors)')}${link('Demo-Proofreader-4', 'Demo-Proofreader-4 (on the list of proofreaders)')}${link('Demo-Proofreader-5', 'Demo-Proofreader-5 (on the list of proofreaders)')}`);
          }
          if (params.authcode) return send(res, 200, TYPES['.json'], JSON.stringify({ clientLogin: { result: 'Success', username: params.authcode, userid: '1' } }), { 'Set-Cookie': `mock_session=${params.authcode}; Path=/; SameSite=Lax` });
          if (params.doLogout) return send(res, 200, TYPES['.json'], '{"clientLogin":{"result":"ok"}}', { 'Set-Cookie': 'mock_session=; Path=/; Max-Age=0' });
          return send(res, 200, TYPES['.json'], JSON.stringify({ clientLogin: { result: session ? 'ok' : 'error' } }));
        }
        return send(res, 200, TYPES['.json'], JSON.stringify(answer(params, session)));
      }
      // Stand-in WikiTree pictures: every one is the same sample.
      if (url.pathname.startsWith('/photo.php/')) return send(res, 200, TYPES['.png'], await readFile(path.join(root, 'app/img/wikitree-logo.png')));
      const wanted = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname);
      const base = wanted.startsWith('/tools/') ? root : path.join(root, 'app');
      const file = path.join(base, wanted);
      if (!file.startsWith(base + path.sep)) return send(res, 403, 'text/plain', 'No');
      return send(res, 200, TYPES[path.extname(file)] ?? 'application/octet-stream', await readFile(file));
    } catch (error) {
      return send(res, error.code === 'ENOENT' ? 404 : 500, 'text/plain', error.code === 'ENOENT' ? 'Not found' : String(error));
    }
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT) || 8765;
  createServer().listen(port, '127.0.0.1', () => console.log(`Cookbook on http://localhost:${port}/ (editors: /editor.html, sign in as Demo-Editor-3)`));
}
