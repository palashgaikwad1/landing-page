import assert from 'node:assert/strict'
import test from 'node:test'
import handler from '../api/contact.js'
import { validateContact } from '../src/lib/contact-validation.js'

function validSubmission(overrides = {}) {
  return {
    name: 'Alex Rivera',
    email: 'user@gmail.com',
    phoneCode: '+91',
    phone: '9876543210',
    company: 'Acme & Co.',
    service: 'Web Development',
    message: 'We are planning a new product launch.',
    elapsedMs: 6000,
    ...overrides,
  }
}

test('accepts valid contact details and normalizes the phone to E.164', () => {
  const { data, errors } = validateContact(validSubmission())
  assert.deepEqual(errors, {})
  assert.equal(data.email, 'user@gmail.com')
  assert.equal(data.phone, '+919876543210')
})

test('rejects numeric names and allows supported name punctuation', () => {
  assert.ok(validateContact(validSubmission({ name: 'Alex 2' })).errors.name)
  assert.equal(validateContact(validSubmission({ name: "Alex O'Neil-Smith" })).errors.name, undefined)
})

test('rejects malformed email addresses and invalid domains', () => {
  for (const email of ['4353453453454544', 'missing-at.example.com', 'user@invalid_domain.com', 'user@-bad.com', 'user@bad.123', 'a..b@gmail.com']) {
    assert.ok(validateContact(validSubmission({ email })).errors.email, `Expected ${email} to be rejected`)
  }
})

test('rejects company names containing digits', () => {
  assert.ok(validateContact(validSubmission({ company: 'Acme 2 Inc.' })).errors.company)
})

test('rejects invalid or excessively long selected-country phone numbers', () => {
  assert.ok(validateContact(validSubmission({ phone: '1111111111' })).errors.phone)
  assert.ok(validateContact(validSubmission({ phone: 'Call me at 9876543210' })).errors.phone)
  assert.ok(validateContact(validSubmission({ phone: '98765432109876543210' })).errors.phone)
  assert.ok(validateContact(validSubmission({ phoneCode: '+44', phone: '+919876543210' })).errors.phone)
})

test('API rejects invalid submissions before calling Supabase or Resend', async () => {
  const originalFetch = globalThis.fetch
  const originalEnv = {
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
  }
  process.env.SUPABASE_URL = 'https://example.supabase.co'
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only-service-role-key'

  let fetchCalls = 0
  globalThis.fetch = async () => {
    fetchCalls += 1
    throw new Error('Invalid submissions must not make external requests')
  }

  try {
    const invalidSubmissions = [
      { name: 'Alex 2' },
      { email: '4353453453454544' },
      { email: 'user@invalid_domain.com' },
      { phone: '12345678901234567890' },
      { company: 'Acme 2 Inc.' },
    ]

    for (const invalidData of invalidSubmissions) {
      const req = {
        method: 'POST',
        body: validSubmission({ ...invalidData, elapsedMs: 0 }),
        headers: {},
        socket: { remoteAddress: '127.0.0.1' },
      }
      const res = {
        headers: {},
        setHeader(name, value) { this.headers[name] = value },
        status(code) { this.statusCode = code; return this },
        json(body) { this.body = body; return this },
      }

      await handler(req, res)
      assert.equal(res.statusCode, 422)
      assert.deepEqual(res.body.ok, false)
    }

    assert.equal(fetchCalls, 0)
  } finally {
    globalThis.fetch = originalFetch
    if (originalEnv.SUPABASE_URL === undefined) delete process.env.SUPABASE_URL
    else process.env.SUPABASE_URL = originalEnv.SUPABASE_URL
    if (originalEnv.SUPABASE_SERVICE_ROLE_KEY === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY
    else process.env.SUPABASE_SERVICE_ROLE_KEY = originalEnv.SUPABASE_SERVICE_ROLE_KEY
  }
})

test('API saves valid submissions with the normalized international phone', async () => {
  const originalFetch = globalThis.fetch
  const originalEnv = {
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    RESEND_API_KEY: process.env.RESEND_API_KEY,
  }
  process.env.SUPABASE_URL = 'https://example.supabase.co'
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only-service-role-key'
  process.env.RESEND_API_KEY = 'test-only-resend-key'
  const requests = []

  globalThis.fetch = async (url, options = {}) => {
    requests.push({ url: String(url), options })
    if (String(url).includes('api.resend.com')) return new Response(null, { status: 200 })
    if (options.method === 'POST') {
      return new Response(JSON.stringify([{ id: 'test-submission', created_at: new Date().toISOString() }]), { status: 201 })
    }
    if (options.method === 'PATCH') return new Response(null, { status: 204 })
    return new Response('[]', { status: 200, headers: { 'content-range': '0-0/0' } })
  }

  try {
    const req = {
      method: 'POST',
      body: validSubmission(),
      headers: {},
      socket: { remoteAddress: '127.0.0.1' },
    }
    const res = {
      headers: {},
      setHeader(name, value) { this.headers[name] = value },
      status(code) { this.statusCode = code; return this },
      json(body) { this.body = body; return this },
    }

    await handler(req, res)
    assert.equal(res.statusCode, 200)
    assert.equal(res.body.ok, true)

    const insertRequest = requests.find(({ options }) => options.method === 'POST')
    assert.ok(insertRequest)
    assert.equal(JSON.parse(insertRequest.options.body).phone_number, '+919876543210')
    assert.ok(requests.some(({ url }) => url.includes('api.resend.com')))
  } finally {
    globalThis.fetch = originalFetch
    for (const [key, value] of Object.entries(originalEnv)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  }
})
