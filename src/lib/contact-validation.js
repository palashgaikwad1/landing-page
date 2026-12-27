import { parsePhoneNumberFromString } from 'libphonenumber-js/max'

export const SERVICES = [
  'Web Development',
  'Mobile App Development',
  'UI/UX Design',
  'AI & Automation',
  'Cloud & DevOps',
  'Other',
]

const LIMITS = { name: 100, email: 254, phone: 30, company: 120, message: 4000 }
const COUNTRY_REGIONS = {
  '+91': 'IN',
  '+1': 'US',
  '+44': 'GB',
  '+61': 'AU',
  '+971': 'AE',
  '+65': 'SG',
  '+49': 'DE',
  '+33': 'FR',
}
const NAME_RE = /^[\p{L}\p{M}]+(?:[ '\u2019-][\p{L}\p{M}]+)*$/u
const COMPANY_RE = /^[\p{L}\p{M}][\p{L}\p{M}\s&.,'\u2019()-]*$/u
const EMAIL_LOCAL_RE = /^[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+$/i
const DOMAIN_LABEL_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i

export function cleanContactValue(value) {
  if (typeof value !== 'string') return ''
  return Array.from(value)
    .filter((character) => {
      const code = character.codePointAt(0)
      return !((code >= 0 && code <= 8) || (code >= 11 && code <= 12) || (code >= 14 && code <= 31) || code === 127)
    })
    .join('')
    .trim()
}

function normalizedString(value) {
  return cleanContactValue(value)
}

function isValidEmail(email) {
  if (email.length > LIMITS.email) return false
  const at = email.lastIndexOf('@')
  if (at < 1 || at > 64 || at !== email.indexOf('@')) return false

  const local = email.slice(0, at)
  const domain = email.slice(at + 1).toLowerCase()
  if (!EMAIL_LOCAL_RE.test(local) || local.startsWith('.') || local.endsWith('.') || local.includes('..')) return false

  const labels = domain.split('.')
  if (labels.length < 2 || labels.some((label) => !label || label.length > 63 || !DOMAIN_LABEL_RE.test(label))) return false
  const topLevelDomain = labels[labels.length - 1]
  return /^[a-z]{2,63}$/i.test(topLevelDomain) || /^xn--[a-z0-9-]{2,59}$/i.test(topLevelDomain)
}

function parsePhone(phone, phoneCode) {
  const region = COUNTRY_REGIONS[phoneCode]
  if (!region || !phone || phone.length > LIMITS.phone) return null

  try {
    const parsed = parsePhoneNumberFromString(phone, region, { extract: false })
    if (!parsed || !parsed.isValid() || parsed.ext || parsed.countryCallingCode !== phoneCode.slice(1)) return null
    return parsed
  } catch {
    return null
  }
}

export function validateContact(values = {}) {
  const name = normalizedString(values.name)
  const email = normalizedString(values.email).toLowerCase()
  const phoneInput = normalizedString(values.phone)
  const phoneCode = normalizedString(values.phoneCode)
  const company = normalizedString(values.company)
  const service = normalizedString(values.service)
  const message = normalizedString(values.message)
  const parsedPhone = parsePhone(phoneInput, phoneCode)
  const errors = {}

  if (name.length < 2 || name.length > LIMITS.name || !NAME_RE.test(name)) {
    errors.name = 'Enter a name using letters, spaces, hyphens, or apostrophes only.'
  }
  if (!isValidEmail(email)) errors.email = 'Please enter a valid email address.'
  if (!parsedPhone) errors.phone = 'Please enter a valid phone number for the selected country code.'
  if (company.length < 2 || company.length > LIMITS.company || !COMPANY_RE.test(company)) {
    errors.company = 'Enter a company name using letters, spaces, &, hyphens, or periods only.'
  }
  if (!SERVICES.includes(service)) errors.service = 'Please select a service.'
  if (message.length < 10 || message.length > LIMITS.message) {
    errors.message = 'Please tell us a little more (at least 10 characters).'
  }

  return {
    data: {
      name,
      email,
      phone: parsedPhone?.number || `${phoneCode} ${phoneInput}`,
      company,
      service,
      message,
    },
    errors,
  }
}

export function validateContactField(field, values) {
  const fieldName = field === 'phoneCode' ? 'phone' : field
  return validateContact(values).errors[fieldName]
}
