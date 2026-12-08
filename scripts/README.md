# scripts/

## `verify-dist.mjs`: post-build validator

Checks the Vite output in `dist/` before it is uploaded to Bluehost. It has no
dependencies (only `node:fs`, `node:path`, `node:url`), so it runs straight
after a build without an install step:

```bash
npm run build
node scripts/verify-dist.mjs              # validates ./dist
node scripts/verify-dist.mjs --dir out    # validates another build directory
node scripts/verify-dist.mjs --verbose    # also lists every PASS
```

Exit code: **1** if any check FAILs, or if the directory is missing or holds no
`.html` files. Otherwise **0**, even when there are WARNs. That makes it usable
as a pre-deploy gate in GitHub Actions. Set `NO_COLOR=1` for plain output.

### What it checks

Every `.html` file in the build, plus the required root and static build
artifacts (`.htaccess`, `robots.txt`, `sitemap.xml`, `llms.txt`, and
`images/<STATIC_IMAGES>`).

| Check        | Rule                                                                                                                                                                                                                                                                                                                                                                                                                         | Level                                           |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| `artifacts`  | `.htaccess`, `robots.txt`, `sitemap.xml`, `llms.txt`, and the four `STATIC_IMAGES` files under `images/` (`logo-mark.svg`, `logo-mark-square.png`, `michael-lehr.webp`, `og-card.jpg`) exist in `dist/` and are non-empty.                                                                                                                                                                                                   | FAIL                                            |
| `links`      | Every local `href`/`src`/`srcset`/`poster` (`<a>`, `<link>`, `<img>`, `<script>`, `<source>` …) resolves to a file in the build. Every `#fragment`, same-page or cross-page, matches an `id` (or `<a name>`) on the target page. Query strings are ignored. `tel:`, `mailto:`, external URLs and a bare `#` are skipped.                                                                                                     | FAIL                                            |
| `json-ld`    | Each `<script type="application/ld+json">` parses, and each root has `@context` and `@type`. With `@graph`, every graph node needs a `@type`.                                                                                                                                                                                                                                                                                | FAIL                                            |
| `seo`        | Indexable pages (everything except the three in `NOINDEX_PAGES`: `thank-you.html`, `booking-confirmed.html` and `404.html`): a non-empty `<title>` and `<meta name="description">`, each unique across those pages, and exactly one `<link rel="canonical">` on `https://www.lehr-law.com/` that points at a page in the build. A canonical pointing at a _different_ page is a WARN.                                        | FAIL / WARN                                     |
| `noindex`    | `thank-you.html`, `booking-confirmed.html` and `404.html` carry `noindex` in `<meta name="robots">` and are not listed in `sitemap.xml` (`sitemap.xml` and `robots.txt` must exist). A `robots.txt` `Disallow:` that matches any noindex page is a WARN, because a crawler that is blocked never sees the `noindex`. A post-action page that is missing from the build is a WARN.                                            | FAIL / WARN                                     |
| `regression` | Retired wording, matched case-insensitively: `elder law`, `public benefits`, `abuse prevention`, `google meet`, `45-60`/`45–60`, `60 minutes`, `5,980`, `fee floor`, `statutory minimum`. Scans visible text, the `content`/`alt`/`title`/`aria-label`/`placeholder`/`value` attributes, and JSON-LD strings.                                                                                                                | WARN on the 3 legal pages, FAIL everywhere else |
| `sb37`       | California attorney-advertising basics on every page, including post-action pages. The visible body names `Michael Lehr`, gives `San Francisco` or `One Sansome`, and links to `disclaimer.html` or `attorney-advertising.html`. Outcome-guarantee phrases (`guarantee results`, `guaranteed outcome`, `we guarantee`) are flagged unless a negation comes right before them (`not`, `no`, `never`, `cannot`, `does not` …). | FAIL; guarantee phrases WARN                    |

The legal pages are `privacy-policy.html`, `disclaimer.html` and
`attorney-advertising.html`. The attorney controls their wording, so hits there
are flagged for review and don't block unrelated deploys.

`conservatorship` and `long-term care` are deliberately left off the list. The
current copy uses both on purpose: powers of attorney let a family avoid a
conservatorship, and the Medi-Cal FAQ says Michael does not handle Medi-Cal
eligibility planning.

### How matching works

- **Text is normalized before matching.** HTML entities are decoded and all
  whitespace collapses to single spaces. Prettier line wraps and `&ndash;`
  therefore can't hide a phrase, e.g. `Elder⏎    Law` or `45&ndash;60`.
- **Numeric patterns have digit boundaries.** `5,980` does not match
  `$15,980`.
- **The `sb37` checks read only the rendered `<body>`.** Scripts, styles and
  comments are stripped first. JSON-LD and `<head>` metadata always name the
  firm, so if the scan counted them, a page whose footer had lost the disclosure
  would still pass.
- **Tags are parsed independently of attribute order and line breaks.** Both
  `<link href=… rel="canonical">` and a tag spread over several lines are found.
- **The parser is regex-based.** That is enough for this site's own Vite output.
  It is not a general HTML parser.

### Known gaps

- Only HTML is scanned for regression strings. Wording that a bundled script
  renders at runtime (`dist/assets/*.js`, for example from
  `public/js/consultation.js` or `product-contract.json`) is not checked.
- A fragment target that JavaScript creates at runtime would be reported as
  missing. None exists today.
- Absolute same-site URLs in `og:image`/`twitter:image`/JSON-LD are not
  resolved against `dist/`.

### Tests

```bash
node --test scripts/verify-dist.test.mjs
```

Each case writes a small fake build into a temp directory and runs the
validator on it, asserting on the report and the exit code. The cases cover the
failure paths a clean build never reaches: broken links, anchors and assets;
invalid JSON-LD; duplicate or missing SEO tags; noindex, sitemap and robots
problems; WARN-versus-FAIL for regression hits; SB 37 gaps; and the
guarantee-negation rule; and missing or empty required build artifacts. Wired
into `.github/workflows/ci.yml` alongside `verify-dist.mjs --dir dist`.

## Other scripts

- `audit.mjs`: linkinator, pa11y and Lighthouse against a served build (`npm run audit`).
- `hours/`: billable-hours reporting (see `docs/hours/`).
