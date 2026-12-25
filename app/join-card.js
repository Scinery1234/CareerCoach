// The step from a free chat to a membership, at the moment someone wants the next part. The same
// member carries on (api/newpage/checkout.js `demo`), so their Compass, notes and chat come with them,
// and `to` brings them back to where they were.
import { h } from './ui.js'

const J = { name: '', email: '', other: false, busy: false, err: '' }

export const isFree = ctx => !!ctx.S.me?.member?.demo?.free

// Counts, with no personal details: how many reach the end of the free half, and how many go on.
// Left out for "This is me" (track.js).
export function countStep(event) {
  try {
    if (localStorage.getItem('acc_me') === '1') return
    let sid = sessionStorage.getItem('np_app_sid')
    if (!sid) { sid = crypto.randomUUID(); sessionStorage.setItem('np_app_sid', sid) }
    if (sessionStorage.getItem('np-seen-' + event)) return
    sessionStorage.setItem('np-seen-' + event, '1')
    fetch('/api/newpage/event', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sessionId: sid, event, where: document.documentElement.dataset.brand || 'aicc', source: {} }) }).catch(() => {})
  } catch { /* private browsing */ }
}

export function joinCard(ctx, { to, title, text, before }) {
  // They gave their email for the kit already: one less thing to type.
  const known = !!ctx.S.me.member.demo.emailed && !J.other
  const start = async e => {
    e.preventDefault()
    if (J.busy) return
    if (!J.name.trim()) { J.err = 'Add your name first.'; ctx.render(); document.getElementById('join-name')?.focus(); return }
    J.busy = true; J.err = ''; ctx.render()
    try {
      await before?.()
      const r = await ctx.call('/api/newpage/checkout', { action: 'start', name: J.name.trim(), email: known ? '' : J.email.trim(), demo: ctx.token(), to })
      if (!r.url) throw new Error('We couldn’t start the payment. Please try again in a minute.')
      if (to === 'compass') countStep('compass_join')
      location.href = r.url
      return
    } catch (err) { J.err = err.message; if (err.code === 'email_taken' || err.code === 'need_email') J.other = true }
    J.busy = false; ctx.render()
  }
  return h('form', { class: 'next-card join-card', id: 'join-card', novalidate: true, onsubmit: start },
    h('h3', {}, title), h('p', {}, text),
    h('div', { class: 'field' }, h('label', { for: 'join-name' }, 'Your name'), h('input', { id: 'join-name', type: 'text', autocomplete: 'name', maxlength: '80', value: J.name, oninput: e => { J.name = e.target.value } })),
    known
      ? h('p', { class: 'small' }, 'We’ll use ', h('b', { class: 'join-email' }, ctx.S.me.member.demo.email || 'the email you gave us'), '. ', h('button', { class: 'link-btn blue', type: 'button', onclick: () => { J.other = true; ctx.render(); document.getElementById('join-email')?.focus() } }, 'Use a different one'))
      : h('div', { class: 'field' }, h('label', { for: 'join-email' }, 'Your email'), h('input', { id: 'join-email', type: 'email', autocomplete: 'email', maxlength: '200', value: J.email, oninput: e => { J.email = e.target.value } })),
    J.err && h('p', { class: 'error', role: 'alert' }, J.err),
    h('button', { class: 'btn btn-primary', type: 'submit', disabled: J.busy }, J.busy ? 'Taking you to Stripe…' : 'Start my free 7 days'),
    h('p', { class: 'small muted' }, 'You’ll add a card and pay nothing today. After 7 days it’s $25 a month, and you can cancel in two taps. By joining you agree to our ', h('a', { href: '/terms', target: '_blank', rel: 'noopener' }, 'Terms'), ' and ', h('a', { href: '/privacy', target: '_blank', rel: 'noopener' }, 'Privacy Policy'), '.'))
}
