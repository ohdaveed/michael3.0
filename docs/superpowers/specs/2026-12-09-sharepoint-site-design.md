# Lehr Law Practice SharePoint site: survey and design plan

_2026-12-09. Status: applied on 2026-12-09, including the home page and the row corrections in §5. Open: the code gap in §5 (`OnboardingSent` has no writer), deleting the orphaned sharing-link group (needs a site owner), and client folders (wait for the first engagement)._

The coding agent can now change this site's structure (`Sites.Selected` with
`manage` on the one site, see `docs/sharepoint-agent-access-setup.md`). This
document records what the site holds today, compares it with
`docs/client-pipeline.md` §4, and proposes changes in priority order.

## Ground rules for the build

- **The two live lists are touched additively.** `Client Pipeline` and
  `Pipeline Activity` are written by `webhook-server`, and the stage engine
  reacts to item changes on `Client Pipeline`. No existing column is renamed,
  retyped or deleted without its own approval. Adding a column, a choice value,
  an index or a view changes no item, so it gives the stage engine nothing to
  react to.
- **No item edits as part of the design work.** (The one exception, correcting `OnboardingSent` on rows 20 and 24, was approved separately; see §5.) Where a fix would also change
  existing rows, that is called out and asked separately.
- **Changes are applied by a script from a reviewed definition**, not by
  clicking, so the change is in a PR before it is on the site and can be
  replayed on a test site.
- **The agent's role goes back to `write`** when the design work is done.

## 1. What the site holds today

Read on 2026-12-09 with the agent's certificate. Only structure and counts were
read; no item content beyond stage, source and booleans.

| Item                  | State                                                                                                                                |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Site                  | "Lehr Law Practice", a Microsoft 365 group site created 2026-07-24. Description still says "Calendly/Tally intake sync".             |
| Navigation            | Home, Conversations, Documents, Notebook, Pages, Site contents. Neither pipeline list is linked.                                     |
| Pages                 | `Home.aspx` only, the default group home page.                                                                                       |
| `Client Pipeline`     | 4 rows. 32 columns. One view (`All Items`, every column, sorted by ID). `Email` and `CalendlyEventURI` indexed. Versioning on (500). |
| `Pipeline Activity`   | 2 rows, both `stage:Consult Held`. 12 columns, matching §4.2. One view. Versioning on (50).                                          |
| `Documents`           | Empty. No `Clients` library exists.                                                                                                  |
| Other libraries       | `Site Assets` (1 file), `Site Pages` (1 page), `Form Templates` and `Style Library` (empty, created by SharePoint).                  |
| Hidden lists          | "SharePoint Site Missing Links" is a hidden list SharePoint creates itself. Nothing in the repo uses it. Leave it alone.             |
| Permissions           | The site's three standard groups, plus a sharing-link group for an **organization-wide edit link** (see §2, finding 5).              |
| Lists in §4 not built | `Matter Tasks` (§4.3), `Product Playbooks` (§4.4), the `Clients` library (§4.5).                                                     |

## 2. Findings, most urgent first

### 1. Questionnaire receipts will fail on the first real one (live bug)

`lib/intake-receipt.js` writes `IntakeReceived` and `IntakeReceivedAt`. The live
column was created with the name cut short: its internal name is
`IntakeReceivedA`. Graph writes by internal name, so the update is rejected with
a 400 and Michael gets "[ALERT] Questionnaire received but not recorded", whose
text tells him to add columns he can see already exist. No receipt has been
recorded yet (none in `Pipeline Activity`, `IntakeReceived` is unset or false on
every row), so it has not fired.

**Proposed fix:** add a Date and Time column with the internal name
`IntakeReceivedAt`. That is additive, needs no code change and no Railway deploy,
and the receipt then works as written. Delete the empty `IntakeReceivedA` column
afterwards, as a separate approved step. The alternative, changing the code to
write `IntakeReceivedA`, bakes the typo into the service and the spec.

