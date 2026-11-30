// cPanel'e yüklenecek zip paketini hazırlar.
//
// Kullanım:
//   node dikkatda-src/package-cpanel.js           -> tam paket (ilk kurulum): site + yönetim paneli
//   node dikkatda-src/package-cpanel.js --code    -> yalnızca kod (CSS/JS, panel, API, .htaccess);
//                                                    panelden düzenlenen sayfaların üzerine YAZMAZ
//
// Çıktı: dikkatda-cpanel.zip (website klasöründe)
//
// - GitHub'a bağlı eski admin (admin/, assets/admin/) pakete alınmaz.
// - cms/ klasöründeki PHP yönetim paneli /yonetim/ ve form alıcısı /api/ olarak eklenir.
// - yonetim/config.php yoksa yeni bir kurulum anahtarı üretilir (ekrana yazılır).
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const SRC = path.join(ROOT, 'dikkatda');
const CMS = path.join(ROOT, 'cms');
const OUT = path.join(ROOT, 'dikkatda-cpanel.zip');
const CODE_ONLY = process.argv.includes('--code');
const EXCLUDE = new Set(['admin', path.join('assets', 'admin'), '.nojekyll']);

const stage = fs.mkdtempSync(path.join(os.tmpdir(), 'dikkatda-cpanel-'));
function copyDir(from, to, filter) {
  for (const name of fs.readdirSync(from)) {
    const f = path.join(from, name), t = path.join(to, name);
    if (filter && !filter(f)) continue;
    if (fs.statSync(f).isDirectory()) { fs.mkdirSync(t, { recursive: true }); copyDir(f, t, filter); }
    else fs.copyFileSync(f, t);
  }
}

/* 1. Site dosyaları */
copyDir(SRC, stage, f => {
  const rel = path.relative(SRC, f);
  if (EXCLUDE.has(rel)) return false;
  if (CODE_ONLY) {
    const isDir = fs.statSync(f).isDirectory();
    if (isDir) return rel === 'assets' || rel.startsWith('assets' + path.sep);
    return rel.startsWith('assets' + path.sep);
  }
  return true;
});
fs.copyFileSync(path.join(__dirname, 'cpanel.htaccess'), path.join(stage, '.htaccess'));
if (!CODE_ONLY) {
  const nf = path.join(stage, '404.html');
  fs.writeFileSync(nf, fs.readFileSync(nf, 'utf8').replace('<head>', '<head>\n  <base href="/">'));
}

/* 2. Formlar sunucuya gönderilsin */
const mainJs = path.join(stage, 'assets/js/main.js');
fs.writeFileSync(mainJs, fs.readFileSync(mainJs, 'utf8').replace('var FORM_ENDPOINT = null;', 'var FORM_ENDPOINT = "/api/form.php";'));

/* 3. Yönetim paneli + API */
fs.mkdirSync(path.join(stage, 'yonetim'), { recursive: true });
copyDir(path.join(CMS, 'yonetim'), path.join(stage, 'yonetim'), f => !/index\.tpl\.html$/.test(f) && !/config\.php$/.test(f));
fs.mkdirSync(path.join(stage, 'api'), { recursive: true });
copyDir(path.join(CMS, 'api'), path.join(stage, 'api'));

// index.html: ikon seti ve sürüm numarası gömülür
const L = require('./layout');
const ver = Date.now().toString(36);
const iconNames = Object.keys(L.icons).filter(k => !['instagram', 'linkedin', 'youtube', 'xsocial', 'facebook', 'chevron-down', 'chevron-right', 'arrow-up', 'menu', 'x'].includes(k));
const sprite = `<svg xmlns="http://www.w3.org/2000/svg" style="display:none">${Object.entries(L.icons).map(([k, v]) => `<symbol id="i-${k}" viewBox="0 0 24 24">${v}</symbol>`).join('')}</svg>`;
fs.writeFileSync(path.join(stage, 'yonetim/index.html'),
  fs.readFileSync(path.join(CMS, 'yonetim/index.tpl.html'), 'utf8').replace('<!--SPRITE-->', sprite).replace('/*ICONS*/[]', JSON.stringify(iconNames)).replace(/__VER__/g, ver));

// config.php: kurulum anahtarı (yalnızca bu bilgisayarda saklanır, Git'e eklenmez)
const cfgLocal = path.join(CMS, 'yonetim/config.php');
let newKey = null;
if (!fs.existsSync(cfgLocal)) {
  newKey = crypto.randomBytes(12).toString('hex');
  fs.writeFileSync(cfgLocal, `<?php\nif (!defined('DDA_CMS')) { http_response_code(403); exit; }\n// İlk yönetici hesabını oluştururken istenen anahtar. Kurulumdan sonra işlevi kalmaz.\ndefine('SETUP_KEY', '${newKey}');\n// Hareketsiz oturumun kapanma süresi (saniye)\ndefine('SESSION_IDLE', 7200);\n`);
}
fs.copyFileSync(cfgLocal, path.join(stage, 'yonetim/config.php'));

// İlk yazılar (sunucuda yazı verisi yoksa kullanılır)
const C = require('./content');
const seedDir = path.join(stage, 'yonetim/seed');
fs.mkdirSync(seedDir, { recursive: true });
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
fs.writeFileSync(path.join(seedDir, 'posts.json'), JSON.stringify(C.blogPosts.map(b => ({
  id: b.slug.slice(0, 12) + crypto.createHash('md5').update(b.slug).digest('hex').slice(0, 6), slug: b.slug, title: b.title, excerpt: b.excerpt, category: b.cat,
  cover: b.thumb, image: '', date: b.date, status: 'publish', author: 'DikkatDA', updated: Math.floor(new Date(b.date).getTime() / 1000),
  content: b.body.map(([t, v]) => t === 'ul' ? `<ul>${v.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : `<${t}>${esc(v)}</${t}>`).join('\n'),
})), null, 2));

/* 4. Zip */
if (fs.existsSync(OUT)) fs.unlinkSync(OUT);
if (process.platform === 'win32') execFileSync(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe'), ['-a', '-c', '-f', OUT, '-C', stage, '.'], { stdio: 'inherit' });
else execFileSync('zip', ['-qr', OUT, '.'], { cwd: stage, stdio: 'inherit' });
fs.rmSync(stage, { recursive: true, force: true });
console.log(`Paket hazır (${CODE_ONLY ? 'yalnızca kod' : 'tam'}):`, OUT, (fs.statSync(OUT).size / 1024 / 1024).toFixed(1) + ' MB');
if (newKey) console.log('Yeni kurulum anahtarı:', newKey);
