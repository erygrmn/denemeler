<?php
/**
 * DikkatDA Yönetim Paneli – API
 * Tüm istekler: POST api.php?a=<işlem>, gövde JSON (yükleme hariç), başlık X-CSRF-Token.
 */
define('DDA_CMS', 1);
require __DIR__ . '/lib.php';

header('X-Frame-Options: SAMEORIGIN');
header('Referrer-Policy: same-origin');
if ($_SERVER['REQUEST_METHOD'] !== 'POST') dda_fail('Yalnızca POST.', 405);

dda_session();
$a = $_GET['a'] ?? '';
$in = [];
if (stripos($_SERVER['CONTENT_TYPE'] ?? '', 'application/json') === 0) {
    $in = json_decode(file_get_contents('php://input'), true) ?: [];
}
$str = function ($k, $max = 5000) use (&$in) { return mb_substr(trim((string)($in[$k] ?? '')), 0, $max); };

$DEFAULT_SETTINGS = [
    'siteName' => 'DikkatDA – Dikkat Dijital Ajans',
    'phone' => '+90 (212) 000 00 00',
    'email' => 'info@dikkatda.com',
    'address' => 'İstanbul, Türkiye',
    'notifyEmail' => 'info@dikkatda.com',
    'socials' => ['LinkedIn' => '', 'Instagram' => '', 'YouTube' => '', 'Facebook' => ''],
];
function settings_get($def) { return array_replace_recursive($def, dda_read('settings.json')); }

