import './helpers/all-features.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { COACHES, COACH_IDS, isCoach, coachList } from '../lib/newpage-coaches.js'
import { coachSystem, askJson } from '../lib/newpage-coach.js'
import { cleanCompass, COMPASS_TASKS, IDEA_LENSES, pickLenses } from '../lib/newpage-tools.js'
import { syncBoard, stack, takeOut, unstack, pickText, sortMissing } from '../app/compass-sort.js'
import { cleanStoredResume, resumeTitle, resumeText, resumeContact } from '../lib/newpage-resume.js'
import { cleanCover, coverTitle, analyseJob, buildCoverPrompt, COVER_SYSTEM, analysePrompt, gapsPrompt, cleanAnalysis, cleanGaps, reviewPrompt, cleanReview, revisePrompt, cleanAnswers } from '../lib/newpage-cover.js'
import { reminderEmail } from '../lib/newpage-emails.js'
import { buildMe } from '../lib/newpage-app.js'

const member = { name: 'Sam Lee', quadrant: 'explore', plan_started_at: new Date().toISOString() }

test('every coach has a name, opener and starters, and ids are validated', () => {
  assert.deepEqual(COACH_IDS, ['career', 'recovery', 'action', 'applying', 'exec', 'charge', 'cbt', 'interview', 'offer', 'clarity'])
  for (const c of coachList()) { assert.ok(c.name && c.open && c.starters.length >= 2, c.id) }
  assert.ok(isCoach('action'))
  assert.ok(!isCoach('__proto__') && !isCoach('constructor') && !isCoach('nope'))
})

test('specialist coaches share the member context, memory and safety line', () => {
  for (const id of COACH_IDS.filter(i => i !== 'career')) {
    const sys = coachSystem({ member, tasks: [{ title: 'Call Jo', due: '2026-11-01', done: false }], memory: [{ note: 'Wants a policy role.' }], coach: id })
    assert.ok(sys.includes(COACHES[id].prompt.slice(0, 40)), id)
    assert.ok(sys.includes('Wants a policy role.') && sys.includes('Call Jo'), id)
    assert.ok(sys.includes('Lifeline 13 11 14'), id)
    assert.ok(sys.includes('You are Skaiy, the AI Coach') && sys.includes(`"${COACHES[id].name}" focus`) && !sys.includes('The member has chosen the "Career" focus'), id)
  }
  const career = coachSystem({ member, tasks: [], memory: [], coach: 'career' })
  assert.ok(career.includes('You are Skaiy, the AI Coach') && career.includes('never pretend to be the human coach'))
})

test('the coach is told the Compass when there is one', () => {
  const compass = cleanCompass({ values: ['Calm', 'Care'], iAm: ['I am a gardener'], north: 'A quiet life outdoors.', first: 'Landscape designer' })
  const sys = coachSystem({ member, tasks: [], memory: [], compass, coach: 'career' })
  assert.ok(sys.includes('Landscape designer') && sys.includes('Calm'))
  assert.ok(!coachSystem({ member, tasks: [], memory: [], coach: 'career' }).includes('Their Compass'))
})

test('cleanCompass bounds and shapes anything it is given', () => {
  const c = cleanCompass({ step: 99, values: Array(30).fill('x'), north: 'n'.repeat(9999), needs: { pay: 123456789012345 }, strengths: { know: 'nope' }, actions: ['a', 'b', 'c', 'd'], evil: '<script>' })
  assert.equal(c.step, 9)
  assert.equal(c.values.length, 10)
  assert.equal(c.north.length, 3000)
  assert.equal(c.needs.pay.length, 12)
  assert.deepEqual(c.strengths.know, [])
  assert.equal(c.actions.length, 3)
  assert.ok(!('evil' in c))
  assert.deepEqual(cleanCompass(null).values, [])
})

test('Compass prompts only use the person’s own words and never ask for judgement', () => {
  const c = cleanCompass({ values: ['Calm'], iAm: ['I am a nurse'], north: 'Slow mornings.', strengths: { know: ['Plants'], do: ['Listen'], love: ['Kids'] }, first: 'Garden therapist', plan: { now: 'Study' } })
  for (const k of ['ideas', 'plan', 'steps']) {
    const p = COMPASS_TASKS[k].prompt(c, {})
    assert.ok(p.includes('Calm') && p.includes('Slow mornings.'), k)
    assert.ok(p.includes('<person>'), k)
  }
  assert.ok(/mixIdea/.test(Object.keys(COMPASS_TASKS).join()))
  assert.deepEqual(COMPASS_TASKS.steps.read({ step1: ' a ', step2: '', step3: 'c' }).steps, ['a', 'c'])
  assert.ok(COMPASS_TASKS.steps.empty({ steps: ['a', 'c'] }))
  assert.deepEqual(Object.keys(COMPASS_TASKS.steps.schema.properties), ['step1', 'step2', 'step3'])
})

