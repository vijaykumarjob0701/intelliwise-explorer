// Animated concept simulations.
//
// A scene (a *.sim.json file in an area's assets folder) describes a small world of actors
// (boxes, databases, lists, bar charts, grids of cores, a vector space, sequence-diagram lanes)
// and a list of steps. The scene stays on screen the whole time. Each step changes it:
// things appear, light up, move, reorder, fill up, and "packets" travel along arrows to show
// what is being sent where. The explanation for each step sits next to the picture, and
// highlighted words in it point at the parts of the picture they talk about.
//
// Everything is drawn with SVG and animated with CSS transitions plus requestAnimationFrame.

const NS = "http://www.w3.org/2000/svg";
const COLORS = ["blue", "green", "amber", "violet", "red", "gray", "teal", "pink"];
const reduceMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const el = (tag, attrs = {}, parent = null) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== null) e.setAttribute(k, v);
  if (parent) parent.appendChild(e);
  return e;
};
const textW = (s, px = 13) => String(s).length * px * 0.56;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Wraps text into lines of at most `w` pixels (rough width estimate is fine for labels).
function wrap(text, w, px = 13) {
  const words = String(text ?? "").split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = "";
  for (const word of words) {
    const next = cur ? `${cur} ${word}` : word;
    if (cur && textW(next, px) > w) { lines.push(cur); cur = word; } else cur = next;
  }
  if (cur) lines.push(cur);
  return lines.length ? lines : [""];
}

function setLines(textEl, lines, lineH) {
  textEl.textContent = "";
  const x = textEl.getAttribute("x");
  lines.forEach((line, i) => {
    const t = el("tspan", { x, dy: i === 0 ? 0 : lineH }, textEl);
    t.textContent = line;
  });
}

// Small markdown for step text: **bold**, *italic*, `code`, and [words](#actor-id) which
// highlights an actor when hovered.
export function stepHtml(s) {
  return esc(s)
    .replace(/\[([^\]]+)\]\(#([\w-]+)\)/g, '<mark class="sim-ref" data-ref="$2" tabindex="0">$1</mark>')
    .replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>")
    .replace(/\*([^*]+)\*/g, "<i>$1</i>")
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\n\n/g, "</p><p>");
}

// ---------------------------------------------------------------- geometry

function center(b) { return { x: b.x + b.w / 2, y: b.y + b.h / 2 }; }

// Point on the border of box b, on the line from its centre towards p.
function anchor(b, p) {
  const c = center(b);
  const dx = p.x - c.x, dy = p.y - c.y;
  if (!dx && !dy) return c;
  const t = Math.min(dx ? (b.w / 2) / Math.abs(dx) : Infinity, dy ? (b.h / 2) / Math.abs(dy) : Infinity);
  return { x: c.x + dx * t, y: c.y + dy * t };
}

function edgePath(a, b, { curve = 0, via = null, gap = 4 } = {}) {
  if (via?.length) {
    const p0 = anchor(a, via[0]), p1 = anchor(b, via[via.length - 1]);
    return `M${p0.x},${p0.y} ` + via.map((v) => `L${v.x},${v.y}`).join(" ") + ` L${p1.x},${p1.y}`;
  }
  const ca = center(a), cb = center(b);
  let p0 = anchor(a, cb), p1 = anchor(b, ca);
  const len = Math.hypot(p1.x - p0.x, p1.y - p0.y) || 1;
  const ux = (p1.x - p0.x) / len, uy = (p1.y - p0.y) / len;
  p0 = { x: p0.x + ux * gap, y: p0.y + uy * gap };
  p1 = { x: p1.x - ux * gap, y: p1.y - uy * gap };
  if (!curve) return `M${p0.x},${p0.y} L${p1.x},${p1.y}`;
  const mx = (p0.x + p1.x) / 2 - uy * curve, my = (p0.y + p1.y) / 2 + ux * curve;
  return `M${p0.x},${p0.y} Q${mx},${my} ${p1.x},${p1.y}`;
}

const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

// ---------------------------------------------------------------- actor renderers
//
// Each renderer: create(actor, ctx) -> <g>, apply(g, actor, state, ctx, animate) -> ms of animation,
// bounds(actor, state) -> {x, y, w, h} used for arrows and packets.

const boxBounds = (a, s) => ({ x: s.x ?? a.x, y: s.y ?? a.y, w: a.w ?? 120, h: a.h ?? 54 });

function place(g, x, y) { g.style.transform = `translate(${x}px, ${y}px)`; }

function setText(t, value, animate) {
  if (t.textContent === String(value ?? "")) return;
  t.textContent = value ?? "";
  if (animate) { t.classList.remove("flash"); void t.getBBox?.(); t.classList.add("flash"); }
}

// Text that is wider than its box is made smaller (down to 75%), then squeezed, so it never
// spills over the border. Needs the SVG on screen to measure; when it is not, nothing changes.
function fitText(t, maxW) {
  if (!t || !t.textContent || maxW <= 0) return;
  t.dataset.fit = maxW;
  t.style.fontSize = "";
  t.removeAttribute("textLength");
  t.removeAttribute("lengthAdjust");
  let w = 0;
  try { w = t.getComputedTextLength(); } catch { return; }
  if (!w || w <= maxW) return;
  const base = parseFloat(getComputedStyle(t).fontSize) || 12;
  const size = Math.max(base * 0.75, base * (maxW / w));
  t.style.fontSize = `${size.toFixed(2)}px`;
  try { w = t.getComputedTextLength(); } catch { return; }
  if (w > maxW) { t.setAttribute("textLength", maxW); t.setAttribute("lengthAdjust", "spacingAndGlyphs"); }
}

const R = {};

R.box = {
  bounds: boxBounds,
  create(a) {
    const w = a.w ?? 120, h = a.h ?? 54;
    const g = el("g", { class: `a a-box c-${a.color || "gray"}` });
    el("rect", { class: "shape", width: w, height: h, rx: a.round ?? 12 }, g);
    const hasSub = a.sub !== undefined;
    const lbl = el("text", { class: "lbl", x: w / 2, y: hasSub ? h / 2 - 3 : h / 2 + 5, "text-anchor": "middle" }, g);
    lbl.textContent = (a.icon ? a.icon + " " : "") + (a.label || "");
    const sub = el("text", { class: "sub", x: w / 2, y: h / 2 + 14, "text-anchor": "middle" }, g);
    sub.textContent = a.sub || "";
    const badge = el("g", { class: "badge" }, g);
    el("rect", { class: "badge-bg", rx: 9, height: 18, y: -9 }, badge);
    el("text", { class: "badge-t", y: 4, "text-anchor": "middle" }, badge);
    return g;
  },
  apply(g, a, s, ctx, animate) {
    const b = boxBounds(a, s);
    place(g, b.x, b.y);
    const color = s.color || a.color || "gray";
    COLORS.forEach((c) => g.classList.toggle(`c-${c}`, c === color));
    setText(g.querySelector(".lbl"), (a.icon ? a.icon + " " : "") + (s.label ?? a.label ?? ""), animate);
    setText(g.querySelector(".sub"), s.sub ?? a.sub ?? "", animate);
    // a cylinder (store) has less room at its curved sides
    const room = b.w - (g.classList.contains("a-store") ? 16 : 12);
    fitText(g.querySelector(".lbl"), room);
    fitText(g.querySelector(".sub"), room);
    const badge = g.querySelector(".badge");
    const bt = s.badge || "";
    badge.style.display = bt ? "" : "none";
    if (bt) {
      const t = badge.querySelector(".badge-t");
      setText(t, bt, animate);
      const bw = textW(bt, 11) + 16;
      badge.querySelector(".badge-bg").setAttribute("width", bw);
      badge.querySelector(".badge-bg").setAttribute("x", -bw / 2);
      badge.setAttribute("transform", `translate(${b.w - bw / 2 - 10}, 0)`);
      badge.setAttribute("class", `badge tone-${s.badgeTone || "dark"}`);
    }
    g.classList.toggle("is-busy", !!s.busy);
    g.classList.toggle("is-locked", !!s.locked);
    g.classList.toggle("is-error", !!s.error);
    return 0;
  },
};

R.store = {
  bounds: boxBounds,
  create(a) {
    const w = a.w ?? 120, h = a.h ?? 70, ry = 9;
    const g = el("g", { class: `a a-box a-store c-${a.color || "gray"}` });
    el("path", { class: "shape", d: `M0,${ry} a${w / 2},${ry} 0 0 1 ${w},0 v${h - 2 * ry} a${w / 2},${ry} 0 0 1 ${-w},0 z` }, g);
    el("path", { class: "rim", d: `M0,${ry} a${w / 2},${ry} 0 0 0 ${w},0` }, g);
    const lbl = el("text", { class: "lbl", x: w / 2, y: h / 2 + 4, "text-anchor": "middle" }, g);
    lbl.textContent = (a.icon ? a.icon + " " : "") + (a.label || "");
    const sub = el("text", { class: "sub", x: w / 2, y: h / 2 + 20, "text-anchor": "middle" }, g);
    sub.textContent = a.sub || "";
    const badge = el("g", { class: "badge" }, g);
    el("rect", { class: "badge-bg", rx: 9, height: 18, y: -9 }, badge);
    el("text", { class: "badge-t", y: 4, "text-anchor": "middle" }, badge);
    return g;
  },
  apply: (...args) => R.box.apply(...args),
};

R.chip = {
  bounds(a, s) {
    const text = s.text ?? a.text ?? "";
    const w = a.w ?? textW(text, 12.5) + 24;
    return { x: (s.x ?? a.x) - w / 2, y: (s.y ?? a.y) - 13, w, h: 26 };
  },
  create(a) {
    const g = el("g", { class: `a a-chip c-${a.color || "blue"}` });
    el("rect", { class: "shape", height: 26, y: -13, rx: 13 }, g);
    el("text", { class: "chip-t", y: 4.5, "text-anchor": "middle" }, g);
    return g;
  },
  apply(g, a, s, ctx, animate) {
    const text = s.text ?? a.text ?? "";
    const w = a.w ?? textW(text, 12.5) + 24;
    place(g, s.x ?? a.x, s.y ?? a.y);
    const r = g.querySelector("rect");
    r.setAttribute("width", w);
    r.setAttribute("x", -w / 2);
    setText(g.querySelector("text"), text, animate);
    const color = s.color || a.color || "blue";
    COLORS.forEach((c) => g.classList.toggle(`c-${c}`, c === color));
    g.classList.toggle("is-struck", !!s.struck);
    return 0;
  },
};

R.text = {
  bounds(a, s) {
    const w = a.w ?? textW(s.text ?? a.text ?? "", a.size || 13);
    const x = s.x ?? a.x, anchorX = a.anchor === "middle" ? x - w / 2 : a.anchor === "end" ? x - w : x;
    return { x: anchorX, y: (s.y ?? a.y) - (a.size || 13), w, h: (a.size || 13) * 1.6 };
  },
  create(a) {
    const g = el("g", { class: `a a-text tone-${a.tone || "ink"} size-${a.size || 13}` });
    el("text", { x: 0, y: 0, "text-anchor": a.anchor || "start", style: `font-size:${a.size || 13}px` }, g);
    return g;
  },
  apply(g, a, s, ctx, animate) {
    place(g, s.x ?? a.x, s.y ?? a.y);
    const t = g.querySelector("text");
    const value = s.text ?? a.text ?? "";
    if (t.dataset.v === value) return 0;
    t.dataset.v = value;
    const px = a.size || 13;
    const lines = a.w ? wrap(value, a.w, px) : [value];
    if (s.typewriter && animate && !reduceMotion()) {
      // types the text out, like a model streaming tokens. Until it finishes, the text counts
      // as not written, so skipping ahead still shows the full sentence.
      t.dataset.v = "";
      const total = value.length;
      const speed = s.typewriter === true ? 28 : s.typewriter;
      let i = 0;
      const tick = () => {
        i = Math.min(total, i + 2);
        const part = value.slice(0, i);
        setLines(t, a.w ? wrap(part, a.w, px) : [part], px * 1.35);
        if (i < total) ctx.timers.push(setTimeout(tick, speed));
        else t.dataset.v = value;
      };
      tick();
      return Math.ceil(total / 2) * speed;
    }
    setLines(t, lines, px * 1.35);
    if (animate) { t.classList.remove("flash"); void t.getBBox?.(); t.classList.add("flash"); }
    return 0;
  },
};

