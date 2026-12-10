import { useTranslation } from 'react-i18next'
import { SPONSOR } from '../../messages'
import { AreaPageHeader } from '../../shell/AreaPageHeader'
import type { PrizesFilter } from '../../shell/paths'
import { CounterAside } from './CounterAside'
import { PrizeQueue } from './PrizeQueue'
import { DoneAll, DoneToday } from './PrizesDone'
import { PRIZES_IDS } from './ids'
import './messages'

/**
 * The prize claims (Q119e, board S15–17 of the Sponsor pages' prototype; plan §2.1): on the left what waits for the
 * Sponsor, by filter, and what was done today; on the right the counter's code, the staff and the prizes left. Two
 * columns on a wide screen, one on a phone (the right column under the list). It replaces the redeem, cash and
 * digital pages of Q22, Q32 and Q33.
 */
export function PrizesPage({ filter, handledBy }: {
  filter: PrizesFilter
  /** From the address (`?handledBy=`, Q119g S34 看交付记录): today's done only those this person handed over. */
  handledBy?: string
}) {
  const { t } = useTranslation(SPONSOR)
  return (
    <section className="flex flex-col gap-[18px]" data-testid={PRIZES_IDS.page} data-filter={filter}>
      <AreaPageHeader title={t('shell.areas.scholars')} description={t('prizes.intro')} />
      <div className="flex flex-wrap items-start gap-5">
        <section aria-label={t('prizes.queueLabel')} className="flex min-w-0 flex-[999_1_640px] flex-col gap-3">
          <PrizeQueue filter={filter} />
          <DoneToday handledBy={handledBy} />
        </section>
        <CounterAside filter={filter} />
      </div>
    </section>
  )
}

/** Every prize done, one row each ("看全部已完成的"), searched by taker or publication. */
export function PrizesDonePage({ handledBy }: { handledBy?: string }) {
  const { t } = useTranslation(SPONSOR)
  return (
    <section className="flex flex-col gap-[18px]" data-testid={PRIZES_IDS.donePage}>
      <AreaPageHeader title={t('prizes.all.title')} description={t('prizes.all.intro')} />
      <DoneAll handledBy={handledBy} />
    </section>
  )
}
