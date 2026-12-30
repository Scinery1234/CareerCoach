// The daily emails for the four weeks: right content for each day and result, the trial only
// for people who haven't joined, members' progress, the personal line, and the cron.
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
    { id: 'm1', email: 'mem@x.co', name: 'Mo Lee', status: 'active', source: 'tools', brand: 'dwl', quadrant: 'explore', answers: {}, personal: {}, plan_started_at: ago(3), program_emails: true },
    { id: 'm2', email: 'off@x.co', name: 'Off', status: 'active', source: 'tools', brand: 'dwl', quadrant: 'explore', plan_started_at: ago(3), program_emails: false }
  ],
  newpage_tools: [{ member_id: 'm1', tool: 'compass', data: { step: 2, values: ['Growth'] } }],
  newpage_tasks: [{ member_id: 'm1', title: 'Coffee chat', done: false, due: '2000-01-01' }],
  newpage_progress: [],
  newpage_member_emails: [],
  newpage_leads: [
    { id: 'l1', email: 'lead@x.co', name: 'Ana', quadrant: 'recharge', answers: {}, personal: { block: 'time' }, source: { brand: 'dwl' }, created_at: ago(2), last_followup_day: 1, unsubscribe_token: 'tok1', superseded: false, opt_in: true, struggling: false, unsubscribed_at: null },
    { id: 'l2', email: 'mem@x.co', name: 'Mo', quadrant: 'explore', answers: {}, personal: {}, source: { brand: 'dwl' }, created_at: ago(5), last_followup_day: 0, unsubscribe_token: 'tok2', superseded: false, opt_in: true, struggling: false, unsubscribed_at: null },
    { id: 'l3', email: 'late@x.co', name: 'Lu', quadrant: 'launch', answers: {}, personal: {}, source: { brand: 'dwl' }, created_at: ago(36), last_followup_day: 28, unsubscribe_token: 'tok3', superseded: false, opt_in: true, struggling: false, unsubscribed_at: null }
  ]
})

// Every email the cron sends goes to this list instead of Resend.
const sent = []
globalThis.fetch = async (url, opts) => {
  if (String(url).includes('resend')) { sent.push(JSON.parse(opts.body)); return new Response(JSON.stringify({ id: 'e' + sent.length }), { status: 200, headers: { 'content-type': 'application/json' } }) }
  throw new Error('unexpected fetch ' + url)
}

const { dailyEmail, dailyTopic, progressLine, cleanLine, writePersonalLine, lineFacts, SERIES_DAYS, PITCH_DAYS } = await import('../lib/newpage-daily.js')
const { QUADRANTS } = await import('../quiz-logic.js')
const { DAILY, CHECKIN } = await import('../content/daily.js')
const HIDDEN = /resume|cover letter|interview|linkedin|chrome extension|job alert|scholarship|new page|\$500|1:1/i
const text = h => h.replace(/<[^>]+>/g, ' ')

test('every result has an email for each of the 28 days, in Do With Life wording', () => {
  for (const q of Object.keys(QUADRANTS)) {
    assert.equal(DAILY[q].length, 4, q)
    for (const wk of DAILY[q]) assert.deepEqual(Object.keys(wk), ['2', '3', '4', '5', '6'])
    assert.equal(CHECKIN[q].length, 4)
    const subjects = new Set()
    for (let day = 1; day <= SERIES_DAYS; day++) {
      for (const member of [false, true]) {
        const m = dailyEmail({ day, quadrant: q, name: 'Ana Lee', member, token: 't', brand: 'dwl' })
        assert.ok(m && m.subject && m.html.includes('Hi Ana,'), `${q} day ${day}`)
        assert.ok(!HIDDEN.test(text(m.html)) && !HIDDEN.test(m.subject), `${q} day ${day} mentions a hidden feature`)
        assert.ok(!/aicareercoach|\{first\}|undefined/.test(m.html), `${q} day ${day}`)
        if (member) assert.ok(!/\/join|free 7 days|free for 7/i.test(m.html), `${q} day ${day}: no trial for members`)
      }
      subjects.add(dailyEmail({ day, quadrant: q, name: 'Ana', brand: 'dwl' }).subject)
    }
    assert.equal(subjects.size, SERIES_DAYS, `${q}: a different subject every day`)
  }
  assert.equal(dailyEmail({ day: 0, quadrant: 'explore', brand: 'dwl' }), null)
  assert.equal(dailyEmail({ day: 29, quadrant: 'explore', brand: 'dwl' }), null)
})

