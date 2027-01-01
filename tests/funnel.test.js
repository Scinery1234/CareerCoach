// The emails from Vik: free Compass, then the $1 one, then a call, then the program (lib/newpage-funnel.js).
// One email a day at most, nothing untrue for the person reading it, and none for anyone having a hard time.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { fakeSupabase } from './helpers/fake-supabase.js'

Object.assign(process.env, { JWT_SECRET: 'test-secret', SUPABASE_URL: 'http://supabase.test', SUPABASE_SERVICE_KEY: 'k', SUPABASE_ANON_KEY: 'k', RESEND_API_KEY: 're_test', CRON_SECRET: 'cron', NEWPAGE_DAILY_AI: 'off', FROM_EMAIL: 'hello@example.com', DWL_FROM_EMAIL: 'hello@dowithlife.com', NEXT_PUBLIC_URL: 'https://app.test' })
process.env.NEWPAGE_MEMORY_KEY ||= randomBytes(32).toString('base64')
const db = globalThis.__fakeSupabase = fakeSupabase({ newpage_members: [], newpage_content: [], newpage_leads: [], newpage_tools: [], newpage_usage: [] })
const { default: cron } = await import('../api/newpage/followups.js')
const { funnelEmail, FUNNEL_DAYS } = await import('../lib/newpage-funnel.js')
const { kitEmail } = await import('../lib/newpage-kit-email.js')
const { nextStart, startDate } = await import('../content/start-dates.js')
const { readToken } = await import('../lib/newpage-auth.js')

let mails = []
globalThis.fetch = async (url, o) => { assert.match(String(url), /resend/); mails.push(JSON.parse(o.body)); return new Response(JSON.stringify({ id: 'm' }), { status: 200, headers: { 'content-type': 'application/json' } }) }
const DAY = 864e5, HOUR = 36e5, text = m => m.html.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ')
const clear = () => { mails = []; for (const t of ['newpage_members', 'newpage_leads', 'newpage_tools', 'newpage_usage']) db.rows(t).length = 0 }
let n = 0
// Someone who gave their email `day` days ago, with the free chat that came with it.
function person(day, { need = 'direction', brand = 'dwl', step = 0, done = false, bought = false, chat = true, until } = {}) {
  const id = `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`, email = `p${n}@example.com`, at = new Date(Date.now() - day * DAY - 2 * HOUR).toISOString()
  db.rows('newpage_leads').push({ id: 'l' + n, email, quadrant: need === 'recover' ? 'recharge' : 'explore', answers: { need, values: ['Calm', 'Care', 'Fun', 'Family', 'Learning'] }, personal: {}, source: { brand }, created_at: at, last_followup_day: day - 1, unsubscribe_token: 'tok' + n, superseded: false, opt_in: true, struggling: false, unsubscribed_at: null })
  if (chat) {
    db.rows('newpage_members').push({ id, email: `demo-${n}@demo.test`, demo_email: email, source: 'demo', status: 'active', created_at: at, access_until: until || new Date(new Date(at).getTime() + (bought ? 30 : 7) * DAY).toISOString() })
    db.rows('newpage_tools').push({ member_id: id, tool: 'compass', data: { v: 3, step, done, values: ['Calm'] } })
    if (bought) db.rows('newpage_usage').push({ member_id: id, month: 'once', kind: 'pass_compass', count: 1 })
  }
  return { id, email }
}
const run = async () => { const r = { status(c) { r.code = c; return r }, json(b) { r.body = b; return r }, end() { return r } }; await cron({ method: 'GET', headers: { authorization: 'Bearer cron' } }, r); assert.equal(r.body.failed, 0); return mails }
const one = async (day, o) => { clear(); const p = person(day, o); const m = await run(); assert.equal(m.length, 1, `day ${day}: one email`); return { ...m[0], id: p.id } }
const VIK = /^Vik from Do With Life <hello@dowithlife\.com>$/

