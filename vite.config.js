import { defineConfig } from "vite";
import { resolve } from "path";
import { createHash } from "crypto";
import {
  readFileSync,
  writeFileSync,
  readdirSync,
  mkdirSync,
  copyFileSync,
  renameSync,
} from "fs";
import { ViteImageOptimizer } from "vite-plugin-image-optimizer";
import Beasties from "beasties";
import {
  TRUST_PACKAGE_PRICE,
  TRUST_PACKAGE_PRICE_DISPLAY,
  TRUST_PACKAGE_COUPLE_PRICE_DISPLAY,
  WILL_ONLY_PRICE,
  WILL_ONLY_PRICE_DISPLAY,
  POA_PRICE,
  POA_PRICE_DISPLAY,
  AHCD_PRICE,
  AHCD_PRICE_DISPLAY,
  TRUST_AMENDMENT_PRICE,
  TRUST_AMENDMENT_PRICE_DISPLAY,
  TRAVEL_FEE_DISPLAY,
  ADDITIONAL_DEED_PRICE_DISPLAY,
} from "./public/js/pricing.js";
import { REPLY_TIME } from "./public/js/reply-time.js";
import { CONSULT_MINUTES, MEETING_OPTIONS } from "./public/js/consultation.js";

// Base URL of the live site. Must match the canonical/og:url tags in every
// public/*.html page — see CLAUDE.md if the hostname ever changes.
const SITE_URL = "https://www.lehr-law.com/";

// Matches `<!--#include:partials/foo.html?KEY=value-->` in the page HTML and
// inlines the referenced partial, substituting any `{{KEY}}` placeholders it
// contains. Runs both in dev (per-request) and build (per emitted page),
// since Vite calls transformIndexHtml in both modes.
const INCLUDE_PATTERN = /<!--\s*#include:([^\s?]+)(?:\?([^\s]*))?\s*-->/g;

// Tokens substituted in every partial and page, without needing an include
// query param. Must be applied to partials BEFORE the unmatched-token
// cleanup below, or a token such as `{{REPLY_TIME}}` would be silently stripped to "".
const GLOBAL_TOKENS = {
  REPLY_TIME,
  CONSULT_MINUTES: String(CONSULT_MINUTES),
  MEETING_OPTIONS,
  TRUST_PACKAGE_PRICE: TRUST_PACKAGE_PRICE_DISPLAY,
  // Bare numbers for JSON-LD offer prices. Written quoted in the source
  // ("{{X_VALUE}}") so the script stays valid JSON for Prettier;
  // substituteGlobalTokens drops the quotes, emitting a JSON number.
  TRUST_PACKAGE_PRICE_VALUE: String(TRUST_PACKAGE_PRICE),
  WILL_ONLY_PRICE_VALUE: String(WILL_ONLY_PRICE),
  POA_PRICE_VALUE: String(POA_PRICE),
  AHCD_PRICE_VALUE: String(AHCD_PRICE),
  TRUST_AMENDMENT_PRICE_VALUE: String(TRUST_AMENDMENT_PRICE),
  TRUST_PACKAGE_COUPLE_PRICE: TRUST_PACKAGE_COUPLE_PRICE_DISPLAY,
  WILL_ONLY_PRICE: WILL_ONLY_PRICE_DISPLAY,
  POA_PRICE: POA_PRICE_DISPLAY,
  AHCD_PRICE: AHCD_PRICE_DISPLAY,
  TRUST_AMENDMENT_PRICE: TRUST_AMENDMENT_PRICE_DISPLAY,
  TRAVEL_FEE: TRAVEL_FEE_DISPLAY,
  ADDITIONAL_DEED_PRICE: ADDITIONAL_DEED_PRICE_DISPLAY,
};

