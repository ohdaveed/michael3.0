"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createStageEngine, buildEventKey } = require("./stage-engine");
const { createItemLock } = require("./pipeline-item-lock");
const { createIntakeTokens } = require("./intake-token");

function fakeSharepoint({ deltaBatches = [], log = null } = {}) {
  const calls = { delta: [], updates: [] };
  let batch = 0;
  return {
    calls,
    fetchListDelta: async (deltaLink) => {
      calls.delta.push(deltaLink);
      const result = deltaBatches[batch] || {
        reset: false,
        items: [],
        deltaLink: "link-final",
      };
      batch += 1;
      return result;
    },
    updatePipelineItem: async (itemId, fields) => {
      calls.updates.push({ itemId, fields });
      if (log) log.push("update");
      return null;
    },
  };
}

function fakeActivity({
  existingKeys = [],
  recordThrows = false,
  log = null,
} = {}) {
  const calls = { lookups: [], records: [] };
  const keys = new Set(existingKeys);
  return {
    calls,
    findSuccessByEventKey: async (eventKey) => {
      calls.lookups.push(eventKey);
      return keys.has(eventKey) ? { id: "prior", fields: {} } : null;
    },
    recordActivity: async (record) => {
      calls.records.push(record);
      if (recordThrows) throw new Error("activity write failed");
      if (record.outcome === "Success") {
        keys.add(record.eventKey);
        if (log) log.push("record:Success");
      } else if (record.outcome === "Failed") {
        if (log) log.push("record:Failed");
      }
      return { id: "new" };
    },
  };
}

function fakeMailer({ throws = false, log = null } = {}) {
  const calls = [];
  return {
    calls,
    sendEmail: async (input) => {
      calls.push(input);
      if (log && input.subject.includes("Consult held")) log.push("email");
      if (throws) throw new Error("mail send failed");
    },
  };
}

function makeEngine({
  sharepoint,
  activity,
  mailer,
  log = null,
  intakeInvite,
  engagement,
} = {}) {
  const sp = sharepoint || fakeSharepoint({ log });
  const act = activity || fakeActivity({ log });
  const mail = mailer || fakeMailer({ log });
  const engine = createStageEngine({
    sharepointClient: sp,
    activityClient: act,
    itemLock: createItemLock(),
    mailer: mail,
    michaelEmail: "michael@example.com",
    intakeInvite,
    engagement,
  });
  return { engine, sp, act, mail };
}

const CONSULT_HELD_ITEM = {
  id: "42",
  webUrl: "https://tenant.sharepoint.com/item/42",
  fields: {
    Stage: "Consult Held",
    PreviousStage: "Consult Scheduled",
    FirstName: "Jane",
    LastName: "Doe",
    Email: "jane@example.com",
  },
};

test("buildEventKey combines item id, stage, and timeline version (defaulting to 0)", () => {
  assert.equal(
    buildEventKey("42", { Stage: "Consult Held" }),
    "42|Consult Held|0",
  );
  assert.equal(
    buildEventKey("42", { Stage: "Consult Held", TimelineVersion: 3 }),
    "42|Consult Held|3",
  );
});

test("self-update guard: Stage === PreviousStage runs no case handler at all", async () => {
  const { engine, act, mail, sp } = makeEngine();

  const result = await engine.processItem({
    id: "42",
    fields: { Stage: "Consult Held", PreviousStage: "Consult Held" },
  });

  assert.equal(result.action, "skip");
  assert.equal(act.calls.lookups.length, 0);
  assert.equal(mail.calls.length, 0);
  assert.equal(sp.calls.updates.length, 0);
});

test("Consult Held success path: email, Success record, then PreviousStage advance", async () => {
  const { engine, act, mail, sp } = makeEngine();

  const result = await engine.processItem(CONSULT_HELD_ITEM);

  assert.equal(result.action, "processed");
  assert.equal(mail.calls.length, 1);
  assert.match(mail.calls[0].subject, /Consult held/i);
  assert.match(mail.calls[0].text, /Jane Doe/);

  assert.equal(act.calls.records.length, 1);
  assert.equal(act.calls.records[0].outcome, "Success");
  assert.equal(act.calls.records[0].eventKey, "42|Consult Held|0");

  assert.equal(sp.calls.updates.length, 1);
  assert.equal(sp.calls.updates[0].itemId, "42");
  assert.equal(sp.calls.updates[0].fields.PreviousStage, "Consult Held");
  assert.match(
    sp.calls.updates[0].fields.StageChangedAt,
    /^\d{4}-\d{2}-\d{2}T/,
  );
});

test("success-path ordering: email, then Success record, then PreviousStage advance", async () => {
  const log = [];
  const { engine } = makeEngine({ log });

  await engine.processItem(CONSULT_HELD_ITEM);

  assert.deepEqual(log, ["email", "record:Success", "update"]);
});

