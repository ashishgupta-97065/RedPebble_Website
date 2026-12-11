// Unit tests for public/redpebble-shared.js. No dependencies.
// Run: node --test scripts/test-*.mjs
//
// The file is loaded into a fresh vm context per test with stubbed browser
// globals. These tests cover the logic only. They do NOT prove rendering,
// real FormSubmit acceptance (fetch is mocked) or LinkedIn in-app behaviour;
// those are covered by the manual checks in CLAUDE.md.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = readFileSync(path.join(here, '..', 'public', 'redpebble-shared.js'), 'utf8');

function makeStorage({ throws = false } = {}) {
  const m = new Map();
  return {
    getItem(k) { if (throws) throw new Error('SecurityError'); return m.has(k) ? m.get(k) : null; },
    setItem(k, v) { if (throws) throw new Error('SecurityError'); m.set(k, String(v)); },
    removeItem(k) { if (throws) throw new Error('SecurityError'); m.delete(k); },
    _map: m,
  };
}

function makeEl(tag) {
  const el = {
    tagName: tag.toUpperCase(), children: [], style: { cssText: '', setProperty() {} }, attrs: {},
    textContent: '', innerHTML: '', parentNode: null, offsetHeight: 60, listeners: {},
    classList: { _s: new Set(), add(c) { this._s.add(c); }, contains(c) { return this._s.has(c); } },
    setAttribute(k, v) { this.attrs[k] = v; },
    getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; },
    appendChild(c) { c.parentNode = this; this.children.push(c); return c; },
    removeChild(c) { this.children = this.children.filter((x) => x !== c); c.parentNode = null; },
    addEventListener(t, fn) { (this.listeners[t] ||= []).push(fn); },
    click() { (this.listeners.click || []).forEach((fn) => fn()); },
  };
  return el;
}

function load({
  search = '', referrer = '', ua = 'Mozilla/5.0', fetchImpl, partnerId = '', gaId = '', bookingUrl = '',
  hero = false, storageThrows = false, session, local,
} = {}) {
  let src = SRC;
  if (partnerId) src = src.replace("var LINKEDIN_PARTNER_ID = '';", `var LINKEDIN_PARTNER_ID = '${partnerId}';`);
  src = src.replace(/var GA4_MEASUREMENT_ID = '[^']*';/, `var GA4_MEASUREMENT_ID = '${gaId}';`);
  if (bookingUrl) src = src.replace("var BOOKING_URL = '';", `var BOOKING_URL = '${bookingUrl}';`);
  const timers = [];
  const beacons = [];
  const head = makeEl('head');
  const body = makeEl('body');
  const documentElement = makeEl('html');
  const document = {
    readyState: 'complete', referrer, head, body, documentElement,
    createElement: makeEl,
    getElementById: (id) => (hero && id === 'rp-hero' ? makeEl('div') : null),
    _l: {},
    addEventListener(t, fn) { (document._l[t] ||= []).push(fn); },
  };
  const location = { search, href: 'https://redpebble.ai/' + search, reload() { location.reloaded = true; } };
  const win = {
    document, location, innerWidth: 400,
    navigator: { userAgent: ua, sendBeacon: (u) => { beacons.push(u); return true; } },
    sessionStorage: session || makeStorage({ throws: storageThrows }),
    localStorage: local || makeStorage({ throws: storageThrows }),
    fetch: fetchImpl,
    setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; },
    open() {},
    Promise, JSON, Object, String, Error,
  };
  win.window = win;
  vm.createContext(win);
  vm.runInContext(src, win);
  return { win, RP: win.RedPebbleShared, beacons, timers, document };
}

const ok = (json) => () => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(json) });

