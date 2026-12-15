import { api, runProcess, runQuery, unwrap } from '@jabiz/client'
import { minuteNow, type I18nText } from '../qb/legal'
import { DATASET } from '../qb/ids'

/*
 * The application page's own calls (Q119h, board S5; Q124, boards S5g S5a S5b S5c), typed by hand after the Java
 * records: the gate quiz and the operator (`qb.sponsor.apply-gate`), the credit the pass earned, the terms accepted at
 * step ②, the draft of step ③ (`SponsorDrafts`) and the two fields the onboarding row gained (website, main language;
 * V155). Applying itself is `applyAsSponsor` in `qb/api.ts`, with these two added.
 */

export const APPLY_NAMES = {
  gateTemplate: 'qb.sponsor.apply-gate',
  grantTemplate: 'qb.sponsor.become-sponsor-grant',
  myConsents: 'urn:jabiz:dataset:me:QbConsent',
  draftSave: 'QB_SPONSOR_APPLICATION_DRAFT_SAVE',
  myDraft: 'urn:jabiz:dataset:me:QbSponsorApplicationDraft',
} as const

const text = (value: unknown) => (value == null || value === '' ? null : String(value))

export const APPLY_QUERY = ['qb', 'sponsor', 'apply'] as const

/** Why the operator is the one it is (`qb.sponsor.apply-gate`'s `operatorReason`, board S5b's grey note). */
export type OperatorReason = 'ASSIGNED' | 'PUSH' | 'FALLBACK' | 'PLATFORM'

/**
 * Where an applicant stands with the gate quiz (Q124, boards S5g S5a S5b S5c), and the operator that reviews step ④:
 * the card "你的运营商", which nobody can change (the push code the passing attempt carried decides it).
 */
export interface ApplyGate {
  /** The parameter names the gate quiz: applying waits until it is passed. */
  gated: boolean
  /** The caller passed it. */
  open: boolean
  /** When they passed (the grant is the parameters' at that time). */
  passedAt: string | null
  publicationId: string | null
  questions: number | null
  operatorName: string | null
  /** The operator's introduction in each language. */
  operatorIntro: I18nText | null
  operatorContactName: string | null
  operatorContactEmail: string | null
  /** The platform's own operator (no push code, or the code's operator no longer runs). */
  operatorPlatform: boolean
  operatorReason: OperatorReason | null
}

const bool = (value: unknown) => value === true || value === 'true'

function i18nText(value: unknown): I18nText | null {
  if (value == null || value === '') return null
  if (typeof value === 'object') return value as I18nText
  try {
    const parsed: unknown = JSON.parse(String(value))
    return parsed && typeof parsed === 'object' ? (parsed as I18nText) : null
  } catch {
    return null
  }
}

export async function readApplyGate(): Promise<ApplyGate> {
  const page = await runQuery<Record<string, unknown>>(APPLY_NAMES.gateTemplate, {
    params: { at: minuteNow() }, limit: 1,
  })
  const row = page.items[0] ?? {}
  const reason = text(row.operatorReason)
  return {
    gated: bool(row.gated),
    open: bool(row.open),
    passedAt: text(row.passedAt),
    publicationId: text(row.publicationId),
    questions: row.questions == null ? null : Number(row.questions),
    operatorName: text(row.operatorName),
    operatorIntro: i18nText(row.operatorIntro),
    operatorContactName: text(row.operatorContactName),
    operatorContactEmail: text(row.operatorContactEmail),
    operatorPlatform: bool(row.operatorPlatform),
    operatorReason: reason === 'ASSIGNED' || reason === 'PUSH' || reason === 'FALLBACK' || reason === 'PLATFORM'
      ? reason : null,
  }
}

/**
 * The platform fee credit the pass earned (decision 4; board S5c), as the parameters were at the pass (frozen), or
 * now before one: `qb.sponsor.become-sponsor-grant`, the amount `QB_BECOME_SPONSOR_GRANT` grants once approved. 0 when
 * the grants are off.
 */
export async function readGrant(at: string): Promise<number> {
  const page = await runQuery<{ grantAmount: unknown }>(APPLY_NAMES.grantTemplate, { params: { at }, limit: 1 })
  const value = Number(page.items[0]?.grantAmount ?? 0)
  return Number.isFinite(value) ? value : 0
}

/**
 * The caller's latest acceptance of the Sponsor terms (board S5b 「你已同意发起方条款（第 3 版）· 12月2日 14:12」):
 * their own consents (`me:QbConsent`), the version and when.
 */
export async function readTermsAccepted(): Promise<{ versionNo: number; acceptedAt: string } | null> {
  const page = await unwrap(api.POST('/api/datasets/{resourceId}/query', {
    params: { path: { resourceId: APPLY_NAMES.myConsents } },
    body: { limit: 100 },
  }))
  let latest: { versionNo: number; acceptedAt: string } | null = null
  for (const item of page.items ?? []) {
    const row = (item.attributes ?? {}) as Record<string, unknown>
    const acceptedAt = text(row.acceptedAt)
    if (row.kind !== 'TERMS_SPONSOR' || !acceptedAt) continue
    if (!latest || acceptedAt > latest.acceptedAt) latest = { versionNo: Number(row.versionNumber), acceptedAt }
  }
  return latest
}

/** Step ③ as typed and saved ("先保存"), until the application is submitted. */
export interface ApplicationDraft {
  displayName: string | null
  company: string | null
  website: string | null
  language: string | null
  intro: string | null
  avatar: string | null
  /** Three languages, package 2 (board S5bi): 「名字不翻译」. */
  companyUntranslated?: boolean
  savedAt: string | null
}

async function ownRow(dataset: string): Promise<Record<string, unknown> | null> {
  const page = await unwrap(api.POST('/api/datasets/{resourceId}/query', {
    params: { path: { resourceId: dataset } },
    body: { limit: 1 },
  }))
  const first = (page.items ?? [])[0]
  return first ? ((first.attributes ?? {}) as Record<string, unknown>) : null
}

export async function readDraft(): Promise<ApplicationDraft | null> {
  const row = await ownRow(APPLY_NAMES.myDraft)
  if (!row) return null
  return {
    displayName: text(row.contactName), company: text(row.company), website: text(row.website),
    language: text(row.language), intro: text(row.intro), avatar: text(row.avatar), savedAt: text(row.savedAt),
    companyUntranslated: row.companyUntranslated === true,
  }
}

export type DraftInput = Omit<ApplicationDraft, 'savedAt'>

export const saveDraft = (input: DraftInput) =>
  runProcess<{ savedAt: string }>(APPLY_NAMES.draftSave, { ...input })

/** The website and main language of the submitted application (the onboarding row; the rest is `readMySponsor`). */
export async function readApplied(): Promise<{ website: string | null; language: string | null }> {
  const row = await ownRow(DATASET.mySponsor)
  return { website: text(row?.website), language: text(row?.language) }
}
