import { api, unwrap, uploadFile } from '@jabiz/client'
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  Checkbox,
  cn,
  ConfirmDialog,
  FileUpload,
  Input,
  Label,
  RadioGroup,
  RadioGroupItem,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  Textarea,
} from '@jabiz/ui'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CircleCheck } from 'lucide-react'
import { useId, useMemo, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { neutralName } from '../content/api'
import { parseStoredTranslations, TextTranslationsFields, type TextsByLanguage } from '../content/TextTranslationsFields'
import { EditorLanguageProvider, LanguageSwitch, useEditorLanguage } from '../editor/EditorLanguage'
import { SectionOutline, type EditorSection, type SectionMark } from '../editor/EditorSections'
import { SPONSOR } from '../messages'
import { readMyProducts } from '../products/api'
import { SPONSOR_QUERY, useMySponsor } from '../profile/api'
import { PackLine } from '../profile/PackLine'
import { profilePath } from '../profile/paths'
import { TransferTools } from '../profile/TransferTools'
import {
  CONTENT_LANGUAGES,
  contentLanguageOf,
  saveSponsorProfile,
  type ContentLanguage,
  type Sponsor,
  type SponsorOutput,
} from '../qb/api'
import { FileImage } from '../qb/FileImage'
import { FILE_POLICY } from '../qb/ids'
import { QB } from '../qb/messages'
import { sponsorPageLink } from '../qb/page'
import { fieldProblem, generalProblem } from '../qb/problems'
import { Link } from '../qb/router'
import { PRODUCTS_PATH, STATS_PATH } from '../shell/paths'
import { readStatsDays } from '../stats/api'
import { readVerification, VERIFICATION_QUERY } from '../verification/api'
import {
  COVER_ALT_LENGTH,
  HANDLE_LENGTH,
  SOCIAL_KINDS,
  HEADLINE_LENGTH,
  readMySponsorPage,
  readPreviewChallenges,
  saveSponsorPage,
  submitSponsorPage,
  unpublishSponsorPage,
  WEBSITE_LENGTH,
  type MySponsorPage,
  type Social,
  type SocialKind,
  type SponsorPageOutput,
  type SponsorPageStatus,
} from './api'
import { addressInHandle } from './handle'
import { SPONSOR_PAGE } from './ids'
import { CompanyNamesField } from './CompanyNamesField'
import { namesToSave, originalLanguage, parseStoredNames, rowsOf, type NameRow } from './companyNames'
import { PagePreview } from './PagePreview'
import { PageQrDialog } from './PageQrDialog'
import './s33Messages'
import { InfoTip, WithTip } from '../infotip/InfoTip'

/** The page's address under the Sponsor's name (Q79, Q119a). */
export const SPONSOR_PAGE_PATH = profilePath('page')
export const SPONSOR_PAGE_QUERY = ['qb', 'sponsor-page'] as const

/** The query of the listed products; the products' page reads the same. */
const PRODUCTS_KEY = ['qb', 'my-products'] as const
const MONTH_VIEWS_QUERY = ['qb', 'sponsor-page', 'month-views'] as const
const PAGE_CHALLENGES_QUERY = ['qb', 'sponsor-page', 'challenges'] as const

/** `AccountLimits.INTRO_LENGTH` (the page's "About us" too). */
const INTRO_LENGTH = 5_000
const COMPANY_LENGTH = 100
const IMAGE_TYPES = 'image/jpeg,image/png'
const COVER_BYTES = 5 * 1024 * 1024
const LOGO_BYTES = 2 * 1024 * 1024

const SECTION_KEYS = ['basics', 'cover', 'address', 'website', 'products'] as const
type SectionKey = (typeof SECTION_KEYS)[number]

/** The ink main button of direction A (the page's one main action). */

/** Everything the page edits: the basics (the onboarding's, `QB_SPONSOR_PROFILE_SAVE`) and the page's own. */
interface Draft {
  company: string
  /** Three languages, package 2 (board S33i): the other languages' rows, and 「名字不翻译」. */
  companyNames: Partial<Record<ContentLanguage, NameRow>>
  companyUntranslated: boolean
  avatar: string | null
  intro: string
  introTranslations: TextsByLanguage
  introConfirmed: string[]
  handle: string
  language: ContentLanguage
  headline: string
  cover: string | null
  website: string
  /** Q119k: the social accounts (rows being typed included) and the cover's description. */
  socials: Social[]
  coverAlt: string
  /** The other languages offered (besides `language`). */
  extra: ContentLanguage[]
  /** The main language, when more than one is offered. */
  main: ContentLanguage
  translations: TextsByLanguage
  confirmed: string[]
}

function draftOf(sponsor: Sponsor | null, page: MySponsorPage | null, fallback: ContentLanguage): Draft {
  const language = page?.language ?? fallback
  // Q119k: a change waiting for review (or sent back) is what the Sponsor edits; Takers keep the approved values.
  const change = sponsor?.change ?? null
  const storedIntro = parseStoredTranslations(change ? change.introTranslations : sponsor?.introTranslations)
  const names = namesOf(sponsor)
  return {
    company: change ? change.company : sponsor?.company ?? '',
    companyNames: rowsOf(names.stored, names.original),
    companyUntranslated: names.untranslated,
    avatar: change ? change.avatar : sponsor?.avatar ?? null,
    intro: (change ? change.intro : sponsor?.intro) ?? '',
    introTranslations: storedIntro.texts,
    introConfirmed: [],
    handle: page?.handle ?? '',
    language,
    headline: page?.headline ?? '',
    cover: page?.cover ?? null,
    website: page?.website ?? '',
    socials: page?.socials ?? [],
    coverAlt: page?.coverAlt ?? '',
    extra: (page?.languages ?? []).filter((l) => l !== language),
    main: page?.languages[0] ?? language,
    translations: page?.translations ?? {},
    confirmed: [],
  }
}

/** The names as stored that the page edits: the change's while there is one, else the approved ones (board S33i). */
function namesOf(sponsor: Sponsor | null) {
  const change = sponsor?.change ?? null
  return {
    company: (change ? change.company : sponsor?.company) ?? '',
    original: originalLanguage(change?.companyLanguage ?? sponsor?.companyLanguage),
    stored: parseStoredNames(change ? change.companyTranslations : sponsor?.companyTranslations),
    untranslated: (change ? change.companyUntranslated : sponsor?.companyUntranslated) === true,
  }
}

/** The languages offered, the main one first; none when only the page's own. */
function offeredOf(draft: Draft): ContentLanguage[] {
  const others = draft.extra.filter((l) => l !== draft.language)
  if (others.length === 0) return []
  return [draft.main, draft.language, ...others].filter((l, i, all) => all.indexOf(l) === i)
    .filter((l) => l === draft.language || others.includes(l))
}

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)
const PAGE_KEYS = ['handle', 'language', 'headline', 'cover', 'website', 'socials', 'coverAlt', 'extra', 'main',
  'translations', 'confirmed'] as const
