# 顏料庫存系統（自用版）：接手說明

> **這是自用版 `paint-inventory-personal` 的文件。** 它是從期末作業版 `paint-inventory` 完整複製出來的。使用者要求作業版（程式碼、網站）保持原樣，**不要推送任何東西到 `paint-inventory`**。
> 兩個網站會在同一個網域（`we27212578-hash.github.io`）下，瀏覽器儲存空間共用，所以試用資料、快取、草稿的名稱都另外取過，請不要改回作業版的名稱。

> 給新對話中的 AI 助手：使用者會把這份文件交給你，請你接續修改這個系統。請先完整讀完，再開始動手。
> 最後更新：2026-12-26

## 1. 這是什麼

這是一個模型顏料的庫存管理網站。使用者是模型玩家，主要用途有兩個：

1. 出門買顏料時，用手機查色碼，避免買到重複的。
2. 替每件作品建立「計畫」，記錄各部位分幾層、每層用哪些顏料。

只給使用者本人使用，已決定**不再公開推出**（2026-12-26）。使用者也不希望依賴需要 API key 或可能另外付費的服務。

### 與使用者溝通

- 一律使用**繁體中文**。品牌名稱、色名保留原文。
- 使用者不是工程師。要他動手的步驟，例如 Supabase 後台、GitHub 設定，請一步一步寫清楚，告訴他按鈕在哪裡、成功時會看到什麼。他通常會截圖回報。
- 他重視正確性：不確定的資料不要放進系統，要先說明。

## 2. 網址與帳號

| 項目 | 位置 |
| --- | --- |
| 網站（自用版） | 尚未上線，預定 https://we27212578-hash.github.io/paint-inventory-personal/ |
| 網站（作業版，不要改） | https://we27212578-hash.github.io/paint-inventory/ |
| 試用模式（不用登入，資料只存在瀏覽器） | 網址後面加 `?demo` |
| 程式碼 | 預定 https://github.com/we27212578-hash/paint-inventory-personal （分支 `main`） |
| 資料庫 | 自用版有**自己的** Supabase 專案（使用者 2026-12-26 決定與作業版分開），連線值填在 `js/config.js`；留空時網站只能用試用模式。作業版的專案 `paint-inventory` 只有「設定 → 從作業版搬資料」會讀取 |
| 連線設定 | `js/config.js`（Project URL 與 publishable key，這把 key 本來就可以公開） |

**Supabase 的 secret key／service_role key 絕對不要向使用者索取，也不要寫進程式。**

## 3. 架構

- **前端**：純 HTML／CSS／JavaScript（ES modules），**沒有建置步驟**。推上 GitHub 的 `main` 分支後，GitHub Pages 約 1～2 分鐘自動更新。
- **資料庫、登入、圖片**：Supabase（PostgreSQL＋Auth＋Storage）。每一筆資料都有 `user_id`，RLS 規則確保每個帳號只能讀寫自己的資料。
- **Supabase 函式庫**：放在 `vendor/supabase.js`（supabase-js v2 UMD 版），不從 CDN 載入。
- **PWA**：`manifest.webmanifest` 與 `sw.js`（網路優先，離線時才用快取），手機可以「加到主畫面」。
- **試用模式**：`?demo` 會改用 localStorage 當資料庫（`js/backend.js` 裡的 `localBackend`），連動刪除的規則與資料庫的外鍵一致。**所有測試都用這個模式做。**

### 檔案

