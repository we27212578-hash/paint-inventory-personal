// 配色助理畫面。兩種用法都不需要 API：
//   網站配色：自己選部位和顏色，網站直接從庫存挑顏料
//   聊天 AI ：複製提問到 Claude、ChatGPT 等聊天網頁，再把回答貼回來
import { S, be, add, patch, byId, brandName, paintName, findDuplicates, seriesOf, loadAll, shoppingReason } from './store.js';
import { FINISHES } from './constants.js';
import { esc, $, toast, fail, copyText, pickFile, resizeImage, colorAt, today, confirmModal } from './ui.js';
import { actions, refresh, go } from './core.js';
import { well } from './views-library.js';
import { localAdvice, buildChatPrompt, readChatAnswer, validate, deltaE, usable, isMetalName } from './advisor.js';
import { loadSampleData } from './sample.js';
import { DEMO_KEY } from './backend.js';

const EXAMPLES = [
  ['紅白鋼彈', [['白色主裝甲', '#eceae4', 'matt'], ['紅色胸甲', '#b8232b', 'matt'], ['關節骨架', '#55595c', 'metallic']]],
  ['德軍三色迷彩戰車', [['暗黃底色', '#b8944f', 'matt'], ['綠色迷彩', '#55603a', 'matt'], ['紅棕迷彩', '#6b3a28', 'matt']]],
  ['40K 星際戰士', [['深藍裝甲', '#1f2f5c', 'matt'], ['金色裝飾', '#b8902f', 'metallic'], ['紅色目鏡', '#c4141c', 'gloss']]],
];
const PART_FINISHES = ['matt', 'satin', 'gloss', 'metallic'];
const CHATS = [['Claude', 'https://claude.ai/new'], ['ChatGPT', 'https://chatgpt.com/'], ['Gemini', 'https://gemini.google.com/app']];
const MAX_PARTS = 8;

// 還沒完成的輸入存在瀏覽器裡：手機切到聊天 App 再回來時，網頁可能會重新載入
const DRAFT_KEY = 'pi-personal-assistant-draft';
const newPart = (name = '', hex = '#8a8d8f', finish = 'matt') => ({ name, hex, finish });
const st = {
  mode: 'local', // local 網站配色／chat 聊天 AI
  subject: '',
  parts: [newPart()],
  text: '',
  answer: '',
  image: null, // { url, w, h }
  picking: 0, // 點參考圖時，要把顏色填到第幾個部位
  busy: false,
  error: '',
  source: '', // 目前的結果是哪一種用法產生的
  need: '', // 產生這個結果時的需求描述
  analysis: null,
  ids: {},
  alts: {},
  result: null,
  issues: [],
  added: new Map(), // B 編號 → 新增到庫存的 paint id
  savedProject: null,
};
try {
  const d = JSON.parse(localStorage.getItem(DRAFT_KEY)) || {};
  for (const k of ['mode', 'subject', 'text', 'answer']) if (typeof d[k] === 'string') st[k] = d[k];
  if (Array.isArray(d.parts) && d.parts.length) st.parts = d.parts.map((p) => newPart(p.name, p.hex, p.finish));
} catch { /* 沒有草稿 */ }
const saveDraft = () => {
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ mode: st.mode, subject: st.subject, parts: st.parts, text: st.text, answer: st.answer }));
  } catch { /* 無法儲存 */ }
};

const reset = () => {
  Object.assign(st, { error: '', source: '', need: '', analysis: null, ids: {}, alts: {}, result: null, issues: [], savedProject: null });
  st.added = new Map();
};

// ---------------------------------------------------------------- 顯示工具
const ownedLabel = (p) => [brandName(p.brand_id), p.code, paintName(p)].filter(Boolean).join(' ');
const buyLabel = (it) => [it.brand, it.series, it.code, it.name].filter(Boolean).join(' ');
const textLabel = (id) => {
  const c = st.ids[id];
  if (!c) return id;
  return c.kind === 'owned' ? ownedLabel(c.paint) : `${buyLabel(c.item)}（需購買）`;
};

