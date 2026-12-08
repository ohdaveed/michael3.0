#!/usr/bin/env python3
"""Overwrites the DevLog Dashboard sheet's Sheet1 tab with the current
contents of the git_commits table, sorted newest first.

Reads the Dolt table as CSV from stdin (see dolt-sync-commits.sh) and the
service account key path / sheet id from environment variables:
  GOOGLE_SHEETS_SA_KEY_FILE, DEVLOG_SHEET_ID
"""
import csv
import io
import os
import sys
from datetime import datetime, timezone
from functools import partial
from zoneinfo import ZoneInfo

import google.auth.transport.requests
import requests
from google.oauth2 import service_account

SCOPES = ["https://www.googleapis.com/auth/spreadsheets"]
SHEET_TAB = "Sheet1"
HEADER = ["commit_hash", "author_name", "author_email", "commit_date", "message"]
PACIFIC = ZoneInfo("America/Los_Angeles")
REQUEST_TIMEOUT_SECONDS = 30


def to_pacific(utc_datetime_str):
    # Dolt stores commit_date as naive UTC (it normalizes incoming ISO-offset
    # timestamps to UTC on import); reattach UTC then convert for display.
    dt = datetime.strptime(utc_datetime_str, "%Y-%m-%d %H:%M:%S").replace(tzinfo=timezone.utc)
    pacific_dt = dt.astimezone(PACIFIC)
    return pacific_dt.strftime("%Y-%m-%d %H:%M:%S %Z")


def main():
    key_file = os.environ["GOOGLE_SHEETS_SA_KEY_FILE"]
    sheet_id = os.environ["DEVLOG_SHEET_ID"]

    reader = csv.DictReader(io.StringIO(sys.stdin.read()))
    rows = sorted(reader, key=lambda r: r["commit_date"], reverse=True)

    values = [HEADER]
    for r in rows:
        row = [r[col] for col in HEADER]
        row[HEADER.index("commit_date")] = to_pacific(r["commit_date"])
        values.append(row)

    creds = service_account.Credentials.from_service_account_file(key_file, scopes=SCOPES)
    creds.refresh(
        partial(google.auth.transport.requests.Request(), timeout=REQUEST_TIMEOUT_SECONDS)
    )
    headers = {"Authorization": f"Bearer {creds.token}", "Content-Type": "application/json"}
    base_url = f"https://sheets.googleapis.com/v4/spreadsheets/{sheet_id}/values"

    existing_resp = requests.get(
        f"{base_url}/{SHEET_TAB}!A:A",
        headers=headers,
        timeout=REQUEST_TIMEOUT_SECONDS,
    )
    existing_resp.raise_for_status()
    existing_rows = len(existing_resp.json().get("values", []))

    # Write the new rows first so a transient Sheets failure never leaves Sheet1
    # blank; only clear trailing rows afterward when the table shrank.
    update_resp = requests.put(
        f"{base_url}/{SHEET_TAB}!A1",
        headers=headers,
        params={"valueInputOption": "RAW"},
        json={"values": values},
        timeout=REQUEST_TIMEOUT_SECONDS,
    )
    update_resp.raise_for_status()

    if existing_rows > len(values):
        clear_range = f"{SHEET_TAB}!A{len(values) + 1}:Z{existing_rows}"
        clear_resp = requests.post(
            f"{base_url}/{clear_range}:clear",
            headers=headers,
            timeout=REQUEST_TIMEOUT_SECONDS,
        )
        clear_resp.raise_for_status()

    print(f"Wrote {len(rows)} commit row(s) to {SHEET_TAB}.")


if __name__ == "__main__":
    main()
