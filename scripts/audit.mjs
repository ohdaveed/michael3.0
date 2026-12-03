// Runs the link, accessibility and Lighthouse audits one after another against
// the production preview server, and keeps going when one fails so a single
// broken link does not hide the other two reports. Exits non-zero if any
// audit failed.
//
// Invoked by `npm run audit`, which builds the site and starts
// `vite preview` on :4173 (via start-server-and-test) before calling this.
// For a single audit, run `npm run links:check`, `a11y:check` or `lighthouse`.

import { spawnSync } from "node:child_process";

const AUDITS = ["links:run", "a11y:run", "lighthouse:run"];
const npm = process.platform === "win32" ? "npm.cmd" : "npm";

const results = AUDITS.map((script) => {
  console.log(`\n▶ npm run ${script}`);
  const { status } = spawnSync(npm, ["run", script], {
    stdio: "inherit",
    shell: process.platform === "win32",
  });
  return { script, ok: status === 0 };
});

console.log("\nAudit summary");
for (const { script, ok } of results) {
  console.log(`  ${ok ? "pass" : "FAIL"}  ${script}`);
}
console.log("  Lighthouse report: lighthouse-report.html");

process.exit(results.every((r) => r.ok) ? 0 : 1);
