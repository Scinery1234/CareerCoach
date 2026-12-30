import { supabase } from '../../lib/supabase.js'
import { rateLimit, isBot } from '../../lib/security.js'
import { PRICE, TRIAL_DAYS, cleanHours, joinTotalCents, normaliseCode } from '../../lib/newpage-pricing.js'
import { stripe, toolsSessionParams, joinSessionParams } from '../../lib/newpage-stripe.js'
import { originOf } from '../../lib/site-url.js'
import { brandOfReq } from '../../lib/newpage-emails.js'
import { applyCheckout, stopMembership } from '../../lib/newpage-payments.js'
import { grantMember } from '../../lib/newpage-grant.js'
import { signSession, readToken } from '../../lib/newpage-auth.js'
import { keepDemoAlive } from '../../lib/newpage-demo.js'
import { hasMembership, onProgram } from '../../lib/newpage-members.js'
import { nextStart } from '../../content/start-dates.js'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const clip = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '')

// Public. Joining: the $25-a-month membership, or (plan: 'program') the $500 four-week Do With Life
// program, which starts on the next start date. Both are paid by card on Stripe; the program can
// also be joined with a scholarship code.
//   POST { action: 'quote', plan?, hours?, code? }              -> the price
//   POST { action: 'start', plan?, name, email, hours?, code? } -> { url } to pay, or { joined: true } with a code
//   POST { action: 'claim', sid }                               -> back from Stripe: sign a new member in
// Prices and dates are decided here. Nothing the browser sends changes them.
export default async function handler(req, res) {
  if (req.method === 'OPTIONS') return res.status(200).end()
  if (req.method !== 'POST') return res.status(405).end()
  const b = req.body || {}
  // Asking the price (every visit to the home page does) and coming back from Stripe have their own limits,
  // so people who share a connection don't stop each other from paying.
  const [max, key] = b.action === 'quote' && !b.code ? [600, 'np-price'] : b.action === 'claim' ? [120, 'np-claim-join'] : [30, 'np-checkout']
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
      const program = session.metadata?.kind === 'newpage_program'
      if (!(program || session.metadata?.kind === 'newpage_tools') || !started) return res.status(402).json({ error: 'We haven’t seen that payment come through yet. Give it a minute and refresh this page.', code: 'not_paid' })
      await applyCheckout(session)
      const email = (session.metadata.email || session.customer_email || '').toLowerCase()
      const { data: member } = await supabase.from('newpage_members').select('id, status, last_login_at, created_at, stripe_subscription_id, plan_started_at').eq('email', email).maybeSingle()
      const subId = typeof session.subscription === 'string' ? session.subscription : session.subscription?.id
      // They had a membership already, so this second one was stopped (lib/newpage-payments.js).
      if (!program && member?.stripe_subscription_id && member.stripe_subscription_id !== subId) return res.json({ ok: true, email, plan: 'tools', already: true })
      // A demo visitor who kept their demo: the same member carried on, so sign them straight back in.
      const kept = !!member && !!session.metadata?.demo_member && member.id === session.metadata.demo_member
      // Only an account this payment made, and only soon after: the address Stripe sends them back to isn't a password.
      const opened = Number(session.created) * 1000
      const fresh = member && member.status === 'active' && Date.now() - opened < 3 * 60 * 60 * 1000 && (kept || (!member.last_login_at && new Date(member.created_at).getTime() >= opened))
      if (fresh) await supabase.from('newpage_members').update({ last_login_at: new Date().toISOString() }).eq('id', member.id)
      return res.json({ ok: true, email, ...(program ? { plan: 'program', startsAt: member?.plan_started_at || null, amount: (session.amount_total || 0) / 100 } : { plan: 'tools', trial: session.payment_status === 'no_payment_required' }), ...(fresh ? { session: signSession(member.id) } : {}) })
    } catch (err) {
      console.error('Claim failed:', err)
      return res.status(502).json({ error: 'We couldn’t check your payment just now. Your welcome email will arrive shortly with a link.' })
    }
  }

  if (b.plan === 'program') return program(req, res, b)

  // The monthly membership. Sessions with a human coach are bought inside the app.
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
    const { data: has } = await supabase.from('newpage_members').select('source, status, access_until, stripe_subscription_id, plan_started_at').eq('email', email).maybeSingle()
    if (onProgram(has)) return res.status(409).json({ error: 'That email is in the four-week program, which already includes everything in the membership, so there’s nothing more to pay.', code: 'email_taken' })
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

// A preview of the site shares the live accounts and card payments, but the live site is what gives
// access, so nobody can pay or join from one (unless it has Stripe's test key).
const isPreview = req => (process.env.VERCEL_ENV ? process.env.VERCEL_ENV === 'preview' : /\.vercel\.app$/i.test(String(req.headers?.host || ''))) && !/^(sk|rk)_test_/.test(process.env.STRIPE_SECRET_KEY || '')

