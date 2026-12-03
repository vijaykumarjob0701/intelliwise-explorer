// The Handbook section: the Tech Interview Handbook (MIT, Yangshun Tay and contributors), imported
// into handbook/ by scripts/import_handbook.py and shown here as its own guided, interactive path.
//
// Routes:  #/handbook                 home: journey, chapters, progress, extras
//          #/handbook/c/<chapter>     one chapter as a numbered path
//          #/handbook/p/<page key>    one page: collapsible sections, ticks, step flow, prev/next
//          #/handbook/cards/<deck>    flip cards (a page's techniques or questions, or "techniques")
//          #/handbook/practice-plan   the week 5-12 practice questions as a tracker
//          #/handbook/about-this-copy attribution, licence, what was and was not imported

export function createHandbook(ctx) {
  const { S, view, $, $$, esc, api, store, toast, vis, isRead, setRead, exTools, showLogin } = ctx;
  const HB = { index: null, pages: new Map() };

  // ------------------------------------------------------------ data

  async function index() {
    if (!HB.index) HB.index = await api.get("/api/handbook");
    return HB.index;
  }
  async function page(key) {
    if (!HB.pages.has(key)) HB.pages.set(key, await api.get(`/api/handbook/page/${key.split("/").map(encodeURIComponent).join("/")}`));
    return HB.pages.get(key);
  }
  const rid = (key) => `hb:${key}`;
  const read = (key) => isRead(rid(key));
  const checks = () => new Set(S.progress?.checks || []);
  const chapterOf = (ix, id) => ix.chapters.find((c) => c.id === id);
  const chapterPages = (ix, id) => (chapterOf(ix, id)?.groups || []).flatMap((g) => g.pages).filter((k) => ix.pages[k]);
  const pageUrl = (key) => `#/handbook/p/${key}`;
  const hash = (s) => { let h = 5381; for (const ch of s) h = ((h * 33) ^ ch.charCodeAt(0)) >>> 0; return h.toString(36); };

  async function setCheck(key, on) {
    const set = checks();
    if (on) set.add(key); else set.delete(key);
    S.progress.checks = [...set];
    try {
      const res = await api.put(`/api/handbook/checks/${encodeURIComponent(key)}`, { on });
      S.progress.checks = res.checks;
    } catch (e) {
      if (e instanceof api.AuthError) return showLogin();
      toast("Tick not saved. Check the connection.");
    }
  }

  async function markRead(key, on) {
    await setRead(rid(key), on);
    refreshSide();
  }

  // ------------------------------------------------------------ pieces

  function pills(p) {
    const it = p.interactive || {};
    const out = [];
    if (it.flows?.length) out.push(`<span class="pill vis-pill steps" title="Has a step-through flow">▶ steps</span>`);
    if (it.checklists?.length) out.push(`<span class="pill vis-pill hb-pill-check" title="Has items you can tick off">✓ checklist</span>`);
    if (it.cards) out.push(`<span class="pill vis-pill hb-pill-cards" title="Has flip cards">🃏 cards</span>`);
    return out.join("");
  }

  function chapterNum(ix, id) { return String(ix.chapters.findIndex((c) => c.id === id) + 1).padStart(2, "0"); }

  function sideHtml(ix, curChapter, curPage) {
    const filter = store.get("hbSideFilter", "all");
    const all = ix.order;
    const readN = all.filter(read).length;
    return `
      <div class="side-head"><b>Handbook</b><span class="spacer"></span><button class="icon-btn side-close" data-action="drawer" aria-label="Close contents">✕</button></div>
      <div class="side-tabs">${[["all", "All", all.length], ["unread", "Unread", all.length - readN]].map(([k, l, n]) => `<button data-hbside="${k}" class="${filter === k ? "on" : ""}">${l} <span>${n}</span></button>`).join("")}</div>
      <nav class="tree">
        <a class="tree-overview ${!curChapter ? "active" : ""}" href="#/handbook">Handbook home</a>
        ${ix.chapters.map((ch) => {
          const keys = chapterPages(ix, ch.id);
          const d = keys.filter(read).length;
          const shown = keys.filter((k) => filter === "all" || !read(k));
          if (!shown.length && filter !== "all") return "";
          const open = ch.id === curChapter || filter !== "all";
          return `<details class="tree-cat ${ch.id === curChapter ? "current" : ""}" ${open ? "open" : ""}>
            <summary><span class="cnum">${chapterNum(ix, ch.id)}</span><a class="ctitle" href="#/handbook/c/${ch.id}">${esc(ch.title)}</a><span class="count ${keys.length && d === keys.length ? "full" : ""}">${d}/${keys.length}</span></summary>
            <ul>${shown.map((k) => `<li><a href="${pageUrl(k)}" class="${k === curPage ? "active" : ""}">${read(k) ? `<span class="mark is-done" title="Read">✓</span>` : `<span class="mark" title="Not read yet"></span>`}<span class="qn">${keys.indexOf(k) + 1}</span><span class="qt">${esc(ix.pages[k].short)}</span></a></li>`).join("")}</ul>
          </details>`;
        }).join("")}
        <a class="tree-link" href="#/handbook/practice-plan">✓ Practice plan tracker</a>
        <a class="tree-link" href="#/handbook/cards/techniques">🃏 All technique cards</a>
        <a class="tree-link" href="#/handbook/about-this-copy">About this copy and licence</a>
      </nav>
      <div class="side-progress"><div class="row small"><b>Handbook progress</b><span class="spacer"></span><span>${readN} / ${all.length} read</span></div>
        <div class="pbar"><i style="width:${all.length ? (readN / all.length) * 100 : 0}%"></i></div></div>`;
  }

  function layout(ix, main, { chapter = null, key = null, rail = "" } = {}) {
    view.className = "view explorer-view";
    return `<div class="explorer hb ${store.get("focus", false) ? "focus" : ""} ${rail ? "has-rail" : ""}">
      <aside class="sidebar" id="hb-sidebar" aria-label="Handbook contents" data-chapter="${esc(chapter || "")}" data-key="${esc(key || "")}">${sideHtml(ix, chapter, key)}</aside>
      <div class="drawer-backdrop" data-action="drawer"></div>
      <div class="ex-main">${main}</div>
      ${rail ? `<aside class="rail">${rail}</aside>` : ""}
    </div>`;
  }

  function refreshSide() {
    const sb = $("#hb-sidebar");
    if (!sb || !HB.index) return;
    const tree = $(".tree", sb);
    const top = tree ? tree.scrollTop : 0;
    sb.innerHTML = sideHtml(HB.index, sb.dataset.chapter || null, sb.dataset.key || null);
    const t2 = $(".tree", sb);
    if (t2) t2.scrollTop = top;
  }

  function afterLayout() {
    const tree = $("#hb-sidebar .tree");
    const active = $("#hb-sidebar a.active");
    if (tree && active) tree.scrollTop = Math.max(0, active.offsetTop - tree.clientHeight / 2);
    view.addEventListener("click", (e) => {
      const side = e.target.closest("[data-hbside]");
      if (side) { store.set("hbSideFilter", side.dataset.hbside); refreshSide(); return; }
      if (e.target.closest("#hb-sidebar a[href^='#/']")) $(".explorer")?.classList.remove("drawer-open");
    });
  }

  function attribution(ix, extra = "") {
    const src = ix.source || {};
    return `<p class="hb-attrib small muted">📘 From the <a href="${esc(src.site)}" target="_blank" rel="noopener noreferrer">Tech Interview Handbook</a> by Yangshun Tay and contributors · MIT licence · imported from <a href="${esc(src.fork)}" target="_blank" rel="noopener noreferrer">a fork</a> at <code>${esc((src.commit || "").slice(0, 7))}</code>${extra} · <a href="#/handbook/about-this-copy">About this copy</a></p>`;
  }

  function stage(id, eyebrow) {
    return `<figure class="card stage topic-stage hb-stage" id="${id}" style="--ic:${vis.hueOf("handbook")}">
      <div class="stage-top"><span class="eyebrow">${esc(eyebrow)}</span><span class="spacer"></span><button class="btn ghost small" data-action="zoom-stage" title="Zoom (Z)">⤢ Zoom</button></div>
      <div class="stage-canvas topic-figure"></div>
    </figure>`;
  }

  function mountFlow(fig, steps, title, intro = "") {
    if (!fig) return null;
    const canvas = $(".stage-canvas", fig);
    const vertical = canvas.clientWidth > 0 && canvas.clientWidth < 520;
    canvas.innerHTML = vis.flowSvg(steps, { title, vertical });
    return vis.stepPlayer(fig, $("svg", canvas), { intro });
  }

  function progressCard(done, total, ticked) {
    return `<div class="card progress-card">
      <div class="row small"><b>${done} of ${total} pages read</b><span class="spacer"></span><span class="muted">${ticked} item${ticked === 1 ? "" : "s"} ticked</span></div>
      <div class="pbar"><i style="width:${total ? (done / total) * 100 : 0}%"></i></div>
    </div>`;
  }

  function steps(ix, keys, current = null) {
    return `<ol class="steps">${keys.map((k, i) => {
      const p = ix.pages[k];
      return `<li class="${read(k) ? "is-done" : ""} ${k === current ? "current" : ""}"><a href="${pageUrl(k)}">
        <span class="num" title="${read(k) ? "Read" : "Not read yet"}">${i + 1}</span>
        <span class="body"><span class="t">${esc(p.title)}</span><span class="sub">${esc(p.date ? `${p.date} · ${p.description}` : p.description)}</span></span>
        <span class="meta">${pills(p)}<span class="min">${p.minutes || 1} min</span></span>
      </a></li>`;
    }).join("")}</ol>`;
  }

  // ------------------------------------------------------------ home

  async function renderHome() {
    const ix = await index();
    const all = ix.order;
    const done = all.filter(read).length;
    const last = ix.pages[store.get("hbLast", "")] ? store.get("hbLast", "") : null;
    const next = (last && !read(last) ? last : null) || all.find((k) => !read(k));
    const ticked = [...checks()].filter((k) => k.startsWith("hb:")).length;
    const planQs = ix.practice_plan.flatMap((w) => w.questions);
    const planDone = planQs.filter((q) => checks().has(`hb:practice-plan#${q.slug}`)).length;
    const cardPages = all.filter((k) => ix.pages[k].interactive?.cards?.type === "h3" && k.startsWith("algorithms/"));
    const main = `
      ${exTools()}
      <div class="crumbs"><a href="#/explore">Explore</a>›</div>
      <div class="row"><h1 class="page-title with-ic">${vis.icon("handbook", "", 44)} Tech Interview Handbook</h1><span class="spacer"></span>
        <a class="btn primary" href="${pageUrl(next || all[0])}">${!done ? "Start reading" : next ? `Continue: ${esc(ix.pages[next].short)}` : "Read again"} →</a></div>
      <p class="muted">The whole handbook in one guided path: ${ix.chapters.length} chapters and ${all.length} pages, from your resume to the offer. Tick things off as you go, flip through the technique cards, and track the practice plan.</p>
      ${attribution(ix)}
      ${progressCard(done, all.length, ticked)}
      ${stage("hb-journey", "The interview journey, step by step")}
      <div class="section-title"><h2>Chapters</h2><span class="muted small">${ix.chapters.length} chapters, in reading order</span></div>
      <div class="grid cols-3">
        ${ix.chapters.map((ch) => {
          const keys = chapterPages(ix, ch.id);
          const d = keys.filter(read).length;
          return `<a class="card topic" href="#/handbook/c/${ch.id}" style="--ic:${vis.hueOf("handbook", ch.id)}">
            <div class="topic-art">${vis.icon("handbook", ch.id, 52)}<span class="topic-num ${d && d === keys.length ? "full" : ""}">${chapterNum(ix, ch.id)}</span></div>
            <h4>${esc(ch.title)}</h4><div class="summary">${esc(ch.summary)}</div>
            <div class="pbar"><i style="width:${keys.length ? (d / keys.length) * 100 : 0}%"></i></div>
            <div class="small muted">${d}/${keys.length} read</div></a>`;
        }).join("")}
      </div>
      <div class="section-title"><h2>Interactive extras</h2></div>
      <div class="grid cols-3">
        <a class="card tile hb-extra" href="#/handbook/practice-plan"><h4>✓ Practice plan tracker</h4><div class="summary">${planQs.length} LeetCode questions for weeks 5 to 12 of the study plan. Filter by level and topic, tick what you solved.</div>
          <div class="pbar"><i style="width:${planQs.length ? (planDone / planQs.length) * 100 : 0}%"></i></div><div class="small muted">${planDone}/${planQs.length} solved</div></a>
        <a class="card tile hb-extra" href="#/handbook/cards/techniques"><h4>🃏 Technique flip cards</h4><div class="summary">Every technique from the ${cardPages.length} algorithm cheatsheets as a card: say what it is and when to use it, then flip.</div></a>
        <a class="card tile hb-extra" href="#/handbook/cards/behavioral-interview-questions"><h4>🎤 Behavioral question drill</h4><div class="summary">The behavioral questions top companies ask, one at a time. Answer out loud, then mark it done or again.</div></a>
        <a class="card tile hb-extra" href="#/handbook/cards/blog/facebook-career-questions-and-answers"><h4>💬 Career Q&amp;A cards</h4><div class="summary">The questions and answers from the Facebook career Q&amp;A post as flip cards.</div></a>
        <a class="card tile hb-extra" href="${pageUrl("coding-interview-cheatsheet")}"><h4>✅ Coding interview checklist</h4><div class="summary">The before, during and after checklist, with the six steps of the round as a flow you can step through.</div></a>
        <a class="card tile hb-extra" href="#/handbook/cards/final-questions"><h4>❓ Questions to ask back</h4><div class="summary">Flash through good final questions so you always have two or three ready.</div></a>
      </div>`;
    view.innerHTML = layout(ix, main);
    afterLayout();
    S.player = mountFlow($("#hb-journey"), ix.journey, "From application to offer", "The whole journey. Press Play, or step through it. Each chapter below covers one part.");
    S.cleanup = () => { S.player?.destroy?.(); S.player = null; };
    keys({});
  }

  // ------------------------------------------------------------ chapter

  async function renderChapter(id) {
    const ix = await index();
    const ch = chapterOf(ix, id);
    if (!ch) { view.innerHTML = `<div class="card empty">No such chapter. <a href="#/handbook">Back to the handbook</a></div>`; return; }
    const keys_ = chapterPages(ix, id);
    const done = keys_.filter(read).length;
    const next = keys_.find((k) => !read(k));
    const ticked = [...checks()].filter((k) => keys_.some((p) => k.startsWith(`hb:${p}#`))).length;
    const main = `
      ${exTools()}
      <div class="crumbs"><a href="#/handbook">Handbook</a>›</div>
      <div class="row"><h1 class="page-title with-ic">${vis.icon("handbook", id, 44)}<span class="qnum big">${chapterNum(ix, id)}</span> ${esc(ch.title)}</h1><span class="spacer"></span>
        ${keys_.length ? `<a class="btn primary" href="${pageUrl(next || keys_[0])}">${!done ? "Start" : next ? `Continue at ${keys_.indexOf(next) + 1}` : "Read again"} →</a>` : ""}</div>
      <p class="muted">${esc(ch.summary)}</p>
      ${progressCard(done, keys_.length, ticked)}
      ${ch.groups.map((g) => {
        const gk = g.pages.filter((k) => ix.pages[k]);
        return `${g.title ? `<h3 class="group-title">${esc(g.title)}</h3>` : ""}${stepsFrom(ix, keys_, gk)}`;
      }).join("")}
      ${attribution(ix)}`;
    view.innerHTML = layout(ix, main, { chapter: id });
    afterLayout();
    keys({});
  }

  // a numbered list of some pages, numbered by their place in the whole chapter
  function stepsFrom(ix, chapterKeys, subset) {
    const html = steps(ix, subset);
    return html.replace(/<span class="num"([^>]*)>(\d+)<\/span>/g, (_m, attrs, n) => `<span class="num"${attrs}>${chapterKeys.indexOf(subset[Number(n) - 1]) + 1}</span>`);
  }

  // ------------------------------------------------------------ page

  async function renderPage(key, query) {
    view.innerHTML = `<div class="empty">Loading…</div>`;
    const ix = await index();
    const p = await page(key);
    store.set("hbLast", key);
    const ch = chapterOf(ix, p.chapter);
    const siblings = chapterPages(ix, p.chapter);
    const idx = siblings.indexOf(key);
    const isRd = read(key);
    const bookmarked = S.progress.bookmarks.includes(rid(key));
    const it = p.interactive || {};
    const flows = it.flows || [];
    const nextCh = p.next && p.next.chapter !== p.chapter ? chapterOf(ix, p.next.chapter) : null;
    const checklistSet = new Set(it.checklists || []);

    const sections = p.sections.map((sec) => `
      <details class="card note-section hb-sec ${checklistSet.has(sec.slug) ? "hb-has-checks" : ""}" id="${esc(sec.slug)}" open>
        <summary><h2>${sec.title_html}</h2><span class="spacer"></span><span class="hb-sec-count small muted"></span><span class="hb-chev" aria-hidden="true">›</span></summary>
        <div class="md">${sec.html}</div>
      </details>`);

    const facts = [
      ["Chapter", `<a href="#/handbook/c/${p.chapter}">${chapterNum(ix, p.chapter)}. ${esc(ch?.title || p.chapter)}</a>`],
      ["Page", `${idx + 1} of ${siblings.length} in this chapter`],
      ["Reading", `about ${p.minutes} min`],
      ...(p.date ? [["Posted", esc(p.date) + (p.author ? ` by ${esc(p.author)}` : "")]] : []),
      ["You", `<span id="fact-read">${isRd ? "✓ Read" : "Not read yet"}</span>`],
      ...(checklistSet.size ? [["Ticked", `<span id="fact-ticked">–</span>`]] : []),
      ["Source", `<a href="${esc(p.upstream_url)}" target="_blank" rel="noopener noreferrer">Original page ↗</a>`],
    ];
    const rail = `
      <section class="card overview"><h3>Overview</h3><dl>${facts.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("")}</dl></section>
      ${p.toc.length ? `<section class="card onpage"><h3>On this page</h3><nav>${p.toc.map((t) => `<a href="#anchor:${esc(t.slug)}" data-spy="${esc(t.slug)}">${esc(t.title)}</a>`).join("")}</nav></section>` : ""}`;

    const main = `
      ${exTools()}
      <div class="note-head">
        <div class="crumbs"><a href="#/handbook">Handbook</a>›<a href="#/handbook/c/${p.chapter}">${chapterNum(ix, p.chapter)}. ${esc(ch?.title || "")}</a>${p.group ? `›<span>${esc(p.group)}</span>` : ""}<span class="spacer"></span><span>Page ${idx + 1} of ${siblings.length}</span></div>
        <h1 class="page-title"><span class="qnum big">${idx + 1}</span> ${esc(p.title)}</h1>
        <div class="row chips">
          <span class="pill">⏱ ${p.minutes} min</span>
          <span class="pill">${p.sections.length} sections</span>
          ${pills(p)}
          <span class="spacer"></span>
          <button class="btn ghost small" data-action="hb-toggle-all" title="Collapse or expand every section (E)">⇕ Collapse all</button>
          <button class="star ${bookmarked ? "on" : ""}" data-action="hb-bookmark" title="Bookmark (B)">${bookmarked ? "★" : "☆"}</button>
        </div>
        ${p.description ? `<p class="muted hb-desc">${esc(p.description)}</p>` : ""}
        <div class="timeline" aria-label="Pages in this chapter">
          <div class="row small muted"><b>In this chapter</b><span class="spacer"></span><span>${siblings.filter(read).length}/${siblings.length} read</span></div>
          <div class="tl">${siblings.map((k, i) => `<a href="${pageUrl(k)}" class="tl-dot ${read(k) ? "is-done" : ""} ${k === key ? "current" : ""}" title="${i + 1}. ${esc(ix.pages[k].short)}">${i + 1}</a>`).join("")}</div>
        </div>
        <nav class="toc">${p.toc.map((t) => `<a href="#anchor:${esc(t.slug)}">${esc(t.title)}</a>`).join("")}</nav>
      </div>
      ${flows.length ? `${stage("hb-flow", flows.length > 1 ? "Step through" : `Step through: ${flows[0].title}`)}
        ${flows.length > 1 ? `<div class="seg hb-flow-tabs">${flows.map((f, i) => `<button data-flow="${i}" class="${i === 0 ? "on" : ""}">${esc(f.title)}</button>`).join("")}</div>` : ""}` : ""}
      ${it.cards ? `<a class="card hb-cards-cta" href="#/handbook/cards/${key}"><span class="hb-cards-ic">🃏</span><span><b>${esc(it.cards.label)}</b><br><span class="small muted">Test yourself on this page with flip cards (C)</span></span><span class="go">→</span></a>` : ""}
      ${p.intro_html.trim() ? `<div class="md hb-intro">${p.intro_html}</div>` : ""}
      ${sections.join("")}
      ${p.related.length ? `<section class="card note-section"><h2>Related questions in your notes</h2>
        <div class="related">${p.related.map((r) => `<a href="#/note/${esc(r.id)}">${isRead(r.id) ? `<span class="mark is-done">✓</span>` : `<span class="mark"></span>`}<span>${esc(r.title)}</span></a>`).join("")}</div></section>` : ""}
      ${attribution(ix, ` · <a href="${esc(p.upstream_url)}" target="_blank" rel="noopener noreferrer">original page</a>`)}
      <section class="card note-section">
        <h2>📝 My notes</h2>
        <textarea id="pnote" rows="3" placeholder="Your own takeaways for this page. Saved to your server.">${esc(p.personal_note?.body || "")}</textarea>
        <div class="small muted" id="pnote-status"></div>
      </section>
      <div class="lesson-nav">
        ${p.prev ? `<a class="btn ghost" href="${pageUrl(p.prev.key)}" title="${esc(p.prev.title)}">← <span class="lbl">Back</span></a>` : `<a class="btn ghost" href="#/handbook">← <span class="lbl">Handbook</span></a>`}
        <button class="btn read-toggle ${isRd ? "on" : ""}" data-action="hb-toggle-read" title="Mark as read (M)">✓ <span class="lbl">${isRd ? "Read" : "Mark read"}</span></button>
        ${p.next ? `<a class="btn primary next" href="${pageUrl(p.next.key)}" data-next title="${esc(p.next.title)}"><span class="lbl">${nextCh ? `Next chapter: ${chapterNum(ix, nextCh.id)}. ${esc(nextCh.title)}` : `Next: ${esc(p.next.title)}`}</span> →</a>`
          : `<a class="btn primary next" href="#/handbook" data-next><span class="lbl">Finish: back to the handbook</span> ✓</a>`}
      </div>
      <p class="kbd-hint small muted"><kbd>←</kbd> <kbd>→</kbd> page · <kbd>M</kbd> mark read · <kbd>E</kbd> collapse all · ${it.cards ? "<kbd>C</kbd> cards · " : ""}${flows.length ? "<kbd>P</kbd> <kbd>,</kbd> <kbd>.</kbd> steps · " : ""}<kbd>B</kbd> bookmark · <kbd>?</kbd> all shortcuts</p>`;

    view.innerHTML = layout(ix, main, { chapter: p.chapter, key, rail });
    afterLayout();
    wireChecklists(key, checklistSet);
    mountPracticePlans(ix);

    // step flow (with tabs when a page has more than one)
    const showFlow = (i) => {
      const fig = $("#hb-flow");
      if (!fig) return;
      S.player?.destroy?.();
      $(".sp", fig)?.remove();
      const f = flows[i];
      $(".eyebrow", fig).textContent = flows.length > 1 ? "Step through" : `Step through: ${f.title}`;
      S.player = mountFlow(fig, f.steps, f.title, `From the "${f.title}" section. Press Play, or step through it.`);
      $$("[data-flow]").forEach((b) => b.classList.toggle("on", Number(b.dataset.flow) === i));
    };
    if (flows.length) showFlow(0);

    const toggleRead = async (on = !read(key)) => {
      await markRead(key, on);
      const b = $("[data-action=hb-toggle-read]");
      if (b) { b.classList.toggle("on", on); $(".lbl", b).textContent = on ? "Read" : "Mark read"; }
      if ($("#fact-read")) $("#fact-read").textContent = on ? "✓ Read" : "Not read yet";
      $$(".tl-dot.current").forEach((d) => d.classList.toggle("is-done", on));
    };
    const toggleAll = () => {
      const secs = $$(".hb-sec", view);
      const open = secs.some((d) => !d.open) ;
      secs.forEach((d) => (d.open = open));
      const b = $("[data-action=hb-toggle-all]");
      if (b) b.textContent = open ? "⇕ Collapse all" : "⇕ Expand all";
    };
    view.addEventListener("click", async (e) => {
      const fb = e.target.closest("[data-flow]");
      if (fb) return showFlow(Number(fb.dataset.flow));
      if (e.target.closest("[data-action=hb-toggle-read]")) return toggleRead();
      if (e.target.closest("[data-action=hb-toggle-all]")) return toggleAll();
      if (e.target.closest("[data-next]") && !read(key)) markRead(key, true);
      const anchor = e.target.closest('a[href^="#anchor:"]');
      if (anchor) { // open the collapsed section first, so the jump lands on visible text
        const el = document.getElementById(anchor.getAttribute("href").slice(8));
        for (let d = el?.closest("details"); d; d = d.parentElement?.closest("details")) d.open = true;
      }
      if (e.target.closest("[data-action=hb-bookmark]")) {
        const on = !S.progress.bookmarks.includes(rid(key));
        const res = await api.put(`/api/bookmarks/${encodeURIComponent(rid(key))}`, { on });
        S.progress.bookmarks = res.bookmarks;
        const star = $("[data-action=hb-bookmark]");
        star.classList.toggle("on", on);
        star.textContent = on ? "★" : "☆";
        toast(on ? "Bookmarked" : "Bookmark removed");
      }
    });
    const ta = $("#pnote");
    let t;
    ta?.addEventListener("input", () => {
      clearTimeout(t);
      $("#pnote-status").textContent = "Typing…";
      t = setTimeout(async () => {
        try {
          await api.put(`/api/personal-notes/${encodeURIComponent(rid(key))}`, { body: ta.value });
          $("#pnote-status").textContent = "Saved";
          HB.pages.delete(key);
        } catch (err) { $("#pnote-status").textContent = "Not saved: " + err.message; }
      }, 700);
    });

    const links = new Map($$("[data-spy]").map((a) => [a.dataset.spy, a]));
    const spy = "IntersectionObserver" in window ? new IntersectionObserver((entries) => {
      for (const en of entries) if (en.isIntersecting) { links.forEach((a) => a.classList.remove("on")); links.get(en.target.id)?.classList.add("on"); }
    }, { rootMargin: "-20% 0px -70% 0px" }) : null;
    if (spy) $$(".hb-sec[id]", view).forEach((s) => spy.observe(s));
    S.cleanup = () => { spy?.disconnect(); S.player?.destroy?.(); S.player = null; };
    keys({
      prev: p.prev ? () => (location.hash = pageUrl(p.prev.key)) : null,
      next: () => $("[data-next]")?.click(),
      m: () => toggleRead(),
      b: () => $("[data-action=hb-bookmark]")?.click(),
      e: toggleAll,
      c: it.cards ? () => (location.hash = `#/handbook/cards/${key}`) : null,
    });
    const h = query?.get("h");
    if (h) {
      const el = document.getElementById(h);
      for (let d = el?.closest("details"); d; d = d.parentElement?.closest("details")) d.open = true;
      el?.scrollIntoView();
    }
  }

  // Turn the list items (and question-table rows) of checklist sections into ticks you can save.
  function wireChecklists(key, slugs) {
    const done = checks();
    const update = () => {
      let total = 0, ticked = 0;
      $$(".hb-sec.hb-has-checks", view).forEach((sec) => {
        const boxes = $$("input.hb-check", sec);
        const on = boxes.filter((b) => b.checked).length;
        total += boxes.length; ticked += on;
        const c = $(".hb-sec-count", sec);
        if (c) c.innerHTML = boxes.length ? `<span class="hb-mini"><i style="width:${(on / boxes.length) * 100}%"></i></span> ${on}/${boxes.length} ticked` : "";
      });
      if ($("#fact-ticked")) $("#fact-ticked").textContent = `${ticked} of ${total}`;
    };
    for (const slug of slugs) {
      const sec = document.getElementById(slug);
      const md = sec && $(".md", sec);
      if (!md) continue;
      const seen = new Map();
      const items = [
        ...$$("li", md).filter((li) => !li.parentElement.closest("li")),
        ...$$("tbody tr", md),
      ];
      for (const el of items) {
        const own = el.tagName === "TR" ? el.textContent : [...el.childNodes].filter((n) => !(n.nodeType === 1 && /^(UL|OL|BLOCKQUOTE)$/.test(n.tagName))).map((n) => n.textContent).join("");
        const text = own.replace(/\s+/g, " ").trim();
        if (!text) continue;
        if (/^❌/.test(text)) { el.classList.add("hb-dont"); continue; }
        let id = hash(text.slice(0, 200));
        const n = seen.get(id) || 0;
        seen.set(id, n + 1);
        if (n) id += `-${n}`;
        const ckey = `hb:${key}#${slug}:${id}`;
        const box = document.createElement("input");
        box.type = "checkbox";
        box.className = "hb-check";
        box.dataset.key = ckey;
        box.checked = done.has(ckey);
        box.setAttribute("aria-label", `Tick: ${text.slice(0, 80)}`);
        // a leading ✅ is replaced by the real tick
        const first = el.tagName === "TR" ? null : el.firstChild;
        if (first && first.nodeType === 3 && /^\s*✅\s*/.test(first.textContent)) first.textContent = first.textContent.replace(/^\s*✅\s*/, "");
        if (el.tagName === "TR") {
          const td = document.createElement("td");
          td.className = "hb-check-cell";
          td.appendChild(box);
          el.prepend(td);
        } else {
          el.classList.add("hb-check-item");
          el.prepend(box);
        }
        el.classList.toggle("is-done", box.checked);
      }
      $$("thead tr", md).forEach((tr) => { if (tr.closest("table").querySelector("td.hb-check-cell")) { const th = document.createElement("th"); th.textContent = "✓"; th.className = "hb-check-cell"; tr.prepend(th); } });
    }
    view.addEventListener("change", (e) => {
      const box = e.target.closest("input.hb-check");
      if (!box) return;
      box.closest("li, tr")?.classList.toggle("is-done", box.checked);
      setCheck(box.dataset.key, box.checked);
      update();
    });
    update();
  }

  // ------------------------------------------------------------ practice plan (weeks 5-12)

  function planHtml(ix, { full = false } = {}) {
    const f = store.get("hbPlanFilter", { level: "all", status: "all", topic: "all" });
    const done = checks();
    const qs = ix.practice_plan.flatMap((w) => w.questions);
    const topics = [...new Set(qs.map((q) => q.topic))].sort();
    const solved = qs.filter((q) => done.has(`hb:practice-plan#${q.slug}`)).length;
    const keep = (q) => (f.level === "all" || q.difficulty === f.level) && (f.topic === "all" || q.topic === f.topic)
      && (f.status === "all" || (f.status === "todo") !== done.has(`hb:practice-plan#${q.slug}`));
    return `<div class="hb-plan" data-full="${full ? 1 : 0}">
      <div class="card progress-card"><div class="row small"><b>${solved} of ${qs.length} solved</b><span class="spacer"></span><span class="muted">${qs.reduce((a, q) => a + (q.duration || 0), 0) / 60 | 0} hours of practice in total</span></div>
        <div class="pbar"><i style="width:${qs.length ? (solved / qs.length) * 100 : 0}%"></i></div></div>
      <div class="row filters">
        <div class="seg">${["all", "Easy", "Medium", "Hard"].map((v) => `<button data-plan="level" data-v="${v}" class="${f.level === v ? "on" : ""}">${v === "all" ? "Any level" : v}</button>`).join("")}</div>
        <div class="seg">${[["all", "All"], ["todo", "To do"], ["done", "Solved"]].map(([v, l]) => `<button data-plan="status" data-v="${v}" class="${f.status === v ? "on" : ""}">${l}</button>`).join("")}</div>
        <select data-plan="topic" aria-label="Topic"><option value="all">Every topic</option>${topics.map((t) => `<option value="${esc(t)}" ${f.topic === t ? "selected" : ""}>${esc(t.replace(/-/g, " "))}</option>`).join("")}</select>
      </div>
      <div class="hb-weeks">${ix.practice_plan.map((w) => {
        const shown = w.questions.filter(keep);
        const wd = w.questions.filter((q) => done.has(`hb:practice-plan#${q.slug}`)).length;
        return `<section class="card hb-week ${wd === w.questions.length ? "full" : ""}">
          <div class="row"><h3>${esc(w.title)}</h3><span class="spacer"></span><span class="small muted">${wd}/${w.questions.length} · ${w.questions.reduce((a, q) => a + (q.duration || 0), 0)} min</span></div>
          <div class="pbar"><i style="width:${(wd / w.questions.length) * 100}%"></i></div>
          <ul class="hb-qs">${shown.map((q) => {
            const k = `hb:practice-plan#${q.slug}`;
            return `<li class="${done.has(k) ? "is-done" : ""}"><label><input type="checkbox" class="hb-plan-check" data-key="${esc(k)}" ${done.has(k) ? "checked" : ""} aria-label="Solved: ${esc(q.title)}"></label>
              <a href="${esc(q.url)}" target="_blank" rel="noopener noreferrer">${esc(q.title)}</a><span class="spacer"></span>
              <span class="pill hb-${esc((q.difficulty || "").toLowerCase())}">${esc(q.difficulty)}</span><span class="pill">${esc((q.topic || "").replace(/-/g, " "))}</span><span class="min small muted">${q.duration} min</span></li>`;
          }).join("") || `<li class="muted small">Nothing matches these filters.</li>`}</ul>
        </section>`;
      }).join("")}</div>
    </div>`;
  }

  function mountPracticePlans(ix) {
    const blocks = $$("pre > code.language-handbook-practice-plan", view);
    for (const code of blocks) {
      const host = document.createElement("div");
      host.className = "hb-plan-host";
      host.innerHTML = planHtml(ix);
      code.parentElement.replaceWith(host);
    }
    if (blocks.length || $(".hb-plan", view)) wirePlan(ix);
  }

  function wirePlan(ix) {
    const redraw = () => $$(".hb-plan", view).forEach((el) => { el.outerHTML = planHtml(ix, { full: el.dataset.full === "1" }); });
    view.addEventListener("click", (e) => {
      const b = e.target.closest("button[data-plan]");
      if (!b) return;
      const f = store.get("hbPlanFilter", { level: "all", status: "all", topic: "all" });
      f[b.dataset.plan] = b.dataset.v;
      store.set("hbPlanFilter", f);
      redraw();
    });
    view.addEventListener("change", async (e) => {
      const sel = e.target.closest("select[data-plan]");
      if (sel) {
        const f = store.get("hbPlanFilter", { level: "all", status: "all", topic: "all" });
        f.topic = sel.value;
        store.set("hbPlanFilter", f);
        return redraw();
      }
      const box = e.target.closest("input.hb-plan-check");
      if (!box) return;
      await setCheck(box.dataset.key, box.checked);
      redraw();
      if (box.checked) toast("Solved ✓");
    });
  }

  async function renderPlan() {
    const ix = await index();
    const main = `
      ${exTools()}
      <div class="crumbs"><a href="#/handbook">Handbook</a>›<a href="${pageUrl("coding-interview-study-plan")}">Study plan</a>›</div>
      <h1 class="page-title with-ic">${vis.icon("handbook", "coding", 44)} Practice plan tracker</h1>
      <p class="muted">The in-depth practice questions for weeks 5 to 12 of the handbook's <a href="${pageUrl("coding-interview-study-plan")}">3-month study plan</a>. Each link opens the problem on LeetCode. Tick a question when you have solved it; the ticks are saved in this browser.</p>
      ${planHtml(ix, { full: true })}
      ${attribution(ix)}`;
    view.innerHTML = layout(ix, main, { chapter: "coding" });
    afterLayout();
    wirePlan(ix);
    keys({});
  }

  // ------------------------------------------------------------ flip cards

  function cardsFrom(p) {
    const spec = p.interactive?.cards;
    if (!spec) return [];
    const wanted = spec.sections || [];
    const secs = p.sections.filter((s) => !wanted.length || wanted.includes(s.slug));
    const out = [];
    const tmp = document.createElement("div");
    for (const sec of secs) {
      tmp.innerHTML = sec.html;
      if (spec.type === "h3") {
        let cur = null;
        for (const node of [...tmp.childNodes]) {
          if (node.nodeType === 1 && node.tagName === "H3") {
            cur = { front: node.textContent.trim(), back: "", where: `${p.short} · ${sec.title}`, href: `${pageUrl(p.key)}?h=${node.id}` };
            out.push(cur);
          } else if (cur) cur.back += node.nodeType === 1 ? node.outerHTML : esc(node.textContent);
        }
      } else {
        for (const li of $$("li", tmp).filter((x) => !x.parentElement.closest("li"))) {
          const q = li.textContent.replace(/\s+/g, " ").trim();
          if (!q) continue;
          const back = p.key === "final-questions"
            ? `<p>A good question to ask about <b>${esc(sec.title.replace(/^Best questions to ask (for knowing more about|to know more about|to know more)\s*/i, ""))}</b>. Pick two or three that you really want to know, and listen to the answer.</p>`
            : `<p>Answer out loud in about two minutes. Use STAR: the <b>Situation</b>, your <b>Task</b>, the <b>Actions</b> you took and the <b>Result</b>, with a number if you have one.</p><p class="small muted">Asked at: ${esc(sec.title.replace(/ Software Engineer behavioral interview questions$/i, ""))}</p>`;
          out.push({ front: q, back, where: `${p.short} · ${sec.title}`, href: `${pageUrl(p.key)}?h=${sec.slug}` });
        }
      }
    }
    return out.filter((c) => c.front && (c.back.trim() || spec.type === "list"));
  }

  async function renderCards(deck) {
    view.innerHTML = `<div class="empty">Loading cards…</div>`;
    const ix = await index();
    let cards = [], title = "", back = "#/handbook";
    if (deck === "techniques") {
      const keysT = ix.order.filter((k) => k.startsWith("algorithms/") && ix.pages[k].interactive?.cards);
      const pages = await Promise.all(keysT.map(page));
      cards = pages.flatMap(cardsFrom);
      title = "All algorithm technique cards";
      back = "#/handbook/c/algorithms";
    } else {
      if (!ix.pages[deck]) { view.innerHTML = `<div class="card empty">No such card deck. <a href="#/handbook">Back</a></div>`; return; }
      const p = await page(deck);
      cards = cardsFrom(p);
      title = `${p.short}: ${p.interactive?.cards?.label || "cards"}`;
      back = pageUrl(deck);
    }
    if (!cards.length) { view.innerHTML = `<div class="card empty">This page has no cards. <a href="${back}">Back</a></div>`; return; }
    const known = new Set(store.get(`hbCards.${deck}`, []));
    let order = cards.map((_, i) => i);
    let pos = 0, flipped = false, again = [], got = 0;
    if (store.get("hbShuffle", false)) order.sort(() => Math.random() - 0.5);

    const draw = () => {
      if (pos >= order.length) {
        view.innerHTML = `
          <div class="crumbs"><a href="#/handbook">Handbook</a>›<a href="${back}">Back</a>›</div>
          <div class="card hb-flash-done"><h1>Deck done 🎉</h1><p>${got} got it · ${again.length} to look at again · ${known.size} of ${cards.length} known in this deck overall.</p>
            <div class="row">${again.length ? `<button class="btn primary" data-card="again-deck">Go through the ${again.length} again</button>` : ""}
            <button class="btn" data-card="restart">Start over</button><a class="btn ghost" href="${back}">Back</a></div></div>`;
        return;
      }
      const c = cards[order[pos]];
      view.className = "view narrow";
      view.innerHTML = `
        <div class="crumbs"><a href="#/handbook">Handbook</a>›<a href="${back}">${esc(deck === "techniques" ? "Algorithms" : ix.pages[deck].short)}</a>›</div>
        <div class="row"><h1 class="page-title">🃏 ${esc(title)}</h1><span class="spacer"></span>
          <label class="row small muted"><input type="checkbox" id="hb-shuffle" ${store.get("hbShuffle", false) ? "checked" : ""}> Shuffle</label></div>
        <div class="progress"><i style="width:${(pos / order.length) * 100}%"></i></div>
        <div class="row small muted"><span>Card ${pos + 1} of ${order.length}</span><span class="spacer"></span><span>${known.size}/${cards.length} known</span></div>
        <div class="hb-flip ${flipped ? "flipped" : ""}" data-card="flip" role="button" tabindex="0" aria-label="Flip the card (Space)">
          <div class="hb-face hb-front card"><span class="eyebrow">${esc(c.where)}</span><h2>${esc(c.front)}</h2>
            <p class="muted small">${deck === "behavioral-interview-questions" ? "Answer out loud first." : "Say what it is and when you would use it."} Then press Space to flip.</p>${known.has(c.front) ? `<span class="pill hb-known">✓ known</span>` : ""}</div>
          <div class="hb-face hb-back card"><span class="eyebrow">${esc(c.front)}</span><div class="md">${c.back}</div>
            <a class="small" href="${esc(c.href)}">Open this part of the page →</a></div>
        </div>
        <div class="row hb-card-btns">
          ${flipped ? `<button class="btn" data-card="again">😶 Again <kbd>1</kbd></button><button class="btn primary" data-card="got">💪 Got it <kbd>2</kbd></button>`
            : `<button class="btn primary big" data-card="flip">Flip <kbd>Space</kbd></button>`}
        </div>`;
    };
    const answer = (ok) => {
      const c = cards[order[pos]];
      if (ok) { got++; known.add(c.front); } else { again.push(order[pos]); known.delete(c.front); }
      store.set(`hbCards.${deck}`, [...known]);
      pos++; flipped = false; draw();
    };
    view.addEventListener("click", (e) => {
      if (e.target.closest("a")) return;
      const b = e.target.closest("[data-card]");
      if (!b) return;
      const a = b.dataset.card;
      if (a === "flip") { flipped = !flipped; draw(); }
      else if (a === "again") answer(false);
      else if (a === "got") answer(true);
      else if (a === "again-deck") { order = again; again = []; pos = 0; got = 0; flipped = false; draw(); }
      else if (a === "restart") { order = cards.map((_, i) => i); if (store.get("hbShuffle", false)) order.sort(() => Math.random() - 0.5); again = []; pos = 0; got = 0; flipped = false; draw(); }
    });
    view.addEventListener("change", (e) => {
      if (e.target.id !== "hb-shuffle") return;
      store.set("hbShuffle", e.target.checked);
      order = cards.map((_, i) => i);
      if (e.target.checked) order.sort(() => Math.random() - 0.5);
      pos = 0; flipped = false; draw();
    });
    draw();
    keys({
      space: () => { if (pos < order.length) { flipped = !flipped; draw(); } },
      one: () => flipped && answer(false),
      two: () => flipped && answer(true),
      prev: () => { if (pos > 0) { pos--; flipped = false; draw(); } },
      next: () => { if (!flipped) { flipped = true; draw(); } else answer(true); },
    });
  }

  // ------------------------------------------------------------ about this copy

  async function renderAbout() {
    const ix = await index();
    const src = ix.source || {};
    view.className = "view narrow";
    view.innerHTML = `
      <div class="crumbs"><a href="#/handbook">Handbook</a>›</div>
      <h1 class="page-title">About this copy of the Tech Interview Handbook</h1>
      <section class="card note-section"><div class="md">
        <p>The Handbook section is a copy of the <a href="${esc(src.site)}" target="_blank" rel="noopener noreferrer">Tech Interview Handbook</a> by Yangshun Tay and contributors. It was imported from a fork <a href="${esc(src.fork)}" target="_blank" rel="noopener noreferrer">${esc((src.fork || "").replace("https://github.com/", ""))}</a>, which follows <a href="${esc(src.upstream)}" target="_blank" rel="noopener noreferrer">${esc((src.upstream || "").replace("https://github.com/", ""))}</a>.</p>
        <ul><li>Commit <code>${esc(src.commit)}</code>, committed ${esc(src.committed_at)}</li><li>Imported on ${esc(src.imported_on)} by <code>scripts/import_handbook.py</code></li>
          <li>${ix.order.length} pages in ${ix.chapters.length} chapters, ${ix.practice_plan.reduce((a, w) => a + w.questions.length, 0)} practice-plan questions</li></ul>
        <p>The text is the upstream text. Ads and website-only page metadata were left out, and links between handbook pages now open here. The step flows are drawn from each page's own numbered headings; the "interview journey" picture on the handbook home was written for this app.</p>
        <h3>Not imported</h3>
        <ul>${Object.entries(ix.skipped || {}).map(([p, why]) => `<li><code>${esc(p)}</code>: ${esc(why)}</li>`).join("")}</ul>
        <h3>Licence</h3>
        <pre class="hb-license">${esc(ix.license)}</pre>
      </div></section>`;
    keys({});
  }

  // ------------------------------------------------------------ keys

  function keys(map) {
    const onKey = (e) => {
      if (e.target.matches("input, textarea, select") || e.metaKey || e.ctrlKey || e.altKey || !ctx.searchEl.hidden || $("#shortcuts") || $("#lightbox")) return;
      const k = e.key.toLowerCase();
      if (e.key === "ArrowRight" && map.next) { e.preventDefault(); map.next(); }
      else if (e.key === "ArrowLeft" && map.prev) { e.preventDefault(); map.prev(); }
      else if (e.key === " " && map.space) { e.preventDefault(); map.space(); }
      else if (e.key === "1" && map.one) map.one();
      else if (e.key === "2" && map.two) map.two();
      else if (map[k] && k.length === 1) map[k]();
      else if (e.key === "." && S.player) S.player.next();
      else if (e.key === "," && S.player) S.player.prev();
      else if (k === "p" && S.player) S.player.play();
      else if (k === "z" && $(".hb-stage .stage-canvas svg")) $(".hb-stage [data-action=zoom-stage]")?.click();
    };
    document.addEventListener("keydown", onKey);
    const prev = S.cleanup;
    S.cleanup = () => { document.removeEventListener("keydown", onKey); prev?.(); };
  }

  // ------------------------------------------------------------ public

  return {
    routes: [
      [/^\/handbook\/?$/, renderHome],
      [/^\/handbook\/c\/([^/?]+)/, renderChapter],
      [/^\/handbook\/p\/(.+)$/, renderPage],
      [/^\/handbook\/cards\/(.+)$/, renderCards],
      [/^\/handbook\/practice-plan\/?$/, renderPlan],
      [/^\/handbook\/about-this-copy\/?$/, renderAbout],
    ],
    // a card for the home page's learning paths
    homeCard() {
      const n = S.content.handbook?.pages;
      if (!n) return "";
      const readN = (S.progress.read || []).filter((id) => id.startsWith("hb:")).length;
      return `<a class="card path-card" href="#/handbook" style="--ic:${vis.hueOf("handbook")}">
        <div class="tile-head">${vis.icon("handbook", "", 48)}<h3>Tech Interview Handbook</h3></div>
        <div class="summary">The whole Tech Interview Handbook as a guided path: resume, coding, system design, behavioral, negotiation and algorithm cheatsheets, with checklists and flip cards.</div>
        <div class="pbar"><i style="width:${(readN / n) * 100}%"></i></div>
        <div class="row small muted"><span>${n} pages</span><span class="spacer"></span><b style="color:var(--text)">${readN}/${n} read</b></div>
        <span class="small path-go">${readN ? "Continue" : "Start reading"} →</span></a>`;
    },
    // "In the Tech Interview Handbook" links on a note page
    noteLinks(noteId) {
      const list = S.content.handbook?.note_links?.[noteId] || [];
      if (!list.length) return "";
      return `<section class="card note-section hb-note-links"><h2>📘 In the Tech Interview Handbook</h2>
        <div class="related">${list.map((l) => `<a href="${pageUrl(l.key)}">${read(l.key) ? `<span class="mark is-done">✓</span>` : `<span class="mark"></span>`}<span>${esc(l.title)}</span></a>`).join("")}</div></section>`;
    },
  };
}
