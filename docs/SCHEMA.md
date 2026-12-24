# 題目與課程資料格式

網站只認這一份格式。新增題目時保持欄位名稱不變，`app.js` 就不用修改。

所有檔案都是 UTF-8 JSON。字串裏的數學用 LaTeX，行內 `$...$`，獨立一行 `$$...$$`。不要在中文句子裏使用沒有配對的 `$`。貨幣金額不要寫成裸露的 `$20`，應寫 `\$20` 或 `HKD 20`。試算表絕對參照如 `$A$1`、`C$2` 可以照寫，頁面不會把它們當成公式。題幹不可在公式或句子中途截斷。

## 檔案角色

| 檔案 | 內容 |
| --- | --- |
| `data/chinese_12_texts.json` | `texts` 十二篇原文，以及 `questions` |
| `data/questions_math.json` | `topics` 數學課題，以及 `questions` |
| `data/questions_ict.json` | `topics` ICT 課題，以及 `questions` |
| `data/questions_bafs.json` | `topics` BAFS Management 課題，以及 `questions` |
| `data/batches/manifest.json` | `{ "version": 1, "batches": ["檔名.json"] }` |
| `data/batches/*.json` | 增量批次，頂層是 `{ "title": "...", "questions": [] }` |
| `data/incoming/*.json` | 尚未收錄的批次。排程工作流程會交給 `scripts/add_batch.mjs` |
| `examples/sample_batch.json` | 一份可直接拿來測試腳本的範例 |

`app.js` 先讀四份核心檔，再讀 manifest，然後逐個讀取列出的批次。題目以 `id` 合併：先出現的保留，後出現的相同 `id` 略過。某個批次檔缺失或無法解析時，頁面仍會打開。BAFS Management 是 Business Management strand：必修部分，加上選修的 Business Management module。Accounting module（會計學習範疇的選修部分）不在這份題庫。

## 課題 `topics[]`

數學、ICT 和 BAFS 檔案使用。

| 欄位 | 必須 | 說明 |
| --- | --- | --- |
| `id` | 是 | 穩定代號，例如 `math-na-quad`、`ict-net-basics`、`bafs-fm-ratio`。題目的 `topicId` 對應這裏 |
| `name` | 是 | 顯示名稱 |
| `strand` | 否 | 學習範疇。數學和 ICT 用它把較細的課題分成組。ICT 必修部分的 `strand` 是單元名稱（例如 Information Processing）；選修部分的 `strand` 是選項名稱（例如 Databases） |
| `module` | 否 | 數學只用 `compulsory`。ICT 和 BAFS 可用 `compulsory`（必修部分）或 `elective`（選修部分）。BAFS 的 `strand` 是課程範疇，例如 Business Environment 或 Marketing Management |
| `learningObjectives` | 否 | 字串陣列 |
| `keyFormulas` | 否 | 字串，或 `{ "label": "名稱", "latex": "不含錢號的 LaTeX" }` |
| `notes` | 否 | 一段補充說明 |

中文篇目不放在 `topics`，而放在 `texts`。篩選時仍用篇目 `id` 當作 `topicId`。

## 篇章 `texts[]`

只出現在 `data/chinese_12_texts.json`。

| 欄位 | 必須 | 說明 |
| --- | --- | --- |
| `id` | 是 | 例如 `chi-ren` |
| `title` | 是 | 篇名 |
| `sourceWork` | 否 | 出處，例如《論語》 |
| `author` | 否 | 作者 |
| `dynasty` | 否 | 朝代 |
| `excerptNote` | 否 | 節錄範圍或異文說明 |
| `theme` | 否 | 主旨 |
| `techniques` | 否 | 手法標籤 |
| `summary` | 否 | 簡介 |
| `sections` | 是 | 段落分組，見下 |

`sections[]`：

| 欄位 | 說明 |
| --- | --- |
| `heading` | 小節標題。唐詩三首、詞三首用它區分每一首 |
| `meta` | 可選，例如「唐 · 五言律詩 · 王維」 |
| `theme` / `techniques` | 可選，只適用於該小節 |
| `passages` | 原文單位 |

`passages[]`：

| 欄位 | 說明 |
| --- | --- |
| `citation` | 可選，出處小注 |
| `original` | 文言原文。換行寫成 `\n` |
| `translation` | 白話語譯 |
| `annotations` | `{ "term": "字詞", "gloss": "解釋" }` 陣列 |

練習題放在同一檔案頂層的 `questions`，用 `topicId` 指回篇章 `id`。不要把同一題同時放進 `texts` 和 `questions`，否則只會保留先出現的那份。

## 題目物件

每題都要有：

