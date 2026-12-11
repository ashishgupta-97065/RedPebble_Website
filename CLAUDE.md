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
                              #   Extras outside <x-dc>: #rp-hero (static first paint; becomes the whole
                              #   landing page if the view fails: no WebGL, CDN blocked, 6s timeout),
                              #   #rp-fallback-contact (plain form), #rp-seo (screen-reader / crawler copy
                              #   of the canvas text), Organization JSON-LD.
  main.dc.html                # black liquid-ripple WebGL site (default for all devices)
  skip_pebble.dc.html         # boy-skips-stone WebGL scene (opt-in via "Skip the Pebble" → ?view=desktop)
  privacy.html, terms.html    # static legal pages at /privacy, /terms (HAND-AUTHORED HERE, not in the
                              #   design-tool zip). privacy §06 + terms §04 = YouTube API compliance text.
  case-studies/               # index + 4 static case studies (/case-studies/<slug>)
  insights/                   # index + articles (/insights/<slug>)
  pages.css                   # shared styles for case studies / insights
  _og/template.html           # share-image template (noindex; render to assets/og/<slug>.png, 1200×630)
  redpebble-shared.js         # shared logic: sendContact, attribution, beacons, consent + trackers, booking
  support.js                  # DC runtime (never hand-edit)
  sitemap.xml, robots.txt
  _redirects                  # /v2/* → /:splat 301 (keeps old LinkedIn links working)
  assets/...                  # shared images / 3D models / icons
```

- All internal links and asset paths are ABSOLUTE (`/assets/...`, `/privacy`) and extension-less
  (Cloudflare 307s `*.html`).
- Runtime deps load from CDNs at view time (React→unpkg, three.js→cdnjs/jsdelivr, Google Fonts).
  Real browsers fetch these fine; a sandboxed/headless browser lacks WebGL and shows the #rp-hero fallback.
- **Icons / logo:** the glossy pebble stack has a TRANSPARENT master at `design/redpebble-icon-master.png`
  (not deployed; bottom stone has a rim light + sheen so it reads on black; unlit original is
  `design/redpebble-icon-master-raw.png`). Derived: `favicon-32.png`, `favicon.png`, `redpebble-icon-512.png`
  (transparent), `apple-touch-icon.png` (180, on black), `redpebble-linkedin-400.png` (LinkedIn logo), and
  composited into `redpebble-logo-white.png` (header), `redpebble-logo.png` (JSON-LD) and `og-image.png`.

## History: v2 promotion (2026-12-11)
The LinkedIn revamp was staged at `/v2/` (noindex) and promoted to the root on 2026-12-11:
`public/v2/` was deleted, `/v2/*` 301s to the root, noindex removed, sitemap extended. Ashish approved the
former `TODO-verify` draft copy. Client quotes on case studies stay commented out until real ones arrive.

## Source vs. deploy

Sources are authored externally (a design tool) and delivered as a zip with this layout:
`code/` (the working folder: `RedPebble Site.dc.html` = entry, the two views, the two .js)
and a shared `code/../assets/`, plus `archive/` (version history — **gitignored, not deployed**).

The root now carries many hand-made additions the zip won't have (router extras in index.html,
GA/consent in redpebble-shared.js, case studies, insights). So DON'T blindly overwrite: merge a new
zip's view changes into the existing files, then:
1. Keep `privacy.html`, `terms.html`, `case-studies/`, `insights/`, `pages.css`, `_og/`, `_redirects`.
2. In both views keep the "By sending, you agree to our Privacy Policy and Terms" line under Send, and
   the `.rp-legal` footer strip (YouTube logo + "RedPebble on YouTube" · LinkedIn · Privacy Policy ·
   Terms of Service · Cookie settings). The YouTube link is compliance evidence for the YouTube API
   verification: the homepage must show the Privacy link with YouTube branding (also in `#rp-hero`).
   Mobile: bottom-centre of the root div; desktop: bottom-right.
3. Do NOT deploy `archive/` (kept in `.gitignore`).
4. Run the checks below, commit & push to `main`; Cloudflare auto-rebuilds. Verify at https://redpebble.ai.

## Conventions

- Static & dependency-light. Edit shared cross-platform logic in `redpebble-shared.js`, not per-view.
- Contact: form posts via FormSubmit AJAX to `ag@redpebble.ai` (mailto fallback). FormSubmit needs
  a one-time activation — the first real submission emails a confirmation link to that inbox.
- Palette: black bg, single red accent `#e40f00`; fonts Montserrat (mobile) / Manrope + Cormorant.
- Keep KPI stat + context lines in sync across main.dc.html, skip_pebble.dc.html, #rp-seo / #rp-hero
  in index.html and case-studies/index.html (check-copy-sync enforces the views ↔ #rp-seo part).
- New insight article: copy an existing one, edit title/description/canonical/date/body, add a card at the
  top of insights/index.html and its URL to sitemap.xml.

### Config (all in `public/redpebble-shared.js`, top of file)
- `GA4_MEASUREMENT_ID = 'G-XCEL5D9V7L'`: Google Analytics 4. Loads ONLY after the visitor clicks Accept
  on the cookie bar (IP anonymised). Every `track()` event is also sent to GA as an event with
  utm_source / utm_content; read them in GA → Reports → Engagement → Events. Empty = off.
- `LINKEDIN_PARTNER_ID = ''`: set to the Insight Tag Partner ID (Campaign Manager → Analyze → Insight Tag).
  Also loads only after Accept. The consent bar / "Cookie settings" link appear when either ID is set.
- `BOOKING_URL = ''`: set to a Calendly/Cal.com link to show "Book 20 min with Ashish" (thank-you
  screens, case studies). Empty = hidden.

### Tagging LinkedIn post links
`https://redpebble.ai/case-studies/<slug>?utm_source=linkedin&utm_medium=social&utm_campaign=<theme>&utm_content=<post-slug>`
Default target: the case study matching the post. First touch is kept for the session, and every
enquiry email includes utm_source/medium/campaign/content + referrer.

### Reading source counts
The site sends beacons to `/__event/<event>/<utm_source|direct>/<utm_content|none>` (they 404 by design).
Cloudflare dashboard → the Worker → Analytics/Logs, filter path starts with `/__event/`. These count
every visitor (no consent needed); GA only sees visitors who accepted cookies. Events:
`contact-submit`, `contact-fail-api`, `contact-fail-inapp`, `contact-fail-mailto`, `cta-see-how`,
`follow-linkedin`, `founder-linkedin`, `book-call`, `casestudy-view-<slug>`, `casestudy-index-view`,
`insight-view-<slug>`, `insights-view`, `view-fallback-webgl`, `view-fallback-timeout`.

**Weekly check:** look at the `/__event/` counts. If `contact-fail-api` > 0, check the FormSubmit
activation and the ag@redpebble.ai inbox, then send a test enquiry. If `contact-submit` = 0 for a week
while posts are going out, test the form from the LinkedIn app. A high `view-fallback-*` rate means
check the CDNs (unpkg / cdnjs).

### Checks (run before every push)
    node --test scripts/test-*.mjs      # shared-JS unit tests (attribution, beacons, sendContact, consent, GA, ...)
    node scripts/check-copy-sync.mjs    # canvas copy must appear in #rp-seo; no retired copy
    node scripts/check-seo.mjs          # every page: lang, title <=60, description 70-160, canonical,
                                        #   og/twitter tags, one <h1>, img alt, valid JSON-LD; no noindex, no /v2/ URL
None are deployed (`scripts/` is outside `public/`).