test("double event: an already-recorded eventKey is a no-op with no second run", async () => {
  const { engine, act, mail, sp } = makeEngine({
    activity: fakeActivity({ existingKeys: ["42|Consult Held|0"] }),
  });

  const result = await engine.processItem(CONSULT_HELD_ITEM);

  assert.equal(result.action, "no-op-duplicate");
  assert.equal(mail.calls.length, 0);
  assert.equal(sp.calls.updates.length, 1);
  assert.equal(sp.calls.updates[0].fields.PreviousStage, "Consult Held");
  assert.equal(act.calls.records.length, 0);
});

test("processing twice through the engine only acts once", async () => {
  const { engine, mail } = makeEngine();

  await engine.processItem(CONSULT_HELD_ITEM);
  const second = await engine.processItem(CONSULT_HELD_ITEM);

  assert.equal(second.action, "no-op-duplicate");
  assert.equal(mail.calls.length, 1);
});

test("no-op-duplicate with unadvanced PreviousStage re-attempts the advance", async () => {
  const { engine, sp } = makeEngine({
    activity: fakeActivity({ existingKeys: ["42|Consult Held|0"] }),
  });

  const result = await engine.processItem(CONSULT_HELD_ITEM);

  assert.equal(result.action, "no-op-duplicate");
  assert.equal(sp.calls.updates.length, 1);
  assert.equal(sp.calls.updates[0].itemId, "42");
  assert.equal(sp.calls.updates[0].fields.PreviousStage, "Consult Held");
});

test("self-update guard still makes zero update calls", async () => {
  const { engine, sp } = makeEngine();

  await engine.processItem({
    id: "42",
    fields: { Stage: "Consult Held", PreviousStage: "Consult Held" },
  });

  assert.equal(sp.calls.updates.length, 0);
});

test("a stage with no handler is left untouched", async () => {
  const { engine, act, mail, sp } = makeEngine();

  const result = await engine.processItem({
    id: "42",
    fields: { Stage: "New Inquiry", PreviousStage: "" },
  });

  assert.equal(result.action, "unhandled");
  assert.equal(act.calls.lookups.length, 0);
  assert.equal(mail.calls.length, 0);
  assert.equal(sp.calls.updates.length, 0);
});

test("partial failure: handler error records Failed, never Success, and does not advance PreviousStage", async () => {
  const { engine, act, sp } = makeEngine({
    mailer: fakeMailer({ throws: true }),
  });

  const result = await engine.processItem(CONSULT_HELD_ITEM);

  assert.equal(result.action, "failed");
  const outcomes = act.calls.records.map((r) => r.outcome);
  assert.deepEqual(outcomes, ["Failed"]);
  assert.match(act.calls.records[0].errorDetails, /mail send failed/);
  assert.equal(sp.calls.updates.length, 0);
});

test("processNotifications continues past a failing item and returns all outcomes", async () => {
  const sp = fakeSharepoint({
    deltaBatches: [
      {
        reset: false,
        items: [
          {
            id: "1",
            fields: {
              Stage: "Consult Held",
              PreviousStage: "Consult Scheduled",
            },
          },
          {
            id: "2",
            fields: {
              Stage: "Consult Held",
              PreviousStage: "Consult Scheduled",
            },
          },
        ],
        deltaLink: "link-1",
      },
    ],
  });
  const { engine } = makeEngine({
    sharepoint: sp,
    mailer: fakeMailer({ throws: true }),
  });

  const outcomes = await engine.processNotifications();

  assert.equal(outcomes.length, 2);
  assert.equal(outcomes[0].action, "failed");
  assert.equal(outcomes[0].itemId, "1");
  assert.equal(outcomes[1].action, "failed");
  assert.equal(outcomes[1].itemId, "2");
});

test("processNotifications catches a failure that escapes processItem (recordActivity throws inside the Failed path) and still processes the rest of the batch", async () => {
  const sp = fakeSharepoint({
    deltaBatches: [
      {
        reset: false,
        items: [
          {
            id: "1",
            fields: {
              Stage: "Consult Held",
              PreviousStage: "Consult Scheduled",
            },
          },
          {
            id: "2",
            fields: {
              Stage: "Consult Held",
              PreviousStage: "Consult Scheduled",
            },
          },
        ],
        deltaLink: "link-1",
      },
    ],
  });
  const { engine } = makeEngine({
    sharepoint: sp,
    activity: fakeActivity({ recordThrows: true }),
    mailer: fakeMailer({ throws: true }),
  });

  const outcomes = await engine.processNotifications();

  assert.equal(outcomes.length, 2);
  assert.equal(outcomes[0].action, "error");
  assert.equal(outcomes[0].itemId, "1");
  assert.match(outcomes[0].error, /activity write failed/);
  assert.equal(outcomes[1].action, "error");
  assert.equal(outcomes[1].itemId, "2");
});

