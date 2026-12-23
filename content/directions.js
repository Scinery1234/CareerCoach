// "I really don't know what I want": the person taps three things they'd hate to lose about work,
// and gets three directions worth a look. A plain lookup, shared by the browser and the server, so
// it is instant and the emailed list always matches the screen. These are ideas to test, never a
// verdict on what someone should do. `value` is the matching card in the Compass.
export const PICKS = [
  { v: 'people', l: 'People', value: 'Teamwork' },
  { v: 'helping', l: 'Helping others', value: 'Care' },
  { v: 'flexible', l: 'Flexible hours', value: 'Balance' },
  { v: 'learning', l: 'Learning new things', value: 'Learning' },
  { v: 'making', l: 'Making things', value: 'Creativity' },
  { v: 'solving', l: 'Solving problems', value: 'Curiosity' },
  { v: 'calm', l: 'Calm and quiet', value: 'Calm' },
  { v: 'variety', l: 'Variety', value: 'Adventure' },
  { v: 'steady', l: 'A steady income', value: 'Security' },
  { v: 'outdoors', l: 'Being outdoors', value: 'Nature' },
  { v: 'freedom', l: 'Working my own way', value: 'Independence' },
  { v: 'meaning', l: 'Work that matters', value: 'Making a difference' }
]
export const PICK_COUNT = 3

// Kept to kinds of work rather than job titles that need a particular degree, wherever possible.
export const DIRECTIONS = [
  { t: 'Program and project coordination', d: 'Keeping people, dates and details moving', tags: ['people', 'variety', 'solving', 'steady', 'flexible'] },
  { t: 'Learning and development', d: 'Helping others grow at work', tags: ['people', 'helping', 'learning', 'variety'] },
  { t: 'Community engagement', d: 'Bringing local people together around something', tags: ['people', 'meaning', 'variety', 'outdoors', 'helping'] },
  { t: 'Support work', d: 'Helping someone live the life they want', tags: ['helping', 'meaning', 'flexible', 'people', 'outdoors'] },
  { t: 'Allied health assistance', d: 'Working beside therapists, with people recovering', tags: ['helping', 'meaning', 'steady', 'learning'] },
  { t: 'Research and insights', d: 'Finding out what’s really going on, and explaining it', tags: ['learning', 'solving', 'calm', 'flexible', 'meaning'] },
  { t: 'Data and reporting', d: 'Making sense of numbers so others can decide', tags: ['solving', 'steady', 'calm', 'flexible', 'learning'] },
  { t: 'Bookkeeping and accounts', d: 'Orderly work that every organisation needs', tags: ['steady', 'calm', 'flexible', 'freedom', 'solving'] },
  { t: 'Content and communications', d: 'Writing and making things people understand', tags: ['making', 'flexible', 'learning', 'variety', 'freedom'] },
  { t: 'Design for websites and apps', d: 'Working out what people need, then shaping it', tags: ['making', 'solving', 'flexible', 'learning'] },
  { t: 'Freelancing in what you already know', d: 'Your current skills, on your own terms', tags: ['freedom', 'flexible', 'variety', 'making'] },
  { t: 'A skilled trade', d: 'Making and fixing things with your hands', tags: ['making', 'solving', 'steady', 'outdoors', 'freedom'] },
  { t: 'Parks, land care and conservation', d: 'Looking after places, out in the weather', tags: ['outdoors', 'meaning', 'calm', 'variety', 'making'] },
  { t: 'Horticulture and nursery work', d: 'Growing things, with quieter days', tags: ['outdoors', 'calm', 'making', 'steady', 'learning'] },
  { t: 'Libraries, archives and records', d: 'Quiet, careful work that helps people find things', tags: ['calm', 'learning', 'steady', 'helping'] },
  { t: 'Workplace health and safety', d: 'On site, solving things before they go wrong', tags: ['solving', 'steady', 'outdoors', 'variety', 'helping'] },
  { t: 'Policy and advocacy', d: 'Changing the rules that shape people’s lives', tags: ['meaning', 'learning', 'solving', 'helping'] },
  { t: 'Running a small local business', d: 'Your idea, your customers, your way', tags: ['freedom', 'people', 'making', 'variety', 'outdoors'] },
  { t: 'Tutoring and training', d: 'Teaching something you know well', tags: ['helping', 'flexible', 'freedom', 'learning', 'calm'] },
  { t: 'Customer success and account care', d: 'Looking after the same people over time', tags: ['people', 'steady', 'helping', 'solving', 'flexible'] }
]

export const pickOf = v => PICKS.find(p => p.v === v) || null

// Exactly three different known picks, or null.
export function cleanPicks(raw) {
  if (!Array.isArray(raw)) return null
  const out = [...new Set(raw)].filter(pickOf)
  return out.length === PICK_COUNT && raw.length === PICK_COUNT ? out : null
}

// The three that share most with what they picked. `fits` says which of their picks each one keeps.
export function directionsFor(picks) {
  return DIRECTIONS
    .map((d, i) => ({ d, i, fits: picks.filter(p => d.tags.includes(p)) }))
    .sort((a, b) => b.fits.length - a.fits.length || a.d.tags.length - b.d.tags.length || a.i - b.i)
    .slice(0, 3)
    .map(({ d, fits }) => ({ title: d.t, text: d.d, fits: fits.map(p => pickOf(p).l) }))
}
export const picksText = picks => picks.map((p, i) => (i ? pickOf(p).l.toLowerCase() : pickOf(p).l)).join(', ')
