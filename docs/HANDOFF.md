# beam-daily 接手紀錄

## 專案狀態（v002 · Beta）

- **查核日期**：2026-12-26（依 `docs/REVIEW.md` 完成關鍵 Bug 與 Top 3 修繕，進版 `v002`）。
- **版本**：`v002`（UI 顯示 `v002 · Beta`，純文字不可點擊 `by TaiOne`）。
- **v002 修繕摘要（對齊 `docs/REVIEW.md` + R098/R099/R100）**：
  - **自擺模式流程修復與防誤觸**：`app.js` `handleBuildEdit` 改為完整 4 向循環旋轉 `(d + 1) % 4`（解決右邊界雷射一點就刪的 Bug，刪除交由 `Erase` 或右鍵）；Build 編輯時隱藏 `#actionBar` 改由 `#buildPanel` 獨佔底部槽位，新增 `#buildUndo` 與二次點擊確認的 `#buildClear`（R099）；`build-test`／`custom` 試玩模式將 `#nextPuzzle` 動態轉為「編輯（`editBoard`）」按鈕提供明確返回編輯出口；`#buildCopy` 未手動測通前會快速嘗試求短解自動填入 `par`。
  - **消除通關雙份按鈕與版面跳動**：移除 `#solvedBar`（`#solvedShare`／`#solvedNext`），過關時原地將 `.hud` 切換為 `.solved` 狀態徽章並將 `#share` 高亮為主強調色（`.is-primary`），配合 Top Layer Toast（`popover="manual"`，R098）提示；`Daily` 未過關前隱藏 `#nextPuzzle` 避免與頂部 `Practice` 頁籤重疊，過關後顯示引導練習。
  - **視覺細節與戰報對齊**：HUD 改顯示 `Mirrors 0 (Par 4)` 並在 Daily 顯示已過關最佳步數與 `★`；雷射發射器（`drawEmitter`）補齊與寶石一致的 R/G/B 色盲識別點；底部 `.legend` 升級為 RGB 色點圖例與 18 語系操作微引導（`tapHint`、`confirmClear`）；`engine.js` `buildShareReport` 統一採用等寬 Emoji（`🧱`/`🔳`/`💠`/`◽`）。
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

- 已完成 `v002` `node --check`（`app.js`/`engine.js`/`locales.js`）、`node --test tools/verify.mjs`（19/19 PASS）、`stability-lint.mjs beam-daily`（0 error, 0 warn）、`stability-smoke.mjs beam-daily`（5/5 gates PASS）與 `offline.html` 重建。
- 待實機驗證：iOS/iPadOS Safari 加入主畫面、Android Chrome 安裝與 WebAudio 實際音量平衡。
- **下一步**：待主排程確認 Pages 啟用與同步 `webApps` 公開目錄。
