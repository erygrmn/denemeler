/* MEDORA – alt sayfa üreticisi.
   Ortak parçalar (ikon seti, üst bar + menü, değerlendirme formu, footer) medora/index.html'deki
   <!--@ad--> ... <!--/@ad--> işaretlerinden okunur; ana sayfayı düzenleyince `node medora-src/build.js` çalıştırın.
   Kullanım: node medora-src/build.js */
'use strict';
const fs = require('fs');
const path = require('path');
const { treatments, INCLUDED } = require('./content-treatments');
const P = require('./content-pages');

const SITE = 'https://www.example.com/';   // Canlı alan adı
const ROOT = path.join(__dirname, '..', 'medora');
const home = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

function block(name) {
  const m = home.match(new RegExp('<!--@' + name + '-->([\\s\\S]*?)<!--/@' + name + '-->'));
  if (!m) throw new Error('index.html içinde işaret yok: ' + name);
  return m[1].trim();
}
const SPRITE = block('sprite'), TOP = block('top'), ASSESS = block('assess'), BOTTOM = block('bottom');
const strip = (s) => s.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const ic = (id, cls = '') => `<svg class="ic ${cls}"><use href="#${id}"/></svg>`;
const arrow = ic('i-arrow', 'flip');

/* ---------- Fiyat verisi: her sayfaya gömülür (dosya doğrudan açılınca da çalışsın) ---------- */
const PRICES = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'prices.json'), 'utf8'));
const RATES = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'rates.json'), 'utf8'));
const PRICE_DATA = `<script type="application/json" id="priceData">${JSON.stringify({ prices: PRICES, rates: RATES.rates }).replace(/</g, '\\u003c')}</script>`;
const eur = (n) => '€' + n.toLocaleString('en-GB');

/* ---------- Ana sayfa: tedavi kartları HTML'e yazılır (JS'siz ve SEO için görünür) ---------- */
const TREAT_CARDS = PRICES.treatments.map((tr) => `
      <a class="treat" href="${tr.page}">
        <div class="treat-img"${tr.photo ? ` style="background-image:url('${esc(tr.photo)}')"` : ''}>${tr.photo ? '' : ic(tr.icon)}</div>
        <div class="treat-body">${ic(tr.icon)}<h3><span data-i18n="${tr.key}">${esc(treatments.find((x) => x.id === tr.id).name)}</span><small class="js-price" data-treat="${tr.id}">from ${eur(tr.from)}</small></h3>${ic('i-right', 'go')}</div>
      </a>`).join('') + '\n    ';
const fill = (html, name, content) => html.replace(new RegExp('(<!--@' + name + '-->)[\\s\\S]*?(<!--/@' + name + '-->)'), (m, a, b) => a + content + b);
fs.writeFileSync(path.join(ROOT, 'index.html'), fill(fill(home, 'treatgrid', TREAT_CARDS), 'pricedata', '\n' + PRICE_DATA + '\n'));

/* ---------- Sayfa iskeleti ---------- */
function page({ path: p, title, desc, body, crumbs = [], schema = [], bodyAttrs = '', noindex = false, base: baseOverride }) {
  const depth = p ? p.split('/').filter(Boolean).length : 0;
  const base = baseOverride || (depth ? '../'.repeat(depth) : './');
  const crumbList = [{ name: 'Home', path: '' }].concat(crumbs);
  const ld = [{
    '@context': 'https://schema.org', '@type': 'BreadcrumbList',
    itemListElement: crumbList.map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: c.name, item: SITE + c.path })),
  }].concat(schema);
  return `<!DOCTYPE html>
<html lang="en" dir="ltr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<base href="${base}">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
${noindex ? '<meta name="robots" content="noindex, follow">\n' : ''}<link rel="canonical" href="${SITE}${p}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:type" content="website">
<meta name="theme-color" content="#0b2a4a">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Poppins:wght@500;600;700;800&family=Inter:wght@400;500;600&display=swap" rel="stylesheet">
<link rel="stylesheet" href="assets/css/style.css">
<script type="application/ld+json">${JSON.stringify(ld.length === 1 ? ld[0] : ld)}</script>
</head>
<body${bodyAttrs}>
<a class="skip" href="${p}#main">Skip to content</a>
<!-- Bu dosya medora-src/build.js ile üretilir; doğrudan düzenlemeyin. -->

${SPRITE}

${TOP}

<main id="main">
${crumbs.length ? `<nav class="crumbs wrap" aria-label="Breadcrumb"><a href="./">Home</a>${crumbs.map((c, i) => i === crumbs.length - 1 ? `<span aria-current="page">${esc(c.name)}</span>` : `<a href="${c.path}">${esc(c.name)}</a>`).join('')}</nav>` : ''}
${body}
</main>

${BOTTOM}

${PRICE_DATA}
<script src="assets/js/i18n.js"></script>
<script src="assets/js/main.js"></script>
</body>
</html>
`;
}

