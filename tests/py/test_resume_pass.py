"""Free visitors: the finished resume is free to see as a picture, $1 unlocks its Word file and three
rounds of changes, and a failed call never uses up what they have. Supabase is a small fake."""
import base64, copy, io, json, re, unittest
from urllib.parse import unquote

from PIL import Image
from test_resume_api import APPROVED, SOURCE, api, claude, fake_ask, token
import np_usage


class FakeRest:
    def __init__(self, source="demo", code=None, paid=0):
        self.member, self.counts = {"source": source, "demo_code": code, "status": "active", "access_until": None, "demo_docs": 0}, {}
        if paid:
            self.counts["pass_resume"] = paid

    def __call__(self, method, path, body=None, prefer=None):
        if path.startswith("newpage_members"):
            if method == "PATCH":
                self.member.update(body)
            return [dict(self.member)]
        if method == "POST":
            if body["month"] == "once":
                self.counts.setdefault(body["kind"], body["count"])
            return None
        if "month=eq.once" not in path:
            return []
        kind = re.search(r"kind=eq\.(\w+)", path)
        if method == "PATCH":
            k, want = kind[1], int(re.search(r"count=eq\.(\d+)", path)[1])
            if self.counts.get(k) != want:
                return []
            self.counts[k] = body["count"]
            return [{"count": body["count"]}]
        return [{"kind": k, "count": n} for k, n in self.counts.items() if not kind or k == kind[1]]


