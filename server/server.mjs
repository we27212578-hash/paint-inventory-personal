// 顏料庫存（自用版）的本機伺服器：提供網頁、存資料和圖片。只用 Node.js 內建功能，不用安裝套件。
//
// 誰可以連：
//   這台電腦（http://localhost:8723）直接可以用
//   其他裝置要先用「設定 → 手機連線」的 QR code 開一次，之後靠 cookie 辨識
// 在外面使用時透過 Tailscale（自己裝置之間的加密私人網路）連回來，不要在路由器開放這個連接埠到網際網路。
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import dgram from 'node:dgram';
import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { openStore, UserError } from './store.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC = /^\/(index\.html|manifest\.webmanifest|sw\.js|(css|js|vendor|icons|catalog)\/[\w.-]+)$/;
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
};
const IMAGE_EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const COOKIE = 'paint_device';
const MB = 1024 * 1024;

const isLoopback = (addr = '') => addr === '::1' || addr.replace('::ffff:', '').startsWith('127.');
const hostName = (req) => (req.headers.host || '').replace(/:\d+$/, '').toLowerCase();
const isThisPc = (req) => isLoopback(req.socket.remoteAddress) && ['localhost', '127.0.0.1', '[::1]'].includes(hostName(req));

async function readBody(req, limit) {
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > limit) throw new UserError('檔案太大了。', 413);
    chunks.push(c);
  }
  return Buffer.concat(chunks);
}
async function readJson(req) {
  try {
    return JSON.parse((await readBody(req, 30 * MB)).toString('utf8'));
  } catch (e) {
    if (e instanceof UserError) throw e;
    throw new UserError('資料格式不正確。');
  }
}

