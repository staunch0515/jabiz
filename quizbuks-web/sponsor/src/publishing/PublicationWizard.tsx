import { ApiError } from '@jabiz/client'
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Button,
  Combobox,
  cn,
  ConfirmDialog,
  DateTimePicker,
  Input,
  Label,
  MoneyInput,
  notify,
  RadioGroup,
  RadioGroupItem,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  Switch,
  Textarea,
} from '@jabiz/ui'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { RefreshCw } from 'lucide-react'
import { SectionCard, SectionOutline, type EditorSection, type SectionMark } from '../editor/EditorSections'
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { DIFFICULTIES, readVersions, searchQuizzes, type Difficulty } from '../content/api'
import { QUIZZES_QUERY, quizPath, versionsQuery } from '../content/paths'
import { SPONSOR } from '../messages'
import { ShownAtTip, type ShownField } from '../content/ShownAt'
import { FileField } from '../content/editing'
import { formatKudos, kudosName } from '../qb/kudos'
import { noticeConsentProblem } from '../qb/ConsentGate'
import { fieldProblem, problemText, violationText } from '../qb/problems'
import { Link, navigate } from '../qb/router'
import { WALLET_PATH } from '../wallet/api'
import type { Condition } from '../qb/audience'
import { AudienceConditions, AudienceCountLine, AudienceFeePanel, conditionOrder, PillRadios, ruleKeyOf,
  useConditionLine } from './AudienceConditions'
import { useMySponsor } from '../profile/api'
import { missingItems, useMissingText } from './missing'
import { seenInLanguages, useAudienceLanguages, useDraftSummaries, type SummaryFacts } from './draftSummaries'
import { CheckSection } from './CheckSection'
import { useCustomItems } from '../criteria/api'
import { FundsPanel } from './FundsPanel'
import { LinkOnlyFeeRows, PlacementCountLine, PlacementField } from './PlacementField'
import { PUBLISHING_CODE } from './ids'
import { LanguagesFields, offeredLanguages, useTranslationsLeft } from './LanguagesFields'
import { EditorLanguageProvider, useEditorLanguage } from '../editor/EditorLanguage'
import { StartPagePanel } from './StartPagePanel'
import { useRewardSettings } from './useRewardSettings'
import { ReferralFields } from './ReferralFields'
import {
  asSurvey,
  checkPublication,
  searchPublications,
  conditionsQuery,
  countAudience,
  feeQuoteQuery,
  readFeeQuote,
  readConditions,
  saveConditions,
  formOf,
  inputOf,
  isStale,
  PUBLISHING_LIMITS,
  REDEEM_DESCRIPTION_LENGTH,
  PRIZE_NAME_LENGTH,
  namedPrizeMethod,
  DIGITAL_CONTENT_LENGTH,
  DIGITAL_DELIVERIES,
  DIGITAL_DESCRIPTION_LENGTH,
  REGIONS,
  savePublication,
  setPublicationTopics,
  NO_TOPIC_CHANGES,
  type TopicChanges,
  submitPublication,
  surveyReward,
  AUDIENCES,
  type Audience,
  type AudienceCount,
  type DigitalDelivery,
  type FormErrors,
  type Problem,
  readPublication,
  type PublicationDetail,
  type PublicationForm,
  type RewardMethod,
  type SaveInput,
  type SaveOutput,
} from './api'
import { publicationPath, publicationQuery, PUBLICATIONS_QUERY } from './paths'
import { LabelledProblems, loadingOf, SummaryPlaceholder, useDebounced, useDigitalDeliveryLabel,
  useRegionLabel, useRegionsKnown, useRewardMethodLabel, useVersionOf, MainlandNotice, reachesMainland,
  timeLimitText } from './shared'
import { joinDots, useVersionName, versionNo } from './naming'
import { TiersEditor } from './TiersEditor'
import { playSound } from '../qb/sound'
import { BenefitPurchaseField } from '../benefits/BenefitPurchaseField'
import { PRIZE_METHODS, type Asset, type PrizeMethod } from '../assets/api'
import { useAssetCopy } from '../assets/copy'
import { LibraryActions, type StoredContent } from '../assets/LibraryActions'
import { contentLanguageOf } from '../qb/api'
import { PublicationTopicsField } from '../topics/PublicationTopicsField'
import { setPublicationSharedVideo } from '../sharedvideos/api'
import { NodeField } from './NodeField'
import { DRAFT_SECTIONS, sectionOfField, type DraftSection } from './sections'
import { bindableOriginal, readBindableNodes } from '../qb/tree/api'
import { SharedVideoField, sharedVideoForeign, useSharedVideo } from '../sharedvideos/SharedVideoField'
import { WithTip } from '../infotip/InfoTip'

export { DRAFT_SECTIONS, SECTION_OF_STEP, sectionOfField, type DraftSection } from './sections'

/** What of a prize the library copies (F-C1): the method and the fields of that method, compared before naming it. */
function prizeShape(form: Pick<PublicationForm, 'rewardMethod' | 'redeemDescription' | 'digitalDescription'
  | 'digitalDelivery' | 'digitalSendDays'>) {
  switch (form.rewardMethod) {
    case 'OFFLINE_REDEEM':
      return { method: form.rewardMethod, text: form.redeemDescription }
    case 'DIGITAL_PRIZE':
      return { method: form.rewardMethod, text: form.digitalDescription, delivery: form.digitalDelivery,
        days: form.digitalDelivery === 'SPONSOR_SENT' ? form.digitalSendDays : '' }
    default:
      return { method: form.rewardMethod }
  }
}

/** The form's fields a prize card fills. */
function prizeOf(asset: Asset): Pick<PublicationForm, 'rewardMethod' | 'redeemDescription' | 'digitalDescription'
  | 'digitalDelivery' | 'digitalSendDays'> | null {
  const method = asset.prizeMethod
  if (!method) return null
  return {
    rewardMethod: method,
    redeemDescription: method === 'OFFLINE_REDEEM' ? asset.prizeDescription ?? '' : '',
    digitalDescription: method === 'DIGITAL_PRIZE' ? asset.prizeDescription ?? '' : '',
    digitalDelivery: method === 'DIGITAL_PRIZE' ? asset.digitalDelivery : null,
    digitalSendDays: asset.digitalSendDays != null ? String(asset.digitalSendDays) : '',
  }
}

/** A field with its label, hint and problem, the problem tied to it by `aria-describedby`. */
/**
 * F-S7: the draw by difficulty: whether each taker gets a number of questions of each difficulty instead of k of all
 * of them, and how many of each (with how many the version has; every question needs one).
 */
function DifficultyDraw({ form, counts, questionCount, total, disabled, problemOf, onMode, onQuota }: {
  form: PublicationForm
  counts: Record<Difficulty, number> | null
  questionCount: number | null
  total: number
  disabled: boolean
  problemOf: (field: string) => string | undefined
  onMode: (on: boolean) => void
  onQuota: (level: Difficulty, value: string) => void
}) {
  const { t } = useTranslation(SPONSOR)
  const id = useId()
  const unset = counts && questionCount !== null
    ? questionCount - DIFFICULTIES.reduce((sum, level) => sum + counts[level], 0) : 0
  return (
    <div className="flex flex-col gap-3 md:col-span-2" data-testid="publication-difficulty-draw">
      <div className="flex items-center gap-3">
        <Switch id={`${id}-mode`} checked={form.byDifficulty} disabled={disabled} aria-describedby={`${id}-mode-hint`}
          data-testid="publication-by-difficulty" onCheckedChange={onMode} />
        <Label htmlFor={`${id}-mode`}>{t('publishing.field.byDifficulty')}</Label>
      </div>
      <p id={`${id}-mode-hint`} className="text-muted-foreground text-sm">{t('publishing.field.byDifficultyHint')}</p>
      {problemOf('pickByDifficulty') && <p className="text-destructive text-sm">{problemOf('pickByDifficulty')}</p>}
      {form.byDifficulty && (
        <>
          {unset > 0 && (
            <p className="text-warning text-sm" data-testid="publication-difficulty-unset">
              {t('publishing.field.difficultyUnset', { count: unset })}
            </p>
          )}
          <div className="grid gap-4 sm:grid-cols-3">
            {DIFFICULTIES.map((level) => (
              <Field key={level} id={`${id}-${level}`} problem={problemOf(`pickByDifficulty.${level}`)}
                label={t('publishing.field.quota', { level: t(`difficulty.levels.${level}`) })}
                hint={counts ? t('publishing.field.quotaHint', { available: counts[level] }) : undefined}>
                {(aria) => (
                  <Input {...aria} inputMode="numeric" value={form.quotas[level]} autoComplete="off" disabled={disabled}
                    data-testid={`publication-quota-${level}`} onChange={(event) => onQuota(level, event.target.value)} />
                )}
              </Field>
            ))}
          </div>
          <p className="text-sm" role="status" data-testid="publication-quota-total">
            {t('publishing.field.quotaTotal', { total })}
          </p>
        </>
      )}
    </div>
  )
}

