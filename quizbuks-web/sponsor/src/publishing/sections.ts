/** Q119c (S11): the draft's sections, in the page's order. */
export const DRAFT_SECTIONS = ['quiz', 'name', 'time', 'reward', 'gain', 'audience', 'share', 'fees', 'check'] as const
export type DraftSection = (typeof DRAFT_SECTIONS)[number]

/** The section the old wizard's step opened at (`?step=N` in links and bookmarks before Q119c). */
export const SECTION_OF_STEP: readonly DraftSection[] = ['quiz', 'reward', 'audience', 'check']

/** The section a refused field belongs to (the save's problems name fields); the rest is the check's. */
export function sectionOfField(field: string | null | undefined): DraftSection {
  const f = field ?? ''
  const head = f.split(/[.[]/)[0]
  if (['versionId', 'passScore', 'pickCount', 'pickByDifficulty', 'pickByGroup', 'quizId'].includes(head)) return 'quiz'
  if (['name', 'series', 'issueNo', 'cover', 'covers', 'languages', 'translations', 'topics'].includes(head)) return 'name'
  if (['startAt', 'endAt', 'timeLimitSec'].includes(head)) return 'time'
  if (['rewardMethod', 'tiers', 'budgetCap', 'maxWinners', 'entryFee', 'redeemDescription', 'prizeName', 'digitalDelivery',
    'digitalDescription', 'digitalContent', 'digitalSendDays', 'benefitPurchaseId'].includes(head)) return 'reward'
  if (['treeNodeId', 'treeId'].includes(head)) return 'gain'
  if (['audience', 'regions', 'criteria'].includes(head)) return 'audience'
  if (head.startsWith('referral') || ['exposureRequested', 'sharedVideoId'].includes(head)) return 'share'
  return 'check'
}

/** The sections in order (the list and the editor name what is missing in it). */
export const DRAFT_SECTION_ORDER: readonly DraftSection[] = DRAFT_SECTIONS