// 這台電腦上網時用的位址，通常就是家裡 Wi-Fi 的那一個（只查詢路由，不會送出資料）
function mainAddress() {
  return new Promise((resolve) => {
    const s = dgram.createSocket('udp4');
    const done = (v) => {
      try { s.close(); } catch { /* 已關閉 */ }
      resolve(v);
    };
    s.once('error', () => done(null));
    s.connect(53, '1.1.1.1', () => done(s.address().address));
  });
}
// 整理出手機可以連的位址。anywhere：Tailscale 的位址（100.64.0.0/10），在家和外面都能用
export function pickAddresses(interfaces, main) {
  const all = Object.entries(interfaces).flatMap(([name, list]) => list
    .filter((a) => a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.'))
    .map((a) => ({ address: a.address, name, anywhere: /tailscale/i.test(name) && /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(a.address) })));
  const virtual = /virtual|vethernet|vmware|wsl|hyper-v|bluetooth/i;
  const rank = (a) => (a.anywhere ? 2 : a.address === main ? 1 : 0);
  return all
    .filter((a) => a.anywhere || a.address === main || !virtual.test(a.name))
    .sort((a, b) => rank(b) - rank(a));
}
const addresses = async () => pickAddresses(os.networkInterfaces(), await mainAddress());

export function createApp({ dir }) {
  const store = openStore(dir);
  const codeFile = path.join(dir, 'device-code.txt');
  let code = fs.existsSync(codeFile) ? fs.readFileSync(codeFile, 'utf8').trim() : '';
  const renewCode = () => {
    code = randomBytes(16).toString('hex');
    fs.writeFileSync(codeFile, code, { mode: 0o600 });
  };
  if (!/^[0-9a-f]{32}$/.test(code)) renewCode();

  const matches = (value) => typeof value === 'string' && value.length === code.length && timingSafeEqual(Buffer.from(value.padEnd(32).slice(0, 32)), Buffer.from(code));
  const cookieOf = (req) => (req.headers.cookie || '').split(/;\s*/).find((c) => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
  const allowed = (req) => isThisPc(req) || matches(cookieOf(req));
  const deviceCookie = () => `${COOKIE}=${code}; Path=/; Max-Age=34560000; HttpOnly; SameSite=Lax`;

  const send = (res, status, body, headers = {}) => {
    res.writeHead(status, { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-cache', ...headers });
    res.end(body);
  };
  const json = (res, value, status = 200) => send(res, status, JSON.stringify(value ?? null), { 'Content-Type': TYPES['.json'], 'Cache-Control': 'no-store' });
  const sendFile = (res, file, headers) => {
    fs.readFile(file, (err, buf) => (err ? send(res, 404, 'Not found') : send(res, 200, buf, { 'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream', ...headers })));
  };

  async function api(req, res, url) {
    // 擋下其他網站偷偷送來的請求
    if (req.method !== 'GET' && req.headers.origin) {
      let from = '';
      try { from = new URL(req.headers.origin).host; } catch { /* 不是正常來源 */ }
      if (from !== req.headers.host) throw new UserError('不接受其他網站送來的請求。', 403);
    }
    if (!allowed(req)) throw new UserError('這台裝置還沒連線。', 401);
    const [, , kind, a, b] = url.pathname.split('/').map(decodeURIComponent);

    if (kind === 'status') return json(res, { thisPc: isThisPc(req), dir: isThisPc(req) ? store.dir : null });
    if (kind === 'pair' && isThisPc(req)) {
      if (req.method === 'POST') renewCode();
      const port = req.socket.localPort;
      return json(res, { links: (await addresses()).map((x) => ({ name: x.name, anywhere: x.anywhere, address: `http://${x.address}:${port}`, link: `http://${x.address}:${port}/pair?code=${code}` })) });
    }
    if (kind === 'images') {
      if (req.method === 'POST') {
        const ext = IMAGE_EXT[(req.headers['content-type'] || '').split(';')[0]];
        if (!ext) throw new UserError('只能上傳 JPEG、PNG 或 WebP 圖片。');
        return json(res, { path: store.saveImage(a || `${randomUUID()}.${ext}`, await readBody(req, 15 * MB)) });
      }
      if (req.method === 'DELETE' && a) {
        store.removeImage(a);
        return json(res, null);
      }
    }
    if (kind === 'data' && a) {
      if (req.method === 'GET') return json(res, store.list(a));
      if (req.method === 'POST') return json(res, store.insert(a, await readJson(req)));
      if (req.method === 'PUT') return json(res, store.upsert(a, await readJson(req)));
      if (req.method === 'PATCH' && b) return json(res, store.update(a, b, await readJson(req)));
      if (req.method === 'DELETE' && b) {
        store.remove(a, b);
        return json(res, null);
      }
    }
    throw new UserError('沒有這個功能。', 404);
  }

  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname.startsWith('/api/')) return await api(req, res, url);
      if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed');
      if (url.pathname === '/pair') {
        if (!matches(url.searchParams.get('code'))) return send(res, 302, '', { Location: '/?pair=expired' });
        return send(res, 302, '', { Location: '/', 'Set-Cookie': deviceCookie(), 'Cache-Control': 'no-store' });
      }
      if (url.pathname.startsWith('/images/')) {
        if (!allowed(req)) return send(res, 401, '');
        return sendFile(res, store.imagePath(decodeURIComponent(url.pathname.slice(8))), { 'Cache-Control': 'private, max-age=604800' });
      }
      const page = url.pathname === '/' ? '/index.html' : url.pathname;
      if (!PUBLIC.test(page)) return send(res, 404, 'Not found');
      // 每次打開都延長這台裝置的有效期限
      const headers = page === '/index.html' && matches(cookieOf(req)) ? { 'Set-Cookie': deviceCookie() } : {};
      return sendFile(res, path.join(ROOT, page), headers);
    } catch (e) {
      if (!(e instanceof UserError)) console.error(e);
      const status = e instanceof UserError ? e.status : e instanceof URIError ? 400 : 500;
      if (res.headersSent) return res.end();
      return json(res, { error: status === 500 ? `電腦上的程式出錯了：${e.message}` : e.message }, status);
    }
  });
}

const openBrowser = (url) => {
  const [cmd, args] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : [process.platform === 'darwin' ? 'open' : 'xdg-open', [url]];
  spawn(cmd, args, { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
};

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  const port = Number(process.env.PAINT_PORT) || 8723;
  const dir = process.env.PAINT_DATA_DIR || path.join(os.homedir(), 'PaintInventoryData');
  const home = `http://localhost:${port}/`;
  const open = process.argv.includes('--open');
  try {
    const server = createApp({ dir });
    server.on('error', (e) => {
      if (e.code === 'EADDRINUSE') {
        console.log('顏料庫存已經在執行了。');
        if (open) openBrowser(home);
        setTimeout(() => process.exit(0), 500);
        return;
      }
      console.error(`無法啟動：${e.message}`);
      process.exit(1);
    });
    server.listen(port, async () => {
      console.log(`顏料庫存執行中。關掉這個視窗就會停止。\n\n  這台電腦：${home}`);
      for (const a of (await addresses()).slice(0, 1)) console.log(`  手機：先在電腦打開網站，到「設定 → 手機連線」掃 QR code（位址 http://${a.address}:${port}${a.anywhere ? '，在外面也能用' : ''}）`);
      console.log(`  資料存放：${dir}`);
      if (open) openBrowser(home);
    });
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