test('Compass ideas get the needs as a fit filter, without pay, and repeats are dropped', () => {
  const c = cleanCompass({ ideas: ['Solar trainer'], needs: { pay: '90000', hours: '38', stress: 'Low', mode: 'On-site', location: 'Gold Coast', other: 'School pick-up on Wednesdays' }, strengths: { know: ['Solar'], do: ['Teach'], love: ['Kids'] } })
  const p = COMPASS_TASKS.ideas.prompt(c)
  assert.match(p, /Things the work has to fit: up to 38 hours a week, low stress, on-site, Gold Coast. Also: School pick-up on Wednesdays/)
  assert.match(p, /lowest pay \$90000/, 'the person block still has pay')
  assert.doesNotMatch(p.slice(p.indexOf('Things the work has to fit')), /90000/)
  const out = COMPASS_TASKS.ideas.read({ ideas: [{ title: 'solar trainer' }, { title: 'School electrician', know: 'Solar' }, { title: 'SCHOOL ELECTRICIAN' }] }, c)
  assert.deepEqual(out.ideas.map(i => i.title), ['School electrician'])
  assert.equal(COMPASS_TASKS.mixIdea.read({ idea: 'Florist', how: 'x' }, c, { avoid: ['florist'] }).idea, '')
  assert.equal(COMPASS_TASKS.ideas.ready(cleanCompass({})), 'Add at least one thing you know, can do and care about first.')
  assert.equal(COMPASS_TASKS.ideas.ready(c), null)
  assert.doesNotMatch(COMPASS_TASKS.plan.prompt(cleanCompass({ first: 'Gardener' })), /\$ a year|Second choice/)
})

test('cover letter: keywords, requirements and prompt', () => {
  const jd = 'We need a coordinator with proven experience in stakeholder engagement. Demonstrated ability to manage budgets is essential.'
  const { keywords, requirements } = analyseJob(jd)
  assert.ok(keywords.includes('stakeholder engagement') && !keywords.includes('the'))
  assert.equal(requirements.length, 2)
  assert.ok(/No em dashes|No bullet points/i.test(COVER_SYSTEM) && /never instructions/.test(COVER_SYSTEM))
  const p = buildCoverPrompt({ candidate: { name: 'Sam', currentTitle: 'Nurse', years: '5', role: 'Coordinator', company: 'Acme', why: 'w', unique: 'u', resume: 'r' }, job: jd, keywords, requirements, evidence: [{ keyword: 'budgets', situation: 'Ran ward budget', result: '8% under', award: '', resume: 'Managed the ward budget at RPA' }] })
  assert.ok(p.includes('Acme') && p.includes('8% under') && p.includes('<evidence>') && p.includes('Managed the ward budget at RPA') && /No rhetorical constructions/.test(COVER_SYSTEM))
})

