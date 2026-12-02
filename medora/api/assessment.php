<?php
/**
 * MEDORA – ücretsiz değerlendirme formu alıcısı.
 *
 * - Başvuru JSON olarak, fotoğraflar ayrı dosya olarak web kökünün DIŞINDA saklanır.
 * - Sağlık verisi (özel nitelikli veri) e-postaya YAZILMAZ; e-postada yalnızca başvuru no ve tedavi türü olur.
 * - Açık rıza kaydı (zaman, IP, tarayıcı) başvuruyla birlikte tutulur (KVKK md. 6 / GDPR md. 9).
 */
declare(strict_types=1);

// Ayarlar: canlıda public_html'in bir üstündeki klasör kullanılır (ör. /home/kullanici/medora-private)
const MEDORA_PRIVATE_DIR = __DIR__ . '/../../medora-private';
const MEDORA_NOTIFY_TO   = 'koordinasyon@example.com';
const MEDORA_MAIL_FROM   = 'no-reply@example.com';
const MAX_FILES = 3;
const MAX_BYTES = 8 * 1024 * 1024;

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');

function out(array $data, int $code = 200): void { http_response_code($code); echo json_encode($data, JSON_UNESCAPED_UNICODE); exit; }
function bad(string $msg, int $code = 400): void { out(['ok' => false, 'error' => $msg], $code); }
function clean($v, int $max = 500): string {
    if (is_array($v)) $v = implode(', ', array_map('strval', $v));
    return mb_substr(trim(strip_tags((string)$v)), 0, $max);
}
function pick($v, array $allowed, string $default = ''): string { return in_array($v, $allowed, true) ? $v : $default; }
function pick_many($v, array $allowed): array { return is_array($v) ? array_values(array_intersect($allowed, array_map('strval', $v))) : []; }

if ($_SERVER['REQUEST_METHOD'] !== 'POST') bad('POST only.', 405);

// Yalnızca aynı siteden gelen istekler
$origin = $_SERVER['HTTP_ORIGIN'] ?? '';
$host = preg_replace('/:\d+$/', '', $_SERVER['HTTP_HOST'] ?? '');
if ($origin !== '' && parse_url($origin, PHP_URL_HOST) !== $host) bad('Invalid request.', 403);

// Klasörler
$dirs = ['', '/leads', '/photos', '/ratelimit'];
foreach ($dirs as $d) {
    $p = MEDORA_PRIVATE_DIR . $d;
    if (!is_dir($p) && !mkdir($p, 0750, true)) bad('Server storage error.', 500);
}
if (!file_exists(MEDORA_PRIVATE_DIR . '/.htaccess')) file_put_contents(MEDORA_PRIVATE_DIR . '/.htaccess', "Require all denied\n");

// Spam: gizli alan, minimum süre, IP başına saatte 5 başvuru
if (!empty($_POST['website'])) out(['ok' => true]);
if ((int)($_POST['_t'] ?? 0) < 4000) bad('The form was sent too quickly. Please try again.');
$ip = $_SERVER['REMOTE_ADDR'] ?? '0.0.0.0';
$rl = MEDORA_PRIVATE_DIR . '/ratelimit/' . hash('sha256', $ip) . '.json';
$hits = array_filter(json_decode(@file_get_contents($rl) ?: '[]', true) ?: [], fn($t) => $t > time() - 3600);
if (count($hits) >= 5) bad('Too many submissions. Please try again later or contact us on WhatsApp.', 429);
$hits[] = time();
file_put_contents($rl, json_encode(array_values($hits)), LOCK_EX);

// Doğrulama
$treatments = ['hair', 'dental', 'aesthetic', 'bariatric', 'eye', 'ivf', 'other'];
$treatment = pick($_POST['treatment'] ?? '', $treatments);
$name = clean($_POST['name'] ?? '', 120);
$email = clean($_POST['email'] ?? '', 200);
if ($treatment === '') bad('Please select a treatment.');
if ($name === '' || !filter_var($email, FILTER_VALIDATE_EMAIL)) bad('Please enter your name and a valid e-mail address.');
if (empty($_POST['consent_health']) || empty($_POST['consent_privacy'])) bad('Consent is required.');

$id = date('Ymd-His') . '-' . bin2hex(random_bytes(4));

