// 資料存取：全部資料放在一個 data.json，圖片放在 images 資料夾。
// 每次寫入都先寫到暫存檔再換名，寫到一半當機也不會弄壞原本的檔案。
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { TABLES, CASCADE } from '../js/constants.js';

const KEEP_BACKUPS = 30; // 保留最近幾天的備份
const KEEP_DELETED_DAYS = 30; // 刪掉的圖片保留幾天，讓備份還原時找得到
const IMAGE_NAME = /^[\w-]{1,80}\.(jpg|jpeg|png|webp)$/i;

const DEFAULTS = {
  brands: { sort: 0 },
  series: { sort: 0 },
  paints: { item_class: 'paint', quantity: 1, status: 'full', owned: true },
  project_categories: { sort: 0 },
  projects: { status: 'planning' },
  project_sections: { sort: 0 },
  section_layers: { sort: 0 },
  layer_paints: { sort: 0 },
};

export class UserError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
// Windows 的防毒軟體可能短暫鎖住檔案，所以換名失敗時稍等再試
function replaceFile(from, to) {
  for (let i = 0; ; i++) {
    try {
      fs.renameSync(from, to);
      return;
    } catch (e) {
      if (i >= 8 || !['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) throw e;
      sleep(40 * (i + 1));
    }
  }
}

export function openStore(dir) {
  const file = path.join(dir, 'data.json');
  const images = path.join(dir, 'images');
  const backups = path.join(dir, 'backups');
  const deleted = path.join(dir, 'deleted-images');
  for (const d of [dir, images, backups, deleted]) fs.mkdirSync(d, { recursive: true });

  const read = () => {
    if (!fs.existsSync(file)) return Object.fromEntries(TABLES.map((t) => [t, []]));
    let raw;
    try {
      raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      throw new Error(`讀不懂資料檔 ${file}。為了避免蓋掉資料，程式先不啟動。可以從 ${backups} 找最近一天的備份，複製成 data.json 後再試。`);
    }
    return { ...raw, ...Object.fromEntries(TABLES.map((t) => [t, Array.isArray(raw[t]) ? raw[t] : []])) };
  };
  let db = read();

  const today = () => new Date().toLocaleDateString('sv');
  // 每天第一次寫入前，把目前的資料檔複製一份
  const backup = () => {
    const target = path.join(backups, `data-${today()}.json`);
    if (!fs.existsSync(file) || fs.existsSync(target)) return;
    fs.copyFileSync(file, target);
    const old = fs.readdirSync(backups).filter((f) => /^data-\d{4}-\d\d-\d\d\.json$/.test(f)).sort().slice(0, -KEEP_BACKUPS);
    for (const f of old) fs.unlinkSync(path.join(backups, f));
    const limit = Date.now() - KEEP_DELETED_DAYS * 86400e3;
    for (const f of fs.readdirSync(deleted)) {
      const p = path.join(deleted, f);
      if (fs.statSync(p).mtimeMs < limit) fs.unlinkSync(p);
    }
  };

  const save = () => {
    backup();
    const tmp = `${file}.tmp`;
    const fd = fs.openSync(tmp, 'w');
    try {
      fs.writeFileSync(fd, JSON.stringify(db));
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    replaceFile(tmp, file);
  };
  // 執行一次修改；中途出錯或寫不進硬碟時，記憶體也回到修改前
  const change = (fn) => {
    try {
      const out = fn();
      save();
      return out;
    } catch (e) {
      db = read();
      throw e;
    }
  };

  const table = (t) => {
    if (!TABLES.includes(t)) throw new UserError('沒有這個資料表。', 404);
    return db[t];
  };
  const now = () => new Date().toISOString();
  const rowsOf = (rows) => {
    if (!Array.isArray(rows) || rows.some((r) => !r || typeof r !== 'object' || Array.isArray(r))) throw new UserError('資料格式不正確。');
    return rows;
  };
  const make = (t, r) => ({ ...DEFAULTS[t], created_at: now(), ...r, id: String(r.id || randomUUID()), updated_at: r.updated_at || now() });
  const removeRow = (t, id) => {
    db[t] = db[t].filter((r) => r.id !== id);
    for (const [child, col, mode] of CASCADE[t] || []) {
      for (const row of [...db[child]]) {
        if (row[col] !== id) continue;
        if (mode === 'cascade') removeRow(child, row.id);
        else row[col] = null;
      }
    }
  };
  const imagePath = (name) => {
    if (!IMAGE_NAME.test(name)) throw new UserError('圖片檔名不正確。');
    return path.join(images, name);
  };

  return {
    dir,
    list: (t) => [...table(t)].sort((a, b) => String(a.created_at).localeCompare(String(b.created_at))),
    insert: (t, rows) => {
      table(t);
      return change(() => {
        const ids = new Set(db[t].map((r) => r.id));
        const made = rowsOf(rows).map((r) => make(t, r));
        for (const r of made) {
          if (ids.has(r.id)) throw new UserError('這筆資料已經存在，請重新整理後再試。', 409);
          ids.add(r.id);
        }
        db[t].push(...made);
        return made;
      });
    },
    upsert: (t, rows) => {
      table(t);
      return change(() => {
        const at = new Map(db[t].map((r, i) => [r.id, i]));
        return rowsOf(rows).map((r) => {
          const i = at.get(r.id);
          if (i !== undefined) return (db[t][i] = { ...db[t][i], ...r, updated_at: r.updated_at || now() });
          const made = make(t, r);
          at.set(made.id, db[t].push(made) - 1);
          return made;
        });
      });
    },
    update: (t, id, patch) => {
      table(t);
      rowsOf([patch]);
      return change(() => {
        const row = db[t].find((r) => r.id === id);
        if (!row) throw new UserError('找不到這筆資料，可能已經在其他裝置刪除。請重新整理。', 404);
        return Object.assign(row, patch, { id, updated_at: now() });
      });
    },
    remove: (t, id) => {
      table(t);
      change(() => removeRow(t, id));
    },
    imagePath,
    saveImage: (name, buffer) => {
      const target = imagePath(name);
      fs.writeFileSync(`${target}.tmp`, buffer);
      replaceFile(`${target}.tmp`, target);
      return name;
    },
    removeImage: (name) => {
      const from = imagePath(name);
      if (!fs.existsSync(from)) return;
      const to = path.join(deleted, name);
      replaceFile(from, to);
      fs.utimesSync(to, new Date(), new Date());
    },
  };
}