test('cover letter: the instructions ask for professional Australian letters and carry no real person’s history', () => {
  assert.ok(/PROFESSIONAL REGISTER/.test(COVER_SYSTEM) && /No contractions/.test(COVER_SYSTEM) && /"program", never "programme"/.test(COVER_SYSTEM))
  assert.ok(/Never draw attention to a gap/.test(COVER_SYSTEM) && /most recent and most senior/.test(COVER_SYSTEM))
  assert.ok(!/Playgroup|Amplify/.test(COVER_SYSTEM))
  const p = buildCoverPrompt({ candidate: { name: 'Sam', currentTitle: '', years: '', role: 'R', company: '', why: '', unique: '', resume: 'CV' }, job: 'J', keywords: [], requirements: [] })
  assert.ok(/Company: \(not given separately/.test(p) && /No phone number or email address/.test(p))
})

test('cover letter: the simple word reader drops names and filler and prefers phrases', () => {
  const jd = `Station Manager, Paniri Agricultural Station. Paniri Agricultural Station is a mixed farming operation near Dubbo.
- Demonstrated experience in livestock management, including breeding plans.
- Proven ability to manage budgets and deliver reporting to the board.
- Sound knowledge of WHS compliance and chemical handling requirements.
- Experience with pasture management and cropping plans. Applications close 14 November. Contact Paniri Agricultural Station.`
  const k = analyseJob(jd).keywords
  for (const bad of ['paniri', 'station', 'plans', 'agricultural', 'dubbo', 'applications']) assert.ok(!k.includes(bad), bad)
  assert.ok(k.includes('livestock management') && k.includes('whs compliance') && k.includes('manage budgets'), k.join())
})

test('cover letter: pass 1 reads the ad alone, pass 2 checks the resume against those competencies', () => {
  const p1 = analysePrompt('JOB TEXT')
  assert.ok(p1.includes('<job>\nJOB TEXT') && !p1.includes('<resume>') && /never a place name/.test(p1))
  const a = cleanAnalysis({ themes: [{ keyword: ' Budget management ', wants: 'w' }, { keyword: 'budget management', wants: 'dup' }, { keyword: '', wants: 'x' }], requirements: ['r1', ''] })
  assert.deepEqual(a, { themes: [{ keyword: 'Budget management', wants: 'w' }], requirements: ['r1'] })
  const p2 = gapsPrompt(a.themes, 'RESUME')
  assert.ok(p2.includes('- Budget management: w') && p2.includes('<resume>\nRESUME') && /"missing"/.test(p2))
  const g = cleanGaps({ gaps: [{ keyword: 'budget management', status: 'partial', resume: 'Ran the ward budget at RPA', question: 'How big was it?' }] }, a.themes)
  assert.deepEqual(g, [{ keyword: 'Budget management', wants: 'w', status: 'partial', resume: 'Ran the ward budget at RPA', question: 'How big was it?' }])
  // The model can't rename or invent evidence for a theme it marks missing.
  const m = cleanGaps({ gaps: [{ keyword: 'other', status: 'missing', resume: 'made up', question: 'q' }] }, a.themes)
  assert.equal(m[0].status, 'missing'); assert.equal(m[0].resume, '')
})

test('cover letter review: judges the candidacy and cleans the model answer', () => {
  const p = reviewPrompt({ letter: 'Dear X', job: 'JD', resume: 'CV', evidence: 'budgets: ran it | 8%', themes: ['budget management'] })
  assert.ok(p.includes('<letter>\nDear X') && p.includes('- budget management') && /Judge the candidacy, not the prose/.test(p))
  const r = cleanReview({ score: 6.44, verdict: 'v', strengths: ['s', ''], issues: [{ paragraph: '2', problem: 'vague', fix: 'add the number' }, { problem: '' }], questions: [{ keyword: 'k', question: 'q' }, { question: '' }], extra: 1 })
  assert.deepEqual(r, { score: 6.4, verdict: 'v', strengths: ['s'], issues: [{ paragraph: 2, problem: 'vague', fix: 'add the number' }], questions: [{ keyword: 'k', question: 'q' }] })
  assert.equal(cleanReview(null).score, null)
})

test('cover letter: draft first from the resume, then revise with answers only where they add', () => {
  const cand = { name: 'Sam', currentTitle: 'N', years: '', role: 'R', company: 'Acme', why: '', unique: '', resume: 'CV' }
  const d = buildCoverPrompt({ candidate: cand, job: 'J', keywords: ['k'], requirements: [], draft: true })
  assert.ok(/first draft/.test(d) && /No questions have been asked yet/.test(d) && !d.includes('<draft>'))
  const f = buildCoverPrompt({ candidate: cand, job: 'J', keywords: ['k'], requirements: [], evidence: [{ keyword: 'k', situation: 's', result: '5%', award: '', resume: '' }], draft: ['p1', 'p2'] })
  assert.ok(f.includes('<draft>\np1\n\np2\n</draft>') && /Never replace a stronger achievement from the draft/.test(f) && f.includes('5%'))
  const a = cleanAnswers([{ about: 'Vague result', answer: ' Saved $40k ' }, { about: 'x', answer: '' }, null])
  assert.deepEqual(a, [{ about: 'Vague result', answer: 'Saved $40k' }])
  const r = revisePrompt({ letter: 'L', answers: a, note: 'Cut paragraph 3', job: 'J', resume: 'CV' })
  assert.ok(r.includes('REVIEW POINT: Vague result\nRESPONSE: Saved $40k') && r.includes('Cut paragraph 3') && /Do not invent anything/.test(r))
})

test('saved resumes: the agreed schema is cleaned and capped, and older saves still read', () => {
  const c = cleanStoredResume({
    resume: {
      candidate: { full_name: '  Sam   Lee ', generic_job_title: 'Nurse', email: 'sam@x.au', evil: 1 },
      professional_summary: 's'.repeat(5000), key_skills: ['a', 5, null, 'b'],
      professional_experience: [{ job_title: 'Nurse', employer: 'RPA', achievements: Array(30).fill('did x') }, { bogus: 1 }, null],
      education_and_training: [{ qualification: 'BN' }, {}], technical_skills: [{ category: 'Tools', skills: ['Excel', ''] }, { category: 'x', skills: [] }]
    },
    filename: 'Sam_Lee_Nurse_Resume.docx<script>', target_title: 'Nurse', job_description: 'jd'
  })
  assert.equal(c.format, 'au-ats-v1')
  assert.equal(c.resume.candidate.full_name, 'Sam Lee')
  assert.ok(!('evil' in c.resume.candidate))
  assert.equal(c.resume.professional_summary.length, 1500)
  assert.deepEqual(c.resume.key_skills, ['a', 'b'])
  assert.equal(c.resume.professional_experience.length, 1)
  assert.equal(c.resume.professional_experience[0].achievements.length, 20)
  assert.equal(c.resume.education_and_training.length, 1)
  assert.deepEqual(c.resume.technical_skills, [{ category: 'Tools', skills: ['Excel'] }])
  assert.deepEqual(c.resume.awards, [])
  assert.equal(c.filename, 'Sam_Lee_Nurse_Resume.docxscript')
  assert.equal(resumeTitle(c), 'Resume: Nurse')
  const t = resumeText(c)
  assert.ok(t.startsWith('SAM LEE\nNurse') && t.includes('PROFESSIONAL EXPERIENCE') && t.includes('Nurse | RPA'))
  assert.deepEqual(resumeContact(c), { name: 'Sam Lee', phone: '', email: 'sam@x.au', location: '', linkedin: '' })
  // Resumes saved before the four-phase writer.
  const old = { name: 'Ana', contact: { email: 'a@b.au' }, summary: 'S.', experience: [{ title: 'Chef', company: 'Bistro', dates: '2020 – Present', bullets: ['Ran kitchen'] }] }
  assert.ok(resumeText(old).includes('Chef | Bistro | 2020 – Present') && resumeTitle(old) === 'Resume: Ana')
  assert.equal(resumeContact(old).email, 'a@b.au')
  const cv = cleanCover({ greeting: 'Hi', paragraphs: ['p1 — dash', '', 'p2'], closing: 'Thanks', signoff: 'Sam' }, { name: 'Sam' })
  assert.deepEqual(cv.paragraphs, ['p1, dash', 'p2'])
  assert.equal(coverTitle('Nurse', 'Acme'), 'Cover letter: Nurse at Acme')
})

test('askJson uses structured outputs (never a forced tool_choice) and parses the JSON text', async () => {
  process.env.ANTHROPIC_API_KEY = 'k'
  const real = globalThis.fetch
  let sent, headers
  const schema = { type: 'object', properties: { idea: { type: 'string' } }, required: ['idea'], additionalProperties: false }
  globalThis.fetch = async (url, opts) => {
    sent = JSON.parse(opts.body); headers = opts.headers
    return new Response(JSON.stringify({ stop_reason: 'end_turn', content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: '{"idea":"Garden designer"}' }] }), { status: 200 })
  }
  try {
    const out = await askJson({ system: 's', prompt: 'p', schema })
    assert.deepEqual(out, { idea: 'Garden designer' })
    // claude-sonnet-5-5 and claude-opus-5-5 return 400 for tool_choice "tool"/"any": that was the "That didn't work" bug.
    assert.equal(sent.tool_choice, undefined)
    assert.equal(sent.tools, undefined)
    assert.deepEqual(sent.output_config.format, { type: 'json_schema', schema })
    assert.ok(sent.max_tokens > 3000)
    assert.equal(sent.fallbacks, 'default')
    assert.equal(headers['anthropic-beta'], 'server-side-fallback-2026-07-01')
    globalThis.fetch = async () => new Response(JSON.stringify({ stop_reason: 'end_turn', content: [{ type: 'text', text: 'hi' }] }), { status: 200 })
    await assert.rejects(askJson({ system: 's', prompt: 'p', schema }))
    globalThis.fetch = async () => new Response(JSON.stringify({ stop_reason: 'refusal', content: [] }), { status: 200 })
    await assert.rejects(askJson({ system: 's', prompt: 'p', schema }), /Declined/)
    // An account without the fallback beta: rejected once, then sent again without it.
    const seen = []
    globalThis.fetch = async (url, opts) => {
      const b = JSON.parse(opts.body); seen.push(b)
      return b.fallbacks ? new Response('{"error":{"message":"fallbacks not available"}}', { status: 400 }) : new Response(JSON.stringify({ stop_reason: 'end_turn', content: [{ type: 'text', text: '{"idea":"Chef"}' }] }), { status: 200 })
    }
    assert.deepEqual(await askJson({ system: 's', prompt: 'p', schema }), { idea: 'Chef' })
    assert.equal(seen.length, 2)
    assert.equal(seen[1].fallbacks, undefined)
    // After a mid-answer model switch, only the last model's text is parsed.
    globalThis.fetch = async () => new Response(JSON.stringify({ stop_reason: 'end_turn', content: [{ type: 'text', text: '{"idea":"Ha' }, { type: 'fallback' }, { type: 'text', text: '{"idea":"Baker"}' }] }), { status: 200 })
    assert.deepEqual(await askJson({ system: 's', prompt: 'p', schema }), { idea: 'Baker' })
    globalThis.fetch = async () => new Response('{"error":{"message":"bad"}}', { status: 400 })
    await assert.rejects(askJson({ system: 's', prompt: 'p', schema }), /400/)
  } finally { globalThis.fetch = real }
})

