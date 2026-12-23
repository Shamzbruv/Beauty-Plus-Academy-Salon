<?php
declare(strict_types=1);
// Files that exist are served directly; everything else arrives here.
$path = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
$query = ($_SERVER['QUERY_STRING'] ?? '') !== '' ? '?' . $_SERVER['QUERY_STRING'] : '';
header('X-Content-Type-Options: nosniff');
header('Cache-Control: no-cache, max-age=0, must-revalidate');
// One address for the whole site, so search engines do not see two copies.
if (strtolower($_SERVER['HTTP_HOST'] ?? '') === 'www.beautyplusacademyandsalon.com') {
    header('Location: https://beautyplusacademyandsalon.com/' . ltrim($path, '/') . $query, true, 301);
    return;
}
if ($path === '/admin' || $path === '/admin/') {
    require __DIR__ . '/admin/index.html';
    return;
}
if ($path === '/' || $path === '/index.php') {
    require __DIR__ . '/index.html';
    return;
}
// Short addresses such as /salon.
if (preg_match('#^/(salon|book|enroll|register|shop|events)/?$#', $path, $match)) {
    header('Location: /' . $match[1] . '.html' . $query, true, 301);
    return;
}
http_response_code(404);
require __DIR__ . '/404.html';
