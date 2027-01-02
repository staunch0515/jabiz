import { ApiError } from '@jabiz/client'
import { Button, cn, ConfirmDialog, DateTimePicker, Input, Label, notify, Skeleton, Textarea } from '@jabiz/ui'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useCustomItems } from '../../criteria/api'
import { SectionOutline, type EditorSection, type SectionMark } from '../../editor/EditorSections'
import { SPONSOR } from '../../messages'
import { useMySponsor } from '../../profile/api'
import type { ContentLanguage } from '../../qb/api'
import { isComplete, type Condition } from '../../qb/audience'
import { noticeConsentProblem } from '../../qb/ConsentGate'
import { fieldProblem, problemText, violationText } from '../../qb/problems'
import { navigate } from '../../qb/router'
import { playSound } from '../../qb/sound'
import {
  AUDIENCES, conditionsQuery, countAudience, feeQuoteQuery, fundsCheckQuery, isStale, readConditions, readFeeQuote,
  readFundsCheck, readInvitationSummary, readPublication, REGIONS, saveConditions, submitPublication, type Audience,
  type AudienceCount, type Problem, type PublicationDetail, type PublicationKind,
} from '../api'
import { AudienceConditions, AudienceCountLine, conditionOrder, PillRadios, ruleKeyOf, useConditionLine,
} from '../AudienceConditions'
import { useCatalog } from '../conditionValues'
import { useAudienceLanguages } from '../draftSummaries'
import { publicationPath, publicationQuery, PUBLICATIONS_QUERY } from '../paths'
import { PlacementCountLine, PlacementField } from '../PlacementField'
import { LabelledProblems, loadingOf, useRegionLabel } from '../shared'
import { invitationSummaryQuery } from '../../scholars/invitations/api'
import { spaLink } from '../../shell/links'
import { invitationsPath } from '../../shell/paths'
import {
  checkVideoPublication, saveVideoPublication, VIDEO_CODE, VIDEO_LANGUAGES, VIDEO_LIMITS, videoFormOf, videoInputOf,
  wholeNumber, type Texts, type VideoForm, type VideoSaveInput, type VideoSaveOutput,
} from './api'
import { KindSection } from './KindSection'
import { VIDEO_SECTIONS, videoSectionOf, type VideoSection } from './sections'
import { PhonePreview } from './PhonePreview'
import { VideoField } from './VideoField'
import { ViewsFees } from './ViewsFees'
import './messages'

/** The pause in the changes after which the draft saves itself. */
const AUTOSAVE_MS = 1200

function refusalProblems(error: unknown): Pick<Problem, 'field' | 'message'>[] {
  if (error === undefined || error === null || isStale(error)) return []
  if (error instanceof ApiError && error.violations.length > 0) {
    return error.violations.map((v) => ({ field: v.field ?? null, message: violationText(v) }))
  }
  return [{ field: null, message: problemText(error) }]
}

/** One section of the page: always open (board V2); the one being worked in is outlined. */
function Card({ section, title, current, onCurrent, children }: { section: VideoSection; title: string
  current: boolean; onCurrent: () => void; children: ReactNode }) {
  const id = `section-${section}`
  return (
    <section id={id} aria-labelledby={`${id}-title`} data-testid={`editor-section-${section}`}
      data-current={current ? 'true' : 'false'} onFocusCapture={onCurrent} onPointerDownCapture={onCurrent}
      // The border is 2px wide whether current or not, so becoming current moves nothing.
      className={cn('bg-card scroll-mt-24 rounded-2xl border-2 px-5 pt-5 pb-5',
        current ? 'border-primary' : 'border-border')}>
      <h2 id={`${id}-title`} tabIndex={-1} className="mb-4 text-lg font-extrabold outline-none"
        data-testid={`tab-${section}`}>{title}</h2>
      <div className="flex flex-col gap-5">{children}</div>
    </section>
  )
}

/**
 * Q127 (boards V2, V2b, V2i): a video publication's draft — 「发布什么」, the video, its titles and lines in the three
 * languages, who can watch (the quiz publication's own fields and conditions), an optional end, and the Takers booked
 * with what that sets aside; then the check and 「提交审核」. Every change saves the whole draft after a pause
 * (`QB_VIDEO_PUBLICATION_SAVE`, with the revision the page last saw); a new draft is made by its first save and goes on
 * in this same editor at its own address.
 */
