"""The New Page resume writer (api/newpage/resume.py). Run: python3 -m unittest discover -s tests/py

Claude is replaced by a fake; the Word file is really generated, run and validated.
"""
import base64, copy, hashlib, hmac, importlib.util, io, json, os, sys, time, unittest

os.environ["JWT_SECRET"] = "unit-secret"
os.environ["ANTHROPIC_API_KEY"] = "test"
HERE = os.path.dirname(__file__)
ROOT = os.path.join(HERE, "..", "..")
spec = importlib.util.spec_from_file_location("resumeapi", os.path.join(ROOT, "api", "newpage", "resume.py"))
api = importlib.util.module_from_spec(spec)
spec.loader.exec_module(api)

# The job-search tools are switched off in features.js; these tests exercise them, so switch them on.
import np_features  # noqa: E402  (on sys.path via the endpoint)
np_features._cache = {"resume": True, "cover": True}
from resume_agent import claude  # noqa: E402  (on sys.path via resume.py)
from docx import Document  # noqa: E402

APPROVED = json.load(open(os.path.join(HERE, "fixtures", "approved_resume.json")))
SOURCE = open(os.path.join(HERE, "fixtures", "source_resume.txt")).read()


def b64(b): return base64.urlsafe_b64encode(b).rstrip(b"=").decode()


def token(sub="member-1", typ="session"):
    secret = hmac.new(b"unit-secret", b"newpage-member-v1", hashlib.sha256).hexdigest()
    head = b64(json.dumps({"alg": "HS256", "typ": "JWT"}).encode())
    body = b64(json.dumps({"typ": typ, "sub": sub, "exp": time.time() + 3600}).encode())
    sig = b64(hmac.new(secret.encode(), f"{head}.{body}".encode(), hashlib.sha256).digest())
    return f"{head}.{body}.{sig}"


def fake_ask(system, prompt, schema):
    return {"status": "draft", "questions": [], "resume": copy.deepcopy(APPROVED), "verification_notes": []}


