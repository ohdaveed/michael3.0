"use strict";

const { createGraphClient } = require("./graph-client");

// Files in the Lehr Law Practice site's default document library, addressed
// by path from the library root ("Templates/Fee Agreement - Single.docx").
// The service's Sites.Selected grant on that site covers its libraries, so
// this needs no permission beyond what the pipeline list already uses.

const DOCX_TYPE =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

// Each segment is encoded on its own so the slashes stay path separators.
// Graph's path syntax (root:/a/b:) rejects an encoded slash.
function encodeDrivePath(path) {
  const segments = String(path).split("/").filter(Boolean);
  if (
    segments.length === 0 ||
    segments.some((segment) => segment === "." || segment === "..")
  ) {
    throw new Error("Invalid SharePoint drive path");
  }
  return segments.map((segment) => encodeURIComponent(segment)).join("/");
}

function createDriveFiles({
  graphClient = createGraphClient(),
  siteId = process.env.SHAREPOINT_SITE_ID,
} = {}) {
  const drive = `/sites/${siteId}/drive`;

  async function downloadByPath(path) {
    return graphClient.graphFetch(
      `${drive}/root:/${encodeDrivePath(path)}:/content`,
      { method: "GET", responseType: "buffer" },
    );
  }

  // PUT replaces a file of the same name, so a retried run overwrites its
  // own earlier upload instead of adding "(1)" copies. Simple upload is
  // limited to 250 MB, far above any agreement.
  async function uploadByPath(path, buffer, contentType) {
    return graphClient.graphFetch(
      `${drive}/root:/${encodeDrivePath(path)}:/content`,
      {
        method: "PUT",
        headers: { "Content-Type": contentType },
        body: buffer,
      },
    );
  }

  // Graph converts a stored Word file to PDF on the fly (source files up to
  // 2 MB). Returns the PDF bytes; nothing is saved until uploadByPath.
  async function convertToPdf(itemId) {
    return graphClient.graphFetch(
      `${drive}/items/${encodeURIComponent(itemId)}/content?format=pdf`,
      { method: "GET", responseType: "buffer" },
    );
  }

  return { downloadByPath, uploadByPath, convertToPdf };
}

module.exports = { createDriveFiles, encodeDrivePath, DOCX_TYPE };
