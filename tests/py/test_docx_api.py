"""Run with: python3 -m unittest discover -s tests/py"""
import base64, hashlib, hmac, importlib.util, io, json, os, sys, time, unittest

os.environ["JWT_SECRET"] = "unit-secret"
ROOT = os.path.join(os.path.dirname(__file__), "..", "..")
spec = importlib.util.spec_from_file_location("docxapi", os.path.join(ROOT, "api", "newpage", "docx.py"))
api = importlib.util.module_from_spec(spec)
spec.loader.exec_module(api)

# The job-search tools are switched off in features.js; these tests exercise them, so switch them on.
import np_features  # noqa: E402  (on sys.path via the endpoint)
np_features._cache = {"resume": True, "cover": True}
import doc_builder as rb  # noqa: E402
import cover_builder as cb  # noqa: E402
from docx import Document  # noqa: E402


def b64(b): return base64.urlsafe_b64encode(b).rstrip(b"=").decode()


def token(typ="session", exp=None):
    secret = hmac.new(b"unit-secret", b"newpage-member-v1", hashlib.sha256).hexdigest()
    head = b64(json.dumps({"alg": "HS256", "typ": "JWT"}).encode())
    body = b64(json.dumps({"typ": typ, "sub": "x", "exp": exp or time.time() + 3600}).encode())
    sig = b64(hmac.new(secret.encode(), f"{head}.{body}".encode(), hashlib.sha256).digest())
    return f"{head}.{body}.{sig}"


class Docx(unittest.TestCase):
    def test_token(self):
        self.assertTrue(api.verify_session(token()))
        self.assertFalse(api.verify_session(token("magic")))
        self.assertFalse(api.verify_session(token(exp=time.time() - 5)))
        self.assertFalse(api.verify_session(token()[:-3] + "abc"))
        self.assertFalse(api.verify_session(""))

    def test_cover_letter_with_pasted_text(self):
        # Word's soft line break, a null byte and half an emoji all come in with pasted text.
        data = {"name": "Sam\x0bLee", "paragraphs": ["One\x0btwo\x00 three \ud83c", "Fine."], "recipient": ["HR"]}
        for t in [x["id"] for x in rb.TEMPLATE_LIST]:
            text = "\n".join(p.text for p in Document(io.BytesIO(cb.build_cover_docx_bytes(data, t))).paragraphs)
            self.assertIn("One\ntwo three", text)
            self.assertIn("Fine.", cb.build_cover_html(data, t))

    def test_resume_all_templates(self):
        for t in [x["id"] for x in rb.TEMPLATE_LIST]:
            data = rb.ResumeBuilder().build_word_document_bytes(rb.DUMMY_CANDIDATE, t)
            self.assertEqual(data[:2], b"PK")

    def test_cover(self):
        c = {"name": "Sam", "contact": {"phone": "1"}, "paragraphs": ["a", "b"], "recipient": ["Hiring Manager"], "date": "1 January 2027"}
        self.assertEqual(cb.build_cover_docx_bytes(c, "classic")[:2], b"PK")
        self.assertIn("Dear Hiring Manager", cb.build_cover_html(c, "minimal"))

    def test_extract_refuses_a_zip_bomb_and_junk(self):
        import io, zipfile
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
            z.writestr("word/document.xml", b"<w:document/>" + b" " * (21 * 1024 * 1024))
        with self.assertRaises(ValueError) as cm:
            api.extract_text("big.docx", buf.getvalue())
        self.assertIn("too large", str(cm.exception))
        with self.assertRaises(ValueError):
            api.extract_text("junk.docx", b"not a zip at all")

    def test_extract_docx_and_txt(self):
        data = rb.ResumeBuilder().build_word_document_bytes(rb.DUMMY_CANDIDATE, "classic")
        self.assertIn("Atlassian", api.extract_text("a.docx", data))
        self.assertEqual(api.extract_text("a.txt", b"hello"), "hello")
        with self.assertRaises(ValueError):
            api.extract_text("a.exe", b"x")


def post(body):
    """Drive the endpoint's do_POST without a socket. Returns (status, json)."""
    raw = json.dumps(body).encode()
    h = api.handler.__new__(api.handler)
    h.headers = {"Content-Length": str(len(raw))}
    h.rfile, h.wfile, out = io.BytesIO(raw), io.BytesIO(), {}
    h.send_response = lambda code: out.__setitem__("code", code)
    h.send_header = lambda *a: None
    h.end_headers = lambda: None
    h.do_POST()
    return out["code"], json.loads(h.wfile.getvalue())


class EarlyCover(unittest.TestCase):
    """The cover letter writer is off in features.js but can be switched on for one member."""
    LETTER = {"action": "cover", "data": {"name": "Sam", "paragraphs": ["a"], "recipient": ["Hiring Manager"]}}

    def setUp(self):
        self.saved = (np_features._cache, api.member_access, api.early_features)
        np_features._cache = {"resume": True, "cover": False}
        api.member_access = lambda mid: (True, "")

    def tearDown(self):
        np_features._cache, api.member_access, api.early_features = self.saved

    def test_off_for_a_member_without_it(self):
        api.early_features = lambda mid: []
        code, body = post({**self.LETTER, "token": token()})
        self.assertEqual((code, body.get("code")), (404, "feature_off"))

    def test_on_for_a_member_with_it_switched_on_early(self):
        seen = []
        api.early_features = lambda mid: seen.append(mid) or ["cover"]
        code, body = post({**self.LETTER, "token": token()})
        self.assertEqual(code, 200, body)
        self.assertTrue(body["docx"])
        self.assertEqual(seen, ["x"], "looked up for the signed-in member")

    def test_a_failed_lookup_counts_as_off(self):
        import np_usage
        saved = np_usage._rest
        try:
            def boom(*a, **k): raise OSError("down")
            np_usage._rest = boom
            self.assertEqual(np_usage.early_features("x"), [])
            np_usage._rest = lambda *a, **k: [{"early_features": ["cover", 3]}]
            self.assertEqual(np_usage.early_features("x"), ["cover"])
        finally:
            np_usage._rest = saved


if __name__ == "__main__":
    unittest.main()