R.zone = {
  bounds: (a, s) => ({ x: a.x, y: a.y, w: a.w, h: a.h }),
  create(a) {
    const g = el("g", { class: `a a-zone c-${a.color || "gray"}` });
    el("rect", { class: "shape", width: a.w, height: a.h, rx: 16 }, g);
    const t = el("text", { class: "zone-t", x: 14, y: 20 }, g);
    t.textContent = a.label || "";
    return g;
  },
  apply(g, a, s) { place(g, a.x, a.y); return 0; },
};

// A list of rows (documents, chunks, search results, prompt parts). Rows can be re-ordered
// (they slide), highlighted, dropped (struck out), and get a tag on the right.
R.list = {
  bounds(a, s) {
    const n = (s.order || a.items.map((i) => i.id)).length;
    return { x: a.x, y: a.y, w: a.w, h: (a.title ? 26 : 0) + n * (a.rowH || 30) + 8 };
  },
  create(a) {
    const g = el("g", { class: `a a-list c-${a.color || "gray"}` });
    el("rect", { class: "frame", width: a.w, rx: 12 }, g);
    if (a.title) {
      const t = el("text", { class: "list-title", x: 12, y: 18 }, g);
      t.textContent = a.title;
    }
    const rows = el("g", { class: "rows" }, g);
    for (const item of a.items) {
      const r = el("g", { class: "row", "data-row": item.id }, rows);
      el("rect", { class: "row-bg", x: 6, width: a.w - 12, height: (a.rowH || 30) - 5, rx: 7 }, r);
      const t = el("text", { class: "row-t", x: 14, y: (a.rowH || 30) / 2 + 2 }, r);
      t.textContent = item.text;
      el("text", { class: "row-tag", x: a.w - 14, y: (a.rowH || 30) / 2 + 2, "text-anchor": "end" }, r);
      el("line", { class: "row-strike", x1: 12, x2: a.w - 12, y1: (a.rowH || 30) / 2 - 2, y2: (a.rowH || 30) / 2 - 2 }, r);
    }
    return g;
  },
  apply(g, a, s, ctx, animate) {
    place(g, a.x, a.y);
    fitText(g.querySelector(":scope > .list-title"), (a.w || 200) - 20);
    const rowH = a.rowH || 30, top = a.title ? 26 : 6;
    const order = s.order || a.items.map((i) => i.id);
    const rows = s.rows || {};
    if (!order.length) g.classList.add("is-hidden");
    g.querySelector(".frame").setAttribute("height", top + order.length * rowH + 4);
    for (const r of g.querySelectorAll(".row")) {
      const id = r.dataset.row;
      const idx = order.indexOf(id);
      const st = rows[id] || {};
      r.classList.toggle("is-gone", idx < 0);
      if (idx >= 0) r.style.transform = `translate(0px, ${top + idx * rowH}px)`;
      r.setAttribute("class", `row ${idx < 0 ? "is-gone" : ""} ${st.state ? "st-" + st.state : ""}`);
      const item = a.items.find((i) => i.id === id);
      setText(r.querySelector(".row-t"), st.text ?? item.text, animate);
      setText(r.querySelector(".row-tag"), st.tag ?? item.tag ?? "", animate);
    }
    return 0;
  },
};

// Horizontal bar chart: one bar per item, values 0..max. Used for probabilities and sizes.
R.bars = {
  bounds(a) {
    const rowH = a.rowH || 34;
    return { x: a.x, y: a.y, w: a.w, h: (a.title ? 24 : 0) + a.items.length * rowH };
  },
  create(a) {
    const g = el("g", { class: `a a-bars c-${a.color || "blue"}` });
    const rowH = a.rowH || 34, top = a.title ? 24 : 0, labelW = a.labelW ?? 90, valueW = a.valueW ?? 54;
    if (a.title) { const t = el("text", { class: "list-title", x: 0, y: 14 }, g); t.textContent = a.title; }
    const trackW = a.w - labelW - valueW;
    a.items.forEach((item, i) => {
      const r = el("g", { class: "bar", "data-i": i, transform: `translate(0, ${top + i * rowH})` }, g);
      const t = el("text", { class: "bar-l", x: labelW - 10, y: rowH / 2 + 3, "text-anchor": "end" }, r);
      t.textContent = item.label;
      el("rect", { class: "bar-track", x: labelW, y: 5, width: trackW, height: rowH - 12, rx: 6 }, r);
      el("rect", { class: "bar-fill", x: labelW, y: 5, width: trackW, height: rowH - 12, rx: 6 }, r);
      el("text", { class: "bar-v", x: labelW + trackW + 8, y: rowH / 2 + 3 }, r);
      el("text", { class: "bar-note", x: labelW + trackW - 8, y: rowH / 2 + 3, "text-anchor": "end" }, r);
    });
    el("line", { class: "bar-mark", y1: top - 4, y2: top + a.items.length * rowH }, g);
    return g;
  },
  apply(g, a, s, ctx, animate) {
    place(g, a.x, a.y);
    const values = s.values || a.items.map((i) => i.value);
    const states = s.states || [];
    const notes = s.notes || [];
    const max = s.max ?? a.max ?? 1;
    const fmt = (v) => (a.format === "pct" ? `${Math.round(v * 100)}%` : a.format === "raw" ? String(v) : Number(v).toFixed(2));
    g.querySelectorAll(".bar").forEach((r, i) => {
      const v = Math.max(0, values[i] ?? 0);
      r.querySelector(".bar-fill").style.transform = `scaleX(${Math.max(0.002, Math.min(1, v / max))})`;
      setText(r.querySelector(".bar-v"), s.valueText?.[i] ?? fmt(v), animate);
      setText(r.querySelector(".bar-note"), notes[i] || "", animate);
      r.setAttribute("class", `bar ${states[i] ? "st-" + states[i] : ""}`);
    });
    const mark = g.querySelector(".bar-mark");
    if (s.mark !== undefined && s.mark !== null) {
      const labelW = a.labelW ?? 90, trackW = a.w - labelW - (a.valueW ?? 54);
      mark.style.opacity = 1;
      mark.setAttribute("x1", labelW + trackW * Math.min(1, s.mark / max));
      mark.setAttribute("x2", labelW + trackW * Math.min(1, s.mark / max));
    } else mark.style.opacity = 0;
    return 0;
  },
};

// A grid of cells: CPU or GPU cores, a matrix of weights, or units of work.
// `lit` lights the first N cells; `fill` lights them in rounds (`per` cells per round), with an
// optional counter written into a text actor, so you can see how many rounds it takes.
R.grid = {
  bounds(a) {
    const c = a.cell || 14, gap = a.gap ?? 3;
    const top = a.label ? 20 : 0;
    return { x: a.x, y: a.y, w: a.cols * (c + gap) - gap, h: top + a.rows * (c + gap) - gap };
  },
  create(a) {
    const g = el("g", { class: `a a-grid c-${a.color || "blue"}` });
    const c = a.cell || 14, gap = a.gap ?? 3, top = a.label ? 20 : 0;
    if (a.label) { const t = el("text", { class: "grid-l", x: 0, y: 13 }, g); t.textContent = a.label; }
    const cells = el("g", { class: "cells" }, g);
    for (let r = 0; r < a.rows; r++) {
      for (let k = 0; k < a.cols; k++) {
        el("rect", { class: "cell", x: k * (c + gap), y: top + r * (c + gap), width: c, height: c, rx: Math.min(4, c / 4) }, cells);
      }
    }
    const lock = el("text", { class: "grid-lock", x: (a.cols * (c + gap)) / 2, y: top + (a.rows * (c + gap)) / 2 + 8, "text-anchor": "middle" }, g);
    lock.textContent = "🔒 frozen";
    return g;
  },
  apply(g, a, s, ctx, animate) {
    place(g, a.x, a.y);
    const cells = [...g.querySelectorAll(".cell")];
    const total = cells.length;
    g.classList.toggle("is-locked", !!s.locked);
    g.classList.toggle("is-flicker", !!s.flicker && !reduceMotion());
    const color = s.color || a.color || "blue";
    COLORS.forEach((c) => g.classList.toggle(`c-${c}`, c === color));
    if (a.label) setText(g.querySelector(".grid-l"), s.label ?? a.label, animate);
    const setLit = (n) => cells.forEach((c, i) => c.classList.toggle("on", i < n));
    const writeClock = (n) => {
      if (!s.fill?.clock) return;
      const t = ctx.actorEl(s.fill.clock)?.querySelector("text");
      if (t) { const v = s.fill.clockText.replace("{n}", n); t.dataset.v = v; setLines(t, [v], 18); }
    };
    if (s.fill) {
      const per = s.fill.per || total, rounds = Math.ceil(total / per), tick = s.fill.tick || 160;
      if (!animate || reduceMotion()) { setLit(total); writeClock(rounds); return 0; }
      setLit(0);
      writeClock(0);
      for (let r = 1; r <= rounds; r++) {
        ctx.timers.push(setTimeout(() => {
          setLit(Math.min(total, r * per));
          writeClock(r);
          cells.slice((r - 1) * per, r * per).forEach((c) => { c.classList.remove("pop"); void c.getBBox?.(); c.classList.add("pop"); });
        }, r * tick * ctx.slow));
      }
      return (rounds + 1) * tick * ctx.slow;
    }
    const lit = s.lit === "all" ? total : s.lit ?? 0;
    setLit(lit);
    return 0;
  },
};

// A 2-D map of points: the "vector space" of an index. A query point drops in, a ring grows,
// and lines connect it to its nearest neighbours.
R.scatter = {
  bounds: (a) => ({ x: a.x, y: a.y, w: a.w, h: a.h }),
  create(a) {
    const g = el("g", { class: `a a-scatter c-${a.color || "violet"}` });
    el("rect", { class: "frame", width: a.w, height: a.h, rx: 14 }, g);
    if (a.label) { const t = el("text", { class: "list-title", x: 12, y: 18 }, g); t.textContent = a.label; }
    const px = (p) => 10 + (p.px / 100) * (a.w - 20), py = (p) => 26 + (p.py / 100) * (a.h - 36);
    el("circle", { class: "ring", r: 0 }, g);
    el("g", { class: "sc-lines" }, g);
    const lines = el("g", { class: "near-lines" }, g);
    for (const p of a.points) {
      el("line", { class: "near-line", "data-to": p.id, x2: px(p), y2: py(p) }, lines);
    }
    for (const p of a.points) {
      const d = el("g", { class: `pt grp-${p.group || "x"} ${p.kind ? "kind-" + p.kind : ""}`, "data-pt": p.id, "data-grp": p.group || "x", transform: `translate(${px(p)}, ${py(p)})` }, g);
      if (p.kind === "centroid") el("rect", { x: -7, y: -7, width: 14, height: 14, rx: 3 }, d);
      else el("circle", { r: 5 }, d);
      if (p.label) { const t = el("text", { class: "pt-l", x: 8, y: 4 }, d); t.textContent = p.label; }
    }
    const q = el("g", { class: "query" }, g);
    el("path", { d: "M0,-9 L2.6,-2.8 9,-2.8 3.8,1.2 5.8,7.6 0,3.8 -5.8,7.6 -3.8,1.2 -9,-2.8 -2.6,-2.8 z" }, q);
    el("text", { class: "pt-l q-l", x: 11, y: -6 }, q);
    g._px = px; g._py = py;
    return g;
  },
  apply(g, a, s, ctx, animate) {
    place(g, a.x, a.y);
    const shown = s.points === undefined ? "all" : s.points;
    g.querySelectorAll(".pt").forEach((p, i) => {
      const on = shown === "all" || (typeof shown === "number" ? i < shown : shown.includes(p.dataset.pt));
      p.classList.toggle("is-hidden", !on);
      p.classList.toggle("is-near", (s.near || []).includes(p.dataset.pt));
      p.classList.toggle("is-dropped", (s.dropped || []).includes(p.dataset.pt));
      p.classList.toggle("is-dim", (s.dimGroups || []).includes(p.dataset.grp));
    });
    // dividing lines, for example LSH's random hyperplanes or a target line on a chart
    const lg = g.querySelector(".sc-lines");
    lg.replaceChildren();
    for (const L of s.lines || []) {
      const ln = el("line", { class: `sc-line tone-${L.tone || "gray"}`, x1: g._px({ px: L.x1 }), y1: g._py({ py: L.y1 }), x2: g._px({ px: L.x2 }), y2: g._py({ py: L.y2 }) }, lg);
      if (L.dashed) ln.classList.add("dashed");
      if (L.label) el("text", { class: `sc-line-t tone-${L.tone || "gray"}`, x: g._px({ px: L.lx ?? L.x2 }), y: g._py({ py: L.ly ?? L.y2 }) - 4, "text-anchor": L.anchor || "end" }, lg).textContent = L.label;
    }
    const q = g.querySelector(".query");
    const ring = g.querySelector(".ring");
    if (s.query) {
      const qp = { x: g._px(s.query), y: g._py(s.query) };
      q.style.transform = `translate(${qp.x}px, ${qp.y}px)`;
      q.classList.add("on");
      setText(q.querySelector("text"), s.query.label || "", animate);
      ring.setAttribute("cx", qp.x);
      ring.setAttribute("cy", qp.y);
      ring.style.r = s.ring ? `${s.ring}px` : "0px";
      ring.setAttribute("r", s.ring || 0);
      g.querySelectorAll(".near-line").forEach((l) => {
        l.setAttribute("x1", qp.x);
        l.setAttribute("y1", qp.y);
        l.classList.toggle("on", (s.near || []).includes(l.dataset.to));
      });
    } else {
      q.classList.remove("on");
      ring.setAttribute("r", 0);
      ring.style.r = "0px";
      g.querySelectorAll(".near-line").forEach((l) => l.classList.remove("on"));
    }
    return 0;
  },
};

