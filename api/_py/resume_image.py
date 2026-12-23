"""Draws a finished resume (.docx bytes) as page pictures.

A free visitor sees these before paying for the Word file. They are drawn from
the real document, so the picture and the download always match. It only knows
what resume_agent/script.py puts in a resume: paragraphs of runs, bullets,
centred lines, spacing and the rule under a heading. Carlito has the same
letter widths as Calibri, so lines break where Word breaks them.
"""
import base64
import io
import os
from functools import lru_cache

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml.ns import qn
from PIL import Image, ImageDraw, ImageFont

SCALE = 2  # pixels per point: about 1190 x 1684 for an A4 page
LINE = 1.22  # Calibri's single line spacing
MAX_PAGES = 5
FONTS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "fonts")


@lru_cache(maxsize=32)
def _font(bold, italic, size):
    name = "Carlito-Bold.ttf" if bold else "Carlito-Italic.ttf" if italic else "Carlito-Regular.ttf"
    return ImageFont.truetype(os.path.join(FONTS, name), round(size * SCALE))


def _pt(length, default=0.0):
    return length.pt if length is not None else default


def _lines(words, width, first):
    """Word wrap over runs in different fonts. words: (text, font); the first line may be narrower."""
    lines, line, used, room = [], [], 0.0, first
    for text, font in words:
        w = font.getlength(text)
        if line and used + font.getlength(text.rstrip()) > room:
            lines.append(line)
            line, used, room = [], 0.0, width
            text = text.lstrip()
            w = font.getlength(text)
        # One word longer than the line (a web address): break it by letters.
        while text and w > room and not line:
            n = max(1, next((i for i in range(len(text), 0, -1) if font.getlength(text[:i]) <= room), 1))
            if n >= len(text):
                break
            lines.append([(text[:n], font)])
            text, room = text[n:], width
            w = font.getlength(text)
        if text:
            line.append((text, font))
            used += w
    if line:
        lines.append(line)
    return lines or [[]]


def _words(paragraph):
    """Each word with the space after it, so the pieces of a line join up exactly."""
    out = []
    for run in paragraph.runs:
        font = _font(bool(run.bold), bool(run.italic), _pt(run.font.size, 11))
        piece = ""
        for ch in run.text.replace("\t", " ").replace("\n", " "):
            piece += ch
            if ch == " ":
                out.append((piece, font))
                piece = ""
        if piece:
            out.append((piece, font))
    return out


def _measure(doc, p, width):
    pf, style = p.paragraph_format, p.style.paragraph_format
    bullet = p.style.name == "List Bullet"
    left = _pt(style.left_indent) * SCALE if bullet else 0
    size = max([_pt(r.font.size, 11) for r in p.runs] or [11])
    ppr = p._p.pPr
    return {
        "bullet": bullet, "left": left, "hang": _pt(style.first_line_indent) * SCALE if bullet else 0,
        "lines": _lines(_words(p), width - left - SCALE, width - left - SCALE), "height": size * LINE * SCALE, "size": size,
        "before": _pt(pf.space_before) * SCALE, "after": _pt(pf.space_after) * SCALE,
        "centre": p.alignment == WD_ALIGN_PARAGRAPH.CENTER, "next": bool(pf.keep_with_next),
        "rule": ppr is not None and ppr.find(qn("w:pBdr")) is not None,
    }


def page_images(docx):
    """The pages as PNG bytes."""
    doc = Document(io.BytesIO(docx))
    s = doc.sections[0]
    w, h = round(s.page_width.pt * SCALE), round(s.page_height.pt * SCALE)
    x0, top, bottom = s.left_margin.pt * SCALE, s.top_margin.pt * SCALE, h - s.bottom_margin.pt * SCALE
    width = w - x0 - s.right_margin.pt * SCALE
    blocks = [_measure(doc, p, width) for p in doc.paragraphs]
    pages, draw, y = [], None, bottom + 1

    def new_page():
        nonlocal draw, y
        img = Image.new("L", (w, h), 255)
        pages.append(img)
        draw, y = ImageDraw.Draw(img), top

    for i, b in enumerate(blocks):
        # A heading, or a role's title and dates, never sits alone at the foot of a page.
        need, j = b["before"] + b["height"] * len(b["lines"]) if b["next"] else b["before"] + b["height"] * min(2, len(b["lines"])), i
        while blocks[j]["next"] and j + 1 < len(blocks):
            j += 1
            need += blocks[j]["before"] + blocks[j]["height"] * (len(blocks[j]["lines"]) if blocks[j]["next"] else min(2, len(blocks[j]["lines"])))
        if draw is None or (y + need > bottom and y > top):
            if len(pages) == MAX_PAGES:
                break
            new_page()
        else:
            y += b["before"]
        for n, line in enumerate(b["lines"]):
            if y + b["height"] > bottom + 1:
                if len(pages) == MAX_PAGES:
                    break
                new_page()
            base = y + b["height"] * 0.78  # where the letters stand
            x = x0 + b["left"]
            if b["centre"]:
                x = x0 + (width - sum(f.getlength(t) for t, f in line)) / 2
            if b["bullet"] and n == 0:
                r = 1.9 * SCALE
                cx, cy = x0 + b["left"] + b["hang"] + r, base - b["size"] * 0.27 * SCALE
                draw.ellipse((cx - r, cy - r, cx + r, cy + r), fill=0)
            for text, font in line:
                draw.text((x, base), text, font=font, fill=0, anchor="ls")
                x += font.getlength(text)
            y += b["height"]
        if b["rule"]:
            draw.line((x0, y + SCALE, x0 + width, y + SCALE), fill=0, width=max(1, round(0.75 * SCALE)))
            y += SCALE
        y += b["after"]
    # A last page with a few lines on it isn't drawn as a mostly empty sheet.
    if len(pages) > 1:
        pages[-1] = pages[-1].crop((0, 0, w, min(h, round(y + s.bottom_margin.pt * SCALE))))
    out = []
    for img in pages:
        buf = io.BytesIO()
        img.quantize(16).save(buf, "PNG", optimize=True)
        out.append(buf.getvalue())
    return out


def data_urls(docx):
    return ["data:image/png;base64," + base64.b64encode(p).decode() for p in page_images(docx)]
