// The key a scheduled Claude task uses to read the daily report. Signed with a secret derived
// from JWT_SECRET (never JWT_SECRET itself), so it can't open the admin area: it reads the
// report and nothing else. Lasts a year; changing JWT_SECRET cancels every key.
import crypto from 'node:crypto'
import jwt from 'jsonwebtoken'

const secret = () => crypto.createHmac('sha256', process.env.JWT_SECRET || '').update('daily-report-v1').digest('hex')

export const signReportKey = () => jwt.sign({ typ: 'report' }, secret(), { expiresIn: '365d' })

export function verifyReportKey(header) {
  if (!process.env.JWT_SECRET || !String(header || '').startsWith('Bearer ')) return false
  try { return jwt.verify(header.slice(7), secret()).typ === 'report' } catch { return false }
}
