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

const COMPASS = { id: 'compass', title: 'The Compass', text: 'Ten short steps to a clear direction', where: 'tools/compass', button: 'Open my Compass' }
const RESUME = { id: 'resume', title: 'The resume writer', text: 'See yours finished free. Word file $1.', where: 'tools/resume', button: 'Start my resume' }
const COVER = { id: 'cover', title: 'The cover letter writer', text: 'From your own examples. $1 a letter.', where: 'tools/cover', button: 'Start my cover letter' }
const SKAIY = { id: 'skaiy', title: `${KIT_DAYS} days with Skaiy, your AI coach`, text: 'It asks first, and remembers your answers', where: 'coach', button: 'Talk to Skaiy' }
const plan = text => ({ title: 'Your 4-week plan', text })

const KITS = {
  start: { name: 'Get Moving Kit', guide: GUIDES.unstick, tools: [COMPASS, SKAIY], plan: plan('One small step a day, by email') },
  direction: { name: 'Direction Kit', guide: GUIDES.talk, tools: [{ ...COMPASS, title: 'The Compass, with your picks in it' }, SKAIY], plan: plan('One small step a day, by email') },
  recover: { name: 'Steady Kit', guide: GUIDES.energy, tools: [SKAIY, { ...COMPASS, title: 'The Compass, for when you’re ready' }], plan: plan('Rest comes first. One short email a day') },
  other: { name: 'Next Step Kit', guide: GUIDES.scripts, tools: [COMPASS, SKAIY], plan: plan('One small step a day, by email') },
  job: { name: 'Job Move Kit', guide: GUIDES.apply, tools: [RESUME, SKAIY, COMPASS], plan: plan('One small step a day, by email') },
  cover: { name: 'Job Move Kit', guide: GUIDES.apply, tools: [COVER, SKAIY, COMPASS], plan: plan('One small step a day, by email') },
  interview: { name: 'Interview Kit', guide: GUIDES.interview, tools: [SKAIY, RESUME, COMPASS], plan: plan('One small step a day, by email') }
}
// What someone gets for this answer, or null for an answer we don't know.
export const kitOf = (need, focus) => (need === 'job' && Object.hasOwn(KITS, focus || '') ? KITS[focus] : ['start', 'direction', 'recover', 'other', 'job'].includes(need) ? KITS[need] : null)
