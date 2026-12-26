# 色票來源

這裡的色票都是**螢幕上的近似色**，不是原廠公布的數值，和實際漆色會有落差。金屬、透明、螢光、漬洗漆的落差最大。每一項的 `src` 對應下表。

| `src` | 來源 | 用在哪裡 |
| --- | --- | --- |
| `maker` | Acrylicos Vallejo 官方色表 PDF（CC329、CC266）的色塊，由本專案直接取色；漸層色塊取左側到中間的代表色 | Vallejo Model Color、Liquid Metal、Game Color、Xpress Color |
| `warhub` | [WarHub/warhub-catalog](https://github.com/WarHub/warhub-catalog)，MIT。部分取自原廠色表與商品圖，其餘沿用 miniature-paints | 其他新增的系列 |
| `equiv` | [PauloSalum/paint-equivalents](https://github.com/PauloSalum/paint-equivalents)，MIT。取自 AK 官網商品圖的底色 | AK 3rd Generation |
| `arcturus` | [Arcturus5404/miniature-paints](https://github.com/Arcturus5404/miniature-paints)，MIT | AK 3rd Generation、Quick Gen |

另外用 [davidbuzatto/misturador-tintas](https://github.com/davidbuzatto/misturador-tintas) 核對（只比對，沒有取用它的數值）。

## 核對結果（色差 ΔE，CIE76 中位數）

| 系列 | 比對對象 | 中位數 |
| --- | --- | --- |
| Vallejo Model Color／Game Color 單色色塊 | 官方 PDF 與 paint-equivalents | 1 |
| Vallejo Model Air、Mecha Color | misturador-tintas | 2 |
| Tamiya 壓克力／LP | misturador-tintas | 1／0 |
| AK Real Colors | misturador-tintas | 0 |
| Mr.Color／水性 H／Acrysion | misturador-tintas（官方型錄） | 5／6／6 |
| Vallejo Game Air | misturador-tintas | 11.5，較不準 |

## 取捨規則

- 找不到數值的留空，不估計。來源用白色當佔位的也留空。
- 稀釋液、介質、保護漆、消光劑、透明漆不放色票。
- 兩份資料差太多而留空：Mr.Color C31、C72、C124；水性 H313、H321、H337（和同編號的 Mr.Color 相差太大）。Tamiya LP 有 7 色也不一致（LP-17、18、21、25、26、28、29），採用 WarHub 的數值，因為另一份明顯過度飽和。
- AK 的 AFV、Air、Figure 系列，兩個來源色差超過 20 時採用 `arcturus`，因為和色名、官方色表圖比較相符。

## 授權

上述三個資料來源都採用 MIT 授權，著作權聲明如下，授權條文相同，只列一次。

- Copyright (c) 2026 WarHub
- Copyright (c) 2026 Paulo Salum
- Copyright (c) 2022 Rick Fleuren

```
Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

品牌與產品名稱屬於各自的商標所有人。
