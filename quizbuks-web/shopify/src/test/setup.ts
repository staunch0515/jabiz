import '@testing-library/jest-dom/vitest'
import { cleanup, configure } from '@testing-library/react'
import { afterEach } from 'vitest'

// A loaded machine renders slowly: the default second for findBy/waitFor made tests flaky.
configure({ asyncUtilTimeout: 5000 })

// The real timer, taken before any test installs fake ones.
const realSetTimeout = globalThis.setTimeout

// TanStack Query hands its notifications to a zero-delay timer: a batch queued just before the unmount would call
// React's setState after the last test's jsdom is gone ("window is not defined", failing a run whose tests all
// passed; the same wait as in the two SPAs' setup). Each test lets the timers queued up to its unmount fire first.
afterEach(async () => {
  cleanup()
  await new Promise<void>((done) => realSetTimeout(done, 0))
})

// Radix UI (the @jabiz/ui components) reads browser APIs jsdom does not provide.
Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  }),
})
window.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
}
Element.prototype.hasPointerCapture ??= () => false
Element.prototype.setPointerCapture ??= () => {}
Element.prototype.releasePointerCapture ??= () => {}
Element.prototype.scrollIntoView ??= () => {}
