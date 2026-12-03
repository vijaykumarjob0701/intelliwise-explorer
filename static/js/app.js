import * as api from "./api.js";
import * as srs from "./srs.js";
import * as vis from "./visuals.js";
import { mountSim } from "./sim.js";
import { createHandbook } from "./handbook.js";

// ---------------------------------------------------------------- state

const S = {
  content: null,
  progress: null,
  notesById: {},
  vocabById: {},
  areaById: {},
  catByKey: {},
  detail: new Map(),
  practice: null,
  mock: null,
  cleanup: null,
};
const view = document.getElementById("view");
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const tzOffset = () => -new Date().getTimezoneOffset();
const localDay = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const store = {
  get: (k, d) => { try { const v = localStorage.getItem("prep." + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set: (k, v) => localStorage.setItem("prep." + k, JSON.stringify(v)),
};

// ---------------------------------------------------------------- theme

function applyTheme() {
  const pref = store.get("theme", "system");
  const dark = pref === "dark" || (pref === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
}
applyTheme();
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", applyTheme);

// ---------------------------------------------------------------- data

async function loadAll() {
  const [content, progress] = await Promise.all([api.get("/api/content"), api.get(`/api/progress?tz_offset=${tzOffset()}`)]);
  S.content = content;
  S.progress = progress;
  S.notesById = Object.fromEntries(content.notes.map((n) => [n.id, n]));
  S.vocabById = Object.fromEntries(content.vocab.map((v) => [v.id, v]));
  S.areaById = Object.fromEntries(content.areas.map((a) => [a.area, a]));
  S.catByKey = Object.fromEntries(content.categories.map((c) => [`${c.area}/${c.category}`, c]));
  S.detail.clear();
  applyPending();
}

async function refreshProgress() {
  S.progress = await api.get(`/api/progress?tz_offset=${tzOffset()}`);
  applyPending();
}

// Reviews still waiting in the offline queue are replayed on top of the server state.
function applyPending() {
  for (const r of api.pending()) {
    S.progress.cards[r.card_id] = srs.step(S.progress.cards[r.card_id], r.rating, new Date(r.reviewed_at));
  }
  updateSync();
}

const cardState = (id) => S.progress?.cards[id];
const settings = () => S.progress?.settings || {};

function rate(cardId, rating, mode = "practice", durationS = null) {
  S.progress.cards[cardId] = srs.step(cardState(cardId), rating);
  S.progress.reviewed_today = (S.progress.reviewed_today || 0) + 1;
  const today = localDay(new Date());
  S.progress.activity[today] = (S.progress.activity[today] || 0) + 1;
  S.progress.total_reviews = (S.progress.total_reviews || 0) + 1;
  api.queueReview({ card_id: cardId, rating, mode, duration_s: durationS });
  sync();
}

async function sync() {
  updateSync();
  if (!navigator.onLine) return;
  try {
    const res = await api.flush();
    Object.assign(S.progress.cards, res.cards || {});
    applyPending();
  } catch (e) {
    if (e instanceof api.AuthError) return showLogin();
  }
  updateSync();
}

function updateSync() {
  const el = $("#sync");
  if (!el) return;
  const n = api.pending().length;
  el.className = "sync" + (!navigator.onLine ? " offline" : n ? " pending" : "");
  el.textContent = !navigator.onLine ? `Offline${n ? ` · ${n} to sync` : ""}` : n ? `${n} to sync` : "";
}
addEventListener("online", sync);
addEventListener("offline", updateSync);
setInterval(() => api.pending().length && sync(), 30000);
document.addEventListener("visibilitychange", async () => {
  if (document.visibilityState !== "visible" || !S.progress) return;
  await sync();
  try { await refreshProgress(); } catch { /* offline */ }
  if (!S.practice && !S.mock && /^#\/?$/.test(location.hash || "#/")) route();
});

// ---------------------------------------------------------------- helpers

function toast(msg) {
  const el = $("#toast");
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => (el.hidden = true), 2200);
}

function titleOf(id) {
  if (id.startsWith("vocab:")) return S.vocabById[id]?.term || id;
  return S.notesById[id]?.title || id;
}

function linkOf(id) {
  return id.startsWith("vocab:") ? `#/vocab/${id.slice(6)}` : `#/note/${id}`;
}

function catTitle(area, cat) {
  return S.catByKey[`${area}/${cat}`]?.title || cat;
}

function areaTitle(area) {
  return S.areaById[area]?.title || area;
}

function notesIn(area, cat) {
  return S.content.notes
    .filter((n) => n.area === area && (!cat || n.category === cat))
    .sort((a, b) => catOrder(a) - catOrder(b) || a.order - b.order);
}

function catOrder(n) {
  return S.catByKey[`${n.area}/${n.category}`]?.order ?? 99;
}

function stats(ids) {
  const out = { total: ids.length, new: 0, learning: 0, reviewing: 0, strong: 0, due: 0, score: 0 };
  const now = Date.now();
  for (const id of ids) {
    const s = cardState(id);
    out[srs.mastery(s)] += 1;
    if (srs.isDue(s, now)) out.due += 1;
    out.score += srs.score(s);
  }
  out.readiness = ids.length ? Math.round((out.score / ids.length) * 100) : 0;
  return out;
}

function readinessColor(st) {
  if (st.total === st.new) return "var(--new)";
  if (st.readiness < 35) return "var(--learning)";
  if (st.readiness < 70) return "var(--reviewing)";
  return "var(--strong)";
}

function masteryBar(st) {
  const pct = (n) => (st.total ? (n / st.total) * 100 : 0);
  return `<div class="mbar" title="${st.strong} strong · ${st.reviewing} reviewing · ${st.learning} learning · ${st.new} new">
    <i class="strong" style="width:${pct(st.strong)}%"></i><i class="reviewing" style="width:${pct(st.reviewing)}%"></i><i class="learning" style="width:${pct(st.learning)}%"></i></div>`;
}

const difficultyPill = (d) => (d ? `<span class="pill ${esc(d)}">${esc(d)}</span>` : "");
// DSA notes carry pattern, time and space complexity, and the code language in their frontmatter.
const DSA_FACTS = [["pattern", "Pattern"], ["time_complexity", "Time"], ["space_complexity", "Space"], ["language", "Code"]];
const dsaFacts = (n) => DSA_FACTS.filter(([k]) => n[k]).map(([k, label]) => [label, k === "pattern" ? esc(String(n[k]).replace(/-/g, " ")) : `<code>${esc(n[k])}</code>`]);
const complexityPills = (n) => [["time_complexity", "⏲ time"], ["space_complexity", "▦ space"]].filter(([k]) => n[k]).map(([k, label]) => `<span class="pill complexity" title="${label}">${label} <code>${esc(n[k])}</code></span>`).join("");
const qnum = (n) => (n && n.order ? `<span class="qnum" title="Question ${n.order} in ${esc(areaTitle(n.area))}">Q${n.order}</span>` : "");
const draftPill = (n) => (n && n.status === "draft" ? `<span class="pill draft" title="Some sections are not written yet">draft</span>` : "");
const tagLink = (t) => `<a class="pill tag" href="#/tag/${encodeURIComponent(t)}">#${esc(t)}</a>`;

function questionRow(n, bookmarks = new Set(S.progress.bookmarks), showCat = false) {
  return `<a class="list-item" href="#/note/${n.id}">${dot(n.id)}${qnum(n)}<span class="title">${esc(n.title)}${showCat ? `<span class="small muted"> · ${esc(catTitle(n.area, n.category))}</span>` : ""}</span>
    <span class="meta">${bookmarks.has(n.id) ? "⭐" : ""}${visualPill(n)}${draftPill(n)}${difficultyPill(n.difficulty)}</span></a>`;
}

function sourceLine(source) {
  const list = (Array.isArray(source) ? source : [source]).filter(Boolean);
  if (!list.length) return "";
  const one = (x) => (/^https?:\/\//.test(x)
    ? `<a href="${esc(x)}" target="_blank" rel="noopener noreferrer">${esc(x.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, ""))}</a>`
    : esc(x));
  return `Source: ${list.map(one).join(", ")}`;
}

function tagCounts(notes) {
  const counts = new Map();
  for (const n of notes) for (const t of n.tags || []) counts.set(t, (counts.get(t) || 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

// ---------------------------------------------------------------- learning paths and read marks

const isRead = (id) => (S.progress?.read || []).includes(id);
const questionAreas = () => S.content.areas.filter((a) => a.layout === "questions").sort((a, b) => a.order - b.order);
const catNum = (c) => String(c?.order ?? 0).padStart(2, "0");
const catsOf = (area) => S.content.categories.filter((c) => c.area === area).sort((a, b) => a.order - b.order);
const pathNotes = (area) => notesIn(area); // topics in order, then questions in order

function nextUnreadAfter(n) {
  const list = pathNotes(n.area);
  const i = list.findIndex((x) => x.id === n.id);
  return list.slice(i + 1).find((x) => !isRead(x.id)) || list.find((x) => !isRead(x.id)) || null;
}

function firstLine(text, max = 120) {
  const t = String(text || "").split(/(?<=[.?!])\s/)[0];
  return t.length > max ? t.slice(0, max - 1).trimEnd() + "…" : t;
}

async function setRead(id, on) {
  const set = new Set(S.progress.read || []);
  if (on) set.add(id); else set.delete(id);
  S.progress.read = [...set];
  refreshSidebar();
  try {
    const res = await api.put(`/api/read/${encodeURIComponent(id)}`, { on });
    S.progress.read = res.read;
  } catch (e) {
    if (e instanceof api.AuthError) return showLogin();
    toast("Read mark not saved. Check the connection.");
  }
}

const dot = (id) => `<span class="dot ${srs.mastery(cardState(id))}" title="${srs.mastery(cardState(id))}"></span>`;

function dueText(s) {
  if (!s || !s.review_count) return "Not practised yet";
  const ms = Date.parse(s.due) - Date.now();
  if (ms <= 0) return "Due now";
  const days = ms / 86400000;
  if (days < 1) return `Due in ${Math.max(1, Math.round(ms / 3600000))} h`;
  return `Due in ${Math.round(days)} day${Math.round(days) === 1 ? "" : "s"}`;
}

async function noteDetail(id) {
  if (!S.detail.has(id)) S.detail.set(id, await api.get(`/api/notes/${encodeURIComponent(id)}`));
  return S.detail.get(id);
}

let mermaidLoading = null;
async function renderMermaid(root) {
  const blocks = $$("pre > code.language-mermaid", root);
  if (!blocks.length) return;
  const nodes = blocks.map((code) => {
    const div = document.createElement("div");
    div.className = "mermaid";
    div.textContent = code.textContent;
    code.parentElement.replaceWith(div);
    return div;
  });
  try {
    mermaidLoading ??= new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = "/static/vendor/mermaid.min.js";
      s.onload = resolve;
      s.onerror = reject;
      document.head.appendChild(s);
    });
    await mermaidLoading;
    const dark = document.documentElement.dataset.theme === "dark";
    window.mermaid.initialize({ startOnLoad: false, theme: dark ? "dark" : "default", securityLevel: "strict" });
    await window.mermaid.run({ nodes });
  } catch {
    nodes.forEach((n) => (n.outerHTML = `<pre><code>${esc(n.textContent)}</code></pre>`));
  }
}


let katexLoading = null;
async function loadKatex() {
  if (window.katex) return;
  katexLoading ??= new Promise((resolve, reject) => {
    const css = document.createElement("link");
    css.rel = "stylesheet";
    css.href = "/static/vendor/katex/katex.min.css";
    document.head.appendChild(css);
    const s = document.createElement("script");
    s.src = "/static/vendor/katex/katex.min.js";
    s.onload = resolve;
    s.onerror = reject;
    document.head.appendChild(s);
  });
  await katexLoading;
}

async function renderMath(root) {
  const nodes = $$(".math-display, .math-inline", root);
  if (!nodes.length) return;
  try {
    await loadKatex();
  } catch {
    return;
  }
  for (const el of nodes) {
    if (el.dataset.rendered || !window.katex) continue;
    const display = el.classList.contains("math-display");
    const tex = el.textContent;
    try {
      window.katex.render(tex, el, { displayMode: display, throwOnError: false, output: "html" });
      el.dataset.rendered = "1";
    } catch {
      el.textContent = tex;
    }
  }
}

function speak(text) {
  if (!("speechSynthesis" in window)) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.rate = 1;
  speechSynthesis.speak(u);
}

function shuffleWeighted(ids, weight) {
  return ids
    .map((id) => ({ id, key: Math.pow(Math.random(), 1 / Math.max(0.01, weight(id))) }))
    .sort((a, b) => b.key - a.key)
    .map((x) => x.id);
}

// ---------------------------------------------------------------- router

const routes = [
  [/^\/?$/, renderHome],
  [/^\/explore\/?$/, renderExplore],
  [/^\/explore\/([^/]+)\/?$/, renderArea],
  [/^\/explore\/([^/]+)\/([^/]+)\/?$/, renderCategory],
  [/^\/note\/([^/?]+)/, renderNote],
  [/^\/vocab\/?$/, renderVocabList],
  [/^\/vocab\/([^/?]+)/, renderVocab],
  [/^\/lessons\/?$/, renderLessons],
  [/^\/lesson\/([^/]+)\/([^/?]+)/, renderLesson],
  [/^\/practice\/?$/, renderPracticeHome],
  [/^\/practice\/(.+)$/, startPractice],
  [/^\/mock\/?$/, renderMockHome],
  [/^\/sims\/?$/, renderSims],
  [/^\/sim\/([^/?]+)/, renderSimPage],
  [/^\/settings\/?$/, renderSettings],
  [/^\/tag\/([^/?]+)/, renderTag],
  [/^\/doc\/(.+\.md)/, renderDoc],
  [/^\/missing/, renderMissing],
];

async function route() {
  S.sims?.forEach((p) => p?.destroy?.());
  S.sims = [];
  resetViewHandlers();
  if (S.cleanup) { S.cleanup(); S.cleanup = null; }
  if ("speechSynthesis" in window) speechSynthesis.cancel();
  const hash = decodeURIComponent(location.hash.slice(1) || "/");
  if (!S.content) return;
  const path = hash.split("?")[0];
  const query = new URLSearchParams(hash.split("?")[1] || "");
  const section = path.split("/")[1] || "home";
  $$("[data-nav]").forEach((a) => a.classList.toggle("active", a.dataset.nav === (["note", "vocab", "lesson", "lessons", "tag", "doc"].includes(section) ? "explore" : section === "sim" ? "sims" : section)));
  view.className = "view";
  for (const [re, fn] of routes) {
    const m = path.match(re);
    if (m) {
      try {
        await fn(...m.slice(1), query);
      } catch (e) {
        if (e instanceof api.AuthError) return showLogin();
        view.innerHTML = `<div class="card empty">Could not load this page: ${esc(e.message)}</div>`;
      }
      return;
    }
  }
  renderMissing();
}
addEventListener("hashchange", () => { route(); scrollTo(0, 0); });

// ---------------------------------------------------------------- login

function showLogin() {
  S.content = null;
  $("#topbar").hidden = true;
  $("#tabbar").hidden = true;
  view.innerHTML = `
    <div class="login">
      <form class="card" id="login-form">
        <img src="/static/icon.svg" width="56" height="56" alt="" style="margin:0 auto">
        <h1>Intelliwise Explorer</h1>
        <p class="muted" style="margin:0">Enter your password. This device stays signed in.</p>
        <input type="password" id="pw" placeholder="Password" autocomplete="current-password" required autofocus>
        <button class="btn primary big" type="submit">Sign in</button>
        <div class="error" id="login-error"></div>
      </form>
    </div>`;
  $("#login-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      await api.post("/api/login", { password: $("#pw").value });
      await boot();
    } catch (err) {
      $("#login-error").textContent = err.message;
    }
  });
}

// ---------------------------------------------------------------- home

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

function allCardIds() {
  return [...S.content.notes.map((n) => n.id), ...S.content.vocab.map((v) => v.id)];
}

function renderHome() {
  const noteIds = S.content.notes.map((n) => n.id);
  const all = stats(allCardIds());
  const notes = stats(noteIds);
  const newAvail = Math.min(settings().new_per_day ?? 10, all.new);
  const p = S.progress;
  const areas = questionAreas();
  const readCount = noteIds.filter(isRead).length;
  const fresh = !readCount && !p.total_reviews;
  const last = S.notesById[store.get("lastNote", "")];
  const firstUnread = areas.map((a) => pathNotes(a.area).find((n) => !isRead(n.id))).find(Boolean) || null;
  const lastNext = last ? (isRead(last.id) ? nextUnreadAfter(last) : last) : firstUnread;
  const first = areas.length ? pathNotes(areas[0].area)[0] : null;

  const start = fresh && first ? `
    <div class="card hero-main start-here">
      <span class="eyebrow">New here? Start here</span>
      <h1>Learn one question at a time</h1>
      <ol class="how">
        <li><b>Read</b> a learning path. Each area is split into numbered topics, and each topic into numbered questions. Read the short answer first, then the details.</li>
        <li><b>Practise</b> with flashcards. Say the answer out loud, then rate yourself. Hard ones come back sooner.</li>
        <li><b>Timed round</b> when you feel ready: a short timed quiz on one topic.</li>
      </ol>
      <div class="row">
        <a class="btn big primary" href="#/note/${first.id}">Start with Q1 →</a>
        <a class="btn big ghost" href="#/explore">Browse all topics</a>
      </div>
      <p class="small muted" style="margin:10px 0 0">First question: ${esc(first.title)}</p>
    </div>` : `
    <div class="card hero-main">
      <h1>${greeting()} 👋</h1>
      ${lastNext ? `<p class="muted" style="margin:0 0 4px">${!last ? "Next unread question" : last.id === lastNext.id ? "Pick up where you left off" : "Next up after your last question"}</p>
        <a class="continue" href="#/note/${lastNext.id}"><span class="qnum big">Q${lastNext.order}</span><span><b>${esc(lastNext.title)}</b><br><span class="small muted">${esc(areaTitle(lastNext.area))} › ${esc(catTitle(lastNext.area, lastNext.category))}</span></span><span class="go">→</span></a>` : `<p>${readCount} of ${noteIds.length} questions read.</p>`}
      <div class="row" style="margin-top:14px">
        <a class="btn big ${lastNext ? "" : "primary"}" href="#/practice/all">🃏 ${all.due ? `Practise ${all.due} due` : newAvail ? "Start practice" : "Practise anyway"}</a>
        <a class="btn big ghost" href="#/mock">⏱ Timed round</a>
      </div>
    </div>`;

  const paths = areas.map((a) => {
    const ids = pathNotes(a.area);
    const done = ids.filter((n) => isRead(n.id)).length;
    const cats = S.content.categories.filter((c) => c.area === a.area);
    const next = ids.find((n) => !isRead(n.id));
    return `<a class="card path-card" href="${next ? `#/note/${next.id}` : `#/explore/${a.area}`}" style="--ic:${vis.hueOf(a.area)}">
      <div class="path-art" aria-hidden="true">${cats.slice(0, 6).map((c) => vis.icon(c.area, c.category, 30)).join("")}</div>
      <div class="tile-head">${vis.icon(a.area, "", 48)}<h3>${esc(a.title)}</h3></div>
      <div class="summary">${esc(a.summary || "")}</div>
      <div class="pbar"><i style="width:${ids.length ? (done / ids.length) * 100 : 0}%"></i></div>
      <div class="row small muted"><span>${cats.length} topics · ${ids.length} questions</span><span class="spacer"></span><b style="color:var(--text)">${done}/${ids.length} read</b></div>
      <span class="small path-go">${!done ? "Start at Q1" : next ? `Continue at Q${next.order}` : "All read ✓ Review"} →</span>
    </a>`;
  });
  if (S.content.handbook) paths.push(hb.homeCard());
  if (S.content.vocab.length) {
    paths.push(`<a class="card path-card" href="#/explore/communication">
      <div class="tile-head">${vis.icon("communication", "", 48)}<h3>Communication</h3></div><div class="summary">Workplace English: ${S.content.vocab.length} words and phrases, ${S.content.lessons.length} lessons.</div>
      <span class="small path-go">Open →</span></a>`);
  }

  const skillMap = areas.map((a) => {
    const cats = S.content.categories.filter((c) => c.area === a.area).sort((x, y) => x.order - y.order);
    return `<div class="skill-area"><h3 class="tile-head">${vis.icon(a.area, "", 28)} ${esc(a.title)}</h3><div class="grid cols-3">
      ${cats.map((c) => tile(`${catNum(c)}. ${c.title}`, c.summary, `#/explore/${c.area}/${c.category}`, stats(notesIn(c.area, c.category).map((n) => n.id)), "questions", vis.icon(c.area, c.category, 36))).join("")}
    </div></div>`;
  });

  const weak = Object.entries(p.cards)
    .filter(([id, s]) => (S.notesById[id] || S.vocabById[id]) && (s.last_rating !== "nailed" || s.lapses > 0))
    .sort((a, b) => srs.score(a[1]) - srs.score(b[1]) || b[1].lapses - a[1].lapses)
    .slice(0, 8);

  view.innerHTML = `
    <section class="hero">
      ${start}
      <div class="stats">
        <div class="card stat"><b>${readCount}<small class="muted">/${noteIds.length}</small></b><span>questions read</span></div>
        <div class="card stat"><b>${all.due}</b><span>due for practice</span></div>
        <div class="card stat"><b>🔥 ${streak(p.activity)}</b><span>day streak</span></div>
        <div class="card stat"><b>${notes.readiness}%</b><span>readiness</span></div>
      </div>
    </section>

    <div class="section-title"><h2>Learning paths</h2><span class="muted small">Read in order, or jump to any topic.</span></div>
    <div class="grid cols-2">${paths.join("")}</div>

    <details class="skill-map" ${fresh ? "" : "open"}>
      <summary class="section-title"><h2>Skill map</h2><span class="spacer"></span>
        <span class="legend"><span><i class="dot strong"></i>strong</span><span><i class="dot reviewing"></i>reviewing</span><span><i class="dot learning"></i>learning</span><span><i class="dot"></i>new</span></span>
      </summary>
      <p class="muted small">How well you know each topic, from your practice ratings.</p>
      ${skillMap.join("")}
    </details>

    <div class="grid cols-2" style="margin-top:24px">
      <div class="card">
        <div class="row"><h2 style="margin:0;font-size:18px">Activity</h2><span class="spacer"></span><span class="muted small">${p.total_reviews} reviews in total</span></div>
        <div class="heatmap" style="margin-top:14px">${heatmap(p.activity)}</div>
      </div>
      <div class="card">
        <div class="row"><h2 style="margin:0;font-size:18px">Weak spots</h2><span class="spacer"></span>${weak.length ? `<a href="#/practice/weak" class="small">Drill these →</a>` : ""}</div>
        <div class="list" style="margin-top:12px">
          ${weak.length ? weak.map(([id]) => `<a class="list-item" href="${linkOf(id)}">${dot(id)}<span class="title">${esc(titleOf(id))}</span></a>`).join("") : `<div class="empty">Questions you rate "Blanked" or "Shaky" show up here.</div>`}
        </div>
      </div>
    </div>

    ${p.mocks.length ? `<div class="section-title"><h2>Recent timed rounds</h2></div>
      <div class="list">${p.mocks.slice(0, 5).map(mockRow).join("")}</div>` : ""}
  `;
}


function tile(title, summary, href, st, unit = "questions", ic = "") {
  return `<a class="card tile ${ic ? "has-ic" : ""}" href="${href}" style="--tile-color:${readinessColor(st)}">
    ${st.due ? `<span class="pill badge badge-due">${st.due} due</span>` : ""}
    ${ic ? `<div class="tile-head">${ic}<h4>${esc(title)}</h4></div>` : `<h4>${esc(title)}</h4>`}
    <div class="summary">${esc(summary || "")}</div>
    ${masteryBar(st)}
    <div class="row small muted"><span>${st.total} ${unit}</span><span class="spacer"></span><b style="color:var(--text)">${st.readiness}%</b></div>
  </a>`;
}

function mockRow(m) {
  const res = m.results || [];
  const nailed = res.filter((r) => r.rating === "nailed").length;
  const when = new Date(m.started_at).toLocaleDateString(undefined, { day: "numeric", month: "short" });
  return `<div class="list-item"><span>🎤</span><span class="title">${esc(m.config?.label || "Timed round")}</span>
    <span class="meta muted small">${when} · ${nailed}/${res.length} nailed</span></div>`;
}

function streak(activity) {
  const d = new Date();
  if (!activity[localDay(d)]) d.setDate(d.getDate() - 1);
  let n = 0;
  while (activity[localDay(d)]) { n += 1; d.setDate(d.getDate() - 1); }
  return n;
}

function heatmap(activity) {
  const weeks = 26, size = 13, gap = 3;
  const today = new Date();
  const start = new Date(today);
  start.setDate(start.getDate() - (weeks - 1) * 7 - today.getDay());
  const max = Math.max(4, ...Object.values(activity));
  let rects = "";
  const d = new Date(start);
  for (let w = 0; w < weeks; w++) {
    for (let day = 0; day < 7; day++) {
      if (d <= today) {
        const key = localDay(d);
        const n = activity[key] || 0;
        const fill = n ? `color-mix(in srgb, var(--accent) ${25 + Math.round((n / max) * 75)}%, transparent)` : "var(--surface-2)";
        rects += `<rect x="${w * (size + gap)}" y="${day * (size + gap)}" width="${size}" height="${size}" rx="3" style="fill:${fill}"><title>${key}: ${n} review${n === 1 ? "" : "s"}</title></rect>`;
      }
      d.setDate(d.getDate() + 1);
    }
  }
  return `<svg width="${weeks * (size + gap)}" height="${7 * (size + gap)}" role="img" aria-label="Daily practice over the last 6 months">${rects}</svg>`;
}

// ---------------------------------------------------------------- explore

function renderExplore() {
  const areas = S.content.areas;
  view.innerHTML = `
    <h1 class="page-title">Explore</h1>
    <p class="muted">Browse every area and category. Colours show how well you know each one.</p>
    <div class="grid cols-2" style="margin-top:18px">
      ${areas.map((a) => {
        if (a.layout === "lessons") {
          return `<a class="card tile has-ic" href="#/explore/communication" style="--tile-color:${readinessColor(stats(S.content.vocab.map((v) => v.id)))}">
            <div class="tile-head">${vis.icon("communication", "", 48)}<h4>${esc(a.title)}</h4></div><div class="summary">${esc(a.summary)}</div>
            ${masteryBar(stats(S.content.vocab.map((v) => v.id)))}
            <div class="small muted">${S.content.vocab.length} words · ${S.content.lessons.length} lessons</div></a>`;
        }
        const st = stats(notesIn(a.area).map((n) => n.id));
        return tile(a.title, a.summary, `#/explore/${a.area}`, st, "questions", vis.icon(a.area, "", 48));
      }).join("")}
      ${S.content.handbook ? `<a class="card tile has-ic" href="#/handbook" style="--tile-color:var(--accent)">
        <div class="tile-head">${vis.icon("handbook", "", 48)}<h4>Handbook</h4></div>
        <div class="summary">A separate section: the Tech Interview Handbook by Yangshun Tay and contributors (MIT licence), as a guided, interactive path.</div>
        <div class="small muted">${S.content.handbook.pages} pages · ${(S.progress.read || []).filter((x) => x.startsWith("hb:")).length} read</div></a>` : ""}
    </div>
    <div class="section-title"><h2>Browse by tag</h2></div>
    <div class="tags">${tagCounts(S.content.notes).filter(([, n]) => n > 1).map(([t, n]) => `<a class="pill tag" href="#/tag/${encodeURIComponent(t)}">#${esc(t)} <span class="muted">${n}</span></a>`).join("")}</div>`;
}

function renderArea(area) {
  if (area === "communication") {
    const st = stats(S.content.vocab.map((v) => v.id));
    view.innerHTML = `
      <div class="crumbs"><a href="#/explore">Explore</a>›</div>
      <h1 class="page-title">${esc(areaTitle(area))}</h1>
      <p class="muted">${esc(S.areaById[area]?.summary)}</p>
      <div class="grid cols-2" style="margin-top:18px">
        ${tile("Vocabulary", "Every word and phrase, with meaning, example and work-safety notes.", "#/vocab", st, "words")}
        <a class="card tile" href="#/lessons" style="--tile-color:var(--accent)"><h4>Lessons and answer keys</h4><div class="summary">${S.content.lessons.length} dated lessons with practice.</div></a>
        <a class="card tile" href="#/practice/vocab" style="--tile-color:var(--accent)"><h4>🃏 Practise vocabulary</h4><div class="summary">Flashcards: see the phrase, recall what it means and when to use it.</div></a>
      </div>`;
    return;
  }
  const cats = catsOf(area);
  const all = notesIn(area);
  const done = all.filter((n) => isRead(n.id)).length;
  const next = all.find((n) => !isRead(n.id));
  const st = stats(all.map((n) => n.id));
  const main = `
    ${exTools()}
    <div class="crumbs"><a href="#/explore">Explore</a>›</div>
    <div class="row"><h1 class="page-title with-ic">${vis.icon(area, "", 44)} ${esc(areaTitle(area))}</h1><span class="spacer"></span>
      ${all.length ? `<a class="btn primary" href="#/note/${(next || all[0]).id}">${!done ? "Start at Q1" : next ? `Continue at Q${next.order}` : "Read again from Q1"} →</a>` : ""}
      <a class="btn" href="#/practice/${encodeURIComponent("area:" + area)}">🃏 Practise all</a></div>
    <p class="muted">${esc(S.areaById[area]?.summary)}</p>
    ${progressCard(done, all.length, st)}
    <div class="section-title"><h2>Topics</h2><span class="muted small">${cats.length} topics, in order</span></div>
    <div class="grid cols-3">
      ${cats.map((c) => {
        const ns = notesIn(area, c.category);
        const d = ns.filter((n) => isRead(n.id)).length;
        return `<a class="card topic" href="#/explore/${area}/${c.category}" style="--ic:${vis.hueOf(area, c.category)}">
          <div class="topic-art">${vis.icon(area, c.category, 52)}<span class="topic-num ${d && d === ns.length ? "full" : ""}">${catNum(c)}</span></div>
          <h4>${esc(c.title)}</h4><div class="summary">${esc(c.summary || "")}</div>
          <div class="pbar"><i style="width:${ns.length ? (d / ns.length) * 100 : 0}%"></i></div>
          <div class="small muted">${d}/${ns.length} read</div></a>`;
      }).join("")}
    </div>
    <div class="section-title"><h2>All ${all.length} questions</h2></div>
    ${cats.map((c) => `<h3 class="group-title"><a href="#/explore/${area}/${c.category}">${catNum(c)}. ${esc(c.title)}</a></h3>
      ${stepper(notesIn(area, c.category))}`).join("")}`;
  view.innerHTML = explorer(main, { area });
  afterExplorer();
}

function progressCard(done, total, st) {
  return `<div class="card progress-card">
    <div class="row small"><b>${done} of ${total} read</b><span class="spacer"></span><span class="muted">Practice: ${st.strong} strong · ${st.reviewing} reviewing · ${st.learning} learning · ${st.new} new · <b style="color:var(--text)">${st.readiness}% ready</b></span></div>
    <div class="pbar"><i style="width:${total ? (done / total) * 100 : 0}%"></i></div>
    ${masteryBar(st)}
  </div>`;
}

function renderCategory(area, cat) {
  const c = S.catByKey[`${area}/${cat}`];
  const notes = notesIn(area, cat);
  const filters = { ...store.get("filters", { difficulty: "all", status: "all" }), tag: "all" };
  if (filters.difficulty === "basic") filters.difficulty = "beginner"; // old saved value
  const bookmarks = new Set(S.progress.bookmarks);
  const st = stats(notes.map((n) => n.id));
  const done = notes.filter((n) => isRead(n.id)).length;
  const next = notes.find((n) => !isRead(n.id));

  const draw = () => {
    const shown = notes.filter((n) => {
      if (filters.difficulty !== "all" && n.difficulty !== filters.difficulty) return false;
      const m = srs.mastery(cardState(n.id));
      if (filters.status === "unread" && isRead(n.id)) return false;
      if (filters.status === "new" && m !== "new") return false;
      if (filters.status === "weak" && !["learning"].includes(m)) return false;
      if (filters.status === "due" && !srs.isDue(cardState(n.id))) return false;
      if (filters.status === "starred" && !bookmarks.has(n.id)) return false;
      if (filters.tag !== "all" && !(n.tags || []).includes(filters.tag)) return false;
      return true;
    });
    $("#qlist").innerHTML = shown.length ? stepper(shown) : `<div class="empty card">No questions match these filters.</div>`;
    $$("[data-f]").forEach((b) => b.classList.toggle("on", filters[b.dataset.f] === b.dataset.v));
  };

  const main = `
    ${exTools()}
    <div class="crumbs"><a href="#/explore">Explore</a>›<a href="#/explore/${area}">${esc(areaTitle(area))}</a>›</div>
    <div class="row"><h1 class="page-title with-ic">${vis.icon(area, cat, 44)}<span class="qnum big">${c ? catNum(c) : ""}</span> ${esc(c?.title || cat)}</h1><span class="spacer"></span>
      ${notes.length ? `<a class="btn primary" href="#/note/${(next || notes[0]).id}">${!done ? "Start at Q" + notes[0].order : next ? `Continue at Q${next.order}` : "Read again"} →</a>` : ""}
      <a class="btn" href="#/practice/${encodeURIComponent(`cat:${area}/${cat}`)}">🃏 Practise${st.due ? ` (${st.due} due)` : ""}</a>
      <a class="btn" href="#/mock?source=${encodeURIComponent(`cat:${area}/${cat}`)}">🎤 Mock</a></div>
    <p class="muted">${esc(c?.summary || "")}</p>
    <figure class="card stage topic-stage" id="topic-stage" style="--ic:${vis.hueOf(area, cat)}">
      <div class="stage-top"><span class="eyebrow">How this topic fits together</span><span class="spacer"></span><button class="btn ghost small" data-action="zoom-stage" title="Zoom">⤢ Zoom</button></div>
      <div class="stage-canvas topic-figure"></div>
    </figure>
    ${progressCard(done, notes.length, st)}
    <div class="row filters">
      <div class="seg">${["all", "beginner", "intermediate", "advanced"].map((v) => `<button data-f="difficulty" data-v="${v}">${v === "all" ? "Any level" : v}</button>`).join("")}</div>
      <div class="seg">${[["all", "All"], ["unread", "Unread"], ["due", "Due"], ["new", "New"], ["weak", "Weak"], ["starred", "⭐"]].map(([v, l]) => `<button data-f="status" data-v="${v}">${l}</button>`).join("")}</div>
    </div>
    ${tagCounts(notes).length > 1 ? `<details class="tag-filter"><summary>Filter by tag <span class="muted small">(${tagCounts(notes).length})</span></summary><div class="tags"><button class="pill tag" data-f="tag" data-v="all">All tags</button>${tagCounts(notes).map(([t, k]) => `<button class="pill tag" data-f="tag" data-v="${esc(t)}">#${esc(t)} <span class="muted">${k}</span></button>`).join("")}</div></details>` : ""}
    <div id="qlist"></div>
    <details class="card about" id="about" hidden><summary>About ${esc(c?.title || cat)}</summary><div class="md"></div></details>`;
  view.innerHTML = explorer(main, { area, cat });
  afterExplorer();
  mountTopicStage($("#topic-stage"), area, cat, `${c?.title || cat}: the usual flow`);
  view.addEventListener("click", function onClick(e) {
    const b = e.target.closest("[data-f]");
    if (!b) return;
    filters[b.dataset.f] = b.dataset.v;
    store.set("filters", { difficulty: filters.difficulty, status: filters.status });
    draw();
  });
  draw();
  if (c?.path) {
    api.get(`/api/doc/${c.path}`).then((d) => {
      const about = $("#about");
      if (!about || !d.html.trim()) return;
      $(".md", about).innerHTML = d.html;
      about.hidden = false;
      if (area === "companies") about.open = true;
    }).catch(() => {});
  }
}

// A small marker on question rows that have their own picture.
function visualPill(n) {
  if (n.visual === "sim") return `<span class="pill vis-pill sim" title="Has an animated simulation">▶ simulation</span>`;
  if (n.visual === "steps") return `<span class="pill vis-pill steps" title="Has a step-through diagram">▶ steps</span>`;
  if (n.visual === "image") return `<span class="pill vis-pill" title="Has an animated picture">🖼 picture</span>`;
  if (n.visual === "mermaid") return `<span class="pill vis-pill" title="Has a diagram">◇ diagram</span>`;
  return "";
}

// Loads a simulation scene and plays it inside `box`. Returns its player (or null).
async function mountSimInto(box, simId, opts = {}) {
  if (!box) return null;
  try {
    const scene = await api.get(`/api/sims/${encodeURIComponent(simId)}`);
    if (!box.isConnected) return null;
    box.classList.add("sim-canvas");
    box.closest(".stage")?.querySelector("[data-action=zoom-stage]")?.remove();
    const player = mountSim(box, scene, opts);
    watchSimInView(box, player);
    (S.sims ||= []).push(player);
    return player;
  } catch {
    box.innerHTML = `<div class="empty small">The simulation could not be loaded.</div>`;
    return null;
  }
}

// While a simulation is on screen, the sticky "Next" bar steps out of the way (on phones it
// would cover the simulation's own controls). The body class is cleared when the player goes.
const simsInView = new Set();
function watchSimInView(box, player) {
  if (!("IntersectionObserver" in window)) return;
  const sync = () => document.body.classList.toggle("sim-in-view", simsInView.size > 0);
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) e.isIntersecting ? simsInView.add(box) : simsInView.delete(box);
    sync();
  }, { threshold: 0.15 });
  io.observe(box);
  const destroy = player.destroy;
  player.destroy = () => { io.disconnect(); simsInView.delete(box); sync(); destroy(); };
}

// The topic picture: the topic's simulation if it has one, else a steppable flow of the topic.
function mountTopicStage(fig, area, cat, title, { intro = "" } = {}) {
  if (!fig) return null;
  const canvas = $(".stage-canvas", fig);
  const simId = S.content.category_sims?.[`${area}/${cat}`];
  if (simId) {
    canvas.classList.remove("topic-figure");
    const eb = fig.querySelector(".eyebrow");
    if (eb) eb.textContent = "How this topic works, animated";
    return mountSimInto(canvas, simId);
  }
  const vertical = canvas.clientWidth > 0 && canvas.clientWidth < 520;
  canvas.innerHTML = vis.flowSvg(vis.topicFlow(area, cat), { title, vertical });
  return vis.stepPlayer(fig, $("svg", canvas), { intro });
}

// A numbered path of questions: a filled circle means you have read it.
function stepper(notes, current = null) {
  const bookmarks = new Set(S.progress.bookmarks);
  return `<ol class="steps">${notes.map((n) => `<li class="${isRead(n.id) ? "is-done" : ""} ${n.id === current ? "current" : ""}">
    <a href="#/note/${n.id}">
      <span class="num" title="${isRead(n.id) ? "Read" : "Not read yet"}">${n.order}</span>
      <span class="body"><span class="t">${esc(n.title)}</span><span class="sub">${esc(firstLine(n.short_text))}</span></span>
      <span class="meta">${bookmarks.has(n.id) ? "⭐" : ""}${visualPill(n)}${draftPill(n)}${difficultyPill(n.difficulty)}<span class="min">${n.minutes || 1} min</span>${dot(n.id)}</span>
    </a></li>`).join("")}</ol>`;
}

// ---------------------------------------------------------------- explorer layout (sidebar, main, rail)

const readMark = (id) => (isRead(id) ? `<span class="mark is-done" title="Read">✓</span>` : `<span class="mark" title="Not read yet"></span>`);

function sidebarHtml(curArea, curCat, curNote) {
  const filter = store.get("sideFilter", "all");
  const allNotes = S.content.notes;
  const readN = allNotes.filter((n) => isRead(n.id)).length;
  const bm = new Set(S.progress.bookmarks);
  const keep = (n) => filter === "all" || (filter === "unread" && !isRead(n.id)) || (filter === "starred" && bm.has(n.id));
  const counts = { all: allNotes.length, unread: allNotes.length - readN, starred: allNotes.filter((n) => bm.has(n.id)).length };
  return `
    <div class="side-head"><b>Contents</b><span class="spacer"></span><button class="icon-btn side-close" data-action="drawer" aria-label="Close contents">✕</button></div>
    <div class="side-tabs">${[["all", "All"], ["unread", "Unread"], ["starred", "⭐ Saved"]].map(([k, l]) => `<button data-side="${k}" class="${filter === k ? "on" : ""}">${l} <span>${counts[k]}</span></button>`).join("")}</div>
    <nav class="tree">
      ${questionAreas().map((a) => {
        const an = notesIn(a.area);
        const ad = an.filter((n) => isRead(n.id)).length;
        return `<details class="tree-area" ${a.area === curArea || !curArea ? "open" : ""}>
          <summary><span class="atitle">${esc(a.title)}</span><span class="count">${ad}/${an.length}</span></summary>
          <a class="tree-overview ${a.area === curArea && !curCat ? "active" : ""}" href="#/explore/${a.area}">Overview</a>
          ${catsOf(a.area).map((c) => {
            const cn = notesIn(a.area, c.category);
            const cd = cn.filter((n) => isRead(n.id)).length;
            const shown = cn.filter(keep);
            const open = a.area === curArea && c.category === curCat;
            if (!shown.length && filter !== "all") return "";
            return `<details class="tree-cat ${open ? "current" : ""}" ${open || filter !== "all" ? "open" : ""}>
              <summary><span class="cnum">${catNum(c)}</span><a class="ctitle" href="#/explore/${a.area}/${c.category}">${esc(c.title)}</a><span class="count ${cn.length && cd === cn.length ? "full" : ""}">${cd}/${cn.length}</span></summary>
              <ul>${shown.map((n) => `<li><a href="#/note/${n.id}" class="${n.id === curNote ? "active" : ""}">${readMark(n.id)}<span class="qn">Q${n.order}</span><span class="qt">${esc(n.title)}</span></a></li>`).join("")}</ul>
            </details>`;
          }).join("")}
        </details>`;
      }).join("")}
      ${S.content.vocab.length ? `<a class="tree-link" href="#/explore/communication">Communication: words and lessons</a>` : ""}
    </nav>
    <div class="side-progress"><div class="row small"><b>Progress</b><span class="spacer"></span><span>${readN} / ${allNotes.length} read</span></div>
      <div class="pbar"><i style="width:${allNotes.length ? (readN / allNotes.length) * 100 : 0}%"></i></div></div>`;
}

function explorer(main, { area = null, cat = null, note = null, rail = "" } = {}) {
  view.className = "view explorer-view";
  return `<div class="explorer ${store.get("focus", false) ? "focus" : ""} ${rail ? "has-rail" : ""}">
    <aside class="sidebar" id="sidebar" aria-label="Contents" data-area="${esc(area || "")}" data-cat="${esc(cat || "")}" data-note="${esc(note || "")}">${sidebarHtml(area, cat, note)}</aside>
    <div class="drawer-backdrop" data-action="drawer"></div>
    <div class="ex-main">${main}</div>
    ${rail ? `<aside class="rail">${rail}</aside>` : ""}
  </div>`;
}

function exTools() {
  return `<div class="ex-tools">
    <button class="btn contents-btn" data-action="drawer" aria-label="Open contents">☰ Contents</button>
    <span class="spacer"></span>
    <button class="icon-btn" data-action="focus" title="Focus mode: hide the side panels (F)" aria-label="Focus mode">⤢</button>
    <button class="icon-btn" data-action="shortcuts" title="Keyboard shortcuts (?)" aria-label="Keyboard shortcuts">⌨</button>
  </div>`;
}

function afterExplorer() {
  const tree = $("#sidebar .tree");
  const active = $("#sidebar a.active");
  if (tree && active) tree.scrollTop = Math.max(0, active.offsetTop - tree.clientHeight / 2);
}

function refreshSidebar() {
  const sb = $("#sidebar");
  if (!sb) return;
  const tree = $(".tree", sb);
  const top = tree ? tree.scrollTop : 0;
  sb.innerHTML = sidebarHtml(sb.dataset.area || null, sb.dataset.cat || null, sb.dataset.note || null);
  const t2 = $(".tree", sb);
  if (t2) t2.scrollTop = top;
}


function renderTag(tag) {
  tag = decodeURIComponent(tag);
  const notes = S.content.notes.filter((n) => (n.tags || []).includes(tag))
    .sort((a, b) => (S.areaById[a.area]?.order ?? 99) - (S.areaById[b.area]?.order ?? 99) || catOrder(a) - catOrder(b) || a.order - b.order);
  const areas = [...new Set(notes.map((n) => n.area))];
  view.innerHTML = `
    <div class="crumbs"><a href="#/explore">Explore</a>›</div>
    <h1 class="page-title">#${esc(tag)}</h1>
    <p class="muted">${notes.length} question${notes.length === 1 ? "" : "s"} with this tag.</p>
    ${areas.map((a) => `<h3 class="group-title"><a href="#/explore/${a}">${esc(areaTitle(a))}</a></h3>
      <div class="list">${notes.filter((n) => n.area === a).map((n) => questionRow(n, undefined, true)).join("")}</div>`).join("") || `<div class="card empty">No questions have this tag.</div>`}`;
}

async function renderDoc(path) {
  view.className = "view narrow";
  const d = await api.get(`/api/doc/${path}`);
  const area = path.split("/")[0];
  view.innerHTML = `
    <div class="crumbs"><a href="#/explore">Explore</a>›<a href="#/explore/${esc(area)}">${esc(areaTitle(area))}</a>›</div>
    <h1 class="page-title">${esc(d.title)}</h1>
    <section class="card note-section"><div class="md">${d.html}</div></section>`;
  await renderMermaid(view);
  await renderMath(view);
}

// ---------------------------------------------------------------- simulations gallery

// Every simulation in one place, in study order (area, topic, question).
function simList() {
  const sims = Object.entries(S.content.sims || {}).map(([id, m]) => {
    const notes = (m.notes || []).map((nid) => S.notesById[nid]).filter(Boolean);
    const first = notes[0];
    const [cArea, cCat] = (m.categories?.[0] || "").split("/");
    const area = first?.area || cArea || m.area;
    const cat = first?.category || cCat || "";
    return { id, ...m, notes, area, cat };
  });
  const aOrd = (a) => S.areaById[a]?.order ?? 99;
  const cOrd = (s) => S.content.categories.find((c) => c.area === s.area && c.category === s.cat)?.order ?? 99;
  return sims.sort((a, b) => aOrd(a.area) - aOrd(b.area) || cOrd(a) - cOrd(b) || (a.notes[0]?.order ?? 999) - (b.notes[0]?.order ?? 999) || a.title.localeCompare(b.title));
}

function simCard(s) {
  const qs = s.notes.slice(0, 3).map((n) => `<li>Q${n.order}. ${esc(n.title)}</li>`).join("");
  const more = s.notes.length > 3 ? `<li class="muted">+ ${s.notes.length - 3} more</li>` : "";
  const hay = `${s.title} ${s.description || ""} ${s.notes.map((n) => n.title).join(" ")}`.toLowerCase();
  return `<a class="card sim-card" href="#/sim/${esc(s.id)}" style="--ic:${vis.hueOf(s.area, s.cat)}" data-q="${esc(hay)}">
    <div class="sim-card-top">${vis.icon(s.area, s.cat, 30)}<span class="small muted">${esc(s.cat ? catTitle(s.area, s.cat) : areaTitle(s.area))}</span></div>
    <h3>${esc(s.title)}</h3>
    <p class="small muted">${esc(s.description || "")}</p>
    ${qs ? `<ul class="sim-card-qs small">${qs}${more}</ul>` : ""}
    <div class="sim-card-foot small"><span class="pill vis-pill sim">▶ ${s.steps} steps</span>${s.playground ? `<span class="pill">🎛 Try it yourself</span>` : ""}${!s.notes.length && s.categories?.length ? `<span class="pill">Topic overview</span>` : ""}</div>
  </a>`;
}

function renderSims(_m, query) {
  const all = simList();
  const areas = [...new Set(all.map((s) => s.area))];
  let area = query?.get("area") || "all";
  const filterText = (q) => {
    let n = 0;
    $$(".sim-card").forEach((c) => { const ok = !q || c.dataset.q.includes(q); c.hidden = !ok; n += ok; });
    $$(".sim-group").forEach((g) => { g.hidden = !g.querySelector(".sim-card:not([hidden])"); });
    $("#sim-count").textContent = `${n} simulation${n === 1 ? "" : "s"}`;
  };
  const draw = () => {
    const shown = all.filter((s) => area === "all" || s.area === area);
    const groups = [...new Set(shown.map((s) => `${s.area}/${s.cat}`))];
    $("#sim-groups").innerHTML = groups.map((g) => {
      const [a, c] = g.split("/");
      const items = shown.filter((s) => `${s.area}/${s.cat}` === g);
      return `<section class="sim-group"><h3 class="group-title"><a href="#/explore/${a}${c ? "/" + c : ""}">${esc(areaTitle(a))}${c ? " › " + esc(catTitle(a, c)) : ""}</a> <span class="muted small">${items.length}</span></h3>
        <div class="sim-grid">${items.map(simCard).join("")}</div></section>`;
    }).join("") || `<div class="card empty">No simulations yet.</div>`;
    filterText(($("#sim-q")?.value || "").trim().toLowerCase());
    $$("[data-area]").forEach((b) => b.classList.toggle("on", b.dataset.area === area));
  };
  view.innerHTML = `
    <h1 class="page-title">Simulations</h1>
    <p class="muted">Each one animates how a concept works, step by step. Press ▶ Play, or use ← and →. The ones marked 🎛 let you change the inputs and watch what happens.</p>
    <div class="row filters">
      <div class="seg"><button data-area="all">All</button>${areas.map((a) => `<button data-area="${esc(a)}">${esc(areaTitle(a).replace(/ interview prep$/i, ""))}</button>`).join("")}</div>
      <input id="sim-q" class="sim-q" type="search" placeholder="Filter simulations…" aria-label="Filter simulations">
      <span class="spacer"></span><span class="muted small" id="sim-count"></span>
    </div>
    <div id="sim-groups"></div>`;
  view.addEventListener("click", (e) => {
    const b = e.target.closest("[data-area]");
    if (!b) return;
    area = b.dataset.area;
    history.replaceState(null, "", area === "all" ? "#/sims" : `#/sims?area=${encodeURIComponent(area)}`);
    draw();
  });
  $("#sim-q").addEventListener("input", (e) => filterText(e.target.value.trim().toLowerCase()));
  draw();
}

function renderSimPage(id) {
  const all = simList();
  const i = all.findIndex((s) => s.id === id);
  const s = all[i];
  if (!s) { view.innerHTML = `<div class="card empty">This simulation does not exist. <a href="#/sims">See all simulations</a>.</div>`; return; }
  const prev = all[i - 1], next = all[i + 1];
  view.innerHTML = `
    <div class="crumbs"><a href="#/sims">Simulations</a>›${s.area ? `<a href="#/sims?area=${esc(s.area)}">${esc(areaTitle(s.area))}</a>›` : ""}</div>
    <h1 class="page-title with-ic">${vis.icon(s.area, s.cat, 40)} ${esc(s.title)}</h1>
    <p class="muted">${esc(s.description || "")}</p>
    <figure class="card stage sim-page-stage" style="--ic:${vis.hueOf(s.area, s.cat)}">
      <div class="stage-canvas sim-canvas"><div class="empty small">Loading the simulation…</div></div>
    </figure>
    ${s.notes.length ? `<h3 class="group-title">Questions it explains</h3><div class="list">${s.notes.map((n) => questionRow(n, undefined, true)).join("")}</div>` : ""}
    ${s.categories?.length ? `<h3 class="group-title">Topic</h3><div class="row">${s.categories.map((k) => { const [a, c] = k.split("/"); return `<a class="btn" href="#/explore/${a}/${c}">${esc(catTitle(a, c))} →</a>`; }).join("")}</div>` : ""}
    <div class="row sim-page-nav">
      ${prev ? `<a class="btn ghost" href="#/sim/${esc(prev.id)}">← ${esc(prev.title)}</a>` : ""}<span class="spacer"></span>
      ${next ? `<a class="btn primary" href="#/sim/${esc(next.id)}">${esc(next.title)} →</a>` : `<a class="btn" href="#/sims">All simulations</a>`}
    </div>`;
  mountSimInto($(".sim-canvas", view), id).then((p) => p && $(".sim", view)?.focus({ preventScroll: true }));
}

// ---------------------------------------------------------------- note

const QUIZ_VISIBLE = new Set(["related questions", "further learning", "diagram"]);

// ---------------------------------------------------------------- hero picture on a question page

const HERO_LABEL = { sim: "Interactive simulation", steps: "Step-through diagram", image: "Picture", mermaid: "Diagram" };

function heroHtml(n) {
  const h = n.hero;
  const kind = h?.kind || "topic";
  const label = h ? HERO_LABEL[kind] : "Topic picture";
  const note = kind === "sim" ? "Press ▶ Play, or step through it with ← and →. Words in the text light up their part of the picture."
    : h ? (h.section ? `From the <a href="#anchor:${h.section}">${esc(n.sections.find((x) => x.slug === h.section)?.title || "note")}</a> section` : "")
    : `This question has no picture of its own yet, so this is the usual flow of <a href="#/explore/${n.area}/${n.category}">${esc(catTitle(n.area, n.category))}</a>.`;
  let canvas = "";
  if (kind === "image") canvas = `<img src="${esc(h.src)}" alt="${esc(h.alt)}" decoding="async">`;
  else if (kind === "mermaid") canvas = `<pre><code class="language-mermaid">${esc(h.code)}</code></pre>`;
  else if (kind === "steps") canvas = `<img class="steps-fallback" src="${esc(h.src)}" alt="${esc(h.alt)}" decoding="async">`;
  else if (kind === "sim") canvas = `<div class="empty small">Loading the simulation…</div>`;
  return `<figure class="card stage hero-stage kind-${kind}" id="hero-stage" style="--ic:${vis.hueOf(n.area, n.category)}">
    <div class="stage-top">${vis.icon(n.area, n.category, 26)}<span class="eyebrow">${label}</span><span class="small muted stage-src">${note}</span><span class="spacer"></span>
      ${kind === "sim" ? "" : `<button class="btn ghost small" data-action="zoom-stage" title="Zoom (Z)">⤢ Zoom</button>`}</div>
    <div class="stage-canvas ${kind === "topic" ? "topic-figure" : ""} ${kind === "sim" ? "sim-canvas" : ""}">${canvas}</div>
  </figure>`;
}

// Fills the hero and returns its step player (or null). The promoted picture is not shown twice:
// in its own section it becomes a short pointer back to the top.
async function mountHero(n) {
  const fig = $("#hero-stage");
  if (!fig) return null;
  const h = n.hero;
  const pointer = () => {
    const p = document.createElement("p");
    p.className = "hero-ptr small";
    p.innerHTML = `▲ ${h.kind === "sim" ? "This diagram is played as an animated simulation" : h.kind === "steps" ? "This step-through diagram is" : h.kind === "mermaid" ? "This diagram is" : "This picture is"} shown at the top of the page. <a href="#anchor:hero-stage">Go to it</a>`;
    return p;
  };
  if (h && h.section) {
    const sec = document.getElementById(h.section);
    if (h.kind === "mermaid") $("pre > code.language-mermaid", sec)?.parentElement.replaceWith(pointer());
    else {
      const img = sec && $$(".md img", sec).find((i) => i.getAttribute("src") === h.src);
      if (img) (img.parentElement?.tagName === "P" && img.parentElement.childElementCount === 1 ? img.parentElement : img).replaceWith(pointer());
    }
  }
  if (!h) return mountTopicStage(fig, n.area, n.category, `${catTitle(n.area, n.category)}: the usual flow`);
  if (h.kind === "sim") return mountSimInto($(".stage-canvas", fig), h.sim);
  if (h.kind === "steps") {
    try {
      const svg = await vis.loadStepSvg(h.src);
      const canvas = $(".stage-canvas", fig);
      canvas.replaceChildren(svg);
      return vis.stepPlayer(fig, svg);
    } catch { return null; } // the plain <img> stays
  }
  return null; // images have no steps; Mermaid gets its player after it renders
}

// Mermaid pictures get alt text; the one in the hero also gets a step player.
function labelMermaid(root) {
  $$(".mermaid svg", root).forEach((svg) => {
    svg.setAttribute("role", "img");
    if (!svg.getAttribute("aria-label")) {
      const sec = svg.closest("section, figure");
      const words = [...svg.querySelectorAll("g.node")].map((g) => g.textContent.trim()).filter(Boolean).slice(0, 8);
      svg.setAttribute("aria-label", `Diagram${sec?.querySelector("h2") ? ` in ${sec.querySelector("h2").textContent}` : ""}${words.length ? ": " + words.join(", ") : ""}`);
    }
  });
}

function zoomStage(fig) {
  const pic = $(".stage-canvas svg, .stage-canvas img", fig);
  if (pic) vis.openLightbox(pic, pic.alt || pic.getAttribute("aria-label") || pic.querySelector("title")?.textContent || "Diagram");
}

async function renderNote(id, query) {
  view.innerHTML = `<div class="empty">Loading…</div>`;
  const n = await noteDetail(id);
  const meta = S.notesById[id] || n;
  store.set("lastNote", id);
  const quiz = store.get("quizMode", false);
  const bookmarked = S.progress.bookmarks.includes(id);
  const siblings = notesIn(n.area, n.category);
  const idx = siblings.findIndex((x) => x.id === id);
  const path = pathNotes(n.area);
  const pidx = path.findIndex((x) => x.id === id);
  const prev = path[pidx - 1], next = path[pidx + 1];
  const cat = S.catByKey[`${n.area}/${n.category}`];
  const nextCat = next && next.category !== n.category ? S.catByKey[`${next.area}/${next.category}`] : null;
  const s = cardState(id);
  const read = isRead(id);

  const sections = n.sections.map((sec) => {
    const lower = sec.title.toLowerCase();
    if (lower === "related questions") {
      const rel = Object.entries(n.related_titles || {});
      return `<section class="card note-section" id="${sec.slug}"><h2>Related questions</h2>
        <div class="related">${rel.map(([rid, t]) => `<a href="#/note/${rid}">${readMark(rid)}<span>${esc(t)}</span></a>`).join("") || sec.html}</div></section>`;
    }
    const hidden = quiz && !QUIZ_VISIBLE.has(lower);
    const cls = lower === "short answer" ? "short-answer" : "";
    return `<section class="card note-section ${cls} ${hidden ? "hidden-answer" : ""}" id="${sec.slug}">
      <h2>${esc(sec.title)}</h2><div class="md">${sec.html}</div></section>`;
  });

  const facts = [
    ["Area", `<a href="#/explore/${n.area}">${esc(areaTitle(n.area))}</a>`],
    ["Topic", `<a href="#/explore/${n.area}/${n.category}">${cat ? catNum(cat) + ". " : ""}${esc(catTitle(n.area, n.category))}</a>`],
    ["Question", `Q${meta.order} · ${idx + 1} of ${siblings.length} in this topic`],
    ["Level", difficultyPill(n.difficulty) || "–"],
    ...dsaFacts(n),
    ["Reading", `about ${meta.minutes || 1} min`],
    ["You", `<span id="fact-read">${read ? "✓ Read" : "Not read yet"}</span>`],
    ["Practice", `<span id="due-fact">${dueText(s)}</span>`],
    ["Updated", esc(n.last_updated || "–")],
  ];
  const rail = `
    <section class="card overview">
      <h3>Overview</h3>
      <dl>${facts.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("")}</dl>
    </section>
    <section class="card onpage">
      <h3>On this page</h3>
      <nav>${n.sections.map((sec) => `<a href="#anchor:${sec.slug}" data-spy="${sec.slug}">${esc(sec.title)}</a>`).join("")}</nav>
    </section>`;

  const main = `
    ${exTools()}
    <div class="note-head">
      <div class="crumbs"><a href="#/explore">Explore</a>›<a href="#/explore/${n.area}">${esc(areaTitle(n.area))}</a>›<a href="#/explore/${n.area}/${n.category}">${cat ? catNum(cat) + ". " : ""}${esc(catTitle(n.area, n.category))}</a><span class="spacer"></span><span>Question ${idx + 1} of ${siblings.length}</span></div>
      <h1 class="page-title">${meta?.order ? `<span class="qnum big">Q${meta.order}</span> ` : ""}${esc(n.title)}</h1>
      <div class="row chips">
        <span class="pill">⏱ ${meta.minutes || 1} min</span>
        ${draftPill(n)}${difficultyPill(n.difficulty)}${complexityPills(n)}
        <span class="pill">${n.sections.length} sections</span>
        <span class="spacer"></span>
        <button class="star ${bookmarked ? "on" : ""}" data-action="bookmark" title="Bookmark (B)">${bookmarked ? "★" : "☆"}</button>
        <label class="row small muted" title="Hide answers so you can test yourself first (Q)"><input type="checkbox" id="quiz" ${quiz ? "checked" : ""}> Quiz me</label>
      </div>
      <div class="tags">${(n.tags || []).map(tagLink).join("")}</div>
      <div class="timeline" aria-label="Questions in this topic">
        <div class="row small muted"><b>In this topic</b><span class="spacer"></span><span>${siblings.filter((x) => isRead(x.id)).length}/${siblings.length} read</span></div>
        <div class="tl">${siblings.map((x, i) => `<a href="#/note/${x.id}" class="tl-dot ${isRead(x.id) ? "is-done" : ""} ${x.id === id ? "current" : ""}" title="Q${x.order}: ${esc(x.title)}">${i + 1}</a>`).join("")}</div>
      </div>
      <nav class="toc">${n.sections.map((sec) => `<a href="#anchor:${sec.slug}">${esc(sec.title)}</a>`).join("")}</nav>
    </div>
    ${heroHtml(n)}
    ${quiz ? `<div class="card quiz-bar"><span>🙈 <b>Quiz mode.</b> Say your answer first, then reveal one part at a time.</span><span class="spacer"></span>
      <button class="btn" data-action="reveal-next">Reveal next <kbd>Space</kbd></button><button class="btn ghost" data-action="reveal-all">Show all</button></div>` : ""}
    ${n.status === "draft" ? `<div class="card draft-note">✏️ <b>Draft.</b> Some parts of this note are not written yet${n.star_story ? ": the STAR sections wait for a real work story" : ""}. The short answer and explanation are ready to study.</div>` : ""}
    ${n.intro_html ? `<div class="md">${n.intro_html}</div>` : ""}
    ${sections.join("")}
    ${hb.noteLinks(id)}
    <div class="small muted note-meta">${sourceLine(n.source)}${n.last_updated ? ` · Last updated ${esc(n.last_updated)}` : ""}</div>
    <section class="card note-section">
      <h2>📝 My notes</h2>
      <textarea id="pnote" rows="4" placeholder="Your own example, a story from your work, or a reminder. Saved to your server.">${esc(n.personal_note?.body || "")}</textarea>
      <div class="small muted" id="pnote-status"></div>
    </section>
    <div class="card rate-bar">
      <span>${dot(id)} <b>How well can you answer this?</b> <span class="muted small" id="due-text">${dueText(s)}</span></span>
      <span class="spacer"></span>
      <button class="btn" data-rate="blanked">😶 Blanked</button>
      <button class="btn" data-rate="shaky">🤔 Shaky</button>
      <button class="btn" data-rate="nailed">💪 Nailed it</button>
    </div>
    <div class="lesson-nav">
      ${prev ? `<a class="btn ghost" href="#/note/${prev.id}" title="Q${prev.order}: ${esc(prev.title)}">← <span class="lbl">Back</span></a>` : `<a class="btn ghost" href="#/explore/${n.area}/${n.category}">← <span class="lbl">Topic</span></a>`}
      <button class="btn read-toggle ${read ? "on" : ""}" data-action="toggle-read" title="Mark as read (M)">✓ <span class="lbl">${read ? "Read" : "Mark read"}</span></button>
      ${next ? `<a class="btn primary next" href="#/note/${next.id}" data-next title="Q${next.order}: ${esc(next.title)}"><span class="lbl">${nextCat ? `Next topic: ${catNum(nextCat)}. ${esc(nextCat.title)}` : `Next: Q${next.order} ${esc(next.title)}`}</span> →</a>`
        : `<a class="btn primary next" href="#/explore/${n.area}" data-next><span class="lbl">Finish: back to ${esc(areaTitle(n.area))}</span> ✓</a>`}
    </div>
    <p class="kbd-hint small muted"><kbd>←</kbd> <kbd>→</kbd> question · <kbd>M</kbd> mark read · <kbd>Q</kbd> quiz · <kbd>B</kbd> bookmark · <kbd>?</kbd> all shortcuts</p>`;

  view.innerHTML = explorer(main, { area: n.area, cat: n.category, note: id, rail });
  afterExplorer();
  wireNotePage(id, "note");

  const toggleRead = async (on = !isRead(id)) => {
    await setRead(id, on);
    const b = $("[data-action=toggle-read]");
    if (b) { b.classList.toggle("on", on); $(".lbl", b).textContent = on ? "Read" : "Mark read"; }
    const f = $("#fact-read");
    if (f) f.textContent = on ? "✓ Read" : "Not read yet";
    $$(".tl-dot.current").forEach((d) => d.classList.toggle("is-done", on));
  };
  const revealNext = () => {
    const h = $(".hidden-answer", view);
    if (h) { h.classList.remove("hidden-answer"); h.scrollIntoView({ behavior: "smooth", block: "nearest" }); }
    return !!h;
  };
  view.addEventListener("click", (e) => {
    if (e.target.closest("[data-action=toggle-read]")) toggleRead();
    if (e.target.closest("[data-action=reveal-next]")) revealNext();
    if (e.target.closest("[data-action=reveal-all]")) $$(".hidden-answer", view).forEach((x) => x.classList.remove("hidden-answer"));
    if (e.target.closest("[data-next]") && !isRead(id)) setRead(id, true); // finishing a question marks it read
  });

  const onKey = (e) => {
    if (e.target.matches("input, textarea, select") || e.metaKey || e.ctrlKey || e.altKey || !searchEl.hidden || $("#shortcuts") || $("#lightbox")) return;
    const k = e.key.toLowerCase();
    if (e.key === "ArrowRight") { e.preventDefault(); $("[data-next]")?.click(); }
    else if (e.key === "ArrowLeft" && prev) { e.preventDefault(); location.hash = `#/note/${prev.id}`; }
    else if (k === "m") toggleRead();
    else if (k === "b") $("[data-action=bookmark]")?.click();
    else if (k === "q") { store.set("quizMode", !store.get("quizMode", false)); route(); }
    else if (e.key === " " && store.get("quizMode", false)) {
      // Space walks the diagram and the answer together: one diagram step, one hidden part
      const stepped = S.player?.next();
      if (revealNext() || stepped) e.preventDefault();
    }
    else if (e.key === "." && S.player) S.player.next();
    else if (e.key === "," && S.player) S.player.prev();
    else if (k === "p" && S.player) S.player.play();
    else if (k === "z" && $("#hero-stage .stage-canvas svg, #hero-stage .stage-canvas img")) zoomStage($("#hero-stage"));
  };
  document.addEventListener("keydown", onKey);

  // highlight the section you are reading in "On this page"
  const links = new Map($$("[data-spy]").map((a) => [a.dataset.spy, a]));
  const spy = "IntersectionObserver" in window ? new IntersectionObserver((entries) => {
    for (const en of entries) {
      if (en.isIntersecting) { links.forEach((a) => a.classList.remove("on")); links.get(en.target.id)?.classList.add("on"); }
    }
  }, { rootMargin: "-20% 0px -70% 0px" }) : null;
  if (spy) $$(".note-section[id]", view).forEach((sec) => spy.observe(sec));
  S.cleanup = () => { document.removeEventListener("keydown", onKey); spy?.disconnect(); S.player?.destroy(); S.player = null; };

  const hero = mountHero(n);
  await renderMermaid(view);
  await renderMath(view);
  labelMermaid(view);
  let player = await hero;
  if (!player && n.hero?.kind === "mermaid") {
    const svg = $("#hero-stage .mermaid svg");
    if (svg) player = vis.stepPlayer($("#hero-stage"), svg, { mermaid: true });
  }
  S.player = player;
  const h = query.get("h");
  if (h) document.getElementById(h)?.scrollIntoView();
}

function wireNotePage(cardId, kind) {
  $("#quiz")?.addEventListener("change", (e) => { store.set("quizMode", e.target.checked); route(); });
  view.addEventListener("click", async (e) => {
    const hidden = e.target.closest(".hidden-answer");
    if (hidden) { hidden.classList.remove("hidden-answer"); return; }
    const b = e.target.closest("[data-rate]");
    if (b) {
      rate(cardId, b.dataset.rate, "read");
      $("#due-text").textContent = dueText(cardState(cardId));
      if ($("#due-fact")) $("#due-fact").textContent = dueText(cardState(cardId));
      toast(b.dataset.rate === "nailed" ? "Nice. You'll see this again later." : "Saved. It will come back sooner in practice.");
      return;
    }
    if (e.target.closest("[data-action=bookmark]")) {
      const on = !S.progress.bookmarks.includes(cardId);
      const res = await api.put(`/api/bookmarks/${encodeURIComponent(cardId)}`, { on });
      S.progress.bookmarks = res.bookmarks;
      const star = $("[data-action=bookmark]");
      star.classList.toggle("on", on);
      star.textContent = on ? "★" : "☆";
      toast(on ? "Bookmarked" : "Bookmark removed");
      if (kind === "note") refreshSidebar();
    }
  });
  const ta = $("#pnote");
  let t;
  ta?.addEventListener("input", () => {
    clearTimeout(t);
    $("#pnote-status").textContent = "Typing…";
    t = setTimeout(async () => {
      try {
        await api.put(`/api/personal-notes/${encodeURIComponent(cardId)}`, { body: ta.value });
        $("#pnote-status").textContent = "Saved";
        if (kind === "note") S.detail.delete(cardId);
      } catch (err) {
        $("#pnote-status").textContent = "Not saved: " + err.message;
      }
    }, 700);
  });
}


// ---------------------------------------------------------------- vocabulary and lessons

function renderVocabList() {
  view.className = "view narrow";
  const st = stats(S.content.vocab.map((v) => v.id));
  const letters = {};
  for (const v of [...S.content.vocab].sort((a, b) => a.term.localeCompare(b.term))) {
    const l = /^[a-z]/i.test(v.term) ? v.term[0].toUpperCase() : "#";
    (letters[l] ||= []).push(v);
  }
  view.innerHTML = `
    <div class="crumbs"><a href="#/explore">Explore</a>›<a href="#/explore/communication">Communication</a>›</div>
    <div class="row"><h1 class="page-title">Vocabulary</h1><span class="spacer"></span><a class="btn primary" href="#/practice/vocab">🃏 Practise${st.due ? ` (${st.due} due)` : ""}</a></div>
    <p class="muted">${st.total} words and phrases · ${st.readiness}% known</p>
    ${Object.entries(letters).map(([l, items]) => `<div class="section-title"><h2>${l}</h2></div>
      <div class="list">${items.map((v) => `<a class="list-item" href="#/vocab/${v.slug}">${dot(v.id)}<span class="title">${esc(v.term)}</span></a>`).join("")}</div>`).join("")}`;
}

async function renderVocab(slug) {
  view.className = "view narrow";
  const v = await api.get(`/api/vocab/${encodeURIComponent(slug)}`);
  view.innerHTML = `
    <div class="crumbs"><a href="#/explore/communication">Communication</a>›<a href="#/vocab">Vocabulary</a>›</div>
    <h1 class="page-title">${esc(v.term)}</h1>
    <section class="card note-section"><div class="md">${v.html}</div></section>
    <section class="card note-section">
      <h2>📝 My notes</h2>
      <textarea id="pnote" rows="3" placeholder="Your own sentence using this phrase.">${esc(v.personal_note?.body || "")}</textarea>
      <div class="small muted" id="pnote-status"></div>
    </section>
    <div class="card rate-bar">
      <span>${dot(v.id)} <b>Do you know this one?</b> <span class="muted small" id="due-text">${dueText(cardState(v.id))}</span></span>
      <span class="spacer"></span>
      <button class="btn" data-rate="blanked">😶 No</button>
      <button class="btn" data-rate="shaky">🤔 Sort of</button>
      <button class="btn" data-rate="nailed">💪 Yes</button>
    </div>`;
  wireNotePage(v.id, "vocab");
}

function renderLessons() {
  view.className = "view narrow";
  const groups = { lessons: "Lessons", "answer-keys": "Answer keys" };
  view.innerHTML = `
    <div class="crumbs"><a href="#/explore/communication">Communication</a>›</div>
    <h1 class="page-title">Lessons</h1>
    ${Object.entries(groups).map(([kind, label]) => `<div class="section-title"><h2>${label}</h2></div>
      <div class="list">${S.content.lessons.filter((l) => l.kind === kind).map((l) => `<a class="list-item" href="#/lesson/${l.kind}/${l.name}"><span class="title">${esc(l.title)}</span></a>`).join("")}</div>`).join("")}`;
}

async function renderLesson(kind, name) {
  view.className = "view narrow";
  const l = await api.get(`/api/lessons/${encodeURIComponent(kind)}/${encodeURIComponent(name)}`);
  view.innerHTML = `
    <div class="crumbs"><a href="#/explore/communication">Communication</a>›<a href="#/lessons">Lessons</a>›</div>
    <h1 class="page-title">${esc(l.title)}</h1>
    <section class="card note-section"><div class="md">${l.html}</div></section>`;
}

function renderMissing() {
  view.innerHTML = `<div class="card empty"><h2>Page not found</h2><p>This link points to a file the app does not show.</p><a class="btn" href="#/">Go home</a></div>`;
}

// ---------------------------------------------------------------- practice

function deckIds(deck) {
  if (deck === "all") return allCardIds();
  if (deck === "notes") return S.content.notes.map((n) => n.id);
  if (deck === "vocab") return S.content.vocab.map((v) => v.id);
  if (deck === "bookmarks") return S.progress.bookmarks.filter((id) => S.notesById[id] || S.vocabById[id]);
  if (deck === "weak") {
    return Object.entries(S.progress.cards)
      .filter(([id, s]) => (S.notesById[id] || S.vocabById[id]) && (s.last_rating !== "nailed" || s.lapses > 0))
      .map(([id]) => id);
  }
  if (deck.startsWith("area:")) return notesIn(deck.slice(5)).map((n) => n.id);
  if (deck.startsWith("cat:")) {
    const [area, cat] = deck.slice(4).split("/");
    return notesIn(area, cat).map((n) => n.id);
  }
  return [];
}

function deckLabel(deck) {
  const fixed = { all: "Everything", notes: "All questions", vocab: "Vocabulary", bookmarks: "Bookmarked", weak: "Weak spots" };
  if (fixed[deck]) return fixed[deck];
  if (deck.startsWith("area:")) return areaTitle(deck.slice(5));
  if (deck.startsWith("cat:")) { const [a, c] = deck.slice(4).split("/"); return catTitle(a, c); }
  return deck;
}

function buildQueue(deck) {
  const ids = deckIds(deck);
  const now = Date.now();
  if (deck === "weak" || deck === "bookmarks") {
    return shuffleWeighted(ids, (id) => 1.2 - srs.score(cardState(id))).slice(0, 25);
  }
  const due = ids.filter((id) => srs.isDue(cardState(id), now)).sort((a, b) => Date.parse(cardState(a).due) - Date.parse(cardState(b).due));
  const fresh = ids.filter((id) => !cardState(id)?.review_count).slice(0, settings().new_per_day ?? 10);
  return [...due.slice(0, 60), ...fresh];
}

function renderPracticeHome() {
  const deckCard = (deck, emoji, extra = "") => {
    const ids = deckIds(deck);
    if (!ids.length && !["bookmarks", "weak"].includes(deck)) return "";
    const st = stats(ids);
    return `<button class="deck" data-deck="${esc(deck)}"><b>${emoji} ${esc(deckLabel(deck))}</b>
      <span class="counts">${deck === "weak" || deck === "bookmarks" ? `${ids.length} cards` : `<strong>${st.due}</strong> due · ${st.new} new · ${st.total} total`}</span>${extra}</button>`;
  };
  const areaDecks = S.content.areas.filter((a) => a.layout === "questions").map((a) => `
    <div class="section-title"><h2>${esc(a.title)}</h2></div>
    <div class="deck-grid">${deckCard("area:" + a.area, "📚")}${S.content.categories.filter((c) => c.area === a.area).sort((x, y) => x.order - y.order).map((c) => deckCard(`cat:${a.area}/${c.category}`, "🗂️")).join("")}</div>`);

  view.innerHTML = `
    <h1 class="page-title">Practice</h1>
    <p class="muted">See the question, answer it out loud, then reveal and rate yourself. Questions you find hard come back sooner.</p>
    <div class="deck-grid" style="margin-top:16px">
      ${deckCard("all", "⚡")}${deckCard("weak", "🎯")}${deckCard("bookmarks", "⭐")}${deckCard("vocab", "💬")}
    </div>
    ${areaDecks.join("")}`;
  view.addEventListener("click", (e) => {
    const d = e.target.closest("[data-deck]");
    if (d) location.hash = `#/practice/${encodeURIComponent(d.dataset.deck)}`;
  });
}

function startPractice(deck) {
  const queue = buildQueue(deck);
  S.practice = { deck, queue, index: 0, revealed: false, started: Date.now(), results: [], requeued: new Set() };
  S.cleanup = () => { document.removeEventListener("keydown", practiceKeys); S.practice = null; };
  document.addEventListener("keydown", practiceKeys);
  drawCard();
}

function practiceKeys(e) {
  if (!S.practice || e.target.matches("input, textarea")) return;
  if ((e.key === " " || e.key === "Enter") && !S.practice.revealed) { e.preventDefault(); reveal(); }
  else if (S.practice.revealed && ["1", "2", "3"].includes(e.key)) answer(srs.RATINGS[+e.key - 1]);
}

function drawCard() {
  const P = S.practice;
  view.className = "view";
  if (P.index >= P.queue.length) return drawPracticeDone();
  const id = P.queue[P.index];
  const isVocab = id.startsWith("vocab:");
  const note = S.notesById[id], voc = S.vocabById[id];
  const s = cardState(id);
  const label = isVocab ? "Vocabulary · what does it mean, and when would you use it?" : `${areaTitle(note.area)} · ${catTitle(note.area, note.category)}`;
  P.revealed = false;
  P.cardStart = Date.now();

  view.innerHTML = `
    <div class="study">
      <div class="row small muted"><a href="#/practice">← Decks</a><span class="spacer"></span><span>${esc(deckLabel(P.deck))} · ${P.index + 1} / ${P.queue.length}</span></div>
      <div class="progress"><i style="width:${(P.index / P.queue.length) * 100}%"></i></div>
      <div class="card flash flip">
        <div class="row small muted">${dot(id)}<span>${esc(label)}</span><span class="spacer"></span>${isVocab ? "" : difficultyPill(note.difficulty)}${!s?.review_count ? `<span class="pill">new</span>` : ""}</div>
        <h2 class="q">${esc(isVocab ? voc.term : note.title)}</h2>
        <div id="front">
          <details class="more"><summary>✍️ Type your answer first (optional)</summary><textarea class="scratch" placeholder="Key points you would say…"></textarea></details>
          <button class="btn primary big" data-action="reveal" style="width:100%">Reveal answer <kbd>Space</kbd></button>
        </div>
        <div id="back" hidden></div>
      </div>
      <div class="rate" id="rate" hidden>
        ${srs.RATINGS.map((r, i) => `<button class="${r}" data-answer="${r}">${{ blanked: "😶 Blanked", shaky: "🤔 Shaky", nailed: "💪 Nailed it" }[r]}<small>${srs.humanInterval(srs.step(s, r))} · <kbd>${i + 1}</kbd></small></button>`).join("")}
      </div>
    </div>`;
  view.onclick = (e) => {
    if (e.target.closest("[data-action=reveal]")) reveal();
    const a = e.target.closest("[data-answer]");
    if (a) answer(a.dataset.answer);
  };
}

async function reveal() {
  const P = S.practice;
  if (P.revealed) return;
  P.revealed = true;
  const id = P.queue[P.index];
  $("#front").hidden = true;
  $("#rate").hidden = false;
  const back = $("#back");
  back.hidden = false;
  if (id.startsWith("vocab:")) {
    const v = S.vocabById[id];
    back.innerHTML = `<div class="answer"><div class="md">${v.meaning_html}</div>
      <details class="more"><summary>Example and when to use it</summary><div class="md" id="vocab-full">Loading…</div></details></div>`;
    api.get(`/api/vocab/${encodeURIComponent(v.slug)}`).then((full) => { const el = $("#vocab-full"); if (el) el.innerHTML = full.html; }).catch(() => {});
    return;
  }
  const n = S.notesById[id];
  P.sim?.destroy();
  P.sim = null;
  const simId = Object.entries(S.content.sims || {}).find(([, m]) => (m.notes || []).includes(id))?.[0];
  back.innerHTML = `<div class="answer"><div class="md">${n.short_html || "<p>(No short answer in this note.)</p>"}</div>
    <details class="more" id="full"><summary>Full explanation, example and tips</summary><div id="full-body">Loading…</div></details>
    ${simId ? `<details class="more sim-watch" id="watch"><summary>▶ Watch the simulation</summary><div class="sim-canvas" id="watch-body"></div></details>` : ""}
    <a class="small" href="#/note/${id}" target="_blank">Open the full note ↗</a></div>`;
  renderMath(back);
  $("#watch")?.addEventListener("toggle", async (e) => {
    if (!e.target.open || e.target.dataset.loaded) return;
    e.target.dataset.loaded = "1";
    P.sim = await mountSimInto($("#watch-body"), simId, { compact: true });
  });
  $("#full").addEventListener("toggle", async (e) => {
    if (!e.target.open || e.target.dataset.loaded) return;
    e.target.dataset.loaded = "1";
    const d = await noteDetail(id);
    const keep = ["explanation", "example", "trade-offs", "diagram", "tips and follow-ups"];
    $("#full-body").innerHTML = d.sections.filter((s) => keep.includes(s.title.toLowerCase()))
      .map((s) => `<h3>${esc(s.title)}</h3><div class="md">${s.html}</div>`).join("");
    renderMermaid($("#full-body")).then(() => renderMath($("#full-body")));
  });
}

function answer(rating) {
  const P = S.practice;
  const id = P.queue[P.index];
  rate(id, rating, "practice", Math.round((Date.now() - P.cardStart) / 1000));
  P.results.push({ id, rating });
  if (rating === "blanked" && !P.requeued.has(id)) {
    P.requeued.add(id);
    P.queue.splice(Math.min(P.queue.length, P.index + 4), 0, id);
  }
  P.index += 1;
  drawCard();
}

function drawPracticeDone() {
  const P = S.practice;
  const count = (r) => P.results.filter((x) => x.rating === r).length;
  const mins = Math.max(1, Math.round((Date.now() - P.started) / 60000));
  view.innerHTML = `
    <div class="study"><div class="card done">
      <div class="big-emoji">${P.results.length ? "🎉" : "✅"}</div>
      <h1>${P.results.length ? "Session complete" : "Nothing due here"}</h1>
      ${P.results.length
        ? `<p class="muted">${P.results.length} cards in ${mins} min · 💪 ${count("nailed")} · 🤔 ${count("shaky")} · 😶 ${count("blanked")}</p>`
        : `<p class="muted">Every card in this deck is scheduled for later. Try a timed round, or drill your weak spots.</p>`}
      <div class="row" style="justify-content:center;margin-top:16px">
        <a class="btn primary" href="#/">Home</a>
        <a class="btn" href="#/practice">Other decks</a>
        <a class="btn" href="#/mock">⏱ Timed round</a>
      </div>
    </div></div>`;
}

// ---------------------------------------------------------------- timed round

function mockSources() {
  const out = [["all", "Mixed: all questions"]];
  for (const a of S.content.areas.filter((x) => x.layout === "questions")) {
    if (a.area === "companies") {
      for (const c of S.content.categories.filter((x) => x.area === a.area)) out.push([`cat:${a.area}/${c.category}`, `${c.title}`]);
    } else {
      out.push([`area:${a.area}`, a.title]);
      for (const c of S.content.categories.filter((x) => x.area === a.area).sort((x, y) => x.order - y.order)) out.push([`cat:${a.area}/${c.category}`, `  ${a.title} › ${c.title}`]);
    }
  }
  out.push(["weak", "My weak spots"], ["bookmarks", "My bookmarks"]);
  return out;
}

function renderMockHome(query) {
  const st = settings();
  const source = query?.get("source") || store.get("mockSource", "all");
  view.className = "view narrow";
  view.innerHTML = `
    <h1 class="page-title">⏱ Timed round</h1>
    <p class="muted">A timed round. Answer each question out loud or in your head, then compare with the model answer and score yourself. Questions you are weak on are picked more often.</p>
    <form class="card grid" id="mock-form" style="margin-top:16px">
      <label class="field">Questions from
        <select name="source">${mockSources().map(([v, l]) => `<option value="${esc(v)}" ${v === source ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label>
      <div class="grid cols-2">
        <label class="field">Number of questions <input type="number" name="count" min="1" max="20" value="${st.mock_count ?? 5}"></label>
        <label class="field">Minutes per question <input type="number" name="minutes" min="1" max="30" value="${st.mock_minutes ?? 3}"></label>
      </div>
      <label class="row"><input type="checkbox" name="aloud" ${st.read_aloud ? "checked" : ""}> Read each question aloud</label>
      <button class="btn primary big" type="submit">Start</button>
    </form>
    ${S.progress.mocks.length ? `<div class="section-title"><h2>Past sessions</h2></div><div class="list">${S.progress.mocks.map(mockRow).join("")}</div>` : ""}`;
  $("#mock-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const config = {
      source: f.get("source"),
      label: mockSources().find(([v]) => v === f.get("source"))?.[1].trim(),
      count: Math.max(1, Math.min(20, +f.get("count") || 5)),
      minutes: Math.max(1, Math.min(30, +f.get("minutes") || 3)),
      aloud: !!f.get("aloud"),
    };
    store.set("mockSource", config.source);
    api.put("/api/settings", { mock_count: config.count, mock_minutes: config.minutes, read_aloud: config.aloud })
      .then((s) => (S.progress.settings = s)).catch(() => {});
    startMock(config);
  });
}

function startMock(config) {
  const pool = (config.source === "all" ? S.content.notes.map((n) => n.id) : deckIds(config.source)).filter((id) => S.notesById[id]);
  if (!pool.length) return toast("No questions in that selection yet.");
  const picked = shuffleWeighted(pool, (id) => 1.5 - srs.score(cardState(id))).slice(0, config.count);
  S.mock = { id: api.uuid(), config, items: picked.map((id) => ({ id })), index: 0, started_at: new Date().toISOString() };
  S.cleanup = () => { clearInterval(S.mock?.timer); S.mock = null; };
  drawMockQuestion();
}

function drawMockQuestion() {
  const M = S.mock;
  clearInterval(M.timer);
  if (M.index >= M.items.length) return finishMock();
  const item = M.items[M.index];
  const n = S.notesById[item.id];
  item.start = Date.now();
  const total = M.config.minutes * 60;
  const R = 58, C = 2 * Math.PI * R;
  view.className = "view narrow";
  view.innerHTML = `
    <div class="row small muted"><span>${esc(M.config.label || "Timed round")}</span><span class="spacer"></span><span>Question ${M.index + 1} of ${M.items.length}</span></div>
    <div class="progress"><i style="width:${(M.index / M.items.length) * 100}%"></i></div>
    <div class="card" style="padding:32px 20px">
      <div class="timer" id="timer"><svg viewBox="0 0 132 132"><circle cx="66" cy="66" r="${R}" fill="none" stroke="var(--surface-2)" stroke-width="10"/>
        <circle id="arc" cx="66" cy="66" r="${R}" fill="none" stroke="var(--accent)" stroke-width="10" stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="0"/></svg>
        <span class="t" id="t"></span></div>
      <p class="mock-q">${esc(n.title)}</p>
      <p class="muted small" style="text-align:center">${esc(catTitle(n.area, n.category))} · ${esc(n.difficulty || "")}</p>
      <div class="row" style="justify-content:center;margin-top:18px">
        <button class="btn" data-action="speak">🔊 Repeat question</button>
        <button class="btn primary big" data-action="done">I'm done answering</button>
      </div>
      <p class="muted small" style="text-align:center;margin-top:18px">Tip: clarify scope first, give the short answer, then go deeper. Say trade-offs out loud.</p>
    </div>`;
  const tick = () => {
    const el = (Date.now() - item.start) / 1000;
    const left = total - el;
    const abs = Math.abs(Math.round(left));
    $("#t").textContent = `${left < 0 ? "+" : ""}${Math.floor(abs / 60)}:${String(abs % 60).padStart(2, "0")}`;
    $("#arc").style.strokeDashoffset = String(C * Math.min(1, el / total));
    $("#timer").classList.toggle("over", left < 0);
    if (left < 0) $("#arc").style.stroke = "var(--learning)";
  };
  tick();
  M.timer = setInterval(tick, 250);
  if (M.config.aloud) speak(n.title);
  view.onclick = (e) => {
    if (e.target.closest("[data-action=speak]")) speak(n.title);
    if (e.target.closest("[data-action=done]")) drawMockReview();
  };
}

async function drawMockReview() {
  const M = S.mock;
  clearInterval(M.timer);
  if ("speechSynthesis" in window) speechSynthesis.cancel();
  const item = M.items[M.index];
  item.seconds = Math.round((Date.now() - item.start) / 1000);
  const n = S.notesById[item.id];
  const over = item.seconds > M.config.minutes * 60;
  view.innerHTML = `
    <div class="row small muted"><span>Question ${M.index + 1} of ${M.items.length}</span><span class="spacer"></span><span>You took ${Math.floor(item.seconds / 60)}:${String(item.seconds % 60).padStart(2, "0")}${over ? " (over time)" : ""}</span></div>
    <div class="progress"><i style="width:${((M.index + 1) / M.items.length) * 100}%"></i></div>
    <h2 style="margin-top:0">${esc(n.title)}</h2>
    <section class="card note-section short-answer"><h2>Model short answer</h2><div class="md">${n.short_html}</div></section>
    <div id="mock-extra"><div class="empty">Loading tips…</div></div>
    <div class="rate">
      <button class="blanked" data-answer="blanked">😶 Blanked<small>I missed the key point</small></button>
      <button class="shaky" data-answer="shaky">🤔 Shaky<small>Partly there</small></button>
      <button class="nailed" data-answer="nailed">💪 Nailed it<small>Know it well</small></button>
    </div>`;
  renderMath($(".short-answer", view));
  view.onclick = (e) => {
    const a = e.target.closest("[data-answer]");
    if (!a) return;
    item.rating = a.dataset.answer;
    rate(item.id, item.rating, "mock", item.seconds);
    M.index += 1;
    drawMockQuestion();
    scrollTo(0, 0);
  };
  try {
    const d = await noteDetail(item.id);
    const tips = d.sections.find((s) => s.title.toLowerCase() === "tips and follow-ups");
    const followups = Object.entries(d.related_titles || {}).slice(0, 3);
    $("#mock-extra").innerHTML = `
      ${tips ? `<section class="card note-section"><h2>What a good answer covers</h2><div class="md">${tips.html}</div></section>` : ""}
      ${followups.length ? `<section class="card note-section"><h2>Likely follow-up questions</h2>
        <ul class="followups">${followups.map(([, t]) => `<li>${esc(t)}</li>`).join("")}</ul>
        <p class="muted small">Think through one of these for 30 seconds before you rate yourself.</p></section>` : ""}`;
    renderMath($("#mock-extra"));
  } catch {
    $("#mock-extra").innerHTML = "";
  }
}

async function finishMock() {
  const M = S.mock;
  const results = M.items.map((i) => ({ id: i.id, title: S.notesById[i.id]?.title, rating: i.rating, seconds: i.seconds }));
  const pts = { nailed: 2, shaky: 1, blanked: 0 };
  const scoreVal = Math.round((results.reduce((a, r) => a + (pts[r.rating] ?? 0), 0) / (results.length * 2)) * 100);
  const session = { id: M.id, started_at: M.started_at, finished_at: new Date().toISOString(), config: M.config, results };
  S.progress.mocks.unshift(session);
  api.post("/api/mock-sessions", session).catch(() => toast("Could not save the session summary (offline?)."));
  const verdict = scoreVal >= 80 ? "Strong on this set. 🚀" : scoreVal >= 50 ? "Getting there. Review the shaky ones and run it again." : "Good practice. Drill these in Practice, then try again.";
  view.innerHTML = `
    <div class="card done">
      <div class="score-ring">${scoreVal}%</div>
      <h1 style="margin:6px 0">${esc(M.config.label || "Timed round")} done</h1>
      <p class="muted">${verdict}</p>
    </div>
    <div class="list" style="margin-top:16px">
      ${results.map((r) => `<a class="list-item" href="#/note/${r.id}"><span>${{ nailed: "💪", shaky: "🤔", blanked: "😶" }[r.rating] || "·"}</span>
        <span class="title">${esc(r.title)}</span><span class="meta muted small">${Math.floor((r.seconds || 0) / 60)}:${String((r.seconds || 0) % 60).padStart(2, "0")}</span></a>`).join("")}
    </div>
    <div class="row" style="justify-content:center;margin-top:20px">
      <a class="btn primary" href="#/mock">New round</a><a class="btn" href="#/practice/weak">Drill weak spots</a><a class="btn" href="#/">Home</a>
    </div>`;
  clearInterval(M.timer);
}

// ---------------------------------------------------------------- settings

function renderSettings() {
  view.className = "view narrow";
  const st = settings();
  const theme = store.get("theme", "system");
  view.innerHTML = `
    <h1 class="page-title">Settings</h1>
    <div class="card grid" style="margin-top:16px">
      <label class="field">Theme
        <div class="seg">${["system", "light", "dark"].map((t) => `<button type="button" data-theme="${t}" class="${t === theme ? "on" : ""}">${t}</button>`).join("")}</div></label>
      <label class="field">New questions per practice session <span class="muted">How many never-seen cards to mix in with due ones.</span>
        <input type="number" id="new-per-day" min="0" max="200" value="${st.new_per_day ?? 10}"></label>
    </div>
    <div class="card grid" style="margin-top:16px">
      <h2 style="margin:0;font-size:18px">Notes and data</h2>
      <p class="muted small" style="margin:0">${S.content.notes.length} questions. Your progress is saved only in this browser. Nothing is sent to a server.</p>
      <div class="row">
        <button class="btn" data-action="export">⬇️ Export my progress</button>
        <button class="btn" data-action="wipe">Clear my progress</button>
      </div>
      <div class="small muted" id="reload-status"></div>
    </div>
    <div class="card" style="margin-top:16px">
      <h2 style="margin:0 0 8px;font-size:18px">Keyboard shortcuts</h2>
      <p class="small muted" style="margin:0"><kbd>/</kbd> or <kbd>Ctrl K</kbd> search · <kbd>←</kbd> <kbd>→</kbd> previous / next question · <kbd>M</kbd> mark read · <kbd>Q</kbd> quiz · <kbd>Space</kbd> reveal · <kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd> blanked / shaky / nailed · <kbd>F</kbd> focus · <kbd>?</kbd> all shortcuts</p>
    </div>`;
  view.onclick = async (e) => {
    const t = e.target.closest("[data-theme]");
    if (t) { store.set("theme", t.dataset.theme); applyTheme(); renderSettings(); }
    if (e.target.closest("[data-action=export]")) {
      const dump = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (/^(iw\.explorer\.|prep\.)/.test(k)) dump[k] = localStorage.getItem(k); }
      const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(dump, null, 2)], { type: "application/json" }));
      a.download = "intelliwise-explorer-progress.json"; a.click();
    }
    if (e.target.closest("[data-action=wipe]") && confirm("Clear all read marks, ratings, bookmarks and notes in this browser?")) {
      Object.keys(localStorage).filter((k) => /^(iw\.explorer\.|prep\.pendingReviews)/.test(k)).forEach((k) => localStorage.removeItem(k));
      await loadAll(); renderSettings(); toast("Cleared");
    }
    if (e.target.closest("[data-action=reload]")) {
      $("#reload-status").textContent = "Pulling…";
      try {
        const r = await api.post("/api/admin/reload");
        await loadAll();
        $("#reload-status").textContent = `Loaded ${r.notes} questions and ${r.vocab} words. git: ${r.git}`;
      } catch (err) { $("#reload-status").textContent = err.message; }
    }
    if (e.target.closest("[data-action=logout]")) {
      await api.post("/api/logout").catch(() => {});
      showLogin();
    }
  };
  $("#new-per-day").addEventListener("change", async (e) => {
    S.progress.settings = await api.put("/api/settings", { new_per_day: Math.max(0, +e.target.value || 0) });
    toast("Saved");
  });
}

// ---------------------------------------------------------------- search

const searchEl = $("#search"), searchInput = $("#search-input"), searchResults = $("#search-results");
let searchSel = 0;

function openSearch() {
  if (!S.content) return;
  searchEl.hidden = false;
  searchInput.value = "";
  searchResults.innerHTML = "";
  searchInput.focus();
}
function closeSearch() { searchEl.hidden = true; }

let searchTimer;
searchInput.addEventListener("input", () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(async () => {
    const q = searchInput.value.trim();
    if (!q) { searchResults.innerHTML = ""; return; }
    const { results } = await api.get(`/api/search?q=${encodeURIComponent(q)}`);
    searchSel = 0;
    searchResults.innerHTML = results.length ? results.map((r, i) => {
      const href = r.kind === "note" ? `#/note/${r.id}` : r.kind === "vocab" ? `#/vocab/${r.id}` : r.kind === "handbook" ? `#/handbook/p/${r.id}` : `#/lesson/${r.id}`;
      const where = r.kind === "note" ? catTitle(r.area, r.category) : r.kind === "vocab" ? "Vocabulary" : r.kind === "handbook" ? `Handbook · ${r.chapter}` : "Lesson";
      return `<a href="${href}" class="${i === 0 ? "sel" : ""}"><b>${esc(r.title)}</b> <span class="pill">${esc(where)}</span><span class="snippet">${esc(r.snippet)}</span></a>`;
    }).join("") : `<div class="empty">No matches.</div>`;
  }, 140);
});
searchInput.addEventListener("keydown", (e) => {
  const items = $$("a", searchResults);
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault();
    searchSel = Math.max(0, Math.min(items.length - 1, searchSel + (e.key === "ArrowDown" ? 1 : -1)));
    items.forEach((a, i) => a.classList.toggle("sel", i === searchSel));
    items[searchSel]?.scrollIntoView({ block: "nearest" });
  } else if (e.key === "Enter" && items[searchSel]) {
    location.hash = items[searchSel].getAttribute("href");
    closeSearch();
  }
});
searchResults.addEventListener("click", (e) => { if (e.target.closest("a")) closeSearch(); });
searchEl.addEventListener("click", (e) => { if (e.target === searchEl) closeSearch(); });

