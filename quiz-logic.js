// AI Career Coach quiz: questions, scoring and plan content.
// Shared by the browser (dwl/quiz.js) and the API (api/newpage/*), so the
// server can re-score answers itself instead of trusting the client.

import { PLANS } from './content/plans.js'

export const SCALE = ['Not like me', 'A little like me', 'Mostly like me', 'Very like me']

// Clarity: statements 1, 3, 5, 7. Capacity: 2, 4, 6, 8. Statement 4 is reversed.
export const STATEMENTS = [
  { key: 's1', axis: 'clarity', text: 'I can describe the kind of work I want next in one sentence.' },
  { key: 's2', axis: 'capacity', text: 'After a normal week, I have some energy left for my career.' },
  { key: 's3', axis: 'clarity', text: 'I know what matters most to me in a job.' },
  { key: 's4', axis: 'capacity', reverse: true, text: 'I feel burnt out by my work, or by looking for work.' },
  { key: 's5', axis: 'clarity', text: 'I know what I want my work to give me, beyond the pay.' },
  { key: 's6', axis: 'capacity', text: 'When I decide to do something, I usually get started.' },
  { key: 's7', axis: 'clarity', text: 'I’m clear on my next steps.' },
  { key: 's8', axis: 'capacity', text: 'Thinking about my career feels more hopeful than heavy.' }
]

export const SITUATIONS = [
  { v: 'employed', l: 'I’m employed or earning an income' },
  { v: 'between', l: 'Between jobs' },
  { v: 'returning', l: 'Coming back after a break' },
  { v: 'change', l: 'Wanting to change careers' },
  { v: 'study', l: 'Studying or early in my career' },
  { v: 'other', l: 'Something else' }
]

// Value 4 adds a gentle support line to the result; 5 shows the support
// screen first and turns off all sales prompts and emails.
export const FEELINGS = ['Really good', 'Mostly good', 'Up and down', 'Mostly low', 'I’m really struggling with it']
export const FEEL_LOW = 4
export const FEEL_STRUGGLING = 5

export const TIMEFRAMES = [
  { v: 'exploring', l: 'I’m just exploring' },
  { v: 'soon', l: 'In the next 3 to 6 months' },
  { v: 'asap', l: 'As soon as I can' }
]

export const BLOCKERS = [
  { v: 'confidence', l: 'Confidence' },
  { v: 'time', l: 'Time' },
  { v: 'options', l: 'Not knowing my options' },
  { v: 'energy', l: 'Low energy or burnout' },
  { v: 'decide', l: 'Choosing between options' }
]

export const COACH = [
  { v: 'yes', l: 'Yes, I’d like that' },
  { v: 'later', l: 'Maybe later' },
  { v: 'no', l: 'No, just the plan for now' }
]

// The one question: what is in the way right now. It decides the plan on its own, and the same
// question opens the free chat with Skaiy (/try). `plan` is the quadrant the answer leads to;
// "Something else" has none, because the person tells Skaiy in their own words instead.
export const NEED_QUESTION = 'What’s in the way right now?'
export const NEEDS = [
  { v: 'start', l: 'I know what I want, but I can’t get myself started', plan: 'unstick' },
  { v: 'job', l: 'I know what I want, but need help with the job hunt', plan: 'launch' },
  { v: 'direction', l: 'I really don’t know what I want', plan: 'explore' },
  { v: 'recover', l: 'I’ve had a big setback and need to recover first', plan: 'recharge' },
  { v: 'other', l: 'Something else', plan: 'explore' }
]
export const needOf = v => NEEDS.find(n => n.v === v) || null

export function buildQuestions() {
  return [{ key: 'need', text: NEED_QUESTION, opts: NEEDS.map(n => ({ l: n.l, v: n.v })) }]
}

export function showsSatisfaction(answers) {
  return answers.sit === 'employed' || answers.sit === 'change'
}

const isScale = v => Number.isInteger(v) && v >= 1 && v <= 4

// Returns null when an answer is missing or out of range. Takes the one-question quiz, and still
// takes the older ten-question answers from anyone who had that version open.
export function validateAnswers(answers) {
  if (!answers || typeof answers !== 'object') return null
  if (answers.need !== undefined) return needOf(answers.need)?.plan ? { need: answers.need } : null
  const clean = {}
  for (const s of STATEMENTS) {
    if (!isScale(answers[s.key])) return null
    clean[s.key] = answers[s.key]
  }
  if (!SITUATIONS.some(o => o.v === answers.sit)) return null
  clean.sit = answers.sit
  if (showsSatisfaction(clean)) {
    if (!isScale(answers.sat)) return null
    clean.sat = answers.sat
  }
  if (!(Number.isInteger(answers.feel) && answers.feel >= 1 && answers.feel <= FEELINGS.length)) return null
  clean.feel = answers.feel
  return clean
}

