// The PDF of a guide, made from the live page so the two can't drift apart.
// The author's name and qualifications come from GUIDE_AUTHOR, kept only in Vercel's settings:
// this repo and the web pages are public, and the name must not be. Without it, the PDF is
// credited to Purposefields Inc alone.
import { readFileSync } from 'node:fs'
import PDFDocument from 'pdfkit'

const DWL = { name: 'Do With Life', home: 'https://dowithlife.com', dir: 'dwl', ink: '#141210', mut: '#574f47', accent: '#ff6a13', link: '#c2410c', line: '#ddd5cc', text: 'inter', head: 'archivo-latin-800-normal' }
const AICC = { name: 'AI Career Coach', home: 'https://www.aicareercoach.net', dir: '.', ink: '#15203B', mut: '#515a70', accent: '#D4F36B', link: '#1d4ed8', line: '#cfd6e4', text: 'figtree', head: 'familjen-grotesk-latin-700-normal' }
// Every guide with a PDF. `ask` is the question on the page left for writing.
export const GUIDES = {
  'what-should-i-do-with-my-life': { brand: DWL, path: '/what-should-i-do-with-my-life', ask: 'How would I love to spend most of my time in the future, and how do I make that possible?' },
  'what-are-my-values': { brand: DWL, path: '/guides/what-are-my-values', ask: 'What do I want my ordinary days to be about?' },
  'career-decision-not-sure': { brand: DWL, path: '/guides/career-decision-not-sure', ask: 'Which choice would I be glad to have tried, even if it didn’t work out?' },
  'should-i-change-careers': { brand: DWL, path: '/guides/should-i-change-careers', ask: 'What do I want more of in my working life, and how could I begin to find out?' },
  'burnout-or-wrong-job': { brand: DWL, path: '/guides/burnout-or-wrong-job', ask: 'What would need to change for me to be well, and is that possible here?' },
  'ai-vs-human-career-coach': { brand: AICC, path: '/ai-career-coaching/ai-vs-human-career-coach', ask: 'What kind of help do I need at the moment?' },
  'transferable-skills': { brand: AICC, path: '/ai-career-coaching/transferable-skills', ask: 'What kinds of problems am I good at solving, and who else has them?' }
}

// GUIDE_AUTHOR is "Name | what they do | qualification | qualification ...".
export function author(value = process.env.GUIDE_AUTHOR) {
  const [name, role, ...quals] = String(value || '').split('|').map(s => s.trim()).filter(Boolean)
  return name ? { name, role: role || '', quals } : null
}

