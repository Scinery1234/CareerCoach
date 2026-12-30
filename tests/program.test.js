// The four-week Do With Life program: start dates, joining by card or code, waiting for the start,
// the emails around it, scholarships, and the page itself.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { fakeSupabase } from './helpers/fake-supabase.js'

process.env.JWT_SECRET = 'test-secret'
process.env.SUPABASE_URL = 'http://supabase.test'; process.env.SUPABASE_SERVICE_KEY = 'k'; process.env.SUPABASE_ANON_KEY = 'k'
process.env.RESEND_API_KEY = 're_test'; process.env.STRIPE_SECRET_KEY = 'sk_live_pretend'; process.env.CRON_SECRET = 'cron'
process.env.NEWPAGE_MEMORY_KEY ||= randomBytes(32).toString('base64'); process.env.NEXT_PUBLIC_URL = 'https://aicareercoach.net'
process.env.FROM_EMAIL = 'hello@example.com'; process.env.DWL_FROM_EMAIL = 'hello@dowithlife.com'; process.env.ADMIN_EMAIL = 'admin@example.com'
delete process.env.ANTHROPIC_API_KEY; delete process.env.VERCEL_ENV
const db = globalThis.__fakeSupabase = fakeSupabase({ newpage_members: [], newpage_payments: [], newpage_leads: [], newpage_codes: [], newpage_scholarships: [], newpage_member_emails: [], newpage_checkins: [], newpage_tools: [], newpage_tasks: [], newpage_progress: [], newpage_content: [], clients: [] })
const mails = []
globalThis.fetch = async (url, o) => { if (!String(url).startsWith('https://api.resend.com')) throw new Error('unexpected fetch ' + url); mails.push(JSON.parse(o.body)); return new Response('{"id":"m"}', { status: 200, headers: { 'Content-Type': 'application/json' } }) }

const { START, upcomingStarts, nextStart, startLabel, startDate, isSetStart } = await import('../content/start-dates.js')
const { joinDates, onProgram, DAY } = await import('../lib/newpage-members.js')
const { programPosition, buildMe } = await import('../lib/newpage-app.js')
const { coachSystem } = await import('../lib/newpage-coach.js')
const { dueProgramEmail, buildProgramEmail } = await import('../lib/newpage-program-mail.js')
const { memberDay } = await import('../lib/newpage-member-daily.js')
const { memberWelcomeEmail } = await import('../lib/newpage-emails.js')
const { joinSessionParams, renewSessionParams, setStripe } = await import('../lib/newpage-stripe.js')
const { applyCheckout, paidStart } = await import('../lib/newpage-payments.js')
const { signSession } = await import('../lib/newpage-auth.js')
const { default: checkout } = await import('../api/newpage/checkout.js')
const { default: app } = await import('../api/newpage/app.js')
const { default: scholarship } = await import('../api/newpage/scholarship.js')
const { default: followups } = await import('../api/newpage/followups.js')
const { default: programmail } = await import('../api/newpage/programmail.js')

const read = f => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8')
const iso = ms => new Date(ms).toISOString()
const FIRST = Date.parse('2027-01-08T23:00:00Z') // Saturday 9 January 2027, 10am Sydney
const DEC = Date.parse('2026-12-29T02:00:00Z')

