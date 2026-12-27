import { createHash } from 'node:crypto'

const SERVICES = [
  'Web Development',
  'Mobile App Development',
  'UI/UX Design',
  'AI & Automation',
  'Cloud & DevOps',
  'Other',
]

const LIMITS = { name: 100, email: 254, phone: 30, company: 120, message: 4000 }
const PHONE_LENGTHS = { '+91': [10, 10], '+1': [10, 10], '+44': [9, 10], '+61': [9, 10], '+971': [9, 9], '+65': [8, 8], '+49': [7, 12], '+33': [9, 9] }
const NAME_RE = /^[\p{L}\p{M}]+(?:[ '\u2019.-][\p{L}\p{M}]+)*$/u
const COMPANY_RE = /^[\p{L}\p{M}][\p{L}\p{M}\s&.,()\u2019/'-]*$/u
const PHONE_LOCAL_RE = /^[\d\s().-]+$/
const RATE_LIMIT_MAX = 3
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000
const MIN_FILL_TIME_MS = 2000

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

const clean = (value) =>
  typeof value === 'string'
    ? value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim()
    : ''

const escapeHtml = (value) =>
  String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')

function validate(body) {
  const name = clean(body.name)
  const email = clean(body.email).toLowerCase()
  const localPhone = clean(body.phone)
  const phoneCode = clean(body.phoneCode)
  const company = clean(body.company)
  const data = {
    name,
    email,
    phone: `${phoneCode} ${localPhone}`,
    company,
    service: clean(body.service),
    message: clean(body.message),
  }
  const errors = {}
  const localDigits = localPhone.replace(/\D/g, '')
  const internationalDigits = `${phoneCode}${localPhone}`.replace(/\D/g, '')

  if (name.length < 2 || name.length > LIMITS.name || !NAME_RE.test(name)) errors.name = 'Use letters, spaces, hyphens, apostrophes, or periods only.'
  if (!EMAIL_RE.test(email) || email.length > LIMITS.email) errors.email = 'Please enter a valid email address.'
  const [minPhoneLength, maxPhoneLength] = PHONE_LENGTHS[phoneCode] || [Number.POSITIVE_INFINITY, 0]
  if (!PHONE_LOCAL_RE.test(localPhone) || localDigits.length < minPhoneLength || localDigits.length > maxPhoneLength || internationalDigits.length > 15) {
    errors.phone = 'Please enter a valid phone number for the selected country code.'
  }
  if (company.length < 2 || company.length > LIMITS.company || !COMPANY_RE.test(company)) errors.company = 'Use company text only; numbers are not allowed.'
  if (!SERVICES.includes(data.service)) errors.service = 'Please select a service.'
  if (data.message.length < 10 || data.message.length > LIMITS.message) {
    errors.message = 'Please tell us a little more (at least 10 characters).'
  }

  return { data, errors }
}

function clientIpHash(req) {
  const forwarded = req.headers['x-forwarded-for']
  const ip = (Array.isArray(forwarded) ? forwarded[0] : forwarded || '').split(',')[0].trim() || req.socket?.remoteAddress || 'unknown'
  return createHash('sha256').update(`${ip}:${process.env.SUPABASE_SERVICE_ROLE_KEY || ''}`).digest('hex')
}

function supabaseHeaders() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  return { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }
}

function supabaseUrl(path) {
  return `${process.env.SUPABASE_URL.replace(/\/$/, '')}/rest/v1/${path}`
}

async function isRateLimited(ipHash) {
  const since = new Date(Date.now() - RATE_LIMIT_WINDOW_MS).toISOString()
  const res = await fetch(
    supabaseUrl(`contact_submissions?select=id&ip_hash=eq.${ipHash}&created_at=gte.${encodeURIComponent(since)}`),
    { headers: { ...supabaseHeaders(), Prefer: 'count=exact', Range: '0-0' } },
  )
  if (!res.ok) return false
  const range = res.headers.get('content-range') || ''
  const total = Number(range.split('/')[1])
  return Number.isFinite(total) && total >= RATE_LIMIT_MAX
}

async function saveSubmission(data, ipHash) {
  const res = await fetch(supabaseUrl('contact_submissions'), {
    method: 'POST',
    headers: { ...supabaseHeaders(), Prefer: 'return=representation' },
    body: JSON.stringify({
      full_name: data.name,
      business_email: data.email,
      phone_number: data.phone,
      company_name: data.company,
      service_interested: data.service,
      message: data.message,
      ip_hash: ipHash,
    }),
  })
  if (!res.ok) throw new Error(`Supabase insert failed with status ${res.status}`)
  const rows = await res.json()
  return rows[0]
}

function buildEmail(row) {
  const submittedAt = new Date(row.created_at).toLocaleString('en-US', {
    dateStyle: 'full',
    timeStyle: 'long',
    timeZone: 'UTC',
  })
  const rows = [
    ['Full Name', row.full_name],
    ['Business Email', row.business_email],
    ['Phone Number', row.phone_number],
    ['Company', row.company_name],
    ['Service Interested In', row.service_interested],
    ['Submitted', `${submittedAt}`],
  ]
    .map(
      ([label, value]) => `
        <tr>
          <td style="padding:12px 0;border-bottom:1px solid #1f1f1f;width:38%;font-size:12px;letter-spacing:0.08em;text-transform:uppercase;color:#8a8a8a;vertical-align:top;">${escapeHtml(label)}</td>
          <td style="padding:12px 0;border-bottom:1px solid #1f1f1f;font-size:15px;color:#ffffff;vertical-align:top;">${escapeHtml(value)}</td>
        </tr>`,
    )
    .join('')

  const html = `<!doctype html>
<html>
  <body style="margin:0;padding:0;background:#f2f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f2f4f5;padding:24px 12px;">
      <tr><td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#000000;border-radius:16px;overflow:hidden;">
          <tr><td style="padding:28px 32px;border-bottom:3px solid #00d4d2;">
            <div style="font-size:22px;font-weight:700;color:#ffffff;letter-spacing:-0.02em;">Techzify</div>
            <div style="margin-top:6px;font-size:12px;letter-spacing:0.18em;text-transform:uppercase;color:#00d4d2;">New website enquiry</div>
          </td></tr>
          <tr><td style="padding:24px 32px 8px;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows}</table>
          </td></tr>
          <tr><td style="padding:16px 32px 28px;">
            <div style="font-size:12px;letter-spacing:0.08em;text-transform:uppercase;color:#8a8a8a;">Message</div>
            <div style="margin-top:10px;padding:16px;background:#0f0f0f;border:1px solid #1f1f1f;border-radius:12px;font-size:15px;line-height:1.6;color:#e8e8e8;white-space:pre-wrap;">${escapeHtml(row.message)}</div>
            <a href="mailto:${escapeHtml(row.business_email)}" style="display:inline-block;margin-top:24px;padding:12px 22px;background:#00d4d2;color:#000000;font-size:14px;font-weight:600;text-decoration:none;border-radius:999px;">Reply to ${escapeHtml(row.full_name)}</a>
          </td></tr>
        </table>
        <div style="margin-top:14px;font-size:12px;color:#8a8a8a;">Sent automatically from the Techzify website contact form.</div>
      </td></tr>
    </table>
  </body>
</html>`

  const text = [
    'New Website Enquiry - Techzify',
    '',
    `Full Name: ${row.full_name}`,
    `Business Email: ${row.business_email}`,
    `Phone Number: ${row.phone_number}`,
    `Company: ${row.company_name}`,
    `Service Interested In: ${row.service_interested}`,
    `Submitted: ${submittedAt}`,
    '',
    'Message:',
    row.message,
  ].join('\n')

  return { html, text }
}

async function sendNotification(row) {
  const { html, text } = buildEmail(row)
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: process.env.CONTACT_FROM_EMAIL || 'Techzify Website <no-reply@techzify.io>',
      to: [process.env.CONTACT_EMAIL || 'hello@techzify.io'],
      reply_to: row.business_email,
      subject: 'New Website Enquiry – Techzify',
      html,
      text,
    }),
  })
  if (!res.ok) throw new Error(`Resend failed with status ${res.status}: ${await res.text()}`)
}

