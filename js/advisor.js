// 配色助理的核心。全部在瀏覽器裡計算，不呼叫任何 API，也不需要 key。
//
// 兩種用法，最後都整理成同一種結果格式，再經過 validate() 檢查：
//   網站配色：使用者自己指定部位與顏色，localAdvice() 用色差從庫存挑顏料、試算調色、找可以買的顏色
//   聊天 AI ：buildChatPrompt() 產生提問，使用者自己貼到 Claude、ChatGPT 等聊天網頁，
//             再把回答貼回來，由 readChatAnswer() 讀取
//
// 編號：P = 我的庫存，B = 色表（可購買）
import { S, brandName, seriesName, paintName } from './store.js';
import { ALL_CATEGORIES, MEDIUMS, FINISHES, STATUSES } from './constants.js';
import { loadAllCatalogs } from './catalog.js';

// ---------------------------------------------------------------- 顏色工具
function hexToLab(hex) {
  const n = parseInt(hex.slice(1), 16);
  const lin = (c) => {
    c /= 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const [r, g, b] = [lin((n >> 16) & 255), lin((n >> 8) & 255), lin(n & 255)];
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const x = f((r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047);
  const y = f(r * 0.2126 + g * 0.7152 + b * 0.0722);
  const z = f((r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
const isHex = (s) => /^#[0-9a-f]{6}$/i.test(s || '');
// 色差 ΔE（CIE76）：小於 10 幾乎一樣，20 左右是同色系，超過 40 就是不同顏色
export function deltaE(h1, h2) {
  if (!isHex(h1) || !isHex(h2)) return null;
  const a = hexToLab(h1);
  const b = hexToLab(h2);
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

const toRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const toHex = (rgb) => `#${rgb.map((c) => Math.round(Math.min(1, Math.max(0, c)) * 255).toString(16).padStart(2, '0')).join('')}`;
const linear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const gamma = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
// 估算兩色調在一起的顏色（簡化的 Kubelka-Munk：顏料混合會變暗，不能直接取平均）
export function mixHex(h1, h2, a, b) {
  const ks = (c) => {
    const r = Math.max(0.004, linear(c));
    return (1 - r) ** 2 / (2 * r);
  };
  const c1 = toRgb(h1);
  const c2 = toRgb(h2);
  return toHex(c1.map((c, i) => {
    const k = (ks(c) * a + ks(c2[i]) * b) / (a + b);
    return gamma(1 + k - Math.sqrt(k * k + 2 * k));
  }));
}

// 由顏色推測英文色名關鍵字，用來搜尋色表裡沒有色票的顏色。
// 這裡的色值是概略的代表色，只用來判斷「大概叫什麼顏色」。
const COLOR_WORDS = [
  ['#f5f5f2', 'white'], ['#e8dcc0', 'ivory', 'cream', 'bone'], ['#c9ccc9', 'light grey', 'pale grey'], ['#85898b', 'grey', 'neutral grey', 'medium grey'],
  ['#45494c', 'dark grey', 'german grey', 'grey'], ['#181818', 'black'],
  ['#c01f26', 'red', 'scarlet'], ['#e03a22', 'vermilion', 'bright red', 'orange red', 'red'], ['#6b1a22', 'dark red', 'burgundy', 'red'],
  ['#e8751a', 'orange'], ['#e8a81e', 'golden yellow', 'yellow'], ['#f4da25', 'yellow', 'lemon'], ['#b8944f', 'dark yellow', 'ochre', 'sand'],
  ['#d3bd8f', 'sand', 'beige', 'buff', 'tan'], ['#dba686', 'flesh', 'skin'], ['#8a5a33', 'brown', 'leather'], ['#4c2f1f', 'dark brown', 'chocolate', 'brown'],
  ['#8a3b24', 'red brown', 'rust', 'brown'], ['#8fbf3a', 'lime', 'yellow green', 'light green'], ['#2e8b45', 'green'], ['#1f4a2c', 'dark green', 'green'],
  ['#5c6238', 'olive', 'olive green'], ['#45452f', 'olive drab', 'olive'], ['#8fa79a', 'grey green', 'pale green'], ['#1f8a8a', 'turquoise', 'teal'],
  ['#8fc4e0', 'sky blue', 'light blue', 'pale blue'], ['#2563b0', 'blue'], ['#1d2a52', 'dark blue', 'navy', 'blue'], ['#5f7388', 'grey blue', 'blue grey'],
  ['#6a3a8c', 'purple', 'violet'], ['#b0307a', 'magenta'], ['#e58fae', 'pink'],
];
export function keywordsFor(hex, finish) {
  if (!isHex(hex)) return [];
  const [L, a, b] = hexToLab(hex);
  if (finish === 'metallic') {
    if (Math.hypot(a, b) < 18) return L > 45 ? ['silver', 'aluminium', 'steel'] : ['gunmetal', 'gun', 'steel'];
    const hue = (Math.atan2(b, a) * 180) / Math.PI;
    if (hue > 65 && hue < 110) return ['gold', 'brass'];
    if (hue > 20 && hue <= 65) return ['copper', 'bronze'];
    // 有顏色的金屬漆：除了顏色，名稱也常帶 metallic
    return ['metallic', ...keywordsFor(hex, 'matt')];
  }
  return COLOR_WORDS.map(([h, ...w]) => ({ d: deltaE(hex, h), w })).sort((x, y) => x.d - y.d)[0].w;
}

// ---------------------------------------------------------------- 顏料編號與搜尋
const PROCESS_CATS = new Set(['primer', 'varnish', 'wash', 'ink', 'filter', 'weathering']);
const NOT_BASE = new Set([...PROCESS_CATS, 'effect', 'terrain', 'pigment']);
// 「Silver Grey」「Golden Yellow」是一般顏色，不算金屬色
const METAL_WORDS = /\b(silver|steel|alumin\w*|metal\w*|chrome|gun ?metal|gold|bronze|copper|brass|iron)\b(?! (gr[ea]y|yellow|green|blue|brown))/i;
// 不是拿來當底色的產品，以及整個系列都是金屬漆的
const NOT_COLOR = /varnish|medium|primer|thinner|putty|mask|surfacer|clear|\bwash\b|\bink\b|smoke|pearl|fluorescent/i;
const NOT_COLOR_SERIES = /wash|primer|pigment|shade|contrast|technical|spray|xpress|ink|油畫|噴罐|quick gen/i;
const METAL_SERIES = /metal/i;
export const isMetalName = (name) => METAL_WORDS.test(name || '');
const words = (s) => (s || '').toLowerCase();

const label = (p) => [brandName(p.brand_id), seriesName(p.series_id), p.code, paintName(p)].filter(Boolean).join(' ');
const stockText = (p) => (!p.owned ? '尚未擁有' : p.status === 'empty' ? '已用完' : STATUSES[p.status]);
export const usable = (p) => p.owned && p.status !== 'empty';

// 每罐顏料的編號由資料庫 id 算出來，不會因為庫存增減而改變。
// 這樣在手機複製提問、過幾天在電腦貼回答，編號仍然對得上。
export function inventoryIds() {
  const ids = {};
  for (const p of [...S.paints].sort((a, b) => (a.id < b.id ? -1 : 1))) {
    let n = 0;
    for (const ch of String(p.id)) n = (n * 31 + ch.charCodeAt(0)) % 900000;
    while (ids[`P${100000 + n}`]) n = (n + 1) % 900000;
    ids[`P${100000 + n}`] = { kind: 'owned', paint: p };
  }
  for (const [id, c] of Object.entries(ids)) if (!c.paint.owned) delete ids[id];
  return ids;
}
const idOf = (ids, paint) => Object.keys(ids).find((id) => ids[id].paint?.id === paint.id);

function scoreCatalog(it, part, ownedSeries) {
  const name = words(it.name);
  let s = 0;
  for (const k of part.keywords_en) {
    if (k.length < 3) continue;
    if (new RegExp(`\\b${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(name)) s += 2;
    else if (name.includes(k)) s += 1;
  }
  if (!s) return 0;
  // 色名剛好就是關鍵字（例如 Silver）比「Silver Grey」更貼近
  if (part.keywords_en.includes(name.trim())) s += 1.5;
  if (part.finish === 'metallic' && /metal/i.test(it.series)) s += 1;
  if (/varnish|medium|primer|thinner|putty|mask/i.test(it.name)) s -= 2;
  if (part.finish === 'metallic' ? METAL_WORDS.test(it.name) : !METAL_WORDS.test(it.name)) s += 1;
  if (ownedSeries.has(`${it.brand}|${it.series}`.toLowerCase())) s += 0.5;
  return s;
}

// 從色表找可以買的顏色，最像的排前面；已經擁有的不列
// 有目標色時用色差找，色差夠小的優先；找不到才用英文色名
async function findToBuy(part, limit = 3) {
  const catalog = await loadAllCatalogs();
  const key = (brand, series, code, name) => words(code ? `${brand}|${code}` : `${brand}|${series}|${name}`);
  const owned = new Set(S.paints.filter((p) => p.owned).map((p) => key(brandName(p.brand_id), seriesName(p.series_id), p.code, p.name)));
  const ownedSeries = new Set(S.paints.map((p) => `${brandName(p.brand_id)}|${seriesName(p.series_id)}`.toLowerCase()));
  const pool = catalog.filter((it) => !owned.has(key(it.brand, it.series, it.code, it.name)));
  const near = !isHex(part.hex) ? [] : pool
    .filter((it) => it.hex && !NOT_COLOR.test(it.name) && !NOT_COLOR_SERIES.test(it.series) && !/^舊款/.test(it.line || ''))
    .filter((it) => (isMetalName(it.name) || METAL_SERIES.test(it.series)) === (part.finish === 'metallic'))
    .map((it) => ({ ...it, d: deltaE(part.hex, it.hex) }))
    .filter((it) => it.d <= OK)
    // 已經在用的系列稍微優先，方便混用
    .map((it) => ({ it, s: it.d - (ownedSeries.has(`${it.brand}|${it.series}`.toLowerCase()) ? 3 : 0) }))
    .sort((a, b) => a.s - b.s)
    .map((x) => x.it);
  if (near.length >= limit) return near.slice(0, limit);
  const got = new Set(near.map((it) => `${it.brand}|${it.series}|${it.code}|${it.name}`));
  const byName = pool
    // 有色票的已經用色差比過了，這裡不再列顏色不像的
    .filter((it) => !got.has(`${it.brand}|${it.series}|${it.code}|${it.name}`) && !(isHex(part.hex) && it.hex))
    .map((it) => ({ it, score: scoreCatalog(it, part, ownedSeries) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((x) => x.it);
  return [...near, ...byName].slice(0, limit);
}

// 替色表的項目編上 B 編號（同一色只編一次）
function buyId(ids, item) {
  const found = Object.keys(ids).find((id) => ids[id].item && ids[id].item.brand === item.brand && ids[id].item.series === item.series && ids[id].item.code === item.code && ids[id].item.name === item.name);
  if (found) return found;
  const id = `B${Object.values(ids).filter((c) => c.kind === 'buy').length + 1}`;
  ids[id] = { kind: 'buy', item };
  return id;
}

const buyReason = (it) => (it.d === undefined
  ? '依色名挑選，沒有色票可以比對，購買前請先看實際顏色。'
  : `色票${it.d <= CLOSE ? '很接近' : '同色系'}（色差 ΔE ${it.d.toFixed(0)}）。色票是近似色，購買前請再看實際顏色。`);

// ---------------------------------------------------------------- 網站配色
const CLOSE = 10; // 色差在這以內：幾乎一樣，直接用
const OK = 20; // 色差在這以內：同色系，可以接受；超過就建議購買
const MIX_OK = 15; // 調色是估算值，標準抓嚴一點
const RATIOS = [[3, 1], [2, 1], [1, 1], [1, 2], [1, 3]];

export async function localAdvice({ subject, parts }) {
  const ids = inventoryIds();
  const paints = Object.values(ids).map((c) => c.paint).filter((p) => p.item_class === 'paint');
  const base = paints.filter((p) => !NOT_BASE.has(p.category));
  const metal = (p) => p.finish === 'metallic' || isMetalName(p.name);
  const ref = (p) => `[${idOf(ids, p)}]`;
  const analysis = { subject, parts: parts.map((p) => ({ ...p, keywords_en: keywordsFor(p.hex, p.finish) })) };
  const advice = { summary: '', parts: [], steps: [], warnings: [] };
  const alts = {};
  let toBuy = 0;

  for (const part of analysis.parts) {
    const pool = base.filter((p) => metal(p) === (part.finish === 'metallic'));
    const ranked = pool
      .map((p) => ({ p, d: deltaE(part.hex, p.swatch_hex) }))
      .filter((x) => x.d !== null)
      .sort((a, b) => a.d - b.d);
    const ready = ranked.filter((x) => usable(x.p));
    const best = ready[0];
    const mix = part.finish === 'metallic' || (best && best.d <= CLOSE) ? null : bestMix(part.hex, ready.map((x) => x.p));
    const useMix = mix && mix.d <= MIX_OK && (!best || mix.d < best.d - 4);
    const row = { part: part.name, use: [], buy: [], mix: '', buy_note: '' };
    alts[part.name] = { use: [], buy: [] };

    if (useMix) {
      row.use.push({ id: idOf(ids, mix.a), role: '調色' }, { id: idOf(ids, mix.b), role: '調色' });
      row.mix = `${ref(mix.a)}：${ref(mix.b)} 約 ${mix.ratio[0]}：${mix.ratio[1]}（估算色差 ΔE ${mix.d.toFixed(0)}，請先少量試調）`;
    } else if (best && best.d <= OK) {
      row.use.push({ id: idOf(ids, best.p), role: '底色', note: best.d <= CLOSE ? '' : '同色系，但不完全一樣。' });
    }
    const used = new Set(row.use.map((u) => u.id));
    // 備選：其他接近的；沒有色票的只能看名稱
    const similar = ready.filter((x) => x.d <= OK + 5).map((x) => idOf(ids, x.p));
    const byName = pool
      .filter((p) => usable(p) && !p.swatch_hex && part.keywords_en.some((k) => words(p.name).includes(k)))
      .map((p) => idOf(ids, p));
    alts[part.name].use = [...similar, ...byName].filter((id) => !used.has(id)).slice(0, 4);

    if (!row.use.length) {
      toBuy++;
      const empty = ranked.find((x) => !usable(x.p) && x.d <= CLOSE);
      const found = (await findToBuy(part, 4)).map((it) => buyId(ids, it));
      if (empty) row.buy.push({ id: idOf(ids, empty.p), reason: '原本就有這個顏色，但已經用完。' });
      else if (found.length) row.buy.push({ id: found[0], reason: buyReason(ids[found[0]].item) });
      else row.buy_note = '色表裡找不到夠接近的顏色，請自行挑選。';
      alts[part.name].buy = found.filter((id) => !row.buy.some((b) => b.id === id)).slice(0, 3);
    }
    advice.parts.push(row);
  }

  // ---- 步驟（固定範本，依庫存填入顏料）
  const step = (title, part, list, detail) => advice.steps.push({ title, part, ids: list, detail });
  const ofCat = (...cats) => paints.filter((p) => cats.includes(p.category) && usable(p));
  const primer = ofCat('primer')[0];
  step('清潔', '全部', [], '用中性清潔劑洗去脫模劑與油脂，完全晾乾。');
  step('底漆', '全部', primer ? [idOf(ids, primer)] : [], primer ? `薄噴或薄塗 ${ref(primer)}，讓後續顏料附著。` : '庫存裡沒有可用的底漆，建議先準備一罐。');
  for (const r of advice.parts) {
    const list = [...r.use, ...r.buy].map((x) => x.id);
    const names = list.map((id) => `[${id}]`).join('、');
    step('底色', r.part, list, !list.length ? '準備好接近目標色的顏料後，分 2～3 層薄塗。' : r.mix ? `先調色：${r.mix}。一次調足用量，再分 2～3 層薄塗。` : `用 ${names} 分 2～3 層薄塗，每層乾透再上下一層。`);
  }
  const plain = base.filter((p) => usable(p) && p.swatch_hex && !metal(p));
  const byL = plain.map((p) => ({ p, L: hexToLab(p.swatch_hex)[0] })).sort((a, b) => a.L - b.L);
  const dark = byL[0]?.L < 15 ? byL[0].p : null;
  const light = byL.at(-1)?.L > 90 ? byL.at(-1).p : null;
  if (dark || light) {
    step('陰影與高光', '全部', [dark, light].filter(Boolean).map((p) => idOf(ids, p)), [
      dark && `底色加一點 ${ref(dark)} 畫在凹處當陰影`, light && `底色加一點 ${ref(light)} 畫在邊緣當高光`,
    ].filter(Boolean).join('；') + '。');
  }
  const wash = ofCat('wash')[0];
  if (wash) step('墨線與漬洗', '全部', [idOf(ids, wash)], `用 ${ref(wash)} 帶出刻線與凹處細節，多餘的擦掉。`);
  const finishes = analysis.parts.map((p) => p.finish).filter((f) => f !== 'metallic');
  const want = ['matt', 'satin', 'gloss'].sort((a, b) => finishes.filter((f) => f === b).length - finishes.filter((f) => f === a).length)[0];
  const coat = ofCat('varnish').find((p) => p.finish === want);
  step('保護漆', '全部', coat ? [idOf(ids, coat)] : [], coat ? `全部乾透後，用 ${ref(coat)} 統一光澤並保護表面。` : `全部乾透後上${FINISHES[want]}保護漆。庫存裡目前沒有可用的${FINISHES[want]}保護漆。`);

  const mediums = new Set(advice.parts.flatMap((r) => r.use.map((u) => ids[u.id].paint.medium)).filter(Boolean));
  if (mediums.size > 1) advice.warnings.push(`這次用到不同漆性的顏料（${[...mediums].map((m) => MEDIUMS[m] || m).join('、')}），不要混在一起調色。硝基漆不要直接疊在水性漆上。`);
  const noSwatch = base.filter((p) => usable(p) && !p.swatch_hex).length;
  if (noSwatch) advice.warnings.push(`庫存中有 ${noSwatch} 種顏料沒有設定色票，無法比對顏色，可能漏掉合適的選擇。`);
  const okCount = advice.parts.length - toBuy;
  advice.summary = `${advice.parts.length} 個部位中，${okCount} 個可以用手上的顏料完成${toBuy ? `，${toBuy} 個需要購買或補貨` : ''}。`;
  return { analysis, advice, ids, alts };
}

// 在庫存中找兩罐調色後最接近目標的組合。只配同漆性，且只用一般漆
function bestMix(target, paints) {
  const pool = paints.filter((p) => p.category === 'general').slice(0, 80);
  let best = null;
  for (let i = 0; i < pool.length; i++) {
    for (let j = i + 1; j < pool.length; j++) {
      if (pool[i].medium !== pool[j].medium) continue;
      for (const ratio of RATIOS) {
        const d = deltaE(target, mixHex(pool[i].swatch_hex, pool[j].swatch_hex, ...ratio));
        if (!best || d < best.d) best = { a: pool[i], b: pool[j], ratio, d };
      }
    }
  }
  return best;
}

// ---------------------------------------------------------------- 聊天 AI：產生提問
const CHAT_RULES = `你是專業的模型塗裝顧問，請根據我「實際擁有的顏料」給出配色與塗裝步驟。

規則：
1. 使用庫存顏料時，只能寫「我的庫存」清單裡的編號（P 開頭），編號要照抄。文字中提到顏料也寫編號，例如 [P123456]。
2. 不要自己寫出任何品牌、色號或顏料名稱。
3. 優先使用庫存。標示「已用完」的不能當作手上有。
4. 庫存沒有合適的顏色時，放進 need，描述需要什麼顏色就好，我的系統會去色表找對應的產品。
5. 可以用兩、三個庫存色調色，在 mix 寫出比例，例如「[P123456]:[P654321] = 3:1」。
6. 注意漆性：水性壓克力上面可以疊琺瑯墨線；硝基漆不要直接疊在水性漆上。
7. 部位 2～6 個。步驟依實際操作順序：清潔、底漆、大面積底色、細部、陰影／高光、墨線、水貼、保護漆。
8. 我有附參考圖的話，顏色以圖片中實際看到的為準；不確定確切型號就用一般描述，不要猜型號。
9. 描述不夠具體時，自己做合理的假設，寫在 assumption。
10. 全部用繁體中文，口吻簡潔具體。

請只輸出一個 JSON 程式碼區塊，不要加其他說明，格式：
{
 "subject": "作品簡稱",
 "assumption": "你做的假設，可空白",
 "summary": "一兩句總結",
 "parts": [
  {"name": "部位名稱", "color_zh": "顏色描述", "hex": "#RRGGBB 目標顏色", "finish": "matt｜satin｜gloss｜metallic 擇一",
   "use": [{"id": "P123456", "role": "底色｜陰影｜高光｜細節", "note": "怎麼用"}],
   "mix": "調色建議，可空白",
   "need": [{"color_zh": "需要的顏色", "hex": "#RRGGBB", "finish": "同上", "keywords_en": ["3～6 個英文色名，例如 silver"], "reason": "為什麼需要"}]}
 ],
 "steps": [{"title": "步驟名稱", "part": "部位名稱，或「全部」", "ids": ["P123456"], "detail": "具體作法"}],
 "warnings": ["需要注意的事，可空陣列"]
}`;

export function buildChatPrompt(text) {
  const lines = Object.entries(inventoryIds()).map(([id, { paint: p }]) => [
    id, label(p), ALL_CATEGORIES[p.category], MEDIUMS[p.medium], FINISHES[p.finish], p.swatch_hex, stockText(p),
  ].filter(Boolean).join(' | '));
  return `${CHAT_RULES}

【我想塗的東西】
${text || '（請看我附上的參考圖）'}

【我的庫存】（編號 | 名稱 | 種類 | 漆性 | 光澤 | 色票 | 剩餘）
${lines.join('\n') || '（目前沒有顏料）'}`;
}

// ---------------------------------------------------------------- 聊天 AI：讀取貼回來的回答
export function parseJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    const m = text.match(/\{[\s\S]*\}/);
    if (m) {
      try {
        return JSON.parse(m[0]);
      } catch { /* 下面丟錯 */ }
    }
    throw new Error('讀不懂貼上的內容。請確認有複製到完整的回答（從 { 開始到 } 結束），或請聊天 AI「只輸出 JSON，再給我一次」。');
  }
}

const list = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []);
const FIN = ['matt', 'satin', 'gloss', 'metallic'];
const finishOf = (v, fallback = 'matt') => (FIN.includes(v) ? v : fallback);

export async function readChatAnswer(answer) {
  // 提問裡的格式範例本身也是合法的 JSON，要先擋下來，否則會被當成回答
  if (answer.includes('【我的庫存】')) throw new Error('這是複製出去的提問，不是回答。請到聊天 AI 送出提問後，複製它的回答貼回來。');
  const j = parseJson(answer);
  if (!list(j?.parts).length) throw new Error('貼上的內容裡沒有配色資料，請確認有複製到聊天 AI 的完整回答。');
  const ids = inventoryIds();
  const alts = {};
  const seen = new Set();
  const parts = [];
  const analysis = { subject: String(j.subject || '').trim(), assumption: String(j.assumption || '').trim().replace(/[。．.\s]+$/, ''), parts: [] };
  for (const p of list(j.parts)) {
    // 同名的部位加上編號，才不會互相蓋掉
    let name = String(p.name || p.part || '未命名部位');
    for (let i = 2; seen.has(name); i++) name = `${String(p.name || p.part || '未命名部位')} ${i}`;
    seen.add(name);
    const hex = isHex(p.hex) ? p.hex.toLowerCase() : null;
    const finish = finishOf(p.finish);
    analysis.parts.push({ name, hex, finish, color_zh: String(p.color_zh || '') });
    alts[name] = { use: [], buy: [] };
    const buy = [];
    const notes = [];
    for (const n of list(p.need)) {
      const nHex = isHex(n.hex) ? n.hex.toLowerCase() : hex;
      const nFin = finishOf(n.finish, finish);
      const given = (Array.isArray(n.keywords_en) ? n.keywords_en : []).map((k) => String(k).toLowerCase().trim()).filter(Boolean).slice(0, 8);
      const found = (await findToBuy({ hex: nHex, finish: nFin, keywords_en: given.length ? given : keywordsFor(nHex, nFin) }, 4)).map((it) => buyId(ids, it));
      const what = [n.color_zh, n.reason].filter(Boolean).map(String).join('：');
      const first = found.find((id) => !buy.some((b) => b.id === id));
      if (first) {
        buy.push({ id: first, reason: what });
        alts[name].buy.push(...found.filter((id) => id !== first).slice(0, 2));
      } else if (!found.length) notes.push(what || '其他顏色');
    }
    const bought = new Set(buy.map((b) => b.id));
    alts[name].buy = [...new Set(alts[name].buy)].filter((id) => !bought.has(id));
    parts.push({ part: name, use: list(p.use), mix: p.mix, buy, buy_note: notes.join('；') });
  }
  return { analysis, advice: { summary: j.summary, parts, steps: list(j.steps), warnings: j.warnings }, ids, alts };
}

// ---------------------------------------------------------------- 檢查
// 檢查回答中每一個編號都真的存在；不存在的移除並記下來，顯示給使用者看
export function validate(advice, ids, analysis) {
  const issues = [];
  const known = (id) => Object.prototype.hasOwnProperty.call(ids, id);
  const nameOf = (id) => (ids[id].kind === 'owned' ? label(ids[id].paint) : [ids[id].item.brand, ids[id].item.code || ids[id].item.series, ids[id].item.name].join(' '));
  const seenBad = new Set();
  const flag = (id, where) => {
    if (seenBad.has(id)) return;
    seenBad.add(id);
    issues.push({ type: 'unknown', text: `回答引用了不存在的編號 ${id}（${where}），已移除。` });
  };
  const cleanText = (s, where) =>
    String(s || '').replace(/\[([A-Z]+\d+)\]/g, (m, id) => {
      if (known(id)) return m;
      flag(id, where);
      return '〔已移除〕';
    });

  const out = {
    summary: cleanText(advice.summary, '總結'),
    parts: [],
    steps: [],
    warnings: (Array.isArray(advice.warnings) ? advice.warnings : []).map((w) => cleanText(w, '注意事項')),
  };

  for (const part of Array.isArray(advice.parts) ? advice.parts : []) {
    const name = String(part.part || '未命名部位');
    const use = [];
    const buy = [];
    for (const u of Array.isArray(part.use) ? part.use : []) {
      const id = String(u.id || '').trim();
      if (!known(id)) {
        flag(id || '（空白）', name);
        continue;
      }
      const c = ids[id];
      if (c.kind === 'buy') {
        // 把「要買的」當成「手上有的」：改放到購買建議
        issues.push({ type: 'moved', text: `回答把尚未擁有的 ${nameOf(id)} 當成庫存使用（${name}），已改列為購買建議。` });
        buy.push({ id, reason: u.note || '' });
        continue;
      }
      if (!usable(c.paint)) {
        issues.push({ type: 'stock', text: `${nameOf(id)} 的庫存狀態是「${stockText(c.paint)}」，用之前要先補貨（${name}）。` });
      }
      use.push({ id, role: String(u.role || ''), note: cleanText(u.note, name) });
    }
    for (const b of Array.isArray(part.buy) ? part.buy : []) {
      const id = String(b.id || '').trim();
      if (!known(id)) {
        flag(id || '（空白）', `${name}的購買建議`);
        continue;
      }
      if (buy.some((x) => x.id === id)) continue;
      if (ids[id].kind === 'owned') {
        // 庫存裡已經有的顏料被放進購買建議：快用完、用完是合理的「補貨」；存量還夠就標示出來
        const p = ids[id].paint;
        if (usable(p) && p.status !== 'low') {
          issues.push({ type: 'restock', text: `回答建議購買 ${nameOf(id)}，但你的庫存還有（${STATUSES[p.status]}），已改標為「補貨」，不一定要買（${name}）。` });
        }
        buy.push({ id, reason: cleanText(b.reason, name), restock: true });
        continue;
      }
      buy.push({ id, reason: cleanText(b.reason, name) });
    }
    out.parts.push({ part: name, use, buy, mix: cleanText(part.mix, name), buy_note: cleanText(part.buy_note, name) });
  }

  for (const st of Array.isArray(advice.steps) ? advice.steps : []) {
    const stepIds = (Array.isArray(st.ids) ? st.ids : []).map((x) => String(x).trim()).filter((id) => {
      if (known(id)) return true;
      flag(id, `步驟「${st.title || ''}」`);
      return false;
    });
    out.steps.push({ title: String(st.title || '步驟'), part: String(st.part || '全部'), ids: stepIds, detail: cleanText(st.detail, `步驟「${st.title || ''}」`) });
  }

  // 有部位完全沒有著落
  for (const p of analysis.parts) {
    const r = out.parts.find((x) => x.part === p.name);
    if (!r) issues.push({ type: 'missing', text: `回答裡沒有「${p.name}」這個部位。` });
    else if (!r.use.length && !r.buy.length && !r.buy_note) issues.push({ type: 'missing', text: `「${p.name}」沒有可用的顏料，也沒有購買建議。` });
  }
  return { result: out, issues };
}