// Nobody should be able to pay if we couldn't then give them access. This asks the database for
// everything a paid join writes to, before anyone is sent to Stripe.
async function canGiveAccess() {
  const checks = await Promise.all([
    supabase.from('newpage_members').select('id, plan_started_at, access_until, sessions_included, brand').limit(1),
    supabase.from('newpage_payments').select('id, stripe_session_id').limit(1)
  ])
  const bad = checks.find(r => r.error)
  if (bad) console.error('Program checkout stopped, the database isn’t ready:', bad.error.message || bad.error)
  return !bad
}

// The four-week program: a quote, a Stripe page, or straight in with a scholarship code.
async function program(req, res, b) {
  const hours = cleanHours(b.hours)
  if (hours === null) return res.status(400).json({ error: `Extra hours must be between 0 and ${PRICE.maxHours}.` })
  let code = null
  if (b.code) {
    code = normaliseCode(b.code)
    if (!code) return res.status(400).json({ error: 'That code doesn’t look right. It should be like NP-1A2B-3C4D-5E6F.', code: 'bad_code' })
    const { data: row } = await supabase.from('newpage_codes').select('code, used_at').eq('code', code).maybeSingle()
    if (!row) return res.status(400).json({ error: 'We don’t recognise that code.', code: 'bad_code' })
    if (row.used_at) return res.status(400).json({ error: 'That code has already been used.', code: 'used_code' })
    if (hours > 0) return res.status(400).json({ error: 'Scholarships cover the four weeks and your session with a human coach. Extra hours can’t be added to a scholarship.', code: 'hours_with_code' })
  }
  const startsAt = nextStart()
  if (b.action === 'quote') return res.json({ plan: 'program', totalCents: code ? 0 : joinTotalCents(hours), scholarship: !!code, startsAt: new Date(startsAt).toISOString() })
  if (b.action !== 'start') return res.status(400).json({ error: 'Unknown action' })

  const email = clip(b.email, 200).toLowerCase(), name = clip(b.name, 80)
  if (!EMAIL_RE.test(email)) return res.status(400).json({ error: 'Add the email you want to use for Do With Life.' })
  if (!name) return res.status(400).json({ error: 'Add your name.' })
  if (isPreview(req)) return res.status(403).json({ error: 'This is a preview, so nobody can join from here and nothing is charged. Joining opens when the page is on dowithlife.com.', code: 'preview' })

  const { data: has } = await supabase.from('newpage_members').select('id, source, status, access_until, plan_started_at').eq('email', email).maybeSingle()
  if (onProgram(has)) return res.status(409).json({ error: 'That email already has a place in the program. To add another month or more time with a human coach, sign in.', code: 'email_taken' })

  if (code) {
    // Claim the code first, in one step, so two people can't use the same one.
    const { data: claimed } = await supabase.from('newpage_codes').update({ used_at: new Date().toISOString(), used_by_email: email }).eq('code', code).is('used_at', null).select('code')
    if (!claimed?.length) return res.status(400).json({ error: 'That code has already been used.', code: 'used_code' })
    let r
    try {
      await stopMembership(email)
      r = await grantMember({ email, name, source: 'scholarship', access: '4w', sessionsIncluded: 1, welcome: true, brand: 'dwl', startsAt })
    } catch (err) { r = { error: err.message } }
    if (r.error) {
      console.error('Scholarship join failed:', r.error)
      await supabase.from('newpage_codes').update({ used_at: null, used_by_email: null }).eq('code', code)
      return res.status(500).json({ error: 'Something went wrong. Your code hasn’t been used. Please try again.' })
    }
    // Only a brand-new account is signed in here: knowing someone's email is not a way into theirs.
    let session = null
    if (r.created) {
      const { data: m } = await supabase.from('newpage_members').select('id').eq('email', email).maybeSingle()
      if (m) { session = signSession(m.id); await supabase.from('newpage_members').update({ last_login_at: new Date().toISOString() }).eq('id', m.id) }
    }
    return res.json({ joined: true, startsAt: r.startsAt, ...(session ? { session } : {}) })
  }

  if (!(await canGiveAccess())) return res.status(503).json({ error: 'Joining isn’t working right now, so we haven’t taken any payment. Please try again a little later.', code: 'not_ready' })
  try {
    const session = await stripe().checkout.sessions.create(joinSessionParams({ email, name, hours, startsAt, origin: brandOfReq(req) === 'dwl' ? originOf(req) : null }))
    return res.json({ url: session.url })
  } catch (err) {
    console.error('Program checkout failed:', err)
    return res.status(502).json({ error: 'We couldn’t start the payment. Please try again in a minute.' })
  }
}
