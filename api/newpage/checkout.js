import { supabase } from '../../lib/supabase.js'
import { rateLimit, isBot } from '../../lib/security.js'
import { PRICE, TRIAL_DAYS } from '../../lib/newpage-pricing.js'
import { stripe, toolsSessionParams } from '../../lib/newpage-stripe.js'
import { originOf } from '../../lib/site-url.js'
import { brandOfReq } from '../../lib/newpage-emails.js'
import { applyCheckout } from '../../lib/newpage-payments.js'
import { signSession, readToken } from '../../lib/newpage-auth.js'
import { keepDemoAlive } from '../../lib/newpage-demo.js'
import { hasMembership } from '../../lib/newpage-members.js'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const clip = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '')

// Public. Joining AI Career Coach: the $25-a-month membership, paid by card on Stripe.
//   POST { action: 'quote' }                -> the price
//   POST { action: 'start', name, email }   -> { url } to pay
// Prices are decided here. Nothing the browser sends changes them.
export default async function handler(req, res) {
  if (req.method === 'OPTIONS') return res.status(200).end()
  if (req.method !== 'POST') return res.status(405).end()
  const b = req.body || {}
  // Asking the price (every visit to the home page does) and coming back from Stripe have their own limits,
  // so people who share a connection don't stop each other from paying.
  const [max, key] = b.action === 'quote' ? [600, 'np-price'] : b.action === 'claim' ? [120, 'np-claim-join'] : [30, 'np-checkout']
  if (!rateLimit(req, res, { max, windowMs: 60 * 60 * 1000, key })) return
  if (isBot(b)) return res.json({ ok: true })

  // After paying, Stripe sends the buyer back with their session id. We check with Stripe that it
  // was paid, make sure access has been given (the webhook may not have arrived yet), and sign
  // brand-new members straight in. People who already have an account must use the emailed link.
  if (b.action === 'claim') {
    const sid = typeof b.sid === 'string' ? b.sid : ''
    if (!/^cs_(test_|live_)?[A-Za-z0-9]{10,200}$/.test(sid)) return res.status(400).json({ error: 'That payment link doesn’t look right.' })
    try {
      const session = await stripe().checkout.sessions.retrieve(sid)
      const started = session.payment_status === 'paid' || (session.payment_status === 'no_payment_required' && Number(session.metadata?.trial) > 0)
      if (session.metadata?.kind !== 'newpage_tools' || !started) return res.status(402).json({ error: 'We haven’t seen that payment come through yet. Give it a minute and refresh this page.', code: 'not_paid' })
      await applyCheckout(session)
      const email = (session.metadata.email || session.customer_email || '').toLowerCase()
      const { data: member } = await supabase.from('newpage_members').select('id, status, last_login_at, created_at, stripe_subscription_id').eq('email', email).maybeSingle()
      const subId = typeof session.subscription === 'string' ? session.subscription : session.subscription?.id
      // They had a membership already, so this second one was stopped (lib/newpage-payments.js).
      if (member?.stripe_subscription_id && member.stripe_subscription_id !== subId) return res.json({ ok: true, email, plan: 'tools', already: true })
      // A demo visitor who kept their demo: the same member carried on, so sign them straight back in.
      const kept = !!member && !!session.metadata?.demo_member && member.id === session.metadata.demo_member
      // Only an account this payment made, and only soon after: the address Stripe sends them back to isn't a password.
      const opened = Number(session.created) * 1000
      const fresh = member && member.status === 'active' && Date.now() - opened < 3 * 60 * 60 * 1000 && (kept || (!member.last_login_at && new Date(member.created_at).getTime() >= opened))
      if (fresh) await supabase.from('newpage_members').update({ last_login_at: new Date().toISOString() }).eq('id', member.id)
      return res.json({ ok: true, email, plan: 'tools', trial: session.payment_status === 'no_payment_required', ...(fresh ? { session: signSession(member.id) } : {}) })
    } catch (err) {
      console.error('Claim failed:', err)
      return res.status(502).json({ error: 'We couldn’t check your payment just now. Your welcome email will arrive shortly with a link.' })
    }
  }

  // One plan: the monthly membership. Sessions with a human coach are bought inside the app.
  if (b.action === 'quote') return res.json({ plan: 'tools', totalCents: PRICE.toolsCents, monthly: true, trialDays: TRIAL_DAYS() })
  if (b.action !== 'start') return res.status(400).json({ error: 'Unknown action' })

  let email = clip(b.email, 200).toLowerCase()
  const name = clip(b.name, 80)
  // A free visitor who gave their email for the kit can leave it out here (`demo` says who they are).
  if (!EMAIL_RE.test(email) && (email || !b.demo)) return res.status(400).json({ error: 'Add the email you want to use for AI Career Coach.' })
  if (!name) return res.status(400).json({ error: 'Add your name.' })
  // Keeping a demo: the visitor's own session says which member, and the email must not already be an account.
  let demoMember = ''
  if (typeof b.demo === 'string' && b.demo) {
    const claims = readToken(b.demo, 'session')
    const live = claims?.sub ? await keepDemoAlive(claims.sub) : null
    if (!live) return res.status(400).json({ error: 'That demo has ended, so there’s nothing left to keep. You can still join and start fresh.', code: 'demo_over' })
    email ||= (live.demo_email || '').toLowerCase()
    if (!EMAIL_RE.test(email)) return res.status(400).json({ error: 'Add the email you want to use for AI Career Coach.', code: 'need_email' })
    const { data: taken } = await supabase.from('newpage_members').select('id, source').eq('email', email).maybeSingle()
    if (taken && taken.source !== 'demo') return res.status(409).json({ error: 'That email already has an AI Career Coach account. Sign in with it at /app, or use a different email to keep this demo.', code: 'email_taken' })
    demoMember = live.id
  } else {
    const { data: has } = await supabase.from('newpage_members').select('source, status, access_until, stripe_subscription_id').eq('email', email).maybeSingle()
    if (hasMembership(has)) return res.status(409).json({ error: 'That email already has a membership, so there’s nothing more to pay.', code: 'email_taken' })
  }
  try {
    const session = await stripe().checkout.sessions.create(toolsSessionParams({ email, name, demoMember, to: b.to, brand: brandOfReq(req), origin: originOf(req) }))
    return res.json({ url: session.url })
  } catch (err) {
    console.error('Checkout failed:', err)
    return res.status(502).json({ error: 'We couldn’t start the payment. Please try again in a minute.' })
  }
}