class ResumeApi(unittest.TestCase):
    def setUp(self):
        self.real = claude.ask_structured
        claude.ask_structured = fake_ask
        api._calls.clear()

    def tearDown(self):
        claude.ask_structured = self.real

    def call(self, **b):
        return api.handle({"token": token(), **b})

    def test_system_check_builds_a_resume_without_a_member(self):
        # The admin check belongs to no member, so it must work when the member lookup finds nobody.
        real, api.member_access = api.member_access, lambda mid: (False, "Please sign in again.")
        try:
            status, out = api.handle({"action": "check", "token": token(typ="check")})
            self.assertEqual((status, out.get("ok"), out.get("pages")), (200, True, 1), out)
            self.assertGreater(out["bytes"], 5000)
            for t in (token(), token(typ="ext"), "", None):
                self.assertEqual(api.handle({"action": "check", "token": t})[0], 401)
        finally:
            api.member_access = real

    def test_the_check_token_opens_nothing_else(self):
        for action in ("start", "reply", "open", "show", "build", "extract"):
            self.assertEqual(api.handle({"action": action, "token": token(typ="check"), "resume": APPROVED})[0], 401)

    def test_typed_bullets_and_pasted_characters_still_make_a_word_file(self):
        r = copy.deepcopy(APPROVED)
        r["professional_summary"] = "- Carer with ten\u2028years"
        r["key_skills"] = ["• Teamwork", "* Care", "-"]
        r["professional_experience"][0].update(scope_statement="* Ran the floor", achievements=["- Led a team of 12", "•  Cut costs", "– Kept a -20 freezer", "-20 degree storage"])
        r["awards"] = [{"award_name": "- Employee of the month"}]
        status, out = self.call(action="build", resume=r, target_title="Carer")
        self.assertEqual((status, out["ok"]), (200, True), out["message"])
        text = [p.text for p in Document(io.BytesIO(base64.b64decode(out["docx"]))).paragraphs]
        for line in ("Carer with ten years", "Teamwork", "Care", "Ran the floor", "Led a team of 12", "Cut costs", "Kept a -20 freezer", "-20 degree storage", "Employee of the month"):
            self.assertIn(line, text)
        self.assertNotIn("-", text)
        self.assertTrue(api.pages_of(r, "Carer"))

    def test_needs_a_member_session(self):
        self.assertEqual(api.handle({"action": "start", "token": "nope"})[0], 401)
        self.assertEqual(api.handle({"action": "start", "token": token(typ="magic")})[0], 401)

    def test_browser_helper_token_can_only_build(self):
        """An 'ext' token (the browser helper) builds Word files and nothing else."""
        self.assertEqual(api.handle({"action": "start", "token": token(typ="ext"), "materials": SOURCE})[0], 403)
        self.assertEqual(api.handle({"action": "open", "token": token(typ="ext"), "resume": APPROVED})[0], 403)
        code, out = api.handle({"action": "build", "token": token(typ="ext"), "resume": copy.deepcopy(APPROVED), "target_title": "Operations Manager"})
        self.assertEqual(code, 200, out.get("message"))
        self.assertTrue(out["ok"])

    def test_four_phases_with_content_approval_gate(self):
        code, out = self.call(action="start", materials=SOURCE, job_description="Operations Manager", target_title="Operations Manager")
        self.assertEqual(code, 200)
        self.assertEqual(out["state"], "AWAITING_CONTENT_APPROVAL")
        self.assertEqual(out["messages"][0]["prompt"], "Approve content? Please reply “Yes” or provide the amendments required.")
        # Content approval is the only gate: "Yes" shows the JSON and builds the Word file in one turn.
        code, out = self.call(action="reply", session=out["session"], message="Yes")
        self.assertEqual(out["messages"][0]["heading"], "Phase 2, Prepare")
        self.assertEqual(json.loads(out["messages"][0]["json"]), APPROVED)
        self.assertNotIn("prompt", out["messages"][0])
        res = out["messages"][1]
        self.assertEqual(out["state"], "COMPLETED")
        self.assertTrue(res["ok"], res["message"])
        self.assertNotIn("script", res)
        self.assertEqual(res["message"], "Jordan_Smith_Operations_Manager_Resume.docx successfully generated.")
        self.assertEqual(Document(io.BytesIO(base64.b64decode(res["docx"]))).paragraphs[0].text, "JORDAN SMITH")

    def test_session_from_another_secret_is_rejected(self):
        _, out = self.call(action="start", materials=SOURCE)
        os.environ["JWT_SECRET"] = "rotated"
        try:
            code, body = api.handle({"token": token(), "action": "reply", "session": out["session"], "message": "Y"})
            self.assertEqual(code, 401)  # the member token itself no longer verifies
        finally:
            os.environ["JWT_SECRET"] = "unit-secret"
        code, body = self.call(action="reply", session=out["session"][:-4] + "abcd", message="Y")
        self.assertEqual((code, body["code"]), (401, "session"))

    def test_job_description_pdf_upload(self):
        with open(os.path.join(HERE, "fixtures", "job_description.pdf"), "rb") as f:
            code, out = self.call(action="extract", filename="job.pdf", file=base64.b64encode(f.read()).decode())
        self.assertEqual(code, 200)
        self.assertIn("Manhattan WMS", out["text"])
        self.assertEqual(self.call(action="extract", filename="x.exe", file="eHg=")[0], 422)

    def test_open_saved_resume_goes_to_the_approval_gate(self):
        code, out = self.call(action="open", resume={"name": "Ana Lee", "contact": {"email": "a@b.au"}, "summary": "S.", "experience": [{"title": "Chef", "company": "Bistro", "dates": "2020 – Present", "bullets": ["Ran kitchen"]}]})
        self.assertEqual((code, out["state"]), (200, "AWAITING_CONTENT_APPROVAL"))
        self.assertIn("ANA LEE", out["messages"][0]["text"])

    def test_claude_errors_become_friendly_messages(self):
        def boom(*a):
            raise claude.ClaudeError("refused")
        claude.ask_structured = boom
        code, out = self.call(action="start", materials=SOURCE)
        self.assertEqual(code, 422)
        self.assertNotIn("didn", out["error"])
        claude.ask_structured = lambda *a: (_ for _ in ()).throw(claude.ClaudeError("error", "404 model not found"))
        code, out = self.call(action="start", materials=SOURCE)
        self.assertEqual(code, 502)
        self.assertIn("Details: 404 model not found", out["error"])

    def test_out_of_credit_message(self):
        claude.ask_structured = lambda *a: (_ for _ in ()).throw(claude.ClaudeError("billing", "credit balance is too low"))
        code, out = self.call(action="start", materials=SOURCE)
        self.assertEqual(code, 503)
        self.assertIn("run out of credit", out["error"])

    def test_rate_limit(self):
        api._calls["member-1"].extend([time.time()] * api.LIMIT_PER_HOUR)
        self.assertEqual(self.call(action="start", materials=SOURCE)[0], 429)

    def test_a_resume_is_counted_only_after_its_first_draft(self):
        spent = []
        real_spend = api.resume_spend
        api.resume_spend = lambda member: spent.append(member)
        try:
            claude.ask_structured = lambda *a: (_ for _ in ()).throw(claude.ClaudeError("error", "503 overloaded"))
            self.assertEqual(self.call(action="start", materials=SOURCE)[0], 502)
            self.assertEqual(self.call(action="start", materials="too short")[0], 400)
            self.assertEqual(spent, [], "a failed start must not spend a resume")
            claude.ask_structured = fake_ask
            self.assertEqual(self.call(action="start", materials=SOURCE)[0], 200)
            self.assertEqual(spent, ["member-1"])
        finally:
            api.resume_spend = real_spend

    def test_amendments_are_capped_per_resume(self):
        from resume_agent import agent
        code, out = self.call(action="start", materials=SOURCE)
        self.assertEqual(code, 200)
        session = out["session"]
        for i in range(agent.MAX_REVISIONS):
            code, out = self.call(action="reply", session=session, message="Please change the summary")
            self.assertEqual(code, 200, i)
            session = out["session"]
        code, out = self.call(action="reply", session=session, message="One more change")
        self.assertEqual(code, 429)
        self.assertEqual(out["code"], "limit")