**Done 2026-12-09:** the `IntakeReceivedAt` column was added (Graph `201`; read back as internal name `IntakeReceivedAt`, type DateTime; no item edited). The empty `IntakeReceivedA` column was then deleted (Graph `204`; it held no value on any of the 4 rows and nothing in the repo referred to it).

### 2. `Booking Link Sent` is written but is not a Stage choice

`lib/pipeline-sync.js` sets `Stage = "Booking Link Sent"` on approval, and §4.1
lists it as a stage. The live `Stage` choices don't include it. Graph stored the
value anyway (two rows have `BookingLinkSentAt` set and moved on normally), but
in the SharePoint UI the value can't be picked or filtered, and editing such a
row by hand may push it to a listed choice.

**Proposed fix:** add `Booking Link Sent` to the `Stage` choices, after
`New Inquiry`. Additive.

### 3. `OnboardingSent` defaults to Yes

The column's default is `Yes`, so every new row claims onboarding was sent: all
4 rows show it, including two still at `Consult Scheduled`. No code reads or
writes the column, so nothing breaks, but it is wrong information for Michael.

**Proposed fix:** set the default to `No`. That affects only future rows.
Correcting the 4 existing rows is an item edit and needs its own yes; the stage
engine compares `Stage` with `PreviousStage`, so it would not act on it.

### 4. `Stage` is not indexed

§4.1 says to index `Email`, `Stage` and `NextActionDue`. `Stage` is not indexed
and `NextActionDue` doesn't exist. With 4 rows this changes nothing today; it
matters once views filter on `Stage` and the list grows.

**Proposed fix:** index `Stage` and `ConsultStart` (both used by the views
below).

### 5. An organization-wide edit link exists

The site has a sharing-link group named `SharingLinks.…OrganizationEdit…`: a
"people in your organization can edit" link to something on the site. §4 asks
for restricted membership. If the organization is only Michael, the risk is
small; if anyone else has an account, they can edit whatever that link points
to.

**Proposed action:** Michael checks Site contents → the item's **Manage access**
and removes the link if it isn't needed. The agent's `manage` role does not
cover sharing, and this is a decision for him anyway.

### 6. Stale description and leftovers

- The site description mentions Tally, which is retired.
- `TallySubmissionID` is still written by the website-message path for its
  duplicate check, so it stays.

**Proposed fix:** update the site description. Leave the column.

## 3. Proposed design

### 3.1 Views on `Client Pipeline`

`All Items` stays as it is. New public views, each showing about ten columns
instead of 32:

| View                  | Shows                                                                                  | Columns                                                                                 |
| --------------------- | -------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| **Needs my review**   | `Stage = New Inquiry`, newest first                                                    | Title, Source, DesiredProductLabel, InquiryReceivedAt, Notes                            |
| **Upcoming consults** | `Stage = Consult Scheduled`, sorted by `ConsultStart`                                  | Title, ConsultStart, ConsultTimeZone, DesiredProductLabel, Phone, Email                 |
| **Active matters**    | Stage from `Consult Held` to `Funding/Follow-up`, grouped by Stage                     | Title, Stage, StageChangedAt, DesiredProductLabel, ConflictCheckStatus, AgreementStatus |
| **Waiting on client** | `Booking Link Sent` older than 3 days, or `Consult Held` with `IntakeReceived` not Yes | Title, Stage, BookingLinkSentAt, StageChangedAt, Email                                  |
| **Closed**            | `Complete`, `Declined`, `No Response`, `Not a Fit`, `Consult Cancelled`                | Title, Stage, StageChangedAt, Notes                                                     |

**Needs my review** becomes the default view. The daily digest already covers
some of this by email; the views are for when Michael opens the list.

The "operational dashboard" views in §5 (automation errors, unmatched events and
so on) depend on columns that don't exist yet (`LastProcessedEventKey`,
`NextAction`, `ClientFolderURL`). They are left out until those columns have a
writer.

