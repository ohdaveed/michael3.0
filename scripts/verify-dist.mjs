#!/usr/bin/env node
// Post-build validator for the Vite output in dist/.
//
// Zero dependencies (node:fs, node:path, node:url only) so it runs straight
// after `npm run build` with no install step:
//
//   node scripts/verify-dist.mjs [--dir <path>] [--verbose]
//
// Exits 1 when any check FAILs (or the build directory is missing/empty),
// 0 otherwise, even with WARNs. See scripts/README.md for what is checked.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SITE_ORIGIN = "https://www.lehr-law.com";

// Pages reached only after an action (form submit, booking), plus the 404 page
// Apache serves for a miss. They must carry noindex, stay out of the sitemap,
// and stay crawlable so the noindex is seen. Mirrors NOINDEX_PAGES in
// vite.config.js.
const NOINDEX_PAGES = [
  "thank-you.html",
  "booking-confirmed.html",
  "404.html",
  "advance-health-care-directive.html",
  "preventing-will-trust-contests.html",
];

// Private pages. The build (previewGatePlugin in vite.config.js) moves each
// one into dist/_preview/, which denies all web access, and the root
// .htaccess rewrites its public URL to preview-gate.php, which serves it only
// after the sign-in form at /preview/. A private page found at the site root
// would be served to anyone, so the deploy fails instead. GATED_PAGES are
// private by name (remove one here, from PRIVATE_PAGES in vite.config.js and
// from the .htaccess rewrite when it goes public); every preview-*.html draft
// is always private.
const GATED_PAGES = [
  "advance-health-care-directive.html",
  "preventing-will-trust-contests.html",
];
const PRIVATE_DIR = "_preview";
const PREVIEW_PAGE_RE = /^preview-[a-z0-9-]+\.html$/;
const isPreviewPage = (rel) => PREVIEW_PAGE_RE.test(path.posix.basename(rel));
const isGatedPage = (rel) =>
  isPreviewPage(rel) || GATED_PAGES.includes(path.posix.basename(rel));

// Non-HTML files emitted directly into dist/ by vite.config.js plugins
// (htaccessPlugin, seoFilesPlugin, staticImagesPlugin). Several are referenced
// only by Apache, crawlers, JSON-LD, or absolute og:image URLs, so HTML link
// scanning alone would not catch a missing output. Mirrors STATIC_IMAGES in
// vite.config.js.
const STATIC_IMAGES = [
  "logo-mark.svg",
  "logo-mark-square.png",
  "michael-lehr.webp",
  "og-card.jpg",
];

const REQUIRED_BUILD_FILES = [
  ".htaccess",
  "robots.txt",
  "sitemap.xml",
  "llms.txt",
  // Under their own names at the root, not only hashed into assets/: see
  // previewGatePlugin in vite.config.js.
  "favicon.ico",
  "favicon.svg",
  ...STATIC_IMAGES.map((file) => `images/${file}`),
];

// Attorney-controlled legal pages: regression hits here are surfaced for
// review (WARN) instead of blocking unrelated deploys (FAIL).
const LEGAL_PAGES = new Set([
  "privacy-policy.html",
  "disclaimer.html",
  "attorney-advertising.html",
]);

// Retired services, meeting tools, durations and fee language that must not
// creep back in. Matched case-insensitively against whitespace-collapsed,
// entity-decoded text, so Prettier line wraps and &ndash; don't hide a hit.
// Numeric patterns carry digit boundaries ("5,980" must not match "$15,980").
// "conservatorship" and "long-term care" are deliberately absent: current copy
// uses them legitimately (powers of attorney avoid a conservatorship; the FAQ
// says Michael does not handle Medi-Cal eligibility planning).
const REGRESSION_PATTERNS = [
  { label: "elder law", re: /\belder law\b/gi },
  { label: "public benefits", re: /\bpublic benefits\b/gi },
  { label: "abuse prevention", re: /\babuse prevention\b/gi },
  { label: "google meet", re: /\bgoogle meet\b/gi },
  { label: "45-60 / 45–60", re: /(?<![\d,.])45 ?[-–—] ?60(?![\d,])/gi },
  { label: "60 minutes", re: /(?<![\d,.])60[ -]minutes?\b/gi },
  { label: "5,980", re: /(?<![\d,.])5,980(?![\d,])/gi },
  { label: "fee floor", re: /\bfee floor\b/gi },
  { label: "statutory minimum", re: /\bstatutory minimum\b/gi },
];

