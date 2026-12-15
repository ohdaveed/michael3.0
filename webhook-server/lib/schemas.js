"use strict";

// Structural validation for the three inbound webhook payloads.
//
// Before this, every handler read its fields with optional chaining and `||`
// defaults, so a malformed body produced empty strings that flowed all the
// way into an email and a SharePoint row instead of being rejected. These
// schemas fail fast at the route boundary.
//
// Every object here is `.loose()`, and that is load-bearing rather than
// stylistic. Zod strips undeclared keys by default, so a plain `.object()`
// validates the shape and then silently deletes everything it was not told
// about — including fields the handlers still read. That turned validation
// into data loss: `event.end_time` reached SharePoint as an undefined
// ConsultEnd, and `invitee.cancellation.reason` was dropped so every
// cancellation email read "(no reason given)".
//
// Declaring each of those individually would only fix the two we noticed.
// `.loose()` fixes the class: the shape is checked, unrecognised keys pass
// through untouched. That also matches the intent — Tally and Calendly add
// keys on their own release schedule, and neither rejecting nor discarding
// an unrecognised one is our call to make.
//
// **Keep new object schemas `.loose()`.** A bare `.object()` here will not
// fail a test; it will quietly delete a field somewhere downstream.

const { z } = require("zod");
const contract = require("../product-contract.json");

const PRODUCT_CODES = contract.products.map((p) => p.code);

// --- Tally ------------------------------------------------------------------

// A field's `value` is a string for text inputs, an array of option IDs for
// choice inputs, a number for numeric ones, or null when left blank.
// resolveTallyFieldValue() in server.js turns all of those into a string.
const tallyFieldSchema = z.looseObject({
  key: z.string().optional(),
  label: z.string(),
  type: z.string().optional(),
  value: z
    .union([z.string(), z.number(), z.boolean(), z.array(z.string()), z.null()])
    .optional(),
  options: z
    .array(z.looseObject({ id: z.string(), text: z.string() }))
    .optional(),
});

const tallyWebhookSchema = z.looseObject({
  eventId: z.string().optional(),
  createdAt: z.string().optional(),
  data: z.looseObject({
    submissionId: z.string().optional(),
    formId: z.string(),
    fields: z.array(tallyFieldSchema).default([]),
  }),
});

// --- Calendly ---------------------------------------------------------------

const calendlyWebhookSchema = z.looseObject({
  event: z.string(),
  payload: z
    .looseObject({
      uri: z.string().optional(),
      email: z.string().optional(),
      name: z.string().optional(),
      first_name: z.string().nullish(),
      last_name: z.string().nullish(),
      cancel_url: z.string().optional(),
      reschedule_url: z.string().optional(),
      // A reschedule fires invitee.canceled (rescheduled: true, new_invitee)
      // for the old booking and invitee.created (old_invitee) for the new
      // one, in no guaranteed order.
      rescheduled: z.boolean().nullish(),
      old_invitee: z.string().nullish(),
      new_invitee: z.string().nullish(),
      // UTM values from the booking link; utm_content carries the signed
      // pipeline-row tag set by lib/booking-approval.js.
      tracking: z.looseObject({ utm_content: z.string().nullish() }).nullish(),
      // Present on invitee.* events; the handler reads name/email off it.
      invitee: z
        .looseObject({
          name: z.string().optional(),
          first_name: z.string().nullish(),
          last_name: z.string().nullish(),
          email: z.string().optional(),
          rescheduled: z.boolean().nullish(),
          old_invitee: z.string().nullish(),
          new_invitee: z.string().nullish(),
        })
        .optional(),
      // Calendly sends this two ways depending on how the hook is wired: an
      // expanded object when something upstream enriches the payload (what
      // server.test.js's fixture models), or the bare scheduled-event URI
      // string on a direct v2 invitee.* delivery. Accept both.
      //
      // This must stay a union. Before validation existed the handler read
      // `payload.event || {}` and a string simply degraded start_time to
      // "(unknown)"; rejecting the string outright would turn that graceful
      // degradation into a 400 that drops a real booking on the floor.
      event: z
        .union([
          z.string(),
          z.looseObject({
            name: z.string().optional(),
            start_time: z.string().optional(),
          }),
        ])
        .optional(),
      // Calendly's v2 invitee.* delivery: the scheduled event's details,
      // alongside the bare URI in `event`.
      scheduled_event: z
        .looseObject({
          name: z.string().optional(),
          start_time: z.string().optional(),
          end_time: z.string().optional(),
        })
        .optional(),
      questions_and_answers: z
        .array(
          z.looseObject({
            question: z.string().default(""),
            answer: z.string().nullish(),
          }),
        )
        .optional(),
    })
    .default({}),
});