function Field({ id, label, hint, note, required = false, problem, shown, children }: {
  id: string
  label: ReactNode
  hint?: ReactNode
  /** A second line under the hint (S11r: why the field is required). */
  note?: ReactNode
  /** S11r: the field must be filled before submitting, marked * after the label (the control says it to readers). */
  required?: boolean
  problem?: string
  /** Where takers see the field (Q34b). */
  shown?: ShownField
  children: (aria: { id: string; 'aria-invalid'?: true; 'aria-describedby'?: string }) => ReactNode
}) {
  const describedBy = problem ? `${id}-error` : undefined
  const name = (
    <Label htmlFor={id}>
      {label}
      {required && <span aria-hidden className="text-destructive" data-testid={`${id}-required`}>*</span>}
    </Label>
  )
  return (
    <div className="flex flex-col gap-2">
      {/* S0i: the field's hint (and S11r's why-required note) behind an ⓘ after its name, outside the label;
          S11 (4277): where Takers see it too. */}
      {hint || note || shown ? (
        <WithTip label={typeof label === 'string' ? label : undefined} testId={`${id}-hint`}
          tip={<>{hint}{note && <>{typeof hint === 'string' && /[.!?]$/.test(hint) && ' '}
            <span data-testid={`${id}-note`}>{note}</span></>}
            {shown && <ShownAtTip field={shown} />}</>}>
          {name}
        </WithTip>
      ) : name}
      {children({ id, 'aria-invalid': problem ? true : undefined, 'aria-describedby': describedBy })}
      {problem && <p id={`${id}-error`} className="text-destructive text-sm">{problem}</p>}
    </div>
  )
}

/** The server's rule code of an unpaid platform invoice (backend `fee.FeeCodes`, Q87). */
const FEE_UNPAID = 'QB_FEE_UNPAID'
/** The pause in the changes after which the draft saves itself (Q119p). */
const AUTOSAVE_MS = 1200

/** Whether a refusal carries the rule. */
function hasRule(error: unknown, ruleCode: string): boolean {
  return error instanceof ApiError && error.violations.some((v) => v.ruleCode === ruleCode)
}

/** A refusal's violations as problems (field and message), or its one text. */
function refusalProblems(error: unknown): Pick<Problem, 'field' | 'message'>[] {
  if (error === undefined || error === null || isStale(error)) return []
  if (error instanceof ApiError && error.violations.length > 0) {
    return error.violations.map((v) => ({ field: v.field ?? null, message: violationText(v) }))
  }
  return [{ field: null, message: problemText(error) }]
}

/**
 * The four steps of a draft publication (M-30, M-32, M-33): the quiz version and name; the time, marks, reward
 * tiers and money; who it is for (Q47: public in regions or invited, and the matching conditions on the takers'
 * profiles, with their rounded count); then everything at once with every problem submitting would be refused for (the save's
 * output) and "Submit". Each "Save and continue" saves the whole draft (`QB_PUBLICATION_SAVE`, with the revision the
 * page last saw); a draft may be incomplete. A new publication is created by its first save and opened at its address.
 * A survey's (Q12) asks for its one reward instead of a pass mark and tiers.
 */
/** The field being typed in, and its selection, as the new draft's wizard went. */
type CarriedFocus = { testId: string; start: number | null; end: number | null }

/**
 * What a new draft's wizard hands to the saved draft's: the page opens the saved draft at its own address (a new
 * wizard). The form as typed while the first save ran (null when nothing changed since), which the new wizard starts
 * from instead of the draft as saved, so nothing typed meanwhile is lost (and saves it); and the field typed in, which
 * the new wizard focuses with the same selection, so what is typed while the page changes goes on into it (S-2, CI
 * 「Access draft」).
 */
const carriedForms = new Map<string, { form: PublicationForm | null; focus: CarriedFocus | null }>()

function carry(publicationId: string, change: Partial<{ form: PublicationForm | null; focus: CarriedFocus | null }>) {
  carriedForms.set(publicationId, { form: null, focus: null, ...carriedForms.get(publicationId), ...change })
}

/** The focused field within a wizard, if it is one a later wizard draws with the same test id. */
function focusWithin(root: HTMLElement | null): CarriedFocus | null {
  const field = document.activeElement
  if (!root || !(field instanceof HTMLElement) || !root.contains(field)) return null
  const testId = field.dataset.testid
  if (!testId) return null
  const text = field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement ? field : null
  let start: number | null = null
  let end: number | null = null
  try {
    start = text?.selectionStart ?? null
    end = text?.selectionEnd ?? null
  } catch {
    // An input without a selection (a number, a checkbox): focus alone.
  }
  return { testId, start, end }
}