const BASICS_KEYS = ['company', 'companyNames', 'companyUntranslated', 'avatar', 'intro', 'introTranslations',
  'introConfirmed'] as const

/** The draft over a newer read: each part the Sponsor left as it was read takes the newer value. */
function rebased(draft: Draft, before: Draft, after: Draft): Draft {
  const next = { ...draft }
  for (const key of Object.keys(after) as (keyof Draft)[]) {
    if (same(draft[key], before[key])) (next as Record<keyof Draft, unknown>)[key] = after[key]
  }
  return next
}

/** The accounts the page sends: those with a name, without a leading `@`. */
const socialsToSave = (socials: Social[]) => socials.map((s) => ({ kind: s.kind, handle: s.handle.trim().replace(/^@/, '') }))
  .filter((s) => s.handle !== '')

/** The cover's size as the board writes it (`1600×600`), from the file's own record; null until read. */
function useCoverSize(fileId: string | null) {
  const info = useQuery({
    queryKey: ['qb', 'file', fileId],
    enabled: !!fileId,
    queryFn: () => unwrap(api.GET('/api/files/{fileId}', { params: { path: { fileId: fileId! } } })),
    staleTime: Infinity,
  })
  return info.data?.width && info.data?.height ? `${info.data.width}×${info.data.height}` : null
}

