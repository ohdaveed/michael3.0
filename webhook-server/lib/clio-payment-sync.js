"use strict";

// Turns Clio Manage webhook events into Client Pipeline updates
// (docs/client-pipeline.md §9, gap G3).
//
// - A matter created in Clio is linked to the open pipeline item whose Email
//   matches the matter client's primary email, by writing ClioMatterID.
// - A bill on a linked matter reaching state "paid" marks the deposit, or if
//   the deposit is already paid, the final payment, and emails Michael.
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
      if (current === String(matterId)) {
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
    if (bill.state !== "paid") return { action: "skip-not-paid", billId };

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

  async function handleEvent({ model, id }) {
    if (model === "matter") return linkMatter(id);
    if (model === "bill") return recordBill(id);
    return { action: "ignored", model };
  }

  return { handleEvent, linkMatter, recordBill };
}

module.exports = { createClioPaymentSync, MATTER_FIELDS, BILL_FIELDS };