function chip(id) {
  const c = st.ids[id];
  if (!c) return `<span class="pchip bad">${esc(id)}</span>`;
  if (c.kind === 'owned') {
    const p = c.paint;
    return `<button type="button" class="pchip ${usable(p) ? '' : 'warn'}" data-act="paint-open" data-id="${p.id}" title="${esc(ownedLabel(p))}">${well(p, 'sm')}<b>${esc(p.code || '')}</b> ${esc(paintName(p))}</button>`;
  }
  return `<span class="pchip buy" title="${esc(buyLabel(c.item))}"><span class="well sm ${c.item.hex ? '' : 'none'}"${c.item.hex ? ` style="--c:${esc(c.item.hex)}"` : ''}></span><b>${esc(c.item.code || c.item.brand)}</b> ${esc(c.item.name)}<i>需購買</i></span>`;
}
// 把文字裡的 [P3] 換成顏料標籤
const rich = (s) => esc(s || '').replace(/\[([PB]\d+)\]/g, (_, id) => chip(id));

// ---------------------------------------------------------------- 畫面
export function renderAssistant() {
  const paintCount = S.paints.filter((p) => p.item_class === 'paint').length;
  const chat = st.mode === 'chat';
  return `
  <header class="view-head">
    <h1>配色助理</h1>
    <span class="count">${paintCount} 種顏料</span>
  </header>
  ${paintCount ? '' : `<div class="notice">
      <p><b>庫存裡還沒有顏料。</b>配色助理會先從你擁有的顏料挑選，庫存是空的就只能全部列為購買建議。</p>
      ${be.demo ? '<button class="btn small primary" data-act="sample-load">載入範例資料（31 項）</button>' : '<a class="btn small" href="#/paints">去新增顏料</a>'}
    </div>`}
  <div class="as-modes" role="group" aria-label="使用方式">
    <button type="button" class="as-mode" data-act="as-mode" data-mode="local" aria-pressed="${!chat}"><b>網站配色</b><span>自己選部位和顏色，馬上找出能用的顏料</span></button>
    <button type="button" class="as-mode" data-act="as-mode" data-mode="chat" aria-pressed="${chat}"><b>聊天 AI</b><span>複製提問、貼回回答，得到完整塗裝步驟</span></button>
  </div>
  ${chat ? renderChatForm() : renderLocalForm()}
  ${st.error ? `<div class="notice error" id="as-error"><p><b>沒有完成：</b>${esc(st.error)}</p></div>` : ''}
  ${st.result ? `<div id="as-result">${renderResult()}</div>` : ''}`;
}

const clearButton = () => (st.result || st.error ? '<button class="btn" data-act="as-clear">清除結果</button>' : '');

function renderLocalForm() {
  const target = st.parts[st.picking];
  const rows = st.parts.map((p, i) => `<li class="as-part">
      <input type="color" data-part="${i}" data-k="hex" value="${esc(p.hex)}" aria-label="第 ${i + 1} 個部位的顏色">
      <input type="text" data-part="${i}" data-k="name" value="${esc(p.name)}" placeholder="部位，例如 紅色胸甲" aria-label="第 ${i + 1} 個部位的名稱">
      <select data-part="${i}" data-k="finish" aria-label="第 ${i + 1} 個部位的光澤">${PART_FINISHES.map((f) => `<option value="${f}" ${f === p.finish ? 'selected' : ''}>${FINISHES[f]}</option>`).join('')}</select>
      <button type="button" class="btn small" data-act="as-part-del" data-i="${i}" ${st.parts.length === 1 ? 'disabled' : ''} aria-label="移除第 ${i + 1} 個部位">移除</button>
      ${st.image ? `<button type="button" class="btn small as-pick" data-act="as-pick" data-i="${i}" aria-pressed="${st.picking === i}">${st.picking === i ? '點圖片取色中' : '從圖片取色'}</button>` : ''}
    </li>`).join('');
  return `
  <section class="ai-form block">
    <div class="ai-examples"><span class="muted">試試看：</span>${EXAMPLES.map(([t], i) => `<button type="button" class="link" data-act="as-example" data-i="${i}">${esc(t)}</button>`).join('')}</div>
    <label class="field"><span>作品名稱（選填）</span><input id="as-subject" type="text" value="${esc(st.subject)}" placeholder="例如：紅白鋼彈"></label>
    <div class="field"><span>要塗的部位</span><ul class="as-parts">${rows}</ul></div>
    <div class="btn-row">
      <button type="button" class="btn" data-act="as-part-add" ${st.parts.length >= MAX_PARTS ? 'disabled' : ''}>加一個部位</button>
      ${st.image ? '<button type="button" class="btn" data-act="as-image-clear">移除參考圖</button>' : '<button type="button" class="btn" data-act="as-image">用參考圖取色</button>'}
    </div>
    ${st.image ? `<div class="as-image"><p class="muted">在圖片上點一下，把那裡的顏色填到<b>「${esc(target?.name || `第 ${st.picking + 1} 個部位`)}」</b>。</p>
      <img id="as-image" src="${st.image.url}" width="${st.image.w}" height="${st.image.h}" alt="參考圖，點一下取色"></div>` : ''}
    <div class="btn-row">
      <button class="btn primary" data-act="as-run" ${st.busy ? 'disabled' : ''}>找出能用的顏料</button>
      <button class="btn" data-act="as-to-chat">帶到聊天 AI</button>
      ${clearButton()}
    </div>
  </section>`;
}