function substituteGlobalTokens(html) {
  let out = html;
  for (const [key, value] of Object.entries(GLOBAL_TOKENS)) {
    if (key.endsWith("_VALUE")) {
      out = out.replaceAll(`"{{${key}}}"`, value);
    }
    // Tokens land inside HTML attribute values (href), so escape "&" to
    // keep the emitted markup valid; browsers decode &amp; back to &.
    out = out.replaceAll(`{{${key}}}`, value.replaceAll("&", "&amp;"));
  }
  return out;
}

function htmlIncludePlugin() {
  return {
    name: "html-include",
    transformIndexHtml(html) {
      const withIncludes = html.replace(
        INCLUDE_PATTERN,
        (match, file, query) => {
          let partial = readFileSync(
            resolve(import.meta.dirname, "public", file),
            "utf-8",
          );
          const params = new URLSearchParams(query ?? "");
          for (const [key, value] of params) {
            partial = partial.replaceAll(`{{${key}}}`, value);
          }
          partial = substituteGlobalTokens(partial);
          return partial.replace(/\{\{[A-Z_]+\}\}/g, "");
        },
      );
      return versionStaticImages(substituteGlobalTokens(withIncludes));
    },
  };
}

// Apache serves 404.html (ErrorDocument) at whatever path was requested, so a
// relative href from the shared partials would resolve under /a/b/ for a miss
// at /a/b/missing. Make every relative URL on that one page root-absolute.
// __VITE_ASSET__ placeholders are skipped: Vite adds the base to those itself.
const RELATIVE_URL =
  /\b(href|src)="(?![a-z][a-z0-9+.-]*:|\/|#|\{|__VITE_)([^"]*)"/gi;
function notFoundLinksPlugin() {
  return {
    name: "not-found-root-links",
    transformIndexHtml(html, ctx) {
      if (!ctx.path.endsWith("/404.html")) return html;
      return html.replace(RELATIVE_URL, (m, attr, url) => `${attr}="/${url}"`);
    },
  };
}

// Images referenced only inside partials (nav.html, footer.html), as a
// plain JSON-LD string, or via absolute og:image/twitter:image URLs (not an
// actual tag attribute) are never seen by Vite's own asset-reference scan,
// so they don't get bundled/copied automatically. Copy them into the build
// output directly so /images/<name> resolves on the live site.
const STATIC_IMAGES = [
  "logo-mark.svg",
  "logo-mark-square.png",
  "michael-lehr.webp",
  // 1200×630 social share card used by every page's og:image/twitter:image.
  "og-card.jpg",
];

// A STATIC_IMAGES file keeps its name across deploys, so .htaccess can only
// cache it for a week. Where a page loads one through a src attribute (the
// nav and footer logo), add ?v=<content hash>: a changed file gets a new URL,
// and .htaccess caches a versioned URL for a year, like Vite's hashed assets.
// Absolute URLs (JSON-LD, og:image) are left alone.
const STATIC_IMAGE_VERSIONS = Object.fromEntries(
  STATIC_IMAGES.map((file) => [
    file,
    createHash("sha256")
      .update(readFileSync(resolve(import.meta.dirname, "public/images", file)))
      .digest("hex")
      .slice(0, 8),
  ]),
);
const STATIC_IMAGE_SRC = /\bsrc="(\/?images\/([^"?#]+))"/g;
function versionStaticImages(html) {
  return html.replace(STATIC_IMAGE_SRC, (match, url, file) =>
    STATIC_IMAGE_VERSIONS[file]
      ? `src="${url}?v=${STATIC_IMAGE_VERSIONS[file]}"`
      : match,
  );
}

function staticImagesPlugin() {
  return {
    name: "static-images",
    writeBundle() {
      const outDir = resolve(import.meta.dirname, "dist/images");
      mkdirSync(outDir, { recursive: true });
      for (const file of STATIC_IMAGES) {
        copyFileSync(
          resolve(import.meta.dirname, "public/images", file),
          resolve(outDir, file),
        );
      }
    },
  };
}