// Sequence-diagram lifeline: a header box with a dashed line going down.
R.lane = {
  bounds: (a) => ({ x: a.x - (a.w ?? 130) / 2, y: a.y, w: a.w ?? 130, h: 54 }),
  create(a) {
    const w = a.w ?? 130;
    const g = el("g", { class: `a a-lane c-${a.color || "gray"}` });
    el("line", { class: "life", x1: 0, x2: 0, y1: 54, y2: a.h ?? 380 }, g);
    el("rect", { class: "shape", x: -w / 2, y: 0, width: w, height: 54, rx: 12 }, g);
    const t = el("text", { class: "lbl", x: 0, y: 23, "text-anchor": "middle" }, g);
    t.textContent = (a.icon ? a.icon + " " : "") + a.label;
    const sub = el("text", { class: "sub", x: 0, y: 42, "text-anchor": "middle" }, g);
    sub.textContent = a.sub || "";
    return g;
  },
  apply(g, a, s, ctx, animate) {
    place(g, a.x, a.y);
    setText(g.querySelector(".sub"), s.sub ?? a.sub ?? "", animate);
    g.classList.toggle("is-error", !!s.error);
    return 0;
  },
};

// A message between two lanes at height y. When it appears, a packet travels across and the
// arrow is drawn behind it. "lost" messages stop half way with a red cross.
R.msg = {
  bounds(a, s, ctx) {
    const from = ctx.actor(a.from), to = ctx.actor(a.to);
    const x1 = Math.min(from.x, to.x), x2 = Math.max(from.x, to.x);
    return { x: x1, y: a.y - 10, w: x2 - x1, h: 20 };
  },
  create(a, ctx) {
    const from = ctx.actor(a.from), to = ctx.actor(a.to);
    const dir = to.x > from.x ? 1 : -1;
    const x1 = from.x + dir * 4, x2 = a.lost ? (from.x + to.x) / 2 : to.x - dir * 6;
    const g = el("g", { class: `a a-msg c-${a.color || "blue"} ${a.lost ? "is-lost" : ""} ${a.dashed ? "is-dashed" : ""} ${a.payload ? "has-payload" : ""}` });
    el("line", { class: "m-line", x1, x2, y1: a.y, y2: a.y, "marker-end": a.lost ? null : `url(#${ctx.uid}-arrow-${a.color || "blue"})` }, g);
    const t = el("text", { class: "m-t", x: (x1 + (a.lost ? x2 : to.x)) / 2, y: a.y - 8, "text-anchor": "middle" }, g);
    t.textContent = a.label || "";
    if (a.lost) {
      const x = el("text", { class: "m-x", x: x2 + 2, y: a.y + 6, "text-anchor": "middle" }, g);
      x.textContent = "✕";
    }
    if (a.note) {
      const n = el("text", { class: "m-note", x: (x1 + x2) / 2, y: a.y + 16, "text-anchor": "middle" }, g);
      n.textContent = a.note;
    }
    g._len = Math.abs(x2 - x1);
    g._from = { x: x1, y: a.y };
    g._to = { x: x2, y: a.y };
    return g;
  },
  apply(g, a, s, ctx, animate) {
    const line = g.querySelector(".m-line");
    line.style.strokeDasharray = `${g._len}`;
    if (!g._drawn) {
      g._drawn = true;
      if (animate && !reduceMotion()) {
        const dur = (a.dur || 900) * ctx.slow, delay = (a.delay || 0) * ctx.slow;
        line.style.transition = "none";
        line.style.strokeDashoffset = `${g._len}`;
        g.classList.add("drawing", "waiting");
        ctx.packet({ x: g._from.x, y: g._from.y }, { x: g._to.x, y: g._to.y }, { label: a.packet || "", color: a.lost ? "red" : a.color || "blue", dur, delay });
        ctx.timers.push(setTimeout(() => {
          g.classList.remove("waiting");
          line.style.transition = `stroke-dashoffset ${dur}ms cubic-bezier(.65,0,.35,1)`;
          line.style.strokeDashoffset = "0";
        }, delay + 16));
        ctx.timers.push(setTimeout(() => g.classList.remove("drawing"), delay + dur));
        return delay + dur;
      }
      line.style.strokeDashoffset = "0";
    }
    return 0;
  },
  reset(g) { g._drawn = false; },
};

R.edge = {
  create(a, ctx) {
    const g = el("g", { class: `a a-edge ${a.dashed ? "is-dashed" : ""}` });
    el("path", { class: "e-line", "marker-end": a.arrow === false ? null : `url(#${ctx.uid}-arrow-gray)` }, g);
    el("path", { class: "e-flow" }, g);
    const t = el("text", { class: "e-t", "text-anchor": "middle" }, g);
    t.textContent = a.label || "";
    return g;
  },
  apply(g, a, s, ctx) {
    const d = ctx.edgeD(a);
    if (!d) return 0;
    g.querySelector(".e-line").setAttribute("d", d);
    g.querySelector(".e-flow").setAttribute("d", d);
    const p = g.querySelector(".e-line");
    try {
      const len = p.getTotalLength();
      const mid = p.getPointAtLength(len / 2);
      const t = g.querySelector(".e-t");
      t.setAttribute("x", mid.x + (a.labelDx || 0));
      t.setAttribute("y", mid.y - 7 + (a.labelDy || 0));
    } catch { /* not in the DOM yet */ }
    g.querySelector(".e-t").textContent = s.label ?? a.label ?? "";
    return 0;
  },
};

// ---------------------------------------------------------------- concept actors
//
// Text that can be cut into chunks, tables of live numbers, graphs to walk, vector arrows
// on a plane and timelines. These let a scene show the idea itself (how a splitter cuts a
// paragraph, how BM25 adds up, how HNSW hops), not only boxes and arrows.

const CHUNK_TONES = 5;

// Splits a doc's words into chunks. Each chunk is a list of [start, end] word ranges.
//   fixed:     every `size` words, `overlap` words repeated at the start of the next chunk
//   sentence:  whole sentences, packed until the next one would pass `size`
//   structure: one chunk per heading section; a long section is split by sentences and every
//              piece starts with its heading again (shown as shared words)
export function chunkWords(words, cfg) {
  const n = words.length, size = Math.max(1, cfg.size || 40), overlap = Math.max(0, Math.min(size - 1, cfg.overlap || 0));
  const out = [];
  if (cfg.mode === "fixed") {
    let s = 0;
    while (s < n) {
      const e = Math.min(n - 1, s + size - 1);
      out.push([[s, e]]);
      if (e >= n - 1) break;
      s = e + 1 - overlap;
    }
    return out;
  }
  const sentences = [];
  let s0 = 0;
  words.forEach((w, i) => {
    if (w.sentEnd || i === n - 1 || words[i + 1]?.heading !== w.heading || (words[i + 1]?.para !== w.para)) {
      sentences.push([s0, i]);
      s0 = i + 1;
    }
  });
  const pack = (list, prefix = null) => {
    let cur = null;
    const flush = () => { if (cur) out.push(prefix ? [prefix, cur] : [cur]); cur = null; };
    const room = prefix ? size - (prefix[1] - prefix[0] + 1) : size;
    for (const [a, b] of list) {
      if (cur && b - cur[0] + 1 > room) flush();
      cur = cur ? [cur[0], b] : [a, b];
    }
    flush();
  };
  if (cfg.mode === "sentence") { pack(sentences); return out; }
  // structure
  const sections = [];
  for (const sen of sentences) {
    const isHead = words[sen[0]].heading;
    if (isHead || !sections.length) sections.push({ head: isHead ? sen : null, body: [] });
    else sections[sections.length - 1].body.push(sen);
  }
  for (const sec of sections) {
    if (!sec.body.length) { if (sec.head) out.push([sec.head]); continue; }
    if (sec.head) {
      const total = sec.body[sec.body.length - 1][1] - sec.head[0] + 1;
      if (total <= size) { out.push([[sec.head[0], sec.body[sec.body.length - 1][1]]]); continue; }
      pack(sec.body, sec.head);
    } else pack(sec.body);
  }
  return out;
}

function docWords(a) {
  const words = [];
  (a.paragraphs || []).forEach((p, pi) => {
    p.text.split(/\s+/).filter(Boolean).forEach((t) => {
      words.push({ t, heading: !!p.heading, para: pi, col: p.col || 0, sentEnd: /[.!?:;]$/.test(t) && !p.heading });
    });
  });
  return words;
}

