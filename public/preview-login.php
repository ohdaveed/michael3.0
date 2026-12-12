<?php
// Sign-in form for the private page previews, and the list of preview pages
// once signed in. Served at /preview/ (see public/.htaccess). Shared code is
// in public/preview-lib.php, which the build copies to dist/_preview/lib.php.

declare(strict_types=1);

require __DIR__ . '/_preview/lib.php';

preview_private_headers();

if (!preview_is_https()) {
    http_response_code(403);
    preview_render('Use https', '<h1>Use https</h1><p>Open this page at https://www.lehr-law.com/preview/.</p>');
    exit;
}

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$next = preview_valid_next((string) ($_POST['next'] ?? $_GET['next'] ?? ''));

function preview_show_form(?string $next, string $error = '', string $user = ''): void
{
    $nextField = $next !== null
        ? '<input type="hidden" name="next" value="' . preview_h($next) . '">'
        : '';
    $errorBox = $error !== '' ? '<p class="error" role="alert">' . preview_h($error) . '</p>' : '';
    $csrf = preview_h(preview_csrf_token());
    $userValue = preview_h($user);
    preview_render('Sign in', <<<HTML
<h1>Page previews</h1>
<p class="muted">Draft pages for Michael Lehr to review before they go on lehr-law.com. They are private and not listed on the site.</p>
<form class="card" method="post" action="/preview/">
  {$errorBox}
  <input type="hidden" name="action" value="login">
  <input type="hidden" name="csrf" value="{$csrf}">
  {$nextField}
  <label for="user">Username</label>
  <input id="user" name="user" type="text" autocomplete="username" autocapitalize="none" spellcheck="false" required value="{$userValue}">
  <label for="password">Password</label>
  <input id="password" name="password" type="password" autocomplete="current-password" required>
  <button type="submit">Sign in</button>
</form>
HTML);
}

function preview_show_index(): void
{
    $items = '';
    foreach (preview_pages() as $p) {
        $note = $p['note'] !== '' ? '<br><span class="muted">' . preview_h($p['note']) . '</span>' : '';
        $items .= '<li><a href="/' . preview_h($p['file']) . '">' . preview_h($p['title']) . '</a>' . $note . "</li>\n";
    }
    if ($items === '') {
        $items = '<li>No preview pages right now.</li>';
    }
    $csrf = preview_h(preview_csrf_token());
    preview_render('Preview pages', <<<HTML
<h1>Preview pages</h1>
<p class="muted">Every page waiting for review. Each one opens as it would look on the site, with a note at the top saying what to check.</p>
<div class="card"><ul class="pages">
{$items}</ul></div>
<form class="signout" method="post" action="/preview/">
  <input type="hidden" name="action" value="logout">
  <input type="hidden" name="csrf" value="{$csrf}">
  <button type="submit">Sign out</button>
</form>
HTML);
}

if ($method === 'POST') {
    preview_start_session();
    $action = (string) ($_POST['action'] ?? '');
    if (!preview_csrf_ok((string) ($_POST['csrf'] ?? ''))) {
        http_response_code(400);
        preview_show_form($next, 'The form expired. Please sign in again.');
        exit;
    }
    if ($action === 'logout') {
        $_SESSION = [];
        session_destroy();
        setcookie(session_name(), '', ['expires' => time() - 3600, 'path' => '/', 'secure' => true, 'httponly' => true, 'samesite' => 'Lax']);
        header('Location: /preview/', true, 303);
        exit;
    }
    if ($action === 'login') {
        $user = trim((string) ($_POST['user'] ?? ''));
        $password = (string) ($_POST['password'] ?? '');
        if (preview_too_many_failures()) {
            http_response_code(429);
            preview_show_form($next, 'Too many attempts. Wait 15 minutes, then try again.', $user);
            exit;
        }
        if ($user !== '' && preview_check_password($user, $password)) {
            session_regenerate_id(true);
            $_SESSION = [
                'preview_user' => $user,
                'preview_seen' => time(),
                'preview_csrf' => bin2hex(random_bytes(32)),
            ];
            preview_clear_failures();
            header('Location: ' . ($next ?? '/preview/'), true, 303);
            exit;
        }
        preview_record_failure();
        usleep(500000);
        http_response_code(401);
        preview_show_form($next, 'That username and password did not match. Check them in 1Password and try again.', $user);
        exit;
    }
    http_response_code(400);
    preview_show_form($next);
    exit;
}

if (preview_signed_in()) {
    if ($next !== null) {
        header('Location: ' . $next, true, 303);
        exit;
    }
    preview_show_index();
    exit;
}

preview_show_form($next);