const ended = [], made = [], sessions = {}; let n = 0, ip = 0, stripeDown = false
setStripe({
  checkout: { sessions: { create: async p => { made.push(p); return { url: 'https://stripe.test/pay' } }, retrieve: async id => sessions[id] } },
  subscriptions: { cancel: async id => { if (stripeDown) throw new Error('down'); ended.push(id) } }
})
const call = async (fn, body, headers = {}, method = 'POST') => { const r = { code: 200, body: null, setHeader() {}, status(c) { r.code = c; return r }, json(b) { r.body = b; return r }, end() { return r } }; await fn({ method, headers: { host: 'dowithlife.com', 'x-forwarded-for': `10.8.${ip >> 8}.${++ip & 255}`, ...headers }, socket: {}, query: {}, body }, r); return r }
const row = email => db.rows('newpage_members').find(m => m.email === email)
const add = m => { const r = { id: `m-${++n}`, status: 'active', source: 'purchase', brand: 'dwl', answers: {}, personal: {}, sessions_included: 1, created_at: iso(Date.now() - 60 * DAY), program_emails: true, ...m }; db.rows('newpage_members').push(r); return r }
const join = (email, extra, headers) => call(checkout, { action: 'start', plan: 'program', name: 'Sam Lee', email, ...extra }, headers)
const paid = params => { const id = `cs_test_${String(++n).padStart(14, '0')}`; return (sessions[id] = { id, created: Math.floor(Date.now() / 1000) - 30, payment_status: 'paid', amount_total: 25000, currency: 'aud', customer: null, metadata: params.metadata }) }
const claim = s => call(checkout, { action: 'claim', sid: s.id })
/** Runs a daily job as if it were `at`. */
async function runAt(at, fn) {
  const real = Date.now, Real = Date
  globalThis.Date = class extends Real { constructor(...a) { super(...(a.length ? a : [at])) } static now() { return at } }
  try { return await call(fn, {}, { authorization: 'Bearer cron' }, 'GET') } finally { globalThis.Date = Real; Date.now = real }
}

// ── Start dates ──────────────────────────────────────────────────
test('starts are every second Saturday at 10am in Sydney, from January, across daylight saving', () => {
  const starts = upcomingStarts(20, DEC)
  assert.equal(starts[0], FIRST)
  const f = new Intl.DateTimeFormat('en-AU', { timeZone: 'Australia/Sydney', weekday: 'long', hour: 'numeric', minute: '2-digit', hourCycle: 'h23' })
  for (const [i, s] of starts.entries()) {
    const p = Object.fromEntries(f.formatToParts(new Date(s)).map(x => [x.type, x.value]))
    assert.deepEqual([p.weekday, p.hour, p.minute], ['Saturday', '10', '00'], iso(s))
    assert.ok(isSetStart(iso(s)))
    if (i) assert.equal(Math.round((s - starts[i - 1]) / DAY), 14)
  }
  assert.equal(iso(starts[7]), '2027-04-17T00:00:00.000Z', 'after daylight saving ends, 10am is an hour later in UTC')
  assert.equal(startLabel(FIRST), 'Saturday 9 January at 10am, Sydney time')
  assert.equal(START.everyDays, 14)
  assert.equal(nextStart(FIRST - 1), FIRST)
  assert.equal(startDate(nextStart(FIRST)), 'Saturday 23 January')
})

test('a new member gets four weeks from their start; nobody loses access or their place', () => {
  const d = joinDates(FIRST, null, DEC)
  assert.deepEqual([d.plan_started_at, d.access_until], [iso(FIRST), iso(FIRST + 28 * DAY)])
  const began = iso(DEC - 10 * DAY + 1234)
  const has = (extra, now = DEC) => joinDates(FIRST, { status: 'active', source: 'purchase', plan_started_at: began, access_until: iso(DEC + 18 * DAY), ...extra }, now)
  assert.deepEqual([has().midway, has().plan_started_at, has().access_until], [true, began, iso(FIRST + 28 * DAY)])
  assert.deepEqual([has({ status: 'ended' }).midway, has({ status: 'ended' }).plan_started_at], [false, iso(FIRST)])
  assert.equal(has({ source: 'tools' }).plan_started_at, iso(FIRST), 'a $25 member who joins the program starts with the group')
  assert.equal(has({ access_until: iso(DEC + 300 * DAY) }).access_until, iso(DEC + 300 * DAY))
  assert.equal(has({ access_until: null }).access_until, null, 'open-ended access stays open-ended')
})

test('a buyer gets the start they were shown, or the next one if that is missing, junk or long gone', () => {
  const p = joinSessionParams({ email: 'a@b.co', name: 'Sam', hours: 0, startsAt: FIRST })
  assert.equal(paidStart(p.metadata.starts, FIRST - DAY), FIRST)
  assert.equal(paidStart(p.metadata.starts, FIRST + 60e3), FIRST, 'paid as it began')
  for (const bad of [undefined, '', 'soon', '2031-01-01T00:00:00Z']) assert.equal(paidStart(bad, DEC), FIRST, String(bad))
  assert.equal(startDate(paidStart(p.metadata.starts, FIRST + 5 * DAY)), 'Saturday 23 January')
})