test("processNotifications stores the deltaLink between calls", async () => {
  const sp = fakeSharepoint({
    deltaBatches: [
      { reset: false, items: [], deltaLink: "link-1" },
      { reset: false, items: [], deltaLink: "link-2" },
    ],
  });
  const { engine } = makeEngine({ sharepoint: sp });

  await engine.processNotifications();
  await engine.processNotifications();

  assert.deepEqual(sp.calls.delta, [null, "link-1"]);
});

test("processNotifications restarts from a fresh baseline on delta reset", async () => {
  const sp = fakeSharepoint({
    deltaBatches: [
      { reset: true, items: [], deltaLink: null },
      { reset: false, items: [CONSULT_HELD_ITEM], deltaLink: "link-new" },
    ],
  });
  const { engine, mail } = makeEngine({ sharepoint: sp });

  const outcomes = await engine.processNotifications();

  assert.deepEqual(sp.calls.delta, [null, null]);
  assert.equal(outcomes.length, 1);
  assert.equal(outcomes[0].action, "processed");
  assert.equal(mail.calls.length, 1);
});

const INVITE_ON = { enabled: true, formUrl: "https://form.jotform.com/123" };

// The client has signed the fee agreement, which is when the questionnaire goes out.
const SIGNED_ITEM = {
  ...CONSULT_HELD_ITEM,
  fields: {
    ...CONSULT_HELD_ITEM.fields,
    Stage: "Engaged (Accepted)",
    PreviousStage: "Fee Agreement Sent",
  },
};

test("Consult Held never emails the client, even with the invite enabled", async () => {
  const { engine, mail, sp } = makeEngine({ intakeInvite: INVITE_ON });

  const result = await engine.processItem(CONSULT_HELD_ITEM);

  assert.equal(result.action, "processed");
  assert.deepEqual(
    mail.calls.map((c) => c.to),
    ["michael@example.com"],
  );
  assert.match(mail.calls[0].text, /"Fee Agreement Draft"/);
  assert.equal(sp.calls.updates.length, 1);
  assert.equal("OnboardingSent" in sp.calls.updates[0].fields, false);
});

test("Engaged (Accepted) with the invite enabled emails the client a pre-filled link and tells Michael", async () => {
  const { engine, mail } = makeEngine({ intakeInvite: INVITE_ON });

  const result = await engine.processItem({
    ...SIGNED_ITEM,
    fields: { ...SIGNED_ITEM.fields, Phone: "415-555-0100" },
  });

  assert.equal(result.action, "processed");
  assert.equal(mail.calls.length, 2);
  assert.equal(mail.calls[0].to, "jane@example.com");
  assert.equal(mail.calls[1].to, "michael@example.com");
  assert.match(mail.calls[1].text, /questionnaire link was emailed/);
  const link = mail.calls[0].text.match(/https:\/\/form\.jotform\.com\S+/)[0];
  const url = new URL(link);
  assert.equal(url.searchParams.get("fulllegal[first]"), "Jane");
  assert.equal(url.searchParams.get("emailaddress"), "jane@example.com");
  assert.equal(url.searchParams.get("cellphone[full]"), "415-555-0100");
});

test("a sent invite records OnboardingSent before the stage write, so a retry sees it", async () => {
  const log = [];
  const { engine, sp } = makeEngine({ intakeInvite: INVITE_ON, log });

  await engine.processItem(SIGNED_ITEM);

  assert.equal(sp.calls.updates.length, 2);
  const flag = sp.calls.updates[0].fields;
  assert.equal(flag.OnboardingSent, true);
  assert.match(flag.OnboardingSentAt, /^\d{4}-\d{2}-\d{2}T/);
  assert.equal("PreviousStage" in flag, false);
  assert.equal(sp.calls.updates[1].fields.PreviousStage, "Engaged (Accepted)");
  assert.equal(log.indexOf("update") < log.indexOf("record:Success"), true);
});

test("a row already marked OnboardingSent is not sent the questionnaire again", async () => {
  const { engine, mail, sp } = makeEngine({ intakeInvite: INVITE_ON });

  const result = await engine.processItem({
    ...SIGNED_ITEM,
    fields: { ...SIGNED_ITEM.fields, OnboardingSent: true },
  });

  assert.notEqual(result.action, "failed");
  assert.equal(
    mail.calls.some((c) => c.to === "jane@example.com"),
    false,
  );
  assert.match(mail.calls[0].text, /was not sent again/);
  assert.equal(sp.calls.updates.length, 1);
  assert.equal("OnboardingSent" in sp.calls.updates[0].fields, false);
});

test("a failed OnboardingSent write still advances the stage and tells Michael to set it", async () => {
  const sp = fakeSharepoint();
  const update = sp.updatePipelineItem;
  sp.updatePipelineItem = async (itemId, fields) => {
    if ("OnboardingSent" in fields) {
      const err = new Error("graph 503");
      err.status = 503;
      throw err;
    }
    return update(itemId, fields);
  };
  const { engine, mail } = makeEngine({
    sharepoint: sp,
    intakeInvite: INVITE_ON,
  });

  const result = await engine.processItem(SIGNED_ITEM);

  assert.notEqual(result.action, "failed");
  const note = mail.calls.find((c) => c.to === "michael@example.com");
  assert.match(note.text, /set OnboardingSent to Yes on the item by hand/);
  assert.equal(
    sp.calls.updates.at(-1).fields.PreviousStage,
    "Engaged (Accepted)",
  );
});

