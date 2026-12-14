import { BECOME_SCHOLAR_PATH } from './paths'
import { joinEntry, runProcess, runQuery } from '@jabiz/client'
import { useQuery } from '@tanstack/react-query'
import { minuteNow, publicQuery } from '../qb/legal'

/*
 * Q123a (boards ㊸ ㊹ ㊹d ㊹e): the gate of the platform map becoming a scholar goes through, typed by hand after the
 * template `qb.app.platform-gates`. The server decides; the pages only show it. Q124: becoming a Sponsor is no node of
 * the map any more but a gate quiz of its own (below).
 */

/** The template, only this SPA reads it. */
export const PLATFORM_GATES = 'qb.app.platform-gates'

export type GateKey = 'scholar'

/** The `qb.tree.gate.*` parameter of each gate, as `qb.app.publication`'s `nodeGates` and `qb.app.tree`'s `gates` name it. */
export const GATE_PARAMS: Readonly<Record<GateKey, string>> = {
  scholar: 'qb.tree.gate.scholar-node',
}

/** The gate a parameter key names, or null for another one. */
export function gateOfParam(param: string): GateKey | null {
  return (Object.keys(GATE_PARAMS) as GateKey[]).find((key) => GATE_PARAMS[key] === param) ?? null
}

/** A gate as the caller sees it. */
export interface PlatformGate {
  gate: GateKey
  /** The parameter is published: the scholar gate is off (everyone a scholar) while it is not. */
  enabled: boolean
  /** The caller lit its node (and no revocation). */
  open: boolean
  litAt: string | null
  treeId: string | null
  nodeId: string | null
  treeName: unknown
  nodeName: unknown
  /** The publication bound to the node that takes new attempts now ("开始挑战" goes there); null: none yet. */
  publicationId: string | null
}

type Row = Record<string, unknown>
const str = (value: unknown) => (value == null || value === '' ? null : String(value))

export function gateOf(row: Row): PlatformGate {
  // The template has the scholar's row alone (Q124).
  return {
    gate: 'scholar',
    enabled: row.enabled === true,
    open: row.gateOpen === true,
    litAt: str(row.litAt),
    treeId: str(row.treeId),
    nodeId: str(row.nodeId),
    treeName: row.treeName ?? null,
    nodeName: row.nodeName ?? null,
    publicationId: str(row.publicationId),
  }
}

export async function readPlatformGates(): Promise<Record<GateKey, PlatformGate>> {
  const rows = (await runQuery<Row>(PLATFORM_GATES, { params: { at: minuteNow() }, limit: 10 })).items.map(gateOf)
  const empty = (gate: GateKey): PlatformGate => ({ gate, enabled: false, open: false, litAt: null, treeId: null,
    nodeId: null, treeName: null, nodeName: null, publicationId: null })
  return {
    scholar: rows[0] ?? empty('scholar'),
  }
}

export const PLATFORM_GATES_QUERY = ['qb', 'platform-gates'] as const

/** The gates, read once per page and shared (the welcome step, the home notice, a publication's page). */
export function usePlatformGates(enabled = true) {
  return useQuery({ queryKey: PLATFORM_GATES_QUERY, queryFn: readPlatformGates, enabled, retry: false,
    staleTime: 60_000 })
}

/** Whether the caller must still become a scholar: the gate is on and they have not lit its node. */
export function needsScholar(gate: PlatformGate | undefined): boolean {
  return !!gate && gate.enabled && !gate.open
}

/**
 * Where the welcome step goes once saved (Q123a, ㊹): the publication a share link led from, else "先成为学者" while
 * the scholar gate wants it, else home (the gates unread: home as before).
 */
export function welcomeNext(next: string | null, gates: Record<GateKey, PlatformGate> | null): string {
  if (next) return next
  return gates && needsScholar(gates.scholar) ? BECOME_SCHOLAR_PATH : '/'
}

// ---- Q124: becoming a Sponsor by the gate quiz (boards ㉕+ ㉕+a–g) ----------------------------------------------------

/** The App's page of becoming a Sponsor (one row). */
export const BECOME_SPONSOR = 'qb.app.become-sponsor'
/** The platform fee credit a pass earns, as the parameters were at the pass (else now). */
export const BECOME_SPONSOR_GRANT = 'qb.app.become-sponsor-grant'
/** An operator's push code before signing in (anonymous): its operator's name and whether it works. */
export const PUSH_CODE = 'qb.public.push-code'
/** Mails a sign-in link into the Sponsor pages, to open on a computer (after joining the Sponsor entry). */
export const BECOME_SPONSOR_LINK_SEND = 'QB_BECOME_SPONSOR_LINK_SEND'
/** The Sponsor pages' sign-in entry, which the mailed link signs in to. */
export const SPONSOR_ENTRY = 'sponsor'
/** The address given on the pass pages, to type on a computer (the site's own; the mail says the same). */
export const SPONSOR_SITE_PATH = '/sponsor'

/** How `QB_SPONSOR_APPLY` will assign the operator, as the template says. */
export type OperatorReason = 'ASSIGNED' | 'PUSH' | 'FALLBACK' | 'PLATFORM'

