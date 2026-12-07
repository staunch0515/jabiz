import { api, refreshSession, refreshSettled, unwrap } from '../api/client'
import { ADMIN_ENTRY, session } from '../api/session'

/**
 * A tab's session moved to a mail-link page of the same browser (decision D89; docs/design/10-security.md section
 * 15.7). An entry that keeps sessions in the tab (`persistence: tab`) has none in the new tab a mail client opens, so
 * the registrant's own verification link would need the password there (decision D61 item 4) and leave them signed
 * out. Instead the page asks, over a same-origin `BroadcastChannel` of the entry, whether a tab of this browser holds
 * the link's user's session; that tab proves it with the check in its session (`ownSession`), uses the link there and
 * moves its session over: it drops its refresh token as it sends it, so the session still lives in exactly one tab.
 *
 * The exchange, under the request's random id:
 * 1. `ask` (page): the link and a one-time ECDH public key;
 * 2. `offer` (each signed-in tab whose in-session check says the link is its user's): its random tab id;
 * 3. `take` (page): to the first offer only; later offers are ignored and those tabs keep their sessions;
 * 4. `give` (that tab): the link used in its session, the refresh token encrypted to the page's key (AES-GCM under
 *    an ECDH-derived key, so another listener on the channel learns nothing), and its own session dropped; or `fail`.
 * Each step has a time limit; late, duplicate and unexpected messages are ignored. A page that stops waiting says
 * `cancel`, and a tab that took longer than its own, shorter limit keeps its session (the link is used then: the page
 * says verified, signed out). Nothing goes to a URL, to
 * localStorage or to a log. Not for the administration (`admin`), and not where the entry keeps sessions on the
 * device (every tab has the session already).
 */

/** How long the page waits for a tab to offer its session. */
export const HANDOFF_OFFER_WAIT_MS = 1500
/** How long the page waits, once it took an offer, for the session (the link is used in between). */
export const HANDOFF_GIVE_WAIT_MS = 15_000
/** How long a tab may take from `take` to handing over: shorter than the page waits, so a late session is kept. */
const GIVE_DEADLINE_MS = HANDOFF_GIVE_WAIT_MS - 3000
/** How many requests a tab looks at in a minute: each costs a check in its session. */
const ASKS_PER_MINUTE = 5
const VERSION = 1
const ID = /^[A-Za-z0-9_-]{16,64}$/
const MAX_TOKEN = 512

/** The part of a `BroadcastChannel` used here; replaceable in tests. */
export interface HandoffPort {
  postMessage(message: unknown): void
  onmessage: ((event: MessageEvent) => void) | null
  close(): void
}

/** What the exchange needs from the session and the server; replaceable in tests. */
export interface HandoffDeps {
  /** The entry's channel, or null where there is none (no BroadcastChannel, or the entry takes no part). */
  open(): HandoffPort | null
  /** Whether this tab has a session to offer. */
  signedIn(): boolean
  /** The link's check in this tab's session: whether the link is the session's own user's. */
  checkOwn(token: string): Promise<boolean>
  /** Uses the link in this tab's session. */
  confirmOwn(token: string): Promise<void>
  /** The refresh token, taken out of this tab at once (after any refresh under way); null without one. */
  takeRefresh(): Promise<string | null>
  /** Puts a refresh token back into this tab (moving it failed). */
  restore(refresh: string): void
  /** Takes up a moved refresh token in this tab and refreshes with it: true once signed in. */
  adopt(refresh: string): Promise<boolean>
}

export type HandoffOutcome =
  /** Verified in another tab and signed in here. */
  | 'moved'
  /** Verified in another tab, but its session did not arrive: signed out here. */
  | 'verified'
  /** No tab took it: the page goes on as without one. */
  | 'none'

type Ask = { v: 1; type: 'ask'; id: string; kind: 'verify-email'; token: string; key: JsonWebKey }
type Offer = { v: 1; type: 'offer'; id: string; from: string }
type Take = { v: 1; type: 'take'; id: string; to: string }
type Give = { v: 1; type: 'give'; id: string; from: string; key: JsonWebKey; iv: string; data: string }
type Fail = { v: 1; type: 'fail'; id: string; from: string; verified: boolean }
type Cancel = { v: 1; type: 'cancel'; id: string }
type Message = Ask | Offer | Take | Give | Fail | Cancel

function channelName(): string {
  return `jabiz.session.${session.entry()}.handoff`
}

function takesPart(): boolean {
  return session.entry() !== ADMIN_ENTRY && session.persistence() === 'tab'
    && typeof BroadcastChannel !== 'undefined' && typeof crypto !== 'undefined' && !!crypto.subtle
}

function hasSession(): boolean {
  return session.accessToken() !== null || session.refreshToken() !== null
}

