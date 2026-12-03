// Pictures for the app: card icons, topic pictures, the hero "stage" on a question page,
// the step player for step-through diagrams and the zoom lightbox.
// Everything here is drawn by this repo. Icons use currentColor, so they follow the light and dark themes.

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// ---------------------------------------------------------------- icons

// Each icon is drawn on a 48 x 48 grid: a soft filled shape (class "f") and line art on top.
const ICON_PATHS = {
  "ai-ml": `<circle class="f" cx="24" cy="24" r="17"/><circle cx="12" cy="16" r="3"/><circle cx="12" cy="32" r="3"/><circle cx="24" cy="12" r="3"/><circle cx="24" cy="24" r="3"/><circle cx="24" cy="36" r="3"/><circle cx="36" cy="24" r="3"/><path d="M15 16l6-3M15 17l6 6M15 31l6-6M15 32l6 3M27 13l7 9M27 24h6M27 35l7-9"/>`,
  companies: `<rect class="f" x="9" y="14" width="30" height="26" rx="3"/><path d="M9 40h30M14 40V10h14v30M28 18h8v22"/><path d="M18 15h2M22 15h2M18 21h2M22 21h2M18 27h2M22 27h2M31 24h2M31 30h2"/><path d="M19 40v-6h4v6"/>`,
  managerial: `<circle class="f" cx="24" cy="24" r="17"/><circle cx="17" cy="18" r="4"/><circle cx="31" cy="18" r="4"/><path d="M9 35c1-6 5-9 8-9s7 3 8 9M23 35c1-6 5-9 8-9s7 3 8 9"/><path d="M24 7v6M24 7l6 2-6 2"/>`,
  communication: `<path class="f" d="M7 12h24v16H17l-6 5v-5H7z"/><path d="M7 12h24v16H17l-6 5v-5H7z"/><path d="M33 19h8v14h-3v5l-6-5h-9v-3"/><path d="M12 18h14M12 23h9"/>`,
  "ai-ml/rag-and-retrieval": `<path class="f" d="M10 6h16l8 8v22H10z"/><path d="M10 6h16l8 8v22H10z M26 6v8h8"/><path d="M15 18h10M15 23h14M15 28h8"/><circle cx="32" cy="32" r="6"/><path d="M36.5 36.5L42 42"/>`,
  "ai-ml/cost-and-latency": `<circle class="f" cx="22" cy="27" r="14"/><circle cx="22" cy="27" r="14"/><path d="M22 27V19M22 27l6 4M18 8h8M22 8v5M35 13l3-3"/><circle cx="38" cy="38" r="6"/><path d="M38 35v6M36 36.5h3a1.5 1.5 0 010 3h-2"/>`,
  "ai-ml/agents-and-tools": `<rect class="f" x="11" y="14" width="26" height="20" rx="6"/><rect x="11" y="14" width="26" height="20" rx="6"/><circle cx="19" cy="24" r="2.5"/><circle cx="29" cy="24" r="2.5"/><path d="M24 8v6M20 34v5M28 34v5M6 22v6M42 22v6"/><circle cx="24" cy="7" r="2"/>`,
  "ai-ml/output-quality-and-evaluation": `<rect class="f" x="10" y="7" width="28" height="34" rx="4"/><rect x="10" y="7" width="28" height="34" rx="4"/><path d="M15 16l3 3 5-6M15 26l3 3 5-6M15 36l3-1"/><path d="M27 16h6M27 26h6M27 35h6"/>`,
  "ai-ml/safety-and-privacy": `<path class="f" d="M24 5l15 6v11c0 10-7 17-15 21C16 39 9 32 9 22V11z"/><path d="M24 5l15 6v11c0 10-7 17-15 21C16 39 9 32 9 22V11z"/><rect x="18" y="22" width="12" height="10" rx="2"/><path d="M20 22v-3a4 4 0 018 0v3"/>`,
  "ai-ml/fine-tuning-and-models": `<rect class="f" x="7" y="9" width="34" height="30" rx="5"/><path d="M14 12v24M24 12v24M34 12v24"/><rect x="10" y="17" width="8" height="5" rx="2"/><rect x="20" y="27" width="8" height="5" rx="2"/><rect x="30" y="14" width="8" height="5" rx="2"/>`,
  "ai-ml/serving-and-infrastructure": `<rect class="f" x="9" y="8" width="30" height="32" rx="4"/><rect x="9" y="8" width="30" height="9" rx="2"/><rect x="9" y="19.5" width="30" height="9" rx="2"/><rect x="9" y="31" width="30" height="9" rx="2"/><circle cx="15" cy="12.5" r="1.4"/><circle cx="15" cy="24" r="1.4"/><circle cx="15" cy="35.5" r="1.4"/><path d="M27 12.5h7M27 24h7M27 35.5h7"/>`,
  "ai-ml/production-operations": `<rect class="f" x="6" y="9" width="36" height="26" rx="4"/><rect x="6" y="9" width="36" height="26" rx="4"/><path d="M10 24h7l3-7 5 13 3-6h10"/><path d="M18 41h12M24 35v6"/>`,
  "ai-ml/system-design": `<rect class="f" x="18" y="6" width="12" height="10" rx="2"/><rect x="18" y="6" width="12" height="10" rx="2"/><rect x="6" y="32" width="12" height="10" rx="2"/><rect x="30" y="32" width="12" height="10" rx="2"/><path d="M24 16v8M12 32v-8h24v8"/><circle class="f" cx="24" cy="24" r="3"/>`,
  "ai-ml/vector-databases": `<path class="f" d="M10 11v26c0 3 6 5 14 5s14-2 14-5V11"/><ellipse cx="24" cy="11" rx="14" ry="5"/><path d="M10 11v26c0 3 6 5 14 5s14-2 14-5V11M10 24c0 3 6 5 14 5s14-2 14-5"/><circle cx="18" cy="35" r="1.6"/><circle cx="24" cy="36" r="1.6"/><circle cx="30" cy="34" r="1.6"/>`,
  "ai-ml/classic-machine-learning": `<rect class="f" x="7" y="8" width="34" height="32" rx="5"/><circle cx="16" cy="32" r="2.2"/><circle cx="22" cy="26" r="2.2"/><circle cx="28" cy="22" r="2.2"/><circle cx="35" cy="15" r="2.2"/><path d="M12 34l24-20"/><path d="M12 12h10v8H12zM17 12V8"/><path d="M12 16h10"/>`,
  "managerial/project-delivery": `<path class="f" d="M6 40l10-12 8 6 10-16 8 8v14z"/><path d="M6 40l10-12 8 6 10-16 8 8"/><path d="M34 18V6M34 6l7 3-7 3"/><path d="M6 40h36"/>`,
  "managerial/interview-stories": `<path class="f" d="M6 10h36v22H22l-8 7v-7H6z"/><path d="M6 10h36v22H22l-8 7v-7H6z"/><path d="M24 14l2.4 4.9 5.4.8-3.9 3.8.9 5.4-4.8-2.6-4.8 2.6.9-5.4-3.9-3.8 5.4-.8z"/>`,
  "system-design": `<rect class="f" x="7" y="7" width="34" height="34" rx="6"/><rect x="17" y="8" width="14" height="9" rx="2"/><rect x="7" y="31" width="12" height="9" rx="2"/><rect x="29" y="31" width="12" height="9" rx="2"/><path d="M24 17v7M13 31v-7h22v7"/><circle cx="24" cy="24" r="2.2"/>`,
  "system-design/deployment-and-containers": `<path class="f" d="M8 22h32v16H8z"/><path d="M8 22h32v16H8z"/><path d="M14 22v16M20 22v16M26 22v16M32 22v16"/><rect x="18" y="10" width="12" height="12" rx="1.5"/><path d="M24 10v12M4 38c4 4 8 4 12 0 4 4 8 4 12 0 4 4 8 4 12 0"/>`,
  "system-design/data-architecture": `<rect class="f" x="7" y="8" width="34" height="32" rx="5"/><circle cx="24" cy="24" r="4"/><rect x="8" y="10" width="10" height="8" rx="2"/><rect x="30" y="10" width="10" height="8" rx="2"/><rect x="8" y="30" width="10" height="8" rx="2"/><rect x="30" y="30" width="10" height="8" rx="2"/><path d="M18 14h6M30 14h-2M18 34h6M30 34h-2M24 20v-2M24 28v2"/>`,
  "system-design/reliability": `<path class="f" d="M24 6l15 6v10c0 9-6 16-15 20-9-4-15-11-15-20V12z"/><path d="M24 6l15 6v10c0 9-6 16-15 20-9-4-15-11-15-20V12z"/><path d="M15 25h5l3-6 4 11 3-5h4"/>`,
  dsa: `<rect class="f" x="6" y="9" width="36" height="30" rx="5"/><rect x="6" y="9" width="36" height="30" rx="5"/><path d="M17 18l-6 6 6 6M31 18l6 6-6 6"/><circle cx="20" cy="24" r="1.6"/><circle cx="24" cy="24" r="1.6"/><circle cx="28" cy="24" r="1.6"/>`,
  "dsa/arrays-and-strings": `<rect class="f" x="5" y="17" width="38" height="14" rx="2"/><path d="M5 17h38v14H5zM14.5 17v14M24 17v14M33.5 17v14"/><path d="M14.5 12h19M14.5 10v4M33.5 10v4"/><path d="M14.5 37h19"/>`,
  // Handbook section (the imported Tech Interview Handbook): the book, then one icon per chapter
  handbook: `<path class="f" d="M6 11c6-2 12-2 18 2 6-4 12-4 18-2v26c-6-2-12-2-18 2-6-4-12-4-18-2z"/><path d="M6 11c6-2 12-2 18 2 6-4 12-4 18-2v26c-6-2-12-2-18 2-6-4-12-4-18-2zM24 13v26"/><path d="M11 18c3-1 6-1 9 1M11 24c3-1 6-1 9 1M28 19c3-2 6-2 9-1M28 25c3-2 6-2 9-1"/>`,
  "handbook/introduction": `<circle class="f" cx="24" cy="24" r="17"/><circle cx="24" cy="24" r="17"/><path d="M30 18l-4 9-9 4 4-9z"/><circle cx="24" cy="24" r="1.5"/>`,
  "handbook/resume": `<path class="f" d="M12 6h17l7 7v29H12z"/><path d="M12 6h17l7 7v29H12zM29 6v7h7"/><circle cx="20" cy="17" r="3"/><path d="M16 25c1-3 7-3 8 0M17 31h14M17 36h10"/>`,
  "handbook/coding": `<rect class="f" x="6" y="9" width="36" height="30" rx="5"/><rect x="6" y="9" width="36" height="30" rx="5"/><path d="M6 16h36M18 24l-5 5 5 5M30 24l5 5-5 5M26 22l-4 14"/>`,
  "handbook/system-design": `<rect class="f" x="18" y="6" width="12" height="10" rx="2"/><rect x="18" y="6" width="12" height="10" rx="2"/><rect x="6" y="32" width="12" height="10" rx="2"/><rect x="30" y="32" width="12" height="10" rx="2"/><path d="M24 16v8M12 32v-8h24v8"/>`,
  "handbook/behavioral": `<circle class="f" cx="24" cy="24" r="17"/><circle cx="17" cy="18" r="4"/><circle cx="31" cy="18" r="4"/><path d="M9 35c1-6 5-9 8-9s7 3 8 9M23 35c1-6 5-9 8-9s7 3 8 9"/>`,
  "handbook/negotiation": `<circle class="f" cx="24" cy="24" r="16"/><circle cx="24" cy="24" r="16"/><path d="M29 17c-1-2-3-3-5-3-3 0-5 2-5 4 0 6 11 3 11 9 0 2-2 4-6 4-2 0-4-1-5-3M24 11v3M24 31v4"/>`,
  "handbook/algorithms": `<circle class="f" cx="24" cy="24" r="17"/><circle cx="24" cy="10" r="4"/><circle cx="12" cy="24" r="4"/><circle cx="36" cy="24" r="4"/><circle cx="18" cy="38" r="4"/><circle cx="30" cy="38" r="4"/><path d="M21 13l-6 8M27 13l6 8M14 28l3 6M34 28l-3 6"/>`,
  "handbook/beyond": `<path class="f" d="M24 5c7 5 9 13 7 22H17C15 18 17 10 24 5z"/><path d="M24 5c7 5 9 13 7 22H17C15 18 17 10 24 5z"/><circle cx="24" cy="17" r="3"/><path d="M17 27l-5 6 6-1M31 27l5 6-6-1M21 32l3 9 3-9"/>`,
  "handbook/blog": `<path class="f" d="M10 38l4-12L32 8l8 8-18 18z"/><path d="M10 38l4-12L32 8l8 8-18 18zM28 12l8 8M14 26l8 8"/><path d="M8 42h20"/>`,
  "handbook/extras": `<path class="f" d="M8 16l16-8 16 8v18l-16 8-16-8z"/><path d="M8 16l16-8 16 8v18l-16 8-16-8zM8 16l16 8 16-8M24 24v18"/>`,
  company: `<rect class="f" x="8" y="8" width="32" height="32" rx="9"/><rect x="8" y="8" width="32" height="32" rx="9"/>`,
};