function renderChatForm() {
  return `
  <section class="ai-form block">
    <ol class="as-flow">
      <li>
        <label class="field"><span>想塗裝的東西</span>
          <textarea id="as-text" rows="3" placeholder="例如：我想把一台鋼彈塗成紅白配色，帶一點金屬感。">${esc(st.text)}</textarea>
        </label>
      </li>
      <li>
        <b>複製提問，貼到你平常用的聊天 AI</b>
        <p class="muted">提問裡會附上你的庫存清單。有參考圖的話，在聊天視窗一起附上。</p>
        <div class="btn-row">
          <button class="btn primary" data-act="as-copy">複製提問</button>
          ${CHATS.map(([n, u]) => `<a class="btn" href="${u}" target="_blank" rel="noopener">開啟 ${n}</a>`).join('')}
        </div>
        <details class="as-prompt"><summary>看看提問內容</summary><textarea id="as-prompt" rows="8" readonly aria-label="提問內容"></textarea></details>
      </li>
      <li>
        <label class="field"><span>把聊天 AI 的回答貼回這裡</span>
          <textarea id="as-answer" rows="5" spellcheck="false" placeholder="貼上整段回答">${esc(st.answer)}</textarea>
        </label>
        <div class="btn-row">
          <button class="btn primary" data-act="as-read" ${st.busy ? 'disabled' : ''}>讀取回答</button>
          ${clearButton()}
        </div>
      </li>
    </ol>
  </section>`;
}

