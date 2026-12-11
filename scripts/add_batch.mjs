#!/usr/bin/env node
/**
 * Validate and install a question batch, or check the banks already on disk.
 *
 *   node scripts/add_batch.mjs path/to/new_batch.json
 *   node scripts/add_batch.mjs --check
 *
 * A batch file is either `{ "questions": [ ... ] }` or a bare array.
 * Duplicate ids are skipped. These are fatal and nothing is written:
 * schema errors, unknown topicIds, Chinese translation sourceText that
 * matches an earlier question after norm(), Math/ICT/BAFS stems that match
 * after collapsing whitespace, and translation keywords that never appear in
 * standardTranslation. Exit 0 when a valid batch is applied, or when every
 * new id was a duplicate. Exit 1 on fatal validation errors.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dataDir = path.join(root, "data");
const batchDir = path.join(dataDir, "batches");
const manifestPath = path.join(batchDir, "manifest.json");

const SUBJECTS = new Set(["chinese", "math", "ict", "bafs"]);
const TYPES = new Set(["translation", "mc", "short", "long"]);
const CORE_FILES = [
  "chinese_12_texts.json",
  "questions_math.json",
  "questions_ict.json",
  "questions_bafs.json",
];

function die(message, code = 1) {
  console.error(message);
  process.exit(code);
}

function readJson(file) {
  let text;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch (err) {
    throw new Error("無法讀取 " + file + "：" + err.message);
  }
  try {
    return JSON.parse(text);
  } catch (err) {
    throw new Error("JSON 語法錯誤（" + file + "）：" + err.message);
  }
}

function asQuestions(payload, file) {
  if (Array.isArray(payload)) return payload;
  if (payload && Array.isArray(payload.questions)) return payload.questions;
  throw new Error(file + " 的頂層必須是 { \"questions\": [] } 或題目陣列。");
}

function nonEmpty(value) {
  return typeof value === "string" && value.trim().length > 0;
}

// Keep in step with app.js norm(): strip whitespace, then common Chinese and
// English punctuation. Used for translation sourceText and keyword self-checks.
function norm(s) {
  return String(s || "").replace(/\s+/g, "").replace(/[，。、；：「」『』（）(),.！？!?]/g, "");
}

function collapseWs(s) {
  return String(s || "").replace(/\s+/g, " ").trim();
}

function looseStem(s) {
  return collapseWs(s).toLowerCase().replace(/[，。、；：「」『』（）(),.！？!?'"“”]/g, "");
}

function topicSet(file, select) {
  try {
    if (!fs.existsSync(file)) return null;
    const payload = readJson(file);
    const items = select(payload);
    if (!Array.isArray(items)) return new Set();
    return new Set(items.map((item) => (item && nonEmpty(item.id) ? item.id : null)).filter(Boolean));
  } catch {
    return null;
  }
}

function loadTopicIds() {
  return {
    chinese: topicSet(path.join(dataDir, "chinese_12_texts.json"), (payload) => payload && payload.texts),
    math: topicSet(path.join(dataDir, "questions_math.json"), (payload) => payload && payload.topics),
    ict: topicSet(path.join(dataDir, "questions_ict.json"), (payload) => payload && payload.topics),
    bafs: topicSet(path.join(dataDir, "questions_bafs.json"), (payload) => payload && payload.topics),
  };
}

function validateQuestion(q, index, topicIds) {
  const where = "第 " + (index + 1) + " 題" + (q && q.id ? "（" + q.id + "）" : "");
  const errors = [];
  if (!q || typeof q !== "object" || Array.isArray(q)) {
    return [where + "不是物件。"];
  }
  if (!nonEmpty(q.id)) errors.push(where + "缺少 id。");
  else if (!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,80}$/.test(q.id)) {
    errors.push(where + "的 id 只可用英數、連字號、底線、點或冒號。");
  }
  if (!SUBJECTS.has(q.subject)) errors.push(where + "的 subject 必須是 chinese、math、ict 或 bafs。");
  if (!TYPES.has(q.type)) errors.push(where + "的 type 必須是 translation、mc、short 或 long。");
  if (!nonEmpty(q.stem)) errors.push(where + "缺少 stem。");
  if (!nonEmpty(q.topicId)) errors.push(where + "缺少 topicId。");
  else if (topicIds && SUBJECTS.has(q.subject)) {
    const known = topicIds[q.subject];
    if (known && !known.has(q.topicId)) {
      errors.push(where + "的 topicId「" + q.topicId + "」不在該科課題清單中。");
    }
  }
  if (!nonEmpty(q.topicLabel)) errors.push(where + "缺少 topicLabel。");
  if (q.difficulty != null && !["easy", "medium", "hard"].includes(q.difficulty)) {
    errors.push(where + "的 difficulty 必須是 easy、medium 或 hard。");
  }

  if (q.type === "mc") {
    const options = q.options;
    if (!options || typeof options !== "object") errors.push(where + "的選擇題缺少 options。");
    else {
      for (const key of ["A", "B", "C", "D"]) {
        if (!nonEmpty(options[key])) errors.push(where + "的選項 " + key + " 為空。");
      }
    }
    if (!["A", "B", "C", "D"].includes(q.correct)) errors.push(where + "的 correct 必須是 A 至 D。");
    if (!nonEmpty(q.explanation)) errors.push(where + "的選擇題缺少 explanation。");
  }

  if (q.type === "short") {
    if (!Array.isArray(q.solutionSteps) || q.solutionSteps.length === 0 || q.solutionSteps.some((s) => !nonEmpty(s))) {
      errors.push(where + "的短題目需要非空的 solutionSteps 字串陣列。");
    }
    if (!nonEmpty(q.finalAnswer)) errors.push(where + "的短題目缺少 finalAnswer。");
  }

  if (q.type === "long") {
    if (!Array.isArray(q.parts) || q.parts.length === 0) errors.push(where + "的長題目缺少 parts。");
    else {
      q.parts.forEach((part, pi) => {
        const label = where + " 分題 " + (pi + 1);
        if (!part || typeof part !== "object") {
          errors.push(label + "不是物件。");
          return;
        }
        if (!nonEmpty(part.label)) errors.push(label + "缺少 label。");
        if (!nonEmpty(part.stem)) errors.push(label + "缺少 stem。");
        if (typeof part.marks !== "number" || !Number.isFinite(part.marks)) errors.push(label + "的 marks 必須是數字。");
        if (!Array.isArray(part.solutionSteps) || part.solutionSteps.some((s) => !nonEmpty(s))) {
          errors.push(label + "需要 solutionSteps 字串陣列。");
        }
        if (!nonEmpty(part.answer)) errors.push(label + "缺少 answer。");
        if (!Array.isArray(part.markingPoints) || part.markingPoints.length === 0 || part.markingPoints.some((s) => !nonEmpty(s))) {
          errors.push(label + "需要非空的 markingPoints。");
        }
      });
    }
  }

  if (q.type === "translation") {
    if (!nonEmpty(q.sourceText)) errors.push(where + "的語譯題缺少 sourceText。");
    if (!nonEmpty(q.standardTranslation)) errors.push(where + "的語譯題缺少 standardTranslation。");
    if (!Array.isArray(q.scoringPoints) || q.scoringPoints.length === 0) {
      errors.push(where + "的語譯題缺少 scoringPoints。");
    } else {
      q.scoringPoints.forEach((pt, i) => {
        if (typeof pt === "string") {
          if (!nonEmpty(pt)) errors.push(where + "的得分點 " + (i + 1) + " 為空。");
        } else if (!pt || typeof pt !== "object" || !nonEmpty(pt.point)) {
          errors.push(where + "的得分點 " + (i + 1) + " 必須是字串或 { point }。");
        } else if (Array.isArray(pt.keywords) && pt.keywords.length > 0) {
          const std = norm(q.standardTranslation);
          const hit = pt.keywords.some((k) => typeof k === "string" && norm(k) && std.includes(norm(k)));
          if (!hit) {
            errors.push(where + "的得分點 " + (i + 1) + " 有 keywords，但沒有任何一個出現在 standardTranslation。");
          }
        }
      });
    }
  }
  return errors;
}

function freshContentState() {
  return { sources: new Map(), stems: new Map(), loose: new Map(), errors: [], warnings: [] };
}

function owned(origin) {
  return origin === "本批次" ? "本批次" : origin + " ";
}

function noteContent(q, origin, state, report) {
  if (!q || typeof q !== "object") return;
  const id = q.id || "（無 id）";
  const here = id + "（" + origin + "）";

  if (q.subject === "chinese" && q.type === "translation" && nonEmpty(q.sourceText)) {
    const key = norm(q.sourceText);
    if (state.sources.has(key)) {
      if (report) {
        state.errors.push(owned(origin) + "的語譯原文與既有題目重複：" + id + "（亦見於 " + state.sources.get(key) + "）");
      }
    } else {
      state.sources.set(key, here);
    }
  }

  if ((q.subject === "math" || q.subject === "ict" || q.subject === "bafs") && nonEmpty(q.stem)) {
    const exact = q.subject + "\n" + collapseWs(q.stem);
    const loose = q.subject + "\n" + looseStem(q.stem);
    if (state.stems.has(exact)) {
      if (report) {
        state.errors.push(owned(origin) + "的題幹與既有題目重複：" + id + "（亦見於 " + state.stems.get(exact) + "）");
      }
    } else {
      state.stems.set(exact, here);
      if (loose.trim()) {
        if (state.loose.has(loose)) {
          if (report) {
            state.warnings.push(owned(origin) + "的題幹與 " + state.loose.get(loose) + " 在忽略標點與大小寫後相同：" + id);
          }
        } else {
          state.loose.set(loose, here);
        }
      }
    }
  }
}

function loadManifest() {
  if (!fs.existsSync(manifestPath)) return { version: 1, batches: [] };
  const manifest = readJson(manifestPath);
  if (!manifest || !Array.isArray(manifest.batches)) {
    throw new Error("manifest.json 必須包含 batches 陣列。");
  }
  return manifest;
}

function eachExistingQuestion(excludeFile, visit) {
  for (const name of CORE_FILES) {
    const file = path.join(dataDir, name);
    if (!fs.existsSync(file)) continue;
    asQuestions(readJson(file), name).forEach((q) => visit(q, name));
  }
  const manifest = loadManifest();
  for (const name of manifest.batches) {
    if (excludeFile && name === excludeFile) continue;
    const file = path.join(batchDir, name);
    if (!fs.existsSync(file)) continue;
    asQuestions(readJson(file), name).forEach((q) => visit(q, "batches/" + name));
  }
}

function existingIds(excludeFile) {
  const found = new Map();
  eachExistingQuestion(excludeFile, (q, origin) => {
    if (q && q.id && !found.has(q.id)) found.set(q.id, origin);
  });
  return found;
}

function contentStateFromExisting(excludeFile) {
  const state = freshContentState();
  eachExistingQuestion(excludeFile, (q, origin) => noteContent(q, origin, state, false));
  return state;
}

function tally(list) {
  const bySubject = {};
  const byType = {};
  for (const q of list) {
    if (!q || typeof q !== "object") continue;
    bySubject[q.subject] = (bySubject[q.subject] || 0) + 1;
    byType[q.type] = (byType[q.type] || 0) + 1;
  }
  return { bySubject, byType };
}

function formatMap(map) {
  const keys = Object.keys(map);
  if (!keys.length) return "（無）";
  return keys.map((k) => k + " " + map[k]).join("，");
}

function printErrors(errors) {
  console.error("驗證失敗，未寫入任何檔案：");
  errors.forEach((msg) => console.error(" - " + msg));
}

function safeBase(filePath) {
  const base = path.basename(filePath).replace(/[^A-Za-z0-9._-]/g, "_");
  const withExt = base.toLowerCase().endsWith(".json") ? base : base + ".json";
  if (withExt === ".json" || withExt.startsWith(".")) return "batch.json";
  return withExt;
}

function checkBanks() {
  const errors = [];
  const seen = new Map();
  const content = freshContentState();
  const topicIds = loadTopicIds();
  const all = [];
  let questionCount = 0;
  for (const name of CORE_FILES) {
    const file = path.join(dataDir, name);
    if (!fs.existsSync(file)) {
      errors.push("缺少 " + name);
      continue;
    }
    let payload;
    try {
      payload = readJson(file);
    } catch (err) {
      errors.push(err.message);
      continue;
    }
    let questions;
    try {
      questions = asQuestions(payload, name);
    } catch (err) {
      errors.push(err.message);
      continue;
    }
    questions.forEach((q, i) => {
      questionCount += 1;
      all.push(q);
      validateQuestion(q, i, topicIds).forEach((msg) => errors.push(name + " " + msg));
      noteContent(q, name, content, true);
      if (q && q.id) {
        if (seen.has(q.id)) errors.push(name + " 的 id 重複：" + q.id + "（亦見於 " + seen.get(q.id) + "）");
        else seen.set(q.id, name);
      }
    });
    if (name === "chinese_12_texts.json") {
      const texts = payload.texts || [];
      if (texts.length < 12) errors.push("中文篇目不足 12 篇，現有 " + texts.length + "。");
      texts.forEach((text, i) => {
        if (!text || !nonEmpty(text.id) || !nonEmpty(text.title)) errors.push("篇目 " + (i + 1) + " 缺少 id 或 title。");
        const passages = (text.sections || []).reduce((n, sec) => n + ((sec.passages || []).length), 0);
        if (!passages) errors.push((text && text.id) + " 沒有原文段落。");
      });
    }
    if (name.startsWith("questions_")) {
      const topics = payload.topics || [];
      if (!topics.length) errors.push(name + " 缺少 topics。");
      topics.forEach((topic, i) => {
        if (!topic || !nonEmpty(topic.id) || !nonEmpty(topic.name)) errors.push(name + " 課題 " + (i + 1) + " 缺少 id 或 name。");
      });
    }
  }
  let manifest;
  try {
    manifest = loadManifest();
  } catch (err) {
    errors.push(err.message);
    manifest = { batches: [] };
  }
  const listed = new Set();
  (manifest.batches || []).forEach((name) => {
    if (listed.has(name)) errors.push("manifest 重複列出 " + name);
    listed.add(name);
    const file = path.join(batchDir, name);
    if (!fs.existsSync(file)) {
      errors.push("manifest 指向不存在的批次 " + name);
      return;
    }
    try {
      const questions = asQuestions(readJson(file), name);
      questions.forEach((q, i) => {
        questionCount += 1;
        all.push(q);
        validateQuestion(q, i, topicIds).forEach((msg) => errors.push(name + " " + msg));
        noteContent(q, "batches/" + name, content, true);
        if (q && q.id) {
          if (seen.has(q.id)) errors.push(name + " 的 id 與既有題目重複：" + q.id + "（" + seen.get(q.id) + "）");
          else seen.set(q.id, "batches/" + name);
        }
      });
    } catch (err) {
      errors.push(err.message);
    }
  });
  errors.push(...content.errors);
  if (errors.length) {
    console.error("檢查失敗，共 " + errors.length + " 項：");
    errors.forEach((msg) => console.error(" - " + msg));
    process.exit(1);
  }
  const stats = tally(all);
  console.log("檢查通過。核心與批次合共 " + questionCount + " 題，唯一 id " + seen.size + " 個，批次 " + (manifest.batches || []).length + " 個。");
  console.log("按科目：" + formatMap(stats.bySubject));
  console.log("按題型：" + formatMap(stats.byType));
  if (content.warnings.length) {
    console.log("結構相近提示 " + content.warnings.length + " 項（不影響通過）：");
    content.warnings.forEach((msg) => console.log(" - " + msg));
  }
}

function addBatch(inputPath) {
  const absolute = path.resolve(inputPath);
  if (!fs.existsSync(absolute)) die("找不到檔案：" + absolute);
  let payload;
  try {
    payload = readJson(absolute);
  } catch (err) {
    die(err.message);
  }
  let questions;
  try {
    questions = asQuestions(payload, path.basename(absolute));
  } catch (err) {
    die(err.message);
  }
  if (!questions.length) die("批次沒有任何題目。");

  fs.mkdirSync(batchDir, { recursive: true });
  let filename = safeBase(absolute);
  const targetGuess = path.join(batchDir, filename);
  const replacing = path.resolve(targetGuess) === absolute || (fs.existsSync(targetGuess) && fs.realpathSync(targetGuess) === fs.realpathSync(absolute));
  if (!replacing && fs.existsSync(targetGuess)) {
    const stem = filename.replace(/\.json$/i, "");
    let n = 2;
    while (fs.existsSync(path.join(batchDir, stem + "-" + n + ".json"))) n += 1;
    filename = stem + "-" + n + ".json";
  }

  const topicIds = loadTopicIds();
  const schemaErrors = [];
  questions.forEach((q, i) => schemaErrors.push(...validateQuestion(q, i, topicIds)));

  let content;
  try {
    content = contentStateFromExisting(filename);
  } catch (err) {
    die(err.message);
  }
  questions.forEach((q) => noteContent(q, "本批次", content, true));

  const errors = schemaErrors.concat(content.errors);
  if (errors.length) {
    printErrors(errors);
    process.exit(1);
  }
  if (content.warnings.length) {
    console.log("結構相近提示（不阻擋寫入）" + content.warnings.length + " 項：");
    content.warnings.forEach((msg) => console.log("  - " + msg));
  }

  let known;
  try {
    known = existingIds(filename);
  } catch (err) {
    die(err.message);
  }

  const accepted = [];
  const skipped = [];
  const seenInFile = new Set();
  for (const q of questions) {
    if (seenInFile.has(q.id)) {
      skipped.push(q.id + "（同一檔案內重複，保留先出現的一題）");
      continue;
    }
    seenInFile.add(q.id);
    if (known.has(q.id)) {
      skipped.push(q.id + "（已存在於 " + known.get(q.id) + "）");
      continue;
    }
    accepted.push(q);
  }

  const stats = tally(accepted);
  console.log("批次來源：" + absolute);
  console.log("新增：" + accepted.length);
  console.log("跳過重複：" + skipped.length);
  skipped.forEach((line) => console.log("  - " + line));
  console.log("錯誤：0");
  console.log("按科目：" + formatMap(stats.bySubject));
  console.log("按題型：" + formatMap(stats.byType));

  if (!accepted.length) {
    console.log("沒有新題目可寫入，manifest 維持不變。");
    return;
  }

  const title = payload && typeof payload.title === "string" ? payload.title : path.basename(filename, ".json");
  const body = {
    title,
    addedBy: "scripts/add_batch.mjs",
    questions: accepted,
  };
  const target = path.join(batchDir, filename);
  fs.writeFileSync(target, JSON.stringify(body, null, 2) + "\n", "utf8");

  const manifest = loadManifest();
  if (!manifest.batches.includes(filename)) manifest.batches.push(filename);
  if (manifest.version == null) manifest.version = 1;
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + "\n", "utf8");
  console.log("已寫入 data/batches/" + filename);
  console.log("manifest 現有 " + manifest.batches.length + " 個批次：" + manifest.batches.join("、"));
}

const arg = process.argv[2];
if (!arg) {
  die("用法：node scripts/add_batch.mjs <新批次.json>\n      node scripts/add_batch.mjs --check");
}
if (arg === "--check") checkBanks();
else addBatch(arg);