const HUES = {
  "ai-ml": "#5b6be0", companies: "#2f9e63", managerial: "#c98a12", communication: "#d04a7f",
  "ai-ml/rag-and-retrieval": "#5b6be0", "ai-ml/cost-and-latency": "#c98a12", "ai-ml/agents-and-tools": "#7b61ff",
  "ai-ml/output-quality-and-evaluation": "#2f9e63", "ai-ml/safety-and-privacy": "#d04a4f", "ai-ml/fine-tuning-and-models": "#b05cc8",
  "ai-ml/serving-and-infrastructure": "#3b8fd0", "ai-ml/production-operations": "#e0702b", "ai-ml/system-design": "#4a8f8f",
  "ai-ml/vector-databases": "#6b5be0", "ai-ml/classic-machine-learning": "#c47a1a", "companies/google": "#3b8fd0", "companies/microsoft": "#2f9e63", "companies/stripe": "#7b61ff",
  "managerial/project-delivery": "#c98a12", "managerial/interview-stories": "#d04a7f",
  "system-design": "#2f8fa0", "system-design/deployment-and-containers": "#2f8fa0", "system-design/data-architecture": "#c47a1a", "system-design/reliability": "#d04a4f",
  dsa: "#7b61ff", "dsa/arrays-and-strings": "#7b61ff",
  handbook: "#e0702b", "handbook/introduction": "#5b6be0", "handbook/resume": "#2f9e63", "handbook/coding": "#7b61ff",
  "handbook/system-design": "#2f8fa0", "handbook/behavioral": "#d04a7f", "handbook/negotiation": "#c98a12",
  "handbook/algorithms": "#3b8fd0", "handbook/beyond": "#e0702b", "handbook/blog": "#b05cc8", "handbook/extras": "#636a82",
};