// Fotoğraflar: tür içerikten kontrol edilir, dosya adı yeniden üretilir
$photos = [];
if (!empty($_FILES['photos']['name']) && is_array($_FILES['photos']['name'])) {
    $f = $_FILES['photos'];
    $count = 0;
    foreach ($f['name'] as $i => $orig) {
        if ($f['error'][$i] === UPLOAD_ERR_NO_FILE) continue;
        if (++$count > MAX_FILES) bad('Maximum ' . MAX_FILES . ' photos.');
        if ($f['error'][$i] !== UPLOAD_ERR_OK || $f['size'][$i] > MAX_BYTES) bad('Each photo must be under 8 MB.');
        $mime = (new finfo(FILEINFO_MIME_TYPE))->file($f['tmp_name'][$i]);
        $ext = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp'][$mime] ?? null;
        if (!$ext || @getimagesize($f['tmp_name'][$i]) === false) bad('Only JPG, PNG or WEBP images are allowed.');
        $file = $id . '-' . $count . '.' . $ext;
        if (!move_uploaded_file($f['tmp_name'][$i], MEDORA_PRIVATE_DIR . '/photos/' . $file)) bad('Upload failed.', 500);
        @chmod(MEDORA_PRIVATE_DIR . '/photos/' . $file, 0640);
        $photos[] = $file;
    }
}

$lead = [
    'id' => $id,
    'created' => date('c'),
    'status' => 'new',               // new → quoted → deposit → arrived → treated → follow_up
    'lang' => pick($_POST['lang'] ?? '', ['en', 'de', 'ar', 'ru', 'fr'], 'en'),
    'currency' => pick($_POST['currency'] ?? '', ['EUR', 'USD', 'GBP'], 'EUR'),
    'treatment' => $treatment,
    'health' => [
        'history' => clean($_POST['history'] ?? '', 2000),
        'age' => max(0, min(120, (int)($_POST['age'] ?? 0))) ?: null,
        'smoker' => pick($_POST['smoker'] ?? '', ['yes', 'no']),
        'conditions' => pick_many($_POST['conditions'] ?? [], ['diabetes', 'hypertension', 'heart', 'bloodthinner', 'allergy', 'none']),
        'medications' => clean($_POST['medications'] ?? '', 500),
        'photos' => $photos,
    ],
    'travel' => [
        'country' => clean($_POST['country'] ?? '', 80),
        'month' => preg_match('/^\d{4}-\d{2}$/', $_POST['travel_month'] ?? '') ? $_POST['travel_month'] : '',
        'package' => pick($_POST['package'] ?? '', ['standard', 'premium', 'vip'], 'standard'),
        'companions' => max(0, min(2, (int)($_POST['companions'] ?? 0))),
        'services' => pick_many($_POST['services'] ?? [], ['visa', 'interpreter', 'sim', 'tour', 'halal', 'flight']),
    ],
    'contact' => [
        'name' => $name,
        'email' => $email,
        'phone' => clean($_POST['phone'] ?? '', 40),
        'via' => pick($_POST['contact_via'] ?? '', ['whatsapp', 'email', 'phone'], 'email'),
    ],
    'consent' => [
        'health_data' => true,
        'privacy_policy' => true,
        'at' => date('c'),
        'ip' => $ip,
        'user_agent' => clean($_SERVER['HTTP_USER_AGENT'] ?? '', 300),
        'page' => clean($_POST['_page'] ?? '', 200),
    ],
];

$path = MEDORA_PRIVATE_DIR . '/leads/' . $id . '.json';
if (file_put_contents($path, json_encode($lead, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE), LOCK_EX) === false) bad('Server storage error.', 500);
@chmod($path, 0640);

// Bildirim: sağlık bilgisi içermez
$body = "New free assessment request\n\n"
      . "Lead ID: $id\n"
      . "Treatment: $treatment\n"
      . "Package: {$lead['travel']['package']}\n"
      . "Language: {$lead['lang']}\n"
      . "Preferred contact: {$lead['contact']['via']}\n\n"
      . "Open the admin panel to see the full request and photos.";
$headers = 'From: ' . MEDORA_MAIL_FROM . "\r\nContent-Type: text/plain; charset=UTF-8";
@mail(MEDORA_NOTIFY_TO, '=?UTF-8?B?' . base64_encode("MEDORA lead $id – $treatment") . '?=', $body, $headers);

out(['ok' => true, 'id' => $id]);
