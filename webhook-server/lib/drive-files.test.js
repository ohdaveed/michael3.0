"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createDriveFiles, encodeDrivePath } = require("./drive-files");

function fakeGraph(result) {
  const calls = [];
  return {
    calls,
    graphFetch: async (path, options) => {
      calls.push({ path, options });
      return result;
    },
  };
}

test("encodeDrivePath encodes each segment and keeps the separators", () => {
  assert.equal(
    encodeDrivePath("/Fee Agreement Drafts/Doe, Jane #2.docx"),
    "Fee%20Agreement%20Drafts/Doe%2C%20Jane%20%232.docx",
  );
});

test("encodeDrivePath rejects empty and dot-segment paths", () => {
  assert.throws(() => encodeDrivePath(""), /Invalid SharePoint drive path/);
  assert.throws(() => encodeDrivePath("///"), /Invalid SharePoint drive path/);
  assert.throws(
    () => encodeDrivePath("Drafts/../Templates/Single.docx"),
    /Invalid SharePoint drive path/,
  );
  assert.throws(
    () => encodeDrivePath("./Single.docx"),
    /Invalid SharePoint drive path/,
  );
});

test("downloadByPath reads the file from the site's default library as a Buffer", async () => {
  const graph = fakeGraph(Buffer.from("docx"));
  const files = createDriveFiles({ graphClient: graph, siteId: "site1" });

  const buf = await files.downloadByPath("Templates/Single.docx");

  assert.equal(buf.toString(), "docx");
  assert.equal(
    graph.calls[0].path,
    "/sites/site1/drive/root:/Templates/Single.docx:/content",
  );
  assert.equal(graph.calls[0].options.responseType, "buffer");
});

test("uploadByPath PUTs the bytes with their content type", async () => {
  const graph = fakeGraph({ id: "item1", webUrl: "https://x/item1" });
  const files = createDriveFiles({ graphClient: graph, siteId: "site1" });

  const item = await files.uploadByPath(
    "Drafts/a.pdf",
    Buffer.from("%PDF"),
    "application/pdf",
  );

  assert.equal(item.id, "item1");
  const { path, options } = graph.calls[0];
  assert.equal(path, "/sites/site1/drive/root:/Drafts/a.pdf:/content");
  assert.equal(options.method, "PUT");
  assert.equal(options.headers["Content-Type"], "application/pdf");
  assert.equal(options.body.toString(), "%PDF");
});

test("convertToPdf asks Graph for the item's content in PDF format", async () => {
  const graph = fakeGraph(Buffer.from("%PDF"));
  const files = createDriveFiles({ graphClient: graph, siteId: "site1" });

  await files.convertToPdf("item 1");

  assert.equal(
    graph.calls[0].path,
    "/sites/site1/drive/items/item%201/content?format=pdf",
  );
  assert.equal(graph.calls[0].options.responseType, "buffer");
});
