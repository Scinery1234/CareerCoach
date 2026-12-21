// The admin Overview: GET ?brand=all|dwl|aicc&days=7|30|90. Admin only.
// Reads the current and previous period from the database and the membership
// subscriptions from Stripe, then lib/admin-insights.js does the counting.
import { supabase } from '../../lib/supabase.js'
import { requireAdmin } from '../../lib/auth.js'
import { stripe } from '../../lib/newpage-stripe.js'
import { summarise } from '../../lib/admin-insights.js'

const DAYS = new Set([7, 30, 90])
const all = async q => { const { data, error } = await q; if (error) throw new Error(error.message); return data || [] }

async function subscriptions() {
  if (!process.env.STRIPE_SECRET_KEY) return { list: [], error: 'Stripe isn’t connected, so paying members and monthly revenue are missing.' }
  try {
    const list = []
    let starting_after
    for (let page = 0; page < 10; page++) {
      const r = await stripe().subscriptions.list({ status: 'all', limit: 100, ...(starting_after ? { starting_after } : {}) })
      list.push(...r.data)
      if (!r.has_more) break
      starting_after = r.data.at(-1).id
    }
    // Only this product's memberships (set at checkout), not anything else on the Stripe account.
    return { list: list.filter(s => s.metadata?.kind === 'newpage_tools') }
  } catch (err) {
    console.error('Insights: Stripe failed:', err.message)
    return { list: [], error: 'Couldn’t reach Stripe just now, so paying members and monthly revenue are missing.' }
  }
}

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') return res.status(200).end()
  if (!requireAdmin(req, res)) return
  if (req.method !== 'GET') return res.status(405).end()
  const days = DAYS.has(Number(req.query?.days)) ? Number(req.query.days) : 30
  const brand = ['dwl', 'aicc'].includes(req.query?.brand) ? req.query.brand : 'all'
  const now = Date.now()
  const since = new Date(now - 2 * days * 864e5).toISOString()

  try {
    const [events, leads, members, payments, bookings, messages, scholarships, subs] = await Promise.all([
      all(supabase.from('newpage_events').select('session_id, event, idx, utm_source, utm_campaign, ref, created_at').gte('created_at', since).limit(50000)),
      all(supabase.from('newpage_leads').select('id, quadrant, source, superseded, converted_at, created_at').or(`created_at.gte.${since},converted_at.gte.${since}`).limit(20000)),
      all(supabase.from('newpage_members').select('id, email, name, status, source, brand, created_at, last_login_at, access_until, stripe_customer_id, stripe_subscription_id').limit(20000)),
      all(supabase.from('newpage_payments').select('kind, email, member_id, amount_cents, created_at').gte('created_at', since).limit(20000)),
      all(supabase.from('bookings').select('date, start_time, status, amount_cents, notes, newpage_member_id, created_at').or(`created_at.gte.${since},date.gte.${since.slice(0, 10)}`).limit(5000)),
      all(supabase.from('newpage_messages').select('member_id, role, created_at').gte('created_at', since).limit(100000)),
      all(supabase.from('newpage_scholarships').select('status').limit(5000)),
      subscriptions()
    ])
    const out = summarise({ now, days, brand, events, leads, members, payments, bookings, messages, scholarships, subscriptions: subs.list })
    res.json({ ...out, warnings: subs.error ? [subs.error] : [] })
  } catch (err) {
    console.error('Insights failed:', err)
    res.status(500).json({ error: 'Couldn’t load the overview. Try again in a minute.' })
  }
}
