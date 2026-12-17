// Getting started: the three onboarding emails (Skaiy, the Compass, the toolkit), the box inside the
// daily Program email, the welcome email's first steps, and which members the cron sends them to.
import test from 'node:test'
import assert from 'node:assert/strict'
import { fakeSupabase } from './helpers/fake-supabase.js'

process.env.NEXT_PUBLIC_URL = 'https://example.org'
process.env.CRON_SECRET = 'cron'
process.env.RESEND_API_KEY = 're_test'
process.env.FROM_EMAIL = 'hello@example.org'
process.env.DWL_FROM_EMAIL = 'hello@dowithlife.com'
delete process.env.ANTHROPIC_API_KEY

const DAY = 864e5
const NOW = Date.now()
const ago = n => new Date(NOW - n * DAY - 3600e3).toISOString()
const db = globalThis.__fakeSupabase = fakeSupabase({
  newpage_members: [
    // No quiz or check-in yet: gets "Getting started" on its own.
    { id: 'a1', email: 'new1@x.co', name: 'Ana Reyes', status: 'active', source: 'tools', brand: 'dwl', quadrant: null, created_at: ago(1), plan_started_at: ago(1), program_emails: true },
    { id: 'a3', email: 'new3@x.co', name: 'Bo', status: 'active', source: 'tools', brand: 'dwl', quadrant: null, created_at: ago(3), plan_started_at: ago(3), program_emails: true },
    { id: 'a2', email: 'new2@x.co', name: 'Cy', status: 'active', source: 'tools', brand: 'dwl', quadrant: null, created_at: ago(2), plan_started_at: ago(2), program_emails: true },
    { id: 'a9', email: 'old@x.co', name: 'Di', status: 'active', source: 'tools', brand: 'dwl', quadrant: null, created_at: ago(30), plan_started_at: ago(30), program_emails: true },
    { id: 'ax', email: 'off@x.co', name: 'Ed', status: 'active', source: 'tools', brand: 'dwl', quadrant: null, created_at: ago(1), plan_started_at: ago(1), program_emails: false },
    // In the Program emails: day 1 carries the box instead of a second email.
    { id: 'p1', email: 'prog@x.co', name: 'Flo', status: 'active', source: 'tools', brand: 'dwl', quadrant: 'explore', answers: {}, personal: {}, created_at: ago(1), plan_started_at: ago(1), program_emails: true }
  ],
  newpage_tools: [{ member_id: 'a3', tool: 'compass', data: { step: 2, values: ['Growth'] } }],
  newpage_tasks: [],
  newpage_progress: [],
  newpage_member_emails: [],
  newpage_leads: []
})

const sent = []
globalThis.fetch = async (url, opts) => {
  if (String(url).includes('resend')) { sent.push(JSON.parse(opts.body)); return new Response(JSON.stringify({ id: 'e' + sent.length }), { status: 200, headers: { 'content-type': 'application/json' } }) }
  throw new Error('unexpected fetch ' + url)
}

const { onboardContent, onboardEmail, onboardBox, onboardDueDay, ONBOARD_DAYS } = await import('../lib/newpage-onboarding.js')
const { toolsWelcomeEmail } = await import('../lib/newpage-emails.js')
const { memberDailyEmail } = await import('../lib/newpage-member-daily.js')

test('three getting-started emails, each pointing at the right place in the app', () => {
  assert.deepEqual(ONBOARD_DAYS, [1, 3, 5])
  const pip = onboardEmail({ day: 1, name: 'Ana Reyes', brand: 'dwl' })
  assert.equal(pip.subject, 'Meet Skaiy, your AI coach')
  assert.match(pip.html, /Hi Ana,/); assert.match(pip.html, /Getting started · 1 of 3/)
  assert.ok(pip.html.includes('https://dowithlife.com/app#coach'))
  assert.match(pip.html, /coaching, not therapy/)
  const cp = onboardEmail({ day: 3, name: 'Ana', brand: 'dwl' })
  assert.ok(cp.html.includes('/app#tools/compass')); assert.match(cp.html, /Start the Compass/)
  for (const n of ['Values', 'North Star', 'Calendar']) assert.ok(cp.html.includes(n), n)
  assert.match(onboardEmail({ day: 3, name: 'A', brand: 'dwl', compass: { step: 4 } }).html, /You’re on step 5, Strengths/)
  const done = onboardEmail({ day: 3, name: 'A', brand: 'dwl', compass: { step: 9, done: true } })
  assert.match(done.html, /already finished your Compass/); assert.ok(done.html.includes('/app#tools/report'))
  const tk = onboardEmail({ day: 5, name: 'A', brand: 'dwl' })
  assert.ok(tk.html.includes('/app#tools')); assert.match(tk.html, /Planner/); assert.match(tk.html, /human career coach/)
  assert.equal(onboardEmail({ day: 2, name: 'A' }), null)
  assert.equal(onboardContent(9), null)
})