| 欄位 | 必須 | 說明 |
| --- | --- | --- |
| `id` | 是 | 穩定唯一字串。建議以該題的真實 `topicId` 開頭，例如 `chi-ren-tr-001`、`math-na-indices-sq-101`、`ict-net-basics-lq-001`、`bafs-be-hk-sq-001`。只可用英數、連字號、底線、點、冒號 |
| `subject` | 是 | `chinese`、`math`、`ict` 或 `bafs` |
| `topicId` | 是 | 必須是該科已有課題：中文為 `texts[].id`，數學、ICT 和 BAFS 為 `topics[].id`。未知 id 會使 `--check` 與收錄失敗，避免畫面上出現沒有內容的篩選 |
| `topicLabel` | 是 | 篩選和題卡上顯示的名稱 |
| `type` | 是 | `translation`、`mc`、`short` 或 `long` |
| `stem` | 是 | 題幹。純文字，數學可含 `$...$` |
| `difficulty` | 否 | `easy`、`medium`、`hard` |
| `source` | 否 | 例如「原創練習」。不要把未獲授權的試卷原文貼進來 |

### `translation` 語譯

| 欄位 | 必須 |
| --- | --- |
| `sourceText` | 文言原句 |
| `standardTranslation` | 標準白話語譯 |
| `scoringPoints` | 非空陣列。每項可以是字串，或 `{ "point": "得分點說明", "keywords": ["可接受用語"] }` |

頁面會用 `keywords` 提示學生的答案是否出現相關用語。這只是自評參考，不是正式分數，也不能當作已經譯對。沒有 `keywords` 時仍會顯示得分點，但不作自動比對。

若得分點寫了 `keywords`，至少要有一個關鍵詞在去掉空白和常見中英標點後出現在 `standardTranslation` 裏。正規化與 `app.js` 的 `norm()` 相同。對不上的批次會被 `--check` 和收錄拒絕。同一個得分點的關鍵詞不可全部是單字，也不可全部照抄文言原文；應使用能反映譯意的白話用語。

### `mc` 選擇題

| 欄位 | 必須 |
| --- | --- |
| `options` | 物件，鍵必須是 `A`、`B`、`C`、`D`，值為非空字串 |
| `correct` | `A` 至 `D` |
| `explanation` | 非空字串 |
| `solutionSteps` | 建議提供。字串陣列，由頁面逐步顯示 |

答對會在本機標成「已掌握」，答錯標成「需重溫」。

### `short` 短題目

| 欄位 | 必須 |
| --- | --- |
| `solutionSteps` | 非空字串陣列 |
| `finalAnswer` | 非空字串 |
| `explanation` | 建議提供 |

學生按「顯示下一步」逐項揭曉，全部步驟出現後才顯示最終答案。掌握程度由學生自己標記。

### `long` 長題目

`parts` 為非空陣列。每個分題：

| 欄位 | 必須 | 說明 |
| --- | --- | --- |
| `label` | 是 | 例如 `a`、`1` |
| `stem` | 是 | 分題題幹 |
| `marks` | 是 | 數字 |
| `solutionSteps` | 是 | 字串陣列，可以是空陣列 |
| `answer` | 是 | 參考答案 |
| `markingPoints` | 是 | 非空字串陣列，評分參考 |

頂層 `stem` 用來寫全題情境。分題各自再有題幹。

## 批次檔

```json
{
  "title": "2026-春季補充",
  "questions": []
}
```

也可以是純陣列。`scripts/add_batch.mjs` 會：

1. 拒絕不合法的 JSON、未知科目、未知題型、缺欄位，以及不在該科課題清單中的 `topicId`。語譯題若某個得分點寫了 `keywords`，卻沒有任何一個出現在 `standardTranslation`（比對前先做上面的 `norm()`），也會拒絕。這時不會寫入任何檔，程式以狀態碼 1 結束。
2. 拒絕內容重複，同樣不寫入。中文語譯比較正規化後的 `sourceText`（去掉空白和常見標點），不比較共用題幹「語譯以下文句。」。數學、ICT 和 BAFS 把連續空白收成一個空格後比較題幹，完全相同則拒絕；只差標點或大小寫時印出提示，但不因此失敗。比對範圍是核心題庫、較早批次，以及本檔較早的題目。
3. 略過與核心題庫、其他批次，或同一檔案內先出現題目重複的 `id`。內容重複不會被略過，而是整批失敗。
4. 把接受的題目寫入 `data/batches/`，檔名只保留安全字元。
5. 把檔名追加到 `manifest.json`，不重複、維持原有次序。
6. 若全部都是重複 `id`，狀態碼仍是 0，但不改 manifest。內容重複、未知 `topicId` 或關鍵詞對不上標準語譯時，狀態碼為 1。

檢查現有題庫：

```bash
node scripts/add_batch.mjs --check
```

## 進度

瀏覽器用 `localStorage` 鍵 `hkdse-revision-progress-v1` 儲存每題狀態：`unanswered`、`review`、`mastered`。沒有伺服器帳號。清除網站資料或換瀏覽器會失去進度。
