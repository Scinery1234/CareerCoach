import Stripe from 'stripe'
import { PRICE, hoursTotalCents, TRIAL_DAYS, CREDITS_PACK, AUD_ONLY } from './newpage-pricing.js'
import { siteUrl } from './site-url.js'
import { nextStart, startDate } from '../content/start-dates.js'
import { WHOLE } from '../content/compass.js'

let client = null
export const stripe = () => (client ||= new Stripe(process.env.STRIPE_SECRET_KEY))
export const setStripe = c => { client = c } // for tests

// Where Stripe sends people back: the site they paid on.
const base = siteUrl
const line = (name, cents, quantity = 1) => ({ quantity, price_data: { currency: 'aud', unit_amount: cents, product_data: { name } } })

// What Stripe Checkout is asked to charge. Built here from the fixed prices only.
// The four-week program is a Do With Life program, whichever site it was bought from. The start
// date goes with it, so a buyer gets the date they were shown when they paid.
// Its kind is its own: the older New Page site sells 'newpage_join', and the two must never answer
// each other's payments if they share a Stripe account.
export function joinSessionParams({ email, name, hours, startsAt = nextStart(), origin = null }) {
  const site = origin || base('dwl')
  const meta = { kind: 'newpage_program', brand: 'dwl', email, name: name || '', hours: String(hours), starts: new Date(startsAt).toISOString() }
  return {
    mode: 'payment', adaptive_pricing: AUD_ONLY, customer_email: email,
    line_items: [line(`Do With Life four-week program, starting ${startDate(startsAt)}`, PRICE.programCents), ...(hours ? [line('Extra 60-minute session with a human coach', PRICE.hourCents, hours)] : [])],
    metadata: meta, payment_intent_data: { metadata: meta, description: 'Do With Life four-week program' },
    success_url: `${site}/join?plan=program&done=1&sid={CHECKOUT_SESSION_ID}`, cancel_url: `${site}/join?plan=program&cancelled=1`
  }
}

export function renewSessionParams({ member }) {
  const brand = member.brand === 'dwl' ? 'dwl' : 'aicc', name = brand === 'dwl' ? 'Do With Life' : 'AI Career Coach'
  const meta = { kind: 'newpage_renew', memberId: member.id }
  return {
    mode: 'payment', adaptive_pricing: AUD_ONLY, customer_email: member.email,
    line_items: [line(`${name}: one more month, with a 1:1 session`, PRICE.renewCents)],
    metadata: meta, payment_intent_data: { metadata: meta, description: `${name} renewal` },
    success_url: `${base(brand)}/app?paid=renew`, cancel_url: `${base(brand)}/app`
  }
}

export function hoursSessionParams({ member, hours }) {
  const brand = member.brand === 'dwl' ? 'dwl' : 'aicc'
  const meta = { kind: 'newpage_hours', memberId: member.id, hours: String(hours) }
  return {
    mode: 'payment', adaptive_pricing: AUD_ONLY, customer_email: member.email,
    line_items: [line('Session with a human career coach (per hour)', PRICE.hourCents, hours)],
    metadata: meta, payment_intent_data: { metadata: meta, description: `${brand === 'dwl' ? 'Do With Life' : 'AI Career Coach'}: sessions with a human coach` },
    success_url: `${base(brand)}/app?paid=hours#tools`, cancel_url: `${base(brand)}/app#tools`
  }
}

// A one-off top-up of Skaiy messages. With a customer on file Stripe offers the saved card.
export function creditsSessionParams({ member }) {
  const brand = member.brand === 'dwl' ? 'dwl' : 'aicc'
  const meta = { kind: 'newpage_credits', memberId: member.id, messages: String(CREDITS_PACK) }
  return {
    mode: 'payment', adaptive_pricing: AUD_ONLY, ...(member.stripe_customer_id ? { customer: member.stripe_customer_id } : { customer_email: member.email }),
    line_items: [line(`${CREDITS_PACK} more messages with Skaiy`, PRICE.creditsCents)],
    metadata: meta, payment_intent_data: { metadata: meta, description: `${brand === 'dwl' ? 'Do With Life' : 'AI Career Coach'}: Skaiy message top-up` },
    success_url: `${base(brand)}/app?paid=credits#coach`, cancel_url: `${base(brand)}/app#coach`
  }
}

