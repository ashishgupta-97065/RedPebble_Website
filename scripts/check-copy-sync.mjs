// Checks that every line of pitch copy painted on the canvas (which crawlers,
// LinkedIn's scraper and screen readers can't read) also appears in the hidden
// HTML mirror <main id="rp-seo"> in public/v2/index.html. Also fails on old,
// retired copy. No dependencies.
//
// Run: node scripts/check-copy-sync.mjs   (exit 1 on any miss)
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'v2');
const read = (f) => readFileSync(path.join(root, f), 'utf8');

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', mdash: '\u2014', ndash: '\u2013', rsquo: '\u2019', lsquo: '\u2018', rdquo: '\u201d', ldquo: '\u201c', times: '\u00d7', middot: '\u00b7', hellip: '\u2026', rarr: '\u2192' };
function norm(s) {
  return s
    .replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\\(['"\\])/g, '$1')
    .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(+d))
    .replace(/&([a-z]+);/g, (m, n) => ENTITIES[n] ?? m)
    .replace(/<[^>]+>/g, ' ')
    .replace(/\u2014/g, '-').replace(/\s*-\s*/g, ' - ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

// Pull the array literal assigned to `name` (balanced brackets, skips strings).
function arrayLiteral(src, marker) {
  const start = src.indexOf(marker);
  if (start < 0) throw new Error('marker not found: ' + marker);
  let i = src.indexOf('[', start), depth = 0, q = null;
  for (let j = i; j < src.length; j++) {
    const c = src[j];
    if (q) { if (c === '\\') { j++; continue; } if (c === q) q = null; continue; }
    if (c === "'" || c === '"' || c === '`') { q = c; continue; }
    if (c === '[') depth++;
    if (c === ']' && --depth === 0) return src.slice(i, j + 1);
  }
  throw new Error('unbalanced array after ' + marker);
}

const COPY_KEYS = ['t1', 't2', 'sub', 'tail', 'pitch', 'stat', 'ctx'];
function copyStrings(arr) {
  const out = [];
  const keyRe = new RegExp(`\\b(${COPY_KEYS.join('|')})\\s*:\\s*'((?:[^'\\\\]|\\\\.)*)'`, 'g');
  for (const m of arr.matchAll(keyRe)) out.push({ key: m[1], text: m[2] });
  // plain string bullets: bullets:[ '...', '...' ]
  for (const b of arr.matchAll(/bullets\s*:\s*\[([^\]]*)\]/g)) {
    if (/\{/.test(b[1])) continue; // object bullets are covered by stat/ctx above
    for (const s of b[1].matchAll(/'((?:[^'\\]|\\.)*)'/g)) out.push({ key: 'bullet', text: s[1] });
  }
  return out;
}

const index = read('index.html');
const seoMatch = index.match(/<main id="rp-seo"[^>]*>([\s\S]*?)<\/main>/);
if (!seoMatch) { console.error('FAIL: <main id="rp-seo"> not found in public/v2/index.html'); process.exit(1); }
const seo = norm(seoMatch[1]);

const sources = [
  ['main.dc.html', 'this.hops=['],
  ['skip_pebble.dc.html', 'this.HOPS = ['],
];
let misses = 0, checked = 0;
for (const [file, marker] of sources) {
  const strings = copyStrings(arrayLiteral(read(file), marker));
  if (!strings.length) { console.error(`FAIL: no copy extracted from ${file}`); misses++; }
  for (const { key, text } of strings) {
    checked++;
    let t = norm(text);
    // Main view splits headings across t1/t2 ("AI," / "Tailored to You"); mirror has them joined.
    if (key === 't1' || key === 't2') t = t.replace(/[,]$/, '');
    if (!seo.includes(t)) { console.error(`MISSING in #rp-seo (${file} ${key}): ${text}`); misses++; }
  }
}

// Retired copy must not come back.
const RETIRED = ['less errors', 'focussed', 'AutoPilot', 'gets AI', 'Media Gen', 'youtube.com/@', '300 people manpower', 'AI written code'];
for (const f of ['main.dc.html', 'skip_pebble.dc.html', 'index.html']) {
  const src = read(f);
  for (const r of RETIRED) if (src.includes(r)) { console.error(`RETIRED copy "${r}" found in ${f}`); misses++; }
}

if (misses) { console.error(`\n${misses} problem(s); ${checked} canvas strings checked.`); process.exit(1); }
console.log(`OK: ${checked} canvas strings present in #rp-seo; no retired copy.`);