// ---------------------------------------------------------------- global events

document.addEventListener("click", (e) => {
  if (e.target.closest("[data-action=open-search]")) return openSearch();
  const a = e.target.closest('a[href^="#anchor:"]');
  if (a) {
    e.preventDefault();
    document.getElementById(a.getAttribute("href").slice(8))?.scrollIntoView({ behavior: "smooth", block: "start" });
  }
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeSearch();
  if (e.key === "/" && !e.target.matches("input, textarea, select")) { e.preventDefault(); openSearch(); }
});

// ---------------------------------------------------------------- explorer controls and shortcuts

function toggleDrawer(open) {
  const ex = $(".explorer");
  if (!ex) return;
  ex.classList.toggle("drawer-open", open ?? !ex.classList.contains("drawer-open"));
}

function toggleFocus() {
  const ex = $(".explorer");
  if (!ex) return;
  const on = !ex.classList.contains("focus");
  ex.classList.toggle("focus", on);
  store.set("focus", on);
  toast(on ? "Focus mode: side panels hidden (F to show)" : "Side panels shown");
}

function showShortcuts() {
  if ($("#shortcuts")) return;
  const rows = [
    [["/", "Ctrl K"], "Search", " or "],
    [["←", "→"], "Previous / next question"],
    [["M"], "Mark the question as read"],
    [["Q"], "Quiz mode on or off"],
    [["Space"], "Quiz mode: reveal the next part · Practice: reveal the answer"],
    [["1", "2", "3"], "Practice: Blanked / Shaky / Nailed it"],
    [["B"], "Bookmark"],
    [["P"], "Diagram: play or pause"],
    [[",", "."], "Diagram: previous / next step (Space does it too in quiz mode)"],
    [["Z"], "Zoom the picture at the top"],
    [["F"], "Focus mode (hide side panels)"],
    [["E"], "Handbook: collapse or expand every section"],
    [["C"], "Handbook: open the page's flip cards"],
    [["Space"], "Handbook cards: flip · then 1 Again / 2 Got it"],
    [["?"], "This list"],
    [["Esc"], "Close"],
  ];
  const el = document.createElement("div");
  el.id = "shortcuts";
  el.className = "search-overlay";
  el.innerHTML = `<div class="search-box shortcuts" role="dialog" aria-label="Keyboard shortcuts">
    <div class="row"><h2 style="margin:0;font-size:18px">Keyboard shortcuts</h2><span class="spacer"></span><button class="icon-btn" data-close aria-label="Close">✕</button></div>
    <table>${rows.map(([keys, what, sep = " "]) => `<tr><td>${keys.map((k) => `<kbd>${k}</kbd>`).join(sep)}</td><td>${what}</td></tr>`).join("")}</table>
  </div>`;
  el.addEventListener("click", (e) => { if (e.target === el || e.target.closest("[data-close]")) el.remove(); });
  document.body.appendChild(el);
}

