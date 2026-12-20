import { Skeleton } from '@jabiz/ui'
import { useQuery } from '@tanstack/react-query'
import { useState, useSyncExternalStore } from 'react'
import { useTranslation } from 'react-i18next'
import { ANALYTICS_QUERY, readOverview } from '../analytics/api'
import { readVersion } from '../content/api'
import { SPONSOR } from '../messages'
import { readMySponsorPage } from '../page/api'
import { SPONSOR_PAGE_QUERY } from '../page/SponsorPageEditor'
import { SPONSOR_QUERY } from '../profile/api'
import { hasIssue, withIssue } from '../qb/issue'
import { readMySponsor } from '../qb/api'
import { FileImage } from '../qb/FileImage'
import { CoverBlank } from '../qb/view/CoverBlank'
import { formatKudos } from '../qb/kudos'
import { pickText } from '../qb/legal'
import { QBVIEW } from '../qb/view/messages'
import { prizeOf } from '../qb/view/prize'
import { openTime, openTimeText } from '../qb/view/openTime'
import type { Publication } from './api'
import { useEditorLanguage } from '../editor/EditorLanguage'
import { useGain } from './viewSummaries'

const positive = (value: unknown) => Number(value ?? 0) > 0

/** The `lg` breakpoint, where `DetailPage` sets its aside beside the content. */
const WIDE = 1024

function subscribe(onChange: () => void) {
  if (typeof window.matchMedia !== 'function') return () => {}
  const query = window.matchMedia(`(min-width: ${WIDE}px)`)
  query.addEventListener?.('change', onChange)
  return () => query.removeEventListener?.('change', onChange)
}

/**
 * Whether the panel goes in the aside (beside the sections, wide screens) or after the sections (narrow ones, where the
 * aside comes first): one panel in the document, not one hidden by CSS.
 */
export function useAsideBeside(): boolean {
  return useSyncExternalStore(subscribe, () => window.innerWidth >= WIDE, () => true)
}

/**
 * Q119s (board S12's right column 「学者看到的开始答题页（中文）」): the head of the start page a Taker opens (App ②),
 * drawn small from the same data — the cover, the Sponsor and their page's headline, the name, the time left and how
 * many answered, 「合格后你会得到」 with the prize and the skills a pass lights, and the start. A picture, not the page:
 * nothing in it is a control.
 */
