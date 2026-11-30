<?php
// DikkatDA yönetim paneli – veritabanı bağlantısı (örnek dosya)
//
// Sunucuda bu dosyanın adı db-config.php olmalı ve şu klasörde durmalı:
//   /home/<cpanel-kullanıcısı>/dikkatda-cms-data/db-config.php
// (public_html'in DIŞINDA; internetten erişilemez.)
//
// 'pass' boş bırakılırsa veritabanı kullanılmaz, kullanıcılar dosyada tutulur.
// Şifre girildikten sonraki ilk istekte tablolar kurulur ve mevcut kullanıcılar taşınır.
if (!defined('DDA_CMS')) { http_response_code(403); exit; }
return [
    'host'   => 'localhost',
    'port'   => 3306,
    'name'   => 'dikkatda_cms',
    'user'   => 'dikkatda_ajans',
    'pass'   => '',          // cPanel'de bu kullanıcı için belirlediğiniz şifre
    'prefix' => 'dda_',
];