/** The browser's channel, the platform's endpoints and this tab's session. */
export const browserHandoff: HandoffDeps = {
  open: () => (takesPart() ? new BroadcastChannel(channelName()) : null),
  // Asked again at every step: the entry's persistence is read after the page started (a session kept on the device
  // is every tab's already and is never moved).
  signedIn: () => takesPart() && hasSession(),
  checkOwn: async (token) => {
    const check = await unwrap(api.POST('/api/auth/account/verify-email/check', { body: { token } }))
    return check.ownSession === true
  },
  confirmOwn: async (token) => {
    await unwrap(api.POST('/api/auth/account/verify-email/confirm', { body: { token } }))
  },
  takeRefresh: async () => {
    await refreshSettled()
    const refresh = session.refreshToken()
    // Dropped here before anything else can run: this tab never uses the token again (no logout, which would end
    // the session that is moving).
    if (refresh !== null) session.clear()
    return refresh
  },
  restore: (refresh) => session.adopt(refresh),
  adopt: async (refresh) => {
    session.adopt(refresh)
    return refreshSession({ force: true })
  },
}

function randomId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(18))
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function encode(bytes: ArrayBuffer | Uint8Array): string {
  return btoa(String.fromCharCode(...new Uint8Array(bytes)))
}

function decode(text: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(text), (c) => c.charCodeAt(0))
}

const ECDH = { name: 'ECDH', namedCurve: 'P-256' } as const

function generateKeys(): Promise<CryptoKeyPair> {
  return crypto.subtle.generateKey(ECDH, false, ['deriveKey']) as Promise<CryptoKeyPair>
}

async function sharedKey(own: CryptoKey, peer: JsonWebKey): Promise<CryptoKey> {
  const theirs = await crypto.subtle.importKey('jwk', peer, ECDH, false, [])
  return crypto.subtle.deriveKey({ name: 'ECDH', public: theirs }, own, { name: 'AES-GCM', length: 256 }, false,
    ['encrypt', 'decrypt'])
}

function publicJwk(key: CryptoKey): Promise<JsonWebKey> {
  return crypto.subtle.exportKey('jwk', key)
}

function isJwk(value: unknown): value is JsonWebKey {
  const key = value as JsonWebKey | null
  return typeof key === 'object' && key !== null && key.kty === 'EC' && key.crv === 'P-256'
    && typeof key.x === 'string' && typeof key.y === 'string' && key.d === undefined
}

/** A message of this exchange, or null: everything else on the channel is ignored. */
function parse(data: unknown): Message | null {
  const m = data as Record<string, unknown> | null
  if (typeof m !== 'object' || m === null || m.v !== VERSION || typeof m.id !== 'string' || !ID.test(m.id)) return null
  switch (m.type) {
    case 'ask':
      return m.kind === 'verify-email' && typeof m.token === 'string' && m.token.length > 0
        && m.token.length <= MAX_TOKEN && isJwk(m.key) ? (m as Ask) : null
    case 'offer':
      return typeof m.from === 'string' && ID.test(m.from) ? (m as Offer) : null
    case 'take':
      return typeof m.to === 'string' && ID.test(m.to) ? (m as Take) : null
    case 'give':
      return typeof m.from === 'string' && ID.test(m.from) && isJwk(m.key) && typeof m.iv === 'string'
        && typeof m.data === 'string' ? (m as Give) : null
    case 'cancel':
      return m as Cancel
    case 'fail':
      return typeof m.from === 'string' && ID.test(m.from) && typeof m.verified === 'boolean' ? (m as Fail) : null
    default:
      return null
  }
}

/**
 * The mail-link page's side: asks the tabs of this browser for the session of the verification link's user.
 * Resolves `none` at once where the entry takes no part or this tab has a session.
 */
