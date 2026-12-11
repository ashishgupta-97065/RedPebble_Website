// SEO check for the static HTML pages. No dependencies.
//   node scripts/check-seo.mjs              # staging: checks public/v2 (noindex + /v2/ URLs allowed)
//   node scripts/check-seo.mjs --promoted   # after promotion: checks public/, and fails on any
//                                           # noindex or leftover /v2/ URL
// Exits 1 on any failure. *.dc.html views are skipped (their copy is mirrored in #rp-seo, which
// check-copy-sync.mjs covers); so is the share-image template (_og/).
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const promoted = process.argv.includes('--promoted');
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', promoted ? '' : 'v2');
const ORIGIN = 'https://redpebble.ai/';

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', mdash: '—', ndash: '–', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', times: '×', middot: '·', rarr: '→', larr: '←', copy: '©', hellip: '…' };
const decode = (s) => s
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
  .replace(/&([a-z]+);/gi, (m, n) => ENT[n.toLowerCase()] ?? m);

function pages(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) {
      if (name === '_og' || name === 'assets' || (promoted && name === 'v2')) continue;
      out.push(...pages(p));
    } else if (name.endsWith('.html') && !name.endsWith('.dc.html')) out.push(p);
  }
  return out;
}

const meta = (html, attr, name) => {
  const m = html.match(new RegExp(`<meta ${attr}="${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}" content="([^"]*)"`, 'i'));
  return m ? decode(m[1]) : null;
};

let failures = 0;
for (const file of pages(root).sort()) {
  const rel = path.relative(path.join(root, promoted ? '' : '..'), file);
  const html = readFileSync(file, 'utf8');
  const errs = [];
  const need = (ok, msg) => { if (!ok) errs.push(msg); };

  need(/<html[^>]*\slang="[a-z-]+"/i.test(html), 'missing <html lang>');
  const title = decode((html.match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || '').trim();
  need(title, 'missing <title>');
  need(title.length <= 60, `title is ${title.length} chars (max 60): "${title}"`);
  const desc = meta(html, 'name', 'description') || '';
  need(desc.length >= 70 && desc.length <= 160, `description is ${desc.length} chars (want 70–160)`);
  const canonical = (html.match(/<link rel="canonical" href="([^"]+)"/i) || [])[1];
  need(canonical && canonical.startsWith(ORIGIN), `canonical missing or not on ${ORIGIN}`);
  for (const [a, n] of [['property', 'og:title'], ['property', 'og:description'], ['property', 'og:url'], ['property', 'og:image'], ['name', 'twitter:card']]) {
    need(meta(html, a, n), `missing ${n}`);
  }
  need(!meta(html, 'property', 'og:url') || meta(html, 'property', 'og:url') === canonical, 'og:url differs from canonical');
  const h1s = (html.match(/<h1[\s>]/gi) || []).length;
  need(h1s === 1, `${h1s} <h1> (want exactly 1)`);
  const noAlt = (html.match(/<img\b[^>]*>/gi) || []).filter((t) => !/\salt=/.test(t));
  need(noAlt.length === 0, `${noAlt.length} <img> without alt`);

  for (const [, body] of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/gi)) {
    let data;
    try { data = JSON.parse(body); } catch (e) { errs.push('JSON-LD does not parse: ' + e.message); continue; }
    const nodes = data['@graph'] || [data];
    for (const n of nodes) {
      if (n['@type'] === 'Article' || n['@type'] === 'BlogPosting') {
        for (const k of ['headline', 'image', 'datePublished', 'author', 'publisher']) need(n[k], `${n['@type']} JSON-LD missing ${k}`);
        need(!n.headline || n.headline.length <= 110, 'Article headline over 110 chars');
      }
    }
  }

  const noindex = /<meta name="robots" content="[^"]*noindex/i.test(html);
  if (promoted) {
    need(!noindex, 'still noindex');
    need(!/https:\/\/redpebble\.ai\/v2\/|href="\/v2\//.test(html), 'leftover /v2/ URL');
  }
  const status = errs.length ? 'FAIL' : 'ok  ';
  console.log(`${status} ${rel}${noindex ? '  (noindex)' : ''}`);
  for (const e of errs) console.log('       - ' + e);
  failures += errs.length;
}
if (failures) { console.log(`\n${failures} problem(s).`); process.exit(1); }
console.log('\nSEO check passed.');
