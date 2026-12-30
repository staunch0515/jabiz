import { configureClient, session } from '@jabiz/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import '../messages'
import { APP } from '../messages'
import { bundle, emptyTexts, keyPaths, LANGUAGES } from '../qb/messageKeys'
import { scanTarget } from '../scan/target'
import { digitsOf, passLink } from '../staff/api'
import { passMessages } from './messages'
import { PassButton, spaced } from './PassDialog'

// jsdom has no canvas: the QR code is drawn as text.
vi.mock('qrcode', () => ({ default: { toString: vi.fn(async (text: string) => `<svg>${text}</svg>`) } }))

beforeAll(() => configureClient({ entry: 'app' }))
beforeEach(() => {
  session.clear()
  session.store('access', 'refresh')
})
afterEach(() => {
  vi.restoreAllMocks()
  window.history.replaceState(null, '', '/')
})

describe('the Learner\'s pass (Q89c)', () => {
  it('has every text in every language, and its links and digits', () => {
    const english = keyPaths(passMessages.en)
    for (const lng of LANGUAGES) {
      expect(keyPaths(passMessages[lng]), lng).toEqual(english)
      expect(keyPaths(bundle(APP, lng)), lng).toEqual(expect.arrayContaining(english))
      expect(emptyTexts(APP, lng), lng).toEqual([])
    }
    const link = passLink('k 1', window.location.origin)
    expect(scanTarget(link)).toEqual({ page: 'pass', id: 'k 1' })
    expect(digitsOf('123 456')).toBe('123456')
    expect(digitsOf('12-34-56')).toBe('123456')
    expect(digitsOf('12345')).toBeNull()
    expect(spaced('123456')).toBe('123 456')
  })

  it('is a link to the pass\'s own page (Q121e ㊶), and not there once the prize is collected', () => {
    const { rerender } = render(<QueryClientProvider client={new QueryClient()}>
      <PassButton redemptionId="r 1" collected={false} /></QueryClientProvider>)
    expect(screen.getByTestId('pass-show')).toHaveAttribute('href', '/scan/pass/r%201')
    expect(screen.queryByTestId('pass-dialog')).toBeNull()
    rerender(<QueryClientProvider client={new QueryClient()}><PassButton redemptionId="r1" collected /></QueryClientProvider>)
    expect(screen.queryByTestId('pass-show')).toBeNull()
  })
})
