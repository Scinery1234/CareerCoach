// The daily Ads and Usage summary for Do With Life and AI Career Coach.
//   GET  (report key or admin token)  → the report as JSON; ?format=text for plain text.
//   POST (admin token)                → a new report key, for the scheduled Claude task.
import { requireAdmin, verifyToken } from '../../lib/auth.js'
import { loadInsightRows } from '../../lib/admin-insights-data.js'
import { metaAdsYesterday } from '../../lib/meta-ads.js'
import { buildReport } from '../../lib/daily-report.js'
import { signReportKey, verifyReportKey } from '../../lib/report-key.js'

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store')
  if (req.method === 'OPTIONS') return res.status(200).end()
  if (req.method === 'POST') {
    if (!requireAdmin(req, res)) return
    return res.json({ key: signReportKey() })
  }
  if (req.method !== 'GET') return res.status(405).end()
  const auth = req.headers.authorization
  if (!verifyReportKey(auth) && !(auth?.startsWith('Bearer ') && verifyToken(auth.slice(7))?.role === 'admin')) {
    return res.status(401).json({ error: 'Unauthorized' })
  }
  try {
    const now = Date.now()
    const [{ rows, warnings }, ads] = await Promise.all([loadInsightRows(new Date(now - 14 * 864e5).toISOString()), metaAdsYesterday()])
    // Your own accounts aren't customers: ADMIN_EMAIL, plus any in REPORT_EXCLUDE_EMAILS (comma separated).
    const excludeEmails = [process.env.ADMIN_EMAIL, ...String(process.env.REPORT_EXCLUDE_EMAILS || '').split(',')].filter(Boolean)
    const report = buildReport({ now, rows, ads, warnings, excludeEmails })
    if (req.query?.format === 'text') return res.setHeader('Content-Type', 'text/plain; charset=utf-8').status(200).send(report.text)
    res.json(report)
  } catch (err) {
    console.error('Daily report failed:', err)
    res.status(500).json({ error: 'Couldn’t build the report. Try again in a minute.' })
  }
}
