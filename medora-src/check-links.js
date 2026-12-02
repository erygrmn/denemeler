/* MEDORA – tüm sitenin link kontrolü.
   Her HTML sayfasındaki her iç linki iki senaryoda dener:
     server : web sunucusu (klasör → index.html), JS'siz ham link
     file   : dosya diskten açılmış (file://), main.js'teki link düzeltmeleri uygulanmış
   Hedef dosya yoksa, link klasöre çıkıyorsa veya #çapa hedef sayfada yoksa hata verir.
   Kullanım: node medora-src/check-links.js */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', 'medora');
const pages = [];
(function walk(d) {
  for (const f of fs.readdirSync(d)) {
    const p = path.join(d, f);
    if (fs.statSync(p).isDirectory()) walk(p);
    else if (f.endsWith('.html')) pages.push(p);
  }
})(ROOT);

const idCache = new Map();
function ids(file) {
  if (!idCache.has(file)) idCache.set(file, new Set([...fs.readFileSync(file, 'utf8').matchAll(/\sid="([^"]+)"/g)].map((m) => m[1])));
  return idCache.get(file);
}
const isExternal = (h) => /^[a-z]+:|^\/\//i.test(h);
const rel = (p) => path.relative(ROOT, p).replace(/\\/g, '/');

function check(fromFile, target, mode) {
  const i = target.indexOf('#');
  let p = i < 0 ? target : target.slice(0, i);
  const hash = i < 0 ? '' : target.slice(i + 1);
  if (mode === 'file' && (p.endsWith('/') || p.endsWith(path.sep))) return 'opens a folder listing';
  if (mode === 'server' && (p.endsWith('/') || p.endsWith(path.sep) || (fs.existsSync(p) && fs.statSync(p).isDirectory()))) p = path.join(p, 'index.html');
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) return 'missing file ' + rel(p);
  if (hash && !ids(p).has(hash)) return `#${hash} not found in ${rel(p)}`;
  return null;
}

const problems = [];
let count = 0;
for (const file of pages) {
  if (path.basename(file) === '404.html') continue;          // 404 kök adrese göre çalışır (base="/")
  const html = fs.readFileSync(file, 'utf8');
  const baseHref = (html.match(/<base href="([^"]*)"/) || [])[1];
  const baseDir = path.resolve(path.dirname(file), baseHref || './');
  const pageIds = ids(file);

  for (const m of html.matchAll(/<a\b[^>]*\bhref="([^"]*)"/g)) {
    const h = m[1];
    if (isExternal(h) || h === '#' || h === '') continue;
    count++;

    // server: ham link, <base>'e göre çözülür
    const sp = h.startsWith('#') ? path.join(baseDir, baseHref ? 'index.html' : path.basename(file)) + h : path.join(baseDir, h);
    const se = check(file, sp, 'server');
    if (se) problems.push(['server', rel(file), h, se]);

    // file: main.js düzeltmeleri
    let fh = h, target;
    if (fh.startsWith('#') && baseHref && pageIds.has(fh.slice(1))) {
      target = file + fh;                                        // aynı sayfada kalır
    } else {
      if (fh.startsWith('#')) fh = baseHref ? './' + fh : null;
      if (fh === null) { target = file + h; } else {
        const j = fh.indexOf('#');
        let p = j < 0 ? fh : fh.slice(0, j);
        const hash = j < 0 ? '' : fh.slice(j);
        if (p === '' || p === '.' || p === './') p = './index.html';
        else if (p.endsWith('/')) p += 'index.html';
        target = path.join(baseDir, p) + hash;
      }
    }
    const fe = check(file, target, 'file');
    if (fe) problems.push(['file', rel(file), h, fe]);
  }
}

console.log(`${pages.length} pages, ${count} internal links checked.`);
if (!problems.length) { console.log('No problems found.'); process.exit(0); }
console.log(`${problems.length} problem(s):`);
for (const [mode, page, href, why] of problems) console.log(`  [${mode}] ${page}: "${href}" -> ${why}`);
process.exit(1);
