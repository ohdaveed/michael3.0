// Fixture tests for verify-dist.mjs: each case writes a tiny fake build into a
// temp directory and runs the validator on it as a subprocess, asserting on the
// report and the exit code. Run with: node --test scripts/verify-dist.test.mjs
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("./verify-dist.mjs", import.meta.url));
const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), "verify-dist-"));
after(() => fs.rmSync(ROOT, { recursive: true, force: true }));

const LD = `<script type="application/ld+json">{"@context":"https://schema.org","@type":"WebPage"}</script>`;
const FOOTER = `<footer>Michael Lehr, One Sansome St, San Francisco. <a href="disclaimer.html">Disclaimer</a></footer>`;

function page({
  title,
  desc,
  canonical,
  robots = "index, follow",
  body = "",
  head = "",
  ld = LD,
  footer = FOOTER,
}) {
  return `<!doctype html><html><head>
<title>${title}</title>
<meta content="${desc}" name="description" />
<meta name="robots" content="${robots}" />
${canonical === null ? "" : `<link\n  href="${canonical}"\n  rel="canonical"\n/>`}
${ld}${head}</head><body id="top"><main id="main">${body}</main>${footer}</body></html>`;
}

function good(name, extra = {}) {
  return page({
    title: `Title ${name}`,
    desc: `Description ${name}`,
    canonical:
      name === "index.html"
        ? "https://www.lehr-law.com/"
        : `https://www.lehr-law.com/${name}`,
    ...extra,
  });
}

function makeSite(name, files) {
  const dir = path.join(ROOT, name);
  const base = {
    "index.html": good("index.html"),
    "disclaimer.html": good("disclaimer.html"),
    "thank-you.html": good("thank-you.html", { robots: "noindex, follow" }),
    "booking-confirmed.html": good("booking-confirmed.html", {
      robots: "noindex",
    }),
    "404.html": good("404.html", {
      robots: "noindex, follow",
      canonical: null,
    }),
    "sitemap.xml": `<urlset><url><loc>https://www.lehr-law.com/</loc></url></urlset>`,
    "robots.txt": "User-agent: *\nAllow: /\nDisallow:\n",
    "llms.txt": "# Michael Lehr, Attorney at Law\n",
    ".htaccess": "ErrorDocument 404 /404.html\n",
    "images/logo-mark.svg": "<svg></svg>",
    "images/logo-mark-square.png": "png",
    "images/michael-lehr.webp": "webp",
    "images/og-card.jpg": "jpg",
  };
  for (const [rel, content] of Object.entries({ ...base, ...files })) {
    if (content === undefined) continue;
    const f = path.join(dir, rel);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, content);
  }
  return dir;
}

function run(dir) {
  const r = spawnSync(process.execPath, [SCRIPT, "--dir", dir], {
    encoding: "utf8",
    env: { ...process.env, NO_COLOR: "1" },
  });
  return { code: r.status, out: r.stdout + r.stderr };
}

test("clean fixture passes with exit 0", () => {
  const { code, out } = run(
    makeSite("clean", {
      "img.png": "x",
      "index.html": good("index.html", {
        body: `<img src="img.png"><a href="disclaimer.html#top">d</a><a href="/#main">h</a><a href="?x=1#main">q</a>`,
      }),
    }),
  );
  assert.equal(code, 0, out);
  assert.match(out, /0 FAIL/);
});

test("missing and empty build dirs exit 1", () => {
  assert.equal(run(path.join(ROOT, "nope")).code, 1);
  const empty = path.join(ROOT, "empty");
  fs.mkdirSync(empty);
  const r = run(empty);
  assert.equal(r.code, 1);
  assert.match(r.out, /no \.html files/);
});

test("broken link, fragment, asset and srcset fail", () => {
  const { code, out } = run(
    makeSite("links", {
      "index.html": good("index.html", {
        body: `<a href="missing.html">x</a><a href="disclaimer.html#nope">y</a><a href="#ghost">z</a>
<img src="/assets/gone.webp" srcset="/assets/a.webp 600w, /assets/b.webp 900w"><script src="/assets/x.js"></script>
<link rel="stylesheet" href="/assets/s.css"><a href="../../etc/passwd">t</a><a href="tel:+1">p</a><a href="https://x.com">e</a>`,
      }),
    }),
  );
  assert.equal(code, 1);
  for (const s of [
    '"missing.html"',
    'no id="nope" on disclaimer.html',
    'no id="ghost"',
    "assets/gone.webp",
    "assets/a.webp",
    "assets/b.webp",
    "assets/x.js",
    "assets/s.css",
    "outside the build",
  ]) {
    assert.ok(out.includes(s), `expected ${s} in:\n${out}`);
  }
  assert.doesNotMatch(out, /tel:|x\.com/);
});

