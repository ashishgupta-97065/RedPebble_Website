# RedPebble Website

Marketing site for **RedPebble** (an AI advisory practice), live at **https://redpebble.ai**.
Static only — HTML, CSS, client-side JS, WebGL. No backend, no build framework.

## Deployment (live setup — reuse, don't recreate)

### GitHub
- Repo: https://github.com/ashishgupta-97065/RedPebble_Website
- Default & production branch: `main`. Pushing to `main` is the deploy trigger.

### Hosting — Cloudflare Workers (static assets)  [NOT Vercel/Pages]
- Connected to the GitHub repo via Cloudflare "Workers Builds" (Git integration).
- Every push to `main` → Cloudflare runs `npx wrangler deploy` → live in ~30s. No manual step.
- Worker/project: `redpebble-website` · Worker URL: https://redpebble-website.ashishgupta97065.workers.dev
- Cloudflare account: ashishgupta97065@gmail.com
- Config: `wrangler.jsonc` at repo root serves `./public`:
      { "name": "redpebble-website", "compatibility_date": "2024-11-01",
        "assets": { "directory": "./public" } }
- Note: Cloudflare's default `html_handling` 307-redirects `*.html` to the extension-less
  path; the DC runtime's `fetch()` follows redirects, so `*.dc.html` views still load fine.

### Domains (Cloudflare-registered, same account)
- redpebble.ai (apex) — canonical, Custom Domain on the Worker.
- www.redpebble.ai → 301 → https://redpebble.ai (proxied CNAME `www` + "WWW to root" Redirect Rule).

## What gets served — `public/` (the DEPLOYED, flattened build)

The site is a "Design Component" (DC) app. The DC runtime (`support.js`) fetches sibling
`*.dc.html` views **by name from the same directory** (`COMPONENT_DIR = "."`). So everything
the entry needs sits flat in `public/`, with shared `assets/` at the root:

```
public/
  index.html                  # the ROUTER (entry). Detects device:
                              #   ?view=mobile / ?view=desktop override, else MOBILE by default.
  main.dc.html                # black liquid-ripple WebGL site (default for all devices)
  skip_pebble.dc.html         # boy-skips-stone WebGL scene (opt-in via "Skip the Pebble" → ?view=desktop)
  privacy.html                # plain static Privacy Policy, served at /privacy (HAND-AUTHORED HERE —
                              #   not in the design-tool zip; keep it when re-flattening). Linked from
                              #   a line under the contact form's Send button in both views.
  terms.html                  # plain static Terms of Service, served at /terms (HAND-AUTHORED HERE, same
                              #   styles as privacy.html). privacy.html §06 + terms.html §04 are the YouTube
                              #   API compliance text (YouTube ToS, Google Privacy Policy, deletion/revoke).
  redpebble-shared.js         # shared logic: sendContact() etc. (CONTACT_EMAIL = ag@redpebble.ai)
  support.js                  # DC runtime (never hand-edit)
  assets/...                  # shared images / 3D models; views reference them as ../assets/...
```

- Views reference `./support.js`, `./redpebble-shared.js` (siblings) and `../assets/...`.
  Served at the site root, `../assets/` resolves to `/assets/` (URL root-clamping) — works.
- Runtime deps load from CDNs at view time (React→unpkg, three.js→cdnjs/jsdelivr, Google Fonts).
  Real browsers fetch these fine; a sandboxed/headless browser may be blocked from them.

## Source vs. deploy

Sources are authored externally (a design tool) and delivered as a zip with this layout:
`code/` (the working folder: `RedPebble Site.dc.html` = entry, the two views, the two .js)
and a shared `code/../assets/`, plus `archive/` (version history — **gitignored, not deployed**).

To deploy a new zip:
1. Flatten `code/` into `public/`: `RedPebble Site.dc.html` → `public/index.html`; copy the two
   `*.dc.html` views + `redpebble-shared.js` + `support.js` as-is (keep exact names); copy
   `assets/` → `public/assets/`.
2. Do NOT deploy `archive/` (kept in `.gitignore`).
3. Keep `public/privacy.html` and `public/terms.html`, and re-add (in both views, if the new zip lacks them):
   - the "By sending, you agree to our Privacy Policy and Terms" line under the Send button;
   - the `.rp-legal` footer strip (YouTube logo + "RedPebble on YouTube" · Privacy Policy · Terms of
     Service). It's YouTube compliance evidence: the homepage must show the Privacy link with YouTube
     branding. Mobile: bottom-centre of the root div; desktop: bottom-right.
4. Commit & push to `main`; Cloudflare auto-rebuilds. Verify at https://redpebble.ai.

## Conventions

- Static & dependency-light. Edit shared cross-platform logic in `redpebble-shared.js`, not per-view.
- Contact: form posts via FormSubmit AJAX to `ag@redpebble.ai` (mailto fallback). FormSubmit needs
  a one-time activation — the first real submission emails a confirmation link to that inbox.
- Palette: black bg, single red accent `#e40f00`; fonts Montserrat (mobile) / Manrope + Cormorant.

## v2 (staging path for the LinkedIn revamp): `public/v2/` → https://redpebble.ai/v2/

A parallel copy of the site, live in production but `noindex`, so it can be reviewed and linked
from LinkedIn posts before it replaces the root. The live `/` is untouched until promotion.

- **Layout:** `public/v2/` has the same flat DC layout as the root (`index.html` router, both views,
  `redpebble-shared.js`, verbatim `support.js`, `privacy.html`, `terms.html`) plus `pages.css`,
  `case-studies/` (index + 4), `insights/` (index + 1 starter article) and `_og/template.html`.
