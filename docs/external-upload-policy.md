# External Upload & Sharing Policy (D14 — v1)

**Status:** Draft for Michael's approval (**[D14]** in [`docs/client-pipeline.md`](./client-pipeline.md#L738); closes operational scope for **G7**).  
**Method:** SharePoint / OneDrive **Request files** — manual per-matter links for v1.  
**Scope:** Applies to the `Lehr Law Practice` SharePoint site (`Clients` document library) and any OneDrive/SharePoint external document collection from clients.

---

## 1. Decision Summary

- **Chosen method:** SharePoint **Request files** pointing at each engaged matter's `01 Intake` subfolder.
- **Why:** Clients upload from any browser without creating a Microsoft or Clio account; uploaders cannot see existing files in the folder; files land directly inside the firm's Microsoft 365 tenant rather than a third-party form vendor (Jotform).
- **Manual v1 boundary (G7):** Links are created and closed manually by Michael/staff. Automated link creation via Microsoft Graph or Power Automate is unproven and out of scope for v1.

---

## 2. Microsoft 365 Admin Prerequisites (One-Time Setup)

Nothing is created yet. Before generating the first file-request link, a Microsoft 365 / SharePoint administrator must verify these tenant and site settings:

1. **Tenant external sharing:** In the SharePoint Admin Center (**Policies → Sharing**), SharePoint/OneDrive external sharing must allow **Anyone** links. If sharing is restricted to _New and existing guests_ or _Only people in your organization_, the **Request files** option will not appear.
2. **Default link guardrail:** Set the default sharing link type to **Specific people** (or _Only people in your organization_) so staff never accidentally create an "Anyone" view/edit link on a client folder.
3. **Verify/enable Request files flags (SharePoint Online Management Shell):**
   ```powershell
   Connect-SPOService -Url https://<tenant>-admin.sharepoint.com

   # Check current tenant settings
   Get-SPOTenant | Select-Object CoreRequestFilesLinkEnabled, OneDriveRequestFilesLinkEnabled, SharingCapability

   # Enable if False
   Set-SPOTenant -CoreRequestFilesLinkEnabled $true
   Set-SPOTenant -OneDriveRequestFilesLinkEnabled $true

   # Verify/enable on the Lehr Law Practice site
   Set-SPOSite -Identity "https://<tenant>.sharepoint.com/sites/<site-name>" -RequestFilesLinkEnabled $true
   ```
4. **Confirm on a test folder:** Create a temporary test folder, select it, and confirm **Request files** appears in the command bar and accepts an upload in an incognito browser window without exposing folder contents. Delete the test folder afterward.

---

## 3. Per-Matter Upload Lifecycle

Follow this sequence for every engaged matter (never at the initial inquiry stage):

1. **Create the matter folder at engagement**
   - In the `Clients` library, copy `_Template` and rename the copy using the matter number and a short label (omit full names, family details, and matter descriptions—folder names appear in URLs).
   - Verify all six subfolders copied (`01 Intake` through `06 Correspondence`).
   - Save the folder URL in `ClientFolderURL` on the `Client Pipeline` list item.
2. **Generate a unique Request files link**
   - Select the matter's **`01 Intake`** subfolder (never the matter root and never a shared firm-wide intake folder).
   - Click **Request files** and enter a neutral prompt (e.g., `Intake Documents — <MatterNumber>`).
   - Save the generated URL in `FileRequestURL` on the `Client Pipeline` list item.
3. **Send only to a verified address**
   - Email the link only to the client's verified `Email` address on the `Client Pipeline` item.
4. **Confirm uploader identity for sensitive submissions**
   - **Request files** links do not authenticate the uploader. When files arrive, confirm with the client (by email or during review) before relying on or filing sensitive records (e.g., deeds, account statements, tax returns, or IDs).
5. **Close the link after intake**
   - Once required intake documents are received, select `01 Intake` → **Manage access** → **Links** and delete/disable the file-request link.
   - Record the closure timestamp in `FileRequestClosedAt` on the `Client Pipeline` item.

---

## 4. Prohibited Practices

- **No shared intake folder:** Never use a single folder or link for multiple clients or matters.
- **No "Anyone" view/edit links:** Never share a client folder or file with an "Anyone with the link" view or edit permission.
- **No sensitive documents in Jotform:** Keep financial statements, deeds, policies, IDs, and SSNs out of the intake questionnaire.

---

## 5. Governance & Cal Bar Technology Duty (Formal Opinion 2020-203)

- **Access & MFA:** Require MFA on all Microsoft 365 accounts with access to the `Lehr Law Practice` site.
- **Audit trail:** Keep Microsoft Purview / SharePoint audit logging enabled for file uploads, link creation, and link removal.
- **Open-link review:** Use the `Client Pipeline` list (`FileRequestURL` populated while `FileRequestClosedAt` is blank) to spot and close stale upload links after intake completes.