class OneDollarResume(unittest.TestCase):
    def setUp(self):
        self.saved, self.ask = np_usage._rest, claude.ask_structured
        claude.ask_structured = self.count_ask
        self.asked = 0
        api._calls.clear()

    def tearDown(self):
        np_usage._rest, claude.ask_structured = self.saved, self.ask

    def count_ask(self, *a, **k):
        self.asked += 1
        return fake_ask(*a)

    def use(self, **k):
        np_usage._rest = FakeRest(**k)
        return np_usage._rest

    def call(self, **b):
        return api.handle({"token": token("demo-1"), **b})

    def yes(self, out):
        return self.call(action="reply", session=out["session"], message="Yes")

    def pay(self, db):
        db.counts["pass_resume"] = db.counts.get("pass_resume", 0) + 1

    def test_the_finished_resume_is_a_free_picture_and_nothing_else(self):
        db = self.use()
        code, out = self.call(action="start", materials=SOURCE)
        self.assertEqual((code, out["state"], out["resume"], out["unlocked"]), (200, "AWAITING_CONTENT_APPROVAL", None, False))
        m = out["messages"][0]
        self.assertEqual(sorted(m), ["kind", "notes", "pages"], "no words or JSON to copy")
        sizes = [Image.open(io.BytesIO(base64.b64decode(page.split(",", 1)[1]))).size for page in m["pages"]]
        self.assertEqual((len(sizes), sizes[0], sizes[1][0]), (2, (1191, 1684), 1191))
        self.assertLess(sizes[1][1], 600, "a last page with one line isn't a whole empty sheet")
        # No way round the payment for the Word file.
        for no in (self.yes(out), self.call(action="build", resume=copy.deepcopy(APPROVED)), self.call(action="open", resume=copy.deepcopy(APPROVED))):
            self.assertEqual((no[0], no[1]["code"]), (402, "needs_pass"))
            self.assertNotIn("docx", json.dumps(no[1]))
        self.assertEqual(db.member["demo_docs"], 1)

    def test_one_dollar_is_one_word_file(self):
        db = self.use()
        a, b = (self.call(action="start", materials=SOURCE)[1] for _ in range(2))
        self.pay(db)
        code, done = self.yes(a)
        self.assertEqual((code, done["state"], done["unlocked"], [m["kind"] for m in done["messages"]]), (200, "COMPLETED", True, ["result"]))
        self.assertTrue(done["messages"][0]["docx"])
        self.assertEqual(done["resume"]["candidate"]["full_name"], "Jordan Smith")
        self.assertEqual(self.yes(a)[0], 200, "the same resume again is not charged again")
        self.assertEqual(self.yes(b)[1]["code"], "needs_pass", "another resume needs another $1")
        self.pay(db)
        self.assertEqual(self.yes(b)[0], 200)
        self.assertEqual(db.counts["did_resume_file"], 2)
        # A resume they paid for opens again from their saved list, and its change is still theirs.
        code, again = self.call(action="open", resume=done["resume"])
        self.assertEqual((code, self.yes(again)[0]), (200, 200))

    def test_a_payment_made_before_the_word_file_rule_still_works(self):
        db = self.use(paid=1)
        db.counts["pass_resume"] = 1
        self.assertEqual(self.yes(self.call(action="start", materials=SOURCE)[1])[0], 200)

    def test_free_limits_and_what_a_dollar_adds(self):
        db = self.use()
        out = self.call(action="start", materials=SOURCE)[1]
        change = lambda: self.call(action="reply", session=out["session"], message="Please change the summary")
        self.assertEqual(change()[0], 200)
        asked = self.asked
        code, no = change()  # replaying the first session doesn't buy more: counted on the server
        self.assertEqual((code, no["code"], self.asked), (402, "free_used", asked))
        self.assertEqual(self.call(action="start", materials=SOURCE)[0], 200)
        self.assertEqual(self.call(action="start", materials=SOURCE)[1]["code"], "free_used", "two free resumes")
        self.pay(db)
        self.assertEqual([change()[0] for _ in range(4)], [200, 200, 200, 402])
        self.assertEqual(self.call(action="start", materials=SOURCE)[0], 200)

    def test_free_resumes_stop_for_the_day_when_a_lot_are_made(self):
        db = self.use()
        db.member["demo_docs"] = np_usage.FREE_DRAFTS_A_DAY
        self.assertEqual((self.call(action="start", materials=SOURCE)[1]["code"], self.asked), ("free_day", 0))
        self.pay(db)
        self.assertEqual(self.call(action="start", materials=SOURCE)[0], 200, "people who paid are not held up")

    def test_the_picture_can_be_shown_again_without_writing_anything(self):
        self.use()
        out = self.call(action="start", materials=SOURCE)[1]
        asked = self.asked
        code, again = self.call(action="show", session=out["session"])
        self.assertEqual((code, self.asked, again["messages"]), (200, asked, out["messages"]))
        self.assertEqual(api.handle({"token": token("demo-2"), "action": "show", "session": out["session"]})[0], 401)

    def test_a_picture_that_fails_does_not_lose_the_resume(self):
        self.use()
        real, api.resume_image.data_urls = api.resume_image.data_urls, lambda b: 1 / 0
        try:
            code, out = self.call(action="start", materials=SOURCE)
        finally:
            api.resume_image.data_urls = real
        self.assertEqual((code, out["messages"][0]["pages"]), (200, []))
        self.assertTrue(self.call(action="show", session=out["session"])[1]["messages"][0]["pages"])

    def test_a_failed_draft_can_be_tried_again_but_not_for_ever(self):
        db = self.use()
        claude.ask_structured = lambda *a, **k: (_ for _ in ()).throw(claude.ClaudeError("error", "503 overloaded"))
        codes = [self.call(action="start", materials=SOURCE)[0] for _ in range(6)]
        self.assertEqual(codes, [502] * 5 + [429])
        self.assertNotIn("did_resume_start", db.counts)

    def test_answering_its_questions_is_not_a_round_of_changes(self):
        db = self.use()
        claude.ask_structured = lambda *a, **k: {**fake_ask(*a), "status": "questions", "questions": ["When did you start?"]}
        out = self.call(action="start", materials=SOURCE)[1]
        claude.ask_structured = self.count_ask
        self.assertEqual(self.call(action="reply", session=out["session"], message="In 2019")[0], 200)
        self.assertEqual((db.counts.get("did_resume_answer"), db.counts.get("did_resume_change")), (1, None))

    def test_members_and_testers_never_pay(self):
        for k in ({"source": "tools"}, {"source": "purchase"}, {"code": "TEST-DEMO"}):
            self.use(**k)
            code, out = self.call(action="start", materials=SOURCE)
            self.assertEqual((code, "JORDAN SMITH" in out["messages"][0]["text"], self.yes(out)[0]), (200, True, 200), k)


if __name__ == "__main__":
    unittest.main()
