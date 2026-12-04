import { joinEntry } from '@jabiz/client'
import { Alert, AlertDescription, Button, Spinner } from '@jabiz/ui'
import { useMutation } from '@tanstack/react-query'
import { useEffect, useRef } from 'react'
import { ExternalLink, Store } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { APP } from '../messages'
import { problemText } from '../qb/problems'
import { useMySponsor } from './api'

/** The anchor of "Become a Sponsor" in the settings, where the drawer's row leads (Q122a). */
export const BECOME_SPONSOR_ANCHOR = 'become-sponsor'

/** The sponsor console's onboarding, where a new sponsor's application is written and reviewed. */
export const SPONSOR_ONBOARDING = '/sponsor/onboarding'

/**
 * "Become a sponsor" on the account page: only for a Taker who is no Sponsor yet. Applying is open once they lit the
 * knowledge map's node headquarters named for it (F-S2c2b, D7); the platform's signed-in join checks it (the sign-up
 * guard) and says why when it is not open. With it, the Sponsor sign-in is added to the account, and the application
 * is written in the Sponsor app and reviewed as always.
 */
export function BecomeSponsor() {
  const { t } = useTranslation(APP)
  const sponsor = useMySponsor()
  const join = useMutation({ mutationFn: () => joinEntry('sponsor') })
  const section = useRef<HTMLElement>(null)
  const shown = sponsor.isSuccess && !sponsor.data
  // Q122a: the drawer's "Become a Sponsor" leads here (`#become-sponsor`) until its own pages (㊸) are made.
  useEffect(() => {
    if (shown && window.location.hash === `#${BECOME_SPONSOR_ANCHOR}`) section.current?.scrollIntoView?.({ block: 'start' })
  }, [shown])
  if (!shown) return null
  return (
    // Q113 P1 (2026-11-28): a part of the settings under a divider, as x.com's, not a box.
    <section ref={section} id={BECOME_SPONSOR_ANCHOR} className="border-border -mx-4 flex scroll-mt-16 flex-col gap-3 border-t px-4 pt-4"
      aria-labelledby="become-sponsor-title" data-testid="become-sponsor">
      <h2 id="become-sponsor-title" className="flex items-center gap-2 text-[20px] leading-6 font-extrabold">
        <Store aria-hidden className="text-primary size-5" />
        {t('becomeSponsor.title')}
      </h2>
      <p className="text-muted-foreground text-[15px] leading-5">{t('becomeSponsor.intro')}</p>
      {join.isSuccess ? (
        <div className="flex flex-col gap-2" data-testid="become-sponsor-joined">
          <p className="text-[15px] leading-5">{t('becomeSponsor.joined')}</p>
          <Button asChild className="self-start">
            <a href={SPONSOR_ONBOARDING} data-testid="become-sponsor-onboarding">
              <ExternalLink aria-hidden />
              {t('becomeSponsor.onboarding')}
            </a>
          </Button>
        </div>
      ) : (
        <div className="flex flex-col gap-2" data-testid="become-sponsor-needed">
          <p className="text-[15px] leading-5">{t('becomeSponsor.needed')}</p>
          {join.isError && (
            <Alert variant="destructive" data-testid="become-sponsor-refused">
              <AlertDescription>{problemText(join.error)}</AlertDescription>
            </Alert>
          )}
          <Button variant="outline" className="self-start" disabled={join.isPending} onClick={() => join.mutate()}
            data-testid="become-sponsor-apply">
            {join.isPending ? <Spinner /> : <Store aria-hidden />}
            {t('becomeSponsor.apply')}
          </Button>
        </div>
      )}
    </section>
  )
}
