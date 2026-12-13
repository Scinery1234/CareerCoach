// The AI Career Coach resource library: reference guides, scripts and question banks
// that members keep after the four weeks. Some are for everyone; some are
// written for one type. Same body format as the program readings:
// '## ' heading, '- ' bullet, anything else is a paragraph.
import { SHARED_LIBRARY } from './program-library-shared.js'
import { LIBRARY } from './program-library-types.js'

export { SHARED_LIBRARY, LIBRARY }
// Job-search guides stay on AI Career Coach. Do With Life members are there to
// work out direction and energy, so they don't see them.
export const JOB_SEARCH_GUIDES = new Set(['lib-aus-search', 'lib-questions', 'lib-offer', 'lib-launch-criteria', 'lib-launch-referees'])
const HELP_GUIDE = 'lib-recharge-help'

// Severe burnout: the "when to get help" guide goes first, whatever their type.
export function libraryFor(quadrant, { brand = 'aicc', severeBurnout = false } = {}) {
  let list = [...SHARED_LIBRARY, ...(LIBRARY[quadrant] || [])]
  if (brand === 'dwl') list = list.filter(l => !JOB_SEARCH_GUIDES.has(l.id))
  if (severeBurnout) {
    const help = LIBRARY.recharge.find(l => l.id === HELP_GUIDE)
    list = [help, ...list.filter(l => l.id !== HELP_GUIDE)]
  }
  return list
}

// Reading time from the word count (about 170 words a minute), so the label is honest.
for (const l of [...SHARED_LIBRARY, ...Object.values(LIBRARY).flat()]) l.minutes = Math.max(2, Math.round(l.body.join(' ').split(/\s+/).length / 170))
