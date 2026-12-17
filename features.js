// Which job-search features are switched on. Shared by the browser (/features.js) and the
// server (../features.js), so a hidden feature disappears from the app, from Skaiy's prompt and
// from the API at once. The code for each stays in place: set one back to true to bring it back.
export const FEATURES = {
  resume: true,      // Resume writer and tailoring (back on, Dec 2026)
  cover: false,      // Cover letter writer
  linkedin: false,   // LinkedIn profile writer
  outreach: false,   // Outreach messages
  apply: false,      // Applications log, job alerts, the Sunday apply check
  extension: false,  // The Chrome and Edge Apply extension
  interview: false,  // Skaiy's Interview focus
  offer: false,      // Skaiy's Offer and negotiation focus
  applying: false    // Skaiy's Applying focus
}

export const featureOn = key => FEATURES[key] !== false
