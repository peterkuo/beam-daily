# beam-daily 接手紀錄

## 專案狀態（v001 · Beta）

- **查核日期**：2026-12-25（依 `webapp-kit` 共用規範與本次使用者授權全流程實作）。
- **版本**：`v001`（UI 顯示 `v001 · Beta`，純文字不可點擊 `by TaiOne`）。
- **核心模組**：
  - `engine.js`：RGB 位元遮罩光線追蹤（含雙面 45° 鏡 `/` `\`、雙向分光稜鏡 `+`、穿透式寶石、迴圈安全 BFS）、逆向構造法每日一題產生器（`6×6`／`7×7`）、剪枝與短程最佳解求解器、`#p=...` 緊湊 Base64URL 編解碼、不劇透 Emoji 戰報產生器。
  - `app.js`：SVG 發光光束渲染（`mix-blend-mode: screen` + 色盲輔助 R/G/B 小點）、單指循環點擊放置、鍵盤方向鍵操作、每日／練習／自擺出題模式、Undo/Clear/Hint/New/Share、WebAudio 合成玻璃喀答／和弦／通關音效（附靜音鍵）。
  - `locales.js`：保留範本完整 18 語系並補齊所有遊戲文案。
  - `tools/directory-names.json`：已填妥 18 語系公開顯示名稱（zh-TW / zh-CN：「折光每日」）。
  - `tools/icons.mjs`：原創程式生成 180/192/512 PNG 光束鏡面圖示。
  - `sw.js`、`offline.html`、`manifest.webmanifest`：已納入 `engine.js` 並完成離線單檔同步。
- **尚未改動範圍**：依指令未修改 `webApps` 公開目錄（交由主排程對話統一處理）。

## 本機預覽、測試與發布指令

```sh
node tools/prepare-preview.mjs
node --test tools/verify.mjs
node tools/preview.mjs
```

## 正式站與統計

- **正式網址**：`https://peterkuo.github.io/beam-daily/`
- **GoatCounter 路徑**：`/beam-daily/`（隔離 URL `#p=...` 與本機／離線狀態）。
- **GitHub / Pages 狀態**：依當次執行結果更新於對話回報（若遇次級限流則維持本機 commit 等待補推）。

## 驗證狀態與已知限制

- 已完成 `node --check`、`engine.js` 物理與編解碼單元測試、`tools/verify.mjs` 檢查與 `offline.html` 打包。
- 待實機驗證：iOS/iPadOS Safari 加入主畫面、Android Chrome 安裝與 WebAudio 實際音量平衡。
- **下一步**：待主排程確認 Pages 啟用與同步 `webApps` 公開目錄後，依回饋評估 v002（如關卡挑戰包、每日連勝統計與進階分光鏡）。
