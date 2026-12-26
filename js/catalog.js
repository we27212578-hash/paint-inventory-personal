// 色表：依「品牌｜系列」載入對照表，用來在輸入色碼時自動帶出名稱與色票。
// 資料檔放在 catalog/ 資料夾，每個檔案註明來源；hex 是螢幕近似色，沒有 hex 表示找不到可靠資料。
import { S, brandName, seriesName, normCode, patch } from './store.js';

let index = null;
const cache = new Map();

function build(data) {
  // Citadel 沒有色碼，只能用名稱查
  const byCode = new Map(data.items.filter((it) => it.code).map((it) => [normCode(it.code), it]));
  const byName = new Map(data.items.map((it) => [it.name.toLowerCase(), it]));
  return { ...data, byCode, byName };
}

export async function loadCatalog(brand, series) {
  if (!brand || !series) return null;
  index ??= await fetch('catalog/index.json').then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
  const file = index[`${brand}|${series}`.toLowerCase()];
  if (!file) return null;
  if (!cache.has(file)) {
    cache.set(file, fetch(`catalog/${file}`).then((r) => r.json()).then(build).catch(() => null));
  }
  return cache.get(file);
}

// 載入全部色表（配色助理用來找「可以買什麼」），每一項帶上品牌與系列
export async function loadAllCatalogs() {
  index ??= await fetch('catalog/index.json').then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
  const files = [...new Set(Object.values(index))];
  const lists = await Promise.all(
    files.map((file) => {
      if (!cache.has(file)) cache.set(file, fetch(`catalog/${file}`).then((r) => r.json()).then(build).catch(() => null));
      return cache.get(file);
    }),
  );
  return lists.filter(Boolean).flatMap((c) => c.items.map((it) => ({ ...it, brand: c.brand, series: c.series })));
}

// 用色碼找：完全相符優先；只打數字（例如 11108）時，比對結尾
export function findByCode(catalog, input) {
  const n = normCode(input);
  if (!catalog || !n) return null;
  if (catalog.byCode.has(n)) return catalog.byCode.get(n);
  // 只打數字時先找號碼完全一樣的，例如 63 → XF-63；有兩個以上（X-1、XF-1）就不猜
  if (/^\d+$/.test(n)) {
    const same = [...catalog.byCode.entries()].filter(([code]) => code.replace(/^\D+/, '') === n);
    if (same.length) return same.length === 1 ? same[0][1] : null;
  }
  if (n.length < 3) return null;
  const hits = [...catalog.byCode.entries()].filter(([code]) => code.endsWith(n));
  return hits.length === 1 ? hits[0][1] : null;
}

export const findByName = (catalog, name) => catalog?.byName.get((name || '').trim().toLowerCase()) || null;

// 找出沒有色票、但色表裡查得到顏色的顏料。有色碼時只看色碼，避免同名不同色
export async function findMissingSwatches() {
  const out = [];
  for (const p of S.paints) {
    if (p.swatch_hex) continue;
    const catalog = await loadCatalog(brandName(p.brand_id), seriesName(p.series_id));
    const hit = p.code ? findByCode(catalog, p.code) : findByName(catalog, p.name);
    if (hit?.hex) out.push({ paint: p, hex: hit.hex.toLowerCase() });
  }
  return out;
}

export async function fillSwatches(list) {
  for (const { paint, hex } of list) await patch('paints', paint.id, { swatch_hex: hex });
}
