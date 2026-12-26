// 購物清單、品牌與系列、設定（匯出匯入、分類、外觀、帳號）
import {
  S, be, add, patch, del, byId, paintName, brandName, seriesName, sortedBrands, seriesOf, loadAll,
  shoppingReason, comparePaints, projectsUsing,
} from './store.js';
import { MEDIUMS, ALL_CATEGORIES } from './constants.js';
import {
  esc, $, openOverlay, closeOverlay, confirmModal, formModal, toast, fail,
  downloadText, copyText, pickFile, today, settle,
} from './ui.js';
import { actions, refresh } from './core.js';
import { well, paintTitle, markBought } from './views-library.js';
import { exportMarkdown, planImport, applyImport, exportBackup, importBackup } from './md.js';
import { TABLES } from './constants.js';
import { findMissingSwatches, fillSwatches } from './catalog.js';
import { copyFromHomework } from './migrate.js';
import { call } from './backend.js';
import { qrcode } from '../vendor/qrcode.js';

// ---------- 購物清單 ----------
const shoppingItems = () => S.paints.filter(shoppingReason).sort(comparePaints);
export const shoppingCount = () => S.paints.filter(shoppingReason).length;

export function renderShopping() {
  const items = shoppingItems();
  if (!items.length) {
    return `<header class="view-head"><h1>購物清單</h1></header>
    <div class="empty">
      <p class="empty-title">目前沒有要買的東西</p>
      <p>把顏料標成「快用完」或「用完」，或在計畫裡加入還沒買的顏料，就會自動出現在這裡。</p>
    </div>`;
  }
  let html = '';
  let last;
  for (const p of items) {
    if (p.brand_id !== last) {
      if (last !== undefined) html += '</ul>';
      html += `<h2 class="brand-head">${esc(brandName(p.brand_id))}<span>${items.filter((x) => x.brand_id === p.brand_id).length}</span></h2><ul class="paint-list">`;
      last = p.brand_id;
    }
    const projects = projectsUsing(p.id).map((pr) => pr.name);
    const sub = [seriesName(p.series_id), ALL_CATEGORIES[p.category], MEDIUMS[p.medium], projects.length ? `用於 ${projects.join('、')}` : ''].filter(Boolean).join('　');
    html += `<li class="shop-row">
      <button class="paint" data-act="paint-open" data-id="${p.id}">
        ${well(p)}
        <span class="paint-main">
          <span class="paint-line"><b class="code">${esc(p.code || '')}</b><span class="pname">${esc(paintName(p))}</span></span>
          <span class="paint-sub">${esc(sub)}</span>
        </span>
        <span class="paint-stock"><span class="tag warn">${shoppingReason(p)}</span></span>
      </button>
      <button class="btn small" data-act="shop-bought" data-id="${p.id}">已買到</button>
    </li>`;
  }
  html += '</ul>';
  return `
  <header class="view-head">
    <h1>購物清單</h1>
    <span class="count">${items.length} 項</span>
    <button class="btn" data-act="shop-copy">複製清單文字</button>
  </header>
  ${html}`;
}

actions['shop-bought'] = async (el) => {
  await markBought(el.dataset.id).catch(fail);
  refresh();
};

actions['shop-copy'] = async () => {
  const lines = [];
  let last;
  for (const p of shoppingItems()) {
    if (p.brand_id !== last) {
      lines.push('', `【${brandName(p.brand_id)}】`);
      last = p.brand_id;
    }
    lines.push(`□ ${[p.code, paintName(p), seriesName(p.series_id)].filter(Boolean).join(' ')}（${shoppingReason(p)}）`);
  }
  if (await copyText(lines.join('\n').trim())) toast('已複製清單文字');
  else toast('無法複製，瀏覽器不允許存取剪貼簿。', 'error');
};

