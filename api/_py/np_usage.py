"""Fair-use limits for the $25-a-month Skaiy and tools membership, from Python.

Mirrors lib/newpage-usage.js: tools members get 20 resumes a month (Sydney time).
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

RESUMES_A_MONTH = 20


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


# ── Resumes for free visitors (lib/newpage-passes.js reads the same counts) ──
# Seeing a finished resume is free: it is drawn as a picture. $1 unlocks its Word file and three
# rounds of changes. In newpage_usage, under the month "once":
#   pass_resume            Word files bought
#   did_resume_file        Word files unlocked (never more than were bought)
#   did_resume_id<letters> which resumes those were, so a change or a second download is not charged again
#   did_/try_resume_<step> drafts and changes that worked, and that were started
FREE_STEPS = {"start": 2, "change": 1, "answer": 3}  # before paying anything
PAID_STEPS = {"start": 1, "change": 3, "answer": 3}  # more with each $1
SPARE_TRIES = 3
FREE_DRAFTS_A_DAY = 60  # across all free visitors, so a busy day can't run up a bill
TEST_DEMO = "TEST-DEMO"


def needs_pass(member_id):
    """True for a free visitor (not a tester). A failed lookup counts as False: a limit never breaks the writer for members."""
    try:
        rows = _rest("GET", f"newpage_members?id=eq.{urllib.parse.quote(member_id)}&select=source,demo_code")
        return bool(rows) and rows[0].get("source") == "demo" and rows[0].get("demo_code") != TEST_DEMO
    except Exception as e:
        print("pass lookup failed:", repr(e))
        return False


def _add_one(member_id, kind, cap=None):
    """Adds one and returns True. With a cap, returns False instead of going over it."""
    where = f"newpage_usage?member_id=eq.{urllib.parse.quote(member_id)}&month=eq.once&kind=eq.{kind}"
    _rest("POST", "newpage_usage?on_conflict=member_id,month,kind", {"member_id": member_id, "month": "once", "kind": kind, "count": 0}, prefer="resolution=ignore-duplicates,return=minimal")
    for _ in range(6):
        rows = _rest("GET", where + "&select=count")
        if not rows:
            break
        n = rows[0]["count"]
        if cap is not None and n >= cap:
            return False
        # Only if nobody else has counted since we read it.
        if _rest("PATCH", where + f"&count=eq.{n}", {"count": n + 1}, prefer="return=representation"):
            return True
    raise RuntimeError(f"could not count {kind}")


def _counts(member_id):
    rows = _rest("GET", f"newpage_usage?member_id=eq.{urllib.parse.quote(member_id)}&month=eq.once&select=kind,count") or []
    return {r["kind"]: r["count"] for r in rows}


def _free_day_full():
    since = (datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(days=1)).strftime("%Y-%m-%dT%H:%M:%SZ")
    rows = _rest("GET", f"newpage_members?source=eq.demo&created_at=gte.{since}&demo_docs=gt.0&select=demo_docs,demo_code") or []
    return sum(r.get("demo_docs") or 0 for r in rows if r.get("demo_code") != TEST_DEMO) >= FREE_DRAFTS_A_DAY


def _count_free_draft(member_id):
    where = f"newpage_members?id=eq.{urllib.parse.quote(member_id)}"
    rows = _rest("GET", where + "&select=demo_docs") or [{}]
    _rest("PATCH", where, {"demo_docs": (rows[0].get("demo_docs") or 0) + 1}, prefer="return=minimal")


def pass_start(member_id, step):
    """(status, message, code): status 0 means go ahead. Counts the try before any AI runs."""
    c = _counts(member_id)
    bought = c.get("pass_resume", 0)
    cap = FREE_STEPS[step] + PAID_STEPS[step] * bought
    if c.get(f"did_resume_{step}", 0) >= cap:
        if step == "start":
            return 402, "You’ve made your free resumes. Getting one as a Word file ($1) lets you write another, or start the free 7-day trial.", "free_used"
        if step == "change":
            return 402, ("You’ve used the changes that came with this. You can edit the Word file yourself." if bought else "That was your free change. The $1 Word file comes with 3 more, and you can edit it yourself."), "free_used"
        return 429, "That’s as many questions as this resume covers. Start a new one with those details in it.", "pass_used"
    if c.get(f"try_resume_{step}", 0) >= cap + SPARE_TRIES * (1 + bought):
        return 429, "This keeps going wrong, and that’s on us. Reply to any email from us and we’ll fix it.", "pass_stuck"
    if step == "start" and not bought:
        if _free_day_full():
            return 429, "A lot of people are writing resumes today, and we’ve reached the free limit. Please try again tomorrow, or start the free 7-day trial.", "free_day"
        _count_free_draft(member_id)
    _add_one(member_id, f"try_resume_{step}")
    return 0, "", ""


def pass_done(member_id, step):
    try:
        _add_one(member_id, f"did_resume_{step}")
    except Exception as e:
        print("pass count failed:", repr(e))


def unlocked(member_id, resume_id):
    """Has this resume's Word file been paid for?"""
    c = _counts(member_id)
    return c.get(f"did_resume_id{resume_id}", 0) > 0 if resume_id else c.get("did_resume_file", 0) > 0


def unlock(member_id, resume_id):
    """Uses one payment for this resume's Word file. True if it is (or already was) paid for."""
    if unlocked(member_id, resume_id):
        return True
    bought = _counts(member_id).get("pass_resume", 0)
    if not bought or not _add_one(member_id, "did_resume_file", cap=bought):
        return False
    if resume_id:
        try:
            _add_one(member_id, f"did_resume_id{resume_id}")
        except Exception as e:  # they have paid, so they get this file; the next download may ask again
            print("unlock not recorded:", repr(e))
    return True
