// Which job-search features are switched on. Shared by the browser (/features.js) and the
// server (../features.js), so a hidden feature disappears from the app, from Skaiy's prompt and
// from the API at once. The code for each stays in place: set one back to true to bring it back.
export const FEATURES = {
  resume: true,      // Resume writer and tailoring (back on, Dec 2026)
  cover: true,       // Cover letter writer (on for members and $1 letters, Dec 2026)
  linkedin: false,   // LinkedIn profile writer
  outreach: false,   // Outreach messages
  apply: false,      // Applications log, job alerts, the Sunday apply check
  extension: false,  // The Chrome and Edge Apply extension
  interview: false,  // Skaiy's Interview focus
  offer: false,      // Skaiy's Offer and negotiation focus
  applying: false    // Skaiy's Applying focus
}

export const featureOn = key => FEATURES[key] !== false

// A feature that is off for everyone can be switched on early for one member: their row in
// newpage_members lists it in early_features (set in the database, never in the code).
export const featureFor = (key, early = []) => featureOn(key) || (Array.isArray(early) && early.includes(key))

// The keys a member's early_features may name, kept to the switches above.
export const cleanEarly = early => Array.isArray(early) ? early.filter(k => typeof k === 'string' && k in FEATURES) : []
