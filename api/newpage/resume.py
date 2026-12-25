"""The AI Career Coach resume writer: the four-phase Australian resume agent.

Runs resume_agent (api/_py/resume_agent, copied unchanged from
Resume-Generator; spec in its docs/RESUME_AGENT_SPEC.md):
draft -> "Approve content?" -> Phase 2 JSON -> "Reply Y" -> python-docx
script executed and validated -> .docx.

POST JSON with a member session token:
  {action: 'extract', filename, file (base64)}              -> {text}
  {action: 'start', materials, job_description, target_title, additional}
  {action: 'reply', session, message}
  {action: 'open', resume, materials, job_description, target_title}
  {action: 'show', session}                 -> where that resume is up to (no model call)
  {action: 'build', resume, target_title}   -> the Word file for a finished resume (no model call)
  {action: 'check'} with the admin system check's token -> {ok, bytes, pages}: builds a test resume
start/reply/open/show -> {state, session, messages, resume}. The session string is
signed here, so the approval gates cannot be skipped from the browser.

Free visitors see the finished resume as pictures of its pages. The words, the JSON and the
Word file are only sent once that resume has been paid for (np_usage.unlock).
Saving the finished resume to the member's documents is done by
/api/app (action resume_save), which owns the database.
"""
import base64
import json
import os
import random
import sys
import time
from collections import defaultdict, deque
from http.server import BaseHTTPRequestHandler

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "_py"))

from np_auth import derived_secret, session_claims, verify_check  # noqa: E402
from np_usage import member_access, needs_pass, pass_done, pass_start, resume_allowance, resume_spend, unlock, unlocked  # noqa: E402
from np_features import feature_on  # noqa: E402
from resume_agent import agent, claude  # noqa: E402
from resume_agent.claude import ClaudeError  # noqa: E402
from resume_agent.execute import generate_document  # noqa: E402
from resume_agent.extract import extract_text  # noqa: E402
import resume_image  # noqa: E402

MAX_BODY = 4_400_000
MAX_FILE = 3 * 1024 * 1024  # base64 in JSON must stay under Vercel's 4.5 MB request limit
LIMIT_PER_HOUR = 40  # drafts and revisions per member per warm instance
_calls = defaultdict(deque)

CLAUDE_ERRORS = {
    "unavailable": (503, "The writer isn’t switched on yet."),
    "billing": (503, "The resume writer is unavailable right now: the Anthropic account behind it has run out of credit. The site owner needs to add credit in the Anthropic Console (Plans & Billing)."),
    "rate_limited": (429, "The writer is busy right now. Please try again in a minute."),
    "overloaded": (503, "The writer is busy right now. Please try again in a minute."),
    "refused": (422, "The writer couldn’t work with that. Check it is your resume or career notes and try again."),
    "truncated": (502, "The draft was too long to finish. Try trimming very old roles from your materials."),
    "error": (502, "The writer couldn’t finish. Please try again in a minute."),
}


def secret():
    return derived_secret(b"newpage-resume-agent-v1")


def limited(member_id):
    q, now = _calls[member_id], time.time()
    while q and q[0] < now - 3600:
        q.popleft()
    if len(q) >= LIMIT_PER_HOUR:
        return True
    q.append(now)
    return False


class PassStop(Exception):
    """A free visitor has used what they can for free, or hasn't paid for a Word file."""
    def __init__(self, status, message, code):
        super().__init__(message)
        self.status, self.code = status, code


class Paid:
    """The model call for a free visitor: checks what they have left before the first call of a request,
    and counts it as used once the request has worked. Replies that need no model cost nothing."""
    def __init__(self, member, step):
        self.member, self.step, self.asked = member, step, False

    def ask(self, *a, **k):
        if not self.asked:
            try:
                status, why, code = pass_start(self.member, self.step)
            except Exception as e:
                print("pass check failed:", repr(e), file=sys.stderr)
                raise PassStop(503, "We couldn’t check your free drafts just now. Please try again in a minute.", "pass_check") from None
            if status:
                raise PassStop(status, why, code)
            self.asked = True
        return claude.ask_structured(*a, **k)

    def done(self):
        if self.asked:
            pass_done(self.member, self.step)


LETTERS = "abcdefghijklmnopqrstuvwxyz"
NEEDS_PASS = "The Word file is $1, or it’s in the free 7-day trial."


def with_id(out):
    """Gives a new session an id of letters, so a payment can be tied to the resume in it."""
    s = agent.unseal(out["session"], secret())
    if not s.get("rid"):
        s["rid"] = "".join(random.SystemRandom().choice(LETTERS) for _ in range(14))
        out["session"] = agent.seal(s, secret())
    return out