export const HIGH = 11 // per axis, out of 16

// Where each plan sits when it comes from the one question: clearly in its own quarter.
const NEED_POSITION = { unstick: [13, 7], launch: [13, 13], explore: [7, 13], recharge: [7, 7] }

export function score(answers) {
  const plan = needOf(answers?.need)?.plan
  if (plan) {
    const [clarity, capacity] = NEED_POSITION[plan]
    return { clarity, capacity, quadrant: plan, x: Math.round(((capacity - 4) / 12) * 100), y: Math.round(((clarity - 4) / 12) * 100), burnout: false, severeBurnout: false, lowMood: false, struggling: false }
  }
  let clarity = 0
  let capacity = 0
  for (const s of STATEMENTS) {
    const v = answers[s.key]
    const pts = s.reverse ? 5 - v : v
    if (s.axis === 'clarity') clarity += pts
    else capacity += pts
  }
  const quadrant = quadrantFor(clarity >= HIGH, capacity >= HIGH)
  return {
    clarity,
    capacity,
    quadrant,
    // Position on the grid, 0 to 100 on each axis.
    x: Math.round(((capacity - 4) / 12) * 100),
    y: Math.round(((clarity - 4) / 12) * 100),
    burnout: answers.s4 >= 3,
    // "Very like me" on burnout, with almost no capacity left or a low mood.
    severeBurnout: answers.s4 === 4 && (capacity <= 7 || answers.feel >= FEEL_LOW),
    lowMood: answers.feel === FEEL_LOW,
    struggling: answers.feel === FEEL_STRUGGLING
  }
}

function quadrantFor(highClarity, highCapacity) {
  if (highClarity) return highCapacity ? 'launch' : 'unstick'
  return highCapacity ? 'explore' : 'recharge'
}

// People who want a coach, or want change as soon as possible, are offered a
// free intro call. Never after the safety screen.
export function offersIntroCall({ coach, time }, result) {
  if (result.struggling) return false
  return coach === 'yes' || time === 'asap'
}

export const QUADRANTS = {
  recharge: {
    name: 'Recharge',
    color: '#CDBDFF',
    tint: '#EFEAFF',
    tag: 'Rest first, then the next step.',
    meaning: 'You’re running low on energy and the way forward isn’t clear yet. That’s a really common place to be, and it’s not a sign you’re doing anything wrong. When you’re depleted, pushing for big decisions usually backfires. Rest and steadiness come first. Clarity tends to follow.',
    oneLine: 'running low on energy, with the way forward not clear yet',
    week1: 'Pick one small daily reset that takes 10 minutes or less, like a walk, a proper lunch break or an earlier night, and keep it for seven days. That’s it. That’s week one.',
    weeks: PLANS.recharge,
  },
  explore: {
    name: 'Explore',
    color: '#A8DBFF',
    tint: '#E4F4FF',
    tag: 'Energy, ideas, and room to explore.',
    meaning: 'You’ve got energy to put into a change. What’s missing is a clear direction to point it at. That’s a good problem to have. The risk is spending that energy on scattered ideas or endless research. The next step is getting clear on what you value and what you’re good at, then testing a few ideas in the real world.',
    oneLine: 'full of energy for a change, but without a clear direction yet',
    week1: 'Write down the five things that matter most to you in work, in order. Then list three things you know, three things you can do well, and three things you love. Keep them somewhere you’ll see them.',
    weeks: PLANS.explore,
  },
  unstick: {
    name: 'Unstick',
    color: '#FFC27A',
    tint: '#FFF0DC',
    tag: 'One small step, then the next.',
    meaning: 'You have a fair idea of where you want to go, but getting started feels harder than it should. That’s not laziness. It’s usually a mix of low energy, too many moving parts and something underneath that makes the first step feel heavy. The way through is smaller steps than you think, and some support with what’s in the way.',
    oneLine: 'fairly clear on where you want to go, but finding it hard to get started',
    week1: 'Name the one career task you keep putting off. Then shrink it until it takes 15 minutes, like “open a new email and write the first line”. Do that one thing this week.',
    weeks: PLANS.unstick,
  },
  launch: {
    name: 'Launch',
    color: '#C9EF6E',
    tint: '#EEF9D3',
    tag: 'Ready to make the move.',
    meaning: 'You know where you’re heading and you’ve got the energy to go for it. Now it’s about making sure it’s the right move: test it in the real world, weigh it against what matters to you, and turn it into a plan with first steps you’ll actually take.',
    oneLine: 'clear on where you’re heading and ready to go for it',
    week1: 'Write your direction in one line. Then write your top five values and your must-haves: the lowest pay you’d accept, the most hours a week and where you’ll work. Does it fit your life? That’s week one.',
    weeks: PLANS.launch,
  }
}