R.doc = {
  bounds: (a) => ({ x: a.x, y: a.y, w: a.w, h: a.h }),
  create(a) {
    const g = el("g", { class: `a a-doc c-${a.color || "gray"}` });
    el("rect", { class: "frame", width: a.w, height: a.h, rx: 12 }, g);
    if (a.title) { const t = el("text", { class: "list-title", x: 12, y: 18 }, g); t.textContent = a.title; }
    const px = a.size || 12.5;
    const words = docWords(a);
    const wl = el("g", { class: "words" }, g);
    words.forEach((w, i) => {
      const wg = el("g", { class: `w ${w.heading ? "is-head" : ""}`, "data-i": i }, wl);
      el("rect", { class: "w-bg", rx: 3 }, wg);
      const t = el("text", { class: "w-t", style: `font-size:${px}px` }, wg);
      t.textContent = w.t;
      w.el = wg;
    });
    el("g", { class: "doc-ov" }, g);
    el("path", { class: "doc-path" }, g);
    g._words = words;
    g._lines = [];
    g._px = px;
    return g;
  },
  // Word positions need real text widths, which the browser only knows once the SVG is on the page.
  layout(g, a) {
    const px = g._px, lh = a.lineH || Math.round(px * 1.75), pad = 12, top = (a.title ? 30 : 14) + px;
    const cols = a.columns || 1, gutter = a.gutter || 22, colW = (a.w - 2 * pad - (cols - 1) * gutter) / cols;
    const space = px * 0.42;
    const words = g._words, lines = [];
    const colY = Array(cols).fill(top);
    let prevPara = -1, x = 0, curLine = null;
    words.forEach((w, i) => {
      const t = w.el.querySelector("text");
      let ww;
      try { ww = t.getComputedTextLength(); } catch { ww = 0; }
      if (!ww) ww = textW(w.t, px);
      const cx0 = pad + w.col * (colW + gutter);
      if (w.para !== prevPara) {
        if (prevPara >= 0 && words[i - 1].col === w.col) colY[w.col] += lh * (1 + (a.paraGap ?? 0.35));
        x = 0; curLine = null; prevPara = w.para;
      }
      if (curLine && x + ww > colW) { colY[w.col] += lh; x = 0; curLine = null; }
      if (!curLine) { curLine = { col: w.col, y: colY[w.col], x0: cx0, x1: cx0, words: [] }; lines.push(curLine); }
      t.setAttribute("x", cx0 + x);
      t.setAttribute("y", curLine.y);
      const r = w.el.querySelector("rect");
      r.setAttribute("x", cx0 + x - 2);
      r.setAttribute("y", curLine.y - px - 1);
      r.setAttribute("width", ww + 4);
      r.setAttribute("height", px + 7);
      Object.assign(w, { x: cx0 + x, y: curLine.y, w: ww });
      curLine.words.push(i);
      curLine.x1 = cx0 + x + ww;
      x += ww + space;
    });
    g._lines = lines;
    g._laid = true;
  },
  apply(g, a, s, ctx, animate) {
    place(g, a.x, a.y);
    if (!g._laid && g.isConnected) R.doc.layout(g, a);
    const words = g._words, px = g._px;
    const ov = g.querySelector(".doc-ov");
    ov.replaceChildren();
    const chunks = s.chunks || (s.chunkBy ? chunkWords(words, s.chunkBy) : null);
    const owner = new Map();
    words.forEach((w) => { w.el.setAttribute("class", `w ${w.heading ? "is-head" : ""}`); });
    let midCuts = 0;
    if (chunks) {
      chunks.forEach((ranges, ci) => {
        for (const [st, en] of ranges) {
          for (let i = st; i <= en; i++) {
            const prev = owner.get(i);
            owner.set(i, prev === undefined ? ci : prev);
            const w = words[i];
            w.el.classList.add(`ch${ci % CHUNK_TONES}`);
            if (prev !== undefined && prev !== ci) w.el.classList.add("shared");
          }
        }
        // chunk number at its first body word
        const first = ranges[ranges.length - 1][0];
        const fw = words[ranges[0][0]];
        const badge = el("g", { class: `ch-badge ch${ci % CHUNK_TONES}`, transform: `translate(${fw.x - 4}, ${fw.y - px - 3})` }, ov);
        el("rect", { x: -16, y: -8, width: 22, height: 14, rx: 7 }, badge);
        const bt = el("text", { x: -5, y: 3, "text-anchor": "middle" }, badge);
        bt.textContent = `${ci + 1}`;
        // a cut that is not at the end of a sentence or section breaks a thought in two
        const lastEnd = ranges[ranges.length - 1][1];
        const nxt = words[lastEnd + 1];
        if (nxt && !words[lastEnd].sentEnd && !nxt.heading && nxt.para === words[lastEnd].para) {
          midCuts += 1;
          if (s.showCuts !== false) {
            const lw = words[lastEnd];
            const cut = el("g", { class: "cut", transform: `translate(${lw.x + lw.w + px * 0.16}, ${lw.y - px})` }, ov);
            el("line", { x1: 0, x2: 0, y1: -4, y2: px + 8 }, cut);
            el("text", { x: 0, y: -6, "text-anchor": "middle" }, cut).textContent = "✂";
            void first;
          }
        }
      });
    }
    // highlighted terms (for example the query words in BM25)
    const marks = s.marks || {};
    const markKeys = Object.keys(marks);
    if (markKeys.length) {
      words.forEach((w) => {
        const key = w.t.toLowerCase().replace(/[^\p{L}\p{N}-]/gu, "");
        if (marks[key]) w.el.classList.add("mk", `mk-${marks[key]}`);
      });
    }
    (s.hi || []).forEach((i) => words[i]?.el.classList.add("hi"));
    if (s.dimUnmarked) words.forEach((w) => { if (!w.el.classList.contains("mk")) w.el.classList.add("dim"); });
    // reading order through the lines: "columns" reads each column top to bottom,
    // "rows" reads straight across the page, mixing the columns like a naive PDF parser
    const path = g.querySelector(".doc-path");
    if (s.path) {
      const lines = [...g._lines];
      const order = s.path === "rows"
        ? lines.slice().sort((p, q) => p.y - q.y || p.col - q.col)
        : lines.slice().sort((p, q) => p.col - q.col || p.y - q.y);
      const pts = [];
      for (const l of order) { pts.push([l.x0 - 4, l.y + 6], [l.x1 + 4, l.y + 6]); }
      path.setAttribute("d", "M" + pts.map((p) => p.join(",")).join(" L"));
      path.setAttribute("class", `doc-path on tone-${s.path === "rows" ? "red" : "green"}`);
      const len = path.getTotalLength();
      path.style.strokeDasharray = `${len}`;
      if (animate && !reduceMotion()) {
        path.style.transition = "none";
        path.style.strokeDashoffset = `${len}`;
        requestAnimationFrame(() => {
          path.style.transition = `stroke-dashoffset ${2600 * ctx.slow}ms linear`;
          path.style.strokeDashoffset = "0";
        });
      } else path.style.strokeDashoffset = "0";
    } else path.setAttribute("class", "doc-path");
    if (s.statsTo) {
      const n = chunks ? chunks.length : 0;
      const sizes = chunks ? chunks.map((r) => r.reduce((t, [p, q]) => t + q - p + 1, 0)) : [];
      const txt = (s.statsText || "{n} chunks · {cuts} cut mid-sentence").replace("{n}", n).replace("{cuts}", midCuts)
        .replace("{avg}", sizes.length ? Math.round(sizes.reduce((p, q) => p + q, 0) / sizes.length) : 0);
      ctx.setState(s.statsTo, { text: txt });
    }
    return s.path && animate ? 2600 * ctx.slow : 0;
  },
};

// A table of numbers that can fill in, change and light up cell by cell.
R.table = {
  bounds(a) {
    const rh = a.rowH || 28, w = a.cols.reduce((t, c) => t + (c.w || 80), 0);
    return { x: a.x, y: a.y, w, h: (a.title ? 24 : 0) + rh * (a.rows.length + 1) };
  },
  create(a) {
    const g = el("g", { class: `a a-table c-${a.color || "blue"} ${a.plainHead ? "plain-head" : ""}` });
    const rh = a.rowH || 28, top = a.title ? 24 : 0;
    if (a.title) { const t = el("text", { class: "list-title", x: 0, y: 14 }, g); t.textContent = a.title; }
    const W = a.cols.reduce((t, c) => t + (c.w || 80), 0);
    el("rect", { class: "frame", y: top, width: W, height: rh * (a.rows.length + 1), rx: 10 }, g);
    let x = 0;
    a.cols.forEach((c, ci) => {
      const t = el("text", { class: "th", x: x + (c.align === "left" ? 10 : (c.w || 80) / 2), y: top + rh / 2 + 4, "text-anchor": c.align === "left" ? "start" : "middle" }, g);
      t.textContent = c.label;
      x += c.w || 80;
      void ci;
    });
    a.rows.forEach((row, ri) => {
      let cx = 0;
      const rg = el("g", { class: "tr", "data-r": ri }, g);
      row.forEach((val, ci) => {
        const c = a.cols[ci], w = c.w || 80;
        const cg = el("g", { class: "td", "data-c": ci }, rg);
        el("rect", { class: "td-bg", x: cx + 2, y: top + rh * (ri + 1) + 2, width: w - 4, height: rh - 4, rx: 5 }, cg);
        const t = el("text", { class: `td-t ${ci === 0 ? "first" : ""}`, x: cx + (c.align === "left" ? 10 : w / 2), y: top + rh * (ri + 1) + rh / 2 + 4, "text-anchor": c.align === "left" ? "start" : "middle" }, cg);
        t.textContent = val ?? "";
        cx += w;
      });
    });
    return g;
  },
  apply(g, a, s, ctx, animate) {
    place(g, a.x, a.y);
    fitText(g.querySelector(":scope > .list-title"), R.table.bounds(a).w);
    const cells = s.cells || {}, tones = s.tones || {}, rowTones = s.rowTones || {};
    const visible = s.rowsShown ?? a.rows.length;
    const heat = s.heat;
    // an empty table stays out of the picture until its first row arrives
    if (visible === 0) g.classList.add("is-hidden");
    const rh = a.rowH || 28;
    g.querySelector(".frame").setAttribute("height", rh * (Math.min(visible, a.rows.length) + 1));
    g.querySelectorAll(".tr").forEach((rg) => {
      const r = +rg.dataset.r;
      rg.classList.toggle("is-hidden", r >= visible);
      rg.setAttribute("class", `tr ${r >= visible ? "is-hidden" : ""} ${rowTones[r] ? "tone-" + rowTones[r] : ""}`);
      rg.querySelectorAll(".td").forEach((cg) => {
        const c = +cg.dataset.c, key = `${r},${c}`;
        const val = cells[key] ?? a.rows[r][c] ?? "";
        setText(cg.querySelector("text"), val, animate);
        const tone = tones[key];
        cg.setAttribute("class", `td ${tone ? "tone-" + tone : ""}`);
        const bg = cg.querySelector(".td-bg");
        if (heat && c >= (heat.fromCol ?? 1) && val !== "" && !isNaN(+val)) {
          const f = Math.max(0, Math.min(1, (+val - heat.min) / (heat.max - heat.min)));
          bg.style.fill = `color-mix(in srgb, var(--cs) ${Math.round(8 + f * 70)}%, transparent)`;
        } else bg.style.fill = "";
      });
    });
    return 0;
  },
};

// A graph of nodes and links (for example the layers of an HNSW index). A search path can be
// drawn hop by hop, with a dot travelling along it.
R.graph = {
  bounds: (a) => ({ x: a.x, y: a.y, w: a.w, h: a.h }),
  create(a) {
    const g = el("g", { class: `a a-graph c-${a.color || "violet"}` });
    if (a.frame !== false) el("rect", { class: "frame", width: a.w, height: a.h, rx: 14 }, g);
    for (const L of a.layers || []) {
      const band = el("g", { class: "layer" }, g);
      el("rect", { class: "layer-bg", x: 8, y: L.y, width: a.w - 16, height: L.h, rx: 12 }, band);
      el("text", { class: "layer-t", x: 18, y: L.y + 16 }, band).textContent = L.label;
    }
    const pos = Object.fromEntries(a.nodes.map((n) => [n.id, n]));
    const eg = el("g", { class: "g-edges" }, g);
    for (const [p, q, kind] of a.edges || []) {
      if (!pos[p] || !pos[q]) continue;
      el("line", { class: `g-edge ${kind || ""}`, "data-e": `${p}|${q}`, x1: pos[p].x, y1: pos[p].y, x2: pos[q].x, y2: pos[q].y }, eg);
    }
    el("path", { class: "g-path" }, g);
    for (const n of a.nodes) {
      const ng = el("g", { class: `g-node ${n.tone ? "tone-" + n.tone : ""}`, "data-n": n.id, transform: `translate(${n.x}, ${n.y})` }, g);
      el("circle", { r: n.r || 8 }, ng);
      if (n.label) el("text", { class: "g-l", x: (n.r || 8) + 4, y: 4 }, ng).textContent = n.label;
    }
    const tgt = el("g", { class: "query" }, g);
    el("path", { d: "M0,-9 L2.6,-2.8 9,-2.8 3.8,1.2 5.8,7.6 0,3.8 -5.8,7.6 -3.8,1.2 -9,-2.8 -2.6,-2.8 z" }, tgt);
    el("text", { class: "pt-l q-l", x: 11, y: -6 }, tgt);
    g._pos = pos;
    return g;
  },
  apply(g, a, s, ctx, animate) {
    place(g, a.x, a.y);
    const pos = g._pos;
    const visit = new Set(s.visit || []), found = new Set(s.found || []), shown = s.nodes ? new Set(s.nodes) : null;
    g.querySelectorAll(".g-node").forEach((ng) => {
      const id = ng.dataset.n;
      ng.classList.toggle("is-hidden", shown ? !shown.has(id) : false);
      ng.classList.toggle("visit", visit.has(id));
      ng.classList.toggle("found", found.has(id));
      ng.classList.toggle("cur", s.cur === id);
      ng.classList.toggle("dead", (s.dead || []).includes(id));
    });
    const onEdges = new Set((s.edgesOn || []).map((e) => e.join("|")));
    g.querySelectorAll(".g-edge").forEach((ln) => {
      const [p, q] = ln.dataset.e.split("|");
      ln.classList.toggle("is-hidden", shown ? !(shown.has(p) && shown.has(q)) : false);
      ln.classList.toggle("on", onEdges.has(`${p}|${q}`) || onEdges.has(`${q}|${p}`));
    });
    const tgt = g.querySelector(".query");
    if (s.target) {
      tgt.classList.add("on");
      tgt.style.transform = `translate(${s.target.x}px, ${s.target.y}px)`;
      setText(tgt.querySelector("text"), s.target.label || "", animate);
    } else tgt.classList.remove("on");
    const path = g.querySelector(".g-path");
    const ids = (s.path || []).filter((id) => pos[id]);
    if (ids.length > 1) {
      const d = "M" + ids.map((id) => `${pos[id].x},${pos[id].y}`).join(" L");
      path.setAttribute("d", d);
      path.classList.add("on");
      const len = path.getTotalLength();
      path.style.strokeDasharray = `${len}`;
      if (animate && !reduceMotion()) {
        const dur = Math.max(900, ids.length * 520) * ctx.slow;
        path.style.transition = "none";
        path.style.strokeDashoffset = `${len}`;
        requestAnimationFrame(() => {
          path.style.transition = `stroke-dashoffset ${dur}ms linear`;
          path.style.strokeDashoffset = "0";
        });
        const abs = "M" + ids.map((id) => `${a.x + pos[id].x},${a.y + pos[id].y}`).join(" L");
        ctx.packetPath(abs, { shape: "dot", color: "pink", dur, linear: true });
        return dur;
      }
      path.style.strokeDashoffset = "0";
    } else path.classList.remove("on");
    return 0;
  },
};

