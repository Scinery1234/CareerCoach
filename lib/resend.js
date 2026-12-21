import { Resend } from 'resend'
import { emailWrapper, fillTemplate } from './email-templates.js'
import { supabase } from './supabase.js'
import { brandFrom, brandOf, layout, button, esc, P } from './newpage-emails.js'

// A client who is a member gets their session emails from the site they joined (Do With Life or
// AI Career Coach), with links back to it. Anyone else gets AI Career Coach, as before.
async function clientBrand(email) {
  if (!email) return brandOf('aicc')
  try {
    const { data } = await supabase.from('newpage_members').select('brand').ilike('email', String(email).trim()).limit(1).maybeSingle()
    return brandOf(data?.brand === 'dwl' ? 'dwl' : 'aicc')
  } catch { return brandOf('aicc') }
}

// Made on first use, not at import: the Resend SDK throws on a missing key, and at import that
// would crash every endpoint that merely loads this file (the whole member app) just because
// email isn't set up yet. Without a key, sending fails with the error below and nothing else breaks.
let _client
const client = {
  emails: {
    send(payload) {
      if (!process.env.RESEND_API_KEY) return Promise.resolve({ error: { name: 'missing_api_key', message: 'RESEND_API_KEY is not set, so no email was sent.' } })
      _client ||= new Resend(process.env.RESEND_API_KEY)
      return _client.emails.send(payload)
    }
  }
}

// The SDK returns { data, error } rather than throwing, so a refused email
// (unverified domain, bad key) looked like success. Log it so it shows in Vercel
// logs; booking flows keep going either way.
const resend = {
  emails: {
    async send(payload) {
      const res = await client.emails.send(payload)
      if (res?.error) console.error('Resend refused email to', payload.to, '-', res.error.name, res.error.message)
      return res
    }
  }
}

async function getSubject(key, fallback, vars = {}) {
  const { data } = await supabase
    .from('admin_settings')
    .select('value')
    .eq('key', key)
    .single()
  const raw = data?.value?.replace(/^"|"$/g, '') ?? fallback
  return fillTemplate(raw, vars)
}

// ── The client's session emails ─────────────────────────────────
// Built on the same layout as every other email, in the client's own brand.
const firstOf = name => esc(String(name || '').trim().split(/\s+/)[0]) || 'there'
const MUTED = '#56607A'
function detailsTable(rows) {
  const row = ([k, v]) => `<tr><td style="padding:6px 0;color:${MUTED};vertical-align:top">${esc(k)}</td><td style="padding:6px 0;text-align:right"><b>${v}</b></td></tr>`
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:15px;border-top:1px solid #EDF1F7;border-bottom:1px solid #EDF1F7;margin:0 0 16px">${rows.filter(Boolean).map(row).join('')}</table>`
}
const small = t => `<p style="${P};font-size:14px;color:${MUTED}">${t}</p>`
const signOff = B => `<p style="${P}">The ${esc(B.name)} team</p>`
const icsName = (B, i, n) => `${B.id === 'dwl' ? 'dowithlife' : 'aicareercoach'}-session${n > 1 ? `-${i + 1}` : ''}.ics`
const organizer = B => ({ organizerName: B.name, organizerEmail: (B.id === 'dwl' && process.env.DWL_FROM_EMAIL) || process.env.FROM_EMAIL })

function fmtDate(dateStr) {
  return new Date(dateStr).toLocaleDateString('en-AU', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
  })
}

// Sydney is AEDT for half the year, so the label comes from the date.
function zoneLabel(date) {
  try {
    const part = new Intl.DateTimeFormat('en-AU', { timeZone: 'Australia/Sydney', timeZoneName: 'short' }).formatToParts(new Date(`${date}T12:00:00+10:00`)).find(p => p.type === 'timeZoneName')
    return part?.value || 'Sydney time'
  } catch { return 'Sydney time' }
}
function fmtTime(timeStr, date) {
  const [h, m] = timeStr.split(':')
  const hour = parseInt(h)
  const ampm = hour >= 12 ? 'pm' : 'am'
  const h12 = hour % 12 || 12
  return `${h12}:${m} ${ampm} ${date ? zoneLabel(date) : 'Sydney time'}`
}