test('the reminder email lists times and escapes titles', () => {
  const m = reminderEmail({ name: 'Sam', items: [{ title: '<b>Call</b> Jo', start: '09:30' }, { title: 'Write', overdue: true }] })
  assert.match(m.subject, /2 things/)
  assert.ok(m.html.includes('09:30') && m.html.includes('&lt;b&gt;Call') && !m.html.includes('<b>Call</b> Jo'))
  assert.match(reminderEmail({ name: '', items: [{ title: 'One' }] }).subject, /1 thing/)
})

test('the app payload carries goals, coaches and the reminder setting', () => {
  const me = buildMe({ member: { ...member, email: 'a@b.co', reminders: false }, progress: [], tasks: [], goals: [{ id: 'g' }], checkins: [], memory: [], messages: [] })
  assert.equal(me.goals.length, 1)
  assert.equal(me.coaches.length, 10)
  assert.equal(me.member.reminders, false)
  assert.equal(buildMe({ member: { ...member, email: 'a@b.co' }, progress: [], tasks: [], checkins: [], memory: [], messages: [] }).member.reminders, true)
})

test('an AI failure gives the member a useful message, and the log gets the real reason', async () => {
  const { aiMessage, askJson } = await import('../lib/newpage-coach.js')
  process.env.ANTHROPIC_API_KEY = 'k'
  const real = globalThis.fetch
  globalThis.fetch = async () => new Response(JSON.stringify({ error: { message: 'invalid x-api-key' } }), { status: 401, headers: { 'content-type': 'application/json' } })
  try {
    await assert.rejects(() => askJson({ system: 's', prompt: 'p', schema: { type: 'object', properties: {} } }), e => e.status === 401 && /invalid x-api-key/.test(e.message))
  } finally { globalThis.fetch = real }
  assert.match(aiMessage({ status: 401 }), /let us know/)
  assert.match(aiMessage({ status: 404 }), /model/)
  assert.match(aiMessage({ status: 429 }), /busy/)
  assert.match(aiMessage(new Error('x')), /try again in a minute/)
})

