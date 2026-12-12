"use strict";

const { createGraphClient } = require("./graph-client");

const SITE_ID = process.env.SHAREPOINT_SITE_ID;
const LIST_ID = process.env.SHAREPOINT_LIST_ID;

// Closed stages are excluded from "open item" matching — a matter in any
// of these stages is done and shouldn't receive further intake updates.
// "Consult Cancelled" is deliberately NOT in this list: a cancelled
// consult can still be rebooked, so the row stays open.
const CLOSED_STAGES = ["Complete", "Declined", "Not a Fit", "No Response"];

function createSharepointClient({ graphClient = createGraphClient() } = {}) {
  const GRAPH_ORIGIN = "https://graph.microsoft.com/v1.0";

  async function findOpenItemByEmail(email) {
    const escapedEmail = email.replace(/'/g, "''");
    const closedFilter = CLOSED_STAGES.map(
      (s) => `fields/Stage ne '${s}'`,
    ).join(" and ");
    const filterValue = `fields/Email eq '${escapedEmail}' and ${closedFilter}`;
    // encodeURIComponent (not URLSearchParams) — URLSearchParams encodes
    // spaces as `+`, which callers' decodeURIComponent-based path
    // inspection cannot reverse (only %20 round-trips correctly).
    const encodedFilter = encodeURIComponent(filterValue);
    const items = [];
    let path = `/sites/${SITE_ID}/lists/${LIST_ID}/items?expand=fields&$filter=${encodedFilter}`;
    for (;;) {
      const data = await graphClient.graphFetch(path, {
        method: "GET",
        headers: { Prefer: "HonorNonIndexedQueriesWarningMayFailRandomly" },
      });
      items.push(...(data.value || []));
      if (data["@odata.nextLink"]) {
        path = data["@odata.nextLink"].replace(GRAPH_ORIGIN, "");
      } else {
        return items;
      }
    }
  }

  async function findItemByCalendlyEventUri(uri) {
    const escapedUri = uri.replace(/'/g, "''");
    const filterValue = `fields/CalendlyEventURI eq '${escapedUri}'`;
    // encodeURIComponent (not URLSearchParams) — URLSearchParams encodes
    // spaces as `+`, which callers' decodeURIComponent-based path
    // inspection cannot reverse (only %20 round-trips correctly).
    const encodedFilter = encodeURIComponent(filterValue);
    let path = `/sites/${SITE_ID}/lists/${LIST_ID}/items?expand=fields&$filter=${encodedFilter}`;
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

  // Every item matching a filter, open or closed, across pages.
  async function findAllItems(filter) {
    const encodedFilter = encodeURIComponent(filter);
    const items = [];
    let path = `/sites/${SITE_ID}/lists/${LIST_ID}/items?expand=fields&$filter=${encodedFilter}`;
    for (;;) {
      const data = await graphClient.graphFetch(path, {
        method: "GET",
        headers: { Prefer: "HonorNonIndexedQueriesWarningMayFailRandomly" },
      });
      items.push(...(data.value || []));
      if (data["@odata.nextLink"]) {
        path = data["@odata.nextLink"].replace(GRAPH_ORIGIN, "");
      } else {
        return items;
      }
    }
  }

  // Every item linked to a Clio matter, open or closed: a final payment can
  // arrive after Michael has marked the matter Complete.
  async function findItemsByClioMatterId(matterId) {
    const escaped = String(matterId).replace(/'/g, "''");
    return findAllItems(`fields/ClioMatterID eq '${escaped}'`);
  }

  // Every item whose payment status the Clio sync last set, open or closed:
  // the ones whose recorded bills it re-checks.
  async function findItemsWithPaymentConfirmedBy(confirmedBy) {
    const escaped = String(confirmedBy).replace(/'/g, "''");
    return findAllItems(`fields/PaymentStatusConfirmedBy eq '${escaped}'`);
  }

  async function createPipelineItem(fields) {
    return graphClient.graphFetch(`/sites/${SITE_ID}/lists/${LIST_ID}/items`, {
      method: "POST",
      body: JSON.stringify({ fields }),
    });
  }

  // Returns null for an item that no longer exists (deleted in SharePoint),
  // so an old approval link gets a clear answer rather than an error.
  async function getPipelineItem(itemId) {
    try {
      return await graphClient.graphFetch(
        `/sites/${SITE_ID}/lists/${LIST_ID}/items/${encodeURIComponent(itemId)}?expand=fields`,
      );
    } catch (err) {
      if (err.status === 404) return null;
      throw err;
    }
  }

  async function updatePipelineItem(itemId, fields) {
    return graphClient.graphFetch(
      `/sites/${SITE_ID}/lists/${LIST_ID}/items/${encodeURIComponent(itemId)}/fields`,
      { method: "PATCH", body: JSON.stringify(fields) },
    );
  }

  // Delta query over the Client Pipeline list. Graph list-change
  // notifications never include the changed data itself (resourceData is
  // empty for list resources), so every notification triggers a delta
  // fetch to learn what actually changed. Pass the deltaLink returned by
  // the previous call to get only changes since then; pass null for a
  // full baseline sync. `reset: true` signals a 410 Gone (expired delta
  // token, a documented delta behavior) — the caller must restart from
  // null.

  async function fetchListDelta(deltaLink) {
    const items = [];
    let path = deltaLink
      ? deltaLink.replace(GRAPH_ORIGIN, "")
      : `/sites/${SITE_ID}/lists/${LIST_ID}/items/delta?expand=fields`;
    for (;;) {
      let data;
      try {
        data = await graphClient.graphFetch(path, { method: "GET" });
      } catch (err) {
        // 410 Gone = the delta token expired; Graph wants a full resync.
        // graphFetch attaches err.status, so this reads the code rather than
        // pattern-matching the error message. The message check stays as a
        // fallback for any error that reaches here without a status.
        if (err.status === 410 || /failed: 410\b/.test(String(err.message))) {
          return { reset: true, items: [], deltaLink: null };
        }
        throw err;
      }
      items.push(...(data.value || []));
      if (data["@odata.nextLink"]) {
        path = data["@odata.nextLink"].replace(GRAPH_ORIGIN, "");
      } else {
        return {
          reset: false,
          items,
          deltaLink: data["@odata.deltaLink"] || null,
        };
      }
    }
  }

  async function listOpenPipelineItems() {
    const closedFilter = CLOSED_STAGES.map(
      (s) => `fields/Stage ne '${s}'`,
    ).join(" and ");
    const encodedFilter = encodeURIComponent(closedFilter);
    const items = [];
    let path = `/sites/${SITE_ID}/lists/${LIST_ID}/items?expand=fields&$filter=${encodedFilter}&$top=200`;
    for (;;) {
      const data = await graphClient.graphFetch(path, {
        method: "GET",
        headers: { Prefer: "HonorNonIndexedQueriesWarningMayFailRandomly" },
      });
      items.push(...(data.value || []));
      if (data["@odata.nextLink"]) {
        path = data["@odata.nextLink"].replace(GRAPH_ORIGIN, "");
      } else {
        return items;
      }
    }
  }

  return {
    findOpenItemByEmail,
    findItemByCalendlyEventUri,
    findItemsByClioMatterId,
    findItemsWithPaymentConfirmedBy,
    listOpenPipelineItems,
    createPipelineItem,
    getPipelineItem,
    updatePipelineItem,
    fetchListDelta,
  };
}

module.exports = { createSharepointClient, CLOSED_STAGES };