export function StartPagePanel({ publication: p, className, draft = false }: {
  publication: Publication
  className?: string
  /**
   * S-5 (board S11): a draft's page as it will open — 「时间还没设」 and 「奖励还没设」 in the warning colour until they are,
   * the skill a pass lights as 「点亮「茶山」的「遮阴树与生物多样性」」, no count of answers yet.
   */
  draft?: boolean
}) {
  const { t, i18n } = useTranslation(SPONSOR)
  const { t: tv } = useTranslation(QBVIEW)
  const lang = i18n.language
  const sponsor = useQuery({ queryKey: SPONSOR_QUERY, queryFn: readMySponsor })
  const page = useQuery({ queryKey: SPONSOR_PAGE_QUERY, queryFn: readMySponsorPage })
  const version = useQuery({ queryKey: ['qb', 'quiz-version', p.versionId], queryFn: () => readVersion(p.versionId!),
    enabled: !!p.versionId, staleTime: Infinity })
  // The same read as 实况's figures (one request): how many passed (the live counter every page reads).
  const overview = useQuery({ queryKey: [...ANALYTICS_QUERY, 'overview', p.publicationId],
    queryFn: () => readOverview(p.publicationId), enabled: !draft })
  const gain = useGain(p)
  // The time is read once when the page opens (a render must not read the clock).
  const [openedAt] = useState(() => Date.now())

  // S-4 (S12): the language chosen in the page's head, else the version's.
  const chosen = useEditorLanguage()?.current ?? null
  // P28 (S11): until the version is read the page's language is a fallback (the interface's), not the quiz's: the
  // caption shows a placeholder, never 「（中文）」 for a quiz written in English. Once read, a choice the version does
  // not have is not used.
  const languageKnown = !p.versionId || version.data !== undefined
  const offered: string[] = version.data ? (version.data.languages?.length ? version.data.languages : [version.data.language]) : []
  const language = !languageKnown ? null
    : version.data ? (chosen && offered.includes(chosen) ? chosen : version.data.language)
      : chosen ?? p.languages[0] ?? null
  const name = (language && p.translations[language as keyof typeof p.translations]?.name?.trim()) || p.name
  const languageName = language ? t(`publishing.missing.languages.${language}`, { defaultValue: language }) : ''
  const cover = p.cover ?? version.data?.content.cover ?? null
  // As Takers see it: the company once approved, the page's headline once the page is published.
  const company = sponsor.data?.reviewStatus === 'APPROVED' ? sponsor.data.company : null
  const headline = page.data?.status === 'PUBLISHED' ? page.data.headline.trim() : ''
  // P25 (board S12): the series in place of the headline (「云岭茶舍 · 一叶一山」), its issue after the name.
  const author = [company, (hasIssue(p) ? p.series.trim() : '') || headline].filter(Boolean).join(' · ')
  // Board ⑦e: the taker's start page's sentence (长期开放 / 还剩 N 天 M 小时 / 截止 M月D日), from the same formatter.
  const open = openTime(p.endAt, openedAt)
  const left = open ? { soon: open.form === 'left' && open.soon, said: openTimeText(open, i18n.language) } : null
  const passed = draft ? 0 : overview.data?.passed

  // 「古树普洱试饮装 1 份 · 值 100 学分」: the prize named one at a time (as S12's 奖励 line), the Kudos alone, or cash.
  const prize = prizeOf(p)
  const what = p.rewardMethod === 'PLATFORM' ? null
    : prize ? t('publishing.sectionLine.prizeOne', { prize })
      : p.rewardMethod === 'SPONSOR_CASH' ? tv('feed.cashReward') : t('publishing.sectionLine.prizeOne', { prize: t('publishing.sectionLine.prize') })
  const reward = !positive(p.maxReward) ? null
    : what ? tv('start.outcome.prize', { prize: what, amount: formatKudos(p.maxReward) }) : formatKudos(p.maxReward)
  // 「点亮 3 个技能点 · 成就「古树茶寻访者」」: the skills a pass lights at once (S12's 合格后得到) and their achievements.
  // In the interface language, else as the map's owner wrote it (gain.original).
  const gains = gain && draft ? t('publishing.startPanel.lights', { tree: pickText(gain.tree, lang, gain.original).text,
    node: gain.nodes[0] ? pickText(gain.nodes[0], lang, gain.original).text : '' })
    : gain ? [
    ...(gain.nodes.length > 0 ? [tv('start.outcome.skills', { count: gain.nodes.length })] : []),
    ...gain.achievements.map((name) => tv('start.outcome.achievement', { name: pickText(name, lang, gain.original).text })),
  ].join(' · ') : ''

  return (
    <figure className={['flex flex-col items-center gap-3', className].filter(Boolean).join(' ')}
      data-testid="start-page-panel">
      {/* The whole width and a line of its text, grey or not (2026-12-20: the grey bar was 4 px shorter and narrower,
          and the phone under it moved when the language came). */}
      <figcaption className="text-muted-foreground w-full text-center text-sm" data-testid="start-page-panel-label">
        {languageKnown ? t('publishing.startPanel.label', { language: languageName })
          : <span className="flex h-[1lh] items-center justify-center">
            <Skeleton role="status" aria-label={t('publishing.sectionLine.reading')} className="h-3.5 w-48"
              data-testid="start-page-panel-label-loading" />
          </span>}
      </figcaption>
      <div className="bg-qb-device-frame w-full max-w-[280px] rounded-[1.875rem] p-2">
        <div className="bg-card text-card-foreground flex flex-col overflow-hidden rounded-[1.375rem]" lang={language ?? undefined}>
          <div className="bg-muted relative h-[150px]">
            {cover ? <FileImage fileId={cover} variant="w640" alt="" className="size-full object-cover" />
              : !version.isPending && <CoverBlank className="size-full" />}
          </div>
          <div className="flex flex-col gap-2 p-3.5">
            {sponsor.isPending || page.isPending ? <Skeleton className="h-4 w-40" />
              : author && <p className="text-muted-foreground text-xs" data-testid="start-page-panel-author">{author}</p>}
            <p className="text-[17px] leading-[1.35] font-extrabold" data-testid="start-page-panel-name">{withIssue(name, p, tv)}</p>
            {draft && !p.endAt ? (
              <p className="text-warning text-xs" data-testid="start-page-panel-time">{t('publishing.startPanel.noTime')}</p>
            ) : passed === undefined && !overview.isError ? (
              // While the count is read: the line as it reads with nobody passed yet, the count grey over it, so it
              // wraps as it will with any font (2026-12-20: in CI's fonts it came on two lines and all under it moved).
              <p className="relative text-xs font-bold" aria-hidden data-testid="start-page-panel-time-loading">
                <span className="invisible">
                  {[...(left ? [t(`publishing.startPanel.left.${left.unit}`, { count: left.count })] : []),
                    tv('passed', { count: 0 })].join(' · ')}
                </span>
                <span className="absolute inset-0 flex h-4 items-center"><Skeleton className="h-3 w-32 max-w-full" /></span>
              </p>
            ) : (
              // The time left in the warning colour under a day, as ② says it. P28 (⑦d): when the count could not be
              // read, 「— 人合格」 rather than a grey bar for good.
              <p className={left?.soon ? 'text-warning text-xs font-bold' : 'text-xs font-bold'}
                data-testid="start-page-panel-time">
                {[...(left ? [tv(left.said.key, left.said.values)] : []),
                  passed === undefined ? t('publishing.startPanel.answeredUnknown')
                    : tv('passed', { count: passed })].join(' · ')}
              </p>
            )}
            {(reward || gain !== null || draft) && (
              <div className="bg-muted flex flex-col gap-1 rounded-[10px] p-2.5 text-xs" data-testid="start-page-panel-outcome">
                <p className="font-bold">{tv('start.outcome.title')}</p>
                {reward ? <p data-testid="start-page-panel-prize">{reward}</p>
                  : draft && <p className="text-warning" data-testid="start-page-panel-prize">{t('publishing.startPanel.noReward')}</p>}
                {gain === undefined ? <Skeleton className="h-4 w-36" />
                  : gains && <p data-testid="start-page-panel-gains">{gains}</p>}
              </div>
            )}
            {/* Drawn, not a button: the start is the App's. */}
            <span className="bg-foreground text-background flex h-10 items-center justify-center rounded-full text-sm font-bold">
              {t('publishing.startPanel.start')}
            </span>
          </div>
        </div>
      </div>
      <p className="text-muted-foreground max-w-[280px] text-center text-[13px] leading-relaxed" data-testid="start-page-panel-note">
        {t(draft ? 'publishing.startPanel.noteDraft' : 'publishing.startPanel.note')}
      </p>
    </figure>
  )
}
