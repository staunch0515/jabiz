import { Badge, PageHeader, PageTabs, Skeleton } from '@jabiz/ui'
import { useQuery } from '@tanstack/react-query'
import { Check } from 'lucide-react'
import type { ReactNode } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { SPONSOR } from '../messages'
import { useMySponsor } from '../profile/api'
import { useLocation } from '../qb/router'
import { companyRow, placeOf, tabRoot } from '../shell/areas'
import { useShellState } from '../shell/context'
import { spaLink } from '../shell/links'
import { WRAPPING_TABS } from '../shell/tabRow'
import { readVerification, VERIFICATION_QUERY } from '../verification/api'
import './messages'
import { InfoTip } from '../infotip/InfoTip'
import '../page/s33Messages'
import '../benefits/s20Messages'

/**
 * The head of the Sponsor's own pages (Q119g, boards S30–S37): the Sponsor's name as the title with "✓ Verified
 * company · domain" beside it while verified, one line about the pages, and the row of the tabs (公开主页 · 发起方
 * 资料 · 店员 · 合作权益 · 邮件服务器; the benefits only with a benefit role; Q125c took 挑战与成就 away). Each tab's own
 * line is in its content. A page under a tab (the statistics, the verification) keeps its tab current.
 */
export function CompanyHeader() {
  const { t } = useTranslation(SPONSOR)
  const { path } = useLocation()
  const state = useShellState()
  const sponsor = useMySponsor()
  const verification = useQuery({ queryKey: VERIFICATION_QUERY, queryFn: readVerification, staleTime: 60_000 })
  const name = sponsor.data?.company?.trim() || null
  const current = placeOf(path)?.tab.key ?? ''
  const tabs = companyRow(state, current)
  const verified = verification.data?.verified && verification.data.domain ? verification.data.domain : null
  const title = sponsor.isPending
    ? <Skeleton className="h-9 w-48" data-testid="company-name-loading" />
    : (
      <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="inline-flex items-center">
          <span data-testid="company-name">{name ?? t('company.head.fallback')}</span>
          {/* S0i: the row's introduction behind an ⓘ after the name; 「已实名认证」 follows. */}
          <InfoTip label={name ?? t('company.head.fallback')} testId="company-description">
            {t('company.head.description', { name: name ?? t('company.head.fallback') })}
            {/* Decision 1 (12-16): on the public page, its introduction too (the line under the tabs before). */}
            {current === 'page' && (
              <span className="mt-2 block" data-testid="company-description-tab">
                <strong>{t('shell.tabs.company.page')}</strong>{t('company.head.tabColon')}
                {name ? t('s33.lead', { name }) : t('s33.leadNoName')}{t('s33.rule')}
              </span>
            )}
            {/* Decision 1: the benefits' white box at the top, likewise (its roles stay in the box). */}
            {current === 'benefits' && (
              <span className="mt-2 block" data-testid="company-description-tab">
                <strong>{t('shell.tabs.company.benefits')}</strong>{t('company.head.tabColon')}
                <Trans t={t} i18nKey="s20.intro" components={[<span key="b" />]} />
              </span>
            )}
          </InfoTip>
        </span>
        {verified && (
          <Badge variant="secondary" className="font-sans text-xs font-bold" data-testid="company-verified">
            <Check aria-hidden className="size-3" />
            {t('company.head.verified', { domain: verified })}
          </Badge>
        )}
      </span>
    )
  return (
    <PageHeader title={title}
      tabs={(
        <PageTabs label={t('company.head.tabs')} current={current} className={WRAPPING_TABS}
          tabs={tabs.map((tab) => ({ key: tab.key, label: t(`shell.tabs.company.${tab.key}`),
            path: tabRoot(tab, state) }))}
          renderLink={(tab, linkProps) => spaLink(tab.path, { ...linkProps })} />
      )} />
  )
}

/** A page of the row: the shared head, then the tab's own content. */
export function CompanyLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-col gap-5" data-testid="company">
      <CompanyHeader />
      <div className="flex min-w-0 flex-col gap-5" data-testid="company-content">{children}</div>
    </div>
  )
}
