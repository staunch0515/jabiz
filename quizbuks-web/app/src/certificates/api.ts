import { i18n, runQuery } from '@jabiz/client'
import type { TFunction } from 'i18next'
import { certificationName, certificationNamesOf } from '../qb/certifications'
import { SOURCE_NODE } from '../qb/certificates'
import { pickText, publicQuery, serverNow, type I18nText } from '../qb/legal'
import { hrefOf } from '../qb/router'
import { i18nTextOf } from '../qb/play'
import { ACHIEVEMENT_TEMPLATE, CERTIFICATE_TEMPLATE } from './ids'

/*
 * The public certificate pages' calls (Q77, F-S5b), typed by hand after the public templates; the end-to-end test
 * `certificates.spec.ts` runs them against the server. The caller's own list is `qb/certificates.ts`.
 */

/** The app's page that verifies a certificate (the address printed on it, below the app's root). */
export function verifyPath(key: string): string {
  return `/verify/${encodeURIComponent(key)}`
}

/** A taker's public certification page. */
export function takerPagePath(handle: string): string {
  return `/u/${encodeURIComponent(handle)}`
}

/**
 * A certificate as its verify page shows it (`qb.public.certificate`): a lit node's (names `certificateNames`, no end), or
 * Q77's (the certification and its holding). One its holder stopped sharing has nothing but `shared: false`.
 */
export interface VerifiedCertificate {
  source: string
  shared: boolean
  certification: string | null
  certificationVersion: number | null
  /** Q88a: a sponsor's own certification's names; null for the catalog's. */
  certificationNames: I18nText | null
  /** A lit node's certificate's names by language. */
  certificateNames: I18nText | null
  /** The issuer as frozen on a node's certificate; for Q77's the Sponsor whose certification it is. */
  issuerName: string | null
  holderName: string | null
  heldFrom: string | null
  /** Q77's end of the holding; a node's certificate has none. */
  validUntil: string | null
  issuedAt: string | null
  revokedAt: string | null
}

/** The certificate of a key (as printed, in any case); null when there is none. */
export async function readVerifiedCertificate(key: string): Promise<VerifiedCertificate | null> {
  const rows = await publicQuery<VerifiedCertificate>(CERTIFICATE_TEMPLATE.verify, { key: key.toLowerCase() }, 1)
  return rows[0] ? withNames(rows[0]) : null
}

/** T1 ⑮d: how an achievement is earned, from the catalog (`qb.public.certificate-earned`); null for none. */
export interface EarnedHow {
  source: string
  /** The issuing Sponsor's logo (a public file) and page; null for a platform map's or no published page. */
  issuerLogo: string | null
  issuerHandle: string | null
  /** A node's certificate: its map and node as in effect now. */
  treeName: I18nText | null
  nodeName: I18nText | null
  /** A record's certificate: its rule's items (`finished`, `passed`, `perfect`, `averagePercent`, `kudos`). */
  recordRule: Record<string, number> | null
  /** A live public publication lighting the node, for "答「…」合格". */
  publicationId: string | null
  publicationName: string | null
  cover: string | null
}

function jsonOf(value: unknown): unknown {
  if (typeof value !== 'string') return value ?? null
  try {
    return JSON.parse(value)
  } catch {
    return null
  }
}

function ruleOf(value: unknown): Record<string, number> | null {
  const rule = jsonOf(value)
  if (!rule || typeof rule !== 'object' || Array.isArray(rule)) return null
  const items = Object.entries(rule as Record<string, unknown>).filter(([, n]) => typeof n === 'number')
  return items.length > 0 ? Object.fromEntries(items) as Record<string, number> : null
}

const textOf = (value: unknown) => {
  const text = jsonOf(value)
  return text && typeof text === 'object' && !Array.isArray(text) ? text as I18nText : null
}

export async function readEarnedHow(key: string, language: string): Promise<EarnedHow | null> {
  const rows = await publicQuery<Record<string, unknown>>(CERTIFICATE_TEMPLATE.earned,
    { key: key.toLowerCase(), language: language.slice(0, 2) }, 1)
  const row = rows[0]
  if (!row) return null
  const str = (value: unknown) => (typeof value === 'string' && value !== '' ? value : null)
  return { source: String(row.source ?? ''), issuerLogo: str(row.issuerLogo), issuerHandle: str(row.issuerHandle),
    treeName: textOf(row.treeName), nodeName: textOf(row.nodeName), recordRule: ruleOf(row.recordRule),
    publicationId: str(row.publicationId), publicationName: str(row.publicationName), cover: str(row.cover) }
}

/** A certificate on a public certification page. */
export interface PublicCertificate {
  handle: string
  source: string
  certification: string | null
  certificationNames: I18nText | null
  certificateNames: I18nText | null
  issuerName: string | null
  holderName: string
  heldFrom: string
  validUntil: string | null
  verifyKey: string
}

/**
 * The shared, unrevoked certificates of a page that is on (none when it is off or unknown): a node's, and Q77's still
 * valid at `now` (a node's has no end).
 */
export async function readTakerPage(handle: string, now: number = serverNow()): Promise<PublicCertificate[]> {
  const rows = await publicQuery<PublicCertificate>(CERTIFICATE_TEMPLATE.takerPage, { handle: handle.toLowerCase() },
    20)
  return rows.filter((row) => row.validUntil == null || Date.parse(row.validUntil) > now).map(withNames)
}

