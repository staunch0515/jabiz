import { Button, PageState, cn } from '@jabiz/ui'
import { useQuery } from '@tanstack/react-query'
import { Gift } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { EmptyState } from '../frame/EmptyState'
import { passShowPath } from '../frame/areas'
import { useClaimHead } from '../frame/Header'
import { Bone, Loading } from '../frame/Placeholder'
import { DUE_PASSES_QUERY, readDuePasses, type Prize } from '../frame/prizes'
import '../frame/messages'
import { APP } from '../messages'
import { formatKudos } from '../qb/kudos'
import { serverNow } from '../qb/legal'
import { QB } from '../qb/messages'
import { problemText } from '../qb/problems'
import { Link } from '../qb/router'
import { ScanTabs } from '../scan/ScanTabs'
import { leftOf } from './left'
import './messages'

/** ㊵: one prize whose pass can be shown, its gold block, what it is and is worth, where and how long, and "出示". */
function PassRow({ prize, now }: { prize: Prize; now: number }) {
  const { t } = useTranslation(APP)
  const left = leftOf(prize.expiresAt, now)
  return (
    <li className="border-border flex items-center gap-3 border-b px-4 py-3.5" data-testid="my-pass">
      <span aria-hidden className="bg-qb-reward/15 text-qb-reward-foreground flex size-12 shrink-0 items-center
        justify-center rounded-[12px]" data-testid="my-pass-icon">
        <Gift className="size-6" strokeWidth={1.8} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-[16px] leading-snug font-bold" data-testid="my-pass-prize">
          {prize.prizeName ?? prize.description ?? prize.publicationName}
          {/* "值 N 学分" stays on one line (the board's), whatever the prize's name wraps to. */}
          {' · '}<span className="whitespace-nowrap" data-testid="my-pass-worth">
            {t('pass.mine.worth', { amount: formatKudos(prize.amount) })}
          </span>
        </span>
        {prize.sponsorCompany && (
          <span className="text-muted-foreground truncate text-[13px]" data-testid="my-pass-sponsor">{prize.sponsorCompany}</span>
        )}
        {left && (
          <span className={cn('text-muted-foreground text-[13px] font-semibold', left.soon && 'text-warning')}
            data-testid="my-pass-left" data-soon={left.soon || undefined}>
            {t(`pass.remaining.${left.unit}`, { count: left.count })}
          </span>
        )}
      </span>
      <Button asChild size="sm" className="bg-foreground text-background hover:bg-foreground/90 h-9 shrink-0 rounded-full px-4
        font-bold">
        <Link to={passShowPath(prize.prizeId)} data-testid="pass-show">{t('pass.mine.show')}</Link>
      </Button>
    </li>
  )
}

/**
 * "出示领奖码" (F-F4 section 2.3; Q121e board ㊵), the second tab of scanning: the prizes to collect at a Sponsor's
 * place, each opening its pass (㊶). It needs no camera, so it works when the camera is refused or missing.
 */
export function MyPassesPage() {
  const { t } = useTranslation(APP)
  const { t: tQb } = useTranslation(QB)
  // ㊵ starts with its two tabs: no head bar and no way back above them (back by the gesture).
  useClaimHead()
  const passes = useQuery({ queryKey: DUE_PASSES_QUERY, queryFn: readDuePasses, staleTime: 0 })
  const now = serverNow()
  return (
    <section className="flex flex-col gap-4" aria-labelledby="my-passes-title" data-testid="my-passes">
      {/* The page's name for assistive technology, where focus goes on a change of page; the tabs show it. */}
      <h1 id="my-passes-title" data-slot="page-title" tabIndex={-1} className="sr-only">{t('frame.tabs.pass')}</h1>
      <ScanTabs current="pass" variant="underline" />
      <p className="text-muted-foreground text-[14px]" data-testid="my-passes-intro">{t('pass.mine.intro')}</p>
      {passes.isPending ? (
        <Loading>
          {[0, 1].map((n) => (
            <div key={n} className="flex items-center gap-3 py-3.5">
              <Bone.Media className="aspect-auto size-12 rounded-xl" />
              <div className="flex flex-1 flex-col gap-2"><Bone.Bar width={80} /><Bone.Bar width={45} /></div>
            </div>
          ))}
        </Loading>
      ) : passes.isError ? (
        <PageState kind="error" description={problemText(passes.error)}
          action={<Button variant="outline" onClick={() => void passes.refetch()}>{tQb('retry')}</Button>} />
      ) : passes.data.length === 0 ? (
        // The board's two sentences only, no button (the requester 2026-12-04).
        <EmptyState title={t('pass.mine.emptyTitle')} description={t('pass.mine.empty')} data-testid="my-passes-empty" />
      ) : (
        <ul className="border-border -mx-4 flex flex-col border-t" data-testid="my-passes-list">
          {passes.data.map((prize) => <PassRow key={prize.prizeId} prize={prize} now={now} />)}
        </ul>
      )}
    </section>
  )
}
