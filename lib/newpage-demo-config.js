// The demo's settings, kept apart from newpage-demo.js so pure code (buildMe, the coach prompt)
// can read them without loading the database client.
export const DEMO = {
  hours: 24,
  // Per demo visitor. Documents have no per-visitor limit (null), so people can see the
  // writers work properly; the daily cap across all visitors still holds the cost down.
  caps: { messages: 15, docs: null },
  dailyCap: { messages: 600, docs: 60 }, // across all demo visitors, per day
  domain: 'demo.newpage.invalid',
  // The longest a demo can be kept alive while someone pays to keep it (from when it started).
  keepWindowHours: 36
}

export const isDemo = member => member?.source === 'demo'

// The test demo (/demo/test): the same demo, for testing, with room to use it properly.
// Its members carry this marker in demo_code, so no database change is needed.
export const TEST_DEMO = { marker: 'TEST-DEMO', hours: 14 * 24, caps: { messages: 200, docs: null } }
export const isTestDemo = member => isDemo(member) && member?.demo_code === TEST_DEMO.marker
export const demoCaps = member => (isTestDemo(member) ? TEST_DEMO.caps : DEMO.caps)

// Free chats are kept this long so the team can read them and make Skaiy better (the privacy page
// says so). The visitor's own access still ends after `hours`. Demos made before this existed have
// no demo_keep_until: they are deleted when their time is up and are never shown to anyone.
export const KEEP_CHAT_DAYS = 90

// Someone who arrived through /try has already said what is in the way. Skaiy opens on that, with
// a question that is easy to answer, and three replies to tap for people who don't want to type.
export const DEMO_NEEDS = {
  start: {
    opener: 'That’s common, and it isn’t laziness. The task is usually too big, or it feels loaded. What’s the one thing you keep putting off?',
    starters: ['Applying for jobs', 'Messaging someone', 'Making a decision'],
    lead: 'They know what they want but can’t get themselves started. Find the one task they keep putting off, what makes it heavy, and help them shrink it to a first physical action of 15 minutes or less. A short guided module with a first-step card shows on their screen under this chat: once the task is clear, point them to it.'
  },
  job: {
    opener: 'Let’s make the job hunt lighter. What kind of job are you going for, and what’s the hardest part right now?',
    starters: ['My resume', 'I’m not hearing back', 'I don’t have time to apply'],
    lead: 'They know what they want and need practical help with the job hunt. Find out the kind of job and where they are stuck. The Resume writer (under Tools) turns their own work history and one job ad into a tailored resume, and a button for it shows on their screen under this chat: point them to it early, as soon as it would help.'
  },
  direction: {
    opener: 'That’s an honest place to start, and we can work it out from what matters to you. What’s one part of work, now or in the past, that you’d hate to lose?',
    starters: ['The people', 'Flexible hours', 'Learning new things'],
    lead: 'They really don’t know what they want. Draw out what matters to them, one question at a time. The Compass (under Tools) is ten short steps from their values to first steps, and a button for it shows on their screen under this chat: after two or three answers, point them to it and say how what they have told you fits its first step.'
  },
  recover: {
    opener: 'I’m sorry, that sounds hard. There’s no rush here, and nothing to decide today. What’s been taking the most out of you lately?',
    starters: ['I lost my job', 'I’m burnt out', 'I’d rather not say yet'],
    lead: 'They have had a big setback and need to recover before thinking about what is next. Go gently: no career planning, no goals, no pushing. Listen, name what is hard in plain words, and help them find one small thing that would make this week easier. If they sound like they are struggling, suggest their GP and a helpline, kindly and early. A short guided module on rest shows on their screen under this chat: mention it once if it fits.'
  },
  other: {
    opener: 'No problem, tell me in your own words. What’s on your mind about work right now?',
    starters: null,
    lead: 'None of the usual answers fitted them. Find out in their own words what is going on, then point them to the tool that fits, if one does.'
  }
}
export const demoNeed = member => (isDemo(member) && Object.hasOwn(DEMO_NEEDS, member.demo_need || '') ? member.demo_need : null)

// Skaiy's first words in a demo. The visitor starts with an empty member and this question, and
// the conversation that follows is what fills the "What Skaiy knows about you" panel.
export const DEMO_OPENER = 'Hi, I’m Skaiy, an AI career coach. I remember what you tell me, so I’d like to get to know you, and you’ll see what I’ve noted appear on screen as we talk. First, what should I call you, and what’s on your mind about work right now?'
