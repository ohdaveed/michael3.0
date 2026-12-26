<?php
// Shared code for the private preview sign-in (preview-login.php) and the
// gate that serves the private pages (preview-gate.php).
//
// The build moves every private page into dist/_preview/, whose own
// .htaccess denies all web access, and copies this file there as lib.php.
// public/.htaccess rewrites each private page's public URL to
// preview-gate.php, which reads the file from disk only for a signed-in
// session. If PHP or the rewrite stops working, the pages 404 rather than
// being served to everyone.

declare(strict_types=1);

// The bcrypt password file the old Basic Auth login used, outside the
// document root and created by hand (never committed). The login is kept in
// 1Password as "lehr-law.com page preview (Basic Auth)".
const PREVIEW_PASSWORD_FILE = '/home2/jdpgyomy/.htpasswds/ahcd-preview';

// A signed-in session ends after this long without a page view.
const PREVIEW_IDLE_SECONDS = 8 * 3600;

// Failed sign-ins allowed per address in the window, before waiting it out.
const PREVIEW_MAX_FAILURES = 10;
const PREVIEW_FAILURE_WINDOW = 15 * 60;

// The private pages, by file name. Anything else is refused, which also
// keeps page= and next= from naming another path or an outside site.
const PREVIEW_PAGE_RE = '/^(?:preview-[a-z0-9-]+|advance-health-care-directive|preventing-will-trust-contests)\.html$/';

function preview_dir(): string
{
    return __DIR__;
}

function preview_password_file(): string
{
    $override = getenv('PREVIEW_PASSWORD_FILE');
    return is_string($override) && $override !== '' ? $override : PREVIEW_PASSWORD_FILE;
}

function preview_is_https(): bool
{
    return (($_SERVER['HTTPS'] ?? '') !== '' && strtolower((string) $_SERVER['HTTPS']) !== 'off')
        || strtolower((string) ($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '')) === 'https';
}

// Every response from the gate and the form: never cached by a browser or
// by Bluehost's caching proxy, never indexed.
function preview_private_headers(): void
{
    header('Cache-Control: private, no-store, max-age=0');
    header('Pragma: no-cache');
    header('Expires: 0');
    header('Vary: Cookie');
    header('X-Robots-Tag: noindex, nofollow');
    header('Referrer-Policy: same-origin');
}