test('each one replaces that day’s email, comes from Vik, and opens their own Compass', async () => {
  const two = await one(2); assert.equal(two.subject, 'The value that’s missing'); assert.match(two.from, VIK); assert.match(text(two), /Hi, .* Vik /)
  const link = two.html.match(/href="https:\/\/dowithlife\.com\/app\?t=([^"#&]+)#tools\/compass"/)[1]; assert.equal(readToken(decodeURIComponent(link), 'chatlink').sub, two.id)
  assert.match(two.html, /unsubscribe\?t=tok/); assert.match(two.headers['List-Unsubscribe'], /unsubscribe/)
  const six = await one(6); assert.match(six.subject, /^Your free week ends on \w+day \d+ \w+$/); assert.match(text(six), /For \$1 you can keep it open for 30 days/); assert.match(six.html, /&offer=1#tools\/compass/)
  const last = await one(13); assert.equal(last.subject, `The next start is ${startDate(nextStart())}`); assert.match(text(last), /It’s \$250, and if it isn’t for you, tell me within 7 days of paying/); assert.match(last.html, /program\.dowithlife\.com/)
})

test('day 4 matches how far they’ve got', async () => {
  const none = await one(4); assert.equal(none.subject, 'One step is enough'); assert.match(none.html, /youtube\.com\/watch\?v=WD440CY2Vs0/)
  const some = await one(4, { step: 2 }); assert.match(text(some), /up to step 3 of the Compass, North Star/); assert.match(text(some), /Do step 3/)
  const half = await one(4, { step: 5 }); assert.equal(half.subject, 'You’ve done the first half'); assert.match(text(half), /\$1, with your report/)
  const past = await one(4, { step: 6, bought: true }); assert.match(text(past), /up to step 7/); assert.ok(!/\$1/.test(text(past)))
  const done = await one(4, { step: 9, done: true, bought: true }); assert.ok(!VIK.test(done.from), 'finished: the usual email instead')
})

test('buying the Compass stops the $1 emails, and the program one still goes', async () => {
  const six = await one(6, { bought: true, step: 6 }); assert.ok(!VIK.test(six.from)); assert.ok(!/\$1\b/.test(text(six)))
  assert.match((await one(13, { bought: true, step: 9, done: true })).subject, /^The next start is/)
})

test('a setback, AI Career Coach and older answers never get them, and a lost chat is never linked', async () => {
  for (const o of [{ need: 'recover' }, { brand: 'aicc' }, { need: null }]) for (const day of FUNNEL_DAYS) assert.ok(!VIK.test((await one(day, o)).from), `${JSON.stringify(o)} day ${day}`)
  for (const day of [2, 4, 6]) assert.ok(!VIK.test((await one(day, { chat: false })).from), `no chat, day ${day}`)
  const kit = kitEmail({ need: 'recover', quadrant: 'recharge', token: 't', link: 'l', until: new Date(), brand: 'dwl' }); assert.ok(!/\$1\b/.test(text(kit))); assert.ok(!kit.fromVik)
})

test('people who came for something else aren’t told about values they never picked', async () => {
  for (const need of ['start', 'job', 'other']) {
    for (const day of [2, 4]) assert.ok(!VIK.test((await one(day, { need })).from), `${need} day ${day}`)
    const six = text(await one(6, { need })); assert.match(six, /The Compass is ten short steps/); assert.ok(!/Your Compass closes/.test(six))
  }
})

test('the call email waits until there are times to offer', () => {
  const lead = { answers: { need: 'direction' }, source: { brand: 'dwl' }, unsubscribe_token: 't' }
  assert.equal(funnelEmail({ day: 9, lead, call: '' }), null)
  const m = funnelEmail({ day: 9, lead, call: 'https://calendly.com/x/15' }); assert.equal(m.subject, 'Want to talk it through?'); assert.match(m.html, /calendly\.com\/x\/15/)
})

test('on the other days the $250 waits its turn, and a tip never points at a closed chat', async () => {
  for (const day of [1, 3, 5, 7]) { const m = text(await one(day)); assert.ok(!/See the program|four weeks with a human coach|\$250/.test(m), `day ${day}`) }
  assert.match((await one(3)).html, /dowithlife\.com\/app\?t=/)
  const after = await one(10); assert.ok(!/\/app\?t=/.test(after.html)); assert.ok(!/With Do With Life:/.test(text(after)))
  assert.match(text(await one(21)), /See the program/); assert.match(text(await one(3, { brand: 'dwl', need: 'recover' })), /See the program/)
})

test('if the sender runs late, it says the week has ended rather than a date that’s gone', () => {
  const now = Date.now(), lead = { answers: { need: 'direction' }, source: { brand: 'dwl' }, unsubscribe_token: 't' }
  const m = funnelEmail({ day: 6, lead, chat: { access_until: new Date(now - HOUR).toISOString() }, link: 'l', now }); assert.equal(m.subject, 'Your free week has ended'); assert.match(text(m), /\$1 opens it again for 30 days/)
})

test('the first email is a short note from Vik, with the rest of the kit under it', () => {
  const m = kitEmail({ need: 'direction', values: ['Calm', 'Care', 'Fun'], quadrant: 'explore', token: 't', link: 'l', until: new Date(), brand: 'dwl' }), t = text(m)
  assert.ok(m.fromVik); assert.ok(t.indexOf('Calm, Care and Fun') < t.indexOf('Also in your kit')); assert.equal((t.match(/Open my Compass/g) || []).length, 1); assert.match(t, /1\. Skaiy, your AI coach/)
  assert.ok(!kitEmail({ need: 'direction', values: ['Calm', 'Care'], quadrant: 'explore', token: 't', link: 'l', until: new Date(), brand: 'aicc' }).fromVik)
})

test('joining the program with the same email brings the Compass and reports across, and nothing else', async () => {
  const { carryCompass } = await import('../lib/newpage-payments.js')
  clear(); const p = person(5, { step: 7, bought: true }), me = '11111111-1111-4111-8111-111111111111'
  db.rows('newpage_docs').push({ id: 'd1', member_id: p.id, kind: 'report', title: 'My report', content: { sections: [] }, created_at: new Date().toISOString() }, { id: 'd2', member_id: p.id, kind: 'cover', title: 'A letter', content: {}, created_at: new Date().toISOString() })
  db.rows('newpage_members').push({ id: me, email: p.email, source: 'purchase', status: 'active' })
  assert.equal(await carryCompass(p.email), true)
  assert.equal(db.rows('newpage_tools').find(t => t.member_id === me).data.step, 7); assert.deepEqual(db.rows('newpage_docs').filter(d => d.member_id === me).map(d => d.title), ['My report'])
  // The free chat is still its own, so whoever has it open isn't inside the new account.
  assert.equal(db.rows('newpage_members').find(m => m.id === p.id).source, 'demo')
  // One they've since worked on in their account is never written over.
  db.rows('newpage_tools').find(t => t.member_id === me).data = { step: 9 }; assert.equal(await carryCompass(p.email), false); assert.equal(db.rows('newpage_tools').find(t => t.member_id === me).data.step, 9)
  assert.equal(await carryCompass('nobody@example.com'), false)
  clear(); person(13, { step: 2 }); assert.match(text((await run())[0]), /Join with this email address and your Compass comes with you/)
})
