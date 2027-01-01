import { WHOLE } from '../content/compass.js'

// All AI Career Coach prices live here, on the server. The browser never sends a price.
export const PRICE = { programCents: 25000, hourCents: 15000, renewCents: 25000, maxHours: 8, toolsCents: 2500, creditsCents: 1000, docCents: 100, compassCents: WHOLE.price * 100 }
// What the program and a session cost before (the session until 13 December 2026), shown as "was".
// Only ever put a price here that people were really charged.
export const WAS = { programCents: 50000, hourCents: 25000 }
// Every price is in Australian dollars. Without this, Stripe shows people a converted price in the
// currency it guesses they use, so A$1 came up in yuan.
export const AUD_ONLY = { enabled: false }
// A top-up: this many extra Skaiy messages for PRICE.creditsCents. They don't expire and are
// used only once the month's allowance is gone.
export const CREDITS_PACK = 100
// Free trial on the membership, in days. Card taken at checkout, first charge when the trial
// ends. 0 switches the trial off. Set TRIAL_DAYS in the environment to change it.
export const TRIAL_DAYS = () => { const n = Number(process.env.TRIAL_DAYS ?? 7); return Number.isInteger(n) && n >= 0 && n <= 30 ? n : 7 }

// 0 to 8 whole hours, or null if the input isn't one.
export function cleanHours(v) {
  if (v === undefined || v === null || v === '') return 0
  const n = Number(v)
  return Number.isInteger(n) && n >= 0 && n <= PRICE.maxHours ? n : null
}

export const joinTotalCents = hours => PRICE.programCents + hours * PRICE.hourCents
export const hoursTotalCents = hours => hours * PRICE.hourCents

// Scholarship codes look like NP-1A2B-3C4D-5E6F. People type them in all sorts of ways.
export function normaliseCode(v) {
  const c = String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '')
  return /^NP[0-9A-F]{12}$/.test(c) ? `NP-${c.slice(2, 6)}-${c.slice(6, 10)}-${c.slice(10, 14)}` : null
}