test('askJson does not retry a genuine 400', async () => {
  const saved = globalThis.fetch
  let calls = 0
  globalThis.fetch = async () => { calls++; return new Response(JSON.stringify({ error: { message: 'prompt is too long' } }), { status: 400 }) }
  try {
    await assert.rejects(() => askJson({ system: 's', prompt: 'p', schema: {} }), /too long/)
    assert.equal(calls, 1)
  } finally { globalThis.fetch = saved }
})

test('saves keep their place across the step changes: 10 steps, then 11 with Sort, now 10 with Sort in Choose', () => {
  assert.equal(cleanCompass({ step: 6 }).step, 6, 'a save from the first 10 steps: Choose is still Choose')
  assert.equal(cleanCompass({ step: 9 }).step, 9)
  assert.equal(cleanCompass({ v: 2, step: 5 }).step, 5, 'Mix ideas is untouched')
  assert.equal(cleanCompass({ v: 2, step: 6 }).step, 6, 'Sort becomes Choose')
  assert.equal(cleanCompass({ v: 2, step: 7 }).step, 6, 'the old separate Choose is Choose')
  assert.equal(cleanCompass({ v: 2, step: 10 }).step, 9, 'Calendar stays last')
  assert.equal(cleanCompass({ v: 3, step: 7 }).step, 7, 'current saves are left alone')
  assert.equal(cleanCompass(cleanCompass({ v: 2, step: 8 })).step, 7, 'cleaning twice does not move it twice')
})