export function hueOf(area, cat) {
  return HUES[cat ? `${area}/${cat}` : area] || HUES[area] || "#5b6be0";
}

// A card icon for an area (cat empty) or a topic. Company topics get a plain letter badge, never a logo.
export function icon(area, cat = "", size = 44, label = "") {
  const key = cat ? `${area}/${cat}` : area;
  let body = ICON_PATHS[key];
  if (!body && area === "companies" && cat) {
    body = ICON_PATHS.company + `<text x="24" y="30.5" text-anchor="middle" class="ic-letter">${esc(cat[0].toUpperCase())}</text>`;
  }
  body ||= ICON_PATHS[area] || ICON_PATHS["ai-ml"];
  return `<span class="ic" style="--ic:${hueOf(area, cat)}" ${label ? `role="img" aria-label="${esc(label)}"` : `aria-hidden="true"`}><svg viewBox="0 0 48 48" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${body}</svg></span>`;
}

// ---------------------------------------------------------------- topic pictures

const COMPANY_PATH = [
  ["CV and application", "Tailor your CV to the role: results with numbers."],
  ["Recruiter screen", "A short call about the role, location and timing."],
  ["Technical rounds", "Coding or system design, depending on the role."],
  ["Behavioural rounds", "Real stories about teamwork, impact and learning."],
  ["Decision and offer", "Feedback is reviewed together, then an offer or a no."],
];