function renderResult() {
  const r = st.result;
  const a = st.analysis;
  const ids = st.ids;
  const local = st.source === 'local';
  const usedIds = new Set();
  r.parts.forEach((p) => {
    p.use.forEach((u) => usedIds.add(u.id));
    p.buy.forEach((b) => usedIds.add(b.id));
  });
  r.steps.forEach((s) => s.ids.forEach((id) => usedIds.add(id)));
  const checkBox = st.issues.length
    ? `<div class="notice warn"><p><b>檢查後有 ${st.issues.length} 個地方要注意</b></p><ul>${st.issues.map((i) => `<li>${esc(i.text)}</li>`).join('')}</ul></div>`
    : local ? '' : `<div class="notice ok"><p><b>檢查通過：</b>用到的 ${usedIds.size} 種顏料都在你的庫存或色表裡。</p></div>`;

  const partCards = r.parts.map((p) => {
    const target = a.parts.find((x) => x.name === p.part);
    const useRows = p.use.map((u) => {
      const paint = ids[u.id].paint;
      const dE = target ? deltaE(target.hex, paint.swatch_hex) : null;
      return `<li>${chip(u.id)}
        <span class="ai-role">${esc(u.role)}</span>
        ${dE !== null && (local ? !p.mix : u.role.includes('底色')) ? `<span class="muted">色差 ΔE ${dE.toFixed(0)}</span>` : ''}
        ${usable(paint) ? '' : `<span class="tag warn">${paint.owned ? '已用完' : '尚未擁有'}</span>`}
        ${u.note ? `<p>${rich(u.note)}</p>` : ''}</li>`;
    }).join('');
    const buyRows = p.buy.map((b) => {
      if (ids[b.id].kind === 'owned') {
        const paint = ids[b.id].paint;
        return `<li>${chip(b.id)}<span class="tag warn">補貨</span>
          ${shoppingReason(paint) ? '<span class="tag">已在購物清單</span>' : `<button class="btn small" data-act="ai-restock" data-id="${paint.id}">標成快用完</button>`}
          ${b.reason ? `<p>${rich(b.reason)}</p>` : ''}</li>`;
      }
      const it = ids[b.id].item;
      const addedId = st.added.get(b.id);
      return `<li>${chip(b.id)}<span class="muted">${esc(it.series)}</span>
        ${addedId ? '<span class="tag">已加入購物清單</span>' : `<button class="btn small" data-act="ai-buy" data-id="${b.id}">加入購物清單</button>`}
        ${b.reason ? `<p>${rich(b.reason)}</p>` : ''}</li>`;
    }).join('');
    const alt = st.alts[p.part] || { use: [], buy: [] };
    const altUse = alt.use.map((id) => {
      const d = target ? deltaE(target.hex, ids[id].paint.swatch_hex) : null;
      return `<li>${chip(id)}<span class="muted">${d === null ? '沒有色票，依名稱判斷' : `色差 ΔE ${d.toFixed(0)}`}</span></li>`;
    }).join('');
    const altBuy = alt.buy.map((id) => `<li>${chip(id)}${st.added.get(id) ? '<span class="tag">已加入購物清單</span>' : `<button class="btn small" data-act="ai-buy" data-id="${id}">加入購物清單</button>`}</li>`).join('');
    return `<article class="ai-part">
      <header>
        ${target?.hex ? `<span class="well" style="--c:${target.hex}" title="目標色 ${target.hex}"></span>` : ''}
        <div><h3>${esc(p.part)}</h3><span class="muted">${esc([target?.color_zh, FINISHES[target?.finish]].filter(Boolean).join('　'))}</span></div>
      </header>
      ${useRows ? `<h4>用庫存</h4><ul class="ai-list">${useRows}</ul>` : '<p class="muted">庫存裡沒有合適的顏色。</p>'}
      ${altUse ? `<details class="as-alt"><summary>其他接近的庫存（${alt.use.length}）</summary><ul class="ai-list">${altUse}</ul></details>` : ''}
      ${p.mix ? `<p class="ai-mix"><b>調色：</b>${rich(p.mix)}</p>` : ''}
      ${buyRows ? `<h4>建議購買</h4><ul class="ai-list">${buyRows}</ul>` : ''}
      ${altBuy ? `<details class="as-alt"><summary>其他可以買的顏色（${alt.buy.length}）</summary><ul class="ai-list">${altBuy}</ul></details>` : ''}
      ${p.buy_note ? `<p class="ai-mix"><b>還需要：</b>${rich(p.buy_note)}</p>` : ''}
    </article>`;
  }).join('');

  const steps = r.steps.map((s) => `<li>
      <div class="ai-step-head"><b>${esc(s.title)}</b><span class="tag">${esc(s.part)}</span></div>
      <p>${rich(s.detail)}</p>
      ${(() => {
        const extra = s.ids.filter((id) => !(s.detail || '').includes(`[${id}]`));
        return extra.length ? `<div class="pchips">${extra.map(chip).join('')}</div>` : '';
      })()}
    </li>`).join('');

  return `
  <section class="block">
    <div class="block-head"><h2>${esc(a.subject || '塗裝建議')}</h2>
      <div class="btn-row">
        ${st.savedProject ? `<a class="btn" href="#/projects/${st.savedProject}">查看計畫</a>` : '<button class="btn primary" data-act="ai-save-project">存成計畫</button>'}
      </div>
    </div>
    ${a.assumption ? `<p class="ai-summary"><span class="tag">聊天 AI 的假設</span> ${esc(a.assumption)}。想要不同的結果，可以把需求寫得更具體再問一次。</p>` : ''}
    ${r.summary ? `<p class="ai-summary">${rich(r.summary)}</p>` : ''}
    ${checkBox}
  </section>

  <section class="block">
    <h2>配色</h2>
    ${local ? '<p class="muted">色差 ΔE 越小越接近：10 以內幾乎一樣，20 左右是同色系。</p>' : ''}
    <div class="ai-parts">${partCards}</div>
  </section>

  <section class="block">
    <h2>塗裝步驟</h2>
    ${local ? '<p class="muted">這是固定範本。想要針對作品的詳細步驟，可以按上面的「帶到聊天 AI」。</p>' : ''}
    <ol class="ai-steps">${steps}</ol>
  </section>

  ${r.warnings.length ? `<section class="block"><h2>注意事項</h2><ul class="plain bullets">${r.warnings.map((w) => `<li>${rich(w)}</li>`).join('')}</ul></section>` : ''}`;
}