test("no invite sent leaves OnboardingSent untouched", async () => {
  for (const intakeInvite of [undefined, INVITE_ON]) {
    const { engine, sp } = makeEngine({ intakeInvite });
    const fields = intakeInvite
      ? { ...SIGNED_ITEM.fields, Email: "" }
      : SIGNED_ITEM.fields;
    await engine.processItem({ ...SIGNED_ITEM, fields });
    assert.equal(sp.calls.updates.length, 1);
    assert.equal("OnboardingSent" in sp.calls.updates[0].fields, false);
    assert.equal("OnboardingSentAt" in sp.calls.updates[0].fields, false);
  }
});

test("Engaged (Accepted) with the invite disabled sends only Michael's manual reminder", async () => {
  for (const intakeInvite of [
    undefined,
    { enabled: false, formUrl: INVITE_ON.formUrl },
    { enabled: true, formUrl: "" },
  ]) {
    const { engine, mail } = makeEngine({ intakeInvite });
    await engine.processItem(SIGNED_ITEM);
    assert.equal(mail.calls.length, 1);
    assert.equal(mail.calls[0].to, "michael@example.com");
    assert.match(mail.calls[0].text, /Send the intake questionnaire/);
  }
});

test("Engaged (Accepted) with the invite enabled but no client email falls back to a manual task", async () => {
  const { engine, mail } = makeEngine({ intakeInvite: INVITE_ON });

  await engine.processItem({
    ...SIGNED_ITEM,
    fields: { ...SIGNED_ITEM.fields, Email: "" },
  });

  assert.equal(mail.calls.length, 1);
  assert.match(mail.calls[0].text, /no email address/);
});

test("a failed client invite send records Failed and does not advance PreviousStage", async () => {
  const calls = [];
  const mail = {
    calls,
    sendEmail: async (input) => {
      calls.push(input);
      if (input.to === "jane@example.com") throw new Error("mail send failed");
    },
  };
  const { engine, act, sp } = makeEngine({
    intakeInvite: INVITE_ON,
    mailer: mail,
  });

  const result = await engine.processItem(SIGNED_ITEM);

  assert.equal(result.action, "failed");
  assert.equal(act.calls.records[0].outcome, "Failed");
  assert.equal(sp.calls.updates.length, 0);
});

test("a retry after a sent invite never emails the client twice", async () => {
  // Each case fails after the send, and the retry still sees the item as it
  // was read before OnboardingSent was written.
  const noFlagWrites = fakeSharepoint();
  const update = noFlagWrites.updatePipelineItem;
  noFlagWrites.updatePipelineItem = async (itemId, fields) => {
    if ("OnboardingSent" in fields) throw new Error("graph 503");
    return update(itemId, fields);
  };
  for (const sharepoint of [undefined, noFlagWrites]) {
    const clientFolders = fakeClientFolders();
    const { engine, mail } = makeEngine({
      sharepoint,
      intakeInvite: INVITE_ON,
      engagement: { enabled: true, clientFolders },
    });

    const first = await engine.processItem(SIGNED_ITEM);
    const second = await engine.processItem({
      ...SIGNED_ITEM,
      fields: { ...SIGNED_ITEM.fields, MatterID: "00055-Doe" },
    });

    assert.equal(first.action, "failed", "no MatterID yet");
    assert.equal(second.action, "processed");
    assert.equal(
      mail.calls.filter((c) => c.to === "jane@example.com").length,
      1,
    );
  }
});

test("after a restart, a send whose OnboardingSent write failed is not repeated", async () => {
  const sharepoint = fakeSharepoint();
  sharepoint.updatePipelineItem = async () => {
    throw new Error("graph 503");
  };
  const activity = fakeActivity();
  const options = {
    activity,
    intakeInvite: INVITE_ON,
    engagement: { enabled: true, clientFolders: fakeClientFolders() },
  };
  const before = makeEngine({ ...options, sharepoint });
  const first = await before.engine.processItem(SIGNED_ITEM);
  const after = makeEngine(options);
  await after.engine.processItem(SIGNED_ITEM);

  const toClient = (m) => m.calls.filter((c) => c.to === "jane@example.com");
  assert.equal(first.action, "failed", "no MatterID yet");
  assert.equal(toClient(before.mail).length, 1);
  assert.equal(toClient(after.mail).length, 0);
  assert.equal(after.sp.calls.updates[0].fields.OnboardingSent, true);
});