// ---------- 品牌與系列 ----------
export function renderBrands() {
  const cards = sortedBrands()
    .map((b) => {
      const count = S.paints.filter((p) => p.brand_id === b.id).length;
      const series = seriesOf(b.id)
        .map((s) => {
          const n = S.paints.filter((p) => p.series_id === s.id).length;
          return `<li>
            <span class="series-name">${esc(s.name)}</span>
            ${s.default_medium ? `<span class="tag">${MEDIUMS[s.default_medium]}</span>` : ''}
            ${s.tone_count ? `<span class="tag">${s.tone_count} 個色階</span>` : ''}
            <span class="muted">${n ? `${n} 項` : ''}</span>
            <span class="row-tools">
              <button class="link" data-act="series-edit" data-id="${s.id}">編輯</button>
              <button class="link danger-text" data-act="series-delete" data-id="${s.id}">刪除</button>
            </span>
          </li>`;
        })
        .join('');
      return `<article class="brand-card">
        <header>
          <h2>${esc(b.name)}</h2>
          <span class="muted">${[b.country, `${count} 項`].filter(Boolean).join('　')}</span>
          <span class="row-tools">
            <button class="link" data-act="brand-edit" data-id="${b.id}">編輯</button>
            <button class="link danger-text" data-act="brand-delete" data-id="${b.id}">刪除</button>
          </span>
        </header>
        ${series ? `<ul class="series-list">${series}</ul>` : '<p class="muted pad">還沒有系列。</p>'}
        <button class="btn small" data-act="series-add" data-id="${b.id}">新增系列</button>
      </article>`;
    })
    .join('');
  return `
  <header class="view-head">
    <h1>品牌與系列</h1>
    <span class="count">${S.brands.length} 個品牌</span>
    <button class="btn primary" data-act="brand-add">新增品牌</button>
  </header>
  <p class="view-note">系列可以設定預設漆性，新增顏料時選了系列就會自動帶入。</p>
  ${cards ? `<div class="brand-grid">${cards}</div>` : '<div class="empty"><p class="empty-title">還沒有品牌</p><button class="btn primary" data-act="brand-add">新增品牌</button></div>'}`;
}

const brandFields = (b = {}) => [
  { name: 'name', label: '品牌名稱', required: true, value: b.name || '' },
  { name: 'country', label: '國家或地區', value: b.country || '' },
];
const seriesFields = (s = {}) => [
  { name: 'name', label: '系列名稱', required: true, value: s.name || '' },
  { name: 'default_medium', label: '預設漆性', type: 'select', value: s.default_medium || '', options: [['', '不固定'], ...Object.entries(MEDIUMS)] },
  { name: 'tone_count', label: '色階數量', type: 'number', value: s.tone_count ?? '', hint: '每個顏色分成幾號的系列才需要填，例如 Citadel Tone Pro 填 5。一般系列留空。' },
];
// 色階數量留空時不送出這個欄位（除非是要清掉原本的設定）
const cleanSeries = (r, old = {}) => {
  const out = { ...r };
  if (out.tone_count == null && !old.tone_count) delete out.tone_count;
  else if (out.tone_count != null) out.tone_count = Math.min(12, Math.max(2, Math.round(out.tone_count)));
  return out;
};

actions['brand-add'] = async () => {
  const r = await formModal({ title: '新增品牌', fields: brandFields(), submit: '新增' });
  if (!r) return;
  await add('brands', { ...r, sort: S.brands.reduce((m, b) => Math.max(m, b.sort), -1) + 1 }).catch(fail);
  refresh();
};
actions['brand-edit'] = async (el) => {
  const b = byId('brands', el.dataset.id);
  const r = await formModal({ title: '編輯品牌', fields: brandFields(b) });
  if (!r) return;
  await patch('brands', b.id, r).catch(fail);
  refresh();
};
actions['brand-delete'] = async (el) => {
  const b = byId('brands', el.dataset.id);
  const count = S.paints.filter((p) => p.brand_id === b.id).length;
  const ok = await confirmModal({
    title: `刪除品牌「${b.name}」？`,
    body: `它的系列會一併刪除。${count ? `這個品牌的 ${count} 項庫存不會被刪除，但會變成「未指定品牌」。` : ''}`,
    ok: '刪除品牌',
    danger: true,
  });
  if (!ok) return;
  await del('brands', b.id).catch(fail);
  refresh();
};
actions['series-add'] = async (el) => {
  const brandId = el.dataset.id;
  const r = await formModal({ title: `新增 ${brandName(brandId)} 的系列`, fields: seriesFields(), submit: '新增' });
  if (!r) return;
  await add('series', { brand_id: brandId, ...cleanSeries(r), sort: seriesOf(brandId).reduce((m, s) => Math.max(m, s.sort), -1) + 1 }).catch(fail);
  refresh();
};
actions['series-edit'] = async (el) => {
  const s = byId('series', el.dataset.id);
  const r = await formModal({ title: '編輯系列', fields: seriesFields(s) });
  if (!r) return;
  await patch('series', s.id, cleanSeries(r, s)).catch(fail);
  refresh();
};
actions['series-delete'] = async (el) => {
  const s = byId('series', el.dataset.id);
  const count = S.paints.filter((p) => p.series_id === s.id).length;
  const ok = await confirmModal({
    title: `刪除系列「${s.name}」？`,
    body: count ? `這個系列的 ${count} 項庫存不會被刪除，但系列欄位會清空。` : '',
    ok: '刪除系列',
    danger: true,
  });
  if (!ok) return;
  await del('series', s.id).catch(fail);
  refresh();
};