// The one stylesheet blocked first paint until it had downloaded (Lighthouse
// "render-blocking requests", ~560 ms on mobile). Beasties inlines, per page,
// the rules that match that page's markup and loads the full stylesheet
// without blocking, so the page paints from the HTML response alone.
// "media" loads it as media="print" and swaps to "all" from an inline onload
// handler (allowed by the CSP's script-src 'unsafe-inline'), with a
// <noscript> <link> for visitors without scripts.
// allowRules keeps rules whose selectors only match once a script has run:
// html.js (head-analytics.html) hides .animate content, scroll-reveal.js,
// nav.js and sticky-cta.js add .visible and .scrolled, nav.js marks the
// current page with aria-current, and section-subnav.js adds .active.
// Without them, the first paint could differ from the fully styled page.
// Runs before previewGatePlugin moves the private pages into _preview/.
function criticalCssPlugin() {
  return {
    name: "critical-css",
    apply: "build",
    writeBundle: {
      sequential: true,
      order: "pre",
      async handler(outputOptions) {
        const outDir = outputOptions.dir;
        const beasties = new Beasties({
          path: outDir,
          publicPath: "/",
          preload: "media",
          noscriptFallback: true,
          // Keep the @font-face rules inline so text paints in Fraunces and
          // Lexend, not a fallback that swaps (and shifts) once the full
          // stylesheet lands. Every page already preloads the three files.
          inlineFonts: true,
          preloadFonts: false,
          allowRules: [
            /\.js\b/,
            /\.visible\b/,
            /\.scrolled\b/,
            /\.active\b/,
            /aria-current/,
          ],
          logLevel: "warn",
        });
        for (const file of readdirSync(outDir).filter((f) =>
          f.endsWith(".html"),
        )) {
          const path = resolve(outDir, file);
          writeFileSync(
            path,
            await beasties.process(readFileSync(path, "utf-8")),
          );
        }
      },
    },
  };
}

// Vite's public-dir copy is unused here (root is already public/), so the
// Apache config would never reach dist/ and the live site ran without its
// redirects and headers. Copy it so every deploy ships the current rules.
function htaccessPlugin() {
  return {
    name: "htaccess",
    writeBundle() {
      copyFileSync(
        resolve(import.meta.dirname, "public/.htaccess"),
        resolve(import.meta.dirname, "dist/.htaccess"),
      );
    },
  };
}

// llms.txt (see https://llmstxt.org) tells AI agents/LLM crawlers what the
// site is and which pages matter, in the same spirit as sitemap.xml for
// search engines. Per-page entries are pulled from each page's own <title>
// and <meta name="description"> at build time rather than hand-duplicated
// here, so they can't drift out of sync the way the CLAUDE.md canonical-URL
// warning describes for other generated artifacts.
const LLMS_INTRO = `# Michael Lehr, Attorney at Law

> Estate planning law practice in San Francisco's Financial District: Living Trusts, Wills, Powers of Attorney, Advance Health Care Directives, Probate Administration, Trust Administration and incapacity planning for individuals and families. Complimentary initial consultations.

Michael Lehr is a California attorney (State Bar of California #235888; J.D., New College of California School of Law; 20+ years' experience). Clients work with Michael directly, not a rotating associate. This is attorney advertising; site content is general information, not legal advice, and reading it does not create an attorney-client relationship.

## Key facts

- Office: One Sansome Street, Suite 1400, San Francisco, CA 94104
- Phone: +1-415-800-1795
- Email: michael@lehr-law.com (usually replies within ${REPLY_TIME})
- Request a complimentary consultation: ${SITE_URL}contact.html#message
- Hours: Tuesday through Sunday, 10 AM to 7 PM Pacific
- Meetings: by ${MEETING_OPTIONS}; evening and weekend appointments available at no extra charge
- Fees (as stated on the site; a fee agreement is signed before work begins):
  - Complete Living Trust Package: starting at ${TRUST_PACKAGE_PRICE_DISPLAY} for an individual and ${TRUST_PACKAGE_COUPLE_PRICE_DISPLAY} for a couple (revocable living trust, pour-over will, powers of attorney, health care directive, HIPAA releases, and one deed transfer); each additional deed: ${ADDITIONAL_DEED_PRICE_DISPLAY}; businesses or custom clauses can add cost
  - Will only: ${WILL_ONLY_PRICE_DISPLAY}; Power of Attorney: ${POA_PRICE_DISPLAY}; Advance Health Care Directive: ${AHCD_PRICE_DISPLAY}; Trust Amendment: ${TRUST_AMENDMENT_PRICE_DISPLAY}; Trust Restatement: upon consultation; fees vary depending on the scope and complexity of the legal services required
  - Probate Administration: fees set by statute (California Probate Code sections 10800 and 10810: 4% of the first $100,000, 3% of the next $100,000, 2% of the next $800,000, 1% of the next $9,000,000, 0.5% of the next $15,000,000, for the attorney and the executor each, on the gross estate value)
  - Trust Administration: quoted after a complimentary consultation
  - Hospital and bedside travel for ill or hospitalized clients within 10 miles of San Francisco: ${TRAVEL_FEE_DISPLAY} flat fee, once a fee agreement is signed; the consultation itself starts by phone
`;