```
index.html              進入點
css/app.css             全部樣式（深色「工作檯」風格，可切換淺色）
js/config.js            Supabase 網址與公開金鑰
js/constants.js         所有選項（種類、漆性、光澤、狀態）、預設品牌與系列
js/backend.js           資料後端：Supabase 版與試用模式版，介面相同
js/store.js             記憶體中的資料、增刪改、重複偵測、第一次登入時建立預設品牌
js/core.js              點擊動作登記表（actions）、重新繪製
js/ui.js                共用元件：浮層、表單對話框、確認框、提示、圖片縮圖、取色
js/views-library.js     顏料庫／輔助劑清單、過濾器、詳細資料、新增編輯表單、顏料選擇器
js/views-projects.js    計畫清單、計畫頁（計畫顏料、部位、塗層）
js/views-misc.js        購物清單、品牌與系列、設定（匯出入、分類、外觀、帳號）
js/md.js                Markdown 匯出／匯入、JSON 完整備份
js/migrate.js           從作業版搬資料與圖片（對作業版只讀取）
js/catalog.js           官方色表的載入與查詢
js/presets.js           色階系列（Citadel Tone Pro）的顏色名稱與色值
js/app.js               啟動、登入畫面、主框架、路由（#/paints、#/projects/<id>…）
js/advisor.js           配色助理核心：色差、調色估算、官方色表搜尋、聊天 AI 的提問與回答讀取、驗證
js/views-assistant.js   配色助理畫面（#/assistant）
js/sample.js            試用模式的 31 項範例資料（色票為近似色，非原廠數值）
catalog/                官方色表資料（JSON）
supabase/schema.sql     完整資料庫結構（新專案執行一次）
supabase/migration-*.sql  既有專案的更新，依編號順序執行
docs/AI-GUIDE.md        匯出的 md 檔格式說明（給協助改資料的 AI）
docs/HANDOFF.md         本文件
```

### 寫程式的慣例

- 畫面用字串組 HTML，使用者輸入一律經過 `esc()`。
- 按鈕用 `data-act="名稱"`，在 `actions['名稱'] = (el) => {...}` 登記，由 `app.js` 統一分派。
- 資料改動後呼叫 `refresh()` 重畫目前畫面。
- 浮層用 `openOverlay()`，會配合瀏覽器上一頁，手機的返回鍵可以關閉。
- 介面文字：繁體中文、白話、動作導向（「加入」「儲存變更」），錯誤訊息要說明怎麼解決。

## 4. 資料模型

```
brands（品牌）
 └ series（系列）       default_medium 預設漆性、tone_count 色階數量
paints（顏料與輔助劑）    brand_id、series_id
project_categories（計畫分類）
projects（計畫）         category_id、日期、狀態
 ├ project_paints（計畫使用的顏料）
 └ project_sections（部位，例如甲板）
    └ section_layers（塗層，sort 小 = 先上的底層）
       └ layer_paints（該層用的顏料）
```

`paints` 的主要欄位：

| 欄位 | 說明 |
| --- | --- |
| `item_class` | `paint` 顏料／`auxiliary` 輔助劑 |
| `code`、`name`、`tone` | 色碼、色名、色階編號（只有色階系列才有） |
| `category` | 種類代碼，見 `constants.js` |
| `medium` | 漆性：`acrylic` 水性壓克力；油性 `oil` 油畫、`enamel` 琺瑯、`lacquer` 硝基；`other` |
| `finish` | 光澤：消光、半光、亮光、金屬、其他 |
| `quantity`、`status` | 罐數；剩餘 `full`／`half`／`low`／`empty` |
| `owned` | `false` 表示還沒買，會出現在購物清單 |
| `swatch_hex`、`package_image`、`swatch_image` | 色票顏色；兩張圖片的 Storage 路徑 |

- **種類**：一般漆、對比漆、底漆、保護漆、漬洗漆、特殊漆（螢光、金屬、珠光）、效果漆（血液、黏液、裂紋、發光）、舊化漆、墨水、地形漆、濾鏡漆、顏料粉。
- **輔助劑種類**：稀釋液、介質、緩乾劑、Flow、去漆液、洗筆液、清潔劑。
- 選項以代碼存進資料庫（純文字欄位）。要新增選項，只要改 `constants.js`，不用動資料庫。
- **圖片**：存在 Storage bucket `paint-images`，路徑是 `<user_id>/<uuid>.jpg`。上傳前會縮到長邊 1000px 的 JPEG。