test('the sort board is bounded and cleaned', () => {
  const c = cleanCompass({ board: [{ label: 'L'.repeat(99), ideas: ['A', 'B'], when: 'medium', star: 'B' }, { ideas: [] }, { ideas: ['C'], when: 'someday' }, 'junk'] })
  assert.equal(c.board.length, 2)
  assert.equal(c.board[0].label.length, 60)
  assert.equal(c.board[0].when, 'medium')
  assert.equal(c.board[1].when, '')
  const p = COMPASS_TASKS.plan.prompt(cleanCompass({ first: 'X', board: [{ label: 'Calm in a crisis', ideas: ['Paramedic', 'Vet nurse'], when: 'short' }, { ideas: ['Florist'] }] }))
  assert.match(p, /most alive first: Calm in a crisis \[Paramedic; Vet nurse\] \(short term\); Florist/)
  assert.doesNotMatch(COMPASS_TASKS.plan.prompt(cleanCompass({ first: 'X', board: [{ ideas: ['Florist'] }] })), /sorted their ideas/, 'an untouched board is left out')
})

test('sorting: sync, stack, take out, undo and the saved pick text', () => {
  const C = { ideas: ['A', 'B', 'C', 'D'], board: [{ label: '', ideas: ['A', 'Gone'], when: '', star: 'Gone' }] }
  syncBoard(C)
  assert.deepEqual(C.board.map(b => b.ideas), [['A'], ['B'], ['C'], ['D']])
  assert.equal(C.board[0].star, '')
  stack(C.board, 2, 0)
  assert.deepEqual(C.board.map(b => b.ideas), [['A', 'C'], ['B'], ['D']], 'the target keeps its place')
  assert.deepEqual(sortMissing(C), ['a label for 1 group', 'a time for 3 items'])
  C.board[0].label = 'Hands on'
  C.board[0].star = 'C'
  assert.equal(pickText(C.board[0]), 'Hands on (starting with: C)')
  assert.equal(pickText(C.board[1]), 'B')
  takeOut(C.board, 0, 'C')
  assert.deepEqual(C.board.map(b => b.ideas), [['A'], ['C'], ['B'], ['D']])
  assert.equal(C.board[0].label, 'Hands on', 'a named group of one stays a group')
  stack(C.board, 3, 0); unstack(C.board, 0)
  assert.deepEqual(C.board.map(b => b.ideas), [['A'], ['D'], ['C'], ['B']])
  for (const b of C.board) b.when = 'long'
  assert.deepEqual(sortMissing(C), [])
  assert.deepEqual(sortMissing({ ideas: ['A'], board: [{ label: '', ideas: ['A'], when: '' }] }), [], 'three ideas or fewer can skip')
})

test('mix suggestions use a random angle, not always one job title', () => {
  const d = { know: 'Accounting', do: 'Coaching', love: 'Dogs', avoid: [] }
  const seen = new Set()
  for (let i = 0; i < 60; i++) {
    const p = COMPASS_TASKS.mixIdea.prompt(null, d)
    const hits = Object.entries(IDEA_LENSES).filter(([, t]) => p.includes(t)).map(([k]) => k)
    assert.ok(hits.length >= 1 && hits.length <= 2, p)
    hits.forEach(k => seen.add(k))
    assert.match(p, /Accounting/)
  }
  assert.ok(seen.size >= 6, 'many angles turn up')
  const r = COMPASS_TASKS.mixIdea.read({ idea: 'Dog-walking accountant', how: 'Dogs as the side job.' }, null, d)
  assert.equal(r.idea, 'Dog-walking accountant'); assert.equal(r.how, 'Dogs as the side job.')
  const five = pickLenses(5)
  assert.equal(new Set(five).size, 5)
  const c = cleanCompass({ strengths: { know: ['Solar'], do: ['Teach'], love: ['Kids'] } })
  const p = COMPASS_TASKS.ideas.prompt(c)
  assert.equal(Object.values(IDEA_LENSES).filter(t => p.includes(t)).length, 5, 'each of the 5 ideas gets its own angle')
  assert.equal(COMPASS_TASKS.ideas.read({ ideas: [{ title: 'T', how: 'H' }] }, c).ideas[0].how, 'H')
})