// Curated reading order for the primary pages; anything else indexed
// (present but not listed here) still gets appended automatically further
// down so a future new page is never silently dropped from llms.txt.
const AI_CRAWLERS = [
  "OAI-SearchBot",
  "ChatGPT-User",
  "GPTBot",
  "Claude-SearchBot",
  "Claude-User",
  "ClaudeBot",
  "PerplexityBot",
  "Google-Extended",
  "Applebot-Extended",
  "CCBot",
];

const LLMS_PAGE_ORDER = [
  "index.html",
  "about.html",
  "services.html",
  "estate-planning.html",
  "living-trusts.html",
  "probate.html",
  "trust-administration.html",
  "bay-area-virtual.html",
  "process.html",
  "results.html",
  "faq.html",
  "what-to-expect.html",
  "contact.html",
];
const LLMS_OPTIONAL_PAGES = [
  "privacy-policy.html",
  "disclaimer.html",
  "attorney-advertising.html",
];
const LLMS_LABEL_OVERRIDES = { "index.html": "Home" };

// llms.txt is Markdown, not HTML, so entities like "&amp;" from a page's
// <title> must be decoded rather than passed through literally.
const HTML_ENTITIES = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
};

function decodeEntities(text) {
  return text.replace(/&(amp|lt|gt|quot|#39);/g, (m) => HTML_ENTITIES[m]);
}

function extractTag(html, regex) {
  const match = html.match(regex);
  return match ? decodeEntities(match[1].replace(/\s+/g, " ").trim()) : "";
}

function llmsPageEntry(file, outDir) {
  const html = readFileSync(resolve(outDir, file), "utf-8");
  const title = extractTag(html, /<title>([\s\S]*?)<\/title>/);
  const description = extractTag(
    html,
    /<meta\s+name="description"\s+content="([^"]*)"/,
  );
  const label = LLMS_LABEL_OVERRIDES[file] ?? title.split("|")[0].trim();
  const loc = file === "index.html" ? SITE_URL : `${SITE_URL}${file}`;
  return `- [${label}](${loc}): ${description}`;
}

// Emits sitemap.xml, robots.txt, and llms.txt into the build output.
// Replaces vite-plugin-sitemap, which strips the ".html" extension from
// every URL — the Bluehost host serves the pages only at their ".html"
// paths (no rewrites), so extension-less sitemap entries 404 and
// contradict each page's canonical tag. URLs here must stay in the same
// form as the <link rel="canonical"> tags.
// noindex pages a visitor only reaches after a form or booking.
// advance-health-care-directive.html is a private preview behind a login in
// public/.htaccess until Michael approves it; remove it here when it goes public.
// preview-*.html files are drafts of public pages behind the same login (one
// <FilesMatch> block in public/.htaccess). Every one found is built and kept
// noindex, so adding or deleting a preview needs no edit here.
const PREVIEW_PAGES = readdirSync(resolve(import.meta.dirname, "public"))
  .filter((f) => /^preview-[a-z0-9-]+\.html$/.test(f))
  .sort();