// ---- Attribution -----------------------------------------------------------
test('attribution: UTMs and referrer captured; first touch wins within a session', () => {
  const session = makeStorage();
  const a = load({ search: '?utm_source=linkedin&utm_medium=social&utm_campaign=launch&utm_content=post-1', referrer: 'https://www.linkedin.com/', session });
  assert.deepEqual({ ...a.RP.getAttribution() }, {
    utm_source: 'linkedin', utm_medium: 'social', utm_campaign: 'launch', utm_content: 'post-1', referrer: 'https://www.linkedin.com/',
  });
  // Second page load in the same session (e.g. ?view=desktop drops the query).
  const b = load({ search: '?view=desktop', session });
  assert.equal(b.RP.getAttribution().utm_source, 'linkedin');
  assert.equal(b.RP.getAttribution().utm_content, 'post-1');
});

test('attribution: absent params become empty strings', () => {
  const { RP } = load({ search: '' });
  assert.deepEqual({ ...RP.getAttribution() }, { utm_source: '', utm_medium: '', utm_campaign: '', utm_content: '', referrer: '' });
});

test('attribution: values are truncated to 100 chars and stripped of control chars', () => {
  const long = 'x'.repeat(300);
  const { RP } = load({ search: `?utm_source=a%0Ab%00c&utm_content=${long}` });
  assert.equal(RP.getAttribution().utm_source, 'abc');
  assert.equal(RP.getAttribution().utm_content.length, 100);
});

test('attribution: malformed percent-encoding does not throw', () => {
  const { RP } = load({ search: '?utm_source=%E0%A4%A&utm_medium=ok' });
  assert.equal(RP.getAttribution().utm_medium, 'ok');
});

test('attribution: storage that throws falls back to memory', () => {
  const { RP } = load({ search: '?utm_source=linkedin', storageThrows: true });
  assert.equal(RP.getAttribution().utm_source, 'linkedin');
});

// ---- Beacons ---------------------------------------------------------------
test('beacon path is path-encoded with source and content', () => {
  const { RP, beacons } = load({ search: '?utm_source=LinkedIn&utm_content=Post 42!' });
  RP.track('contact-submit');
  assert.deepEqual(beacons, ['/__event/contact-submit/linkedin/post-42']);
});

test('beacon path defaults to direct/none and sanitises hostile input', () => {
  const { RP, beacons } = load({ search: '?utm_content=%3C%2Fscript%3E%F0%9F%94%A5' + 'a'.repeat(80) });
  RP.track('cta-see-how');
  const [p] = beacons;
  assert.match(p, /^\/__event\/cta-see-how\/direct\/[a-z0-9-]{1,40}$/);
});

test('track never throws when sendBeacon throws', () => {
  const { RP, win } = load({});
  win.navigator.sendBeacon = () => { throw new Error('boom'); };
  assert.doesNotThrow(() => RP.track('x'));
});

// ---- sendContact -----------------------------------------------------------
test('sendContact: success:"true" → ok ajax, payload carries attribution', async () => {
  let sent;
  const fetchImpl = (url, opts) => { sent = { url, body: JSON.parse(opts.body) }; return ok({ success: 'true' })(); };
  const { RP, beacons } = load({ search: '?utm_source=linkedin&utm_content=post-x', referrer: 'https://lnkd.in/', fetchImpl });
  const r = await RP.sendContact({ name: 'A', email: 'a@b.co' });
  assert.deepEqual({ ...r }, { ok: true, method: 'ajax' });
  assert.equal(sent.url, 'https://formsubmit.co/ajax/ag@redpebble.ai');
  assert.equal(sent.body.utm_source, 'linkedin');
  assert.equal(sent.body.utm_content, 'post-x');
  assert.equal(sent.body.referrer, 'https://lnkd.in/');
  assert.equal(sent.body._subject, 'RedPebble enquiry from A');
  assert.deepEqual(beacons, ['/__event/contact-submit/linkedin/post-x']);
});

test('sendContact: 200 with success:"false" is a failure, not a thank-you (browser → mailto)', async () => {
  const { RP, win, beacons } = load({ fetchImpl: ok({ success: 'false', message: 'needs activation' }) });
  const r = await RP.sendContact({ name: 'A' });
  assert.deepEqual({ ...r }, { ok: true, method: 'mailto' });
  assert.match(win.location.href, /^mailto:ag@redpebble\.ai\?subject=/);
  assert.deepEqual(beacons, ['/__event/contact-fail-api/direct/none', '/__event/contact-fail-mailto/direct/none']);
  assert.equal(RP.sendResultMessage(r).kind, 'thanks-mailto');
});