function faqHtml(items, id = 'faq') {
  return `<div class="faq" id="${id}">${items.map((f) => `<details><summary>${f.q}</summary><div>${f.a}</div></details>`).join('')}</div>`;
}
function faqSchema(items) {
  return { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: items.map((f) => ({ '@type': 'Question', name: strip(f.q), acceptedAnswer: { '@type': 'Answer', text: strip(f.a) } })) };
}
function pageHero({ eyebrow, h1, lead, extra = '' }) {
  return `<section class="page-hero"><div class="wrap">
  ${eyebrow ? `<p class="eyebrow">${eyebrow}</p>` : ''}<h1>${h1}</h1>${lead ? `<p class="page-lead">${lead}</p>` : ''}${extra}
</div></section>`;
}

/* ---------- Tedavi sayfaları ---------- */
function treatmentPage(t) {
  const p = `treatments/${t.slug}/`;
  const tiers = Object.keys(INCLUDED).map((k) => `<article class="tier${k === 'premium' ? ' featured' : ''}">
      <h3>${k === 'vip' ? 'VIP' : k[0].toUpperCase() + k.slice(1)}</h3>
      <ul>${INCLUDED[k].map((x) => `<li>${x}</li>`).join('')}</ul></article>`).join('');
  const related = t.related.map((id) => treatments.find((x) => x.id === id)).map((r) =>
    `<a class="rel" href="treatments/${r.slug}/">${ic(r.icon)}<span>${r.name}<small class="js-price" data-treat="${r.id}"></small></span>${ic('i-right', 'go')}</a>`).join('');

  const body = `<section class="page-hero t-hero"><div class="wrap">
  <div class="t-hero-in">
    <div>
      <p class="eyebrow">${ic(t.icon)} Treatments</p>
      <h1>${t.name} in Türkiye</h1>
      <p class="page-lead">${t.lead}</p>
      <p class="t-price">Packages <span class="js-price" data-treat="${t.id}" data-format="long"></span></p>
      <div class="hero-btns">
        <a href="${p}#assessment" class="btn btn-primary btn-lg">${ic('i-cal')}<span data-i18n="cta.start">Start free assessment</span>${arrow}</a>
        <a href="#" class="btn btn-outline btn-lg js-wa">${ic('i-whatsapp')}<span>Ask on WhatsApp</span></a>
      </div>
    </div>
    <ul class="facts">${t.facts.map(([k, v]) => `<li><small>${k}</small><b>${v}</b></li>`).join('')}</ul>
  </div>
</div></section>

<div class="wrap page-grid">
  <div class="page-main">
    ${t.notice ? `<div class="notice">${ic('i-shield')}<p>${t.notice}</p></div>` : ''}
    <section class="block">
      <h2>Treatment options</h2>
      <div class="opt-grid">${t.options.map((o) => `<article class="opt"><h3>${o.t}</h3><p>${o.d}</p></article>`).join('')}</div>
    </section>

    <section class="block">
      <h2>Is it right for you?</h2>
      <ul class="checklist">${t.suitable.map((x) => `<li>${ic('i-check')}<span>${x}</span></li>`).join('')}</ul>
      <p class="muted">Final suitability is always decided by your doctor after reviewing your photos, history and tests.</p>
    </section>

    <section class="block">
      <h2>Your journey, day by day</h2>
      <ol class="timeline">${t.journey.map((j) => `<li><h3>${j.t}</h3><p>${j.d}</p></li>`).join('')}</ol>
    </section>

    <section class="block">
      <h2>Recovery timeline</h2>
      <div class="rec-grid">${t.recovery.map((r) => `<div class="rec"><b>${r.t}</b><p>${r.d}</p></div>`).join('')}</div>
    </section>

    <section class="block">
      <h2>What’s included</h2>
      <div class="tiers tiers-sm">${tiers}</div>
      <p class="muted">Use the <a href="./#calculator">package calculator</a> for an instant estimate. Your final price is confirmed after the free assessment.</p>
    </section>

    <section class="block">
      <h2>Frequently asked questions</h2>
      ${faqHtml(t.faq)}
    </section>
  </div>

  <div class="page-side">
    ${ASSESS}
  </div>
</div>

<section class="sec sec-tight"><div class="wrap">
  <div class="sec-head"><h2>Related treatments</h2></div>
  <div class="rel-grid">${related}</div>
</div></section>`;

  return {
    path: p,
    html: page({
      path: p, title: t.title, desc: t.desc, body,
      crumbs: [{ name: 'Treatments', path: 'treatments/' }, { name: t.name, path: p }],
      bodyAttrs: ` data-treatment="${t.id}"`,
      schema: [faqSchema(t.faq), {
        '@context': 'https://schema.org', '@type': 'MedicalWebPage', name: t.title, url: SITE + p,
        about: { '@type': 'MedicalProcedure', name: t.name }, audience: 'https://schema.org/Patient',
      }],
    }),
  };
}

