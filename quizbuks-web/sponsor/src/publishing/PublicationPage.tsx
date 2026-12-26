import { formatDateTime } from '@jabiz/client'
import { Alert, AlertDescription, AlertTitle, Button, DescriptionList, PageContent, PageHeader, PageState, Skeleton } from '@jabiz/ui'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Ellipsis } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { SPONSOR } from '../messages'
import { withIssue } from '../qb/issue'
import { QB } from '../qb/messages'
import { Link, navigate, Redirect, useLocation } from '../qb/router'
import '../tree/messages'
import { conditionsQuery, feeQuoteQuery, formOf, prepaymentsQuery, readConditions, readEntryFeesCollected, readFeeQuote,
  readPublicationPrepayments, REGIONS,
  readPublication, type Publication, type PublicationDetail } from './api'
import { formatKudos } from '../qb/kudos'
import { NEW_PUBLICATION, publicationPath, publicationQuery, PUBLICATIONS_PATH, PUBLICATIONS_QUERY,
  type PageOfPublicationTab } from './paths'
import '../analytics/messages'
import '../transactions/messages'
import { DigitalPoolSection } from './DigitalPool'
import { InvitationsRow } from '../scholars/invitations/InvitationsRow'
import { PublicationActions, usePublicationLanguage } from './PublicationActions'
import { PublicationQrPanel } from './PublicationQrDialog'
import { LiveFigures, LiveUpdated } from './LiveFigures'
import { StartPagePanel } from './StartPagePanel'
import { SectionCard, SectionOutline, type EditorSection } from '../editor/EditorSections'
import { DRAFT_SECTIONS, PublicationWizard, SECTION_OF_STEP, StaleBanner, type DraftSection } from './PublicationWizard'
import { CreditNotesSection, DistributionSection, PrepaymentsSection } from './FundsPanel'
import { readReferrals, ReferralsSection } from './ReferralsSection'
import { seenInLanguages, useAudienceLanguages, useDraftSummaries } from './draftSummaries'
import { useGain, useViewSummaries } from './viewSummaries'
import { ruleKeyOf, useConditionLine } from './AudienceConditions'
import { useCustomItems } from '../criteria/api'
import type { Condition } from '../qb/audience'
import { pickText, type I18nText } from '../qb/legal'
import { useWhenLabel } from '../rows/PublicationRow'
import { whenOf } from '../rows/when'
import { ExposureSection } from '../exposure/ExposureCounts'
import { VideoUseSection } from '../videouses/VideoUseSection'
import '../sharedvideos/messages'
import { loadingOf, MainlandNotice, reachesMainland, StatusBadge, SummaryBlock, SummaryPlaceholder, useEndReasonLabel,
  useRegionLabel, useRegionsKnown, useVersionOf, type SummaryValues } from './shared'
import { EditorLanguageProvider, LanguageSwitch } from '../editor/EditorLanguage'
import type { ContentLanguage } from '../qb/api'
import { VersionNotice } from './VersionNotice'
import { EditorPlaceholder, HeadPlaceholder, Loading } from '../shell/Placeholder'
import { InfoTip } from '../infotip/InfoTip'
import { VideoPublicationEditor } from './video/VideoPublicationEditor'
import { VideoPublicationView, VideoSentBack } from './video/VideoPublicationView'
import type { PublicationKind } from './api'

/** The way back to the list, above a publication's title. */
function Breadcrumb() {
  const { t } = useTranslation(SPONSOR)
  return (
    <nav aria-label={t('publishing.wizard.breadcrumb')} className="text-sm">
      <Link to={PUBLICATIONS_PATH} className="text-muted-foreground underline-offset-4 hover:underline">
        {t('publishing.list.title')}
      </Link>
    </nav>
  )
}