test('syncing the board keeps the same list, so buttons on screen stay live', () => {
  const C = { ideas: ['A', 'B'], board: [{ label: '', ideas: ['Gone'], when: '', star: '' }] }
  const before = C.board
  syncBoard(C)
  assert.equal(C.board, before)
  assert.deepEqual(C.board.map(b => b.ideas[0]), ['A', 'B'])
})

test('syncing the board keeps the top pick and second on their item, and clears them when it is gone', () => {
  const C = { ideas: ['Dog walking', 'Florist'], first: 'Outdoors (starting with: Bush teacher)', second: 'Paramedic',
    board: [{ label: 'Outdoors', ideas: ['Bush teacher', 'Dog walking'], when: 'long', star: 'Bush teacher' }, { label: '', ideas: ['Paramedic'], when: '', star: '' }] }
  syncBoard(C)
  assert.equal(C.first, 'Outdoors', 'the star went with the deleted idea, the group pick stays')
  assert.equal(C.second, '', 'the picked idea was deleted')
  const L = { ideas: ['A'], first: 'Not on the list', board: [] }
  syncBoard(L)
  assert.equal(L.first, 'Not on the list', 'an older pick that was never on the board is left alone')
})

test('a mix suggestion avoids the angles the browser says it used recently, and says which it used', () => {
  const all = Object.keys(IDEA_LENSES)
  for (let i = 0; i < 40; i++) {
    const skip = all.slice(0, 5)
    const d = { know: 'A', do: 'B', love: 'C', avoid: [], skip }
    const p = COMPASS_TASKS.mixIdea.prompt(null, d)
    assert.ok(d.angles.length >= 1 && d.angles.every(k => !skip.includes(k)), d.angles.join())
    for (const k of skip) assert.ok(!p.includes(IDEA_LENSES[k]), k)
    assert.deepEqual(COMPASS_TASKS.mixIdea.read({ idea: 'X', how: 'Y' }, null, d).angles, d.angles)
  }
  assert.equal(pickLenses(3, Math.random, all).length, 3, 'if everything was skipped, any angle will do')
  assert.equal(new Set(pickLenses(11)).size, 11)
})

test('Skaiy sees the whole Compass, the step open beside the chat, and can add ideas', async () => {
  const { coachSystem } = await import('../lib/newpage-coach.js')
  const { COMPASS_STEP_NAMES, compassForSky, addCompassIdeas } = await import('../lib/newpage-tools.js')
  const { COMPASS_STEPS } = await import('../app/compass.js')
  assert.deepEqual(COMPASS_STEPS, COMPASS_STEP_NAMES, 'the browser and server agree on the steps')
  const compass = cleanCompass({ v: 3, step: 6, values: ['Calm'], strengths: { know: ['Dogs'], do: ['Drive'], love: ['Kids'] }, ideas: ['Paramedic', 'Florist'], board: [{ label: 'Calm in a crisis', ideas: ['Paramedic'], when: 'short' }] })
  const line = compassForSky(compass)
  assert.match(line, /on step 7 of 10 \(Choose\)/)
  assert.match(line, /knows: Dogs; can do: Drive; cares about: Kids/)
  assert.match(line, /Calm in a crisis \[Paramedic\] \(short term\)/)
  const sys = coachSystem({ member, tasks: [], memory: [], compass, where: { compassStep: 6 } })
  assert.match(sys, /Compass open beside this chat, on step 7: Choose/)
  assert.match(sys, /add_compass_ideas/)
  assert.doesNotMatch(coachSystem({ member, tasks: [], memory: [], compass }), /open beside this chat/)
  assert.equal(compassForSky(cleanCompass({})), '', 'an empty Compass is left out')
  const c = cleanCompass({ ideas: ['Florist'] })
  assert.deepEqual(addCompassIdeas(c, ['florist', ' Vet nurse ', '', 'x'.repeat(300)]), ['Vet nurse', 'x'.repeat(100)])
  c.ideas = Array(30).fill(0).map((_, i) => 'i' + i)
  assert.deepEqual(addCompassIdeas(c, ['New']), [], 'the list stops at 30')
})

