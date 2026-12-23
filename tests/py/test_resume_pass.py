"""The $1 resume: a free visitor pays before the writer runs, gets one resume and three rounds of
changes, and a failed call never uses up what they paid for. Supabase is a small fake."""
import re, unittest
from urllib.parse import unquote

from test_resume_api import SOURCE, api, claude, fake_ask, token
import np_usage


class FakeRest:
    def __init__(self, source="demo", code=None, paid=0):
        self.member, self.counts = {"source": source, "demo_code": code, "status": "active", "access_until": None}, {}
        if paid:
            self.counts["pass_resume"] = paid

    def __call__(self, method, path, body=None, prefer=None):
        if path.startswith("newpage_members"):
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

    def test_nothing_is_written_before_they_pay(self):
        self.use()
        code, out = self.call(action="start", materials=SOURCE)
        self.assertEqual((code, out["code"], self.asked), (402, "needs_pass", 0))

    def test_one_payment_is_one_resume_and_three_rounds(self):
        db = self.use(paid=1)
        code, out = self.call(action="start", materials=SOURCE)
        self.assertEqual(code, 200)
        first = out["session"]
        self.assertEqual(self.call(action="start", materials=SOURCE)[1]["code"], "needs_pass", "a second resume needs a second payment")
        for _ in range(3):
            code, out = self.call(action="reply", session=first, message="Please change the summary")
            self.assertEqual(code, 200)
        # Replaying the first session doesn't buy more rounds: they are counted on the server.
        asked = self.asked
        code, no = self.call(action="reply", session=first, message="Please change the summary")
        self.assertEqual((code, no["code"], self.asked), (429, "pass_used", asked))
        code, done = self.call(action="reply", session=out["session"], message="Yes")
        self.assertEqual((code, done["state"]), (200, "COMPLETED"), "the Word file is still made")
        self.assertEqual((db.counts["did_resume_start"], db.counts["did_resume_change"]), (1, 3))

    def test_a_failed_draft_can_be_tried_again_but_not_for_ever(self):
        db = self.use(paid=1)
        claude.ask_structured = lambda *a, **k: (_ for _ in ()).throw(claude.ClaudeError("error", "503 overloaded"))
        self.assertEqual(self.call(action="start", materials=SOURCE)[0], 502)
        self.assertNotIn("did_resume_start", db.counts)
        claude.ask_structured = self.count_ask
        self.assertEqual(self.call(action="start", materials=SOURCE)[0], 200)
        db = self.use(paid=1)
        claude.ask_structured = lambda *a, **k: (_ for _ in ()).throw(claude.ClaudeError("error", "503 overloaded"))
        codes = [self.call(action="start", materials=SOURCE)[0] for _ in range(5)]
        self.assertEqual(codes, [502, 502, 502, 502, 429])

    def test_answering_its_questions_is_not_a_round_of_changes(self):
        db = self.use(paid=1)
        claude.ask_structured = lambda *a, **k: {**fake_ask(*a), "status": "questions", "questions": ["When did you start?"]}
        out = self.call(action="start", materials=SOURCE)[1]
        claude.ask_structured = self.count_ask
        self.assertEqual(self.call(action="reply", session=out["session"], message="In 2019")[0], 200)
        self.assertEqual((db.counts.get("did_resume_answer"), db.counts.get("did_resume_change")), (1, None))

    def test_members_and_testers_never_pay(self):
        for k in ({"source": "tools"}, {"source": "purchase"}, {"code": "TEST-DEMO"}):
            self.use(**k)
            self.assertEqual(self.call(action="start", materials=SOURCE)[0], 200, k)


if __name__ == "__main__":
    unittest.main()
