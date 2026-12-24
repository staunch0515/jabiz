import '@testing-library/jest-dom/vitest'
import { resetServiceAvailability } from '@jabiz/client'
import { cleanup, configure } from '@testing-library/react'
import { afterEach } from 'vitest'
import { resetVideoShapes } from '../qb/videoShape'

// A loaded machine renders slowly: the default second for findBy/waitFor made tests flaky.
configure({ asyncUtilTimeout: 5000 })

// No test reaches the network. A call no test answers (a query still retrying after its test, once the mocks are
// restored) gets a 404 rather than jsdom's failed connection, which the client takes for a server that cannot be
// reached: the next test would start under the maintenance notice (17x). A test answers calls with vi.spyOn(fetch).
globalThis.fetch = async () => new Response('{}', { status: 404, headers: { 'Content-Type': 'application/json' } })

// The client's note of whether the service answers is module state: a test that left it down must not carry it on.
afterEach(() => {
  cleanup()
  resetServiceAvailability()
  resetVideoShapes()
})

// jsdom loads no media: a probe of a video file's shape (`qb/videoShape.ts`) fails at once, as a file that cannot be
// read does, instead of waiting for its time limit. A test that needs a shape gives it (`noteVideoShape`).
const mediaLoad = HTMLMediaElement.prototype.load
HTMLMediaElement.prototype.load = function load(this: HTMLMediaElement) {
  if (this.dataset.testid === 'video-shape-probe') {
    queueMicrotask(() => this.dispatchEvent(new Event('error')))
    return
  }
  return mediaLoad.call(this)
}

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