// Vectors as arrows from the origin of a small plane. Arrows glide to new positions,
// an arc can show the angle between two of them, and the unit circle can be drawn.
R.vectors = {
  bounds: (a) => ({ x: a.x, y: a.y, w: a.w, h: a.h }),
  create(a, ctx) {
    const g = el("g", { class: `a a-vectors c-${a.color || "blue"}` });
    el("rect", { class: "frame", width: a.w, height: a.h, rx: 14 }, g);
    if (a.title) el("text", { class: "list-title", x: 12, y: 18 }, g).textContent = a.title;
    const [ox, oy] = a.origin || [a.w / 2, a.h / 2];
    el("line", { class: "axis", x1: 10, x2: a.w - 10, y1: oy, y2: oy }, g);
    el("line", { class: "axis", x1: ox, x2: ox, y1: 26, y2: a.h - 10 }, g);
    el("circle", { class: "unit", cx: ox, cy: oy, r: a.scale }, g);
    el("path", { class: "angle" }, g);
    el("text", { class: "angle-t" }, g);
    for (const v of a.vecs) {
      const vg = el("g", { class: `vec c-${v.color || a.color || "blue"}`, "data-v": v.id }, g);
      el("line", { class: "vec-l", x1: ox, y1: oy, x2: ox, y2: oy, "marker-end": `url(#${ctx.uid}-arrow-${v.color || a.color || "blue"})` }, vg);
      el("text", { class: "vec-t" }, vg).textContent = v.label || v.id;
      vg._cur = { vx: 0, vy: 0 };
    }
    g._o = [ox, oy];
    return g;
  },
  apply(g, a, s, ctx, animate) {
    place(g, a.x, a.y);
    const [ox, oy] = g._o, sc = a.scale;
    g.querySelector(".unit").classList.toggle("on", !!s.circle);
    const shown = s.show ? new Set(s.show) : null;
    const target = {};
    let longest = 0;
    for (const v of a.vecs) {
      const vg = g.querySelector(`[data-v="${v.id}"]`);
      const o = (s.vecs || {})[v.id] || {};
      const vx = o.vx ?? v.vx, vy = o.vy ?? v.vy;
      target[v.id] = { vx, vy };
      vg.classList.toggle("is-hidden", shown ? !shown.has(v.id) : false);
      vg.classList.toggle("hi", (s.hi || []).includes(v.id));
      const from = { ...vg._cur }, to = { vx, vy };
      const draw = (p) => {
        const x2 = ox + p.vx * sc, y2 = oy - p.vy * sc;
        const ln = vg.querySelector("line");
        ln.setAttribute("x2", x2);
        ln.setAttribute("y2", y2);
        const t = vg.querySelector("text");
        t.setAttribute("x", x2 + (p.vx >= 0 ? 6 : -6));
        t.setAttribute("y", y2 + (p.vy >= 0 ? -6 : 14));
        t.setAttribute("text-anchor", p.vx >= 0 ? "start" : "end");
        vg._cur = { ...p };
      };
      if (animate && !reduceMotion() && (from.vx !== to.vx || from.vy !== to.vy)) {
        const dur = 900 * ctx.slow;
        longest = Math.max(longest, dur);
        let t0 = null;
        const step = (ts) => {
          t0 ??= ts;
          const k = Math.min(1, (ts - t0) / dur), e = ease(k);
          draw({ vx: from.vx + (to.vx - from.vx) * e, vy: from.vy + (to.vy - from.vy) * e });
          if (k < 1 && g.isConnected) requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      } else draw(to);
    }
    const arc = g.querySelector(".angle"), arcT = g.querySelector(".angle-t");
    if (s.angle) {
      const [p, q] = s.angle.map((id) => target[id]);
      const a1 = Math.atan2(p.vy, p.vx), a2 = Math.atan2(q.vy, q.vx);
      const r = sc * 0.38;
      const large = Math.abs(a2 - a1) > Math.PI ? 1 : 0, sweep = a2 > a1 ? 0 : 1;
      arc.setAttribute("d", `M${ox + r * Math.cos(a1)},${oy - r * Math.sin(a1)} A${r},${r} 0 ${large} ${sweep} ${ox + r * Math.cos(a2)},${oy - r * Math.sin(a2)}`);
      arc.classList.add("on");
      const mid = (a1 + a2) / 2;
      arcT.setAttribute("x", ox + (r + 14) * Math.cos(mid));
      arcT.setAttribute("y", oy - (r + 14) * Math.sin(mid) + 4);
      arcT.textContent = s.angleLabel ?? `${Math.round(Math.abs(a2 - a1) * 180 / Math.PI)}°`;
      arcT.classList.add("on");
    } else { arc.classList.remove("on"); arcT.classList.remove("on"); }
    return longest;
  },
};

// A timeline: one lane per row, bars along a time axis. New bars grow in time order, so you
// can watch what runs in parallel, what waits, and where the idle gaps are.
R.timeline = {
  bounds(a) {
    const lh = a.laneH || 30;
    return { x: a.x, y: a.y, w: a.w, h: (a.title ? 24 : 0) + a.lanes.length * lh + 22 };
  },
  create(a) {
    const g = el("g", { class: `a a-timeline c-${a.color || "blue"}` });
    const lh = a.laneH || 30, top = a.title ? 24 : 0, lw = a.labelW ?? 110;
    if (a.title) el("text", { class: "list-title tl-title", x: 0, y: 14 }, g).textContent = a.title;
    a.lanes.forEach((L, i) => {
      el("rect", { class: "lane-bg", x: lw, y: top + i * lh + 3, width: a.w - lw, height: lh - 6, rx: 6 }, g);
      el("text", { class: "lane-t", x: lw - 10, y: top + i * lh + lh / 2 + 4, "text-anchor": "end" }, g).textContent = L;
    });
    const axisY = top + a.lanes.length * lh + 4;
    el("line", { class: "t-axis", x1: lw, x2: a.w, y1: axisY, y2: axisY }, g);
    const t0 = a.t0 ?? 0, t1 = a.t1 ?? 10;
    for (const tk of a.ticks || []) {
      const x = lw + ((tk - t0) / (t1 - t0)) * (a.w - lw);
      el("line", { class: "t-tick", x1: x, x2: x, y1: axisY, y2: axisY + 4 }, g);
      el("text", { class: "t-tick-t", x, y: axisY + 15, "text-anchor": "middle" }, g).textContent = `${tk}${a.unit || ""}`;
    }
    el("g", { class: "bars" }, g);
    el("line", { class: "t-now", y1: top, y2: axisY }, g);
    return g;
  },
  apply(g, a, s, ctx, animate) {
    place(g, a.x, a.y);
    const lh = a.laneH || 30, top = a.title ? 24 : 0, lw = a.labelW ?? 110;
    const t0 = a.t0 ?? 0, t1 = a.t1 ?? 10, X = (t) => lw + ((t - t0) / (t1 - t0)) * (a.w - lw);
    if (a.title) setText(g.querySelector(".tl-title"), s.title ?? a.title, animate);
    const bars = g.querySelector(".bars");
    const key = JSON.stringify(s.bars || []);
    if (bars.dataset.k === key && !animate) return 0;
    bars.dataset.k = key;
    bars.replaceChildren();
    const playMs = (a.playMs || 2600) * ctx.slow;
    for (const b of s.bars || []) {
      const lane = typeof b.lane === "number" ? b.lane : a.lanes.indexOf(b.lane);
      const bg = el("g", { class: `t-bar c-${b.color || "blue"} ${b.style || ""}` }, bars);
      const x = X(b.s), w = Math.max(3, X(b.e) - X(b.s));
      const r = el("rect", { x, y: top + lane * lh + 5, width: w, height: lh - 10, rx: 5 }, bg);
      if (b.label) el("text", { x: x + w / 2, y: top + lane * lh + lh / 2 + 4, "text-anchor": "middle" }, bg).textContent = b.label;
      if (animate && !reduceMotion()) {
        const delay = ((b.s - t0) / (t1 - t0)) * playMs, dur = Math.max(120, ((b.e - b.s) / (t1 - t0)) * playMs);
        r.style.transformBox = "fill-box";
        r.style.transformOrigin = "0 50%";
        r.animate([{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }], { duration: dur, delay, easing: "linear", fill: "backwards" });
        bg.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 1, delay, fill: "backwards" });
      }
    }
    const now = g.querySelector(".t-now");
    if (s.now !== undefined) { now.setAttribute("x1", X(s.now)); now.setAttribute("x2", X(s.now)); now.classList.add("on"); }
    else now.classList.remove("on");
    return animate ? playMs : 0;
  },
};

// ---------------------------------------------------------------- playgrounds
//
// "Try it yourself" panels. A playground changes the scene from sliders, live.