test("a retry keeps the date the questionnaire was first sent", async () => {
  const { engine, sp } = makeEngine({
    intakeInvite: INVITE_ON,
    engagement: { enabled: true, clientFolders: fakeClientFolders() },
  });

  await engine.processItem(SIGNED_ITEM);
  await new Promise((resolve) => setTimeout(resolve, 5));
  await engine.processItem(SIGNED_ITEM);

  const dates = sp.calls.updates.map((u) => u.fields.OnboardingSentAt);
  assert.equal(dates.length, 2);
  assert.equal(dates[0], dates[1]);
});

test("Michael's note failing after a sent invite is retried without resending it", async () => {
  const calls = [];
  let michaelFails = true;
  const mail = {
    calls,
    sendEmail: async (input) => {
      calls.push(input);
      if (input.to === "michael@example.com" && michaelFails) {
        return { ok: false, error: "graph 503" };
      }
      return { ok: true };
    },
  };
  const { engine } = makeEngine({ intakeInvite: INVITE_ON, mailer: mail });

  const first = await engine.processItem(SIGNED_ITEM);
  michaelFails = false;
  const second = await engine.processItem(SIGNED_ITEM);

  assert.equal(first.action, "failed");
  assert.equal(second.action, "processed");
  assert.equal(calls.filter((c) => c.to === "jane@example.com").length, 1);
  assert.match(calls.at(-1).text, /questionnaire link was emailed/);
});

test("a questionnaire already returned is not sent", async () => {
  const { engine, mail } = makeEngine({ intakeInvite: INVITE_ON });

  await engine.processItem({
    ...SIGNED_ITEM,
    fields: { ...SIGNED_ITEM.fields, IntakeReceived: true },
  });

  assert.equal(mail.calls.length, 1);
  assert.match(mail.calls[0].text, /already returned/);
});

test("when client invite sendEmail returns { ok: false }, transition fails and Michael is not falsely notified", async () => {
  const calls = [];
  const mail = {
    calls,
    sendEmail: async (input) => {
      calls.push(input);
      if (input.to === "jane@example.com") {
        return { ok: false, error: "graph 503" };
      }
      return { ok: true };
    },
  };
  const { engine, act, sp } = makeEngine({
    intakeInvite: INVITE_ON,
    mailer: mail,
  });

  const result = await engine.processItem(SIGNED_ITEM);

  assert.equal(result.action, "failed");
  assert.equal(act.calls.records[0].outcome, "Failed");
  assert.equal(sp.calls.updates.length, 0);
  assert.equal(
    calls.some((c) => /questionnaire link was emailed/.test(c.text)),
    false,
  );
});

const SSN_FORM = "https://form.jotform.com/999";

test("Engaged (Accepted) with an SSN form set links it, pre-filled, in the client invite", async () => {
  const { engine, mail } = makeEngine({
    intakeInvite: { ...INVITE_ON, ssnFormUrl: SSN_FORM },
  });

  await engine.processItem({
    ...SIGNED_ITEM,
    fields: { ...SIGNED_ITEM.fields, Phone: "415-555-0100" },
  });

  const clientEmail = mail.calls.find((c) => c.to === "jane@example.com");
  const links = clientEmail.text.match(/https:\/\/form\.jotform\.com\S+/g);
  const ssn = new URL(links.find((l) => l.startsWith(SSN_FORM)));
  assert.equal(ssn.searchParams.get("fulllegal[first]"), "Jane");
  assert.equal(ssn.searchParams.get("emailaddress"), "jane@example.com");
});

test("an SSN form alone, without the questionnaire URL, sends no client invite", async () => {
  const { engine, mail } = makeEngine({
    intakeInvite: { enabled: true, formUrl: "", ssnFormUrl: SSN_FORM },
  });

  await engine.processItem(SIGNED_ITEM);

  assert.equal(mail.calls.length, 1);
  assert.equal(mail.calls[0].to, "michael@example.com");
});

test("the SSN link leaves out a missing phone rather than sending 'undefined'", async () => {
  const { engine, mail } = makeEngine({
    intakeInvite: { ...INVITE_ON, ssnFormUrl: SSN_FORM },
  });

  await engine.processItem({
    ...SIGNED_ITEM,
    fields: { ...SIGNED_ITEM.fields, Phone: undefined },
  });

  const clientEmail = mail.calls.find((c) => c.to === "jane@example.com");
  const links = clientEmail.text.match(/https:\/\/form\.jotform\.com\S+/g);
  const ssn = links.find((l) => l.startsWith(SSN_FORM));
  assert.ok(ssn, "SSN link present");
  assert.ok(!ssn.includes("cellphone"));
  assert.ok(!ssn.includes("undefined"));
});

test("a malformed SSN form URL falls back to the plain sentence and still sends the invite", async () => {
  const { engine, mail } = makeEngine({
    intakeInvite: { ...INVITE_ON, ssnFormUrl: "form.jotform.com/999" },
  });

  const result = await engine.processItem(SIGNED_ITEM);

  assert.equal(result.action, "processed");
  assert.equal(mail.calls.length, 2);
  const clientEmail = mail.calls.find((c) => c.to === "jane@example.com");
  const flat = clientEmail.text.replace(/\s+/g, " ");
  assert.ok(flat.includes("Michael will ask for them separately"));
});

