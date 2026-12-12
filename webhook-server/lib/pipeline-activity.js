"use strict";

const { createGraphClient } = require("./graph-client");

// Client for the `Pipeline Activity` SharePoint list (client-pipeline.md
// §4.2) — the append-only audit trail and idempotency ledger. The stage
// engine checks EventKey here before acting and records every outcome.
//
// FIELDS maps our names to the list's internal column names, verified
// against the live list's GET /sites/{site}/lists/{list}/columns on
// 2026-07-26 — correct them here if the list ever changes. The
// pipeline-item reference is the §4.2 lookup column (internal name
// `PipelineItem`), written via Graph's `<Field>LookupId` form, which
// takes the referenced item's numeric list-item id.
const FIELDS = {
  title: "Title",
  pipelineItemId: "PipelineItemLookupId",
  eventType: "EventType",
  eventSource: "EventSource",
  eventTimestamp: "EventTimestamp",
  actorOrFlow: "ActorOrFlow",
  eventKey: "EventKey",
  summary: "Summary",
  outcome: "Outcome",
  errorDetails: "ErrorDetails",
};

const GRAPH_ORIGIN = "https://graph.microsoft.com/v1.0";

function createPipelineActivityClient({
  graphClient = createGraphClient(),
  siteId = process.env.SHAREPOINT_SITE_ID,
  listId = process.env.SHAREPOINT_ACTIVITY_LIST_ID,
} = {}) {
  async function findSuccessByEventKey(eventKey) {
    const escapedKey = eventKey.replace(/'/g, "''");
    const filterValue = `fields/${FIELDS.eventKey} eq '${escapedKey}' and fields/${FIELDS.outcome} eq 'Success'`;
    // encodeURIComponent (not URLSearchParams) — see lib/sharepoint.js for
    // why (`+` vs `%20` round-tripping).
    const encodedFilter = encodeURIComponent(filterValue);
    let path = `/sites/${siteId}/lists/${listId}/items?expand=fields&$filter=${encodedFilter}`;
    for (;;) {
      const data = await graphClient.graphFetch(path, {
        method: "GET",
        headers: { Prefer: "HonorNonIndexedQueriesWarningMayFailRandomly" },
      });
      if (data.value && data.value.length > 0) {
        return data.value[0];
      }
      if (data["@odata.nextLink"]) {
        path = data["@odata.nextLink"].replace(GRAPH_ORIGIN, "");
      } else {
        return null;
      }
    }
  }

  async function listRecentFailedActivities(sinceIso) {
    const escapedSince = String(sinceIso).replace(/'/g, "''");
    const filterValue = `fields/${FIELDS.outcome} eq 'Failed' and fields/${FIELDS.eventTimestamp} ge '${escapedSince}'`;
    const encodedFilter = encodeURIComponent(filterValue);
    const items = [];
    let path = `/sites/${siteId}/lists/${listId}/items?expand=fields&$filter=${encodedFilter}&$top=200`;
    for (;;) {
      const data = await graphClient.graphFetch(path, {
        method: "GET",
        headers: { Prefer: "HonorNonIndexedQueriesWarningMayFailRandomly" },
      });
      items.push(...(data.value || []));
      if (data["@odata.nextLink"]) {
        path = data["@odata.nextLink"].replace(GRAPH_ORIGIN, "");
      } else {
        break;
      }
    }
    return items.sort((a, b) => {
      const ta = Date.parse(
        (a.fields && a.fields[FIELDS.eventTimestamp]) || "",
      );
      const tb = Date.parse(
        (b.fields && b.fields[FIELDS.eventTimestamp]) || "",
      );
      return (Number.isNaN(tb) ? 0 : tb) - (Number.isNaN(ta) ? 0 : ta);
    });
  }

  async function recordActivity({
    pipelineItemId = null,
    eventType,
    eventKey,
    summary,
    outcome,
    errorDetails = "",
    actorOrFlow = "stage-engine",
  }) {
    const fields = {
      [FIELDS.title]: summary,
      [FIELDS.eventType]: eventType,
      [FIELDS.eventSource]: "webhook-server",
      [FIELDS.eventTimestamp]: new Date().toISOString(),
      [FIELDS.actorOrFlow]: actorOrFlow,
      [FIELDS.eventKey]: eventKey,
      [FIELDS.summary]: summary,
      [FIELDS.outcome]: outcome,
      [FIELDS.errorDetails]: errorDetails,
    };
    if (
      pipelineItemId !== null &&
      pipelineItemId !== undefined &&
      pipelineItemId !== ""
    ) {
      fields[FIELDS.pipelineItemId] = Number(pipelineItemId);
    }
    return graphClient.graphFetch(`/sites/${siteId}/lists/${listId}/items`, {
      method: "POST",
      body: JSON.stringify({ fields }),
    });
  }

  return {
    findSuccessByEventKey,
    listRecentFailedActivities,
    recordActivity,
  };
}

module.exports = { createPipelineActivityClient };