const PLAYGROUNDS = {
  // Vector memory calculator: count × dimensions × bytes, plus index overhead and replicas,
  // for each number format at once (one bar per format).
  vecmem(scene, api, cfg) {
    const st = { exp: 6, dims: 768, replicas: 1, overhead: 1 };
    const bytes = [4, 2, 1, 1 / 8];
    const gb = (b) => (b >= 1e12 ? `${(b / 1e12).toFixed(2)} TB` : b >= 1e9 ? `${(b / 1e9).toFixed(2)} GB` : `${(b / 1e6).toFixed(0)} MB`);
    const gib = (b) => {
      const v = b / (1024 ** 3);
      return v >= 1024 ? `${(v / 1024).toFixed(2)} TiB` : v >= 1 ? `${v.toFixed(2)} GiB` : `${(b / (1024 ** 2)).toFixed(0)} MiB`;
    };
    const both = (b) => `${gb(b)} (${gib(b)})`;
    const draw = () => {
      const n = 10 ** st.exp, f = (st.overhead ? 1.5 : 1) * st.replicas;
      const vals = bytes.map((b) => n * st.dims * b * f);
      api.setState(cfg.bars, { values: vals, max: vals[0], valueText: vals.map(gb) });
      api.setState(cfg.readout, { text: `${n.toLocaleString("en")} × ${st.dims} dims${st.overhead ? " × 1.5 (index, metadata)" : " (vectors only)"} × ${st.replicas} cop${st.replicas > 1 ? "ies" : "y"}: float32 needs ${both(vals[0])}. GB is decimal (10³); GiB is 1024³.` });
    };
    return {
      html: `
        <label class="sim-slider"><span>Number of vectors <b data-v="exp"></b></span><input type="range" min="4" max="9" step="1" data-k="exp"></label>
        <label class="sim-slider"><span>Dimensions</span><select data-k="dims">${[384, 768, 1024, 1536, 3072].map((d) => `<option ${d === 768 ? "selected" : ""}>${d}</option>`).join("")}</select></label>
        <label class="sim-slider"><span>Copies (replicas) <b data-v="replicas"></b></span><input type="range" min="1" max="3" step="1" data-k="replicas"></label>
        <label class="row small"><input type="checkbox" data-k="overhead" checked> include index and metadata (× 1.5)</label>`,
      start(panel) {
        const sync = () => {
          panel.querySelector('[data-v="exp"]').textContent = (10 ** st.exp).toLocaleString("en");
          panel.querySelector('[data-v="replicas"]').textContent = st.replicas;
          panel.querySelector('[data-k="exp"]').value = st.exp;
          panel.querySelector('[data-k="replicas"]').value = st.replicas;
        };
        panel.addEventListener("input", (e) => {
          const k = e.target.dataset.k;
          if (!k) return;
          st[k] = k === "overhead" ? (e.target.checked ? 1 : 0) : +e.target.value;
          sync();
          draw();
        });
        sync();
        draw();
      },
    };
  },

  // Cut the same document with different splitters and sizes, live.
  chunking(scene, api, cfg) {
    const st = { mode: cfg.mode || "fixed", size: cfg.size || 40, overlap: cfg.overlap || 0 };
    const modes = cfg.modes || ["fixed", "sentence", "structure"];
    const names = { fixed: "Fixed size", sentence: "Sentences", structure: "Structure" };
    const draw = () => api.setState(cfg.doc, { chunkBy: { ...st }, statsTo: cfg.readout, statsText: cfg.statsText });
    return {
      html: `
        <div class="seg" role="group" aria-label="Splitter">${modes.map((m) => `<button type="button" data-mode="${m}">${names[m] || m}</button>`).join("")}</div>
        <label class="sim-slider"><span>Chunk size (words) <b data-v="size"></b></span><input type="range" min="${cfg.min || 10}" max="${cfg.max || 120}" step="5" data-k="size"></label>
        <label class="sim-slider"><span>Overlap (words, fixed size only) <b data-v="overlap"></b></span><input type="range" min="0" max="30" step="1" data-k="overlap"></label>`,
      start(panel) {
        const sync = () => {
          panel.querySelectorAll("[data-mode]").forEach((b) => b.classList.toggle("on", b.dataset.mode === st.mode));
          for (const k of ["size", "overlap"]) { panel.querySelector(`[data-v="${k}"]`).textContent = st[k]; panel.querySelector(`[data-k="${k}"]`).value = st[k]; }
        };
        panel.addEventListener("input", (e) => { const k = e.target.dataset.k; if (k) { st[k] = +e.target.value; sync(); draw(); } });
        panel.addEventListener("click", (e) => { const b = e.target.closest("[data-mode]"); if (b) { st.mode = b.dataset.mode; sync(); draw(); } });
        sync();
        draw();
      },
    };
  },

  // BM25 on a tiny corpus: type a query, move k1 and b, and watch the scores.
  bm25(scene, api, cfg) {
    const tok = (t) => t.toLowerCase().split(/[^\p{L}\p{N}-]+/u).filter(Boolean);
    const docs = cfg.docs.map((d) => tok(d.text));
    const N = docs.length, avgdl = docs.reduce((t, d) => t + d.length, 0) / N;
    const st = { q: cfg.query, k1: cfg.k1 ?? 1.2, b: cfg.b ?? 0.75, lucene: false };
    const draw = () => {
      const terms = [...new Set(tok(st.q))];
      const idf = Object.fromEntries(terms.map((t) => {
        const df = docs.filter((d) => d.includes(t)).length;
        return [t, Math.log(1 + (N - df + 0.5) / (df + 0.5))];
      }));
      const scores = docs.map((d) => terms.reduce((sum, t) => {
        const tf = d.filter((w) => w === t).length;
        const numer = st.lucene ? tf : tf * (st.k1 + 1);
        return sum + (tf ? idf[t] * numer / (tf + st.k1 * (1 - st.b + st.b * d.length / avgdl)) : 0);
      }, 0));
      const max = Math.max(...scores);
      api.setState(cfg.bars, { values: scores, max: Math.max(1, max * 1.1), valueText: scores.map((x) => x.toFixed(2)), states: scores.map((x) => (x === max && x > 0 ? "pick" : "keep")), notes: scores.map(() => "") });
      const marks = Object.fromEntries(terms.map((t, i) => [t, ["blue", "amber", "violet", "green", "pink"][i % 5]]));
      for (const id of cfg.docActors || []) api.setState(id, { marks });
      if (cfg.readout) api.setState(cfg.readout, { text: terms.length ? "IDF: " + terms.map((t) => `${t} ${idf[t].toFixed(2)}`).join(" · ") : "Type some words to search for." });
    };
    return {
      html: `
        <label class="sim-slider"><span>Query</span><input type="text" data-k="q" value="${esc(st.q)}" autocomplete="off"></label>
        <label class="sim-slider"><span>k1: how fast extra repeats stop counting <b data-v="k1"></b></span><input type="range" min="0" max="3" step="0.1" data-k="k1"></label>
        <label class="sim-slider"><span>b: how much long documents are penalised <b data-v="b"></b></span><input type="range" min="0" max="1" step="0.05" data-k="b"></label>
        <label class="sim-slider"><span><input type="checkbox" data-k="lucene"> Lucene 8+ (drop k1+1; same ranking, smaller scores)</span></label>`,
      start(panel) {
        const sync = () => { for (const k of ["k1", "b"]) { panel.querySelector(`[data-v="${k}"]`).textContent = st[k].toFixed(2); panel.querySelector(`[data-k="${k}"]`).value = st[k]; } };
        const onChange = (e) => {
          const k = e.target.dataset.k;
          if (!k) return;
          st[k] = k === "q" ? e.target.value : k === "lucene" ? e.target.checked : +e.target.value;
          sync();
          draw();
        };
        panel.addEventListener("input", onChange);
        panel.addEventListener("change", onChange);
        sync();
        draw();
      },
    };
  },

  // Semantic cache: one similarity threshold decides hits, misses and wrong answers.
  semcache(scene, api, cfg) {
    const st = { t: cfg.threshold ?? 0.9 };
    const draw = () => {
      let hits = 0, wrong = 0;
      const rows = {};
      cfg.items.forEach((it) => {
        const hit = it.sim >= st.t;
        if (hit) { hits += 1; if (!it.same) wrong += 1; }
        rows[it.row] = { state: hit ? (it.same ? "ok" : "drop") : "dim", tag: `${it.sim.toFixed(2)} ${hit ? (it.same ? "hit ✓" : "WRONG hit") : "miss"}` };
      });
      api.setState(cfg.list, { rows });
      const misses = cfg.items.length - hits;
      api.setState(cfg.bars, { values: [hits, misses], max: cfg.items.length, valueText: [`${hits}`, `${misses}`] });
      api.setState(cfg.readout, { text: `Threshold ${st.t.toFixed(2)}: ${hits} served from the cache, ${wrong} of them wrong.` });
    };
    return {
      html: `<label class="sim-slider"><span>Similarity threshold <b data-v="t"></b></span><input type="range" min="0.70" max="0.99" step="0.01" data-k="t"></label>
        <p class="small muted">Lower = more hits, but more questions get someone else's answer. Higher = safer, fewer hits.</p>`,
      start(panel) {
        const sync = () => { panel.querySelector('[data-v="t"]').textContent = st.t.toFixed(2); panel.querySelector('[data-k="t"]').value = st.t; };
        panel.addEventListener("input", (e) => { if (e.target.dataset.k) { st.t = +e.target.value; sync(); draw(); } });
        sync();
        draw();
      },
    };
  },

  // Cosine, dot product and L2 distance between two arrows you can turn and stretch.
  similarity(scene, api, cfg) {
    const A = cfg.a;
    const st = { angle: cfg.angle ?? 40, len: cfg.len ?? 1 };
    const draw = () => {
      // B is drawn st.angle degrees below A, so the slider is "angle between A and B"
      const ax = A[0], ay = A[1];
      const r = Math.atan2(ay, ax) - (st.angle * Math.PI) / 180, bx = Math.cos(r) * st.len, by = Math.sin(r) * st.len;
      const dot = ax * bx + ay * by, na = Math.hypot(ax, ay), nb = st.len;
      const cos = dot / (na * nb), l2 = Math.hypot(ax - bx, ay - by);
      api.setState(cfg.vectors, { vecs: { [cfg.bId]: { vx: bx, vy: by } }, angle: [cfg.aId, cfg.bId], angleLabel: `${st.angle}°` });
      api.setState(cfg.readout, { text: `cosine ${cos.toFixed(2)} · dot ${dot.toFixed(2)} · L2 distance ${l2.toFixed(2)}` });
    };
    return {
      html: `<label class="sim-slider"><span>Angle between A and B <b data-v="angle"></b></span><input type="range" min="0" max="180" step="5" data-k="angle"></label>
        <label class="sim-slider"><span>Length of B <b data-v="len"></b></span><input type="range" min="0.3" max="2.5" step="0.1" data-k="len"></label>
        <p class="small muted">Stretch B: cosine stays the same, dot product and L2 change. That is why normalising matters.</p>`,
      start(panel) {
        const sync = () => { panel.querySelector('[data-v="angle"]').textContent = `${st.angle}°`; panel.querySelector('[data-v="len"]').textContent = st.len.toFixed(1); panel.querySelectorAll("input").forEach((i) => (i.value = st[i.dataset.k])); };
        panel.addEventListener("input", (e) => { const k = e.target.dataset.k; if (k) { st[k] = +e.target.value; sync(); draw(); } });
        sync();
        draw();
      },
    };
  },

  // Temperature, top-k and top-p on a fixed next-token distribution.
  sampling(scene, api, cfg) {
    const base = cfg.probs;
    const tokens = cfg.tokens;
    const st = { t: 1, k: tokens.length, p: 1 };
    const compute = () => {
      const logits = base.map((p) => Math.log(p));
      const scaled = logits.map((l) => l / Math.max(0.05, st.t));
      const m = Math.max(...scaled);
      const ex = scaled.map((l) => Math.exp(l - m));
      const sum = ex.reduce((a, b) => a + b, 0);
      const probs = ex.map((e) => e / sum);
      const order = probs.map((p, i) => [p, i]).sort((a, b) => b[0] - a[0]).map((x) => x[1]);
      const keep = new Set();
      let cum = 0;
      for (const i of order) {
        if (keep.size >= st.k) break;
        if (cum >= st.p - 1e-9 && keep.size > 0) break;
        keep.add(i);
        cum += probs[i];
      }
      const kept = [...keep].reduce((a, i) => a + probs[i], 0);
      return { probs, keep, final: probs.map((p, i) => (keep.has(i) ? p / kept : 0)) };
    };
    const draw = (picked = null) => {
      const r = compute();
      const chips = cfg.chips || {};
      if (chips.t) api.setState(chips.t, { text: `temperature ${st.t.toFixed(1)}`, color: st.t === 1 ? "gray" : "amber" });
      if (chips.k) api.setState(chips.k, { text: st.k >= tokens.length ? "top-k: off" : `top-k ${st.k}`, color: st.k >= tokens.length ? "gray" : "amber" });
      if (chips.p) api.setState(chips.p, { text: st.p >= 1 ? "top-p: off" : `top-p ${st.p.toFixed(2)}`, color: st.p >= 1 ? "gray" : "amber" });
      api.setState(cfg.bars, {
        values: r.probs,
        states: r.probs.map((_, i) => (picked === i ? "pick" : r.keep.has(i) ? "keep" : "cut")),
        notes: r.probs.map((_, i) => (r.keep.has(i) ? "" : "dropped")),
      });
      if (cfg.readout) api.setState(cfg.readout, { text: `Kept ${r.keep.size} of ${tokens.length} tokens. Chance after rescaling: ` + [...r.keep].map((i) => `${tokens[i]} ${Math.round(r.final[i] * 100)}%`).join(", ") });
      return r;
    };
    const html = `
      <label class="sim-slider"><span>Temperature <b data-v="t">1.0</b></span><input type="range" min="0.1" max="2" step="0.1" value="1" data-k="t"></label>
      <label class="sim-slider"><span>Top-k <b data-v="k">${tokens.length}</b></span><input type="range" min="1" max="${tokens.length}" step="1" value="${tokens.length}" data-k="k"></label>
      <label class="sim-slider"><span>Top-p <b data-v="p">1.00</b></span><input type="range" min="0.1" max="1" step="0.05" value="1" data-k="p"></label>
      <div class="row"><button class="btn primary" data-pg="sample">🎲 Sample a token</button><button class="btn" data-pg="reset">Reset</button></div>`;
    return {
      html,
      start(panel) {
        const sync = () => {
          panel.querySelector('[data-v="t"]').textContent = st.t.toFixed(1);
          panel.querySelector('[data-v="k"]').textContent = st.k;
          panel.querySelector('[data-v="p"]').textContent = st.p.toFixed(2);
        };
        panel.addEventListener("input", (e) => {
          const k = e.target.dataset.k;
          if (!k) return;
          st[k] = +e.target.value;
          sync();
          draw();
        });
        panel.addEventListener("click", (e) => {
          const b = e.target.closest("[data-pg]");
          if (!b) return;
          if (b.dataset.pg === "reset") {
            Object.assign(st, { t: 1, k: tokens.length, p: 1 });
            panel.querySelectorAll("input").forEach((i) => (i.value = st[i.dataset.k]));
            sync();
            draw();
            api.setState(cfg.output, { label: cfg.outputText.replace("{token}", "___"), color: "gray" });
            return;
          }
          const r = compute();
          let x = Math.random(), pick = [...r.keep][0];
          for (const i of r.keep) { x -= r.final[i]; if (x <= 0) { pick = i; break; } }
          draw(pick);
          api.flow({ from: cfg.bars, to: cfg.output, label: tokens[pick], color: "green", dur: 700 });
          setTimeout(() => api.setState(cfg.output, { label: cfg.outputText.replace("{token}", tokens[pick]), color: "green" }), 650 * api.slow());
        });
        sync();
        draw();
      },
    };
  },
};

