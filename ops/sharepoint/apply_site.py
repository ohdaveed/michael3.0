# /// script
# requires-python = ">=3.11"
# dependencies = ["pyjwt>=2.8", "cryptography>=42"]
# ///
"""Apply site.json to the Lehr Law Practice SharePoint site.

Structure only: choices, column defaults, indexes, views, libraries, folders,
quick-launch links and the site description. It never reads or writes list
items. Dry run by default; pass --apply to make changes. Every step checks the
current state first, so running it twice changes nothing the second time.

Run with the coding agent's credentials (docs/sharepoint-agent-access-setup.md):

    doppler run --project lehr-law-agent --config prd -- \
      uv run ops/sharepoint/apply_site.py [--apply]
"""

import base64
import hashlib
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from pathlib import Path

import jwt
from cryptography import x509
from cryptography.hazmat.primitives.serialization import Encoding

APPLY = "--apply" in sys.argv
SPEC = json.loads((Path(__file__).parent / "site.json").read_text())
SITE_URL = SPEC["site_url"]
HOST = urllib.parse.urlparse(SITE_URL).netloc
SITE_PATH = urllib.parse.urlparse(SITE_URL).path
REST = SITE_URL + "/_api"
VERBOSE = "application/json;odata=verbose"
env = os.environ


def token(scope):
    tenant, client = env["AGENT_GRAPH_TENANT_ID"], env["AGENT_GRAPH_CLIENT_ID"]
    cert = x509.load_pem_x509_certificate(env["AGENT_GRAPH_CERT_PEM"].encode())
    der = cert.public_bytes(Encoding.DER)
    x5t = base64.urlsafe_b64encode(hashlib.sha1(der).digest()).decode().rstrip("=")
    url = f"https://login.microsoftonline.com/{tenant}/oauth2/v2.0/token"
    now = int(time.time())
    claims = {
        "aud": url,
        "iss": client,
        "sub": client,
        "jti": str(uuid.uuid4()),
        "nbf": now,
        "exp": now + 300,
    }
    assertion = jwt.encode(
        claims,
        env["AGENT_GRAPH_CERT_PRIVATE_KEY"],
        algorithm="RS256",
        headers={"x5t": x5t},
    )
    body = urllib.parse.urlencode(
        {
            "client_id": client,
            "scope": scope,
            "grant_type": "client_credentials",
            "client_assertion_type": "urn:ietf:params:oauth:client-assertion-type:jwt-bearer",
            "client_assertion": assertion,
        }
    ).encode()
    with urllib.request.urlopen(urllib.request.Request(url, data=body)) as r:
        return json.load(r)["access_token"]


GRAPH_TOKEN = token("https://graph.microsoft.com/.default")
SP_TOKEN = token(f"https://{HOST}/.default")


def call(method, url, body=None, headers=None, sp=False):
    url = url.replace(" ", "%20")
    h = {
        "Authorization": "Bearer " + (SP_TOKEN if sp else GRAPH_TOKEN),
        "Accept": VERBOSE if sp else "application/json",
    }
    if body is not None:
        h["Content-Type"] = VERBOSE if sp else "application/json"
    h.update(headers or {})
    data = json.dumps(body).encode() if body is not None else None
    for attempt in range(6):
        req = urllib.request.Request(url, data=data, method=method, headers=h)
        try:
            with urllib.request.urlopen(req) as r:
                raw = r.read()
                return json.loads(raw) if raw else {}
        except urllib.error.HTTPError as err:
            if err.code in (429, 503) and attempt < 5:
                # SharePoint throttles bursts of schema calls; honour Retry-After.
                time.sleep(min(int(err.headers.get("Retry-After") or 2**attempt), 60))
                continue
            detail = err.read().decode(errors="replace")[:300]
            raise SystemExit(f"{method} {url.split('?')[0]} -> {err.code}: {detail}")


def q(text):
    """Quote a value for a SharePoint REST string literal ('' escapes ')."""
    return urllib.parse.quote(text.replace("'", "''"), safe="")


def sp_results(resp):
    d = resp.get("d", {})
    return d.get("results", d)


def step(label, needed, do):
    if not needed:
        print(f"  ok      {label}")
        return
    print(f"  {'apply ' if APPLY else 'would  '} {label}")
    if APPLY:
        do()