// California attorney-advertising basics (SB 37) expected on every page.
const ATTORNEY_RE = /\bMichael Lehr\b/i;
const OFFICE_RE = /\bSan Francisco\b|\bOne Sansome\b/i;
const DISCLOSURE_PAGES = new Set([
  "disclaimer.html",
  "attorney-advertising.html",
]);
const GUARANTEE_PATTERNS = [
  /\bguarantee[ds]? results?\b/gi,
  /\bguaranteed outcomes?\b/gi,
  /\bwe guarantee\b/gi,
];
// A guarantee phrase is fine when one of these ends the text just before it
// ("we cannot guarantee results", "there is no guaranteed outcome").
const NEGATION_BEFORE_RE =
  /\b(?:not|no|never|cannot|can't|can’t|does not|doesn't|doesn’t|do not|don't|don’t|will not|won't|won’t)\s*$/i;

// ---------------------------------------------------------------------------
// CLI

function parseArgs(argv) {
  const opts = { dir: "dist", verbose: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--dir") {
      const value = argv[++i];
      if (!value) throw new Error("--dir needs a path");
      opts.dir = value;
    } else if (arg.startsWith("--dir=")) {
      opts.dir = arg.slice("--dir=".length);
    } else if (arg === "--verbose" || arg === "-v") {
      opts.verbose = true;
    } else if (arg === "--help" || arg === "-h") {
      opts.help = true;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return opts;
}

const HELP = `Usage: node scripts/verify-dist.mjs [--dir <path>] [--verbose]

  --dir <path>   Build output to validate (default: dist)
  --verbose, -v  Also list PASS results
Exit code: 1 if any check FAILs, else 0 (WARNs do not fail).`;

// ---------------------------------------------------------------------------
// HTML helpers (regex-based; dist/ is our own well-formed Vite output)

const NAMED_ENTITIES = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  hyphen: "-",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
  hellip: "…",
  middot: "·",
  copy: "©",
  reg: "®",
  trade: "™",
  dollar: "$",
  comma: ",",
  period: ".",
  colon: ":",
  sol: "/",
  num: "#",
};

function decodeEntities(str) {
  return str.replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);/gi, (match, body) => {
    if (body[0] === "#") {
      const code =
        body[1] === "x" || body[1] === "X"
          ? parseInt(body.slice(2), 16)
          : parseInt(body.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : match;
    }
    const named = NAMED_ENTITIES[body.toLowerCase()];
    return named ?? match;
  });
}

// Whitespace (incl. NBSP) collapsed to single spaces.
function normalizeText(str) {
  return decodeEntities(str)
    .replace(/[\s ]+/g, " ")
    .trim();
}

function stripComments(html) {
  return html.replace(/<!--[\s\S]*?-->/g, " ");
}

// Removes script/style/template bodies so their contents are neither parsed
// as markup nor counted as visible text.
function stripNonContent(html) {
  return html
    .replace(/<script\b[\s\S]*?<\/script\s*>/gi, " ")
    .replace(/<style\b[\s\S]*?<\/style\s*>/gi, " ")
    .replace(/<template\b[\s\S]*?<\/template\s*>/gi, " ");
}