export async function requestVerificationHandoff(token: string, deps: HandoffDeps = browserHandoff,
  waits: { offer?: number; give?: number } = {}): Promise<HandoffOutcome> {
  if (deps.signedIn() || token.length === 0 || token.length > MAX_TOKEN) return 'none'
  const port = deps.open()
  if (!port) return 'none'
  let keys: CryptoKeyPair
  let key: JsonWebKey
  try {
    keys = await generateKeys()
    key = await publicJwk(keys.publicKey)
  } catch {
    port.close()
    return 'none'
  }
  const id = randomId()
  return new Promise<HandoffOutcome>((resolve) => {
    let chosen: string | null = null
    let done = false
    let timer: ReturnType<typeof setTimeout>
    const finish = (outcome: HandoffOutcome) => {
      if (done) return
      done = true
      clearTimeout(timer)
      port.onmessage = null
      port.close()
      resolve(outcome)
    }
    timer = setTimeout(() => finish('none'), waits.offer ?? HANDOFF_OFFER_WAIT_MS)
    port.onmessage = (event) => {
      const message = parse(event.data)
      if (done || !message || message.id !== id) return
      if (message.type === 'offer' && chosen === null) {
        chosen = message.from
        clearTimeout(timer)
        timer = setTimeout(() => {
          port.postMessage({ v: VERSION, type: 'cancel', id } satisfies Cancel)
          finish('none')
        }, waits.give ?? HANDOFF_GIVE_WAIT_MS)
        port.postMessage({ v: VERSION, type: 'take', id, to: chosen } satisfies Take)
      } else if (message.type === 'fail' && message.from === chosen) {
        finish(message.verified ? 'verified' : 'none')
      } else if (message.type === 'give' && message.from === chosen) {
        // Only the chosen tab's session, once: whatever comes after is ignored (`done`). It is here: no cancel now.
        chosen = null
        clearTimeout(timer)
        void (async () => {
          try {
            const shared = await sharedKey(keys.privateKey, message.key)
            const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: decode(message.iv) }, shared,
              decode(message.data))
            const signedIn = await deps.adopt(new TextDecoder().decode(plain))
            finish(signedIn ? 'moved' : 'verified')
          } catch {
            finish('verified')
          }
        })()
      }
    }
    port.postMessage({ v: VERSION, type: 'ask', id, kind: 'verify-email', token, key } satisfies Ask)
  })
}

/**
 * A signed-in tab's side: offers its session to a mail-link page of this browser only for a link its own session's
 * check calls its own, and moves it on `take`. Returns the function that stops listening.
 */
export function listenForSessionHandoff(deps: HandoffDeps = browserHandoff,
  waits: { give?: number; deadline?: number } = {}): () => void {
  const port = deps.open()
  if (!port) return () => {}
  const tab = randomId()
  // Requests this tab offered for and is waiting to be taken for: the link and the page's key, until the time limit.
  const offered = new Map<string, { token: string; key: JsonWebKey; timer: ReturnType<typeof setTimeout> }>()
  const asks: number[] = []
  const cancelled = new Set<string>()
  let moving = false

  const answer = async (ask: Ask) => {
    const now = Date.now()
    while (asks.length > 0 && now - asks[0] > 60_000) asks.shift()
    if (asks.length >= ASKS_PER_MINUTE || offered.size > 0 || !deps.signedIn()) return
    asks.push(now)
    const own = await deps.checkOwn(ask.token).catch(() => false)
    if (!own || moving || !deps.signedIn()) return
    const timer = setTimeout(() => offered.delete(ask.id), waits.give ?? HANDOFF_GIVE_WAIT_MS)
    offered.set(ask.id, { token: ask.token, key: ask.key, timer })
    port.postMessage({ v: VERSION, type: 'offer', id: ask.id, from: tab } satisfies Offer)
  }

  const give = async (id: string) => {
    const pending = offered.get(id)
    if (!pending || moving) return
    // Taken once: a second `take` for the same request finds nothing.
    offered.delete(id)
    clearTimeout(pending.timer)
    moving = true
    const deadline = Date.now() + (waits.deadline ?? GIVE_DEADLINE_MS)
    const fail = (verified: boolean) =>
      port.postMessage({ v: VERSION, type: 'fail', id, from: tab, verified } satisfies Fail)
    try {
      let shared: CryptoKey
      let key: JsonWebKey
      try {
        const keys = await generateKeys()
        shared = await sharedKey(keys.privateKey, pending.key)
        key = await publicJwk(keys.publicKey)
      } catch {
        fail(false)
        return
      }
      try {
        await deps.confirmOwn(pending.token)
      } catch {
        fail(false)
        return
      }
      // The page stopped waiting, or is about to: the session stays here (the link is used, the address verified).
      if (cancelled.has(id) || Date.now() > deadline) {
        fail(true)
        return
      }
      const refresh = await deps.takeRefresh()
      if (refresh === null) {
        fail(true)
        return
      }
      try {
        const iv = crypto.getRandomValues(new Uint8Array(12))
        const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, shared, new TextEncoder().encode(refresh))
        port.postMessage({ v: VERSION, type: 'give', id, from: tab, key, iv: encode(iv), data: encode(data) } satisfies Give)
      } catch {
        // Not sent: the session stays here.
        deps.restore(refresh)
        fail(true)
      }
    } finally {
      moving = false
    }
  }

  port.onmessage = (event) => {
    const message = parse(event.data)
    if (!message) return
    if (message.type === 'ask') void answer(message)
    else if (message.type === 'take' && message.to === tab) void give(message.id)
    else if (message.type === 'cancel') {
      const pending = offered.get(message.id)
      if (pending) clearTimeout(pending.timer)
      offered.delete(message.id)
      cancelled.add(message.id)
      if (cancelled.size > 20) cancelled.delete(cancelled.values().next().value as string)
    }
  }
  return () => {
    offered.forEach((pending) => clearTimeout(pending.timer))
    offered.clear()
    port.onmessage = null
    port.close()
  }
}
