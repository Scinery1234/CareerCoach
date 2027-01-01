// The demo's settings, kept apart from newpage-demo.js so pure code (buildMe, the coach prompt)
// can read them without loading the database client.
import { cleanValues } from '../content/values.js'
import { KIT_DAYS, KIT_MESSAGES, SAY, openerOf } from '../content/kits.js'

export const DEMO = {
  hours: 24,
  // Per demo visitor. Documents have no per-visitor limit (null), so people can see the
  // writers work properly; the daily cap across all visitors still holds the cost down.
  caps: { messages: 15, docs: null },
  // Across all free visitors, per day. A kit holds 40 messages, so this is room for 50 people using all of theirs.
  dailyCap: { messages: 2000, docs: 60 },
  domain: 'demo.newpage.invalid',
  // The longest a demo can be kept alive while someone pays to keep it (from when it started).
  keepWindowHours: 36
}

export const isDemo = member => member?.source === 'demo'

// The test demo (/demo/test): the same demo, for testing, with room to use it properly.
// Its members carry this marker in demo_code, so no database change is needed.
export const TEST_DEMO = { marker: 'TEST-DEMO', hours: 14 * 24, caps: { messages: 200, docs: null } }
export const isTestDemo = member => isDemo(member) && member?.demo_code === TEST_DEMO.marker
// Someone here for free: the $1 documents and the second half of the Compass are for them to choose.
// Testers see everything a member sees.
export const isFreeVisitor = member => isDemo(member) && !isTestDemo(member)
// Steps 6 to 10 and the report are closed to them, unless they bought the whole Compass (markCompass).
export const compassLocked = member => isFreeVisitor(member) && !member.compass_open
// Someone who gave their email gets the free kit: longer, and more messages (content/kits.js).
export const KIT = { hours: KIT_DAYS * 24, caps: { messages: KIT_MESSAGES, docs: DEMO.caps.docs } }
export const hasKit = member => isDemo(member) && !isTestDemo(member) && !!member?.demo_email
export const demoCaps = member => (isTestDemo(member) ? TEST_DEMO.caps : hasKit(member) ? KIT.caps : DEMO.caps)
// When their free time ends once we have their email. Counted from when they started, so giving it
// again never adds more, and never sooner than what they already have (a $1 document adds a week).
export const kitUntil = member => new Date(Math.max(new Date(member.created_at || Date.now()).getTime() + KIT.hours * 3600e3, new Date(member.access_until || 0).getTime())).toISOString()

// Free chats are kept this long so the team can read them and make Skaiy better (the privacy page
// says so). The visitor's own access still ends after `hours`. Demos made before this existed have
// no demo_keep_until: they are deleted when their time is up and are never shown to anyone.
export const KEEP_CHAT_DAYS = 90