const decode = s => s.replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, '’').replace(/&amp;/g, '&')
// "a <b>b</b> <a href>c</a>" as runs of text, each knowing if it's bold, italic, accented or a link.
export function runs(html, base) {
  const out = [], on = { b: 0, i: 0, em: 0 }; let href = null
  for (const [, tag, text] of html.matchAll(/<([^>]+)>|([^<]+)/g)) {
    if (text) { const t = decode(text.replace(/\s+/g, ' ')); if (t) out.push({ t, b: on.b > 0, i: on.i > 0, em: on.em > 0, href }); continue }
    const [, close, name] = tag.match(/^(\/?)(\w+)/) || []
    if (name === 'br') out.push({ t: '\n', b: false, i: false, em: false, href: null })
    else if (name === 'a') href = close ? null : new URL(decode(tag.match(/href="([^"]*)"/)?.[1] || ''), base).href
    else if (name === 'b' || name === 'i') on[name] += close ? -1 : 1
    else if (name === 'em' || name === 'span') on.em += close ? -1 : 1
  }
  if (out.length) { out[0].t = out[0].t.trimStart(); out.at(-1).t = out.at(-1).t.trimEnd() }
  return out.filter(r => r.t)
}

// The page's own words as a list of blocks, without the parts that only make sense on a website.
export function blocks(html, base) {
  const main = html.match(/<main[^>]*>([\s\S]*?)<\/main>/)[1]
    .replace(/<form[\s\S]*?<\/form>/g, '')
    .replace(/<section class="try-it"[\s\S]*?<\/section>/g, '')
    .replace(/<h2>(More|Related) guides<\/h2>\s*<ul[\s\S]*?<\/ul>/g, '')
    .replace(/<p class="(eyebrow|byline|small muted)">[\s\S]*?<\/p>/g, '')
  const out = []
  let small = false
  for (const m of main.matchAll(/<(h1|h2|h3|p|li|summary)\b([^>]*)>([\s\S]*?)<\/\1>|<div class="(help|actions|cta-row)">([\s\S]*?)<\/div>/g)) {
    const [, tag, attrs, inner, box, boxed] = m
    if (box === 'help') out.push({ kind: 'help', runs: runs(boxed, base) })
    else if (box) for (const [a] of boxed.matchAll(/<a [\s\S]*?<\/a>/g)) out.push({ kind: 'go', runs: runs(a, base) })
    else if (tag === 'summary') { small = true; out.push({ kind: 'h2', runs: runs(inner, base) }) }
    else {
      const kind = tag === 'p' && /answer-first|lead/.test(attrs) ? (out.some(b => b.kind === 'lead') ? 'ask' : 'lead') : tag === 'p' && /reframe/.test(attrs) ? 'ask' : tag === 'li' && small ? 'source' : tag
      out.push({ kind, runs: runs(inner, base) })
    }
  }
  return out
}

const file = f => readFileSync(new URL(`../${f}`, import.meta.url))
const FONTS = { 'archivo-latin-800-normal': () => file('lib/fonts/archivo-latin-800-normal.woff'), 'familjen-grotesk-latin-700-normal': () => file('lib/fonts/familjen-grotesk-latin-700-normal.woff'),
  inter: s => file(`lib/fonts/inter-latin-${s}.woff`), figtree: s => file(`lib/fonts/figtree-latin-${s}.woff`) }

export function guidePdf(slug, who = author()) {
  const { brand: c, path, ask } = GUIDES[slug], url = c.home + path
  const all = blocks(file(`${c.dir}${path}/index.html`).toString('utf8'), url)
  const title = all.find(b => b.kind === 'h1').runs, titleText = title.map(r => r.t).join('')
  const M = 68, W = 595.28 - M * 2, BOTTOM = 841.89 - 76
  const doc = new PDFDocument({ size: 'A4', margins: { top: 72, bottom: 76, left: M, right: M }, bufferPages: true, lang: 'en-AU', displayTitle: true, font: FONTS[c.text]('400-normal'),
    info: { Title: titleText, Author: who ? `${who.name}, Purposefields Inc` : 'Purposefields Inc', Creator: c.name, Producer: c.name } })
  doc.registerFont('text', FONTS[c.text]('400-normal')); doc.registerFont('italic', FONTS[c.text]('400-italic')); doc.registerFont('bold', FONTS[c.text]('600-normal')); doc.registerFont('head', FONTS[c.head]())
  const done = new Promise((ok, no) => { const parts = []; doc.on('data', d => parts.push(d)); doc.on('end', () => ok(Buffer.concat(parts))); doc.on('error', no) })

  // One paragraph of mixed runs.
  const write = (rs, { size = 11, gap = 4.5, after = 9, x = M, width = W, color = c.ink, font } = {}) => {
    doc.x = x
    rs.forEach((r, i) => doc.font(font || (r.b ? 'bold' : r.i ? 'italic' : 'text')).fontSize(size).fillColor(r.href ? c.link : r.em && c === DWL ? c.accent : color)
      .text(r.t, { width, lineGap: gap, continued: i < rs.length - 1, link: r.href || null, underline: !!r.href }))
    doc.y += after
  }
  const height = (rs, size, gap, width = W, font = 'text') => doc.font(font).fontSize(size).heightOfString(rs.map(r => r.t).join(''), { width, lineGap: gap })
  const room = h => { if (doc.y + h > BOTTOM) doc.addPage() }
  const bullet = (rs, size, gap, after) => { doc.circle(M + 4, doc.y + size * 0.62, 1.8).fill(c.ink); write(rs, { size, gap, after, x: M + 16, width: W - 16 }) }
  const plain = t => [{ t }]

  // Cover
  doc.roundedRect(M, 72, 34, 34, 9).fill(c === DWL ? c.accent : c.ink)
  if (c === DWL) { doc.circle(M + 17, 89, 9).lineWidth(2.6).stroke(c.ink); doc.path(`M${M + 20.5} 85.5l-2 5-5 2 2-5z`).fill(c.ink) }
  else { doc.roundedRect(M + 8, 86, 18, 6, 2).fill(c.accent); doc.rect(M + 8, 97, 12, 2).fill('#ffffff') }
  doc.font('head').fontSize(15).fillColor(c.ink).text(c.name, M + 46, 81)
  doc.y = 250
  if (c === AICC) { doc.rect(M, 236, 64, 6).fill(c.accent); doc.y = 262 }
  write(title, { size: 40, gap: 0, after: 22, font: 'head' })
  write(all.find(b => b.kind === 'lead').runs, { size: 14, gap: 6, color: c.mut })
  doc.y = 700
  if (who) { write(plain(who.name), { size: 14, after: 2, font: 'bold' }); if (who.role) write(plain(who.role), { size: 10.5, gap: 2, after: 2, color: c.mut }) }
  write(plain('Purposefields Inc'), { size: 10.5, after: 0, color: c.mut })

  // The guide
  doc.addPage()
  const sources = all.filter(b => b.kind === 'source')
  const body = all.filter((b, i) => !['h1', 'lead', 'source'].includes(b.kind) && all[i + 1]?.kind !== 'source')
  // A heading stays with the paragraph after it, and a paragraph isn't split to leave a line or two behind.
  const need = b => !b ? 0 : b.kind === 'ask' ? 130 : Math.min(height(b.runs, 11, 4.5), 150)
  for (const [i, b] of body.entries()) {
    const next = body[i + 1]
    if (b.kind === 'h2') { if (doc.y > 100) doc.y += 14; room(40 + (next?.kind === 'h3' ? 30 + need(body[i + 2]) : need(next) + (body[i + 2]?.kind === 'go' ? 50 : 0))); write(b.runs, { size: 20, gap: 1, after: 8, font: 'head' }) }
    else if (b.kind === 'h3') { doc.y += 4; room(24 + need(next)); write(b.runs, { size: 13, gap: 2, after: 3, font: 'bold' }) }
    else if (b.kind === 'ask') {
      const h = height(b.runs, 17, 4, W - 20, 'head'); room(h + 70); const y = doc.y + 4; doc.y = y
      write(b.runs, { size: 17, gap: 4, after: 16, x: M + 20, width: W - 20, font: 'head' }); doc.rect(M, y, 4, h).fill(c.accent); doc.x = M
    } else if (b.kind === 'help') {
      const [head, , ...rest] = b.runs, h = height(rest, 11, 4, W - 36) + 50; room(h + 10); const y = doc.y + 6
      doc.roundedRect(M, y, W, h, 12).lineWidth(1).stroke(c.line); doc.y = y + 16
      write([head], { size: 11, gap: 4, x: M + 18, width: W - 36, after: 2 }); write(rest, { size: 11, gap: 4, x: M + 18, width: W - 36, after: 0 }); doc.y = y + h + 14
    } else if (b.kind === 'li') {
      room(height(b.runs, 11, 4.5, W - 16)); bullet(b.runs, 11, 4.5, 7)
    } else if (b.kind === 'go') write(b.runs, { after: 4 })
    else { room(need(b) + (next?.kind === 'go' ? 50 : 0)); write(b.runs) }
  }

  // Room to write
  doc.addPage()
  write(plain('Room to think'), { size: 20, after: 10, font: 'head' })
  write(plain('You don’t have to answer this in one sitting. Write whatever comes, and come back to it when you like.'), { color: c.mut, after: 16 })
  write(plain(ask), { size: 17, gap: 4, after: 20, font: 'head' })
  for (let y = doc.y + 24; y < BOTTOM - 6; y += 30) doc.moveTo(M, y).lineTo(M + W, y).lineWidth(0.7).stroke(c.line)

  // Who it's from, and the sources
  doc.addPage()
  if (who) {
    write(plain('About the author'), { size: 20, after: 10, font: 'head' })
    write(plain(who.name), { size: 13, after: 2, font: 'bold' })
    if (who.role) write(plain(who.role), { after: 8, color: c.mut })
    for (const q of who.quals) bullet(plain(q), 11, 4.5, 4)
    doc.y += 24
  }
  write(plain('About Purposefields'), { size: 20, after: 10, font: 'head' })
  write([{ t: 'Purposefields Inc is a research and practice institute dedicated to strengths-based approaches to wellbeing and career development. It makes ' }, { t: c.name, href: c.home + '/' }, { t: '.' }])
  write([{ t: 'You can read this guide online, with any updates, at ' }, { t: url.replace(/^https:\/\/(www\.)?/, ''), href: url }, { t: '.' }], { after: 24 })
  write(plain('Sources'), { size: 20, after: 10, font: 'head' })
  for (const b of sources) bullet(b.runs, 9.5, 3, 5)
  doc.y += 18
  write([{ t: 'This guide is general information. It isn’t therapy, or medical, legal or financial advice. If you’re in crisis in Australia, call Lifeline on ' }, { t: '13 11 14', href: 'tel:131114' }, { t: ', any time, or 000 in an emergency. Elsewhere, find a helpline at ' }, { t: 'findahelpline.com', href: 'https://findahelpline.com' }, { t: '.' }], { size: 10, gap: 4, color: c.mut })
  write(plain(`© ${new Date().getFullYear()} Purposefields Inc. Please share this guide whole and unchanged.`), { size: 10, color: c.mut })

  // Page numbers, on every page but the cover
  const { count } = doc.bufferedPageRange()
  for (let i = 1; i < count; i++) {
    doc.switchToPage(i); doc.page.margins.bottom = 0
    doc.font('text').fontSize(9).fillColor(c.mut).text(titleText, M, 798, { width: W - 40, lineBreak: false }).text(String(i + 1), M, 798, { width: W, align: 'right', lineBreak: false })
  }
  doc.end()
  return done
}
