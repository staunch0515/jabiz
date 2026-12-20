import { useQuery } from '@tanstack/react-query'
import { Skeleton } from '@jabiz/ui'
import { Sparkles } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Metric } from '../analytics/Metric'
import { zoneTime } from '../analytics/api'
import { SPONSOR } from '../messages'
import { readAiUsage } from './api'
import { AI_USAGE_QUERY } from './AiQuestionsPanel'
import './messages'

/**
 * The dashboard's AI usage (M-10, Q8a): this month's tokens (in and out), requests, and what is left of the month's
 * allowance and until when (the deployment's month, its time shown in that zone). Only what `qb.sponsor.ai-usage`
 * gives: the page adds nothing up beyond in + out.
 */
export function AiUsageMetric({ zone }: { zone: string | null }) {
  const { t, i18n } = useTranslation(SPONSOR)
  const locale = i18n.language
  const usage = useQuery({ queryKey: AI_USAGE_QUERY, queryFn: () => readAiUsage() })
  // The card in grey while its figures (or the zone they are told in) are read: its two lines and the hint at their
  // sizes (2026-12-20: the card appeared under the credit and the lists under it moved down 221 px).
  if (usage.isPending || (usage.isSuccess && zone === null)) {
    return (
      <Metric testId="metric-ai" label={t('ai.usage.label')} icon={Sparkles}
        value={<span className="flex flex-col gap-1" aria-hidden>
          <span className="flex h-[1lh] items-center"><Skeleton className="h-6 w-40" /></span>
          <span className="flex h-5 items-center text-sm"><Skeleton className="h-3.5 w-56 max-w-full" /></span>
        </span>}
        hint={<span className="flex h-4 items-center"><Skeleton className="h-3 w-48 max-w-full" /></span>} />
    )
  }
  if (!usage.isSuccess) return null
  const u = usage.data
  const n = (value: number) => value.toLocaleString(locale)
  const hint = !u.enabled ? t('ai.usage.off')
    : u.remainingTokens != null && u.monthEnds
      ? t('ai.usage.remaining', { tokens: n(u.remainingTokens), time: zoneTime(u.monthEnds, zone!, locale) })
      : undefined
  return (
    <Metric testId="metric-ai" label={t('ai.usage.label')} icon={Sparkles}
      value={<span className="flex flex-col gap-1">
        <span>{t('ai.usage.tokens', { tokens: n(u.inputTokens + u.outputTokens) })}</span>
        <span className="text-muted-foreground text-sm font-normal" data-testid="metric-ai-detail">
          {t('ai.usage.detail', { input: n(u.inputTokens), output: n(u.outputTokens), jobs: n(u.jobs) })}
        </span>
      </span>}
      hint={hint} />
  )
}