function clientLink(mail) {
  const toClient = mail.calls.find((c) => c.to === "jane@example.com");
  assert.ok(toClient, "the client was emailed");
  return new URL(toClient.text.match(/https:\/\/form\.jotform\.com\/\S+/)[0]);
}

test("the questionnaire link carries a signed lead token for this item", async () => {
  const tokens = createIntakeTokens({ secret: "test-intake-secret" });
  const { engine, mail } = makeEngine({
    intakeInvite: { ...INVITE_ON, tokens },
  });

  await engine.processItem(SIGNED_ITEM);

  const value = clientLink(mail).searchParams.get("lead_id");
  assert.deepEqual(tokens.parse(value), { itemId: "42", status: "ok" });
  assert.notEqual(value, "42", "the bare item id must not be the token");
});

test("without configured tokens the questionnaire link carries no lead_id", async () => {
  const { engine, mail } = makeEngine({ intakeInvite: INVITE_ON });

  await engine.processItem(SIGNED_ITEM);

  assert.equal(clientLink(mail).searchParams.has("lead_id"), false);
});

// Guards against the questionnaire receipt webhook re-triggering this case:
// /webhooks/jotform-intake patches IntakeReceived on the pipeline item, which
// fires a Graph change notification back into the engine. The item is still at
// "Engaged (Accepted)", so without the self-update guard the client would be emailed
// the questionnaire again moments after submitting it.
test("an IntakeReceived update on a Engaged (Accepted) item sends no second invite", async () => {
  const { engine, mail } = makeEngine({ intakeInvite: INVITE_ON });

  const result = await engine.processItem({
    ...SIGNED_ITEM,
    fields: {
      ...SIGNED_ITEM.fields,
      PreviousStage: "Engaged (Accepted)",
      IntakeReceived: true,
      IntakeReceivedAt: "2026-12-07T18:00:00.000Z",
    },
  });

  assert.equal(result.action, "skip");
  assert.equal(mail.calls.length, 0);
});

// --- Fee Agreement Draft ---------------------------------------------------

const { makeDocx, docxParagraphs } = require("./fixtures/make-docx");

const FEE_ITEM_FIELDS = {
  Stage: "Fee Agreement Draft",
  PreviousStage: "Intake Under Review",
  FirstName: "Jane",
  LastName: "Doe",
  Email: "jane@example.com",
  DesiredProductCode: "TRUST_PACKAGE",
  DesiredProductLabel: "Complete Living Trust Package",
  FeeQuoted: 2495,
};

function feeItem(overrides = {}) {
  return {
    id: "42",
    webUrl: "https://sp.example/items/42",
    fields: { ...FEE_ITEM_FIELDS, ...overrides },
  };
}

function fakeDriveFiles({ pdfThrows = false, templates } = {}) {
  const calls = { downloads: [], uploads: [], conversions: [] };
  const files = templates || {
    "Templates/Single.docx": makeDocx([
      "Agreement with {client_names} for {flat_fee}.",
    ]),
    "Templates/Joint.docx": makeDocx(["Joint agreement with {client_names}."]),
  };
  return {
    calls,
    downloadByPath: async (path) => {
      calls.downloads.push(path);
      if (!files[path]) {
        const err = new Error("not found");
        err.status = 404;
        throw err;
      }
      return files[path];
    },
    uploadByPath: async (path, buffer, contentType) => {
      calls.uploads.push({ path, buffer, contentType });
      return {
        id: `id-${calls.uploads.length}`,
        webUrl: `https://sp.example/${encodeURI(path)}`,
      };
    },
    convertToPdf: async (itemId) => {
      calls.conversions.push(itemId);
      if (pdfThrows) {
        const err = new Error("conversion failed");
        err.status = 415;
        throw err;
      }
      return Buffer.from("%PDF");
    },
  };
}

function makeFeeEngine({ enabled = true, drive, mailer, activity } = {}) {
  const sp = fakeSharepoint();
  const act = activity || fakeActivity();
  const mail = mailer || fakeMailer();
  const driveFiles = drive || fakeDriveFiles();
  const engine = createStageEngine({
    sharepointClient: sp,
    activityClient: act,
    itemLock: createItemLock(),
    mailer: mail,
    michaelEmail: "michael@example.com",
    feeAgreement: {
      enabled,
      templateSingle: "Templates/Single.docx",
      templateJoint: "Templates/Joint.docx",
      draftsFolder: "Fee Agreement Drafts",
      driveFiles,
    },
    now: () => new Date("2026-12-12T20:00:00Z"),
  });
  return { engine, sp, act, mail, driveFiles };
}

