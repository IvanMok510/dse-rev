#!/usr/bin/env node
/**
 * Validate and install a question batch, or check the banks already on disk.
 *
 *   node scripts/add_batch.mjs path/to/new_batch.json
 *   node scripts/add_batch.mjs --check
 *
 * A batch file is either `{ "questions": [ ... ] }` or a bare array.
 * Duplicate ids are skipped. Schema errors are fatal: nothing is written.
 * Exit 0 when a valid batch is applied, or when every new id was a duplicate.
 * Exit 1 on fatal validation errors.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dataDir = path.join(root, "data");
const batchDir = path.join(dataDir, "batches");
const manifestPath = path.join(batchDir, "manifest.json");

const SUBJECTS = new Set(["chinese", "math", "ict"]);
const TYPES = new Set(["translation", "mc", "short", "long"]);
const CORE_FILES = [
  "chinese_12_texts.json",
  "questions_math.json",
  "questions_ict.json",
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

function validateQuestion(q, index) {
  const where = "第 " + (index + 1) + " 題" + (q && q.id ? "（" + q.id + "）" : "");
  const errors = [];
  if (!q || typeof q !== "object" || Array.isArray(q)) {
    return [where + "不是物件。"];
  }
  if (!nonEmpty(q.id)) errors.push(where + "缺少 id。");
  else if (!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,80}$/.test(q.id)) {
    errors.push(where + "的 id 只可用英數、連字號、底線、點或冒號。");
  }
  if (!SUBJECTS.has(q.subject)) errors.push(where + "的 subject 必須是 chinese、math 或 ict。");
  if (!TYPES.has(q.type)) errors.push(where + "的 type 必須是 translation、mc、short 或 long。");
  if (!nonEmpty(q.stem)) errors.push(where + "缺少 stem。");
  if (!nonEmpty(q.topicId)) errors.push(where + "缺少 topicId。");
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
        }
      });
    }
  }
  return errors;
}

function loadManifest() {
  if (!fs.existsSync(manifestPath)) return { version: 1, batches: [] };
  const manifest = readJson(manifestPath);
  if (!manifest || !Array.isArray(manifest.batches)) {
    throw new Error("manifest.json 必須包含 batches 陣列。");
  }
  return manifest;
}

function existingIds(excludeFile) {
  const found = new Map();
  const add = (id, origin) => {
    if (!found.has(id)) found.set(id, origin);
  };
  for (const name of CORE_FILES) {
    const file = path.join(dataDir, name);
    if (!fs.existsSync(file)) continue;
    const payload = readJson(file);
    asQuestions(payload, name).forEach((q) => {
      if (q && q.id) add(q.id, name);
    });
  }
  const manifest = loadManifest();
  for (const name of manifest.batches) {
    if (excludeFile && name === excludeFile) continue;
    const file = path.join(batchDir, name);
    if (!fs.existsSync(file)) continue;
    const payload = readJson(file);
    asQuestions(payload, name).forEach((q) => {
      if (q && q.id) add(q.id, "batches/" + name);
    });
  }
  return found;
}

function tally(list) {
  const bySubject = {};
  const byType = {};
  for (const q of list) {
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

function safeBase(filePath) {
  const base = path.basename(filePath).replace(/[^A-Za-z0-9._-]/g, "_");
  const withExt = base.toLowerCase().endsWith(".json") ? base : base + ".json";
  if (withExt === ".json" || withExt.startsWith(".")) return "batch.json";
  return withExt;
}

function checkBanks() {
  const errors = [];
  const seen = new Map();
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
      validateQuestion(q, i).forEach((msg) => errors.push(name + " " + msg));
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
        validateQuestion(q, i).forEach((msg) => errors.push(name + " " + msg));
        if (q && q.id) {
          if (seen.has(q.id)) errors.push(name + " 的 id 與既有題目重複：" + q.id + "（" + seen.get(q.id) + "）");
          else seen.set(q.id, "batches/" + name);
        }
      });
    } catch (err) {
      errors.push(err.message);
    }
  });
  if (errors.length) {
    console.error("檢查失敗，共 " + errors.length + " 項：");
    errors.forEach((msg) => console.error(" - " + msg));
    process.exit(1);
  }
  console.log("檢查通過。核心與批次合共 " + questionCount + " 題，唯一 id " + seen.size + " 個，批次 " + (manifest.batches || []).length + " 個。");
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

  const schemaErrors = [];
  questions.forEach((q, i) => schemaErrors.push(...validateQuestion(q, i)));
  if (schemaErrors.length) {
    console.error("驗證失敗，未寫入任何檔案：");
    schemaErrors.forEach((msg) => console.error(" - " + msg));
    process.exit(1);
  }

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