test('the days follow the week: start, small steps, check-in, and the retake at the end', () => {
  assert.equal(dailyTopic('recharge', 1).kind, 'start')
  assert.equal(dailyTopic('recharge', 8).kind, 'week')
  assert.equal(dailyTopic('recharge', 8).subject, `Week 2: ${QUADRANTS.recharge.weeks[1].title}`)
  assert.equal(dailyTopic('recharge', 10).subject, DAILY.recharge[1][3].s)
  assert.equal(dailyTopic('recharge', 14).kind, 'checkin')
  assert.equal(dailyTopic('recharge', 28).kind, 'end')
  const week2 = dailyEmail({ day: 8, quadrant: 'unstick', name: 'Jo', brand: 'dwl' }).html
  for (const s of QUADRANTS.unstick.weeks[1].steps) assert.ok(text(week2).includes(s.split(':')[0]), s.slice(0, 30))
  const check = dailyEmail({ day: 7, quadrant: 'launch', name: 'Jo', brand: 'dwl' }).html
  assert.ok(check.includes(CHECKIN.launch[0].replace(/’/g, '’')) && check.includes(QUADRANTS.launch.weeks[1].title))
  assert.ok(dailyEmail({ day: 28, quadrant: 'launch', name: 'Jo', brand: 'dwl' }).html.includes('dowithlife.com/quiz'))
})