test("Fee Agreement Draft fills the single template, saves Word and PDF, and emails only Michael", async () => {
  const { engine, sp, act, mail, driveFiles } = makeFeeEngine();

  const res = await engine.processItem(feeItem());

  assert.equal(res.action, "processed");
  assert.deepEqual(driveFiles.calls.downloads, ["Templates/Single.docx"]);
  const [docx, pdf] = driveFiles.calls.uploads;
  assert.equal(
    docx.path,
    "Fee Agreement Drafts/Doe, Jane - Fee Agreement DRAFT 2026-12-12.docx",
  );
  assert.deepEqual(docxParagraphs(docx.buffer), [
    "Agreement with Jane Doe for $2,495.00.",
  ]);
  assert.equal(
    pdf.path,
    "Fee Agreement Drafts/Doe, Jane - Fee Agreement DRAFT 2026-12-12.pdf",
  );
  assert.equal(pdf.contentType, "application/pdf");
  assert.deepEqual(driveFiles.calls.conversions, ["id-1"]);

  assert.equal(mail.calls.length, 1);
  assert.equal(mail.calls[0].to, "michael@example.com");
  assert.match(mail.calls[0].subject, /draft ready to review: Jane Doe/);
  assert.match(mail.calls[0].text, /Nothing has been sent to the client/);
  assert.match(mail.calls[0].html, /Fee%20Agreement%20Drafts/);

  assert.equal(act.calls.records.at(-1).outcome, "Success");
  assert.equal(
    sp.calls.updates.at(-1).fields.PreviousStage,
    "Fee Agreement Draft",
  );
});

test("a joint matter uses the joint template", async () => {
  const { engine, driveFiles } = makeFeeEngine();

  await engine.processItem(
    feeItem({
      JointClientFirstName: "John",
      JointClientLastName: "Doe",
      AlternateEmail: "john@example.com",
      FeeQuoted: 3795,
    }),
  );

  assert.deepEqual(driveFiles.calls.downloads, ["Templates/Joint.docx"]);
  assert.deepEqual(docxParagraphs(driveFiles.calls.uploads[0].buffer), [
    "Joint agreement with Jane Doe and John Doe.",
  ]);
});

test("a failed PDF conversion still delivers the Word draft and says so", async () => {
  const { engine, mail, driveFiles } = makeFeeEngine({
    drive: fakeDriveFiles({ pdfThrows: true }),
  });

  const res = await engine.processItem(feeItem());

  assert.equal(res.action, "processed");
  assert.equal(driveFiles.calls.uploads.length, 1);
  assert.match(mail.calls[0].text, /PDF copy: not created/);
});

test("missing fields email Michael once, record Failed without the generic alert, and leave the stage to retry", async () => {
  const { engine, sp, act, mail, driveFiles } = makeFeeEngine();

  const res = await engine.processItem(feeItem({ FeeQuoted: null }));

  assert.equal(res.action, "failed");
  assert.equal(driveFiles.calls.downloads.length, 0);
  assert.equal(mail.calls.length, 1);
  assert.match(mail.calls[0].subject, /not drafted yet: Jane Doe/);
  assert.match(mail.calls[0].text, /FeeQuoted/);
  assert.equal(act.calls.records.at(-1).outcome, "Failed");
  assert.equal(sp.calls.updates.length, 0);

  // An unrelated edit while still incomplete does not email again.
  await engine.processItem(feeItem({ FeeQuoted: null, Phone: "555" }));
  assert.equal(mail.calls.length, 1);

  // Filling the field in drafts it without another stage change.
  const done = await engine.processItem(feeItem());
  assert.equal(done.action, "processed");
  assert.match(mail.calls.at(-1).subject, /draft ready to review/);
});

test("a template tag the service does not fill fails the case with the alert naming the tag", async () => {
  const { engine, mail, driveFiles } = makeFeeEngine({
    drive: fakeDriveFiles({
      templates: {
        "Templates/Single.docx": makeDocx(["Rate: {hourly_rate}"]),
      },
    }),
  });

  const res = await engine.processItem(feeItem());

  assert.equal(res.action, "failed");
  assert.equal(driveFiles.calls.uploads.length, 0);
  assert.match(mail.calls[0].subject, /\[ALERT\]/);
  assert.match(mail.calls[0].text, /hourly_rate/);
});

test("with drafting switched off, Michael gets a reminder to draft by hand and nothing is generated", async () => {
  const { engine, mail, driveFiles } = makeFeeEngine({ enabled: false });

  const res = await engine.processItem(feeItem());

  assert.equal(res.action, "processed");
  assert.equal(driveFiles.calls.downloads.length, 0);
  assert.equal(mail.calls.length, 1);
  assert.match(mail.calls[0].subject, /Fee agreement to draft: Jane Doe/);
});

test("a draft email that fails to send fails the case so it retries", async () => {
  const mailer = {
    calls: [],
    sendEmail: async (input) => {
      mailer.calls.push(input);
      return input.subject.includes("[ALERT]")
        ? { ok: true }
        : { ok: false, error: "graph 500" };
    },
  };
  const { engine, act, sp } = makeFeeEngine({ mailer });

  const res = await engine.processItem(feeItem());

  assert.equal(res.action, "failed");
  assert.equal(act.calls.records.at(-1).outcome, "Failed");
  assert.equal(sp.calls.updates.length, 0);
});

