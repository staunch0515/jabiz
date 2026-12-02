import { Button, PageState } from '@jabiz/ui'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { DashboardCharts } from '../analytics/DashboardCharts'
import { SPONSOR } from '../messages'
import { QB } from '../qb/messages'
import { navigate } from '../qb/router'
import { LivePublications, MoneyCard, WeekCard } from '../home/HomeSections'
import { TodoList } from '../home/TodoList'
import { useTodoItems } from '../home/useTodo'
import { useMySponsor } from '../profile/api'
import { profilePath } from '../profile/paths'
import { shortDate } from '../rows/RowList'
import '../rows/messages'

/**
 * The Sponsor app's home (F-F3; Q119a, docs/quizbuks/plans/Q119-sponsor-pages.md S7): the day and the greeting, then
 * what needs the Sponsor first; once approved, the running publications, the last seven days and the money, and under
 * them the other figures (M-10, M-11). Until approved, where the application stands and the way to it.
 */
export function DashboardPage() {
  const { t, i18n } = useTranslation(SPONSOR)
  const { t: tQb } = useTranslation(QB)
  const [now] = useState(() => new Date())
  const sponsor = useMySponsor()
  const status = sponsor.data?.reviewStatus ?? 'NONE'
  const approved = status === 'APPROVED'
  const message = approved ? t('dashboard.approved')
    : status === 'PENDING' ? t('dashboard.pending')
      : status === 'REJECTED' ? t('dashboard.rejected')
        : t('dashboard.none')
  const name = sponsor.data?.company || sponsor.data?.contactName
  const todo = useTodoItems()
  return (
    <section className="flex flex-col gap-8" aria-labelledby="dashboard-title" data-testid="dashboard">
      <div className="flex flex-col gap-1.5" data-testid="dashboard-hero">
        <span className="text-muted-foreground text-sm" data-testid="dashboard-date">
          {shortDate(now, i18n.language)} · {now.toLocaleDateString(i18n.language, { weekday: 'long' })}
        </span>
        <h1 id="dashboard-title" className="text-2xl font-semibold tracking-tight outline-none sm:text-3xl"
          data-slot="page-title" tabIndex={-1}>
          {name ? t('dashboard.greeting', { name }) : t('dashboard.title')}
        </h1>
        {sponsor.isSuccess && (
          <p className="text-muted-foreground text-sm" data-testid="dashboard-status" data-status={status}>{message}</p>
        )}
        {sponsor.isSuccess && !approved && (
          <Button size="sm" className="mt-1 self-start" onClick={() => navigate(profilePath('basics'))}>
            {t('dashboard.toOnboarding')}
          </Button>
        )}
      </div>
      {sponsor.isPending && <PageState kind="loading" />}
      {sponsor.isError && <PageState kind="error" description={tQb('failed')} />}
      {/* F-F3b: what needs the Sponsor, also before the approval (the application, the profile). */}
      {sponsor.isSuccess && <TodoList items={todo.items} ready={todo.ready} />}
      {sponsor.isSuccess && approved && <>
        <LivePublications now={now} />
        <div className="flex flex-wrap gap-5">
          <WeekCard />
          <MoneyCard />
        </div>
        <section aria-labelledby="home-more-title" className="flex flex-col gap-3">
          <h2 id="home-more-title" className="text-lg font-semibold">{t('rows.home.more')}</h2>
          <DashboardCharts />
        </section>
      </>}
    </section>
  )
}
