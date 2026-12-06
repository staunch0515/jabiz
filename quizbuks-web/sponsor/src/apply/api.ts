import { api, runProcess, runQuery, unwrap } from '@jabiz/client'
import { minuteNow } from '../qb/legal'
import { DATASET } from '../qb/ids'

/*
 * The application page's own calls (Q119h, board S5), typed by hand after the Java records: the gate of step ②
 * (`qb.sponsor.apply-gate`), the draft of step ③ (`SponsorDrafts`) and the two fields the onboarding row gained
 * (website, main language; V155). Applying itself is `applyAsSponsor` in `qb/api.ts`, with these two added.
 */

export const APPLY_NAMES = {
  gateTemplate: 'qb.sponsor.apply-gate',
  draftSave: 'QB_SPONSOR_APPLICATION_DRAFT_SAVE',
  myDraft: 'urn:jabiz:dataset:me:QbSponsorApplicationDraft',
} as const

export const APPLY_QUERY = ['qb', 'sponsor', 'apply'] as const

/** Step ②, and who reviews step ④. */
export interface ApplyGate {
  /** The gate's parameter names a node: applying waits until it is lit. */
  gated: boolean
  /** The caller has lit it. */
  open: boolean
  /** A live publication bound to the node, for "开始挑战" (none: nothing to start now). */
  publicationId: string | null
  /** The questions a Taker answers in that publication (board S5 「答 5 题」); none without one. */
  questions: number | null
  /** The operator that will review (the caller's own, the trial's, else that of new Sponsors). */
  operatorName: string | null
}

export async function readApplyGate(trialKey: string | null): Promise<ApplyGate> {
  const page = await runQuery<Record<string, unknown>>(APPLY_NAMES.gateTemplate, {
    params: { at: minuteNow(), ...(trialKey ? { trialKey } : {}) }, limit: 1,
  })
  const row = page.items[0] ?? {}
  return {
    gated: row.gated === true || row.gated === 'true',
    open: row.open === true || row.open === 'true',
    publicationId: row.publicationId == null ? null : String(row.publicationId),
    questions: row.questions == null ? null : Number(row.questions),
    operatorName: row.operatorName == null ? null : String(row.operatorName),
  }
}

/** Step ③ as typed and saved ("先保存"), until the application is submitted. */
export interface ApplicationDraft {
  displayName: string | null
  company: string | null
  website: string | null
  language: string | null
  intro: string | null
  avatar: string | null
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

const text = (value: unknown) => (value == null || value === '' ? null : String(value))

export async function readDraft(): Promise<ApplicationDraft | null> {
  const row = await ownRow(APPLY_NAMES.myDraft)
  if (!row) return null
  return {
    displayName: text(row.contactName), company: text(row.company), website: text(row.website),
    language: text(row.language), intro: text(row.intro), avatar: text(row.avatar), savedAt: text(row.savedAt),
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