export function mountAssistant() {
  const bind = (sel, key) => {
    const el = $(sel);
    el?.addEventListener('input', () => {
      st[key] = el.value;
      saveDraft();
    });
  };
  bind('#as-subject', 'subject');
  bind('#as-text', 'text');
  bind('#as-answer', 'answer');
  document.querySelectorAll('[data-part]').forEach((el) => el.addEventListener('input', () => {
    st.parts[Number(el.dataset.part)][el.dataset.k] = el.value;
    saveDraft();
  }));
  const details = $('.as-prompt');
  details?.addEventListener('toggle', () => {
    if (details.open) $('#as-prompt').value = buildChatPrompt(st.text.trim());
  });
  $('#as-image')?.addEventListener('click', (e) => {
    const hex = colorAt(e.currentTarget, e.clientX, e.clientY);
    if (!hex) return;
    st.parts[st.picking].hex = hex;
    const input = $(`input[type=color][data-part="${st.picking}"]`);
    if (input) input.value = hex;
    saveDraft();
    toast(`已填入顏色 ${hex}`);
  });
}

// ---------------------------------------------------------------- 動作
actions['as-mode'] = (el) => {
  st.mode = el.dataset.mode;
  st.error = '';
  saveDraft();
  refresh();
};

actions['as-example'] = (el) => {
  const [subject, parts] = EXAMPLES[Number(el.dataset.i)];
  st.subject = subject;
  st.parts = parts.map((p) => newPart(...p));
  st.picking = 0;
  saveDraft();
  refresh();
};

actions['as-part-add'] = () => {
  if (st.parts.length >= MAX_PARTS) return;
  st.parts.push(newPart());
  st.picking = st.parts.length - 1;
  saveDraft();
  refresh();
  $(`input[type=text][data-part="${st.picking}"]`)?.focus();
};
actions['as-part-del'] = (el) => {
  st.parts.splice(Number(el.dataset.i), 1);
  st.picking = Math.min(st.picking, st.parts.length - 1);
  saveDraft();
  refresh();
};
actions['as-pick'] = (el) => {
  st.picking = Number(el.dataset.i);
  refresh();
  $('#as-image')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
};

actions['as-image'] = async () => {
  const file = await pickFile('image/*');
  if (!file) return;
  try {
    const blob = await resizeImage(file, 1024, 0.9);
    const url = await new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(fr.result);
      fr.onerror = () => reject(new Error('圖片讀取失敗。'));
      fr.readAsDataURL(blob);
    });
    const img = new Image();
    img.src = url;
    await img.decode();
    st.image = { url, w: img.naturalWidth, h: img.naturalHeight };
    refresh();
  } catch (e) {
    fail(e);
  }
};
actions['as-image-clear'] = () => {
  st.image = null;
  refresh();
};
actions['as-clear'] = () => {
  reset();
  refresh();
};

// 執行其中一種用法，並把結果整理、檢查後顯示
async function produce(source, need, make) {
  if (st.busy) return;
  reset();
  st.busy = true;
  try {
    const { analysis, advice, ids, alts } = await make();
    const { result, issues } = validate(advice, ids, analysis);
    Object.assign(st, { source, need, analysis, ids, alts, result, issues });
  } catch (e) {
    console.error(e);
    st.error = e.message || String(e);
  }
  st.busy = false;
  refresh();
  $(st.error ? '#as-error' : '#as-result')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
}