const ATTR_RE =
  /([^\s=/>"']+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
const TAG_RE =
  /<([a-zA-Z][\w:-]*)((?:\s+[^\s=/>"']+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*)\s*\/?>/g;

function parseAttrs(attrText) {
  const attrs = {};
  for (const m of attrText.matchAll(ATTR_RE)) {
    const name = m[1].toLowerCase();
    if (name in attrs) continue; // first occurrence wins, as in browsers
    attrs[name] = decodeEntities(m[2] ?? m[3] ?? m[4] ?? "");
  }
  return attrs;
}

// Every start tag as { name, attrs }, independent of attribute order.
function parseTags(markup) {
  const tags = [];
  for (const m of markup.matchAll(TAG_RE)) {
    tags.push({ name: m[1].toLowerCase(), attrs: parseAttrs(m[2] ?? "") });
  }
  return tags;
}

function visibleText(markup) {
  return normalizeText(markup.replace(/<[^>]*>/g, " "));
}

function parsePage(html) {
  const noComments = stripComments(html);

  const scripts = [];
  for (const m of noComments.matchAll(
    /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi,
  )) {
    scripts.push({ attrs: parseAttrs(m[1]), body: m[2] });
  }

  const markup = stripNonContent(noComments);
  const tags = parseTags(markup);

  const bodyMatch = markup.match(/<body\b[^>]*>([\s\S]*)<\/body\s*>/i);
  const bodyMarkup = bodyMatch ? bodyMatch[1] : markup;
  const titleMatch = markup.match(/<title\b[^>]*>([\s\S]*?)<\/title\s*>/i);

  const ids = new Set();
  for (const tag of tags) {
    if (tag.attrs.id) ids.add(tag.attrs.id);
    if (tag.name === "a" && tag.attrs.name) ids.add(tag.attrs.name);
  }

  return {
    tags,
    bodyTags: parseTags(bodyMarkup),
    scripts,
    ids,
    title: titleMatch ? normalizeText(titleMatch[1]) : null,
    documentText: visibleText(markup),
    bodyText: visibleText(bodyMarkup),
  };
}

function metaContent(page, name) {
  const tag = page.tags.find(
    (t) => t.name === "meta" && t.attrs.name?.toLowerCase() === name,
  );
  return tag ? (tag.attrs.content ?? "") : null;
}

function relTokens(tag) {
  return (tag.attrs.rel ?? "").toLowerCase().split(/\s+/).filter(Boolean);
}

// ---------------------------------------------------------------------------
// URL / file resolution

const EXTERNAL_RE = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i;

function toPosix(p) {
  return p.split(path.sep).join("/");
}

// Resolves a local reference against the page; returns null for external
// URLs and bare "#". Paths are dist-relative POSIX paths.
function resolveLocal(ref, pageRel) {
  const raw = ref.trim();
  if (!raw || raw === "#" || EXTERNAL_RE.test(raw)) return null;

  const hashAt = raw.indexOf("#");
  const beforeHash = hashAt === -1 ? raw : raw.slice(0, hashAt);
  const fragment = hashAt === -1 ? "" : raw.slice(hashAt + 1);
  const pathPart = beforeHash.split("?")[0];

  let decodedPath;
  let decodedFragment;
  try {
    decodedPath = decodeURIComponent(pathPart);
    decodedFragment = decodeURIComponent(fragment);
  } catch {
    return { ref: raw, error: "malformed percent-encoding" };
  }

  let target;
  if (decodedPath === "") {
    target = pageRel;
  } else if (decodedPath.startsWith("/")) {
    target = path.posix.normalize(decodedPath).slice(1);
  } else {
    target = path.posix.normalize(
      path.posix.join(path.posix.dirname(pageRel), decodedPath),
    );
  }
  if (target === "" || target === "." || target.endsWith("/")) {
    target = path.posix.join(target === "." ? "" : target, "index.html");
  }
  if (target === ".." || target.startsWith("../")) {
    return { ref: raw, error: "points outside the build directory" };
  }
  return { ref: raw, target, fragment: decodedFragment };
}

function srcsetUrls(srcset) {
  return srcset
    .split(",")
    .map((candidate) => candidate.trim().split(/\s+/)[0])
    .filter(Boolean);
}

// The local references a page makes, tagged with where they came from.
function collectRefs(page) {
  const refs = [];
  for (const tag of page.tags) {
    const { name, attrs } = tag;
    if ((name === "a" || name === "area") && attrs.href !== undefined) {
      refs.push({ kind: `<${name} href>`, url: attrs.href });
    } else if (name === "link" && attrs.href !== undefined) {
      const rel = relTokens(tag);
      // canonical/alternate are absolute site URLs, checked by the SEO rules.
      if (!rel.includes("canonical") && !rel.includes("alternate")) {
        refs.push({ kind: `<link rel="${rel.join(" ")}">`, url: attrs.href });
      }
    } else if (
      [
        "img",
        "script",
        "source",
        "iframe",
        "video",
        "audio",
        "track",
        "embed",
      ].includes(name)
    ) {
      if (attrs.src !== undefined)
        refs.push({ kind: `<${name} src>`, url: attrs.src });
      if (attrs.srcset) {
        for (const url of srcsetUrls(attrs.srcset))
          refs.push({ kind: `<${name} srcset>`, url });
      }
      if (attrs.poster)
        refs.push({ kind: `<${name} poster>`, url: attrs.poster });
    }
  }
  // <script src> inside the head/body is stripped with script bodies above;
  // collect those from the raw script list instead.
  for (const script of page.scripts) {
    if (script.attrs.src !== undefined)
      refs.push({ kind: "<script src>", url: script.attrs.src });
  }
  return refs;
}

// ---------------------------------------------------------------------------
// Reporting

class Report {
  constructor() {
    this.byFile = new Map();
  }
  add(file, status, check, message) {
    if (!this.byFile.has(file)) this.byFile.set(file, []);
    this.byFile.get(file).push({ status, check, message });
  }
  pass(file, check, message) {
    this.add(file, "PASS", check, message);
  }
  warn(file, check, message) {
    this.add(file, "WARN", check, message);
  }
  fail(file, check, message) {
    this.add(file, "FAIL", check, message);
  }
  totals() {
    const t = { PASS: 0, WARN: 0, FAIL: 0 };
    for (const results of this.byFile.values())
      for (const r of results) t[r.status]++;
    return t;
  }
}

function snippet(text, index, length, radius = 40) {
  const start = Math.max(0, index - radius);
  const end = Math.min(text.length, index + length + radius);
  return `${start > 0 ? "…" : ""}${text.slice(start, end)}${end < text.length ? "…" : ""}`;
}

// ---------------------------------------------------------------------------
// Checks

function checkLinks(report, pageRel, page, pages, distDir) {
  const CHECK = "links";
  const refs = collectRefs(page);
  const seen = new Map(); // ref -> { kinds, problem }
  let localCount = 0;

  for (const { kind, url } of refs) {
    const resolved = resolveLocal(url, pageRel);
    if (!resolved) continue;
    localCount++;
    const key = resolved.ref;
    if (seen.has(key)) {
      seen.get(key).count++;
      continue;
    }
    const entry = { kind, count: 1, problem: null };
    seen.set(key, entry);

    if (resolved.error) {
      entry.problem = resolved.error;
      continue;
    }
    const { target, fragment } = resolved;
    const targetPath = path.join(distDir, ...target.split("/"));
    let stat = null;
    try {
      stat = fs.statSync(targetPath);
    } catch {
      // missing
    }
    // A private page is served at its public URL by preview-gate.php, though
    // its file is in _preview/.
    if (!pages.has(target) && (!stat || !stat.isFile())) {
      entry.problem = `target "${target}" does not exist in the build`;
      continue;
    }
    if (fragment && target.endsWith(".html")) {
      const targetPage = pages.get(target);
      if (targetPage && !targetPage.ids.has(fragment)) {
        entry.problem = `no id="${fragment}" on ${target}`;
      }
    }
  }

  const broken = [...seen.entries()].filter(([, e]) => e.problem);
  for (const [ref, e] of broken) {
    const times = e.count > 1 ? ` (×${e.count})` : "";
    report.fail(pageRel, CHECK, `${e.kind} "${ref}"${times}: ${e.problem}`);
  }
  if (broken.length === 0) {
    report.pass(
      pageRel,
      CHECK,
      `${seen.size} unique local link/asset references resolve (${localCount} total)`,
    );
  }
}

function checkJsonLd(report, pageRel, page) {
  const CHECK = "json-ld";
  const blocks = page.scripts.filter(
    (s) => (s.attrs.type ?? "").trim().toLowerCase() === "application/ld+json",
  );
  blocks.forEach((block, i) => {
    const label = `block ${i + 1}/${blocks.length}`;
    let data;
    try {
      data = JSON.parse(block.body);
    } catch (err) {
      report.fail(pageRel, CHECK, `${label}: invalid JSON (${err.message})`);
      return;
    }
    const roots = Array.isArray(data) ? data : [data];
    const problems = [];
    roots.forEach((root, r) => {
      const where = roots.length > 1 ? `[${r}]` : "";
      if (!root || typeof root !== "object" || Array.isArray(root)) {
        problems.push(`${where || "root"} is not an object`);
        return;
      }
      if (!root["@context"])
        problems.push(`${where || "root"} missing @context`);
      if (Array.isArray(root["@graph"])) {
        root["@graph"].forEach((node, g) => {
          if (!node || typeof node !== "object" || !node["@type"]) {
            problems.push(`${where}@graph[${g}] missing @type`);
          }
        });
      } else if (!root["@type"]) {
        problems.push(`${where || "root"} missing @type`);
      }
    });
    if (problems.length) {
      report.fail(pageRel, CHECK, `${label}: ${problems.join("; ")}`);
    } else {
      const types = roots
        .flatMap((root) =>
          Array.isArray(root["@graph"]) ? root["@graph"] : [root],
        )
        .map((n) => [].concat(n["@type"]).join("/"));
      report.pass(
        pageRel,
        CHECK,
        `${label} parses (@type ${types.join(", ")})`,
      );
    }
  });
}

function expectedCanonicalPaths(pageRel) {
  const paths = [`/${pageRel}`];
  if (pageRel === "index.html") paths.push("/");
  else if (pageRel.endsWith("/index.html"))
    paths.push(`/${pageRel.slice(0, -"index.html".length)}`);
  return paths;
}

function checkSeo(report, indexable, pages, distDir) {
  const CHECK = "seo";
  const titleOwners = new Map();
  const descOwners = new Map();

  for (const pageRel of indexable) {
    const page = pages.get(pageRel);

    if (page.title) {
      report.pass(pageRel, CHECK, `<title> "${page.title}"`);
      const key = page.title.toLowerCase();
      titleOwners.set(key, [...(titleOwners.get(key) ?? []), pageRel]);
    } else {
      report.fail(pageRel, CHECK, "<title> is missing or empty");
    }

    const desc = metaContent(page, "description");
    const descNorm = desc === null ? "" : normalizeText(desc);
    if (descNorm) {
      report.pass(
        pageRel,
        CHECK,
        `meta description present (${descNorm.length} chars)`,
      );
      const key = descNorm.toLowerCase();
      descOwners.set(key, [...(descOwners.get(key) ?? []), pageRel]);
    } else {
      report.fail(
        pageRel,
        CHECK,
        `<meta name="description"> is ${desc === null ? "missing" : "empty"}`,
      );
    }

    const canonicals = page.tags.filter(
      (t) => t.name === "link" && relTokens(t).includes("canonical"),
    );
    if (canonicals.length === 0) {
      report.fail(pageRel, CHECK, '<link rel="canonical"> is missing');
      continue;
    }
    if (canonicals.length > 1) {
      report.fail(
        pageRel,
        CHECK,
        `${canonicals.length} canonical links (expected exactly 1)`,
      );
    }
    const href = (canonicals[0].attrs.href ?? "").trim();
    let url;
    try {
      url = new URL(href);
    } catch {
      report.fail(pageRel, CHECK, `canonical "${href}" is not an absolute URL`);
      continue;
    }
    if (url.origin !== SITE_ORIGIN) {
      report.fail(
        pageRel,
        CHECK,
        `canonical "${href}" is not on ${SITE_ORIGIN}/`,
      );
      continue;
    }
    const canonicalRel =
      url.pathname === "/"
        ? "index.html"
        : resolveLocal(url.pathname, "index.html")?.target;
    const exists =
      canonicalRel &&
      fs.existsSync(path.join(distDir, ...canonicalRel.split("/")));
    if (!exists) {
      report.fail(
        pageRel,
        CHECK,
        `canonical "${href}" points at a page that is not in the build`,
      );
    } else if (!expectedCanonicalPaths(pageRel).includes(url.pathname)) {
      report.warn(
        pageRel,
        CHECK,
        `canonical "${href}" points at a different page than ${pageRel}`,
      );
    } else {
      report.pass(pageRel, CHECK, `canonical ${href}`);
    }
  }

  for (const [owners, what] of [
    [titleOwners, "<title>"],
    [descOwners, "meta description"],
  ]) {
    for (const files of owners.values()) {
      if (files.length < 2) continue;
      for (const f of files) {
        const others = files.filter((o) => o !== f).join(", ");
        report.fail(f, CHECK, `${what} duplicated on ${others}`);
      }
    }
  }
}

function readOptional(distDir, name) {
  const file = path.join(distDir, name);
  return fs.existsSync(file) ? fs.readFileSync(file, "utf8") : null;
}

function sitemapPaths(xml) {
  const paths = new Set();
  for (const m of xml.matchAll(/<loc>\s*([\s\S]*?)\s*<\/loc>/gi)) {
    try {
      paths.add(new URL(decodeEntities(m[1])).pathname);
    } catch {
      // ignore malformed <loc>
    }
  }
  return paths;
}

// Disallow rules from every group, with the user-agents they apply to.
function robotsDisallows(txt) {
  const rules = [];
  let agents = [];
  let inRules = false;
  for (const rawLine of txt.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    const m = line.match(/^([a-z-]+)\s*:\s*(.*)$/i);
    if (!m) continue;
    const field = m[1].toLowerCase();
    const value = m[2].trim();
    if (field === "user-agent") {
      if (inRules) agents = [];
      inRules = false;
      agents.push(value);
    } else {
      inRules = true;
      if (field === "disallow" && value)
        rules.push({ agents: [...agents], path: value });
    }
  }
  return rules;
}

function robotsRuleMatches(rule, urlPath) {
  const anchored = rule.endsWith("$");
  const body = anchored ? rule.slice(0, -1) : rule;
  const pattern = body
    .split("*")
    .map((s) => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
    .join(".*");
  return new RegExp(`^${pattern}${anchored ? "$" : ""}`).test(urlPath);
}

// The RewriteRule patterns in the root .htaccess that send a URL to
// preview-gate.php. Apache's PCRE patterns here are plain enough that a JS
// RegExp reads them the same way; an unparsable one matches nothing.
function gateRewrites(htaccess) {
  return [...htaccess.matchAll(/^\s*RewriteRule\s+(\S+)\s+(\S+)/gim)]
    .filter((m) => /^\/?preview-gate\.php\?page=\$1$/.test(m[2]))
    .map((m) => {
      try {
        return new RegExp(m[1]);
      } catch {
        return null;
      }
    })
    .filter(Boolean);
}

function checkPrivatePreviews(report, pages, distDir, privateFiles) {
  const CHECK = "private-preview";
  const gated = [...pages.keys()].filter(isGatedPage);
  if (gated.length === 0) return;

  const site = [];
  const deny = readOptional(distDir, `${PRIVATE_DIR}/.htaccess`) ?? "";
  if (!/^\s*Require\s+all\s+denied\b/im.test(deny)) {
    site.push(
      `${PRIVATE_DIR}/.htaccess does not deny web access (Require all denied)`,
    );
  }
  for (const rel of [
    `${PRIVATE_DIR}/lib.php`,
    "preview-gate.php",
    "preview-login.php",
  ]) {
    if (readOptional(distDir, rel) == null) {
      site.push(
        `${rel} is missing, so nobody can sign in to see the private pages`,
      );
    }
  }
  if (site.length) {
    for (const message of site) report.fail("(site)", CHECK, message);
  } else {
    report.pass("(site)", CHECK, "private pages have the sign-in gate");
  }

  const htaccess = readOptional(distDir, ".htaccess") ?? "";
  if (
    !/^\s*RewriteRule\s+\^_preview\S*\s+-\s+\[[^\]]*\bF\b[^\]]*\]/m.test(
      htaccess,
    )
  ) {
    report.fail(
      "(site)",
      CHECK,
      `.htaccess has no RewriteRule refusing ${PRIVATE_DIR}/ ([F]), the second lock on the private files`,
    );
  }
  const rewrites = gateRewrites(htaccess);
  for (const pageRel of gated) {
    if (!privateFiles.has(pageRel)) {
      report.fail(
        pageRel,
        CHECK,
        `${pageRel} is built at the site root, where it is served without the sign-in; it belongs in ${PRIVATE_DIR}/`,
      );
    } else if (!rewrites.some((re) => re.test(pageRel))) {
      report.fail(
        pageRel,
        CHECK,
        `no RewriteRule in .htaccess sends ${pageRel} to preview-gate.php, so its URL would 404`,
      );
    } else {
      report.pass(pageRel, CHECK, "served only after the sign-in");
    }
  }
}

function checkBuildArtifacts(report, distDir) {
  const CHECK = "artifacts";
  let missing = 0;
  for (const rel of REQUIRED_BUILD_FILES) {
    const targetPath = path.join(distDir, ...rel.split("/"));
    let stat = null;
    try {
      stat = fs.statSync(targetPath);
    } catch {
      // missing
    }
    if (!stat || !stat.isFile()) {
      missing++;
      report.fail("(site)", CHECK, `missing required build file "${rel}"`);
    } else if (stat.size === 0) {
      missing++;
      report.fail("(site)", CHECK, `required build file "${rel}" is empty`);
    }
  }
  if (missing === 0) {
    report.pass(
      "(site)",
      CHECK,
      `all ${REQUIRED_BUILD_FILES.length} required root/static build artifacts present`,
    );
  }
}

function checkNoindexPages(report, pages, distDir) {
  const CHECK = "noindex";
  const sitemap = readOptional(distDir, "sitemap.xml");
  const robots = readOptional(distDir, "robots.txt");
  const listed = sitemap ? sitemapPaths(sitemap) : null;
  const disallows = robots ? robotsDisallows(robots) : null;

  const previews = [...pages.keys()].filter(
    (rel) => isPreviewPage(rel) && !NOINDEX_PAGES.includes(rel),
  );
  for (const pageRel of [...NOINDEX_PAGES, ...previews]) {
    const page = pages.get(pageRel);
    if (!page) {
      report.warn(
        pageRel,
        CHECK,
        "noindex page not found in the build; noindex checks skipped",
      );
      continue;
    }
    const robotsMeta = page.tags
      .filter(
        (t) =>
          t.name === "meta" &&
          ["robots", "googlebot"].includes(t.attrs.name?.toLowerCase()),
      )
      .map((t) => t.attrs.content ?? "");
    if (robotsMeta.some((c) => /\bnoindex\b/i.test(c))) {
      report.pass(
        pageRel,
        CHECK,
        `<meta name="robots"> carries noindex ("${robotsMeta.join('", "')}")`,
      );
    } else {
      report.fail(
        pageRel,
        CHECK,
        robotsMeta.length
          ? `<meta name="robots" content="${robotsMeta.join('", "')}"> lacks noindex`
          : '<meta name="robots" content="noindex"> is missing',
      );
    }

    const urlPath = `/${pageRel}`;
    if (listed) {
      if (listed.has(urlPath))
        report.fail(pageRel, CHECK, `listed in sitemap.xml despite noindex`);
      else report.pass(pageRel, CHECK, "not listed in sitemap.xml");
    }
    if (disallows) {
      const blocking = disallows.filter((r) =>
        robotsRuleMatches(r.path, urlPath),
      );
      if (blocking.length) {
        for (const r of blocking) {
          report.warn(
            pageRel,
            CHECK,
            `robots.txt "Disallow: ${r.path}" (User-agent: ${r.agents.join(", ") || "?"}) blocks crawling, so crawlers never see the noindex tag`,
          );
        }
      } else {
        report.pass(
          pageRel,
          CHECK,
          "crawlable in robots.txt (noindex can be seen)",
        );
      }
    }
  }

  if (sitemap === null)
    report.fail(
      "(site)",
      CHECK,
      "sitemap.xml not found; sitemap checks skipped",
    );
  if (robots === null)
    report.fail("(site)", CHECK, "robots.txt not found; robots checks skipped");
}

// String values anywhere inside parsed JSON-LD (raw text if it won't parse).
function jsonLdText(page) {
  const out = [];
  const walk = (v) => {
    if (typeof v === "string") out.push(v);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") Object.values(v).forEach(walk);
  };
  for (const s of page.scripts) {
    if ((s.attrs.type ?? "").trim().toLowerCase() !== "application/ld+json")
      continue;
    try {
      walk(JSON.parse(s.body));
    } catch {
      out.push(s.body);
    }
  }
  return normalizeText(out.join(" | "));
}

const SCANNED_ATTRS = [
  "content",
  "alt",
  "title",
  "aria-label",
  "placeholder",
  "value",
];

function checkRegressions(report, pageRel, page) {
  const CHECK = "regression";
  const sources = [
    { where: "text", text: page.documentText },
    {
      where: "attribute",
      text: normalizeText(
        page.tags
          .flatMap((t) => SCANNED_ATTRS.map((a) => t.attrs[a]))
          .filter(Boolean)
          .join(" | "),
      ),
    },
    { where: "JSON-LD", text: jsonLdText(page) },
  ];
  const legal = LEGAL_PAGES.has(path.posix.basename(pageRel));
  let hits = 0;

  for (const { label, re } of REGRESSION_PATTERNS) {
    for (const { where, text } of sources) {
      const matches = [...text.matchAll(re)];
      if (!matches.length) continue;
      hits++;
      const first = matches[0];
      const times = matches.length > 1 ? ` ×${matches.length}` : "";
      const msg = `"${label}" in ${where}${times}: ${snippet(text, first.index, first[0].length)}`;
      if (legal)
        report.warn(
          pageRel,
          CHECK,
          `${msg} (legal page: needs attorney review)`,
        );
      else report.fail(pageRel, CHECK, msg);
    }
  }
  if (!hits)
    report.pass(
      pageRel,
      CHECK,
      `none of ${REGRESSION_PATTERNS.length} retired phrases found`,
    );
}

function checkDisclosure(report, pageRel, page) {
  const CHECK = "sb37";
  const text = page.bodyText;

  if (ATTORNEY_RE.test(text))
    report.pass(pageRel, CHECK, 'visible body names "Michael Lehr"');
  else
    report.fail(pageRel, CHECK, 'visible body text never names "Michael Lehr"');

  if (OFFICE_RE.test(text))
    report.pass(pageRel, CHECK, "visible body gives the San Francisco office");
  else
    report.fail(
      pageRel,
      CHECK,
      'visible body text has neither "San Francisco" nor "One Sansome"',
    );

  const disclosureLink = page.bodyTags.some((t) => {
    if (t.name !== "a" || !t.attrs.href) return false;
    const resolved = resolveLocal(t.attrs.href, pageRel);
    return (
      resolved?.target &&
      DISCLOSURE_PAGES.has(path.posix.basename(resolved.target))
    );
  });
  if (disclosureLink)
    report.pass(
      pageRel,
      CHECK,
      "links to disclaimer.html / attorney-advertising.html",
    );
  else
    report.fail(
      pageRel,
      CHECK,
      "no link to disclaimer.html or attorney-advertising.html",
    );

  for (const re of GUARANTEE_PATTERNS) {
    for (const m of text.matchAll(re)) {
      const before = text.slice(Math.max(0, m.index - 30), m.index);
      if (NEGATION_BEFORE_RE.test(before)) continue;
      report.warn(
        pageRel,
        CHECK,
        `possible outcome guarantee "${m[0]}": ${snippet(text, m.index, m[0].length)}`,
      );
    }
  }
}

// ---------------------------------------------------------------------------
// Main

function listHtmlFiles(distDir) {
  return fs
    .readdirSync(distDir, { recursive: true, withFileTypes: true })
    .filter((d) => d.isFile() && d.name.toLowerCase().endsWith(".html"))
    .map((d) =>
      toPosix(
        path.relative(distDir, path.join(d.parentPath ?? d.path, d.name)),
      ),
    )
    .sort();
}

const COLOR = process.stdout.isTTY && !process.env.NO_COLOR;
const paint = (code, s) => (COLOR ? `\x1b[${code}m${s}\x1b[0m` : s);
const STATUS_STYLE = { PASS: "32", WARN: "33", FAIL: "31" };

function printReport(report, distDir, verbose) {
  console.log(`verify-dist: ${distDir}\n`);
  const files = [...report.byFile.keys()].sort((a, b) =>
    a === "(site)" ? 1 : b === "(site)" ? -1 : a.localeCompare(b),
  );
  for (const file of files) {
    const results = report.byFile.get(file);
    const c = { PASS: 0, WARN: 0, FAIL: 0 };
    for (const r of results) c[r.status]++;
    const badge = c.FAIL
      ? paint("31", "FAIL")
      : c.WARN
        ? paint("33", "WARN")
        : paint("32", "OK  ");
    console.log(
      `${badge} ${file}  (${c.PASS} pass, ${c.WARN} warn, ${c.FAIL} fail)`,
    );
    for (const r of results) {
      if (r.status === "PASS" && !verbose) continue;
      console.log(
        `     ${paint(STATUS_STYLE[r.status], r.status)} [${r.check}] ${r.message}`,
      );
    }
  }
  const t = report.totals();
  console.log(
    `\nTotal: ${paint("32", `${t.PASS} PASS`)}, ${paint("33", `${t.WARN} WARN`)}, ${paint("31", `${t.FAIL} FAIL`)} across ${files.length} files`,
  );
  console.log(
    t.FAIL ? paint("31", "Result: FAIL") : paint("32", "Result: PASS"),
  );
  return t;
}

export function verifyDist(distDir) {
  const report = new Report();
  const htmlFiles = listHtmlFiles(distDir);
  if (htmlFiles.length === 0) {
    report.fail(
      "(site)",
      "build",
      "no .html files found; is this a build directory?",
    );
    return report;
  }

  // A private page in _preview/ is checked under its public URL, because
  // preview-gate.php serves it there and the browser resolves its relative
  // links from there.
  const pages = new Map();
  const privateFiles = new Set();
  for (const rel of htmlFiles) {
    const served = rel.startsWith(`${PRIVATE_DIR}/`)
      ? rel.slice(PRIVATE_DIR.length + 1)
      : rel;
    if (served !== rel) privateFiles.add(served);
    pages.set(
      served,
      parsePage(fs.readFileSync(path.join(distDir, ...rel.split("/")), "utf8")),
    );
  }
  const htmlServed = [...pages.keys()].sort();

  const noindex = new Set(NOINDEX_PAGES);
  const indexable = htmlServed.filter(
    (rel) => !noindex.has(path.posix.basename(rel)) && !isGatedPage(rel),
  );

  for (const [rel, page] of pages) {
    checkLinks(report, rel, page, pages, distDir);
    checkJsonLd(report, rel, page);
    checkRegressions(report, rel, page);
    checkDisclosure(report, rel, page);
  }
  checkBuildArtifacts(report, distDir);
  checkSeo(report, indexable, pages, distDir);
  checkNoindexPages(report, pages, distDir);
  checkPrivatePreviews(report, pages, distDir, privateFiles);
  return report;
}

function main() {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(`verify-dist: ${err.message}\n\n${HELP}`);
    return 1;
  }
  if (opts.help) {
    console.log(HELP);
    return 0;
  }
  const distDir = path.resolve(opts.dir);
  if (!fs.existsSync(distDir) || !fs.statSync(distDir).isDirectory()) {
    console.error(
      `verify-dist: FAIL build directory not found: ${distDir} (run \`npm run build\` first)`,
    );
    return 1;
  }
  const totals = printReport(verifyDist(distDir), distDir, opts.verbose);
  return totals.FAIL > 0 ? 1 : 0;
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  process.exitCode = main();
}