// ---------- 設定 ----------
export const getTheme = () => {
  try {
    return localStorage.getItem('pi-theme') || 'dark';
  } catch {
    return 'dark';
  }
};
export function applyTheme(theme = getTheme()) {
  if (theme === 'auto') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
}

export function renderSettings() {
  const theme = getTheme();
  const cats = [...S.project_categories].sort((a, b) => a.sort - b.sort);
  return `
  <header class="view-head"><h1>設定</h1></header>

  ${be.demo ? '' : `<section class="block">
    <h2>手機連線</h2>
    ${be.thisPc ? `<p class="muted">手機掃一次 QR code，就能查看和修改同一份資料。在外面也要用的話，先安裝 Tailscale。</p>
    <button class="btn primary" data-act="pair-show">顯示 QR code</button>` : '<p class="muted">這台裝置已經連到電腦。要加入其他手機，請在電腦上打開這一頁。</p>'}
  </section>`}

  <section class="block">
    <h2>資料管理</h2>
    <a class="nav-row" href="#/brands"><span>品牌與系列</span><span class="muted">${S.brands.length} 個品牌，${S.series.length} 個系列　›</span></a>
    <p class="muted">新增顏料時，色表有的顏色會自動帶入色票。之前建檔時沒有色票的，可以按這裡一次補上；已經有色票的不會改。</p>
    <button class="btn" data-act="swatch-fill">補上缺少的色票</button>
  </section>


  <section class="block">
    <h2>計畫分類</h2>
    <ul class="cat-list">${cats.map((c) => `<li><span>${esc(c.name)}</span><span class="row-tools"><button class="link" data-act="cat-edit" data-id="${c.id}">重新命名</button><button class="link danger-text" data-act="cat-delete" data-id="${c.id}">刪除</button></span></li>`).join('')}</ul>
    <button class="btn small" data-act="cat-add">新增分類</button>
  </section>

  <section class="block">
    <h2>請 AI 幫忙修改（Markdown）</h2>
    <p class="muted">匯出一份 md 檔，交給 AI 批次修改後再匯入。檔案開頭有寫明修改規則。匯入前會先讓你看到會變動哪些資料。</p>
    <div class="btn-row">
      <button class="btn" data-act="md-export">匯出 md 檔</button>
      <button class="btn" data-act="md-import">匯入 md 檔</button>
    </div>
  </section>

  <section class="block">
    <h2>完整備份</h2>
    <p class="muted">備份檔包含所有顏料、品牌、計畫與塗層紀錄。圖片不包含在備份檔裡。${be.dir ? `要連圖片一起備份，請複製整個資料夾：<b class="path">${esc(be.dir)}</b>` : ''}</p>
    <div class="btn-row">
      <button class="btn" data-act="backup-export">下載備份檔</button>
      <button class="btn" data-act="backup-import">從備份檔還原</button>
    </div>
  </section>

  ${be.demo ? '' : `<section class="block">
    <h2>從作業版搬資料</h2>
    <p class="muted">把作業版帳號裡的顏料、計畫和圖片複製過來。作業版只會被讀取，不會有任何改變。</p>
    <button class="btn" data-act="homework-copy">開始搬資料</button>
  </section>`}

  <section class="block">
    <h2>外觀</h2>
    <div class="segmented">${[['dark', '深色'], ['light', '淺色'], ['auto', '跟隨系統']].map(([k, v]) => `<button data-act="theme" data-theme-value="${k}" class="${theme === k ? 'on' : ''}" aria-pressed="${theme === k}">${v}</button>`).join('')}</div>
  </section>

  ${be.demo ? `<section class="block">
    <h2>試用模式</h2>
    <p class="muted">試用模式的資料只存在這個瀏覽器，不會同步到其他裝置。</p>
    <div class="btn-row"><button class="btn" data-act="sample-load">載入範例資料</button><button class="btn danger-text" data-act="demo-reset">清除試用資料</button>${location.hostname.endsWith('.github.io') ? '' : '<a class="btn" href="./">離開試用模式</a>'}</div>
  </section>` : ''}`;
}