if __name__ == "__main__":
    unittest.main()


class BuildAction(ResumeApi):
    def test_build_makes_the_word_file_without_the_model(self):
        calls = []
        claude.ask_structured = lambda *a, **k: calls.append(a) or fake_ask(*a)
        code, out = self.call(action="build", resume=copy.deepcopy(APPROVED), target_title="Operations Manager")
        self.assertEqual(code, 200, out.get("message"))
        self.assertTrue(out["ok"])
        self.assertTrue(out["filename"].endswith(".docx"))
        doc = Document(io.BytesIO(base64.b64decode(out["docx"])))
        text = "\n".join(p.text for p in doc.paragraphs)
        self.assertIn(APPROVED["candidate"]["full_name"].upper(), text)
        self.assertEqual(calls, [], "building the file never calls the model")

    def test_build_rejects_an_empty_resume(self):
        code, out = self.call(action="build", resume={})
        self.assertEqual(code, 400)


class PortedGuards(unittest.TestCase):
    """Sessions belong to the member who started them; empty drafts are errors; the script template is safe."""

    def setUp(self):
        self.real = claude.ask_structured
        claude.ask_structured = fake_ask
        api._calls.clear()

    def tearDown(self):
        claude.ask_structured = self.real

    def test_session_cannot_be_driven_by_another_member(self):
        code, out = api.handle({"token": token("member-1"), "action": "start", "materials": SOURCE})
        self.assertEqual(code, 200)
        code, out2 = api.handle({"token": token("member-2"), "action": "reply", "session": out["session"], "message": "Yes"})
        self.assertEqual(code, 401)
        self.assertEqual(out2["code"], "session")

    def test_empty_draft_is_an_error_not_a_resume(self):
        claude.ask_structured = lambda system, prompt, schema: {"status": "draft", "resume": {}, "verification_notes": []}
        code, out = api.handle({"token": token(), "action": "start", "materials": SOURCE})
        self.assertEqual(code, 502, out)
        self.assertNotIn("session", out)

    def test_a_data_placeholder_in_the_title_cannot_break_the_script(self):
        code, out = api.handle({"token": token(), "action": "build", "resume": copy.deepcopy(APPROVED), "target_title": "__DATA__"})
        self.assertEqual(code, 200, out.get("message"))


class FeatureSwitch(unittest.TestCase):
    def test_reads_features_js_resume_and_cover_on_linkedin_off(self):
        saved = np_features._cache
        try:
            np_features._cache = None
            self.assertTrue(np_features.feature_on("resume"))
            self.assertTrue(np_features.feature_on("cover"))
            self.assertFalse(np_features.feature_on("linkedin"))
            self.assertTrue(np_features.feature_on("compass"), "anything not listed stays on")
        finally:
            np_features._cache = saved

    def test_a_switched_off_resume_writer_answers_404(self):
        saved = np_features._cache
        try:
            np_features._cache = {"resume": False}
            code, body = api.handle({"action": "start", "token": token()})
            self.assertEqual((code, body["code"]), (404, "feature_off"))
        finally:
            np_features._cache = saved

    def test_an_unreadable_file_counts_as_off(self):
        saved, path = np_features._cache, np_features._PATH
        try:
            np_features._cache, np_features._PATH = None, "/nonexistent/features.js"
            self.assertFalse(np_features.feature_on("resume"))
        finally:
            np_features._cache, np_features._PATH = saved, path
