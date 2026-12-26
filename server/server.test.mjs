import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { createApp, pickAddresses } from './server.mjs';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'paint-'));
const start = async (dir) => {
  const server = createApp({ dir });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();
  // 用 http.request 才能自訂 Host，模擬手機（Host 是區網位址）與其他網站
  const req = (method, url, { body, host = `localhost:${port}`, headers = {} } = {}) => new Promise((resolve, reject) => {
    const raw = Buffer.isBuffer(body) ? body : body === undefined ? null : Buffer.from(JSON.stringify(body));
    const r = http.request({ port, method, path: url, headers: { Host: host, ...headers } }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const buf = Buffer.concat(chunks);
        let json = null;
        try { json = JSON.parse(buf); } catch { /* 不是 JSON */ }
        resolve({ status: res.statusCode, headers: res.headers, buf, json });
      });
    });
    r.on('error', reject);
    r.end(raw);
  });
  return { req, port, close: () => new Promise((r) => server.close(r)) };
};
const phone = '192.168.1.5:8723';

test('新增、修改、刪除會連動，重新啟動後資料還在', async () => {
  const dir = tmp();
  let a = await start(dir);
  await a.req('POST', '/api/data/brands', { body: [{ id: 'b', name: 'V' }] });
  await a.req('POST', '/api/data/series', { body: [{ id: 's', brand_id: 'b', name: 'MC' }] });
  const made = await a.req('POST', '/api/data/paints', { body: [{ id: 'p', brand_id: 'b', series_id: 's', name: 'Red' }] });
  assert.equal(made.json[0].owned, true);
  assert.equal(made.json[0].status, 'full');
  assert.equal((await a.req('POST', '/api/data/paints', { body: [{ id: 'p' }] })).status, 409);
  await a.req('PATCH', '/api/data/paints/p', { body: { id: 'x', status: 'low' } });
  await a.close();
  a = await start(dir);
  let p = (await a.req('GET', '/api/data/paints')).json;
  assert.deepEqual([p.length, p[0].id, p[0].status], [1, 'p', 'low']);
  await a.req('DELETE', '/api/data/brands/b');
  p = (await a.req('GET', '/api/data/paints')).json;
  assert.deepEqual([p[0].brand_id, p[0].series_id], [null, null]);
  assert.equal((await a.req('GET', '/api/data/series')).json.length, 0);
  assert.equal((await a.req('PATCH', '/api/data/paints/none', { body: {} })).status, 404);
  assert.equal((await a.req('GET', '/api/data/__proto__')).status, 404);
  await a.close();
});

test('同一批寫入有一筆出錯時，整批都不寫入', async () => {
  const a = await start(tmp());
  assert.equal((await a.req('POST', '/api/data/brands', { body: [{ id: '1' }, { id: '1' }] })).status, 409);
  assert.equal((await a.req('PUT', '/api/data/brands', { body: [{ id: '2' }, null] })).status, 400);
  assert.equal((await a.req('GET', '/api/data/brands')).json.length, 0);
  await a.close();
});

test('沒連線過的裝置看不到資料，掃過 QR code 才可以；重設後失效', async () => {
  const a = await start(tmp());
  await a.req('POST', '/api/images/x.jpg', { body: Buffer.from('jpg'), headers: { 'Content-Type': 'image/jpeg' } });
  for (const url of ['/api/data/paints', '/api/status', '/api/pair', '/images/x.jpg']) assert.equal((await a.req('GET', url, { host: phone })).status, 401, url);
  // 其他網域指到這台電腦（DNS rebinding）也不行
  assert.equal((await a.req('GET', '/api/data/paints', { host: 'evil.example' })).status, 401);
  const code = fs.readFileSync(path.join((await a.req('GET', '/api/status')).json.dir, 'device-code.txt'), 'utf8');
  assert.equal((await a.req('GET', '/pair?code=wrong', { host: phone })).headers['set-cookie'], undefined);
  const Cookie = (await a.req('GET', `/pair?code=${code}`, { host: phone })).headers['set-cookie'][0].split(';')[0];
  assert.equal((await a.req('GET', '/api/data/paints', { host: phone, headers: { Cookie } })).status, 200);
  assert.equal((await a.req('GET', '/images/x.jpg', { host: phone, headers: { Cookie } })).buf.toString(), 'jpg');
  // 手機不能取得配對碼，也看不到資料夾位置
  assert.equal((await a.req('GET', '/api/pair', { host: phone, headers: { Cookie } })).status, 404);
  assert.equal((await a.req('GET', '/api/status', { host: phone, headers: { Cookie } })).json.dir, null);
  await a.req('POST', '/api/pair');
  assert.equal((await a.req('GET', '/api/data/paints', { host: phone, headers: { Cookie } })).status, 401);
  await a.close();
});

