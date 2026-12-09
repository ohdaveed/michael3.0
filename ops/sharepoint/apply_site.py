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
    req = urllib.request.Request(url, data=data, method=method, headers=h)
    try:
        with urllib.request.urlopen(req) as r:
            raw = r.read()
            return json.loads(raw) if raw else {}
    except urllib.error.HTTPError as err:
        detail = err.read().decode(errors="replace")[:300]
        raise SystemExit(f"{method} {url.split('?')[0]} -> {err.code}: {detail}")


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
            call("GET", lst + "/views?$select=Title,Id,DefaultView", sp=True)
        )
    }
    for v in views:
        title = v["title"]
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
                        "ViewTypeKind": 1,
                        **({"Scope": 1} if v.get("recursive") else {}),
                    },
                    sp=True,
                )
                vurl = f"{lst}/views/getbytitle('{v['title']}')"
                call("POST", vurl + "/viewfields/removeallviewfields", sp=True)
                for f in v["fields"]:
                    call("POST", vurl + f"/viewfields/addviewfield('{f}')", sp=True)

            step(f"view '{title}'", True, create)
        else:
            print(f"  ok      view '{title}'")
        if v.get("default") and not existing.get(title, {}).get("DefaultView"):
            step(
                f"make '{title}' the default view",
                True,
                lambda v=v: call(
                    "POST",
                    f"{lst}/views/getbytitle('{v['title']}')",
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
    for ins in spec.get("choices_insert", []):
        col = cols[ins["column"]]
        choices = col["choice"]["choices"]
        if ins["value"] not in choices:
            new = list(choices)
            new.insert(new.index(ins["after"]) + 1, ins["value"])
            step(
                f"{ins['column']} choice '{ins['value']}'",
                True,
                lambda col=col, new=new: call(
                    "PATCH",
                    GRAPH + f"/lists/{lst['id']}/columns/{col['id']}",
                    {"choice": {**col["choice"], "choices": new}},
                ),
            )
        else:
            step(f"{ins['column']} choice '{ins['value']}'", False, None)
    for d in spec.get("defaults", []):
        col = cols[d["column"]]
        current = (col.get("defaultValue") or {}).get("value")
        step(
            f"{d['column']} default {current!r} -> {d['value']!r}",
            current != d["value"],
            lambda col=col, d=d: call(
                "PATCH",
                GRAPH + f"/lists/{lst['id']}/columns/{col['id']}",
                {"defaultValue": {"value": d["value"]}},
            ),
        )
    for name in spec.get("indexes", []):
        col = cols[name]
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
nodes = sp_results(
    call("GET", REST + "/web/navigation/QuickLaunch?$select=Id,Title,Url", sp=True)
)
titles = {n["Title"]: n for n in nodes}
previous = titles.get("Home", {}).get("Id")
for title in SPEC["quick_launch_after_home"]:
    target = list_by_title(title)
    if title in titles:
        print(f"  ok      link '{title}'")
        previous = titles[title]["Id"]
        continue
    if target is None:
        print(f"  would   link '{title}' (after its list exists)")
        continue
    url = call("GET", GRAPH + f"/lists/{target['id']}?$select=webUrl")["webUrl"]

    def add(title=title, url=url, after=previous):
        node = sp_results(
            call(
                "POST",
                REST + "/web/navigation/QuickLaunch",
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
            call(
                "POST",
                REST + f"/web/navigation/QuickLaunch/MoveAfter({node['Id']},{after})",
                sp=True,
            )
        return node["Id"]

    step(f"link '{title}' -> {urllib.parse.urlparse(url).path}", True, add)
    if APPLY:
        refreshed = sp_results(
            call("GET", REST + "/web/navigation/QuickLaunch?$select=Id,Title", sp=True)
        )
        previous = next((n["Id"] for n in refreshed if n["Title"] == title), previous)
print("done" if APPLY else "dry run complete; nothing changed")