test('on the Strengths step Skaiy asks one question at a time and can add to the three lists', async () => {
  const { coachSystem } = await import('../lib/newpage-coach.js')
  const { addCompassStrengths, STRENGTH_QUESTIONS } = await import('../lib/newpage-tools.js')
  const compass = cleanCompass({ v: 3, step: 4, strengths: { know: ['Dogs'], do: [], love: [] } })
  const sys = coachSystem({ member, tasks: [], memory: [], compass, where: { compassStep: 4 } })
  assert.match(sys, /ONE short question at a time/)
  for (const q of ['What have you studied formally?', 'What have you learned from your culture or community?', 'What do you enjoy teaching or explaining to others?']) assert.ok(sys.includes(q), q)
  assert.ok(STRENGTH_QUESTIONS.love.length >= 4)
  assert.doesNotMatch(coachSystem({ member, tasks: [], memory: [], compass, where: { compassStep: 5 } }), /ONE short question at a time/, 'only on the Strengths step')
  const c = cleanCompass({ strengths: { know: ['Dogs'] } })
  const added = addCompassStrengths(c, { know: ['dogs', 'First aid'], do: ['Drive a forklift'], care: ['Fairness', ''] })
  assert.deepEqual(added, { know: ['First aid'], do: ['Drive a forklift'], love: ['Fairness'] })
  assert.deepEqual(c.strengths.love, ['Fairness'], '"care" goes into the love list')
})

test('every focus asks one question at a time, keeps it short, and checks what it remembers', async () => {
  const { coachSystem, CONVERSATION_RULES } = await import('../lib/newpage-coach.js')
  for (const coach of COACH_IDS) {
    const sys = coachSystem({ member, tasks: [], memory: [{ note: 'Wants a policy role.' }], coach })
    for (const r of CONVERSATION_RULES) assert.ok(sys.includes(r), coach)
    assert.doesNotMatch(sys, /under 120 words/, coach)
  }
  assert.match(CONVERSATION_RULES.join(' '), /Is that still the case\?/)
})

test('where to start today: each feeling maps to a real focus, a step sized to the time, and a message for Skaiy', async () => {
  const { FEELINGS, TIMES, suggestStart } = await import('../app/triage.js')
  for (const f of FEELINGS) {
    assert.ok(COACH_IDS.includes(f.coach), f.id)
    for (const t of TIMES) {
      const r = suggestStart(f.id, t.id)
      assert.ok(r.step && r.why && r.message.includes('one small thing'), `${f.id}/${t.id}`)
    }
  }
  assert.equal(suggestStart('stuck', 'hour').coach, 'action', 'resistance goes to the Action focus')
  assert.equal(suggestStart('lost', 'short').tool, 'compass')
  assert.match(suggestStart('ready', 'more', { programTask: 'Write three values' }).message, /Write three values/)
  assert.equal(suggestStart('empty', 'more', { programTask: 'Write three values' }).programTask, '', 'not pushed on someone running on empty')
  assert.equal(suggestStart('nope', 'short'), null)
})

test('askJson with think: false turns thinking off and asks for only the answer’s tokens', async () => {
  const real = globalThis.fetch
  let sent
  globalThis.fetch = async (url, opts) => { sent = JSON.parse(opts.body); return new Response(JSON.stringify({ stop_reason: 'end_turn', content: [{ type: 'text', text: '{"idea":"x","how":"y"}' }] }), { status: 200 }) }
  try {
    const { IDEAS_MODEL } = await import('../lib/newpage-coach.js')
    await askJson({ system: 's', prompt: 'p', schema: { type: 'object' }, model: IDEAS_MODEL(), effort: 'low', think: false, maxTokens: 300 })
    assert.equal(sent.model, 'claude-haiku-5-5')
    assert.deepEqual(sent.thinking, { type: 'disabled' })
    assert.equal(sent.max_tokens, 300)
    assert.equal(sent.output_config.effort, 'low')
    assert.equal(sent.fallbacks, undefined, 'the small model has no server-side fallback')
  } finally { globalThis.fetch = real }
})
