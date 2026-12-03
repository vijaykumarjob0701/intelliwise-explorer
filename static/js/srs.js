// Same rules as app/srs.py. The server is the truth; this is used for
// instant feedback and for showing "next review in …" on the rating buttons.
const MIN_EASE = 1.3, MAX_EASE = 3.0, START_EASE = 2.5, STRONG_DAYS = 21;
const DAY = 86400000;

export const RATINGS = ["blanked", "shaky", "nailed"];

export function step(prev, rating, at = new Date()) {
  const s = prev && prev.review_count ? prev : { ease: START_EASE, interval: 0, reps: 0, lapses: 0, review_count: 0 };
  let { ease, interval, reps, lapses } = s;
  let due;
  if (rating === "blanked") {
    reps = 0; lapses += 1; ease = Math.max(MIN_EASE, ease - 0.2); interval = 0;
    due = new Date(at.getTime() + 10 * 60000);
  } else if (rating === "shaky") {
    ease = Math.max(MIN_EASE, ease - 0.15);
    interval = reps === 0 ? 1 : Math.max(1, interval * 1.2);
    reps += 1; due = new Date(at.getTime() + interval * DAY);
  } else {
    interval = reps === 0 ? 2 : reps === 1 ? 5 : interval * ease;
    ease = Math.min(MAX_EASE, ease + 0.05);
    reps += 1; due = new Date(at.getTime() + interval * DAY);
  }
  const out = {
    ease: +ease.toFixed(3), interval: +interval.toFixed(3), reps, lapses,
    due: due.toISOString().replace(/\.\d+Z$/, "Z"), last_rating: rating,
    last_reviewed: at.toISOString().replace(/\.\d+Z$/, "Z"), review_count: (s.review_count || 0) + 1,
  };
  out.mastery = mastery(out);
  return out;
}

export function mastery(s) {
  if (!s || !s.review_count) return "new";
  if (s.last_rating === "blanked" || s.reps < 2) return "learning";
  if (s.interval >= STRONG_DAYS) return "strong";
  return "reviewing";
}

export function score(s) {
  if (!s || !s.review_count) return 0;
  if (s.last_rating === "blanked") return 0.1;
  const base = s.last_rating === "shaky" ? 0.35 : 0.5;
  return Math.min(1, base + s.interval / 40);
}

export function isDue(s, now = Date.now()) {
  return !!(s && s.review_count && Date.parse(s.due) <= now);
}

export function humanInterval(state) {
  if (!state.interval) return "10 min";
  const d = state.interval;
  if (d < 1.5) return "1 day";
  if (d < 30) return `${Math.round(d)} days`;
  if (d < 365) return `${Math.round(d / 30)} mo`;
  return `${(d / 365).toFixed(1)} yr`;
}
