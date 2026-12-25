// POST { g: guide } sends that guide as a PDF to download. POST only, from the button on the page:
// search engines follow links, not buttons, so the author's name inside stays out of their reach.
import { GUIDES, guidePdf } from '../../lib/guide-pdf.js'

export default async function handler(req, res) {
  res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive')
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ error: 'Use the download button on the guide.' }) }
  const g = String(req.body?.g || '')
  if (!Object.hasOwn(GUIDES, g)) return res.status(404).json({ error: 'There’s no guide by that name.' })
  const pdf = await guidePdf(g)
  res.setHeader('Content-Type', 'application/pdf')
  res.setHeader('Content-Disposition', `attachment; filename="${g}.pdf"`)
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Content-Length', pdf.length)
  return res.status(200).end(pdf)
}
