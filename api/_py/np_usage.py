"""Fair-use limits for the $25-a-month Skaiy and tools membership, from Python.

Mirrors lib/newpage-usage.js: tools members get 3 resumes a month (Sydney time).
Talks to Supabase over REST with the service key, the same way the Node code does.
If Supabase can't be reached, the resume is allowed: a limit should never break
the writer for paying members.
"""
import datetime
import json
import os
import urllib.parse
import urllib.request
import zoneinfo

RESUMES_A_MONTH = 3


def _month_key():
    now = datetime.datetime.now(zoneinfo.ZoneInfo("Australia/Sydney"))
    return f"{now.year:04d}-{now.month:02d}"


def _rest(method, path, body=None, prefer=None):
    base = os.environ.get("SUPABASE_URL")
    key = os.environ.get("SUPABASE_SERVICE_KEY")
    if not base or not key:
        raise RuntimeError("Supabase not configured")
    headers = {"apikey": key, "Authorization": f"Bearer {key}", "Content-Type": "application/json", "Accept": "application/json"}
    if prefer:
        headers["Prefer"] = prefer
    req = urllib.request.Request(f"{base.rstrip('/')}/rest/v1/{path}", data=json.dumps(body).encode() if body is not None else None, headers=headers, method=method)
    with urllib.request.urlopen(req, timeout=8) as r:
        raw = r.read()
    return json.loads(raw) if raw else None


def early_features(member_id):
    """The features switched on early for this member (newpage_members.early_features).
    A network error counts as none, so a failed lookup never switches a feature on."""
    try:
        rows = _rest("GET", f"newpage_members?id=eq.{urllib.parse.quote(member_id)}&select=early_features")
        got = (rows[0].get("early_features") if rows else None) or []
        return [k for k in got if isinstance(k, str)]
    except Exception as e:
        print("early features lookup failed:", repr(e))
        return []


def member_access(member_id):
    """(ok, message). False only when Supabase says the membership is not active or has ended;
    a network error lets the request through, like the allowance check."""
    try:
        rows = _rest("GET", f"newpage_members?id=eq.{urllib.parse.quote(member_id)}&select=status,access_until")
        if not rows:
            return False, "Please sign in again."
        m = rows[0]
        if m.get("status") != "active":
            return False, "Your AI Career Coach access has ended."
        until = m.get("access_until")
        if until and datetime.datetime.fromisoformat(until.replace("Z", "+00:00")) < datetime.datetime.now(datetime.timezone.utc):
            return False, "Your AI Career Coach access has ended. Reply to any email from us to renew."
        return True, ""
    except Exception as e:
        print("member access check failed:", repr(e))
        return True, ""


def resume_allowance(member_id):
    """(ok, message). Non-tools members are always ok."""
    try:
        rows = _rest("GET", f"newpage_members?id=eq.{urllib.parse.quote(member_id)}&select=source")
        if not rows or rows[0].get("source") != "tools":
            return True, ""
        used = _rest("GET", f"newpage_usage?member_id=eq.{urllib.parse.quote(member_id)}&month=eq.{_month_key()}&kind=eq.resumes&select=count")
        n = used[0]["count"] if used else 0
        if n >= RESUMES_A_MONTH:
            return False, f"Your membership includes {RESUMES_A_MONTH} resumes a month, and you’ve used them. They reset on the 1st. Reply to any email from us if you need more."
        return True, ""
    except Exception as e:  # never block a member because the limit check failed
        print("resume allowance check failed:", repr(e))
        return True, ""


def resume_spend(member_id):
    try:
        rows = _rest("GET", f"newpage_members?id=eq.{urllib.parse.quote(member_id)}&select=source")
        if not rows or rows[0].get("source") != "tools":
            return
        month = _month_key()
        used = _rest("GET", f"newpage_usage?member_id=eq.{urllib.parse.quote(member_id)}&month=eq.{month}&kind=eq.resumes&select=count")
        n = used[0]["count"] if used else 0
        _rest("POST", "newpage_usage?on_conflict=member_id,month,kind", {"member_id": member_id, "month": month, "kind": "resumes", "count": n + 1}, prefer="resolution=merge-duplicates,return=minimal")
    except Exception as e:
        print("resume usage count failed:", repr(e))


# ── The $1 documents (lib/newpage-passes.js keeps the same counts) ──
# A free visitor pays for one finished resume at a time, with three rounds of changes. pass_ is
# what they bought, did_ is what worked, try_ is what was started.
RESUME_STEPS = {"start": 1, "change": 3, "answer": 3}
SPARE_TRIES = 3
TEST_DEMO = "TEST-DEMO"


def needs_pass(member_id):
    """True for a free visitor (not a tester). A failed lookup counts as False: a limit never breaks the writer for members."""
    try:
        rows = _rest("GET", f"newpage_members?id=eq.{urllib.parse.quote(member_id)}&select=source,demo_code")
        return bool(rows) and rows[0].get("source") == "demo" and rows[0].get("demo_code") != TEST_DEMO
    except Exception as e:
        print("pass lookup failed:", repr(e))
        return False


def _add_one(member_id, kind):
    where = f"newpage_usage?member_id=eq.{urllib.parse.quote(member_id)}&month=eq.once&kind=eq.{kind}"
    _rest("POST", "newpage_usage?on_conflict=member_id,month,kind", {"member_id": member_id, "month": "once", "kind": kind, "count": 0}, prefer="resolution=ignore-duplicates,return=minimal")
    for _ in range(6):
        rows = _rest("GET", where + "&select=count")
        if not rows:
            break
        n = rows[0]["count"]
        # Only if nobody else has counted since we read it.
        if _rest("PATCH", where + f"&count=eq.{n}", {"count": n + 1}, prefer="return=representation"):
            return
    raise RuntimeError(f"could not count {kind}")


def pass_start(member_id, step):
    """(status, message, code): status 0 means go ahead. Counts the try before any AI runs."""
    rows = _rest("GET", f"newpage_usage?member_id=eq.{urllib.parse.quote(member_id)}&month=eq.once&select=kind,count") or []
    c = {r["kind"]: r["count"] for r in rows}
    bought = c.get("pass_resume", 0)
    if not bought or (step == "start" and c.get("did_resume_start", 0) >= bought):
        return 402, "A finished resume is $1, or it’s in the free 7-day trial.", "needs_pass"
    cap = RESUME_STEPS[step] * bought
    if c.get(f"did_resume_{step}", 0) >= cap:
        why = "You’ve used the 3 rounds of changes that come with this resume. Approve it as it is, and you can edit the Word file yourself." if step == "change" else "That’s as many questions as this resume covers. Approve it as it is."
        return 429, why, "pass_used"
    if c.get(f"try_resume_{step}", 0) >= cap + SPARE_TRIES * bought:
        return 429, "This keeps going wrong, and that’s on us. Reply to your receipt and we’ll fix it or refund you.", "pass_stuck"
    _add_one(member_id, f"try_resume_{step}")
    return 0, "", ""


def pass_done(member_id, step):
    try:
        _add_one(member_id, f"did_resume_{step}")
    except Exception as e:
        print("pass count failed:", repr(e))