// --- Engaged (Accepted) ----------------------------------------------------

function engagedItem(fields = {}) {
  return {
    id: "42",
    webUrl: "https://sp.example/item/42",
    fields: {
      Stage: "Engaged (Accepted)",
      PreviousStage: "Fee Agreement Sent",
      FirstName: "Jane",
      LastName: "Doe",
      MatterID: "00055-Doe",
      ...fields,
    },
  };
}

function fakeClientFolders({ created = true } = {}) {
  const calls = [];
  return {
    calls,
    ensureClientFolder: async (name) => {
      calls.push(name);
      return {
        name,
        created,
        webUrl: `https://sp.example/Clients/${name}`,
        subfolders: ["01 Intake", "02 Engagement and Fees"],
      };
    },
  };
}

test("Engaged makes the client folder, writes ClientFolderURL and emails Michael", async () => {
  const clientFolders = fakeClientFolders();
  const { engine, sp, act, mail } = makeEngine({
    engagement: { enabled: true, clientFolders },
  });

  const result = await engine.processItem(engagedItem());

  assert.equal(result.action, "processed");
  assert.deepEqual(clientFolders.calls, ["00055-Doe"]);
  assert.deepEqual(sp.calls.updates[0], {
    itemId: "42",
    fields: { ClientFolderURL: "https://sp.example/Clients/00055-Doe" },
  });
  assert.equal(sp.calls.updates[1].fields.PreviousStage, "Engaged (Accepted)");
  assert.equal(mail.calls.length, 1);
  assert.equal(mail.calls[0].to, "michael@example.com");
  assert.match(mail.calls[0].subject, /client folder ready for Jane Doe/);
  assert.match(mail.calls[0].text, /2 subfolders from _Template/);
  assert.equal(act.calls.records.at(-1).outcome, "Success");
});

test("Engaged names the folder MatterID - LastName when the ID lacks the name", async () => {
  const clientFolders = fakeClientFolders();
  const { engine } = makeEngine({
    engagement: { enabled: true, clientFolders },
  });

  await engine.processItem(engagedItem({ MatterID: "2026-004" }));

  assert.deepEqual(clientFolders.calls, ["2026-004 - Doe"]);
});

test("Engaged with no MatterID emails Michael once and leaves the stage to retry", async () => {
  const clientFolders = fakeClientFolders();
  const { engine, sp, act, mail } = makeEngine({
    engagement: { enabled: true, clientFolders },
  });

  const first = await engine.processItem(engagedItem({ MatterID: "" }));
  const second = await engine.processItem(engagedItem({ MatterID: "" }));

  assert.equal(first.action, "failed");
  assert.equal(second.action, "failed");
  assert.equal(clientFolders.calls.length, 0);
  assert.equal(sp.calls.updates.length, 0);
  assert.equal(mail.calls.length, 1);
  assert.match(mail.calls[0].subject, /set MatterID for Jane Doe/);
  assert.equal(act.calls.records.at(-1).outcome, "Failed");

  const third = await engine.processItem(engagedItem());
  assert.equal(third.action, "processed");
  assert.deepEqual(clientFolders.calls, ["00055-Doe"]);
});

test("Engaged with a ClientFolderURL already set makes no new folder", async () => {
  const clientFolders = fakeClientFolders();
  const { engine, sp, mail } = makeEngine({
    engagement: { enabled: true, clientFolders },
  });

  const result = await engine.processItem(
    engagedItem({ ClientFolderURL: "https://sp.example/Clients/old" }),
  );

  assert.equal(result.action, "processed");
  assert.equal(clientFolders.calls.length, 0);
  assert.equal(
    sp.calls.updates.some((u) => "ClientFolderURL" in u.fields),
    false,
  );
  assert.match(mail.calls[0].text, /already has a client folder/);
});

test("with client folders off, Engaged reminds Michael to make it by hand", async () => {
  const clientFolders = fakeClientFolders();
  const { engine, mail } = makeEngine({
    engagement: { enabled: false, clientFolders },
  });

  const result = await engine.processItem(engagedItem());

  assert.equal(result.action, "processed");
  assert.equal(clientFolders.calls.length, 0);
  assert.match(mail.calls[0].subject, /make the client folder for Jane Doe/);
});

test("a folder error fails the case with the generic alert, so it retries", async () => {
  const clientFolders = {
    ensureClientFolder: async () => {
      const err = new Error("Graph 503");
      err.status = 503;
      throw err;
    },
  };
  const { engine, sp, act, mail } = makeEngine({
    engagement: { enabled: true, clientFolders },
  });

  const result = await engine.processItem(engagedItem());

  assert.equal(result.action, "failed");
  assert.equal(sp.calls.updates.length, 0);
  assert.equal(act.calls.records.at(-1).outcome, "Failed");
  assert.match(mail.calls[0].subject, /Stage engine failed/);
});