// One finished resume or cover letter, or the whole Compass, for a free visitor. One-off: no
// subscription, no saved card.
// Their made-up address must not reach Stripe, so Stripe asks for the email unless they gave us one.
const DOC_LINE = {
  cover: ['one cover letter', 'One finished cover letter, with up to 3 rounds of changes', PRICE.docCents],
  resume: ['one resume', 'Your resume as a Word file, with up to 3 rounds of changes', PRICE.docCents],
  compass: ['the whole Compass', WHOLE.name, PRICE.compassCents]
}
export function docSessionParams({ member, doc, brand = 'aicc', origin = null }) {
  const site = origin || base(brand), b = brand === 'dwl' ? 'dwl' : 'aicc', kind = Object.hasOwn(DOC_LINE, doc || '') ? doc : 'resume'
  const [what, name, cents] = DOC_LINE[kind]
  const meta = { kind: 'newpage_doc', memberId: member.id, doc: kind, brand: b }
  return {
    mode: 'payment', adaptive_pricing: AUD_ONLY, ...(member.demo_email ? { customer_email: member.demo_email } : {}),
    line_items: [line(name, cents)],
    metadata: meta, payment_intent_data: { metadata: meta, description: `${b === 'dwl' ? 'Do With Life' : 'AI Career Coach'}: ${what}` },
    success_url: `${site}/app?paid=${meta.doc}&sid={CHECKOUT_SESSION_ID}#tools/${meta.doc}`, cancel_url: `${site}/app#tools/${meta.doc}`
  }
}

// Skaiy and the tools, $25 a month, as a Stripe subscription. The first month is
// charged at checkout; Stripe charges each month after that and tells us by webhook.
// With a trial, the card is taken now and the first $25 is charged when the trial ends.
// `to` is where a free visitor was when they joined, so they come back to it.
const BACK_TO = { compass: 'tools/compass', report: 'tools/report' }
export function toolsSessionParams({ email, name, demoMember = '', to = '', brand = 'aicc', origin = null }) {
  const back = Object.hasOwn(BACK_TO, to || '') ? to : ''
  const site = origin || base(brand)
  const trial = TRIAL_DAYS()
  // demo_member: a demo visitor keeping what Skaiy knows. The paid checkout turns that same member into the paid one.
  const meta = { kind: 'newpage_tools', email, name: name || '', trial: String(trial), brand: brand === 'dwl' ? 'dwl' : 'aicc', ...(demoMember ? { demo_member: demoMember } : {}) }
  return {
    mode: 'subscription', adaptive_pricing: AUD_ONLY, customer_email: email,
    line_items: [{ quantity: 1, price_data: { currency: 'aud', unit_amount: PRICE.toolsCents, recurring: { interval: 'month' }, product_data: { name: `${brand === 'dwl' ? 'Do With Life' : 'AI Career Coach'} monthly membership${trial ? `, first ${trial} days free` : ''}` } } }],
    metadata: meta, subscription_data: { metadata: meta, ...(trial ? { trial_period_days: trial } : {}) },
    ...(trial ? { payment_method_collection: 'always' } : {}),
    // Stripe's page leads with the monthly price, and its wallet buttons show $25, so say plainly
    // above the button that nothing is charged today.
    ...(trial ? { custom_text: { submit: { message: `Nothing is charged today. Your ${trial} free days start now, and we email you 3 days before they end. After that it’s A$25 a month until you cancel, which you can do any time in the app.` } } } : {}),
    allow_promotion_codes: true,
    success_url: `${site}/join?done=1${back ? `&to=${back}` : ''}&sid={CHECKOUT_SESSION_ID}`, cancel_url: demoMember ? `${site}/app#${back ? BACK_TO[back] : 'coach'}` : `${site}/?cancelled=1`
  }
}

// Stripe's own page for changing a card or cancelling.
export async function billingPortalUrl(customerId, brand) {
  const s = await stripe().billingPortal.sessions.create({ customer: customerId, return_url: `${base(brand)}/app#me` })
  return s.url
}

export { hoursTotalCents }