def pages_of(resume, title):
    """The resume as page pictures, or [] if it can't be drawn."""
    try:
        resume = json.loads(json.dumps(resume))
        resume["candidate"]["full_name"] = resume["candidate"].get("full_name") or "Your name"
        r = generate_document(resume, title, visual=False)
        return resume_image.data_urls(r["docx"]) if r["ok"] else []
    except Exception as e:
        print("resume picture failed:", repr(e), file=sys.stderr)
        return []


def for_visitor(member_id, out):
    """What a free visitor is sent: pictures of the resume, and the Word file only once it's paid for."""
    s = agent.unseal(out["session"], secret())
    rid, messages = s.get("rid"), []
    for m in out["messages"]:
        if m["kind"] == "json":
            continue
        if m["kind"] == "questions":
            m = {k: v for k, v in m.items() if k != "resume"}
        elif m["kind"] == "draft":
            # No pages means the picture failed; the draft is safe in the session, and 'show' draws it again.
            m = {"kind": "draft", "pages": pages_of(m["resume"], s.get("target_title", "")), "notes": m.get("notes") or []}
        elif m["kind"] == "result" and m.get("docx") and not unlock(member_id, rid):
            raise PassStop(402, NEEDS_PASS, "needs_pass")
        messages.append(m)
    paid = unlocked(member_id, rid)
    return {**out, "messages": messages, "resume": out["resume"] if paid else None, "unlocked": paid}


def respond(h, code, obj):
    raw = json.dumps(obj).encode()
    h.send_response(code)
    h.send_header("Content-Type", "application/json")
    h.send_header("Cache-Control", "no-store")
    h.send_header("Content-Length", str(len(raw)))
    h.end_headers()
    h.wfile.write(raw)


TEST_RESUME = {
    "candidate": {"full_name": "Test Person", "generic_job_title": "Test Role", "location": "Sydney, NSW", "email": "test@example.com"},
    "professional_summary": "A test summary.", "key_skills": ["Testing"],
    "professional_experience": [{"job_title": "Tester", "employer": "Example", "start_date": "2024", "end_date": "Present", "achievements": ["Built a test resume."]}],
}


def check():
    """Builds the test resume and draws its picture: both halves of what a free visitor sees and then pays for."""
    r = generate_document(TEST_RESUME, visual=False)
    if not r["ok"]:
        return 500, {"error": r["message"][:300]}
    pages = len(pages_of(TEST_RESUME, ""))
    if not pages:
        return 500, {"error": "The Word file was built, but its page picture could not be drawn."}
    return 200, {"ok": True, "bytes": len(r["docx"]), "pages": pages}


