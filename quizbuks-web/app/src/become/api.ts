import { BECOME_SCHOLAR_PATH } from './paths'
import { runQuery } from '@jabiz/client'
import { useQuery } from '@tanstack/react-query'
import { minuteNow } from '../qb/legal'

/*
 * Q123a (boards ㊸ ㊹ ㊹d ㊹e ㉕ ㉕d): the two gates of the platform map becoming someone goes through, typed by hand
 * after the template `qb.app.platform-gates` (one row each). The server decides; the pages only show it.
 */

/** The template, only this SPA reads it. */
export const PLATFORM_GATES = 'qb.app.platform-gates'

export type GateKey = 'scholar' | 'sponsor-apply'

/** The `qb.tree.gate.*` parameter of each gate, as `qb.app.publication`'s `nodeGates` and `qb.app.tree`'s `gates` name it. */
export const GATE_PARAMS: Readonly<Record<GateKey, string>> = {
  scholar: 'qb.tree.gate.scholar-node',
  'sponsor-apply': 'qb.tree.gate.sponsor-apply-node',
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
  return {
    gate: row.gate === 'sponsor-apply' ? 'sponsor-apply' : 'scholar',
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
    scholar: rows.find((row) => row.gate === 'scholar') ?? empty('scholar'),
    'sponsor-apply': rows.find((row) => row.gate === 'sponsor-apply') ?? empty('sponsor-apply'),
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
