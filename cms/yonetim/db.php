<?php
/**
 * DikkatDA Yönetim Paneli – MySQL kullanıcı deposu
 *
 * Bağlantı bilgileri panelden değil, sunucudaki şu dosyadan okunur (wp-config.php gibi):
 *   <hesap klasörü>/dikkatda-cms-data/db-config.php   (web kökünün dışında, internetten erişilemez)
 * Dosya yoksa ya da şifre boşsa kullanıcılar users.json dosyasında tutulur.
 * İlk başarılı bağlantıda tablolar kurulur ve mevcut kullanıcılar otomatik taşınır.
 */
if (!defined('DDA_CMS')) { http_response_code(403); exit; }

function dda_db_config_file() { return dda_private_dir() . '/db-config.php'; }

function dda_db_config() {
    static $cfg = false;
    if ($cfg !== false) return $cfg;
    $f = dda_db_config_file();
    $c = file_exists($f) ? (include $f) : null;
    $ok = is_array($c) && !empty($c['name']) && !empty($c['user']) && isset($c['pass']) && $c['pass'] !== '';
    return $cfg = $ok ? $c : null;
}

/* Kurulum ve ilk taşıma (bir kez) */
function dda_db_prepare(PDO $pdo) {
    $p = dda_db_prefix();
    $flag = dda_private_dir() . '/.db-ready-' . $p;
    if (file_exists($flag)) return;
    dda_db_install($pdo, $p);
    $count = (int)$pdo->query("SELECT COUNT(*) FROM `{$p}users`")->fetchColumn();
    $json = dda_private_dir() . '/users.json';
    $moved = 0;
    if ($count === 0 && file_exists($json)) {
        $users = json_decode(file_get_contents($json), true) ?: [];
        $st = $pdo->prepare("INSERT INTO `{$p}users` (id, username, name, email, role, hash, created, last_login, disabled) VALUES (?,?,?,?,?,?,?,?,?)");
        foreach ($users as $u) { $st->execute([$u['id'], $u['username'], $u['name'], $u['email'], $u['role'], $u['hash'], (int)($u['created'] ?? time()), isset($u['lastLogin']) ? (int)$u['lastLogin'] : null, empty($u['disabled']) ? 0 : 1]); $moved++; }
        if ($moved) rename($json, $json . '.tasindi-' . date('Ymd-His'));
    }
    file_put_contents($flag, date('c') . " kuruldu, $moved kullanıcı taşındı\n");
    if ($moved) dda_log(null, 'Kullanıcılar veritabanına taşındı', "$moved kullanıcı");
}

function dda_db_connect(array $c) {
    $dsn = 'mysql:host=' . $c['host'] . ';port=' . (int)($c['port'] ?: 3306) . ';dbname=' . $c['name'] . ';charset=utf8mb4';
    return new PDO($dsn, $c['user'], $c['pass'], [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
        PDO::ATTR_TIMEOUT => 5,
    ]);
}

function dda_db() {
    static $pdo = null;
    if ($pdo) return $pdo;
    $c = dda_db_config();
    if (!$c) return null;
    try { $pdo = dda_db_connect($c); dda_db_prepare($pdo); return $pdo; }
    catch (Throwable $e) { $pdo = null; error_log('DikkatDA DB: ' . $e->getMessage()); dda_fail('Veritabanına bağlanılamadı. Sunucudaki db-config.php dosyasındaki bilgileri kontrol edin.', 503); }
}

function dda_db_prefix() { $c = dda_db_config(); return preg_replace('/[^a-z0-9_]/i', '', $c['prefix'] ?? 'dda_'); }