export function VideoPublicationEditor({ detail, stale, onStale, header, onOtherForm }: {
  /** The draft as read; null for a new one. */
  detail: PublicationDetail | null
  stale: boolean
  onStale: () => void
  header: (head: { revision: number; status: ReactNode; submit: ReactNode; name: string | null }) => ReactNode
  /** 「发布什么」 chose a quiz or a survey; `saved` says whether this draft exists. */
  onOtherForm: (kind: PublicationKind, saved: boolean) => void
}) {
  const { t, i18n } = useTranslation(SPONSOR)
  const queryClient = useQueryClient()
  const id = useId()
  const regionLabel = useRegionLabel()
  // A new draft's key once its first save answered: the page then gives the same draft as `detail`.
  const [createdId, setCreatedId] = useState<string | null>(null)
  const publicationId = detail?.publication.publicationId ?? createdId
  const [form, setForm] = useState<VideoForm>(() => videoFormOf(detail?.publication ?? null))
  const [revision, setRevision] = useState<number | null>(detail?.publication.revision ?? null)
  const [output, setOutput] = useState<VideoSaveOutput | null>(null)
  const [current, setCurrent] = useState<VideoSection>(detail ? 'views' : 'kind')
  const [dirty, setDirty] = useState(false)
  const edits = useRef(0)
  const [edited, setEdited] = useState(0)
  const [blocked, setBlocked] = useState(false)
  const [badEnd, setBadEnd] = useState(false)
  const [submitError, setSubmitError] = useState<unknown>(null)
  const [previewLanguage, setPreviewLanguage] = useState<ContentLanguage | null>(null)
  const touch = () => {
    edits.current += 1
    setEdited(edits.current)
    setDirty(true)
  }
  const set = <K extends keyof VideoForm>(field: K, value: VideoForm[K]) => {
    touch()
    setForm((f) => ({ ...f, [field]: value }))
  }
  const setText = (field: 'titles' | 'leads', language: ContentLanguage, value: string) => {
    touch()
    setForm((f) => ({ ...f, [field]: { ...f[field], [language]: value } as Texts }))
  }

  const savedConditions = useQuery({ queryKey: conditionsQuery(publicationId),
    queryFn: () => readConditions(publicationId!), enabled: publicationId !== null })
  const [editedConditions, setEditedConditions] = useState<Condition[] | null>(null)
  const conditions = editedConditions ?? savedConditions.data ?? []
  const customItems = useCustomItems()
  const catalog = useCatalog()
  const sponsor = useMySponsor()
  const conditionLine = useConditionLine(customItems.data)
  const audienceLanguages = useAudienceLanguages()
  const feeQuote = useQuery({ queryKey: feeQuoteQuery(publicationId), queryFn: () => readFeeQuote(publicationId!),
    enabled: publicationId !== null })

  const save = useMutation({
    mutationFn: async ({ input, criteria }: { input: VideoSaveInput; criteria: Condition[] | null; at: number }) => {
      const saved = await saveVideoPublication(input)
      setRevision(saved.revision)
      let rev = saved.revision
      if (criteria !== null) {
        // An invited publication takes its list: its conditions are cleared.
        const out = await saveConditions(saved.publicationId, rev, input.audience === 'INVITED' ? [] : criteria)
        rev = out.revision
      }
      return { ...saved, revision: rev }
    },
    onMutate: () => setSubmitError(null),
    onSuccess: async (saved, { input, criteria, at }) => {
      if (edits.current === at) setDirty(false)
      setRevision(saved.revision)
      setOutput(saved)
      // The video as the server copied it (its shape is the server's to tell); a later save keeps it.
      setForm((f) => (f.assetId === input.assetId ? { ...f, assetId: null, video: saved.video ?? f.video } : f))
      if (criteria !== null) {
        queryClient.setQueryData(conditionsQuery(saved.publicationId), input.audience === 'INVITED' ? [] : criteria)
        setEditedConditions((now) => (now === criteria ? null : now))
      }
      void queryClient.invalidateQueries({ queryKey: feeQuoteQuery(saved.publicationId) })
      if (!input.publicationId) {
        // The saved draft is read before its address opens, so this editor goes on with it without a blank between.
        await queryClient.fetchQuery({ queryKey: publicationQuery(saved.publicationId),
          queryFn: () => readPublication(saved.publicationId) }).catch(() => null)
        setCreatedId(saved.publicationId)
        navigate(publicationPath(saved.publicationId), { replace: true })
      }
      void queryClient.invalidateQueries({ queryKey: [...PUBLICATIONS_QUERY, 'count'] })
    },
    onError: (error) => {
      if (isStale(error)) onStale()
    },
  })

  /** Saves the whole draft when what is typed can be sent; marks what cannot (and says false). */
  const run = (): boolean => {
    const input = videoInputOf(form, publicationId, revision)
    const incomplete = form.audience === 'PUBLIC' && editedConditions?.some((condition) => !isComplete(condition))
    if (!input || badEnd || incomplete) {
      setBlocked(true)
      return false
    }
    setBlocked(false)
    save.mutate({ input, at: edits.current,
      criteria: editedConditions ?? (form.audience === 'INVITED' && conditions.length > 0 ? [] : null) })
    return true
  }

  useEffect(() => {
    if (!dirty || stale || save.isPending) return
    // A refused save is not tried again by itself: the next change tries it.
    if (save.isError && save.variables?.at === edits.current) return
    const timer = window.setTimeout(() => { run() }, AUTOSAVE_MS)
    return () => window.clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `run` reads this render's draft; a change renders again
  }, [edited, dirty, stale, save.isPending, save.isError])

  // What a save would refuse, read when the draft opens (without saving it), until a save says it itself.
  const check = useQuery({ queryKey: ['qb', 'publication-check', publicationId, 'video'],
    queryFn: () => checkVideoPublication(publicationId!), enabled: publicationId !== null && output === null })
  const latest = output ?? check.data ?? null
  const problems = latest?.problems ?? []
  const seconds = latest?.exposureSeconds ?? null
  const offered = VIDEO_LANGUAGES.filter((language) => form.titles[language].trim() !== '')

  const counted = useQuery({
    queryKey: ['qb', 'audience-count', publicationId, revision],
    queryFn: () => countAudience(publicationId!, conditionOrder(catalog.data, customItems.data, conditions)),
    enabled: publicationId !== null && form.audience === 'PUBLIC' && form.placement === 'FEED'
      && !savedConditions.isPending && !feeQuote.isPending && customItems.data !== undefined && catalog.data !== undefined,
  })
  const count: AudienceCount | null = counted.data ?? null
  const invited = useQuery({ queryKey: invitationSummaryQuery(publicationId ?? ''),
    queryFn: () => readInvitationSummary(publicationId!), enabled: publicationId !== null && form.audience === 'INVITED' })
  const funds = useQuery({ queryKey: fundsCheckQuery(publicationId, revision),
    queryFn: () => readFundsCheck(publicationId!), enabled: publicationId !== null, retry: false,
    placeholderData: (previous) => previous })

  // The conditions charged per day that the draft uses, by their names (the time's hint and the fee's line).
  const charged = feeQuote.data?.quote.enabled ?? false
  const billable = charged && form.audience === 'PUBLIC'
    ? (feeQuote.data?.rules ?? []).filter((rule) => rule.billable && rule.enabled !== false)
      .flatMap((rule) => conditions.filter((condition) => ruleKeyOf(condition.key) === rule.ruleKey))
      .map((condition) => conditionLine(condition).split(/[:：]/)[0])
    : []
  // Whether the end is required is the server's rule (`QB_PUBLICATION_END_REQUIRED`); until it has answered for what
  // is typed now, the page anticipates it from the charged conditions.
  const serverAsksEnd = problems.some((problem) => problem.code === VIDEO_CODE.endRequired)
  const endRequired = serverAsksEnd || billable.length > 0
  const endMissing = endRequired && form.endAt === ''

  const locked = stale
  const problemSections = new Set(problems.map((problem) => videoSectionOf(problem.field)))
  if (endMissing) problemSections.add('time')
  const fundsShort = funds.data !== undefined && !funds.data.enough && funds.data.total > 0
  if (fundsShort) problemSections.add('views')
  // What the funds check itself refuses (the operator has no price for an exposure video yet,
  // `QB_PUBLICATION_VIDEO_PRICE_MISSING`): said in the check's own row, in the server's words.
  const fundsRefused = funds.isError ? refusalProblems(funds.error) : []
  if (fundsRefused.length > 0) problemSections.add('views')
  const complete = latest !== null && problemSections.size === 0
  const markOf = (key: VideoSection): SectionMark => key === 'check' ? (complete ? 'done' : 'none')
    : key === 'kind' ? 'done' : problemSections.has(key) ? 'todo' : latest ? 'done' : 'none'
  const sections: (EditorSection & { key: VideoSection })[] = VIDEO_SECTIONS.map((key) => ({ key,
    title: t(`videoPub.sections.${key}`), mark: markOf(key) }))

  const ready = complete && !dirty && !save.isPending && funds.data !== undefined && !funds.isError
  const submit = () => {
    setSubmitError(null)
    return submitPublication(publicationId!, revision ?? 0).then(
      async (out) => {
        notify.success(out.status === 'PENDING_REVIEW' ? t('publishing.wizard.submitted') : t('publishing.wizard.published'))
        playSound('success')
        await queryClient.invalidateQueries({ queryKey: PUBLICATIONS_QUERY })
      },
      (error: unknown) => {
        if (isStale(error)) onStale()
        else {
          setSubmitError(error)
          void queryClient.invalidateQueries({ queryKey: ['qb', 'publication-funds'] })
        }
        noticeConsentProblem(queryClient, error)
      },
    )
  }
  // 「提交审核」 stays where it is and as wide in every state; it is greyed until the draft can be submitted, and the
  // sections marked 「!」 say why (board V2b).
  const submitControl = (testId: string) => (
    <ConfirmDialog title={t('publishing.wizard.submitTitle')} description={t('publishing.wizard.submitText')}
      confirmLabel={t('publishing.wizard.submitForReview')} cancelLabel={t('common.cancel')} onConfirm={submit}
      trigger={
        <Button type="button" className="h-11 px-5" disabled={stale || !ready} data-testid={testId}>
          {t('publishing.wizard.submitForReview')}
        </Button>
      } />
  )
  const status = publicationId && (
    <span className={cn('bg-muted inline-grid h-6 items-center rounded-full px-2.5 text-xs font-semibold',
      blocked ? 'text-warning' : 'text-muted-foreground')}>
      <span className="[grid-area:1/1]" role="status" data-testid="publication-saved-at">
        {save.isPending ? t('publishing.wizard.autosaving') : blocked ? t('publishing.wizard.notSaved')
          : dirty ? t('publishing.wizard.autosaving') : t('publishing.wizard.autosaved')}
      </span>
      {(['autosaved', 'autosaving', 'notSaved'] as const).map((key) => (
        <span key={key} aria-hidden className="invisible [grid-area:1/1]">{t(`publishing.wizard.${key}`)}</span>
      ))}
    </span>
  )

  const problemOf = (field: string) => (isStale(save.error) ? undefined : fieldProblem(save.error, field))
  const saveProblems = refusalProblems(save.error)
  const shown = previewLanguage && form.titles[previewLanguage].trim() !== '' ? previewLanguage
    : offered.find((language) => language === i18n.language.slice(0, 2)) ?? offered[0] ?? null
  const viewsTyped = wholeNumber(form.viewsPlanned)
  const name = offered[0] ? form.titles[offered[0]].trim() : null
  const goTo = (key: VideoSection) => {
    setCurrent(key)
    requestAnimationFrame(() => document.getElementById(`section-${key}-title`)?.focus({ preventScroll: true }))
  }
  const card = (section: VideoSection, children: ReactNode) => (
    <Card section={section} title={t(`videoPub.sections.${section}`)} current={current === section}
      onCurrent={() => setCurrent(section)}>{children}</Card>
  )

  return (
    <section className="flex flex-col gap-4" data-testid="video-publication-editor" data-section={current}>
      {header({ revision: revision ?? 0, status, submit: submitControl('publication-submit'), name })}
      <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[14rem_minmax(0,1fr)] lg:items-start
        xl:grid-cols-[14rem_minmax(0,1fr)_18.75rem]">
        <aside className="flex flex-col gap-4 lg:sticky lg:top-[calc(var(--qb-sticky-top,4rem)+1rem)]">
          <SectionOutline sections={sections} open={current} onOpen={(key) => goTo(key as VideoSection)} />
        </aside>
        <form noValidate className="flex min-w-0 flex-col gap-3" onSubmit={(event) => event.preventDefault()}>
          <KindSection kind="VIDEO" saved={publicationId !== null} disabled={locked}
            onChange={(kind) => onOtherForm(kind, false)} onOtherForm={(kind) => onOtherForm(kind, true)} />

          {card('video', (
            <VideoField video={form.video} disabled={locked} problem={problemOf('assetId')}
              name={name} onPick={(asset) => {
                touch()
                setForm((f) => ({ ...f, assetId: asset.assetId, video: { url: asset.url ?? '',
                  durationSec: asset.durationSec, vertical: asset.vertical ?? null, assetId: asset.assetId } }))
              }} />
          ))}

          {card('titles', (
            <>
              <div className="flex flex-col gap-3">
                {VIDEO_LANGUAGES.map((language) => (
                  <div key={language} className="grid grid-cols-[4.5rem_minmax(0,1fr)] items-center gap-3">
                    <Label htmlFor={`${id}-title-${language}`} lang={language}
                      aria-label={t('videoPub.titles.title', { language: t(`videoPub.languageNames.${language}`) })}>
                      {t(`videoPub.languages.${language}`)}</Label>
                    <Input id={`${id}-title-${language}`} value={form.titles[language]} lang={language}
                      maxLength={VIDEO_LIMITS.title} autoComplete="off" disabled={locked} className="h-10"
                      data-testid={`video-title-${language}`} onFocus={() => setPreviewLanguage(language)}
                      onChange={(event) => setText('titles', language, event.target.value)} />
                  </div>
                ))}
                {problemOf('titles') && <p className="text-destructive text-sm">{problemOf('titles')}</p>}
                <p className="text-muted-foreground text-sm">{t('videoPub.titles.hint')}</p>
              </div>
              <div className="flex flex-col gap-3">
                <h3 className="text-base font-extrabold">{t('videoPub.titles.leads')}</h3>
                {VIDEO_LANGUAGES.map((language) => (
                  <div key={language} className="grid grid-cols-[4.5rem_minmax(0,1fr)] items-start gap-3">
                    <Label htmlFor={`${id}-lead-${language}`} lang={language} className="pt-2.5"
                      aria-label={t('videoPub.titles.lead', { language: t(`videoPub.languageNames.${language}`) })}>
                      {t(`videoPub.languages.${language}`)}</Label>
                    <Textarea id={`${id}-lead-${language}`} value={form.leads[language]} lang={language} rows={2}
                      maxLength={VIDEO_LIMITS.lead} disabled={locked} className="resize-none"
                      data-testid={`video-lead-${language}`} onFocus={() => setPreviewLanguage(language)}
                      onChange={(event) => setText('leads', language, event.target.value)} />
                  </div>
                ))}
                {problemOf('leads') && <p className="text-destructive text-sm">{problemOf('leads')}</p>}
                <p className="text-muted-foreground text-sm">{t('videoPub.titles.leadsHint')}</p>
              </div>
            </>
          ))}

          {card('audience', (
            <>
              <div className="flex flex-col gap-2">
                {/* Board V2i: for invited people only, neither place applies; the rows stay, greyed, and the line under
                    them is there in both cases, so choosing changes no height. */}
                <PlacementField value={form.placement} disabled={locked || form.audience === 'INVITED'}
                  onChange={(placement) => set('placement', placement)} />
                <p className="text-muted-foreground text-sm" data-testid="video-placement-note">
                  {t(form.audience === 'INVITED' ? 'videoPub.audience.placementOff' : 'videoPub.audience.placementOn')}
                </p>
              </div>
              <div className="flex flex-col gap-3">
                <h3 className="text-base font-extrabold">{t('videoPub.audience.who')}</h3>
                <PillRadios label={t('videoPub.audience.who')} value={form.audience} disabled={locked}
                  testId="publication-audience"
                  options={AUDIENCES.map((audience) => ({ value: audience, label: t(`publishing.audience.scopes.${audience}`) }))}
                  onChange={(value) => set('audience', value as Audience)} />
                {problemOf('audience') && <p className="text-destructive text-sm">{problemOf('audience')}</p>}
              </div>
              {form.audience === 'PUBLIC' ? (
                <div className="flex flex-col gap-4" data-testid="publication-conditions">
                  <p className="text-muted-foreground text-sm">{t('videoPub.audience.intro')}</p>
                  {publicationId && savedConditions.isPending
                    ? <Skeleton className="h-24 w-full" />
                    : <AudienceConditions value={conditions} disabled={locked} rules={feeQuote.data?.rules}
                      regions={{ value: form.regions, options: REGIONS, label: regionLabel, problem: problemOf('regions'),
                        onChange: (regions) => set('regions', regions) }}
                      items={customItems.data} steps={count?.steps} reached={count?.reached}
                      sponsorName={sponsor.data?.company}
                      countLine={publicationId
                        ? <PlacementCountLine placement={form.placement} count={<AudienceCountLine
                          label={audienceLanguages.countNow(offered)} count={count}
                          pending={counted.isFetching || dirty || save.isPending}
                          failed={counted.isError || (customItems.isError && customItems.data === undefined)}
                          onRetry={() => {
                            if (customItems.isError) void customItems.refetch()
                            void counted.refetch()
                          }} />} /> : undefined}
                      charged={charged} onChange={(next) => {
                        setEditedConditions(next)
                        touch()
                      }} />}
                </div>
              ) : (
                <div className="flex flex-col gap-3" data-testid="video-invited">
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border px-[18px] py-3.5">
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <span className="font-bold">{t('videoPub.audience.list')}</span>
                      <span className="text-muted-foreground text-sm" data-testid="video-invited-counts">
                        {!publicationId ? t('videoPub.audience.listAfterSave')
                          : invited.data ? t('videoPub.audience.listCounts', { total: invited.data.total,
                            unsent: invited.data.added, sent: invited.data.sent, started: invited.data.started,
                            viewed: invited.data.answered })
                            : <Skeleton className="inline-block h-3.5 w-64 align-middle" />}
                      </span>
                    </div>
                    {publicationId && spaLink(invitationsPath(publicationId), {
                      'data-testid': 'video-invited-manage',
                      className: 'hover:bg-accent focus-visible:ring-ring inline-flex h-10 items-center rounded-full '
                        + 'border px-4 text-[0.9375rem] font-bold outline-none focus-visible:ring-2',
                      children: t('videoPub.audience.manage'),
                    })}
                  </div>
                  <p className="text-muted-foreground text-sm">{t('videoPub.audience.invitedNote')}</p>
                </div>
              )}
            </>
          ))}

          {card('time', (
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
                <span className="flex items-center gap-3">
                  <span className="text-[0.9375rem] font-bold">{t('videoPub.time.start')}</span>
                  <span className="flex h-10 items-center rounded-lg border px-3 text-[0.9375rem]"
                    data-testid="video-start">{t('videoPub.time.startValue')}</span>
                </span>
                <span className="flex items-center gap-3">
                  <Label htmlFor={`${id}-end`} className="text-[0.9375rem] font-bold" data-testid="video-end-label">
                    {t(endRequired ? 'videoPub.time.endRequired' : 'videoPub.time.endOptional')}</Label>
                  <DateTimePicker id={`${id}-end`} value={form.endAt} clearable disabled={locked}
                    aria-invalid={endMissing || problemOf('endAt') ? true : undefined}
                    aria-describedby={`${id}-end-hint`} data-testid="publication-end"
                    onInvalidChange={setBadEnd} onChange={(value) => set('endAt', value ?? '')} />
                </span>
              </div>
              {/* One line in every case: optional, required and filled, required and missing (board V2b). */}
              <p id={`${id}-end-hint`} data-testid="video-end-hint"
                className={cn('text-sm', endMissing || problemOf('endAt') ? 'text-warning' : 'text-muted-foreground')}>
                {problemOf('endAt') ?? (endMissing
                  ? billable.length > 0 ? t('videoPub.time.hintMissing', { items: billable.join(t('rows.publication.itemsJoin')) })
                    : t('videoPub.time.hintMissingPlain')
                  : t(endRequired ? 'videoPub.time.hintRequired' : 'videoPub.time.hintOptional'))}
              </p>
            </div>
          ))}

          {card('views', (
            <ViewsFees id={id} value={form.viewsPlanned} disabled={locked} seconds={seconds}
              onChange={(value) => set('viewsPlanned', value)} problem={problemOf('viewsPlanned')}
              planned={viewsTyped !== null && !Number.isNaN(viewsTyped) ? viewsTyped : null}
              typedWrong={Number.isNaN(viewsTyped)}
              funds={publicationId ? { data: funds.data, failed: funds.isError,
                stale: dirty || save.isPending || funds.isFetching } : null}
              billable={billable} endMissing={endMissing}
              reach={form.audience === 'INVITED'
                ? { kind: 'invited', total: invited.data?.total ?? null }
                : form.placement === 'LINK_ONLY' ? { kind: 'linkOnly' }
                  : { kind: 'count', count, pending: loadingOf(counted) }} />
          ))}

          {card('check', (
            <div className="flex flex-col gap-4" data-testid="video-check">
              {!latest ? (
                <p className="text-muted-foreground text-sm" role="status">
                  {publicationId ? t('videoPub.check.loading') : t('videoPub.views.afterSave')}</p>
              ) : complete ? (
                <p className="font-bold" data-testid="video-check-ready">{t('videoPub.check.ready')}</p>
              ) : (
                <div className="flex flex-col gap-2">
                  <p className="font-bold">{t('videoPub.check.todo')}</p>
                  <ul className="flex flex-col gap-1.5" data-testid="video-check-todo">
                    {VIDEO_SECTIONS.filter((key) => problemSections.has(key)).map((key) => (
                      <li key={key}>
                        <a href={`#section-${key}`} data-testid={`video-check-${key}`}
                          className="hover:bg-accent/40 focus-visible:ring-ring flex min-h-10 items-center justify-between
                            gap-3 rounded-lg border px-3 py-2 text-[0.9375rem] outline-none focus-visible:ring-2"
                          onClick={() => goTo(key === 'check' ? 'views' : key)}>
                          <span className="font-bold">{t(`videoPub.sections.${key === 'check' ? 'views' : key}`)}</span>
                          <span className="text-warning min-w-0 text-right text-sm">
                            {problems.filter((problem) => videoSectionOf(problem.field) === key)
                              .map((problem) => problem.message).join(' ')
                              || (key === 'time' ? t('videoPub.time.hintMissingPlain')
                                : key === 'views' && fundsRefused.length > 0
                                  ? fundsRefused.map((problem) => problem.message).join(' ')
                                : key === 'views' && funds.data ? t('publishing.funds.shortfall',
                                  { amount: funds.data.shortfall.toLocaleString(i18n.language) }) : '')}
                          </span>
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {saveProblems.length > 0 && (
                <div className="flex flex-col gap-2" role="alert">
                  <p className="text-sm font-medium">{t('publishing.wizard.refused')}</p>
                  <LabelledProblems problems={saveProblems} testId="publication-save-problems" />
                </div>
              )}
              {refusalProblems(submitError).length > 0 && (
                <div className="flex flex-col gap-2" role="alert">
                  <p className="text-sm font-medium">{t('videoPub.check.refused')}</p>
                  <LabelledProblems problems={refusalProblems(submitError)} testId="publication-submit-problems" />
                </div>
              )}
              <div className="flex justify-end">{submitControl('publication-check-submit')}</div>
            </div>
          ))}
        </form>
        <div data-testid="video-preview-aside"
          className="lg:col-start-2 xl:sticky xl:col-start-auto xl:top-[calc(var(--qb-sticky-top,4rem)+1rem)]">
          <PhonePreview sponsor={sponsor.data?.company ?? null} language={shown}
            title={shown ? form.titles[shown] : ''} lead={shown ? form.leads[shown] : ''}
            vertical={form.video?.vertical ?? null} />
        </div>
      </div>
    </section>
  )
}
