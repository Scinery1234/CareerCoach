// The free kit people get for their email, on the Do With Life quiz and the AI Career Coach page
// (/try). One list, shared by the screen that asks for the email and the email itself, so what we
// say is in the kit is what arrives. The wording of Skaiy's first questions lives here too, because
// the page asks them before the chat opens.
export const KIT_DAYS = 7       // how long Skaiy and the tools stay open, from when they started
export const KIT_MESSAGES = 40  // messages to Skaiy in that time

// Skaiy's first question, asked on the page. `lead` + `ask` is also how the chat opens.
export const SAY = {
  start: {
    lead: 'You already know what you want, so let’s look at what’s stopping you.',
    ask: 'What’s the thing you keep not starting?',
    starters: ['Applying for jobs', 'Messaging someone', 'Making a decision']
  },
  other: {
    lead: 'No problem, tell me in your own words.',
    ask: 'What’s on your mind about work right now?',
    starters: null
  },
  apply: {
    lead: 'Applications are hard work.',
    ask: 'What’s closer for you: they’re not getting sent, or you send them and hear nothing back?',
    starters: ['I’m not sending them', 'I hear nothing back', 'A bit of both']
  },
  interview: {
    lead: 'Let’s practise. I’ll ask one question at a time and tell you what worked.',
    ask: 'What job is the interview for?',
    starters: ['I don’t have one booked yet', 'I freeze when they ask about me', 'I never get past the first one']
  }
}
// One thing to try, shown on the Do With Life quiz before we ask for an email: they get something
// useful first, and the email is for more of it. Keyed by the starter they tapped; `any` is for people
// who wrote their own words. Something to do, never a job or direction we picked for them.
export const FIRST = {
  start: {
    any: { title: 'Shrink it to 15 minutes', text: 'What’s the very first thing you’d have to do? “Open a new email and write one line” counts. “Sort out my career” doesn’t. Pick a time this week and do only that.' },
    'Applying for jobs': { title: 'Open one job. Don’t apply yet.', text: 'Find one you’d really want and copy out the three things they ask for most. Then stop. That’s today done, in 15 minutes.' },
    'Messaging someone': { title: 'Write two lines. Don’t send them yet.', text: 'One line on why you thought of them, and one question they could answer in a minute. Save it as a draft, and pick the time tomorrow when you’ll send it.' },
    'Making a decision': { title: 'Pick the day, not the answer', text: 'Write down your options. Under each, put the one thing you’d need to know to choose it. Now pick the day you’ll decide, and find out one of those things before then.' }
  },
  other: {
    any: { title: 'Get it onto one line', text: 'Write down the part of work that takes up the most room in your head. Next to it, write what “better” would look like a month from now. That line is the thing to start with.' }
  },
  apply: {
    any: { title: 'Check the top half of page one', text: 'Take the last ad you liked and find the three things it asks for most. Are all three in the top half of your resume’s first page? If not, fix that before anything else.' },
    'I’m not sending them': { title: 'Give one application 45 minutes', text: 'Pick one job where you have most of what they ask for. Set a timer for 45 minutes. When it goes off, send what you’ve got.' },
    'A bit of both': { title: 'Send two this week, not ten', text: 'Choose two jobs. For each, put the three things they ask for most in the top half of page one. Then send both by Friday.' }
  },
  interview: {
    any: { title: 'Get one story ready', text: 'Think of a time you fixed a problem at work: what was going on, what you did and how it ended. Tell it out loud in under two minutes. You can use it for a lot of questions.' },
    'I freeze when they ask about me': { title: 'Learn three sentences', text: 'What you do now. One thing you’re proud of. Why this job. Say them out loud five times today, so they’re there when you need them.' },
    'I never get past the first one': { title: 'Ask one question', text: 'Email the last place that said no: “What’s one thing that would have made my interview stronger?” Some won’t answer. One that does can change the next interview.' }
  }
}
const listOf = v => `${v.slice(0, -1).join(', ')} and ${v.at(-1)}`
export function firstOf(need, focus, said, values) {
  if (need === 'direction') return values?.length ? { title: 'Which of your five is missing?', text: `${listOf(values)}. Think about last week, and tick each one your work gave you. The ones with no tick are a good clue to what needs to change.` } : null
  const f = FIRST[need === 'job' ? focus : need]
  return f ? (Object.hasOwn(f, said || '') ? f[said] : f.any) : null
}
export const sayOf = (need, focus) => SAY[need === 'job' ? focus : need] || null
export const openerOf = s => `${s.lead} ${s.ask}`

