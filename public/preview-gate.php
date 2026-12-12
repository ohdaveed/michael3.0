<?php
// Serves one private preview page to a signed-in session. public/.htaccess
// rewrites /preview-*.html and /advance-health-care-directive.html here as
// ?page=<file>; the file itself lives in dist/_preview/, which denies all
// direct web access. Not signed in: redirect to the sign-in form at
// /preview/, which comes back here afterwards.

declare(strict_types=1);

require __DIR__ . '/_preview/lib.php';

preview_private_headers();

$page = (string) ($_GET['page'] ?? '');
if (!preview_valid_page($page)) {
    http_response_code(404);
    header('Content-Type: text/html; charset=utf-8');
    $notFound = __DIR__ . '/404.html';
    if (is_file($notFound)) {
        readfile($notFound);
    }
    exit;
}

if (!preview_is_https() || !preview_signed_in()) {
    header('Location: /preview/?next=' . rawurlencode('/' . $page), true, 302);
    exit;
}

header('Content-Type: text/html; charset=utf-8');
readfile(preview_dir() . '/' . $page);