function treatmentsIndex() {
  const p = 'treatments/';
  const body = pageHero({ eyebrow: 'Treatments', h1: 'Treatments in Türkiye', lead: 'Popular treatments for international patients, each with an all-inclusive package of hotel, transfers, coordinator and aftercare.' }) +
    `<section class="sec"><div class="wrap"><div class="treat-list">${treatments.map((t) => `<a class="card tl" href="treatments/${t.slug}/">
      <div class="tl-ic">${ic(t.icon)}</div>
      <div><h2>${t.name}</h2><p>${t.lead}</p><ul class="tl-facts">${t.facts.slice(0, 3).map(([k, v]) => `<li><small>${k}</small>${v}</li>`).join('')}</ul></div>
      <div class="tl-end"><span class="js-price" data-treat="${t.id}"></span><span class="btn btn-outline">Details ${arrow}</span></div></a>`).join('')}</div></div></section>`;
  return { path: p, html: page({ path: p, title: 'Treatments in Türkiye for International Patients | MEDORA', desc: 'Hair transplant, dental care, aesthetic and bariatric surgery, eye surgery, IVF and check-ups in Türkiye with all-inclusive packages.', body, crumbs: [{ name: 'Treatments', path: p }] }) };
}

/* ---------- Diğer sayfalar ---------- */
const pages = [
  ...treatments.map(treatmentPage),
  treatmentsIndex(),
  ...P.pages({ page, pageHero, faqHtml, faqSchema, ic, arrow, esc, ASSESS }),
];

for (const pg of pages) {
  const dir = path.join(ROOT, pg.path);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, pg.file || 'index.html'), pg.html);
}

/* ---------- sitemap.xml + robots.txt ---------- */
const today = new Date().toISOString().slice(0, 10);
const urls = [''].concat(pages.filter((p) => !p.noindex).map((p) => p.path));
fs.writeFileSync(path.join(ROOT, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${SITE}${u}</loc><lastmod>${today}</lastmod></url>`).join('\n')}
</urlset>
`);
fs.writeFileSync(path.join(ROOT, 'robots.txt'), `User-agent: *\nDisallow: /api/\n\nSitemap: ${SITE}sitemap.xml\n`);

console.log(`${pages.length} sayfa üretildi:\n` + pages.map((p) => '  ' + p.path + (p.file || '')).join('\n'));
