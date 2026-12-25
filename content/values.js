// The values in step 1 of the Compass, shared by the browser and the server. The quiz, the AI Career
// Coach page and dowithlife.com/what-should-i-do-with-my-life let people start that step before they
// open the Compass. We never turn them into jobs or directions: the Compass is where a direction
// comes from, worked out by the person themselves.
export const VALUES = [
  'Achievement', 'Adventure', 'Balance', 'Beauty', 'Belonging', 'Calm', 'Care', 'Community', 'Courage',
  'Creativity', 'Culture', 'Curiosity', 'Faith', 'Fairness', 'Family', 'Freedom', 'Friendship', 'Fun',
  'Growth', 'Health', 'Home', 'Honesty', 'Hope', 'Humour', 'Independence', 'Joy', 'Justice',
  'Kindness', 'Learning', 'Love', 'Loyalty', 'Making a difference', 'Money', 'Nature', 'Peace', 'Purpose',
  'Respect', 'Security', 'Simplicity', 'Spirituality', 'Stability', 'Success', 'Teamwork', 'Trust', 'Wisdom'
]
export const VALUE_COUNT = 5 // the fewest step 1 needs

// The ones shown on the quiz, so they fit a phone screen. The rest are waiting in the Compass.
export const QUICK_VALUES = ['Balance', 'Learning', 'Family', 'Creativity', 'Independence', 'Security', 'Making a difference', 'Adventure', 'Calm', 'Money', 'Teamwork', 'Nature', 'Growth', 'Care', 'Fairness', 'Curiosity', 'Achievement', 'Fun']

// Exactly five different known values, or null.
export function cleanValues(raw) {
  if (!Array.isArray(raw) || raw.length !== VALUE_COUNT) return null
  const out = [...new Set(raw)].filter(v => VALUES.includes(v))
  return out.length === VALUE_COUNT ? out : null
}
