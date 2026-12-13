import test from 'node:test'
import assert from 'node:assert/strict'
import { score, planTweaks } from '../quiz-logic.js'
import { libraryFor } from '../content/program-library.js'
import { receiptEmail, buildProgramEmail } from '../lib/newpage-program-mail.js'

const base = { s1: 2, s2: 2, s3: 2, s4: 2, s5: 2, s6: 2, s7: 2, s8: 2, feel: 3 }

test('severe burnout: very burnt out with little capacity left, or feeling low', () => {
  assert.equal(score({ ...base, s4: 4, s2: 1, s6: 1, s8: 1 }).severeBurnout, true)
  assert.equal(score({ ...base, s4: 4, feel: 4 }).severeBurnout, true)
  assert.equal(score({ ...base, s4: 4, s2: 4, s6: 4, s8: 4 }).severeBurnout, false)
  assert.equal(score({ ...base, s4: 3 }).severeBurnout, false)
})

test('burnout notes come first and point to a GP; severe adds a psychologist, EAP and Beyond Blue', () => {
  const high = planTweaks({ ...base, s4: 3, sit: 'between' }, {})
  assert.match(high[0], /GP/)
  const severe = planTweaks({ ...base, s4: 4, feel: 4, sit: 'between' }, {})
  assert.match(severe[0], /GP this week/)
  assert.match(severe[0], /psychologist/)
  assert.match(severe[0], /EAP/)
  assert.match(severe[0], /1300 22 4636/)
})

test('Do With Life members do not see the job-search guides; severe burnout gets the help guide first', () => {
  const aicc = libraryFor('launch').map(l => l.id)
  const dwl = libraryFor('launch', { brand: 'dwl' }).map(l => l.id)
  assert.ok(aicc.includes('lib-aus-search') && aicc.includes('lib-launch-referees'))
  assert.ok(!dwl.includes('lib-aus-search') && !dwl.includes('lib-launch-referees') && !dwl.includes('lib-offer'))
  assert.equal(libraryFor('explore', { brand: 'dwl', severeBurnout: true })[0].id, 'lib-recharge-help')
})

test('receipts and program emails carry the member’s brand', () => {
  const r = receiptEmail({ name: 'Jo', what: 'x', amountCents: 2500, date: '2027-01-01', ref: 'r', brand: 'dwl' })
  assert.equal(r.subject, 'Your Do With Life receipt')
  assert.ok(!/AI Career Coach/.test(r.html))
  const m = buildProgramEmail({ kind: 'quiet', key: 'quiet-1' }, { member: { name: 'Jo', brand: 'dwl', quadrant: null } })
  assert.ok(/Do With Life/.test(m.html) && !/AI Career Coach/.test(m.html))
})

test('the calendar invite is 9am in the person’s own time zone, written in UTC, across daylight saving', async () => {
  const { weekOneICS, tzLabel } = await import('../lib/newpage-emails.js')
  const Q = { name: 'Explore', week1: 'x' }
  const start = (tz, now) => weekOneICS(Q, new Date(now), undefined, tz).match(/DTSTART:(\d{8}T\d{6}Z)/)[1]
  assert.equal(start('Australia/Sydney', '2026-12-12T23:00:00Z'), '20261213T220000Z') // AEDT, +11
  assert.equal(start('Australia/Sydney', '2026-06-12T23:00:00Z'), '20260613T230000Z') // AEST, +10
  assert.equal(start('Australia/Sydney', '2026-10-03T12:00:00Z'), '20261003T220000Z') // the morning daylight saving starts
  assert.equal(start('Australia/Perth', '2026-12-12T23:00:00Z'), '20261214T010000Z')
  assert.equal(start('not a zone', '2026-12-12T23:00:00Z'), '20261213T220000Z') // falls back to Sydney
  assert.ok(!/TZID/.test(weekOneICS(Q)))
  assert.equal(tzLabel('Australia/Perth'), 'Perth time')
})
