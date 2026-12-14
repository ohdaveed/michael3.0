"use strict";

// Turns Clio Manage webhook events into Client Pipeline updates
// (docs/client-pipeline.md §9, gap G3).
//
// - A matter created in Clio is linked to the open pipeline item whose Email
//   matches the matter client's primary email, by writing ClioMatterID, and
//   MatterID (Clio's matter number) if the item has none yet.
// - A bill on a linked matter that is issued to the client (state
//   "awaiting_payment") marks the deposit, or once the deposit is paid, the
//   final payment, as Requested. It never moves a status back from Paid.
// - A bill on a linked matter reaching state "paid" marks the deposit, or if
//   the deposit is already paid, the final payment, and emails Michael.
// - A bill it recorded that is no longer paid (payment deleted, bill voided
//   or deleted) has its payment taken back off the item, and Michael is told.
//   Clio does not send a webhook for every such change (deleting a payment
//   sent none in the 2026-12-12 test), so reconcile() re-checks every bill
//   the sync recorded; server.js runs it on the same 12-hour timer as the
//   webhook renewal.
//
// It reads Clio and never writes to it. It never changes Stage: whether a
// payment means a client is engaged, and whether money belongs in trust or
// operating, are Michael's calls ([D8], [D10]). Anything it cannot place
// with certainty becomes an email to Michael rather than a guess.
//
// Bills, not Clio Payments records: /clio_payments/payments returns only
// payments made through links this app created
// (https://docs.developers.clio.com/guides/clio-manage/clio-payments-api/),
// so it would miss every request Michael sends from Clio itself.
//
// Logging: matter display numbers often contain the client's name, and
// pipeline titles always do, so only numeric ids are logged. Names and
// emails appear only in the email to Michael's own mailbox.

const MATTER_FIELDS = "id,display_number,client{id,name,primary_email_address}";
const BILL_FIELDS =
  "id,number,state,kind,total,paid,paid_at,matters{id,display_number}";
const CONFIRMED_BY = "Clio (automatic)";

function money(value) {
  const n = Number(value);
  return Number.isFinite(n) ? `$${n.toFixed(2)}` : "(amount not given)";
}

function isoDate(value, fallbackMs) {
  const ms = Date.parse(value || "");
  return new Date(Number.isFinite(ms) ? ms : fallbackMs).toISOString();
}

