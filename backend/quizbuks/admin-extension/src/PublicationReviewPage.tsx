import { useMutation, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query'
import { ArrowLeft } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useLocation, useParams } from 'react-router'
import {
  Alert,
  AlertDescription,
  ApprovalPanel,
  Button,
  Checkbox,
  DescriptionList,
  EXTENSION_NAMESPACE,
  FilePreview,
  Label,
  PageHeader,
  PageState,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  paths,
  useAuth,
  type DescriptionItem,
} from '@jabiz/admin'
import {
  readInvitationSummary,
  readPublication,
  readPublicationFunds,
  readPublicationRow,
  readTakedowns,
  readTiers,
  readVersion,
  readVideoPublication,
  readVideoPublicationFee,
  readPublicationLanguages,
  readTranslationCheck,
  requestTranslationCheck,
  PUBLICATION_TEXT_FIELDS,
  type PublicationTextField,
  type Publication,
  type Takedown,
  type Tier,
  type Version,
  type VideoPublicationFigures,
} from './api'
import { AfterDecision, LoadFailed, PublisherLink, Section, StatusBadge } from './components'
import { RegionExceptionAction } from './RegionExceptionAction'
import type { BackTo } from './PublicationsPage'
import { forbidden, money, QUEUE, useAfterDecision, useLabels, usePoints, videoLength, when } from './hooks'
import type { Snapshot } from './snapshot'
import {
  ACCOUNT_SUSPENDED, CONTENT_IMAGE_VARIANTS, DICTIONARY, OPERATOR_PROCESS, PATH, PENDING_REVIEW, PERMISSION,
  PUBLICATION_ADMIN,
} from './ids'

/** An administrator's reason as the reader reads it: a ban's pause records a code (Q10b, review L3). */
function useAdminReason() {
  const { t } = useTranslation(EXTENSION_NAMESPACE)
  return (reason: string | null) => (reason === ACCOUNT_SUSPENDED ? t('publication.accountSuspended') : reason)
}

/**
 * The publications of the same quiz an administrator took down, with their reasons (Q10b, review M-d): such a
 * publication goes to a person's review whatever the switch says, and the reviewer reads why before deciding.
 */
function Takedowns({ takedowns }: { takedowns: UseQueryResult<Takedown[]> }) {
  const { t } = useTranslation(EXTENSION_NAMESPACE)
  const reasonOf = useAdminReason()
  if (takedowns.isError) {
    return (
      <Alert variant="warning" data-testid="publication-takedowns-failed">
        <AlertDescription>{t('publication.takedownsFailed')}</AlertDescription>
      </Alert>
    )
  }
  if (!takedowns.data || takedowns.data.length === 0) return null
  return (
    <Section title={t('publication.takedowns')} testId="publication-takedowns">
      <Alert variant="warning">
        <AlertDescription>{t('publication.takedownsHint')}</AlertDescription>
      </Alert>
      <ul className="flex flex-col gap-2">
        {takedowns.data.map((takedown) => (
          <li key={takedown.publicationId} className="text-sm" data-testid="publication-takedown">
            <Link to={PATH.publication(takedown.publicationId)} className={linkClass}>{takedown.name}</Link>
            {' · '}
            {takedown.endReason === 'ADMIN' ? t('publication.takedownEnded') : t('publication.takedownPaused')}
            {takedown.at && <> · {when(takedown.at)}</>}
            {takedown.adminReason && (
              <p className="text-muted-foreground" data-testid="publication-takedown-reason">
                {t('publication.adminReason')}: {reasonOf(takedown.adminReason)}
              </p>
            )}
          </li>
        ))}
      </ul>
    </Section>
  )
}
import { VersionPreview } from './VersionPreview'
import { readVideoSites } from './region-api'
import {
  cardVideoVertical, embeddedPages, foreignVideo, mainlandSites, reachesMainland, snapshotVideoLinks, videoKind,
  videoPlayer,
} from './video'

const linkClass = 'text-primary font-medium underline-offset-4 hover:underline'
const IMAGE = { image: true, variants: CONTENT_IMAGE_VARIANTS }

/** What a read was made for: the review request the publication waited for when it was read. */
interface ForRequest<T> {
  requestId: string | null
  value: T
}

/** The sponsor's funds as far as finance sees them; not shown, nor asked for, to anyone else. */
function Funds({ publicationId }: { publicationId: string }) {
  const { t } = useTranslation(EXTENSION_NAMESPACE)
  const funds = useQuery({
    queryKey: ['qb-ext', 'funds', publicationId],
    queryFn: () => readPublicationFunds(publicationId),
  })
  if (funds.isError) return <LoadFailed error={funds.error} onRetry={() => void funds.refetch()} />
  if (!funds.data) return null
  return (
    <div className="flex flex-col gap-2" data-testid="publication-funds">
      <h3 className="font-semibold">{t('publication.funds')}</h3>
      <DescriptionList columns={3} items={[
        { key: 'fundsShort', label: t('publication.fundsShort'),
          value: funds.data.fundsShort ? t('common.yes') : t('common.no') },
        { key: 'pendingCount', label: t('publication.pendingCount'), value: funds.data.pendingCount.toLocaleString() },
        { key: 'pendingAmount', label: t('publication.pendingAmount'), value: money(funds.data.pendingAmount ?? '0') },
      ]} />
    </div>
  )
}

