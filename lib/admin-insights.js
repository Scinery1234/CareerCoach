// The admin Overview: how Do With Life and AI Career Coach are doing, split by site.
// summarise() is pure (rows in, numbers out) so it can be tested; the API gathers the rows.
//
// Which site something belongs to:
//   quiz events      always Do With Life (the quiz lives on dowithlife.com/quiz)
//   quiz leads       source.brand, else Do With Life
//   members          members.brand, else AI Career Coach
//   payments         the paying member's site (by member id, then email)
//   bookings         the member's site; public bookings say which booking page in their notes
//   subscriptions    Stripe metadata.brand (set at checkout), else the member's site

export const BRANDS = ['dwl', 'aicc']
const DAY = 864e5
const TZ = 'Australia/Sydney'

export const sydneyDay = t => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(t))
const ms = t => (t == null ? NaN : typeof t === 'number' ? t : new Date(t).getTime())
const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : null)

// Where a quiz visitor or lead came from, in words the admin will recognise.
export function sourceLabel({ utm_source, utm_campaign, ref } = {}) {
  const u = String(utm_source || '').toLowerCase()
  if (u) {
    const name = u === 'meta' || u === 'facebook' || u === 'fb' || u === 'ig' || u === 'instagram' ? 'Meta ads' : u === 'google' ? 'Google ads' : u === 'email' ? 'Email' : u
    return utm_campaign ? `${name} · ${utm_campaign}` : name
  }
  const r = String(ref || '').toLowerCase().replace(/^www\./, '')
  if (!r) return 'Direct or unknown'
  if (/(^|\.)facebook\.com$|^fb\.|instagram\.com$|^l\.instagram/.test(r)) return 'Facebook or Instagram (not an ad)'
  if (/google\./.test(r)) return 'Google search'
  if (/dowithlife\.com$/.test(r)) return 'Do With Life site'
  if (/aicareercoach\.net$/.test(r)) return 'AI Career Coach site'
  if (/linkedin\./.test(r)) return 'LinkedIn'
  return r
}

