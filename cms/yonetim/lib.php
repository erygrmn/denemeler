<?php
/**
 * DikkatDA Yönetim Paneli – ortak fonksiyonlar
 * PHP 7.4+ uyumlu, veritabanı gerektirmez (JSON dosyaları).
 */
if (!defined('DDA_CMS')) { http_response_code(403); exit; }

require __DIR__ . '/config.php';
require __DIR__ . '/db.php';

define('SITE_ROOT', realpath(dirname(__DIR__)));

/* ---------- Özel veri klasörü (web kökünün dışında, mümkünse) ---------- */
function dda_private_dir() {
    static $dir = null;
    if ($dir !== null) return $dir;
    $candidates = [dirname(SITE_ROOT) . '/dikkatda-cms-data', __DIR__ . '/_data'];
    foreach ($candidates as $c) {
        if (!is_dir($c)) @mkdir($c, 0750, true);
        if (is_dir($c) && is_writable($c)) {
            if (strpos(realpath($c), SITE_ROOT) === 0 && !file_exists($c . '/.htaccess')) {
                file_put_contents($c . '/.htaccess', "Require all denied\nDeny from all\n");
            }
            foreach (['messages', 'revisions', 'attachments'] as $sub) if (!is_dir("$c/$sub")) @mkdir("$c/$sub", 0750, true);
            return $dir = realpath($c);
        }
    }
    throw new RuntimeException('Veri klasörü oluşturulamadı.');
}

/* ---------- JSON depolama (kilitli yazma) ---------- */
function dda_read($name, $default = []) {
    $f = dda_private_dir() . '/' . $name;
    if (!file_exists($f)) {
        $seed = __DIR__ . '/seed/' . $name;
        if (file_exists($seed)) copy($seed, $f);
        else return $default;
    }
    $j = json_decode(file_get_contents($f), true);
    return is_array($j) ? $j : $default;
}
function dda_write($name, $data) {
    $f = dda_private_dir() . '/' . $name;
    $tmp = $f . '.tmp' . bin2hex(random_bytes(4));
    file_put_contents($tmp, json_encode($data, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), LOCK_EX);
    rename($tmp, $f);
}

/* ---------- Yanıt ---------- */
function dda_json($data, $code = 200) {
    http_response_code($code);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    header('X-Content-Type-Options: nosniff');
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}
function dda_fail($msg, $code = 400) { dda_json(['ok' => false, 'error' => $msg], $code); }

/* ---------- Oturum ---------- */
function dda_session() {
    if (session_status() === PHP_SESSION_ACTIVE) return;
    $secure = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https');
    session_name('dda_cms');
    session_set_cookie_params(['lifetime' => 0, 'path' => '/', 'secure' => $secure, 'httponly' => true, 'samesite' => 'Strict']);
    session_start();
    if (!empty($_SESSION['uid']) && (time() - ($_SESSION['seen'] ?? 0)) > SESSION_IDLE) { $_SESSION = []; session_regenerate_id(true); }
    $_SESSION['seen'] = time();
    if (empty($_SESSION['csrf'])) $_SESSION['csrf'] = bin2hex(random_bytes(24));
}
function dda_user() {
    if (empty($_SESSION['uid'])) return null;
    foreach (dda_users() as $u) if ($u['id'] === $_SESSION['uid'] && empty($u['disabled'])) return $u;
    return null;
}
function dda_require($role = 'editor') {
    $u = dda_user();
    if (!$u) dda_fail('Oturum süresi doldu, lütfen tekrar giriş yapın.', 401);
    if ($role === 'admin' && $u['role'] !== 'admin') dda_fail('Bu işlem için yönetici yetkisi gerekir.', 403);
    $tok = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';
    if (!hash_equals($_SESSION['csrf'], $tok)) dda_fail('Güvenlik doğrulaması başarısız. Sayfayı yenileyin.', 403);
    return $u;
}
function dda_public_user($u) {
    return ['id' => $u['id'], 'username' => $u['username'], 'name' => $u['name'], 'email' => $u['email'], 'role' => $u['role'], 'created' => $u['created'] ?? null, 'lastLogin' => $u['lastLogin'] ?? null, 'disabled' => !empty($u['disabled'])];
}

/* ---------- Giriş denemesi sınırlama ---------- */
function dda_client_ip() { return $_SERVER['REMOTE_ADDR'] ?? '0.0.0.0'; }
function dda_rate_limited($bucket, $max, $window) {
    $all = dda_read('ratelimit.json');
    $key = $bucket . ':' . hash('sha256', dda_client_ip());
    $now = time();
    $hits = array_values(array_filter($all[$key] ?? [], function ($t) use ($now, $window) { return $t > $now - $window; }));
    foreach ($all as $k => $v) if (!array_filter($v, function ($t) use ($now) { return $t > $now - 86400; })) unset($all[$k]);
    if (count($hits) >= $max) { dda_write('ratelimit.json', $all); return true; }
    $hits[] = $now; $all[$key] = $hits;
    dda_write('ratelimit.json', $all);
    return false;
}
function dda_rate_clear($bucket) {
    $all = dda_read('ratelimit.json');
    unset($all[$bucket . ':' . hash('sha256', dda_client_ip())]);
    dda_write('ratelimit.json', $all);
}