site = call(
    "GET", f"https://graph.microsoft.com/v1.0/sites/{HOST}:{SITE_PATH}?$select=id"
)
GRAPH = f"https://graph.microsoft.com/v1.0/sites/{site['id']}"
print(("APPLYING" if APPLY else "DRY RUN") + f" against {SITE_URL}")

web = sp_results(call("GET", REST + "/web?$select=Description", sp=True))
step(
    "site description",
    web.get("Description") != SPEC["description"],
    lambda: call(
        "POST",
        REST + "/web",
        {"__metadata": {"type": "SP.Web"}, "Description": SPEC["description"]},
        {"X-HTTP-Method": "MERGE", "IF-MATCH": "*"},
        sp=True,
    ),
)


def list_by_title(title):
    found = call("GET", GRAPH + "/lists?$select=id,displayName").get("value", [])
    return next((x for x in found if x["displayName"] == title), None)


def columns(list_id):
    return {
        c["name"]: c
        for c in call("GET", GRAPH + f"/lists/{list_id}/columns").get("value", [])
    }


def ensure_views(list_id, views):
    lst = f"{REST}/web/lists(guid'{list_id}')"
    existing = {
        v["Title"]: v
        for v in sp_results(
            call("GET", lst + "/views?$select=Title,Id,DefaultView,ViewQuery", sp=True)
        )
    }

    def set_fields(v):
        vurl = f"{lst}/views/getbytitle('{q(v['title'])}')"
        call("POST", vurl + "/viewfields/removeallviewfields", sp=True)
        for f in v["fields"]:
            call("POST", vurl + f"/viewfields/addviewfield('{q(f)}')", sp=True)

    for v in views:
        title = v["title"]
        if title in existing:
            vurl = f"{lst}/views/getbytitle('{q(title)}')"
            current = sp_results(call("GET", vurl + "/viewfields", sp=True)).get(
                "Items", {}
            )
            current = (
                current.get("results", current)
                if isinstance(current, dict)
                else current
            )
            step(
                f"fields of view '{title}'",
                list(current) != v["fields"],
                lambda v=v: set_fields(v),
            )
            step(
                f"filter of view '{title}'",
                existing[title].get("ViewQuery") != v["query"],
                lambda vurl=vurl, v=v: call(
                    "POST",
                    vurl,
                    {"__metadata": {"type": "SP.View"}, "ViewQuery": v["query"]},
                    {"X-HTTP-Method": "MERGE", "IF-MATCH": "*"},
                    sp=True,
                ),
            )
        if title not in existing:

            def create(v=v):
                call(
                    "POST",
                    lst + "/views",
                    {
                        "__metadata": {"type": "SP.View"},
                        "Title": v["title"],
                        "PersonalView": False,
                        "ViewQuery": v["query"],
                        "RowLimit": 30,
                        "Paged": True,
                        **({"Scope": 1} if v.get("recursive") else {}),
                    },
                    sp=True,
                )
                set_fields(v)

            step(f"view '{title}'", True, create)
        if v.get("default") and not existing.get(title, {}).get("DefaultView"):
            step(
                f"make '{title}' the default view",
                True,
                lambda v=v: call(
                    "POST",
                    f"{lst}/views/getbytitle('{q(v['title'])}')",
                    {"__metadata": {"type": "SP.View"}, "DefaultView": True},
                    {"X-HTTP-Method": "MERGE", "IF-MATCH": "*"},
                    sp=True,
                ),
            )


