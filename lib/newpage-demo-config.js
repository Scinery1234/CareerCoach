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

// Skaiy's first words in a demo. The visitor starts with an empty member and this question, and
// the conversation that follows is what fills the "What Skaiy knows about you" panel.
export const DEMO_OPENER = 'Hi, I’m Skaiy, an AI career coach. I remember what you tell me, so I’d like to get to know you, and you’ll see what I’ve noted appear on screen as we talk. First, what should I call you, and what’s on your mind about work right now?'