// Someone who arrived through /try or the quiz has already said what is in the way, so Skaiy opens
// on that, in the focus that fits: `coach` is the focus the chat opens in.
export const DEMO_NEEDS = {
  start: {
    coach: 'action',
    opener: openerOf(SAY.start),
    starters: SAY.start.starters,
    lead: 'They know what they want but can’t get themselves started. Do not shrink the task for them or suggest a step. Help them see what happens just before they put it off, what that is protecting them from, and what would make it easier to carry, until they name their own next step.'
  },
  job: {
    coach: 'career',
    opener: 'Let’s make the job hunt lighter. What kind of job are you going for, and what’s the hardest part right now?',
    starters: ['My resume', 'I’m not hearing back', 'I don’t have time to apply'],
    lead: 'They know what they want and need practical help with the job hunt. Find out the kind of job and where they are stuck. The Resume writer (under Tools) turns their own work history and one job ad into a tailored resume, and a button for it shows on their screen under this chat: point them to it early, as soon as it would help.'
  },
  direction: {
    coach: 'career',
    opener: 'That’s an honest place to start, and we can work it out from what matters to you. What’s one part of work, now or in the past, that you’d hate to lose?',
    starters: ['The people', 'Flexible hours', 'Learning new things'],
    lead: 'They really don’t know what they want. Draw out what matters to them, one question at a time. Never suggest a career, job, field or direction yourself, even if they ask: say kindly that it would only be a guess, and that the Compass is where they work out a direction of their own. A button for the Compass shows on their screen under this chat: after two or three answers, point them to it and say how what they have told you fits its first step.'
  },
  // They saw the support numbers first, then chose one of these two.
  recover: {
    coach: 'charge',
    opener: 'Thanks for telling me. There’s nothing to fix or decide here. From 1 to 10, how strong is the feeling you’re carrying right now?',
    starters: null,
    lead: 'They have had a big setback and need to recover before thinking about what is next. Go gently: no career planning, no goals, no pushing. If they rate the feeling 9 or 10, or sound like they are struggling, their screen shows the support numbers: say kindly that talking to a person can help, ask if someone is with them or could be, and do not continue the exercise until they say they want to. This is coaching, not therapy; if it sounds like more than coaching can hold, say so and suggest their GP.'
  },
  other: {
    coach: 'career',
    opener: openerOf(SAY.other),
    starters: null,
    lead: 'None of the usual answers fitted them. Find out in their own words what is going on, then point them to the tool that fits, if one does.'
  }
}
// After a setback, "my mind goes to the worst" opens CBT instead of Reducing the charge.
const RECOVER_CBT = {
  ...DEMO_NEEDS.recover, coach: 'cbt',
  opener: 'Thanks for telling me. There’s nothing to decide here, and we’ll take it one step at a time. What’s the thought that keeps coming back?',
  starters: ['I’ll never recover from this', 'It was my fault', 'It’s going to happen again']
}
// "The job hunt" asks which part is hardest first. `said` finishes their first message.
export const JOB_FOCUS = {
  resume: {
    ...DEMO_NEEDS.job, said: 'The hard part is my resume.',
    opener: 'Let’s get your resume working for you. What job do you want it for, and what do you have so far?',
    starters: ['I have an old one', 'I’m starting from scratch', 'I don’t know what to put in it']
  },
  apply: {
    coach: 'career', said: 'The hard part is applications.',
    opener: openerOf(SAY.apply),
    starters: SAY.apply.starters,
    lead: 'They need help with job applications. If they are not sending them, do not hand them tips or targets: help them see what happens just before they stop (time, energy, feeling not good enough, fear of a no) until they name their own next step. If they send them and hear nothing back, be practical: ask what kind of jobs, roughly how many, and whether they change their resume for each one. If the resume looks like the problem, point them to the Resume writer (under Tools), which matches it to one job ad.'
  },
  cover: {
    coach: 'career', said: 'The hard part is cover letters.',
    opener: 'Cover letters get easier with one real example in them. What job is this one for, and what makes you want it?',
    starters: ['I never know how to start', 'Mine all sound the same', 'I don’t have the job ad yet'],
    lead: 'They need help with a cover letter. Find out the job, why they want it, and one real example from their own work that shows they can do it. The Cover letter writer (under Tools) drafts the letter from one job ad and their resume, and a button for it shows on their screen under this chat: point them to it once they have an example.'
  },
  interview: {
    coach: 'career', practice: true, said: 'The hard part is interviews.',
    opener: openerOf(SAY.interview),
    starters: SAY.interview.starters,
    lead: 'They want help with job interviews. Once you know the job, run a short mock interview: ask one realistic question, wait for their answer, then say what worked, give one thing to improve and a tighter version of one of their own lines, and ask the next. Never invent experience for them. If they freeze or say they are nervous, slow down and ask what the hardest moment is before you go on. After three or four questions, sum up their strongest answer and the one to work on, and ask if they want to keep going.'
  }
}
// The second choice they can make, for the two answers that have one. Anything else is ignored.
const FOCUSES = { recover: ['charge', 'cbt'], job: Object.keys(JOB_FOCUS) }
export const cleanFocus = (need, focus) => (Object.hasOwn(FOCUSES, need || '') && FOCUSES[need].includes(focus) ? focus : null)
// Tools that are off for everyone (features.js) but open for someone who asked for that very thing.
export const focusFeatures = (need, focus) => (need === 'job' && focus === 'cover' ? ['cover'] : [])
export const demoNeed = member => (isDemo(member) && Object.hasOwn(DEMO_NEEDS, member.demo_need || '') ? member.demo_need : null)
export const needSetup = (need, focus) => (need === 'recover' && focus === 'cbt' ? RECOVER_CBT : need === 'job' && cleanFocus(need, focus) ? JOB_FOCUS[focus] : DEMO_NEEDS[need] || null)
// How this visitor's chat was set up, or null for a chat that didn't start from a tapped answer.
// The five values they picked become the replies to tap.
export function demoSetup(member) {
  const need = demoNeed(member)
  if (!need) return null
  const set = needSetup(need, member.demo_source?.focus)
  const values = need === 'direction' ? cleanValues(member.demo_source?.values) : null
  return values ? { ...set, opener: valuesOpener(values), starters: values } : set
}
export const valuesOpener = v => `${v.slice(0, -1).join(', ')} and ${v.at(-1)}: that already says a lot about you. Which one do you get the least of at work right now?`

// What they worked out, on a card they can keep. Only these two focuses end in one.
export const CARD_LABELS = {
  action: { title: 'What you worked out', a: 'In the way', b: 'My next step' },
  cbt: { title: 'Your thought card', a: 'The thought', b: 'A fairer version, in my words' }
}
export function cleanCard(coach, raw) {
  const line = v => String(v || '').replace(/https?:\/\/\S+|www\.\S+/gi, '').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 160)
  const a = line(raw?.a), b = line(raw?.b)
  return CARD_LABELS[coach] && a && b ? { coach, a, b } : null
}

// Skaiy's first words in a demo. The visitor starts with an empty member and this question, and
// the conversation that follows is what fills the "What Skaiy knows about you" panel.
export const DEMO_OPENER = 'Hi, I’m Skaiy, an AI career coach. First, what should I call you, and what’s on your mind about work right now?'