/** Why a draft was sent back: the reviewer's reason, or that its end passed in review. */
function SentBack({ publication }: { publication: Publication }) {
  const { t } = useTranslation(SPONSOR)
  if (!publication.rejectReason && !publication.rejectCode) return null
  const text = publication.rejectReason
    ? t('publishing.detail.sentBackReason', { reason: publication.rejectReason })
    : publication.rejectCode === 'QB_PUBLICATION_EXPIRED_IN_REVIEW'
      ? t('publishing.detail.expiredInReview')
      : publication.rejectCode === 'QB_USER_BANNED'
        ? t('publishing.detail.sentBackBanned')
        // F-S12: its shared video was taken down while it was in review.
        : publication.rejectCode === 'QB_SHARED_VIDEO_TAKEN_DOWN'
          ? t('sharedVideos.field.takenDownInReview')
          : publication.rejectCode
  return (
    <Alert variant="warning" data-testid="publication-sent-back-reason">
      <AlertTitle>{t('publishing.detail.sentBack')}</AlertTitle>
      <AlertDescription>{text}</AlertDescription>
    </Alert>
  )
}

/**
 * What an administrator did to the publication (Q10b, review M2): paused it (the sponsor cannot resume it) or ended
 * it, with the reason they gave.
 */
function AdminNotice({ publication }: { publication: Publication }) {
  const { t } = useTranslation(SPONSOR)
  const paused = publication.status === 'PAUSED' && publication.pausedBy === 'ADMIN'
  const ended = publication.status === 'ENDED' && publication.endReason === 'ADMIN'
  if (!paused && !ended) return null
  const key = paused ? 'adminPaused' : 'adminEnded'
  return (
    <Alert variant="warning" data-testid="publication-admin-notice">
      <AlertTitle>{t(`publishing.detail.${key}`)}</AlertTitle>
      <AlertDescription>
        <p>{t(`publishing.detail.${key}Text`)}</p>
        {publication.adminReason && (
          <p data-testid="publication-admin-reason">
            {t('publishing.detail.adminReason', {
              // A ban's pause records a code, not the ban's own reason (Q10b, review L3).
              reason: publication.adminReason === 'QB_ACCOUNT_SUSPENDED'
                ? t('publishing.detail.accountSuspended')
                : publication.adminReason,
            })}
          </p>
        )}
      </AlertDescription>
    </Alert>
  )
}

/** Whether the publication hands out digital prizes from a pool of codes (Q33): its page then carries the pool. */
const pooled = (publication: Publication) =>
  publication.rewardMethod === 'DIGITAL_PRIZE' && publication.digitalDelivery === 'POOL'
/** Q89b-2: a pool of another sponsor's digital product is its provider's to load; the publisher follows it. */
const poolMode = (publication: Publication) => (publication.benefitPurchaseId ? 'watch' : 'own')

/** Q119p (S12): the sections of a submitted publication, as the board lists them. */
const VIEW_SECTIONS = ['live', 'quiz', 'name', 'time', 'reward', 'gain', 'audience', 'share', 'fees'] as const
type ViewSection = (typeof VIEW_SECTIONS)[number]
/** The old tabs' addresses open their sections (F-F3c); the overview is the live figures, or the name while in review. */
const SECTION_OF_TAB: Record<PageOfPublicationTab, ViewSection> = { overview: 'live', questions: 'quiz',
  rewards: 'reward', audience: 'audience', share: 'share', fees: 'fees' }

/** A frozen page has no texts to do in any language. */
const NOTHING_LEFT: Partial<Record<ContentLanguage, number>> = {}