### 已執行過的 SQL

1. `supabase/schema.sql`（初始結構）
2. `supabase/migration-002-tones.sql`（色階欄位＋替既有帳號補上 Tone Pro 系列）

**要改資料庫時**：新增 `migration-003-xxx.sql`，寫成可以重複執行（`if not exists` 之類），同時更新 `schema.sql`，再請使用者到 Supabase 的 **SQL Editor → New query** 貼上執行。按 Run 時跳出「destructive operations」警告是正常的，請先告訴他可以按 Run query。

## 5. 已完成的功能

- 顏料與輔助劑的新增、編輯、刪除；品牌、系列、計畫分類都可以在介面上自由增刪。
- 第一次登入時自動建立 8 個品牌與常見系列：AK Interactive、Vallejo、Citadel、AirBeast（沒有系列）、Tamiya、Mr.Hobby、E7-COLOR、Modo 摩多製造所。
- 搜尋（色碼可以忽略大小寫、連字號、空白）與多條件過濾：品牌 → 系列、種類、漆性、光澤、庫存狀態。
- 重複提醒：同品牌同色碼；沒有色碼的色階系列則比對同系列、同名稱、同色階。
- 詳細資料可以直接調整數量與剩餘狀態，並有「上網找圖片」按鈕（開 Google 圖片搜尋）。
- 計畫 → 部位 → 塗層 → 顏料，塗層可以上下排序。計畫中可以加入尚未擁有的顏料。
- 購物清單：自動彙整快用完、用完、尚未擁有的顏料，可以複製成文字。
- 色票：選色器、輸入色碼，或點包裝照片取色。
- **色階系列**：系列可以設定 `tone_count`。清單中同一個顏色合併成一列，顯示 1～N 號的格子；新增時可以一次勾選多個號數。
- **官方色表自動帶入**：選了有色表的系列後，輸入色碼會帶出名稱（只打數字結尾也可以），也可以從名稱反查色碼；帶入後仍可修改。
- 設定頁：md 匯出匯入（匯入前會預覽變動）、JSON 完整備份與還原、深色／淺色／跟隨系統。
- **配色助理**（2026-12-26 改版，不用 API）：「網站配色」由使用者選部位與顏色（可從參考圖點選取色），程式用 ΔE 找庫存、估算兩色調色、用英文色名搜尋官方色表，步驟是固定範本。「聊天 AI」產生含庫存清單的提問，使用者貼到聊天網頁，再把 JSON 回答貼回來。兩者都經過 `validate()`，可加入購物清單、存成計畫。庫存編號（P＋6 位數）由顏料 id 算出，跨裝置固定。
- 試用模式的空庫存頁與設定頁有「載入範例資料」按鈕。範例刻意沒有金屬色，用來示範購買建議。

### 官方色表（catalog/）

| 品牌｜系列 | 數量 | 來源 |
| --- | --- | --- |
| AK｜3rd Generation Acrylics | 476 | 官方 PDF 與色表圖片（一般 236、AFV 80、Figure 40、Air 120），以 `line` 欄位標示子系列 |
| AK｜Quick Gen | 79 | 官方 Color Guide PDF |
| Vallejo｜Model Color | 220 | 官方色表 CC329 |
| Vallejo｜Liquid Metal | 8 | 官方色表 CC329 |
| Vallejo｜Game Color | 136 | 官方色表 CC266 |
| Vallejo｜Xpress Color | 60 | 官方色表 CC266 |

- `catalog/index.json` 以「品牌｜系列」（小寫）對應檔案，比對的是使用者帳號裡的**品牌名稱與系列名稱**，名稱必須完全一致。
- Liquid Metal 和 Quick Gen 不在預設系列裡，使用者要自己新增同名系列。
- AFV Series 是從低解析度圖片人工判讀的，個別數字可能有誤。
- 原廠拼字錯誤已修正：AK11163 Intermadiate → Intermediate；Air 色表上印成 AK1104 的那一格，依前後順序判斷為 AK11904。