const NOINDEX_PAGES = [
  "thank-you.html",
  "booking-confirmed.html",
  "404.html",
  "advance-health-care-directive.html",
  "preventing-will-trust-contests.html",
  ...PREVIEW_PAGES,
];

// Private pages: the guide while Michael reviews it, and every preview-*.html
// draft. After the rest of the build has written dist/, this moves each one
// into dist/_preview/, which denies all web access, and adds the sign-in form
// (preview-login.php) and the gate (preview-gate.php) that serves them to a
// signed-in session. public/.htaccess rewrites their public URLs to the gate.
// In dev and `vite preview`, they are served directly, with no sign-in.
const PRIVATE_PAGES = [
  "advance-health-care-directive.html",
  "preventing-will-trust-contests.html",
  ...PREVIEW_PAGES,
];

const PRIVATE_URL_RE =
  /^\/((?:preview-[a-z0-9-]+|advance-health-care-directive|preventing-will-trust-contests)\.html)([?#].*)?$/;

function previewGatePlugin() {
  return {
    name: "preview-gate",
    // `vite preview` (CI's E2E server and the audits) has no PHP, so serve
    // each private page at its public URL with no sign-in, as dev does.
    configurePreviewServer(server) {
      server.middlewares.use((req, _res, next) => {
        const m = req.url?.match(PRIVATE_URL_RE);
        if (m && PRIVATE_PAGES.includes(m[1])) {
          req.url = `/_preview/${m[1]}${m[2] ?? ""}`;
        }
        next();
      });
    },
    writeBundle: {
      sequential: true,
      order: "post",
      handler(outputOptions) {
        const outDir = outputOptions.dir;
        const privateDir = resolve(outDir, "_preview");
        mkdirSync(privateDir, { recursive: true });
        for (const page of PRIVATE_PAGES) {
          renameSync(resolve(outDir, page), resolve(privateDir, page));
        }
        writeFileSync(
          resolve(privateDir, ".htaccess"),
          "# Private pages, served only by preview-gate.php to a signed-in session.\nRequire all denied\n",
        );
        copyFileSync(
          resolve(import.meta.dirname, "public/preview-lib.php"),
          resolve(privateDir, "lib.php"),
        );
        // The favicons under their own names too, besides the hashed copies
        // in assets/: the sign-in page is PHP, outside the bundle, so it
        // links /favicon.svg, and browsers ask for /favicon.ico by name.
        for (const file of [
          "preview-login.php",
          "preview-gate.php",
          "favicon.svg",
          "favicon.ico",
        ]) {
          copyFileSync(
            resolve(import.meta.dirname, "public", file),
            resolve(outDir, file),
          );
        }
      },
    },
  };
}

function seoFilesPlugin() {
  return {
    name: "seo-files",
    writeBundle(outputOptions) {
      const outDir = outputOptions.dir ?? resolve(import.meta.dirname, "dist");
      const htmlFiles = readdirSync(outDir)
        .filter((f) => f.endsWith(".html"))
        .filter((f) => !NOINDEX_PAGES.includes(f)) // keep out of the sitemap/llms.txt
        .sort();
      const pages = htmlFiles.map((f) =>
        f === "index.html" ? SITE_URL : `${SITE_URL}${f}`,
      );
      const urlset = pages
        .map((loc) => `  <url>\n    <loc>${loc}</loc>\n  </url>`)
        .join("\n");
      writeFileSync(
        resolve(outDir, "sitemap.xml"),
        `<?xml version="1.0" encoding="UTF-8"?>\n` +
          `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
          `${urlset}\n</urlset>\n`,
      );
      writeFileSync(
        resolve(outDir, "robots.txt"),
        [
          "# Public marketing site: search and AI crawlers are welcome.",
          ...AI_CRAWLERS.map((bot) => `User-agent: ${bot}`),
          "Allow: /",
          "",
          "User-agent: *",
          "Allow: /",
          "",
          `Sitemap: ${SITE_URL}sitemap.xml`,
          "",
        ].join("\n"),
      );

      const optionalFiles = LLMS_OPTIONAL_PAGES.filter((f) =>
        htmlFiles.includes(f),
      );
      const mainFiles = [
        ...LLMS_PAGE_ORDER.filter((f) => htmlFiles.includes(f)),
        ...htmlFiles.filter(
          (f) => !LLMS_PAGE_ORDER.includes(f) && !optionalFiles.includes(f),
        ),
      ];
      const mainSection = mainFiles
        .map((f) => llmsPageEntry(f, outDir))
        .join("\n");
      const optionalSection = optionalFiles
        .map((f) => llmsPageEntry(f, outDir))
        .join("\n");
      writeFileSync(
        resolve(outDir, "llms.txt"),
        `${LLMS_INTRO}\n## Pages\n\n${mainSection}\n\n## Optional\n\n${optionalSection}\n`,
      );
    },
  };
}

export default defineConfig({
  root: "public",
  plugins: [
    htmlIncludePlugin(),
    notFoundLinksPlugin(),
    staticImagesPlugin(),
    htaccessPlugin(),
    criticalCssPlugin(),
    previewGatePlugin(),
    ViteImageOptimizer({
      png: {
        quality: 80,
      },
      jpeg: {
        quality: 80,
      },
      jpg: {
        quality: 80,
      },
      webp: {
        quality: 80,
      },
      svg: {
        multipass: true,
      },
    }),
    seoFilesPlugin(),
  ],
  build: {
    outDir: "../dist",
    emptyOutDir: true,
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, "public/index.html"),
        notFound: resolve(import.meta.dirname, "public/404.html"),
        contact: resolve(import.meta.dirname, "public/contact.html"),
        about: resolve(import.meta.dirname, "public/about.html"),
        faq: resolve(import.meta.dirname, "public/faq.html"),
        services: resolve(import.meta.dirname, "public/services.html"),
        estatePlanning: resolve(
          import.meta.dirname,
          "public/estate-planning.html",
        ),
        livingTrusts: resolve(import.meta.dirname, "public/living-trusts.html"),
        preventingWillTrustContests: resolve(
          import.meta.dirname,
          "public/preventing-will-trust-contests.html",
        ),
        advanceHealthCareDirective: resolve(
          import.meta.dirname,
          "public/advance-health-care-directive.html",
        ),
        probate: resolve(import.meta.dirname, "public/probate.html"),
        trustAdministration: resolve(
          import.meta.dirname,
          "public/trust-administration.html",
        ),
        bayAreaVirtual: resolve(
          import.meta.dirname,
          "public/bay-area-virtual.html",
        ),
        process: resolve(import.meta.dirname, "public/process.html"),
        results: resolve(import.meta.dirname, "public/results.html"),
        thankYou: resolve(import.meta.dirname, "public/thank-you.html"),
        bookingConfirmed: resolve(
          import.meta.dirname,
          "public/booking-confirmed.html",
        ),
        whatToExpect: resolve(
          import.meta.dirname,
          "public/what-to-expect.html",
        ),
        privacyPolicy: resolve(
          import.meta.dirname,
          "public/privacy-policy.html",
        ),
        disclaimer: resolve(import.meta.dirname, "public/disclaimer.html"),
        attorneyAdvertising: resolve(
          import.meta.dirname,
          "public/attorney-advertising.html",
        ),
        ...Object.fromEntries(
          PREVIEW_PAGES.map((f) => [
            f.replace(/\.html$/, ""),
            resolve(import.meta.dirname, "public", f),
          ]),
        ),
      },
    },
  },
});
