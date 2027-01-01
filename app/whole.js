// The whole Compass for one small payment (content/compass.js, WHOLE): steps 6 to 10 and the Career
// Direction Report, for a free visitor on Do With Life. On AI Career Coach they come with membership
// (join-card.js), unless they were bought on Do With Life. The payment is the same one-off as a resume's (pass.js).
import { h } from './ui.js'
import { WHOLE, CALL_URL } from '../content/compass.js'
import { nextStart, startDate } from '../content/start-dates.js'
import { isFree, countStep } from './join-card.js'
import { claimPass, pendingPass, passError, justPaid } from './pass.js'

const W = { busy: false, err: '', thanks: false, offer: false }
const bought = ctx => (ctx.S.me?.member?.demo?.passes?.compass?.bought || 0) > 0

// Steps 6 to 10 and the report are still shut for them.
export const halfCompass = ctx => isFree(ctx) && !bought(ctx)
export const ownsCompass = ctx => isFree(ctx) && bought(ctx)
export const sellsWhole = () => document.documentElement.dataset.brand === 'dwl'
export const WHOLE_PRICE = `$${WHOLE.price}`

// The button that goes to pay. `before` saves what they were writing.
export function wholeButton(ctx, label, before) {
  const pay = async () => {
    if (W.busy) return
    W.busy = true; W.err = ''; ctx.render()
    try {
      await before?.()
      const d = await ctx.call('/api/newpage/app', { action: 'doc_checkout', doc: 'compass' })
      if (d.open) { location.reload(); return }
      countStep('whole_pay')
      location.href = d.url
      return
    } catch (e) { W.err = e.message }
    W.busy = false; ctx.render()
  }
  return h('button', { class: 'btn btn-primary', id: 'whole-pay', type: 'button', disabled: W.busy, onclick: pay }, W.busy ? 'Taking you to Stripe…' : label)
}
// What went wrong, to show beside the button. Empty when nothing did.
export const wholeError = () => { const t = W.err || passError('compass'); return t && h('span', { class: 'error', role: 'alert' }, t) }

// Back from Stripe, but the payment hasn't landed yet: no second pay button, so nobody pays twice.
export function wholePending(ctx) {
  const sid = pendingPass('compass')
  if (!sid) return null
  const again = async () => { if (W.busy) return; W.busy = true; ctx.render(); await claimPass(ctx, 'compass', sid, 2); W.busy = false; if (!ctx.S.me && !pendingPass('compass')) ctx.start(); else ctx.render() }
  return h('div', { class: 'next-card', role: 'status' }, h('h3', {}, 'Your payment is coming through'),
    h('p', {}, 'This usually takes a few seconds. You won’t need to pay again.'),
    h('button', { class: 'btn btn-primary', type: 'button', disabled: W.busy, onclick: again }, W.busy ? 'Checking…' : 'Check again'))
}

// An email's "Get the whole Compass" link opens the Compass on the offer itself (app.js, ?offer=1).
export const openOffer = () => { W.offer = true }
export function wholeOffer(ctx) {
  if (!W.offer || !sellsWhole() || !halfCompass(ctx)) return null
  countStep('whole_view')
  return h('section', { class: 'screen compass whole-offer' },
    h('div', {}, h('span', { class: 'note' }, 'the compass'), h('h2', {}, 'Get the whole Compass')),
    wholePending(ctx) || [
      h('p', {}, `All ten steps and your Career Direction Report are ${WHOLE_PRICE}. One payment, and nothing renews. Everything you’ve written comes with you.`),
      h('ul', { class: 'whole-points' }, WHOLE.points.map(t => h('li', {}, t))),
      wholeError(), wholeButton(ctx, `Get it all for ${WHOLE_PRICE}`),
      h('button', { class: 'link-btn blue', type: 'button', onclick: () => { W.offer = false; ctx.render(); scrollTo({ top: 0 }) } }, 'Carry on with the free steps')])
}

// Shown once, straight after paying: what is open now, and the program for anyone who wants a person.
export function wholeThanks(ctx) {
  if (justPaid('compass')) { W.thanks = true; countStep('whole_paid') }
  if (!W.thanks) return null
  const until = ctx.S.me.member.demo.until, day = until && new Date(until).toLocaleDateString('en-AU', { day: 'numeric', month: 'long' })
  return h('section', { class: 'screen compass whole-thanks' },
    h('div', {}, h('span', { class: 'note' }, 'paid'), h('h2', {}, 'Thanks. It’s all open.')),
    h('p', {}, `All ten steps and your Career Direction Report are open${day ? ` until ${day}` : ''}. We’ve emailed you a receipt with a link back here.`),
    h('button', { class: 'btn btn-primary', type: 'button', onclick: () => { W.thanks = false; ctx.render(); scrollTo({ top: 0 }) } }, 'Go to my Compass'),
    h('div', { class: 'next-card' },
      h('h3', {}, 'Want help acting on it?'),
      h('p', {}, 'The four-week program takes you from here to a decision, with an hour with me. I’m a career counsellor and psychotherapist with ten years’ experience.'),
      h('p', {}, `It’s $${ctx.S.me.prices.programCents / 100}, with a full refund in the first 7 days. The next start is ${startDate(nextStart())}.`),
      h('p', {}, 'Vik'),
      CALL_URL && h('a', { class: 'btn btn-secondary', href: CALL_URL, target: '_blank', rel: 'noopener' }, 'Book a free 15-minute call'),
      h('a', { class: 'link-btn blue', href: '/program', target: '_blank', rel: 'noopener' }, 'See the program')))
}