test('sendContact: 200 success:"false" inside LinkedIn app → ok:false inapp, no mailto', async () => {
  const { RP, win, beacons } = load({ ua: 'Mozilla/5.0 ... LinkedInApp/9.1', fetchImpl: ok({ success: 'false' }) });
  const before = win.location.href;
  const r = await RP.sendContact({ name: 'A' });
  assert.deepEqual({ ...r }, { ok: false, method: 'inapp' });
  assert.equal(win.location.href, before);
  assert.deepEqual(beacons, ['/__event/contact-fail-api/direct/none', '/__event/contact-fail-inapp/direct/none']);
  const msg = RP.sendResultMessage(r);
  assert.equal(msg.kind, 'error-inapp');
  assert.match(msg.text, /ag@redpebble\.ai/);
});

test('sendContact: network error and HTTP 500 both take the failure path', async () => {
  for (const fetchImpl of [
    () => Promise.reject(new Error('offline')),
    () => Promise.resolve({ ok: false, status: 500, json: () => Promise.resolve({}) }),
    ok({}), // missing success flag
  ]) {
    const { RP } = load({ ua: 'Instagram 300', fetchImpl });
    const r = await RP.sendContact({});
    assert.deepEqual({ ...r }, { ok: false, method: 'inapp' });
  }
});

test('sendContact: success:true (boolean) is accepted', async () => {
  const { RP } = load({ fetchImpl: ok({ success: true }) });
  assert.deepEqual({ ...(await RP.sendContact({})) }, { ok: true, method: 'ajax' });
});

// ---- Consent + Insight Tag -------------------------------------------------
const scripts = (document) => document.head.children.filter((c) => c.tagName === 'SCRIPT');

test('consent: no IDs → no bar, no tag', () => {
  const { document, RP } = load({});
  assert.equal(document.body.children.length, 0);
  assert.equal(scripts(document).length, 0);
  assert.equal(RP.consentEnabled(), false);
});

test('consent: Partner ID set → bar shown, no tag before Accept; Accept loads exactly one tag', () => {
  const { document, win } = load({ partnerId: '1234567' });
  const bar = document.body.children[0];
  assert.ok(bar, 'bar shown');
  assert.equal(scripts(document).length, 0);
  const [, accept] = bar.children;
  accept.click();
  accept.click();
  assert.equal(scripts(document).length, 1);
  assert.equal(scripts(document)[0].src, 'https://snap.licdn.com/li.lms-analytics/insight.min.js');
  assert.deepEqual([...win._linkedin_data_partner_ids], ['1234567']);
  assert.equal(win.localStorage.getItem('rp_consent'), 'accepted');
});

test('consent: Decline loads nothing and is remembered', () => {
  const local = makeStorage();
  const a = load({ partnerId: '1234567', local });
  a.document.body.children[0].children[2].click();
  assert.equal(scripts(a.document).length, 0);
  const b = load({ partnerId: '1234567', local });
  assert.equal(b.document.body.children.length, 0, 'no bar on return visit');
  assert.equal(scripts(b.document).length, 0);
});

test('consent: prior Accept loads tag on next visit without a bar', () => {
  const local = makeStorage();
  local.setItem('rp_consent', 'accepted');
  const { document } = load({ partnerId: '1234567', local });
  assert.equal(document.body.children.length, 0);
  assert.equal(scripts(document).length, 1);
});

test('consent: Cookie settings re-shows the bar; Decline after Accept reloads', () => {
  const local = makeStorage();
  local.setItem('rp_consent', 'accepted');
  const { document, RP, win } = load({ partnerId: '1234567', local });
  RP.openCookieSettings();
  const bar = document.body.children[0];
  assert.ok(bar);
  bar.children[2].click();
  assert.equal(win.location.reloaded, true);
  assert.equal(local.getItem('rp_consent'), 'declined');
});

test('GA: shipped source has the Measurement ID set', () => {
  assert.match(SRC, /var GA4_MEASUREMENT_ID = 'G-[A-Z0-9]+';/);
});