// Each kit comes with one whole guide from the members' library (content/program-library.js).
// `short` is its name on the screen, where every line has to fit a phone; the email uses `title`.
const GUIDES = {
  unstick: { id: 'lib-unstick-toolkit', title: 'Ten tactics when you can’t start', short: 'Ten tactics when you can’t start', text: 'What to try for each kind of stuck' },
  talk: { id: 'lib-explore-questions', title: 'Questions for a career conversation', short: 'A guide to career conversations', text: 'What to ask someone who does the job' },
  apply: { id: 'lib-launch-criteria', title: 'Selection criteria and applications that get replies', short: 'A guide to getting replies', text: 'The formula, with a worked example' },
  interview: { id: 'lib-questions', title: 'Interview questions and how to approach them', short: 'A guide to interview questions', text: 'What each question is really asking' },
  energy: { id: 'lib-recharge-energy', title: 'Your energy audit', short: 'A guide: your energy audit', text: 'A few lines each evening, for one week' },
  scripts: { id: 'lib-scripts', title: 'Scripts for hard work conversations', short: 'Scripts for hard conversations', text: 'Your first sentence for each one' }
}

const COMPASS = { id: 'compass', title: 'The Compass, steps 1 to 5', text: 'Your values, needs and strengths', where: 'tools/compass', button: 'Open my Compass' }
const RESUME = { id: 'resume', title: 'The resume writer', text: 'See yours finished free. Word file $1.', where: 'tools/resume', button: 'Start my resume' }
const COVER = { id: 'cover', title: 'The cover letter writer', text: 'From your own examples. $1 a letter.', where: 'tools/cover', button: 'Start my cover letter' }
const SKAIY = { id: 'skaiy', title: `${KIT_DAYS} days with Skaiy, your AI coach`, text: 'It asks first, and remembers your answers', where: 'coach', button: 'Talk to Skaiy' }
const plan = text => ({ title: 'Your 4-week plan', text })

const KITS = {
  start: { name: 'Get Moving Kit', guide: GUIDES.unstick, tools: [COMPASS, SKAIY], plan: plan('One small step a day, by email') },
  direction: { name: 'Compass Kit', guide: GUIDES.talk, tools: [COMPASS, SKAIY], plan: plan('One small step a day, by email') },
  recover: { name: 'Steady Kit', guide: GUIDES.energy, tools: [SKAIY, { ...COMPASS, title: 'The Compass, for when you’re ready', text: 'Steps 1 to 5: what matters to you' }], plan: plan('Rest comes first. One short email a day') },
  other: { name: 'Next Step Kit', guide: GUIDES.scripts, tools: [COMPASS, SKAIY], plan: plan('One small step a day, by email') },
  job: { name: 'Job Move Kit', guide: GUIDES.apply, tools: [RESUME, SKAIY, COMPASS], plan: plan('One small step a day, by email') },
  cover: { name: 'Job Move Kit', guide: GUIDES.apply, tools: [COVER, SKAIY, COMPASS], plan: plan('One small step a day, by email') },
  interview: { name: 'Interview Kit', guide: GUIDES.interview, tools: [SKAIY, RESUME, COMPASS], plan: plan('One small step a day, by email') }
}
// What someone gets for this answer, or null for an answer we don't know.
export const kitOf = (need, focus) => (need === 'job' && Object.hasOwn(KITS, focus || '') ? KITS[focus] : ['start', 'direction', 'recover', 'other', 'job'].includes(need) ? KITS[need] : null)