**新增色表的流程**：請使用者提供原廠的色表 PDF（PDF 優先於圖片）→ 以程式解析，掃描檔則用文字辨識加人工核對 → 輸出 `{brand, series, source, source_note, retrieved, items:[{code, name, line?}]}` → 在 `index.json` 登記 → 用 `?demo` 測試。

## 6. 使用者做過的決定（請遵守）

1. **色表只用原廠官方資料**。沒有官方來源的系列先不做，以免公開後違反第三方網站的條款。三家原廠都沒有公布色值，所以官方色表只放色碼與名稱，**不帶色票**。
2. **例外：Tone Pro 的 150 個色值暫時保留**。來源是第三方網站 FauxHammer 的整理（非官方）。已向使用者說明：數值與該網站完全相同，加上儲存庫是公開的，有心人比對得出來。使用者決定先留著，公開前再處理。不要用微調數值或刪除註解的方式掩飾來源。
3. **Citadel 先跳過**：官方沒有可取得的完整清單，而且 Citadel 沒有色碼。
4. **「系統預設圖片」先不做**。使用者曾想把自己上傳的圖片當成所有新使用者的預設圖。討論後決定公開前再做，因為已上傳的圖片都綁著品牌＋系列＋色碼，之後可以一次轉換。做的時候，只有使用者**自己拍的照片**能當預設，網路上存的商品圖不行。設計方向是：共用色表搬進資料庫（所有人可讀、管理員可寫）、管理員身分、表單多一個「同時設為系統預設」選項、新使用者引用預設圖而不複製。
5. **拍照自動辨識**（用 Claude 讀瓶身標籤）延後，要接 Anthropic API，會按次計費。（期末作業版用 Gemini 免費額度；自用版已移除所有 API。）
6. 預設系列中，E7-COLOR 與 Modo 的系列名稱是從賣場資訊整理的，已請使用者自行核對；AirBeast 查不到可靠資料，沒有系列。

## 7. 待辦與注意事項

- [ ] 確認使用者已在 Supabase 關閉開放註冊（Authentication → Sign In / Providers → Allow new users to sign up）。
- [ ] Supabase 免費方案：閒置 7 天會暫停（到後台按恢復即可，資料不會遺失）；沒有自動備份，提醒使用者定期下載 JSON 備份。
- [ ] 其他系列的官方色表，等使用者提供 PDF（例如 Vallejo Model Air、AK Real Colors、Tamiya、Mr.Hobby）。
- [ ] 若改變主意要公開，才需要處理：Tone Pro 色值、系統預設圖片、隱私權政策、刪除帳號功能、使用者上傳圖片的審核、升級 Supabase 方案（Pro 每月 25 美元起，可以避免閒置暫停，並有每日備份）。
- [ ] 若要上架 App 商店，可以用 Capacitor 包裝同一套程式碼。

## 8. 接手時的工作流程

1. 取得儲存庫：`git clone https://github.com/we27212578-hash/paint-inventory-personal`
2. 本機測試：在專案資料夾執行 `python3 -m http.server 8765`，開啟 `http://localhost:8765/?demo`。
3. 修改後，用 `?demo` 在**電腦（約 1360px 寬）與手機（約 390px 寬）**兩種尺寸實際操作，檢查沒有 JavaScript 錯誤，手機畫面也沒有橫向捲動。
4. 改到資料庫時，照第 4 節的方式寫 migration，請使用者執行，並說明在執行前哪些功能還不能用。
5. commit 訊息用繁體中文，第一行說明做了什麼，推到 `main`。
6. 跟使用者回報時，說清楚哪些在試用模式測過、哪些（登入、雲端同步、圖片上傳）需要他實際操作確認，因為 AI 的環境通常連不到 Supabase。
7. 有新的決定或完成新功能時，更新本文件。
