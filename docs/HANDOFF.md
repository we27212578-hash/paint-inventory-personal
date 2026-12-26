# 顏料庫存系統（自用版）：接手說明

> **這是自用版 `paint-inventory-personal` 的文件。** 它是從期末作業版 `paint-inventory` 完整複製出來的。使用者要求作業版（程式碼、網站）保持原樣，**不要推送任何東西到 `paint-inventory`**。
> 作業版的資料庫（Supabase）也不能寫入，只有「從作業版搬資料」會讀取。

> 給新對話中的 AI 助手：使用者會把這份文件交給你，請你接續修改這個系統。請先完整讀完，再開始動手。
> 最後更新：2026-12-26

## 1. 這是什麼

這是一個模型顏料的庫存管理網站。使用者是模型玩家，主要用途有兩個：

1. 出門買顏料時，用手機查色碼，避免買到重複的。
2. 替每件作品建立「計畫」，記錄各部位分幾層、每層用哪些顏料。

只給使用者本人使用，已決定**不再公開推出**（2026-12-26）。使用者也不希望依賴需要 API key 或可能另外付費的服務。

### 與使用者溝通

- 一律使用**繁體中文**。品牌名稱、色名保留原文。
- 使用者不是工程師。要他動手的步驟，例如安裝程式、防火牆設定，請一步一步寫清楚，告訴他按鈕在哪裡、成功時會看到什麼。他通常會截圖回報。
- 他重視正確性：不確定的資料不要放進系統，要先說明。

## 2. 網址與帳號

| 項目 | 位置 |
| --- | --- |
| 網站（自用版） | 使用者自己電腦上的 http://localhost:8723 ，手機用同一個 Wi-Fi 連線（沒有放在網路上） |
| 網站（作業版，不要改） | https://we27212578-hash.github.io/paint-inventory/ |
| 試用模式（資料只存在瀏覽器） | 網址後面加 `?demo` |
| 程式碼 | https://github.com/we27212578-hash/paint-inventory-personal （公開，分支 `main`） |
| 資料 | 使用者電腦的 `PaintInventoryData` 資料夾（使用者 2026-12-26 決定放本地，不用 Supabase） |

## 3. 架構

- **前端**：純 HTML／CSS／JavaScript（ES modules），**沒有建置步驟**。
- **本機伺服器**（`server/`）：Node.js 18 以上，不用安裝套件。所有資料存在 `data.json`，先寫暫存檔再換名；每天備份一次。
- **連線權限**：電腦自己（localhost）直接可用；手機掃 QR code 取得 cookie。會檢查 Host 與 Origin，擋下其他網站的請求。**不要開放到網際網路。** 在外面用手機時透過 Tailscale（使用者 2026-12-26 要求），程式會認出它的位址並優先顯示那個 QR code。
- **手機是用 http 的區網位址開啟**，瀏覽器不提供 `crypto.randomUUID`、`navigator.clipboard`、Service Worker，請用 `store.js` 的 `uuid()` 和 `ui.js` 的 `copyText()`。
- **試用模式**：`?demo` 會改用 localStorage 當資料庫（`js/backend.js` 裡的 `localBackend`）。

### 檔案