/** A submitted publication: frozen (D-Q4-2), shown as it is with what can still be done in its state. */
function PublicationView({ detail, stale, onStale, tab }: {
  detail: PublicationDetail
  stale: boolean
  onStale: () => void
  tab: PageOfPublicationTab
}) {
  const { t } = useTranslation(SPONSOR)
  const { publication, tiers } = detail
  const { versions, version } = useVersionOf(publication.quizId, publication.versionId)
  // F-S11: the version shown, or the one a switch in review would show, has a video mainland China cannot play.
  const pendingVersion = versions.data?.find((v) => v.versionId === publication.pendingVersionId)
  const reaches = reachesMainland(publication.audience, publication.regions)
  // Q47: the conditions it was submitted with (frozen with it).
  const conditions = useQuery({ queryKey: conditionsQuery(publication.publicationId),
    queryFn: () => readConditions(publication.publicationId), enabled: publication.audience === 'PUBLIC' })
  const versionLanguage = usePublicationLanguage(publication.versionId)
  const offered = seenInLanguages(publication, [], versionLanguage)
  const values = {
    ...publication,
    offered,
    quizTitle: version?.title ?? null,
    questionCount: version?.questionCount ?? null,
    // F-S7: whether the version shuffles its questions (unknown while it is read: not shown).
    shuffled: version?.shuffled,
    tiers,
    conditions: conditions.data,
  }
  const id = publication.publicationId
  const baseLanguage = (publication.languages[0] ?? versionLanguage ?? 'zh') as ContentLanguage
  const [now] = useState(() => new Date())
  const whenLabel = useWhenLabel()
  const { lines: summaries, pending } = usePublicationLines(detail, version, conditions, loadingOf(versions))
  const audienceLanguages = useAudienceLanguages()
  const unseen = publication.audience === 'PUBLIC'
    ? audienceLanguages.unseen(offered, 'live') : null
  // Q119c (S12): the sections of a submitted publication, read only; the live figures first once it went out.
  const live = publication.status !== 'PENDING_REVIEW'
  const sections: (EditorSection & { key: ViewSection })[] = VIEW_SECTIONS
    .filter((key) => key !== 'live' || live)
    .map((key) => {
      const line = key === 'live' ? null : summaries[key]
      // P28 (S12-2, ⑦c): a grey bar until what the line says is known, never a blank or a guess.
      return { key, title: t(`publishing.sections.${key}`), mark: 'none' as const,
        summary: key !== 'live' && pending[key] ? <SummaryPlaceholder section={key} />
          : line ? (
            <>
              <span data-testid={`publication-summary-${key}`}>{line}</span>
              {/* 需求方 2026-12-15 (S12): who cannot see it for its languages, under its line; words only. */}
              {key === 'audience' && unseen && (
                <span className="text-muted-foreground mt-1 block text-sm" data-testid="audience-languages-unseen">
                  {unseen}</span>
              )}
            </>
          ) : undefined }
    })
  const [open, setOpen] = useState<ViewSection | null>(() => {
    const section = SECTION_OF_TAB[tab]
    return section === 'live' && !live ? 'name' : section
  })
  return (
    <div data-testid="publication-view" data-status={publication.status} data-tab={open ?? ''}>
      {/* S-4 (S12): the head's language switch; the start page Takers see follows it. */}
      <EditorLanguageProvider base={baseLanguage} others={publication.languages as ContentLanguage[]} left={NOTHING_LEFT}>
      <PageContent>
        <PageHeader breadcrumb={<Breadcrumb />}
          // Q119v (S12, A12): the state and its time on the title's line (「… · 第 3 期 · 进行中 · 今天 20:00 截止」).
          title={<span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1" data-testid="publication-title-line">
            <span className="inline-flex items-center">
              <span data-testid="publication-title">{withIssue(publication.name, publication, t)}</span>
              {/* S0i (PubLive): that a submitted publication no longer changes, behind the title's ⓘ. */}
              <InfoTip label={withIssue(publication.name, publication, t)} testId="publication-frozen-note">
                {publication.status === 'PENDING_REVIEW' ? t('publishing.detail.inReview')
                  : <Trans t={t} i18nKey="publishing.detail.frozen"
                    // The ··· menu's own icon (PubLive, 4277): typed dots read as 「…」 at this size; the words stay
                    // for a screen reader.
                    components={[<MenuDots key="dots" />]} />}
              </InfoTip>
            </span>
            <span className="font-sans text-sm font-normal tracking-normal">
              <StatusBadge status={publication.status} startAt={publication.startAt} endAt={publication.endAt}
                when={whenLabel(whenOf(publication, now))} />
            </span>
          </span>}
          // S-4 (board S12): 语言 + 分享与二维码 + 暂停 + ···, the rest in 「···」.
          actions={<div className="flex flex-wrap items-center gap-2" data-testid="publication-head-actions">
            <LanguageSwitch />
            <PublicationActions publication={publication} revision={publication.revision} disabled={stale}
              onStale={onStale} />
          </div>} />
        {/* Q119v (S12, A10–A11): three columns on wide screens — the sections' outline and the note on the left, the
            sections, the actions and the start page Takers see on the right. Narrow, the outline is a row of chips and
            实况 comes before the actions. */}
        <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[11rem_minmax(0,1fr)_20rem] lg:items-start"
          data-testid="publication-columns">
          <div className="flex flex-col gap-4 lg:sticky lg:top-16" data-testid="publication-outline-column">
            {/* Q119c: the page's sections, the live figures first (S12); nothing to mark on a page that cannot change. */}
            {/* S-4: narrow, no outline (the sections below are its rows), only the note. */}
            <div className="max-lg:hidden">
              <SectionOutline sections={sections} open={open} onOpen={(key) => setOpen(key as ViewSection)} plain />
            </div>
          </div>
          <div className="flex min-w-0 flex-col gap-4" data-testid="publication-sections">
            {/* What needs saying whichever section is open: an administrator's pause or end, a wallet too low. */}
            {publication.status === 'FUNDS_SHORT' && (
              <Alert variant="warning"><AlertDescription>{t('publishing.detail.fundsShort')}</AlertDescription></Alert>
            )}
            <AdminNotice publication={publication} />
            {sections.map((section) => (
              <SectionCard key={section.key} section={section} open={open === section.key} readOnly fixed={section.key === 'live'}
                aside={section.key === 'live' ? <LiveUpdated publicationId={id} /> : undefined}
                onToggle={() => setOpen(open === section.key ? null : section.key)}>
                {section.key === 'live' && <LiveFigures publication={publication} now={now} />}
                {section.key === 'quiz' && (
                  <>
                    <SummaryBlock values={values} part="quiz" />
                    <VersionNotice publication={publication} disabled={stale} onStale={onStale} />
                  </>
                )}
                {section.key === 'name' && <SummaryBlock values={values} part="name" />}
                {section.key === 'time' && <TimeSection publication={publication} values={values} />}
                {section.key === 'reward' && (
                  <>
                    <SummaryBlock values={values} part="rewards" />
                    {publication.entryFee > 0 && (
                      <EntryFeesCollected publicationId={id} fee={publication.entryFee} />
                    )}
                    {pooled(publication) && <DigitalPoolSection publicationId={id} status={publication.status}
                      mode={poolMode(publication)} />}
                  </>
                )}
                {section.key === 'gain' && <GainSection publication={publication} />}
                {section.key === 'audience' && (
                  <>
                    {reaches && version?.foreignVideo && <MainlandNotice testId="publication-mainland" />}
                    {reaches && !version?.foreignVideo && pendingVersion?.foreignVideo && (
                      <MainlandNotice testId="publication-mainland-pending" pending />
                    )}
                    <SummaryBlock values={values} part="audience" />
                    {publication.audience === 'INVITED' && (
                      <InvitationsRow publicationId={id} />
                    )}
                  </>
                )}
                {section.key === 'share' && (
                  <>
                    <SummaryBlock values={values} part="share" />
                    {/* Q119p (S12): who came by a share is the sharing's, not the reward's. */}
                    {publication.referral && <ReferralsSection publication={publication} />}
                    <ShareTab publication={publication} />
                  </>
                )}
                {section.key === 'fees' && (
                  <>
                    <p className="text-muted-foreground text-sm" data-testid="publication-fees-hint">
                      {t('publishing.tabs.feesHint')}
                    </p>
                    {/* F-S13: the exposures of another Sponsor's shared video it uses (nothing for its own videos). */}
                    <ExposureSection publicationId={id} />
                    {/* F-S14: the ledger of that shared video and both sides' figures (nothing for its own videos). */}
                    <VideoUseSection publicationId={id} />
                    {/* F-M5: what its submission set aside, and what became of it (nothing while there are no rows). */}
                    <PrepaymentsSection publicationId={id} />
                    {/* F-M7: the credit notes of its audience fee (nothing while there are none). */}
                    <CreditNotesSection publicationId={id} />
                    <DistributionSection publicationId={id} />
                  </>
                )}
              </SectionCard>
        ))}
          </div>
          {/* S-4 (S12): the right column is the start page Takers see (after the sections on narrow screens); the actions
              are in the head. */}
          <aside aria-label={t('publishing.tabs.aside')} data-testid="publication-aside"
            className="flex flex-col gap-3 lg:sticky lg:top-16">
            {live && <StartPagePanel publication={publication} />}
          </aside>
        </div>
      </PageContent>
      </EditorLanguageProvider>
    </div>
  )
}

