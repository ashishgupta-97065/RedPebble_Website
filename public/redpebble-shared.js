// redpebble-shared.js  
// Single source of shared RedPebble functionality used by BOTH views
// (main.dc.html, skip_pebble.dc.html), the router (index.html) and the
// static pages (case studies, insights). Everything is exposed on
// window.RedPebbleShared. Add cross-platform behaviour here, once.
//
// Loaded statically in index.html <head> AND via each view's <helmet>;
// the guard below makes the second load a no-op.
(function (root) {
  if (root.RedPebbleShared) return;
  var doc = root.document;

  // ---- Config (fill these in; empty string = feature off) ----------------
  var CONTACT_EMAIL = 'ag@redpebble.ai';
  // TODO: LinkedIn Campaign Manager → Account assets → Insight Tag → Partner ID.
  var LINKEDIN_PARTNER_ID = '';
  // Google Analytics 4 → Admin → Data streams → Measurement ID. Loads only after Accept.
  var GA4_MEASUREMENT_ID = 'G-XCEL5D9V7L';
  // TODO: Ashish's booking page (Calendly / Google Calendar appointment link).
  var BOOKING_URL = '';
  var READY_TIMEOUT_MS = 6000;

  var FOUNDER = {
    name: 'Ashish Gupta',
    role: 'Founder & Chief AI Rippler',
    linkedin: 'https://www.linkedin.com/in/ashishgupta97065/',
  };
  var LINKS = {
    companyLinkedIn: 'https://www.linkedin.com/company/redpebble-ai/',
    founderLinkedIn: FOUNDER.linkedin,
  };

  // ---- Safe storage (in-app browsers / private mode can throw) -----------
  var memStore = {};
  function store(kind) {
    return {
      get: function (k) {
        try { var s = root[kind]; if (s) return s.getItem(k); } catch (e) {}
        return Object.prototype.hasOwnProperty.call(memStore, kind + k) ? memStore[kind + k] : null;
      },
      set: function (k, v) {
        try { var s = root[kind]; if (s) { s.setItem(k, v); return; } } catch (e) {}
        memStore[kind + k] = v;
      },
      remove: function (k) {
        try { var s = root[kind]; if (s) s.removeItem(k); } catch (e) {}
        delete memStore[kind + k];
      },
    };
  }
  var session = store('sessionStorage');
  var local = store('localStorage');

  // ---- Attribution (first touch per session) -----------------------------
  // Survives the "Skip the Pebble" link (?view=desktop), which drops the query.
  var ATTR_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content'];

  function cleanValue(v) {
    if (v == null) return '';
    v = String(v).replace(/[\u0000-\u001f\u007f]/g, '').trim();
    return v.length > 100 ? v.slice(0, 100) : v;
  }

  function readParams(search) {
    var out = {};
    var q = (search || '').replace(/^\?/, '');
    if (!q) return out;
    q.split('&').forEach(function (pair) {
      if (!pair) return;
      var i = pair.indexOf('=');
      var k = i < 0 ? pair : pair.slice(0, i);
      var v = i < 0 ? '' : pair.slice(i + 1);
      try { k = decodeURIComponent(k.replace(/\+/g, ' ')); } catch (e) {}
      try { v = decodeURIComponent(v.replace(/\+/g, ' ')); } catch (e) {}
      if (!Object.prototype.hasOwnProperty.call(out, k)) out[k] = v; // first wins
    });
    return out;
  }

  function captureAttribution() {
    var existing = session.get('rp_attr');
    if (existing) {
      try { return JSON.parse(existing); } catch (e) {}
    }
    var p = readParams(root.location && root.location.search);
    var attr = {};
    ATTR_KEYS.forEach(function (k) { attr[k] = cleanValue(p[k]); });
    attr.referrer = cleanValue(doc && doc.referrer);
    session.set('rp_attr', JSON.stringify(attr));
    return attr;
  }
  var ATTR = captureAttribution();
  function getAttribution() {
    var a = {};
    ATTR_KEYS.concat(['referrer']).forEach(function (k) { a[k] = ATTR[k] || ''; });
    return a;
  }

  // ---- Event beacons ------------------------------------------------------
  // Backend-free counter: pings a sentinel same-origin path that Cloudflare's
  // HTTP analytics logs (it 404s by design). Values are PATH-encoded so the
  // free dashboard shows them: /__event/<name>/<source>/<content>.
  function slug(v, fallback) {
    var s = String(v || '').toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
    return s || fallback;
  }
  function eventPath(name) {
    return '/__event/' + slug(name, 'event') + '/' + slug(ATTR.utm_source, 'direct') + '/' + slug(ATTR.utm_content, 'none');
  }
  function track(name) {
    try {
      if (root._rpGaLoaded && root.gtag) {
        root.gtag('event', slug(name, 'event'), { utm_source: ATTR.utm_source || 'direct', utm_content: ATTR.utm_content || 'none' });
      }
      var url = eventPath(name);
      var nav = root.navigator;
      if (nav && nav.sendBeacon && nav.sendBeacon(url)) return;
      if (root.fetch) root.fetch(url, { method: 'POST', keepalive: true, mode: 'no-cors' }).catch(function () {});
    } catch (e) { /* analytics must never break the page */ }
  }

  // ---- Contact ------------------------------------------------------------
  function isInAppBrowser() {
    var ua = (root.navigator && root.navigator.userAgent) || '';
    return /LinkedInApp|FBAN|FBAV|Instagram/i.test(ua);
  }

  function mailtoHref(data, subject) {
    data = data || {};
    var a = getAttribution();
    var body =
      'Name: ' + (data.name || '') +
      '\nEmail: ' + (data.email || '') +
      '\nPhone: ' + (data.phone || '') +
      '\nCompany: ' + (data.company || '') +
      '\n\n' + (data.comment || '') +
      '\n\n--\nsource: ' + a.utm_source + ' / ' + a.utm_medium + ' / ' + a.utm_campaign + ' / ' + a.utm_content +
      '\nreferrer: ' + a.referrer;
    return 'mailto:' + CONTACT_EMAIL + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body);
  }

  // Submit an enquiry. The ONE place to change the mail / CRM backend.
  // Resolves (never rejects) with:
  //   {ok:true,  method:'ajax'}    delivered via FormSubmit
  //   {ok:true,  method:'mailto'}  FormSubmit failed; handed to the mail app
  //   {ok:false, method:'inapp'}   FormSubmit failed inside an in-app browser
  //                                (mailto is unreliable there) — show the address
  function sendContact(data) {
    data = data || {};
    var subject = 'RedPebble enquiry from ' + (data.name || 'website');
    var payload = Object.assign({}, data, getAttribution(), { _subject: subject });
    var fetchFn = root.fetch;
    var attempt = fetchFn
      ? fetchFn('https://formsubmit.co/ajax/' + CONTACT_EMAIL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
          body: JSON.stringify(payload),
        }).then(function (r) {
          if (!r.ok) throw new Error('bad status ' + r.status);
          return r.json();
        }).then(function (j) {
          // FormSubmit can answer HTTP 200 with {"success":"false"} (form not
          // activated, spam block, rate limit). Treat anything else as failure.
          if (!j || !(j.success === true || j.success === 'true')) throw new Error('formsubmit: ' + ((j && j.message) || 'no success flag'));
        })
      : Promise.reject(new Error('no fetch'));

    return attempt.then(function () {
      track('contact-submit');
      return { ok: true, method: 'ajax' };
    }, function () {
      track('contact-fail-api');
      if (isInAppBrowser()) {
        track('contact-fail-inapp');
        return { ok: false, method: 'inapp' };
      }
      track('contact-fail-mailto');
      try { root.location.href = mailtoHref(data, subject); } catch (e) {}
      return { ok: true, method: 'mailto' };
    });
  }

  // What each surface should show for a sendContact result. Rendering is up
  // to the caller; the wording lives here so all forms say the same thing.
  function sendResultMessage(result) {
    if (result && result.ok && result.method === 'mailto') {
      return { kind: 'thanks-mailto', text: 'If your mail app didn’t open, email ' + CONTACT_EMAIL + '.' };
    }
    if (result && result.ok) return { kind: 'thanks', text: '' };
    return { kind: 'error-inapp', text: 'Couldn’t send. Email ' + CONTACT_EMAIL + '.' };
  }

  // Copy text, with a select-the-text fallback for webviews that deny clipboard.
  function copyText(text, selectEl) {
    function selectFallback() {
      try {
        if (selectEl && doc.createRange && root.getSelection) {
          var range = doc.createRange(); range.selectNodeContents(selectEl);
          var sel = root.getSelection(); sel.removeAllRanges(); sel.addRange(range);
        }
      } catch (e) {}
      return false;
    }
    try {
      var nav = root.navigator;
      if (nav && nav.clipboard && nav.clipboard.writeText) {
        return nav.clipboard.writeText(text).then(function () { return true; }, selectFallback);
      }
    } catch (e) {}
    return Promise.resolve(selectFallback());
  }

  // Builds the "Couldn't send — email X [Copy]" / "mail app didn't open" note
  // as a DOM node, so the views, the fallback form and static pages share it.
  function buildResultNote(msg) {
    var wrap = doc.createElement('div');
    wrap.className = 'rp-send-note';
    wrap.setAttribute('role', msg.kind === 'error-inapp' ? 'alert' : 'status');
    wrap.style.cssText = 'margin-top:12px; font-family:Manrope,sans-serif; font-size:13.5px; line-height:1.5; color:rgba(246,247,248,.85); display:flex; flex-wrap:wrap; align-items:center; gap:10px;';
    var span = doc.createElement('span');
    span.textContent = msg.text;
    var btn = doc.createElement('button');
    btn.type = 'button';
    btn.textContent = 'Copy email';
    btn.style.cssText = 'min-height:44px; min-width:44px; padding:0 16px; border-radius:999px; border:1px solid rgba(255,255,255,.3); background:transparent; color:#fff; font:600 13px Manrope,sans-serif; cursor:pointer;';
    btn.addEventListener('click', function () {
      copyText(CONTACT_EMAIL, span).then(function (ok) { btn.textContent = ok ? 'Copied' : 'Press & hold to copy'; });
    });
    wrap.appendChild(span); wrap.appendChild(btn);
    return wrap;
  }

  // ---- Booking ------------------------------------------------------------
  function showBooking() { return !!BOOKING_URL; }
  function openBooking() {
    if (!BOOKING_URL) return;
    track('book-call');
    root.open(BOOKING_URL, '_blank', 'noopener');
  }

  // ---- Consent + trackers (LinkedIn Insight Tag, Google Analytics 4) ------
  // Trackers only load after an explicit Accept, and only when their ID is set.
  function trackingEnabled() { return !!(LINKEDIN_PARTNER_ID || GA4_MEASUREMENT_ID); }
  function loadGA() {
    if (!GA4_MEASUREMENT_ID || root._rpGaLoaded) return;
    root._rpGaLoaded = true;
    root.dataLayer = root.dataLayer || [];
    root.gtag = root.gtag || function () { root.dataLayer.push(arguments); };
    root.gtag('js', new Date());
    root.gtag('config', GA4_MEASUREMENT_ID, { anonymize_ip: true });
    var s = doc.createElement('script');
    s.async = true;
    s.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(GA4_MEASUREMENT_ID);
    (doc.head || doc.documentElement).appendChild(s);
  }
  function loadTrackers() { loadInsightTag(); loadGA(); }
  function consentText() {
    var names = [];
    if (GA4_MEASUREMENT_ID) names.push('Google Analytics');
    if (LINKEDIN_PARTNER_ID) names.push('LinkedIn');
    return 'We use ' + names.join(' and ') + ' cookies to measure visits.';
  }
  function loadInsightTag() {
    if (!LINKEDIN_PARTNER_ID || root._rpInsightLoaded) return;
    root._rpInsightLoaded = true;
    root._linkedin_partner_id = LINKEDIN_PARTNER_ID;
    root._linkedin_data_partner_ids = root._linkedin_data_partner_ids || [];
    root._linkedin_data_partner_ids.push(LINKEDIN_PARTNER_ID);
    if (!root.lintrk) {
      root.lintrk = function (a, b) { root.lintrk.q.push([a, b]); };
      root.lintrk.q = [];
    }
    var s = doc.createElement('script');
    s.type = 'text/javascript';
    s.async = true;
    s.src = 'https://snap.licdn.com/li.lms-analytics/insight.min.js';
    (doc.head || doc.documentElement).appendChild(s);
  }

  var consentBar = null;
  function setConsentHeight(px) {
    try { doc.documentElement.style.setProperty('--rp-consent-h', px + 'px'); } catch (e) {}
  }
  function hideConsentBar() {
    if (consentBar && consentBar.parentNode) consentBar.parentNode.removeChild(consentBar);
    consentBar = null;
    setConsentHeight(0);
  }
  function showConsentBar() {
    if (!trackingEnabled() || consentBar || !doc.body) return;
    var wide = root.innerWidth >= 900;
    var bar = doc.createElement('div');
    bar.className = 'rp-consent';
    bar.setAttribute('role', 'region');
    bar.setAttribute('aria-label', 'Cookie consent');
    bar.style.cssText = 'position:fixed; z-index:2147483600; box-sizing:border-box; display:flex; flex-wrap:wrap; align-items:center; gap:10px 14px; padding:12px 16px; background:#0b0b0b; color:#f6f7f8; border:1px solid rgba(255,255,255,.14); font:500 13px/1.45 Manrope,sans-serif; box-shadow:0 10px 30px rgba(0,0,0,.5);' +
      (wide ? 'left:24px; bottom:24px; max-width:420px; border-radius:14px;' : 'left:0; right:0; bottom:0; border-radius:14px 14px 0 0; padding-bottom:max(12px, env(safe-area-inset-bottom));');
    var txt = doc.createElement('span');
    txt.style.cssText = 'flex:1 1 220px;';
    txt.innerHTML = consentText() + ' <a href="/privacy" style="color:#ff5b4d;">Privacy</a>';
    function mk(label, primary) {
      var b = doc.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.style.cssText = 'min-height:44px; min-width:44px; padding:0 18px; border-radius:999px; cursor:pointer; font:600 13px Manrope,sans-serif; ' +
        (primary ? 'background:#e40f00; color:#fff; border:none;' : 'background:transparent; color:#fff; border:1px solid rgba(255,255,255,.3);');
      return b;
    }
    var accept = mk('Accept', true);
    var decline = mk('Decline', false);
    accept.addEventListener('click', function () {
      local.set('rp_consent', 'accepted');
      hideConsentBar();
      loadTrackers();
    });
    decline.addEventListener('click', function () {
      var wasAccepted = root._rpInsightLoaded || root._rpGaLoaded;
      local.set('rp_consent', 'declined');
      hideConsentBar();
      if (wasAccepted) { try { root.location.reload(); } catch (e) {} }
    });
    bar.appendChild(txt); bar.appendChild(accept); bar.appendChild(decline);
    doc.body.appendChild(bar);
    consentBar = bar;
    if (!wide) setConsentHeight(bar.offsetHeight || 0);
  }
  function openCookieSettings() {
    local.remove('rp_consent');
    hideConsentBar();
    showConsentBar();
  }
  function consentEnabled() { return trackingEnabled(); }
  function initConsent() {
    if (!trackingEnabled()) return;
    var c = local.get('rp_consent');
    if (c === 'accepted') loadTrackers();
    else if (c !== 'declined') showConsentBar();
  }

  // ---- View readiness (index.html first-paint hero) -------------------
  var html = doc && doc.documentElement;
  function addClass(c) { if (html && html.classList) html.classList.add(c); }
  function hasClass(c) { return !!(html && html.classList && html.classList.contains(c)); }
  var failReported = false;
  function viewReady() {
    addClass('rp-ready');
  }
  function viewFailed(reason) {
    if (hasClass('rp-ready')) return;
    addClass('rp-failed');
    if (!failReported) { failReported = true; track('view-fallback-' + slug(reason, 'unknown')); }
  }
  function startReadyTimer() {
    if (!doc.getElementById('rp-hero')) return; // only the router page has a hero
    root.setTimeout(function () {
      if (hasClass('rp-ready')) return;
      viewFailed('timeout');
    }, READY_TIMEOUT_MS);
  }

  // ---- Boot ---------------------------------------------------------------
  function onDomReady(fn) {
    if (!doc) return;
    if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', fn);
    else fn();
  }
  // Declarative hooks so views and static pages need no per-page wiring:
  //   data-rp-track="name"          → track(name) on click
  //   data-rp-action="book"          → open the booking page
  //   data-rp-action="cookie-settings" → re-show the consent bar
  // Gated elements are shown by CSS when <html> has rp-booking-on / rp-consent-on.
  function onClick(e) {
    var el = e.target;
    while (el && el !== doc && !(el.getAttribute && (el.getAttribute('data-rp-track') || el.getAttribute('data-rp-action')))) el = el.parentNode;
    if (!el || el === doc) return;
    var t = el.getAttribute('data-rp-track');
    var a = el.getAttribute('data-rp-action');
    if (t) track(t);
    if (a === 'book') { e.preventDefault(); openBooking(); }
    else if (a === 'cookie-settings') { e.preventDefault(); openCookieSettings(); }
  }
  if (html && BOOKING_URL) addClass('rp-booking-on');
  if (html && trackingEnabled()) addClass('rp-consent-on');
  if (doc && doc.addEventListener) doc.addEventListener('click', onClick, true);

  // ---- Keyboard paging --------------------------------------------------------
  // Both views page with the keyboard. navKeyDir(e) returns +1 / -1 / 'home' / 'end' for a paging key,
  // or 0 when the key must be left alone: modifier combos, already-handled events, typing in a form
  // field, or Space/Enter on a focused button or link (those keys activate the control).
  // opts.enter: also treat Enter as "next" (desktop scene).
  function navKeyDir(e, opts) {
    if (!e || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return 0;
    var t = e.target, tag = t && t.tagName ? String(t.tagName).toLowerCase() : '';
    if (tag === 'input' || tag === 'textarea' || tag === 'select' || (t && t.isContentEditable)) return 0;
    var k = e.key;
    if ((k === ' ' || k === 'Spacebar' || k === 'Enter') && (tag === 'button' || tag === 'a' || tag === 'summary')) return 0;
    if (k === 'ArrowDown' || k === 'PageDown' || k === 'ArrowRight' || (k === ' ' && !e.shiftKey) || k === 'Spacebar') return 1;
    if (k === 'Enter' && opts && opts.enter) return 1;
    if (k === 'ArrowUp' || k === 'PageUp' || k === 'ArrowLeft' || (k === ' ' && e.shiftKey)) return -1;
    if (k === 'Home') return 'home';
    if (k === 'End') return 'end';
    return 0;
  }

  onDomReady(function () {
    startReadyTimer();
    initConsent();
  });

  root.RedPebbleShared = {
    CONTACT_EMAIL: CONTACT_EMAIL,
    FOUNDER: FOUNDER,
    LINKS: LINKS,
    sendContact: sendContact,
    sendResultMessage: sendResultMessage,
    buildResultNote: buildResultNote,
    copyText: copyText,
    track: track,
    eventPath: eventPath,
    getAttribution: getAttribution,
    isInAppBrowser: isInAppBrowser,
    showBooking: showBooking,
    openBooking: openBooking,
    consentEnabled: consentEnabled,
    openCookieSettings: openCookieSettings,
    viewReady: viewReady,
    viewFailed: viewFailed,
    navKeyDir: navKeyDir,
    _readParams: readParams,
    _cleanValue: cleanValue,
    _slug: slug,
  };
})(window);
