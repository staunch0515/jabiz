import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  listenForSessionHandoff,
  requestVerificationHandoff,
  type HandoffDeps,
  type HandoffPort,
} from './handoff'

/**
 * Decision D89: tabs of one browser on a fake BroadcastChannel (asynchronous, cloned messages, never back to the
 * sender), each with a session of its own, as an entry that keeps sessions in the tab has them.
 */
function channel() {
  const ports = new Set<HandoffPort>()
  const seen: unknown[] = []
  const open = (): HandoffPort => {
    const port: HandoffPort = {
      onmessage: null,
      postMessage(message) {
        const copy = structuredClone(message)
        seen.push(copy)
        for (const other of ports) {
          if (other === port) continue
          setTimeout(() => other.onmessage?.({ data: structuredClone(copy) } as MessageEvent), 0)
        }
      },
      close() {
        ports.delete(port)
      },
    }
    ports.add(port)
    return port
  }
  return { open, seen, post: (message: unknown) => open().postMessage(message) }
}

/** Which user each mailed link is for. */
const LINKS: Record<string, string> = { 'link-ann': 'ann', 'link-bob': 'bob' }

interface Tab extends HandoffDeps {
  refresh: string | null
  confirmed: string[]
  adopted: string[]
  checks: number
}

function tab(bus: ReturnType<typeof channel>, user: string | null, refresh: string | null,
  options: { confirm?: () => Promise<void> } = {}): Tab {
  const t: Tab = {
    refresh,
    confirmed: [],
    adopted: [],
    checks: 0,
    open: () => bus.open(),
    signedIn: () => t.refresh !== null,
    checkOwn: async (token) => {
      t.checks++
      return user !== null && LINKS[token] === user
    },
    confirmOwn: async (token) => {
      await options.confirm?.()
      t.confirmed.push(token)
    },
    takeRefresh: async () => {
      const taken = t.refresh
      t.refresh = null
      return taken
    },
    restore: (r) => {
      t.refresh = r
    },
    adopt: async (r) => {
      t.adopted.push(r)
      t.refresh = r
      return true
    },
  }
  return t
}

const SHORT = { offer: 200, give: 2000 }
const stops: Array<() => void> = []
function listen(t: Tab, waits?: { give?: number; deadline?: number }) {
  stops.push(listenForSessionHandoff(t, waits))
}

afterEach(() => {
  stops.splice(0).forEach((stop) => stop())
  vi.useRealTimers()
})

