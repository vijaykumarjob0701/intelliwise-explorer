# Intelliwise Explorer

A read-only, browsable set of study notes, animated walk-throughs and practice rounds on AI and ML, system design and algorithms.
Planned home: **https://explorer.theintelliwise.com** (not live yet).

- **Notes:** about 150 notes, each with a short answer, an explanation, an example and follow-ups.
- **Walk-throughs:** 86 animated, step-by-step scenes. Some have a "try it yourself" playground.
- **Practice:** flashcards with spaced repetition, and timed rounds.
- **Progress:** read marks, bookmarks, checklist ticks and review history are saved in your browser (`localStorage`, prefix `iw.explorer.`). Nothing is sent to a server. Settings → Export gives you a JSON copy.

## How it is built

This repo is a static export. The source notes live in a private repo. A small export script turns them into JSON under `data/`:

- `content.json`: the catalogue
- `notes/`, `sims/`, `doc/`, `hb/`: one file per page
- `search.json`: the client-side search index

`static/js/api.js` is a static stand-in for the app's original HTTP API. Reads come from `data/`; writes go to `localStorage`.
Please do not edit `data/` by hand. Re-run the export instead.

## Run locally

```bash
python3 -m http.server 8000
# open http://localhost:8000/
```

The site uses absolute paths (`/static/...`, `/data/...`), so serve the repo root as the site root.
On GitHub Pages this needs the custom domain (`CNAME`), not the `username.github.io/intelliwise-explorer/` path.

## Analytics

Google Analytics 4, same property as blogs.theintelliwise.com (`G-57ZMP2XQLQ`), with `content_group: 'explorer'`.
The site is a single page with `#/...` routes. Automatic page views are off (`send_page_view: false`). The app sends a `page_view` itself on load and on every route change, with the hash included in `page_location`.

## Credits and licences

- **Handbook section:** the [Tech Interview Handbook](https://www.techinterviewhandbook.org/) by Yangshun Tay and contributors, MIT licence. See `licenses/tech-interview-handbook-MIT.txt`. The text is the upstream text, with ads and site-only metadata left out.
- **Mermaid** (diagrams): MIT, `static/vendor/MERMAID-LICENSE`.
- **KaTeX** (maths): MIT, `static/vendor/katex/LICENSE`.
- Everything else (notes, walk-throughs, code): © 2026 Vijay Kumar. You may read it and link to it. Ask before you republish it.