actions['theme'] = (el) => {
  try {
    localStorage.setItem('pi-theme', el.dataset.themeValue);
  } catch { /* 無法儲存時只套用這一次 */ }
  applyTheme(el.dataset.themeValue);
  refresh();
};

actions['cat-add'] = async () => {
  const r = await formModal({ title: '新增計畫分類', fields: [{ name: 'name', label: '分類名稱', required: true, placeholder: '例如 科幻' }], submit: '新增' });
  if (!r) return;
  await add('project_categories', { name: r.name, sort: S.project_categories.reduce((m, c) => Math.max(m, c.sort), -1) + 1 }).catch(fail);
  refresh();
};
actions['cat-edit'] = async (el) => {
  const c = byId('project_categories', el.dataset.id);
  const r = await formModal({ title: '重新命名分類', fields: [{ name: 'name', label: '分類名稱', required: true, value: c.name }] });
  if (!r) return;
  await patch('project_categories', c.id, r).catch(fail);
  refresh();
};
actions['cat-delete'] = async (el) => {
  const c = byId('project_categories', el.dataset.id);
  const n = S.projects.filter((p) => p.category_id === c.id).length;
  const ok = await confirmModal({ title: `刪除分類「${c.name}」？`, body: n ? `${n} 個計畫會變成「未分類」。` : '', ok: '刪除', danger: true });
  if (!ok) return;
  await del('project_categories', c.id).catch(fail);
  refresh();
};

actions['md-export'] = () => {
  downloadText(`paint-inventory-${today()}.md`, exportMarkdown(), 'text/markdown');
  toast('已匯出 md 檔');
};

actions['md-import'] = async () => {
  const file = await pickFile('.md,.markdown,.txt,text/markdown,text/plain');
  if (!file) return;
  const plan = planImport(await file.text());
  const total = plan.newBrands.length + plan.newSeries.length + plan.creates.length + plan.updates.length + plan.deletes.length;
  const list = (title, rows) => (rows.length ? `<h3>${title}</h3><ul class="plain">${rows.slice(0, 40).map((r) => `<li>${r}</li>`).join('')}${rows.length > 40 ? `<li class="muted">…還有 ${rows.length - 40} 項</li>` : ''}</ul>` : '');
  const label = (p) => esc([brandName(p.brand_id), p.code, paintName(p)].filter(Boolean).join(' '));
  let confirmed = false;
  await new Promise((resolve) => {
    const el = openOverlay(
      `<div class="dialog import-preview">
        <h2>匯入前確認</h2>
        ${total ? `<p>這份檔案會造成以下變動：</p>` : '<p>這份檔案和目前的資料相同，沒有需要變動的地方。</p>'}
        <div class="import-body">
          ${list(`新增 ${plan.creates.length} 項`, plan.creates.map((p) => esc([p.code, paintName(p)].filter(Boolean).join(' '))))}
          ${list(`修改 ${plan.updates.length} 項`, plan.updates.map((u) => `${label(u.paint)}<span class="muted">　改了 ${Object.keys(u.changes).length} 個欄位</span>`))}
          ${list(`刪除 ${plan.deletes.length} 項`, plan.deletes.map(label))}
          ${list(`新增 ${plan.newBrands.length} 個品牌`, plan.newBrands.map((b) => esc(b.name)))}
          ${list(`新增 ${plan.newSeries.length} 個系列`, plan.newSeries.map((s) => esc(s.name)))}
          ${list(`有 ${plan.problems.length} 個地方需要注意`, plan.problems.map(esc))}
        </div>
        <div class="dialog-actions">
          <button class="btn" data-act="ov-close">取消</button>
          ${total ? `<button class="btn primary" data-ok>套用變動</button>` : ''}
        </div>
      </div>`,
      { onClose: resolve },
    );
    $('[data-ok]', el)?.addEventListener('click', () => {
      confirmed = true;
      closeOverlay();
    });
  });
  await settle();
  if (!confirmed) return;
  try {
    await applyImport(plan);
    toast('已套用匯入的變動');
  } catch (e) {
    fail(e);
  }
  refresh();
};

actions['backup-export'] = () => {
  downloadText(`paint-inventory-backup-${today()}.json`, exportBackup(), 'application/json');
  toast('已下載備份檔');
};

function qrSvg(text) {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  return qr.createSvgTag({ cellSize: 6, margin: 24, scalable: true, alt: '手機連線用的 QR code' });
}

