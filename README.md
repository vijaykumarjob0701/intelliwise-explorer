# Intelliwise Explorer

A short set of animated walk-throughs of the technical ideas that come up most often: how models write, vectors and indexes, keyword and hybrid search, RAG, and agents.
Home: **https://explorer.theintelliwise.com**

Twenty walk-throughs, each a step-by-step scene. Six of them have a "try it yourself" playground. Free, no sign-up.

The list of included walk-throughs is in `data/shortlist.json`. Theme and any local marks stay in this browser (`localStorage`). Nothing is sent to a server.

## How it is built

This repo is a static site. Walk-throughs live under `data/sims/`. The catalogue is `data/content.json`.

`static/js/api.js` is a static stand-in for the app's original HTTP API. Reads come from `data/`; writes go to `localStorage`.

If you add or drop a walk-through, update `data/shortlist.json` and rebuild `data/content.json` to match. Do not add notes, handbook or quiz data back into the catalogue.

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

- **Mermaid** (diagrams): MIT, `static/vendor/MERMAID-LICENSE`.
- **KaTeX** (maths): MIT, `static/vendor/katex/LICENSE`.
- Walk-throughs and code: © 2026 Vijay Kumar. You may read it and link to it. Ask before you republish it.
