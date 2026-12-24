// The Compass's 45 values, and the free first step on dowithlife.com/what-should-i-do-with-my-life:
// pick five, say which matters most, and get three directions worth a look. A plain lookup, shared
// by the browser and the server. These are ideas to test, never a verdict on what someone should do.
import { DIRECTIONS } from './directions.js'

// Each value, with what it tends to ask of work (the tags in directions.js).
export const VALUE_TAGS = {
  Achievement: ['solving', 'learning'], Adventure: ['variety', 'outdoors'], Balance: ['flexible', 'calm'], Beauty: ['making', 'outdoors'],
  Belonging: ['people', 'steady'], Calm: ['calm'], Care: ['helping'], Community: ['people', 'meaning'], Courage: ['freedom', 'meaning'],
  Creativity: ['making'], Culture: ['learning', 'people'], Curiosity: ['learning', 'solving'], Faith: ['meaning', 'helping'], Fairness: ['meaning'],
  Family: ['flexible', 'steady'], Freedom: ['freedom', 'flexible'], Friendship: ['people'], Fun: ['variety', 'people'], Growth: ['learning'],
  Health: ['helping', 'outdoors'], Home: ['flexible', 'steady'], Honesty: ['meaning'], Hope: ['meaning', 'helping'], Humour: ['people', 'variety'],
  Independence: ['freedom'], Joy: ['variety', 'making'], Justice: ['meaning'], Kindness: ['helping'], Learning: ['learning'], Love: ['helping', 'people'],
  Loyalty: ['steady', 'people'], 'Making a difference': ['meaning', 'helping'], Money: ['steady'], Nature: ['outdoors'], Peace: ['calm'],
  Purpose: ['meaning'], Respect: ['people', 'meaning'], Security: ['steady'], Simplicity: ['calm', 'steady'], Spirituality: ['meaning', 'calm'],
  Stability: ['steady'], Success: ['solving', 'freedom'], Teamwork: ['people'], Trust: ['people', 'steady'], Wisdom: ['learning', 'meaning']
}
export const VALUES = Object.keys(VALUE_TAGS)
export const VALUE_COUNT = 5

// Exactly five different known values, most important first, or null.
export function cleanValues(raw) {
  if (!Array.isArray(raw) || raw.length !== VALUE_COUNT) return null
  const out = [...new Set(raw)].filter(v => typeof v === 'string' && Object.hasOwn(VALUE_TAGS, v))
  return out.length === VALUE_COUNT ? out : null
}

const keeps = (d, v) => VALUE_TAGS[v].some(t => d.tags.includes(t))
// How many of the 45 values each direction could keep. Some keep nearly anything, so without
// allowing for that, the same two or three would come up for almost everyone.
const BREADTH = DIRECTIONS.map(d => VALUES.filter(v => keeps(d, v)).length / VALUES.length)

// The three directions that best keep what they picked. The first value counts double.
// `fits` says which of their values each direction could make room for.
export function directionsForValues(values) {
  return DIRECTIONS
    .map((d, i) => {
      const fits = values.filter(v => keeps(d, v))
      return { d, i, fits, score: fits.length + (fits.includes(values[0]) ? 1 : 0) - BREADTH[i] * (VALUE_COUNT + 1) }
    })
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .slice(0, 3)
    .map(({ d, fits }) => ({ title: d.t, text: d.d, fits }))
}
