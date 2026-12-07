import { api } from '@jabiz/client'
import { CircleCheck, Loader2Icon, TriangleAlert } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Alert, AlertDescription } from '../components/ui/alert'
import { Button } from '../components/ui/button'
import { AuthFrame } from './frame'
import { AUTH_NAMESPACE } from './messages'

/**
 * Where the unsubscribe page stands: posting the token, done, a token that is no good, or another failure; then, after
 * the undo (decision D92), posting it again, turned on again, past the undo window, or another failure of the undo.
 */
export type MailUnsubscribeState =
  | 'working' | 'done' | 'invalid' | 'failed'
  | 'restoring' | 'restored' | 'restoreExpired' | 'restoreFailed'

/** What the page knows, for an application that draws it itself ({@link MailUnsubscribeProps.render}). */
export interface MailUnsubscribeResult {
  state: MailUnsubscribeState
  /** The notification's name for people, in the interface's language, once the link worked. */
  displayName?: string
  /** The address concerned, masked by the server (`y***@example.com`); null when the account has none any more. */
  address?: string | null
  /** Turns the notification on again with the same link: only from `done`, once at a time. */
  undo: () => void
}

export interface MailUnsubscribeProps {
  /** The application's name, the page's heading; the {@link EntryLayoutProvider}'s, else the page's title, when absent. */
  brand?: ReactNode
  /** Offers the appearance as well as the language (default true). */
  appearance?: boolean
  /** The query of the address, when a router keeps its own location; the address bar's when absent. */
  search?: string
  /** Offers to turn the notification on again with the same link (decision D92; default true). */
  undo?: boolean
  /** The application's own content under the answer (a row to all its settings, a footnote). */
  children?: ReactNode
  /**
   * Draws the whole page instead of the frame and its answer, from what the page knows: the block still reads the
   * token once, takes it out of the address and posts it, and its undo. The application then owns the live region.
   */
  render?: (result: MailUnsubscribeResult) => ReactNode
}

/** The server's answer: the notification's name and the masked address, nothing more. */
type LinkAnswer = { displayName?: string; address?: string | null }

/** The address bar without the link's token: it is used once, and should not stay in the history or be shared. */
function dropTokenFromAddress() {
  const url = new URL(window.location.href)
  if (!url.searchParams.has('token')) return
  url.searchParams.delete('token')
  window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash)
}

/**
 * The page the unsubscribe link of a notification mail leads to (docs/design/18-numbering-approvals-tasks.md section
 * 5.6; decision D52 item 3): reads the link's token once, takes it out of the address bar, posts it once to
 * `POST /api/auth/mail/unsubscribe` and says, in one live region whose content changes, which notification is off for
 * which (masked) address. Its undo posts the same token to `POST /api/auth/mail/resubscribe` (decision D92): the link
 * turns that notification on again within seven days of unsubscribing. Outside the sign-in: the signed token is the
 * credential, and it unsubscribes its own user from its own template whatever frontend shows the page (decision D49
 * item 1). An application mounts it at the path it configures as `jabiz.mail.unsubscribe-paths.<entry>`, under its
 * entry's `app-path`, with its own content as `children` or the whole page as `render`; the administration keeps its
 * own at `/mail/unsubscribe`, for every other notification and the links mailed before.
 */
export function MailUnsubscribe({ brand, appearance, search, undo = true, children, render }: MailUnsubscribeProps) {
  const { t } = useTranslation(AUTH_NAMESPACE)
  // Read once: the address changes as soon as the token is taken out of it.
  const [token] = useState(() => new URLSearchParams(search ?? window.location.search).get('token'))
  const [state, setState] = useState<MailUnsubscribeState>(token ? 'working' : 'invalid')
  const [answer, setAnswer] = useState<LinkAnswer>({})
  const sent = useRef(false)

  useEffect(() => {
    dropTokenFromAddress()
    // Once, even when React runs effects twice in development; repeating it would change nothing anyway.
    if (!token || sent.current) return
    sent.current = true
    api.POST('/api/auth/mail/unsubscribe', { body: { token } })
      .then(({ data, response }) => {
        if (response.ok && data) setAnswer({ displayName: data.displayName, address: data.address })
        setState(response.ok ? 'done' : response.status === 422 ? 'invalid' : 'failed')
      })
      .catch(() => setState('failed'))
  }, [token])

  const restore = () => {
    if (!token || state !== 'done') return
    setState('restoring')
    api.POST('/api/auth/mail/resubscribe', { body: { token } })
      .then(({ response }) => setState(response.ok ? 'restored'
        : response.status === 422 ? 'restoreExpired' : 'restoreFailed'))
      .catch(() => setState('restoreFailed'))
  }

  if (render) {
    return <>{render({ state, displayName: answer.displayName, address: answer.address, undo: restore })}</>
  }

  const ok = state === 'done' || state === 'restoring' || state === 'restored'
  const named = answer.displayName != null
  const message = state === 'done' || state === 'restoring'
    ? (named ? t(answer.address ? 'unsubscribe.doneNamed' : 'unsubscribe.doneNamedNoAddress',
      { name: answer.displayName, address: answer.address }) : t('unsubscribe.done'))
    : state === 'restored'
      ? (named ? t('unsubscribe.restoredNamed', { name: answer.displayName }) : t('unsubscribe.restored'))
      : t(`unsubscribe.${state}`)
  return (
    <AuthFrame brand={brand} appearance={appearance} title={t('unsubscribe.title')}
      testId="mail-unsubscribe">
      <div aria-live="polite" aria-atomic="true" data-testid="unsubscribe-state" data-state={state}>
        {state === 'working' ? (
          <p className="text-muted-foreground flex items-center gap-2 text-sm">
            <Loader2Icon aria-hidden className="size-4 animate-spin motion-reduce:animate-none" />
            {t('unsubscribe.working')}
          </p>
        ) : (
          // In the live region above: no role of its own, so that the change is announced once.
          <Alert variant={ok ? 'default' : 'destructive'} role={undefined}>
            {ok ? <CircleCheck aria-hidden className="text-success" /> : <TriangleAlert aria-hidden />}
            <AlertDescription className={ok ? 'text-foreground' : undefined}>{message}</AlertDescription>
          </Alert>
        )}
      </div>
      {undo && (state === 'done' || state === 'restoring') && (
        <Button type="button" variant="outline" className="mt-4 w-full" onClick={restore}
          disabled={state === 'restoring'} data-testid="unsubscribe-undo">
          {state === 'restoring' && <Loader2Icon aria-hidden className="animate-spin motion-reduce:animate-none" />}
          {t('unsubscribe.undo')}
        </Button>
      )}
      {children}
    </AuthFrame>
  )
}