actions['pair-show'] = async () => {
  const { links } = await call('pair');
  if (!links.length) throw new Error('電腦目前沒有連上網路，請先連上家裡的 Wi-Fi 或網路線。');
  const [first, ...others] = links;
  const lead = first.anywhere
    ? '這個連線在家和在外面都能用。手機要先裝好 Tailscale、登入和電腦相同的帳號，並保持開啟。'
    : '這個連線只能在家用：手機要和電腦連同一個 Wi-Fi。';
  openOverlay(`<div class="dialog pair">
    <h2>用手機掃描</h2>
    <p>${lead}</p>
    <div class="pair-qr">${qrSvg(first.link)}</div>
    <p class="muted">連線後，網址是 <b class="path">${esc(first.address)}</b>，可以加入書籤或主畫面。QR code 等於鑰匙，請不要傳給別人。</p>
    ${first.anywhere ? '' : `<details><summary>想在外面也能用？</summary>
      <p class="muted">在電腦和手機都安裝 <a class="link" href="https://tailscale.com/download" target="_blank" rel="noopener">Tailscale</a>，用同一個帳號登入，再重新打開這個畫面，就會出現在外面也能用的 QR code。</p></details>`}
    ${others.length ? `<details><summary>${first.anywhere ? '只在家用的連線' : '掃了打不開？試試其他位址'}</summary>${others.map((x) => `<p class="muted">${esc(x.name)}　${esc(x.address)}</p><div class="pair-qr small">${qrSvg(x.link)}</div>`).join('')}</details>` : ''}
    <div class="dialog-actions">
      <button class="btn danger-text" data-act="pair-reset">讓所有手機重新連線</button>
      <button class="btn primary" data-act="ov-close">完成</button>
    </div>
  </div>`);
};

actions['pair-reset'] = async () => {
  closeOverlay();
  await settle();
  const ok = await confirmModal({ title: '讓所有手機重新連線？', body: '已經連線的手機都要重新掃 QR code 才能使用。手機遺失或 QR code 外流時可以用。', ok: '重新產生', danger: true });
  if (!ok) return;
  await call('pair', { method: 'POST' });
  toast('已產生新的 QR code');
  await actions['pair-show']();
};

actions['homework-copy'] = async (el) => {
  const r = await formModal({
    title: '從作業版搬資料',
    submit: '開始搬',
    fields: [
      { name: 'email', label: '作業版的信箱', type: 'email', required: true },
      { name: 'password', label: '作業版的密碼', type: 'password', required: true, hint: '只用來登入作業版讀取資料，不會儲存。如果以前搬過，同一筆資料會變回作業版的內容。' },
    ],
  });
  if (!r) return;
  // 搬的過程可能重新繪製畫面，所以每次都重新找按鈕
  const button = () => $('[data-act="homework-copy"]') || el;
  button().disabled = true;
  try {
    const done = await copyFromHomework({ ...r, onProgress: (text) => (button().textContent = text) });
    toast(`搬好了：${done.paints} 種顏料、${done.projects} 個計畫、${done.images} 張圖片${done.missing ? `（有 ${done.missing} 張圖片在作業版已經不存在）` : ''}`);
  } catch (e) {
    fail(e);
    await loadAll().catch(() => {});
  }
  refresh();
};

actions['swatch-fill'] = async (el) => {
  el.disabled = true;
  try {
    const blank = S.paints.filter((p) => p.item_class === 'paint' && !p.swatch_hex).length;
    const found = await findMissingSwatches();
    if (!found.length) {
      toast(blank ? `有 ${blank} 種顏料沒有色票，但色表裡都查不到。` : '所有顏料都已經有色票了。');
      return;
    }
    const ok = await confirmModal({
      title: `補上 ${found.length} 種顏料的色票？`,
      body: '色票取自原廠色表和網路上整理過的資料，是螢幕上的近似色，和實際漆色會有落差。補上後仍可逐罐修改。',
      ok: '補上',
    });
    if (!ok) return;
    await fillSwatches(found);
    toast(`已補上 ${found.length} 種顏料的色票`);
    refresh();
  } catch (e) {
    fail(e);
  } finally {
    el.disabled = false;
  }
};

actions['backup-import'] = async () => {
  const file = await pickFile('.json,application/json');
  if (!file) return;
  const ok = await confirmModal({
    title: '從備份檔還原？',
    body: '備份檔裡的資料會寫回系統：相同的項目會被備份檔的內容覆蓋，備份之後才新增的項目會保留。',
    ok: '還原',
  });
  if (!ok) return;
  try {
    const n = await importBackup(await file.text(), TABLES);
    toast(`已還原 ${n} 筆資料`);
  } catch (e) {
    fail(e);
  }
  refresh();
};

export { paintTitle };
