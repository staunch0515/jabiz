import { isProblem, type SignInStep } from '@jabiz/client'
import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '../components/ui/button'
import { Outcome, useMainButtonClass } from './frame'
import { AUTH_NAMESPACE } from './messages'

/**
 * How long the challenge of a second step lasts (decision D103): when it expires by this device's clock, and its
 * length in whole minutes for the message. A deadline that had already passed when the challenge arrived says the
 * clock is off rather than the step over: then only the server's answer (401 `CHALLENGE_EXPIRED`) ends the step.
 */
export interface ChallengeLimits {
  deadline: number | null
  minutes: number | null
}

export function challengeLimits(step: Extract<SignInStep, { challenge: string }>): ChallengeLimits {
  const deadline = step.expiresAt ? Date.parse(step.expiresAt) : Number.NaN
  if (Number.isNaN(deadline) || step.receivedAt === undefined || deadline <= step.receivedAt) {
    return { deadline: null, minutes: null }
  }
  const minutes = Math.round((deadline - step.receivedAt) / 60_000)
  return { deadline, minutes: minutes >= 1 && minutes <= 60 ? minutes : null }
}

/** Whether a failure of a second step is its challenge out of time (401 `CHALLENGE_EXPIRED`, decision D103). */
export function challengeExpired(error: unknown): boolean {
  return isProblem(error, 'CHALLENGE_EXPIRED', 401)
}

/**
 * Calls `onExpired` once the deadline passes by `now`: checked every second and when the page is shown again (a tab
 * in the background may have its timers slowed). Nothing without a deadline.
 */
export function useChallengeDeadline(deadline: number | null, now: () => number, onExpired: () => void): void {
  const expired = useRef(onExpired)
  useEffect(() => {
    expired.current = onExpired
  })
  useEffect(() => {
    if (deadline === null) return undefined
    const check = () => {
      if (now() >= deadline) expired.current()
    }
    check()
    const timer = window.setInterval(check, 1000)
    document.addEventListener('visibilitychange', check)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
    }
  }, [deadline, now])
}

/**
 * In place of a second step whose challenge expired: what happened, and one main button back to the password (the
 * user name kept). Neither the old QR code nor a refusal of the password stays on the page.
 */
export function ChallengeExpired({ minutes, onSignInAgain }: { minutes: number | null; onSignInAgain(): void }) {
  const { t } = useTranslation(AUTH_NAMESPACE)
  const mainButton = useMainButtonClass()
  return (
    <Outcome
      ok={false}
      testId="challenge-expired"
      next={
        <Button className={mainButton} data-testid="challenge-sign-in-again" onClick={onSignInAgain}>
          {t('login.signInAgain')}
        </Button>
      }
    >
      {minutes === null ? t('login.expired') : t('login.expiredMinutes', { count: minutes })}
    </Outcome>
  )
}
