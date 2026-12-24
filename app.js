/* DSE STUDY — vanilla loader. New questions arrive as JSON; this file does not list them. */
(function () {
  const STORAGE_KEY = "hkdse-revision-progress-v1";
  const UI_KEY = "hkdse-revision-ui-v1";

  const SUBJECTS = [
    { id: "chinese" },
    { id: "math" },
    { id: "ict" },
    { id: "bafs" },
    { id: "overview" },
  ];

  const COPY = {
    zh: {
      all: "全部",
      topic: "課題",
      textTopic: "篇目",
      typeLabel: "題型",
      masteryLabel: "掌握程度",
      types: { translation: "語譯", mc: "選擇題", short: "短題目", long: "長題目" },
      status: { unanswered: "未做", review: "需重溫", mastered: "已掌握" },
      diff: { easy: "易", medium: "中", hard: "難" },
      markMastered: "標為已掌握",
      markReview: "標為需重溫",
      clearRecord: "清除記錄",
      backList: "← 返回題目列表",
      correct: "答對了。",
      wrong: "未選中正確答案。正確答案是 ",
      wrongEnd: "。",
      tryAgain: "再答一次",
      options: "選項",
      stepsDone: "步驟已全部顯示",
      refAnswer: "參考答案",
      showScheme: "顯示評分參考",
      hideScheme: "隱藏評分參考",
      markingPoints: "評分要點",
      unknownType: "未能顯示此題型。",
      selfMark: "自評",
      emptyFilter: "沒有符合篩選條件的題目。可改選「全部」，或到其他課題看看。",
      pickQuestion: "從左方選擇一題。選擇題會即時批改；短題目逐步揭曉；長題目按分題顯示評分參考。語譯題請自行對照得分點。",
      emptyTopic: "此課題尚未有題目。",
      noneYet: "尚未有題目",
      eyebrow: "香港中學文憑試 · 溫習室",
      skip: "跳至主要內容",
      title: "DSE STUDY｜中國語文",
      extra: "補充",
      practise: "前往練習",
    },
    en: {
      all: "All",
      topic: "Topic",
      textTopic: "Topic",
      typeLabel: "Question type",
      masteryLabel: "Mastery",
      types: { translation: "Translation", mc: "Multiple choice", short: "Short questions", long: "Long questions" },
      status: { unanswered: "Not started", review: "Review", mastered: "Mastered" },
      diff: { easy: "Easy", medium: "Medium", hard: "Hard" },
      markMastered: "Mark as mastered",
      markReview: "Mark for review",
      clearRecord: "Clear record",
      backList: "← Back to questions",
      correct: "Correct.",
      wrong: "Incorrect. The correct answer is ",
      wrongEnd: ".",
      tryAgain: "Try again",
      options: "Options",
      stepsDone: "All steps shown",
      refAnswer: "Reference answer",
      showScheme: "Show marking scheme",
      hideScheme: "Hide marking scheme",
      markingPoints: "Marking points",
      unknownType: "This question type cannot be displayed.",
      selfMark: "Your own marking",
      emptyFilter: "No questions match these filters. Choose All, or try another topic.",
      pickQuestion: "Choose a question on the left. Multiple-choice items are marked at once. Short questions reveal one step at a time. Long questions show the marking scheme part by part.",
      emptyTopic: "No questions in this topic yet.",
      noneYet: "No questions yet",
      eyebrow: "HKDSE · Revision",
      skip: "Skip to content",
      title: "DSE STUDY | HKDSE Mathematics, ICT and BAFS",
      extra: "Extra",
      practise: "Practise",
    },
  };

  function isEn() {
    return state.subject === "math" || state.subject === "ict" || state.subject === "bafs";
  }

  function L() {
    return isEn() ? COPY.en : COPY.zh;
  }

  function marksText(n) {
    if (isEn()) return Number(n) === 1 ? "1 mark" : String(n) + " marks";
    return String(n) + " 分";
  }

  const state = {
    subject: "chinese",
    chineseView: "reader",
    topicId: "all",
    typeFilter: "all",
    masteryFilter: "all",
    activeTextId: null,
    activeQuestionId: null,
    reveal: {},
    progress: {},
  };

  const data = {
    texts: [],
    topics: [],
    questions: [],
    batchNotes: [],
    batchErrors: [],
  };

  const $ = (sel) => document.querySelector(sel);
  const main = () => $("#main");

  function esc(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function looksLikeMath(inner) {
    const text = String(inner || "");
    if (!text || text.length > 240) return false;
    if (/\\[A-Za-z%]+/.test(text) || /[\^_{}]/.test(text)) return true;
    const words = text.match(/[A-Za-z]{3,}/g) || [];
    const mathWords = /^(sin|cos|tan|cot|sec|csc|log|ln|max|min|lim|det|mod|deg|rad|cdot|times|div|leq|geq|neq|approx|mathrm|text|left|right|frac|sqrt|sum|prod|int)$/i;
    if (words.some((w) => !mathWords.test(w))) return false;
    if (/^[=<>+\-*/:(),.\\]+$/.test(text)) return true;
    if (/[=<>+\-*/:(),.]/.test(text) && /[A-Za-z0-9]/.test(text)) return true;
    if (/^[A-Za-z][A-Za-z0-9]*$/.test(text)) return true;
    if (/^-?\d+(?:\.\d+)?(?:\\,?\d+)*$/.test(text.replace(/\\,/g, ""))) return true;
    if (/^[\d\s:(),.+\-\\]+$/.test(text)) return true;
    if (/[A-Za-z]/.test(text) && !/[A-Za-z]{3,}/.test(text.replace(/\\[A-Za-z]+/g, ""))) return true;
    if (words.length && words.every((w) => mathWords.test(w))) return true;
    return false;
  }

  function takeSpreadsheetRef(src, i) {
    const abs = src.slice(i).match(/^\$[A-Za-z]{1,3}\$\d+/);
    if (abs) return abs[0];
    if (src[i] === "$") return "";
    const mixed = src.slice(i).match(/^[A-Za-z]{1,3}\$\d+/);
    if (!mixed) return "";
    if (i > 0 && /[A-Za-z0-9]/.test(src[i - 1])) return "";
    return mixed[0];
  }

  function stashToken(slots, html) {
    const key = "\u0000SLOT" + slots.length + "\u0000";
    slots.push(html);
    return key;
  }

  function protectMathAndLiterals(src, slots) {
    let out = "";
    let i = 0;
    while (i < src.length) {
      if (src[i] === "\\" && src[i + 1] === "$") {
        out += stashToken(slots, '<span class="literal-dollar">$</span>');
        i += 2;
        continue;
      }
      const sheet = takeSpreadsheetRef(src, i);
      if (sheet) {
        out += stashToken(slots, '<span class="literal-dollar">' + esc(sheet) + "</span>");
        i += sheet.length;
        continue;
      }
      if (src.startsWith("$$", i)) {
        const end = src.indexOf("$$", i + 2);
        if (end !== -1) {
          const inner = src.slice(i + 2, end);
          out += stashToken(slots, "$$" + esc(inner.replace(/\$([A-Za-z]{1,3}\$\d+)/g, "\\$$$1")) + "$$");
          i = end + 2;
          continue;
        }
      }
      if (src[i] === "$") {
        let end = -1;
        for (let j = i + 1; j < src.length; j++) {
          if (src[j] === "\\" && src[j + 1] === "$") {
            j += 1;
            continue;
          }
          if (src[j] === "$") {
            end = j;
            break;
          }
        }
        if (end !== -1) {
          const inner = src.slice(i + 1, end);
          const mathInner = inner.replace(/\\\$/g, "");
          const currencyLead = /^\d/.test(inner) && !looksLikeMath(mathInner);
          if (!currencyLead && (looksLikeMath(mathInner) || /\\\$/.test(inner))) {
            const safeInner = inner.replace(/\$([A-Za-z]{1,3}\$\d+)/g, "\\$$$1");
            out += stashToken(slots, "$" + esc(safeInner) + "$");
            i = end + 1;
            continue;
          }
        }
        if (/^\$\d/.test(src.slice(i))) {
          const money = src.slice(i).match(/^\$\d[\d,]*(?:\.\d+)?/);
          out += stashToken(slots, '<span class="literal-dollar">' + esc(money[0]) + "</span>");
          i += money[0].length;
          continue;
        }
        out += stashToken(slots, '<span class="literal-dollar">$</span>');
        i += 1;
        continue;
      }
      out += src[i];
      i += 1;
    }
    return out;
  }

  function restoreSlots(html, slots) {
    return html.replace(/\u0000SLOT(\d+)\u0000/g, (_, n) => slots[Number(n)] || "");
  }

  function renderInlineMarkdown(text, slots) {
    let src = String(text || "");
    src = src.replace(/`([^`\n]+)`/g, (_, code) => stashToken(slots, "<code>" + esc(code) + "</code>"));
    src = protectMathAndLiterals(src, slots);
    src = esc(src);
    src = src.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    return restoreSlots(src, slots);
  }

  function isTableDivider(line) {
    return /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(line);
  }

  function splitTableRow(line) {
    let row = line.trim();
    if (row.startsWith("|")) row = row.slice(1);
    if (row.endsWith("|")) row = row.slice(0, -1);
    return row.split("|").map((cell) => cell.trim());
  }

  function renderTable(lines, slots) {
    const rows = lines.filter((line) => !isTableDivider(line)).map(splitTableRow);
    if (!rows.length) return "";
    const head = rows[0];
    const body = rows.slice(1);
    const thead =
      "<thead><tr>" +
      head.map((cell) => "<th>" + renderInlineMarkdown(cell, slots) + "</th>").join("") +
      "</tr></thead>";
    const tbody =
      "<tbody>" +
      body
        .map(
          (row) =>
            "<tr>" + row.map((cell) => "<td>" + renderInlineMarkdown(cell, slots) + "</td>").join("") + "</tr>"
        )
        .join("") +
      "</tbody>";
    return '<div class="md-table-wrap"><table class="md-table">' + thead + tbody + "</table></div>";
  }

  function isIndentedLine(line) {
    return /^(?:\t| {2,})\S/.test(line) || /^(?:\t| {4,})$/.test(line);
  }

  function rich(value) {
    const slots = [];
    let src = String(value ?? "").replace(/\r\n/g, "\n");
    src = src.replace(/```[^\n`]*\n?([\s\S]*?)```/g, (_, code) =>
      stashToken(slots, '<pre class="code-block"><code>' + esc(String(code).replace(/\n$/, "")) + "</code></pre>")
    );

    const lines = src.split("\n");
    const html = [];
    let i = 0;
    while (i < lines.length) {
      const line = lines[i];
      if (/^\u0000SLOT\d+\u0000$/.test(line.trim()) && line.trim() === line) {
        html.push(restoreSlots(line, slots));
        i += 1;
        continue;
      }
      if (line.includes("|") && i + 1 < lines.length && isTableDivider(lines[i + 1])) {
        const block = [line, lines[i + 1]];
        i += 2;
        while (i < lines.length && lines[i].includes("|") && lines[i].trim() !== "") {
          block.push(lines[i]);
          i += 1;
        }
        html.push(renderTable(block, slots));
        continue;
      }
      if (isIndentedLine(line)) {
        const block = [];
        while (i < lines.length && (isIndentedLine(lines[i]) || (lines[i].trim() === "" && i + 1 < lines.length && isIndentedLine(lines[i + 1])))) {
          block.push(lines[i]);
          i += 1;
        }
        html.push('<pre class="code-block indent-block"><code>' + renderInlineMarkdown(block.join("\n"), slots) + "</code></pre>");
        continue;
      }
      if (line.trim() === "") {
        html.push("<br>");
        i += 1;
        continue;
      }
      html.push("<p>" + renderInlineMarkdown(line, slots) + "</p>");
      i += 1;
    }
    return restoreSlots(html.join(""), slots);
  }

  function typeset(el) {
    if (!el || typeof renderMathInElement !== "function") return;
    try {
      renderMathInElement(el, {
        delimiters: [
          { left: "$$", right: "$$", display: true },
          { left: "$", right: "$", display: false },
        ],
        ignoredTags: ["script", "noscript", "style", "textarea", "pre", "code", "option"],
        ignoredClasses: ["literal-dollar", "no-math"],
        throwOnError: false,
        strict: "ignore",
      });
    } catch (err) {
      console.warn(err);
    }
  }

  async function fetchJson(url) {
    const res = await fetch(url, { cache: "no-cache" });
    if (!res.ok) throw new Error(url + " → " + res.status);
    return res.json();
  }

  function loadProgress() {
    try {
      state.progress = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}") || {};
    } catch {
      state.progress = {};
    }
  }

  function saveProgress() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.progress));
    updateHeader();
  }

  function record(id) {
    return state.progress[id] || { status: "unanswered" };
  }

  function statusOf(id) {
    return record(id).status || "unanswered";
  }

  function setStatus(id, status, extra) {
    const prev = record(id);
    state.progress[id] = {
      ...prev,
      ...extra,
      status,
      updatedAt: new Date().toISOString(),
    };
    saveProgress();
  }

  function saveDraft(id, draft) {
    const prev = record(id);
    state.progress[id] = { ...prev, status: prev.status || "unanswered", draft };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.progress));
  }

  function questionMap() {
    const map = new Map();
    data.questions.forEach((q) => map.set(q.id, q));
    return map;
  }

  function topicName(topicId, fallback) {
    const text = data.texts.find((t) => t.id === topicId);
    if (text) return text.title;
    const topic = data.topics.find((t) => t.id === topicId);
    if (topic) return topic.name;
    return fallback || topicId;
  }

  function questionsBySubject(subject) {
    return data.questions.filter((q) => q.subject === subject);
  }

  function counts(list) {
    const c = { total: list.length, mastered: 0, review: 0, unanswered: 0 };
    list.forEach((q) => {
      const s = statusOf(q.id);
      if (s === "mastered") c.mastered += 1;
      else if (s === "review") c.review += 1;
      else c.unanswered += 1;
    });
    return c;
  }

  function visibleQuestions() {
    return data.questions.filter((q) => {
      if (q.subject !== state.subject) return false;
      if (state.topicId !== "all" && q.topicId !== state.topicId) return false;
      if (state.typeFilter !== "all" && q.type !== state.typeFilter) return false;
      if (state.masteryFilter !== "all" && statusOf(q.id) !== state.masteryFilter) return false;
      return true;
    });
  }

  function topicOptions() {
    if (state.subject === "chinese") {
      const opts = data.texts.map((t) => ({ id: t.id, name: t.title }));
      const known = new Set(opts.map((o) => o.id));
      questionsBySubject("chinese").forEach((q) => {
        if (!known.has(q.topicId)) {
          known.add(q.topicId);
          opts.push({ id: q.topicId, name: q.topicLabel || q.topicId });
        }
      });
      return opts;
    }
    const subjectTopics = data.topics.filter((t) => t.subject === state.subject);
    const opts = subjectTopics.map((t) => ({
      id: t.id,
      name: t.name,
      strand: t.strand || "",
      module: t.module || "",
    }));
    const known = new Set(opts.map((o) => o.id));
    questionsBySubject(state.subject).forEach((q) => {
      if (!known.has(q.topicId)) {
        known.add(q.topicId);
        opts.push({ id: q.topicId, name: q.topicLabel || q.topicId });
      }
    });
    return opts;
  }

  function updateHeader() {
    const c = counts(data.questions);
    const note = $("#header-stats");
    if (!note) return;
    const n = data.questions.length;
    if (isEn()) note.textContent = n + " questions · Mastered " + c.mastered + " · Review " + c.review;
    else if (state.subject === "overview") note.textContent = "共 " + n + " 題 · Mastered " + c.mastered + " · Review " + c.review;
    else note.textContent = "已載入 " + n + " 題 · 已掌握 " + c.mastered + " · 需重溫 " + c.review;
  }

  function applyChrome() {
    const en = isEn();
    const overview = state.subject === "overview";
    document.documentElement.lang = en ? "en" : "zh-Hant";
    const tabs = document.querySelector(".tablist");
    if (tabs) tabs.setAttribute("aria-label", en ? "Subjects" : "科目");
    const eyebrow = $("#header-eyebrow");
    const skip = document.querySelector(".skip");
    const pack = en ? COPY.en : COPY.zh;
    if (eyebrow) eyebrow.textContent = overview ? "香港中學文憑試 · HKDSE" : pack.eyebrow;
    if (skip) skip.textContent = overview ? "跳至主要內容 · Skip to content" : pack.skip;
    document.title = overview ? "DSE STUDY｜大綱 · Overview" : pack.title;
  }

  function persistUi() {
    const payload = {
      subject: state.subject,
      chineseView: state.chineseView,
      topicId: state.topicId,
      typeFilter: state.typeFilter,
      masteryFilter: state.masteryFilter,
      activeTextId: state.activeTextId,
      activeQuestionId: state.activeQuestionId,
    };
    localStorage.setItem(UI_KEY, JSON.stringify(payload));
    const hash =
      state.subject === "overview"
        ? "overview"
        : state.activeQuestionId
          ? "q/" + state.activeQuestionId
          : state.subject === "chinese" && state.chineseView === "reader" && state.activeTextId
            ? "text/" + state.activeTextId
            : state.subject;
    if (location.hash !== "#" + hash) history.replaceState(null, "", "#" + hash);
  }

  function applyHash() {
    const raw = (location.hash || "").replace(/^#/, "");
    if (!raw) return;
    if (raw === "overview") {
      state.subject = "overview";
      return;
    }
    if (raw.startsWith("q/")) {
      const q = questionMap().get(raw.slice(2));
      if (!q) return;
      state.subject = q.subject;
      state.topicId = "all";
      state.activeQuestionId = q.id;
      if (q.subject === "chinese") state.chineseView = "practice";
      return;
    }
    if (raw.startsWith("text/")) {
      state.subject = "chinese";
      state.chineseView = "reader";
      state.activeTextId = raw.slice(5);
      return;
    }
    if (SUBJECTS.some((s) => s.id === raw)) state.subject = raw;
  }

  function renderTabs() {
    document.querySelectorAll(".tab").forEach((tab) => {
      const on = tab.dataset.subject === state.subject;
      tab.setAttribute("aria-selected", on ? "true" : "false");
      tab.tabIndex = on ? 0 : -1;
    });
  }

  function renderFilters() {
    const bar = $("#filters");
    const practice = state.subject !== "overview" && !(state.subject === "chinese" && state.chineseView === "reader");
    const reader = state.subject === "chinese" && state.chineseView === "reader";
    bar.hidden = state.subject === "overview";
    const toggle = $("#view-toggle");
    toggle.hidden = state.subject !== "chinese";
    toggle.querySelectorAll("button").forEach((btn) => {
      btn.setAttribute("aria-pressed", btn.dataset.view === state.chineseView ? "true" : "false");
    });

    const topicLabel = $("#topic-label");
    topicLabel.textContent = state.subject === "chinese" ? L().textTopic : L().topic;
    $("#type-label").textContent = L().typeLabel;
    $("#mastery-label").textContent = L().masteryLabel;
    const select = $("#topic-filter");
    const opts = topicOptions();
    const sig = state.subject + "|" + opts.map((o) => o.id + ":" + o.name).join(",");
    if (select.dataset.sig !== sig) {
      const allOpt = '<option value="all">' + esc(L().all) + "</option>";
      let rest = "";
      if (state.subject === "math" || state.subject === "ict" || state.subject === "bafs") {
        const usesElective = opts.some((o) => o.module === "elective");
        const order = [];
        const groups = new Map();
        opts.forEach((o) => {
          const strand = o.strand || "Topics";
          const key = usesElective
            ? (o.module === "elective" ? "Elective · " : "Compulsory · ") + strand
            : strand;
          if (!groups.has(key)) {
            groups.set(key, []);
            order.push(key);
          }
          groups.get(key).push(o);
        });
        rest = order
          .map((key) => {
            const items = groups
              .get(key)
              .map((o) => '<option value="' + esc(o.id) + '">' + esc(o.name) + "</option>")
              .join("");
            return '<optgroup label="' + esc(key) + '">' + items + "</optgroup>";
          })
          .join("");
      } else {
        rest = opts.map((o) => '<option value="' + esc(o.id) + '">' + esc(o.name) + "</option>").join("");
      }
      select.innerHTML = allOpt + rest;
      select.dataset.sig = sig;
    }
    if (![...select.options].some((o) => o.value === state.topicId)) state.topicId = "all";
    select.value = state.topicId;

    const typeRow = $("#type-row");
    const masteryRow = $("#mastery-row");
    typeRow.hidden = !practice;
    masteryRow.hidden = !practice;
    select.parentElement.hidden = state.subject === "overview";

    if (practice) {
      const present = new Set(questionsBySubject(state.subject).map((q) => q.type));
      const types = ["all", ...["translation", "mc", "short", "long"].filter((t) => present.has(t))];
      if (!types.includes(state.typeFilter)) state.typeFilter = "all";
      $("#type-filter").innerHTML = types
        .map((t) => {
          const label = t === "all" ? L().all : L().types[t];
          return (
            '<button type="button" data-type="' +
            t +
            '" aria-pressed="' +
            (state.typeFilter === t ? "true" : "false") +
            '">' +
            label +
            "</button>"
          );
        })
        .join("");
      const masters = ["all", "unanswered", "review", "mastered"];
      $("#mastery-filter").innerHTML = masters
        .map((m) => {
          const label = m === "all" ? L().all : L().status[m];
          return (
            '<button type="button" data-mastery="' +
            m +
            '" aria-pressed="' +
            (state.masteryFilter === m ? "true" : "false") +
            '">' +
            label +
            "</button>"
          );
        })
        .join("");
    }
    if (reader) select.parentElement.hidden = false;
  }

  function pill(cls, text) {
    return '<span class="pill ' + cls + '">' + esc(text) + "</span>";
  }

  function stackbar(c, lang) {
    const en = lang === "en";
    if (!c.total) {
      return '<div class="stackbar" role="img" aria-label="' + (en ? "No questions yet" : "尚未有題目") + '"></div>';
    }
    const m = (c.mastered / c.total) * 100;
    const r = (c.review / c.total) * 100;
    const label = en
      ? "Mastered " + c.mastered + ", review " + c.review + ", not started " + c.unanswered + ", " + c.total + " questions"
      : "已掌握 " + c.mastered + "，需重溫 " + c.review + "，未做 " + c.unanswered + "，共 " + c.total + " 題";
    return (
      '<div class="stackbar" role="img" aria-label="' +
      esc(label) +
      '"><i class="m" style="width:' +
      m +
      '%"></i><i class="r" style="width:' +
      r +
      '%"></i></div>'
    );
  }

  function formulaBlock(item) {
    if (typeof item === "string") return '<div class="formula">$$' + esc(item) + "$$</div>";
    const latex = item.latex || item.tex || "";
    const label = item.label || item.name || "";
    return (
      '<div class="formula">' +
      (label ? '<span class="formula-label">' + esc(label) + "</span>" : "") +
      "$$" +
      esc(latex) +
      "$$</div>"
    );
  }

  function renderReaderLanding() {
    const texts = data.texts.filter((t) => state.topicId === "all" || t.id === state.topicId);
    if (!texts.length) {
      return '<div class="empty"><p>沒有符合的篇目。</p></div>';
    }
    return (
      '<div class="card-grid">' +
      texts
        .map((t, i) => {
          const n = data.questions.filter((q) => q.topicId === t.id).length;
          const c = counts(data.questions.filter((q) => q.topicId === t.id));
          return (
            '<button type="button" class="text-card" data-action="open-text" data-id="' +
            esc(t.id) +
            '"><span class="dynasty">篇 ' +
            (i + 1) +
            " · " +
            esc(t.dynasty) +
            " · " +
            esc(t.author) +
            "</span><h2>" +
            esc(t.title) +
            "</h2><p class=\"meta-line\">" +
            esc(t.sourceWork || "") +
            "</p><p>" +
            esc(t.theme) +
            '</p><div class="tags">' +
            (t.techniques || []).slice(0, 3).map((x) => '<span class="tag">' + esc(x) + "</span>").join("") +
            pill("unanswered", n + " 題練習") +
            (c.mastered ? pill("mastered", "已掌握 " + c.mastered) : "") +
            "</div></button>"
          );
        })
        .join("") +
      "</div>"
    );
  }

  function renderAnnotations(list) {
    if (!list || !list.length) return "";
    return (
      "<ul class=\"anno-list\">" +
      list
        .map((a) => "<li><strong>" + esc(a.term) + "</strong>" + esc(a.gloss) + "</li>")
        .join("") +
      "</ul>"
    );
  }

  function renderText(text) {
    const related = data.questions.filter((q) => q.topicId === text.id);
    const sections = (text.sections || [])
      .map((sec) => {
        const passages = (sec.passages || [])
          .map(
            (p) =>
              '<article class="passage">' +
              (p.citation ? '<p class="citation">' + esc(p.citation) + "</p>" : "") +
              '<p class="original">' +
              rich(p.original) +
              "</p>" +
              '<p class="translation"><strong>語譯　</strong>' +
              rich(p.translation) +
              "</p>" +
              renderAnnotations(p.annotations) +
              "</article>"
          )
          .join("");
        return (
          '<section class="panel"><div class="section-head"><h3>' +
          esc(sec.heading) +
          "</h3>" +
          (sec.meta ? '<p class="meta-line">' + esc(sec.meta) + "</p>" : "") +
          (sec.theme ? '<p class="section-note">' + esc(sec.theme) + "</p>" : "") +
          (sec.techniques && sec.techniques.length
            ? '<p class="tags">' + sec.techniques.map((x) => '<span class="tag">' + esc(x) + "</span>").join("") + "</p>"
            : "") +
          "</div>" +
          passages +
          "</section>"
        );
      })
      .join("");
    const links = related
      .map(
        (q) =>
          '<button type="button" class="btn" data-action="open-question" data-id="' +
          esc(q.id) +
          '">' +
          esc(L().types[q.type] || q.type) +
          " · " +
          esc((q.stem || "").replace(/\s+/g, " ").slice(0, 28)) +
          "</button>"
      )
      .join("");
    return (
      '<article class="article"><button type="button" class="back" data-action="close-text">← 返回十二篇</button>' +
      '<header class="panel"><p class="meta-line">' +
      esc(text.dynasty) +
      " · " +
      esc(text.author) +
      " · " +
      esc(text.sourceWork || "") +
      "</p><h2>" +
      esc(text.title) +
      "</h2><p class=\"summary\">" +
      esc(text.summary) +
      "</p><p class=\"tags\">" +
      (text.techniques || []).map((x) => '<span class="tag">' + esc(x) + "</span>").join("") +
      '</p><p class="meta-line">' +
      esc(text.excerptNote || "") +
      "</p>" +
      '<div class="actions"><button type="button" class="btn primary" data-action="practice-text" data-id="' +
      esc(text.id) +
      '">練習此篇（' +
      related.length +
      " 題）</button></div></header>" +
      sections +
      (links
        ? '<section class="panel"><h3>此篇練習</h3><div class="actions">' + links + "</div></section>"
        : "") +
      "</article>"
    );
  }

  function renderQuestion(q) {
    const st = statusOf(q.id);
    const rec = record(q.id);
    const head =
      '<div class="row">' +
      pill(q.type, L().types[q.type] || q.type) +
      (q.difficulty ? pill(q.difficulty, L().diff[q.difficulty] || q.difficulty) : "") +
      pill(st, L().status[st]) +
      (q.batch ? pill("batch", L().extra) : "") +
      '<span class="muted">' +
      esc(q.topicLabel || topicName(q.topicId)) +
      (q.source ? " · " + esc(q.source) : "") +
      "</span></div>";
    let body = "";
    if (q.type === "mc") body = renderMc(q, rec);
    else if (q.type === "short") body = renderShort(q);
    else if (q.type === "long") body = renderLong(q);
    else if (q.type === "translation") body = renderTranslation(q, rec);
    else body = "<p>" + esc(L().unknownType) + "</p>";
    const manual =
      q.type === "mc"
        ? ""
        : '<div class="actions" aria-label="' +
          esc(L().selfMark) +
          '">' +
          '<button type="button" class="btn good" data-action="mark" data-status="mastered" data-id="' +
          esc(q.id) +
          '">' +
          esc(L().markMastered) +
          '</button>' +
          '<button type="button" class="btn warn" data-action="mark" data-status="review" data-id="' +
          esc(q.id) +
          '">' +
          esc(L().markReview) +
          '</button>' +
          '<button type="button" class="btn ghost" data-action="mark" data-status="unanswered" data-id="' +
          esc(q.id) +
          '">' +
          esc(L().clearRecord) +
          "</button></div>";
    return (
      '<article class="q-detail panel" data-qid="' +
      esc(q.id) +
      '">' +
      '<button type="button" class="back mobile-back" data-action="close-question">' +
      esc(L().backList) +
      "</button>" +
      head +
      '<div class="stem">' +
      rich(q.stem || "") +
      "</div>" +
      body +
      manual +
      "</article>"
    );
  }

  function renderMc(q, rec) {
    const locked = Boolean(rec.choice);
    const options = q.options || {};
    const keys = ["A", "B", "C", "D"].filter((k) => options[k] != null);
    const buttons = keys
      .map((k) => {
        let cls = "option";
        if (locked && k === q.correct) cls += " correct";
        if (locked && k === rec.choice && k !== q.correct) cls += " wrong";
        return (
          '<button type="button" class="' +
          cls +
          '" data-action="choose" data-id="' +
          esc(q.id) +
          '" data-key="' +
          k +
          '"' +
          (locked ? " disabled" : "") +
          '><span class="key">' +
          k +
          '</span><span>' +
          rich(options[k]) +
          "</span></button>"
        );
      })
      .join("");
    let result = "";
    if (locked) {
      const ok = rec.choice === q.correct;
      const steps = (q.solutionSteps || []).map((s) => "<li>" + rich(s) + "</li>").join("");
      result =
        '<div class="result ' +
        (ok ? "ok" : "bad") +
        '" role="status">' +
        (ok ? esc(L().correct) : esc(L().wrong) + esc(q.correct) + esc(L().wrongEnd)) +
        (q.explanation ? "<p>" + rich(q.explanation) + "</p>" : "") +
        (steps ? "<ol class=\"steps\">" + steps + "</ol>" : "") +
        '<div class="actions"><button type="button" class="btn" data-action="retry" data-id="' +
        esc(q.id) +
        '">' +
        esc(L().tryAgain) +
        "</button></div></div>";
    }
    return '<div class="options" role="group" aria-label="' + esc(L().options) + '">' + buttons + "</div>" + result;
  }

  function renderShort(q) {
    const shown = state.reveal[q.id] || 0;
    const steps = q.solutionSteps || [];
    const visible = steps.slice(0, shown);
    const done = shown >= steps.length && shown > 0;
    return (
      '<div class="actions"><button type="button" class="btn primary" data-action="reveal-step" data-id="' +
      esc(q.id) +
      '"' +
      (shown >= steps.length ? " disabled" : "") +
      ">" +
      (shown >= steps.length
        ? esc(L().stepsDone)
        : esc(isEn() ? "Show the next step" : "顯示下一步") + " (" + (shown + 1) + "/" + steps.length + ")") +
      "</button></div>" +
      (visible.length ? "<ol class=\"steps\">" + visible.map((s) => "<li>" + rich(s) + "</li>").join("") + "</ol>" : "") +
      (done && q.finalAnswer
        ? '<div class="result ok"><strong>' + esc(L().refAnswer) + "</strong><p>" + rich(q.finalAnswer) + "</p>" +
          (q.explanation ? "<p>" + rich(q.explanation) + "</p>" : "") +
          "</div>"
        : "")
    );
  }

  function renderLong(q) {
    const parts = q.parts || [];
    const total = parts.reduce((sum, p) => sum + (Number(p.marks) || 0), 0);
    return (
      (total ? '<p class="marks">' + (isEn() ? esc(marksText(total)) + " in total" : "全題 " + total + " 分") + "</p>" : "") +
      parts
        .map((p, idx) => {
          const key = q.id + "::" + idx;
          const open = state.reveal[key];
          const steps = (p.solutionSteps || []).map((s) => "<li>" + rich(s) + "</li>").join("");
          const points = (p.markingPoints || []).map((s) => "<li>" + rich(s) + "</li>").join("");
          return (
            '<section class="part"><h3>(' +
            esc(p.label || String.fromCharCode(97 + idx)) +
            ") <span class=\"marks\">" +
            esc(isEn() ? marksText(p.marks ?? "") : (p.marks ?? "") + " 分") +
            "</span></h3><div class=\"part-stem\">" +
            rich(p.stem || "") +
            "</div>" +
            '<button type="button" class="btn" data-action="reveal-part" data-key="' +
            esc(key) +
            '">' +
            esc(open ? L().hideScheme : L().showScheme) +
            "</button>" +
            (open
              ? '<div class="result">' +
                (steps ? "<ol class=\"steps\">" + steps + "</ol>" : "") +
                (p.answer ? "<p><strong>" + esc(L().refAnswer) + "</strong> " + rich(p.answer) + "</p>" : "") +
                (points ? "<p><strong>" + esc(L().markingPoints) + "</strong></p><ul class=\"points\">" + points + "</ul>" : "") +
                "</div>"
              : "") +
            "</section>"
          );
        })
        .join("")
    );
  }

  function norm(s) {
    return String(s || "").replace(/\s+/g, "").replace(/[，。、；：「」『』（）(),.！？!?]/g, "");
  }

  function renderTranslation(q, rec) {
    const draft = rec.draft || "";
    const compared = state.reveal[q.id] === "compare";
    let scoreHtml = "";
    if (compared) {
      const answerNorm = norm(draft);
      const items = (q.scoringPoints || [])
        .map((pt) => {
          const point = typeof pt === "string" ? pt : pt.point;
          const keywords = typeof pt === "string" ? [] : pt.keywords || [];
          let hit = false;
          if (keywords.length) hit = keywords.some((k) => k && answerNorm.includes(norm(k)));
          return (
            "<li>" +
            pill(hit ? "mastered" : "review", hit ? "見到相關用語，請再對照" : "請對照") +
            " " +
            esc(point) +
            "</li>"
          );
        })
        .join("");
      scoreHtml =
        '<div class="compare"><div><h4>你的語譯</h4><p>' +
        (draft ? rich(draft) : "（尚未輸入）") +
        '</p></div><div><h4>標準白話語譯</h4><p>' +
        rich(q.standardTranslation || "") +
        "</p></div></div>" +
        '<div class="result"><p>關鍵詞提示只供自評參考，不能當作批改結果，也不是正式分數。即使見到相關用語，仍可能未譯出原意；請對照標準語譯和得分點後，自行標記掌握程度。</p><ul class="points">' +
        items +
        "</ul></div>";
    }
    return (
      '<div class="source-block">' +
      rich(q.sourceText || "") +
      '</div><label class="filter-field">你的語譯<textarea class="answer" data-draft="' +
      esc(q.id) +
      '" aria-label="你的語譯">' +
      esc(draft) +
      "</textarea></label>" +
      '<div class="actions"><button type="button" class="btn primary" data-action="compare" data-id="' +
      esc(q.id) +
      '">對照標準語譯與得分點</button></div>' +
      scoreHtml
    );
  }

  function topicMeta(topic) {
    if ((topic.subject === "ict" || topic.subject === "bafs") && (topic.module === "compulsory" || topic.module === "elective")) {
      const part = topic.module === "elective" ? "Elective" : "Compulsory";
      return topic.strand ? part + " · " + topic.strand : part;
    }
    return topic.strand || "";
  }

  function renderPractice() {
    const list = visibleQuestions();
    const topic = data.topics.find((t) => t.id === state.topicId && t.subject === state.subject);
    const syllabus = topic
      ? '<section class="panel syllabus-card"><h2>' +
        esc(topic.name) +
        "</h2><p class=\"meta-line\">" +
        esc(topicMeta(topic)) +
        "</p>" +
        (topic.learningObjectives && topic.learningObjectives.length
          ? "<ul class=\"objectives\">" +
            topic.learningObjectives.map((x) => "<li>" + esc(x) + "</li>").join("") +
            "</ul>"
          : "") +
        (topic.keyFormulas || []).map(formulaBlock).join("") +
        (topic.notes ? "<p>" + esc(topic.notes) + "</p>" : "") +
        (!list.length ? "<p class=\"muted\">" + esc(L().emptyTopic) + "</p>" : "") +
        "</section>"
      : "";
    const items = list.length
      ? list
          .map((q) => {
            const preview = String(q.stem || q.sourceText || "").replace(/\s+/g, " ");
            return (
              '<button type="button" class="q-item" data-action="open-question" data-id="' +
              esc(q.id) +
              '" aria-current="' +
              (q.id === state.activeQuestionId ? "true" : "false") +
              '"><span class="row">' +
              pill(q.type, L().types[q.type] || q.type) +
              pill(statusOf(q.id), L().status[statusOf(q.id)]) +
              "</span><span class=\"stem-preview\">" +
              rich(preview) +
              "</span></button>"
            );
          })
          .join("")
      : '<div class="empty"><p>' + esc(L().emptyFilter) + "</p></div>";
    const active = list.find((q) => q.id === state.activeQuestionId) || questionMap().get(state.activeQuestionId);
    const inList = active && list.some((q) => q.id === active.id);
    const detail = inList
      ? renderQuestion(active)
      : '<div class="q-detail panel empty"><p>' + esc(L().pickQuestion) + "</p></div>";
    const opened = inList ? " has-open" : "";
    return (
      syllabus +
      '<div class="practice-layout' +
      opened +
      '"><div class="q-list" role="list">' +
      items +
      "</div>" +
      detail +
      "</div>"
    );
  }

  function syllabusHtml(subject) {
    const topics = data.topics.filter((t) => t.subject === subject);
    const usesElective = topics.some((t) => t.module === "elective");
    const groups = [];
    topics.forEach((t) => {
      const part = usesElective ? (t.module === "elective" ? "Elective Part" : "Compulsory Part") : "";
      const strand = t.strand || "";
      const last = groups[groups.length - 1];
      if (!last || last.part !== part || last.strand !== strand) groups.push({ part, strand, topics: [t] });
      else last.topics.push(t);
    });
    if (!usesElective) {
      return groups
        .map((g) => "<h3>" + esc(g.strand) + "</h3>" + g.topics.map((t) => topicBlock(t, "en")).join(""))
        .join("");
    }
    let html = "";
    let shown = "";
    groups.forEach((g) => {
      if (g.part !== shown) {
        html += '<h3 class="syllabus-part">' + esc(g.part) + "</h3>";
        shown = g.part;
      }
      html += '<h4 class="syllabus-strand">' + esc(g.strand) + "</h4>";
      html += g.topics.map((t) => topicBlock(t, "en")).join("");
    });
    return html;
  }

  function topicBlock(t, lang) {
    const en = lang === "en";
    const list = data.questions.filter((q) => q.topicId === t.id);
    const c = counts(list);
    const countLabel = en ? c.total + (c.total === 1 ? " question" : " questions") : c.total + " 題";
    return (
      "<details class=\"topic-block\"><summary><h3>" +
      esc(t.name) +
      "</h3><span class=\"module\">" +
      esc(countLabel) +
      "</span></summary>" +
      stackbar(c, lang) +
      (t.learningObjectives && t.learningObjectives.length
        ? "<ul class=\"objectives\">" + t.learningObjectives.map((x) => "<li>" + esc(x) + "</li>").join("") + "</ul>"
        : "") +
      (t.keyFormulas || []).map(formulaBlock).join("") +
      (t.notes ? "<p>" + esc(t.notes) + "</p>" : "") +
      '<div class="actions"><button type="button" class="btn" data-action="goto-topic" data-subject="' +
      esc(t.subject) +
      '" data-id="' +
      esc(t.id) +
      '">' +
      (en ? "Practise" : "前往練習") +
      "</button></div></details>"
    );
  }

  function renderOverview() {
    const subjects = [
      { id: "chinese", label: "中國語文", lang: "zh" },
      { id: "math", label: "Mathematics", lang: "en" },
      { id: "ict", label: "Information and Communication Technology", lang: "en" },
      { id: "bafs", label: "BAFS Management", lang: "en" },
    ];
    const cards = subjects
      .map((s) => {
        const c = counts(questionsBySubject(s.id));
        const line =
          s.lang === "en"
            ? "Mastered " + c.mastered + " · Review " + c.review + " · Not started " + c.unanswered
            : "已掌握 " + c.mastered + " · 需重溫 " + c.review + " · 未做 " + c.unanswered;
        return (
          '<article class="stat panel"><span>' +
          esc(s.label) +
          "</span><strong>" +
          c.mastered +
          "/" +
          c.total +
          "</strong>" +
          stackbar(c, s.lang) +
          '<p class="muted">' +
          line +
          "</p></article>"
        );
      })
      .join("");
    const legend =
      '<p class="legend"><span><b class="m"></b>已掌握 Mastered</span><span><b class="r"></b>需重溫 Review</span><span><b class="u"></b>未做 Not started</span></p>';
    const chineseTopics = data.texts
      .map((t) => {
        const list = data.questions.filter((q) => q.topicId === t.id);
        const c = counts(list);
        return (
          '<div class="topic-block"><button type="button" class="btn ghost" data-action="open-text" data-id="' +
          esc(t.id) +
          '">' +
          esc(t.title) +
          "</button>" +
          stackbar(c, "zh") +
          '<p class="muted">' +
          c.mastered +
          "/" +
          c.total +
          " 題 · " +
          esc(t.author) +
          "</p></div>"
        );
      })
      .join("");
    const mathSyllabus = syllabusHtml("math");
    const ictSyllabus = syllabusHtml("ict");
    const bafsSyllabus = syllabusHtml("bafs");
    return (
      "<section><h2>進度 Progress</h2>" +
      legend +
      '<div class="overview-grid">' +
      cards +
      "</div>" +
      '<div class="actions"><button type="button" class="btn ghost" data-action="reset-progress">清除本機全部進度 · Clear progress on this device</button></div></section>' +
      '<section><h2>中國語文 · 十二篇</h2>' +
      chineseTopics +
      "</section>" +
      "<section><h2>Mathematics · Compulsory Part</h2>" +
      mathSyllabus +
      "</section>" +
      "<section><h2>Information and Communication Technology</h2>" +
      ictSyllabus +
      "</section>" +
      "<section><h2>BAFS · Business Management</h2>" +
      '<p class="muted">Business Management strand: the compulsory part and the Business Management module. The Accounting module is a separate strand and is not included.</p>' +
      bafsSyllabus +
      "</section>"
    );
  }

  function renderMain(keepScroll) {
    const root = main();
    const y = keepScroll ? window.scrollY : 0;
    let html = "";
    if (state.subject === "overview") html = renderOverview();
    else if (state.subject === "chinese" && state.chineseView === "reader") {
      const text = data.texts.find((t) => t.id === state.activeTextId);
      html = text ? renderText(text) : renderReaderLanding();
    } else html = renderPractice();
    root.innerHTML = html;
    typeset(root);
    window.scrollTo(0, y);
    persistUi();
  }

  function render(opts) {
    renderTabs();
    renderFilters();
    applyChrome();
    renderMain(Boolean(opts && opts.keepScroll));
    updateHeader();
  }

  function onTab(subject, focusMain) {
    state.subject = subject;
    state.activeQuestionId = null;
    if (subject !== "chinese") state.chineseView = "practice";
    render();
    if (focusMain) main().focus();
  }

  function bind() {
    const tabs = [...document.querySelectorAll(".tab")];
    $(".tablist").addEventListener("click", (e) => {
      const tab = e.target.closest(".tab");
      if (!tab) return;
      onTab(tab.dataset.subject, true);
    });
    $(".tablist").addEventListener("keydown", (e) => {
      const i = tabs.indexOf(document.activeElement);
      if (i < 0) return;
      if (e.key !== "ArrowRight" && e.key !== "ArrowLeft" && e.key !== "Home" && e.key !== "End") return;
      e.preventDefault();
      let n = i;
      if (e.key === "ArrowRight") n = (i + 1) % tabs.length;
      if (e.key === "ArrowLeft") n = (i - 1 + tabs.length) % tabs.length;
      if (e.key === "Home") n = 0;
      if (e.key === "End") n = tabs.length - 1;
      onTab(tabs[n].dataset.subject, false);
      tabs[n].focus();
    });

    $("#view-toggle").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-view]");
      if (!btn) return;
      state.chineseView = btn.dataset.view;
      state.activeQuestionId = null;
      render();
    });
    $("#topic-filter").addEventListener("change", (e) => {
      state.topicId = e.target.value;
      if (state.subject === "chinese" && state.chineseView === "reader" && state.topicId !== "all") {
        state.activeTextId = state.topicId;
      }
      state.activeQuestionId = null;
      render();
    });
    $("#type-filter").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-type]");
      if (!btn) return;
      state.typeFilter = btn.dataset.type;
      state.activeQuestionId = null;
      render();
    });
    $("#mastery-filter").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-mastery]");
      if (!btn) return;
      state.masteryFilter = btn.dataset.mastery;
      state.activeQuestionId = null;
      render();
    });

    main().addEventListener("click", (e) => {
      const el = e.target.closest("[data-action]");
      if (!el) return;
      const action = el.dataset.action;
      const id = el.dataset.id;
      if (action === "open-text") {
        state.subject = "chinese";
        state.chineseView = "reader";
        state.activeTextId = id;
        state.topicId = "all";
        render();
        main().focus();
      } else if (action === "close-text") {
        state.activeTextId = null;
        state.topicId = "all";
        render();
      } else if (action === "practice-text") {
        state.subject = "chinese";
        state.chineseView = "practice";
        state.topicId = id;
        state.activeQuestionId = null;
        render();
      } else if (action === "open-question") {
        const q = questionMap().get(id);
        if (!q) return;
        state.subject = q.subject;
        state.chineseView = "practice";
        state.activeQuestionId = id;
        render({ keepScroll: true });
        requestAnimationFrame(() => {
          const opened = document.querySelector(".q-detail");
          if (!opened) return;
          const rect = opened.getBoundingClientRect();
          const clearance = 64;
          if (rect.top < clearance || rect.top > window.innerHeight - 120) {
            window.scrollTo(0, Math.max(0, rect.top + window.scrollY - clearance));
          }
        });
      } else if (action === "close-question") {
        state.activeQuestionId = null;
        render();
      } else if (action === "choose") {
        const q = questionMap().get(id);
        if (!q || record(id).choice) return;
        const ok = el.dataset.key === q.correct;
        setStatus(id, ok ? "mastered" : "review", { choice: el.dataset.key, correct: ok });
        render({ keepScroll: true });
      } else if (action === "retry") {
        const prev = record(id);
        delete prev.choice;
        delete prev.correct;
        state.progress[id] = { ...prev, status: "unanswered" };
        saveProgress();
        render({ keepScroll: true });
      } else if (action === "reveal-step") {
        const q = questionMap().get(id);
        const steps = (q && q.solutionSteps) || [];
        state.reveal[id] = Math.min(steps.length, (state.reveal[id] || 0) + 1);
        render({ keepScroll: true });
      } else if (action === "reveal-part") {
        const key = el.dataset.key;
        state.reveal[key] = !state.reveal[key];
        render({ keepScroll: true });
      } else if (action === "compare") {
        state.reveal[id] = "compare";
        render({ keepScroll: true });
      } else if (action === "mark") {
        if (el.dataset.status === "unanswered") {
          const draft = record(id).draft;
          if (draft) state.progress[id] = { status: "unanswered", draft };
          else delete state.progress[id];
          saveProgress();
        } else setStatus(id, el.dataset.status);
        render({ keepScroll: true });
      } else if (action === "goto-topic") {
        state.subject = el.dataset.subject;
        state.chineseView = "practice";
        state.topicId = id;
        state.activeQuestionId = null;
        render();
      } else if (action === "reset-progress") {
        if (window.confirm("清除這部裝置上的全部做題進度？題目與語譯草稿會一併移除。\nClear all progress on this device, including translation drafts?")) {
          state.progress = {};
          saveProgress();
          render();
        }
      }
    });

    main().addEventListener("input", (e) => {
      const box = e.target.closest("[data-draft]");
      if (!box) return;
      saveDraft(box.dataset.draft, box.value);
    });

    document.addEventListener("keydown", (e) => {
      if (!state.activeQuestionId) return;
      const q = questionMap().get(state.activeQuestionId);
      if (!q || q.type !== "mc" || record(q.id).choice) return;
      if (e.target && (e.target.tagName === "TEXTAREA" || e.target.tagName === "INPUT" || e.target.tagName === "SELECT")) return;
      const key = e.key.toUpperCase();
      if (!["A", "B", "C", "D"].includes(key)) return;
      if (!q.options || q.options[key] == null) return;
      e.preventDefault();
      const ok = key === q.correct;
      setStatus(q.id, ok ? "mastered" : "review", { choice: key, correct: ok });
      render({ keepScroll: true });
    });
  }

  function normaliseQuestion(q, batchName) {
    const copy = { ...q };
    if (batchName) copy.batch = batchName;
    return copy;
  }

  async function loadAll() {
    const [chinese, math, ict, bafs] = await Promise.all([
      fetchJson("data/chinese_12_texts.json"),
      fetchJson("data/questions_math.json"),
      fetchJson("data/questions_ict.json"),
      fetchJson("data/questions_bafs.json"),
    ]);
    data.texts = chinese.texts || [];
    math.topics = (math.topics || []).map((t) => ({ ...t, subject: t.subject || "math" }));
    ict.topics = (ict.topics || []).map((t) => ({ ...t, subject: t.subject || "ict" }));
    bafs.topics = (bafs.topics || []).map((t) => ({ ...t, subject: t.subject || "bafs" }));
    data.topics = [...math.topics, ...ict.topics, ...bafs.topics];

    const merged = new Map();
    const take = (list, batchName) => {
      (list || []).forEach((q) => {
        if (!q || !q.id || merged.has(q.id)) return;
        merged.set(q.id, normaliseQuestion(q, batchName));
      });
    };
    take(chinese.questions);
    take(math.questions);
    take(ict.questions);
    take(bafs.questions);

    let manifest = { batches: [] };
    try {
      manifest = await fetchJson("data/batches/manifest.json");
    } catch (err) {
      data.batchErrors.push("manifest.json");
    }
    const files = Array.isArray(manifest.batches) ? manifest.batches : [];
    for (const file of files) {
      try {
        const batch = await fetchJson("data/batches/" + file);
        const before = merged.size;
        take(batch.questions, file);
        if (merged.size >= before) data.batchNotes.push(file);
      } catch (err) {
        console.warn("略過批次", file, err);
        data.batchErrors.push(file);
      }
    }
    data.questions = [...merged.values()];
  }

  function showFatal(message) {
    main().innerHTML =
      '<div class="error-box"><h2>題庫未能載入 The question bank could not be loaded</h2><p>' +
      esc(message) +
      "</p><p>請用本地 HTTP 伺服器開啟本站，例如 <code>python3 -m http.server</code>。不要直接雙擊 index.html。</p></div>";
  }

  async function init() {
    loadProgress();
    try {
      const saved = JSON.parse(localStorage.getItem(UI_KEY) || "null");
      if (saved && typeof saved === "object") Object.assign(state, saved, { progress: state.progress, reveal: {} });
    } catch {
      /* ignore broken UI state */
    }
    bind();
    try {
      await loadAll();
    } catch (err) {
      showFatal(err && err.message ? err.message : "未知錯誤");
      return;
    }
    applyHash();
    if (typeof renderMathInElement !== "function") {
      const note = document.createElement("p");
      note.className = "muted";
      note.textContent = isEn()
        ? "KaTeX could not be loaded from the CDN. Formulae are shown as LaTeX source. Check your connection."
        : "KaTeX 未能從 CDN 載入，數式會以 LaTeX 原文顯示。請檢查網絡。";
      document.body.insertBefore(note, main());
    }
    render();
  }

  document.addEventListener("DOMContentLoaded", init);
})();