document.addEventListener("click", (e) => {
  if (e.target.closest("[data-action=drawer]")) return toggleDrawer();
  if (e.target.closest("[data-action=focus]")) return toggleFocus();
  if (e.target.closest("[data-action=shortcuts]")) return showShortcuts();
  const zs = e.target.closest("[data-action=zoom-stage]");
  if (zs) return zoomStage(zs.closest("figure"));
  const side = e.target.closest("[data-side]");
  if (side) { store.set("sideFilter", side.dataset.side); refreshSidebar(); return; }
  if (e.target.closest("#sidebar a[href^='#/']")) toggleDrawer(false);
});

document.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); openSearch(); return; }
  if (e.key === "Escape") { $("#shortcuts")?.remove(); toggleDrawer(false); }
  if (e.target.matches("input, textarea, select") || e.ctrlKey || e.metaKey || e.altKey || !searchEl.hidden) return;
  if (e.key === "?") { e.preventDefault(); showShortcuts(); }
  else if (e.key.toLowerCase() === "f" && $(".explorer") && !S.practice && !S.mock) toggleFocus();
});


// Each view re-binds its own click handler; drop the old one when the view changes.
const originalAdd = view.addEventListener.bind(view);
let viewHandlers = [];
view.addEventListener = (type, fn, opts) => { viewHandlers.push([type, fn, opts]); originalAdd(type, fn, opts); };
function resetViewHandlers() {
  viewHandlers.forEach(([t, f, o]) => view.removeEventListener(t, f, o));
  viewHandlers = [];
  view.onclick = null;
}

// ---------------------------------------------------------------- handbook section

const hb = createHandbook({ S, view, $, $$, esc, api, store, toast, vis, isRead, setRead, exTools, showLogin, searchEl });
routes.splice(routes.length - 1, 0, ...hb.routes);

// ---------------------------------------------------------------- boot

async function boot() {
  try {
    await loadAll();
  } catch (e) {
    if (e instanceof api.AuthError) return showLogin();
    view.innerHTML = `<div class="card empty">Cannot reach the server: ${esc(e.message)}</div>`;
    return;
  }
  $("#topbar").hidden = false;
  $("#tabbar").hidden = false;
  if (location.hash === "#/login") location.hash = "#/";
  await route();
  sync();
}

if ("serviceWorker" in navigator) navigator.serviceWorker.getRegistrations().then((rs) => rs.forEach((r) => r.unregister())).catch(() => {});
vis.wireZoom(document);
boot();