// Build an ICS calendar invite string
function buildICS({ summary, description, location, dateStr, startTime, durationMins, organizerName, organizerEmail, uidHost }) {
  const [y, mo, d] = dateStr.split('-').map(Number)
  const [h, mi] = startTime.split(':').map(Number)
  const pad = n => String(n).padStart(2, '0')
  const dtStart = `${y}${pad(mo)}${pad(d)}T${pad(h)}${pad(mi)}00`
  const endDate = new Date(y, mo - 1, d, h, mi + durationMins)
  const dtEnd = `${endDate.getFullYear()}${pad(endDate.getMonth()+1)}${pad(endDate.getDate())}T${pad(endDate.getHours())}${pad(endDate.getMinutes())}00`
  const uid = `${dtStart}-${Math.random().toString(36).slice(2)}@${uidHost || 'aicareercoach.net'}`

  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Do With Life//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:REQUEST',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTART;TZID=Australia/Sydney:${dtStart}`,
    `DTEND;TZID=Australia/Sydney:${dtEnd}`,
    `SUMMARY:${summary}`,
    `DESCRIPTION:${description.replace(/\n/g, '\\n')}`,
    `LOCATION:${location}`,
    `ORGANIZER;CN=${organizerName}:mailto:${organizerEmail}`,
    'STATUS:CONFIRMED',
    'END:VEVENT',
    'END:VCALENDAR'
  ].join('\r\n')
}

// Build a Google Calendar add link
function googleCalLink({ summary, description, location, dateStr, startTime, durationMins }) {
  const [y, mo, d] = dateStr.split('-').map(Number)
  const [h, mi] = startTime.split(':').map(Number)
  const pad = n => String(n).padStart(2, '0')
  const dtStart = `${y}${pad(mo)}${pad(d)}T${pad(h)}${pad(mi)}00`
  const endDate = new Date(y, mo - 1, d, h, mi + durationMins)
  const dtEnd = `${endDate.getFullYear()}${pad(endDate.getMonth()+1)}${pad(endDate.getDate())}T${pad(endDate.getHours())}${pad(endDate.getMinutes())}00`
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: summary,
    dates: `${dtStart}/${dtEnd}`,
    details: description,
    location,
  })
  return `https://calendar.google.com/calendar/render?${params}`
}

function calendarLinks({ booking, meetLink, B = brandOf('aicc') }) {
  const summary = `${booking.session_type_name} with your coach (${B.name})`
  const description = `${meetLink ? `Join at: ${meetLink}` : 'Your coach will email you the video link before the session.'}\n\nNeed to reschedule? Reply to your confirmation email.`
  const params = { summary, description, location: meetLink || 'Online', dateStr: booking.date, startTime: booking.start_time, durationMins: booking.duration_mins }
  return {
    googleUrl: googleCalLink(params),
    ics: buildICS({ ...params, ...organizer(B), uidHost: B.host })
  }
}