test('GA: ID set → bar shown, nothing before Accept; Accept loads exactly one gtag script', () => {
  const { document, win } = load({ gaId: 'G-TEST123' });
  const bar = document.body.children[0];
  assert.ok(bar, 'bar shown');
  assert.match(bar.children[0].innerHTML, /Google Analytics/);
  assert.equal(scripts(document).length, 0);
  assert.equal(win.gtag, undefined);
  bar.children[1].click();
  bar.children[1].click();
  assert.equal(scripts(document).length, 1);
  assert.equal(scripts(document)[0].src, 'https://www.googletagmanager.com/gtag/js?id=G-TEST123');
  const cfg = win.dataLayer.find((a) => a[0] === 'config');
  assert.equal(cfg[1], 'G-TEST123');
});

test('GA: Decline loads nothing', () => {
  const { document, win } = load({ gaId: 'G-TEST123' });
  document.body.children[0].children[2].click();
  assert.equal(scripts(document).length, 0);
  assert.equal(win.dataLayer, undefined);
});

test('GA + LinkedIn: Accept loads both tags', () => {
  const { document } = load({ gaId: 'G-TEST123', partnerId: '1234567' });
  const bar = document.body.children[0];
  assert.match(bar.children[0].innerHTML, /Google Analytics and LinkedIn/);
  bar.children[1].click();
  assert.equal(scripts(document).length, 2);
});

test('GA: track() mirrors events to gtag after Accept, and still sends the beacon', () => {
  const local = makeStorage();
  local.setItem('rp_consent', 'accepted');
  const { RP, win, beacons } = load({ gaId: 'G-TEST123', local, search: '?utm_source=linkedin&utm_content=post-1' });
  RP.track('cta-see-how');
  const ev = win.dataLayer.find((a) => a[0] === 'event');
  assert.equal(ev[1], 'cta-see-how');
  assert.equal(ev[2].utm_source, 'linkedin');
  assert.equal(ev[2].utm_content, 'post-1');
  assert.ok(beacons.some((b) => b.startsWith('/__event/cta-see-how/')));
});

// ---- Ready / fail ----------------------------------------------------------
const cls = (document) => document.documentElement.classList;

test('ready timer only runs on the router page (#rp-hero present)', () => {
  assert.equal(load({ hero: false }).timers.length, 0);
  assert.equal(load({ hero: true }).timers.length, 1);
});

test('ready before 6s → timer is a no-op', () => {
  const { RP, timers, document, beacons } = load({ hero: true });
  RP.viewReady();
  timers[0].fn();
  assert.equal(cls(document).contains('rp-ready'), true);
  assert.equal(cls(document).contains('rp-failed'), false);
  assert.equal(beacons.length, 0);
});

test('no ready by 6s → rp-failed + view-fallback-timeout beacon; late ready still adds rp-ready', () => {
  const { RP, timers, document, beacons } = load({ hero: true });
  assert.equal(timers[0].ms, 6000);
  timers[0].fn();
  assert.equal(cls(document).contains('rp-failed'), true);
  assert.deepEqual(beacons, ['/__event/view-fallback-timeout/direct/none']);
  RP.viewReady();
  assert.equal(cls(document).contains('rp-ready'), true);
});

test('viewFailed(webgl) reports once; ignored after ready', () => {
  const a = load({ hero: true });
  a.RP.viewFailed('webgl'); a.RP.viewFailed('webgl'); a.timers[0].fn();
  assert.deepEqual(a.beacons, ['/__event/view-fallback-webgl/direct/none']);
  const b = load({ hero: true });
  b.RP.viewReady(); b.RP.viewFailed('webgl');
  assert.equal(cls(b.document).contains('rp-failed'), false);
});

// ---- Booking / misc --------------------------------------------------------
test('booking hidden when BOOKING_URL is empty, shown and tracked when set', () => {
  assert.equal(load({}).RP.showBooking(), false);
  const { RP, beacons, win } = load({ bookingUrl: 'https://cal.com/x' });
  let opened;
  win.open = (u) => { opened = u; };
  assert.equal(RP.showBooking(), true);
  RP.openBooking();
  assert.equal(opened, 'https://cal.com/x');
  assert.deepEqual(beacons, ['/__event/book-call/direct/none']);
});

