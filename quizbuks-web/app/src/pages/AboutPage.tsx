import { Info } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { FrameLink } from '../frame/FrameLink'
import { TitleLead } from '../frame/PageLead'
import { APP } from '../messages'
import { BrandMark } from '../qb/Illustrations'
import { legalPath } from '../qb/legal'
import { QB } from '../qb/messages'
import { OSS_LICENSES_PATH } from './ossPaths'

/** The app's version and when it was built, written by the build (vite.config.ts `define`). */
export const APP_VERSION = __QB_APP_VERSION__
export const APP_BUILT_AT = __QB_APP_BUILT_AT__

/** The day of a build as the board writes it ("11月28日", "November 28"), in the device's time zone. */
export function buildDay(at: string, language: string): string {
  const date = new Date(at)
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat(language, { month: 'long', day: 'numeric' }).format(date)
}

/** The texts linked from About, in the board's order. */
const TEXTS = [
  { kind: 'TERMS_APP', testId: 'about-row-terms' },
  { kind: 'PRIVACY', testId: 'about-row-privacy' },
  { kind: 'CONTEST_RULES', testId: 'about-row-contest' },
] as const

const ROW = 'border-border text-foreground -mx-4 flex min-h-[52px] items-center gap-3 border-b px-4 py-3 text-[15px] '
  + 'no-underline'
const LINK_ROW = `${ROW} hover:bg-muted/50 focus-visible:ring-ring/50 outline-none focus-visible:ring-[3px] focus-visible:ring-inset`

/**
 * About the app (board ㊳ About, v211; Q122b): the title with its icon; the brand's mark and name with what the app is
 * for; the version and its day; the three texts and the open-source licences (㊳b) as whole rows, no ›; the note on
 * the IP address database as plain text (the requester, 2026-12-04: DB-IP's link is the "Data" row of ㊳b, not here).
 * Readable without signing in; signing out is in the settings (㉖), not here.
 */
export function AboutPage() {
  const { t, i18n: { language } } = useTranslation(APP)
  const { t: tQb } = useTranslation(QB)
  const day = APP_BUILT_AT ? buildDay(APP_BUILT_AT, language) : ''
  return (
    <section className="flex flex-col" aria-labelledby="about-title" data-testid="about">
      <TitleLead icon={Info} id="about-title" title={t('about.title')} />
      <div className="flex flex-col items-center gap-1.5 pt-6 pb-6 text-center" data-testid="about-brand">
        <BrandMark className="size-16" />
        <p className="pt-1.5 text-[20px] leading-7 font-extrabold">{tQb('brand')}</p>
        <p className="text-muted-foreground text-[14px]" data-testid="about-tagline">{t('about.tagline')}</p>
      </div>
      <div className="border-border -mx-4 border-t" />
      <div className={ROW}>
        <span className="flex-1">{t('about.version')}</span>
        <span className="text-muted-foreground text-[14px]" data-testid="about-version">
          {day ? t('about.versionValue', { version: APP_VERSION, date: day }) : APP_VERSION}
        </span>
      </div>
      {TEXTS.map(({ kind, testId }) => (
        <FrameLink key={kind} to={legalPath(kind)} className={LINK_ROW} data-testid={testId}>
          <span className="flex-1">{tQb(`legal.kinds.${kind}`)}</span>
        </FrameLink>
      ))}
      <FrameLink to={OSS_LICENSES_PATH} className={LINK_ROW} data-testid="about-row-licenses">
        <span className="flex-1">{t('about.licenses')}</span>
      </FrameLink>
      <p className="text-muted-foreground pt-4 text-[12px] leading-5" data-testid="about-third-party">
        {t('about.dbIp')}
      </p>
    </section>
  )
}