export function summarise({ now = Date.now(), days = 30, brand = 'all', events = [], leads = [], members = [], payments = [], bookings = [], messages = [], subscriptions = [], scholarships = [] }) {
  const start = now - days * DAY, prevStart = now - 2 * days * DAY
  const want = b => brand === 'all' || b === brand
  const inCur = t => ms(t) >= start && ms(t) <= now
  const inPrev = t => ms(t) >= prevStart && ms(t) < start

  const memberById = new Map(members.map(m => [m.id, m]))
  const memberByEmail = new Map(members.filter(m => m.email).map(m => [String(m.email).toLowerCase(), m]))
  const memberBySub = new Map(members.filter(m => m.stripe_subscription_id).map(m => [m.stripe_subscription_id, m]))
  const mBrand = m => (m?.brand === 'dwl' ? 'dwl' : 'aicc')
  const leadBrand = l => (l.source?.brand === 'aicc' ? 'aicc' : 'dwl')
  const payBrand = p => mBrand(memberById.get(p.member_id) || memberByEmail.get(String(p.email || '').toLowerCase()))
  const bookBrand = b => (b.newpage_member_id ? mBrand(memberById.get(b.newpage_member_id)) : /Do With Life/.test(b.notes || '') ? 'dwl' : 'aicc')
  const subBrand = s => (s.metadata?.brand === 'dwl' || s.metadata?.brand === 'aicc' ? s.metadata.brand : mBrand(memberBySub.get(s.id)))
  const showQuiz = want('dwl')

  // ── Quiz funnel (Do With Life) ──
  const sessionsWith = (list, ev, pred = () => true) => new Set(list.filter(e => e.event === ev && pred(e) && e.session_id).map(e => e.session_id)).size
  // 'result' is how the quiz counted this before the email screen came first (Dec 2026).
  const reachedEmail = list => new Set(list.filter(e => ['email_view', 'result'].includes(e.event) && e.session_id).map(e => e.session_id))
  const curEvents = showQuiz ? events.filter(e => inCur(e.created_at)) : []
  const prevEvents = showQuiz ? events.filter(e => inPrev(e.created_at)) : []
  const curLeads = leads.filter(l => !l.superseded && want(leadBrand(l)) && inCur(l.created_at))
  const prevLeads = leads.filter(l => !l.superseded && want(leadBrand(l)) && inPrev(l.created_at))
  const converted = leads.filter(l => want(leadBrand(l)) && l.converted_at && inCur(l.converted_at)).length
  const quiz = showQuiz ? {
    steps: [
      { key: 'view', label: 'Opened the quiz', n: sessionsWith(curEvents, 'view') },
      { key: 'start', label: 'Started it', n: sessionsWith(curEvents, 'start') },
      { key: 'result', label: 'Saw the email screen', n: reachedEmail(curEvents).size },
      { key: 'lead', label: 'Left their email', n: curLeads.filter(l => leadBrand(l) === 'dwl').length },
      { key: 'member', label: 'Became a member', n: leads.filter(l => leadBrand(l) === 'dwl' && l.converted_at && inCur(l.converted_at)).length }
    ],
    questions: [...new Set(curEvents.filter(e => e.event === 'answer' && Number.isInteger(e.idx)).map(e => e.idx))].sort((a, b) => a - b)
      .map(i => ({ index: i, sessions: sessionsWith(curEvents, 'answer', e => e.idx === i) }))
  } : null
  if (quiz) quiz.steps.forEach((s, i) => { s.ofFirst = pct(s.n, quiz.steps[0].n); s.ofPrev = i ? pct(s.n, quiz.steps[i - 1].n) : null })

  // ── The free half of the Compass ── (place is the site they were on, app/join-card.js)
  const compassEvents = events.filter(e => /^compass_/.test(e.event || '') && inCur(e.created_at) && want(e.place === 'dwl' ? 'dwl' : 'aicc'))
  const compass = { steps: [
    { key: 'gate', label: 'Finished steps 1 to 5', n: sessionsWith(compassEvents, 'compass_gate') },
    { key: 'join', label: 'Went to the card page', n: sessionsWith(compassEvents, 'compass_join') }
  ] }
  compass.steps.forEach((s, i) => { s.ofFirst = pct(s.n, compass.steps[0].n); s.ofPrev = i ? pct(s.n, compass.steps[i - 1].n) : null })

  // ── The whole Compass for one payment ── Do With Life only. It's offered after the email and after step 5.
  const wholeEvents = showQuiz ? events.filter(e => (/^whole_/.test(e.event || '') || (e.event === 'compass_gate' && e.place === 'dwl')) && inCur(e.created_at)) : []
  const whole = showQuiz ? { steps: [
    { key: 'view', label: 'Saw the offer', n: new Set(wholeEvents.filter(e => ['whole_view', 'compass_gate'].includes(e.event) && e.session_id).map(e => e.session_id)).size },
    { key: 'pay', label: 'Pressed the pay button', n: sessionsWith(wholeEvents, 'whole_pay') },
    { key: 'paid', label: 'Paid', n: sessionsWith(wholeEvents, 'whole_paid') }
  ] } : null
  if (whole) whole.steps.forEach((s, i) => { s.ofFirst = pct(s.n, whole.steps[0].n); s.ofPrev = i ? pct(s.n, whole.steps[i - 1].n) : null })

  // ── Members ──
  const real = members.filter(m => m.source !== 'demo' && want(mBrand(m)))
  const howJoined = m => (m.source === 'tools' ? (m.stripe_customer_id ? 'Joined (card)' : 'Premium pass') : m.source === 'scholarship' ? 'Scholarship' : m.source === 'purchase' ? 'Program purchase' : 'Added by you')
  const newMembers = real.filter(m => inCur(m.created_at))
  const joinedBy = {}
  for (const m of newMembers) joinedBy[howJoined(m)] = (joinedBy[howJoined(m)] || 0) + 1
  const demos = members.filter(m => m.source === 'demo' && want(mBrand(m)))
  const activeIds = new Set(messages.filter(x => ms(x.created_at) >= now - 7 * DAY).map(x => x.member_id))
  const activeMembers = real.filter(m => m.status === 'active')
  const signedIn7 = activeMembers.filter(m => ms(m.last_login_at) >= now - 7 * DAY).length
  const curMsgs = messages.filter(x => inCur(x.created_at) && want(mBrand(memberById.get(x.member_id))))
  const prevMsgs = messages.filter(x => inPrev(x.created_at) && want(mBrand(memberById.get(x.member_id))))
  const talkers = new Set(curMsgs.map(x => x.member_id)).size

  // ── Stripe subscriptions ──
  const subs = subscriptions.filter(s => want(subBrand(s)))
  const monthly = s => (s.items?.data || []).reduce((t, it) => t + (it.price?.unit_amount || 0) * (it.quantity || 1) * (it.price?.recurring?.interval === 'year' ? 1 / 12 : 1), 0)
  const paying = subs.filter(s => s.status === 'active' || s.status === 'past_due')
  const trialing = subs.filter(s => s.status === 'trialing')
  const subStarts = t => subs.filter(s => t(s.created * 1000)).length
  const subEnds = t => subs.filter(s => s.ended_at && t(s.ended_at * 1000)).length

  // ── Money recorded on the site ──
  const publicPaid = b => !b.newpage_member_id && ['confirmed', 'completed'].includes(b.status) && b.amount_cents > 0 && /booking page/.test(b.notes || '')
  const money = when => {
    const p = payments.filter(x => when(x.created_at) && x.amount_cents > 0 && want(payBrand(x)))
    const s = bookings.filter(b => publicPaid(b) && when(b.created_at) && want(bookBrand(b)))
    const kinds = {}
    for (const x of p) { const k = x.kind === 'tools' || x.kind === 'tools_month' ? 'Memberships' : x.kind === 'hours' ? 'Coaching hours' : x.kind === 'credits' ? 'Skaiy top-ups' : 'Other'; kinds[k] = (kinds[k] || 0) + x.amount_cents }
    const sessions = s.reduce((t, b) => t + b.amount_cents, 0)
    if (sessions) kinds['Booked sessions'] = sessions
    return { cents: Object.values(kinds).reduce((a, b) => a + b, 0), kinds }
  }
  // Only bookings that went through: an unpaid checkout someone walked away from isn't a session.
  const sessionsBooked = when => bookings.filter(b => ['confirmed', 'completed'].includes(b.status) && when(b.created_at) && want(bookBrand(b))).length

  // ── Where people come from (quiz visits and leads) ──
  const src = {}
  const bump = (label, k) => { src[label] ||= { label, visits: 0, results: 0, leads: 0 }; src[label][k]++ }
  if (showQuiz) {
    const firstView = new Map()
    for (const e of curEvents) if (e.event === 'view' && e.session_id && !firstView.has(e.session_id)) firstView.set(e.session_id, e)
    const resulted = reachedEmail(curEvents)
    for (const [sid, e] of firstView) { const l = sourceLabel(e); bump(l, 'visits'); if (resulted.has(sid)) bump(l, 'results') }
  }
  for (const l of curLeads) bump(sourceLabel(l.source || {}), 'leads')
  const sources = Object.values(src).sort((a, b) => b.visits + b.leads * 5 - (a.visits + a.leads * 5)).slice(0, 10)

  // ── Daily (Sydney days) ──
  const daily = []
  for (let i = days - 1; i >= 0; i--) daily.push({ day: sydneyDay(now - i * DAY), quizVisits: 0, leads: 0, dwlMembers: 0, aiccMembers: 0 })
  const byDay = new Map(daily.map(d => [d.day, d]))
  if (showQuiz) { const seen = new Set(); for (const e of curEvents) if (e.event === 'view' && e.session_id && !seen.has(e.session_id)) { seen.add(e.session_id); const d = byDay.get(sydneyDay(e.created_at)); if (d) d.quizVisits++ } }
  for (const l of curLeads) { const d = byDay.get(sydneyDay(l.created_at)); if (d) d.leads++ }
  for (const m of newMembers) { const d = byDay.get(sydneyDay(m.created_at)); if (d) d[mBrand(m) === 'dwl' ? 'dwlMembers' : 'aiccMembers']++ }

  // ── Needs attention ──
  const who = m => (m ? m.name || m.email : 'Someone without a member record')
  const attention = []
  for (const s of trialing) if (s.trial_end && s.trial_end * 1000 - now < 3 * DAY) attention.push({ kind: 'trial', level: 'info', text: `${who(memberBySub.get(s.id))}: free trial ends ${new Date(s.trial_end * 1000).toISOString()}`, at: s.trial_end * 1000, memberId: memberBySub.get(s.id)?.id || null, brand: subBrand(s) })
  for (const s of subs) if (s.status === 'past_due' || s.status === 'unpaid') attention.push({ kind: 'payment', level: 'serious', text: `${who(memberBySub.get(s.id))}: membership payment failed`, memberId: memberBySub.get(s.id)?.id || null, brand: subBrand(s) })
  for (const s of subs) if ((s.status === 'active' || s.status === 'trialing') && (s.cancel_at_period_end || s.cancel_at)) attention.push({ kind: 'cancel', level: 'warning', text: `${who(memberBySub.get(s.id))}: has cancelled; access ends ${new Date((s.cancel_at || s.current_period_end) * 1000).toISOString()}`, memberId: memberBySub.get(s.id)?.id || null, brand: subBrand(s) })
  for (const m of activeMembers) {
    const until = ms(m.access_until)
    if (until > now && until - now < 7 * DAY && !m.stripe_subscription_id) attention.push({ kind: 'access', level: 'warning', text: `${who(m)}: access ends ${new Date(until).toISOString()}`, memberId: m.id, brand: mBrand(m) })
    if (!m.last_login_at && now - ms(m.created_at) > 3 * DAY) attention.push({ kind: 'never', level: 'info', text: `${who(m)}: joined ${new Date(ms(m.created_at)).toISOString()} and hasn’t signed in yet`, memberId: m.id, brand: mBrand(m) })
  }
  const today = sydneyDay(now)
  for (const b of bookings) if (b.date >= today && ['confirmed', 'completed'].includes(b.status) && want(bookBrand(b)) && /CLASH|CALENDLY FAILED/.test(b.notes || '')) attention.push({ kind: 'booking', level: 'serious', text: `Booking on ${b.date} at ${String(b.start_time || '').slice(0, 5)} needs you: ${/CLASH/.test(b.notes) ? 'two people have the same time' : 'Calendly didn’t take it, so book it by hand'}`, brand: bookBrand(b) })
  const pendingSch = scholarships.filter(s => (s.status || 'pending') === 'pending').length
  if (pendingSch && want('dwl')) attention.push({ kind: 'scholarship', level: 'info', text: `${pendingSch} scholarship application${pendingSch === 1 ? '' : 's'} waiting for a decision`, brand: 'dwl' })
  const order = { serious: 0, warning: 1, info: 2 }
  attention.sort((a, b) => order[a.level] - order[b.level])

  // ── Quadrant mix of new leads ──
  const quadrants = {}
  for (const l of curLeads) if (l.quadrant) quadrants[l.quadrant] = (quadrants[l.quadrant] || 0) + 1

  const cur = money(inCur), prev = money(inPrev)
  const metric = (n, p) => ({ n, prev: p, change: p ? Math.round(((n - p) / p) * 100) : null })
  return {
    brand, days, from: new Date(start).toISOString(), to: new Date(now).toISOString(),
    headline: {
      quizResults: showQuiz ? metric(reachedEmail(curEvents).size, reachedEmail(prevEvents).size) : null,
      leads: metric(curLeads.length, prevLeads.length),
      newMembers: metric(newMembers.length, real.filter(m => inPrev(m.created_at)).length),
      trialsStarted: metric(subStarts(inCur), subStarts(inPrev)),
      revenueCents: metric(cur.cents, prev.cents),
      sessionsBooked: metric(sessionsBooked(inCur), sessionsBooked(inPrev)),
      skaiyMessages: metric(curMsgs.filter(x => x.role === 'user').length, prevMsgs.filter(x => x.role === 'user').length)
    },
    now: {
      payingMembers: paying.length, onTrial: trialing.length,
      mrrCents: Math.round(paying.reduce((t, s) => t + monthly(s), 0)),
      trialMrrCents: Math.round(trialing.reduce((t, s) => t + monthly(s), 0)),
      activeMembers: activeMembers.length, signedInThisWeek: signedIn7,
      talkedToSkaiyThisWeek: activeMembers.filter(m => activeIds.has(m.id)).length,
      neverSignedIn: activeMembers.filter(m => !m.last_login_at).length,
      subscriptionsEnded: subEnds(inCur)
    },
    revenueByKind: cur.kinds,
    joinedBy, convertedFromQuiz: converted,
    aicc: want('aicc') ? {
      steps: [
        { key: 'demo', label: 'Tried the demo', n: demos.filter(m => inCur(m.created_at)).length },
        { key: 'join', label: 'Started a membership', n: subs.filter(s => subBrand(s) === 'aicc' && inCur(s.created * 1000)).length },
        { key: 'paying', label: 'Paying now (of those)', n: subs.filter(s => subBrand(s) === 'aicc' && inCur(s.created * 1000) && (s.status === 'active' || s.status === 'past_due')).length }
      ]
    } : null,
    engagement: { messagesPerTalker: talkers ? Math.round((curMsgs.filter(x => x.role === 'user').length / talkers) * 10) / 10 : 0, talkers },
    quiz, compass, whole, sources, daily, attention, quadrants
  }
}