for title, spec in SPEC["lists"].items():
    print(f"list '{title}'")
    lst = list_by_title(title)
    if not lst:
        raise SystemExit(
            f"list '{title}' not found; this script never creates the live lists"
        )
    cols = columns(lst["id"])
    for c in spec.get("add_columns", []):
        # Added only, never changed: an existing column of the same name is
        # left as it is, so this cannot alter a column the code already uses.
        step(
            f"add column '{c['name']}'",
            c["name"] not in cols,
            lambda c=c: call("POST", GRAPH + f"/lists/{lst['id']}/columns", c),
        )
    if APPLY and any(c["name"] not in cols for c in spec.get("add_columns", [])):
        cols = columns(lst["id"])
    # Every insert for a column is applied to one working list, so an
    # insert can anchor on a value added earlier in the same run.
    wanted_choices = {}
    for ins in spec.get("choices_insert", []):
        new = wanted_choices.setdefault(
            ins["column"], list(cols[ins["column"]]["choice"]["choices"])
        )
        if ins["value"] not in new:
            if ins["after"] not in new:
                raise SystemExit(
                    f"{ins['column']}: anchor choice '{ins['after']}' not found"
                )
            new.insert(new.index(ins["after"]) + 1, ins["value"])
    for name, new in wanted_choices.items():
        col = cols[name]
        added = [c for c in new if c not in col["choice"]["choices"]]
        step(
            f"{name} choices {added or 'complete'}",
            bool(added),
            lambda col=col, new=new: call(
                "PATCH",
                GRAPH + f"/lists/{lst['id']}/columns/{col['id']}",
                {"choice": {**col["choice"], "choices": new}},
            ),
        )
    for d in spec.get("defaults", []):
        col = cols[d["column"]]
        current = (col.get("defaultValue") or {}).get("value")
        step(
            f"{d['column']} default {current!r} -> {d['value']!r}",
            current != d["value"],
            # Graph answers a defaultValue PATCH on a Yes/No column with
            # success and changes nothing, so this one goes through REST.
            lambda d=d: call(
                "POST",
                f"{REST}/web/lists(guid'{lst['id']}')/fields/getbyinternalnameortitle('{q(d['column'])}')",
                {"__metadata": {"type": "SP.Field"}, "DefaultValue": d["value"]},
                {"X-HTTP-Method": "MERGE", "IF-MATCH": "*"},
                sp=True,
            ),
        )
    for name in spec.get("indexes", []):
        col = cols.get(name)
        if col is None:
            # Only reachable in a dry run, for a column this run would add.
            step(f"index {name} (after adding it)", True, lambda: None)
            continue
        step(
            f"index {name}",
            not col.get("indexed"),
            lambda col=col: call(
                "PATCH",
                GRAPH + f"/lists/{lst['id']}/columns/{col['id']}",
                {"indexed": True},
            ),
        )
    ensure_views(lst["id"], spec.get("views", []))

for title, spec in SPEC["libraries"].items():
    print(f"library '{title}'")
    lib = list_by_title(title)
    step(
        f"create library '{title}'",
        lib is None,
        lambda title=title, spec=spec: call(
            "POST",
            GRAPH + "/lists",
            {
                "displayName": title,
                "description": spec["description"],
                "list": {"template": "documentLibrary"},
            },
        ),
    )
    lib = list_by_title(title)
    if lib is None:
        print("  (folders and views follow once the library exists)")
        continue
    current = sp_results(
        call("GET", f"{REST}/web/lists(guid'{lib['id']}')?$select=Description", sp=True)
    )
    step(
        f"description of '{title}'",
        current.get("Description") != spec["description"],
        lambda lib=lib, spec=spec: call(
            "POST",
            f"{REST}/web/lists(guid'{lib['id']}')",
            {"__metadata": {"type": "SP.List"}, "Description": spec["description"]},
            {"X-HTTP-Method": "MERGE", "IF-MATCH": "*"},
            sp=True,
        ),
    )
    drive = call("GET", GRAPH + f"/lists/{lib['id']}/drive?$select=id")["id"]
    for path in spec["folders"]:
        parent, _, name = path.rpartition("/")
        exists = True
        try:
            call(
                "GET",
                f"https://graph.microsoft.com/v1.0/drives/{drive}/root:/{path}?$select=id",
            )
        except SystemExit as e:
            if "-> 404" not in str(e):
                raise
            exists = False
        where = f"root:/{parent}:" if parent else "root"
        step(
            f"folder {path}",
            not exists,
            lambda where=where, name=name: call(
                "POST",
                f"https://graph.microsoft.com/v1.0/drives/{drive}/{where}/children",
                {
                    "name": name,
                    "folder": {},
                    "@microsoft.graph.conflictBehavior": "fail",
                },
            ),
        )
    ensure_views(lib["id"], spec.get("views", []))

print("quick launch")
QL = REST + "/web/navigation/QuickLaunch"