- **Assets:** v2 files use ABSOLUTE `/assets/...` paths (root assets are shared, nothing duplicated).
  Per-case-study share images live in `public/assets/og/<slug>.png` (1200×630, rendered from
  `/v2/_og/template?stat=..&title=..&ctx=..` with a headless browser).
- **Icons / logo:** the glossy pebble stack (red / grey / black) has a TRANSPARENT master at
  `design/redpebble-icon-master.png` (not deployed; the bottom stone has an added rim light + sheen so it
  reads on black, the unlit original is `design/redpebble-icon-master-raw.png`). Derived: `favicon-32.png`, `favicon.png` (transparent),
  `redpebble-icon-512.png` (transparent), `apple-touch-icon.png` (180, on black), `redpebble-linkedin-400.png`
  (on black, LinkedIn company logo). The same stones are composited into `redpebble-logo-white.png`
  (header), `redpebble-logo.png` (full logo / JSON-LD) and `og-image.png`; the case-study share images
  pick up the header logo via `_og/template.html`. These files are shared with the live root.
- **Links:** internal links are extension-less (`/v2/privacy`, `/v2/case-studies/x`): Cloudflare 307s `*.html`.
- **Copy edits go to v2 only** until promotion; target promotion within 2–3 weeks of launch so the
  two copies don't drift. Draft copy is marked `TODO-verify` (KPI context lines, case-study bodies,
  quotes, the insights article). Ashish must confirm each claim.
- **`index.html` extras:** `#rp-hero` (static first paint; becomes the whole landing page if the view
  fails: no WebGL, CDN blocked, 6s timeout), `#rp-fallback-contact` (plain form), `#rp-seo` (screen-reader /
  crawler copy of the canvas text) and Organization JSON-LD.

### Config (all in `public/v2/redpebble-shared.js`, top of file)
- `LINKEDIN_PARTNER_ID = ''`: set to the Insight Tag Partner ID (Campaign Manager → Analyze → Insight Tag).
  Empty = no tag, no consent bar, no "Cookie settings" link. When set, the tag loads only after Accept.
- `BOOKING_URL = ''`: set to a Calendly/Cal.com link to show "Book 20 min with Ashish" (thank-you
  screens, case studies). Empty = hidden.

### Tagging LinkedIn post links
`https://redpebble.ai/v2/case-studies/<slug>?utm_source=linkedin&utm_medium=social&utm_campaign=<theme>&utm_content=<post-slug>`
Default target: the case study matching the post. First touch is kept for the session, and every
enquiry email includes utm_source/medium/campaign/content + referrer.

### Reading source counts
The site sends beacons to `/__event/<event>/<utm_source|direct>/<utm_content|none>` (they 404 by design).
Cloudflare dashboard → the Worker → Analytics/Logs, filter path starts with `/__event/`. Events:
`contact-submit`, `contact-fail-api`, `contact-fail-inapp`, `contact-fail-mailto`, `cta-see-how`,
`follow-linkedin`, `founder-linkedin`, `book-call`, `casestudy-view-<slug>`, `casestudy-index-view`,
`insight-view-<slug>`, `insights-view`, `view-fallback-webgl`, `view-fallback-timeout`.

**Weekly check:** look at the `/__event/` counts. If `contact-fail-api` > 0, check the FormSubmit
activation and the ag@redpebble.ai inbox, then send a test enquiry. If `contact-submit` = 0 for a week
while posts are going out, test the form from the LinkedIn app. A high `view-fallback-*` rate means
check the CDNs (unpkg / cdnjs).

### Checks (run before every push touching v2)
    node --test scripts/test-*.mjs      # shared-JS unit tests (attribution, beacons, sendContact, consent, ...)
    node scripts/check-copy-sync.mjs    # canvas copy (hops / HOPS) must appear in #rp-seo; no retired copy
    node scripts/check-seo.mjs          # every v2 page: lang, title <=60, description 70-160, canonical,
                                        #   og/twitter tags, one <h1>, img alt, valid JSON-LD (Article/Breadcrumb)
Neither is deployed (`scripts/` is outside `public/`).

### YouTube compliance note
v2 replaces the footer's YouTube link with LinkedIn. Before promoting, confirm the YouTube API
verification no longer needs the YouTube-branded homepage link (privacy §06 / terms §04 remain).
If it still does, keep a YouTube link in the `.rp-legal` strip.

### Promotion checklist (v2 → root)
1. `grep -r TODO-verify public/v2` is empty (or each remaining marker explicitly accepted).
2. Copy `public/v2/*` over `public/` (keep `support.js` as is).
3. Strip the `/v2/` prefixes from links everywhere, INCLUDING the consent bar's privacy link in
   `redpebble-shared.js` and the `#rp-seo` / `#rp-hero` links in `index.html`.
4. Remove `<meta name="robots" content="noindex">`; rewrite canonicals and og:url to root URLs.
5. Add `/case-studies/...` and `/insights/...` to `public/sitemap.xml`.
   Then `node scripts/check-seo.mjs --promoted` must pass (fails on any noindex or leftover `/v2/` URL,
   including the breadcrumb / Article JSON-LD on case studies and insights).
6. **Uncomment `/v2/* /:splat 301` in `public/_redirects`** (mandatory; verified that Workers static
   assets parse `_redirects`, including `:splat`).
7. Push, then verify `curl -I https://redpebble.ai/v2/case-studies/x` → 301 → `/case-studies/x`.
