import { Alert, AlertDescription, AlertTitle, Button } from '@jabiz/ui'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { SPONSOR } from '../messages'
import { problemText, violationText } from '../qb/problems'
import { ApiError } from '@jabiz/client'
import { Link } from '../qb/router'
import { confirmVerification, VERIFICATION_PATH, VERIFICATION_QUERY } from './api'
import './messages'
import { Bar, Loading } from '../shell/Placeholder'

/**
 * Where the link mailed to the company's address lands (F-M3): signed in, it confirms the address once
 * (`QB_SPONSOR_VERIFICATION_CONFIRM`) and the verification goes to the operator's review. The token is used once; a
 * second visit, an expired or replaced link, or another account's says so.
 */
export function VerificationConfirmPage({ search }: { search: string }) {
  const { t } = useTranslation(SPONSOR)
  const queryClient = useQueryClient()
  const token = new URLSearchParams(search).get('token')
  const confirm = useMutation({
    mutationFn: (value: string) => confirmVerification(value),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: VERIFICATION_QUERY }),
  })
  // Once per page: a token is used once (a render twice must not use it twice).
  const asked = useRef(false)
  useEffect(() => {
    if (token && !asked.current) {
      asked.current = true
      confirm.mutate(token)
    }
  }, [token, confirm])

  const back = (
    <Button asChild variant="outline" className="self-start rounded-full">
      <Link to={VERIFICATION_PATH} data-testid="verification-confirm-back">{t('verification.back')}</Link>
    </Button>
  )
  return (
    <div className="flex max-w-xl flex-col gap-4" data-testid="verification-confirm">
      <h2 className="text-xl font-semibold">{t('verification.confirmTitle')}</h2>
      {!token ? (
        <p className="text-sm">{t('verification.noToken')}</p>
      ) : confirm.isPending || confirm.isIdle ? (
        <Loading note={t('verification.confirming')} data-testid="verification-confirm-placeholder">
          <Bar width="70%" />
          <Bar width="45%" />
        </Loading>
      ) : confirm.isError ? (
        <Alert variant="destructive" data-testid="verification-confirm-failed">
          <AlertTitle>{t('verification.confirmFailed')}</AlertTitle>
          {/* The server's own reason only (已用过… 请在企业认证页重新发送链接), not the platform's general line before it. */}
          <AlertDescription data-testid="verification-confirm-reason">
            {reasonOf(confirm.error)}
          </AlertDescription>
        </Alert>
      ) : (
        <p role="status" className="text-sm" data-testid="verification-confirmed">{t('verification.confirmed')}</p>
      )}
      {back}
    </div>
  )
}

/**
 * The refusal of a mailed link: the server's own reason (QB_VERIFICATION_LINK_INVALID: 已用过… 请在企业认证页重新发送链接),
 * without the platform's general TOKEN_INVALID line that comes with it; anything else as the server says it.
 */
function reasonOf(error: unknown): string {
  if (error instanceof ApiError) {
    const own = error.violations.filter((v) => v.ruleCode !== 'TOKEN_INVALID' && v.message)
    if (own.length > 0) return [...new Set(own.map(violationText))].join(' ')
  }
  return problemText(error)
}