test('Do With Life offers the program once a day: a quiet line, or the full box on check-in days and day 3', () => {
  const count = (h, s) => h.split(s).length - 1
  for (const quadrant of Object.keys(QUADRANTS)) for (let day = 1; day <= SERIES_DAYS; day++) {
    const h = dailyEmail({ day, quadrant, name: 'Jo', brand: 'dwl' }).html, full = PITCH_DAYS.includes(day), at = `${quadrant} day ${day}`
    assert.equal(h.includes('Do your four weeks with a human coach'), full, at)
    assert.equal(h.includes('Want a human coach for this?'), !full, at)
    assert.equal(count(h, 'href="https://program.dowithlife.com/"'), 1, `${at}: one offer`)
    assert.equal(count(h, 'dowithlife.com/join'), full ? 1 : 0, at)
    assert.ok(!/free 7 days|free for 7|\/book"|\$150/.test(h), `${at}: no trial and no separate session`)
    assert.equal(h.includes('$250 for four weeks. Full refund in the first 7 days.'), full, at)
    assert.equal(h.includes('That’s what the program is for.'), day === 28, at)
    assert.ok(!dailyEmail({ day, quadrant, name: 'Jo', member: true, brand: 'dwl' }).html.includes('program.dowithlife.com'), `${at}: no offer for members`)
  }
})

test('AI Career Coach still offers the trial, with a session under it', () => {
  for (let day = 1; day <= SERIES_DAYS; day++) {
    const h = dailyEmail({ day, quadrant: 'explore', name: 'Jo', brand: 'aicc' }).html
    assert.equal(h.includes('Start your free 7 days'), PITCH_DAYS.includes(day), `day ${day}`)
    assert.ok(/example\.org\/book"/.test(h) && !/program\.dowithlife|with a human coach</.test(h), `day ${day}`)
  }
  assert.ok(dailyEmail({ day: 4, quadrant: 'explore', name: 'Jo', brand: 'aicc' }).html.includes('Try it free for 7 days'))
})

test('it uses what they told us: what is in the way on day 2, their situation on day 1', () => {
  assert.ok(dailyEmail({ day: 2, quadrant: 'unstick', name: 'Jo', personal: { block: 'time' }, brand: 'dwl' }).html.includes('You said time is most in the way'))
  assert.ok(dailyEmail({ day: 1, quadrant: 'explore', name: 'Jo', answers: { sit: 'returning' }, brand: 'dwl' }).html.includes('skills you gained during your break'))
})

test('members see where they are in the app, with a link to the right place', () => {
  assert.equal(progressLine('tool:compass', { compassStep: 2 }), 'You’re on step 3 of 10 in the Compass: North Star.')
  assert.match(progressLine('tool:compass', { compassStep: null }), /haven’t opened the Compass/)
  assert.match(progressLine('tool:compass', { compassDone: true, compassStep: 9 }), /finished the Compass/)
  assert.match(progressLine('tool:planner', { dueToday: 2, openTasks: 3 }), /2 things due today/)
  const h = dailyEmail({ day: 2, quadrant: 'explore', name: 'Jo', member: true, progress: { compassStep: 0 }, brand: 'dwl' }).html
  assert.ok(h.includes('dowithlife.com/app#tools/compass') && h.includes('step 1 of 10'))
})

test('the personal line is checked, and left out if it is off or the model fails', async () => {
  assert.equal(cleanLine('  You picked rest first, and that takes some nerve. '), 'You picked rest first, and that takes some nerve.')
  for (const bad of ['Hi Ana, great job', 'Wow!', 'Rest first — always.', 'As an AI I think', 'x '.repeat(40), '']) assert.equal(cleanLine(bad), '', bad)
  const facts = lineFacts({ quadrant: 'unstick', day: 3, answers: { sit: 'employed' }, personal: { block: 'time', time: 'soon' } })
  assert.match(facts, /Unstick/); assert.match(facts, /Day 3 of 28/); assert.match(facts, /employed/); assert.match(facts, /Time/); assert.match(facts, /3 to 6 months/)
  let args
  assert.equal(await writePersonalLine(facts, { ask: async a => { args = a; return { line: 'You’ve said time is tight, so today’s step fits in ten minutes.' } } }), 'You’ve said time is tight, so today’s step fits in ten minutes.')
  assert.equal(args.think, false); assert.match(args.model, /haiku/); assert.ok(args.maxTokens <= 200)
  assert.equal(await writePersonalLine(facts, { ask: async () => { throw new Error('down') } }), '')
  assert.equal(await writePersonalLine(facts), '', 'no key, no call')
  const h = dailyEmail({ day: 3, quadrant: 'unstick', name: 'Jo', personalLine: 'A line for you.', brand: 'dwl' }).html
  assert.ok(h.indexOf('A line for you.') > h.indexOf('Hi Jo,'))
})

test('the cron: today’s email for leads and members, never twice, members never as leads', async () => {
  const { default: handler } = await import('../api/newpage/followups.js')
  const run = async () => {
    let body
    await handler({ method: 'GET', headers: { authorization: 'Bearer cron' } }, { status() { return this }, json(b) { body = b; return this }, end() { return this } })
    return body
  }
  const r = await run()
  assert.deepEqual([r.leads, r.members, r.failed], [2, 1, 0], JSON.stringify(r))
  const to = e => sent.filter(s => [].concat(s.to).includes(e))
  // The lead on day 2 gets day 2, with the trial.
  assert.equal(to('lead@x.co')[0].subject, DAILY.recharge[0][2].s)
  assert.match(to('lead@x.co')[0].html, /program\.dowithlife\.com/)
  assert.match(to('lead@x.co')[0].from, /Do With Life <hello@dowithlife\.com>/)
  // The member gets their day 3 from when their plan started, with progress and no trial.
  const mem = to('mem@x.co')
  assert.equal(mem.length, 1, 'a member gets one email, not the lead one too')
  const { memberTopic } = await import('../lib/newpage-member-daily.js')
  assert.equal(mem[0].subject, memberTopic('explore', 3).subject, 'members follow the Program in their app')
  assert.ok(!/\/join|program\.dowithlife/.test(mem[0].html))
  assert.equal(to('off@x.co').length, 0, 'opted out')
  // After the 28 days, the day 35 email.
  assert.equal(to('late@x.co').length, 1)
  assert.equal(db.rows('newpage_leads').find(l => l.id === 'l3').last_followup_day, 35)
  // Again the same day: nothing more.
  const again = await run()
  assert.deepEqual([again.leads, again.members], [0, 0])
})

test('an insight in roughly every second email, with its source, matched to the day', async () => {
  const { insightFor, INSIGHTS } = await import('../content/insights.js')
  for (const q of Object.keys(QUADRANTS)) {
    const days = Array.from({ length: SERIES_DAYS }, (_, i) => i + 1).filter(d => insightFor(q, d))
    assert.deepEqual(days, [2, 4, 6, 9, 11, 13, 16, 18, 20, 23, 25, 27], q)
    const ids = days.map(d => insightFor(q, d).id)
    assert.equal(new Set(ids).size, ids.length, `${q}: no insight twice in one series`)
    const m = dailyEmail({ day: 4, quadrant: q, name: 'Ana', token: 't', brand: 'dwl' })
    assert.ok(text(m.html).includes(insightFor(q, 4).source), q)
    assert.ok(!dailyEmail({ day: 3, quadrant: q, name: 'Ana', token: 't', brand: 'dwl' }).html.includes('From the research'), `${q} day 3 has none`)
  }
  for (const I of Object.values(INSIGHTS)) {
    assert.ok(I.text && I.source && ['story', 'research', 'model', 'try', 'number', 'quote'].includes(I.kind))
    assert.ok(!/[—–] |\s[—–]\s/.test(I.text), 'no dashes as punctuation')
    assert.ok(I.text.split(/\s+/).length <= 75, `${I.source}: short`)
  }
  assert.ok(insightFor('explore', 35) && insightFor('explore', 42))
})
