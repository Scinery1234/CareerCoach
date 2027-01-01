import { supabase } from '../../lib/supabase.js'
import { rateLimit } from '../../lib/security.js'

// Funnel and drop-off tracking for the quiz (dowithlife.com/quiz). No personal details:
// a random per-tab session id, the step, and the traffic source.
const EVENTS = new Set([
  'view', 'start', 'answer', 'result', 'safety_shown', 'personalise_open',
  // The screen that asks for their email: how many saw it, and how many gave it.
  'email_view', 'email_done',
  'waitlist_click', 'buy_click', 'call_click', 'scholarship_open', 'personal_saved',
  // The free chat's own front page (/try), kept apart from the quiz funnel.
  'try_view', 'try_start', 'try_result', 'try_email_view', 'try_email_done',
  // The free half of the Compass (app/join-card.js): finished it, and went on to the card page.
  'compass_gate', 'compass_join',
  // The whole Compass on its own ($1, content/compass.js): offered, on to pay, and back having paid.
  'whole_view', 'whole_pay', 'whole_paid',
  // The program's ad page (dwl/program/start): seen (`where`: the ad), a path opened, and the way on to
  // joining or the quiz (`where`: which button).
  'program_view', 'program_path', 'program_join', 'program_quiz'
])
const QUADS = new Set(['recharge', 'explore', 'unstick', 'launch'])
const clip = (v, n) => (typeof v === 'string' ? v.slice(0, n) : null)
// Link checkers, ad reviewers and other robots load the quiz too (Meta checks every new ad's
// page). Their visits are left out so the funnel counts people.
export const BOT_UA = /(?<!cu)bot|crawl|spider|slurp|facebookexternalhit|facebookcatalog|meta-external|headlesschrome|lighthouse|preview|python-requests|curl\/|wget/i
export const isBot = req => BOT_UA.test(String(req.headers?.['user-agent'] || ''))

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') return res.status(200).end()
  if (req.method !== 'POST') return res.status(405).end()
  if (!rateLimit(req, res, { max: 300, windowMs: 60 * 60 * 1000, key: 'np-event' })) return

  let body = req.body
  if (typeof body === 'string') { try { body = JSON.parse(body) } catch { body = {} } }
  body = body || {}
  if (!EVENTS.has(body.event)) return res.status(400).json({ error: 'Unknown event' })

  if (isBot(req)) return res.status(204).end()

  const s = body.source || {}
  const { error } = await supabase.from('newpage_events').insert({
    session_id: clip(body.sessionId, 64),
    event: body.event,
    question: clip(body.question, 8),
    idx: Number.isInteger(body.index) ? body.index : null,
    quadrant: QUADS.has(body.quadrant) ? body.quadrant : null,
    place: clip(body.where, 20),
    utm_source: clip(s.utm_source, 100),
    utm_medium: clip(s.utm_medium, 100),
    utm_campaign: clip(s.utm_campaign, 100),
    utm_content: clip(s.utm_content, 100),
    ref: clip(s.ref, 200)
  })
  if (error) console.error('New Page event insert failed:', error.message)
  res.status(204).end()
}