/** `qb.app.become-sponsor`'s row. */
export interface BecomeSponsorState {
  /** The gate quiz is set (the controlled parameter); without it, nothing to challenge. */
  gated: boolean
  publicationId: string | null
  attemptId: string | null
  attemptStatus: string | null
  /** The first pass (final): recorded, or the passed attempt of the quiz named now. */
  passed: boolean
  round: number | null
  passedAt: string | null
  /** The page came with a code (?op=). */
  codeGiven: boolean
  /** The code still works (not stopped, its operator runs). */
  codeActive: boolean
  /** The code's operator while it works ("由 X 推荐"); null for a stopped one. */
  codeOperatorName: string | null
  /** The operator the application goes to. */
  operatorName: string | null
  operatorIntro: string | null
  operatorPlatform: boolean
  operatorReason: OperatorReason | null
  /** The caller is a Sponsor already (applied): their review status. */
  sponsorStatus: string | null
}

const bool = (value: unknown) => value === true
const num = (value: unknown) => (value == null || value === '' ? null : Number(value))

export function becomeSponsorOf(row: Row | undefined): BecomeSponsorState {
  const r = row ?? {}
  const reason = str(r.operatorReason)
  return {
    gated: bool(r.gated),
    publicationId: str(r.publicationId),
    attemptId: str(r.attemptId),
    attemptStatus: str(r.attemptStatus),
    passed: bool(r.passed),
    round: num(r.round),
    passedAt: str(r.passedAt),
    codeGiven: bool(r.codeGiven),
    codeActive: bool(r.codeActive),
    codeOperatorName: str(r.codeOperatorName),
    operatorName: str(r.operatorName),
    operatorIntro: str(r.operatorIntro),
    operatorPlatform: bool(r.operatorPlatform),
    operatorReason: reason === 'ASSIGNED' || reason === 'PUSH' || reason === 'FALLBACK' || reason === 'PLATFORM'
      ? reason : null,
    sponsorStatus: str(r.sponsorStatus),
  }
}

/**
 * The push code of the address (`?op=`, from `/r/<code>`): Crockford's base32 as the operators' codes are written,
 * read in capitals; anything else is no code anyone has (the page then says the link does not work, ㉕+c).
 */
export function pushCodeOf(search: string): { given: boolean; code: string | null } {
  const raw = new URLSearchParams(search).get('op')
  if (raw === null || raw.trim() === '') return { given: false, code: null }
  const code = raw.trim().toUpperCase()
  return { given: true, code: /^[0-9A-Z]{1,16}$/.test(code) ? code : null }
}

/**
 * The prospecting trial a Sponsor's sign-up came from (`?src=`, the trial page's key, Q48 / Q124 §1.6), or null: it
 * goes onto the gate quiz's attempt with the push code, so that on applying the trial's questions wait as a quiz.
 */
export function trialKeyOf(search: string): string | null {
  const raw = new URLSearchParams(search).get('src')
  return raw && /^[0-9a-f]{48}$/.test(raw) ? raw : null
}

/** `/become-sponsor`, with the push code and the trial's key when there are. */
export function becomeSponsorHref(code: string | null, trialKey: string | null = null): string {
  const params = new URLSearchParams()
  if (code) params.set('op', code)
  if (trialKey) params.set('src', trialKey)
  const query = params.toString()
  return query ? `/become-sponsor?${query}` : '/become-sponsor'
}

export const becomeSponsorQuery = (code: string | null) => ['qb', 'become-sponsor', code ?? ''] as const

export async function readBecomeSponsor(code: string | null): Promise<BecomeSponsorState> {
  const page = await runQuery<Row>(BECOME_SPONSOR, { params: code ? { code } : {}, limit: 1 })
  return becomeSponsorOf(page.items[0])
}

/** The frozen amount (yen of platform fee credit) a pass earns: at the pass, else now; 0 when the grants are off. */
export async function readBecomeSponsorGrant(at: string): Promise<number> {
  const page = await runQuery<Row>(BECOME_SPONSOR_GRANT, { params: { at }, limit: 1 })
  return Number(page.items[0]?.grantAmount ?? 0)
}

/** A push code before signing in: whose it is, while it works (a code that never was is answered the same way). */
export async function readPushCode(code: string): Promise<{ active: boolean; operatorName: string | null }> {
  const rows = await publicQuery<Row>(PUSH_CODE, { code }, 1)
  const row = rows[0]
  return { active: row?.active === true, operatorName: row?.active === true ? str(row.operatorName) : null }
}

/**
 * "发到我的邮箱，在电脑上打开" (㉕+d ㉕+g → ㉕+e): the account joins the Sponsor entry (the platform's signed-in join,
 * which the sign-up guard allows after the pass; joining again is harmless), then the mail with a sign-in link into the
 * Sponsor pages is asked for.
 */
export async function sendSponsorLink(): Promise<void> {
  await joinEntry(SPONSOR_ENTRY)
  await runProcess<{ sent: boolean }>(BECOME_SPONSOR_LINK_SEND, {})
}

/** "a***@gmail.com": the first character of the name and the domain, as the board shows the address. */
export function maskedAddress(email: string | null | undefined): string {
  if (!email) return ''
  const at = email.lastIndexOf('@')
  if (at <= 0) return email
  return `${email.slice(0, 1)}***${email.slice(at)}`
}
