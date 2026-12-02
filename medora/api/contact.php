<?php
/**
 * MEDORA – iletişim formu alıcısı (sağlık verisi almaz; sağlık soruları değerlendirme formundan gelir).
 * Mesajlar web kökü dışındaki medora-private/messages klasörüne kaydedilir.
 */
declare(strict_types=1);

const MEDORA_PRIVATE_DIR = __DIR__ . '/../../medora-private';
const MEDORA_NOTIFY_TO   = 'info@example.com';
const MEDORA_MAIL_FROM   = 'no-reply@example.com';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');

function out(array $d, int $c = 200): void { http_response_code($c); echo json_encode($d, JSON_UNESCAPED_UNICODE); exit; }
function bad(string $m, int $c = 400): void { out(['ok' => false, 'error' => $m], $c); }
function clean($v, int $max): string { return mb_substr(trim(strip_tags(is_array($v) ? '' : (string)$v)), 0, $max); }

if ($_SERVER['REQUEST_METHOD'] !== 'POST') bad('POST only.', 405);
$origin = $_SERVER['HTTP_ORIGIN'] ?? '';
$host = preg_replace('/:\d+$/', '', $_SERVER['HTTP_HOST'] ?? '');
if ($origin !== '' && parse_url($origin, PHP_URL_HOST) !== $host) bad('Invalid request.', 403);

foreach (['', '/messages', '/ratelimit'] as $d) {
    $p = MEDORA_PRIVATE_DIR . $d;
    if (!is_dir($p) && !mkdir($p, 0750, true)) bad('Server storage error.', 500);
}
if (!file_exists(MEDORA_PRIVATE_DIR . '/.htaccess')) file_put_contents(MEDORA_PRIVATE_DIR . '/.htaccess', "Require all denied\n");

// Spam: gizli alan, minimum süre, IP başına saatte 10 mesaj
if (!empty($_POST['website'])) out(['ok' => true]);
if ((int)($_POST['_t'] ?? 0) < 3000) bad('The form was sent too quickly. Please try again.');
$ip = $_SERVER['REMOTE_ADDR'] ?? '0.0.0.0';
$rl = MEDORA_PRIVATE_DIR . '/ratelimit/c-' . hash('sha256', $ip) . '.json';
$hits = array_filter(json_decode(@file_get_contents($rl) ?: '[]', true) ?: [], fn($t) => $t > time() - 3600);
if (count($hits) >= 10) bad('Too many messages. Please try again later.', 429);
$hits[] = time();
file_put_contents($rl, json_encode(array_values($hits)), LOCK_EX);

$name = clean($_POST['name'] ?? '', 120);
$email = clean($_POST['email'] ?? '', 200);
$message = clean($_POST['message'] ?? '', 5000);
if ($name === '' || !filter_var($email, FILTER_VALIDATE_EMAIL) || $message === '') bad('Please fill in your name, a valid e-mail and your message.');
if (empty($_POST['consent_privacy'])) bad('Please confirm the Privacy Policy.');
$topics = ['general', 'booking', 'partnership', 'press'];
$topic = in_array($_POST['topic'] ?? '', $topics, true) ? $_POST['topic'] : 'general';

$id = date('Ymd-His') . '-' . bin2hex(random_bytes(3));
$msg = ['id' => $id, 'created' => date('c'), 'read' => false, 'topic' => $topic, 'name' => $name, 'email' => $email,
        'phone' => clean($_POST['phone'] ?? '', 40), 'message' => $message, 'consent_at' => date('c'), 'ip' => $ip];
$path = MEDORA_PRIVATE_DIR . '/messages/' . $id . '.json';
if (file_put_contents($path, json_encode($msg, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE), LOCK_EX) === false) bad('Server storage error.', 500);
@chmod($path, 0640);

$safeName = str_replace(["\r", "\n"], ' ', $name);
$headers = 'From: ' . MEDORA_MAIL_FROM . "\r\nReply-To: $email\r\nContent-Type: text/plain; charset=UTF-8";
@mail(MEDORA_NOTIFY_TO, '=?UTF-8?B?' . base64_encode("MEDORA contact ($topic) – $safeName") . '?=',
      "From: $safeName <$email>\nPhone: {$msg['phone']}\nTopic: $topic\n\n$message", $headers);

out(['ok' => true]);