def quick_launch():
    return sp_results(call("GET", QL + "?$select=Id,Title,Url", sp=True))


def move_after(node_id, previous_id):
    call(
        "POST",
        QL + f"/MoveAfter(nodeId={node_id},previousNodeId={previous_id})",
        sp=True,
    )


nodes = quick_launch()
previous = next((n["Id"] for n in nodes if n["Title"] == "Home"), None)
for title in SPEC["quick_launch_after_home"]:
    nodes = quick_launch()
    order = [n["Title"] for n in nodes]
    node = next((n for n in nodes if n["Title"] == title), None)
    if node is None:
        target = list_by_title(title)
        if target is None:
            print(f"  would   link '{title}' (after its list exists)")
            continue
        url = call("GET", GRAPH + f"/lists/{target['id']}?$select=webUrl")["webUrl"]

        def add(title=title, url=url, after=previous):
            new = sp_results(
                call(
                    "POST",
                    QL,
                    {
                        "__metadata": {"type": "SP.NavigationNode"},
                        "Title": title,
                        "Url": url,
                        "IsExternal": False,
                    },
                    sp=True,
                )
            )
            if after:
                move_after(new["Id"], after)

        step(f"link '{title}' -> {urllib.parse.urlparse(url).path}", True, add)
    else:
        prev_title = next((n["Title"] for n in nodes if n["Id"] == previous), None)
        in_place = prev_title is None or (
            prev_title in order and order.index(title) == order.index(prev_title) + 1
        )
        step(
            f"link '{title}' position",
            not in_place,
            lambda node=node, after=previous: move_after(node["Id"], after),
        )
    found = next((n["Id"] for n in quick_launch() if n["Title"] == title), None)
    previous = found or previous

print("pages")
PAGE_DIR = Path(__file__).parent / "pages"


def view_url(list_title, view_title):
    found = list_by_title(list_title)
    if not found:
        return None
    try:
        v = sp_results(
            call(
                "GET",
                f"{REST}/web/lists(guid'{found['id']}')/views/getbytitle('{q(view_title)}')?$select=ServerRelativeUrl",
                sp=True,
            )
        )
    except SystemExit:
        if APPLY:
            raise
        return None  # a view this dry run would create; its link comes after --apply
    return f"https://{HOST}" + urllib.parse.quote(v["ServerRelativeUrl"])


def home_html(hp):
    from html import escape

    parts = [f"<p>{escape(hp['intro'])}</p>"]
    for sec in hp["sections"]:
        items = []
        for link in sec["links"]:
            if "page" in link:
                url, label = f"{SITE_URL}/SitePages/{link['page']}", link["title"]
            else:
                url, label = view_url(sec["list"], link["view"]), link["view"]
            if url:
                items.append(
                    f'<li><a href="{escape(url)}">{escape(label)}</a>: {escape(link["note"])}</li>'
                )
        parts.append(f"<h2>{escape(sec['heading'])}</h2><ul>{''.join(items)}</ul>")
    return "".join(parts)


def block_html(block, accent=None):
    """One column of a hub page: a heading, paragraphs, then a link list.

    accent colours the heading and label inline, so the page keeps its
    colour whatever the site theme is.
    """
    from html import escape

    def tint(text):
        return f'<span style="color:{accent};">{text}</span>' if accent else text

    parts = []
    if block.get("eyebrow"):
        parts.append(f"<p><strong>{tint(escape(block['eyebrow'].upper()))}</strong></p>")
    if block.get("heading"):
        parts.append(f"<h2>{tint(escape(block['heading']))}</h2>")
    for para in block.get("text", []):
        parts.append(f"<p>{escape(para)}</p>")
    items = []
    for link in block.get("links", []):
        if "page" in link:
            url, label = f"{SITE_URL}/SitePages/{link['page']}", link["title"]
        elif "view" in link:
            url, label = view_url(link["list"], link["view"]), link["view"]
        else:
            url, label = SITE_URL + link["path"], link["title"]
        if url:
            note = f": {escape(link['note'])}" if link.get("note") else ""
            items.append(f'<li><a href="{escape(url)}">{escape(label)}</a>{note}</li>')
    if items:
        parts.append(f"<ul>{''.join(items)}</ul>")
    return "".join(parts)