async function markEmailResult(id, sent) {
  await fetch(supabaseUrl(`contact_submissions?id=eq.${id}`), {
    method: 'PATCH',
    headers: supabaseHeaders(),
    body: JSON.stringify({ email_sent: sent }),
  })
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store')

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).json({ ok: false, error: 'Method not allowed.' })
  }

  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    console.error('Contact API: Supabase environment variables are missing')
    return res.status(500).json({ ok: false, error: 'The contact service is not configured. Please email us directly.' })
  }

  const body = typeof req.body === 'string' ? safeParse(req.body) : req.body
  if (!body || typeof body !== 'object') {
    return res.status(400).json({ ok: false, error: 'Invalid request.' })
  }

  // Honeypot and minimum fill-time: bots get a fake success so they do not adapt.
  const filledTooFast = Number(body.elapsedMs) < MIN_FILL_TIME_MS
  if (clean(body.website) || filledTooFast) {
    return res.status(200).json({ ok: true })
  }

  const { data, errors } = validate(body)
  if (Object.keys(errors).length) {
    return res.status(422).json({ ok: false, error: 'Please fix the highlighted fields.', errors })
  }

  const ipHash = clientIpHash(req)

  try {
    if (await isRateLimited(ipHash)) {
      return res.status(429).json({ ok: false, error: 'Too many submissions. Please try again in a few minutes.' })
    }

    const row = await saveSubmission(data, ipHash)

    // The enquiry is already saved; email problems must never fail the request.
    if (process.env.RESEND_API_KEY) {
      try {
        await sendNotification(row)
        await markEmailResult(row.id, true)
      } catch (emailError) {
        console.error('Contact API: email notification failed', emailError)
        await markEmailResult(row.id, false).catch(() => {})
      }
    } else {
      console.error('Contact API: RESEND_API_KEY is missing, notification skipped')
    }

    return res.status(200).json({ ok: true })
  } catch (error) {
    console.error('Contact API: submission failed', error)
    return res.status(500).json({ ok: false, error: 'Something went wrong. Please try again or email us directly.' })
  }
}

function safeParse(text) {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}