// ---------------------------------------------------------------- the player

let uidCounter = 0;

export function mountSim(host, scene, { compact = false, onStep = null } = {}) {
  const uid = `sim${++uidCounter}`;
  const [W, H] = scene.size || [900, 480];
  const steps = scene.steps;
  const N = steps.length;
  const actors = scene.actors;
  const byId = Object.fromEntries(actors.map((a) => [a.id, a]));
  let speed = Number(localStorage.getItem("prep.simSpeed")) || 1;

  host.classList.add("sim-host");
  host.innerHTML = `
    <div class="sim ${compact ? "compact" : ""}" tabindex="0" aria-roledescription="simulation" aria-label="${esc(scene.title)}">
      <div class="sim-stage"></div>
      <div class="sim-panel">
        <div class="sim-kicker"><span class="sim-count"></span><span class="spacer"></span>${scene.playground ? `<button class="btn ghost small sim-try" data-sim="try">🎛 Try it yourself</button>` : ""}</div>
        <h3 class="sim-title"></h3>
        <div class="sim-text" aria-live="polite"></div>
        <div class="sim-inspect" hidden><div class="si-h"></div><pre class="si-b"></pre></div>
        <div class="sim-pg" hidden></div>
      </div>
      <div class="sim-bar">
        <button class="btn sim-btn" data-sim="prev" title="Previous step (←)" aria-label="Previous step">‹</button>
        <button class="btn primary sim-play" data-sim="play" title="Play / pause (Space)"><span class="lbl">▶ Play</span></button>
        <button class="btn sim-btn" data-sim="next" title="Next step (→)" aria-label="Next step">›</button>
        <div class="sim-timeline" role="tablist" aria-label="Steps">
          ${steps.map((s, i) => `<button class="sim-chip" data-go="${i}" role="tab" title="${esc(s.title)}"><i class="fill"></i><span class="n">${i + 1}</span><span class="t">${esc(s.title)}</span></button>`).join("")}
        </div>
        <button class="btn ghost small sim-speed" data-sim="speed" title="Animation speed">${speed}×</button>
        <button class="btn ghost small sim-full" data-sim="full" title="Full screen (F)" aria-label="Full screen">⛶</button>
      </div>
    </div>`;
  const root = host.querySelector(".sim");
  const stage = root.querySelector(".sim-stage");
  const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, class: "sim-svg", role: "img", "aria-label": scene.title });
  stage.appendChild(svg);
  if (scene.description) el("desc", {}, svg).textContent = scene.description;

  const defs = el("defs", {}, svg);
  for (const c of [...COLORS]) {
    const m = el("marker", { id: `${uid}-arrow-${c}`, viewBox: "0 0 10 10", refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: "auto-start-reverse" }, defs);
    el("path", { d: "M0,0 L10,5 L0,10 z", class: `mk c-${c}` }, m);
  }
  const glow = el("filter", { id: `${uid}-glow`, x: "-30%", y: "-30%", width: "160%", height: "160%" }, defs);
  el("feGaussianBlur", { stdDeviation: 5, result: "b" }, glow);
  const merge = el("feMerge", {}, glow);
  el("feMergeNode", { in: "b" }, merge);
  el("feMergeNode", { in: "SourceGraphic" }, merge);
  svg.style.setProperty("--glow", `url(#${uid}-glow)`);

  const layers = {};
  for (const name of ["zones", "edges", "lanes", "msgs", "actors", "chips", "packets"]) layers[name] = el("g", { class: `layer-${name}` }, svg);
  const layerOf = (a) => ({ zone: "zones", edge: "edges", lane: "lanes", msg: "msgs", chip: "chips" }[a.type] || "actors");

  const els = {};
  const ctx = {
    uid,
    timers: [],
    get slow() { return 1 / speed; },
    actor: (id) => byId[id],
    actorEl: (id) => els[id],
    edgeD: (a) => {
      const fa = byId[a.from], ta = byId[a.to];
      if (!fa || !ta) return null;
      return edgePath(boundsOf(fa), boundsOf(ta), { curve: a.curve, via: a.via });
    },
    packet: (p0, p1, opts) => packet(`M${p0.x},${p0.y} L${p1.x},${p1.y}`, opts),
    packetPath: (d, opts) => packet(d, opts),
    // lets one actor write into another (for example a doc writing its chunk count into a text)
    setState: (id, v) => {
      if (!byId[id]) return;
      state[id] = { ...(state[id] || {}), ...v };
      if (els[id]) R[byId[id].type].apply(els[id], byId[id], state[id], ctx, false);
    },
  };

  let state = {};
  const boundsOf = (a) => (R[a.type].bounds ? R[a.type].bounds(a, state[a.id] || {}, ctx) : { x: a.x, y: a.y, w: 0, h: 0 });

  for (const a of actors) {
    if (!R[a.type]) { console.warn("sim: unknown actor type", a.type); continue; }
    const g = R[a.type].create(a, ctx);
    g.dataset.id = a.id;
    layers[layerOf(a)].appendChild(g);
    els[a.id] = g;
  }

  // One-shot effects (a grid filling up in rounds, text typing out) only play while entering
  // the step that sets them. Afterwards they are replaced by their end result.
  function settle(st, keep = null) {
    for (const [id, v] of Object.entries(st)) {
      if (keep && keep.has(id)) continue;
      if (v.fill) {
        // the counter keeps the final number of rounds
        const a = byId[id];
        if (v.fill.clock && a) {
          const rounds = Math.ceil((a.cols * a.rows) / (v.fill.per || a.cols * a.rows));
          st[v.fill.clock] = { ...(st[v.fill.clock] || {}), text: v.fill.clockText.replace("{n}", rounds) };
        }
        v.lit = "all";
        delete v.fill;
      }
      delete v.typewriter;
    }
  }

  // State after steps 0..k (including each step's "after" part), folded step by step.
  function stateAt(k, { strip = false } = {}) {
    const vis = Object.fromEntries(actors.map((a) => [a.id, !a.hidden]));
    const st = Object.fromEntries(actors.map((a) => [a.id, { ...(a.state || {}) }]));
    for (let i = 0; i <= k; i++) {
      applyPart({ vis, st }, steps[i]);
      applyPart({ vis, st }, steps[i].after);
      if (i < k || strip) settle(st);
    }
    return { vis, st };
  }

  function applyPart(s, p) {
    if (!p) return;
    (p.show || []).forEach((id) => (s.vis[id] = true));
    (p.hide || []).forEach((id) => (s.vis[id] = false));
    for (const [id, v] of Object.entries(p.set || {})) s.st[id] = { ...(s.st[id] || {}), ...JSON.parse(JSON.stringify(v)) };
  }

  // The state at the start of step k: everything before it plus the step's own show/set
  // (but not its "after" part, which comes in when the packets arrive).
  function stateAtStart(k) {
    const s = stateAt(k - 1, { strip: true });
    applyPart(s, steps[k]);
    return s;
  }

  // ---------------- packets

  function packet(d, { label = "", color = "blue", dur = 900, delay = 0, onEnd = null, shape = "pill", linear = false } = {}) {
    const path = el("path", { d, class: "pk-path" }, layers.packets);
    const g = el("g", { class: `pk c-${color} ${shape === "dot" ? "dot" : ""}` }, layers.packets);
    if (shape === "dot" || !label) el("circle", { r: 6 }, g);
    else {
      const w = textW(label, 12) + 20;
      el("rect", { x: -w / 2, y: -12, width: w, height: 24, rx: 12 }, g);
      const t = el("text", { y: 4, "text-anchor": "middle" }, g);
      t.textContent = label;
    }
    g.style.opacity = 0;
    const len = path.getTotalLength();
    const total = reduceMotion() ? 1 : dur;
    let start = null;
    const startAt = () => {
      g.style.opacity = 1;
      const frame = (ts) => {
        if (!g.isConnected) return;
        start ??= ts;
        const t = Math.min(1, (ts - start) / total);
        const pt = path.getPointAtLength((linear ? t : ease(t)) * len);
        g.setAttribute("transform", `translate(${pt.x}, ${pt.y})`);
        if (t < 1) requestAnimationFrame(frame);
        else {
          g.classList.add("arrive");
          ctx.timers.push(setTimeout(() => { g.remove(); path.remove(); }, 260));
          onEnd?.();
        }
      };
      requestAnimationFrame(frame);
    };
    ctx.timers.push(setTimeout(startAt, delay));
    return delay + total;
  }

  // Live counters fed by arriving packets (for example cache hits and misses). Reset every step.
  let tallies = {};
  function bump(t) {
    if (!t || !byId[t.actor]) return;
    const key = `${t.actor}#${t.index ?? ""}`;
    tallies[key] = (tallies[key] || 0) + (t.by ?? 1);
    const n = t.max ? Math.min(t.max, tallies[key]) : tallies[key];
    ctx.setState(t.actor, t.bars
      ? { values: (state[t.actor]?.values || []).map((v, i) => (i === t.index ? n : v)) }
      : { text: t.text.replace("{n}", n) });
    if (t.max && tallies[key] >= t.max && t.fullText) ctx.setState(t.actor, { text: t.fullText });
  }

  function runFlow(f) {
    const slow = ctx.slow;
    const dur = (f.dur || 1000) * slow, delay = (f.delay || 0) * slow;
    let d;
    if (f.edge) {
      const e = byId[f.edge];
      d = ctx.edgeD(e);
      if (f.reverse) {
        const p = el("path", { d }, layers.packets);
        const len = p.getTotalLength();
        const pts = Array.from({ length: 24 }, (_, i) => p.getPointAtLength(len * (1 - i / 23)));
        p.remove();
        d = "M" + pts.map((q) => `${q.x},${q.y}`).join(" L");
      }
    } else {
      d = edgePath(boundsOf(byId[f.from]), boundsOf(byId[f.to]), { curve: f.curve ?? 0 });
    }
    if (!d) return 0;
    const eg = f.edge ? els[f.edge] : null;
    const glow = (at, len) => {
      if (!eg) return;
      ctx.timers.push(setTimeout(() => eg.classList.add("is-flowing", `flow-${f.color || "blue"}`), at));
      ctx.timers.push(setTimeout(() => eg.classList.remove("is-flowing", `flow-${f.color || "blue"}`), at + len + 200));
    };
    const target = f.edge ? byId[f.edge].to : f.to;
    // One packet. A "pattern" gives each packet in turn its own colour, label and counter,
    // so a stream can mix, say, cache hits and misses.
    let k = 0;
    const launch = (at) => {
      const pat = f.pattern ? f.pattern[k % f.pattern.length] : {};
      k += 1;
      return packet(d, {
        label: pat.label ?? f.label, color: pat.color ?? f.color, dur, shape: pat.shape ?? f.shape, delay: at,
        onEnd: () => { hit(pat.to ?? target); bump(pat.tally ?? f.tally); },
      });
    };
    if (f.loop) {
      // continuous traffic until the step changes
      const every = (f.every || 600) * slow;
      const tick = () => { launch(0); ctx.timers.push(setTimeout(tick, every)); };
      ctx.timers.push(setTimeout(tick, delay));
      if (eg) eg.classList.add("is-flowing", `flow-${f.color || "blue"}`);
      return delay + dur + every * Math.max(0, (f.count || 4) - 1);
    }
    const count = f.count || 1;
    let end = 0;
    for (let i = 0; i < count; i++) end = Math.max(end, launch(delay + i * (f.gap || 260) * slow));
    glow(delay, end - delay);
    return end;
  }

  function hit(id) {
    const g = els[id];
    if (!g) return;
    g.classList.remove("hit");
    void g.getBBox?.();
    g.classList.add("hit");
    ctx.timers.push(setTimeout(() => g.classList.remove("hit"), 700));
  }

  // ---------------- applying a step

  function applyState(s, animate, focus = []) {
    state = s.st;
    let longest = 0;
    for (const a of actors) {
      const g = els[a.id];
      if (!g) continue;
      const visible = s.vis[a.id];
      if (!visible && R[a.type].reset) R[a.type].reset(g);
      g.classList.toggle("is-hidden", !visible);
      if (visible || a.type === "edge") longest = Math.max(longest, R[a.type].apply(g, a, s.st[a.id] || {}, ctx, animate && visible) || 0);
      g.classList.toggle("is-focus", focus.includes(a.id));
    }
    root.classList.toggle("has-focus", focus.length > 0);
    return longest;
  }

  let cur = -1, playing = false, playTimer = null, runId = 0;

  function clearTimers() {
    ctx.timers.forEach(clearTimeout);
    ctx.timers.length = 0;
    // anything cut off mid-animation jumps to its end state
    for (const g of Object.values(els)) {
      if (!g.classList.contains("a-msg") || !g._drawn) continue;
      g.classList.remove("waiting", "drawing");
      const line = g.querySelector(".m-line");
      line.style.transition = "none";
      line.style.strokeDashoffset = "0";
    }
    layers.packets.replaceChildren();
    for (const g of Object.values(els)) g.classList.remove("is-flowing", "hit");
  }

  async function go(k, { animate = true } = {}) {
    k = Math.max(0, Math.min(N - 1, k));
    const my = ++runId;
    clearTimers();
    tallies = {};
    const step = steps[k];
    const focus = step.focus || [];
    // Jumping (back, or more than one step ahead): first snap the scene to how it looked
    // just before step k, without animation, so only this step's changes animate.
    if (k !== cur + 1 || cur < 0) {
      for (const a of actors) if (R[a.type].reset) R[a.type].reset(els[a.id]);
      applyState(stateAt(k - 1, { strip: true }), false, []);
    }
    cur = k;
    renderText(step);
    let took = applyState(step.after ? stateAtStart(k) : stateAt(k), animate, focus);
    let flowEnd = 0;
    if (animate) for (const f of step.flow || []) flowEnd = Math.max(flowEnd, runFlow(f));
    took = Math.max(took, flowEnd);
    if (step.after) {
      if (animate) await sleep(flowEnd + 60);
      if (my !== runId) return took;
      const end = stateAt(k);
      settle(end.st, new Set(Object.keys(step.after.set || {})));
      took = Math.max(took, flowEnd + applyState(end, animate, step.after.focus || focus));
    }
    onStep?.(k);
    return took;
  }

  // Message inspector: like a protocol explorer, show what a message actually carries.
  function inspect(id) {
    const box = root.querySelector(".sim-inspect");
    const a = id && byId[id];
    if (!a || !a.payload) { box.hidden = true; return; }
    box.hidden = false;
    box.querySelector(".si-h").textContent = `📦 ${a.label || id}`;
    box.querySelector(".si-b").textContent = a.payload;
    root.querySelectorAll(".a-msg.is-inspected").forEach((m) => m.classList.remove("is-inspected"));
    els[id]?.classList.add("is-inspected");
  }

  function renderText(step) {
    root.querySelector(".sim-count").textContent = `Step ${cur + 1} of ${N}`;
    root.querySelector(".sim-title").textContent = step.title;
    root.querySelector(".sim-text").innerHTML = `<p>${stepHtml(step.text)}</p>`;
    const withPayload = [...(step.show || []), ...(step.after?.show || [])].filter((id) => byId[id]?.payload);
    inspect(step.inspect ?? withPayload[withPayload.length - 1] ?? null);
    root.querySelectorAll(".sim-chip").forEach((c, i) => {
      c.classList.toggle("on", i === cur);
      c.classList.toggle("past", i < cur);
      c.setAttribute("aria-selected", i === cur ? "true" : "false");
      c.querySelector(".fill").style.animation = "none";
    });
    root.querySelector(`.sim-chip[data-go="${cur}"]`)?.scrollIntoView?.({ block: "nearest", inline: "nearest", behavior: "smooth" });
    root.querySelector(".sim-prev, [data-sim=prev]").disabled = cur <= 0;
    root.querySelector("[data-sim=next]").disabled = cur >= N - 1;
    if (!playing) root.querySelector(".sim-play .lbl").textContent = cur >= N - 1 ? "↻ Replay" : "▶ Play";
  }

  // ---------------- autoplay

  function readingMs(step) {
    const words = `${step.title} ${step.text}`.split(/\s+/).length;
    return (1800 + words * 190) / speed;
  }

  async function playFrom(k) {
    stopPlay(false);
    playing = true;
    root.classList.add("is-playing");
    root.querySelector(".sim-play .lbl").textContent = "❚❚ Pause";
    let i = k;
    while (playing && i < N) {
      const took = (await go(i)) || 0;
      if (!playing) break;
      const wait = took + readingMs(steps[i]);
      const chip = root.querySelector(`.sim-chip[data-go="${i}"] .fill`);
      if (chip) { chip.style.animation = "none"; void chip.offsetWidth; chip.style.animation = `simfill ${wait}ms linear forwards`; }
      await new Promise((r) => { playTimer = setTimeout(r, wait); });
      if (!playing) break;
      i += 1;
    }
    stopPlay(i >= N);
  }

  function stopPlay(ended = false) {
    playing = false;
    clearTimeout(playTimer);
    root.classList.remove("is-playing");
    root.querySelectorAll(".sim-chip .fill").forEach((f) => (f.style.animation = "none"));
    root.querySelector(".sim-play .lbl").textContent = ended || cur >= N - 1 ? "↻ Replay" : "▶ Play";
  }

  const api = {
    get step() { return cur + 1; },
    total: N,
    next() { stopPlay(); if (cur >= N - 1) return false; go(cur + 1); return true; },
    prev() { stopPlay(); go(cur - 1); },
    reset() { stopPlay(); go(0); },
    play() { if (playing) stopPlay(); else playFrom(cur >= N - 1 ? 0 : Math.max(0, cur)); },
    goTo(k) { stopPlay(); go(k); },
    destroy() { stopPlay(); clearTimers(); io?.disconnect(); document.body.classList.remove("sim-maxed"); if ((document.fullscreenElement || document.webkitFullscreenElement) === host) (document.exitFullscreen || document.webkitExitFullscreen)?.call(document); },
    get playing() { return playing; },
  };

  // ---------------- playground

  let pg = null;
  function openPlayground() {
    const cfg = scene.playground;
    const kind = PLAYGROUNDS[cfg.kind];
    if (!kind) return;
    stopPlay();
    const panel = root.querySelector(".sim-pg");
    if (!panel.hidden) { panel.hidden = true; root.classList.remove("in-playground"); go(cur); return; }
    go(Math.min(N - 1, (cfg.step ?? N) - 1), { animate: false });
    root.querySelector(".sim-title").textContent = cfg.title || "Try it yourself";
    root.querySelector(".sim-text").innerHTML = `<p>${stepHtml(cfg.text || "")}</p>`;
    root.classList.add("in-playground");
    const pgApi = {
      setState(id, v) {
        state[id] = { ...(state[id] || {}), ...v };
        R[byId[id].type].apply(els[id], byId[id], state[id], ctx, true);
      },
      flow: (f) => runFlow(f),
      slow: () => ctx.slow,
    };
    pg = kind(scene, pgApi, cfg);
    panel.innerHTML = pg.html;
    panel.hidden = false;
    pg.start(panel);
  }

  // ---------------- events

  root.addEventListener("click", (e) => {
    const msg = e.target.closest(".a-msg");
    if (msg && byId[msg.dataset.id]?.payload) { inspect(msg.dataset.id); return; }
    const go_ = e.target.closest("[data-go]");
    if (go_) { closePg(); stopPlay(); go(+go_.dataset.go); return; }
    const b = e.target.closest("[data-sim]");
    if (!b) return;
    const a = b.dataset.sim;
    if (a === "try") return openPlayground();
    if (a === "full") return toggleFull();
    closePg();
    if (a === "play") api.play();
    else if (a === "next") api.next();
    else if (a === "prev") api.prev();
    else if (a === "speed") {
      const opts = [0.5, 1, 1.5, 2];
      speed = opts[(opts.indexOf(speed) + 1) % opts.length];
      localStorage.setItem("prep.simSpeed", speed);
      b.textContent = `${speed}×`;
      root.style.setProperty("--sim-speed", speed);
    }
  });
  // Full screen: the browser's own when it has one (not iPhone Safari), else a fixed overlay.
  function toggleFull() {
    const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
    if (fsEl === host) return (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    if (host.classList.contains("sim-max")) { host.classList.remove("sim-max"); document.body.classList.remove("sim-maxed"); markFull(); return; }
    const overlay = () => { host.classList.add("sim-max"); document.body.classList.add("sim-maxed"); markFull(); };
    const req = host.requestFullscreen || host.webkitRequestFullscreen;
    if (req) Promise.resolve(req.call(host)).catch(overlay);
    else overlay();
    root.focus({ preventScroll: true });
  }
  const fullBtn = root.querySelector(".sim-full");
  const markFull = () => {
    const on = host.classList.contains("sim-max") || (document.fullscreenElement || document.webkitFullscreenElement) === host;
    fullBtn.textContent = on ? "✕" : "⛶";
    fullBtn.title = on ? "Leave full screen (F)" : "Full screen (F)";
  };
  host.addEventListener("fullscreenchange", markFull);
  host.addEventListener("webkitfullscreenchange", markFull);
  function closePg() {
    const panel = root.querySelector(".sim-pg");
    if (panel && !panel.hidden) { panel.hidden = true; root.classList.remove("in-playground"); }
  }
  root.addEventListener("keydown", (e) => {
    if (e.target.matches("input, textarea, select")) return;
    // while the simulation has focus, arrows and Space belong to it (not to the page)
    if (e.key === "ArrowRight") { e.preventDefault(); e.stopPropagation(); closePg(); api.next(); }
    else if (e.key === "ArrowLeft") { e.preventDefault(); e.stopPropagation(); closePg(); api.prev(); }
    else if (e.key === " " && !e.target.closest("button")) { e.preventDefault(); e.stopPropagation(); closePg(); api.play(); }
    else if (e.key === "f" || e.key === "F") { e.preventDefault(); e.stopPropagation(); toggleFull(); }
    else if (e.key === "Escape" && host.classList.contains("sim-max")) { e.stopPropagation(); toggleFull(); }
  });
  // words in the text that name a part of the picture light it up
  const refHover = (e, on) => {
    const m = e.target.closest?.(".sim-ref");
    if (!m) return;
    els[m.dataset.ref]?.classList.toggle("is-ref", on);
  };
  root.addEventListener("mouseover", (e) => refHover(e, true));
  root.addEventListener("mouseout", (e) => refHover(e, false));
  root.addEventListener("focusin", (e) => refHover(e, true));
  root.addEventListener("focusout", (e) => refHover(e, false));

  root.style.setProperty("--sim-speed", speed);
  // fonts that arrive late change text widths: fit again once they are in
  document.fonts?.ready.then(() => root.querySelectorAll("text[data-fit]").forEach((t) => fitText(t, +t.dataset.fit)));

  // Show step 1 straight away, and play its animation the first time it scrolls into view.
  go(0, { animate: false });
  let io = null;
  if ("IntersectionObserver" in window) {
    io = new IntersectionObserver((entries) => {
      if (entries.some((x) => x.isIntersecting)) { io.disconnect(); io = null; if (cur === 0 && !playing) go(0); }
    }, { threshold: 0.4 });
    io.observe(root);
  }
  return api;
}

// Tiny check used by tests and the repo verifier mirror: every id a scene refers to exists.
export function sceneProblems(scene) {
  const ids = new Set(scene.actors.map((a) => a.id));
  const out = [];
  const need = (id, where) => { if (!ids.has(id)) out.push(`${where}: unknown actor "${id}"`); };
  for (const a of scene.actors) {
    if (!R[a.type]) out.push(`actor ${a.id}: unknown type ${a.type}`);
    if (a.from) need(a.from, `actor ${a.id}`);
    if (a.to) need(a.to, `actor ${a.id}`);
  }
  scene.steps.forEach((s, i) => {
    const w = `step ${i + 1}`;
    [...(s.show || []), ...(s.hide || []), ...(s.focus || []), ...Object.keys(s.set || {})].forEach((id) => need(id, w));
    if (s.after) [...(s.after.show || []), ...(s.after.hide || []), ...Object.keys(s.after.set || {})].forEach((id) => need(id, w));
    (s.flow || []).forEach((f) => { if (f.edge) need(f.edge, w); else { need(f.from, w); need(f.to, w); } });
    for (const m of (s.text || "").matchAll(/\]\(#([\w-]+)\)/g)) need(m[1], `${w} text`);
  });
  return out;
}
