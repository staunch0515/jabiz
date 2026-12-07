/**
 * Q119v (ruling R2, board S38): the two mails the row 「待办提醒」 names, in its order: a Scholar waits for a prize to be
 * confirmed, a new conversation (`messaging.NotificationMails.WAITING`). The sheet it opens lists every kind.
 */
export const WAITING_MAILS = ['qb.prize-claim.waiting', 'qb.conversation.new'] as const

/** 「有学者等你确认领奖、有新对话时 · 开」: the two kinds' names (as the server words them) and whether they are on. */
export function remindersLine(preferences: readonly { template?: string; displayName?: string; subscribed?: boolean;
  otherEntry?: boolean }[], t: (key: string, options?: Record<string, unknown>) => string): string {
  const own = WAITING_MAILS.map((name) => preferences.find((p) => p.template === name && !p.otherEntry))
    .filter((p): p is NonNullable<typeof p> => p != null)
  if (own.length === 0) return t('s38.mail.reminders.none')
  const on = own.filter((p) => p.subscribed === true).length
  const names = own.map((p) => p.displayName ?? p.template).join(t('s38.mail.reminders.separator'))
  return `${t('s38.mail.reminders.when', { names })} · ${on === own.length ? t('s38.mail.reminders.on')
    : on === 0 ? t('s38.mail.reminders.off') : t('s38.mail.reminders.some')}`
}
