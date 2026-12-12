# Fee agreement template tags

The webhook server fills Michael's fee agreement template when a Client
Pipeline item moves to `Fee Agreement Draft`, or when Michael fills in the
`/fee-agreement` form (see
[`webhook-server/README.md`](../webhook-server/README.md#fee-agreement-drafts)).
The form uses the same tags; where the Source column names a pipeline
column, the form's field of the same meaning supplies it.
This page lists the tags the template can use. The template's wording is
Michael's legal text. It lives in SharePoint, not in this repo, and he
approves every change to it.

## Setting up the templates

1. Start from the approved Single and Joint agreements in Word.
2. Replace each client-specific value with a tag from the table below, typed
   with single braces: `{client1_name}`. Word may split a tag across
   formatting runs as you type; that is fine.
3. Save them in the Lehr Law Practice site's **Documents** library, for
   example `Templates/Fee Agreement - Single.docx` and
   `Templates/Fee Agreement - Joint.docx`.
4. Set `FEE_AGREEMENT_TEMPLATE_SINGLE` and `FEE_AGREEMENT_TEMPLATE_JOINT` in
   Railway to those paths. Drafting stays off until
   `FEE_AGREEMENT_DRAFTS_ENABLED=true`.
5. Test with a pipeline item for yourself before switching it on for
   clients.

A tag that is not in this table stops the draft and emails Michael an
`[ALERT]` naming it, so a typo never leaves a silent blank in an agreement.

## Values

| Tag                                       | Example                       | Source                                                                     |
| ----------------------------------------- | ----------------------------- | -------------------------------------------------------------------------- |
| `{client1_name}` / `{client1_name_upper}` | Jane Doe / JANE DOE           | `FirstName` + `LastName`                                                   |
| `{client1_email}`                         | jane@example.com              | `Email`                                                                    |
| `{client2_name}` / `{client2_name_upper}` | John Doe / JOHN DOE           | `JointClientFirstName` + `JointClientLastName` (blank for a single client) |
| `{client2_email}`                         | john@example.com              | `AlternateEmail` (joint only)                                              |
| `{client_names}` / `{client_names_upper}` | Jane Doe and John Doe         | Both names, or one                                                         |
| `{product_label}`                         | Complete Living Trust Package | `DesiredProductLabel`                                                      |
| `{product_code}`                          | TRUST_PACKAGE                 | `DesiredProductCode`                                                       |
| `{flat_fee}`                              | $3,950.00                     | `FeeQuoted`                                                                |
| `{installment_1}`                         | $1,897.00                     | `FeeFirstInstallment`, or half of the fee in whole dollars                 |
| `{installment_2}`                         | $1,898.00                     | The rest of the fee                                                        |
| `{agreement_date}`                        | December 12, 2026             | The day the draft is made (Pacific time)                                   |

The names come from the consultation request form. The review email asks
Michael to confirm each client's full legal name.

## Sections

Wrap text in a section to include it only when the condition holds. Put
the opening and closing tags in their own paragraphs to drop the whole
paragraph.

| Section                                     | Included when                                                                 |
| ------------------------------------------- | ----------------------------------------------------------------------------- |
| `{#joint}…{/joint}`                         | Two clients (joint-representation section, second signature block)            |
| `{#single}…{/single}`                       | One client                                                                    |
| `{#two_installments}…{/two_installments}`   | The fee is paid in two parts                                                  |
| `{#one_payment}…{/one_payment}`             | `FeeFirstInstallment` equals the whole fee                                    |
| `{#trust_account}…{/trust_account}`         | `FeeOperatingAccount` is No (the default): advance fees held in trust         |
| `{#operating_account}…{/operating_account}` | `FeeOperatingAccount` is Yes: the Rule 1.15(b) disclosures and client consent |
| `{#trust_package}…{/trust_package}`         | The service is the Complete Living Trust Package (ticks the scope checkboxes) |

Any section can also be negated with `^`, for example `{^joint}…{/joint}`.

## The current templates (2026-12-12)

Built from David's combined-review Single and Joint drafts with his tracked
changes accepted and his review comments removed. They were uploaded on
2026-12-12 to the site's **Documents** library as
`Templates/Fee Agreement - Single.docx` and
`Templates/Fee Agreement - Joint.docx`, the paths set in Railway, and the
`/fee-agreement` form fills them. Pipeline drafting stays off.

They are not yet approved. Each opens with a red line saying so, which comes
out when Michael approves the wording. The removed comments were the open
"Decision for Michael" questions (Rule 1.15(b) wording, hourly billing for
revisions, refund milestones, incapacity, client materials, text messages,
and in the Joint draft the divorce warning). They still need his answers.

- Names, emails, fee and installments are tags. Address, phone, signing
  dates and signatures are blank lines filled at signing. Neither draft has
  an agreement date (it takes effect when Michael countersigns), so
  `{agreement_date}` is not used.
- The five scope checkboxes are
  `[{#trust_package}X{/trust_package}{^trust_package} {/trust_package}]`,
  so they show `[X]` for the trust package and `[ ]` for any other service,
  which also warns Michael to tick them by hand.
- The Key terms row and Paragraphs 2 and 3 use `{#two_installments}` and
  `{#one_payment}` inline. One payment (`FeeFirstInstallment` equal to the
  fee) shows the label "Payment" and "due in full when this Agreement is
  signed", and Paragraph 3 reads "The Flat Fee is due in full when Client
  signs this Agreement" (Joint: "when both Clients have signed"). That
  wording is new and is part of what Michael approves. The Rule 1.15
  disclosure and the Client Election lines still say "each installment" in
  a one-payment agreement.
- The trust-or-operating-account election stays for the client to tick and
  initial. `FeeOperatingAccount` does not change these templates.
- Every section tag sits inside an existing paragraph, so no paragraph or
  table row is dropped or repeated.

## What the template must still contain

The service fills values. It does not check the template's wording. Before
switching drafting on, Michael confirms the template covers what the review
checklist asks about: the basis of compensation, the nature of the services
and each side's responsibilities (Bus. & Prof. Code § 6148(a)), the Rule
1.15(b) disclosures in the operating-account section, the Rule 1.4.2
insurance disclosure if it applies, consent to electronic signatures (Civ.
Code § 1633.5(b)), and, in the Joint template, the joint-representation
consent.