/**
 * Q119p (S12): the closed sections' lines of a submitted publication — the draft's lines (S11) from the publication as
 * submitted, with what only a submitted one has: every language written, its start and end, what a pass lights, who came
 * by a share, what was set aside.
 */
function usePublicationLines(detail: PublicationDetail, version: ReturnType<typeof useVersionOf>['version'],
  conditionsQuery: { data?: readonly Condition[]; isPending: boolean; fetchStatus: string }, versionLoading: boolean): {
  lines: Partial<Record<ViewSection, string | null>>
  pending: Partial<Record<ViewSection, boolean>>
} {
  const conditions = conditionsQuery.data
  const { t } = useTranslation(SPONSOR)
  const { publication } = detail
  const id = publication.publicationId
  const draftLines = useDraftSummaries()
  const viewLines = useViewSummaries()
  const regionLabel = useRegionLabel()
  const regionsKnown = useRegionsKnown()
  const customItems = useCustomItems()
  const conditionLine = useConditionLine(customItems.data)
  const gain = useGain(publication)
  const referrals = useQuery({ queryKey: ['qb', 'sponsor-referrals', id], queryFn: () => readReferrals(id),
    enabled: !!publication.referral })
  const prepayments = useQuery({ queryKey: prepaymentsQuery(id), queryFn: () => readPublicationPrepayments(id) })
  const feeQuote = useQuery({ queryKey: feeQuoteQuery(id), queryFn: () => readFeeQuote(id), retry: false })
  const form = formOf(detail)
  const shown = conditions ?? []
  const pick = publication.pickCount ?? null
  const points = version && version.questionCount > 0 && version.fullScore % version.questionCount === 0
    ? version.fullScore / version.questionCount : null
  const draft = draftLines({
    form, rewardMethod: publication.rewardMethod, quizTitle: version?.title ?? null,
    versionLabel: publication.versionLabel ?? version?.label ?? null,
    questionCount: pick ?? version?.questionCount ?? null, points, fullScore: publication.fullScore ?? null,
    missing: [], node: null, waiting: null,
    conditions: publication.audience === 'PUBLIC' ? shown : [], conditionLine,
    regions: REGIONS.filter((region) => publication.regions.includes(region)).map(regionLabel)
      .join(t('rows.publication.itemsJoin')),
    regionNames: REGIONS.filter((region) => publication.regions.includes(region)).map(regionLabel),
    sharedVideo: !!publication.sharedVideoId,
    billable: feeQuote.data ? feeQuote.data.rules.filter((rule) => rule.billable && rule.enabled !== false)
      .flatMap((rule) => shown.filter((condition) => ruleKeyOf(condition.key) === rule.ruleKey))
      .map((condition) => conditionLine(condition).split(/[:：]/)[0]) : feeQuote.isError ? [] : null,
    charged: feeQuote.data?.quote.enabled ?? false,
    worth: true,
    baseLanguage: version?.language ?? null,
  })
  const view = viewLines({ publication, gain, visits: publication.referral ? referrals.data?.length : 0,
    prepaid: prepayments.data?.filter((row) => row.mode === 'PREPAID').reduce((sum, row) => sum + row.amount, 0),
    baseLanguage: version?.language ?? null },
  draft)
  const pending: Partial<Record<ViewSection, boolean>> = {
    quiz: versionLoading,
    name: publication.languages.length === 0 && versionLoading,
    gain: gain === undefined,
    audience: publication.audience === 'PUBLIC' && (loadingOf(conditionsQuery) || loadingOf(customItems) || !regionsKnown),
    share: !!publication.referral && loadingOf(referrals),
    fees: loadingOf(feeQuote) || loadingOf(prepayments),
  }
  return { lines: { ...draft, ...view }, pending }
}