describe('moving a tab session to a mail-link page (decision D89)', () => {
  it('the link\'s own user\'s tab verifies it in its session and moves the session: it lives in one tab', async () => {
    const bus = channel()
    const ann = tab(bus, 'ann', 'refresh-ann')
    listen(ann)
    const page = tab(bus, null, null)

    await expect(requestVerificationHandoff('link-ann', page, SHORT)).resolves.toBe('moved')
    expect(ann.confirmed).toEqual(['link-ann'])
    expect(page.adopted).toEqual(['refresh-ann'])
    expect(ann.refresh).toBeNull()
  })

  it('a tab of another user does not answer: the page goes on without (D61 password)', async () => {
    const bus = channel()
    const bob = tab(bus, 'bob', 'refresh-bob')
    listen(bob)
    const page = tab(bus, null, null)

    await expect(requestVerificationHandoff('link-ann', page, SHORT)).resolves.toBe('none')
    expect(bob.checks).toBe(1)
    expect(bob.confirmed).toEqual([])
    expect(bob.refresh).toBe('refresh-bob')
    expect(bus.seen.map((m) => (m as { type: string }).type)).toEqual(['ask'])
  })

  it('two tabs of the user answer: only the first offer is taken, the other keeps its session', async () => {
    const bus = channel()
    const first = tab(bus, 'ann', 'refresh-first')
    const second = tab(bus, 'ann', 'refresh-second')
    listen(first)
    listen(second)
    const page = tab(bus, null, null)

    await expect(requestVerificationHandoff('link-ann', page, SHORT)).resolves.toBe('moved')
    await new Promise((r) => setTimeout(r, 50))
    expect(page.adopted).toHaveLength(1)
    const moved = page.adopted[0]
    expect(['refresh-first', 'refresh-second']).toContain(moved)
    const [given, kept] = moved === 'refresh-first' ? [first, second] : [second, first]
    expect(given.refresh).toBeNull()
    expect(given.confirmed).toEqual(['link-ann'])
    expect(kept.refresh).not.toBeNull()
    expect(kept.confirmed).toEqual([])
    const types = bus.seen.map((m) => (m as { type: string }).type)
    expect(types.filter((t) => t === 'offer')).toHaveLength(2)
    expect(types.filter((t) => t === 'take')).toHaveLength(1)
    expect(types.filter((t) => t === 'give')).toHaveLength(1)
  })

  it('no tab: nothing answers and the page goes on without', async () => {
    const page = tab(channel(), null, null)
    await expect(requestVerificationHandoff('link-ann', page, SHORT)).resolves.toBe('none')
  })

  it('a page that has a session, or a browser without the channel, asks nobody', async () => {
    const bus = channel()
    const signedIn = tab(bus, 'ann', 'refresh-own')
    await expect(requestVerificationHandoff('link-ann', signedIn, SHORT)).resolves.toBe('none')
    expect(bus.seen).toEqual([])
    const without = { ...tab(bus, null, null), open: () => null }
    await expect(requestVerificationHandoff('link-ann', without, SHORT)).resolves.toBe('none')
  })

  it('the refresh token never crosses the channel in the clear', async () => {
    const bus = channel()
    listen(tab(bus, 'ann', 'refresh-secret-value'))
    const page = tab(bus, null, null)
    await expect(requestVerificationHandoff('link-ann', page, SHORT)).resolves.toBe('moved')
    expect(JSON.stringify(bus.seen)).not.toContain('refresh-secret-value')
    expect(page.adopted).toEqual(['refresh-secret-value'])
  })

  it('a session moved too late stays in its tab, and the page says verified', async () => {
    const bus = channel()
    const slow = tab(bus, 'ann', 'refresh-slow', { confirm: () => new Promise((r) => setTimeout(r, 300)) })
    listen(slow, { deadline: 100 })
    const page = tab(bus, null, null)

    await expect(requestVerificationHandoff('link-ann', page, SHORT)).resolves.toBe('verified')
    expect(slow.confirmed).toEqual(['link-ann'])
    expect(slow.refresh).toBe('refresh-slow')
    expect(page.adopted).toEqual([])
  })

  it('a page that stopped waiting cancels: the tab keeps its session', async () => {
    const bus = channel()
    const slow = tab(bus, 'ann', 'refresh-slow', { confirm: () => new Promise((r) => setTimeout(r, 400)) })
    listen(slow, { deadline: 5000 })
    const page = tab(bus, null, null)

    await expect(requestVerificationHandoff('link-ann', page, { offer: 200, give: 150 })).resolves.toBe('none')
    await new Promise((r) => setTimeout(r, 500))
    expect(slow.refresh).toBe('refresh-slow')
    expect(bus.seen.map((m) => (m as { type: string }).type)).toContain('cancel')
  })

  it('a second take, a take for another tab and malformed messages are ignored', async () => {
    const bus = channel()
    const ann = tab(bus, 'ann', 'refresh-ann')
    listen(ann)
    const id = 'a'.repeat(20)
    bus.post({ v: 1, type: 'ask', id, kind: 'verify-email', token: 'link-ann', key: { kty: 'EC' } })
    bus.post({ v: 1, type: 'ask', id: 'short', kind: 'verify-email', token: 'link-ann' })
    bus.post({ v: 2, type: 'ask', id, kind: 'verify-email', token: 'link-ann' })
    bus.post('not a message')
    await new Promise((r) => setTimeout(r, 50))
    // Not one of them reached the check.
    expect(ann.checks).toBe(0)

    const page = tab(bus, null, null)
    await expect(requestVerificationHandoff('link-ann', page, SHORT)).resolves.toBe('moved')
    const take = bus.seen.find((m) => (m as { type: string }).type === 'take') as { id: string; to: string }
    bus.post({ v: 1, type: 'take', id: take.id, to: take.to })
    bus.post({ v: 1, type: 'take', id: take.id, to: 'b'.repeat(20) })
    await new Promise((r) => setTimeout(r, 50))
    expect(ann.confirmed).toEqual(['link-ann'])
    expect(bus.seen.filter((m) => (m as { type: string }).type === 'give')).toHaveLength(1)
  })

  it('a tab looks at a few requests a minute at most', async () => {
    const bus = channel()
    const bob = tab(bus, 'bob', 'refresh-bob')
    listen(bob)
    for (let i = 0; i < 8; i++) {
      await requestVerificationHandoff('link-ann', tab(bus, null, null), { offer: 30, give: 100 })
    }
    expect(bob.checks).toBe(5)
  })
})

describe('which tabs take part (decision D89)', () => {
  it('never the administration, never a session kept on the device', async () => {
    const { configureSession, session } = await import('../api/session')
    const { browserHandoff } = await import('./handoff')
    configureSession('admin')
    session.store('access', 'refresh-admin')
    expect(browserHandoff.open()).toBeNull()
    expect(browserHandoff.signedIn()).toBe(false)
    session.clear()

    configureSession('portal')
    session.setPersistence('tab')
    session.store('access', 'refresh-tab')
    expect(browserHandoff.signedIn()).toBe(true)
    const port = browserHandoff.open()
    expect(port).not.toBeNull()
    port?.close()
    // Taken out at once, and put back as it was.
    await expect(browserHandoff.takeRefresh()).resolves.toBe('refresh-tab')
    expect(session.refreshToken()).toBeNull()
    expect(session.accessToken()).toBeNull()
    browserHandoff.restore('refresh-tab')
    expect(session.refreshToken()).toBe('refresh-tab')
    session.clear()
  })
})
