// The members' sequence: it follows the Program in their app, day by day, and what they've ticked off.
import test from 'node:test'
import assert from 'node:assert/strict'

process.env.NEXT_PUBLIC_URL = 'https://example.org'
const { memberDailyEmail, memberTopic, dayPlan, memberDueDay, memberLineFacts, MEMBER_DAYS, AFTER_DAYS } = await import('../lib/newpage-member-daily.js')
const { PROGRAM } = await import('../content/program-content.js')
const { featureOn } = await import('../features.js')
const HIDDEN = /resume|cover letter|interview|linkedin|chrome extension|job alert|scholarship|new page|\$500|1:1/i
const text = h => h.replace(/<[^>]+>/g, ' ')

test('the in-app Program is about exploring and deciding: no job-search tasks, readings or templates', () => {
  for (const [q, weeks] of Object.entries(PROGRAM)) weeks.forEach((w, wi) => {
    const all = [w.title, w.goal, w.reflect, ...w.deliverables, ...w.tasks.map(t => t.text), ...w.templates.map(t => t.text), ...w.lessons.flatMap(l => [l.title, ...l.body])]
    for (const t of all) assert.ok(!HIDDEN.test(t), `${q} week ${wi + 1}: ${t.slice(0, 80)}`)
    for (const t of w.tasks) {
      if (t.tool) assert.ok(featureOn(t.tool), `${q} week ${wi + 1} uses a hidden tool: ${t.tool}`)
      if (t.coach) assert.ok(featureOn(t.coach), `${q} week ${wi + 1} uses a hidden focus: ${t.coach}`)
    }
  })
})

test('every task in every week gets its own day, and readings and templates are spread over the week', () => {
  for (const [q, weeks] of Object.entries(PROGRAM)) weeks.forEach((w, wi) => {
    const covered = [2, 3, 4, 5, 6].flatMap(d => dayPlan(w, d).tasks)
    assert.deepEqual(covered, w.tasks.map((_, i) => i), `${q} week ${wi + 1}`)
    assert.deepEqual([2, 3, 4].map(d => dayPlan(w, d).lesson?.id), w.lessons.map(l => l.id))
  })
})

test('a different email every day for 28 days, then 35, 42 and 56, with no trial and links into the app', () => {
  for (const q of Object.keys(PROGRAM)) {
    const subjects = new Set()
    for (const day of [...Array.from({ length: MEMBER_DAYS }, (_, i) => i + 1), ...AFTER_DAYS]) {
      const m = memberDailyEmail({ day, quadrant: q, name: 'Ana Lee', brand: 'dwl', unsubscribe: 'https://x/optout' })
      assert.ok(m && m.html.includes('Hi Ana,'), `${q} day ${day}`)
      assert.ok(!/\/join|free 7 days|free for 7|\$25/i.test(m.html), `${q} day ${day}: no trial for members`)
      assert.ok(!HIDDEN.test(text(m.html)) && !HIDDEN.test(m.subject), `${q} day ${day}`)
      assert.ok(m.html.includes('dowithlife.com/app'), `${q} day ${day} links into the app`)
      subjects.add(m.subject)
    }
    assert.ok(subjects.size >= 28, `${q}: ${subjects.size} different subjects`)
  }
  assert.equal(memberDailyEmail({ day: 30, quadrant: 'explore', brand: 'dwl' }), null)
})

test('it follows their Program: today’s task, the reading, and the right place in the app', () => {
  const w = PROGRAM.explore[2] // week 3, the Compass week
  const m = memberDailyEmail({ day: 16, quadrant: 'explore', name: 'Jo', progress: { compassStep: 4 }, brand: 'dwl' })
  assert.ok(text(m.html).includes(w.tasks[0].text.split('.')[0]))
  assert.ok(m.html.includes('#tools/compass') && m.html.includes('step 5 of 10 in the Compass: Strengths'))
  assert.ok(m.html.includes(`#lesson/${w.lessons[0].id}`))
  assert.equal(memberTopic('explore', 15).subject, `Week 3: ${w.title}`)
  assert.equal(memberTopic('explore', 21).kind, 'reflect')
})

test('what they have ticked off changes the email', () => {
  const done = new Set(['1:0'])
  const m = memberDailyEmail({ day: 2, quadrant: 'recharge', name: 'Jo', progress: { done }, brand: 'dwl' })
  assert.match(text(m.html), /already ticked it off/)
  assert.ok(text(m.html).includes(PROGRAM.recharge[0].tasks[1].text.split('.')[0]), 'points to the next task')
  const r = memberDailyEmail({ day: 7, quadrant: 'recharge', name: 'Jo', progress: { done: new Set(['1:0', '1:1']) }, brand: 'dwl' })
  assert.match(text(r.html), /ticked off 2 of 4 tasks/)
  assert.ok(text(r.html).includes(PROGRAM.recharge[0].reflect.slice(0, 30)))
  assert.match(text(memberDailyEmail({ day: 28, quadrant: 'recharge', name: 'Jo', progress: { done: new Set(['1:0']) }, brand: 'dwl' }).html), /ticked off 1 of \d+ tasks/)
})

test('today’s email only, never twice, and the after-emails stop after a week', () => {
  assert.equal(memberDueDay(3, new Set()), 3)
  assert.equal(memberDueDay(3, new Set(['daily-3'])), null)
  assert.equal(memberDueDay(30, new Set()), null)
  assert.equal(memberDueDay(36, new Set()), 35)
  assert.equal(memberDueDay(36, new Set(['daily-35'])), null)
  assert.equal(memberDueDay(50, new Set()), null, 'a missed day-42 email is not sent a week late')
  assert.equal(memberDueDay(57, new Set()), 56)
  assert.match(memberLineFacts({ quadrant: 'launch', day: 9, progress: { done: new Set(['2:0']) } }), /week 2: Test it in the real world[\s\S]*1 of 6/)
})
