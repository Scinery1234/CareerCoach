// The free kit for an email: what the screen promises is what arrives, their chat and tools stay open
// for a week, and nobody in trouble is asked for an email first. Runs the real endpoints.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { fakeSupabase } from './helpers/fake-supabase.js'

process.env.JWT_SECRET = 'test-secret'
process.env.SUPABASE_URL = 'http://supabase.test'; process.env.SUPABASE_SERVICE_KEY = 'k'; process.env.SUPABASE_ANON_KEY = 'k'
process.env.RESEND_API_KEY ||= 're_test'; process.env.STRIPE_SECRET_KEY ||= 'sk_test'; process.env.ANTHROPIC_API_KEY = 'sk-ant-test'
process.env.NEWPAGE_MEMORY_KEY ||= randomBytes(32).toString('base64')
process.env.NEXT_PUBLIC_URL = 'https://app.test'; process.env.FROM_EMAIL ||= 'hello@example.com'

const db = fakeSupabase({ newpage_members: [], newpage_content: [], newpage_leads: [], clients: [] })
globalThis.__fakeSupabase = db
const mails = []; let mailUp = true
const realFetch = globalThis.fetch
globalThis.fetch = async (url, opts) => {
  if (!String(url).startsWith('https://api.resend.com')) return realFetch(url, opts)
  if (!mailUp) return new Response(JSON.stringify({ name: 'internal_server_error', message: 'down' }), { status: 500, headers: { 'Content-Type': 'application/json' } })
  mails.push(JSON.parse(opts.body)); return new Response(JSON.stringify({ id: 'm' }), { status: 200, headers: { 'Content-Type': 'application/json' } })
}

const { default: demoApi } = await import('../api/newpage/demo.js')
const { default: leadApi } = await import('../api/newpage/lead.js')
const { default: app } = await import('../api/newpage/app.js')
const { default: authApi } = await import('../api/newpage/auth.js')
const { readToken, signJobAd } = await import('../lib/newpage-auth.js')
const { DEMO_NEEDS, JOB_FOCUS } = await import('../lib/newpage-demo-config.js')
const { guideById } = await import('../lib/newpage-kit-email.js')
const { KIT_DAYS, KIT_MESSAGES, SAY, kitOf, sayOf, openerOf } = await import('../content/kits.js')
const { NEEDS } = await import('../quiz-logic.js')

let ip = 0
const call = async (fn, body, headers = {}) => { const r = { code: 200, body: null, status(c) { r.code = c; return r }, json(b) { r.body = b; return r }, end() { return r } }; await fn({ method: 'POST', headers: { 'x-forwarded-for': `10.9.0.${++ip}`, ...headers }, socket: {}, body }, r); return r }
const start = async (need, source) => (await call(demoApi, { action: 'start', need, source })).body.session
const memberOf = s => db.rows('newpage_members').find(m => m.id === readToken(s, 'session').sub)
const kit = (token, extra) => call(leadApi, { token, optIn: true, intent: 'plan', brand: 'dwl', email: 'a@example.com', tz: 'Australia/Sydney', ...extra })
const days = m => (new Date(m.access_until) - new Date(m.created_at || Date.now())) / 864e5
const text = m => m.html.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')

test('every answer has a kit with the Compass, Skaiy, a plan and a guide that exists', () => {
  const all = [...NEEDS.filter(n => n.v !== 'job').map(n => [n.v]), ...Object.keys(JOB_FOCUS).map(f => ['job', f]), ['job']]
  for (const [need, focus] of all) {
    const k = kitOf(need, focus), at = `${need} ${focus || ''}`
    assert.ok(k, at)
    assert.ok(k.tools.some(t => t.id === 'compass') && k.tools.some(t => t.id === 'skaiy'), at)
    assert.equal(guideById(k.guide.id)?.title, k.guide.title, at)
    // One line each on a phone, so the email box stays on the screen.
    for (const t of [...k.tools, { title: k.guide.short, text: k.guide.text }, k.plan]) assert.ok(t.title.length <= 36 && t.text.length <= 42, `${at}: ${t.title} / ${t.text}`)
  }
  assert.equal(kitOf('nope'), null); assert.equal(kitOf('job', 'toString').name, 'Job Move Kit')
})

