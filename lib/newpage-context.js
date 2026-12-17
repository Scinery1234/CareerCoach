// What Skaiy knows about a member, and who else may see it.
//
// Privacy levels (what your coach, the human coach, can see; Skaiy always uses the
// member's context, or it couldn't coach them):
//   private  nothing: your coach can't see chats or what Skaiy has learned
//   share    only what the member chooses to share with the Share button
//   all      all their chats and what Skaiy has learned
// A member who hasn't chosen yet (null) is treated as private.
export const PRIVACY = ['private', 'share', 'all']
export const PRIVACY_TEXT = {
  private: { title: 'Nothing', body: 'Your coach can’t see your chats with Skaiy or what Skaiy has learned about you. Skaiy still uses it to coach you.' },
  share: { title: 'Only what I share', body: 'Your coach sees a chat, or your context, only when you press “Share with your coach”. You can take a share back any time.' },
  all: { title: 'All my chats', body: 'Your coach can read your chats with Skaiy and what Skaiy has learned about you, including your answers about yourself and your resume.' }
}
export const cleanPrivacy = v => (PRIVACY.includes(v) ? v : null)

export const MBTI = ['ISTJ', 'ISFJ', 'INFJ', 'INTJ', 'ISTP', 'ISFP', 'INFP', 'INTP', 'ESTP', 'ESFP', 'ENFP', 'ENTP', 'ESTJ', 'ESFJ', 'ENFJ', 'ENTJ']

// "About you": every question is optional. `type` is select, text or long.
export const ABOUT = [
  { id: 'mbti', label: 'Your Myers-Briggs type', type: 'select', options: [...MBTI, 'Not sure', 'I haven’t taken it'], hint: 'If you know it. Skaiy uses it lightly, as one clue about how you like to work, never as a label.' },
  { id: 'otherTypes', label: 'Other personality or strengths results', type: 'text', hint: 'For example Enneagram, DISC, CliftonStrengths or VIA.', max: 200 },
  { id: 'stage', label: 'Where are you in your working life right now?', type: 'select', options: ['Studying', 'Starting out', 'Working and happy', 'Working and unhappy', 'Between jobs', 'Returning after a break', 'Changing fields', 'Winding down'] },
  { id: 'strengths', label: 'What do people say you’re good at?', type: 'long', max: 500 },
  { id: 'energy', label: 'What gives you energy at work, and what drains you?', type: 'long', max: 600 },
  { id: 'style', label: 'How do you like to work?', type: 'select', options: ['Mostly on my own', 'A mix', 'Mostly with people'] },
  { id: 'limits', label: 'Is anything limiting your options?', type: 'long', hint: 'Hours, location, caring, health, visa, and the lowest pay you need to cover your living costs. Share only what you’re comfortable with.', max: 600 },
  { id: 'goals', label: 'What would a good year look like?', type: 'long', max: 600 },
  { id: 'coachStyle', label: 'How would you like Skaiy to coach you?', type: 'select', options: ['Gently', 'Straight talk', 'A mix', 'Challenge me'] },
  { id: 'more', label: 'Anything else you’d like Skaiy to know?', type: 'long', max: 800 }
]

export function cleanAbout(raw) {
  const b = raw && typeof raw === 'object' ? raw : {}
  const out = {}
  for (const q of ABOUT) {
    const v = typeof b[q.id] === 'string' ? b[q.id].trim() : ''
    if (!v) continue
    if (q.type === 'select') { if (q.options.includes(v)) out[q.id] = v } else out[q.id] = v.slice(0, q.max || 500)
  }
  return out
}

export const aboutLines = about => ABOUT.filter(q => about?.[q.id]).map(q => `${q.label} ${about[q.id]}`)

// The notes Skaiy keeps. Short, one fact each.
export const cleanNote = v => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, 300) : '')
export const MEMORY_LIMIT = 80

// True when a new note says what one already does (so Skaiy doesn't keep repeating itself).
export function isDuplicateNote(note, existing) {
  const norm = s => s.toLowerCase().replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim()
  const n = norm(note)
  return existing.some(e => { const x = norm(e); return x === n || (x.length > 20 && n.includes(x)) || (n.length > 20 && x.includes(n)) })
}

// What a "share" captures.
export const SHARE_KINDS = ['chat', 'context']
export const CHAT_SHARE_LIMIT = 40

// Other documents a member uploads for Skaiy and their coach (a job ad, a performance review,
// notes). Only the text is kept, encrypted like the resume.
export const UPLOAD_LIMIT = 6
export const UPLOAD_CHARS = 15000
const UPLOAD_ID = /^[0-9a-f-]{36}$/i
export function cleanUploads(d) {
  const files = Array.isArray(d?.files) ? d.files : []
  return files.filter(f => f && UPLOAD_ID.test(String(f.id)) && typeof f.text === 'string' && f.text.trim()).slice(0, UPLOAD_LIMIT)
    .map(f => ({
      id: String(f.id),
      name: String(f.name || '').replace(/\s+/g, ' ').trim().slice(0, 120) || 'Document',
      text: f.text.slice(0, UPLOAD_CHARS),
      at: String(f.at || '').slice(0, 30)
    }))
}
