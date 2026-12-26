# 顏料庫存（自用版）

從 [paint-inventory](https://github.com/we27212578-hash/paint-inventory)（期末作業版）複製出來的獨立版本，兩邊的修改互不影響。

模型顏料的庫存管理系統。出門買顏料前先查色碼，避免買到重複的；也可以替每件作品建立計畫，記下各部位的塗裝分層。

- 顏料與塗裝輔助劑建檔：品牌、系列、色碼、種類、漆性、光澤、容量、數量、剩餘量、色票、包裝照片
- 多條件過濾：品牌、系列、種類、漆性、光澤、庫存狀態可任意組合
- 新增時自動提醒重複的色碼，並從色表帶出名稱和近似色票
- 計畫 → 部位 → 塗層 → 顏料
- 購物清單：快用完、用完，以及計畫需要但還沒買的顏料
- 資料和圖片存在自己的電腦，手機連同一個 Wi-Fi 就能看到同一份
- **配色助理**（不需要 API key）：自己選部位和顏色，由網站從庫存挑顏料、試算調色、建議購買；也可以複製提問到聊天 AI，再把回答貼回來檢查。結果可一鍵存成計畫

## 安裝與啟動（Windows）

1. 安裝 [Node.js](https://nodejs.org/)（LTS 版，18 以上）。
2. 雙擊 `start.cmd`，瀏覽器會自動打開 `http://localhost:8723`。Windows 詢問防火牆時，只勾選「私人網路」並允許，手機才連得到。
3. 手機：在電腦的「設定 → 手機連線」顯示 QR code，用手機掃一次。
4. 在外面也要用手機查：電腦和手機都安裝 [Tailscale](https://tailscale.com/download)，用同一個帳號登入，再重新顯示 QR code 掃一次。電腦要開著、不能睡眠。
5. 想在登入 Windows 時自動啟動，雙擊 `autostart-on.cmd`；取消則是 `autostart-off.cmd`。

資料放在使用者資料夾的 `PaintInventoryData`，和程式分開，更新程式不會動到資料：

| 檔案 | 內容 |
| --- | --- |
| `data.json` | 所有資料 |
| `images/` | 圖片 |
| `backups/` | 每天自動備份 `data.json`，保留 30 天 |
| `deleted-images/` | 刪除的圖片，保留 30 天 |

備份都在同一顆硬碟裡，請偶爾把整個資料夾複製到隨身碟或雲端硬碟。

**不要在路由器把這個連接埠開放到網際網路。**

## 架構

- 網頁：純 HTML / CSS / JavaScript，沒有建置步驟
- `server/`：只用 Node.js 內建功能的小程式，提供網頁、存資料和圖片
- 存取控制：這台電腦直接可用；其他裝置要掃過 QR code，之後靠 cookie 辨識

## 檔案

```
index.html            進入點
css/app.css           樣式
js/backend.js         資料後端（自己的電腦／試用模式）
js/store.js           記憶體中的資料與存取函式
js/constants.js       種類、漆性等選項，以及預設品牌與系列
js/views-*.js         各個畫面
js/advisor.js         配色助理的計算、提問產生與回答檢查
js/migrate.js         從作業版搬資料（對作業版只讀取）
js/md.js              Markdown 匯出匯入、JSON 備份
js/catalog.js         色表的載入與查詢、補色票
catalog/              色表資料：色碼、名稱、近似色票，來源與授權見 catalog/SOURCES.md
js/presets.js         有色階的系列（如 Citadel Tone Pro）的預設顏色名稱
server/server.mjs     本機伺服器：網頁、API、手機連線
server/store.mjs      讀寫 data.json、圖片、備份
docs/                 接手說明、給 AI 助手的修改指南
```

## 測試

`npm test` 測伺服器和色表資料。網址加上 `?demo` 會進入試用模式，資料只存在瀏覽器，方便測試畫面。