// One tip per answer to "What's most in the way?".
export const BLOCKER_TIPS = {
  confidence: 'Keep a wins list as you go, and add a strengths step to week one.',
  time: 'Keep every step to 30 minutes or less, and book the time in your calendar first.',
  options: 'Do the week-two options exercise early: ten ideas in 20 minutes, with no filtering.',
  energy: 'Go gently: keep each step to its smallest version and put rest first.',
  decide: 'Score each option out of 5 against your top five values. The one you keep hoping scores well is worth noticing.'
}

// Extra lines added to the plan from the situation and personalise answers.
// Where to get real help with burnout. Australian services, as the rest of
// the safety copy is (Lifeline, Beyond Blue).
export const BURNOUT_SUPPORT = 'Please book in with your GP this week, before anything in this plan. Burnout this heavy affects sleep, health and mood, and your GP can check what’s going on and refer you to a psychologist (a Mental Health Treatment Plan gives you Medicare-rebated sessions). If you’re employed, your workplace’s Employee Assistance Program (EAP) offers free, confidential counselling, often within days. Beyond Blue is there to talk any time on 1300 22 4636.'

// For the daily emails of people with severe burnout, at the end of weeks 1 and 2.
export const BURNOUT_REMINDER = 'If the exhaustion hasn’t eased, this is your reminder to book in with your GP. They can refer you to a psychologist, and your workplace’s EAP (if you have one) offers free, confidential counselling. Beyond Blue is there any time on 1300 22 4636. Looking after yourself comes before this plan.'

export function burnoutNote(result, personal = {}) {
  if (result.severeBurnout) return `Your answers show a lot of burnout. ${BURNOUT_SUPPORT}`
  if (result.burnout || personal.block === 'energy') return 'You mentioned feeling burnt out by work, so put rest first and keep every step small. If it’s been going on for a few weeks, talk to your GP. They can check for anything physical and refer you to a psychologist or counsellor if that would help.'
  return ''
}

// One line added to the plan for the answers that need it.
export const NEED_TIPS = {
  job: 'You said it’s the job hunt that’s hard, so start small: pick one job ad you’d really want, and underline the three things it asks for most. Everything you send should show those three.',
  recover: 'You’ve had a big setback, so nothing here is urgent. Keep every step small, and lean on someone you trust. If it’s sitting heavily, your GP can help, and Lifeline is there any time on 13 11 14.'
}

export function planTweaks(answers, personal = {}, result = score(answers)) {
  const tweaks = []
  if (answers.need && NEED_TIPS[answers.need]) tweaks.push(NEED_TIPS[answers.need])
  const sat = answers.sat
  if (answers.sit === 'employed' && sat) {
    if (sat <= 2) tweaks.push('Your steps are sized for evenings and weekends. One question to sit with: what would need to change in your current job for you to stay?')
    else tweaks.push('You’re mostly happy in your job, so start by looking for growth where you are, like a promotion, a new project or shaping your role, before looking elsewhere.')
  }
  const bySituation = {
    between: 'Set yourself a simple daily routine in week one. Structure helps a lot between jobs, and check what income support you can access.',
    returning: 'In week one, list the skills you gained during your break. They count, and they’re part of what you bring.',
    change: 'Add a list of your transferable skills, and plan one coffee chat with someone already doing the work.',
    study: 'Where you can, test ideas with real experience: volunteering, projects or an internship.'
  }
  // In Recharge, rest comes first: no coffee chats or fast-tracking yet.
  const resting = result.quadrant === 'recharge'
  if (bySituation[answers.sit] && !(resting && answers.sit === 'change')) tweaks.push(bySituation[answers.sit])

  if (personal.time === 'exploring') tweaks.push('Take this at a softer pace. One step a week is plenty.')
  if (personal.time === 'asap' && !resting) tweaks.push('Want to move fast? Do each week’s steps in the first three days, then use the rest of the week to start on the next one.')

  // Burnout gets its own line below.
  if (personal.block !== 'energy' && BLOCKER_TIPS[personal.block]) tweaks.push(BLOCKER_TIPS[personal.block])
  // Burnout goes first: it changes how the rest of the plan should be read.
  const burnt = burnoutNote(result, personal)
  if (burnt) tweaks.unshift(burnt)
  return tweaks
}