/** Its start and end, then what happened when (submitted, approved, paused, ended and why). */
function TimeSection({ publication, values }: { publication: Publication; values: SummaryValues }) {
  const { t } = useTranslation(SPONSOR)
  const endReason = useEndReasonLabel()
  const dates = [
    { key: 'submittedAt', value: publication.submittedAt },
    { key: 'approvedAt', value: publication.approvedAt },
    { key: 'pausedAt', value: publication.pausedAt },
    { key: 'endedAt', value: publication.endedAt },
  ].filter((d) => d.value)
  return (
    <>
      <SummaryBlock values={values} part="time" />
      {dates.length > 0 && (
        <div className="flex flex-col gap-2">
          <h3 className="text-sm font-medium">{t('publishing.detail.dates')}</h3>
          <DescriptionList items={[
            ...dates.map((d) => ({ key: d.key, label: t(`publishing.detail.${d.key}`), value: formatDateTime(d.value!) })),
            ...(publication.endReason
              ? [{ key: 'endReason', label: t('publishing.detail.endReason'), value: endReason(publication.endReason) }]
              : []),
          ]} />
        </div>
      )}
    </>
  )
}

/** Q119p (S12 合格后得到): the skills a pass lights, in the order they light, and the achievements it grants. */
function GainSection({ publication }: { publication: Publication }) {
  const { t, i18n } = useTranslation(SPONSOR)
  const gain = useGain(publication)
  // In the interface language, else as the map's owner wrote it.
  const text = (value: I18nText) => pickText(value, i18n.language, gain?.original).text
  if (gain === undefined) return <Skeleton className="h-5 w-64" />
  if (gain === null) return <p className="text-muted-foreground text-sm">{t('publishing.sectionLine.gainNone')}</p>
  return (
    <div className="flex flex-col gap-3 text-sm" data-testid="publication-gain">
      <p>{t('publishing.gain.lights', { count: gain.nodes.length, tree: text(gain.tree) })}</p>
      <ul className="flex flex-wrap gap-2" data-testid="publication-gain-nodes">
        {gain.nodes.map((node, i) => <li key={i} className="rounded-full border px-3 py-1">{text(node)}</li>)}
      </ul>
      {gain.achievements.length > 0 && (
        <p data-testid="publication-gain-achievements">
          {t('publishing.gain.achievements', { names: gain.achievements.map((a) => t('publishing.sectionLine.quoted',
            { name: text(a) })).join(t('rows.publication.itemsJoin')) })}
        </p>
      )}
    </div>
  )
}

