// Static, read-only build. There is no server: content comes from /data/*.json,
// and your progress (read marks, ratings, bookmarks, notes, ticks, settings) stays
// in this browser's localStorage. Nothing is sent anywhere.
import * as srs from "./srs.js";

const QUEUE_KEY = "prep.pendingReviews";
const DEVICE_KEY = "prep.device";
const LS = "iw.explorer.";
const DEFAULT_SETTINGS = { new_per_day: 10, mock_minutes: 3, mock_count: 5, read_aloud: false };

export class AuthError extends Error {}

const ls = {
  get: (k, d) => { try { const v = localStorage.getItem(LS + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set: (k, v) => localStorage.setItem(LS + k, JSON.stringify(v)),
};
const cache = new Map();
async function json(path) {
  if (!cache.has(path)) {
    cache.set(path, fetch(path).then((r) => { if (!r.ok) throw new Error("Not found"); return r.json(); }));
  }
  try { return await cache.get(path); } catch (e) { cache.delete(path); throw e; }
}
const enc = (s) => s.split("/").map(encodeURIComponent).join("/");
const nowTs = () => new Date().toISOString().replace(/\.\d+Z$/, "Z");

function localDay(iso, tz) {
  const d = new Date(Date.parse(iso) + tz * 60000);
  return d.toISOString().slice(0, 10);
}

function progress(tz) {
  const log = ls.get("reviews", []);
  const activity = {};
  for (const r of log) { const k = localDay(r.reviewed_at, tz); activity[k] = (activity[k] || 0) + 1; }
  const today = localDay(nowTs(), tz);
  let streak = 0;
  let day = new Date(today + "T00:00:00Z");
  if (!activity[today]) day = new Date(day.getTime() - 86400000);
  while (activity[day.toISOString().slice(0, 10)]) { streak++; day = new Date(day.getTime() - 86400000); }
  return {
    cards: ls.get("cards", {}), bookmarks: ls.get("bookmarks", []), read: ls.get("read", []), checks: ls.get("checks", []),
    personal_notes: Object.keys(ls.get("pnotes", {})), activity, streak, reviewed_today: activity[today] || 0,
    total_reviews: log.length, settings: { ...DEFAULT_SETTINGS, ...ls.get("settings", {}) }, mocks: ls.get("mocks", []).slice(0, 10),
    server_time: nowTs(),
  };
}

function search(docs, query, limit = 30) {
  const terms = (query.toLowerCase().match(/\w+/g) || []);
  if (!terms.length) return [];
  const out = [];
  for (const doc of docs) {
    const title = doc.title.toLowerCase(), tags = (doc.tags || "").toLowerCase(), body = doc.body.toLowerCase();
    let score = 0;
    for (const t of terms) {
      const inT = title.includes(t), inG = tags.includes(t), hits = body.split(t).length - 1;
      if (!(inT || inG || hits)) { score = 0; break; }
      score += 10 * inT + 4 * inG + Math.min(hits, 5);
    }
    if (title.includes(query.toLowerCase().trim())) score += 15;
    if (score) {
      const pos = body.indexOf(terms[0]); const start = Math.max(0, pos - 60);
      const { body: _b, ...rest } = doc;
      out.push({ ...rest, score, snippet: (start ? "…" : "") + doc.body.slice(start, start + 180) + "…" });
    }
  }
  return out.sort((a, b) => b.score - a.score).slice(0, limit);
}

async function GET(url) {
  const u = new URL(url, location.origin);
  const p = decodeURIComponent(u.pathname);
  if (p === "/api/me") return { ok: true, auth_disabled: true };
  if (p === "/api/content") return json("/data/content.json");
  if (p === "/api/progress") return progress(+(u.searchParams.get("tz_offset") || 0));
  if (p === "/api/handbook") return json("/data/handbook.json");
  if (p === "/api/search") return { results: search(await json("/data/search.json"), (u.searchParams.get("q") || "").slice(0, 200)) };
  let m;
  if ((m = p.match(/^\/api\/notes\/(.+)$/))) return { ...(await json(`/data/notes/${encodeURIComponent(m[1])}.json`)), personal_note: ls.get("pnotes", {})[m[1]] || "" };
  if ((m = p.match(/^\/api\/sims\/(.+)$/))) return json(`/data/sims/${encodeURIComponent(m[1])}.json`);
  if ((m = p.match(/^\/api\/doc\/(.+)$/))) return json(`/data/doc/${enc(m[1])}.json`);
  if ((m = p.match(/^\/api\/handbook\/page\/(.+)$/))) return { ...(await json(`/data/hb/${enc(m[1])}.json`)), personal_note: ls.get("pnotes", {})["hb:" + m[1]] || "" };
  throw new Error("Not available in this version");
}

function toggle(list, id, on) { const s = new Set(list); on ? s.add(id) : s.delete(id); return [...s]; }

async function WRITE(method, url, body) {
  const p = decodeURIComponent(new URL(url, location.origin).pathname);
  let m;
  if ((m = p.match(/^\/api\/read\/(.+)$/))) { const r = toggle(ls.get("read", []), m[1], body.on); ls.set("read", r); return { read: r }; }
  if ((m = p.match(/^\/api\/bookmarks\/(.+)$/))) { const b = toggle(ls.get("bookmarks", []), m[1], body.on); ls.set("bookmarks", b); return { bookmarks: b }; }
  if ((m = p.match(/^\/api\/handbook\/checks\/(.+)$/))) { const c = toggle(ls.get("checks", []), m[1], body.on); ls.set("checks", c); return { checks: c }; }
  if ((m = p.match(/^\/api\/personal-notes\/(.+)$/))) { const n = ls.get("pnotes", {}); if (body.body) n[m[1]] = body.body; else delete n[m[1]]; ls.set("pnotes", n); return { ok: true }; }
  if ((m = p.match(/^\/api\/cards\/(.+)$/)) && method === "DELETE") {
    const c = ls.get("cards", {}); delete c[m[1]]; ls.set("cards", c);
    ls.set("reviews", ls.get("reviews", []).filter((r) => r.card_id !== m[1])); return { ok: true };
  }
  if (p === "/api/settings") { const s = { ...ls.get("settings", {}), ...body }; ls.set("settings", s); return { ...DEFAULT_SETTINGS, ...s }; }
  if (p === "/api/mock-sessions") { ls.set("mocks", [body, ...ls.get("mocks", [])].slice(0, 50)); return { ok: true }; }
  if (p === "/api/reviews") return applyReviews(body.reviews || []);
  if (p === "/api/login" || p === "/api/logout") return { ok: true };
  if (p === "/api/admin/reload") return { version: "static", notes: 0, vocab: 0, git: "static build" };
  throw new Error("Not available in this version");
}

function applyReviews(reviews) {
  const log = ls.get("reviews", []);
  const seen = new Set(log.map((r) => r.id));
  for (const r of reviews) if (!seen.has(r.id)) log.push(r);
  log.sort((a, b) => a.reviewed_at.localeCompare(b.reviewed_at));
  const cards = {};
  for (const r of log) cards[r.card_id] = srs.step(cards[r.card_id], r.rating, new Date(r.reviewed_at));
  ls.set("reviews", log.slice(-5000));
  ls.set("cards", cards);
  return { cards, skipped: [] };
}

export async function request(method, url, body) {
  return method === "GET" ? GET(url) : WRITE(method, url, body);
}

export const get = (url) => request("GET", url);
export const put = (url, body) => request("PUT", url, body);
export const post = (url, body) => request("POST", url, body);
export const del = (url) => request("DELETE", url);

export function uuid() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
}

export function deviceName() {
  let name = localStorage.getItem(DEVICE_KEY);
  if (!name) { name = "this browser"; localStorage.setItem(DEVICE_KEY, name); }
  return name;
}

export function pending() {
  try { return JSON.parse(localStorage.getItem(QUEUE_KEY)) || []; } catch { return []; }
}

export function queueReview(review) {
  const list = pending();
  list.push({ ...review, id: uuid(), device: deviceName(), reviewed_at: nowTs() });
  localStorage.setItem(QUEUE_KEY, JSON.stringify(list));
}

export function flush() {
  const list = pending();
  const res = applyReviews(list);
  localStorage.setItem(QUEUE_KEY, "[]");
  return Promise.resolve(res);
}
