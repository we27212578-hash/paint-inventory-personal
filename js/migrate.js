// 從作業版搬資料：把作業版帳號裡的所有資料與圖片複製到自用版。
// 對作業版只做登入、讀取資料表、下載圖片，不會寫入或刪除任何東西。
import { S, be, loadAll } from './store.js';
import { TABLES, SEED_BRANDS, SEED_PROJECT_CATEGORIES } from './constants.js';
import { HOMEWORK_URL, HOMEWORK_KEY, HOMEWORK_BUCKET } from './config.js';

const IMAGE_FIELDS = { paints: ['package_image', 'swatch_image'], projects: ['cover_image'] };
const PAGE = 1000;

const ERROR_TEXT = [
  [/invalid login credentials/i, '作業版的信箱或密碼不正確。'],
  [/failed to fetch|networkerror|load failed/i, '連不上作業版的資料庫。請檢查網路；如果作業版很久沒用，它的 Supabase 專案可能已經暫停，要先到後台恢復。'],
];
const friendly = (error) => {
  const raw = error?.message || String(error);
  return new Error(ERROR_TEXT.find(([re]) => re.test(raw))?.[1] || raw);
};

// 只有搬資料時才需要這個函式庫，所以用到再載入
const loadLibrary = () => new Promise((resolve, reject) => {
  if (window.supabase) return resolve();
  const s = document.createElement('script');
  s.src = 'vendor/supabase.js';
  s.onload = resolve;
  s.onerror = () => reject(new Error('載入搬資料需要的檔案失敗，請重新整理後再試。'));
  document.head.append(s);
});

const check = ({ data, error }) => {
  if (error) throw friendly(error);
  return data;
};

async function readTable(sb, table) {
  const rows = [];
  for (;;) {
    const page = check(await sb.from(table).select('*').order('created_at').order('id').range(rows.length, rows.length + PAGE - 1));
    rows.push(...page);
    if (page.length < PAGE) return rows;
  }
}

// 第一次登入時自動建立的品牌與分類，會和搬過來的重複；還沒用到的先移除
async function removeUnusedSeeds(data) {
  const oldIds = new Set([...data.brands, ...data.project_categories].map((r) => r.id));
  const seeds = new Set(SEED_BRANDS.map((b) => b.name));
  for (const b of S.brands) {
    if (!oldIds.has(b.id) && seeds.has(b.name) && !S.paints.some((p) => p.brand_id === b.id)) await be.remove('brands', b.id);
  }
  for (const c of S.project_categories) {
    if (!oldIds.has(c.id) && SEED_PROJECT_CATEGORIES.includes(c.name) && !S.projects.some((p) => p.category_id === c.id)) await be.remove('project_categories', c.id);
  }
}

export async function copyFromHomework({ email, password, onProgress }) {
  await loadLibrary();
  const sb = window.supabase.createClient(HOMEWORK_URL, HOMEWORK_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  check(await sb.auth.signInWithPassword({ email, password }));
  try {
    // 先全部讀完，確定讀得到才開始寫入自用版
    onProgress('讀取作業版的資料…');
    const data = {};
    for (const t of TABLES) data[t] = (await readTable(sb, t)).map(({ user_id, ...rest }) => rest);
    const count = TABLES.reduce((n, t) => n + data[t].length, 0);
    if (!data.paints.length && !data.projects.length) throw new Error('這個作業版帳號裡沒有顏料或計畫，沒有搬任何東西。');

    const jobs = Object.entries(IMAGE_FIELDS).flatMap(([t, fields]) => data[t].flatMap((row) => fields.filter((f) => row[f]).map((f) => [row, f])));
    let images = 0;
    let missing = 0;
    for (const [i, [row, field]] of jobs.entries()) {
      onProgress(`複製圖片 ${i + 1}／${jobs.length}…`);
      const { data: blob, error } = await sb.storage.from(HOMEWORK_BUCKET).download(row[field]);
      if (error) {
        // 檔案本來就不在了：略過這張。其他錯誤（例如斷線）要停下來，免得漏搬
        if (!/not.?found/i.test(`${error.message} ${error.name}`) && ![400, 404].includes(Number(error.status))) throw friendly(error);
        row[field] = null;
        missing++;
        continue;
      }
      // 沿用原本的檔名，中途失敗後重來不會留下重複的圖片
      row[field] = await be.uploadAs(row[field].split('/').pop(), blob);
      images++;
    }

    onProgress('寫入自用版…');
    await removeUnusedSeeds(data);
    for (const t of TABLES) {
      for (let i = 0; i < data[t].length; i += 200) await be.upsert(t, data[t].slice(i, i + 200));
    }
    await loadAll();
    return { count, paints: data.paints.length, projects: data.projects.length, images, missing };
  } finally {
    // 只登出這次的連線，不影響作業版網站在其他地方的登入
    await sb.auth.signOut({ scope: 'local' }).catch(() => {});
  }
}