def handle(b):
    """(status, body) for one request body. Separate from HTTP so it can be tested directly."""
    if b.get("action") == "check":
        return check() if verify_check(str(b.get("token") or "")) else (401, {"error": "Please sign in again.", "code": "auth"})
    if not feature_on("resume"):
        return 404, {"error": "This tool isn’t available.", "code": "feature_off"}
    claims = session_claims(str(b.get("token") or ""))
    if not claims:
        return 401, {"error": "Please sign in again.", "code": "auth"}
    ok, why = member_access(str(claims.get("sub")))
    if not ok:
        return 403, {"error": why, "code": "expired"}
    action = b.get("action")
    # The browser helper's token may only build the Word file for a finished resume.
    if claims.get("typ") == "ext" and action != "build":
        return 403, {"error": "The browser helper can only build documents.", "code": "ext_scope"}

    if action == "extract":
        try:
            content = base64.b64decode(b.get("file") or "", validate=False)
        except Exception:
            return 400, {"error": "We couldn’t read that file."}
        if len(content) > MAX_FILE:
            return 413, {"error": "That file is over 3 MB. Try a smaller one, or paste the text."}
        try:
            text = extract_text(str(b.get("filename") or ""), content)
        except ValueError as e:
            return 422, {"error": str(e)}
        if len(text.strip()) < 40:
            return 422, {"error": "We couldn’t read any text in that file. If it’s a scan or a picture, paste the text instead."}
        return 200, {"text": text}

    if action == "build":
        # A tailored (or saved) resume straight to Word: phases 3 and 4 only, nothing is written by the model.
        resume = b.get("resume") if isinstance(b.get("resume"), dict) else {}
        if not resume.get("candidate"):
            return 400, {"error": "That resume is empty."}
        if limited(str(claims.get("sub"))):
            return 429, {"error": "That’s a lot of files for one hour. Please try again a little later."}
        if needs_pass(str(claims.get("sub"))) and not unlocked(str(claims.get("sub")), None):
            return 402, {"error": NEEDS_PASS, "code": "needs_pass"}
        r = generate_document(resume, str(b.get("target_title") or ""))
        out = {"ok": r["ok"], "filename": r.get("filename", ""), "message": r["message"], "validation": r.get("validation"), "visual": r.get("visual")}
        if r["ok"]:
            out["docx"] = base64.b64encode(r["docx"]).decode()
        return (200 if r["ok"] else 502), out
    if action not in ("start", "reply", "open", "show"):
        return 400, {"error": "Unknown action."}
    writes = action in ("start", "reply")
    if writes and not (os.environ.get("ANTHROPIC_API_KEY") or os.environ.get("ANTHROPIC_AUTH_TOKEN")):
        return 503, {"error": "The writer isn’t switched on yet.", "code": "coach_off"}
    if (writes or action == "show") and limited(str(claims.get("sub"))):
        return 429, {"error": "That’s a lot of drafts for one hour. Please try again a little later."}
    me = str(claims.get("sub"))
    visitor = needs_pass(me)
    send = (lambda out: for_visitor(me, out)) if visitor else (lambda out: out)
    try:
        if action == "start":
            ok, why = resume_allowance(me)
            if not ok:
                return 429, {"error": why, "code": "usage_cap"}
            paid = Paid(me, "start") if visitor else None
            out = agent.start(str(b.get("materials") or ""), secret(), ask=paid.ask if paid else None, job_description=str(b.get("job_description") or ""),
                              target_title=str(b.get("target_title") or ""), additional=str(b.get("additional") or ""), owner=me)
            out = send(with_id(out))
            # Counted only once a draft exists; a model error or bad input costs nothing.
            resume_spend(me)
            if paid:
                paid.done()
            return 200, out
        if action == "reply":
            # Answering the writer's own questions doesn't use up a round of changes.
            asked = agent.unseal(str(b.get("session") or ""), secret()).get("questions")
            paid = Paid(me, "answer" if asked else "change") if visitor else None
            out = send(agent.reply(str(b.get("session") or ""), str(b.get("message") or ""), secret(), ask=paid.ask if paid else None, owner=me))
            if paid:
                paid.done()
            return 200, out
        if action == "show":
            s = agent.unseal(str(b.get("session") or ""), secret())
            if s.get("owner") and s["owner"] != me:
                raise agent.AgentError("session", "This resume session belongs to another sign-in. Please start again.")
            return 200, send({"state": s["state"], "session": str(b.get("session")), "resume": s.get("resume"),
                              "messages": agent._draft_messages(s, "questions" if s.get("questions") else "draft")})
        if visitor and not unlocked(me, None):
            return 402, {"error": NEEDS_PASS, "code": "needs_pass"}
        resume = b.get("resume") if isinstance(b.get("resume"), dict) else {}
        return 200, send(agent.resume_session(resume, secret(), materials=str(b.get("materials") or ""),
                                              job_description=str(b.get("job_description") or ""), target_title=str(b.get("target_title") or ""), owner=me))
    except PassStop as e:
        return e.status, {"error": str(e), "code": e.code}
    except agent.AgentError as e:
        return (401 if e.code == "session" else 429 if e.code == "limit" else 400), {"error": str(e), "code": e.code}
    except ClaudeError as e:
        print("resume agent:", e.code, str(e)[:500], file=sys.stderr)
        status, msg = CLAUDE_ERRORS.get(e.code, CLAUDE_ERRORS["error"])
        if e.code == "error":
            # Say why, so a setup problem (API key, model access) can be seen without the server log.
            msg = f"{msg} (Details: {str(e)[:400]})"
        return status, {"error": msg, "code": e.code}


class handler(BaseHTTPRequestHandler):
    def do_POST(self):
        try:
            n = int(self.headers.get("Content-Length") or 0)
            if n > MAX_BODY:
                return respond(self, 413, {"error": "That’s too much text. Keep files under 3 MB."})
            b = json.loads(self.rfile.read(n) or b"{}")
            if not isinstance(b, dict):
                raise ValueError
        except Exception:
            return respond(self, 400, {"error": "Bad request."})
        try:
            code, body = handle(b)
        except Exception as e:  # keep the real reason in the Vercel log
            print("resume agent error:", repr(e), file=sys.stderr)
            code, body = 500, {"error": "Something went wrong. Please try again."}
        return respond(self, code, body)

    def do_OPTIONS(self):
        self.send_response(200)
        self.end_headers()
