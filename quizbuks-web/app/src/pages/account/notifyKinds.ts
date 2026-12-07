/**
 * The rows of board ㉚ 通知, top to bottom: what a Taker receives, and the template behind each of its two cells (push
 * and mail). A cell without a template is one the board draws empty. The names are the server's templates
 * (`PushTemplate` / `MailTemplate` beans of the entry `app`); a template the server does not list is shown off and
 * cannot be turned on.
 */
export type NotifyKind = 'prizes' | 'replies' | 'sponsors' | 'invitations' | 'platform'

export type NotifyRow = { kind: NotifyKind; push: string | null; mail: string | null }

export const NOTIFY_ROWS: readonly NotifyRow[] = [
  { kind: 'prizes', push: 'qb.prize-won', mail: 'qb.prize-won' },
  { kind: 'replies', push: 'qb.conversation-reply', mail: 'qb.conversation-reply' },
  { kind: 'sponsors', push: 'qb.sponsor-news', mail: 'qb.sponsor-news' },
  { kind: 'invitations', push: 'qb.invitation', mail: 'qb.invitation' },
  { kind: 'platform', push: 'qb.platform-news', mail: 'qb.platform-news' },
]