export async function sendConfirmation({ booking, client, zoomLink, prepMemberId = null, sessionsTotal = 1, paymentPlan = false, instalmentCents = 0, totalCents = 0, recurDates = null }) {
  const B = await clientBrand(client.email)
  const subject = await getSubject(
    'email_confirmation_subject',
    `Your ${B.name} session is confirmed`,
    { date: fmtDate(booking.date), time: fmtTime(booking.start_time, booking.date), client_name: client.name.split(' ')[0], brand: B.name }
  )

  const { googleUrl } = calendarLinks({ booking, meetLink: zoomLink, B })

  // An invite for each session date (more than one for a recurring booking).
  const allDates = recurDates && recurDates.length > 1 ? recurDates : [booking.date]
  const clientAttachments = allDates.map((dateStr, i) => {
    const sessionIcs = buildICS({
      summary: `${booking.session_type_name} with your coach (${B.name})`,
      description: `${zoomLink ? `Join at: ${zoomLink}` : 'Your coach will email you the video link before the session.'}\n\nNeed to reschedule? Reply to your confirmation email.`,
      location: zoomLink || 'Online',
      dateStr,
      startTime: booking.start_time,
      durationMins: booking.duration_mins,
      ...organizer(B),
      uidHost: B.host
    })
    return { filename: icsName(B, i, allDates.length), content: Buffer.from(sessionIcs).toString('base64'), type: 'text/calendar; method=REQUEST' }
  })

  const many = recurDates && recurDates.length > 1
  const amount = booking.amount_cents === 0 ? 'Nothing to pay'
    : paymentPlan ? `$${(instalmentCents/100).toFixed(0)} today, then 2 × $${(instalmentCents/100).toFixed(0)} monthly (total $${(totalCents/100).toFixed(0)})`
    : sessionsTotal > 1 ? `$${(booking.amount_cents/100).toFixed(0)} × ${sessionsTotal} = $${(booking.amount_cents*sessionsTotal/100).toFixed(0)}`
    : `$${(booking.amount_cents/100).toFixed(0)}`
  const cancel = booking.cancel_token
    ? `Need to cancel? <a href="${B.base()}/api/bookings/cancel?t=${booking.cancel_token}" style="color:${MUTED}">Cancel this session</a> with at least 24 hours’ notice and the hour stays yours to rebook.`
    : 'Need to cancel? Reply to this email with at least 24 hours’ notice and the hour stays yours to rebook.'
  const body = `
    <p style="${P}">Hi ${firstOf(client.name)},</p>
    <p style="${P}">Your session with a human career coach is booked. Here are the details.</p>
    ${detailsTable([
      ['Session', esc(booking.session_type_name)],
      many ? ['Sessions', `${recurDates.length} sessions`] : sessionsTotal > 1 ? ['Package', `${sessionsTotal} sessions`] : null,
      [many ? 'First session' : 'Date', fmtDate(booking.date)],
      ['Time', fmtTime(booking.start_time, booking.date)],
      ['Length', `${booking.duration_mins} minutes`],
      many ? ['Dates', recurDates.map((d, i) => `${i + 1}. ${fmtDate(d)}`).join('<br>')] : null,
      ['Amount', amount]
    ])}
    ${zoomLink ? button(zoomLink, 'Join your video call') : `<p style="${P}">Your coach will email you the video link before the session.</p>`}
    <p style="${P}"><a href="${googleUrl}" style="color:${B.link || '#15203B'};font-weight:700">Add it to Google Calendar →</a><br><span style="font-size:14px;color:${MUTED}">${allDates.length > 1 ? `${allDates.length} calendar invites are attached for Outlook and Apple Calendar.` : 'A calendar invite is attached for Outlook and Apple Calendar.'}</span></p>
    ${small(`${cancel} With less notice the session is counted as used, unless we can fill the time. To move it, reply to this email.`)}
    ${signOff(B)}`
  const html = layout({ preheader: `${fmtDate(booking.date)} at ${fmtTime(booking.start_time, booking.date)}.`, body, unsubscribe: null, brand: B.id })

  // Admin gets ICS for every session date
  const adminAttachments = allDates.map((dateStr, i) => {
    const adminIcs = buildICS({
      summary: `Session: ${client.name} — ${booking.session_type_name}`,
      description: `Client: ${client.name} (${client.email})\nMeet: ${zoomLink}`,
      location: zoomLink,
      dateStr,
      startTime: booking.start_time,
      durationMins: booking.duration_mins,
      organizerName: process.env.FROM_NAME,
      organizerEmail: process.env.FROM_EMAIL
    })
    const label = allDates.length > 1 ? `aicareercoach-session-${i + 1}.ics` : 'aicareercoach-session.ics'
    return { filename: label, content: Buffer.from(adminIcs).toString('base64'), type: 'text/calendar; method=REQUEST' }
  })

  await Promise.all([
    resend.emails.send({
      from: brandFrom(B),
      to: client.email,
      subject,
      html,
      attachments: clientAttachments
    }),
    resend.emails.send({
      from: `${process.env.FROM_NAME} <${process.env.FROM_EMAIL}>`,
      to: process.env.ADMIN_EMAIL,
      subject: `New booking: ${client.name} — ${fmtDate(booking.date)} ${fmtTime(booking.start_time, booking.date)}`,
      html: emailWrapper({
        heading: `New booking: ${client.name}`,
        // A member booking links to their session prep (Compass, check-ins and whatever they let
        // you see). No personal content goes in the email itself.
        body: `<p style="color:#555;font-size:14px;line-height:1.7">A new session has been booked.${prepMemberId ? ' They’re a member: their session prep (plan, check-ins, Compass and anything they’ve shared with you) is in the admin panel.' : ''}</p>`,
        details: {
          'Client': `${client.name} (${client.email})`,
          'Session': booking.session_type_name,
          'Date': fmtDate(booking.date),
          'Time': fmtTime(booking.start_time, booking.date),
          'Duration': `${booking.duration_mins} minutes`,
        },
        ctaText: prepMemberId ? 'Open their session prep' : 'View in admin panel',
        ctaUrl: prepMemberId ? `${process.env.NEXT_PUBLIC_URL}/admin/#member=${prepMemberId}` : `${process.env.NEXT_PUBLIC_URL}/admin/bookings`,
        footer: `<p style="font-size:12px;color:#aaa;margin-top:8px">${allDates.length > 1 ? `${allDates.length} calendar invites attached.` : 'Calendar invite attached.'}</p>`
      }),
      attachments: adminAttachments
    })
  ])
}

export async function sendReminder24h({ booking, client }) {
  const B = await clientBrand(client.email)
  const time = fmtTime(booking.start_time, booking.date)
  const subject = await getSubject(
    'email_reminder24_subject',
    `Reminder: your ${B.name} session tomorrow at ${time}`,
    { date: fmtDate(booking.date), time, client_name: client.name.split(' ')[0], brand: B.name }
  )
  const body = `
    <p style="${P}">Hi ${firstOf(client.name)},</p>
    <p style="${P}">A reminder that your ${esc(booking.session_type_name)} with your coach is tomorrow.</p>
    ${detailsTable([['Date', fmtDate(booking.date)], ['Time', time], ['Length', `${booking.duration_mins} minutes`]])}
    ${booking.meet_link ? button(booking.meet_link, 'Join your video call') : `<p style="${P}">Your coach will email you the video link before the session.</p>`}
    ${small('Worth a minute beforehand: what would make this hour useful for you? Need to move it? Reply to this email.')}
    ${signOff(B)}`
  return resend.emails.send({ from: brandFrom(B), to: client.email, subject, html: layout({ preheader: `Tomorrow at ${time}.`, body, unsubscribe: null, brand: B.id }) })
}

