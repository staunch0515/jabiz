import { Skeleton } from '@jabiz/ui'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { QB } from '../qb/messages'

/** Nothing is drawn for this long: most gates answer before a placeholder could flash. */
export const GATE_PLACEHOLDER_DELAY_MS = 300

/**
 * While the app waits to know who is signed in, or whether the Sponsor is approved: grey placeholders in the shape of a
 * page (the 52 px header, then a title and rows as board D1c draws them), never a spinner in the middle. Nothing for the
 * first 0.3 s.
 */
export function GatePlaceholder() {
  const { t } = useTranslation(QB)
  const [shown, setShown] = useState(false)
  useEffect(() => {
    const timer = window.setTimeout(() => setShown(true), GATE_PLACEHOLDER_DELAY_MS)
    return () => window.clearTimeout(timer)
  }, [])
  return (
    <div role="status" aria-busy="true" aria-label={t('loading')} data-testid="gate-placeholder"
      data-shown={shown ? 'true' : 'false'} className="min-h-dvh">
      {shown && (
        <>
          <div className="flex h-[52px] items-center gap-6 border-b px-4 md:px-[68px]" data-testid="gate-placeholder-header">
            <Skeleton className="h-[19px] w-32" />
            <Skeleton className="hidden h-3.5 w-72 md:block" />
            <Skeleton className="ml-auto size-9 rounded-full" />
          </div>
          <div className="mx-auto flex w-full max-w-[760px] flex-col gap-4 px-4 py-11">
            <Skeleton className="h-6 w-48" />
            <Skeleton className="h-3.5 w-64" />
            <div className="bg-card mt-4 flex flex-col divide-y rounded-xl border" data-testid="gate-placeholder-rows">
              {(['62%', '48%', '55%'] as const).map((width, i) => (
                <div key={i} className="flex flex-col gap-2 px-[18px] py-4">
                  <Skeleton className="h-[15px]" style={{ width }} />
                  <Skeleton className="h-3 w-[34%]" />
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  )
}
