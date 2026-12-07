# 試硯

香港中學文憑試溫習站，涵蓋中國語文十二篇指定文言經典、數學必修部分，以及資訊及通訊科技。用瀏覽器開啟即可做題。選擇題會即時批改；語譯、短題目和長題目提供語譯、步驟和評分參考。進度只存在這部裝置的瀏覽器裏。

練習題是按文憑試題型編寫的原創題，不是考評局試卷，也不能代替老師評分。文言原文依教育局指定範圍的通行文本整理，異文會在篇目說明裏註明。

## 本地預覽

頁面用 `fetch` 讀取 JSON，必須經 HTTP 打開。直接雙擊 `index.html` 時，瀏覽器會封鎖讀取題庫。

在專案根目錄執行其中一個指令：

```bash
python3 -m http.server 8741
```

或：

```bash
npx --yes serve -l 8741
```

然後開啟 [http://127.0.0.1:8741](http://127.0.0.1:8741)。

數學公式由 [KaTeX](https://katex.org/) 從 jsDelivr 載入，預覽時需要網絡。若 CDN 載入失敗，公式會暫時以 LaTeX 原文顯示，題目本身仍可閱讀。

## 檔案結構

```text
index.html              頁面骨架
styles.css              版面與字體
app.js                  載入題庫、篩選、做題、本機進度
data/chinese_12_texts.json
data/questions_math.json
data/questions_ict.json
data/batches/manifest.json
data/batches/*.json     已收錄的增量批次
data/incoming/          待收錄的批次（給排程使用）
examples/sample_batch.json
scripts/add_batch.mjs   驗證並收錄批次
scripts/generate_batch_stub.mjs
docs/SCHEMA.md          完整欄位說明
.github/workflows/data-update.yml
.nojekyll               讓 GitHub Pages 不要用 Jekyll 處理這個靜態站
```

## 批次怎樣併入頁面

`app.js` 不會寫死題目清單。它每次開啟時：

1. 讀取三份核心 JSON。
2. 讀取 `data/batches/manifest.json` 的 `batches` 陣列。
3. 按陣列次序讀取 `data/batches/` 裏的每個檔案，把它們的 `questions` 合併進來。
4. 以 `id` 去重。核心題庫優先；相同 `id` 的後到題目會被略過。
5. 某個批次檔不存在或不是合法 JSON 時，略過該檔，其餘題目照常顯示。

因此，加題只需要新增 JSON 並更新 manifest，不用改 `app.js`、`index.html` 或 `styles.css`。

## 不加程式碼，怎樣加題

欄位的完整說明在 [docs/SCHEMA.md](docs/SCHEMA.md)。每題至少要有 `id`、`subject`（`chinese`、`math` 或 `ict`）、`topicId`、`topicLabel`、`type`（`translation`、`mc`、`short` 或 `long`）和 `stem`。選擇題要有 `options`、`correct` 和 `explanation`；短題目要有 `solutionSteps` 和 `finalAnswer`；長題目要有 `parts`；語譯題要有 `sourceText`、`standardTranslation` 和 `scoringPoints`。

把新題寫成一個批次檔，例如 `examples/sample_batch.json`，然後在專案根目錄執行：

```bash
node scripts/add_batch.mjs examples/sample_batch.json
```

腳本會：

- 檢查 JSON 語法和必填欄位，拒絕未知科目或題型。
- 略過與核心題庫、已收錄批次，以及同一檔案內重複的 `id`。
- 把接受的題目寫入 `data/batches/`，檔名只保留安全字元。
- 更新 `data/batches/manifest.json`，不插入重複檔名，並保持原有次序。
- 印出新增、略過、錯誤，以及按科目和題型的數目。

有任何題目不合規格時，腳本不會寫入檔案，並以狀態碼 1 結束。全部題目都合規、只是有些 `id` 重複時，狀態碼是 0。若一個新題目都沒有，manifest 不會改動。

檢查目前已收錄的題庫：

```bash
node scripts/add_batch.mjs --check
```

`topicId` 若對應現有篇章或課題，新題會出現在該課題的篩選裏。若是新的 `topicId`，篩選清單也會自動多出一項，無須改介面。數學延伸單元一、二已預留課題代號（`m1`、`m2`），日後的批次可以直接掛上去。

## 發佈到 GitHub Pages

發佈後會得到一個公開的 HTTPS 網址，無需伺服器租金。以下步驟對應 GitHub 網站現時的 Pages 設定。

1. 在 GitHub 新增一個**公開**倉庫。公開倉庫可免費使用 Pages。私人倉庫要有 GitHub Pro 或合資格的機構方案，Pages 才會對私人倉庫開放。
2. 不要在建立倉庫時另加一份會衝突的 README。若已經加了，先在本機 `git pull` 再推送。
3. 在這份專案的根目錄設定遠端並推送 `main`：

   ```bash
   git remote add origin https://github.com/<你的帳號>/<倉庫名稱>.git
   git push -u origin main
   ```

4. 打開倉庫的 **Settings → Pages**。
5. 在 **Build and deployment** 裏，**Source** 選 **Deploy from a branch**。
6. **Branch** 選 `main`，資料夾選 `/ (root)`，然後按 **Save**。
7. 等待 Actions 頁出現的 `pages-build-deployment` 完成。Pages 設定頁上方會顯示網址，一般是：

   `https://<你的帳號>.github.io/<倉庫名稱>/`

   若倉庫名稱正好是 `<你的帳號>.github.io`，網址則是 `https://<你的帳號>.github.io/`。
8. 第一次啟用可能要一兩分鐘。之後每次推送到 `main`，Pages 都會重新發佈。

這個站是純靜態檔，沒有建置步驟，所以不要選需要 `npm run build` 的框架預設。根目錄的 `.nojekyll` 讓 Pages 按原樣提供檔案，不會啟動 Jekyll，也避免 Jekyll 忽略某些路徑。站內連結都是相對路徑，放在使用者網站根目錄或專案子路徑都可以。

訪客的瀏覽器仍要能連到 jsDelivr，KaTeX 才會排版。題庫 JSON 則由 GitHub Pages 自己提供。

## 排程自動更新

自動出題程式還沒有實作。`.github/workflows/data-update.yml` 是一個可以先接上的排程：

- 每週一 16:00 UTC 執行，也可以在 Actions 頁手動執行。
- 先跑 `node scripts/add_batch.mjs --check`，確認現有題庫仍然合法。
- 再跑 `scripts/generate_batch_stub.mjs`。它目前只會說明尚未出題，不會改動資料。日後若要自動產生題目，應讓它把 JSON 寫進 `data/incoming/`，而不是直接改核心檔。
- 然後對 `data/incoming/*.json` 逐一執行 `add_batch.mjs`，成功的檔案移到 `data/incoming/processed/`（這個目錄已列入 `.gitignore`）。
- 若 `data/batches` 或 manifest 有變更，工作流程會以 GitHub Actions 身分提交並推送。Pages 會隨這次推送更新公開網址。

現在要加題，仍建議在本機執行 `add_batch.mjs` 後推送。若想交給排程，把合格的批次 JSON 放進 `data/incoming/` 並推送，等下一次排程收錄。

若 `main` 有分支保護、不允許 GitHub Actions 直接推送，上述提交步驟會失敗。這時要在倉庫的 Actions 權限裏允許 GitHub Actions 建立提交，或改為由工作流程開一個 pull request。工作流程沒有安裝題目模型，也不會在你沒有放入 `data/incoming` 檔案時製造新題。

## 內容範圍

- 中國語文：十二篇指定文言，每篇有原文、語譯、字詞解釋，至少三題語譯和兩題長問答。唐詩三首和詞三首各自收齊三篇作品。
- 數學：六個必修範疇各有至少四題選擇、兩題短題和一題長題，並附學習重點和公式。延伸單元只預留課題，沒有種子題。
- ICT：六個範圍同樣各有至少四題選擇、兩題短題和一題長題。
- 《始得西山宴遊記》正文用教育局參考文本的「特出」；不少校本寫「特立」，篇目說明已標出。
