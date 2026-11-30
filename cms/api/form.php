<?php
/**
 * DikkatDA – site formlarını alır (iletişim, teklif, başvuru, araç talepleri).
 * Mesajlar yönetim panelindeki "Mesajlar" bölümüne kaydedilir ve e-posta ile bildirilir.
 */
define('DDA_CMS', 1);
require dirname(__DIR__) . '/yonetim/lib.php';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
if ($_SERVER['REQUEST_METHOD'] !== 'POST') dda_fail('Yalnızca POST.', 405);

// Aynı siteden gelmeyen istekleri reddet
$origin = $_SERVER['HTTP_ORIGIN'] ?? '';
$host = $_SERVER['HTTP_HOST'] ?? '';
if ($origin && parse_url($origin, PHP_URL_HOST) !== preg_replace('/:\d+$/', '', $host)) dda_fail('Geçersiz istek.', 403);

// Spam önlemleri: gizli alan, en az 3 saniye, IP başına saatte 10 gönderim
if (!empty($_POST['website'])) dda_json(['ok' => true]);
if (isset($_POST['_t']) && (int)$_POST['_t'] < 3000) dda_fail('Form çok hızlı gönderildi. Lütfen tekrar deneyin.');
if (dda_rate_limited('form', 10, 3600)) dda_fail('Çok fazla gönderim yaptınız. Lütfen daha sonra tekrar deneyin.', 429);

$clean = function ($v, $max = 2000) { return mb_substr(trim(strip_tags(is_array($v) ? implode(', ', $v) : (string)$v)), 0, $max); };
$name = $clean($_POST['ad'] ?? '', 120);
$email = $clean($_POST['eposta'] ?? '', 200);
if ($name === '' || !filter_var($email, FILTER_VALIDATE_EMAIL)) dda_fail('Lütfen adınızı ve geçerli bir e-posta adresi girin.');
if (empty($_POST['kvkk'])) dda_fail('KVKK onayı gerekli.');

$known = ['ad', 'eposta', 'telefon', 'firma', 'mesaj', 'konu', 'kvkk', 'website', '_t', '_page'];
$extra = [];
foreach ($_POST as $k => $v) {
    if (in_array($k, $known, true) || !preg_match('/^[a-z0-9_\-]{1,40}$/i', $k)) continue;
    $extra[$k] = $clean($v, 500);
}

$id = date('Ymd-His') . '-' . bin2hex(random_bytes(3));
$msg = [
    'id' => $id, 't' => time(), 'read' => false,
    'subject' => $clean($_POST['konu'] ?? 'İletişim formu', 200),
    'name' => $name, 'email' => $email,
    'phone' => $clean($_POST['telefon'] ?? '', 40), 'company' => $clean($_POST['firma'] ?? '', 200),
    'message' => $clean($_POST['mesaj'] ?? '', 5000),
    'extra' => $extra,
    'page' => $clean($_POST['_page'] ?? '', 300),
];

// Ek dosya (kariyer başvurusu: PDF/DOC, en fazla 5 MB)
if (!empty($_FILES['cv']) && $_FILES['cv']['error'] === UPLOAD_ERR_OK && $_FILES['cv']['size'] > 0) {
    if ($_FILES['cv']['size'] > 5 * 1024 * 1024) dda_fail('Dosya en fazla 5 MB olabilir.');
    $mime = (new finfo(FILEINFO_MIME_TYPE))->file($_FILES['cv']['tmp_name']);
    $ext = ['application/pdf' => 'pdf', 'application/msword' => 'doc', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' => 'docx'][$mime] ?? null;
    if (!$ext) dda_fail('Yalnızca PDF, DOC veya DOCX dosyası yükleyebilirsiniz.');
    $file = $id . '.' . $ext;
    move_uploaded_file($_FILES['cv']['tmp_name'], dda_private_dir() . '/attachments/' . $file);
    $msg['attachment'] = ['file' => $file, 'name' => $clean($_FILES['cv']['name'], 150)];
}

file_put_contents(dda_private_dir() . '/messages/' . $id . '.json', json_encode($msg, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE), LOCK_EX);

// E-posta bildirimi
$settings = dda_read('settings.json');
$to = $settings['notifyEmail'] ?? 'info@dikkatda.com';
$lines = ["Yeni form mesajı: {$msg['subject']}", '', "Ad Soyad: $name", "E-posta: $email"];
if ($msg['phone']) $lines[] = "Telefon: {$msg['phone']}";
if ($msg['company']) $lines[] = "Firma: {$msg['company']}";
foreach ($extra as $k => $v) if ($v !== '') $lines[] = ucfirst($k) . ": $v";
if ($msg['message']) { $lines[] = ''; $lines[] = $msg['message']; }
$lines[] = ''; $lines[] = 'Tüm mesajlar: yönetim paneli > Mesajlar';
dda_send_mail($to, 'Web sitesi: ' . $msg['subject'], implode("\n", $lines), $email);

dda_json(['ok' => true]);