function Settings({ publication, tiers, quiz, finance, shuffled }: {
  publication: Publication
  tiers: UseQueryResult<ForRequest<Tier[]>>
  quiz: string | null
  finance: boolean
  /** F-S7: whether the version shuffles its questions; undefined while its content is read (not shown). */
  shuffled?: boolean
}) {
  const { t } = useTranslation(EXTENSION_NAMESPACE)
  const region = useLabels(DICTIONARY.region)
  const audience = useLabels(DICTIONARY.audience)
  const notSet = t('common.notSet')
  const invited = publication.audience === 'INVITED'
  const items: DescriptionItem[] = [
    { key: 'quiz', label: t('publication.quiz'), value: quiz ?? notSet },
    // Q64: the publication's own cover is part of what is approved; the takers see it instead of the quiz's. The
    // finance administrators read no content files.
    ...(finance && !publication.cover ? [] : [{
      key: 'cover',
      label: t('publication.cover'),
      value: publication.cover
        ? <span data-testid="publication-cover"><FilePreview fileId={publication.cover} field={IMAGE} width={240} /></span>
        : t('publication.coverOfQuiz'),
    }]),
    // Q98b: and its own covers per language, part of what is approved too.
    ...(finance ? [] : Object.entries(publication.covers).map(([language, file]) => ({
      key: `cover-${language}`,
      label: t('publication.coverIn', { language: t(`preview.languages.${language}`, { defaultValue: language }) }),
      value: <span data-testid={`publication-cover-${language}`}><FilePreview fileId={file} field={IMAGE} width={240} /></span>,
    }))),
    { key: 'audience', label: t('publication.audience'),
      value: <span data-testid="publication-audience">{audience(publication.audience)}</span> },
    // Q25: an invited publication's list stands in for its regions.
    ...(invited ? [] : [{
      key: 'regions',
      label: t('publication.regions'),
      value: publication.regions.length > 0 ? [publication.regions.map(region).join(', '),
        ...(publication.regionsByAddress ? [t('publication.regionsByAddress')] : [])].join(' · ') : notSet,
    }]),
    {
      key: 'period',
      label: t('publication.period'),
      value: t('publication.periodValue', { start: when(publication.startAt) || notSet,
        end: when(publication.endAt) || notSet }),
    },
    {
      key: 'timeLimit',
      label: t('publication.timeLimit'),
      value: publication.timeLimitSec == null ? t('publication.noTimeLimit')
        : t('common.seconds', { seconds: publication.timeLimitSec.toLocaleString() }),
    },
    {
      key: 'passScore',
      label: t('publication.passScore'),
      value: publication.passScore == null ? notSet
        : t('publication.passScoreValue', { pass: publication.passScore, full: publication.fullScore ?? '?' }),
    },
    // Q81: a publication drawing questions says how many each taker gets (the approval's content names it).
    ...(publication.pickCount != null ? [{ key: 'pickCount', label: t('publication.pickCount'),
      value: <span data-testid="review-pick-count">{t('publication.pickCountValue', { count: publication.pickCount })}</span> }] : []),
    // F-S7: and how many of each difficulty when it draws by difficulty, and whether the questions are shuffled.
    ...(publication.pickByDifficulty ? [{ key: 'pickByDifficulty', label: t('publication.pickByDifficulty'),
      value: <span data-testid="review-pick-by-difficulty">{(['EASY', 'MEDIUM', 'HARD'] as const)
        .filter((level) => publication.pickByDifficulty?.[level])
        .map((level) => `${t(`publication.difficulty.${level}`)} ${publication.pickByDifficulty?.[level]}`)
        .join(' · ')}</span> }] : []),
    ...(shuffled !== undefined ? [{ key: 'questionOrder', label: t('publication.questionOrder'),
      value: <span data-testid="review-question-order">
        {t(shuffled ? 'publication.shuffled' : 'publication.fixedOrder')}</span> }] : []),
    { key: 'budgetCap', label: t('publication.budgetCap'), value: money(publication.budgetCap) || notSet },
    { key: 'maxReward', label: t('publication.maxReward'), value: money(publication.maxReward) || notSet },
    { key: 'maxSpend', label: t('publication.maxSpend'), value: money(publication.maxSpend) || notSet },
    {
      key: 'maxWinners',
      label: t('publication.maxWinners'),
      value: publication.maxWinners == null ? notSet : publication.maxWinners.toLocaleString(),
    },
  ]
  let tierTable
  if (tiers.isError) tierTable = <LoadFailed error={tiers.error} onRetry={() => void tiers.refetch()} />
  else if (tiers.isPending) tierTable = <PageState kind="loading" />
  else {
    tierTable = (
      <Table aria-label={t('publication.tiers')} data-testid="publication-tiers">
        <TableHeader>
          <TableRow>
            <TableHead>{t('publication.tierScores')}</TableHead>
            <TableHead className="text-right">{t('publication.tierReward')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {tiers.data.value.map((tier) => (
            <TableRow key={`${tier.fromScore}-${tier.toScore}`} data-testid="publication-tier">
              <TableCell>{t('publication.tierScoresValue', { from: tier.fromScore, to: tier.toScore })}</TableCell>
              <TableCell className="text-right tabular-nums">{money(tier.reward)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    )
  }
  return (
    <Section title={t('publication.settings')} testId="publication-settings">
      <DescriptionList items={items} columns={3} />
      <div className="flex flex-col gap-2">
        <h3 className="font-semibold">{t('publication.tiers')}</h3>
        {tierTable}
      </div>
      {invited && <Invitations publicationId={publication.publicationId} />}
      {finance && <Funds publicationId={publication.publicationId} />}
    </Section>
  )
}

/**
 * How an invited publication's list stands (Q25, `qb.admin.invitation-summary`): the counts only. The addresses are
 * the sponsor's alone (D-Q25-8); support reads them with the sponsor if ever needed.
 */
function Invitations({ publicationId }: { publicationId: string }) {
  const { t } = useTranslation(EXTENSION_NAMESPACE)
  const summary = useQuery({
    queryKey: ['qb-ext', 'invitation-summary', publicationId],
    queryFn: () => readInvitationSummary(publicationId),
  })
  let body
  if (summary.isError) body = <LoadFailed error={summary.error} onRetry={() => void summary.refetch()} />
  else if (summary.isPending) body = <PageState kind="loading" />
  else {
    const counts = summary.data
    body = (
      <DescriptionList columns={3} data-testid="publication-invitations" items={[
        { key: 'total', label: t('publication.invitationsTotal'), value: counts.total.toLocaleString() },
        { key: 'added', label: t('publication.invitationsAdded'), value: counts.added.toLocaleString() },
        { key: 'sent', label: t('publication.invitationsSent'), value: (counts.queued + counts.sent).toLocaleString() },
        { key: 'started', label: t('publication.invitationsStarted'), value: counts.started.toLocaleString() },
        { key: 'answered', label: t('publication.invitationsAnswered'), value: counts.answered.toLocaleString() },
      ]} />
    )
  }
  return (
    <div className="flex flex-col gap-2">
      <h3 className="font-semibold">{t('publication.invitations')}</h3>
      <p className="text-muted-foreground text-sm">{t('publication.invitationsNote')}</p>
      {body}
    </div>
  )
}

/** The frozen version, or why it is not shown (no permission: the finance administrators; no version; unreadable). */
function Content({ versionId, version }: { versionId: string | null; version: UseQueryResult<ForRequest<Version | null>> }) {
  const { t } = useTranslation(EXTENSION_NAMESPACE)
  let body
  if (!versionId) body = <PageState kind="warning" description={t('publication.noVersion')} />
  else if (version.isPending) body = <PageState kind="loading" />
  else if (forbidden(version.error)) body = <PageState kind="warning" description={t('publication.contentHidden')} />
  else if (version.isError) body = <LoadFailed error={version.error} onRetry={() => void version.refetch()} />
  else if (!version.data.value?.content) {
    body = <PageState kind="warning" description={t('publication.contentUnreadable')} />
  } else {
    const shown = version.data.value
    body = (
      <>
        <DescriptionList items={[{ key: 'hash', label: t('publication.contentHash'), value:
          <code className="break-all text-xs">{shown.contentHash}</code>, copy: shown.contentHash }]} />
        <VersionPreview content={shown.content!} />
      </>
    )
  }
  return <Section title={t('publication.content')} testId="publication-content">{body}</Section>
}

/**
 * The languages a publication offers (Q73b, Q73 §3.6, D-Q73-4): for each other than its version's base, the
 * publication's own texts beside the base's, and a tick that the reviewer read the quiz and the texts in it. The decision
 * waits for every tick; it is the page's threshold only (the platform's `ApprovalPanel` records the decision).
 */
function Languages({ publication, others, seen, onSeen, content }: {
  publication: Publication
  others: string[]
  seen: (language: string) => boolean
  onSeen: (language: string, on: boolean) => void
  /** The version's content, for the AI check's texts (Q73d-2). */
  content?: Snapshot | null
}) {
  const { t } = useTranslation(EXTENSION_NAMESPACE)
  const name = (language: string) => t(`preview.languages.${language}`, { defaultValue: language })
  const fields = PUBLICATION_TEXT_FIELDS.filter((field) => publication.texts[field])
  return (
    <Section title={t('publication.languagesTitle')} testId="publication-languages">
      <p className="text-muted-foreground text-sm">
        {t(publication.video ? 'videoPublication.languagesHint' : 'publication.languagesHint')}
      </p>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm" data-testid="publication-language-list">
        {publication.languages.map((language, i) => (
          <li key={language}>
            {name(language)}
            {i === 0 && <span className="text-muted-foreground"> ({t('publication.languageMain')})</span>}
            {!others.includes(language) && <span className="text-muted-foreground"> ({t('publication.languageBase')})</span>}
          </li>
        ))}
      </ul>
      {others.map((language) => (
        <div key={language} className="flex flex-col gap-2" data-testid={`publication-language-${language}`}>
          <h3 className="font-semibold">{name(language)}</h3>
          <Table aria-label={name(language)}>
            <TableHeader>
              <TableRow>
                <TableHead>{t('publication.textField')}</TableHead>
                <TableHead>{t('publication.textBase')}</TableHead>
                <TableHead>{t('publication.textTranslated', { language: name(language) })}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {fields.map((field) => (
                <TableRow key={field} data-testid="publication-language-text">
                  <TableCell>{t(`publication.textFields.${field}`)}</TableCell>
                  <TableCell className="whitespace-pre-line">{publication.texts[field]}</TableCell>
                  <TableCell className="whitespace-pre-line" lang={language}>
                    {publication.translations[language]?.[field] ?? t('common.notSet')}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {content && <TranslationCheckSection publicationId={publication.publicationId} language={language}
            content={content} publication={publication} />}
          <div className="flex items-center gap-2">
            <Checkbox id={`publication-seen-${language}`} checked={seen(language)}
              data-testid={`publication-language-seen-${language}`}
              onCheckedChange={(checked) => onSeen(language, checked === true)} />
            <Label htmlFor={`publication-seen-${language}`} className="font-normal">
              {t(publication.video ? 'videoPublication.languageSeen' : 'publication.languageSeen',
                { language: name(language) })}
            </Label>
          </div>
        </div>
      ))}
    </Section>
  )
}

/**
 * Q73e-1: a publication of several languages by answer language, as its sponsor sees it (the counts, and the pass
 * rate and average score once the minimum group has finished in a language).
 */
function LanguageFiguresSection({ publicationId }: { publicationId: string }) {
  const { t, i18n } = useTranslation(EXTENSION_NAMESPACE)
  const figures = useQuery({ queryKey: ['qb-ext', 'publication-languages', publicationId],
    queryFn: () => readPublicationLanguages(publicationId), refetchOnWindowFocus: false })
  if (!figures.isSuccess || figures.data.length < 2) return null
  const k = figures.data[0].minGroup
  const hidden = t('publication.figures.hidden', { k })
  return (
    <Section title={t('publication.figures.title')} testId="publication-language-figures">
      <Table aria-label={t('publication.figures.title')}>
        <TableHeader>
          <TableRow>
            <TableHead>{t('publication.figures.language')}</TableHead>
            <TableHead className="text-right">{t('publication.figures.starts')}</TableHead>
            <TableHead className="text-right">{t('publication.figures.completions')}</TableHead>
            <TableHead className="text-right">{t('publication.figures.passRate')}</TableHead>
            <TableHead className="text-right">{t('publication.figures.averageScore')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {figures.data.map((row) => (
            <TableRow key={row.language} data-testid="publication-language-figure" data-language={row.language}>
              <TableCell>{t(`preview.languages.${row.language}`, { defaultValue: row.language })}</TableCell>
              <TableCell className="text-right tabular-nums">{row.starts.toLocaleString(i18n.language)}</TableCell>
              <TableCell className="text-right tabular-nums">{row.completions.toLocaleString(i18n.language)}</TableCell>
              <TableCell className="text-right tabular-nums">{row.passRate === null ? hidden
                : row.passRate.toLocaleString(i18n.language, { style: 'percent' })}</TableCell>
              <TableCell className="text-right tabular-nums">{row.averageScore === null ? hidden
                : row.averageScore.toLocaleString(i18n.language)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Section>
  )
}

/**
 * Q73d-2 (§5.3, D-Q73-4): the AI's comparison of the translations into one language with their base texts, asked for
 * by any reviewer and charged to the platform; only the texts it finds different are listed, with what differs. For
 * reference only: the decision is the reviewer's, and the panel does not wait for it.
 */
function TranslationCheckSection({ publicationId, language, content, publication }: {
  publicationId: string
  language: string
  content: Snapshot
  publication: Publication
}) {
  const { t } = useTranslation(EXTENSION_NAMESPACE)
  const queryClient = useQueryClient()
  const key = ['qb-ext', 'translation-check', publicationId, language]
  const check = useQuery({
    queryKey: key,
    queryFn: () => readTranslationCheck(publicationId, language),
    refetchInterval: (query) => (query.state.data?.status === 'QUEUED' ? 5_000 : false),
    refetchOnWindowFocus: false,
  })
  const request = useMutation({
    mutationFn: () => requestTranslationCheck(publicationId, language),
    onSettled: () => queryClient.invalidateQueries({ queryKey: key }),
  })
  const texts = content.translations[language]?.texts ?? {}
  const label = (k: string): string => {
    if (k === 'title') return t('publication.check.items.title')
    if (k === 'intro') return t('publication.check.items.intro')
    if (k.startsWith('publication.')) return t(`publication.textFields.${k.slice('publication.'.length)}`)
    const m = /^q(\d+)\.(?:stem|(explanation)|o(\d+)\.text)$/.exec(k)
    return !m ? k : m[3] ? t('publication.check.items.option', { n: m[1], m: m[3] })
      : m[2] ? t('publication.check.items.explanation', { n: m[1] })
      : t('publication.check.items.question', { n: m[1] })
  }
  const pair = (k: string): [string, string] => {
    if (k.startsWith('publication.')) {
      const field = k.slice('publication.'.length) as PublicationTextField
      return [publication.texts[field] ?? '', publication.translations[language]?.[field] ?? '']
    }
    if (k === 'title') return [content.title ?? '', texts[k] ?? '']
    if (k === 'intro') return [content.intro ?? '', texts[k] ?? '']
    const m = /^q(\d+)\.(?:stem|(explanation)|o(\d+)\.text)$/.exec(k)
    const question = m ? content.questions.find((q) => q.no === Number(m[1])) : undefined
    const source = !question ? '' : m![3] ? question.options.find((o) => o.no === Number(m![3]))?.text ?? ''
      : m![2] ? question.explanation : question.stem
    return [source ?? '', texts[k] ?? '']
  }
  const data = check.data
  const different = data?.verdicts.filter((v) => !v.consistent) ?? []
  return (
    <div className="flex flex-col gap-2 rounded-md border p-3" data-testid={`publication-check-${language}`}
      data-status={data?.status ?? 'NONE'}>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" size="sm" variant="outline" disabled={request.isPending || data?.status === 'QUEUED'}
          data-testid={`publication-check-run-${language}`} onClick={() => request.mutate()}>
          {t('publication.check.run')}
        </Button>
        <span className="text-muted-foreground text-xs">{t('publication.check.hint')}</span>
      </div>
      {request.isError && <LoadFailed error={request.error} onRetry={() => request.mutate()} />}
      {data?.status === 'QUEUED' && <p role="status" className="text-sm">{t('publication.check.running')}</p>}
      {data?.status === 'FAILED' && <p className="text-sm">{t('publication.check.failed')}</p>}
      {data?.status === 'READY' && different.length === 0 && (
        <p className="text-sm" data-testid="publication-check-consistent">{t('publication.check.consistent')}</p>
      )}
      {data?.status === 'READY' && different.length > 0 && (
        <ul className="flex flex-col gap-2" aria-label={t('publication.check.differences')}>
          {different.map((verdict) => {
            const [source, translation] = pair(verdict.key)
            return (
              <li key={verdict.key} className="flex flex-col gap-0.5 text-sm" data-testid="publication-check-difference">
                <span className="font-medium">{label(verdict.key)}</span>
                <span className="text-muted-foreground whitespace-pre-line">{source}</span>
                <span className="whitespace-pre-line" lang={language}>{translation}</span>
                <span>{verdict.note}</span>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

/** A video's address as a link opened in a new tab (https only); anything else as plain text. */
function VideoLink({ url }: { url: string }) {
  const { t } = useTranslation(EXTENSION_NAMESPACE)
  if (!/^https:\/\//i.test(url)) return <span className="break-all">{url}</span>
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" className={`${linkClass} break-all`}
      aria-label={t('videoPublication.openVideo')} data-testid="video-review-link">
      {url}
    </a>
  )
}

/** Q127 F: the exposure fee's amounts as finance reads them (set aside, charged, given back; with tax). */
function VideoFee({ publicationId }: { publicationId: string }) {
  const { t } = useTranslation(EXTENSION_NAMESPACE)
  // What the platform charges is never written with a currency sign (the owner, 2026-12-28): Kudos, as the Sponsor sees it.
  const points = usePoints()
  const fee = useQuery({
    queryKey: ['qb-ext', 'video-publication-fee', publicationId],
    queryFn: () => readVideoPublicationFee(publicationId),
  })
  if (fee.isError) return <LoadFailed error={fee.error} onRetry={() => void fee.refetch()} />
  if (!fee.data) return null
  return (
    <div className="flex flex-col gap-2" data-testid="video-review-fee">
      <h3 className="font-semibold">{t('videoPublication.amounts')}</h3>
      <DescriptionList columns={3} items={[
        { key: 'frozen', label: t('videoPublication.frozen'), value: points(fee.data.frozen ?? '0') },
        { key: 'charged', label: t('videoPublication.charged'), value: points(fee.data.charged ?? '0') },
        { key: 'released', label: t('videoPublication.released'), value: points(fee.data.released ?? '0') },
        ...(fee.data.releasedAt ? [{ key: 'releasedAt', label: t('videoPublication.releasedAt'),
          value: when(fee.data.releasedAt) }] : []),
      ]} />
    </div>
  )
}

/**
 * Q127 F (docs/quizbuks/plans/impl/Q127.md): an exposure video as its reviewer decides it. It has no quiz, version,
 * tiers or reward, so the page shows what its approval is bound to instead: the video (a link opened in a new tab: this
 * page frames no other site), its length and direction, its title and lead, who may see it, when it ends, the Takers
 * planned, and the exposure fee with whose price it is and whether its Sponsor pays none. Once it ran: the Takers who
 * watched. The amounts set aside and charged are finance's.
 */
function VideoSettings({ publication, figures, finance }: {
  publication: Publication
  figures: UseQueryResult<VideoPublicationFigures | null>
  finance: boolean
}) {
  const { t, i18n } = useTranslation(EXTENSION_NAMESPACE)
  const points = usePoints()
  const region = useLabels(DICTIONARY.region)
  const audience = useLabels(DICTIONARY.audience)
  const notSet = t('common.notSet')
  const invited = publication.audience === 'INVITED'
  const n = (value: number | null) => (value == null ? notSet : value.toLocaleString(i18n.language))
  const shown = figures.data
  // No end given: none stored while it waits; once on, the longest run stands in (the template tells the two apart).
  const openEnded = shown ? shown.openEnded : !publication.endAt
  let fee
  if (!shown) fee = notSet
  else if (shown.unit != null && Number(shown.unit) > 0) {
    fee = shown.operatorName
      ? t('videoPublication.feeUnit', { unit: points(shown.unit), operator: shown.operatorName })
      : t('videoPublication.feeUnitNoOperator', { unit: points(shown.unit) })
  } else fee = shown.free ? t('videoPublication.feeFree') : t('videoPublication.feeNone')
  const ran = !['DRAFT', PENDING_REVIEW].includes(publication.status)
  const items: DescriptionItem[] = [
    { key: 'kind', label: t('videoPublication.kind'),
      value: <span data-testid="video-review-kind">{t('videoPublication.kinds.VIDEO')}</span> },
    { key: 'video', label: t('videoPublication.video'),
      value: publication.videoUrl ? <VideoLink url={publication.videoUrl} /> : notSet },
    { key: 'length', label: t('videoPublication.length'),
      value: <span data-testid="video-review-length">{videoLength(publication.videoDurationSec) || notSet}</span> },
    { key: 'direction', label: t('videoPublication.direction'),
      value: <span data-testid="video-review-direction">
        {t(publication.videoVertical ? 'videoPublication.vertical' : 'videoPublication.horizontal')}</span> },
    { key: 'title', label: t('videoPublication.title'), value: publication.name },
    { key: 'lead', label: t('videoPublication.lead'), value: publication.texts.lead ?? t('videoPublication.noLead') },
    { key: 'audience', label: t('videoPublication.audience'),
      value: <span data-testid="publication-audience">{audience(publication.audience)}</span> },
    ...(invited ? [] : [{
      key: 'regions',
      label: t('publication.regions'),
      value: publication.regions.length > 0 ? publication.regions.map(region).join(', ') : notSet,
    }]),
    { key: 'end', label: t('videoPublication.end'),
      value: <span data-testid="video-review-end">{openEnded ? t('videoPublication.openEnded')
        : t('videoPublication.endAt', { time: when(publication.endAt) })}</span> },
    { key: 'planned', label: t('videoPublication.planned'),
      value: <span data-testid="video-review-planned">{n(publication.viewsPlanned)}</span> },
    { key: 'fee', label: t('videoPublication.fee'), value: <span data-testid="video-review-unit">{fee}</span> },
    ...(ran && shown ? [{ key: 'watched', label: t('videoPublication.watched'),
      value: <span data-testid="video-review-watched">{t('videoPublication.watchedValue', { views: n(shown.views),
        planned: n(shown.viewsPlanned), remaining: n(shown.remaining) })}</span> }] : []),
  ]
  return (
    <Section title={t('videoPublication.section')} testId="video-review">
      <DescriptionList items={items} columns={3} />
      {figures.isError && (
        <Alert variant="warning" data-testid="video-review-figures-failed">
          <AlertDescription className="flex flex-wrap items-center gap-3">
            {t('videoPublication.figuresFailed')}
            <Button type="button" size="sm" variant="outline" onClick={() => void figures.refetch()}>
              {t('common.retry')}
            </Button>
          </AlertDescription>
        </Alert>
      )}
      {invited && <Invitations publicationId={publication.publicationId} />}
      {finance && <Funds publicationId={publication.publicationId} />}
      {finance && <VideoFee publicationId={publication.publicationId} />}
    </Section>
  )
}

/**
 * A submitted publication as the reviewer decides it (02-design §7.3, P-09): who submitted it and when, every setting
 * and tier (frozen at submission), the sponsor's funds (finance only) and the whole frozen version with the correct
 * answers. The approval is bound to the version's hash, the settings and the tiers together, so the decision (the
 * platform's `ApprovalPanel`, `APPROVAL_DECIDE`) is offered only while all three are shown as read for the request the
 * publication waits for: none failed or is being read again. The tiers and the version are read per request
 * (`[publicationId, approvalRequestId]`). After the decision the page reads the publication again until its state
 * follows (the approval's event is delivered a moment later).
 */
export default function PublicationReviewPage() {
  const { t } = useTranslation(EXTENSION_NAMESPACE)
  const { publicationId = '' } = useParams()
  const { can } = useAuth()
  const queryClient = useQueryClient()
  const after = useAfterDecision()
  const statusLabel = useLabels(DICTIONARY.publicationStatus)
  const finance = can(PERMISSION.financeRead)

  const publication = useQuery({
    queryKey: ['qb-ext', 'publication', publicationId],
    queryFn: () => readPublication(publicationId),
    refetchInterval: (query) => after.interval(query.state.data?.status === PENDING_REVIEW
      || !!query.state.data?.pendingRequestId),
    // A refetch on focus would take the decision away while it is typed (it waits for every read to settle).
    refetchOnWindowFocus: false,
  })
  // Q51: a running publication's switch in review is reviewed as the publication with the version it asks for.
  const requestId = publication.data?.pendingRequestId ?? publication.data?.approvalRequestId ?? null
  const versionId = publication.data?.pendingVersionId ?? publication.data?.versionId ?? null
  const row = useQuery({
    queryKey: ['qb-ext', 'publication-row', publicationId],
    queryFn: () => readPublicationRow(publicationId),
    refetchOnWindowFocus: false,
  })
  const tiers = useQuery({
    queryKey: ['qb-ext', 'tiers', publicationId, requestId],
    queryFn: async (): Promise<ForRequest<Tier[]>> => ({ requestId, value: await readTiers(publicationId) }),
    // Q127: an exposure video has no tiers.
    enabled: publication.isSuccess && !!publication.data && !publication.data.video,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  })
  const version = useQuery({
    queryKey: ['qb-ext', 'version', publicationId, requestId],
    queryFn: async (): Promise<ForRequest<Version | null>> => ({ requestId, value: await readVersion(versionId!) }),
    enabled: !!versionId,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    retry: (count, error) => !forbidden(error) && count < 2,
  })
  // Q127 F: an exposure video's viewers and exposure fee (read again with the publication after a decision).
  const isVideo = publication.data?.video === true
  const figures = useQuery({
    queryKey: ['qb-ext', 'video-publication', publicationId, requestId, publication.data?.status],
    queryFn: () => readVideoPublication(publicationId),
    enabled: isVideo,
    refetchOnWindowFocus: false,
  })
  const sponsorId = publication.data?.publisherId
  const quizId = publication.data?.quizId ?? null
  const takedowns = useQuery({
    queryKey: ['qb-ext', 'takedowns', sponsorId, quizId],
    queryFn: () => readTakedowns(sponsorId!, quizId!),
    enabled: !!sponsorId && !!quizId,
    refetchOnWindowFocus: false,
  })
  // F-S11: the sites mainland China plays, for the notice that it cannot see this publication (the version reviewed).
  const videoSites = useQuery({ queryKey: ['qb-ext', 'video-sites'], queryFn: readVideoSites, staleTime: 5 * 60_000,
    refetchOnWindowFocus: false, retry: false })
  const reasonOf = useAdminReason()
  // Q73b: the languages ticked as read, for the request they were read for.
  const [seenLanguages, setSeenLanguages] = useState<string[]>([])

  // Opened from the publication list or a quiz (Q17), it goes back there; else to the review queue.
  const backTo = (useLocation().state as { backTo?: BackTo } | null)?.backTo
  const back = (
    <Button variant="ghost" size="sm" asChild>
      <Link to={backTo?.path ?? PATH.reviews}>
        <ArrowLeft aria-hidden />{backTo ? t(backTo.label) : t('publication.back')}
      </Link>
    </Button>
  )
  if (publication.isPending) return <PageState kind="loading" />
  if (publication.isError) return <LoadFailed error={publication.error} onRetry={() => void publication.refetch()} />
  if (!publication.data) {
    return <div className="flex flex-col gap-4">{back}<PageState kind="notFound" description={t('publication.notFound')} /></div>
  }
  const p = publication.data
  const switching = !!p.pendingRequestId
  const pending = switching || (p.status === PENDING_REVIEW && !!p.approvalRequestId)
  const shownVersion = version.data?.value
  const quiz = shownVersion ? t('publication.quizValue', { title: shownVersion.title, label: shownVersion.label })
    : row.data?.quizTitle ? t('publication.quizValue', { title: row.data.quizTitle, label: p.versionLabel ?? '' })
      : p.versionLabel
  // The Sponsor by its company's name, as Takers and the Sponsor read it, from the publication's own row: the page
  // reads no Sponsor's record (an operator's member may not; the read was refused while the page showed).
  const company = row.data?.sponsorCompany
  // Everything the approval is bound to, settled and read for the request the publication waits for. Q127: of an
  // exposure video, the publication itself (its video, title, lead and Takers planned) with its fee as shown.
  const everythingShown = p.video
    ? publication.isSuccess && !publication.isFetching && figures.isSuccess && !figures.isFetching && !!figures.data
    : publication.isSuccess && !publication.isFetching
    && tiers.isSuccess && !tiers.isFetching && tiers.data.requestId === requestId
    && version.isSuccess && !version.isFetching && version.data.requestId === requestId
    && !!shownVersion?.content
    // And whether the quiz was taken down before (Q10b, M-d): nothing is decided without it.
    && (!p.quizId || (takedowns.isSuccess && !takedowns.isFetching))
  // Q73b: the offered languages other than the version's base (those the version holds a translation into).
  // Q127: an exposure video's base language is the first it offers; the others carry its title and lead translated.
  const others = p.video ? p.languages.slice(1) : shownVersion?.content
    ? p.languages.filter((language) => language in shownVersion.content!.translations) : []
  const seenKey = (language: string) => `${requestId}:${language}`
  const seen = (language: string) => seenLanguages.includes(seenKey(language))
  const allSeen = others.every(seen)

  const decided = (status: string) => {
    after.decide(status)
    void publication.refetch()
    void queryClient.invalidateQueries({ queryKey: QUEUE.publications })
  }

  let decision
  if (after.decided && (pending || after.levelOnly)) {
    decision = <AfterDecision after={after} onRetry={() => {
      after.retry()
      void publication.refetch()
    }} />
  } else if (!pending) {
    decision = (
      <div className="flex flex-col gap-2" data-testid="publication-not-pending">
        <p>{t('publication.notPending', { status: statusLabel(p.status) })}</p>
        {p.rejectReason && (
          <DescriptionList items={[{ key: 'reason', label: t('publication.rejectReason'), value: p.rejectReason }]} />
        )}
        {p.status === 'PAUSED' && p.pausedBy === 'ADMIN' && (
          <p data-testid="publication-admin-paused">{t('publication.adminPaused')}</p>
        )}
        {p.adminReason && (
          <DescriptionList items={[{ key: 'adminReason', label: t('publication.adminReason'),
            value: reasonOf(p.adminReason) }]} />
        )}
      </div>
    )
  } else if (!can(PERMISSION.reviewPublication)) {
    decision = <p className="text-muted-foreground text-sm">{t('publication.notAllowed')}</p>
  } else if (!everythingShown) {
    // Nothing is decided unseen: the panel waits for the settings, the tiers and the content.
    decision = <p className="text-muted-foreground text-sm" data-testid="publication-needs-content">
      {t(p.video ? 'videoPublication.needsFigures' : 'publication.needsContent')}</p>
  } else if (!allSeen) {
    decision = <p className="text-muted-foreground text-sm" data-testid="publication-needs-languages">{t('publication.needsLanguages')}</p>
  } else {
    decision = (
      <>
        <p className="text-muted-foreground text-sm">{t('publication.decisionHint')}</p>
        <ApprovalPanel requestId={requestId!} onDecided={decided} />
      </>
    )
  }

  return (
    <div className="flex flex-col gap-4" data-testid="publication-review" data-status={p.status}>
      <div>{back}</div>
      <PageHeader
        title={p.name}
        className="pb-0"
        description={
          <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span>
              {t('publication.sponsor')}:{' '}
              <PublisherLink kind={p.publisherKind} id={p.publisherId} label={company} testId="publication-sponsor" />
            </span>
            {p.submittedAt && <span>{t('publication.submittedAt')}: {when(p.submittedAt)}</span>}
            {p.quizId && can(PERMISSION.quizRead) && (
              <Link to={PATH.quiz(p.quizId)} className={linkClass} data-testid="publication-quiz">
                {t('publications.openQuiz')}
              </Link>
            )}
            {!p.video && can(PERMISSION.usersRead) && (
              <Link to={PATH.attemptsOf({ publication: p.publicationId })} className={linkClass}
                data-testid="publication-attempts">
                {t('publications.attempts')}
              </Link>
            )}
            <StatusBadge code={p.status} label={statusLabel(p.status)} testId="publication-status" />
            <RegionExceptionAction kind="PUBLICATION" id={p.publicationId} name={p.name} />
          </span>
        }
      />
      {switching && (
        <Alert data-testid="publication-switch">
          <AlertDescription>
            {t('publication.switch', { from: p.versionLabel ?? '', to: p.pendingVersionLabel ?? '',
              time: when(p.pendingSince) })}
          </AlertDescription>
        </Alert>
      )}
      {/* F-S11: a notice only (the start refuses mainland China by the card); after a switch, of the new version. */}
      {shownVersion?.content && reachesMainland(p.audience, p.regions)
        && foreignVideo(snapshotVideoLinks(shownVersion.content), mainlandSites(videoSites.data ?? null)) && (
        <Alert variant="warning" data-testid="publication-mainland">
          <AlertDescription>{t('region.reviewNotice')}</AlertDescription>
        </Alert>
      )}
      {/* F-S10: the publication goes into the app's shelf of short videos (the card freezes it; after a switch, the new
          version's). */}
      {shownVersion?.content && cardVideoVertical(shownVersion.content) && (
        <Alert data-testid="publication-vertical">
          <AlertDescription>{t('region.verticalNotice')}</AlertDescription>
        </Alert>
      )}
      {/* F-S15: the pages of other sites the version frames: their content is the reviewer's to check. */}
      {shownVersion?.content && embeddedPages(shownVersion.content).length > 0 && (
        <Alert variant="warning" data-testid="publication-embedded">
          <AlertDescription className="flex flex-col gap-1">
            <span>{t('region.embeddedNotice')}</span>
            <ul className="list-disc pl-5">
              {embeddedPages(shownVersion.content).map((page) => (
                <li key={page} className="break-all"><a href={page} target="_blank" rel="noopener noreferrer"
                  className="underline underline-offset-2">{page}</a></li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      )}
      {/* Q127 F: an exposure video's own notices: mainland China cannot play it; it is a page of another site. */}
      {p.video && p.videoUrl && reachesMainland(p.audience, p.regions)
        && foreignVideo([p.videoUrl], mainlandSites(videoSites.data ?? null)) && (
        <Alert variant="warning" data-testid="video-review-mainland">
          <AlertDescription>{t('videoPublication.mainland')}</AlertDescription>
        </Alert>
      )}
      {p.video && videoKind(videoPlayer(p.videoUrl)) === 'page' && (
        <Alert variant="warning" data-testid="video-review-other-site">
          <AlertDescription>{t('videoPublication.otherSite')}</AlertDescription>
        </Alert>
      )}
      <Takedowns takedowns={takedowns} />
      {p.video
        ? <VideoSettings publication={p} figures={figures} finance={finance} />
        : (
          <>
            <Settings publication={p} tiers={tiers} quiz={quiz} finance={finance}
              shuffled={shownVersion?.content?.shuffled} />
            <Content versionId={versionId} version={version} />
          </>
        )}
      {others.length > 0 && (
        <Languages publication={p} others={others} content={shownVersion?.content} seen={seen} onSeen={(language, on) => setSeenLanguages((all) =>
          on ? [...all.filter((k) => k !== seenKey(language)), seenKey(language)] : all.filter((k) => k !== seenKey(language)))} />
      )}
      {/* By answer language: of what is answered only (an exposure video has no attempts). */}
      {!p.video && p.languages.length > 1 && <LanguageFiguresSection publicationId={p.publicationId} />}
      <Section title={t('publication.decision')} testId="publication-decision">{decision}</Section>
      {can(PERMISSION.contentWrite) && <AdminActions publication={p} processes={PUBLICATION_ADMIN} />}
      {/* Q48a: an operator's member takes it down with the operator's processes (headquarters' come first). */}
      {!can(PERMISSION.contentWrite) && can(PERMISSION.operatorUse) && (
        <AdminActions publication={p} processes={OPERATOR_TAKEDOWN} />
      )}
    </div>
  )
}

/** The running states an administrator may act on (the processes' `actsOn`; the server decides all the same). */
const RUNNING = ['SCHEDULED', 'LIVE', 'FUNDS_SHORT', 'PAUSED']

/** An operator's takedowns (Q48a): the same, through the operator's processes. */
const OPERATOR_TAKEDOWN = { pause: OPERATOR_PROCESS.pause, resume: OPERATOR_PROCESS.resume, end: OPERATOR_PROCESS.end,
  version: 1, operator: true } as const

type TakedownProcesses = { pause: string; resume: string; end: string; version: number; operator?: boolean }

/**
 * Taking a publication down (Q10b, review M2): links to the platform's process pages with the publication filled in,
 * where the administrator gives the reason (the sponsor reads it) and passes a second factor.
 */
function AdminActions({ publication, processes }: { publication: Publication; processes: TakedownProcesses }) {
  const { t } = useTranslation(EXTENSION_NAMESPACE)
  if (!RUNNING.includes(publication.status)) return null
  const adminPaused = publication.status === 'PAUSED' && publication.pausedBy === 'ADMIN'
  // An operator does not resume or end headquarters' takedown (the server refuses it): it is shown as such.
  const headquarters = !!processes.operator && adminPaused && !publication.takedownOperatorId
  if (headquarters) {
    return (
      <Section title={t('publication.admin')} testId="publication-admin">
        <p className="text-muted-foreground text-sm" data-testid="publication-admin-hq">{t('operator.takenDownByHq')}</p>
      </Section>
    )
  }
  const link = (name: string) =>
    `${paths.process(name, processes.version)}?${new URLSearchParams({ publicationId: publication.publicationId })}`
  return (
    <Section title={t('publication.admin')} testId="publication-admin">
      <p className="text-muted-foreground text-sm">{t('publication.adminHint')}</p>
      <div className="flex flex-wrap gap-4">
        {!adminPaused && (
          <Link to={link(processes.pause)} className={linkClass} data-testid="publication-admin-pause">
            {t('publication.adminPause')}
          </Link>
        )}
        {adminPaused && (
          <Link to={link(processes.resume)} className={linkClass} data-testid="publication-admin-resume">
            {t('publication.adminResume')}
          </Link>
        )}
        <Link to={link(processes.end)} className={linkClass} data-testid="publication-admin-end">
          {t('publication.adminEnd')}
        </Link>
      </div>
    </Section>
  )
}