```
index.html              進入點
css/app.css             全部樣式（深色「工作檯」風格，可切換淺色）
js/config.js            作業版資料庫的連線（只供搬資料讀取）
js/constants.js         所有選項（種類、漆性、光澤、狀態）、預設品牌與系列
server/server.mjs       本機伺服器：網頁、API、手機連線
server/store.mjs        讀寫 data.json、圖片、備份
start.cmd、autostart-*.cmd  Windows 啟動與開機自動啟動
js/backend.js           資料後端：自己的電腦與試用模式，介面相同
js/store.js             記憶體中的資料、增刪改、重複偵測、第一次使用時建立預設品牌
js/core.js              點擊動作登記表（actions）、重新繪製
js/ui.js                共用元件：浮層、表單對話框、確認框、提示、圖片縮圖、取色
js/views-library.js     顏料庫／輔助劑清單、過濾器、詳細資料、新增編輯表單、顏料選擇器
js/views-projects.js    計畫清單、計畫頁（計畫顏料、部位、塗層）
js/views-misc.js        購物清單、品牌與系列、設定（匯出入、分類、外觀、帳號）
js/md.js                Markdown 匯出／匯入、JSON 完整備份
js/migrate.js           從作業版搬資料與圖片（對作業版只讀取）
js/catalog.js           色表的載入與查詢、補色票
js/presets.js           色階系列（Citadel Tone Pro）的顏色名稱與色值
js/app.js               啟動、尚未連線畫面、主框架、路由（#/paints、#/projects/<id>…）
js/advisor.js           配色助理核心：色差、調色估算、官方色表搜尋、聊天 AI 的提問與回答讀取、驗證
js/views-assistant.js   配色助理畫面（#/assistant）
js/sample.js            試用模式的 31 項範例資料（色票為近似色，非原廠數值）
catalog/                色表資料（JSON）與來源說明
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
- **圖片**：存在 `PaintInventoryData/images`，欄位只存檔名。上傳前會縮到長邊 1000px 的 JPEG。

欄位的預設值在 `server/store.mjs` 的 `DEFAULTS`，刪除連動規則在 `js/constants.js` 的 `CASCADE`。新增欄位不用改資料庫，直接存即可。

## 5. 已完成的功能

- 顏料與輔助劑的新增、編輯、刪除；品牌、系列、計畫分類都可以在介面上自由增刪。
- 第一次使用時自動建立 8 個品牌與常見系列：AK Interactive、Vallejo、Citadel、AirBeast（沒有系列）、Tamiya、Mr.Hobby、E7-COLOR、Modo 摩多製造所。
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

### 色表（catalog/）

2026-12-27 起共 39 份、約 3,690 項，其中約 3,510 項有近似色票。來源、授權、取捨規則見 `catalog/SOURCES.md`。

- 涵蓋 AK、Vallejo、Citadel、Tamiya、Mr.Hobby 的主要系列。**E7-COLOR、Modo、AirBeast 查不到任何色值**，沒有色表。
- 每一項：`code`（Citadel 沒有色碼，留空字串）、`name`、`line?`、`hex?`、`src?`（來源代號，對應檔案開頭的 `swatch_sources`）。**沒有 `hex` 代表找不到可靠資料或產品本身透明，不要自己估一個填進去。**
- `catalog/index.json` 以「品牌｜系列」（小寫）對應檔案，品牌與系列名稱必須和使用者帳號裡的完全一致。
- 新增顏料時自動帶入色票，不會蓋掉使用者自己選的顏色。「設定 → 補上缺少的色票」替舊資料補色票。
- 配色助理的「建議購買」優先用色差比對，沒有色票的才用英文色名。
- 名稱修正：AK11163 Intermadiate → Intermediate；AK11904（色表誤印 AK1104）；AK11307、AK11308 在舊色表圖上是 Dunkelgelb Base、Olivgrün Base，市售產品是 RAL 7009 Hellgrau、RAL 6007 Grün，已改用後者。

**新增色表的流程**：請使用者提供原廠的色表 PDF（PDF 優先於圖片）→ 以程式解析，掃描檔則用文字辨識加人工核對 → 輸出 `{brand, series, source, source_note, retrieved, items:[{code, name, line?}]}` → 在 `index.json` 登記 → 用 `?demo` 測試。

## 6. 使用者做過的決定（請遵守）

1. **2026-12-27 改變決定：色票可以用官方或任何人整理過的資料**（只給自己用，不公開推出）。儲存庫是公開的，所以只收授權允許的來源並註明出處。以下是舊決定，留作背景：色表只用原廠官方資料。沒有官方來源的系列先不做，以免公開後違反第三方網站的條款。三家原廠都沒有公布色值，所以官方色表只放色碼與名稱，**不帶色票**。
2. **例外：Tone Pro 的 150 個色值暫時保留**。來源是第三方網站 FauxHammer 的整理（非官方）。已向使用者說明：數值與該網站完全相同，加上儲存庫是公開的，有心人比對得出來。使用者決定先留著，公開前再處理。不要用微調數值或刪除註解的方式掩飾來源。
3. （已被第 1 點取代，Citadel 已有名稱與色票）**Citadel 先跳過**：官方沒有可取得的完整清單，而且 Citadel 沒有色碼。
4. **「系統預設圖片」先不做**。使用者曾想把自己上傳的圖片當成所有新使用者的預設圖。討論後決定公開前再做，因為已上傳的圖片都綁著品牌＋系列＋色碼，之後可以一次轉換。做的時候，只有使用者**自己拍的照片**能當預設，網路上存的商品圖不行。設計方向是：共用色表搬進資料庫（所有人可讀、管理員可寫）、管理員身分、表單多一個「同時設為系統預設」選項、新使用者引用預設圖而不複製。
5. **拍照自動辨識**（用 Claude 讀瓶身標籤）延後，要接 Anthropic API，會按次計費。（期末作業版用 Gemini 免費額度；自用版已移除所有 API。）
6. 預設系列中，E7-COLOR 與 Modo 的系列名稱是從賣場資訊整理的，已請使用者自行核對；AirBeast 查不到可靠資料，沒有系列。

## 7. 待辦與注意事項

- [ ] 提醒使用者偶爾把 `PaintInventoryData` 複製到別的硬碟或雲端。
- [ ] 沒有色票的顏色（例如 Citadel 2022 年後的 Contrast／Shade、E7-COLOR、Modo），可以請使用者拍照取色，或等找到授權允許的資料。
- [ ] 若改變主意要公開，才需要處理：Tone Pro 色值、系統預設圖片、隱私權政策、帳號與雲端資料庫。
- [ ] 若要上架 App 商店，可以用 Capacitor 包裝同一套程式碼。

## 8. 接手時的工作流程

1. 取得儲存庫：`git clone https://github.com/we27212578-hash/paint-inventory-personal`
2. 測試：`npm test` 測伺服器和色表；`PAINT_DATA_DIR=暫存資料夾 PAINT_PORT=8730 node server/server.mjs` 可以用假資料實際跑，**不要用使用者真正的資料夾測試**。
3. 修改畫面後，在**電腦（約 1360px 寬）與手機（約 390px 寬）**兩種尺寸實際操作，檢查沒有 JavaScript 錯誤，手機畫面也沒有橫向捲動。
4. 使用者要拿到新版：更新程式資料夾後，重新執行 `start.cmd`。資料在另一個資料夾，不會被影響。
5. commit 訊息用繁體中文，第一行說明做了什麼，推到 `main`。
6. 跟使用者回報時，說清楚哪些測過、哪些需要他實際操作確認（Windows 防火牆、手機連線、搬作業版資料）。
7. 有新的決定或完成新功能時，更新本文件。