// 沒填名稱或重複的部位，補成可以分辨的名稱
function namedParts() {
  const seen = new Set();
  return st.parts.map((p, i) => {
    const base = p.name.trim() || `部位 ${i + 1}`;
    let name = base;
    for (let n = 2; seen.has(name); n++) name = `${base} ${n}`;
    seen.add(name);
    return { ...p, name };
  });
}
const describeParts = (parts) => parts.map((p) => `${p.name}（${p.hex}，${FINISHES[p.finish]}）`).join('、');

actions['as-run'] = () => {
  const parts = namedParts();
  const subject = st.subject.trim();
  return produce('local', [subject, describeParts(parts)].filter(Boolean).join('：'), () => localAdvice({ subject, parts }));
};

actions['as-to-chat'] = () => {
  st.text = [st.subject.trim(), `部位與目標顏色：${describeParts(namedParts())}`].filter(Boolean).join('\n');
  st.mode = 'chat';
  st.error = '';
  saveDraft();
  refresh();
  $('#as-text')?.scrollIntoView({ block: 'center' });
};

actions['as-copy'] = async () => {
  const prompt = buildChatPrompt(st.text.trim());
  if (await copyText(prompt)) toast('已複製提問，接著貼到聊天 AI');
  else {
    $('.as-prompt').open = true;
    $('#as-prompt').value = prompt;
    $('#as-prompt').select();
    toast('瀏覽器不允許自動複製，請從下方的提問內容手動複製。', 'error');
  }
};

actions['as-read'] = () => {
  if (!st.answer.trim()) {
    toast('請先貼上聊天 AI 的回答。', 'error');
    return undefined;
  }
  return produce('chat', st.text.trim(), () => readChatAnswer(st.answer));
};

// 把色表的一項加入庫存（標成尚未擁有 → 自動出現在購物清單）
async function addCatalogItem(id) {
  if (st.added.has(id)) return byId('paints', st.added.get(id));
  const it = st.ids[id].item;
  let brand = S.brands.find((b) => b.name.toLowerCase() === it.brand.toLowerCase());
  if (!brand) brand = await add('brands', { name: it.brand, sort: S.brands.length });
  let series = seriesOf(brand.id).find((s) => s.name.toLowerCase() === it.series.toLowerCase());
  if (!series) series = await add('series', { brand_id: brand.id, name: it.series, default_medium: 'acrylic', sort: seriesOf(brand.id).length });
  // 沒有色碼的（Citadel）用同系列同名稱判斷重複
  const dup = it.code
    ? findDuplicates({ brand_id: brand.id, code: it.code })[0]
    : S.paints.find((p) => p.series_id === series.id && (p.name || '').trim().toLowerCase() === it.name.toLowerCase());
  if (dup) {
    st.added.set(id, dup.id);
    return dup;
  }
  const metal = isMetalName(it.name);
  const paint = await add('paints', {
    item_class: 'paint', brand_id: brand.id, series_id: series.id, code: it.code || null, name: it.name, swatch_hex: it.hex?.toLowerCase() || null, category: 'general',
    medium: series.default_medium || 'acrylic', finish: metal ? 'metallic' : null, quantity: 0, status: 'full', owned: false,
    notes: '配色助理建議購買',
  });
  st.added.set(id, paint.id);
  return paint;
}

actions['ai-restock'] = async (el) => {
  const p = await patch('paints', el.dataset.id, { status: 'low' });
  toast(`已標成快用完，會出現在購物清單：${[p.code, paintName(p)].filter(Boolean).join(' ')}`);
  refresh();
};

actions['ai-buy'] = async (el) => {
  const p = await addCatalogItem(el.dataset.id);
  toast(`已加入購物清單：${[p.code, p.name].filter(Boolean).join(' ')}`);
  refresh();
};