test('手機連線位址：Tailscale 優先，略過虛擬網卡', () => {
  const ip = (address) => [{ address, family: 'IPv4', internal: false }];
  const nets = { 'vEthernet (WSL)': ip('172.20.0.1'), 'VirtualBox Host-Only Network': ip('192.168.56.1'), 'Wi-Fi': ip('192.168.1.5'), Tailscale: ip('100.101.2.3'), 乙太網路: ip('100.70.0.9') };
  const got = pickAddresses(nets, '192.168.1.5');
  assert.deepEqual(got.map((a) => [a.address, a.anywhere]), [['100.101.2.3', true], ['192.168.1.5', false], ['100.70.0.9', false]]);
  delete nets.Tailscale;
  assert.equal(pickAddresses(nets, '192.168.1.5')[0].address, '192.168.1.5');
});

test('擋下其他網站送來的請求與不該公開的檔案', async () => {
  const a = await start(tmp());
  const evil = { Origin: 'https://evil.example' };
  assert.equal((await a.req('POST', '/api/data/brands', { body: [{ id: '1' }], headers: evil })).status, 403);
  assert.equal((await a.req('DELETE', '/api/data/brands/1', { headers: { Origin: 'null' } })).status, 403);
  assert.equal((await a.req('POST', '/api/data/brands', { body: [{ id: '1' }], headers: { Origin: `http://localhost:${a.port}` } })).status, 200);
  for (const url of ['/server/server.mjs', '/package.json', '/.git/config', '/js/../package.json', '/js/%2e%2e/package.json', '/images/..%2fdata.json', '/images/data.json']) {
    assert.ok([400, 404].includes((await a.req('GET', url)).status), url);
  }
  assert.equal((await a.req('POST', '/api/images/..%2fx.jpg', { body: Buffer.from('x'), headers: { 'Content-Type': 'image/jpeg' } })).status, 400);
  assert.equal((await a.req('POST', '/api/images', { body: Buffer.from('x'), headers: { 'Content-Type': 'text/html' } })).status, 400);
  await a.close();
});

test('圖片可以上傳、覆蓋、刪除，刪掉的先保留', async () => {
  const dir = tmp();
  const a = await start(dir);
  const headers = { 'Content-Type': 'image/jpeg' };
  const { path: name } = (await a.req('POST', '/api/images', { body: Buffer.from('1'), headers })).json;
  await a.req('POST', `/api/images/${name}`, { body: Buffer.from('2'), headers });
  assert.equal((await a.req('GET', `/images/${name}`)).buf.toString(), '2');
  await a.req('DELETE', `/api/images/${name}`);
  assert.equal((await a.req('GET', `/images/${name}`)).status, 404);
  assert.ok(fs.existsSync(path.join(dir, 'deleted-images', name)));
  await a.close();
});

test('每天備份一次；資料檔損壞時不啟動，也不覆蓋它', async () => {
  const dir = tmp();
  let a = await start(dir);
  await a.req('POST', '/api/data/brands', { body: [{ id: '1' }] });
  await a.req('POST', '/api/data/brands', { body: [{ id: '2' }] });
  await a.close();
  const kept = fs.readdirSync(path.join(dir, 'backups'));
  assert.equal(kept.length, 1);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'backups', kept[0]))).brands.length, 1);
  fs.writeFileSync(path.join(dir, 'data.json'), '{壞掉');
  assert.throws(() => createApp({ dir }), /備份/);
  assert.equal(fs.readFileSync(path.join(dir, 'data.json'), 'utf8'), '{壞掉');
});
