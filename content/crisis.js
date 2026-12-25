// Words that mean someone may be in crisis. Shared by the server (every message to Skaiy) and the
// pages that let someone type before a chat opens: they show the support numbers straight away.
// Whole phrases only, so "live in Sydney" and "overdose on coffee" don't trip it, while
// "never wake up" and "better off without me" do.
const CRISIS = [
  'suicide', 'suicidal', 'kill myself', 'end my life', 'take my life', 'want to die', 'wish i was dead', 'wish i were dead',
  'dont want to live(?!\\s+(?:in|at|with|near|on|by|around)\\b)', 'do not want to live(?!\\s+(?:in|at|with|near|on|by|around)\\b)',
  'dont want to be alive', 'no reason to live', 'not worth living', 'better off dead', 'better off without me',
  'never wake up', 'end it all', 'ending it all', 'thinking about ending it',
  'self[- ]?harm', 'hurt myself', 'cut myself', 'cutting myself(?!\\s+off)', 'harm myself', 'starve myself',
  'overdose(?!\\s+on\\s+(?:coffee|caffeine|sugar|chocolate|carbs))'
]
const CRISIS_RE = new RegExp('\\b(?:' + CRISIS.join('|') + ')\\b', 'i')

// Runs on every message the member sends, whatever the model would say.
export function detectCrisis(text) {
  const t = String(text || '').toLowerCase().replace(/[’‘`]/g, "'").replace(/don't/g, 'dont')
  return CRISIS_RE.test(t)
}