export async function sendReminder1h({ booking, client }) {
  const B = await clientBrand(client.email)
  const time = fmtTime(booking.start_time, booking.date)
  const subject = await getSubject(
    'email_reminder1_subject',
    `Your ${B.name} session starts in 1 hour`,
    { date: fmtDate(booking.date), time, client_name: client.name.split(' ')[0], brand: B.name }
  )
  const body = `
    <p style="${P}">Hi ${firstOf(client.name)},</p>
    <p style="${P}">Your ${esc(booking.session_type_name)} with your coach starts in an hour, at <b>${time}</b>.</p>
    ${booking.meet_link ? button(booking.meet_link, 'Join your video call') : `<p style="${P}">Your coach will send the video link shortly.</p>`}
    ${signOff(B)}`
  return resend.emails.send({ from: brandFrom(B), to: client.email, subject, html: layout({ preheader: `Starts at ${time}.`, body, unsubscribe: null, brand: B.id }) })
}

export async function sendFollowUp({ booking, client }) {
  const B = await clientBrand(client.email)
  const subject = await getSubject(
    'email_followup_subject',
    `Thanks for your session, ${client.name.split(' ')[0]}`,
    { client_name: client.name.split(' ')[0], brand: B.name }
  )
  const body = `
    <p style="${P}">Hi ${firstOf(client.name)},</p>
    <p style="${P}">Thanks for your session today. We hope it was useful.</p>
    <p style="${P}">If anything came up afterwards, or you’d like to keep the conversation going, reply to this email. Your coach reads every reply.</p>
    ${button(`${B.base()}/book`, 'Book your next session')}
    ${signOff(B)}`
  return resend.emails.send({ from: brandFrom(B), to: client.email, subject, html: layout({ preheader: 'Thanks for your session today.', body, unsubscribe: null, brand: B.id }) })
}

export async function sendContactNotification({ name, email, service, message }) {
  const html = emailWrapper({
    heading: `New contact message from ${name}`,
    body: `
      <p style="color:#555;font-size:14px;line-height:1.7">
        <strong>From:</strong> ${name} &lt;${email}&gt;<br>
        <strong>Service interest:</strong> ${service || 'Not specified'}
      </p>
      <div style="background:#f7f6f3;border-radius:6px;padding:14px 16px;margin:12px 0;font-size:14px;color:#333;line-height:1.7;white-space:pre-wrap">${message}</div>`,
    ctaText: `Reply to ${name}`,
    ctaUrl: `mailto:${email}`
  })

  return resend.emails.send({
    from: `${process.env.FROM_NAME} <${process.env.FROM_EMAIL}>`,
    to: process.env.ADMIN_EMAIL,
    replyTo: email,
    subject: `New enquiry from ${name}`,
    html
  })
}

export async function sendPaymentPlanReceipt({ client, instalmentNum, instalmentTotal, amountCents, isComplete }) {
  const B = await clientBrand(client.email)
  const left = instalmentTotal - instalmentNum
  const body = `
    <p style="${P}">Hi ${firstOf(client.name)},</p>
    <p style="${P}">${isComplete ? 'Your payment plan is now fully paid. Thank you. Your sessions are confirmed.' : `Thanks. Payment ${instalmentNum} of ${instalmentTotal} has gone through. ${left} payment${left === 1 ? '' : 's'} to go.`}</p>
    ${detailsTable([['Amount paid', `$${(amountCents / 100).toFixed(2)} AUD`], ['Payment', `${instalmentNum} of ${instalmentTotal}`], ['Status', isComplete ? 'Fully paid' : 'On track']])}
    <p style="${P}">Keep this email for your records. Questions about your payment plan? Reply and we’ll sort it out.</p>
    ${signOff(B)}`
  return resend.emails.send({
    from: brandFrom(B),
    to: client.email,
    subject: isComplete ? `Your ${B.name} payment plan is complete` : `${B.name}: payment ${instalmentNum} of ${instalmentTotal} received`,
    html: layout({ preheader: isComplete ? 'Fully paid. Thank you.' : `Payment ${instalmentNum} of ${instalmentTotal} received.`, body, unsubscribe: null, brand: B.id })
  })
}
