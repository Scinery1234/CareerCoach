// The admin Overview: GET ?brand=all|dwl|aicc&days=7|30|90. Admin only.
// Reads the current and previous period from the database and the membership
// subscriptions from Stripe, then lib/admin-insights.js does the counting.
import { requireAdmin } from '../../lib/auth.js'
import { summarise } from '../../lib/admin-insights.js'
import { loadInsightRows } from '../../lib/admin-insights-data.js'

const DAYS = new Set([7, 30, 90])

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') return res.status(200).end()
  if (!requireAdmin(req, res)) return
  if (req.method !== 'GET') return res.status(405).end()
  const days = DAYS.has(Number(req.query?.days)) ? Number(req.query.days) : 30
  const brand = ['dwl', 'aicc'].includes(req.query?.brand) ? req.query.brand : 'all'
  const now = Date.now()
  const since = new Date(now - 2 * days * 864e5).toISOString()

  try {
    const { rows, warnings } = await loadInsightRows(since)
    const out = summarise({ now, days, brand, ...rows })
    res.json({ ...out, warnings })
  } catch (err) {
    console.error('Insights failed:', err)
    res.status(500).json({ error: 'Couldn’t load the overview. Try again in a minute.' })
  }
}
