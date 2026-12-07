import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  handoffBinding,
  listenForSessionHandoff,
  requestVerificationHandoff,
  verificationProof,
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

/** The server's answer in a user's session: whether the proof is of one of that user's links (it keeps their hashes). */
async function ownLink(user: string | null, proof: string, binding: string): Promise<boolean> {
  for (const [token, owner] of Object.entries(LINKS)) {
    if (owner === user && (await verificationProof(token, binding)) === proof) return true
  }
  return false
}

interface Tab extends HandoffDeps {
  refresh: string | null
  confirmed: string[]
  adopted: string[]
  checks: number
}

function tab(bus: ReturnType<typeof channel>, user: string | null, refresh: string | null,
  options: { take?: () => Promise<void>; confirm?: () => Promise<void> } = {}): Tab {
  // Each tab's refresh token names its user: refresh-<user>[-…].
  const t: Tab = {
    refresh,
    confirmed: [],
    adopted: [],
    checks: 0,
    open: () => bus.open(),
    signedIn: () => t.refresh !== null,
    checkOwn: async (proof, binding) => {
      t.checks++
      return ownLink(user, proof, binding)
    },
    ownToken: async (token) => t.refresh !== null && LINKS[token] === t.refresh.split('-')[1],
    discard: () => {
      t.refresh = null
    },
    confirmOwn: async (token) => {
      await options.confirm?.()
      t.confirmed.push(token)
    },
    takeRefresh: async () => {
      await options.take?.()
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
  it('the link\'s own user\'s tab moves its session, and the page uses the link in it: it lives in one tab', async () => {
    const bus = channel()
    const ann = tab(bus, 'ann', 'refresh-ann')
    listen(ann)
    const page = tab(bus, null, null)

    await expect(requestVerificationHandoff('link-ann', page, SHORT)).resolves.toBe('moved')
    expect(page.adopted).toEqual(['refresh-ann'])
    expect(page.confirmed).toEqual(['link-ann'])
    expect(ann.confirmed).toEqual([])
    expect(ann.refresh).toBeNull()
  })

  it('the link\'s token never goes out on the channel: the ask carries a proof bound to the page\'s key', async () => {
    const bus = channel()
    listen(tab(bus, 'ann', 'refresh-ann'))
    const page = tab(bus, null, null)
    const token = 'link-ann'
    await expect(requestVerificationHandoff(token, page, SHORT)).resolves.toBe('moved')

    const everything = JSON.stringify(bus.seen)
    expect(everything).not.toContain(token)
    const ask = bus.seen[0] as { type: string; id: string; key: JsonWebKey; proof: string }
    expect(ask.type).toBe('ask')
    expect(Object.keys(ask).sort()).toEqual(['id', 'key', 'kind', 'proof', 'type', 'v'])
    // Nor its hash: the proof is keyed with it, over this request and this key only.
    const hex = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))),
      (b) => b.toString(16).padStart(2, '0')).join('')
    expect(everything).not.toContain(hex)
    expect(ask.proof).toBe(await verificationProof(token, handoffBinding(ask.id, ask.key)))
  })

  it('the proof is the one the server computes from the hash it keeps', async () => {
    // HMAC-SHA256(key = hex SHA-256 of the token, data = binding), base64url; the server side is MailTokens.heldBy.
    await expect(verificationProof('link-ann', 'jabiz.verify-handoff.v1|aaaaaaaaaaaaaaaaaaaa|P-256|xx|yy'))
      .resolves.toBe('4LVSqtGi32Jj6zPmV385flKskxUeMv7pe7JiWSDN26I')
    expect(handoffBinding('a'.repeat(20), { kty: 'EC', crv: 'P-256', x: 'xx', y: 'yy' }))
      .toBe('jabiz.verify-handoff.v1|aaaaaaaaaaaaaaaaaaaa|P-256|xx|yy')
  })

  it('a proof overheard on the channel stands for no other key: a listener\'s ask with it gets no offer', async () => {
    const bus = channel()
    const ann = tab(bus, 'ann', 'refresh-ann')
    listen(ann)
    const page = tab(bus, null, null)
    await expect(requestVerificationHandoff('link-ann', page, SHORT)).resolves.toBe('moved')
    const ask = bus.seen[0] as { id: string; key: JsonWebKey; proof: string }

    // Signed in there again; a listener asks with the overheard proof and a key of its own.
    ann.refresh = 'refresh-again'
    const listener = await crypto.subtle.exportKey('jwk', (await crypto.subtle.generateKey(
      { name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveKey']) as CryptoKeyPair).publicKey)
    const seen = bus.seen.length
    bus.post({ v: 1, type: 'ask', id: 'z'.repeat(20), kind: 'verify-email', key: listener, proof: ask.proof })
    await new Promise((r) => setTimeout(r, 50))
    expect(ann.checks).toBe(2)
    expect(bus.seen.slice(seen + 1)).toEqual([])
    expect(ann.refresh).toBe('refresh-again')
  })

  it('a session that is not the link\'s user\'s is dropped: a hostile tab cannot plant its own', async () => {
    const bus = channel()
    const page = tab(bus, null, null)
    // A script in another tab answers every ask with a session of its own user.
    const mallory = tab(bus, 'mallory', 'refresh-mallory')
    stops.push(listenForSessionHandoff({ ...mallory, checkOwn: async () => true }))
    await expect(requestVerificationHandoff('link-ann', page, SHORT)).resolves.toBe('none')
    expect(page.adopted).toEqual(['refresh-mallory'])
    expect(page.refresh).toBeNull()
    expect(page.confirmed).toEqual([])
  })

  it('a link the moved session cannot use leaves the page signed in, to go on in it', async () => {
    const bus = channel()
    listen(tab(bus, 'ann', 'refresh-ann'))
    const page = tab(bus, null, null, { confirm: () => Promise.reject(new Error('used')) })
    await expect(requestVerificationHandoff('link-ann', page, SHORT)).resolves.toBe('signed-in')
    expect(page.adopted).toEqual(['refresh-ann'])
  })

  it('a tab of another user does not answer: the page goes on without (D61 password)', async () => {
    const bus = channel()
    const bob = tab(bus, 'bob', 'refresh-bob')
    listen(bob)
    const page = tab(bus, null, null)

    await expect(requestVerificationHandoff('link-ann', page, SHORT)).resolves.toBe('none')
    expect(bob.checks).toBe(1)
    expect(bob.refresh).toBe('refresh-bob')
    expect(page.confirmed).toEqual([])
    expect(bus.seen.map((m) => (m as { type: string }).type)).toEqual(['ask'])
  })

  it('two tabs of the user answer: only the first offer is taken, the other keeps its session', async () => {
    const bus = channel()
    const first = tab(bus, 'ann', 'refresh-ann-first')
    const second = tab(bus, 'ann', 'refresh-ann-second')
    listen(first)
    listen(second)
    const page = tab(bus, null, null)

    await expect(requestVerificationHandoff('link-ann', page, SHORT)).resolves.toBe('moved')
    await new Promise((r) => setTimeout(r, 50))
    expect(page.adopted).toHaveLength(1)
    const moved = page.adopted[0]
    expect(['refresh-ann-first', 'refresh-ann-second']).toContain(moved)
    const [given, kept] = moved === 'refresh-ann-first' ? [first, second] : [second, first]
    expect(given.refresh).toBeNull()
    expect(kept.refresh).not.toBeNull()
    expect(page.confirmed).toEqual(['link-ann'])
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
    listen(tab(bus, 'ann', 'refresh-ann-secret-value'))
    const page = tab(bus, null, null)
    await expect(requestVerificationHandoff('link-ann', page, SHORT)).resolves.toBe('moved')
    expect(JSON.stringify(bus.seen)).not.toContain('refresh-ann-secret-value')
    expect(page.adopted).toEqual(['refresh-ann-secret-value'])
  })

  it('a session moved too late stays in its tab, and the page goes on without', async () => {
    const bus = channel()
    const slow = tab(bus, 'ann', 'refresh-slow')
    listen(slow, { deadline: -1 })
    const page = tab(bus, null, null)

    await expect(requestVerificationHandoff('link-ann', page, SHORT)).resolves.toBe('none')
    expect(slow.refresh).toBe('refresh-slow')
    expect(page.adopted).toEqual([])
    expect(page.confirmed).toEqual([])
  })

  it('a page that stopped waiting cancels: the tab keeps its session', async () => {
    const bus = channel()
    const slow = tab(bus, 'ann', 'refresh-slow', { take: () => new Promise((r) => setTimeout(r, 400)) })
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
    const key = { kty: 'EC', crv: 'P-256', x: 'x', y: 'y' }
    bus.post({ v: 1, type: 'ask', id, kind: 'verify-email', proof: 'p'.repeat(43), key: { kty: 'EC' } })
    bus.post({ v: 1, type: 'ask', id: 'short', kind: 'verify-email', proof: 'p'.repeat(43), key })
    bus.post({ v: 2, type: 'ask', id, kind: 'verify-email', proof: 'p'.repeat(43), key })
    bus.post({ v: 1, type: 'ask', id, kind: 'verify-email', proof: 'link-ann', key })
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
    expect(page.adopted).toEqual(['refresh-ann'])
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