### 3.2 Views on `Pipeline Activity`

- **Failures**: `Outcome` is `Failed`, newest first.
- **Recent**: the last 30 days, newest first. This becomes the default.

### 3.3 `Clients` document library (§4.5)

- A new library `Clients`, major versioning on.
- A `_Template` folder with the six subfolders from §4.5
  (`01 Intake` … `06 Correspondence`).
- A **Recently modified** view.
- No automation: nothing creates matter folders yet, and `ClientFolderURL` has no
  writer. Folders are copied from `_Template` by hand until a cloning method is
  proven (§4.5 warns that the built-in copy is unreliable for nested folders).

**Blocked on Michael:** the matter-number format for folder names
(`MatterNumber - ShortName`), and the retention policy **[D13]**. The library can
be created before both are settled; folders for real matters should wait.

### 3.4 Navigation and home page

- Quick launch: add **Client Pipeline** (opening on Needs my review),
  **Pipeline Activity** and **Clients**, above Documents. Keep Conversations and
  Notebook, which the Microsoft 365 group provides.
- Home page: a short page with three list web parts (Needs my review, Upcoming
  consults, Failures). Optional. It uses the Graph pages API and can come last.

### 3.5 Deliberately not built

- **`Matter Tasks` and `Product Playbooks` (§4.3, §4.4)**: no code reads or
  writes them, and the playbook numbers are Michael's decision **[D16]**. Empty
  lists invite hand-entered data that the pipeline then ignores.
- **The remaining §4.1 columns** (payment, timeline, nudges, joint client and so
  on): added when a flow or a person actually starts filling them, not ahead of
  time.

## 4. How it would be applied

1. A definition file listing the columns, choices, indexes, views, library and
   navigation entries, plus a small apply script that reads it and calls Graph
   and SharePoint REST with the agent's certificate. It lives outside `public/`,
   `scripts/` and `webhook-server/`, so merging it triggers neither the Bluehost
   nor the Railway deploy.
2. The script supports a dry run that prints what would change.
3. Order: finding 1 first, on its own approval. Then findings 2 to 4, then the
   views, then the library and navigation, then the home page. Each step is
   verified by reading the site back.
4. Rollback: views, the library, the index and the new choice value can be
   removed without touching any item. The `OnboardingSent` default can be set
   back.
5. Afterwards: the agent's grant goes back to `write`, and `docs/client-pipeline.md`
   §4 is updated to match what was built.

## 5. As applied (2026-12-09)

`ops/sharepoint/site.json` is the definition and `ops/sharepoint/apply_site.py`
applies it (dry run by default, `--apply` to change the site). A second dry run reported nothing to change. At the time the script compared only a view's columns, not its filter, so the view filters were confirmed by reading them back separately; it now compares filters and page content as well. Read back independently afterwards:

- `Stage` has `Booking Link Sent` after `New Inquiry`; `Stage` and `ConsultStart` are indexed; `OnboardingSent` defaults to `0` (No).
- `Client Pipeline` views: All Items, **Needs my review** (default), Upcoming consults, Active matters, Waiting on client, Closed. Each view's query ran; the row counts matched the rows' stages.
- `Pipeline Activity` views: All Items, **Recent** (default), Failures.
- `Clients` library with `_Template` and its six subfolders, and a Recently modified view.
- Quick launch: Home, Client Pipeline, Pipeline Activity, Clients, then the group's own links.
- No item changed: the 4 rows' last-modified times all predate the run, and Pipeline Activity still holds 2 entries.

Three things learned while applying, now handled in the script:

- SharePoint REST rejects `ViewTypeKind` on a new view.
- Graph answers a `defaultValue` change on a Yes/No column with success and changes nothing, so defaults go through REST.
- SharePoint returns 503 under a burst of schema calls; the script retries with `Retry-After`, and checks an existing view's fields as well as its title.

### Follow-up the same day