export function PublicationWizard({ detail, initialSection, onStale, stale, header }: {
  /** The draft as read; null for a new publication. */
  detail: PublicationDetail | null
  /** The section open first (the quiz's for a new one). */
  initialSection: DraftSection
  /** The publication changed elsewhere: the page holds edits until reloaded. */
  onStale: () => void
  stale: boolean
  /**
   * The page's heading (Q119p, S11): given the revision the wizard last saw, the line of what is saved
   * (「草稿 · 已自动保存」) and 「提交审核」.
   */
  header: (head: { revision: number; status: ReactNode; submit: ReactNode }) => ReactNode
}) {
  const { t, i18n } = useTranslation(SPONSOR)
  const versionName = useVersionName()
  const queryClient = useQueryClient()
  const id = useId()
  const regionLabel = useRegionLabel()
  const regionsKnown = useRegionsKnown()
  const publicationId = detail?.publication.publicationId ?? null
  const [carried] = useState(() => (publicationId ? carriedForms.get(publicationId)?.form ?? null : null))
  const root = useRef<HTMLElement>(null)
  const [form, setForm] = useState<PublicationForm>(() => carried ?? formOf(detail))
  const formNow = useRef(form)
  // Q119c: one section open at a time; what was typed is saved when it closes.
  const [open, setOpen] = useState<DraftSection | null>(initialSection)
  const [dirty, setDirty] = useState(carried !== null)
  // Q119p (S11 「草稿 · 已自动保存」): every change counts; a save clears "dirty" only if nothing changed while it ran,
  // and the next save follows a pause in the typing.
  const edits = useRef(0)
  const [edited, setEdited] = useState(0)
  // A new draft once its first save answered (its id, and the change count it saved): until the page opens the saved
  // draft, every change is carried there too, as typing goes on while the list is read again (Q119w, CI 「Access draft」).
  const created = useRef<{ publicationId: string; at: number } | null>(null)
  useLayoutEffect(() => {
    formNow.current = form
    const made = created.current
    if (made && edits.current !== made.at) carry(made.publicationId, { form })
  })
  // As the new draft's wizard goes (its fields still in the page), the field typed in goes with it; the saved draft's
  // wizard focuses it in the same commit, so no keystroke falls between the two.
  useLayoutEffect(() => () => {
    const made = created.current
    if (made) carry(made.publicationId, { focus: focusWithin(root.current) })
  }, [])
  useLayoutEffect(() => {
    const entry = publicationId ? carriedForms.get(publicationId) : undefined
    const focus = entry?.focus
    if (!publicationId || !entry || !focus) return
    // Once: a later visit of the draft opens as usual.
    carry(publicationId, { focus: null })
    const field = root.current?.querySelector<HTMLElement>(`[data-testid="${CSS.escape(focus.testId)}"]`)
    if (!field) return
    field.focus({ preventScroll: true })
    if ((field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) && focus.start !== null
      && focus.end !== null) {
      try {
        field.setSelectionRange(focus.start, focus.end)
      } catch {
        // A field without a selection.
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- on mount only
  }, [])
  const touch = () => {
    edits.current += 1
    setEdited(edits.current)
    setDirty(true)
  }
  // A change that cannot be sent yet (a field typed wrong, a condition without a value): marked, not saved.
  const [blocked, setBlocked] = useState(false)
  // After "save and go on", the focus moves to the heading of the section opened (the button pressed is gone).
  const focusOpened = useRef(false)
  useEffect(() => {
    if (!focusOpened.current || !open) return
    focusOpened.current = false
    document.querySelector<HTMLElement>(`[data-testid="tab-${open}"]`)?.focus()
  }, [open])
  const [typed, setTyped] = useState<FormErrors>({})
  const [badTimes, setBadTimes] = useState({ startAt: false, endAt: false })
  const [output, setOutput] = useState<SaveOutput | null>(null)
  const [submitError, setSubmitError] = useState<unknown>(null)
  // The revision the page knows: the one read, then each of its own saves'.
  const [revision, setRevision] = useState<number | null>(detail?.publication.revision ?? null)
  // Q47: the matching conditions, saved with each save of the draft once changed (their own process).
  const savedConditions = useQuery({
    queryKey: conditionsQuery(publicationId),
    queryFn: () => readConditions(publicationId!),
    enabled: publicationId !== null,
  })
  const [editedConditions, setEditedConditions] = useState<Condition[] | null>(null)
  const conditions = editedConditions ?? savedConditions.data ?? []
  // Q119d: the Sponsor's custom items, which the conditions may use.
  const customItems = useCustomItems()
  const sponsor = useMySponsor()
  const conditionLine = useConditionLine(customItems.data)
  const summariesOf = useDraftSummaries()
  const audienceLanguages = useAudienceLanguages()
  const missingText = useMissingText()
  // Q47c: the rules' states and prices, and the fee of what is saved (read again after each save).
  const feeQuote = useQuery({
    queryKey: feeQuoteQuery(publicationId),
    queryFn: () => readFeeQuote(publicationId!),
    enabled: publicationId !== null,
  })
  // F-S9: the changes of the version's topics, saved with each save of the draft once changed (their own process,
  // last), as the page last saved or read them.
  const [savedTopics, setSavedTopics] = useState<TopicChanges>(detail?.publication.topicChanges ?? NO_TOPIC_CHANGES)
  const [editedTopics, setEditedTopics] = useState<TopicChanges | null>(null)
  const topicChanges = editedTopics ?? savedTopics
  // F-S12: the shared video picked (undefined: unchanged since the page read or saved it), saved last with the draft.
  const [savedShared, setSavedShared] = useState<string | null>(detail?.publication.sharedVideoId ?? null)
  const [editedShared, setEditedShared] = useState<string | null | undefined>(undefined)
  const sharedVideoId = editedShared !== undefined ? editedShared : savedShared
  const sharedVideo = useSharedVideo(sharedVideoId)


  const [quizSearch, setQuizSearch] = useState('')
  const q = useDebounced(quizSearch, 300)
  // A new search keeps the previous choices until its answer comes (the list never empties into a spinner while
  // typing, which also left the open listbox without options); only the first search shows one.
  const quizzes = useQuery({
    queryKey: [...QUIZZES_QUERY, 'choices', q],
    queryFn: () => searchQuizzes({ q, offset: 0, limit: 20 }),
    placeholderData: keepPreviousData,
  })
  const { versions, version } = useVersionOf(form.quizId, form.versionId)
  // F-S11: the shared video counts for mainland China as the quiz's own videos do.
  const foreignVideo = !!version?.foreignVideo || (sharedVideoId !== null && sharedVideoForeign(sharedVideo.data))
  // Q81: a pick of k equal-point questions scores k times the points; the server decides (SaveOutput.fullScore),
  // the page only anticipates it for the hints when the version's points are all the same.
  // F-S7: a draw by difficulty gives each taker the sum of its counts.
  const quotaTotal = DIFFICULTIES.reduce((sum, level) => sum + (Number(form.quotas[level]) || 0), 0)
  const pick = form.byDifficulty ? (quotaTotal > 0 ? quotaTotal : null)
    : form.pickCount.trim() === '' ? null : Number(form.pickCount)
  const points = version && version.questionCount > 0 && version.fullScore % version.questionCount === 0
    ? version.fullScore / version.questionCount : null
  const fullScore = version && pick !== null && points !== null && Number.isInteger(pick) && pick >= 1
    && pick < version.questionCount ? pick * points
    : version?.fullScore ?? output?.fullScore ?? detail?.publication.fullScore ?? null
  const quizTitle = version?.title ?? versions.data?.[0]?.title
    ?? quizzes.data?.items.find((quiz) => quiz.quizId === form.quizId)?.title ?? null
  const bindable = useQuery({ queryKey: ['qb', 'tree-bindable-nodes'], queryFn: readBindableNodes })
  // A survey (Q12) has one reward for a complete response: the page builds its pass mark and tiers.
  const survey = (version?.kind ?? quizzes.data?.items.find((quiz) => quiz.quizId === form.quizId)?.kind) === 'SURVEY'

  // Q22: the methods an administrator allowed this sponsor; the choice is shown only when there is one to make.
  const settings = useRewardSettings()
  const allowed = settings.data?.methods
  const methodLabel = useRewardMethodLabel()
  const deliveryLabel = useDigitalDeliveryLabel()
  const methodChoices: RewardMethod[] = allowed ?? ['PLATFORM']
  // A method no longer allowed (a new draft's default, or a draft saved while the platform's Kudos was allowed) is
  // replaced by the first allowed one, for every draft: the choice is on the policy step, and a save from the first
  // page would otherwise send a method the server refuses with nothing on that page to change it.
  const rewardMethod: RewardMethod = allowed && allowed.length > 0 && !allowed.includes(form.rewardMethod)
    ? allowed[0] : form.rewardMethod
  const showMethods = methodChoices.length > 1 || !methodChoices.includes(rewardMethod)

  // F-C1: the parts chosen from Media & texts (or saved to it) name their asset with the next save while unchanged.
  const coverCopy = useAssetCopy<string | null>()
  const redeemCopy = useAssetCopy<string>()
  const digitalCopy = useAssetCopy<string>()
  const prizeCopy = useAssetCopy<ReturnType<typeof prizeShape>>()
  const referralCopy = useAssetCopy<string>()
  const baseLanguage = form.languages[0] ?? contentLanguageOf(i18n.language)
  // S11: the head's language switch — the version's base (where the texts are typed) first, then the others offered.
  const translationsLeft = useTranslationsLeft(form, rewardMethod, version)
  const pickPrize = (asset: Asset) => {
    const prize = prizeOf(asset)
    if (!prize) return
    setForm((f) => {
      // Fields the card does not fill keep what was typed (another method's).
      const next = { ...f, rewardMethod: prize.rewardMethod,
        ...(prize.rewardMethod === 'OFFLINE_REDEEM' ? { redeemDescription: prize.redeemDescription } : {}),
        ...(prize.rewardMethod === 'DIGITAL_PRIZE' ? { digitalDescription: prize.digitalDescription,
          digitalDelivery: prize.digitalDelivery, digitalSendDays: prize.digitalSendDays } : {}) }
      prizeCopy.chose(asset.assetId, prizeShape(next))
      return next
    })
    touch()
  }
  const storedPrize: StoredContent | null = (PRIZE_METHODS as readonly string[]).includes(rewardMethod)
    ? { kind: 'PRIZE', name: form.name.trim() || methodLabel(rewardMethod), language: baseLanguage, content: {
      prizeMethod: rewardMethod as PrizeMethod,
      prizeDescription: rewardMethod === 'OFFLINE_REDEEM' ? form.redeemDescription.trim() || null
        : rewardMethod === 'DIGITAL_PRIZE' ? form.digitalDescription.trim() || null : null,
      digitalDelivery: rewardMethod === 'DIGITAL_PRIZE' ? form.digitalDelivery : null,
      digitalSendDays: rewardMethod === 'DIGITAL_PRIZE' && form.digitalDelivery === 'SPONSOR_SENT'
        && form.digitalSendDays.trim() !== '' ? Number(form.digitalSendDays) : null,
    } }
    : null

  const set = <K extends keyof PublicationForm>(field: K, value: PublicationForm[K]) => {
    // Q47: a count was of the regions and the audience it was made for.
    touch()
    setForm((f) => ({ ...f, [field]: value }))
  }

  const chooseQuiz = async (quizId: string | null) => {
    setForm((f) => ({ ...f, quizId, versionId: null }))
    if (!quizId) return
    // The newest version is the usual choice: chosen until the sponsor picks another.
    const found = await queryClient.fetchQuery({ queryKey: versionsQuery(quizId), queryFn: () => readVersions(quizId) })
    // Q119c: the name is a later section, and a draft is only made with one: an empty name takes the quiz's title.
    setForm((f) => (f.quizId === quizId && !f.versionId ? { ...f, versionId: found[0]?.versionId ?? null,
      name: f.name.trim() === '' ? (found[0]?.title ?? '').slice(0, PUBLISHING_LIMITS.name) : f.name } : f))
    touch()
  }

  // Q119o (S8, "用它发布"): the quiz library opens a new draft at `?quiz=<id>`, with that quiz chosen.
  const quizOfAddress = useRef(detail ? null : new URLSearchParams(window.location.search).get('quiz'))
  useEffect(() => {
    const quizId = quizOfAddress.current
    quizOfAddress.current = null
    if (quizId) void chooseQuiz(quizId)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const save = useMutation({
    mutationFn: async ({ input, criteria, topics, shared }: { input: SaveInput; keys: string[];
      then: 'stay' | 'next'; quiet?: boolean; criteria: Condition[] | null; topics: TopicChanges | null;
      shared: string | null | undefined; at: number }) => {
      const saved = await savePublication(input)
      // The draft is saved whatever happens to its conditions next: the page knows its new revision.
      setRevision(saved.revision)
      let revision = saved.revision
      if (criteria !== null) {
        // An invited publication takes its list: its conditions are cleared.
        const out = await saveConditions(saved.publicationId, revision, input.audience === 'INVITED' ? [] : criteria)
        revision = out.revision
        setRevision(revision)
      }
      if (topics !== null && input.versionId) {
        // F-S9: the changes of the version's topics, once changed, last (they need the version).
        const out = await setPublicationTopics(saved.publicationId, revision, topics)
        revision = out.revision
      }
      if (shared !== undefined) {
        // F-S12: the shared video, once changed, last.
        const out = await setPublicationSharedVideo(saved.publicationId, revision, shared)
        revision = out.revision
      }
      return { saved: { ...saved, revision }, counted: null }
    },
    onMutate: () => setSubmitError(null),
    onSuccess: async ({ saved }, { input, keys, then, quiet, criteria, topics, shared, at }) => {
      // Changed while it saved: still to save (the next pause saves it).
      if (edits.current === at) setDirty(false)
      // What a new draft carried here is saved now: a later mount reads the draft. Kept until then, as the page may
      // mount this wizard more than once while the saved draft loads.
      if (publicationId) carriedForms.delete(publicationId)
      if (topics !== null && input.versionId) {
        setSavedTopics(topics)
        setEditedTopics((current) => (current === topics ? null : current))
      }
      if (shared !== undefined) {
        setSavedShared(shared)
        setEditedShared((current) => (current === shared ? undefined : current))
      }
      // The copies are recorded; a later save names no asset unless one is chosen again.
      if (input.assets) [coverCopy, redeemCopy, digitalCopy, prizeCopy, referralCopy].forEach((copy) => copy.saved())
      const audienceOfSave = input.audience
      setRevision(saved.revision)
      if (criteria !== null) {
        // What was just stored, without waiting for a read (an invited one's are cleared).
        queryClient.setQueryData(conditionsQuery(saved.publicationId),
          audienceOfSave === 'INVITED' ? [] : criteria)
        setEditedConditions((current) => (current === criteria ? null : current))
      }
      setOutput(saved)
      void queryClient.invalidateQueries({ queryKey: feeQuoteQuery(saved.publicationId) })
      // New tiers get their keys: the next save sends them as the same tiers.
      const ids = new Map(keys.map((key, i) => [key, saved.tierIds[i]]))
      const withIds = (f: PublicationForm) => ({ ...f,
        tiers: f.tiers.map((tier) => ({ ...tier, tierId: ids.get(tier.key) ?? tier.tierId })) })
      setForm(withIds)
      // A new draft changed while its first save ran: the saved draft's page goes on from what is typed.
      if (!publicationId) {
        created.current = { publicationId: saved.publicationId, at }
        if (edits.current !== at) carry(saved.publicationId, { form: withIds(formNow.current) })
      }
      await queryClient.invalidateQueries({ queryKey: PUBLICATIONS_QUERY })
      // The saved draft is read before its address opens: its wizard then takes this one's place at once, without a
      // spinner between them (what is typed meanwhile is carried, above). A failed read leaves it to the page.
      if (!publicationId) {
        await queryClient.fetchQuery({ queryKey: publicationQuery(saved.publicationId),
          queryFn: () => readPublication(saved.publicationId) }).catch(() => null)
      }
      const next = then === 'next' && open ? nextSection(open) : open
      if (!publicationId) {
        notify.success(t('publishing.wizard.created'))
        navigate(`${publicationPath(saved.publicationId)}?section=${next ?? 'quiz'}`, { replace: true })
        return
      }
      if (then === 'next') {
        focusOpened.current = true
        setOpen(next)
      }
      else if (!quiet) notify.success(t('publishing.wizard.saved'))
    },
    onError: (error) => {
      if (isStale(error)) onStale()
    },
  })

  /** Saves the whole draft when what is typed can be sent; marks what cannot (and says false). */
  const run = (then: 'stay' | 'next', { quiet = false }: { quiet?: boolean } = {}): boolean => {
    const chosen = rewardMethod === form.rewardMethod ? form : { ...form, rewardMethod }
    const shaped = survey && fullScore !== null ? asSurvey(chosen, fullScore, surveyReward(chosen)) : chosen
    if (shaped !== form) setForm(shaped)
    const built = inputOf(shaped, publicationId, revision)
    setTyped(built.errors ?? {})
    if (built.errors || badTimes.startAt || badTimes.endAt) {
      if (!quiet) notify.error(t('publishing.wizard.fixTyping'))
      setBlocked(true)
      return false
    }
    // Q47: a criterion switched on needs an option or both bounds (the server would refuse it as well).
    if (shaped.audience === 'PUBLIC' && editedConditions?.some((condition) => condition.options
      ? condition.options.length === 0 : condition.min == null || condition.max == null)) {
      if (!quiet) notify.error(t('publishing.audience.incomplete'))
      setBlocked(true)
      return false
    }
    setBlocked(false)
    const assets = {
      coverAssetId: coverCopy.idFor(shaped.cover),
      redeemAssetId: shaped.rewardMethod === 'OFFLINE_REDEEM' ? redeemCopy.idFor(shaped.redeemDescription) : null,
      digitalAssetId: shaped.rewardMethod === 'DIGITAL_PRIZE' ? digitalCopy.idFor(shaped.digitalDescription) : null,
      prizeAssetId: prizeCopy.idFor(prizeShape(shaped)),
      referralAssetId: shaped.referralEnabled && (shaped.referralMethod === 'OFFLINE_REDEEM'
        || shaped.referralMethod === 'DIGITAL_PRIZE') ? referralCopy.idFor(shaped.referralDescription) : null,
    }
    // Only a save with a copy says so: the others send what they always did.
    const input = Object.values(assets).some((assetId) => assetId !== null) ? { ...built.input, assets } : built.input
    save.mutate({ input, keys: shaped.tiers.map((tier) => tier.key), then, quiet, at: edits.current,
      criteria: editedConditions ?? (shaped.audience === 'INVITED' && conditions.length > 0 ? [] : null),
      topics: editedTopics, shared: editedShared })
    return true
  }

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
          // F-M5: the account may have changed since the check was read.
          if (hasRule(error, PUBLISHING_CODE.funds)) void queryClient.invalidateQueries({ queryKey: ['qb', 'publication-funds'] })
        }
        noticeConsentProblem(queryClient, error)
      },
    )
  }

  /** A field's problem: what is typed wrong, else the server's refusal of the last save. */
  const problemOf = (field: string): string | undefined => {
    const wrong = typed[field]
    if (wrong) return t(`publishing.errors.${wrong}`)
    return isStale(save.error) ? undefined : fieldProblem(save.error, field)
  }

  // Q119p: saved in the background, the fields stay open while it saves.
  const locked = stale
  const saveProblems = refusalProblems(save.error)

  // Q119p (S11): saved by itself after a pause in the changes, as the board's 「草稿 · 已自动保存」 says.
  useEffect(() => {
    if (!dirty || stale || save.isPending) return
    // A refused save is not tried again by itself: the next change (or leaving the section) tries it.
    if (save.isError && save.variables?.at === edits.current) return
    const timer = window.setTimeout(() => { run('stay', { quiet: true }) }, AUTOSAVE_MS)
    return () => window.clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `run` reads this render's draft; a change renders again
  }, [edited, dirty, stale, save.isPending, save.isError])

  // Q119p: what a save would refuse, read when the draft opens (without saving it), until a save says it itself.
  const check = useQuery({
    queryKey: ['qb', 'publication-check', publicationId, revision],
    queryFn: () => checkPublication(publicationId!),
    enabled: publicationId !== null && output === null,
  })
  const latest = output ?? check.data ?? null
  const problems = latest?.problems ?? []
  // 需求方 2026-12-15 (S11, S11c): the languages Takers can see it in; a language not written yet is not one of them.
  const offered = seenInLanguages(form, missingItems(problems), version?.language)
  // Where a missing language is added: the quiz version's languages (null while not read) and those ticked here.
  const unseenWhere = { quiz: version?.languages ?? null,
    listed: form.languages.length > 0 ? form.languages : version?.language ? [version.language] : [] }

  // Q119p (S11 「现在满足条件的学者 约 640 人」): counted by itself for each saved revision, in the rows' order (each row's
  // "N left"); the count button goes.
  const counted = useQuery({
    queryKey: ['qb', 'audience-count', publicationId, revision],
    queryFn: () => countAudience(publicationId!, conditionOrder(feeQuote.data?.rules, customItems.data, conditions)),
    // S11q: only by QR code or link has no estimate, so nothing is counted then.
    enabled: publicationId !== null && form.audience === 'PUBLIC' && form.placement === 'FEED' && !savedConditions.isPending
      && !feeQuote.isPending && customItems.data !== undefined,
  })
  const count: AudienceCount | null = counted.data ?? null
  // The bound node's Takers waiting, as the list counts them (the closed 合格后得到's 「（23 人在等）」).
  const listed = useQuery({
    queryKey: ['qb', 'publication-row', publicationId],
    queryFn: () => searchPublications({ publicationId: publicationId!, offset: 0, limit: 1 }),
    enabled: publicationId !== null,
  })
  /** The section after one. */
  const nextSection = (key: DraftSection): DraftSection | null => {
    return DRAFT_SECTIONS[DRAFT_SECTIONS.indexOf(key) + 1] ?? null
  }

  /** Q119c: the draft's nine sections (S11), each the fields one decision needs. */

  const sectionBodies: Record<DraftSection, ReactNode> = {
    quiz: (
      <div className="flex flex-col gap-4">
      <Field id={`${id}-quiz`} label={t('publishing.field.quiz')} hint={t('publishing.field.quizHint')}>
        {(aria) => (
          // While the quizzes are read the box stays blank rather than showing the quiz's id (2026-12-20).
          <Combobox {...aria} value={form.quizId} selectedLabel={quizTitle ?? (loadingOf(quizzes) ? '\u00a0' : undefined)}
            onChange={(quizId) => void chooseQuiz(quizId)} onSearch={setQuizSearch} loading={quizzes.isPending}
            options={(quizzes.data?.items ?? []).map((quiz) => ({
              value: quiz.quizId,
              label: quiz.title,
              description: quiz.versionLabel ? versionName(quiz.versionLabel) : t('publishing.field.quizNoVersion'),
              disabled: quiz.latestVersionNo === 0,
            }))}
            placeholder={t('publishing.field.quizPlaceholder')} searchPlaceholder={t('publishing.field.quizSearch')}
            emptyText={t('publishing.field.quizNone')} disabled={locked} className="w-full max-w-md"
            data-testid="publication-quiz" />
        )}
      </Field>
      {form.quizId && (
        <Field id={`${id}-version`} label={t('publishing.field.versionId')} problem={problemOf('versionId')}
          hint={versions.data && versions.data.length === 0 ? t('publishing.field.noVersions') : undefined}>
          {(aria) => (
            <Select value={form.versionId ?? ''} disabled={locked || !versions.data?.length}
              onValueChange={(value) => {
                // Radix reports "" when the options change under a chosen value; only a real choice counts.
                if (value) set('versionId', value)
              }}>
              <SelectTrigger {...aria} className="w-full max-w-md" data-testid="publication-version">
                <SelectValue placeholder={t('publishing.field.versionPlaceholder')} />
              </SelectTrigger>
              <SelectContent>
                {(versions.data ?? []).map((v) => (
                  <SelectItem key={v.versionId} value={v.versionId}>
                    {t('publishing.field.versionValue', { label: versionName(v.label), n: versionNo(v.label), questions: v.questionCount,
                      fullScore: v.fullScore })}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
      )}
        <div className="grid gap-4 md:grid-cols-2">
          {!survey && (
          <Field id={`${id}-pass`} label={t('publishing.field.passScore')} problem={problemOf('passScore')}
            hint={fullScore === null ? t('publishing.field.passScoreHintNone')
              : t('publishing.field.passScoreHint', { fullScore })}>
            {(aria) => (
              <Input {...aria} inputMode="numeric" value={form.passScore} autoComplete="off" disabled={locked}
                data-testid="publication-pass-score" onChange={(event) => set('passScore', event.target.value)} />
            )}
          </Field>
          )}
        {!survey && !form.byDifficulty && (
          <Field id={`${id}-pick`} label={t('publishing.field.pickCount')} problem={problemOf('pickCount')}
            hint={version && points !== null
              ? t('publishing.field.pickCountHint', { questionCount: version.questionCount, points })
              : t('publishing.field.pickCountHintNone')}>
            {(aria) => (
              <Input {...aria} inputMode="numeric" value={form.pickCount} autoComplete="off" disabled={locked}
                data-testid="publication-pick-count" onChange={(event) => set('pickCount', event.target.value)} />
            )}
          </Field>
        )}
        {!survey && (
          <DifficultyDraw form={form} counts={version?.difficultyCounts ?? null}
            questionCount={version?.questionCount ?? null} total={quotaTotal} disabled={locked} problemOf={problemOf}
            onMode={(on) => set('byDifficulty', on)}
            onQuota={(level, value) => set('quotas', { ...form.quotas, [level]: value })} />
        )}
        </div>
      </div>
    ),
    name: (
      <div className="flex flex-col gap-4">
      <Field id={`${id}-name`} label={t('publishing.field.name')} problem={problemOf('name')} shown="publicationName"
        hint={t('publishing.field.nameHint', { max: PUBLISHING_LIMITS.name })}>
        {(aria) => (
          <Input {...aria} value={form.name} maxLength={PUBLISHING_LIMITS.name} autoComplete="off" required
            disabled={locked} data-testid="publication-name" onChange={(event) => set('name', event.target.value)} />
        )}
      </Field>
      {/* P25: an issue of a series (「一叶一山 · 第 3 期」), both or neither. Not drawn on board S11 yet; the owner agreed on 12-10. */}
      <div className="grid grid-cols-[1fr_7rem] gap-3">
        <Field id={`${id}-series`} label={t('publishing.field.series')} problem={problemOf('series')}
          hint={t('publishing.field.seriesHint', { max: PUBLISHING_LIMITS.series })}>
          {(aria) => (
            <Input {...aria} value={form.series} maxLength={PUBLISHING_LIMITS.series} autoComplete="off"
              disabled={locked} data-testid="publication-series" onChange={(event) => set('series', event.target.value)} />
          )}
        </Field>
        <Field id={`${id}-issue`} label={t('publishing.field.issueNo')} problem={problemOf('issueNo')}>
          {(aria) => (
            <Input {...aria} value={form.issueNo} inputMode="numeric" min={1} max={PUBLISHING_LIMITS.maxIssue}
              type="number" disabled={locked} data-testid="publication-issue"
              onChange={(event) => set('issueNo', event.target.value)} />
          )}
        </Field>
      </div>
      {/* Q64: the publication's own cover, the same upload as the quiz's; empty, the quiz's is shown. */}
      <div className="flex flex-col gap-1.5">
        <FileField kind="image" label={t('publishing.field.cover')}
          uploadLabel={form.cover ? t('publishing.field.replaceCover') : t('publishing.field.uploadCover')}
          value={form.cover} onChange={(cover) => set('cover', cover)} error={problemOf('cover')} disabled={locked}
          testId="publication-cover"
          tip={<>
            <span className="mt-1.5 block">{t('publishing.field.coverHint')}</span>
            <ShownAtTip field="cover" />
          </>} />
        <LibraryActions target="PUBLICATION_COVER" disabled={locked} testId="publication-cover-library"
          onPick={(asset) => {
            set('cover', asset.image)
            coverCopy.chose(asset.assetId, asset.image)
          }}
          store={form.cover ? { kind: 'IMAGE', name: form.name.trim() || t('publishing.field.cover'),
            language: baseLanguage, content: { image: form.cover } } : null}
          onStored={(assetId) => coverCopy.chose(assetId, form.cover)} />
      </div>
      {/* F-S9: the version's topics, some left out and others added. */}
      {form.versionId ? (
        <PublicationTopicsField version={version} changes={topicChanges} disabled={locked}
          onChange={(changes) => { setEditedTopics(changes); touch() }} />
      ) : (
        <p className="text-muted-foreground text-sm" data-testid="publication-topics-version-first">
          {t('topics.chooseVersion')}</p>
      )}
      {/* Q73b: the languages offered and the publication's texts in them. */}
      <LanguagesFields id={id} form={form} set={set} version={version} method={rewardMethod} locked={locked}
        problemOf={problemOf} publicationId={publicationId} />
      </div>
    ),
    time: (
      <div className="flex flex-col gap-4">
      <div className="grid gap-4 md:grid-cols-2">
        <Field id={`${id}-start`} label={t('publishing.field.startAt')} problem={problemOf('startAt')}
          hint={t('publishing.field.periodHint')}>
          {(aria) => (
            <DateTimePicker {...aria} value={form.startAt} clearable disabled={locked} data-testid="publication-start"
              onInvalidChange={(invalid) => setBadTimes((b) => ({ ...b, startAt: invalid }))}
              onChange={(value) => set('startAt', value)} />
          )}
        </Field>
        <Field id={`${id}-end`} label={t('publishing.field.endAt')} problem={problemOf('endAt')}>
          {(aria) => (
            <DateTimePicker {...aria} value={form.endAt} clearable disabled={locked} data-testid="publication-end"
              onInvalidChange={(invalid) => setBadTimes((b) => ({ ...b, endAt: invalid }))}
              onChange={(value) => set('endAt', value)} />
          )}
        </Field>
      </div>
        <div className="grid gap-4 md:grid-cols-2">
        <Field id={`${id}-time-limit`} label={t('publishing.field.timeLimitSec')} problem={problemOf('timeLimitSec')}
          hint={t('publishing.field.timeLimitHint', { min: PUBLISHING_LIMITS.minTimeLimitSec,
            max: PUBLISHING_LIMITS.maxTimeLimitSec.toLocaleString() })}>
          {(aria) => (
            <Input {...aria} inputMode="numeric" value={form.timeLimitSec} autoComplete="off" disabled={locked}
              data-testid="publication-time-limit" onChange={(event) => set('timeLimitSec', event.target.value)} />
          )}
        </Field>
        </div>
      </div>
    ),
    reward: (
      <div className="flex flex-col gap-6">
      {settings.data?.maxRewardPerAttempt != null && (
        <p className="text-muted-foreground text-sm" data-testid="publication-reward-cap">
          {t('publishing.field.rewardCap', { max: settings.data.maxRewardPerAttempt.toLocaleString() })}
        </p>
      )}
      {showMethods && (
        <fieldset className="flex flex-col gap-2" data-testid="publication-method"
          aria-describedby={[`${id}-method-hint`, problemOf('rewardMethod') ? `${id}-method-error` : undefined]
            .filter(Boolean).join(' ')}>
          <legend className="text-sm font-medium">{t('publishing.field.rewardMethod')}</legend>
          <p id={`${id}-method-hint`} className="text-muted-foreground text-sm">{t('publishing.field.rewardMethodHint')}</p>
          <RadioGroup value={rewardMethod} disabled={locked}
            onValueChange={(value) => set('rewardMethod', value as RewardMethod)}>
            {methodChoices.map((method) => (
              <div key={method} className="flex items-start gap-2">
                <RadioGroupItem id={`${id}-method-${method}`} value={method} aria-describedby={`${id}-method-${method}-hint`}
                  data-testid={`publication-method-${method}`} />
                <div className="flex flex-col">
                  <Label htmlFor={`${id}-method-${method}`} className="font-normal">{methodLabel(method)}</Label>
                  <span id={`${id}-method-${method}-hint`} className="text-muted-foreground text-xs">
                    {t(`publishing.methods.${method}`)}
                  </span>
                </div>
              </div>
            ))}
          </RadioGroup>
          {problemOf('rewardMethod') && (
            <p id={`${id}-method-error`} className="text-destructive text-sm">{problemOf('rewardMethod')}</p>
          )}
        </fieldset>
      )}
      {/* F-C1: a prize card of the library fills the method and its fields at once. */}
      <LibraryActions target="PUBLICATION_PRIZE" disabled={locked} testId="publication-prize-library"
        refused={(asset) => (asset.prizeMethod && !methodChoices.includes(asset.prizeMethod)
          ? t('assets.picker.notAllowed') : null)}
        onPick={pickPrize} store={storedPrize}
        onStored={(assetId) => prizeCopy.chose(assetId, prizeShape({ ...form, rewardMethod }))} />
      {(rewardMethod === 'OFFLINE_REDEEM' || rewardMethod === 'DIGITAL_PRIZE') && (
        <BenefitPurchaseField id={`${id}-benefit`} method={rewardMethod} value={form.benefitPurchaseId} disabled={locked}
          problem={problemOf('benefitPurchaseId')} onChange={(value) => set('benefitPurchaseId', value)} />
      )}
      {namedPrizeMethod(rewardMethod) && (
        // Q123e: the name the takers see wherever the prize shows ("奖品名 · 值 N 学分"); required on submitting.
        <Field id={`${id}-prize-name`} label={t('publishing.field.prizeName')} problem={problemOf('prizeName')} required
          hint={t('publishing.field.prizeNameHint', { max: PRIZE_NAME_LENGTH })}>
          {(aria) => (
            <Input {...aria} value={form.prizeName} maxLength={PRIZE_NAME_LENGTH} autoComplete="off" required
              disabled={locked} data-testid="publication-prize-name"
              onChange={(event) => set('prizeName', event.target.value)} />
          )}
        </Field>
      )}
      {rewardMethod === 'OFFLINE_REDEEM' && (
        <Field id={`${id}-redeem`} label={t('publishing.field.redeemDescription')} problem={problemOf('redeemDescription')}
          required note={t('publishing.field.redeemDescriptionNote')} hint={t('publishing.field.redeemDescriptionHint', { max: REDEEM_DESCRIPTION_LENGTH })}>
          {(aria) => (
            <Textarea {...aria} value={form.redeemDescription} rows={3} maxLength={REDEEM_DESCRIPTION_LENGTH}
              disabled={locked} required data-testid="publication-redeem"
              onChange={(event) => set('redeemDescription', event.target.value)} />
          )}
        </Field>
      )}
      {rewardMethod === 'OFFLINE_REDEEM' && (
        <LibraryActions target="PUBLICATION_REDEEM" disabled={locked} testId="publication-redeem-library"
          onPick={(asset) => {
            set('redeemDescription', asset.body ?? '')
            redeemCopy.chose(asset.assetId, asset.body ?? '')
          }}
          store={form.redeemDescription.trim() ? { kind: 'TEXT', name: form.name.trim()
            || t('publishing.field.redeemDescription'), language: baseLanguage,
          content: { body: form.redeemDescription, usage: 'REDEEM_DESCRIPTION' } } : null}
          onStored={(assetId) => redeemCopy.chose(assetId, form.redeemDescription)} />
      )}
      {rewardMethod === 'DIGITAL_PRIZE' && (
        // Q33: how the prize reaches the winner, and what each way needs. The fields of another way keep what was
        // typed but are not sent (`inputOf`).
        <div className="flex flex-col gap-4">
          <fieldset className="flex flex-col gap-2" data-testid="publication-digital-delivery"
            aria-describedby={[`${id}-delivery-hint`, problemOf('digitalDelivery') ? `${id}-delivery-error` : undefined]
              .filter(Boolean).join(' ')}>
            <legend className="text-sm font-medium">{t('publishing.field.digitalDelivery')}</legend>
            <p id={`${id}-delivery-hint`} className="text-muted-foreground text-sm">{t('publishing.field.digitalDeliveryHint')}</p>
            <RadioGroup value={form.digitalDelivery ?? ''} disabled={locked}
              onValueChange={(value) => set('digitalDelivery', value as DigitalDelivery)}>
              {DIGITAL_DELIVERIES.map((delivery) => (
                <div key={delivery} className="flex items-start gap-2">
                  <RadioGroupItem id={`${id}-delivery-${delivery}`} value={delivery}
                    aria-describedby={`${id}-delivery-${delivery}-hint`} data-testid={`publication-digital-delivery-${delivery}`} />
                  <div className="flex flex-col">
                    <Label htmlFor={`${id}-delivery-${delivery}`} className="font-normal">{deliveryLabel(delivery)}</Label>
                    <span id={`${id}-delivery-${delivery}-hint`} className="text-muted-foreground text-xs">
                      {t(`publishing.deliveries.${delivery}`)}
                    </span>
                  </div>
                </div>
              ))}
            </RadioGroup>
            {problemOf('digitalDelivery') && (
              <p id={`${id}-delivery-error`} className="text-destructive text-sm">{problemOf('digitalDelivery')}</p>
            )}
          </fieldset>
          <Field id={`${id}-digital-description`} label={t('publishing.field.digitalDescription')}
            problem={problemOf('digitalDescription')}
            hint={t('publishing.field.digitalDescriptionHint', { max: DIGITAL_DESCRIPTION_LENGTH })}>
            {(aria) => (
              <Textarea {...aria} value={form.digitalDescription} rows={3} maxLength={DIGITAL_DESCRIPTION_LENGTH}
                disabled={locked} data-testid="publication-digital-description"
                onChange={(event) => set('digitalDescription', event.target.value)} />
            )}
          </Field>
          <LibraryActions target="PUBLICATION_DIGITAL" disabled={locked} testId="publication-digital-library"
            onPick={(asset) => {
              set('digitalDescription', asset.body ?? '')
              digitalCopy.chose(asset.assetId, asset.body ?? '')
            }}
            store={form.digitalDescription.trim() ? { kind: 'TEXT', name: form.name.trim()
              || t('publishing.field.digitalDescription'), language: baseLanguage,
            content: { body: form.digitalDescription, usage: 'DIGITAL_DESCRIPTION' } } : null}
            onStored={(assetId) => digitalCopy.chose(assetId, form.digitalDescription)} />
          {form.digitalDelivery === 'SHARED' && (
            <Field id={`${id}-digital-content`} label={t('publishing.field.digitalContent')}
              problem={problemOf('digitalContent')} hint={t('publishing.field.digitalContentHint')}>
              {(aria) => (
                <Textarea {...aria} value={form.digitalContent} rows={2} maxLength={DIGITAL_CONTENT_LENGTH}
                  autoComplete="off" spellCheck={false} disabled={locked} data-testid="publication-digital-content"
                  onChange={(event) => set('digitalContent', event.target.value)} />
              )}
            </Field>
          )}
          {form.digitalDelivery === 'SPONSOR_SENT' && (
            <Field id={`${id}-digital-send-days`} label={t('publishing.field.digitalSendDays')}
              problem={problemOf('digitalSendDays')} hint={t('publishing.field.digitalSendDaysHint')}>
              {(aria) => (
                <Input {...aria} inputMode="numeric" value={form.digitalSendDays} autoComplete="off" disabled={locked}
                  className="max-w-32" data-testid="publication-digital-send-days"
                  onChange={(event) => set('digitalSendDays', event.target.value)} />
              )}
            </Field>
          )}
          {form.digitalDelivery === 'POOL' && (
            <p className="text-muted-foreground text-sm" data-testid="publication-digital-pool-note">
              {t('publishing.field.digitalPoolNote')}
            </p>
          )}
        </div>
      )}
        <div className="grid gap-4 md:grid-cols-2">
        {survey && (
          <Field id={`${id}-survey-reward`} label={t('publishing.field.surveyReward')}
            problem={problemOf(`tiers[1].reward`) ?? problemOf('tiers')} hint={t('publishing.field.surveyRewardHint')}>
            {(aria) => (
              <MoneyInput {...aria} value={surveyReward(form)} scale={0} allowNegative={false} unit={kudosName()}
                autoComplete="off" disabled={locked || fullScore === null} data-testid="publication-survey-reward"
                onChange={(value) => {
                  if (fullScore === null) return
                  setForm((f) => asSurvey(f, fullScore, value))
                  touch()
                }} />
            )}
          </Field>
        )}
        {/* Q88b (D-Q88-14, D-Q88-16): a quiz may charge an entry fee while the switch is on; one set before stays
            visible (the server refuses a new one while it is off). */}
        {!survey && (settings.data?.entryFeeEnabled || form.entryFee.trim() !== '') && (
          <Field id={`${id}-entry-fee`} label={t('publishing.field.entryFee')} problem={problemOf('entryFee')}
            hint={t('publishing.field.entryFeeHint')}>
            {(aria) => (
              <Input {...aria} inputMode="numeric" value={form.entryFee} autoComplete="off" disabled={locked}
                data-testid="publication-entry-fee" onChange={(event) => set('entryFee', event.target.value)} />
            )}
          </Field>
        )}
        </div>
      {!survey && (
        <TiersEditor tiers={form.tiers} onChange={(tiers) => set('tiers', tiers)} fullScore={fullScore}
          problemOf={problemOf} disabled={locked} />
      )}
      <div className="grid gap-4 md:grid-cols-2">
        <Field id={`${id}-budget`} label={t('publishing.field.budgetCap')} problem={problemOf('budgetCap')}
          hint={t('publishing.field.budgetHint')}>
          {(aria) => (
            <MoneyInput {...aria} value={form.budgetCap} scale={0} allowNegative={false} unit={kudosName()}
              autoComplete="off" disabled={locked} data-testid="publication-budget"
              onChange={(value) => set('budgetCap', value)} />
          )}
        </Field>
        <Field id={`${id}-winners`} label={t('publishing.field.maxWinners')} problem={problemOf('maxWinners')}
          hint={t('publishing.field.maxWinnersHint')}>
          {(aria) => (
            <Input {...aria} inputMode="numeric" value={form.maxWinners} autoComplete="off" disabled={locked}
              data-testid="publication-max-winners" onChange={(event) => set('maxWinners', event.target.value)} />
          )}
        </Field>
      </div>
      </div>
    ),
    gain: (
      <div className="flex flex-col gap-4">
      <NodeField id={`${id}-node`} value={form.treeNode ?? null} onChange={(node) => set('treeNode', node)}
        disabled={locked} problem={problemOf('treeNodeId') ?? problemOf('treeId')} />
      </div>
    ),
    audience: (
      <div className="flex flex-col gap-4">
        {/* S11q (PUB-LINK-ONLY): where it appears first, then who can answer. */}
        <PlacementField value={form.placement} disabled={locked} onChange={(placement) => set('placement', placement)} />
        {problemOf('placement') && <p className="text-destructive text-sm">{problemOf('placement')}</p>}
        <div className="flex flex-col gap-3 border-t pt-4">
          <h3 className="text-base font-extrabold">{t('publishing.audience.whoAnswers')}</h3>
          <PillRadios label={t('publishing.field.audience')} value={form.audience}
            disabled={locked} testId="publication-audience"
            options={AUDIENCES.map((audience) => ({ value: audience, label: t(`publishing.audience.scopes.${audience}`) }))}
            onChange={(value) => set('audience', value as Audience)} />
          {problemOf('audience') && (
            <p id={`${id}-audience-error`} className="text-destructive text-sm">{problemOf('audience')}</p>
          )}
        </div>
      {form.audience === 'PUBLIC' && (
        <div className="flex flex-col gap-4" data-testid="publication-conditions">
          {publicationId && savedConditions.isPending
            ? <p className="text-muted-foreground text-sm">{t('publishing.audience.loading')}</p>
            : <AudienceConditions value={conditions} disabled={locked} rules={feeQuote.data?.rules}
              regions={{ value: form.regions, options: REGIONS, label: regionLabel, problem: problemOf('regions'),
                onChange: (regions) => set('regions', regions) }}
              items={customItems.data} steps={count?.steps} reached={count?.reached}
              sponsorName={sponsor.data?.company}
              countLine={publicationId
                ? <PlacementCountLine placement={form.placement} count={<AudienceCountLine label={audienceLanguages.countNow(offered)} count={count} pending={counted.isFetching || dirty || save.isPending}
                  // P30 (S11-3): a failed count, or a failed read it waits for, says so with 「重试」.
                  failed={counted.isError || (customItems.isError && customItems.data === undefined)}
                  onRetry={() => {
                    if (customItems.isError) void customItems.refetch()
                    void counted.refetch()
                  }} />} /> : undefined}
              charged={feeQuote.data?.quote.enabled ?? false} onChange={(next) => {
              setEditedConditions(next)
              touch()
            }} />}
          {/* 需求方 2026-12-15 (S11): who cannot see it for its languages, under the green panel; words only. */}
          {audienceLanguages.unseen(offered, 'draft', unseenWhere) && (
            <p className="text-muted-foreground text-sm" data-testid="audience-languages-unseen">
              {audienceLanguages.unseen(offered, 'draft', unseenWhere)}</p>
          )}
        </div>
      )}
      {/* F-S11: the quiz's video cannot be played in mainland China, which these regions reach (a notice only). */}
      {foreignVideo && reachesMainland(form.audience, form.regions) && (
        <MainlandNotice testId="publication-mainland-audience" />
      )}
      </div>
    ),
    share: (
      <div className="flex flex-col gap-6">
      {/* F-S12: a video another Sponsor shares, shown by this publication. */}
      <SharedVideoField value={sharedVideoId} disabled={locked}
        onChange={(video) => { setEditedShared(video); touch() }} />
      {/* F-M8: with another Sponsor's video the platform may charge for exposures: how many to buy (the server checks the least). */}
      {sharedVideoId !== null && form.placement === 'LINK_ONLY' && (
        // S11q: only by QR code or link buys no exposures (F-M8); the server ignores the number then.
        <p className="text-muted-foreground text-sm" data-testid="publication-exposure-link-only">
          {t('publishing.funds.linkOnly.exposure')}</p>
      )}
      {sharedVideoId !== null && form.placement === 'FEED' && (
        <Field id={`${id}-exposure`} label={t('publishing.field.exposureRequested')}
          problem={problemOf('exposureRequested')} hint={t('publishing.field.exposureRequestedHint')}>
          {(aria) => (
            <Input {...aria} inputMode="numeric" value={form.exposureRequested} autoComplete="off" disabled={locked}
              data-testid="publication-exposure-requested"
              onChange={(event) => set('exposureRequested', event.target.value)} />
          )}
        </Field>
      )}
      {/* Q70: "referrals welcome": the sponsor's offer to referrers, frozen with the rest at submission. */}
      <ReferralFields id={id} form={form} set={set} locked={locked} problemOf={problemOf} methods={methodChoices}
        library={<LibraryActions target="PUBLICATION_REFERRAL" disabled={locked} testId="publication-referral-library"
          onPick={(asset) => {
            set('referralDescription', asset.body ?? '')
            referralCopy.chose(asset.assetId, asset.body ?? '')
          }}
          store={form.referralDescription.trim() ? { kind: 'TEXT', name: form.name.trim()
            || t('publishing.referral.description'), language: baseLanguage,
          content: { body: form.referralDescription, usage: 'REFERRAL_DESCRIPTION' } } : null}
          onStored={(assetId) => referralCopy.chose(assetId, form.referralDescription)} />} />
      </div>
    ),
    fees: (
      <div className="flex flex-col gap-4">
      {form.audience === 'PUBLIC' && (
        <AudienceFeePanel quote={feeQuote.data?.quote ?? null} pending={feeQuote.isFetching && !feeQuote.data}
          items={customItems.data} />
      )}
      {/* S11q: what only by QR code or link changes in the fees. */}
      {form.placement === 'LINK_ONLY' && <LinkOnlyFeeRows sharedVideo={sharedVideoId !== null} />}
      {/* F-M5: what submitting sets aside from the fee account, read again after each save. */}
      {publicationId && <FundsPanel publicationId={publicationId} revision={revision} />}
        {!publicationId && <p className="text-muted-foreground text-sm" data-testid="publication-fees-after-save">{t('publishing.sections.feesAfterSave')}</p>}
      </div>
    ),
    // P29b (S11c): built below, once the summaries and the submit button are known.
    check: null,
  }

  const titleOf = (key: DraftSection) => t(`publishing.sections.${key}`)
  // Each section's mark from what a save would refuse (the check when the draft opens, then each save's own answer,
  // the same as submitting checks): one of its fields refused is "needs you", otherwise complete. Q119p (S11): sharing,
  // fees and the check carry no mark, as the board greys them.
  const problemSections = new Set(problems.map((problem) => sectionOfField(problem.field)))
  // P29b (S11c): a draft the server accepts is done in every section, the optional ones and the check included (the
  // board's outline is all green under 「都写好了，可以提交审核。」); until then those three stay plain.
  const complete = latest !== null && problems.length === 0
  const markOf = (key: DraftSection): SectionMark => key === 'share' || key === 'fees' || key === 'check'
    ? complete ? 'done' : 'none'
    : problemSections.has(key) ? 'todo' : latest ? 'done' : 'none'
  const missing = missingItems(problems)
  const node = form.treeNode ? bindable.data?.find((n) => n.treeId === form.treeNode!.treeId
    && n.nodeId === form.treeNode!.nodeId) : undefined
  const listedRow = listed.data?.items?.[0]
  const summaryFacts: SummaryFacts = {
    form, rewardMethod, quizTitle, versionLabel: version?.label ?? detail?.publication.versionLabel ?? null,
    // A draw asks its count of the version's questions, each worth the same.
    questionCount: pick !== null && Number.isInteger(pick) && pick >= 1 ? pick : version?.questionCount ?? null,
    points,
    fullScore,
    missing,
    // A map's names as its owner wrote them: the platform's and an operator's copy in its language, the Sponsor's own in
    // theirs (bindableOriginal, as NodeField).
    node: node ? { tree: node.treeName, name: node.name,
      original: bindableOriginal(node, sponsor.data?.language) } : null,
    waiting: listedRow && listedRow.treeName ? listedRow.waiting ?? null : null,
    conditions: form.audience === 'PUBLIC' ? conditions : [],
    conditionLine,
    regions: REGIONS.filter((region) => form.regions.includes(region)).map(regionLabel)
      .join(t('rows.publication.itemsJoin')),
    regionNames: REGIONS.filter((region) => form.regions.includes(region)).map(regionLabel),
    sharedVideo: sharedVideoId !== null,
    billable: feeQuote.data ? feeQuote.data.rules.filter((rule) => rule.billable && rule.enabled !== false
      && conditions.some((condition) => ruleKeyOf(condition.key) === rule.ruleKey))
      .flatMap((rule) => conditions.filter((condition) => ruleKeyOf(condition.key) === rule.ruleKey))
      .map((condition) => conditionLine(condition).split(/[:：]/)[0]) : publicationId ? null : [],
    charged: feeQuote.data?.quote.enabled ?? false,
    baseLanguage: version?.language ?? null,
  }
  const summaries = summariesOf(summaryFacts)
  // P28 (S11-4, ⑦c): a line is shown only once what it says is known; until then a grey bar, never a guess.
  const versionsLoading = !!form.quizId && loadingOf(versions)
  const pendingOf: Partial<Record<DraftSection, boolean>> = {
    quiz: versionsLoading || (!!form.quizId && quizTitle === null && loadingOf(quizzes)),
    name: (publicationId !== null && !latest && loadingOf(check)) || (form.languages.length === 0 && versionsLoading),
    reward: loadingOf(settings),
    gain: !!form.treeNode && (loadingOf(bindable) || loadingOf(listed)),
    audience: form.audience === 'PUBLIC' && (loadingOf(savedConditions) || loadingOf(customItems) || !regionsKnown),
    fees: publicationId !== null && loadingOf(feeQuote),
  }
  // ⑦d: fees that could not be read say so, rather than an empty line.
  if (feeQuote.isError && summaries.fees === null) summaries.fees = t('publishing.sectionLine.feesFailed')
  const sections: (EditorSection & { key: DraftSection })[] = DRAFT_SECTIONS
    .map((key) => {
      const mark = markOf(key)
      const line = summaries[key]
      // S0i (PubEdit, PubEditCheck): what 「谁能看、谁能答」 and 「检查并提交」 are about, behind the title's ⓘ.
      const tip = key === 'audience' ? t('publishing.audience.scopeHint') : key === 'check' ? t('pubCheck.intro') : undefined
      return { key, title: titleOf(key), mark, tip, summary: pendingOf[key] ? <SummaryPlaceholder section={key} /> : line && (
        <span className={mark === 'todo' ? 'text-warning' : undefined} data-testid={`publication-summary-${key}`}>{line}</span>
      ) }
    })
  /** Opens a section; what was typed in the one left is saved first (Q119c: saved when a section closes). */
  const openSection = (key: DraftSection | null) => {
    // What cannot be sent stays open with its marks, rather than closing on them.
    // Only leaving a section saves (nothing is typed while every section is closed), one save at a time.
    if (open !== null && dirty && !locked && !save.isPending && !run('stay', { quiet: true })) return
    setOpen(key)
    // The card's button gives way to the open section's heading: the focus goes there, not to the page.
    // Only if nothing took the focus meanwhile (a field clicked at once keeps it, and what is typed goes there).
    const from = document.activeElement
    if (key) requestAnimationFrame(() => {
      if (document.activeElement === from || document.activeElement === document.body) {
        document.getElementById(`section-${key}-title`)?.focus({ preventScroll: true })
      }
    })
  }
  const openCheck = () => {
    openSection('check')
    requestAnimationFrame(() => document.getElementById('section-check')?.scrollIntoView({ block: 'start', behavior: 'smooth' }))
  }

  const status = publicationId && (
    // The wording shown and, hidden in the same grid cell, the others: the pill is as wide as its longest and never
    // resizes as the draft saves (S11q's switch made it visible; the rule of 需求方 2026-12-19).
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
  // 「提交审核」: with something still to do, it opens the check, which lists it; otherwise it asks, then submits.
  const ready = !!latest && problems.length === 0 && !dirty && !save.isPending
  // 「提交审核」: with something still to do, it opens the check, which lists it; otherwise it asks, then submits.
  // P29b (S11c): the check section has its own, under its own test id.
  const submitControl = (testId: string) => publicationId && (ready
    ? (
      <ConfirmDialog title={t('publishing.wizard.submitTitle')} description={t('publishing.wizard.submitText')}
        confirmLabel={t('publishing.wizard.submitForReview')} cancelLabel={t('common.cancel')} onConfirm={submit}
        trigger={
          <Button type="button" className="h-11 px-5" disabled={stale} data-testid={testId}>
            {t('publishing.wizard.submitForReview')}
          </Button>
        } />
    )
    : (
      <Button type="button" className="h-11 px-5" disabled={stale} data-testid={testId} onClick={openCheck}>
        {t('publishing.wizard.submitForReview')}
      </Button>
    ))
  const submitButton = submitControl('publication-submit')
  // P29b (board S11c): each section in the words of its closed summary, a prize with its worth, the quiz with its time
  // limit (and an entry fee with the reward), as the board's recap writes them.
  const recapLines = summariesOf({ ...summaryFacts, worth: true, check: true, noLimitWhenEmpty: problems.length === 0 })
  const timeLimit = form.timeLimitSec.trim() === '' ? detail?.publication.timeLimitSec ?? null : Number(form.timeLimitSec)
  const entryFee = survey || form.entryFee.trim() === '' ? 0 : Number(form.entryFee)
  const recap: Partial<Record<DraftSection, string | null>> = {
    ...recapLines,
    quiz: recapLines.quiz && timeLimit ? joinDots([recapLines.quiz, t('pubCheck.timeLimit', { limit: timeLimitText(timeLimit, t) })])
      : recapLines.quiz,
    reward: recapLines.reward && entryFee > 0
      ? joinDots([recapLines.reward, t('pubCheck.entryFee', { amount: formatKudos(entryFee) })]) : recapLines.reward,
  }
  sectionBodies.check = (
    <CheckSection loading={!latest} problems={problems}
      sections={sections.filter((section) => section.key !== 'check').map(({ key, title }) => ({ key, title }))}
      recap={recap} pending={pendingOf} onOpen={(key) => openSection(key)}
      notes={form.audience === 'PUBLIC' ? { audience: audienceLanguages.unseen(offered, 'draft', unseenWhere) } : undefined}
      // P29c (S11c): 「现在约 640 人」 after who can answer, from the same count as the audience section; grey while it
      // is counted, left out when it could not be.
      figures={form.audience === 'PUBLIC' && publicationId !== null ? { audience: {
        pending: counted.isPending,
        text: counted.isError || !count ? null : count.count == null
          ? t('pubCheck.reachFewer', { n: count.fewerThan ?? 20 })
          : t('pubCheck.reachAbout', { n: count.count.toLocaleString() }) } } : undefined}
      mainland={foreignVideo && reachesMainland(form.audience, form.regions)}
      quizHref={form.quizId ? `${quizPath(form.quizId)}?section=materials` : null}
      reserve={{ method: rewardMethod, maxSpend: latest?.maxSpend ?? null, maxReward: latest?.maxReward ?? null,
        maxWinners: form.maxWinners.trim() === '' ? null : Number(form.maxWinners),
        feesLine: recapLines.fees, billable: (summaryFacts.billable?.length ?? 0) > 0,
        publicationId: publicationId ?? null, revision: revision ?? null }}
      startAt={form.startAt || null}
      submit={ready ? submitControl('publication-check-submit') : null}
      refusal={refusalProblems(submitError).length > 0 ? (
        <>
      {refusalProblems(submitError).length > 0 && (
        <div className="flex flex-col gap-2" role="alert">
          <p className="text-sm font-medium">{t('publishing.wizard.submitRefused')}</p>
          <LabelledProblems problems={refusalProblems(submitError)} testId="publication-submit-problems" />
          {/* Q87: an unpaid invoice stops submitting until it is paid from the cash account, on the wallet page. */}
          {hasRule(submitError, FEE_UNPAID) && (
            <Link to={WALLET_PATH} className="text-sm underline underline-offset-4" data-testid="publication-submit-wallet">
              {t('publishing.wizard.payInvoices')}
            </Link>
          )}
        </div>
      )}
        </>
      ) : null} />
  )

  const textsBase = version && version.languages.length > 1 ? version.language : null
  const page = (
    <section ref={root} className="flex flex-col gap-4" data-testid="publication-wizard" data-section={open ?? ''}>
      {textsBase && <OpenTextsOnSwitch base={textsBase} open={open} onOpen={() => openSection('name')} />}
      {header({ revision: revision ?? 0, status, submit: submitButton })}
      <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[14rem_minmax(0,1fr)] lg:items-start
        xl:grid-cols-[14rem_minmax(0,1fr)_18.75rem]">
        <aside className="flex flex-col gap-4 lg:sticky lg:top-[calc(var(--qb-sticky-top,4rem)+1rem)]">
          <SectionOutline sections={sections} open={open} onOpen={(key) => openSection(key as DraftSection)} />
          {missing.length > 0 ? (
            <p className="text-warning text-sm" data-testid="publication-todo">
              {t('publishing.missing.todo', { count: missing.length, items: missingText(missing) })}
            </p>
          ) : !latest && publicationId !== null && loadingOf(check) ? (
            // Grey lines where 「还差 N 项才能提交：…」 comes, while the draft is checked (2026-12-20: it appeared): one
            // across the phone's width, two in the narrow outline column from lg.
            <p className="text-sm" aria-hidden data-testid="publication-todo-placeholder">
              <span className="flex h-[1lh] items-center"><Skeleton className="h-3.5 w-full" /></span>
              <span className="hidden h-[1lh] items-center lg:flex"><Skeleton className="h-3.5 w-2/3" /></span>
            </p>
          ) : latest && (
            // S-4: a draft with nothing missing says so (the board draws 「还差 3 项才能提交：…」 only).
            <p className="text-muted-foreground text-sm" data-testid="publication-todo" data-ready="true">
              {t('publishing.missing.ready')}
            </p>
          )}
        </aside>
        <form noValidate className="flex min-w-0 flex-col gap-3" onSubmit={(event) => event.preventDefault()}>
          {/* Q119p (S11): 检查并提交 is an entry of the outline; its card is there only while it is open. */}
          {sections.filter((section) => section.key !== 'check' || open === 'check').map((section) => (
            <SectionCard key={section.key} section={section} open={open === section.key} outlineMarks
              onToggle={() => openSection(open === section.key ? null : section.key)}>
              {sectionBodies[section.key]}
              {saveProblems.length > 0 && (
                <div className="flex flex-col gap-2" role="alert">
                  <p className="text-sm font-medium">{t('publishing.wizard.refused')}</p>
                  <LabelledProblems problems={saveProblems} testId="publication-save-problems" />
                </div>
              )}
            </SectionCard>
          ))}
        </form>
        {/* S-5 (board S11): the start page a Taker will open, from the saved draft (S12's panel); beside the sections on
            the widest screens, after them otherwise. */}
        {detail && (
          <div data-testid="publication-draft-aside"
            className="lg:col-start-2 xl:sticky xl:col-start-auto xl:top-[calc(var(--qb-sticky-top,4rem)+1rem)]">
            <StartPagePanel publication={detail.publication} draft />
          </div>
        )}
      </div>
    </section>
  )
  // Always the same tree (a provider appearing once the version is read would mount the sections again and lose what
  // is typed); a version of one language offers one language, and the switch then shows nothing (as the S12 page).
  return (
    <EditorLanguageProvider base={textsBase ?? version?.language ?? baseLanguage}
      others={version && textsBase ? offeredLanguages(form, version) : []} left={translationsLeft}
      revealPending={() => openSection('name')}>
      {page}
    </EditorLanguageProvider>
  )
}

/**
 * S11: another language chosen in the head shows its texts, which are in 「名称与封面」: that section opens (and
 * stays where it is when it already is).
 */
function OpenTextsOnSwitch({ base, open, onOpen }: { base: string; open: DraftSection | null; onOpen: () => void }) {
  const current = useEditorLanguage()?.current ?? base
  const last = useRef(current)
  useEffect(() => {
    if (current === last.current) return
    last.current = current
    if (current !== base && open !== 'name') onOpen()
  }, [current, base, open, onOpen])
  return null
}

/** The banner of a page out of date: edits wait until it is reloaded. */
export function StaleBanner({ onReload }: { onReload: () => void }) {
  const { t } = useTranslation(SPONSOR)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => ref.current?.focus(), [])
  return (
    <Alert variant="warning" ref={ref} tabIndex={-1} data-testid="publication-stale">
      <AlertTitle>{t('publishing.stale.title')}</AlertTitle>
      <AlertDescription className="flex flex-col items-start gap-3">
        <span>{t('publishing.stale.text')}</span>
        <Button size="sm" data-testid="publication-reload" onClick={onReload}>
          <RefreshCw aria-hidden />
          {t('publishing.stale.reload')}
        </Button>
      </AlertDescription>
    </Alert>
  )
}
