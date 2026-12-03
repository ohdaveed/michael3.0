"use strict";

// Manage the Calendly webhook subscription that feeds /webhooks/calendly.
// Calendly has no UI for webhooks, so this replaces the old "Integrations →
// Webhooks" steps. Run it from your own machine; it only talks to Calendly.
//
// Needs a Calendly personal access token (Profile menu → Developer →
// Personal access tokens) with the webhooks:read and webhooks:write scopes,
// in CALENDLY_TOKEN. Organization scope (the default)
// needs the token owner to be a Calendly organization owner or admin; pass
// --scope=user otherwise.
//
// Usage:
//   node scripts/calendly-webhook.js list
//   node scripts/calendly-webhook.js create https://<host>/webhooks/calendly
//   node scripts/calendly-webhook.js delete <subscription-uuid-or-uri>
//
// `create` signs deliveries with CALENDLY_WEBHOOK_SIGNING_KEY if it is set;
// otherwise it generates a key and prints it once. Either way, the server
// must have the same value in its CALENDLY_WEBHOOK_SIGNING_KEY variable or
// it rejects every delivery.

const crypto = require("node:crypto");
const {
  createCalendlyWebhooksClient,
  CalendlyApiError,
} = require("../lib/calendly-webhooks");

// console, not pino: this is an operator-facing CLI (see send-lead-ack.js).
const out = (line = "") => console.log(line);

function usage(code = 1) {
  console.error(
    [
      "Usage:",
      "  node scripts/calendly-webhook.js list [--scope=user]",
      "  node scripts/calendly-webhook.js create <https-url> [--scope=user]",
      "  node scripts/calendly-webhook.js delete <uuid-or-uri>",
      "",
      "Set CALENDLY_TOKEN to a personal access token with webhooks:read and webhooks:write.",
    ].join("\n"),
  );
  process.exit(code);
}

async function main() {
  const args = process.argv.slice(2);
  const scopeArg = args.find((a) => a.startsWith("--scope="));
  const scope = scopeArg ? scopeArg.split("=")[1] : "organization";
  const [command, target] = args.filter((a) => !a.startsWith("--"));

  if (!["list", "create", "delete"].includes(command)) usage();
  if (!["organization", "user"].includes(scope)) usage();
  if (!process.env.CALENDLY_TOKEN) {
    console.error("CALENDLY_TOKEN is not set.");
    usage();
  }

  const client = createCalendlyWebhooksClient({
    token: process.env.CALENDLY_TOKEN,
  });
  const { user, organization } = await client.whoAmI();

  if (command === "list") {
    const subs = await client.list({ organization, user, scope });
    if (subs.length === 0) {
      out(`No ${scope}-scope webhook subscriptions.`);
      return;
    }
    for (const s of subs) {
      out(`${s.state.padEnd(8)} ${s.callback_url}`);
      out(`         events: ${s.events.join(", ")}`);
      out(`         uri:    ${s.uri}`);
      if (s.retry_started_at)
        out(`         retrying since ${s.retry_started_at}`);
    }
    return;
  }

  if (command === "create") {
    if (!target) usage();
    const provided = process.env.CALENDLY_WEBHOOK_SIGNING_KEY;
    const signingKey = provided || crypto.randomBytes(32).toString("hex");
    const created = await client.create({
      url: target,
      signingKey,
      organization,
      user,
      scope,
    });
    out(`Created (${created.state}): ${created.callback_url}`);
    out(`uri: ${created.uri}`);
    if (provided) {
      out("Signed with CALENDLY_WEBHOOK_SIGNING_KEY from your environment.");
    } else {
      out("");
      out("Signing key (shown once; Calendly will not show it again):");
      out(`  ${signingKey}`);
      out("Set it as CALENDLY_WEBHOOK_SIGNING_KEY on the server and redeploy.");
    }
    return;
  }

  if (!target) usage();
  await client.remove(target);
  out(`Deleted ${target}`);
}

main().catch((err) => {
  if (err instanceof CalendlyApiError && err.status === 409) {
    console.error(
      `${err.message}\nA subscription for this URL already exists. Run \`list\`, and \`delete\` it first if it is stale.`,
    );
  } else if (err instanceof CalendlyApiError && err.status === 403) {
    console.error(
      `${err.message}\nOrganization scope needs a Calendly owner or admin token. Try --scope=user.`,
    );
  } else {
    console.error(err.message);
  }
  process.exit(1);
});