def canvas(sections):
    """sections: [{"layout", "emphasis", "columns": [html, ...]}]."""
    widths = {"oneColumn": [12], "twoColumns": [6, 6], "threeColumns": [4, 4, 4],
              "oneThirdLeftColumn": [4, 8], "oneThirdRightColumn": [8, 4]}
    out = []
    for i, sec in enumerate(sections, start=1):
        out.append({
            "layout": sec["layout"], "id": str(i), "emphasis": sec.get("emphasis", "none"),
            "columns": [
                {"id": str(j), "width": w, "webparts": [
                    {"@odata.type": "#microsoft.graph.textWebPart", "innerHtml": html}]}
                for j, (w, html) in enumerate(zip(widths[sec["layout"]], sec["columns"]), start=1)
            ],
        })
    return {"horizontalSections": out}


def page_shape(full):
    """The live page reduced to what canvas() sets, for comparison."""
    shape = []
    for sec in (full.get("canvasLayout") or {}).get("horizontalSections", []):
        shape.append((sec.get("layout"), sec.get("emphasis") or "none",
                      [norm("".join(w.get("innerHtml", "") for w in c.get("webparts", [])))
                       for c in sec.get("columns", [])]))
    return shape


def norm(html):
    return "".join(html.split())


existing_pages = {
    pg["name"]: pg
    for pg in call("GET", GRAPH + "/pages?$select=id,name").get("value", [])
}
def single(html):
    return [{"layout": "oneColumn", "columns": [html]}]


wanted = [
    dict(pg, sections=single((PAGE_DIR / pg["file"]).read_text()))
    for pg in SPEC.get("pages", [])
]
if SPEC.get("home_page"):
    wanted.append(dict(SPEC["home_page"], sections=single(home_html(SPEC["home_page"]))))
for hub in SPEC.get("hub_pages", []):
    wanted.append(dict(hub, sections=[
        {"layout": sec["layout"], "emphasis": sec.get("emphasis", "none"),
         "columns": [block_html(b, hub.get("accent")) for b in sec["columns"]]}
        for sec in hub["sections"]]))
for pg in wanted:
    found = existing_pages.get(pg["name"])
    if found is None:

        def create(pg=pg):
            new = call(
                "POST",
                GRAPH + "/pages",
                {
                    "@odata.type": "#microsoft.graph.sitePage",
                    "name": pg["name"],
                    "title": pg["title"],
                    "pageLayout": "article",
                    "showComments": False,
                    "canvasLayout": canvas(pg["sections"]),
                },
            )
            call("POST", GRAPH + f"/pages/{new['id']}/microsoft.graph.sitePage/publish")

        step(f"page {pg['name']}", True, create)
        continue
    full = call(
        "GET",
        GRAPH + f"/pages/{found['id']}/microsoft.graph.sitePage?$expand=canvasLayout",
    )
    want_shape = [(sec["layout"], sec.get("emphasis", "none"), [norm(h) for h in sec["columns"]])
                  for sec in pg["sections"]]
    stale = page_shape(full) != want_shape or full.get("title") != pg["title"]

    def update(found=found, pg=pg):
        call(
            "PATCH",
            GRAPH + f"/pages/{found['id']}/microsoft.graph.sitePage",
            {
                "@odata.type": "#microsoft.graph.sitePage",
                "title": pg["title"],
                "canvasLayout": canvas(pg["sections"]),
            },
        )
        call("POST", GRAPH + f"/pages/{found['id']}/microsoft.graph.sitePage/publish")

    step(f"content of page {pg['name']}", stale, update)

HP = SPEC.get("home_page")
if HP and HP.get("set_as_home"):
    root = sp_results(
        call("GET", REST + "/web/rootfolder?$select=WelcomePage", sp=True)
    )
    want = f"SitePages/{HP['name']}"
    step(
        f"home page {root.get('WelcomePage')} -> {want}",
        root.get("WelcomePage") != want,
        lambda: call(
            "POST",
            REST + "/web/rootfolder",
            {"__metadata": {"type": "SP.Folder"}, "WelcomePage": want},
            {"X-HTTP-Method": "MERGE", "IF-MATCH": "*"},
            sp=True,
        ),
    )
print("done" if APPLY else "dry run complete; nothing changed")