test('Skaiy opens the chat with the question the page asked', () => {
  for (const need of ['start', 'other']) assert.equal(DEMO_NEEDS[need].opener, openerOf(SAY[need]))
  for (const f of ['apply', 'interview']) { assert.equal(JOB_FOCUS[f].opener, openerOf(sayOf('job', f))); assert.deepEqual(JOB_FOCUS[f].starters, SAY[f].starters) }
})

test('an email opens the kit: a week with Skaiy and the tools, and one email with all of it', async () => {
  const values = ['Balance', 'Learning', 'Family', 'Creativity', 'Calm'], s = await start('direction', { values })
  assert.ok(Math.abs(days(memberOf(s)) - 1) < 0.01, 'a day before we have their email')
  const r = await kit(s, { answers: { need: 'direction' }, values })
  assert.equal(r.code, 200, JSON.stringify(r.body))
  const m = memberOf(s)
  assert.equal(m.demo_email, 'a@example.com'); assert.ok(Math.abs(days(m) - KIT_DAYS) < 0.01)
  assert.equal((await call(app, { action: 'me' }, { authorization: `Bearer ${s}` })).body.member.demo.caps.messages, KIT_MESSAGES)
  assert.equal(db.rows('newpage_leads').at(-1).quadrant, 'explore')

  const mail = mails.at(-1), t = text(mail)
  assert.equal(mail.subject, 'Your Compass is open, with step 1 started')
  for (const has of ['Balance, Learning, Family, Creativity and Calm', 'The Compass, steps 1 to 5', 'Steps 6 to 10 turn that into a direction and a plan. If you’d like all ten and your report now, they’re $1', 'Skaiy, your AI coach', 'Your 4-week plan', 'Questions for a career conversation', 'Do ten minutes of homework', 'Keep this email to yourself']) assert.ok(t.includes(has), has)
  for (const not of ['undefined', 'NaN', 'Retake the quiz', 'human coach', '$150']) assert.ok(!t.includes(not), not)
  assert.ok(!/\/book\b|\/join\b/.test(mail.html), 'no call and no sign-up pitch')
  // The buttons open their own chat and Compass, with no sign-in.
  const link = mail.html.match(/\/app\?t=([^"#]+)#tools\/compass"/)[1]
  assert.equal(readToken((await call(authApi, { action: 'verify', token: decodeURIComponent(link) })).body.session, 'session').sub, m.id)

  // Giving it again later never adds more time.
  const until = m.access_until; await kit(s, { answers: { need: 'direction' }, values })
  assert.equal(memberOf(s).access_until, until)
})

test('each answer gets its own kit, and words they typed are never put in an email', async () => {
  const want = { start: 'Ten tactics when you can’t start', other: 'Scripts for hard work conversations', recover: '13 11 14' }
  for (const [need, words] of Object.entries(want)) {
    assert.equal((await kit(await start(need), { email: `${need}@example.com`, answers: { need }, said: 'BUY MY THING http://spam.example' })).code, 200, need)
    assert.ok(text(mails.at(-1)).includes(words), need); assert.ok(!mails.at(-1).html.includes('spam.example'))
  }
  const made = signJobAd({ role: 'Operations Manager', company: 'Harbour Community', wants: [{ want: 'Budget reporting', why: 'Essential' }, { want: 'Two', why: '' }, { want: 'Three', why: '' }] })
  for (const [focus, words] of [['resume', 'Start my resume'], ['cover', 'Start my cover letter']]) {
    assert.equal((await kit(await start('job', { focus }), { answers: { need: 'job' }, focus, made, brand: 'aicc', email: `${focus}@example.com` })).code, 200, focus)
    assert.ok(text(mails.at(-1)).includes(words) && text(mails.at(-1)).includes('Budget reporting'), focus); assert.match(mails.at(-1).subject, /Harbour Community wants most/)
  }
})

test('if the email can’t be sent they still get in, and a made-up chat gets nothing', async () => {
  mailUp = false
  try { const s = await start('start'), r = await kit(s, { answers: { need: 'start' } }); assert.equal(r.code, 200); assert.equal(r.body.mailed, false); assert.ok(days(memberOf(s)) > 6.9) } finally { mailUp = true }
  const before = mails.length
  assert.equal((await kit('forged', { answers: { need: 'start' } })).code, 400)
  const s = await start('start'); memberOf(s).source = 'tools'
  assert.equal((await kit(s, { answers: { need: 'start' } })).code, 400, 'never a member’s account')
  assert.equal(mails.length, before)
})

test('saving a chat from inside it gives the same week', async () => {
  const s = await start('other')
  const r = await call(demoApi, { action: 'save_email', token: s, email: 'b@example.com' })
  assert.equal(r.code, 200); assert.equal(r.body.caps.messages, KIT_MESSAGES); assert.ok(days(memberOf(s)) > 6.9)
  assert.match(text(mails.at(-1)), /Your free chat stays open until \w+day \d+ \w+/)
})

test('we never suggest a direction: the Compass opens with their values and an empty list of ideas', async () => {
  const { VALUES, QUICK_VALUES, cleanValues } = await import('../content/values.js')
  assert.equal(VALUES.length, 45); assert.ok(QUICK_VALUES.every(v => VALUES.includes(v)) && new Set(QUICK_VALUES).size === QUICK_VALUES.length)
  for (const bad of [null, ['Calm'], ['Calm', 'Calm', 'Care', 'Fun', 'Home'], ['Calm', 'Care', 'Fun', 'Home', 'toString'], ['Calm', 'Care', 'Fun', 'Home', 7]]) assert.equal(cleanValues(bad), null)
  const five = ['Nature', 'Peace', 'Learning', 'Family', 'Fun'], s = await start('direction', { values: five })
  const get = async body => (await call(app, body, { authorization: `Bearer ${s}` })).body
  const c = (await get({ action: 'tool_get', tool: 'compass' })).data
  assert.deepEqual(c.values, five); assert.deepEqual(c.ideas, []); assert.equal(c.step, 0)
  const me = await get({ action: 'me', home: true })
  assert.match(me.messages.at(-1).content, /Nature, Peace, Learning, Family and Fun/); assert.deepEqual(me.member.demo.starters, five)
  assert.match(DEMO_NEEDS.direction.lead, /Never suggest a career, job, field or direction yourself/)
})

test('the quiz gives something to try for every first answer, before it asks for an email', async () => {
  const { FIRST, firstOf } = await import('../content/kits.js')
  const keys = { start: [['start'], SAY.start], other: [['other'], SAY.other], apply: [['job', 'apply'], SAY.apply], interview: [['job', 'interview'], SAY.interview] }
  for (const [k, [[need, focus], say]] of Object.entries(keys)) {
    // Every starter with its own words is one we really show, spelled the same way.
    for (const said of Object.keys(FIRST[k]).filter(x => x !== 'any')) assert.ok(say.starters.includes(said), `${k}: ${said}`)
    for (const said of [...(say.starters || []), 'my own words', '', undefined, 'toString']) {
      const f = firstOf(need, focus, said)
      assert.ok(f?.title && f.title.length <= 40 && f.text.length <= 215, `${k} ${said}: ${f?.title} ${f?.text.length}`)
    }
  }
  // Knowing what you want but not starting isn't always about a job, so nothing here says it is.
  assert.doesNotMatch(JSON.stringify([SAY.start, FIRST.start]), /\b(jobs?|appl(y|ying|ication)|resume|interview|employer|role)\b/i)
  const five = ['Nature', 'Peace', 'Learning', 'Family', 'Fun']
  assert.match(firstOf('direction', null, '', five).text, /^Nature, Peace, Learning, Family and Fun\. /)
  // A setback gets support first, and a pasted ad already has its own answer.
  for (const a of [['recover', 'charge'], ['job', 'resume'], ['job', 'cover'], ['direction', null, '', []]]) assert.equal(firstOf(...a), null, a.join(' '))
})
