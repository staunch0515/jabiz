import { afterEach, describe, expect, it, vi } from 'vitest'
import { setApiLanguage } from '../api/client'
import { ApiError } from '../api/problem'
import { runPublicProcess } from './publicProcess'

afterEach(() => {
  vi.restoreAllMocks()
  setApiLanguage('zh')
})

describe('runPublicProcess (decision D100)', () => {
  it('posts the input without credentials, in the UI language, and returns the output', async () => {
    setApiLanguage('ja')
    const fetcher = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ price: 1100 }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
    const output = await runPublicProcess<{ price: number }>('DEMO PUBLIC/QUOTE', { weightKg: 2, zone: 'domestic' })
    expect(output).toEqual({ price: 1100 })
    const [url, init] = fetcher.mock.calls[0]
    expect(url).toBe('/api/public/processes/DEMO%20PUBLIC%2FQUOTE')
    expect(init).toMatchObject({ method: 'POST', credentials: 'omit', cache: 'no-store',
      body: JSON.stringify({ weightKg: 2, zone: 'domestic' }) })
    const headers = init?.headers as Record<string, string>
    expect(headers['Accept-Language']).toBe('ja')
    expect(headers).not.toHaveProperty('Authorization')
    expect(headers).not.toHaveProperty('Idempotency-Key')
  })

  it('rejects with the problem and its wait', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(
      JSON.stringify({ title: 'Too many requests', violations: [{ field: null, ruleCode: 'RATE_LIMITED', message: 'Slow down' }] }),
      { status: 429, headers: { 'Content-Type': 'application/problem+json', 'Retry-After': '12' } }))
    const error = await runPublicProcess('DEMO_PUBLIC_SHIPPING_QUOTE').catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ApiError)
    expect((error as ApiError).status).toBe(429)
    expect((error as ApiError).retryAfter).toBe(12)
    expect((error as ApiError).display).toBe('Slow down')
  })

  it('needs a process name', async () => {
    await expect(runPublicProcess('')).rejects.toThrow('A process name is required')
  })
})
