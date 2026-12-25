# beam-daily 專案規則

此為獨立的 GitHub Pages Web App。先讀共用庫 `../webapp-kit/AGENTS.md`（若不可存取，讀 [WEBAPP-RULES.md](docs/WEBAPP-RULES.md)）。使用繁體中文（台灣）溝通。

## 本專案特有需求

- 遊戲名稱：`Beam Daily`（繁中「折光每日」），`v001 · Beta`。
- 極簡深色光學平台（`6×6`／`7×7`）：例外採用深色背景 `#0b0e14` 以凸顯 RGB 雷射加法混光發光效果。
- 純靜態 HTML/CSS/JS，零外部 CDN、零圖片與音檔依賴；音效全數以 WebAudio 即時合成（首次互動啟動、附靜音鍵）。
- 棋盤容器固定 `dir="ltr"` 與 `touch-action: none`，避免阿拉伯文 RTL 反轉 `/` `\` 鏡面斜率及座標。
- `engine.js` 保持純邏輯、零 DOM/網路依賴，供瀏覽器與 Node 單元測試共用，並同步納入 `sw.js` `files` 與 `offline.html` 打包。
- 保留 `app.js` 內的 `count` 狀態變數（代表玩家目前置於盤面的光學元件數），配合 `site.js` `canApplyUpdate()` 避免玩家解題中途誤重載。
- 公開網址 `https://peterkuo.github.io/beam-daily/`，`#p=...` 自訂題目僅存於 URL Hash 本機解析，絕不傳入統計或外部伺服器。
