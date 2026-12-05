/** The test ids of the invitation lists' page (Q119e, board S19b; docs/quizbuks/plans/impl/Q119e.md §2.4). */
export const INVITE_ID = {
  page: 'invitations-page',
  /** A row of the left column: an invited-only publication. */
  publication: 'invited-pub',
  publicationsEmpty: 'invited-pubs-empty',
  publicationsNew: 'invited-pubs-new',
  head: 'invite-head',
  headLine: 'invite-head-line',
  open: 'invite-open',
  /** `invite-sum-<key>`, one of {@link SUM_KEYS}. */
  sum: (key: string) => `invite-sum-${key}`,
  add: 'invite-add',
  addAddresses: 'invite-add-addresses',
  addNote: 'invite-add-note',
  addSubmit: 'invite-add-submit',
  send: 'invite-send',
  needsServer: 'invite-needs-server',
  /** `invite-filter-<key>`, one of {@link FILTER_KEYS}. */
  filter: (key: string) => `invite-filter-${key}`,
  search: 'invite-search',
  row: 'invite-row',
  rowState: 'invite-row-state',
  rowWhen: 'invite-row-when',
  remove: 'invite-remove',
  resend: 'invite-resend',
  listEmpty: 'invite-list-empty',
  /** The publication page's row that leads here (Q119c's audience section). */
  publicationRow: 'publication-invitations',
} as const

export const SUM_KEYS = ['listed', 'unsent', 'sent', 'started', 'answered'] as const
export type SumKey = (typeof SUM_KEYS)[number]

export const FILTER_KEYS = ['all', 'unsent', 'sent', 'started', 'bounced'] as const
export type FilterKey = (typeof FILTER_KEYS)[number]
