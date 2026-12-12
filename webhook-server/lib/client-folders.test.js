"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
  createClientFolders,
  buildFolderName,
  sanitizeFolderName,
} = require("./client-folders");

function graphError(status) {
  const err = new Error(`Graph ${status}`);
  err.status = status;
  return err;
}

// A fake Graph that knows the Clients drive, its _Template children and the
// folders already made, and records every call.
function fakeGraph({ existing = new Set(), templateChildren } = {}) {
  const calls = [];
  const children = templateChildren || [
    { id: "a", name: "01 Intake", folder: {} },
    { id: "b", name: "02 Engagement and Fees", folder: {} },
    { id: "c", name: "TRUST_PACKAGE", folder: {} },
    { id: "d", name: "readme.docx", file: {} },
  ];
  return {
    calls,
    graphFetch: async (path, opts = {}) => {
      const method = opts.method || "GET";
      calls.push({ method, path, body: opts.body && JSON.parse(opts.body) });
      if (path.startsWith("/sites/site-1/drives")) {
        return {
          value: [
            { id: "docs", name: "Documents" },
            { id: "clients", name: "Clients" },
          ],
        };
      }
      if (
        path ===
        "/drives/clients/root:/_Template:/children?$select=id,name,folder"
      ) {
        return { value: children };
      }
      if (method === "POST") {
        const { name } = JSON.parse(opts.body);
        const parent = path.match(/root:\/(.*):\/children$/);
        const full = parent ? `${decodeURIComponent(parent[1])}/${name}` : name;
        if (existing.has(full)) throw graphError(409);
        existing.add(full);
        return { id: full, folder: {}, webUrl: `https://sp/Clients/${full}` };
      }
      const got = path.match(/^\/drives\/clients\/root:\/(.*)$/);
      if (got) {
        const full = got[1].split("/").map(decodeURIComponent).join("/");
        return { id: full, folder: {}, webUrl: `https://sp/Clients/${full}` };
      }
      throw new Error(`unexpected ${method} ${path}`);
    },
  };
}

test("makes the folder and only the numbered template subfolders", async () => {
  const graph = fakeGraph();
  const folders = createClientFolders({ graphClient: graph, siteId: "site-1" });

  const result = await folders.ensureClientFolder("00055 - Doe");

  assert.equal(result.created, true);
  assert.equal(result.name, "00055 - Doe");
  assert.equal(result.webUrl, "https://sp/Clients/00055 - Doe");
  assert.deepEqual(result.subfolders, ["01 Intake", "02 Engagement and Fees"]);
  const posts = graph.calls.filter((c) => c.method === "POST");
  assert.equal(posts[0].path, "/drives/clients/root/children");
  assert.deepEqual(posts[0].body, {
    name: "00055 - Doe",
    folder: {},
    "@microsoft.graph.conflictBehavior": "fail",
  });
  assert.equal(
    posts[1].path,
    "/drives/clients/root:/00055%20-%20Doe:/children",
  );
  assert.equal(posts.length, 3);
});

test("a retry reuses the folders already made", async () => {
  const existing = new Set(["00055 - Doe", "00055 - Doe/01 Intake"]);
  const graph = fakeGraph({ existing });
  const folders = createClientFolders({ graphClient: graph, siteId: "site-1" });

  const result = await folders.ensureClientFolder("00055 - Doe");

  assert.equal(result.created, false);
  assert.equal(result.webUrl, "https://sp/Clients/00055 - Doe");
  assert.ok(existing.has("00055 - Doe/02 Engagement and Fees"));
  // The 409 lookup keeps the slash a path separator.
  assert.ok(
    graph.calls.some(
      (c) => c.path === "/drives/clients/root:/00055%20-%20Doe/01%20Intake",
    ),
  );
});

test("looks the Clients drive up once", async () => {
  const graph = fakeGraph();
  const folders = createClientFolders({ graphClient: graph, siteId: "site-1" });

  await folders.ensureClientFolder("A");
  await folders.ensureClientFolder("B");

  assert.equal(
    graph.calls.filter((c) => c.path.startsWith("/sites/")).length,
    1,
  );
});

test("fails clearly when the Clients library is missing", async () => {
  const graph = {
    graphFetch: async () => ({ value: [{ id: "docs", name: "Documents" }] }),
  };
  const folders = createClientFolders({ graphClient: graph, siteId: "site-1" });

  await assert.rejects(
    folders.ensureClientFolder("A"),
    /library "Clients" not found/,
  );
});

test("refuses an empty name or the template's own name", async () => {
  const folders = createClientFolders({
    graphClient: fakeGraph(),
    siteId: "site-1",
  });
  await assert.rejects(folders.ensureClientFolder("  "), /Invalid/);
  await assert.rejects(folders.ensureClientFolder("_Template"), /Invalid/);
});

test("a non-409 Graph error is not swallowed", async () => {
  const graph = {
    graphFetch: async (path, opts = {}) => {
      if (path.startsWith("/sites/")) {
        return { value: [{ id: "clients", name: "Clients" }] };
      }
      if (!opts.method) return { value: [] };
      throw graphError(403);
    },
  };
  const folders = createClientFolders({ graphClient: graph, siteId: "site-1" });
  await assert.rejects(folders.ensureClientFolder("A"), { status: 403 });
});

test("buildFolderName", () => {
  assert.equal(
    buildFolderName({ matterId: "2026-004", lastName: "Doe" }),
    "2026-004 - Doe",
  );
  assert.equal(
    buildFolderName({ matterId: "00055-Doe", lastName: "doe" }),
    "00055-Doe",
  );
  assert.equal(buildFolderName({ matterId: "12", lastName: "" }), "12");
  assert.equal(buildFolderName({ matterId: " ", lastName: "Doe" }), "");
  assert.equal(buildFolderName({ lastName: "Doe" }), "");
});

test("sanitizeFolderName strips characters SharePoint refuses", () => {
  assert.equal(sanitizeFolderName('12/3: "O\'Brien"?'), "123 O'Brien");
  assert.equal(sanitizeFolderName("  name.. "), "name");
});