test('Stripe shows the Do With Life program with its start date, and renewing goes back to their own site', () => {
  const p = joinSessionParams({ email: 'a@b.co', name: 'Sam', hours: 0, startsAt: FIRST })
  assert.match(p.line_items[0].price_data.product_data.name, /^Do With Life .*starting Saturday 9 January$/)
  assert.deepEqual([p.metadata.brand, p.metadata.kind], ['dwl', 'newpage_program'])
  assert.equal(p.success_url, 'https://dowithlife.com/join?plan=program&done=1&sid={CHECKOUT_SESSION_ID}')
  const renew = brand => renewSessionParams({ member: { id: 'm', email: 'a@b.co', brand } })
  assert.equal(renew('dwl').success_url, 'https://dowithlife.com/app?paid=renew')
  assert.match(renew('dwl').line_items[0].price_data.product_data.name, /^Do With Life/)
  assert.match(renew('aicc').success_url, /aicareercoach\.net\/app/)
})

// ── Waiting for the start ────────────────────────────────────────
test('days change at midnight in Sydney, and nothing counts before the start', () => {
  const at = t => programPosition(iso(FIRST), Date.parse(t))
  assert.deepEqual([at('2027-01-05T00:00:00Z').started, at('2027-01-05T00:00:00Z').day], [false, 1])
  assert.equal(at('2027-01-08T23:00:00Z').started, true)
  assert.equal(at('2027-01-15T12:59:00Z').week, 1, '11:59pm Friday')
  assert.equal(at('2027-01-15T13:01:00Z').week, 2, 'just after midnight on the second Saturday')
})