test('loading the file twice is a no-op (helmet + static <head>)', () => {
  const { win, RP } = load({});
  vm.runInContext(SRC, win);
  assert.equal(win.RedPebbleShared, RP);
});

test('FOUNDER.role is the unified title', () => {
  assert.equal(load({}).RP.FOUNDER.role, 'Founder & Chief AI Rippler');
});

test('click delegation: data-rp-track fires a beacon from a nested child; book/cookie actions route', () => {
  const opened = [];
  const { win, beacons, document } = load({ bookingUrl: 'https://cal.com/x', partnerId: '123' });
  win.open = (u) => { opened.push(u); };
  const fire = (target) => {
    let prevented = false;
    document._l.click.forEach((fn) => fn({ target, preventDefault() { prevented = true; } }));
    return prevented;
  };
  const a = makeEl('a'); a.setAttribute('data-rp-track', 'follow-linkedin'); a.parentNode = document;
  const span = makeEl('span'); span.parentNode = a;
  assert.equal(fire(span), false, 'tracked links still navigate');
  assert.ok(beacons.some((b) => b.includes('/__event/follow-linkedin/direct/none')));
  const book = makeEl('a'); book.setAttribute('data-rp-action', 'book'); book.parentNode = document;
  assert.equal(fire(book), true);
  assert.deepEqual(opened, ['https://cal.com/x']);
  assert.ok(beacons.some((b) => b.includes('/__event/book-call/')));
  const plain = makeEl('div'); plain.parentNode = document;
  const n = beacons.length; fire(plain); assert.equal(beacons.length, n, 'untagged clicks do nothing');
});

test('navKeyDir: paging keys map to directions; typing and focused controls are left alone', () => {
  const { RP } = load();
  const ev = (key, tag = 'BODY', extra = {}) => ({ key, target: { tagName: tag, isContentEditable: false }, ...extra });
  assert.equal(RP.navKeyDir(ev('ArrowDown')), 1);
  assert.equal(RP.navKeyDir(ev('PageDown')), 1);
  assert.equal(RP.navKeyDir(ev(' ')), 1);
  assert.equal(RP.navKeyDir(ev(' ', 'BODY', { shiftKey: true })), -1);
  assert.equal(RP.navKeyDir(ev('ArrowUp')), -1);
  assert.equal(RP.navKeyDir(ev('Home')), 'home');
  assert.equal(RP.navKeyDir(ev('End')), 'end');
  assert.equal(RP.navKeyDir(ev('Enter')), 0, 'Enter is not paging by default');
  assert.equal(RP.navKeyDir(ev('Enter'), { enter: true }), 1, 'desktop opts in to Enter');
  for (const tag of ['INPUT', 'TEXTAREA', 'SELECT']) {
    assert.equal(RP.navKeyDir(ev(' ', tag)), 0, `space in ${tag}`);
    assert.equal(RP.navKeyDir(ev('ArrowDown', tag)), 0, `arrow in ${tag}`);
  }
  assert.equal(RP.navKeyDir({ key: ' ', target: { tagName: 'DIV', isContentEditable: true } }), 0);
  assert.equal(RP.navKeyDir(ev(' ', 'BUTTON')), 0, 'space activates a focused button');
  assert.equal(RP.navKeyDir(ev('Enter', 'A'), { enter: true }), 0, 'enter follows a focused link');
  assert.equal(RP.navKeyDir(ev('ArrowDown', 'BUTTON')), 1, 'arrows still page from a focused button');
  assert.equal(RP.navKeyDir(ev('ArrowDown', 'BODY', { metaKey: true })), 0, 'Cmd+Arrow is the browser\'s');
  assert.equal(RP.navKeyDir(ev('ArrowDown', 'BODY', { defaultPrevented: true })), 0);
  assert.equal(RP.navKeyDir(ev('a')), 0);
});
