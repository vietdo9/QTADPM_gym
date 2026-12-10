import {createServer} from 'node:http';
import {createReadStream} from 'node:fs';
import {stat} from 'node:fs/promises';
import {dirname, extname, join, resolve, sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
import {openDatabase} from './db.mjs';
import {HttpError, json, readJson} from './http.mjs';
import {requestLogger, log} from './log.mjs';
import {changePassword, ensureAdministrator, identity, login, logout, register} from './accounts.mjs';
import {addAccount, editAccount, listAccounts, removeAccount} from './management.mjs';
import {auditHistory, readState, syncState} from './workouts.mjs';
import {coach} from './coach.mjs';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const web = join(root, 'web');
const androidOrigin = 'https://mobile.nhiptap.local';
const mime = {'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8',
  '.mjs':'text/javascript; charset=utf-8','.webp':'image/webp','.wasm':'application/wasm','.task':'application/octet-stream'};
const pool = await openDatabase();
try { await ensureAdministrator(pool, join(root, 'data')); }
catch (error) { await pool.end(); throw error; }
const limits = new Map();

function allowAttempt(request) {
  const address = request.socket.remoteAddress;
  const now = Date.now();
  if (limits.size > 100) for (const [ip, record] of limits) if (record.until <= now) limits.delete(ip);
  const record = limits.get(address);
  if (!record || record.until <= now) { limits.set(address, {until: now + 60_000, count: 1}); return; }
  if (++record.count > 30) throw new HttpError(429, 'Đã thử quá nhiều lần. Hãy đợi một phút.');
}
const requireRole = (account, role) => {
  if (account.role !== role) throw new HttpError(403, role === 'admin' ? 'Cần quyền quản trị.' : 'Chỉ thành viên dùng tính năng tập luyện.');
};

async function api(request, response, route) {
  if (request.headers.origin === androidOrigin) {
    response.setHeader('Access-Control-Allow-Origin', androidOrigin);
    response.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    response.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    response.setHeader('Vary', 'Origin');
    if (request.method === 'OPTIONS') { response.writeHead(204); response.end(); return; }
  }
  if (request.method !== 'POST') throw new HttpError(405, 'Chỉ chấp nhận POST.');
  if (route === 'login' || route === 'register') {
    allowAttempt(request);
    const input = await readJson(request);
    return json(response, 200, await (route === 'login' ? login(pool, input) : register(pool, input)));
  }
  const token = /^Bearer (\S+)$/.exec(request.headers.authorization || '')?.[1];
  const account = await identity(pool, token);
  const data = await readJson(request);
  if (route === 'session') return json(response, 200, {account});
  if (route === 'logout') { await logout(pool, token); return json(response, 200, {saved: true}); }
  if (route === 'password') { await changePassword(pool, account, data); return json(response, 200, {saved: true}); }
  if (route === 'sync' || route === 'coach') {
    requireRole(account, 'member');
    return json(response, 200, route === 'sync' ? {state: await syncState(pool, account.id, data)} : await coach(data?.mode, await readState(pool, account.id)));
  }
  if (route.startsWith('admin/')) {
    requireRole(account, 'admin');
    if (route === 'admin/accounts') return json(response, 200, await listAccounts(pool));
    if (route === 'admin/add') return json(response, 201, await addAccount(pool, account, data));
    if (route === 'admin/edit') return json(response, 200, await editAccount(pool, account, data?.id, data));
    if (route === 'admin/remove') return json(response, 200, await removeAccount(pool, account, data?.id, data?.confirmation));
    if (route === 'admin/history') return json(response, 200, await auditHistory(pool, data?.id, data));
  }
  throw new HttpError(404, 'Không tìm thấy API.');
}

const server = createServer(async (request, response) => {
  requestLogger(request, response, () => {});
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Referrer-Policy', 'no-referrer');
  try {
    const pathname = decodeURIComponent(new URL(request.url, 'http://127.0.0.1').pathname);
    if (pathname.startsWith('/api/')) return await api(request, response, pathname.slice(5));
    if (!['GET', 'HEAD'].includes(request.method)) throw new HttpError(405, 'Chỉ chấp nhận GET hoặc HEAD.');
    const target = resolve(web, '.' + (pathname === '/' ? '/index.html' : pathname));
    const kind = mime[extname(target)];
    if (!target.startsWith(web + sep) || !kind) throw new HttpError(404, 'Không tìm thấy trang.');
    const file = await stat(target).catch(() => null);
    if (!file?.isFile()) throw new HttpError(404, 'Không tìm thấy trang.');
    response.writeHead(200, {'Content-Type': kind, 'Content-Length': file.size, 'Cache-Control': 'no-cache',
      'Permissions-Policy': 'camera=(self), microphone=()'});
    if (request.method === 'HEAD') response.end();
    else createReadStream(target).on('error', () => response.destroy()).pipe(response);
  } catch (error) {
    if (response.headersSent) { response.destroy(); return; }
    const status = error.status || (error instanceof URIError ? 400 : 500);
    if (status === 500) log('error', 'Request failed', {code: error.code || error.name, route: request.url});
    json(response, status, {error: status === 500 ? 'Máy chủ chưa xử lý được yêu cầu.' : error.message});
  }
});

const host = process.env.HOST || '127.0.0.1';
server.listen(Number(process.env.PORT || 8791), host, () => {
  const url = 'http://' + (host === '0.0.0.0' ? '127.0.0.1' : host) + ':' + server.address().port;
  log('info', 'Nhịp Tập Next ready', {route: url});
  if (process.argv.includes('--open') && process.platform === 'win32') spawn('explorer.exe', [url], {windowsHide: true, stdio: 'ignore'}).on('error', () => {});
});
server.on('close', () => pool.end().catch(() => {}));
process.once('SIGINT', () => server.close());
process.once('SIGTERM', () => server.close());
