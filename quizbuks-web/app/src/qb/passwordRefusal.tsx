import { isProblem, useAuth } from '@jabiz/client'
import { AUTH_NAMESPACE } from '@jabiz/ui'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { QB } from './messages'

/**
 * Whether the last password sign-in on this page was refused, and the `auth` to give `SignInForm` so that it is known
 * (staging 2026-12-16: a Sponsor who signed up by a mailed link and never set a password only read "wrong address or
 * password"). Only the server's one refusal for every cause counts (LOGIN_FAILED: a wrong password, no account, no
 * password alike), so the page says the same to everybody and learns nothing about the account; the server answers as
 * before. Cleared by the next attempt.
 */
export function usePasswordRefusal() {
  const session = useAuth()
  const [refused, setRefused] = useState(false)
  const auth = useMemo(() => ({
    ...session,
    signIn: async (...args: Parameters<typeof session.signIn>) => {
      setRefused(false)
      try {
        return await session.signIn(...args)
      } catch (e) {
        if (isProblem(e, 'LOGIN_FAILED')) setRefused(true)
        throw e
      }
    },
  }), [session])
  return { refused, auth }
}

/**
 * The sentence under a refused password: signed up by a mailed link and never set a password, sign in by the link or
 * set one. `forgotKey` is the platform's text of the page's "forgot your password" (`continue.forgotPassword` on the
 * password step of "continue", else `login.forgotPassword`), quoted as the button says it.
 */
export function NoPasswordHint({ forgotKey }: { forgotKey: 'continue.forgotPassword' | 'login.forgotPassword' }) {
  const { t } = useTranslation(QB)
  const { t: tAuth } = useTranslation(AUTH_NAMESPACE)
  const forgot = tAuth(forgotKey).replace(/[?？]$/, '')
  const ref = useRef<HTMLSpanElement>(null)
  // Shown under 「登录」 after a refusal (no jumping, 需求方 2026-12-19): on a phone that is at the screen's foot, so the
  // refusal and this sentence are brought into view — the least scrolling that shows them (a scroll, not a jump).
  useEffect(() => {
    const block = ref.current?.closest('[data-testid="sign-in-above"]') ?? ref.current
    block?.scrollIntoView?.({ block: 'nearest' })
  }, [])
  return <span ref={ref} data-qb="no-password-hint" data-testid="signin-no-password-hint">{t('noPasswordHint', { forgot })}</span>
}