// The usual flow of each topic, in a few steps. Used when a question has no picture of its own.
const FLOWS = {
  "ai-ml/rag-and-retrieval": [["Question", "A user asks something in plain words."], ["Embed", "The question becomes a vector."], ["Retrieve", "The index returns the closest chunks."], ["Rerank", "The best chunks are put first."], ["Answer + cite", "The model answers from them and cites them."]],
  "ai-ml/cost-and-latency": [["Request", "A request arrives with a prompt."], ["Cache", "A cached answer is the cheapest and fastest."], ["Route", "Easy work goes to a small model."], ["Generate", "Fewer tokens in and out means less cost."], ["Measure", "Track cost and latency per request."]],
  "ai-ml/agents-and-tools": [["Goal", "The agent gets a task."], ["Plan", "It decides the next action."], ["Call a tool", "It calls an API or a function."], ["Observe", "It reads the result."], ["Stop or loop", "It stops when done or when a limit is hit."]],
  "ai-ml/output-quality-and-evaluation": [["Output", "The model writes an answer."], ["Check format", "Validate it against a schema."], ["Test set", "Compare with known good answers."], ["Judge", "A rubric or a judge model scores it."], ["Track", "Watch scores over time and per release."]],
  "ai-ml/safety-and-privacy": [["Input", "User text and documents come in."], ["Redact", "Personal data is masked first."], ["Guard", "Instructions in data are treated as data."], ["Model", "The model works on the clean input."], ["Filter", "The output is checked before it is shown."]],
  "ai-ml/fine-tuning-and-models": [["Task", "Define what good output looks like."], ["Prompt first", "Try prompting and retrieval before training."], ["Data", "Collect clean examples."], ["Train", "Fine-tune, often with LoRA."], ["Evaluate", "Compare against the base model."]],
  "ai-ml/serving-and-infrastructure": [["Request", "A user request arrives."], ["Load balancer", "It is sent to a free server."], ["Batch", "Requests are grouped to use the GPU well."], ["GPU", "The model runs on the GPU."], ["Stream", "Tokens stream back as they are made."]],
  "ai-ml/production-operations": [["Deploy", "A new version goes out."], ["Trace", "Every step is logged with timings."], ["Alert", "Bad numbers raise an alert."], ["Debug", "Traces show where it went wrong."], ["Fix + test", "Fix it and add a test for it."]],
  "ai-ml/system-design": [["Requirements", "Users, scale and limits first."], ["API", "What goes in and what comes out."], ["Data", "Where data lives and how it flows."], ["Scale", "Caches, queues and replicas."], ["Trade-offs", "Say what you gave up and why."]],
  "ai-ml/vector-databases": [["Chunks", "Documents are split into chunks."], ["Embed", "Each chunk becomes a vector."], ["Index", "Vectors go into an ANN index such as HNSW."], ["Search", "Find the nearest vectors to a query."], ["Filter", "Apply metadata and permission filters."]],
  "ai-ml/classic-machine-learning": [["Data", "Clean the table and watch for leakage."], ["Split", "Hold out a test set before you fit."], ["Baseline", "Start with a simple model."], ["Measure", "Pick a metric that matches the decision."], ["Improve", "Then try a richer model, or stop."]],
  "system-design/deployment-and-containers": [["Recipe", "A Dockerfile lists the base image, packages and code."], ["Build", "CI builds one tagged image."], ["Store", "The image goes to a registry."], ["Run", "Every environment runs the same image."], ["Configure", "Settings and secrets are passed in at run time."]],
  "system-design/data-architecture": [["Model", "Shape events into facts and dimensions."], ["Own", "Domains publish data as products."], ["Refine", "Quality goes up from raw to business-ready."], ["Serve", "Batch gives history; a stream gives the last minutes."], ["Query", "Merge the views and say what can still disagree."]],
  "system-design/reliability": [["Symptom", "Note who fails, where and since when."], ["Isolate", "Did the request reach the server? Network or app?"], ["Layer by layer", "Check DNS, IPv6, proxies, limits and sessions in turn."], ["Fix", "Change the rule that hurts real users, not just the one user."], ["Watch", "Add a metric or alert so it shows up next time."]],
  "dsa/arrays-and-strings": [["Restate", "Inputs, outputs and limits; ask about empty and negative values."], ["Brute force", "Say the simple O(n²) idea first."], ["Pattern", "Spot the pattern: running sum, two pointers, sliding window."], ["Code", "Write the one-pass solution."], ["Test", "Walk a small example and the edge cases."]],
  "managerial/project-delivery": [["Goal", "Agree what success means."], ["Plan", "Break the work down and find risks."], ["Align", "Get the people who matter on board."], ["Deliver", "Ship in small steps and report progress."], ["Review", "Look back and improve the next one."]],
  "managerial/interview-stories": [["Situation", "Where and when, in one or two lines."], ["Task", "What you had to do."], ["Action", "What you did, in the first person."], ["Result", "The outcome, with numbers if you have them."], ["Lesson", "What you learned or would change."]],
};

