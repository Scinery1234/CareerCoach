import { test } from 'node:test'
import assert from 'node:assert/strict'

process.env.JWT_SECRET = 'test-secret'
process.env.SUPABASE_URL = 'http://supabase.test'
process.env.SUPABASE_SERVICE_KEY = 'k'
process.env.SUPABASE_ANON_KEY = 'k'

const { cleanUploads, UPLOAD_LIMIT, UPLOAD_CHARS } = await import('../lib/newpage-context.js')
const { coachSystem } = await import('../lib/newpage-coach.js')
const { sessionList, compassSummary } = await import('../api/newpage/members.js')

const ID = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const member = { id: 'm1', email: 'a@b.co', name: 'Sam Lee', quadrant: 'explore', source: 'tools' }

test('uploaded documents keep only well-formed entries, within the limits', () => {
  const files = [
    { id: ID(1), name: '  Job   ad.pdf ', text: 'Senior analyst role', at: '2026-12-01T00:00:00Z' },
    { id: 'not-an-id', name: 'x', text: 'y' },
    { id: ID(2), name: 'empty', text: '   ' },
    { id: ID(3), name: '', text: 'x'.repeat(UPLOAD_CHARS + 50) },
    ...Array.from({ length: 10 }, (_, i) => ({ id: ID(10 + i), name: `f${i}`, text: 'ok' }))
  ]
  const out = cleanUploads({ files })
  assert.equal(out.length, UPLOAD_LIMIT)
  assert.equal(out[0].name, 'Job ad.pdf')
  assert.equal(out[1].name, 'Document')
  assert.equal(out[1].text.length, UPLOAD_CHARS)
  assert.deepEqual(cleanUploads(null), [])
  assert.deepEqual(cleanUploads({ files: 'nope' }), [])
})

test('Skaiy invites a resume upload only when there is none, and never in the demo', () => {
  const base = { member, tasks: [], memory: [] }
  assert.match(coachSystem(base), /Upload your resume/)
  assert.doesNotMatch(coachSystem({ ...base, resume: 'Ten years in retail.' }), /Upload your resume/)
  assert.doesNotMatch(coachSystem({ ...base, demo: true }), /Upload your resume/)
})

test('Skaiy sees the other documents, shortened, as member text', () => {
  const s = coachSystem({ member, tasks: [], memory: [], resume: 'CV', uploads: [{ name: 'Review.docx', text: 'Strong stakeholder work. ' + 'z'.repeat(5000) }] })
  assert.match(s, /Other documents they uploaded/)
  assert.match(s, /<member>Review\.docx: Strong stakeholder work/)
  assert.ok(!s.includes('z'.repeat(2500)), 'each document is shortened')
})

test('sessions list the upcoming ones first, with the member’s focus note', () => {
  const now = Date.parse('2026-12-14T00:00:00Z')
  const rows = [
    { id: 'a', date: '2026-11-02', start_time: '10:00:00', status: 'confirmed', notes: 'Their focus: an old one' },
    { id: 'b', date: '2026-12-20', start_time: '14:00:00', status: 'confirmed', notes: 'Booked in the member app' },
    { id: 'c', date: '2026-12-16', start_time: '09:00:00', status: 'confirmed', notes: 'Their focus: choosing between two offers' }
  ]
  const list = sessionList(rows, now)
  assert.deepEqual(list.map(s => s.id), ['c', 'b', 'a'])
  assert.equal(list[0].focus, 'choosing between two offers')
  assert.equal(list[0].time, '09:00')
  assert.equal(list[1].focus, '')
  assert.equal(list[2].upcoming, false)
})

test('the coach’s Compass summary is empty until something is filled in', () => {
  assert.equal(compassSummary(null), null)
  assert.equal(compassSummary({ step: 2 }), null)
  const c = compassSummary({ values: ['Fairness'], needs: { hours: '30', mode: 'From home' }, strengths: { know: ['Excel'] } }, '2026-12-01')
  assert.deepEqual(c.values, ['Fairness'])
  assert.deepEqual(c.needs, { hours: '30', mode: 'Remote' })
  assert.deepEqual(c.strengths.know, ['Excel'])
  assert.equal(c.updatedAt, '2026-12-01')
})

test('Skaiy points someone without a direction to the Compass, wherever they are with it', async () => {
  const { compassNudge } = await import('../lib/newpage-coach.js')
  const { cleanCompass } = await import('../lib/newpage-tools.js')
  assert.match(compassNudge(null), /suggest the Compass/)
  assert.match(compassNudge(cleanCompass({ step: 3, values: ['Care'] })), /step 4 \(What I need\)/)
  assert.match(compassNudge(cleanCompass({ step: 9, done: true, first: 'Care coordinator' })), /finished the Compass/)
  const base = { member, tasks: [], memory: [], resume: 'CV' }
  assert.match(coachSystem(base), /suggest the Compass/)
  assert.doesNotMatch(coachSystem({ ...base, coach: 'clarity' }), /suggest the Compass/)
  assert.doesNotMatch(coachSystem({ ...base, demo: true }), /suggest the Compass \(Tools, The Compass\)/)
})

test('the test demo has 200 messages over 14 days, and only test-demo members get it', async () => {
  const { TEST_DEMO, demoCaps, isTestDemo, DEMO } = await import('../lib/newpage-demo-config.js')
  assert.equal(TEST_DEMO.caps.messages, 200)
  assert.equal(TEST_DEMO.hours, 14 * 24)
  const test = { source: 'demo', demo_code: TEST_DEMO.marker }
  assert.ok(isTestDemo(test))
  assert.equal(demoCaps(test).messages, 200)
  assert.equal(demoCaps({ source: 'demo', demo_code: 'FRIENDS' }).messages, DEMO.caps.messages)
  assert.ok(!isTestDemo({ source: 'tools', demo_code: TEST_DEMO.marker }))
})

test('testers are kept apart from invite codes, and each email maps to one test demo', async () => {
  const { isTesterRow, testerDemoEmail, TESTER_PREFIX } = await import('../lib/newpage-demo.js')
  assert.ok(isTesterRow({ code: TESTER_PREFIX + 'a@b.co' }))
  assert.ok(!isTesterRow({ code: 'FRIENDS' }))
  assert.equal(testerDemoEmail('Tess@Example.com'), testerDemoEmail('tess@example.com'))
  assert.notEqual(testerDemoEmail('a@b.co'), testerDemoEmail('c@d.co'))
  assert.ok(!testerDemoEmail('tess@example.com').includes('tess'), 'the real email is not on the demo member')
})