function preview_start_session(): void
{
    if (session_status() === PHP_SESSION_ACTIVE) {
        return;
    }
    ini_set('session.use_strict_mode', '1');
    ini_set('session.use_only_cookies', '1');
    ini_set('session.cookie_httponly', '1');
    session_name('lehr_preview');
    session_set_cookie_params([
        'lifetime' => 0,
        'path' => '/',
        'secure' => true,
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
    session_cache_limiter('');
    session_start();
}

function preview_signed_in(): bool
{
    preview_start_session();
    $last = $_SESSION['preview_seen'] ?? 0;
    if (empty($_SESSION['preview_user']) || !is_int($last) || time() - $last > PREVIEW_IDLE_SECONDS) {
        return false;
    }
    $_SESSION['preview_seen'] = time();
    return true;
}

function preview_csrf_token(): string
{
    preview_start_session();
    if (empty($_SESSION['preview_csrf']) || !is_string($_SESSION['preview_csrf'])) {
        $_SESSION['preview_csrf'] = bin2hex(random_bytes(32));
    }
    return $_SESSION['preview_csrf'];
}

function preview_csrf_ok(string $sent): bool
{
    $token = $_SESSION['preview_csrf'] ?? '';
    return is_string($token) && $token !== '' && hash_equals($token, $sent);
}

// Checks a user name and password against the bcrypt password file. An
// unknown user name still costs one bcrypt check, so the timing does not
// say which names exist.
function preview_check_password(string $user, string $password): bool
{
    $hash = null;
    $lines = @file(preview_password_file(), FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
    if ($lines !== false) {
        foreach ($lines as $line) {
            $parts = explode(':', $line, 2);
            if (count($parts) === 2 && hash_equals($parts[0], $user)) {
                $hash = $parts[1];
                break;
            }
        }
    }
    // A bcrypt hash of a random string, used only to spend the same time.
    $dummy = '$2y$10$Q1vJ3m2c5G0y8vYwN0n3uO6l0dF1o0t0dO8qv1rP0d5pXnVwJ1x6K';
    $ok = password_verify($password, $hash ?? $dummy);
    return $hash !== null && str_starts_with($hash, '$2') && $ok;
}

// Failed sign-ins per address, kept in a file in the temp directory. If the
// file cannot be written the limit is skipped (the bcrypt cost and the
// delay below still apply); a broken limiter must not lock Michael out.
function preview_failure_file(): string
{
    $addr = (string) ($_SERVER['REMOTE_ADDR'] ?? 'unknown');
    return sys_get_temp_dir() . '/lehr-preview-' . hash('sha256', $addr) . '.json';
}

// Reads the failures still inside the window. With $record, also adds one
// for now, under an exclusive lock held across the read and the write, so
// two sign-ins at the same moment cannot overwrite each other's count.
function preview_failures(bool $record = false): array
{
    $handle = @fopen(preview_failure_file(), 'c+');
    if ($handle === false) {
        return [];
    }
    flock($handle, $record ? LOCK_EX : LOCK_SH);
    $list = json_decode((string) stream_get_contents($handle), true);
    $cutoff = time() - PREVIEW_FAILURE_WINDOW;
    $list = is_array($list)
        ? array_values(array_filter($list, fn ($t) => is_int($t) && $t > $cutoff))
        : [];
    if ($record) {
        $list[] = time();
        ftruncate($handle, 0);
        rewind($handle);
        fwrite($handle, json_encode($list));
        fflush($handle);
    }
    flock($handle, LOCK_UN);
    fclose($handle);
    @chmod(preview_failure_file(), 0600);
    return $list;
}

function preview_too_many_failures(): bool
{
    return count(preview_failures()) >= PREVIEW_MAX_FAILURES;
}

function preview_record_failure(): void
{
    preview_failures(true);
}

function preview_clear_failures(): void
{
    @unlink(preview_failure_file());
}

function preview_valid_page(string $page): bool
{
    return preg_match(PREVIEW_PAGE_RE, $page) === 1 && is_file(preview_dir() . '/' . $page);
}

// "/preview-faq.html" from a next= value, or null for anything else.
function preview_valid_next(string $next): ?string
{
    if (!str_starts_with($next, '/')) {
        return null;
    }
    $page = substr($next, 1);
    return preview_valid_page($page) ? '/' . $page : null;
}

function preview_h(string $s): string
{
    return htmlspecialchars($s, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

// Every private page with its <title> and the note from its preview banner,
// read from the files themselves, so a new preview-*.html is listed without
// any edit here.
function preview_pages(): array
{
    $pages = [];
    foreach (scandir(preview_dir()) ?: [] as $file) {
        if (!preview_valid_page($file)) {
            continue;
        }
        $html = (string) file_get_contents(preview_dir() . '/' . $file);
        $title = preg_match('~<title>(.*?)</title>~is', $html, $m)
            ? html_entity_decode(trim($m[1]), ENT_QUOTES | ENT_HTML5, 'UTF-8')
            : $file;
        $note = '';
        if (preg_match('~class="preview-banner".*?<p>(.*?)</p>~is', $html, $m)) {
            $text = html_entity_decode(strip_tags($m[1]), ENT_QUOTES | ENT_HTML5, 'UTF-8');
            $text = trim((string) preg_replace('/\s+/', ' ', $text));
            $note = trim((string) preg_replace('/^Private preview, not public\.\s*/i', '', $text));
        }
        $pages[] = ['file' => $file, 'title' => $title, 'note' => $note];
    }
    usort($pages, fn ($a, $b) => strcmp($a['file'], $b['file']));
    return $pages;
}

function preview_render(string $heading, string $body): void
{
    $style = <<<'CSS'
body { font-family: system-ui, -apple-system, "Segoe UI", sans-serif; background: #f7f4ee; color: #0b1d33; margin: 0; }
main { max-width: 640px; margin: 64px auto; padding: 0 20px; }
h1 { font-family: Georgia, "Times New Roman", serif; font-weight: 600; font-size: 1.9rem; margin: 0 0 8px; }
p { line-height: 1.6; }
.muted { color: #5b5547; font-size: 0.95rem; }
form.card, .card { background: #fff; border: 1px solid #d8d2c4; border-radius: 6px; padding: 24px; margin-top: 24px; }
label { display: block; font-weight: 600; margin: 16px 0 6px; }
input[type=text], input[type=password] { width: 100%; box-sizing: border-box; padding: 10px 12px; font-size: 16px; border: 1px solid #8a8272; border-radius: 4px; }
input:focus-visible, button:focus-visible, a:focus-visible { outline: 3px solid #b8860b; outline-offset: 2px; }
button { margin-top: 20px; padding: 12px 22px; background: #0b1d33; color: #fff; border: 0; border-radius: 4px; font-size: 16px; cursor: pointer; }
.error { border-left: 4px solid #a12020; background: #fbeaea; padding: 10px 14px; margin-top: 20px; }
ul.pages { list-style: none; padding: 0; margin: 0; }
ul.pages li { padding: 14px 0; border-bottom: 1px solid #e7e1d4; }
ul.pages li:last-child { border-bottom: 0; }
ul.pages a { color: #0b1d33; font-weight: 600; }
.signout { margin-top: 24px; }
.signout button { background: transparent; color: #0b1d33; border: 1px solid #8a8272; margin-top: 0; padding: 8px 16px; }
CSS;
    echo "<!DOCTYPE html>\n<html lang=\"en\">\n<head>\n<meta charset=\"utf-8\">\n"
        . "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n"
        . "<meta name=\"robots\" content=\"noindex, nofollow\">\n"
        . "<link rel=\"icon\" href=\"/favicon.svg\" type=\"image/svg+xml\">\n"
        . "<link rel=\"alternate icon\" href=\"/favicon.ico\">\n"
        . '<title>' . preview_h($heading) . " | Michael Lehr page previews</title>\n"
        . "<style>\n" . $style . "\n</style>\n</head>\n<body>\n<main>\n"
        . $body . "\n</main>\n</body>\n</html>\n";
}