export function topicFlow(area, cat) {
  return FLOWS[`${area}/${cat}`] || (area === "companies" ? COMPANY_PATH : [["Question", "Read the question."], ["Think", "Plan your answer."], ["Answer", "Say it out loud, then check."]]);
}

// Draws a topic flow as a steppable SVG (same sd- classes as the repo's step diagrams).
// vertical = true stacks the boxes, which reads better on a phone.
export function flowSvg(steps, { title = "", vertical = false } = {}) {
  const n = steps.length;
  const W = vertical ? 360 : 760;
  const bw = vertical ? 260 : Math.min(128, (W - 60 - (n - 1) * 26) / n);
  const bh = vertical ? 48 : 66;
  const gap = vertical ? 22 : (W - 60 - n * bw) / Math.max(1, n - 1);
  const H = vertical ? 54 + n * bh + (n - 1) * gap + 24 : 200;
  const id = "sd-arrow-flow";
  let out = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" class="sd-svg" role="img" aria-label="${esc(title + ": " + steps.map((s) => s[0]).join(", then "))}" data-steps="${n}">
    <defs><marker id="${id}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" class="sd-arrowhead"/></marker></defs>
    <rect class="sd-bg" x="1" y="1" width="${W - 2}" height="${H - 2}" rx="18"/>
    <text class="sd-h" x="24" y="34">${esc(title)}</text>`;
  const colors = ["sd-blue", "sd-amber", "sd-violet", "sd-green", "sd-gray", "sd-red"];
  steps.forEach(([label, caption], i) => {
    const x = vertical ? (W - bw) / 2 : 30 + i * (bw + gap);
    const y = vertical ? 54 + i * (bh + gap) : 84;
    const words = label.split(" ");
    const lines = !vertical && label.length > 12 && words.length > 1 ? [words.slice(0, Math.ceil(words.length / 2)).join(" "), words.slice(Math.ceil(words.length / 2)).join(" ")] : [label];
    const ty = y + bh / 2 + 5 - (lines.length - 1) * 8;
    const arrow = i < n - 1 ? (vertical
      ? `<path class="sd-line" d="M${W / 2},${y + bh + 2} L${W / 2},${y + bh + gap - 3}" marker-end="url(#${id})"/>`
      : `<path class="sd-line" d="M${x + bw + 3},${y + bh / 2} L${x + bw + gap - 4},${y + bh / 2}" marker-end="url(#${id})"/>`) : "";
    out += `<g class="sd-step" data-step="${i + 1}" data-caption="${esc(label + ": " + caption)}">
      <rect class="${colors[i % colors.length]}" x="${x}" y="${y}" width="${bw}" height="${bh}" rx="12"/>
      ${lines.map((l, k) => `<text class="sd-t" x="${x + bw / 2}" y="${ty + k * 17}" text-anchor="middle">${esc(l)}</text>`).join("")}
      <circle class="sd-badge" cx="${x + 2}" cy="${y + 2}" r="11"/><text class="sd-badge-t" x="${x + 2}" y="${y + 6}" text-anchor="middle">${i + 1}</text>
      ${arrow}</g>`;
  });
  return out + `</svg>`;
}

// ---------------------------------------------------------------- step-through diagrams

// Loads a repo step diagram (*-steps.svg) and returns a clean inline <svg> element.
// Scripts, event attributes, styles and outside links are removed; the app's own sd- styles apply instead.
export async function loadStepSvg(src) {
  const res = await fetch(src);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const doc = new DOMParser().parseFromString(await res.text(), "image/svg+xml");
  const svg = doc.documentElement;
  if (svg.nodeName !== "svg") throw new Error("not an SVG");
  svg.querySelectorAll("script, foreignObject, style, iframe").forEach((x) => x.remove());
  svg.querySelectorAll("*").forEach((el) => {
    for (const a of [...el.attributes]) {
      if (/^on/i.test(a.name) || (/href$/i.test(a.name) && !a.value.startsWith("#"))) el.removeAttribute(a.name);
    }
  });
  svg.removeAttribute("width");
  svg.removeAttribute("height");
  svg.classList.add("sd-svg");
  return document.importNode(svg, true);
}

// Turns a rendered Mermaid flowchart into steps: one node at a time, in the order they were written.
export function mermaidSteps(svg) {
  const nodes = [...svg.querySelectorAll("g.node")];
  if (nodes.length < 2) return null;
  return nodes.map((g) => ({ els: [g], caption: g.textContent.trim().replace(/\s+/g, " ") }));
}

function sdSteps(svg) {
  const groups = [...svg.querySelectorAll(".sd-step")].sort((a, b) => a.dataset.step - b.dataset.step);
  return groups.length ? groups.map((g) => ({ els: [g], caption: g.dataset.caption || "" })) : null;
}

// Adds Play / Back / Step / Reset and step dots under a diagram. Step 0 shows the whole picture.
export function stepPlayer(fig, svg, { mermaid = false, intro = "" } = {}) {
  const steps = mermaid ? mermaidSteps(svg) : sdSteps(svg);
  if (!steps) return null;
  const n = steps.length;
  const ctl = document.createElement("div");
  ctl.className = "sp";
  ctl.innerHTML = `
    <div class="sp-row">
      <button class="btn sp-btn" data-sp="reset" title="Reset: show the whole picture" aria-label="Reset">⟲</button>
      <button class="btn sp-btn" data-sp="prev" title="Previous step (,)" aria-label="Previous step">‹</button>
      <button class="btn primary sp-play" data-sp="play" title="Play or pause (P)"><span class="lbl">▶ Play</span></button>
      <button class="btn sp-btn" data-sp="next" title="Next step (.)" aria-label="Next step">›</button>
      <div class="sp-dots" role="tablist" aria-label="Steps">${steps.map((_, i) => `<button data-sp-go="${i + 1}" aria-label="Step ${i + 1}" title="Step ${i + 1}"><span>${i + 1}</span></button>`).join("")}</div>
      <span class="sp-count small muted"></span>
    </div>
    <p class="sp-caption" aria-live="polite"></p>`;
  fig.appendChild(ctl);
  svg.classList.add("stepping");
  let cur = 0, timer = null;
  const caption = $(".sp-caption", ctl);
  const show = (k) => {
    cur = Math.max(0, Math.min(n, k));
    svg.classList.toggle("sp-on", cur > 0);
    steps.forEach((s, i) => s.els.forEach((el) => {
      el.classList.toggle("sp-past", cur > 0 && i + 1 < cur);
      el.classList.toggle("sp-cur", i + 1 === cur);
      el.classList.toggle("sp-future", cur > 0 && i + 1 > cur);
    }));
    $$("[data-sp-go]", ctl).forEach((b, i) => { b.classList.toggle("on", i + 1 === cur); b.classList.toggle("past", i + 1 < cur); });
    $(".sp-count", ctl).textContent = cur ? `Step ${cur} of ${n}` : `${n} steps`;
    // on a narrow screen the wide diagram scrolls sideways: bring the current step into view
    const box = svg.closest(".stage-canvas");
    if (cur && box && box.scrollWidth > box.clientWidth + 4) {
      const r = steps[cur - 1].els[0].getBoundingClientRect(), b = box.getBoundingClientRect();
      box.scrollTo({ left: box.scrollLeft + r.left - b.left - (b.width - r.width) / 2, behavior: "smooth" });
    }
    caption.innerHTML = cur ? `<b>${cur}.</b> ${esc(steps[cur - 1].caption)}` : esc(intro || "The whole picture. Press Play, or step through it one part at a time.");
  };
  const stop = () => { clearInterval(timer); timer = null; $(".sp-play .lbl", ctl).textContent = cur >= n ? "↻ Replay" : "▶ Play"; };
  const play = () => {
    if (timer) return stop();
    if (cur >= n) show(0);
    $(".sp-play .lbl", ctl).textContent = "❚❚ Pause";
    show(cur + 1);
    timer = setInterval(() => { if (cur >= n) stop(); else show(cur + 1); if (cur >= n) stop(); }, 2600);
  };
  ctl.addEventListener("click", (e) => {
    const b = e.target.closest("[data-sp], [data-sp-go]");
    if (!b) return;
    e.stopPropagation();
    if (b.dataset.spGo) { stop(); show(+b.dataset.spGo); return; }
    const a = b.dataset.sp;
    if (a === "play") play();
    else { stop(); show(a === "reset" ? 0 : a === "prev" ? cur - 1 : cur + 1); }
  });
  show(0);
  return {
    get step() { return cur; }, total: n,
    next() { stop(); if (cur >= n) return false; show(cur + 1); return true; },
    prev() { stop(); show(cur - 1); },
    reset() { stop(); show(0); },
    play,
    destroy: stop,
  };
}

// ---------------------------------------------------------------- lightbox

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function openLightbox(source, alt = "") {
  closeLightbox();
  const box = document.createElement("div");
  box.className = "lightbox";
  box.id = "lightbox";
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-modal", "true");
  box.setAttribute("aria-label", alt ? `Zoomed picture: ${alt}` : "Zoomed picture");
  box.innerHTML = `<div class="lb-bar"><span class="small">${esc(alt)}</span><span class="spacer"></span>
      <button class="btn" data-lb="out" aria-label="Zoom out">−</button><button class="btn" data-lb="fit">Fit</button><button class="btn" data-lb="in" aria-label="Zoom in">+</button>
      <button class="btn primary" data-lb="close" aria-label="Close">✕ Close</button></div>
    <div class="lb-stage"><div class="lb-inner"></div></div>`;
  const inner = $(".lb-inner", box);
  const clone = source.cloneNode(true);
  clone.removeAttribute("width");
  clone.removeAttribute("height");
  clone.removeAttribute("style");
  // keep marker and title ids unique while the copy is on screen
  if (clone.tagName.toLowerCase() === "svg") clone.querySelectorAll("[id]").forEach((el) => {
    const old = el.id, neu = `lb-${old}`;
    clone.querySelectorAll("*").forEach((x) => [...x.attributes].forEach((a) => { if (a.value.includes(`#${old})`) || a.value === `#${old}`) x.setAttribute(a.name, a.value.replace(`#${old}`, `#${neu}`)); }));
    el.id = neu;
  });
  inner.appendChild(clone);
  let zoom = 1;
  const apply = () => { inner.style.width = `${zoom * 100}%`; box.classList.toggle("zoomed", zoom > 1); };
  box.addEventListener("click", (e) => {
    const a = e.target.closest("[data-lb]")?.dataset.lb;
    if (a === "close" || e.target === box || e.target.classList.contains("lb-stage")) closeLightbox();
    else if (a === "in") { zoom = Math.min(4, zoom * 1.5); apply(); }
    else if (a === "out") { zoom = Math.max(1, zoom / 1.5); apply(); }
    else if (a === "fit") { zoom = 1; apply(); }
    else if (e.target.closest(".lb-inner") && zoom === 1) { zoom = 2; apply(); }
  });
  const onKey = (e) => {
    if (e.key === "Escape") { e.stopPropagation(); closeLightbox(); }
    else if (e.key === "+" || e.key === "=") { zoom = Math.min(4, zoom * 1.5); apply(); }
    else if (e.key === "-") { zoom = Math.max(1, zoom / 1.5); apply(); }
  };
  document.addEventListener("keydown", onKey, true);
  box._off = () => document.removeEventListener("keydown", onKey, true);
  box._back = document.activeElement;
  document.body.appendChild(box);
  $("[data-lb=close]", box).focus();
}

export function closeLightbox() {
  const box = $("#lightbox");
  if (!box) return;
  box._off?.();
  box.remove();
  box._back?.focus?.();
}

// Makes every picture inside root open in the lightbox on click (images, Mermaid and step diagrams).
export function wireZoom(root) {
  root.addEventListener("click", (e) => {
    if (e.target.closest("a, button, .sp, .sim")) return;
    const img = e.target.closest(".md img, .stage img");
    const svg = !img && e.target.closest(".md .mermaid, .stage-canvas, .topic-figure");
    if (!img && !svg) return;
    const pic = img || svg.querySelector("svg");
    if (!pic) return;
    openLightbox(pic, img ? img.alt : pic.getAttribute("aria-label") || pic.querySelector("title")?.textContent || "Diagram");
  });
}