/* ---------- Etkinlik günlüğü ---------- */
function dda_log($user, $action, $detail = '') {
    $log = dda_read('activity.json');
    array_unshift($log, ['t' => time(), 'user' => $user ? $user['name'] : 'Sistem', 'action' => $action, 'detail' => $detail]);
    dda_write('activity.json', array_slice($log, 0, 200));
}

/* ---------- Güvenli yol ---------- */
// Yalnızca site içindeki .html dosyaları; yönetim ve api klasörleri hariç.
function dda_site_path($rel, $ext = 'html') {
    $rel = str_replace('\\', '/', (string)$rel);
    $rel = ltrim($rel, '/');
    if ($rel === '' || strpos($rel, "\0") !== false || preg_match('#(^|/)\.\.?(/|$)#', $rel)) dda_fail('Geçersiz dosya yolu.');
    if (!preg_match('#^[a-z0-9][a-z0-9/_\-.]*$#i', $rel)) dda_fail('Geçersiz dosya yolu.');
    if (preg_match('#^(yonetim|api|uploads)/#i', $rel)) dda_fail('Bu klasör düzenlenemez.');
    if (strtolower(pathinfo($rel, PATHINFO_EXTENSION)) !== $ext) dda_fail('Bu dosya türü düzenlenemez.');
    return SITE_ROOT . '/' . $rel;
}

/* Revizyonlu yazma: önceki sürüm saklanır (her dosya için son 15). */
function dda_write_page($rel, $html, $user) {
    $abs = dda_site_path($rel);
    if (file_exists($abs)) {
        $rdir = dda_private_dir() . '/revisions/' . str_replace('/', '__', $rel);
        if (!is_dir($rdir)) @mkdir($rdir, 0750, true);
        copy($abs, $rdir . '/' . date('Ymd-His') . '-' . bin2hex(random_bytes(2)) . '.html');
        $revs = glob($rdir . '/*.html'); sort($revs);
        while (count($revs) > 15) @unlink(array_shift($revs));
    } else {
        if (!is_dir(dirname($abs))) mkdir(dirname($abs), 0755, true);
    }
    file_put_contents($abs, $html, LOCK_EX);
}

/* Sitedeki tüm HTML dosyaları (yönetim/api hariç) */
function dda_all_pages() {
    $out = [];
    $it = new RecursiveIteratorIterator(new RecursiveDirectoryIterator(SITE_ROOT, FilesystemIterator::SKIP_DOTS));
    foreach ($it as $f) {
        if (strtolower($f->getExtension()) !== 'html') continue;
        $rel = str_replace('\\', '/', substr($f->getPathname(), strlen(SITE_ROOT) + 1));
        if (preg_match('#^(yonetim|api|uploads|itteam4u|scvmm-video)/#i', $rel)) continue;
        $out[] = $rel;
    }
    sort($out);
    return $out;
}

function dda_slug($s) {
    $map = ['ç' => 'c', 'Ç' => 'c', 'ğ' => 'g', 'Ğ' => 'g', 'ı' => 'i', 'İ' => 'i', 'ö' => 'o', 'Ö' => 'o', 'ş' => 's', 'Ş' => 's', 'ü' => 'u', 'Ü' => 'u', 'â' => 'a', 'î' => 'i', 'û' => 'u'];
    $s = strtr($s, $map);
    $s = strtolower($s);
    $s = preg_replace('/[^a-z0-9]+/', '-', $s);
    return trim($s, '-') ?: 'yazi';
}

function dda_send_mail($to, $subject, $body, $replyTo = '') {
    if (!$to || !function_exists('mail')) return false;
    $host = preg_replace('/[^a-z0-9.\-]/i', '', $_SERVER['HTTP_HOST'] ?? 'localhost');
    $headers = "MIME-Version: 1.0\r\nContent-Type: text/plain; charset=UTF-8\r\nFrom: DikkatDA Web <no-reply@" . preg_replace('/^www\./', '', $host) . ">\r\n";
    if ($replyTo && filter_var($replyTo, FILTER_VALIDATE_EMAIL)) $headers .= "Reply-To: $replyTo\r\n";
    return @mail($to, '=?UTF-8?B?' . base64_encode($subject) . '?=', $body, $headers);
}
