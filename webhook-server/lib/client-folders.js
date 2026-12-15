"use strict";

const { createGraphClient } = require("./graph-client");
const { encodeDrivePath } = require("./drive-files");

// The client folder for an engaged matter (docs/client-pipeline.md §4.5):
// one folder in the Lehr Law Practice site's `Clients` library, named
// "MatterID - ShortName", holding the numbered subfolders of `_Template`.
//
// §4.5 warns that copying a nested folder tree is unreliable, so nothing is
// copied: the template's numbered subfolders ("01 Intake" ... "06
// Correspondence") are read and recreated by name. Files in the template, and
// product folders under it (`_Template/<ProductCode>/`), are not carried over.
//
// Every step is safe to repeat. A folder that already exists (409) is reused,
// so a stage-engine retry after a partial failure finishes the job instead of
// adding "(1)" copies.

const TEMPLATE_SUBFOLDER = /^\d{2} /;

// SharePoint refuses these characters in a file or folder name, and a name
// that starts or ends with a space or ends with a dot.
function sanitizeFolderName(name) {
  return String(name || "")
    .replace(/["*:<>?/\\|#%~&{}]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\.+$/, "")
    .trim();
}

// "MatterID - LastName". A Clio display number often already carries the
// client's last name ("00012-Smith"); the name is not repeated then. Only the
// last name: no full names in folder URLs (§4.5).
function buildFolderName({ matterId, lastName }) {
  const id = sanitizeFolderName(matterId);
  if (!id) return "";
  const last = sanitizeFolderName(lastName);
  if (!last || id.toLowerCase().includes(last.toLowerCase())) return id;
  return `${id} - ${last}`;
}

function createClientFolders({
  graphClient = createGraphClient(),
  siteId = process.env.SHAREPOINT_SITE_ID,
  libraryName = "Clients",
  templateFolder = "_Template",
} = {}) {
  let driveId = null;

  async function clientsDriveId() {
    if (driveId) return driveId;
    const data = await graphClient.graphFetch(
      `/sites/${siteId}/drives?$select=id,name`,
    );
    const drive = (data.value || []).find((d) => d.name === libraryName);
    if (!drive) {
      throw new Error(`SharePoint library "${libraryName}" not found`);
    }
    driveId = drive.id;
    return driveId;
  }

  async function templateSubfolders(drive) {
    const data = await graphClient.graphFetch(
      `/drives/${drive}/root:/${encodeDrivePath(templateFolder)}:/children?$select=id,name,folder`,
    );
    return (data.value || [])
      .filter((child) => child.folder && TEMPLATE_SUBFOLDER.test(child.name))
      .map((child) => child.name)
      .sort();
  }

  // Creates the folder, or returns the one already there.
  async function ensureFolder(drive, parentPath, name) {
    const parent =
      parentPath === "" ? "root" : `root:/${encodeDrivePath(parentPath)}:`;
    try {
      return await graphClient.graphFetch(
        `/drives/${drive}/${parent}/children`,
        {
          method: "POST",
          body: JSON.stringify({
            name,
            folder: {},
            "@microsoft.graph.conflictBehavior": "fail",
          }),
        },
      );
    } catch (err) {
      if (err.status !== 409) throw err;
      const path = parentPath ? `${parentPath}/${name}` : name;
      const existing = await graphClient.graphFetch(
        `/drives/${drive}/root:/${encodeDrivePath(path)}`,
      );
      if (!existing.folder) {
        throw new Error(
          `"${path}" exists in ${libraryName} and is not a folder`,
          { cause: err },
        );
      }
      existing.alreadyExisted = true;
      return existing;
    }
  }

  // Returns { webUrl, name, created, subfolders }.
  async function ensureClientFolder(folderName) {
    const name = sanitizeFolderName(folderName);
    if (!name || name === templateFolder) {
      throw new Error("Invalid client folder name");
    }
    const drive = await clientsDriveId();
    const subfolders = await templateSubfolders(drive);
    const folder = await ensureFolder(drive, "", name);
    for (const sub of subfolders) {
      await ensureFolder(drive, name, sub);
    }
    return {
      webUrl: folder.webUrl,
      name,
      created: !folder.alreadyExisted,
      subfolders,
    };
  }

  return { ensureClientFolder };
}

module.exports = { createClientFolders, buildFolderName, sanitizeFolderName };