test('Do With Life getting-started emails use its colours, not AI Career Coach’s', () => {
  const html = onboardEmail({ day: 1, name: 'A', brand: 'dwl', unsubscribe: 'https://dowithlife.com/api/newpage/optout?t=x' }).html
  assert.ok(!/#15203B/i.test(html), 'no AICC navy'); assert.match(html, /#FF6A13/i)
  assert.match(html, /Unsubscribe/)
  assert.ok(onboardEmail({ day: 1, name: 'A', brand: 'aicc' }).html.includes('/app#coach'))
})

test('only today’s onboarding email is due, never a backlog or a repeat', () => {
  const none = new Set()
  assert.equal(onboardDueDay(0, none), null)
  assert.equal(onboardDueDay(1, none), 1)
  assert.equal(onboardDueDay(2, none), 1, 'a missed run is caught up the next day')
  assert.equal(onboardDueDay(2, new Set(['onboard-1'])), null)
  assert.equal(onboardDueDay(3, none), 3)
  assert.equal(onboardDueDay(5, new Set(['onboard-1', 'onboard-3'])), 5)
  assert.equal(onboardDueDay(7, none), null)
})

test('the daily Program email carries the getting-started box on those days', () => {
  const box = onboardBox(1, { brand: 'dwl' })
  assert.match(box, /Getting started/); assert.match(box, /Meet Skaiy/)
  const h = memberDailyEmail({ day: 1, quadrant: 'explore', name: 'Jo', brand: 'dwl', gettingStarted: box }).html
  assert.ok(h.includes('Getting started') && h.indexOf('Getting started') < h.indexOf('Go gently'))
  assert.ok(!memberDailyEmail({ day: 1, quadrant: 'explore', name: 'Jo', brand: 'dwl' }).html.includes('Getting started'))
})

test('the welcome email links straight to Skaiy, the Compass and Your context', () => {
  const w = toolsWelcomeEmail({ name: 'Ana Reyes', link: 'https://dowithlife.com/app?t=abc', brand: 'dwl' }).html
  for (const h of ['?t=abc#coach', '?t=abc#tools/compass', '?t=abc#tools/context', '?t=abc#me']) assert.ok(w.includes(h), h)
  assert.match(w, /30-second tour/); assert.match(w, /three short notes/)
  assert.ok(!toolsWelcomeEmail({ name: 'A', link: 'https://x/app?t=1', hasPlan: true }).html.includes('#me"'), 'no check-in step when the quiz is done')
})

test('the cron sends getting started to new members not in the Program emails, once', async () => {
  const { default: handler } = await import('../api/newpage/followups.js')
  const run = async () => { let body; await handler({ method: 'GET', headers: { authorization: 'Bearer cron' } }, { status() { return this }, json(b) { body = b; return this }, end() { return this } }); return body }
  const r = await run()
  assert.equal(r.failed, 0, JSON.stringify(r))
  const to = e => sent.filter(s => [].concat(s.to).includes(e))
  assert.equal(to('new1@x.co')[0]?.subject, 'Meet Skaiy, your AI coach')
  assert.match(to('new1@x.co')[0].from, /Do With Life/)
  assert.match(to('new3@x.co')[0]?.html, /You’re on step 3, North Star/)
  assert.equal(to('new2@x.co')[0]?.subject, 'Meet Skaiy, your AI coach', 'day 2 catches up a missed day 1')
  assert.equal(to('old@x.co').length, 0); assert.equal(to('off@x.co').length, 0)
  // The Program member gets one email, their day 1, with the box in it.
  assert.equal(to('prog@x.co').length, 1); assert.match(to('prog@x.co')[0].html, /Getting started/)
  const kinds = db.rows('newpage_member_emails').map(r => `${r.member_id}:${r.kind}`).sort()
  assert.deepEqual(kinds, ['a1:onboard-1', 'a2:onboard-1', 'a3:onboard-3', 'p1:daily-1'])
  const before = sent.length
  await run()
  assert.equal(sent.length, before, 'nothing sent twice')
})