test('before the start, the app and Skaiy both know when it begins', () => {
  const member = { id: 'm', email: 'a@b.co', name: 'Sam', source: 'purchase', quadrant: 'launch', plan_started_at: iso(FIRST) }
  const me = buildMe({ member, progress: [], tasks: [], goals: [], checkins: [], memory: [], messages: [], now: DEC })
  assert.deepEqual([me.program.started, me.program.startsAt], [false, iso(FIRST)])
  const sys = now => coachSystem({ member, tasks: [], memory: [], now })
  assert.ok(/have not started yet. They start on Saturday 9 January at 10am/.test(sys(DEC)) && !/They are on day|This week's tasks/.test(sys(DEC)))
  assert.ok(/They are on day 1, week 1 of 4/.test(sys(FIRST + 3600e3)) && !/have not started yet/.test(sys(FIRST + 3600e3)))
  assert.match(sys(DEC), /includes one 60-minute online session with a human career coach/)
  assert.ok(!/four-week program/.test(coachSystem({ member: { ...member, source: 'tools' }, tasks: [], memory: [], now: DEC })))
})

test('the first check-in gives them their plan without moving their start date', async () => {
  const waiting = add({ email: 'wait@x.co', plan_started_at: iso(nextStart()), access_until: iso(nextStart() + 28 * DAY) })
  const early = add({ email: 'early@x.co', plan_started_at: iso(Date.now() - 5 * DAY + 1), access_until: null })
  const answers = Object.fromEntries((await import('../quiz-logic.js')).STATEMENTS.map(s => [s.key, 4]))
  for (const m of [waiting, early]) {
    const r = await call(app, { action: 'checkin', answers }, { authorization: `Bearer ${signSession(m.id)}` })
    assert.equal(r.code, 200, JSON.stringify(r.body)); assert.ok(m.quadrant)
  }
  assert.equal(waiting.plan_started_at, iso(nextStart()))
  assert.ok(Date.now() - Date.parse(early.plan_started_at) < 6e4, 'anyone else still starts the day they check in')
})

// ── Emails ───────────────────────────────────────────────────────
const cron = d => Date.parse(`2027-01-${String(d).padStart(2, '0')}T21:15:00Z`) // 8:15am the next day in Sydney
test('"starts today" goes out that morning, once, to people without a result; "book your session" follows', () => {
  const member = { status: 'active', source: 'purchase', name: 'Jo Park', plan_started_at: iso(FIRST), access_until: iso(FIRST + 28 * DAY), last_login_at: iso(DEC) }
  const due = (d, sent = [], extra = {}) => dueProgramEmail({ member: { ...member, ...extra }, now: cron(d), sent, sessionsRemaining: 1 })
  assert.equal(due(7), null, 'the day before')
  assert.equal(due(8)?.key, 'start')
  assert.equal(due(8, [], { quadrant: 'launch' }), null, 'the first daily email covers it')
  const sent = [{ kind: 'start', sent_at: iso(cron(8)) }]
  assert.equal(due(8, sent), null)
  assert.equal(due(11, sent), null, 'signing in before the start is not "gone quiet"')
  assert.equal(due(17, sent, { last_login_at: iso(cron(16)) })?.key, 'book')
  const before = [{ kind: 'book', sent_at: '2026-10-01T00:00:00Z' }]
  assert.equal(due(17, before, { last_login_at: iso(cron(16)) })?.key, 'book', 'someone who joined again gets it again')
  const mail = buildProgramEmail({ kind: 'start', key: 'start' }, { member: { ...member, brand: 'dwl' } })
  assert.ok(mail.html.includes('start today at 10am, Sydney time') && mail.html.includes('The Do With Life team') && !/\{\w+\}/.test(mail.html))
})

test('the welcome email says when it starts', () => {
  const soon = memberWelcomeEmail({ name: 'Sam', hasPlan: true, brand: 'dwl', startsAt: iso(FIRST), now: DEC }).html
  assert.ok(soon.includes('Saturday 9 January at 10am, Sydney time') && soon.includes('a human coach') && !soon.includes('start today'))
  assert.ok(memberWelcomeEmail({ name: 'Sam', now: DEC }).html.includes('your four weeks start today'), 'access given by hand starts straight away')
})

test('the daily jobs: nothing before the start, day 1 that morning, then week 2 on the second Saturday', async () => {
  db.rows('newpage_members').length = 0; mails.length = 0
  const plan = { plan_started_at: iso(FIRST), access_until: iso(FIRST + 28 * DAY), created_at: iso(DEC), last_login_at: iso(DEC) }
  add({ email: 'plan@x.co', name: 'Pat', quadrant: 'explore', ...plan }); add({ email: 'none@x.co', name: 'Nic', ...plan })
  // They had the daily emails once before, as a member. They get them again.
  db.rows('newpage_member_emails').push({ member_id: row('plan@x.co').id, kind: 'daily-1', sent_at: '2026-08-01T00:00:00Z' })
  assert.deepEqual([memberDay(iso(FIRST), FIRST - 10 * 3600e3 - 1), memberDay(iso(FIRST), FIRST)], [0, 1])
  const day = async d => { mails.length = 0; await runAt(cron(d), programmail); await runAt(cron(d) + 85 * 6e4, followups); return Object.fromEntries(mails.map(m => [[m.to].flat()[0], m.subject])) }
  assert.equal((await day(7))['plan@x.co'], undefined)
  const first = await day(8)
  assert.equal(first['none@x.co'], 'Your four weeks start today'); assert.ok(first['plan@x.co']); assert.equal(Object.keys(first).length, 2)
  assert.ok(mails.every(m => /hello@dowithlife\.com/.test(m.from)), 'sent from Do With Life')
  assert.equal((await day(8))['plan@x.co'], undefined, 'never twice')
  assert.match((await day(15))['plan@x.co'], /^Week 2: /)
})

// ── Joining ──────────────────────────────────────────────────────
test('paying: Stripe gets the next start, and the buyer gets it with four weeks of access', async () => {
  mails.length = 0
  assert.equal((await call(checkout, { action: 'quote', plan: 'program', hours: 2 })).body.totalCents, 55000)
  const r = await join('buyer@x.co', { hours: 2 })
  assert.equal(r.body.url, 'https://stripe.test/pay')
  const c = await claim(paid(made.at(-1)))
  const m = row('buyer@x.co')
  assert.ok(c.body.session, 'signed straight in'); assert.deepEqual([c.body.plan, c.body.startsAt, c.body.amount], ['program', iso(nextStart()), 250])
  assert.deepEqual([m.source, m.brand, m.plan_started_at, m.access_until, m.sessions_included], ['purchase', 'dwl', iso(nextStart()), iso(nextStart() + 28 * DAY), 3])
  assert.equal(mails.filter(x => [x.to].flat()[0] === 'buyer@x.co').length, 2, 'welcome and receipt')
  for (const x of mails) assert.ok(/Do With Life/.test(x.from + x.html) && !/AI Career Coach/.test(x.subject + x.html), x.subject)
  assert.ok(onProgram(m)); assert.equal((await join('buyer@x.co')).code, 409, 'no paying twice')
  assert.equal((await call(checkout, { action: 'start', name: 'Sam', email: 'buyer@x.co' })).code, 409, 'nor for the membership it includes')
})

test('the older New Page site’s payments do nothing here', async () => {
  const s = paid({ metadata: { kind: 'newpage_join', email: 'other@x.co', name: 'Kim', hours: '0' } })
  await applyCheckout(s)
  assert.equal(row('other@x.co'), undefined)
})

test('a $25 member who joins the program stops being charged, and nothing is given if that fails', async () => {
  const m = add({ email: 'tools@x.co', source: 'tools', plan_started_at: iso(Date.now() - 40 * DAY + 5), access_until: iso(Date.now() + 9 * DAY), sessions_included: 0, stripe_customer_id: 'cus_1', stripe_subscription_id: 'sub_old' })
  assert.equal((await join('tools@x.co')).code, 200)
  const s = paid(made.at(-1))
  stripeDown = true
  await assert.rejects(applyCheckout(s)); assert.deepEqual([m.source, m.stripe_subscription_id], ['tools', 'sub_old'])
  stripeDown = false
  await applyCheckout(s)
  assert.ok(ended.includes('sub_old'))
  assert.deepEqual([m.source, m.stripe_subscription_id, m.plan_started_at, m.sessions_included], ['purchase', null, iso(nextStart()), 1])
})

test('a scholarship code joins the next start for free, once', async () => {
  db.rows('newpage_codes').push({ code: 'NP-1A2B-3C4D-5E6F', used_at: null }, { code: 'NP-AAAA-BBBB-CCCC', used_at: null })
  const before = made.length
  assert.deepEqual((({ totalCents, scholarship: s }) => [totalCents, s])((await call(checkout, { action: 'quote', plan: 'program', code: 'np-1a2b-3c4d-5e6f' })).body), [0, true])
  const r = await join('schol@x.co', { code: 'NP-1A2B-3C4D-5E6F' })
  assert.ok(r.body.joined && r.body.session); assert.equal(r.body.startsAt, iso(nextStart()))
  const m = row('schol@x.co')
  assert.deepEqual([m.source, m.brand, m.access_until, m.sessions_included], ['scholarship', 'dwl', iso(nextStart() + 28 * DAY), 1])
  assert.equal((await join('schol2@x.co', { code: 'NP-1A2B-3C4D-5E6F' })).body.code, 'used_code')
  assert.equal((await join('schol2@x.co', { code: 'NP-0000-0000-0000' })).body.code, 'bad_code')
  assert.equal((await join('schol2@x.co', { code: 'NP-AAAA-BBBB-CCCC', hours: 1 })).body.code, 'hours_with_code')
  add({ email: 'there@x.co', source: 'tools', access_until: iso(Date.now() - DAY) })
  const there = await join('there@x.co', { code: 'NP-AAAA-BBBB-CCCC' })
  assert.ok(there.body.joined && !there.body.session, 'knowing someone’s email is not a way into their account')
  assert.equal(made.length, before, 'Stripe is never asked')
})

test('nobody can pay or use a code from a preview, unless it has a Stripe test key', async () => {
  const before = made.length, preview = { host: 'career-coach-git-x.vercel.app' }
  db.rows('newpage_codes').push({ code: 'NP-DDDD-EEEE-FFFF', used_at: null })
  for (const extra of [{}, { code: 'NP-DDDD-EEEE-FFFF' }]) { const r = await join('pre@x.co', extra, preview); assert.deepEqual([r.code, r.body.code], [403, 'preview']) }
  process.env.VERCEL_ENV = 'preview'; assert.equal((await join('pre@x.co')).code, 403)
  process.env.VERCEL_ENV = 'production'; assert.equal((await join('pre@x.co', {}, preview)).code, 200, 'the live site on its own vercel.app address')
  delete process.env.VERCEL_ENV
  assert.equal(made.length, before + 1); assert.equal(row('pre@x.co'), undefined); assert.equal(db.rows('newpage_codes').at(-1).used_at, null)
})

// ── Scholarships ─────────────────────────────────────────────────
test('a scholarship application is saved and answered from Do With Life, until the month’s five places are gone', async () => {
  mails.length = 0
  const apply = extra => call(scholarship, { name: 'Ali <b>', email: 'Ali@x.co', about: 'Me', situation: 'Now', ...extra })
  assert.equal((await apply({ about: ' ' })).code, 400)
  assert.equal((await apply()).body.ok, true)
  assert.deepEqual((({ email, status }) => [email, status])(db.rows('newpage_scholarships')[0]), ['ali@x.co', 'pending'])
  assert.deepEqual(mails.map(m => [m.to].flat()[0]), ['admin@example.com', 'ali@x.co'])
  assert.ok(mails.every(m => /hello@dowithlife\.com/.test(m.from) && !m.html.includes('Ali <b>')))
  for (let i = 0; i < 5; i++) db.rows('newpage_scholarships').push({ id: i, status: 'approved', decided_at: iso(Date.now()) })
  assert.equal((await apply({ email: 'late@x.co' })).body.full, true)
  assert.equal(db.rows('newpage_scholarships').filter(s => s.status === 'pending').length, 1)
})

// ── The page ─────────────────────────────────────────────────────
test('the page names no coach, no New Page, nothing that is switched off, and the prices charged', async () => {
  const { PRICE, WAS } = await import('../lib/newpage-pricing.js')
  const $ = cents => `$${cents / 100}`
  for (const f of ['dwl/program/index.html', 'dwl/program/program.js', 'join/index.html', 'join/join.js', 'api/newpage/scholarship.js']) assert.ok(!/\bvik|new page|\bnithy/i.test(read(f)), f)
  const page = read('dwl/program/index.html')
  assert.ok(!/linkedin|outreach|interview|job alert|extension/i.test(page.replace(/<style>[\s\S]*?<\/style>/, '')))
  assert.equal(page.split(`<b>${$(PRICE.programCents)}</b>`).length, 3); assert.equal(page.split(`<i>was </i><s>${$(WAS.programCents)}</s>`).length, 3)
  assert.ok(page.includes(`Extra sessions are ${$(PRICE.hourCents)} each, was ${$(WAS.hourCents)}`) && page.includes(`with another session, is ${$(PRICE.renewCents)}`))
  // The join page and the terms say what is charged too.
  assert.ok(read('join/join.js').includes(`PRICE = { program: ${PRICE.programCents / 100}, hour: ${PRICE.hourCents / 100}, max: ${PRICE.maxHours} }`))
  assert.ok(read('join/index.html').includes(`Extra ones are ${$(PRICE.hourCents)} each, was ${$(WAS.hourCents)}`))
  const terms = read('terms/index.html')
  assert.ok(terms.includes(`program is ${$(PRICE.programCents)}, in Australian dollars`) && terms.includes(`with another session, is ${$(PRICE.renewCents)}`))
  assert.ok(page.includes('href="/join?plan=program"'))
  // Both pages say what it is, and the code box stays tucked away below the pay button.
  for (const p of [page, read('dwl/index.html')]) assert.match(p, /our-week career coaching program[\s\S]*from confused about what to do with your life to 100% clear on your next steps/)
  const join = read('join/index.html')
  assert.ok(/<details class="field code-more" id="code-more" hidden>/.test(join) && join.indexOf('id="code-more"') > join.indexOf('id="j-submit"'))
  assert.match(read('brand.js'), /plan=program/)
})