test("JSON-LD invalid, missing @context/@type fail; @graph accepted", () => {
  const { out } = run(
    makeSite("ld", {
      "index.html": good("index.html", {
        ld: `<script type="application/ld+json">{bad</script><script type="application/ld+json">{"@type":"X"}</script><script type="application/ld+json">{"@context":"c"}</script><script type="application/ld+json">{"@context":"c","@graph":[{"@type":"A"},{"name":"n"}]}</script><script type="application/ld+json">{"@context":"c","@graph":[{"@type":"A"}]}</script>`,
      }),
    }),
  );
  assert.match(out, /block 1\/5: invalid JSON/);
  assert.match(out, /block 2\/5: root missing @context/);
  assert.match(out, /block 3\/5: root missing @type/);
  assert.match(out, /block 4\/5: @graph\[1\] missing @type/);
  assert.doesNotMatch(out, /FAIL \[json-ld\] block 5\/5/);
});

test("SEO: duplicate title/description, missing/foreign/mismatched canonical", () => {
  const { code, out } = run(
    makeSite("seo", {
      "a.html": page({ title: "Same", desc: "Dup", canonical: null }),
      "b.html": page({
        title: "same",
        desc: "Dup",
        canonical: "https://lehr-law.com/b.html",
      }),
      "c.html": page({
        title: "",
        desc: "",
        canonical: "https://www.lehr-law.com/index.html",
      }),
      "d.html": page({
        title: "D",
        desc: "D",
        canonical: "https://www.lehr-law.com/zzz.html",
      }),
    }),
  );
  assert.equal(code, 1);
  assert.match(out, /a\.html[\s\S]*canonical"> is missing/);
  assert.match(out, /<title> duplicated on b\.html/);
  assert.match(out, /meta description duplicated on a\.html/);
  assert.match(
    out,
    /"https:\/\/lehr-law\.com\/b\.html" is not on https:\/\/www\.lehr-law\.com/,
  );
  assert.match(out, /<title> is missing or empty/);
  assert.match(out, /description"> is empty/);
  assert.match(
    out,
    /WARN \[seo\] canonical "https:\/\/www\.lehr-law\.com\/index\.html" points at a different page than c\.html/,
  );
  assert.match(out, /zzz\.html" points at a page that is not in the build/);
  // noindex pages are skipped by the uniqueness check
  assert.doesNotMatch(out, /thank-you\.html[^\n]*\n[^\n]*seo/);
});

test("post-action: missing noindex, listed in sitemap, robots Disallow warns", () => {
  const { code, out } = run(
    makeSite("noindex", {
      "thank-you.html": good("thank-you.html", { robots: "index, follow" }),
      "booking-confirmed.html": undefined,
      "sitemap.xml": `<urlset><url><loc>https://www.lehr-law.com/thank-you.html</loc></url></urlset>`,
      "robots.txt":
        "User-agent: Googlebot\nDisallow: /thank-*.html$\n\nUser-agent: *\nDisallow: /private/\n",
    }),
  );
  assert.equal(code, 1);
  assert.match(out, /lacks noindex/);
  assert.match(out, /listed in sitemap\.xml despite noindex/);
  assert.match(
    out,
    /WARN \[noindex\] robots\.txt "Disallow: \/thank-\*\.html\$" \(User-agent: Googlebot\)/,
  );
  assert.match(out, /booking-confirmed\.html[\s\S]*noindex page not found/);
});

test("noindex: a 404 page without noindex fails; one with it passes", () => {
  const bad = run(
    makeSite("notfound-bad", {
      "404.html": good("404.html", {
        robots: "index, follow",
        canonical: null,
      }),
    }),
  );
  assert.equal(bad.code, 1);
  assert.match(bad.out, /404\.html[\s\S]*lacks noindex/);

  const ok = run(makeSite("notfound-ok", {}));
  assert.equal(ok.code, 0, ok.out);
  assert.doesNotMatch(ok.out, /404\.html[^\n]*\n[^\n]*seo/);
});

test("regressions: legal page WARN only (exit 0); other pages FAIL; digit boundaries", () => {
  const legal = run(
    makeSite("legal", {
      "disclaimer.html": good("disclaimer.html", {
        body: "We do not offer Elder\n   Law or <b>Google</b> Meet.",
      }),
      "index.html": good("index.html", {
        body: "Fees of $15,980 and 145-600 and 160 minutes are fine.",
      }),
    }),
  );
  assert.equal(legal.code, 0, legal.out);
  assert.match(
    legal.out,
    /WARN \[regression\] "elder law"[\s\S]*needs attorney review/,
  );
  assert.match(legal.out, /WARN \[regression\] "google meet"/);
  assert.doesNotMatch(legal.out, /5,980|45-60|60 minutes/);

  const other = run(
    makeSite("other", {
      "index.html": good("index.html", {
        body: "Takes 45&ndash;60 minutes. $5,980 fee floor; statutory minimum. Long-term care, public benefits, abuse prevention, conservatorships.",
        head: `<meta property="og:description" content="Google Meet ok">`,
      }),
    }),
  );
  assert.equal(other.code, 1);
  for (const l of [
    "45-60 / 45–60",
    "60 minutes",
    "5,980",
    "fee floor",
    "statutory minimum",
    "public benefits",
    "abuse prevention",
  ]) {
    assert.ok(
      other.out.includes(`FAIL [regression] "${l}" in text`),
      `${l}\n${other.out}`,
    );
  }
  assert.match(other.out, /FAIL \[regression\] "google meet" in attribute/);
});

test("regressions: intentional conservatorship / long-term care copy is not flagged", () => {
  const { code, out } = run(
    makeSite("intentional", {
      "index.html": good("index.html", {
        body: "Powers of attorney avoid a conservatorship. Can my plan help with long-term care and Medi-Cal?",
      }),
    }),
  );
  assert.equal(code, 0, out);
  assert.doesNotMatch(out, /conservatorship|long-term care/i);
});

test("SB 37: body-only identity/location/link checks; guarantee qualifier logic", () => {
  const { code, out } = run(
    makeSite("sb37", {
      "index.html": good("index.html", {
        footer: "<footer>Contact us</footer>",
        ld: `<script type="application/ld+json">{"@context":"c","@type":"LegalService","name":"Michael Lehr","address":"San Francisco"}</script>`,
        head: `<link rel="prefetch" href="disclaimer.html">`,
        body: "We guarantee results. We cannot guarantee results. There is no guaranteed outcome. We never guarantee results. Guaranteed outcomes for all.",
      }),
    }),
  );
  assert.equal(code, 1);
  assert.match(out, /never names "Michael Lehr"/);
  assert.match(out, /neither "San Francisco" nor "One Sansome"/);
  assert.match(
    out,
    /no link to disclaimer\.html or attorney-advertising\.html/,
  );
  const guarantees = out
    .split("\n")
    .filter((l) => l.includes("possible outcome guarantee"));
  assert.equal(guarantees.length, 3, guarantees.join("\n")); // "We guarantee", "guarantee results" after it, "Guaranteed outcomes"
  assert.ok(guarantees.some((l) => l.includes('"Guaranteed outcomes"')));
  assert.ok(
    !guarantees.some((l) =>
      /cannot guarantee results"|no guaranteed outcome"/.test(l),
    ),
  );
});

test("nested pages resolve relative links from their own directory", () => {
  const { code, out } = run(
    makeSite("nested", {
      "blog/post.html": good("blog/post.html", {
        footer: FOOTER.replace(
          'href="disclaimer.html"',
          'href="../disclaimer.html"',
        ),
        body: `<a href="../index.html#main">h</a><a href="./">idx</a>`,
      }),
      "blog/index.html": good("blog/index.html", {
        footer: FOOTER.replace(
          'href="disclaimer.html"',
          'href="/disclaimer.html"',
        ),
        ld: LD.replace("WebPage", "Blog"),
      }),
    }),
  );
  assert.equal(code, 0, out);
});

test("missing or empty required build artifacts (.htaccess, sitemap, robots, llms, static images) fail", () => {
  const noSitemap = run(
    makeSite("missing-sitemap", {
      "sitemap.xml": undefined,
    }),
  );
  assert.equal(noSitemap.code, 1);
  assert.match(
    noSitemap.out,
    /FAIL \[artifacts\] missing required build file "sitemap\.xml"/,
  );
  assert.match(
    noSitemap.out,
    /FAIL \[noindex\] sitemap\.xml not found; sitemap checks skipped/,
  );

  const noRobots = run(
    makeSite("missing-robots", {
      "robots.txt": undefined,
    }),
  );
  assert.equal(noRobots.code, 1);
  assert.match(
    noRobots.out,
    /FAIL \[artifacts\] missing required build file "robots\.txt"/,
  );
  assert.match(
    noRobots.out,
    /FAIL \[noindex\] robots\.txt not found; robots checks skipped/,
  );

  const missingStatic = run(
    makeSite("missing-static", {
      ".htaccess": "",
      "llms.txt": undefined,
      "images/og-card.jpg": undefined,
      "images/michael-lehr.webp": undefined,
    }),
  );
  assert.equal(missingStatic.code, 1);
  assert.match(
    missingStatic.out,
    /FAIL \[artifacts\] required build file "\.htaccess" is empty/,
  );
  assert.match(
    missingStatic.out,
    /FAIL \[artifacts\] missing required build file "llms\.txt"/,
  );
  assert.match(
    missingStatic.out,
    /FAIL \[artifacts\] missing required build file "images\/og-card\.jpg"/,
  );
  assert.match(
    missingStatic.out,
    /FAIL \[artifacts\] missing required build file "images\/michael-lehr\.webp"/,
  );
});

test("private preview: a preview page without its .htaccess login block fails", () => {
  const PREVIEW = "advance-health-care-directive.html";
  const previewPage = good(PREVIEW, { robots: "noindex, nofollow" });
  const BLOCK = `<Files "${PREVIEW}">\n  AuthType Basic\n  AuthName "Page preview"\n  AuthUserFile /home2/x/.htpasswds/p\n  Require valid-user\n</Files>\n`;

  const unlocked = run(
    makeSite("preview-unlocked", { [PREVIEW]: previewPage }),
  );
  assert.equal(unlocked.code, 1, unlocked.out);
  assert.match(
    unlocked.out,
    /FAIL \[private-preview\] advance-health-care-directive\.html is built but \.htaccess has no login block for it/,
  );

  const noRequire = run(
    makeSite("preview-no-require", {
      [PREVIEW]: previewPage,
      ".htaccess": BLOCK.replace("  Require valid-user\n", ""),
    }),
  );
  assert.equal(noRequire.code, 1, noRequire.out);
  assert.match(noRequire.out, /FAIL \[private-preview\]/);

  const locked = run(
    makeSite("preview-locked", {
      [PREVIEW]: previewPage,
      ".htaccess": `ErrorDocument 404 /404.html\n${BLOCK}`,
    }),
  );
  assert.equal(locked.code, 0, locked.out);
  assert.match(locked.out, /OK\s+advance-health-care-directive\.html/);

  // Apache matches <Files> names case-sensitively, so a block for a
  // differently-cased name leaves the real page unprotected.
  const wrongCase = run(
    makeSite("preview-wrong-case", {
      [PREVIEW]: previewPage,
      ".htaccess": BLOCK.replace(PREVIEW, "Advance-Health-Care-Directive.html"),
    }),
  );
  assert.equal(wrongCase.code, 1, wrongCase.out);
  assert.match(wrongCase.out, /FAIL \[private-preview\]/);

  const absent = run(makeSite("preview-absent", {}));
  assert.doesNotMatch(absent.out, /FAIL \[private-preview\]/);
});

test("private preview: preview-*.html pages need a login and noindex", () => {
  const PREVIEW = "preview-about.html";
  const previewPage = good(PREVIEW, { robots: "noindex, nofollow" });
  const MATCH = `<FilesMatch "^preview-[a-z0-9-]+\\.html$">\n  <If "%{HTTPS} == 'on'">\n    AuthType Basic\n    AuthName "Page preview"\n    AuthUserFile /home2/x/.htpasswds/p\n    Require valid-user\n  </If>\n</FilesMatch>\n`;

  const unlocked = run(
    makeSite("preview-pattern-unlocked", { [PREVIEW]: previewPage }),
  );
  assert.equal(unlocked.code, 1, unlocked.out);
  assert.match(
    unlocked.out,
    /FAIL \[private-preview\] preview-about\.html is built but \.htaccess has no login block for it/,
  );

  const locked = run(
    makeSite("preview-pattern-locked", {
      [PREVIEW]: previewPage,
      ".htaccess": `ErrorDocument 404 /404.html\n${MATCH}`,
    }),
  );
  assert.equal(locked.code, 0, locked.out);
  assert.match(locked.out, /OK\s+preview-about\.html/);

  // A pattern that does not match the file name protects nothing.
  const otherPattern = run(
    makeSite("preview-pattern-other", {
      [PREVIEW]: previewPage,
      ".htaccess": MATCH.replace("^preview-", "^draft-"),
    }),
  );
  assert.equal(otherPattern.code, 1, otherPattern.out);
  assert.match(otherPattern.out, /FAIL \[private-preview\]/);

  // Behind the login or not, a preview must never ask to be indexed.
  const indexable = run(
    makeSite("preview-pattern-indexable", {
      [PREVIEW]: good(PREVIEW),
      ".htaccess": MATCH,
    }),
  );
  assert.equal(indexable.code, 1, indexable.out);
  assert.match(indexable.out, /FAIL \[noindex\] /);
});
