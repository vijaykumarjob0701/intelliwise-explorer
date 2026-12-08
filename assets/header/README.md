# Intelliwise shared header (v3)

Canonical files for the site-wide header used on every theintelliwise.com property.

- `header.css` — styles (self-contained; does not depend on the host page’s colours)
- `header.js` — mobile Menu button and current-site highlighting
- `snippet.html` — the HTML to paste into a page, or to drop into a Jekyll include

## Why a local copy, not a runtime load from the apex

These files are also served at `https://theintelliwise.com/assets/header/`, but each site should **host its own copy** and link it with a normal, render-blocking `<link>` / `<script defer>`.

That is the robust setup for GitHub Pages and Jekyll:

1. **No layout shift.** The header HTML is in the page, and the CSS is on the same origin in `<head>`. A cross-domain fetch from the apex would leave an unstyled or missing bar on first paint, and would jump when the CSS arrived.
2. **Each site still works on its own.** Jekyll’s `bundle exec jekyll serve`, a local `python3 -m http.server`, and a Pages deploy all work even if another subdomain is mid-deploy or its DNS is not live yet.
3. **One source of truth, updated by copy.** When the header changes, edit the files in `intelliwise-landing` (`assets/header/`), bump the version comment, and copy them into the other repos.

Do not `<link>` or `<script src>` these from `theintelliwise.com` on the other sites.

This Markdown file is excluded from the GitHub Pages Jekyll build. A previous wording of this page contained a Liquid example and that failed the 3 December 2026 deploy, so the live apex stayed on an older build without the shared header.

## Install

1. Copy `header.css` and `header.js` to `/assets/header/` on the site.
2. Paste `snippet.html` after the skip-to-content link (set `data-iw-site` to `home`, `blogs`, `skills`, `games`, `explorer`, `apps`, `courses`, or `tools`).
3. In `<head>`: `<link rel="stylesheet" href="/assets/header/header.css">`
4. Before `</body>` or with `defer`: `<script src="/assets/header/header.js" defer></script>`

## v3 change (Apps)

- New nav item **Apps** after Explorer. It links to `https://theintelliwise.com/apps/`, a page on the main site, not a subdomain.
- `header.js` marks Apps as the current page when the path starts with `/apps` on the main site.
- Every other site needs the new `snippet.html` nav line and the new `header.js`. `header.css` only changed its version comment.
