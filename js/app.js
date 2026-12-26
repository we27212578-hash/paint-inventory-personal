// 啟動流程：連到電腦 → 載入資料 → 畫面框架與路由
import { be, loadAll, seedIfEmpty } from './store.js';
import { esc, $, $$, closeOverlay, closeAllOverlays, overlayCount, toast, fail } from './ui.js';
import { actions, setRefresh } from './core.js';
import { renderLibrary, mountLibrary } from './views-library.js';
import { renderProjects, renderProject } from './views-projects.js';
import { renderShopping, renderBrands, renderSettings, shoppingCount, applyTheme } from './views-misc.js';
import { renderAssistant, mountAssistant } from './views-assistant.js';

const app = $('#app');

const ICONS = {
  paints: '<path d="M9 3h6v4H9zM8 7h8l1 4v9a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1v-9z"/><path d="M7 14h10"/>',
  aux: '<path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.500 6-11 6-11z"/>',
  assistant: '<path d="M12 3l1.800 4.700L18.500 9.500 13.800 11.300 12 16l-1.800-4.700L5.500 9.500l4.700-1.800z"/><path d="M18.500 15.500l.800 2 2 .800-2 .800-.800 2-.800-2-2-.800 2-.800z"/>',
  projects: '<path d="M12 3 3 8l9 5 9-5z"/><path d="m3 12 9 5 9-5"/><path d="m3 16 9 5 9-5"/>',
  shopping: '<path d="M5 8h14l-1 12H6z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>',
  brands: '<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.500" cy="8.500" r="1.200"/>',
  settings: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
};
const icon = (name) => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.700" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;

const NAV = [
  { key: 'paints', hash: '#/paints', label: '顏料' },
  { key: 'aux', hash: '#/aux', label: '輔助劑' },
  { key: 'assistant', hash: '#/assistant', label: '配色助理' },
  { key: 'projects', hash: '#/projects', label: '計畫' },
  { key: 'shopping', hash: '#/shopping', label: '購物' },
  { key: 'brands', hash: '#/brands', label: '品牌', desktopOnly: true },
  { key: 'settings', hash: '#/settings', label: '設定' },
];

// ---------- 還沒連線的裝置 ----------
function renderNotPaired() {
  const expired = new URLSearchParams(location.search).get('pair') === 'expired';
  app.innerHTML = `<div class="splash">
    <p class="empty-title">${expired ? '這個 QR code 已經失效' : '這台裝置還沒連線'}</p>
    <p>請在存放資料的電腦上打開顏料庫存，到「設定 → 手機連線」，再用這台裝置掃 QR code。</p>
    <button class="btn primary" data-act="retry">再試一次</button>
  </div>`;
}

// ---------- 主畫面 ----------
function renderShell() {
  app.innerHTML = `
  <nav class="rail" aria-label="主選單">
    <a class="brandmark" href="#/paints"><span class="well" style="--c:#d9b23c"></span><span class="brandmark-text">顏料庫存</span></a>
    <ul>${NAV.map((n) => `<li class="${n.desktopOnly ? 'desktop-only' : ''}"><a href="${n.hash}" data-nav="${n.key}">${icon(n.key)}<span>${n.label}</span>${n.key === 'shopping' ? '<b class="badge" id="shop-badge" hidden></b>' : ''}</a></li>`).join('')}</ul>
  </nav>
  <main class="main" id="main" tabindex="-1"></main>`;
}

function route() {
  const [, view = 'paints', id] = location.hash.split('/');
  return { view: view || 'paints', id };
}

function render({ keepScroll = false } = {}) {
  const main = $('#main');
  if (!main) return;
  const { view, id } = route();
  const y = window.scrollY;
  let html;
  let navKey = view;
  if (view === 'aux') html = renderLibrary('auxiliary');
  else if (view === 'projects') html = id ? renderProject(id) : renderProjects();
  else if (view === 'assistant') html = renderAssistant();
  else if (view === 'shopping') html = renderShopping();
  else if (view === 'brands') html = renderBrands();
  else if (view === 'settings') html = renderSettings();
  else {
    html = renderLibrary('paint');
    navKey = 'paints';
  }
  main.innerHTML = html;
  main.dataset.view = navKey;
  if (navKey === 'paints' || navKey === 'aux') mountLibrary();
  if (navKey === 'assistant') mountAssistant();
  // 手機沒有「品牌」分頁，品牌頁算在「設定」底下
  $$('[data-nav]').forEach((a) => {
    const on = a.dataset.nav === navKey || (navKey === 'brands' && a.dataset.nav === 'settings' && !matchMedia('(min-width: 800px)').matches);
    a.classList.toggle('on', on);
    if (on) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  const badge = $('#shop-badge');
  const n = shoppingCount();
  badge.textContent = n;
  badge.hidden = !n;
  window.scrollTo(0, keepScroll ? y : 0);
}

setRefresh(() => render({ keepScroll: true }));

window.addEventListener('hashchange', () => {
  closeAllOverlays();
  document.body.classList.remove('filters-open');
  render();
});

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const fn = actions[el.dataset.act];
  if (!fn) return;
  if (el.tagName !== 'A') e.preventDefault();
  Promise.resolve(fn(el, e)).catch(fail);
});

actions['ov-close'] = () => closeOverlay();
actions['goto'] = () => closeAllOverlays();
actions['retry'] = () => start();

async function start() {
  app.innerHTML = '<div class="splash"><span class="well lg spin" style="--c:#d9b23c"></span><p>載入中…</p></div>';
  try {
    await be.connect();
    await loadAll();
    const seeded = await seedIfEmpty();
    renderShell();
    render();
    if (seeded) toast('已建立 8 個預設品牌，可以開始新增顏料了。');
  } catch (e) {
    if (e.status === 401) return renderNotPaired();
    console.error(e);
    app.innerHTML = `<div class="splash">
      <p class="empty-title">載入失敗</p>
      <p>${esc(e.message || '請檢查網路連線。')}</p>
      <button class="btn primary" data-act="retry">再試一次</button>
    </div>`;
  }
}

// 電腦和手機可能輪流修改：切回這個畫面時重新讀取。正在填表單或打字時不打擾
document.addEventListener('visibilitychange', async () => {
  if (document.hidden || be.demo || !$('#main') || overlayCount() || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName)) return;
  try {
    await loadAll();
  } catch {
    return; // 暫時連不上時保留目前畫面
  }
  if (!overlayCount()) render({ keepScroll: true });
});

applyTheme();
start();

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

// 供除錯時檢查
window.__overlayCount = overlayCount;
