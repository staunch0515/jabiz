import { Skeleton } from '@jabiz/ui'
import { Check } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { SPONSOR } from '../messages'
import { FileImage } from '../qb/FileImage'
import { shortDate, shortTime } from '../rows/RowList'
import { withIssue } from '../qb/issue'
import './s33Messages'

export interface PreviewChallenge {
  publicationId: string
  name: string
  endAt: string
  /** P15 (board S33 「… · 试饮装」 / 「… · 60 学分」): the prize's name, or the Kudos a winner gets; null for neither. */
  reward?: string | null
  /** P25: its series and issue (「· 第 3 期」); none in no series. */
  series?: string | null
  issueNo?: number | null
}

export interface PreviewProduct {
  productId: string
  name: string
  image: string | null
}

export interface PagePreviewValues {
  company: string
  avatar: string | null
  cover: string | null
  /** The verified domain, when the company is verified now. */
  domain: string | null
  headline: string
  intro: string
  /** `null` while they are read: a grey line where 「还没有挑战」 would be, which the challenges grow from. */
  challenges: readonly PreviewChallenge[] | null
  products: readonly PreviewProduct[]
}

/** The first letter of a name (any script), for a logo not uploaded yet. */
const initialOf = (name: string) => Array.from(name.trim())[0]?.toUpperCase() ?? '·'

/**
 * The Sponsor page as Takers see it in the App (board S33's right column): a picture of a phone with the cover, the
 * logo, the name, the verified line, the tagline, the live challenges, the products and "About us", drawn from what
 * is typed. A picture, not the page: the App draws the real one.
 */
export function PagePreview({ values, language }: { values: PagePreviewValues; language: string }) {
  const { t, i18n } = useTranslation(SPONSOR)
  // Board S33 「今天 20:00 截止」: to the minute, 「今天」 on the day itself. The day is read once (a render must not read
  // the clock).
  const [opened] = useState(() => Date.now())
  const today = new Date(opened).toDateString()
  // P15 (board S33): 「今天 20:00 截止 · 试饮装」 in the warning colour on the day itself, else 「还有 20 天 · 60 学分」 (as
  // the App's start page counts days); a past or under-a-day end on another day keeps its date.
  const when = (endAt: string): { text: string; soon: boolean } => {
    const at = new Date(endAt)
    if (at.toDateString() === today) {
      return { text: t('s33.preview.ends', { time: t('s33.preview.today', { time: shortTime(at, i18n.language) }) }), soon: true }
    }
    // S33: whole days from a day on; under a day (or ended) its date, in the warning colour while still open.
    const ms = at.getTime() - opened
    const days = Math.floor(ms / 86_400_000)
    if (days >= 1) return { text: t('s33.preview.daysLeft', { count: days }), soon: false }
    return { text: t('s33.preview.ends', { time: shortDate(at, i18n.language, true) }), soon: ms > 0 }
  }
  const line = (c: PreviewChallenge) => {
    const at = when(c.endAt)
    return { ...at, text: [at.text, ...(c.reward ? [c.reward] : [])].join(' · ') }
  }
  return (
    <figure className="flex flex-col items-center gap-3" data-testid="s33-preview">
      <figcaption className="text-muted-foreground text-sm" data-testid="s33-preview-label">
        {t('s33.preview.label', { language })}
      </figcaption>
      <div className="bg-qb-device-frame w-full max-w-[300px] rounded-[2.25rem] p-2">
        <div className="bg-card text-card-foreground overflow-hidden rounded-[1.75rem] pb-4">
          <div className="bg-muted relative h-28">
            {values.cover && <FileImage fileId={values.cover} variant="w640" alt="" className="size-full object-cover" />}
            <div className="border-card bg-qb-desk-avatar text-qb-desk-avatar-foreground absolute -bottom-7 left-4 flex size-14
              items-center justify-center overflow-hidden rounded-[14px] border-[3px] text-2xl font-extrabold">
              {values.avatar
                ? <FileImage fileId={values.avatar} variant="w128" alt="" className="size-full object-cover" />
                : <span aria-hidden>{initialOf(values.company || '·')}</span>}
            </div>
          </div>
          <div className="flex flex-col gap-1 px-4 pt-9">
            <p className="text-lg font-bold" data-testid="s33-preview-company">
              {values.company || t('s33.preview.noCompany')}
            </p>
            {values.domain && (
              <p className="text-primary flex items-center gap-1 text-xs" data-testid="s33-preview-verified">
                <Check aria-hidden className="size-3" />{t('s33.preview.verified', { domain: values.domain })}
              </p>
            )}
            {values.headline && (
              <p className="text-muted-foreground text-sm" data-testid="s33-preview-headline">{values.headline}</p>
            )}
          </div>
          <div className="flex flex-col gap-2 px-4 pt-4" data-testid="s33-preview-challenges">
            <p className="text-xs font-bold">{t('s33.preview.challenges')}</p>
            {values.challenges === null
              ? <p className="text-xs" aria-hidden data-testid="s33-preview-challenges-placeholder">
                <span className="flex h-[1lh] items-center"><Skeleton className="h-3 w-1/2" /></span>
              </p>
              : values.challenges.length === 0
              ? <p className="text-muted-foreground text-xs">{t('s33.preview.noChallenges')}</p>
              : values.challenges.slice(0, 3).map((c) => (
                <div key={c.publicationId} className="bg-muted rounded-lg px-3 py-2" data-testid="s33-preview-challenge">
                  <p className="truncate text-xs font-bold">{withIssue(c.name, c, t)}</p>
                  {c.endAt && (
                    <p className={line(c).soon ? 'text-warning text-xs' : 'text-muted-foreground text-xs'}
                      data-testid="s33-preview-challenge-when">{line(c).text}</p>
                  )}
                </div>
              ))}
          </div>
          {values.products.length > 0 && (
            <div className="flex flex-col gap-2 px-4 pt-4" data-testid="s33-preview-products">
              <p className="text-xs font-bold">{t('s33.preview.products')}</p>
              <div className="grid grid-cols-3 gap-2">
                {values.products.slice(0, 3).map((p) => (
                  <div key={p.productId} className="bg-muted aspect-[4/3] overflow-hidden rounded-md" title={p.name}>
                    {p.image && <FileImage fileId={p.image} variant="w128" alt={p.name} className="size-full object-cover" />}
                  </div>
                ))}
              </div>
            </div>
          )}
          {values.intro.trim() && (
            <div className="flex flex-col gap-1 px-4 pt-4">
              <p className="text-xs font-bold">{t('s33.preview.about')}</p>
              <p className="text-muted-foreground line-clamp-2 text-xs" data-testid="s33-preview-about">{values.intro}</p>
            </div>
          )}
        </div>
      </div>
      <p className="text-muted-foreground max-w-[300px] text-center text-xs">{t('s33.preview.note')}</p>
    </figure>
  )
}
