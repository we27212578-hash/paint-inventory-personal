// 資料後端。平常連到自己電腦上的程式（server/server.mjs）；
// 網址加上 ?demo，或放在 GitHub Pages 上時，改用瀏覽器本機儲存（試用／測試用）。
import { TABLES, CASCADE } from './constants.js';

// 作業版網站也在 github.io 上，瀏覽器儲存空間是共用的，所以名稱必須不同，才不會互相影響
export const DEMO_KEY = 'paint-inventory-personal-demo';

export function isDemo() {
  return location.hostname.endsWith('.github.io') || new URLSearchParams(location.search).has('demo');
}

export function createBackend() {
  return isDemo() ? localBackend() : serverBackend();
}

// ---------------------------------------------------------------- 自己電腦上的程式
export async function call(path, { method = 'GET', body, blob } = {}) {
  let res;
  try {
    res = await fetch(`api/${path}`, {
      method,
      headers: blob ? { 'Content-Type': blob.type || 'image/jpeg' } : body ? { 'Content-Type': 'application/json' } : {},
      body: blob || (body ? JSON.stringify(body) : undefined),
    });
  } catch {
    throw new Error('連不上電腦。請確認電腦開著、顏料庫存正在執行，手機在家連同一個 Wi-Fi，在外面要打開 Tailscale。');
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const err = new Error(data?.error || `電腦上的程式沒有正常回應（${res.status}）。`);
    err.status = res.status;
    throw err;
  }
  return data;
}

function serverBackend() {
  return {
    demo: false,
    thisPc: false, // 是不是直接在存資料的那台電腦上開啟
    dir: null,
    // 確認這台裝置可以使用；還沒連線過的裝置會丟出 status 401
    async connect() {
      const s = await call('status');
      this.thisPc = s.thisPc;
      this.dir = s.dir;
    },
    list: (table) => call(`data/${table}`),
    insert: (table, rows) => call(`data/${table}`, { method: 'POST', body: rows }),
    upsert: (table, rows) => call(`data/${table}`, { method: 'PUT', body: rows }),
    update: (table, id, patch) => call(`data/${table}/${encodeURIComponent(id)}`, { method: 'PATCH', body: patch }),
    remove: (table, id) => call(`data/${table}/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    upload: async (blob) => (await call('images', { method: 'POST', blob })).path,
    // 用指定的檔名上傳，已經有同名檔案就覆蓋
    uploadAs: async (name, blob) => (await call(`images/${encodeURIComponent(name)}`, { method: 'POST', blob })).path,
    imageUrl: (path) => (path ? `images/${encodeURIComponent(path)}` : ''),
    removeImage: async (path) => {
      if (path) await call(`images/${encodeURIComponent(path)}`, { method: 'DELETE' }).catch(() => {});
    },
  };
}

// ---------------------------------------------------------------- 本機（試用模式）
function localBackend() {
  const KEY = DEMO_KEY;
  let db;
  try {
    db = JSON.parse(localStorage.getItem(KEY)) || {};
  } catch {
    db = {};
  }
  for (const t of TABLES) db[t] ||= [];
  const save = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify(db));
    } catch {
      /* 空間不足時只保留在記憶體 */
    }
  };
  const now = () => new Date().toISOString();
  const removeRow = (table, id) => {
    db[table] = db[table].filter((r) => r.id !== id);
    for (const [child, col, mode] of CASCADE[table] || []) {
      for (const row of [...db[child]]) {
        if (row[col] !== id) continue;
        if (mode === 'cascade') removeRow(child, row.id);
        else row[col] = null;
      }
    }
  };

  return {
    demo: true,
    async connect() {},
    async list(table) {
      return structuredClone(db[table]);
    },
    async insert(table, rows) {
      const made = rows.map((r) => ({ user_id: 'demo', created_at: now(), updated_at: now(), ...r }));
      db[table].push(...made);
      save();
      return structuredClone(made);
    },
    async upsert(table, rows) {
      const out = [];
      for (const r of rows) {
        const i = db[table].findIndex((x) => x.id === r.id);
        if (i >= 0) db[table][i] = { ...db[table][i], ...r, updated_at: now() };
        else db[table].push({ user_id: 'demo', created_at: now(), updated_at: now(), ...r });
        out.push(db[table].find((x) => x.id === r.id));
      }
      save();
      return structuredClone(out);
    },
    async update(table, id, patch) {
      const row = db[table].find((r) => r.id === id);
      if (!row) throw new Error('找不到這筆資料。');
      Object.assign(row, patch, { updated_at: now() });
      save();
      return structuredClone(row);
    },
    async remove(table, id) {
      removeRow(table, id);
      save();
    },
    async upload(blob) {
      return await new Promise((resolve, reject) => {
        const fr = new FileReader();
        fr.onload = () => resolve(fr.result);
        fr.onerror = () => reject(new Error('圖片讀取失敗。'));
        fr.readAsDataURL(blob);
      });
    },
    imageUrl(path) {
      return path || '';
    },
    async removeImage() {},
  };
}
