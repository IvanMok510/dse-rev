#!/usr/bin/env node
/**
 * Deterministically reshuffle multiple-choice options so each subject's
 * correct-answer letters are closer to even.
 *
 *   node scripts/shuffle_mc.mjs           # dry run, print counts
 *   node scripts/shuffle_mc.mjs --write   # rewrite question JSON files
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dataDir = path.join(root, "data");
const batchDir = path.join(dataDir, "batches");
const CORE = ["questions_math.json", "questions_ict.json", "questions_bafs.json", "chinese_12_texts.json"];
const LETTERS = ["A", "B", "C", "D"];

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}
function writeJson(file, data) {
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + "\n", "utf8");
}

function hashSeed(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
function rng(seed) {
  let s = seed || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function optionText(q) {
  return LETTERS.map((k) => String((q.options && q.options[k]) || "")).join(" || ");
}

function numericValue(raw) {
  const t = String(raw || "")
    .replace(/\$/g, "")
    .replace(/\\[a-zA-Z]+/g, "")
    .replace(/[{}\\,]/g, "")
    .trim();
  const m = t.match(/^(-?\d+(?:\.\d+)?)/);
  return m ? Number(m[1]) : null;
}

function skipReason(q) {
  const opts = LETTERS.map((k) => String((q.options && q.options[k]) || ""));
  const joined = opts.join(" || ");
  if (/all of the above|none of the above|以上皆是|以上全部|以上都是|none of these|all of these/i.test(joined)) {
    return "all-or-none-of-the-above";
  }
  if (opts.some((o) => /\b(option|choice)\s*[A-D]\b/i.test(o) || /以上/.test(o))) {
    return "refers-to-other-options";
  }
  if (
    opts.every((o) => /^(?:I{1,3}|[123]|[ABC])(?:\s*(?:,|and|or|及|和)\s*(?:I{1,3}|[123]|[ABC]))*(?:\s*only)?$/i.test(o.replace(/\$/g, "").trim())) &&
    /only|and|及|和/i.test(joined)
  ) {
    return "ranked-statements";
  }
  if (opts.every((o) => {
    const plain = o.replace(/\$/g, "").replace(/\\[a-zA-Z]+/g, "");
    if (/^\s*\(?\s*-?\d/.test(plain) && /,\s*-?\d/.test(plain) && !/\(.*?,.*?\)/.test(plain)) return true;
    return false;
  })) {
    return "sequence-options";
  }
  const nums = opts.map(numericValue);
  if (nums.every((n) => n != null)) {
    const increasing = nums.every((n, i) => i === 0 || n >= nums[i - 1]);
    const decreasing = nums.every((n, i) => i === 0 || n <= nums[i - 1]);
    if (increasing || decreasing) return increasing ? "increasing-values" : "decreasing-values";
  }
  return "";
}

function replaceLetterRefs(text, mapping) {
  if (!text) return text;
  return String(text)
    .replace(/\bSo the answer is ([A-D])\b/g, (_, letter) => "So the answer is " + mapping[letter])
    .replace(/\b([Oo]ption|[Cc]hoice)\s*([A-D])\b/g, (all, label, letter) => label + " " + mapping[letter])
    .replace(/答案為\s*([A-D])/g, (_, letter) => "答案為 " + mapping[letter])
    .replace(/答案是\s*([A-D])/g, (_, letter) => "答案是 " + mapping[letter])
    .replace(/選項\s*([A-D])/g, (_, letter) => "選項 " + mapping[letter]);
}

function applyShuffle(q, targetLetter) {
  const current = q.correct;
  if (current === targetLetter) return false;
  const order = LETTERS.slice();
  const from = order.indexOf(current);
  const to = order.indexOf(targetLetter);
  const rotated = order.slice();
  const [moved] = rotated.splice(from, 1);
  rotated.splice(to, 0, moved);
  // rotated[newIndex] = old letter that now sits there? Better rebuild by content.
  const oldOptions = { ...q.options };
  const mapping = {};
  // Place the correct option at targetLetter, then fill the rest in original relative order.
  const others = LETTERS.filter((k) => k !== current);
  const newKeys = LETTERS.filter((k) => k !== targetLetter);
  const next = {};
  next[targetLetter] = oldOptions[current];
  mapping[current] = targetLetter;
  others.forEach((oldKey, i) => {
    next[newKeys[i]] = oldOptions[oldKey];
    mapping[oldKey] = newKeys[i];
  });
  q.options = next;
  q.correct = targetLetter;
  if (q.explanation) q.explanation = replaceLetterRefs(q.explanation, mapping);
  if (Array.isArray(q.solutionSteps)) q.solutionSteps = q.solutionSteps.map((s) => replaceLetterRefs(s, mapping));
  return true;
}

function loadFiles() {
  const files = CORE.map((name) => path.join(dataDir, name));
  const manifest = readJson(path.join(batchDir, "manifest.json"));
  for (const name of manifest.batches || []) files.push(path.join(batchDir, name));
  return files.filter((file) => fs.existsSync(file));
}

function countsOf(list) {
  const out = {};
  for (const q of list) {
    out[q.subject] = out[q.subject] || { A: 0, B: 0, C: 0, D: 0, total: 0 };
    out[q.subject][q.correct] += 1;
    out[q.subject].total += 1;
  }
  return out;
}

function nextTarget(subjectCounts, skippedCounts) {
  const totals = { A: skippedCounts.A, B: skippedCounts.B, C: skippedCounts.C, D: skippedCounts.D };
  let best = "A";
  for (const letter of LETTERS) {
    if (totals[letter] < totals[best]) best = letter;
  }
  return best;
}

const write = process.argv.includes("--write");
const files = loadFiles();
const payloads = files.map((file) => ({ file, payload: readJson(file) }));
const allMc = [];
for (const { payload } of payloads) {
  const questions = Array.isArray(payload) ? payload : payload.questions || [];
  questions.forEach((q) => {
    if (q && q.type === "mc") allMc.push(q);
  });
}

const before = countsOf(allMc);
const skipped = [];
const shuffled = [];

const bySubject = {};
allMc.forEach((q) => {
  bySubject[q.subject] = bySubject[q.subject] || [];
  bySubject[q.subject].push(q);
});

for (const subject of Object.keys(bySubject)) {
  const list = bySubject[subject].slice().sort((a, b) => a.id.localeCompare(b.id));
  const skippedCounts = { A: 0, B: 0, C: 0, D: 0 };
  const locked = [];
  const movable = [];
  for (const q of list) {
    const reason = skipReason(q);
    if (reason) {
      skipped.push({ id: q.id, subject, reason, correct: q.correct });
      skippedCounts[q.correct] += 1;
      locked.push(q);
    } else movable.push(q);
  }
  const live = { A: skippedCounts.A, B: skippedCounts.B, C: skippedCounts.C, D: skippedCounts.D };
  for (const q of movable) {
    let target = "A";
    for (const letter of LETTERS) {
      if (live[letter] < live[target]) target = letter;
    }
    // Keep a deterministic tie-break using the question id when counts are equal.
    const tied = LETTERS.filter((letter) => live[letter] === live[target]);
    if (tied.length > 1) {
      const rand = rng(hashSeed(q.id + "|mc-shuffle-v1"));
      target = tied[Math.floor(rand() * tied.length)];
    }
    const beforeCorrect = q.correct;
    applyShuffle(q, target);
    live[q.correct] += 1;
    shuffled.push({ id: q.id, subject, from: beforeCorrect, to: q.correct });
  }
}

const after = countsOf(allMc);
console.log("BEFORE");
console.log(JSON.stringify(before, null, 2));
console.log("AFTER");
console.log(JSON.stringify(after, null, 2));
console.log("skipped", skipped.length);
skipped.forEach((item) => console.log("  skip", item.id, item.reason, item.correct));
console.log("shuffled", shuffled.length);

if (write) {
  for (const { file, payload } of payloads) writeJson(file, payload);
  console.log("wrote", payloads.length, "files");
} else {
  console.log("dry run only; pass --write to save");
}