/** A web address without its scheme, as the board writes it. */
const bare = (address: string) => address.replace(/^https?:\/\//, '').replace(/\/$/, '')

/** The first and last day of this month (the browser's calendar, as the statistics' periods). */
function thisMonth(today: Date = new Date()): { from: string; to: string } {
  const pad = (n: number) => String(n).padStart(2, '0')
  const month = `${today.getFullYear()}-${pad(today.getMonth() + 1)}`
  return { from: `${month}-01`, to: `${month}-${pad(today.getDate())}` }
}

/**
 * The public page (Q119g, board S33 of the Sponsor pages' prototype; Q60a, Q65b, Q79 before): what Takers see of the
 * Sponsor in the App. A line of where it stands with the one language switch, the link and its QR code; on the left the
 * page's five parts and how often the page was opened this month; in the middle the part being changed, the others a
 * line each; on the right the page as Takers see it. The name, logo and introduction are the onboarding's
 * (`QB_SPONSOR_APPLY` before approval, `QB_SPONSOR_PROFILE_SAVE` after); the rest the page's (`QB_SPONSOR_PAGE_*`).
 */
export function SponsorPagePage() {
  const { t, i18n } = useTranslation(SPONSOR)
  const page = useQuery({ queryKey: SPONSOR_PAGE_QUERY, queryFn: readMySponsorPage })
  const sponsor = useMySponsor()
  // Here, not in the form: the form starts again from each revision a write makes, and these outlive it.
  const [open, setOpen] = useState<SectionKey>('basics')
  const [done, setDone] = useState<string | null>(null)
  if (page.isPending || sponsor.isPending) return <PageSkeleton />
  if (page.isError || sponsor.isError) {
    return (
      <div className="flex flex-col items-start gap-3" data-testid="s33-failed">
        <p className="text-destructive text-sm">{t('s33.failed')}</p>
        <Button variant="outline" onClick={() => {
          void page.refetch()
          void sponsor.refetch()
        }}>{t('s33.retry')}</Button>
      </div>
    )
  }
  // Outside the form too: a file being imported goes on when a newer revision starts the form again.
  return (
    <TransferTools>
      <PublicPageForm key={`${page.data?.revision ?? 0}-${sponsor.data?.revision ?? 0}`} page={page.data}
        sponsor={sponsor.data} fallback={contentLanguageOf(i18n.language)} open={open} setOpen={setOpen}
        done={done} setDone={setDone} />
    </TransferTools>
  )
}

/** Grey placeholders in the page's shape while it is read (no spinner). */
function PageSkeleton() {
  return (
    <div className="flex flex-col gap-5" data-testid="s33-loading" aria-busy="true">
      <Skeleton className="h-5 w-3/4 max-w-[640px]" />
      <div className="grid gap-6 lg:grid-cols-[13.75rem_minmax(0,1fr)_18.75rem]">
        <div className="hidden flex-col gap-3 lg:flex">
          {SECTION_KEYS.map((key) => <Skeleton key={key} className="h-8 w-full" />)}
        </div>
        <div className="flex flex-col gap-3">
          <Skeleton className="h-72 w-full rounded-2xl" />
          {SECTION_KEYS.slice(1).map((key) => <Skeleton key={key} className="h-14 w-full rounded-2xl" />)}
        </div>
        <Skeleton className="mx-auto hidden h-[520px] w-[300px] rounded-[2.25rem] lg:block" />
      </div>
    </div>
  )
}

function PublicPageForm({ page, sponsor, fallback, open, setOpen, done, setDone }: {
  page: MySponsorPage | null
  sponsor: Sponsor | null
  fallback: ContentLanguage
  open: SectionKey
  setOpen: (key: SectionKey) => void
  done: string | null
  setDone: (message: string | null) => void
}) {
  const stored = useMemo(() => draftOf(sponsor, page, fallback), [sponsor, page, fallback])
  const [draft, setDraft] = useState(stored)
  // The same revision read again can still differ: the AI's names of the company come in without one (they are not
  // the Sponsor's edit to lose against). What the Sponsor has not touched follows them; what they typed stays.
  const [base, setBase] = useState(stored)
  if (base !== stored) {
    setBase(stored)
    setDraft((current) => rebased(current, base, stored))
  }
  const offered = offeredOf(draft)
  const others = offered.filter((l) => l !== draft.language)
  // A language offered lacks its tagline: that is what is left to do in it.
  const left = Object.fromEntries(others.map((l) => [l, draft.translations[l]?.headline?.trim() ? 0 : 1]))
  return (
    <EditorLanguageProvider base={draft.language} others={others} left={left}
      revealPending={() => setOpen('basics')}>
      <Editor page={page} sponsor={sponsor} stored={stored} draft={draft} setDraft={setDraft} offered={offered}
        others={others} open={open} setOpen={setOpen} done={done} setDone={setDone} />
    </EditorLanguageProvider>
  )
}

function Editor({ page, sponsor, stored, draft, setDraft, offered, others, open, setOpen, done, setDone }: {
  page: MySponsorPage | null
  sponsor: Sponsor | null
  stored: Draft
  draft: Draft
  setDraft: (update: (current: Draft) => Draft) => void
  offered: ContentLanguage[]
  others: ContentLanguage[]
  open: SectionKey
  setOpen: (key: SectionKey) => void
  done: string | null
  setDone: (message: string | null) => void
}) {
  const { t } = useTranslation(SPONSOR)
  const { t: tQb } = useTranslation(QB)
  const queryClient = useQueryClient()
  const id = useId()
  const language = useEditorLanguage()
  const current = language?.current ?? draft.language
  const approved = sponsor?.reviewStatus === 'APPROVED'
  const status: SponsorPageStatus | 'NONE' = page?.status ?? 'NONE'
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((d) => ({ ...d, [key]: value }))

  const verification = useQuery({ queryKey: VERIFICATION_QUERY, queryFn: readVerification, staleTime: 60_000 })
  const products = useQuery({ queryKey: PRODUCTS_KEY, queryFn: readMyProducts })
  const month = thisMonth()
  const views = useQuery({ queryKey: [...MONTH_VIEWS_QUERY, month.from, month.to],
    queryFn: async () => (await readStatsDays(month)).reduce((sum, day) => sum + day.views, 0) })
  // S-5: the Sponsor's own live publications (the rows S10 counts), shown before the page is published too.
  const challenges = useQuery({ queryKey: PAGE_CHALLENGES_QUERY, queryFn: readPreviewChallenges })

  const pageDirty = PAGE_KEYS.some((key) => !same(draft[key], stored[key]))
  const basicsDirty = BASICS_KEYS.some((key) => !same(draft[key], stored[key]))
  const basicsPageDirty = !same(draft.headline, stored.headline) || !same(draft.translations, stored.translations)
    || draft.confirmed.length > 0

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: SPONSOR_QUERY })
    await queryClient.invalidateQueries({ queryKey: SPONSOR_PAGE_QUERY })
  }

  const pageInput = () => ({
    handle: draft.handle.trim().toLowerCase(),
    language: draft.language,
    headline: draft.headline.trim(),
    cover: draft.cover,
    website: draft.website.trim() ? draft.website.trim() : null,
    socials: socialsToSave(draft.socials),
    // Blank removes the description; a page without a cover has none.
    coverAlt: draft.cover ? draft.coverAlt.trim() : '',
    baseRevision: page?.revision ?? null,
    languages: offered,
    translations: Object.fromEntries(others.map((l) => [l, draft.translations[l] ?? {}])),
    confirmed: draft.confirmed,
  })

  const introLanguages = CONTENT_LANGUAGES.filter((l) => l !== draft.language
    && (draft.introTranslations[l]?.intro ?? '').trim() !== '')
  // Which board sections have changes the page's process saves, in the board's order (for a refusal's message).
  const pageSectionsChanged = (): SectionKey[] => SECTION_KEYS.filter((key) => {
    switch (key) {
      case 'basics': return basicsPageDirty
      case 'cover': return !same(draft.cover, stored.cover) || !same(draft.coverAlt, stored.coverAlt)
      case 'address': return (['handle', 'language', 'extra', 'main'] as const).some((k) => !same(draft[k], stored[k]))
      case 'website': return !same(draft.website, stored.website) || !same(draft.socials, stored.socials)
      default: return false
    }
  })
  // The board's one 保存 for the whole page: each part goes to its existing process in turn, the page first
  // (`QB_SPONSOR_PAGE_SAVE`; the tagline is the page's, so a refusal stops before the profile changes), then the
  // name, logo and introduction (`QB_SPONSOR_PROFILE_SAVE`: only for an approved Sponsor; since Q119k a change goes to
  // the operator's review and Takers keep the approved values until then; before approval they are the application's,
  // on /company/basics). A refusal says which sections it stopped at.
  const [failedAt, setFailedAt] = useState<SectionKey[]>([])
  const save = useMutation({
    mutationFn: async (): Promise<{ page: SponsorPageOutput | null; profile: SponsorOutput | null }> => {
      let at: SectionKey[] = []
      try {
        let pageOutput: SponsorPageOutput | null = null
        if (pageDirty) {
          at = pageSectionsChanged()
          pageOutput = await saveSponsorPage(pageInput())
        }
        let profileOutput: SponsorOutput | null = null
        if (approved && basicsDirty) {
          at = ['basics']
          profileOutput = await saveSponsorProfile({
            displayName: sponsor?.contactName || draft.company.trim(),
            company: draft.company.trim(),
            intro: draft.intro.trim() === '' ? null : draft.intro,
            avatar: draft.avatar,
            baseRevision: sponsor?.revision ?? null,
            introTranslations: Object.fromEntries(introLanguages.map((l) => [l, draft.introTranslations[l] ?? {}])),
            introConfirmed: draft.introConfirmed,
            companyNames: namesToSave(draft.companyNames, namesOf(sponsor ?? null).original),
            companyUntranslated: draft.companyUntranslated,
          })
        }
        return { page: pageOutput, profile: profileOutput }
      } catch (problem) {
        setFailedAt(at)
        throw problem
      }
    },
    onSuccess: async ({ page: output, profile }) => {
      setDone(profile?.approval === 'PENDING' ? t('s33.basics.submitted') : profile ? t('s33.basics.saved')
        : output && status === 'PENDING' && output.status === 'DRAFT' ? t('page.savedBackToDraft')
          : output?.status === 'PUBLISHED' ? t('page.savedLive') : t('s33.section.saved'))
      await refresh()
    },
  })
  const submit = useMutation({
    mutationFn: () => submitSponsorPage(page?.revision ?? null),
    onSuccess: async (output) => {
      setDone(output.status === 'PUBLISHED' ? t('page.publishedNow') : t('page.submitted'))
      await refresh()
    },
  })
  const unpublish = useMutation({
    mutationFn: () => unpublishSponsorPage(page?.revision ?? null),
    onSuccess: async () => {
      setDone(t('page.unpublished'))
      await refresh()
    },
  })
  const busy = save.isPending || submit.isPending || unpublish.isPending
  const resetAll = () => {
    for (const m of [save, submit, unpublish]) m.reset()
    setDone(null)
  }
  const error = save.error ?? submit.error ?? unpublish.error

  const problem = (field: string) => fieldProblem(error, field)
  const describedBy = (field: string, hint?: string) =>
    [hint, problem(field) ? `${id}-${field}-error` : undefined].filter(Boolean).join(' ') || undefined
  const invalid = (field: string) => (problem(field) ? true : undefined)
  const errorOf = (field: string) => problem(field)
    && <p id={`${id}-${field}-error`} className="text-destructive text-sm">{problem(field)}</p>
  const general = generalProblem(error, ['handle', 'language', 'headline', 'cover', 'website', 'baseRevision',
    'coverAlt', ...draft.socials.map((_, i) => `socials[${i}]`),
    'languages', 'displayName', 'company', 'intro', 'avatar', 'companyNames.ja', 'companyNames.zh', 'companyNames.en',
    ...others.map((l) => `translations.${l}.headline`), ...introLanguages.map((l) => `translations.${l}.intro`)])

  // The marks of the outline: what Takers would miss is "!"; what is optional and empty has no mark.
  const missingHeadline = others.filter((l) => !draft.translations[l]?.headline?.trim())
  const listed = (products.data ?? []).filter((p) => p.status === 'LISTED')
  const coverSize = useCoverSize(draft.cover)
  const marks: Record<SectionKey, SectionMark> = {
    basics: draft.company.trim() && draft.headline.trim() ? 'done' : 'todo',
    cover: draft.cover ? 'done' : 'none',
    address: draft.handle.trim() && missingHeadline.length === 0 ? 'done' : 'todo',
    website: draft.website.trim() || socialsToSave(draft.socials).length > 0 ? 'done' : 'none',
    products: listed.length > 0 ? 'done' : 'none',
  }
  const link = sponsorPageLink(draft.handle.trim().toLowerCase() || 'your-name')
  const languageName = (l: ContentLanguage) => tQb(`languages.${l}`)
  const languagesText = offered.length === 0 ? t('s33.address.only', { main: languageName(draft.language) })
    : t('s33.address.mainWithOthers', { main: languageName(offered[0]),
      others: offered.slice(1).map(languageName).join('、') })
  const socialsText = socialsToSave(draft.socials)
    .map((s) => t('s33.website.social', { kind: t(`s33.website.kinds.${s.kind}`), handle: s.handle })).join(' · ')
  const websiteText = draft.website.trim() ? bare(draft.website.trim()) : ''
  const productsMenu = sponsor?.company?.trim() || t('shell.areas.company')
  const summaries: Record<SectionKey, ReactNode> = {
    basics: draft.company.trim() || t('s33.preview.noCompany'),
    // Board S33: "茶山的照片 · 1600×600，学者在主页顶上看到" (the description, if any, and the size).
    cover: !draft.cover ? t('s33.cover.summaryNone')
      : coverSize && draft.coverAlt.trim() ? t('s33.cover.summaryAlt', { alt: draft.coverAlt.trim(), size: coverSize })
        : coverSize ? t('s33.cover.summarySize', { size: coverSize }) : t('s33.cover.summarySet'),
    address: draft.handle.trim()
      ? t('s33.address.summary', { link: bare(link), languages: languagesText })
        + (missingHeadline.length ? t('s33.address.missing', { languages: missingHeadline.map(languageName).join('、') }) : '')
      : t('s33.address.none'),
    // Board S33: "yunling-tea.jp · Instagram @yunling_tea".
    website: websiteText && socialsText ? t('s33.website.summary', { website: websiteText, socials: socialsText })
      : websiteText || socialsText || t('s33.website.none'),
    // Board S33 (v1796630019-7cc7): the products live under the Sponsor's name (「云岭茶舍 › 商品」), as the name button
    // at the top right reads it.
    products: listed.length > 0
      ? t('s33.products.summary', { count: listed.length, names: listed.map((p) => p.name).join('、'), menu: productsMenu })
      : t('s33.products.none', { menu: productsMenu }),
  }
  const sections: EditorSection[] = SECTION_KEYS.map((key) => ({ key, title: t(`s33.sections.${key}`),
    mark: marks[key], summary: summaries[key] }))

  const headlineIn = current === draft.language ? draft.headline : draft.translations[current]?.headline ?? ''
  const introIn = current === draft.language ? draft.intro : draft.introTranslations[current]?.intro ?? ''
  // Q119k: Takers keep seeing the approved name, logo and introduction while a change waits (board S33), and so does
  // the preview of what they see; only an application's own are shown as typed (they are not edited here).
  const approvedIntro = current === draft.language ? sponsor?.intro ?? ''
    : parseStoredTranslations(sponsor?.introTranslations).texts[current]?.intro ?? ''

  const dirty = pageDirty || (approved && basicsDirty)
  const discard = () => {
    resetAll()
    setDraft((d) => ({ ...d, ...Object.fromEntries([...PAGE_KEYS, ...BASICS_KEYS].map((key) => [key, stored[key]])),
      confirmed: [] }))
  }

  const uploadImage = async (policy: string, file: File, kind: 'image' | 'avatar') => {
    const uploaded = await uploadFile(policy, file, neutralName(kind, file.name))
    return uploaded.fileId ?? null
  }

  // Q119k: a change of the name, logo or introduction goes to the operator's review (the board's 提交审核).
  const review = approved && basicsDirty
  // The board's footer, under the open section: one for the whole page. Under the name, logo and introduction it
  // shows only once something there changes (board S33). Once the name, logo or introduction changed it tells the
  // review; when only the tagline beside them changed, it is saved at once and says so, like the other sections.
  const basicsOpen = open === 'basics' && approved
  const footerText = review ? t('s33.basics.footerReview') : t('s33.basics.footerNow')
  const footer = basicsOpen && !dirty ? null : (
    <div className="bg-background mt-5 flex flex-wrap items-center gap-3 rounded-lg px-3.5 py-3" data-testid="s33-footer">
      {/* S0i: what saving or submitting does, behind an ⓘ after the button; the buttons keep to the right. */}
      <div className="ms-auto flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" className="rounded-full" disabled={busy || !dirty}
          data-testid="s33-discard" onClick={discard}>{t('s33.section.discard')}</Button>
        <Button type="button" className="rounded-full" disabled={busy || !dirty}
          aria-busy={save.isPending || undefined} data-testid="s33-save" onClick={() => {
            resetAll()
            save.mutate()
          }}>{review ? t('s33.basics.submit') : t('s33.section.save')}</Button>
        {approved && footerText && (
          <InfoTip label={review ? t('s33.basics.submit') : t('s33.section.save')} testId="s33-basics-footer">
            {footerText}</InfoTip>
        )}
      </div>
    </div>
  )

  const bodies: Record<SectionKey, ReactNode> = {
    basics: !approved ? (
      <div className="flex flex-col items-start gap-3" data-testid="s33-basics-apply">
        <p className="text-sm">{sponsor?.reviewStatus === 'PENDING' ? t('s33.basics.applyPending')
          : t('s33.basics.applyFirst')}</p>
        <Button asChild variant="outline" className="rounded-full">
          <Link to={profilePath('basics')} data-testid="s33-basics-open-apply">{t('s33.basics.openApply')}</Link>
        </Button>
      </div>
    ) : current !== draft.language ? (
      <div className="flex flex-col gap-4" data-testid="s33-basics-translations">
        <p className="text-sm font-medium">{t('s33.basics.inLanguage', { language: languageName(current) })}</p>
        <TextTranslationsFields id={`${id}-tr-headline`} languages={[current]} value={draft.translations}
          hashes={page?.translationHashes ?? {}} confirmed={draft.confirmed}
          onChange={(value) => set('translations', value)} onConfirmed={(value) => set('confirmed', value)}
          problemOf={problem} testId="s33-headline-translations"
          fields={[{ field: 'headline', label: t('s33.basics.headline'), source: draft.headline,
            maxLength: HEADLINE_LENGTH }]} />
        <TextTranslationsFields id={`${id}-tr-intro`} languages={[current]} value={draft.introTranslations}
          hashes={parseStoredTranslations(sponsor?.change ? sponsor.change.introTranslations
            : sponsor?.introTranslations).hashes} confirmed={draft.introConfirmed}
          onChange={(value) => set('introTranslations', value)} onConfirmed={(value) => set('introConfirmed', value)}
          problemOf={problem} testId="s33-intro-translations"
          fields={[{ field: 'intro', label: t('s33.basics.intro'), source: draft.intro, maxLength: INTRO_LENGTH,
            multiline: true }]} />
      </div>
    ) : (
      <div className="flex flex-col gap-5">
        <ChangeState sponsor={sponsor} />
        <div className="flex flex-col gap-5 sm:flex-row">
          <div className="flex shrink-0 flex-col items-start gap-2">
            <Label htmlFor={`${id}-avatar`}>{t('s33.basics.logo')}</Label>
            <div className="bg-qb-desk-avatar text-qb-desk-avatar-foreground flex size-24 items-center justify-center
              overflow-hidden rounded-[20px] text-[40px] font-extrabold" data-testid="s33-logo">
              {draft.avatar
                ? <FileImage fileId={draft.avatar} variant="w128" alt={t('s33.basics.logoAlt')} className="size-full object-cover" />
                : <span aria-hidden>{Array.from(draft.company.trim())[0] ?? '·'}</span>}
            </div>
            <FileUpload id={`${id}-avatar`} accept={IMAGE_TYPES} maxSize={LOGO_BYTES} maxSizeText="2 MB"
              // Board S33: one pill, 换一张 once a logo is set; no line on types and size (a refusal still says them).
              className="[&_label]:rounded-full [&_label_svg]:hidden"
              label={draft.avatar ? t('s33.basics.changeLogo') : t('s33.basics.addLogo')}
              aria-invalid={invalid('avatar')} aria-describedby={describedBy('avatar')} data-testid="s33-logo-upload"
              onUpload={async (file) => set('avatar', await uploadImage(FILE_POLICY.sponsorAvatar, file, 'avatar'))} />
            {errorOf('avatar')}
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-5">
            <div className="flex flex-col gap-2">
              <CompanyNamesField id={id} company={draft.company} storedCompany={namesOf(sponsor ?? null).company}
                original={namesOf(sponsor ?? null).original} rows={draft.companyNames}
                stored={namesOf(sponsor ?? null).stored} untranslated={draft.companyUntranslated}
                maxLength={COMPANY_LENGTH} invalid={invalid('company')}
                describedBy={describedBy('company')} problemOf={problem}
                onCompany={(value) => set('company', value)} onRows={(value) => set('companyNames', value)}
                onUntranslated={(value) => set('companyUntranslated', value)} />
              {errorOf('company')}
            </div>
            <div className="flex flex-col gap-2">
              <WithTip label={t('s33.basics.headline')} tip={t('s33.basics.headlineHint')} testId="s33-headline-hint">
                <Label htmlFor={`${id}-headline`}>{t('s33.basics.headline')}</Label>
              </WithTip>
              <Input id={`${id}-headline`} value={draft.headline} maxLength={HEADLINE_LENGTH}
                aria-invalid={invalid('headline')} aria-describedby={describedBy('headline')}
                data-testid="s33-headline" onChange={(event) => set('headline', event.target.value)} />
              {errorOf('headline')}
            </div>
          </div>
        </div>
        <div className="flex flex-col gap-2">
          <WithTip label={t('s33.basics.intro')} tip={t('s33.basics.introHint')} testId="s33-intro-hint">
            <Label htmlFor={`${id}-intro`}>{t('s33.basics.intro')}</Label>
          </WithTip>
          <Textarea id={`${id}-intro`} value={draft.intro} rows={6} maxLength={INTRO_LENGTH}
            aria-invalid={invalid('intro')} aria-describedby={describedBy('intro')}
            data-testid="s33-intro" onChange={(event) => set('intro', event.target.value)} />
          {errorOf('intro')}
        </div>
      </div>
    ),
    cover: (
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${id}-cover`}>{t('page.cover')}</Label>
          {draft.cover && (
            <div className="flex flex-wrap items-center gap-3">
              <FileImage fileId={draft.cover} variant="w640" alt={t('page.coverAlt')}
                className="aspect-[8/3] w-64 max-w-full rounded-lg border object-cover" data-testid="s33-cover-image" />
              <Button type="button" variant="outline" size="sm" data-testid="s33-cover-remove"
                onClick={() => set('cover', null)}>{t('page.remove')}</Button>
            </div>
          )}
          <FileUpload id={`${id}-cover`} accept={IMAGE_TYPES} maxSize={COVER_BYTES} maxSizeText="5 MB"
            label={t('page.upload')} hint={t('page.imageHint')} aria-invalid={invalid('cover')}
            aria-describedby={describedBy('cover')} data-testid="s33-cover"
            onUpload={async (file) => set('cover', await uploadImage(SPONSOR_PAGE.imagePolicy, file, 'image'))} />
          {errorOf('cover')}
        </div>
        {draft.cover && (
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${id}-cover-alt`}>{t('s33.cover.alt')}</Label>
            <Input id={`${id}-cover-alt`} value={draft.coverAlt} maxLength={COVER_ALT_LENGTH}
              aria-invalid={invalid('coverAlt')} aria-describedby={describedBy('coverAlt', `${id}-cover-alt-hint`)}
              data-testid="s33-cover-alt" onChange={(event) => set('coverAlt', event.target.value)} />
            <p id={`${id}-cover-alt-hint`} className="text-muted-foreground text-sm">{t('s33.cover.altHint')}</p>
            {errorOf('coverAlt')}
          </div>
        )}
      </div>
    ),
    address: <AddressBody draft={draft} set={set} setDraft={setDraft} link={link} id={id} invalid={invalid}
      describedBy={describedBy} errorOf={errorOf} problem={problem}
      footer={(status === 'PUBLISHED' || status === 'PENDING') && (
        // Not drawn on any board (S33, S6b): the existing 停止公开 kept as one plain row of the address section.
        <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-4" data-testid="s33-unpublish-row">
          <p className="text-muted-foreground text-sm">{t('s33.address.unpublishHint')}</p>
          <ConfirmDialog title={t('page.unpublish')} description={t('page.unpublishConfirm')}
          confirmLabel={t('page.unpublish')} cancelLabel={t('page.cancel')} onConfirm={() => {
            resetAll()
            unpublish.mutate()
          }}
          trigger={<Button type="button" variant="outline" className="rounded-full" disabled={busy}
            data-testid="sponsor-page-unpublish">{t('page.unpublish')}</Button>} />
        </div>
      )} />,
    website: (
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${id}-website`}>{t('page.website')}</Label>
          <Input id={`${id}-website`} type="url" value={draft.website} maxLength={WEBSITE_LENGTH} inputMode="url"
            placeholder="https://" aria-invalid={invalid('website')}
            aria-describedby={describedBy('website', `${id}-website-hint`)} data-testid="s33-website"
            onChange={(event) => set('website', event.target.value)} />
          <p id={`${id}-website-hint`} className="text-muted-foreground text-sm">{t('page.websiteHint')}</p>
          {errorOf('website')}
        </div>
        <SocialRows id={id} socials={draft.socials} onChange={(next) => set('socials', next)} problem={problem} />
      </div>
    ),
    products: (
      <div className="flex flex-col items-start gap-3">
        <p className="text-sm" data-testid="s33-products-summary">{summaries.products}</p>
        <Button asChild variant="outline" className="rounded-full">
          <Link to={PRODUCTS_PATH} data-testid="s33-products-open">{t('s33.products.open')}</Link>
        </Button>
      </div>
    ),
  }

  const canSubmitPage = !!page && (status === 'DRAFT' || status === 'REJECTED' || status === 'TAKEN_DOWN')
  const name = (sponsor?.company || draft.company).trim()
  const domain = verification.data?.verified ? verification.data.domain : null

  return (
    <div className="flex flex-col gap-5" data-testid="sponsor-page" data-status={status}>
      <TopLine page={page} status={status} name={name} canSubmit={canSubmitPage}
        submitDisabled={busy || dirty} onSubmit={() => {
          resetAll()
          submit.mutate()
        }} onCopied={setDone} />
      <PageAlerts page={page} />
      <PackLine />
      {save.isError && failedAt.length > 0 && (
        <Alert variant="destructive" data-testid="s33-save-failed"><AlertDescription>
          {t('s33.save.failed', { sections: failedAt.map((key) => t(`s33.sections.${key}`)).join('、') })}
        </AlertDescription></Alert>
      )}
      {general && (
        <Alert variant="destructive" data-testid="sponsor-page-error"><AlertDescription>{general}</AlertDescription></Alert>
      )}
      {done && !busy && (
        <p role="status" className="text-success flex items-center gap-2 text-sm" data-testid="sponsor-page-done">
          <CircleCheck aria-hidden className="size-4" />{done}
        </p>
      )}
      <div className="grid min-w-0 gap-6 lg:grid-cols-[13.75rem_minmax(0,1fr)_18.75rem] lg:items-start"
        data-testid="sponsor-page-form">
        <div className="flex min-w-0 flex-col gap-4">
          <div className="hidden lg:block">
            <SectionOutline sections={sections} open={open} onOpen={(key) => setOpen(key as SectionKey)} />
          </div>
          <MonthViews count={views.data} loading={views.isPending} failed={views.isError} />
        </div>
        <div className="flex min-w-0 flex-col gap-3" data-testid="s33-sections">
          {sections.map((section) => section.key === open ? (
            <section key={section.key} id={`section-${section.key}`} aria-labelledby={`section-${section.key}-title`}
              data-testid={`editor-section-${section.key}`} data-open="true"
              className="bg-card border-primary scroll-mt-24 rounded-2xl border-2 px-5 py-5">
              <div className="mb-5 flex flex-wrap items-baseline justify-between gap-2">
                <h2 id={`section-${section.key}-title`} className="text-xl font-bold">{section.title}</h2>
                {section.key === 'basics' && approved && (
                  <span className="text-warning text-sm font-bold" data-testid="s33-basics-reviewed">
                    {t('s33.basics.reviewed')}</span>
                )}
              </div>
              {bodies[section.key as SectionKey]}
              {section.key !== 'products' && footer}
            </section>
          ) : (
            <section key={section.key} id={`section-${section.key}`} aria-labelledby={`section-${section.key}-title`}
              data-testid={`editor-section-${section.key}`} data-open="false"
              className="bg-card scroll-mt-24 rounded-2xl border">
              <h2 id={`section-${section.key}-title`}>
                <button type="button" aria-expanded={false} data-testid={`tab-${section.key}`}
                  onClick={() => setOpen(section.key as SectionKey)}
                  className="hover:bg-accent/40 focus-visible:ring-ring flex w-full flex-wrap items-center gap-x-6 gap-y-1
                    rounded-2xl px-5 py-4 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset">
                  <span className="w-32 shrink-0 font-bold">{section.title}</span>
                  <span className={cn('min-w-0 flex-[1_1_14rem] text-sm font-normal',
                    section.mark === 'todo' ? 'text-primary' : 'text-muted-foreground')}
                    data-testid={`s33-summary-${section.key}`}>{section.summary}</span>
                  <span className="text-primary ms-auto text-sm font-bold">{t('editorPage.edit')}</span>
                </button>
              </h2>
            </section>
          ))}
        </div>
        <PagePreview language={tQb(`languages.${current}`)} values={{
          company: approved ? sponsor?.company ?? '' : draft.company.trim(),
          avatar: approved ? sponsor?.avatar ?? null : draft.avatar,
          cover: draft.cover,
          domain,
          headline: headlineIn,
          intro: approved ? approvedIntro : introIn,
          challenges: challenges.data ?? (challenges.isPending ? null : []),
          products: listed.map((p) => ({ productId: p.productId, name: p.name, image: p.image })),
        }} />
      </div>
    </div>
  )
}

/** The line under the tabs: where the page stands, the language switch, and the link and its QR code. */
function TopLine({ page, status, name, canSubmit, submitDisabled, onSubmit, onCopied }: {
  page: MySponsorPage | null
  status: SponsorPageStatus | 'NONE'
  name: string
  canSubmit: boolean
  submitDisabled: boolean
  onSubmit: () => void
  onCopied: (message: string | null) => void
}) {
  const { t } = useTranslation(SPONSOR)
  const [copied, setCopied] = useState(false)
  const [qr, setQr] = useState(false)
  const published = status === 'PUBLISHED' && page
  const link = page ? sponsorPageLink(page.handle) : ''
  return (
    <div className="flex flex-col gap-3 lg:flex-row lg:items-center" data-testid="s33-line">
      {/* Board S33 (8199): the state is a tag under the tabs; what changes do is in the title's ⓘ (CompanyHeader).
          A state other than 已发布 keeps its next step beside the tag: it says why Takers don't see the page. */}
      <p className="text-muted-foreground flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1 text-[0.9375rem] leading-6"
        data-testid="sponsor-page-status" data-status={status}>
        <Badge variant="secondary" data-testid="sponsor-page-state"
          className={cn('h-[26px] rounded-full px-2.5 text-[13px] font-bold',
            status === 'PUBLISHED' && 'bg-qb-desk-ok text-qb-desk-ok-foreground border-transparent')}>{t(`s33.state.${status}`)}</Badge>
        {status !== 'PUBLISHED' && <span>{t(`s33.tail.${status}`).replace(/^[，,。：:]\s*/, '')}</span>}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        {/* Board S33: the switch is always at the top, its one language alone too (as S9's). */}
        <LanguageSwitch single />
        {published && (
          <>
            <Button type="button" variant="outline" className="rounded-full" data-testid="sponsor-page-copy"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(link)
                  setCopied(true)
                  onCopied(t('page.copied'))
                } catch {
                  setCopied(false)
                }
              }}>
              {copied ? t('s33.copied') : t('s33.copyLink')}
            </Button>
            <Button type="button" variant="outline" className="rounded-full" data-testid="sponsor-page-qr"
              onClick={() => setQr(true)}>{t('s33.qr')}</Button>
            {qr && <PageQrDialog link={link} name={name || page.handle} onClose={() => setQr(false)} />}
          </>
        )}
        {canSubmit && (
          <Button type="button" className="rounded-full" disabled={submitDisabled}
            data-testid="sponsor-page-submit" onClick={onSubmit}>{t('s33.submitPage')}</Button>
        )}
      </div>
    </div>
  )
}

/** A page sent back or taken down: the reviewer's reason (states the board does not draw). */
function PageAlerts({ page }: { page: MySponsorPage | null }) {
  const { t } = useTranslation(SPONSOR)
  if (!page) return null
  return (
    <>
      {page.status === 'REJECTED' && page.rejectReason && (
        <Alert variant="destructive" data-testid="sponsor-page-reject-reason">
          <AlertTitle>{t('page.rejectReason')}</AlertTitle>
          <AlertDescription className="whitespace-pre-wrap">{page.rejectReason}</AlertDescription>
        </Alert>
      )}
      {page.reviewRequired && (
        <Alert variant="destructive" data-testid="sponsor-page-takedown">
          <AlertTitle>{t('page.takedownReason')}</AlertTitle>
          <AlertDescription className="flex flex-col gap-1">
            {/* A ban's takedown records a code, not the ban's own reason (as a ban's pause, Q10b review L3). */}
            {page.takedownReason && <span className="whitespace-pre-wrap" data-testid="sponsor-page-takedown-reason">
              {page.takedownReason === 'QB_ACCOUNT_SUSPENDED' ? t('publishing.detail.accountSuspended')
                : page.takedownReason}</span>}
            <span>{t('page.reviewRequired')}</span>
          </AlertDescription>
        </Alert>
      )}
    </>
  )
}

/**
 * Q119k: where a change of the name, logo and introduction stands, when one waits or was sent back (lines the board does
 * not draw, written as the page's own review lines). Saving the approved values again withdraws a waiting change.
 */
function ChangeState({ sponsor }: { sponsor: Sponsor | null }) {
  const { t, i18n } = useTranslation(SPONSOR)
  const change = sponsor?.change
  if (!change) return null
  const when = change.submittedAt ? new Date(change.submittedAt).toLocaleString(i18n.language,
    { month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : ''
  return change.status === 'PENDING' ? (
    <p className="text-muted-foreground text-sm" role="status" data-testid="s33-change-pending">
      {t('s33.basics.pending', { when })}</p>
  ) : (
    <Alert variant="destructive" data-testid="s33-change-rejected">
      <AlertDescription className="flex flex-col gap-1">
        <span className="whitespace-pre-wrap">{change.rejectReason
          ? t('s33.basics.rejected', { reason: change.rejectReason }) : t('s33.basics.rejectedNoReason')}</span>
        <span>{t('s33.basics.rejectedAgain')}</span>
      </AlertDescription>
    </Alert>
  )
}

/** Q119k: the page's social accounts, one row each (kind, name, remove), and a row more. */
function SocialRows({ id, socials, onChange, problem }: {
  id: string
  socials: Social[]
  onChange: (next: Social[]) => void
  problem: (field: string) => string | undefined
}) {
  const { t } = useTranslation(SPONSOR)
  const free = SOCIAL_KINDS.filter((k) => !socials.some((s) => s.kind === k))
  const update = (index: number, next: Partial<Social>) =>
    onChange(socials.map((s, i) => (i === index ? { ...s, ...next } : s)))
  return (
    <fieldset className="flex flex-col gap-3" data-testid="s33-socials">
      <legend className="mb-2 text-sm font-medium">{t('s33.website.socials')}</legend>
      {socials.map((social, index) => {
        const kindName = t(`s33.website.kinds.${social.kind}`)
        const error = problem(`socials[${index}]`)
        return (
          <div key={social.kind} className="flex flex-col gap-1" data-testid="s33-social">
            <div className="flex flex-wrap items-center gap-2">
              <Select value={social.kind} onValueChange={(kind) => update(index, { kind: kind as SocialKind })}>
                <SelectTrigger className="w-36" aria-label={t('s33.website.kind')} data-testid="s33-social-kind">
                  <SelectValue /></SelectTrigger>
                <SelectContent>
                  {[social.kind, ...free].map((k) => (
                    <SelectItem key={k} value={k}>{t(`s33.website.kinds.${k}`)}</SelectItem>))}
                </SelectContent>
              </Select>
              <Input value={social.handle} maxLength={51} autoCapitalize="none" spellCheck={false}
                placeholder={t('s33.website.handlePlaceholder')}
                aria-label={`${kindName} ${t('s33.website.handle')}`} aria-invalid={error ? true : undefined}
                aria-describedby={error ? `${id}-social-${index}-error` : undefined}
                className="min-w-0 flex-[1_1_12rem]" data-testid="s33-social-handle"
                onChange={(event) => update(index, { handle: event.target.value })} />
              <Button type="button" variant="outline" size="sm" className="rounded-full"
                data-testid="s33-social-remove" onClick={() => onChange(socials.filter((_, i) => i !== index))}>
                {t('s33.website.remove', { kind: kindName })}</Button>
            </div>
            {error && <p id={`${id}-social-${index}-error`} className="text-destructive text-sm">{error}</p>}
          </div>
        )
      })}
      {free.length > 0 && (
        <Button type="button" variant="outline" className="h-8.5 self-start rounded-full" data-testid="s33-social-add"
          onClick={() => onChange([...socials, { kind: free[0], handle: '' }])}>{t('s33.website.add')}</Button>
      )}
    </fieldset>
  )
}

/** "Page opened this month": the visits of the month so far, and the statistics. */
function MonthViews({ count, loading, failed }: { count: number | undefined; loading: boolean; failed: boolean }) {
  const { t } = useTranslation(SPONSOR)
  return (
    <div className="bg-card flex flex-col gap-1 rounded-xl border px-4 py-3" data-testid="s33-month-views">
      <p className="text-muted-foreground text-xs">{t('s33.stats.title')}</p>
      {loading ? <Skeleton className="h-7 w-24" />
        : <p className="text-xl font-extrabold" data-testid="s33-month-views-count">
          {failed ? t('s33.stats.failed') : t('s33.stats.count', { n: (count ?? 0).toLocaleString() })}</p>}
      <Link to={STATS_PATH} className="text-primary self-start text-sm font-bold underline-offset-4 hover:underline"
        data-testid="s33-stats-link">{t('s33.stats.link')}</Link>
    </div>
  )
}

/** The page's address, its language and the other languages offered (with the main one). */
function AddressBody({ draft, set, setDraft, link, id, invalid, describedBy, errorOf, problem, footer }: {
  draft: Draft
  set: <K extends keyof Draft>(key: K, value: Draft[K]) => void
  setDraft: (update: (current: Draft) => Draft) => void
  link: string
  id: string
  invalid: (field: string) => true | undefined
  describedBy: (field: string, hint?: string) => string | undefined
  errorOf: (field: string) => ReactNode
  problem: (field: string) => string | undefined
  footer: ReactNode
}) {
  const { t } = useTranslation(SPONSOR)
  const { t: tQb } = useTranslation(QB)
  // F-F9 (T10): an address typed as the link name; the person applies the name it suggests with one click.
  const address = addressInHandle(draft.handle)
  const moves = !!address && !draft.website.trim()
  const offered = offeredOf(draft)
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <Label htmlFor={`${id}-handle`}>{t('page.handle')}</Label>
        {/* A pasted address is kept whole (not cut at the name's length) so that F-F9 can read its domain. */}
        <Input id={`${id}-handle`} value={draft.handle} maxLength={address ? WEBSITE_LENGTH : HANDLE_LENGTH}
          autoCapitalize="none" spellCheck={false} aria-invalid={invalid('handle')}
          aria-describedby={describedBy('handle', address ? `${id}-handle-address` : `${id}-handle-hint`)}
          data-testid="sponsor-page-handle"
          onPaste={(event) => {
            const pasted = event.clipboardData.getData('text')
            if (addressInHandle(pasted)) {
              event.preventDefault()
              set('handle', pasted.trim())
            }
          }}
          onChange={(event) => set('handle', event.target.value)} />
        {address ? (
          <div id={`${id}-handle-address`} className="flex flex-col items-start gap-2" data-testid="sponsor-page-handle-address">
            <p className="text-sm">{t('page.handleIsAddress')}</p>
            {(address.handle || moves) && (
              <Button type="button" size="sm" variant="outline" data-testid="sponsor-page-handle-suggest"
                onClick={() => setDraft((d) => ({ ...d, handle: address.handle ?? '',
                  website: d.website.trim() ? d.website : address.website ?? '' }))}>
                {address.handle
                  ? t(moves ? 'page.handleSuggestMove' : 'page.handleSuggest', { handle: address.handle })
                  : t('page.handleMove')}
              </Button>
            )}
          </div>
        ) : (
          <p id={`${id}-handle-hint`} className="text-muted-foreground text-sm break-all">
            {t('page.handleHint', { link })}</p>
        )}
        {errorOf('handle')}
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor={`${id}-language`}>{t('page.language')}</Label>
        <Select value={draft.language} onValueChange={(next) => set('language', next as ContentLanguage)}>
          <SelectTrigger id={`${id}-language`} className="w-48" aria-describedby={`${id}-language-hint`}
            data-testid="sponsor-page-language"><SelectValue /></SelectTrigger>
          <SelectContent>
            {CONTENT_LANGUAGES.map((l) => <SelectItem key={l} value={l}>{tQb(`languages.${l}`)}</SelectItem>)}
          </SelectContent>
        </Select>
        <p id={`${id}-language-hint`} className="text-muted-foreground text-sm">{t('page.languageHint')}</p>
      </div>
      <fieldset className="flex flex-col gap-3" data-testid="sponsor-page-languages">
        <legend className="text-sm font-medium">{t('pageLanguages.title')}</legend>
        <p className="text-muted-foreground text-sm">{t('pageLanguages.hint')}</p>
        <div className="flex flex-wrap gap-4">
          {CONTENT_LANGUAGES.filter((l) => l !== draft.language).map((l) => (
            <div key={l} className="flex items-center gap-2">
              <Checkbox id={`${id}-offer-${l}`} checked={draft.extra.includes(l)} data-testid={`sponsor-page-offer-${l}`}
                onCheckedChange={(checked) => set('extra', checked === true
                  ? [...draft.extra.filter((x) => x !== l), l] : draft.extra.filter((x) => x !== l))} />
              <Label htmlFor={`${id}-offer-${l}`} className="font-normal">{tQb(`languages.${l}`)}</Label>
            </div>
          ))}
        </div>
        {problem('languages') && <p className="text-destructive text-sm">{problem('languages')}</p>}
        {offered.length > 1 && (
          <fieldset className="flex flex-col gap-2">
            <legend className="text-sm font-medium">{t('pageLanguages.main')}</legend>
            <p className="text-muted-foreground text-xs">{t('pageLanguages.mainHint')}</p>
            <RadioGroup value={offered[0]} onValueChange={(value) => set('main', value as ContentLanguage)}>
              {offered.map((l) => (
                <div key={l} className="flex items-center gap-2">
                  <RadioGroupItem id={`${id}-main-${l}`} value={l} data-testid={`sponsor-page-main-${l}`} />
                  <Label htmlFor={`${id}-main-${l}`} className="font-normal">{tQb(`languages.${l}`)}</Label>
                </div>
              ))}
            </RadioGroup>
          </fieldset>
        )}
      </fieldset>
      {footer}
    </div>
  )
}