switch ($a) {

/* ================= Oturum ================= */
case 'me':
    $u = dda_user();
    dda_json(['ok' => true, 'user' => $u ? dda_public_user($u) : null, 'csrf' => $_SESSION['csrf'], 'needsSetup' => !dda_users(), 'site' => settings_get($DEFAULT_SETTINGS)['siteName']]);

case 'setup':
    if (dda_users()) dda_fail('Kurulum zaten tamamlanmış.');
    if (dda_rate_limited('setup', 10, 3600)) dda_fail('Çok fazla deneme. Bir saat sonra tekrar deneyin.', 429);
    if (!hash_equals(SETUP_KEY, $str('key', 200))) dda_fail('Kurulum anahtarı hatalı.');
    $username = strtolower($str('username', 40)); $pw = (string)($in['password'] ?? '');
    if (!preg_match('/^[a-z0-9_.\-]{3,40}$/', $username)) dda_fail('Kullanıcı adı 3–40 karakter olmalı; harf, rakam, nokta, tire içerebilir.');
    if (mb_strlen($pw) < 10) dda_fail('Şifre en az 10 karakter olmalı.');
    if (!filter_var($str('email', 200), FILTER_VALIDATE_EMAIL)) dda_fail('Geçerli bir e-posta girin.');
    $u = ['id' => bin2hex(random_bytes(8)), 'username' => $username, 'name' => $str('name', 80) ?: $username, 'email' => $str('email', 200), 'role' => 'admin', 'hash' => password_hash($pw, PASSWORD_DEFAULT), 'created' => time()];
    dda_users_save([$u]);
    session_regenerate_id(true);
    $_SESSION['uid'] = $u['id'];
    dda_log($u, 'Kurulum tamamlandı');
    dda_json(['ok' => true, 'user' => dda_public_user($u), 'csrf' => $_SESSION['csrf']]);

case 'login':
    if (dda_rate_limited('login', 6, 900)) dda_fail('Çok fazla hatalı deneme. 15 dakika sonra tekrar deneyin.', 429);
    $username = strtolower($str('username', 200)); $pw = (string)($in['password'] ?? '');
    $users = dda_users();
    foreach ($users as &$u) {
        if (($u['username'] === $username || strtolower($u['email']) === $username) && empty($u['disabled']) && password_verify($pw, $u['hash'])) {
            if (password_needs_rehash($u['hash'], PASSWORD_DEFAULT)) $u['hash'] = password_hash($pw, PASSWORD_DEFAULT);
            $u['lastLogin'] = time();
            dda_users_save($users);
            dda_rate_clear('login');
            session_regenerate_id(true);
            $_SESSION['uid'] = $u['id'];
            $_SESSION['csrf'] = bin2hex(random_bytes(24));
            dda_log($u, 'Giriş yaptı');
            dda_user_event($u['id'], 'login');
            dda_json(['ok' => true, 'user' => dda_public_user($u), 'csrf' => $_SESSION['csrf']]);
        }
    }
    unset($u);
    $known = null;
    foreach ($users as $x) if ($x['username'] === $username || strtolower($x['email']) === $username) $known = $x['id'];
    dda_user_event($known, 'login_failed');
    usleep(400000);
    dda_fail('Kullanıcı adı ya da şifre hatalı.', 401);

case 'logout':
    if (!empty($_SESSION['uid'])) dda_user_event($_SESSION['uid'], 'logout');
    $_SESSION = [];
    session_regenerate_id(true);
    dda_json(['ok' => true]);

/* ================= Başlangıç ================= */
case 'dashboard':
    dda_require();
    $posts = dda_read('posts.json');
    $msgs = glob(dda_private_dir() . '/messages/*.json') ?: [];
    rsort($msgs);
    $unread = 0; $recent = [];
    foreach ($msgs as $i => $f) {
        $m = json_decode(file_get_contents($f), true);
        if (empty($m['read'])) $unread++;
        if ($i < 5) $recent[] = ['id' => $m['id'], 't' => $m['t'], 'name' => $m['name'], 'subject' => $m['subject'], 'read' => !empty($m['read'])];
    }
    $media = glob(SITE_ROOT . '/uploads/*.{jpg,jpeg,png,webp,gif}', GLOB_BRACE) ?: [];
    dda_json(['ok' => true,
        'counts' => ['pages' => count(dda_all_pages()), 'posts' => count($posts), 'published' => count(array_filter($posts, function ($p) { return $p['status'] === 'publish'; })), 'messages' => count($msgs), 'unread' => $unread, 'media' => count($media)],
        'recentMessages' => $recent,
        'activity' => array_slice(dda_read('activity.json'), 0, 12),
        'php' => PHP_VERSION]);

/* ================= Sayfalar ================= */
case 'pages.list':
    dda_require();
    $out = [];
    foreach (dda_all_pages() as $rel) {
        $h = file_get_contents(SITE_ROOT . '/' . $rel, false, null, 0, 4000);
        preg_match('#<title>(.*?)</title>#s', $h, $m);
        $out[] = ['path' => $rel, 'title' => html_entity_decode($m[1] ?? $rel, ENT_QUOTES, 'UTF-8'), 'modified' => filemtime(SITE_ROOT . '/' . $rel)];
    }
    dda_json(['ok' => true, 'pages' => $out]);

case 'page.get':
    dda_require();
    $abs = dda_site_path($str('path', 300));
    if (!file_exists($abs)) dda_fail('Sayfa bulunamadı.', 404);
    dda_json(['ok' => true, 'html' => file_get_contents($abs), 'modified' => filemtime($abs)]);

case 'page.save':
    $u = dda_require();
    $rel = $str('path', 300);
    $html = (string)($in['html'] ?? '');
    if (strlen($html) > 3000000 || stripos($html, '<main id="main">') === false) dda_fail('Geçersiz sayfa içeriği.');
    $abs = dda_site_path($rel);
    if (!file_exists($abs)) dda_fail('Sayfa bulunamadı.', 404);
    if (!empty($in['modified']) && filemtime($abs) > (int)$in['modified']) dda_fail('Bu sayfa siz düzenlerken başka biri tarafından değiştirildi. Sayfayı yeniden açın.', 409);
    dda_write_page($rel, $html, $u);
    clearstatcache();
    dda_log($u, 'Sayfa güncellendi', $rel);
    dda_json(['ok' => true, 'modified' => filemtime($abs)]);

case 'page.revisions':
    dda_require();
    $rel = $str('path', 300); dda_site_path($rel);
    $files = glob(dda_private_dir() . '/revisions/' . str_replace('/', '__', $rel) . '/*.html') ?: [];
    rsort($files);
    dda_json(['ok' => true, 'revisions' => array_map(function ($f) { return ['id' => basename($f), 't' => filemtime($f), 'size' => filesize($f)]; }, $files)]);

case 'page.restore':
    $u = dda_require();
    $rel = $str('path', 300); dda_site_path($rel);
    $id = basename($str('id', 100));
    $f = dda_private_dir() . '/revisions/' . str_replace('/', '__', $rel) . '/' . $id;
    if (!preg_match('/^[\w\-]+\.html$/', $id) || !file_exists($f)) dda_fail('Sürüm bulunamadı.', 404);
    dda_write_page($rel, file_get_contents($f), $u);
    dda_log($u, 'Sayfa eski sürüme döndürüldü', $rel);
    dda_json(['ok' => true]);

/* ================= Ana sayfa ================= */
case 'home.get':
    dda_require();
    dda_json(['ok' => true, 'json' => file_get_contents(SITE_ROOT . '/data/homepage.json'), 'html' => file_get_contents(SITE_ROOT . '/index.html'), 'modified' => filemtime(SITE_ROOT . '/index.html')]);

case 'home.save':
    $u = dda_require();
    $json = (string)($in['json'] ?? ''); $html = (string)($in['html'] ?? '');
    if (!is_array(json_decode($json, true))) dda_fail('Geçersiz içerik.');
    if (stripos($html, '<main id="main">') === false) dda_fail('Geçersiz sayfa.');
    if (!empty($in['modified']) && filemtime(SITE_ROOT . '/index.html') > (int)$in['modified']) dda_fail('Ana sayfa siz düzenlerken değiştirildi. Yeniden yükleyin.', 409);
    file_put_contents(SITE_ROOT . '/data/homepage.json', $json, LOCK_EX);
    dda_write_page('index.html', $html, $u);
    clearstatcache();
    dda_log($u, 'Ana sayfa güncellendi');
    dda_json(['ok' => true, 'modified' => filemtime(SITE_ROOT . '/index.html')]);

/* ================= Yazılar ================= */
case 'posts.list':
    dda_require();
    dda_json(['ok' => true, 'posts' => dda_read('posts.json')]);

case 'posts.save':
case 'posts.delete':
    $u = dda_require();
    $posts = dda_read('posts.json');
    $files = is_array($in['files'] ?? null) ? $in['files'] : [];
    foreach ($files as $rel => $html) {
        if (!preg_match('#^(blog/[a-z0-9\-]+\.html|bilgi-merkezi/(blog|index)\.html)$#', $rel)) dda_fail('İzin verilmeyen dosya: ' . $rel);
        if (stripos((string)$html, '<main id="main">') === false) dda_fail('Geçersiz sayfa: ' . $rel);
    }
    if ($a === 'posts.save') {
        $p = $in['post'] ?? [];
        $p['title'] = mb_substr(trim((string)($p['title'] ?? '')), 0, 200);
        if ($p['title'] === '') dda_fail('Başlık boş olamaz.');
        $p['slug'] = dda_slug($p['slug'] ?: $p['title']);
        $p['status'] = ($p['status'] ?? '') === 'publish' ? 'publish' : 'draft';
        $p['content'] = preg_replace(['#<script\b[^>]*>.*?</script>#is', '#\son[a-z]+\s*=\s*("[^"]*"|\'[^\']*\'|[^\s>]+)#i', '#(href|src)\s*=\s*(["\'])\s*javascript:[^"\']*\2#i'], ['', '', '$1="#"'], (string)($p['content'] ?? ''));
        $old = null; $idx = null;
        foreach ($posts as $i => $x) {
            if (!empty($p['id']) && $x['id'] === $p['id']) { $old = $x; $idx = $i; }
            elseif ($x['slug'] === $p['slug']) dda_fail('Bu adres (slug) başka bir yazıda kullanılıyor.');
        }
        $p['id'] = $old['id'] ?? bin2hex(random_bytes(6));
        $p['author'] = $old['author'] ?? $u['name'];
        $p['updated'] = time();
        $keep = ['id', 'slug', 'title', 'excerpt', 'content', 'category', 'cover', 'image', 'date', 'status', 'updated', 'author', 'read'];
        $p = array_intersect_key($p, array_flip($keep));
        if ($idx === null) $posts[] = $p; else $posts[$idx] = $p;
        $remove = [];
        if ($old && ($old['slug'] !== $p['slug'] || $p['status'] === 'draft')) $remove[] = 'blog/' . $old['slug'] . '.html';
        if (!$old && $p['status'] === 'draft') $remove[] = 'blog/' . $p['slug'] . '.html';
        $logMsg = $old ? 'Yazı güncellendi' : 'Yazı eklendi';
    } else {
        $id = $str('id', 40); $found = false; $remove = [];
        foreach ($posts as $i => $x) if ($x['id'] === $id) { $remove[] = 'blog/' . $x['slug'] . '.html'; $p = $x; unset($posts[$i]); $found = true; }
        if (!$found) dda_fail('Yazı bulunamadı.', 404);
        $posts = array_values($posts);
        $logMsg = 'Yazı silindi';
    }
    usort($posts, function ($x, $y) { return strcmp($y['date'] ?? '', $x['date'] ?? ''); });
    dda_write('posts.json', $posts);
    foreach ($files as $rel => $html) dda_write_page($rel, $html, $u);
    foreach ($remove as $rel) if (!isset($files[$rel]) && file_exists(SITE_ROOT . '/' . $rel)) { dda_write_page($rel, file_get_contents(SITE_ROOT . '/' . $rel), $u); unlink(SITE_ROOT . '/' . $rel); }
    // sitemap: blog adreslerini yayındaki yazılarla eşitle
    $sm = SITE_ROOT . '/sitemap.xml';
    if (file_exists($sm)) {
        $x = file_get_contents($sm);
        preg_match('#<loc>(https?://[^/]+/)#', $x, $bm);
        $base = $bm[1] ?? '/';
        $x = preg_replace('#\s*<url><loc>[^<]*/blog/[^<]*</loc>.*?</url>#s', '', $x);
        $add = '';
        foreach ($posts as $q) if ($q['status'] === 'publish') $add .= "\n  <url><loc>{$base}blog/{$q['slug']}.html</loc><lastmod>" . date('Y-m-d', $q['updated'] ?? time()) . "</lastmod></url>";
        file_put_contents($sm, str_replace("\n</urlset>", $add . "\n</urlset>", $x), LOCK_EX);
    }
    dda_log($u, $logMsg, $p['title'] ?? '');
    dda_json(['ok' => true, 'posts' => $posts, 'post' => $a === 'posts.save' ? $p : null]);

/* ================= Ortam ================= */
case 'media.list':
    dda_require();
    $out = [];
    foreach (glob(SITE_ROOT . '/uploads/*.{jpg,jpeg,png,webp,gif}', GLOB_BRACE) ?: [] as $f) {
        $s = @getimagesize($f);
        $out[] = ['path' => 'uploads/' . basename($f), 'name' => basename($f), 'size' => filesize($f), 't' => filemtime($f), 'w' => $s[0] ?? null, 'h' => $s[1] ?? null];
    }
    usort($out, function ($x, $y) { return $y['t'] - $x['t']; });
    dda_json(['ok' => true, 'media' => $out]);

case 'media.upload':
    $u = dda_require();
    if (empty($_FILES['file']) || $_FILES['file']['error'] !== UPLOAD_ERR_OK) dda_fail('Dosya yüklenemedi.');
    if ($_FILES['file']['size'] > 5 * 1024 * 1024) dda_fail('Dosya en fazla 5 MB olabilir.');
    $mime = (new finfo(FILEINFO_MIME_TYPE))->file($_FILES['file']['tmp_name']);
    $ext = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp', 'image/gif' => 'gif'][$mime] ?? null;
    if (!$ext || !@getimagesize($_FILES['file']['tmp_name'])) dda_fail('Yalnızca JPG, PNG, WEBP ve GIF görseller yüklenebilir.');
    $dir = SITE_ROOT . '/uploads';
    if (!is_dir($dir)) mkdir($dir, 0755, true);
    if (!file_exists("$dir/.htaccess")) file_put_contents("$dir/.htaccess", "Options -Indexes\n<FilesMatch \"\\.(php\\d?|phtml|phar|cgi|pl|py|sh)$\">\n  Require all denied\n</FilesMatch>\n");
    $name = mb_substr(dda_slug(pathinfo($_FILES['file']['name'], PATHINFO_FILENAME)), 0, 50) . '-' . date('ymdHis') . '.' . $ext;
    move_uploaded_file($_FILES['file']['tmp_name'], "$dir/$name");
    @chmod("$dir/$name", 0644);
    dda_log($u, 'Görsel yüklendi', $name);
    dda_json(['ok' => true, 'path' => 'uploads/' . $name]);

case 'media.delete':
    $u = dda_require();
    $name = basename($str('name', 200));
    $f = SITE_ROOT . '/uploads/' . $name;
    if (!preg_match('/^[a-z0-9\-]+\.(jpg|jpeg|png|webp|gif)$/', $name) || !file_exists($f)) dda_fail('Dosya bulunamadı.', 404);
    unlink($f);
    dda_log($u, 'Görsel silindi', $name);
    dda_json(['ok' => true]);

/* ================= Mesajlar ================= */
case 'messages.list':
    dda_require();
    $out = [];
    foreach (glob(dda_private_dir() . '/messages/*.json') ?: [] as $f) {
        $m = json_decode(file_get_contents($f), true);
        if ($m) $out[] = $m;
    }
    usort($out, function ($x, $y) { return $y['t'] - $x['t']; });
    dda_json(['ok' => true, 'messages' => $out]);

case 'messages.update':
case 'messages.delete':
    $u = dda_require();
    $ids = is_array($in['ids'] ?? null) ? $in['ids'] : [];
    foreach ($ids as $id) {
        if (!preg_match('/^[\w\-]+$/', (string)$id)) continue;
        $f = dda_private_dir() . '/messages/' . $id . '.json';
        if (!file_exists($f)) continue;
        if ($a === 'messages.delete') {
            $m = json_decode(file_get_contents($f), true);
            if (!empty($m['attachment'])) @unlink(dda_private_dir() . '/attachments/' . basename($m['attachment']['file']));
            unlink($f);
        } else {
            $m = json_decode(file_get_contents($f), true);
            $m['read'] = !empty($in['read']);
            file_put_contents($f, json_encode($m, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT), LOCK_EX);
        }
    }
    if ($a === 'messages.delete') dda_log($u, 'Mesaj silindi', count($ids) . ' mesaj');
    dda_json(['ok' => true]);

case 'messages.attachment':
    dda_require();
    $name = basename($str('file', 200));
    $f = dda_private_dir() . '/attachments/' . $name;
    if (!preg_match('/^[\w\-]+\.(pdf|docx?)$/', $name) || !file_exists($f)) dda_fail('Dosya bulunamadı.', 404);
    header('Content-Type: application/octet-stream');
    header('Content-Disposition: attachment; filename="' . $name . '"');
    header('X-Content-Type-Options: nosniff');
    readfile($f); exit;

/* ================= Ayarlar ================= */
case 'settings.get':
    dda_require('admin');
    dda_json(['ok' => true, 'settings' => settings_get($DEFAULT_SETTINGS)]);

case 'settings.save':
    $u = dda_require('admin');
    $cur = settings_get($DEFAULT_SETTINGS);
    $new = $cur;
    foreach (['siteName' => 120, 'phone' => 40, 'email' => 120, 'address' => 160, 'notifyEmail' => 200] as $k => $max) if (isset($in[$k])) $new[$k] = $str($k, $max);
    if (!filter_var($new['email'], FILTER_VALIDATE_EMAIL)) dda_fail('Geçerli bir iletişim e-postası girin.');
    foreach (preg_split('/\s*,\s*/', $new['notifyEmail']) as $e) if ($e !== '' && !filter_var($e, FILTER_VALIDATE_EMAIL)) dda_fail('Bildirim e-postası geçersiz: ' . $e);
    foreach (array_keys($DEFAULT_SETTINGS['socials']) as $s) {
        $v = trim((string)($in['socials'][$s] ?? ''));
        if ($v !== '' && !preg_match('#^https://#i', $v)) dda_fail($s . ' adresi https:// ile başlamalı.');
        $new['socials'][$s] = mb_substr($v, 0, 300);
    }
    $esc = function ($s) { return htmlspecialchars($s, ENT_QUOTES, 'UTF-8'); };
    $tel = function ($s) { return '+' . preg_replace('/\D/', '', $s); };
    $pairs = [];
    if ($new['phone'] !== $cur['phone']) { $pairs['tel:' . $tel($cur['phone'])] = 'tel:' . $tel($new['phone']); $pairs[$esc($cur['phone'])] = $esc($new['phone']); }
    if ($new['email'] !== $cur['email']) { $pairs[$esc($cur['email'])] = $esc($new['email']); }
    if ($new['address'] !== $cur['address']) { $pairs[$esc($cur['address'])] = $esc($new['address']); }
    $changed = 0;
    $socialChanged = $new['socials'] !== $cur['socials'];
    if ($pairs || $socialChanged) {
        foreach (dda_all_pages() as $rel) {
            $abs = SITE_ROOT . '/' . $rel;
            $h = file_get_contents($abs);
            $h2 = $pairs ? strtr($h, $pairs) : $h;
            // Yapısal verideki (JSON-LD) telefon farklı biçimde yazılı olabilir
            if ($new['phone'] !== $cur['phone']) {
                $h2 = preg_replace('/"telephone":"[^"]*"/', '"telephone":' . json_encode($new['phone'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), $h2);
            }
            if ($socialChanged) foreach ($new['socials'] as $s => $url) {
                $h2 = preg_replace('#<a href="[^"]*" aria-label="' . $s . '"( target="_blank" rel="noopener")?>#', $url ? '<a href="' . $esc($url) . '" aria-label="' . $s . '" target="_blank" rel="noopener">' : '<a href="#" aria-label="' . $s . '">', $h2);
            }
            if ($h2 !== $h) { file_put_contents($abs, $h2, LOCK_EX); $changed++; }
        }
    }
    dda_write('settings.json', $new);
    dda_log($u, 'Ayarlar güncellendi', $changed ? "$changed sayfada iletişim bilgisi değişti" : '');
    dda_json(['ok' => true, 'settings' => $new, 'changedPages' => $changed]);

/* ================= Kullanıcılar ================= */
case 'users.list':
    dda_require('admin');
    dda_json(['ok' => true, 'users' => array_map('dda_public_user', dda_users())]);

case 'users.save':
    $me = dda_require('admin');
    $users = dda_users();
    $id = $str('id', 40);
    $username = strtolower($str('username', 40)); $email = $str('email', 200); $role = $str('role', 10) === 'admin' ? 'admin' : 'editor';
    $pw = (string)($in['password'] ?? '');
    if (!preg_match('/^[a-z0-9_.\-]{3,40}$/', $username)) dda_fail('Kullanıcı adı 3–40 karakter olmalı.');
    if (!filter_var($email, FILTER_VALIDATE_EMAIL)) dda_fail('Geçerli bir e-posta girin.');
    if ($pw !== '' && mb_strlen($pw) < 10) dda_fail('Şifre en az 10 karakter olmalı.');
    $idx = null;
    foreach ($users as $i => $x) {
        if ($x['id'] === $id) $idx = $i;
        elseif ($x['username'] === $username || strtolower($x['email']) === strtolower($email)) dda_fail('Bu kullanıcı adı ya da e-posta kullanılıyor.');
    }
    if ($idx === null) {
        if ($pw === '') dda_fail('Yeni kullanıcı için şifre gerekli.');
        $users[] = ['id' => bin2hex(random_bytes(8)), 'username' => $username, 'name' => $str('name', 80) ?: $username, 'email' => $email, 'role' => $role, 'hash' => password_hash($pw, PASSWORD_DEFAULT), 'created' => time()];
        dda_log($me, 'Kullanıcı eklendi', $username);
    } else {
        $disabled = !empty($in['disabled']);
        if ($users[$idx]['id'] === $me['id'] && ($role !== 'admin' || $disabled)) dda_fail('Kendi yönetici yetkinizi kaldıramazsınız.');
        $users[$idx] = array_merge($users[$idx], ['username' => $username, 'name' => $str('name', 80) ?: $username, 'email' => $email, 'role' => $role, 'disabled' => $disabled]);
        if ($pw !== '') $users[$idx]['hash'] = password_hash($pw, PASSWORD_DEFAULT);
        dda_log($me, 'Kullanıcı güncellendi', $username);
    }
    if (!array_filter($users, function ($x) { return $x['role'] === 'admin' && empty($x['disabled']); })) dda_fail('En az bir aktif yönetici kalmalı.');
    dda_users_save($users);
    dda_json(['ok' => true, 'users' => array_map('dda_public_user', $users)]);

case 'users.delete':
    $me = dda_require('admin');
    $id = $str('id', 40);
    if ($id === $me['id']) dda_fail('Kendi hesabınızı silemezsiniz.');
    $users = array_values(array_filter(dda_users(), function ($x) use ($id) { return $x['id'] !== $id; }));
    dda_users_save($users);
    dda_log($me, 'Kullanıcı silindi');
    dda_json(['ok' => true, 'users' => array_map('dda_public_user', $users)]);

case 'profile.save':
    $me = dda_require();
    $users = dda_users();
    foreach ($users as &$x) if ($x['id'] === $me['id']) {
        if (!password_verify((string)($in['current'] ?? ''), $x['hash'])) dda_fail('Mevcut şifre hatalı.');
        if (isset($in['name'])) $x['name'] = $str('name', 80) ?: $x['name'];
        if (!empty($in['email'])) { if (!filter_var($str('email', 200), FILTER_VALIDATE_EMAIL)) dda_fail('Geçerli bir e-posta girin.'); $x['email'] = $str('email', 200); }
        if (!empty($in['password'])) { if (mb_strlen($in['password']) < 10) dda_fail('Şifre en az 10 karakter olmalı.'); $x['hash'] = password_hash((string)$in['password'], PASSWORD_DEFAULT); }
        $me = $x;
    }
    dda_users_save($users);
    dda_log($me, 'Profil güncellendi');
    dda_json(['ok' => true, 'user' => dda_public_user($me)]);

/* ================= Veritabanı durumu (salt okunur) ================= */
// Bağlantı bilgileri panelden değiştirilemez; sunucudaki db-config.php dosyasından okunur.
case 'db.status':
    dda_require('admin');
    $pdo = dda_db();
    if (!$pdo) dda_json(['ok' => true, 'storage' => 'json']);
    $p = dda_db_prefix();
    dda_json(['ok' => true, 'storage' => 'mysql',
        'users' => (int)$pdo->query("SELECT COUNT(*) FROM `{$p}users`")->fetchColumn(),
        'events' => array_map(function ($e) { return ['event' => $e['event'], 't' => (int)$e['created'], 'user' => $e['username']]; }, dda_user_events(null, 15))]);

case 'users.events':
    $me = dda_require('admin');
    dda_json(['ok' => true, 'events' => array_map(function ($e) { return ['event' => $e['event'], 't' => (int)$e['created'], 'user' => $e['username']]; }, dda_user_events($str('id', 40) ?: null, 30))]);

default:
    dda_fail('Bilinmeyen işlem.', 404);
}