/** The names columns as the template gives them (JSON texts) read into objects. */
function withNames<T extends { certificationNames: I18nText | null; certificateNames: I18nText | null }>(row: T): T {
  return { ...row, certificationNames: certificationNamesOf(row.certificationNames),
    certificateNames: certificationNamesOf(row.certificateNames) }
}

/** What a certificate is called, in the reader's language: a node's by its names, Q77's by its certification. */
export function nameOf(c: Pick<VerifiedCertificate, 'source' | 'certification' | 'certificationNames' | 'certificateNames'>,
  tQb: TFunction, language: string = i18n.language): string {
  if (c.source === SOURCE_NODE || !c.certification) return pickText(c.certificateNames, language).text
  return certificationName(c.certification, c.certificationNames, language, tQb)
}

export type CertificateState = 'VALID' | 'EXPIRED' | 'REVOKED' | 'DISABLED'

/**
 * A certificate's state: its holder turned the link off (nothing else is known then), else revoked, else valid
 * (a node's certificate has no end) or, for Q77's, until its end (by the server's clock as known).
 */
export function stateOf(certificate: VerifiedCertificate, now: number = serverNow()): CertificateState {
  if (!certificate.shared) return 'DISABLED'
  if (certificate.revokedAt) return 'REVOKED'
  if (certificate.validUntil == null) return 'VALID'
  return Date.parse(certificate.validUntil) > now ? 'VALID' : 'EXPIRED'
}

/** The full address of an app page (for copying), below the app's root. */
export function appUrl(path: string, origin: string = window.location.origin): string {
  return `${origin}${hrefOf(path)}`
}

/**
 * Q123b (boards ⑲, ⑲c): an achievement the caller holds now (`qb.app.achievements` with `held`, in Q118d's shape):
 * how it was earned (the map and the node lit, and the quiz whose pass lit it), who issues it, since when, and its
 * certificate (written after the lighting, so missing for a moment). A node of before achievements that issues a
 * certificate by its names only has no `achievementId`.
 */
export interface HeldAchievement {
  key: string
  achievementId: string | null
  name: I18nText | null
  description: I18nText | null
  issuerId: string | null
  issuerName: string | null
  /** The issuer's published page (`/s/<handle>`); none while it is not published. */
  issuerHandle: string | null
  heldAt: string
  treeId: string
  treeName: I18nText | null
  nodeId: string
  nodeName: I18nText | null
  publicationName: string | null
  certificateId: string | null
}

const textOrNull = (value: unknown) => (value === null || value === undefined || value === '' ? null : String(value))

/** The first item's progress of a row (`[{done, need}]`): for a node's condition, its outermost items. */
function progressOf(value: unknown): { done: number; need: number } {
  try {
    const items = JSON.parse(String(value ?? '[]')) as { done?: number; need?: number }[]
    return { done: Number(items[0]?.done ?? 0), need: Number(items[0]?.need ?? 0) }
  } catch {
    return { done: 0, need: 0 }
  }
}

/** The caller's achievements, newest first (at most 200: the page shows them all). */
export async function readHeldAchievements(): Promise<HeldAchievement[]> {
  const page = await runQuery<Record<string, unknown>>(ACHIEVEMENT_TEMPLATE,
    { params: { held: true }, limit: 200 })
  return page.items.map((row) => ({
    key: String(row.key),
    achievementId: textOrNull(row.achievementId),
    name: i18nTextOf(row.name),
    description: i18nTextOf(row.description),
    issuerId: textOrNull(row.issuerId),
    issuerName: textOrNull(row.issuerName),
    issuerHandle: textOrNull(row.issuerHandle),
    heldAt: String(row.heldAt ?? ''),
    treeId: String(row.litTreeId ?? ''),
    treeName: i18nTextOf(row.litTreeName),
    nodeId: String(row.litNodeId ?? ''),
    nodeName: i18nTextOf(row.litNodeName),
    publicationName: textOrNull(row.litPublicationName),
    certificateId: textOrNull(row.certificateId),
  }))
}

/**
 * Q123b (board ⑲ "快得到的"): an achievement the caller is close to (`qb.app.achievements` without `held`): the node
 * that grants it, and how many of the outermost items of its condition hold (`done`) of how many it needs (`needed`).
 */
export interface NearAchievement {
  achievementId: string
  name: I18nText | null
  description: I18nText | null
  issuerName: string | null
  treeId: string
  treeName: I18nText | null
  nodeId: string
  nodeName: I18nText | null
  done: number
  needed: number
}

/** The three the caller is closest to (by how much is done). */
export async function readNearAchievements(): Promise<NearAchievement[]> {
  const page = await runQuery<Record<string, unknown>>(ACHIEVEMENT_TEMPLATE,
    { params: { held: false }, limit: 3, sorts: [{ field: 'ratio', asc: false }] })
  return page.items.map((row) => {
    const { done, need } = progressOf(row.progress)
    return {
      achievementId: String(row.achievementId),
      name: i18nTextOf(row.name),
      description: i18nTextOf(row.description),
      issuerName: textOrNull(row.issuerName),
      treeId: String(row.litTreeId ?? ''),
      treeName: i18nTextOf(row.litTreeName),
      nodeId: String(row.litNodeId ?? ''),
      nodeName: i18nTextOf(row.litNodeName),
      done,
      needed: need,
    }
  })
}
