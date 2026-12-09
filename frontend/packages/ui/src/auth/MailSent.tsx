import { MailOpen } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '../components/ui/button'
import { cn } from '../lib/utils'
import { useMainButtonClass } from './frame'
import { mailboxUrl } from './mailbox'
import { AUTH_NAMESPACE } from './messages'

export interface MailSentProps {
  /** What was sent, with the address in it (bold, never inside a message: no markup in the messages). */
  message: ReactNode
  /** What to do with the mail: how long the link holds, that it works once. */
  next?: ReactNode
  /** The address the mail went to: which mailbox "open your mailbox" leads to. */
  email: string
  /** Where "open your mailbox" leads for the address; `mailboxUrl` by default, `false` for no such button. */
  mailbox?: false | ((email: string) => string | null)
  /** The icon on "open your mailbox" (default true; phase 17zz51, QuizBuks board ㉟: the words alone). */
  mailboxIcon?: boolean
  /**
   * The spam folder's line at the foot of the page on a phone, not under the buttons (phase 17zz51, QuizBuks board ㉟;
   * `EntryLayout`'s open look lets the column fill the page for it). Under the buttons by default.
   */
  spamAtFoot?: boolean
  /** Errors and warnings, between what was sent and the buttons. */
  notices?: ReactNode
  /** The buttons after "open your mailbox" (outline, full width). */
  children?: ReactNode
  /** The test ids: `<prefix>-open-mailbox` and `<prefix>-check-spam`. */
  testIdPrefix: string
  /** The test id of the part saying what was sent. */
  statusTestId: string
}

/**
 * The body of a page saying a link was mailed (phase 17zz35, shared since 17zz36): what was sent and to which address,
 * what to do with it, "open your mailbox" for a known mail service, the page's other buttons, and the spam folder.
 * The "continue" sent step (㉟), the reset link sent (㉞f) and a sign-in link sent from the provider's page (㉟k).
 */
export function MailSent({ message, next, email, mailbox, mailboxIcon = true, spamAtFoot, notices, children, testIdPrefix,
  statusTestId }: MailSentProps) {
  const { t } = useTranslation(AUTH_NAMESPACE)
  const mainButton = useMainButtonClass()
  const inbox = mailbox === false ? null : (mailbox ?? mailboxUrl)(email)
  const spam = t('continue.checkSpam')
  return (
    <>
      <div className="flex flex-col gap-2" data-testid={statusTestId} role="status">
        <p className="text-base leading-relaxed">{message}</p>
        {next && <p className="text-muted-foreground text-[0.9375rem] leading-relaxed">{next}</p>}
      </div>
      {notices}
      <div className="flex flex-col gap-2.5">
        {inbox && (
          <Button asChild size="lg" className={mainButton}>
            {/* A web inbox in a new tab; a phone's mail app (`mailAppUrl`) in place: there is no tab to open. */}
            <a href={inbox} target={/^https?:/.test(inbox) ? '_blank' : undefined} rel="noopener noreferrer"
              data-testid={`${testIdPrefix}-open-mailbox`}>
              {mailboxIcon && <MailOpen aria-hidden />}
              {t('continue.openMailbox')}
            </a>
          </Button>
        )}
        {children}
      </div>
      {spam && (
        <p className={cn('text-muted-foreground text-[0.8125rem] leading-relaxed', spamAtFoot && 'mt-auto')}
          data-slot={spamAtFoot ? 'entry-foot' : undefined} data-testid={`${testIdPrefix}-check-spam`}>
          {spam}
        </p>
      )}
    </>
  )
}

/** How long a link holds, in the page's language: whole hours when it is some, else minutes. */
export function useDuration(): (seconds: number) => string {
  const { t } = useTranslation(AUTH_NAMESPACE)
  return (seconds: number) => {
    const minutes = Math.max(1, Math.round(seconds / 60))
    return minutes % 60 === 0 ? t('duration.hours', { count: minutes / 60 }) : t('duration.minutes', { count: minutes })
  }
}