/** The share link and its QR code (the dialog of the page's head shows the same). */
function ShareTab({ publication }: { publication: Publication }) {
  const { t } = useTranslation(SPONSOR)
  return (
    <section className="flex flex-col gap-4" aria-label={t('publishing.tabs.share')} data-testid="publication-share-panel">
      <p className="text-muted-foreground text-sm">{t('publishing.tabs.shareText')}</p>
      <PublicationQrPanel publicationId={publication.publicationId} name={publication.name} />
    </section>
  )
}

/**
 * A publication's page (`/publications/new`, `/publications/<id>`): a draft opens in the wizard, a submitted one as it
 * is with its actions. Only the sponsor's own publications are found; anything else is "does not exist".
 */
export function PublicationPage({ publicationId, tab = 'overview' }: {
  publicationId: string
  /** The tab of a submitted publication (F-F3c); a draft is the wizard whatever the address says. */
  tab?: PageOfPublicationTab
}) {
  const { t } = useTranslation(SPONSOR)
  const { t: tQb } = useTranslation(QB)
  const queryClient = useQueryClient()
  const { search } = useLocation()
  // The step to open at: given once, by the address a new draft was opened at after its first save.
  // Q119c: the section to open, by `?section=`, or by the old wizard's `?step=N` (links and bookmarks before it).
  const [initialSection] = useState<DraftSection>(() => {
    const params = new URLSearchParams(search)
    const named = params.get('section')
    if (named && (DRAFT_SECTIONS as readonly string[]).includes(named)) return named as DraftSection
    const step = Number(params.get('step') ?? 0) || 0
    return SECTION_OF_STEP[Math.min(Math.max(step, 0), SECTION_OF_STEP.length - 1)]
  })
  const [stale, setStale] = useState(false)
  // A reload starts the wizard again from the publication as read.
  const [generation, setGeneration] = useState(0)
  const isNew = publicationId === NEW_PUBLICATION
  // Q127 (V1): the kind of a new publication: `?kind=` (「+ 新建」 or 「发布什么」), then what 「发布什么」 chooses.
  const [newKind, setNewKind] = useState<PublicationKind | null>(() => {
    const kind = new URLSearchParams(search).get('kind')
    return kind === 'VIDEO' || kind === 'SURVEY' || kind === 'QUIZ' ? kind : null
  })
  const [editingSentBack, setEditingSentBack] = useState(false)
  const found = useQuery({
    queryKey: publicationQuery(publicationId),
    queryFn: () => readPublication(publicationId),
    enabled: !isNew,
  })

  const reload = async () => {
    await queryClient.invalidateQueries({ queryKey: PUBLICATIONS_QUERY })
    setStale(false)
    setGeneration((g) => g + 1)
  }
  const banner = stale ? <StaleBanner onReload={() => void reload()} /> : null

  // Q119p (S11): the draft's head is its name, 「草稿 · 已自动保存」 and 「提交审核」; its preview, copy, export and delete
  // are in its row's 「···」 on the list (S10).
  const draftHeader = (detail: PublicationDetail | null) => ({ status, submit }: { revision: number
    status: ReactNode; submit: ReactNode }): ReactNode => (
    <>
      <PageHeader breadcrumb={<Breadcrumb />}
        title={<span className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <span data-testid="publication-title">{detail?.publication.name
            ? withIssue(detail.publication.name, detail.publication, t) : t('publishing.wizard.newTitle')}</span>
          {status}
        </span>}
        // S11: the head's content language (「中文 · 主 / 日本語 / English · 差 1 处」) before 「提交审核」.
        actions={<div className="flex flex-wrap items-center gap-2" data-testid="publication-head-actions">
          <LanguageSwitch />
          {submit}
        </div>} />
      {banner}
      {detail && <SentBack publication={detail.publication} />}
    </>
  )

  // Q127 (V1): 「发布什么」. A video is another form of publication with its own editor; a draft's form never changes, so
  // choosing the other form on a saved draft opens a new draft of that kind and leaves this one among the drafts.
  const otherForm = (kind: PublicationKind, saved: boolean) => {
    setNewKind(kind)
    setEditingSentBack(false)
    navigate(`${publicationPath(NEW_PUBLICATION)}?kind=${kind}`, { replace: !saved })
  }
  const videoHeader = (detail: PublicationDetail | null) => ({ status, submit, name }: { revision: number
    status: ReactNode; submit: ReactNode; name: string | null }): ReactNode => (
    <>
      <PageHeader breadcrumb={<Breadcrumb />}
        title={<span className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <span data-testid="publication-title">{name ?? detail?.publication.name ?? t('publishing.wizard.newTitle')}</span>
          {status}
        </span>}
        actions={<div className="flex flex-wrap items-center gap-2" data-testid="publication-head-actions">{submit}</div>} />
      {banner}
    </>
  )

  if (isNew) {
    if (newKind === 'VIDEO') {
      return <VideoPublicationEditor detail={null} stale={false} onStale={() => setStale(true)}
        header={videoHeader(null)} onOtherForm={otherForm} />
    }
    return <PublicationWizard key={newKind ?? 'new'} detail={null} initialSection="quiz" stale={false}
      onStale={() => setStale(true)} header={draftHeader(null)} initialKind={newKind === 'SURVEY' || newKind === 'QUIZ' ? newKind : undefined}
      onOtherForm={otherForm} />
  }
  if (found.isPending) {
    return (
      <Loading data-testid="publication-placeholder">
        <HeadPlaceholder breadcrumb actions={2} />
        <EditorPlaceholder layout="publication" sections={6} />
      </Loading>
    )
  }
  if (found.isError) {
    return <PageState kind="error" titleAs="h1" description={tQb('failed')}
      action={<Button variant="outline" onClick={() => void found.refetch()}>{tQb('retry')}</Button>} />
  }
  if (!found.data) {
    return <PageState kind="notFound" titleAs="h1" description={t('publishing.detail.notFound')}
      action={<Button variant="outline" onClick={() => navigate(PUBLICATIONS_PATH)}>
        {t('publishing.detail.backToList')}
      </Button>} />
  }
  const detail = found.data
  if (detail.publication.status === 'DRAFT') {
    // A draft has no tabs: an address of one goes back to the draft.
    if (tab !== 'overview') return <Redirect to={publicationPath(publicationId)} />
    if (detail.publication.form === 'VIDEO') {
      // Board V5: a draft sent back first says why, with 「改了再提交」 opening the editor.
      if ((detail.publication.rejectReason || detail.publication.rejectCode) && !editingSentBack) {
        return <VideoSentBack publication={detail.publication} breadcrumb={<Breadcrumb />}
          onEdit={() => setEditingSentBack(true)} />
      }
      return <VideoPublicationEditor key={generation} detail={detail} stale={stale} onStale={() => setStale(true)}
        header={videoHeader(detail)} onOtherForm={otherForm} />
    }
    // A draft's codes are loaded below the wizard once the saved draft hands out prizes from a pool (Q33): the
    // readiness check wants the pool to cover the winners before it is submitted.
    return (
      <div className="flex flex-col gap-8">
        <PublicationWizard key={generation} detail={detail} initialSection={initialSection} stale={stale}
          onStale={() => setStale(true)} header={draftHeader(detail)} onOtherForm={otherForm} />
        {pooled(detail.publication) && (
          <DigitalPoolSection publicationId={detail.publication.publicationId} status={detail.publication.status}
            mode={poolMode(detail.publication)} />
        )}
      </div>
    )
  }
  if (detail.publication.form === 'VIDEO') {
    if (tab !== 'overview') return <Redirect to={publicationPath(publicationId)} />
    return (
      <div className="flex flex-col gap-4">
        {banner}
        <VideoPublicationView key={generation} detail={detail} stale={stale} onStale={() => setStale(true)}
          breadcrumb={<Breadcrumb />} />
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-4">
      {banner}
      <PublicationView key={generation} detail={detail} stale={stale} onStale={() => setStale(true)} tab={tab} />
    </div>
  )
}

/** Q88b (D-Q88-16): what the publication's takers paid to enter it (settled into the cash account daily). */
function EntryFeesCollected({ publicationId, fee }: { publicationId: string; fee: number }) {
  const { t } = useTranslation(SPONSOR)
  const collected = useQuery({ queryKey: ['qb', 'sponsor', 'entry-fees', publicationId],
    queryFn: () => readEntryFeesCollected(publicationId) })
  return (
    <p className="text-muted-foreground text-sm" data-testid="publication-entry-fees">
      {t('publishing.detail.entryFeesCollected', { fee: formatKudos(fee),
        collected: collected.data === undefined ? '…' : formatKudos(collected.data) })}
    </p>
  )
}

/** The ··· menu's icon inside a sentence; the message's own dots (Trans gives them as children) stay for a screen reader. */
function MenuDots({ children }: { children?: ReactNode }) {
  return (
    <span className="inline-flex align-middle" data-testid="publication-frozen-dots">
      <Ellipsis aria-hidden className="size-4" /><span className="sr-only">{children}</span>
    </span>
  )
}