function dda_db_install(PDO $pdo, $prefix) {
    $pdo->exec("CREATE TABLE IF NOT EXISTS `{$prefix}users` (
        `id` VARCHAR(32) NOT NULL PRIMARY KEY,
        `username` VARCHAR(40) NOT NULL,
        `name` VARCHAR(80) NOT NULL DEFAULT '',
        `email` VARCHAR(200) NOT NULL,
        `role` ENUM('admin','editor') NOT NULL DEFAULT 'editor',
        `hash` VARCHAR(255) NOT NULL,
        `created` INT UNSIGNED NOT NULL DEFAULT 0,
        `last_login` INT UNSIGNED NULL,
        `disabled` TINYINT(1) NOT NULL DEFAULT 0,
        UNIQUE KEY `uniq_username` (`username`),
        UNIQUE KEY `uniq_email` (`email`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    $pdo->exec("CREATE TABLE IF NOT EXISTS `{$prefix}user_log` (
        `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
        `user_id` VARCHAR(32) NULL,
        `event` VARCHAR(40) NOT NULL,
        `ip_hash` CHAR(64) NULL,
        `created` INT UNSIGNED NOT NULL,
        KEY `idx_user` (`user_id`),
        KEY `idx_created` (`created`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
}

/* ---------- Kullanıcı deposu (JSON ya da MySQL) ---------- */
function dda_users() {
    $pdo = dda_db();
    if (!$pdo) return dda_read('users.json');
    $p = dda_db_prefix();
    $rows = $pdo->query("SELECT * FROM `{$p}users` ORDER BY created")->fetchAll();
    return array_map(function ($r) {
        $u = ['id' => $r['id'], 'username' => $r['username'], 'name' => $r['name'], 'email' => $r['email'], 'role' => $r['role'], 'hash' => $r['hash'], 'created' => (int)$r['created']];
        if ($r['last_login'] !== null) $u['lastLogin'] = (int)$r['last_login'];
        if ((int)$r['disabled']) $u['disabled'] = true;
        return $u;
    }, $rows);
}

function dda_users_save(array $users) {
    $pdo = dda_db();
    if (!$pdo) { dda_write('users.json', array_values($users)); return; }
    $p = dda_db_prefix();
    $pdo->beginTransaction();
    try {
        $ids = [];
        $st = $pdo->prepare("INSERT INTO `{$p}users` (id, username, name, email, role, hash, created, last_login, disabled)
            VALUES (:id, :username, :name, :email, :role, :hash, :created, :last_login, :disabled)
            ON DUPLICATE KEY UPDATE username = VALUES(username), name = VALUES(name), email = VALUES(email), role = VALUES(role),
                hash = VALUES(hash), last_login = VALUES(last_login), disabled = VALUES(disabled)");
        foreach ($users as $u) {
            $ids[] = $u['id'];
            $st->execute([':id' => $u['id'], ':username' => $u['username'], ':name' => $u['name'], ':email' => $u['email'], ':role' => $u['role'], ':hash' => $u['hash'],
                ':created' => (int)($u['created'] ?? time()), ':last_login' => isset($u['lastLogin']) ? (int)$u['lastLogin'] : null, ':disabled' => empty($u['disabled']) ? 0 : 1]);
        }
        if ($ids) {
            $in = implode(',', array_fill(0, count($ids), '?'));
            $pdo->prepare("DELETE FROM `{$p}users` WHERE id NOT IN ($in)")->execute($ids);
        } else {
            $pdo->exec("DELETE FROM `{$p}users`");
        }
        $pdo->commit();
    } catch (Throwable $e) {
        $pdo->rollBack();
        if ($e instanceof PDOException && $e->getCode() === '23000') dda_fail('Bu kullanıcı adı ya da e-posta kullanılıyor.');
        throw $e;
    }
}

/* Giriş/çıkış olaylarını veritabanına yazar (veritabanı yoksa bir şey yapmaz) */
function dda_user_event($userId, $event) {
    $pdo = dda_db();
    if (!$pdo) return;
    $p = dda_db_prefix();
    try {
        $pdo->prepare("INSERT INTO `{$p}user_log` (user_id, event, ip_hash, created) VALUES (?, ?, ?, ?)")
            ->execute([$userId, $event, hash('sha256', dda_client_ip()), time()]);
        if (random_int(1, 50) === 1) $pdo->prepare("DELETE FROM `{$p}user_log` WHERE created < ?")->execute([time() - 180 * 86400]);
    } catch (Throwable $e) { error_log('DikkatDA DB log: ' . $e->getMessage()); }
}

function dda_user_events($userId = null, $limit = 50) {
    $pdo = dda_db();
    if (!$pdo) return [];
    $p = dda_db_prefix();
    $sql = "SELECT l.event, l.created, l.user_id, u.username FROM `{$p}user_log` l LEFT JOIN `{$p}users` u ON u.id = l.user_id";
    if ($userId) { $st = $pdo->prepare("$sql WHERE l.user_id = ? ORDER BY l.id DESC LIMIT " . (int)$limit); $st->execute([$userId]); }
    else $st = $pdo->query("$sql ORDER BY l.id DESC LIMIT " . (int)$limit);
    return $st->fetchAll();
}