// 存成計畫：部位 → 子項目，步驟 → 塗層，顏料 → 塗層顏料
actions['ai-save-project'] = async () => {
  const r = st.result;
  const a = st.analysis;
  const buyIds = [...new Set(r.parts.flatMap((p) => p.buy.map((b) => b.id)))].filter((id) => st.ids[id].kind === 'buy');
  const ok = await confirmModal({
    title: `存成計畫「${a.subject || '新計畫'}」？`,
    body: `會建立 ${r.parts.length} 個部位、${r.steps.length} 個塗層。${buyIds.length ? `建議購買的 ${buyIds.length} 種顏料會一起加入購物清單。` : ''}`,
    ok: '建立計畫',
  });
  if (!ok) return;
  try {
    const paintOf = {};
    for (const [id, c] of Object.entries(st.ids)) if (c.kind === 'owned') paintOf[id] = c.paint.id;
    for (const id of buyIds) paintOf[id] = (await addCatalogItem(id)).id;
    const plain = (s) => String(s || '').replace(/\[([PB]\d+)\]/g, (_, id) => textLabel(id));

    const project = await add('projects', {
      name: a.subject || st.need.slice(0, 20) || '塗裝計畫', status: 'planning', start_date: today(),
      notes: `由配色助理產生（${st.source === 'local' ? '網站配色' : '聊天 AI'}，${today()}）\n需求：${st.need || '（依參考圖）'}\n\n${plain(r.summary)}`,
    });
    const used = new Set();
    const link = async (paintId) => {
      if (!paintId || used.has(paintId)) return;
      used.add(paintId);
      await add('project_paints', { project_id: project.id, paint_id: paintId });
    };

    const partNames = r.parts.map((p) => p.part);
    const groups = [...partNames.map((n) => ({ name: n, steps: r.steps.filter((s) => s.part === n) }))];
    const general = r.steps.filter((s) => !partNames.includes(s.part));
    if (general.length) groups.unshift({ name: '整體工序', steps: general });

    let si = 0;
    for (const g of groups) {
      const part = r.parts.find((p) => p.part === g.name);
      const notes = part ? [part.mix && `調色：${plain(part.mix)}`, part.buy_note && `還需要：${plain(part.buy_note)}`].filter(Boolean).join('\n') : '';
      const section = await add('project_sections', { project_id: project.id, name: g.name, notes: notes || null, sort: si++ });
      const layers = g.steps.length
        ? g.steps.map((s) => ({ name: s.title, notes: plain(s.detail), ids: s.ids }))
        : [{ name: '上色', notes: part.use.map((u) => `${textLabel(u.id)}：${u.role}${u.note ? `，${plain(u.note)}` : ''}`).join('\n'), ids: [...part.use.map((u) => u.id), ...part.buy.map((b) => b.id)] }];
      let li = 0;
      for (const l of layers) {
        const layer = await add('section_layers', { section_id: section.id, name: l.name, notes: l.notes || null, sort: li++ });
        let pi = 0;
        for (const id of [...new Set(l.ids)]) {
          const pid = paintOf[id];
          if (!pid) continue;
          await add('layer_paints', { layer_id: layer.id, paint_id: pid, sort: pi++ });
          await link(pid);
        }
      }
    }
    for (const p of r.parts) for (const u of [...p.use, ...p.buy]) await link(paintOf[u.id]);
    await loadAll();
    st.savedProject = project.id;
    toast('已建立計畫');
    go(`#/projects/${project.id}`);
  } catch (e) {
    fail(e);
    await loadAll();
    refresh();
  }
};

actions['demo-reset'] = async () => {
  const ok = await confirmModal({
    title: '清除試用資料？',
    body: '這個瀏覽器裡的試用資料（顏料、計畫、購物清單）會全部刪除，回到第一次打開的狀態。作業版網站的試用資料不受影響。',
    ok: '全部清除',
    danger: true,
  });
  if (!ok) return;
  try {
    localStorage.removeItem(DEMO_KEY);
  } catch { /* 無法存取 */ }
  location.reload();
};

actions['sample-load'] = async () => {
  const n = await loadSampleData();
  toast(n ? `已載入 ${n} 項範例資料` : '範例資料已經載入過了');
  refresh();
};