function createClioPaymentSync({
  api,
  sharepointClient,
  mailer,
  michaelEmail,
  itemLock,
  now = () => Date.now(),
  log = { info() {}, warn() {}, error() {} },
}) {
  async function tell(subject, lines) {
    try {
      await mailer.sendEmail({
        to: michaelEmail,
        subject: `[Clio] ${subject}`,
        text: [...lines, "", "Sent by the website's Clio sync."].join("\n"),
      });
    } catch (err) {
      log.error({ err: err.message }, "clio notice email failed");
    }
  }

  async function linkMatter(matterId) {
    const res = await api.request(
      "GET",
      `/matters/${encodeURIComponent(matterId)}.json`,
      {
        query: { fields: MATTER_FIELDS },
      },
    );
    const matter = (res && res.data) || {};
    const label = matter.display_number || `#${matterId}`;
    const client = matter.client || {};
    const email = String(client.primary_email_address || "").trim();

    if (!email) {
      await tell(`Matter ${label} has no client email`, [
        `Clio matter ${label} was created, but its client has no primary email address, so it could not be matched to a pipeline item.`,
        "",
        `If it belongs to one, set ClioMatterID to ${matterId} on that item.`,
      ]);
      return { action: "no-email", matterId };
    }

    const items = await sharepointClient.findOpenItemByEmail(email);
    if (items.length !== 1) {
      const why =
        items.length === 0
          ? `no open pipeline item has the email ${email}`
          : `${items.length} open pipeline items have the email ${email}`;
      await tell(`Matter ${label} needs linking by hand`, [
        `Clio matter ${label} (client ${client.name || email}) was created, but ${why}.`,
        "",
        `Set ClioMatterID to ${matterId} on the right item so its payments are recorded.`,
      ]);
      return {
        action: items.length === 0 ? "no-match" : "multiple-matches",
        matterId,
      };
    }

    const itemId = items[0].id;
    return itemLock.withItemLock(itemId, async () => {
      const fresh = await sharepointClient.getPipelineItem(itemId);
      const fields = (fresh && fresh.fields) || {};
      const current = String(fields.ClioMatterID || "").trim();
      // MatterID names the client folder (lib/client-folders.js). Clio's
      // matter number fills it only while it is empty: a number Michael set
      // by hand stays.
      const matterNumber = !String(fields.MatterID || "").trim()
        ? String(matter.display_number || "").trim()
        : "";
      if (current === String(matterId)) {
        if (matterNumber) {
          await sharepointClient.updatePipelineItem(itemId, {
            MatterID: matterNumber,
          });
        }
        return { action: "already-linked", matterId, itemId };
      }
      if (current) {
        await tell(`Matter ${label} not linked: item already has one`, [
          `Clio matter ${label} matches the pipeline item "${fields.Title || itemId}" by email, but that item is already linked to Clio matter ${current}.`,
          "",
          "Nothing was changed. If the new matter is the right one, replace ClioMatterID on the item.",
        ]);
        return { action: "conflict", matterId, itemId };
      }
      await sharepointClient.updatePipelineItem(itemId, {
        ClioMatterID: String(matterId),
        ...(matterNumber ? { MatterID: matterNumber } : {}),
      });
      return { action: "linked", matterId, itemId };
    });
  }

  async function recordBill(billId) {
    const res = await api.request(
      "GET",
      `/bills/${encodeURIComponent(billId)}.json`,
      {
        query: { fields: BILL_FIELDS },
      },
    );
    const bill = (res && res.data) || {};
    if (bill.state !== "paid") {
      const result = await unrecordIfRecorded(bill, billId);
      if (
        result.action === "skip-not-paid" &&
        bill.state === "awaiting_payment"
      ) {
        return markRequested(bill, billId);
      }
      return result;
    }

    const billLabel = bill.number ? `bill ${bill.number}` : `bill #${billId}`;
    const matters = Array.isArray(bill.matters) ? bill.matters : [];
    if (matters.length !== 1) {
      await tell(`${billLabel} paid; record it by hand`, [
        `Clio ${billLabel} (${money(bill.total)}) is paid, but it covers ${matters.length} matters, so the website's sync cannot tell which pipeline item it belongs to.`,
        "",
        "Record the payment on the right item by hand.",
      ]);
      return { action: "not-one-matter", billId };
    }

    const matter = matters[0];
    const matterLabel = matter.display_number || `#${matter.id}`;
    const items = await sharepointClient.findItemsByClioMatterId(
      String(matter.id),
    );
    if (items.length !== 1) {
      await tell(`${billLabel} paid; matter ${matterLabel} not linked`, [
        `Clio ${billLabel} (${money(bill.total)}) on matter ${matterLabel} is paid, but ${
          items.length === 0
            ? "no pipeline item has that ClioMatterID"
            : `${items.length} pipeline items have that ClioMatterID`
        }.`,
        "",
        `Set ClioMatterID to ${matter.id} on the right item, then record this payment there by hand.`,
      ]);
      return {
        action: items.length === 0 ? "no-item" : "multiple-items",
        billId,
      };
    }

    const itemId = items[0].id;
    return itemLock.withItemLock(itemId, async () => {
      const fresh = await sharepointClient.getPipelineItem(itemId);
      const f = (fresh && fresh.fields) || {};
      const key = String(bill.id || billId);
      if (f.DepositClioBillID === key || f.FinalPaymentClioBillID === key) {
        return { action: "already-recorded", billId, itemId };
      }

      const paidAt = isoDate(bill.paid_at, now());
      const stamp = {
        PaymentStatusConfirmedBy: CONFIRMED_BY,
        PaymentStatusConfirmedAt: new Date(now()).toISOString(),
      };
      let which;
      let update;
      if (f.DepositStatus !== "Paid") {
        which = "deposit";
        update = {
          DepositStatus: "Paid",
          DepositPaidAt: paidAt,
          DepositClioBillID: key,
          ...stamp,
        };
      } else if (f.FinalPaymentStatus !== "Paid") {
        which = "final payment";
        update = {
          FinalPaymentStatus: "Paid",
          FinalPaymentPaidAt: paidAt,
          FinalPaymentClioBillID: key,
          ...stamp,
        };
      } else {
        await tell(`${billLabel} paid; deposit and final already recorded`, [
          `Clio ${billLabel} (${money(bill.total)}) on matter ${matterLabel} is paid, but "${f.Title || itemId}" already shows both the deposit and the final payment as paid.`,
          "",
          "Nothing was changed.",
        ]);
        return { action: "extra-payment", billId, itemId };
      }

      await sharepointClient.updatePipelineItem(itemId, update);
      await tell(`${which} recorded for ${f.Title || matterLabel}`, [
        `Clio ${billLabel} (${money(bill.total)}) on matter ${matterLabel} is paid.`,
        "",
        `The pipeline item "${f.Title || itemId}" now shows the ${which} as Paid on ${paidAt.slice(0, 10)}.`,
        "",
        "It counts the first paid bill on a matter as the deposit and the next as the final payment. If that is wrong here, change DepositStatus or FinalPaymentStatus on the item.",
        "The stage has not changed; that stays with you.",
      ]);
      return {
        action: `recorded-${which === "deposit" ? "deposit" : "final"}`,
        billId,
        itemId,
      };
    });
  }

  const SLOTS = [
    {
      name: "deposit",
      status: "DepositStatus",
      paidAt: "DepositPaidAt",
      billId: "DepositClioBillID",
    },
    {
      name: "final payment",
      status: "FinalPaymentStatus",
      paidAt: "FinalPaymentPaidAt",
      billId: "FinalPaymentClioBillID",
    },
  ];

  // A bill issued to the client is the payment request Michael used to
  // record by hand. Quiet on purpose: he sent the bill himself, so there is no
  // email, and a bill it cannot place is skipped (the paid event, which does
  // email, will say so). The first unpaid slot gets it; a slot already
  // Requested or Paid is left as it is.
  async function markRequested(bill, billId) {
    const matters = Array.isArray(bill.matters) ? bill.matters : [];
    if (matters.length !== 1) return { action: "skip-request", billId };
    const items = await sharepointClient.findItemsByClioMatterId(
      String(matters[0].id),
    );
    if (items.length !== 1) return { action: "skip-request", billId };
    const itemId = items[0].id;
    return itemLock.withItemLock(itemId, async () => {
      const fresh = await sharepointClient.getPipelineItem(itemId);
      const f = (fresh && fresh.fields) || {};
      const slot = SLOTS.find((s) => f[s.status] !== "Paid");
      if (!slot || f[slot.status] === "Requested") {
        return { action: "already-requested", billId, itemId };
      }
      await sharepointClient.updatePipelineItem(itemId, {
        [slot.status]: "Requested",
        PaymentStatusConfirmedBy: CONFIRMED_BY,
        PaymentStatusConfirmedAt: new Date(now()).toISOString(),
      });
      return {
        action: `requested-${slot.name === "deposit" ? "deposit" : "final"}`,
        billId,
        itemId,
      };
    });
  }

  // Takes a payment this sync recorded back off the item once its bill is no
  // longer paid. The status goes back to Requested while the bill is still
  // waiting on the client, and to Not requested once it is void or gone.
  async function unrecord(itemId, key, state, matterLabel) {
    return itemLock.withItemLock(itemId, async () => {
      const fresh = await sharepointClient.getPipelineItem(itemId);
      const f = (fresh && fresh.fields) || {};
      const slot = SLOTS.find((s) => f[s.billId] === key);
      if (!slot) return { action: "already-unrecorded", billId: key, itemId };

      const status =
        state === "awaiting_payment" || state === "awaiting_approval"
          ? "Requested"
          : "Not requested";
      await sharepointClient.updatePipelineItem(itemId, {
        [slot.status]: status,
        [slot.paidAt]: null,
        [slot.billId]: null,
        PaymentStatusConfirmedBy: CONFIRMED_BY,
        PaymentStatusConfirmedAt: new Date(now()).toISOString(),
      });
      const where = matterLabel ? ` on matter ${matterLabel}` : "";
      await tell(`${slot.name} no longer paid for ${f.Title || itemId}`, [
        `Clio bill #${key}${where} was recorded as the ${slot.name}, but it is no longer paid in Clio (${state}).`,
        "",
        `The pipeline item "${f.Title || itemId}" now shows the ${slot.name} as ${status}.`,
        "",
        "If the client did pay, record it again in Clio or set the status back on the item.",
      ]);
      return {
        action: `unrecorded-${slot.name === "deposit" ? "deposit" : "final"}`,
        billId: key,
        itemId,
      };
    });
  }

  async function unrecordIfRecorded(bill, billId) {
    const key = String(bill.id || billId);
    const matters = Array.isArray(bill.matters) ? bill.matters : [];
    if (matters.length !== 1) return { action: "skip-not-paid", billId };
    const matter = matters[0];
    const items = await sharepointClient.findItemsByClioMatterId(
      String(matter.id),
    );
    const recorded = items.filter((item) => {
      const f = item.fields || {};
      return f.DepositClioBillID === key || f.FinalPaymentClioBillID === key;
    });
    if (recorded.length === 0) return { action: "skip-not-paid", billId };
    const results = [];
    for (const item of recorded) {
      results.push(
        await unrecord(
          item.id,
          key,
          bill.state || "unknown",
          matter.display_number || `#${matter.id}`,
        ),
      );
    }
    return results[0];
  }

  // Re-checks every bill the sync recorded and takes back any that is no
  // longer paid. A bill Clio answers 404 for has been deleted.
  async function reconcile() {
    const items =
      await sharepointClient.findItemsWithPaymentConfirmedBy(CONFIRMED_BY);
    const summary = { checked: 0, unrecorded: 0, failed: 0 };
    for (const item of items) {
      const f = item.fields || {};
      for (const slot of SLOTS) {
        const key = String(f[slot.billId] || "").trim();
        if (!key) continue;
        summary.checked++;
        try {
          let state;
          try {
            const res = await api.request(
              "GET",
              `/bills/${encodeURIComponent(key)}.json`,
              { query: { fields: "id,state" } },
            );
            state = ((res && res.data) || {}).state;
          } catch (err) {
            if (err.status !== 404) throw err;
            state = "deleted";
          }
          if (state === "paid") continue;
          const result = await unrecord(item.id, key, state || "unknown");
          if (result.action.startsWith("unrecorded")) summary.unrecorded++;
        } catch (err) {
          summary.failed++;
          log.error(
            { err: err.message, billId: key, itemId: item.id },
            "clio reconcile failed for bill",
          );
        }
      }
    }
    return summary;
  }

  async function handleEvent({ model, id }) {
    if (model === "matter") return linkMatter(id);
    if (model === "bill") return recordBill(id);
    return { action: "ignored", model };
  }

  return { handleEvent, linkMatter, recordBill, reconcile };
}

module.exports = { createClioPaymentSync, MATTER_FIELDS, BILL_FIELDS };
