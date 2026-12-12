// Which job-search features are switched on. Shared by the browser (/features.js) and the
// server (../features.js), so a hidden feature disappears from the app, from Pip's prompt and
// from the API at once. The code for each stays in place: set one back to true to bring it back.
export const FEATURES = {
  resume: false,     // Resume writer and tailoring
  cover: false,      // Cover letter writer
  linkedin: false,   // LinkedIn profile writer
  outreach: false,   // Outreach messages
  apply: false,      // Applications log, job alerts, the Sunday apply check
  extension: false,  // The Chrome and Edge Apply extension
  interview: false,  // Pip's Interview focus
  offer: false,      // Pip's Offer and negotiation focus
  applying: false    // Pip's Applying focus
}

export const featureOn = key => FEATURES[key] !== false
