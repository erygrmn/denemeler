/* MEDORA – sayfa davranışları: dil, para birimi, tedaviler, paket hesaplayıcı,
   adımlı değerlendirme formu, hizmet kartları, WhatsApp, çerez onayı. */
(function () {
  'use strict';

  var WHATSAPP = '900000000000';            // Gerçek WhatsApp Business numarası (ülke koduyla, + olmadan)
  var LANGS = ['en', 'de', 'ar', 'ru', 'fr'];
  var LOCALE = { en: 'en-GB', de: 'de-DE', ar: 'ar', ru: 'ru-RU', fr: 'fr-FR' };
  var CURS = ['EUR', 'USD', 'GBP'];
  var MAX_FILES = 3, MAX_BYTES = 8 * 1024 * 1024, OK_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var on = function (el, ev, fn) { if (el) el.addEventListener(ev, fn); };

  /* Alt sayfalarda <base> var: "#bolum" linki normalde ana sayfaya gider.
     Hedef bölüm bu sayfadaysa (ör. tedavi sayfasındaki form) link bu sayfada kalsın. */
  if (document.querySelector('base')) {
    $$('a[href^="#"]').forEach(function (a) {
      var h = a.getAttribute('href');
      if (h.length > 1 && document.getElementById(h.slice(1))) a.setAttribute('href', location.pathname + location.search + h);
    });
  }

  /* Dosya diskten açılınca (file://) klasör linkleri index.html'e yönlendirilir.
     Sunucuda gerek yok: sunucu klasörde index.html'i kendisi açar. */
  if (location.protocol === 'file:') {
    $$('a[href]').forEach(function (a) {
      var h = a.getAttribute('href');
      if (/^[a-z]+:|^\/\//i.test(h) || h === '#') return;  // dış link, tel:, mailto:, boş çapa
      // Kalan "#bolum" linkleri: ana sayfada sayfa içi, alt sayfada <base> nedeniyle ana sayfanın bölümü
      if (h.charAt(0) === '#') {
        if (!document.querySelector('base')) return;
        h = './' + h;
      }
      var i = h.indexOf('#'), p = i < 0 ? h : h.slice(0, i), hash = i < 0 ? '' : h.slice(i);
      if (p === '' || p === '.' || p === './') p = './index.html';
      else if (p.slice(-1) === '/') p += 'index.html';
      else return;
      a.setAttribute('href', p + hash);
    });
  }
  var store = {
    get: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: function (k, v) { try { localStorage.setItem(k, v); } catch (e) { /* özel mod */ } }
  };

  var urlLang = new URLSearchParams(location.search).get('lang');
  var state = {
    lang: LANGS.indexOf(urlLang) > -1 ? urlLang : (LANGS.indexOf(store.get('medora_lang')) > -1 ? store.get('medora_lang') : 'en'),
    cur: CURS.indexOf(store.get('medora_cur')) > -1 ? store.get('medora_cur') : 'EUR',
    prices: null,
    rates: { EUR: 1, USD: 1.08, GBP: 0.85 },
    lastQuote: null
  };

  /* ---------- Çeviri ---------- */
  var EN = {};   // HTML'deki İngilizce orijinaller
  $$('[data-i18n]').forEach(function (el) { var k = el.dataset.i18n; if (!(k in EN)) EN[k] = el.textContent; });
  $$('[data-i18n-ph]').forEach(function (el) { EN[el.dataset.i18nPh] = el.getAttribute('placeholder'); });

  function t(key, vars) {
    var d = window.I18N || {};
    var s = (d[state.lang] && d[state.lang][key]) || (d.en && d.en[key]) || EN[key] || key;
    if (vars) Object.keys(vars).forEach(function (v) { s = s.replace('{' + v + '}', vars[v]); });
    return s;
  }

  function applyLang() {
    var html = document.documentElement;
    html.lang = state.lang;
    html.dir = state.lang === 'ar' ? 'rtl' : 'ltr';
    $$('[data-i18n]').forEach(function (el) { el.textContent = t(el.dataset.i18n); });
    $$('[data-i18n-ph]').forEach(function (el) { el.setAttribute('placeholder', t(el.dataset.i18nPh)); });
    $$('#langChips button').forEach(function (b) { b.classList.toggle('on', b.dataset.lang === state.lang); });
    if ($('#langSel')) $('#langSel').value = state.lang;
    if ($('#assessForm [name=lang]')) $('#assessForm [name=lang]').value = state.lang;
    renderPrices();
  }

  function setLang(l) { state.lang = l; store.set('medora_lang', l); applyLang(); }
  $$('#langChips button').forEach(function (b) { b.addEventListener('click', function () { setLang(b.dataset.lang); }); });
  on($('#langSel'), 'change', function (e) { setLang(e.target.value); });

  /* ---------- Para birimi ---------- */
  function money(eur) {
    var v = Math.round(eur * (state.rates[state.cur] || 1) / 10) * 10;
    return new Intl.NumberFormat(LOCALE[state.lang], { style: 'currency', currency: state.cur, maximumFractionDigits: 0 }).format(v);
  }
  function setCur(c) {
    state.cur = c; store.set('medora_cur', c);
    $$('#curChips button').forEach(function (b) { b.classList.toggle('on', b.dataset.cur === c); });
    if ($('#curSel')) $('#curSel').value = c;
    if ($('#assessForm [name=currency]')) $('#assessForm [name=currency]').value = c;
    renderPrices();
  }
  $$('#curChips button').forEach(function (b) { b.addEventListener('click', function () { setCur(b.dataset.cur); }); });
  on($('#curSel'), 'change', function (e) { setCur(e.target.value); });

  /* ---------- Fiyat verisi ---------- */
  function findTreat(id) { return state.prices && state.prices.treatments.filter(function (x) { return x.id === id; })[0]; }

  function quote(treatId, level, nights, comp) {
    var tr = findTreat(treatId), p = state.prices.packages[level];
    if (!tr || !p) return null;
    var lines = [
      [t('js.treatment') + ' – ' + t(tr.key), tr.from],
      [t('js.hotel', { n: nights }), p.hotelPerNight * nights],
      [t('js.transfer'), p.transfer]
    ];
    if (comp > 0) lines.push([t('js.companion') + ' ×' + comp, p.companionPerNight * nights * comp]);
    if (p.interpreterPerDay) lines.push([t('js.interpreter'), p.interpreterPerDay * 2]);
    if (p.extras) lines.push([t('js.extras'), p.extras]);
    var total = lines.reduce(function (s, l) { return s + l[1]; }, 0);
    return { lines: lines, low: total, high: total * (1 + (state.prices.rangePct || 0.1)) };
  }

  function renderPrices() {
    if (!state.prices) return;
    var trs = state.prices.treatments;

    // Tedavi kartları HTML'de hazır (build.js üretir); burada yalnızca fiyatlar güncellenir.

    // Tedavi seçim kutuları (seçili değeri koru)
    $$('.js-treatments').forEach(function (sel) {
      var cur = sel.value;
      sel.innerHTML = '<option value="">' + t('f.selectTreatment') + '</option>' +
        trs.map(function (tr) { return '<option value="' + tr.id + '">' + t(tr.key) + '</option>'; }).join('');
      sel.value = cur;
    });

    // Paket seviyelerinin "başlayan" fiyatı
    $$('.js-tier').forEach(function (el) {
      var min = Infinity;
      trs.forEach(function (tr) { var q = quote(tr.id, el.dataset.tier, tr.nights[0], 0); if (q && q.low < min) min = q.low; });
      el.textContent = isFinite(min) ? money(min) : '–';
    });

    // Alt sayfalardaki "from" fiyatları
    $$('.js-price').forEach(function (el) {
      var tr = findTreat(el.dataset.treat);
      if (tr) el.textContent = t('js.fromPrice', { p: money(tr.from) });
    });

    // Tedavi sayfasında formdaki tedaviyi önceden seç
    var pre = document.body.dataset.treatment;
    if (pre && form && !form.treatment.value) { form.treatment.value = pre; updateWa(); }

    fillNights();
    if (state.lastQuote) showQuote();
  }

  function fillNights() {
    if (!$('#cNights')) return;
    var tr = findTreat($('#cTreat').value), sel = $('#cNights'), cur = sel.value;
    var opts = tr ? tr.nights : [3, 5, 7, 10, 14];
    sel.innerHTML = '<option value="">' + t('calc.selNights') + '</option>' +
      opts.map(function (n) { return '<option value="' + n + '">' + t('js.nights', { n: n }) + '</option>'; }).join('');
    if (opts.indexOf(+cur) > -1) sel.value = cur; else if (tr) sel.value = opts[0];
  }

  // 1) Sayfaya gömülü veri (build.js yazar): dosya doğrudan açılsa da çalışır.
  var inline = $('#priceData');
  if (inline) {
    try { var d = JSON.parse(inline.textContent); state.prices = d.prices; if (d.rates) state.rates = d.rates; } catch (e) { /* bozuk veri */ }
  }
  // 2) Sunucudan güncel veri: build yapılmadan değişen fiyatlar ve kurlar için.
  if (location.protocol !== 'file:') {
    Promise.all([
      fetch('data/prices.json').then(function (r) { return r.json(); }),
      fetch('data/rates.json').then(function (r) { return r.json(); }).catch(function () { return null; })
    ]).then(function (res) {
      state.prices = res[0];
      if (res[1] && res[1].rates) state.rates = res[1].rates;
      renderPrices();
    }).catch(function () { /* gömülü veriyle devam */ });
  }

  /* ---------- Paket hesaplayıcı ---------- */
  on($('#cTreat'), 'change', fillNights);
  on($('#calcForm'), 'submit', function (e) {
    e.preventDefault();
    var tr = $('#cTreat'), n = $('#cNights');
    tr.classList.toggle('invalid', !tr.value);
    n.classList.toggle('invalid', !n.value);
    if (!tr.value) return tr.focus();
    if (!n.value) return n.focus();
    state.lastQuote = { treat: tr.value, level: $('#cLevel').value, nights: +n.value, comp: +$('#cComp').value };
    showQuote();
  });
  function showQuote() {
    var s = state.lastQuote, q = quote(s.treat, s.level, s.nights, s.comp);
    if (!q) return;
    $('#quoteVal').textContent = money(q.low) + ' – ' + money(q.high);
    $('#quoteList').innerHTML = q.lines.map(function (l) { return '<li><span>' + l[0] + '</span><span>' + money(l[1]) + '</span></li>'; }).join('');
    $('#quote').hidden = false;
  }
  on($('.js-to-assess'), 'click', function () {
    var s = state.lastQuote, f = $('#assessForm');
    if (!s) return;
    f.treatment.value = s.treat; f.package.value = s.level; f.companions.value = String(s.comp);
    updateWa();
  });

  /* ---------- Hizmet kartları ---------- */
  var SVC_FIELD = { visa: 'visa', interpreter: 'interpreter', sim: 'sim', tour: 'tour' };
  $$('.svc').forEach(function (b) {
    b.addEventListener('click', function () {
      var k = b.dataset.svc, box = $('#svcDetail'), open = b.classList.contains('on');
      $$('.svc').forEach(function (x) { x.classList.remove('on'); });
      if (open) { box.hidden = true; return; }
      b.classList.add('on');
      box.innerHTML = '<h3>' + t('svc.' + k + '.t') + '</h3><p>' + t('svc.' + k + '.d') + '</p>' +
        '<div class="row"><a href="#assessment" class="btn btn-outline js-add" data-svc="' + k + '">' + t('js.addToAssess') + '</a></div>';
      box.hidden = false;
      $('.js-add', box).addEventListener('click', function () {
        var f = $('#assessForm');
        if (SVC_FIELD[k]) { var c = $('input[name="services[]"][value="' + SVC_FIELD[k] + '"]', f); if (c) c.checked = true; }
        if (k === 'companion' && f.companions.value === '0') f.companions.value = '1';
        if (k === 'hotel' || k === 'transfer') f.package.value = f.package.value || 'standard';
      });
    });
  });

  /* ---------- Adımlı değerlendirme formu ---------- */
  var form = $('#assessForm'), step = 1, started = Date.now();
  var steps = form ? $$('.step', form) : [], dots = $$('#steps li'), msg = $('#formMsg');
  if (form) {

  function showStep(n) {
    step = n;
    steps.forEach(function (s) { s.classList.toggle('on', +s.dataset.step === n); });
    dots.forEach(function (d, i) { d.classList.toggle('on', i + 1 === n); d.classList.toggle('done', i + 1 < n); });
    $('#prevBtn').hidden = n === 1;
    $('#nextBtn').hidden = n === steps.length;
    $('#submitBtn').hidden = n !== steps.length;
    msg.textContent = ''; msg.className = 'form-msg';
  }

  function fail(text, el) { msg.textContent = text; msg.className = 'form-msg err'; if (el) { el.classList.add('invalid'); el.focus(); } return false; }

  function validFiles() {
    var files = $('#photoInput').files;
    if (files.length > MAX_FILES) return false;
    for (var i = 0; i < files.length; i++) if (OK_TYPES.indexOf(files[i].type) < 0 || files[i].size > MAX_BYTES) return false;
    return true;
  }

  function validate(n) {
    $$('.invalid', form).forEach(function (el) { el.classList.remove('invalid'); });
    if (n === 1) {
      if (!form.treatment.value) return fail(t('js.pickTreatment'), form.treatment);
      if (!validFiles()) return fail(t('js.fileType'), $('#drop'));
    }
    if (n === 4) {
      if (!form.name.value.trim()) return fail(t('js.required'), form.name);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.value.trim())) return fail(t('js.required'), form.email);
      if (!form.consent_health.checked || !form.consent_privacy.checked) return fail(t('js.consent'));
    }
    return true;
  }

  $('#nextBtn').addEventListener('click', function () { if (validate(step)) showStep(step + 1); });
  $('#prevBtn').addEventListener('click', function () { showStep(step - 1); });
  $$('#steps li').forEach(function (d, i) {
    d.addEventListener('click', function () { if (i + 1 < step) showStep(i + 1); });
  });

  var drop = $('#drop'), input = $('#photoInput');
  ['dragenter', 'dragover'].forEach(function (ev) { drop.addEventListener(ev, function () { drop.classList.add('over'); }); });
  ['dragleave', 'drop'].forEach(function (ev) { drop.addEventListener(ev, function () { drop.classList.remove('over'); }); });
  input.addEventListener('change', function () {
    $('#fileList').innerHTML = Array.prototype.map.call(input.files, function (f) {
      var s = document.createElement('span'); s.textContent = f.name; return s.outerHTML;
    }).join('');
    if (!validFiles()) fail(t('js.fileType'), drop); else { msg.textContent = ''; drop.classList.remove('invalid'); }
  });

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (!validate(1)) return showStep(1) || validate(1);
    if (!validate(4)) return;
    var btn = $('#submitBtn'), label = $('span', btn), old = label.textContent;
    btn.disabled = true; label.textContent = t('js.sending');
    var data = new FormData(form);
    data.append('_t', String(Date.now() - started));
    data.append('_page', location.pathname);
    fetch(form.action, { method: 'POST', body: data, headers: { Accept: 'application/json' } })
      .then(function (r) { return r.json().catch(function () { return { ok: false }; }); })
      .then(function (res) {
        if (!res.ok) throw new Error(res.error || '');
        form.reset(); $('#fileList').innerHTML = ''; showStep(1);
        msg.textContent = t('js.sent'); msg.className = 'form-msg ok';
        if (window.medoraTrack) window.medoraTrack('generate_lead');
      })
      .catch(function (err) { fail(err.message || t('js.fail')); })
      .then(function () { btn.disabled = false; label.textContent = old; });
  });
  form.treatment.addEventListener('change', updateWa);
  }

  /* ---------- WhatsApp ---------- */
  function updateWa() {
    var tr = findTreat(form ? form.treatment.value : document.body.dataset.treatment);
    var text = tr ? t('js.waTreat', { t: t(tr.key) }) : t('js.waText');
    $$('.js-wa').forEach(function (a) {
      a.href = 'https://wa.me/' + WHATSAPP + '?text=' + encodeURIComponent(text);
      a.target = '_blank'; a.rel = 'noopener';
    });
  }
  $$('.js-wa').forEach(function (a) { a.addEventListener('click', function () { if (window.medoraTrack) window.medoraTrack('whatsapp_click'); }); });

  /* ---------- Menü ---------- */
  var burger = $('#burger'), nav = $('#nav');
  burger.addEventListener('click', function () {
    var open = nav.classList.toggle('open');
    burger.setAttribute('aria-expanded', open);
  });
  $$('.has-dd > .nav-link').forEach(function (b) {
    b.addEventListener('click', function () {
      var item = b.parentNode, open = !item.classList.contains('open');
      $$('.has-dd').forEach(function (x) { x.classList.remove('open'); x.firstElementChild.setAttribute('aria-expanded', 'false'); });
      item.classList.toggle('open', open); b.setAttribute('aria-expanded', open);
    });
  });
  document.addEventListener('click', function (e) {
    if (!e.target.closest('.has-dd')) $$('.has-dd').forEach(function (x) { x.classList.remove('open'); });
    if (e.target.closest('.nav a')) { nav.classList.remove('open'); burger.setAttribute('aria-expanded', 'false'); }
  });

  /* ---------- Video ---------- */
  function playVideo(e) {
    e.preventDefault();
    var id = $('#videoBtn').dataset.youtube;
    if (!id) return alert(t('js.video'));
    var f = document.createElement('iframe');
    f.src = 'https://www.youtube-nocookie.com/embed/' + encodeURIComponent(id) + '?autoplay=1';
    f.allow = 'autoplay; encrypted-media; picture-in-picture'; f.allowFullscreen = true;
    f.title = t('e.title'); f.style.cssText = 'width:100%;height:100%;border:0;border-radius:10px';
    $('#videoBtn').replaceWith(f);
  }
  on($('#videoBtn'), 'click', playVideo);
  $$('.js-video').forEach(function (a) { a.addEventListener('click', playVideo); });

  /* ---------- Çerez onayı (varsayılan: yalnızca gerekli) ---------- */
  var cookie = $('#cookie');
  function loadAnalytics() {
    // GA4 / Meta Pixel kodu yalnızca "Accept all" sonrası buraya eklenir.
    window.medoraTrack = window.medoraTrack || function (ev) { /* gtag('event', ev) */ };
  }
  var consent = store.get('medora_consent');
  if (consent === 'all') loadAnalytics();
  if (!consent) cookie.hidden = false;
  $$('[data-ck]').forEach(function (b) {
    b.addEventListener('click', function () {
      store.set('medora_consent', b.dataset.ck);
      cookie.hidden = true;
      if (b.dataset.ck === 'all') loadAnalytics();
    });
  });
  $$('#cookieSettings, .js-cookie-open').forEach(function (b) { b.addEventListener('click', function () { cookie.hidden = false; }); });

  /* ---------- Doktor filtresi ---------- */
  $$('.js-filter').forEach(function (b) {
    b.addEventListener('click', function () {
      var f = b.dataset.f;
      $$('.js-filter').forEach(function (x) { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); });
      $$('[data-spec]').forEach(function (c) { c.hidden = f !== 'all' && c.dataset.spec !== f; });
    });
  });

  /* ---------- Basit AJAX formlar (iletişim) ---------- */
  $$('form.js-ajax').forEach(function (f) {
    var t0 = Date.now(), box = $('.form-msg', f);
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      $$('.invalid', f).forEach(function (el) { el.classList.remove('invalid'); });
      var bad = $$('[required]', f).filter(function (el) {
        return el.type === 'checkbox' ? !el.checked : !el.value.trim() || (el.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(el.value.trim()));
      });
      if (bad.length) { bad.forEach(function (el) { el.classList.add('invalid'); }); box.textContent = t('js.required'); box.className = 'form-msg err'; return bad[0].focus(); }
      var btn = $('button[type=submit]', f); btn.disabled = true;
      var data = new FormData(f); data.append('_t', String(Date.now() - t0));
      fetch(f.action, { method: 'POST', body: data, headers: { Accept: 'application/json' } })
        .then(function (r) { return r.json().catch(function () { return { ok: false }; }); })
        .then(function (res) {
          if (!res.ok) throw new Error(res.error || '');
          f.reset(); box.textContent = t('js.msgSent'); box.className = 'form-msg ok';
        })
        .catch(function (err) { box.textContent = err.message || t('js.fail'); box.className = 'form-msg err'; })
        .then(function () { btn.disabled = false; });
    });
  });

  /* ---------- Portal (2. faz: sunucu tarafı henüz yok) ---------- */
  $$('form.js-portal').forEach(function (f) {
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var box = $('.form-msg', f);
      box.textContent = t('js.portalSoon'); box.className = 'form-msg err';
    });
  });

  /* ---------- Başlangıç ---------- */
  $('#year').textContent = new Date().getFullYear();
  setCur(state.cur);
  applyLang();
  updateWa();
})();
