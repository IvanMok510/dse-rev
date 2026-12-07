/* 試硯 — vanilla loader. New questions arrive as JSON; this file does not list them. */
(function () {
  const STORAGE_KEY = "hkdse-revision-progress-v1";
  const UI_KEY = "hkdse-revision-ui-v1";

  const TYPE_LABEL = {
    translation: "語譯",
    mc: "選擇題",
    short: "短題目",
    long: "長題目",
  };
  const STATUS_LABEL = {
    unanswered: "未做",
    review: "需重溫",
    mastered: "已掌握",
  };
  const DIFF_LABEL = { easy: "易", medium: "中", hard: "難" };
  const SUBJECTS = [
    { id: "chinese", label: "中國語文" },
    { id: "math", label: "數學" },
    { id: "ict", label: "ICT" },
    { id: "overview", label: "課程大綱與進度總覽" },
  ];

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

  function rich(value) {
    return esc(value).replace(/\n/g, "<br>");
  }

  function typeset(el) {
    if (!el || typeof renderMathInElement !== "function") return;
    try {
      renderMathInElement(el, {
        delimiters: [
          { left: "$$", right: "$$", display: true },
          { left: "$", right: "$", display: false },
        ],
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
      name: t.module && t.module !== "compulsory" ? t.name + "（" + t.module.toUpperCase() + "）" : t.name,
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
    note.textContent =
      "已載入 " +
      data.questions.length +
      " 題 · 已掌握 " +
      c.mastered +
      " · 需重溫 " +
      c.review +
      (data.batchNotes.length ? " · 批次 " + data.batchNotes.length : "");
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
    topicLabel.textContent = state.subject === "chinese" ? "篇目" : "課題";
    const select = $("#topic-filter");
    const opts = topicOptions();
    const sig = state.subject + "|" + opts.map((o) => o.id).join(",");
    if (select.dataset.sig !== sig) {
      select.innerHTML =
        '<option value="all">全部</option>' +
        opts.map((o) => '<option value="' + esc(o.id) + '">' + esc(o.name) + "</option>").join("");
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
          const label = t === "all" ? "全部" : TYPE_LABEL[t];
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
          const label = m === "all" ? "全部" : STATUS_LABEL[m];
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

  function stackbar(c) {
    if (!c.total) return '<div class="stackbar" role="img" aria-label="尚未有題目"></div>';
    const m = (c.mastered / c.total) * 100;
    const r = (c.review / c.total) * 100;
    const label = "已掌握 " + c.mastered + "，需重溫 " + c.review + "，未做 " + c.unanswered + "，共 " + c.total + " 題";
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
          esc(TYPE_LABEL[q.type] || q.type) +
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
      pill(q.type, TYPE_LABEL[q.type] || q.type) +
      (q.difficulty ? pill(q.difficulty, DIFF_LABEL[q.difficulty] || q.difficulty) : "") +
      pill(st, STATUS_LABEL[st]) +
      (q.batch ? pill("batch", "批次") : "") +
      '<span class="muted">' +
      esc(q.topicLabel || topicName(q.topicId)) +
      (q.source ? " · " + esc(q.source) : "") +
      "</span></div>";
    let body = "";
    if (q.type === "mc") body = renderMc(q, rec);
    else if (q.type === "short") body = renderShort(q);
    else if (q.type === "long") body = renderLong(q);
    else if (q.type === "translation") body = renderTranslation(q, rec);
    else body = "<p>未能顯示此題型。</p>";
    const manual =
      q.type === "mc"
        ? ""
        : '<div class="actions" aria-label="自評">' +
          '<button type="button" class="btn good" data-action="mark" data-status="mastered" data-id="' +
          esc(q.id) +
          '">標為已掌握</button>' +
          '<button type="button" class="btn warn" data-action="mark" data-status="review" data-id="' +
          esc(q.id) +
          '">標為需重溫</button>' +
          '<button type="button" class="btn ghost" data-action="mark" data-status="unanswered" data-id="' +
          esc(q.id) +
          '">清除記錄</button></div>';
    return (
      '<article class="q-detail panel" data-qid="' +
      esc(q.id) +
      '">' +
      '<button type="button" class="back mobile-back" data-action="close-question">← 返回題目列表</button>' +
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
        (ok ? "答對了。" : "未選中正確答案。正確答案是 " + esc(q.correct) + "。") +
        (q.explanation ? "<p>" + rich(q.explanation) + "</p>" : "") +
        (steps ? "<ol class=\"steps\">" + steps + "</ol>" : "") +
        '<div class="actions"><button type="button" class="btn" data-action="retry" data-id="' +
        esc(q.id) +
        '">再答一次</button></div></div>';
    }
    return '<div class="options" role="group" aria-label="選項">' + buttons + "</div>" + result;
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
      (shown >= steps.length ? "步驟已全部顯示" : "顯示下一步（" + (shown + 1) + "/" + steps.length + "）") +
      "</button></div>" +
      (visible.length ? "<ol class=\"steps\">" + visible.map((s) => "<li>" + rich(s) + "</li>").join("") + "</ol>" : "") +
      (done && q.finalAnswer
        ? '<div class="result ok"><strong>參考答案</strong><p>' + rich(q.finalAnswer) + "</p>" +
          (q.explanation ? "<p>" + rich(q.explanation) + "</p>" : "") +
          "</div>"
        : "")
    );
  }

  function renderLong(q) {
    const parts = q.parts || [];
    const total = parts.reduce((sum, p) => sum + (Number(p.marks) || 0), 0);
    return (
      (total ? '<p class="marks">全題 ' + total + " 分</p>" : "") +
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
            esc(p.marks ?? "") +
            " 分</span></h3><div class=\"part-stem\">" +
            rich(p.stem || "") +
            "</div>" +
            '<button type="button" class="btn" data-action="reveal-part" data-key="' +
            esc(key) +
            '">' +
            (open ? "隱藏評分參考" : "顯示評分參考") +
            "</button>" +
            (open
              ? '<div class="result">' +
                (steps ? "<ol class=\"steps\">" + steps + "</ol>" : "") +
                (p.answer ? "<p><strong>參考答案　</strong>" + rich(p.answer) + "</p>" : "") +
                (points ? "<p><strong>評分要點</strong></p><ul class=\"points\">" + points + "</ul>" : "") +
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
            pill(hit ? "mastered" : "review", hit ? "答案似已涵蓋" : "請對照") +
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
        '<div class="result"><p>關鍵詞提示只幫助自評，不是正式分數。開放題請對照評分點後自行標記掌握程度。</p><ul class="points">' +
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

  function renderPractice() {
    const list = visibleQuestions();
    const topic = data.topics.find((t) => t.id === state.topicId && t.subject === state.subject);
    const syllabus = topic
      ? '<section class="panel syllabus-card"><h2>' +
        esc(topic.name) +
        "</h2><p class=\"meta-line\">" +
        esc(topic.strand || "") +
        (topic.module ? " · " + esc(topic.module === "compulsory" ? "必修" : topic.module.toUpperCase()) : "") +
        "</p>" +
        (topic.learningObjectives && topic.learningObjectives.length
          ? "<ul class=\"objectives\">" +
            topic.learningObjectives.map((x) => "<li>" + esc(x) + "</li>").join("") +
            "</ul>"
          : "") +
        (topic.keyFormulas || []).map(formulaBlock).join("") +
        (topic.notes ? "<p>" + esc(topic.notes) + "</p>" : "") +
        (!list.length ? "<p class=\"muted\">此課題尚未有題目，日後可經批次檔加入。</p>" : "") +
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
              pill(q.type, TYPE_LABEL[q.type] || q.type) +
              pill(statusOf(q.id), STATUS_LABEL[statusOf(q.id)]) +
              "</span><span class=\"stem-preview\">" +
              esc(preview) +
              "</span></button>"
            );
          })
          .join("")
      : '<div class="empty"><p>沒有符合篩選條件的題目。可改選「全部」，或到其他課題看看。</p></div>';
    const active = list.find((q) => q.id === state.activeQuestionId) || questionMap().get(state.activeQuestionId);
    const inList = active && list.some((q) => q.id === active.id);
    const detail = inList
      ? renderQuestion(active)
      : '<div class="q-detail panel empty"><p>從左方選擇一題。選擇題會即時批改；短題目逐步揭曉；長題目按分題顯示評分參考。語譯題請自行對照得分點。</p></div>';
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

  function renderOverview() {
    const subjects = [
      { id: "chinese", label: "中國語文" },
      { id: "math", label: "數學" },
      { id: "ict", label: "ICT" },
    ];
    const cards = subjects
      .map((s) => {
        const c = counts(questionsBySubject(s.id));
        return (
          '<article class="stat panel"><span>' +
          esc(s.label) +
          "</span><strong>" +
          c.mastered +
          "/" +
          c.total +
          "</strong>" +
          stackbar(c) +
          "<p class=\"muted\">已掌握 " +
          c.mastered +
          " · 需重溫 " +
          c.review +
          " · 未做 " +
          c.unanswered +
          "</p></article>"
        );
      })
      .join("");
    const legend =
      '<p class="legend"><span><b class="m"></b>已掌握</span><span><b class="r"></b>需重溫</span><span><b class="u"></b>未做</span></p>';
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
          stackbar(c) +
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
    const syllabus = data.topics
      .map((t) => {
        const list = data.questions.filter((q) => q.topicId === t.id);
        const c = counts(list);
        const moduleLabel = t.module === "compulsory" ? "必修" : (t.module || "").toUpperCase();
        return (
          "<details class=\"topic-block\"><summary><h3>" +
          esc(t.name) +
          "</h3><span class=\"module\">" +
          esc(t.subject === "math" ? "數學" : "ICT") +
          " · " +
          esc(moduleLabel) +
          " · " +
          c.total +
          " 題</span></summary>" +
          stackbar(c) +
          (t.learningObjectives && t.learningObjectives.length
            ? "<ul class=\"objectives\">" + t.learningObjectives.map((x) => "<li>" + esc(x) + "</li>").join("") + "</ul>"
            : "") +
          (t.keyFormulas || []).map(formulaBlock).join("") +
          (t.notes ? "<p>" + esc(t.notes) + "</p>" : "") +
          '<div class="actions"><button type="button" class="btn" data-action="goto-topic" data-subject="' +
          esc(t.subject) +
          '" data-id="' +
          esc(t.id) +
          '">前往練習</button></div></details>'
        );
      })
      .join("");
    const batchLine = data.batchNotes.length
      ? "<p class=\"muted\">已併入 " + data.batchNotes.length + " 個補充批次。新題會出現在所屬課題裏。</p>"
      : "<p class=\"muted\">目前沒有額外批次，或 manifest 為空。缺少的批次檔會被略過。</p>";
    const errors = data.batchErrors.length
      ? '<p class="muted">略過的批次：' + esc(data.batchErrors.join("、")) + "</p>"
      : "";
    return (
      "<section><h2>進度</h2>" +
      legend +
      '<div class="overview-grid">' +
      cards +
      "</div>" +
      batchLine +
      errors +
      '<div class="actions"><button type="button" class="btn ghost" data-action="reset-progress">清除本機全部進度</button></div></section>' +
      '<section><h2>中國語文 · 十二篇</h2>' +
      chineseTopics +
      "</section>" +
      "<section><h2>數學與 ICT 課程大綱</h2>" +
      syllabus +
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
        render();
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
        if (window.confirm("清除這部裝置上的全部做題進度？題目與語譯草稿會一併移除。")) {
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
    const [chinese, math, ict] = await Promise.all([
      fetchJson("data/chinese_12_texts.json"),
      fetchJson("data/questions_math.json"),
      fetchJson("data/questions_ict.json"),
    ]);
    data.texts = chinese.texts || [];
    data.topics = [...(math.topics || []), ...(ict.topics || [])].map((t, i, arr) => t);
    math.topics = (math.topics || []).map((t) => ({ ...t, subject: t.subject || "math" }));
    ict.topics = (ict.topics || []).map((t) => ({ ...t, subject: t.subject || "ict" }));
    data.topics = [...math.topics, ...ict.topics];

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
      '<div class="error-box"><h2>題庫未能載入</h2><p>' +
      esc(message) +
      "</p><p>請用本地 HTTP 伺服器開啟本站，例如 <code>python3 -m http.server</code>。不要直接雙擊 index.html，否則瀏覽器會阻擋讀取 JSON。</p></div>";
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
      note.textContent = "KaTeX 未能從 CDN 載入，數式會以 LaTeX 原文顯示。請檢查網絡。";
      document.body.insertBefore(note, main());
    }
    render();
  }

  document.addEventListener("DOMContentLoaded", init);
})();