- **Rows.** `OnboardingSent` set to No on rows 20 and 24 (both at Consult Scheduled, so no questionnaire had gone out). Rows 21 and 23 were left at Yes: the Consult Held handler emailed them the questionnaire, which is what the column records. The edits caused no stage-engine activity; Pipeline Activity still holds 2 entries.
- **Code gap this exposed.** Nothing writes `OnboardingSent` or `OnboardingSentAt`. The old default of Yes hid that. With the default now No, a row that reaches Consult Held gets the invite email but keeps `OnboardingSent = No`. Fix: have `handleConsultHeld` in `webhook-server/lib/stage-engine.js` write both fields after the invite is sent. That is a Railway deploy, so it is its own PR.
- **Organization-wide link.** Its target no longer exists (no file, folder, list or item has its ID) and its group has no members, so it grants nothing. Removing the group needs a site owner (the agent's `manage` role gets 403): Site settings → People and groups → the group starting `SharingLinks.77740d9b`.
- **Client folders.** Not created. §4.5 names a folder `MatterNumber - ShortName` and creates it at engagement; none of the 4 rows is engaged or has a `MatterID`, so folders now would need invented matter numbers. `_Template` is ready.
- **Home page.** `Pipeline.aspx` ("Client pipeline") is published and is now the site's welcome page: a short intro and links to the ten views, each with a one-line description (all 10 links resolve). Graph's page API does not support the List web part, so the page links to the views instead of embedding them. The old `Home.aspx` is still in Site Pages; setting the welcome page back to `SitePages/Home.aspx` restores it.

### After the review (2026-12-09)

A fresh reviewer agent checked the site against the code. Changes applied
through `site.json`, each confirmed by a clean second dry run:

- **`ClosedReason` column added** (Choice: Outside practice area, Not a fit,
  At capacity, Conflict, Closed silently, matching `decline-email.js`).
  `recordLeadDeclined` writes it, so before this every decline write would
  have failed once `DECLINE_ENABLED` was set. The survey in §1–2 missed it.
- **`Source` gained Phone and Referral**, as §4.1 of `client-pipeline.md`
  lists.
- **Views changed to match the code:**
  - _Upcoming consults_ shows today onward, plus bookings with no date.
  - New _Consults to mark as held_ lists booked consults whose date has passed.
  - New _Questionnaire to send_ lists Consult Held rows where `OnboardingSent` is not Yes.
  - _Consult Cancelled_ moved from _Closed_ to _Waiting on client_, because `sharepoint.js` treats it as open.
  - _Waiting on client_ waits 7 days on an unused booking link and counts a questionnaire only once it was sent.
  - Views sort and show `Modified`, not `StageChangedAt`, which only the Consult Held step and the decline path write.
- **Three guide pages:** Stage guide, How a request moves through the
  pipeline, and Client folders, linked from a Guides section on the home
  page. The home page's Failures note was wrong: Failed entries stay after a
  later retry succeeds.
- **`apply_site.py` now:**
  - compares view filters and page content;
  - updates existing pages;
  - adds columns but never changes existing ones;
  - escapes apostrophes in REST titles.

Graph adds a new column to the list's default view. The script removes it
again in the same run.

## 6. Decisions needed

| #   | Decision                                                                                      | Who     |
| --- | --------------------------------------------------------------------------------------------- | ------- |
| 1   | ~~Add the `IntakeReceivedAt` column now~~ and delete `IntakeReceivedA` (both done 2026-12-09) | David   |
| 2   | Approve the views, the Stage choice, the index and the default change                         | David   |
| 3   | ~~Correct `OnboardingSent` on the 4 existing rows~~ (done: rows 20 and 24 set to No)          | David   |
| 4   | Keep or remove the organization-wide edit link                                                | Michael |
| 5   | Matter-number format for client folders, and retention **[D13]**                              | Michael |
| 6   | ~~Whether to build the home page~~ (done: `Pipeline.aspx`)                                    | David   |