// --- Microsoft Graph change notifications -----------------------------------

const graphNotificationSchema = z.looseObject({
  value: z
    .array(
      z.looseObject({
        clientState: z.string().nullish(),
        resource: z.string().optional(),
        resourceData: z.looseObject({ id: z.string().optional() }).nullish(),
        subscriptionId: z.string().optional(),
        changeType: z.string().optional(),
      }),
    )
    .default([]),
});

// --- Website Assistant chat lead --------------------------------------------

const chatLeadSchema = z
  .looseObject({
    firstName: z.string().trim().min(1).max(80),
    lastName: z.string().trim().min(1).max(80),
    message: z.string().trim().min(1).max(2000),
    email: z
      .string()
      .trim()
      .max(254)
      .refine((v) => v === "" || z.email().safeParse(v).success, {
        error: "Invalid email address",
      })
      .default(""),
    phone: z.string().trim().max(40).default(""),
    serviceCode: z.enum(PRODUCT_CODES).default("NOT_SURE_OTHER"),
    topic: z.string().trim().max(120).default(""),
    referringUrl: z.string().trim().max(500).default(""),
    submissionId: z.string().trim().max(100).optional(),
    website: z.string().trim().max(200).default(""),
  })
  .refine(
    (data) =>
      data.email.length > 0 || (data.phone.match(/\d/g) || []).length >= 7,
    {
      error:
        "Provide an email address or a phone number with at least 7 digits",
    },
  );

// --- Jotform webhook ---------------------------------------------------------

// Jotform posts multipart form fields; rawRequest is a JSON string of the
// answers. A non-JSON string becomes a validation issue rather than a throw.
const jotformWebhookSchema = z.looseObject({
  formID: z.string().min(1),
  submissionID: z.string().min(1),
  rawRequest: z
    .string()
    .transform((value, ctx) => {
      try {
        return JSON.parse(value);
      } catch {
        ctx.addIssue({
          code: "custom",
          message: "rawRequest is not valid JSON",
        });
        return z.NEVER;
      }
    })
    .pipe(z.looseObject({})),
});

// --- Clio Manage webhook ------------------------------------------------------

// https://docs.developers.clio.com/guides/clio-manage/webhooks/ — an event is
// { data: { id, ...selected fields }, meta: { event, webhook_id } }, and the
// handshake carries the new webhook's id as data.webhook_id. Ids are integers.
const clioId = z.coerce.number().int().positive();

const clioEventSchema = z.looseObject({
  data: z.looseObject({ id: clioId }),
  meta: z.looseObject({ event: z.string().min(1), webhook_id: clioId }),
});

const clioHandshakeSchema = z.looseObject({
  data: z.looseObject({ webhook_id: clioId }),
});

// Returns { ok: true, data } or { ok: false, error } so callers branch on a
// value instead of try/catch — the handlers already own their error paths.
function parse(schema, body) {
  const result = schema.safeParse(body);
  if (result.success) return { ok: true, data: result.data };
  return {
    ok: false,
    error: z.prettifyError(result.error) || "invalid payload",
  };
}

module.exports = {
  tallyWebhookSchema,
  calendlyWebhookSchema,
  graphNotificationSchema,
  chatLeadSchema,
  jotformWebhookSchema,
  clioEventSchema,
  clioHandshakeSchema,
  parseTallyWebhook: (body) => parse(tallyWebhookSchema, body),
  parseCalendlyWebhook: (body) => parse(calendlyWebhookSchema, body),
  parseGraphNotification: (body) => parse(graphNotificationSchema, body),
  parseChatLead: (body) => parse(chatLeadSchema, body),
  parseJotformWebhook: (body) => parse(jotformWebhookSchema, body),
  parseClioEvent: (body) => parse(clioEventSchema, body),
  parseClioHandshake: (body) => parse(clioHandshakeSchema, body),
};
