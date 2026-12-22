import { ApiError, changeLanguage, languages, LANGUAGE_NAMES, type Language } from '@jabiz/client'
import { Check, CircleCheck, Mail } from 'lucide-react'
import {
  createContext, useContext, useEffect, useState, useSyncExternalStore, type ComponentProps, type MouseEvent,
  type ReactNode,
} from 'react'
import { useTranslation } from 'react-i18next'
import { useHasAppearance } from '../components/appearance'
import { EnvironmentBadge } from '../components/environment-badge'
import { ThemeToggle } from '../components/theme-toggle'
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../components/ui/select'
import { useIsMobile } from '../hooks/use-mobile'
import { cn } from '../lib/utils'
import {
  EntryFieldLabelsContext, EntryFieldMessagesContext, EntryLookContext, useEntryLook, type EntryFieldLabels,
  type EntryFieldMessages, type EntryLook,
} from './look'
import { AUTH_NAMESPACE } from './messages'

/**
 * What the left column of the entry pages says on a wide screen (suggestion ②): one sentence, up to three points and
 * an illustration, in the page's language (the application passes texts of its own messages). On a phone only the
 * sentence remains, as one line above the form.
 */
export interface EntryIntro {
  /** One sentence: what the application is for. */
  sentence: ReactNode
  /** A few points (three, by convention); wide screens only. */
  points?: readonly ReactNode[]
  /** A picture (an <img> with its alternative text, or a decorative one with an empty one); wide screens only. */
  illustration?: ReactNode
  /**
   * A block of the application's own under the points (phase 17zz39): the steps of becoming someone, say; wide screens
   * only. A page's own intro gives its own (the sign-up page's steps, not the sign-in page's).
   */
  aside?: ReactNode
}

/**
 * A notice over the whole page: offline, the service not answering,
 * a new version, "open this in your browser" inside another app's browser, and the like — the application's nodes.
 * On a phone only the first active one is shown in full; the other active ones collapse to their one-line `summary`.
 */
export interface EntryNotice {
  key: string
  content: ReactNode
  /** One line standing for the notice when it is collapsed on a phone; never collapsed without one. */
  summary?: ReactNode
  /**
   * Whether it shows anything now (default true): only an active notice takes the one place expanded on a phone. An
   * inactive one is still rendered (a notice may watch for something and open a dialog by itself).
   */
  active?: boolean
}

/**
 * The way to the other side of the application under the sign-in and sign-up forms (suggestion ①, gap 7): "Publishing
 * quizzes? Go there →". The texts are the application's own messages; nothing is assumed about the other side's name.
 */
export interface EntryOtherEntry {
  /** What the other side is for, as the person would say it. */
  text: ReactNode
  /** The other side's address; a full page load (it is usually another frontend). */
  href: string
  /** The link's text; "Go there" when absent. */
  link?: ReactNode
}

/** What every entry page of a frontend shares (set once around them with {@link EntryLayoutProvider}). */
export interface EntryLayoutSettings {
  /** The application's name (and mark), the page's heading (h1); a page's own `brand` wins. */
  brand?: ReactNode
  intro?: EntryIntro
  notices?: readonly EntryNotice[]
  /** The links of the footer: help, terms, privacy (gap 8). */
  links?: ReactNode
  otherEntry?: EntryOtherEntry
  /** Small print in the footer: the build the page is from, say. */
  footer?: ReactNode
  /** Offers the appearance (light, dark, system) when an AppearanceProvider is around; default true. */
  appearance?: boolean
  /**
   * The pages' look (phase 17zz30, 12 §13.1): `open` draws no card — the mark and name centred above the form on a
   * phone; on a wide screen a column with the name in large type and the form, the mark large beside it — with pill
   * buttons and fields labelled inside. `card` (the default) is the look of before.
   */
  look?: EntryLook
  /**
   * How the language is chosen (phase 17zz39): a `select` (the default) or the languages side by side as `links`, the
   * current one marked.
   */
  languageChoice?: EntryLanguageChoice
  /**
   * With the `open` look, where the fields have their label (phase 17zz35): `inside` the box (the default) or `above`
   * it, the box then 48 px high. Since phase 17zz42 also with the `panel` look: `inside` keeps the icon and the
   * placeholder (the default), `above` puts a visible label over a 44 px box with no icon.
   */
  fieldLabels?: EntryFieldLabels
  /** The application's mark (its logo, decorative): beside the name on a phone, large beside the column on a wide screen (`open`). */
  mark?: ReactNode
  /**
   * With the `panel` look, a round sign above each card's title saying how things stand (phase 17zz39, QuizBuks board
   * S2): done ✓, look in the mailbox ✉, the link is no good !. The blocks say which (`titleIcon`); off by default.
   */
  titleIcons?: boolean
  /**
   * The colour of the `alert` title icon (phase 17zz43, QuizBuks board S2-6): `destructive` (the default, red as
   * before) or `warning` — the brand's `--entry-warn` / `--entry-warn-foreground` (light and dark each), else a tint of
   * the theme's `--warning` and `--warning` itself. The icon is decorative; the title says it in words.
   */
  alertTone?: EntryAlertTone
  /**
   * With the `panel` look, the intro's points also on a phone (phase 17zz43, QuizBuks board S1a): the brand strip
   * above the card then holds the name, the sentence and the ✓ points. Off by default (17zz39: wide screens only).
   */
  phonePoints?: boolean
  /**
   * With the `open` look, the narrow phone layout (phase 17zz58, QuizBuks board ㉞): below the wide layout the column
   * stands 24 px from each side (its content up to 24rem wide) and the row of the mark and the name starts at the
   * left; the footer's links are rows across the page and the appearance a button at the right of a row of its own
   * (17zz59, board ㉞g). Off by default: 38 px in, the row centred and the footer one line, as before.
   */
  compactPhone?: boolean
  /**
   * With the `above` labels, `reserved` keeps one line under each field for its error (phase 17zz63): an error that
   * appears or goes moves nothing under the field. `shown` (the default) adds the line with the error, as before.
   */
  fieldMessages?: EntryFieldMessages
  /**
   * With `compactPhone`, where a phone has the language and the appearance (phase 17zz67, QuizBuks board ㉞2):
   * `brandRow` puts both at the right of the row of the mark and the name (a row 44 px high: the appearance a round
   * 34 px button, then the language), with no row of their own above the column and no appearance row in the footer.
   * `apart` (the default) as before. A wide screen is unchanged.
   */
  phoneControls?: EntryPhoneControls
  /**
   * With `compactPhone`, the footer's links on a phone (phase 17zz67, board ㉞2): `rows` (the default, ㉞g) each a row
   * across the page; `row` one row of cells as wide as their labels within the column's sides, the first and last at
   * the sides and the gaps between equal, 52 px high under a thin line, 12 px; a label breaks only where its text has a
   * line break (`\n`). A wide screen is unchanged.
   */
  phoneFooter?: EntryPhoneFooter
}

/** Where a phone has the language and the appearance (`phoneControls`). */
export type EntryPhoneControls = 'apart' | 'brandRow'

/** How a phone lays out the footer's links (`phoneFooter`). */
export type EntryPhoneFooter = 'rows' | 'row'

/** The colour of the `alert` title icon: red (`destructive`, the default) or the warning colours. */
export type EntryAlertTone = 'destructive' | 'warning'

/** The sign above a card's title (`titleIcons`): done, mailed, or a problem. */
export type EntryTitleIcon = 'ok' | 'mail' | 'alert'

const EntryLayoutContext = createContext<EntryLayoutSettings>({})

/**
 * Sets what the entry pages share (phase 17zk): the brand column, the notices, the footer's links, the way to the
 * other side. The platform's blocks (sign-in, sign-up, the second step, password reset, the identity provider's
 * return, every page of a mailed link, unsubscribing) take it from here; what a page is given itself wins.
 */
export function EntryLayoutProvider({ children, ...settings }: EntryLayoutSettings & { children: ReactNode }) {
  const outer = useContext(EntryLayoutContext)
  return <EntryLayoutContext.Provider value={{ ...outer, ...settings }}>{children}</EntryLayoutContext.Provider>
}

/** How the entry pages offer the language: a select, or the languages side by side (phase 17zz39). */
export type EntryLanguageChoice = 'select' | 'links'

/** The shared settings of the entry pages around this one. */
export function useEntryLayout(): EntryLayoutSettings {
  return useContext(EntryLayoutContext)
}

export interface EntryLayoutProps extends EntryLayoutSettings {
  /** What the page is for (its title, h2): "Sign in", "Reset your password". */
  title: string
  children: ReactNode
  /** The test id of the form's card. */
  testId?: string
  /** Classes of the page's `<main>`, as `AuthFrame`'s were. */
  className?: string
  /** In place of the title at the top of the card: the tabs of signing in and signing up ({@link EntryTabs}). */
  tabs?: ReactNode
  /** Under the form, inside its card: a hint about this page (the sponsor's "already answering quizzes?"). */
  below?: ReactNode
  /** Shows the way to the other side (`otherEntry`) under the card: on the sign-in and sign-up forms. */
  showOtherEntry?: boolean
  /** The content brings its own heading (`h2`, say a `PageState`): the card shows no title of its own. */
  ownHeading?: boolean
  /** With the `open` look: the page's title is for screen readers only (the first step of signing in, as the brand says it). */
  quietTitle?: boolean
  /** How things stand, drawn above the title where the frontend asks for it (`titleIcons`). */
  titleIcon?: EntryTitleIcon
  /**
   * With the `open` look, the `ok` sign as a ringed ✓ in the title's line instead of the round sign above it (phase
   * 17zz50, QuizBuks board ㉟m v249: a result on the page of a form, not a page of its own).
   */
  titleIconInline?: boolean
  /**
   * With the `open` look, `false` hides the row of the mark and the name below the wide layout (`lg`: phones and
   * tablets; phase 17zz51, QuizBuks board ㉟: the title alone at the top); the name stays the page's heading for screen
   * readers, and on a wide screen as before. Since phase 17zz63 the hidden row keeps its place, so that the column does
   * not jump when a step without it follows a step with it.
   */
  brandOnPhone?: boolean
}

/** The round sign above a card's title (phase 17zz39): decorative, the title says it in words. */
function TitleIcon({ icon, tone }: { icon: EntryTitleIcon; tone: EntryAlertTone }) {
  const alert = tone === 'warning'
    ? 'bg-[var(--entry-warn,color-mix(in_oklab,var(--warning)_12%,transparent))] text-[var(--entry-warn-foreground,var(--warning))]'
    : 'bg-destructive/10 text-destructive'
  return (
    <span aria-hidden data-slot="entry-title-icon" data-icon={icon} data-tone={icon === 'alert' ? tone : undefined}
      className={cn('flex size-12 shrink-0 items-center justify-center rounded-full text-[1.375rem] font-extrabold',
        icon === 'ok' ? 'bg-primary/10 text-primary' : icon === 'alert' ? alert : 'bg-muted text-foreground')}>
      {icon === 'ok' ? <Check className="size-6" /> : icon === 'mail' ? <Mail className="size-6" /> : '!'}
    </span>
  )
}

/**
 * The template of the pages before a session (phase 17zk; docs/design/12-frontend.md section 14): the notices over
 * the page, a top bar with the brand and the language at the top right, on a wide
 * screen a column about the application beside the form (one line above it on a phone, the form staying on the first
 * screen), the form's card with its title or tabs, a hint under the form, the way to the other side, and a footer with
 * the application's links, the appearance and the build. Without an intro the card stands alone in the middle.
 */
export function EntryLayout(props: EntryLayoutProps) {
  const shared = useEntryLayout()
  const { t, i18n } = useTranslation(AUTH_NAMESPACE)
  // A page without a brand of its own or around it names itself (the heading is never empty).
  const brand = props.brand ?? shared.brand ?? props.title
  const intro = props.intro ?? shared.intro
  const notices = props.notices ?? shared.notices ?? []
  const links = props.links ?? shared.links
  const otherEntry = props.otherEntry ?? shared.otherEntry
  const footer = props.footer ?? shared.footer
  const offerAppearance = useHasAppearance() && (props.appearance ?? shared.appearance ?? true)
  const { title, children, testId, className, tabs, below, showOtherEntry, ownHeading } = props
  const phone = useIsMobile()
  const expanded = phone ? notices.find((n) => n.active !== false)?.key : undefined
  const anyActive = notices.some((n) => n.active !== false)
  const look = props.look ?? shared.look ?? 'card'
  const fieldLabels = props.fieldLabels ?? shared.fieldLabels ?? 'inside'
  const fieldMessages = props.fieldMessages ?? shared.fieldMessages ?? 'shown'
  const mark = props.mark ?? shared.mark
  const titleIcon = (props.titleIcons ?? shared.titleIcons) && props.titleIcon && !tabs && !props.quietTitle
    ? <TitleIcon icon={props.titleIcon} tone={props.alertTone ?? shared.alertTone ?? 'destructive'} /> : null
  const phonePoints = props.phonePoints ?? shared.phonePoints ?? false
  const compactPhone = props.compactPhone ?? shared.compactPhone ?? false
  const footerRow = compactPhone && (props.phoneFooter ?? shared.phoneFooter) === 'row'
  // ✓ ringed (㉟m) or ✉ (phase 17zz51, ㉟) in the title's line.
  const inlineSign = Boolean(titleIcon) && (props.titleIcon === 'ok' || props.titleIcon === 'mail')
    && props.titleIconInline === true

  const noticesStrip = (
    <div data-slot="entry-notices" className="flex flex-col">
      {notices.length > 0 && (
        // No strip of its own while no notice shows anything.
        <div className={cn('mx-auto flex w-full max-w-6xl flex-col gap-2 px-4', anyActive && 'pt-3')}>
          {notices.map((notice) => phone && notice.summary && notice.active !== false && notice.key !== expanded ? (
            <details key={notice.key} data-slot="entry-notice" data-collapsed="" className="text-sm">
              <summary className="text-muted-foreground cursor-pointer truncate py-1">{notice.summary}</summary>
              {notice.content}
            </details>
          ) : (
            <div key={notice.key} data-slot="entry-notice" className="empty:hidden">{notice.content}</div>
          ))}
        </div>
      )}
    </div>
  )
  const wide = useIsWide()
  const languageLinks = (props.languageChoice ?? shared.languageChoice) === 'links'
  const languageChoice = languages.length > 1 && (languageLinks ? (
    <div role="group" aria-label={t('common.language')} data-testid="entry-language" data-slot="entry-language-links"
      className="flex shrink-0 flex-wrap gap-0.5 text-[0.8125rem]">
      {languages.map((lang) => {
        const current = lang === i18n.language
        return (
          <button key={lang} type="button" lang={lang} aria-pressed={current} data-testid={`entry-language-${lang}`}
            onClick={() => void changeLanguage(lang as Language)}
            className={cn('focus-visible:ring-ring/50 rounded-md px-2 py-1 outline-none focus-visible:ring-[3px]',
              current ? 'font-extrabold' : 'text-muted-foreground hover:text-foreground')}>
            {/* As wide as in bold whichever is current (17zz63): choosing a language moves none of them. */}
            <span className="grid justify-items-center">
              <span className="[grid-area:1/1]">{LANGUAGE_NAMES[lang]}</span>
              <span aria-hidden className="invisible font-extrabold [grid-area:1/1]">{LANGUAGE_NAMES[lang]}</span>
            </span>
          </button>
        )
      })}
    </div>
  ) : (
    <Select value={i18n.language} onValueChange={(lang) => void changeLanguage(lang as Language)}>
      <SelectTrigger size="sm" aria-label={t('common.language')} data-testid="entry-language"
        // One size in every language (17zz67, board ㉞2): 96 × 34 with the name centred in the room left of the
        // chevron, so that choosing a language moves neither the chevron nor the edges.
        className={LANGUAGE_CHIP_CLASS}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {languages.map((lang) => (
          <SelectItem key={lang} value={lang} lang={lang}>
            {LANGUAGE_NAMES[lang]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  ))

  if (look === 'panel') {
    // Phase 17zz39 (QuizBuks board S1): a full-height column of the brand on a wide screen — the name, the sentence as
    // the page's heading, the points, the application's own block, the way to the other side at its foot — and beside
    // it the language, the form's card and the footer's links. On a phone the column is a strip with the name and the
    // sentence above the card (the form stays on the first screen); the points and the block are wide screens' only,
    // unless the frontend asks for the points there too (`phonePoints`, 17zz43).
    // On a phone the language sits at the right of the strip's top row, beside the name (17zz63): the control does not
    // move whatever the strip under it holds in the language it shows; on a wide screen it stays at the top right.
    const languageInStrip = !wide && languageChoice
    const other = showOtherEntry && otherEntry && (
      <p data-testid="entry-other" className="text-sm">
        {otherEntry.text}{' · '}
        <a href={otherEntry.href} className="font-bold underline underline-offset-4">
          {otherEntry.link ?? t('entry.goThere')}
        </a>
      </p>
    )
    return (
      <EntryLookContext.Provider value="panel">
        <EntryFieldLabelsContext.Provider value={fieldLabels}>
        <EntryFieldMessagesContext.Provider value={fieldMessages}>
        <div data-slot="entry-layout" data-look="panel" data-layout={intro ? 'columns' : 'single'}
          className="bg-background text-foreground flex min-h-screen flex-col lg:flex-row">
          <EnvironmentBadge />
          <section data-slot="entry-panel" aria-label={t('entry.about')}
            // At least one screen high and kept in view on a wide screen (phase 17zz63): a card taller than the screen does not
            // stretch the column (`self-start`), so its sentence stays where it is whatever the card holds. A window lower
            // than the column's content makes the column taller, never a scroll bar of its own in the middle of the page (17zz64).
            className={cn('flex flex-col gap-2 px-5 py-4 lg:sticky lg:top-0 lg:min-h-screen lg:flex-[1_1_520px] lg:gap-7 lg:self-start lg:px-14 lg:pt-10 lg:pb-8',
              'bg-[var(--entry-panel,var(--primary))] text-[var(--entry-panel-foreground,var(--primary-foreground))]')}>
            <div data-slot="entry-strip-top" className="flex min-w-0 items-start gap-1.5">
              {intro
                ? <p data-slot="entry-brand" className="flex min-w-0 flex-1 items-center gap-2 text-[0.9375rem] font-extrabold break-words">{brand}</p>
                : <h1 data-slot="entry-brand" className="flex min-w-0 flex-1 items-center gap-2 text-[0.9375rem] font-extrabold break-words">{brand}</h1>}
              {languageInStrip && <div data-slot="entry-strip-language"
                // The strip's own colour, not the page's muted one (the links and the select sit on the dark strip); the
                // links a size smaller and closer, so the name beside them stays on one line.
                className="-my-0.5 shrink-0 [&_[data-slot=entry-language-links]]:gap-0 [&_[data-slot=entry-language-links]]:text-xs [&_[data-slot=select-trigger]]:text-inherit! [&_button]:px-0.5 [&_button]:text-inherit!">{languageInStrip}</div>}
            </div>
            {intro && (
              // From a fixed place near the top, not centred (17zz63): the sign-up's own block under the points does not
              // move the sentence.
              <div className="flex flex-col gap-5 lg:max-w-[520px] lg:pt-[max(0px,calc(50vh-13.5rem))]">
                <h1 data-slot="entry-intro-sentence"
                  className="text-lg leading-snug font-extrabold lg:text-[2.5rem] lg:leading-tight">
                  {intro.sentence}
                </h1>
                {intro.points && intro.points.length > 0 && (
                  <ul data-slot="entry-intro-points"
                    className={phonePoints
                      ? 'flex flex-col gap-2 text-[0.9375rem] leading-normal lg:gap-3.5 lg:text-[1.0625rem] lg:leading-relaxed'
                      : 'hidden flex-col gap-3.5 text-[1.0625rem] leading-relaxed lg:flex'}>
                    {intro.points.map((point, index) => (
                      <li key={index} className="flex items-start gap-2">
                        <Check aria-hidden className="mt-1 size-4 shrink-0" />
                        <span>{point}</span>
                      </li>
                    ))}
                  </ul>
                )}
                {intro.aside && <div data-slot="entry-intro-aside" className="hidden lg:block">{intro.aside}</div>}
                {intro.illustration && (
                  <div data-slot="entry-intro-illustration" className="hidden lg:block">{intro.illustration}</div>
                )}
              </div>
            )}
            {/* At the column's foot (17zz63): what sign-up adds under the points does not move it. */}
            {other && <div data-slot="entry-panel-other" className="hidden opacity-90 lg:mt-auto lg:block">{other}</div>}
          </section>
          <div data-slot="entry-side"
            // At least one screen high on a wide screen (17zz63): the footer comes after the card, at the foot of the
            // screen while the card is shorter (so a card growing within the screen pushes nothing) and under the card when
            // it is taller, never over it.
            className="flex min-w-0 flex-1 flex-col lg:min-h-screen lg:flex-[1_1_560px]">
            <header data-slot="entry-header" className="flex flex-col">
              {noticesStrip}
              {wide && (
                <div data-slot="entry-top" className="flex min-h-12 items-center justify-end px-3 pt-2 lg:px-14 lg:pt-8">
                  {languageChoice}
                </div>
              )}
            </header>
            <main data-slot="entry-main"
              // Phase 17zz63: the card from a fixed place near the top (where a sign-in card stood centred), not centred:
              // a card that grows or shrinks (the tabs, an error, the next step) grows downwards and moves nothing.
              className={cn('flex flex-1 flex-col items-center gap-4 px-4 pt-4 pb-6 lg:px-14 lg:pt-[max(0px,calc(50vh-24rem))]', className)}>
              <Card data-testid={testId}
                className={cn('w-full max-w-[420px] gap-0 rounded-2xl py-0',
                  '[&_[data-slot=button].w-full]:min-h-11 [&_[data-slot=button].w-full]:rounded-full [&_[data-slot=button].w-full]:font-bold')}>
                <CardContent className="flex flex-col gap-4 p-5 sm:p-7">
                  {tabs}
                  {!ownHeading && titleIcon}
                  {!ownHeading && (
                    <h2 data-slot="entry-title" className={cn('text-xl font-extrabold', (props.quietTitle || tabs) && 'sr-only')}>
                      {title}
                    </h2>
                  )}
                  {children}
                  {below && (
                    <div data-slot="entry-below" className="bg-muted/60 text-muted-foreground rounded-xl px-3.5 py-3 text-sm leading-relaxed">
                      {below}
                    </div>
                  )}
                </CardContent>
              </Card>
              {other && <div className="text-muted-foreground w-full max-w-[420px] text-center lg:hidden">{other}</div>}
            </main>
            {(links || offerAppearance || footer) && (
              <footer data-slot="entry-footer"
                className="text-muted-foreground mt-auto flex w-full flex-wrap items-center justify-center gap-x-[18px] gap-y-1 px-4 pt-2 pb-8 text-[0.8125rem]">
                {links && <nav aria-label={t('entry.links')} data-testid="entry-links" className="flex flex-wrap justify-center gap-x-[18px] gap-y-1">{links}</nav>}
                {offerAppearance && <ThemeToggle />}
                {footer && <p className="text-xs" data-testid="auth-footer">{footer}</p>}
              </footer>
            )}
          </div>
        </div>
        </EntryFieldMessagesContext.Provider>
        </EntryFieldLabelsContext.Provider>
      </EntryLookContext.Provider>
    )
  }

  if (look === 'open') {
    // Q113 §9.4 as measured on x.com: no card; pills 46 px, the main one near black; the column 384 px wide, 36 px in.
    // Board ㉞2 (17zz67): on a phone the appearance and the language at the right of the brand row.
    const controlsInRow = compactPhone && !wide && (props.phoneControls ?? shared.phoneControls) === 'brandRow'
    const brandHidden = props.brandOnPhone === false
    return (
      <EntryLookContext.Provider value="open">
        <EntryFieldLabelsContext.Provider value={fieldLabels}>
        <EntryFieldMessagesContext.Provider value={fieldMessages}>
        <div data-slot="entry-layout" data-look="open" data-layout={intro ? 'columns' : 'single'}
          className="bg-background text-foreground flex min-h-screen flex-col">
          <EnvironmentBadge />
          <header data-slot="entry-header" className="flex flex-col">
            {noticesStrip}
            {!controlsInRow && (
              <div data-slot="entry-top" className="flex min-h-12 items-center justify-end px-2 pt-2">{languageChoice}</div>
            )}
          </header>
          <main data-slot="entry-main"
            // Phase 17zz63: the column from a fixed place (where the first step stood centred), not centred, so that
            // the steps of a form do not move it; the mark stays centred on the page.
            className={cn('flex flex-1 flex-col lg:flex-row lg:items-start lg:gap-8 lg:px-9 lg:pt-[max(2rem,calc(50vh-18.75rem))] lg:pb-8', className)}>
            <div data-slot="entry-form" data-testid={testId} data-compact={compactPhone ? '' : undefined}
              className={cn('mx-auto flex w-full flex-col gap-5 pb-8 lg:mx-0 lg:w-[24rem] lg:shrink-0 lg:px-0',
                // The compact one 24 px in (board ㉞), its content up to 24rem wide; else 38 px in a 24rem column.
                compactPhone ? 'max-w-[27rem] px-6' : 'max-w-[24rem] px-[38px]',
                '[&_[data-slot=button].w-full]:h-[2.875rem] [&_[data-slot=button].w-full]:rounded-full [&_[data-slot=button].w-full]:text-[0.9375rem] [&_[data-slot=button].w-full]:font-bold',
                // A line at the foot of the page on a phone (`MailSent`'s `spamAtFoot`, 17zz51): the column fills the page.
                'max-lg:has-[[data-slot=entry-foot]]:flex-1', OPEN_OUTLINE_CLASS)}>
              {/* Hidden on a phone, the row keeps its place (17zz63) and a copy of the name is the heading there. */}
              {props.brandOnPhone === false && <h1 className="sr-only lg:hidden">{brand}</h1>}
              <div data-slot="entry-brand-row" data-on-phone={brandHidden ? 'no' : undefined}
                data-controls={controlsInRow ? '' : undefined}
                className={cn('flex items-center gap-2.5 lg:mb-5 lg:justify-start', compactPhone ? 'justify-start' : 'justify-center',
                  // With the controls in it the row stays visible; only the mark and the name keep their place unseen.
                  brandHidden && !controlsInRow && 'max-lg:invisible',
                  // ㉞2: 44 px high, 8 px between the mark (28 px), the name (17 px, one line) and the two controls.
                  controlsInRow && 'h-11 shrink-0 gap-2')}>
                {mark && <span aria-hidden className={cn('flex shrink-0 lg:hidden [&>*]:size-full',
                  controlsInRow ? 'size-7' : 'size-[30px]', controlsInRow && brandHidden && 'invisible')}>{mark}</span>}
                <h1 data-slot="entry-brand"
                  className={cn('min-w-0 break-words lg:text-[4rem] lg:leading-[1.15] lg:font-semibold lg:tracking-tight',
                    controlsInRow ? 'flex-1 truncate text-[17px] leading-6 font-extrabold' : 'text-xl leading-6 font-bold',
                    controlsInRow && brandHidden && 'invisible')}>
                  {brand}
                </h1>
                {controlsInRow && (offerAppearance || languageChoice) && (
                  <div data-slot="entry-controls" className="flex shrink-0 items-center gap-2">
                    {offerAppearance && <ThemeToggle className={APPEARANCE_CHIP_CLASS} />}
                    {languageChoice}
                  </div>
                )}
              </div>
              {intro && <p data-slot="entry-intro-sentence" className={cn('text-muted-foreground lg:text-left', compactPhone ? 'text-left' : 'text-center')}>{intro.sentence}</p>}
              {tabs}
              {/* The sign above the title also with this look (phase 17zz50, QuizBuks board ㉟h), close over it. */}
              {!ownHeading && titleIcon && !inlineSign && <div className="-mb-2">{titleIcon}</div>}
              {!ownHeading && (
                <h2 data-slot="entry-title"
                  className={cn('text-[1.9375rem] leading-9 font-extrabold', inlineSign && 'flex items-center gap-2.5',
                    (props.quietTitle || tabs) && 'sr-only')}>
                  {inlineSign && (props.titleIcon === 'mail' ? (
                    <Mail aria-hidden data-slot="entry-title-icon" data-icon="mail" strokeWidth={2}
                      className="text-primary size-[0.85em] shrink-0" />
                  ) : (
                    <CircleCheck aria-hidden data-slot="entry-title-icon" data-icon="ok" strokeWidth={2.4}
                      className="text-primary size-[0.9em] shrink-0" />
                  ))}
                  {title}
                </h2>
              )}
              {children}
              {below && <div data-slot="entry-below" className="text-muted-foreground text-sm">{below}</div>}
              {showOtherEntry && otherEntry && (
                <p data-testid="entry-other" className="text-muted-foreground text-center text-sm">
                  {otherEntry.text}{' '}
                  <a href={otherEntry.href} className="text-primary font-bold underline-offset-4 hover:underline">
                    {otherEntry.link ?? t('entry.goThere')}
                  </a>
                </p>
              )}
            </div>
            {mark && (
              <div data-slot="entry-mark" aria-hidden
                className="hidden flex-1 items-center justify-center lg:flex lg:self-stretch [&>*]:size-auto [&>*]:max-h-[440px] [&>*]:w-full [&>*]:max-w-[440px]">
                {mark}
              </div>
            )}
          </main>
          {(links || (offerAppearance && !controlsInRow) || footer) && (
            <footer data-slot="entry-footer" data-rows={compactPhone && !footerRow ? '' : undefined}
              data-row={footerRow ? '' : undefined}
              className={cn('text-muted-foreground flex w-full flex-wrap items-center justify-center gap-x-3 gap-y-1 px-4 py-3 text-[0.6875rem]',
                // Compact on a phone (board ㉞g, as ㉖+ and ②c): each link a row across the page, 14 px, thin lines
                // between, under a band of 8 px; the appearance in a row of its own at the right. A wide screen as before.
                compactPhone && !footerRow && 'max-lg:border-muted max-lg:flex-col max-lg:items-stretch max-lg:gap-0 max-lg:border-t-8 max-lg:px-0 max-lg:pt-1 max-lg:pb-6 max-lg:text-sm',
                // Board ㉞2: one row within the column's sides, at the foot of the screen.
                footerRow && 'max-lg:mx-auto max-lg:max-w-[27rem] max-lg:flex-col max-lg:items-stretch max-lg:gap-0 max-lg:px-6 max-lg:pt-0 max-lg:pb-[env(safe-area-inset-bottom)] max-lg:text-xs')}>
              {links && <nav aria-label={t('entry.links')} data-testid="entry-links"
                className={cn('flex flex-wrap justify-center gap-x-3 gap-y-1', compactPhone && !footerRow && FOOTER_ROWS_CLASS,
                  footerRow && FOOTER_ROW_CLASS)}>{links}</nav>}
              {offerAppearance && !controlsInRow && (compactPhone ? (
                <div data-slot="entry-appearance-row"
                  className="max-lg:border-border flex max-lg:justify-end max-lg:border-t max-lg:px-6 max-lg:pt-2">
                  <ThemeToggle className="max-lg:border-input max-lg:size-10 max-lg:rounded-full max-lg:border" />
                </div>
              ) : <ThemeToggle />)}
              {footer && <p data-testid="auth-footer" className={cn(compactPhone && 'max-lg:px-6 max-lg:pt-2 max-lg:text-xs')}>{footer}</p>}
            </footer>
          )}
        </div>
        </EntryFieldMessagesContext.Provider>
        </EntryFieldLabelsContext.Provider>
      </EntryLookContext.Provider>
    )
  }

  return (
    <div
      data-slot="entry-layout"
      data-layout={intro ? 'columns' : 'single'}
      className="bg-background text-foreground flex min-h-screen flex-col"
    >
      {/* A test system's mark (phase 17zz27) is a corner badge: no room of the page. */}
      <EnvironmentBadge />
      {/* The notices belong to the page's banner landmark, above its top bar. */}
      <header data-slot="entry-header" className="flex flex-col">
        {noticesStrip}
        <div data-slot="entry-top" className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-4 py-3">
          {/* A long name wraps, as the card's heading did. */}
          <h1 data-slot="entry-brand" className="min-w-0 text-xl font-semibold tracking-tight break-words">{brand}</h1>
          {languageChoice}
        </div>
      </header>
      <main
        data-slot="entry-main"
        className={cn('mx-auto flex w-full max-w-6xl flex-1 flex-col gap-4 px-4 pb-8',
          intro ? 'lg:grid lg:grid-cols-2 lg:items-center lg:gap-16 lg:py-8' : 'items-center pt-4 sm:pt-12', className)}
      >
        {intro && (
          <section data-slot="entry-intro" aria-label={t('entry.about')} className="flex min-w-0 flex-col gap-6">
            {/* One line on a phone, the column's lead on a wide screen. */}
            <p data-slot="entry-intro-sentence"
              className="text-muted-foreground truncate text-sm lg:text-foreground lg:text-3xl lg:font-semibold lg:tracking-tight lg:whitespace-normal">
              {intro.sentence}
            </p>
            {intro.points && intro.points.length > 0 && (
              <ul data-slot="entry-intro-points" className="hidden flex-col gap-3 lg:flex">
                {intro.points.map((point, index) => (
                  <li key={index} className="flex items-start gap-3">
                    <Check aria-hidden className="text-primary mt-0.5 size-5 shrink-0" />
                    <span>{point}</span>
                  </li>
                ))}
              </ul>
            )}
            {intro.aside && <div data-slot="entry-intro-aside" className="hidden lg:block">{intro.aside}</div>}
            {intro.illustration && (
              <div data-slot="entry-intro-illustration" className="hidden lg:block">{intro.illustration}</div>
            )}
          </section>
        )}
        <div data-slot="entry-form" className="flex w-full flex-col items-center gap-4">
          <Card className="w-full max-w-sm" data-testid={testId}>
            {(!ownHeading || tabs) && (
              <CardHeader className="text-center">
                {!ownHeading && (
                  <CardTitle className={tabs ? 'sr-only' : undefined}>
                    <h2 data-slot="entry-title" className="text-xl font-semibold tracking-tight">{title}</h2>
                  </CardTitle>
                )}
                {tabs}
              </CardHeader>
            )}
            <CardContent className="flex flex-col gap-4">
              {children}
              {below && <div data-slot="entry-below" className="text-muted-foreground text-sm">{below}</div>}
            </CardContent>
          </Card>
          {showOtherEntry && otherEntry && (
            <p data-testid="entry-other" className="text-muted-foreground w-full max-w-sm text-center text-sm">
              {otherEntry.text}{' '}
              <a href={otherEntry.href} className="text-primary font-medium underline-offset-4 hover:underline">
                {otherEntry.link ?? t('entry.goThere')}
              </a>
            </p>
          )}
        </div>
      </main>
      {(links || offerAppearance || footer) && (
        <footer data-slot="entry-footer"
          className="text-muted-foreground mx-auto flex w-full max-w-6xl flex-wrap items-center justify-center gap-x-4 gap-y-2 px-4 py-4 text-sm">
          {links && <nav aria-label={t('entry.links')} data-testid="entry-links" className="flex flex-wrap gap-x-4 gap-y-1">{links}</nav>}
          {offerAppearance && <ThemeToggle />}
          {footer && <p className="text-xs" data-testid="auth-footer">{footer}</p>}
        </footer>
      )}
    </div>
  )
}

/** The current query of the address, kept when switching between signing in and signing up (`?next=`, `?src=`). */
function currentQuery(): string {
  return typeof window === 'undefined' ? '' : window.location.search
}

export interface EntryTabsProps {
  /** Which tab this page is. */
  current: 'signIn' | 'signUp'
  /** The sign-in and the sign-up page, as paths of this frontend; the current one may be left out (this page). */
  signInPath?: string
  signUpPath?: string
  /** Goes to a path of this frontend; a full page load when absent. */
  onNavigate?: (path: string) => void
  /** The address of a path of this frontend, as links show it. */
  hrefOf?: (path: string) => string
}

/**
 * Signing in and signing up as two tabs of one page (suggestion ④): each is a link to its own path, so the old sign-up
 * address keeps working and either can be bookmarked; the query (`?next=`, `?src=`, `?ref=`) goes along. The current
 * one says so (`aria-current="page"`).
 */
export function EntryTabs({ current, signInPath, signUpPath, onNavigate, hrefOf }: EntryTabsProps) {
  const { t } = useTranslation(AUTH_NAMESPACE)
  // Phase 17zz39: the panel look's tabs are pills, the current one bold.
  const look = useEntryLook()
  const shared = useEntryLayout()
  const pill = look === 'panel' || shared.look === 'panel'
  const query = currentQuery()
  const tab = (which: 'signIn' | 'signUp', path: string | undefined, label: string, testId: string) => {
    const active = which === current
    const to = (path ?? '') + (path?.includes('?') ? '' : query)
    // This page, as the address bar has it (already under the frontend's base).
    const href = path === undefined ? window.location.pathname + query : hrefOf ? hrefOf(to) : to
    const follow = (event: MouseEvent<HTMLAnchorElement>) => {
      if (active) {
        event.preventDefault()
        return
      }
      if (!onNavigate || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      event.preventDefault()
      onNavigate(to)
    }
    return (
      <a href={href} onClick={follow} aria-current={active ? 'page' : undefined}
        data-testid={testId} data-state={active ? 'active' : 'inactive'}
        className={cn('flex-1 text-center transition-colors',
          pill ? 'flex h-10 items-center justify-center rounded-full text-[0.9375rem]' : 'rounded-md px-3 py-1.5 text-sm',
          pill && active ? 'font-extrabold' : 'font-medium',
          'focus-visible:ring-ring/50 outline-none focus-visible:ring-[3px]',
          active ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground')}>
        {label}
      </a>
    )
  }
  return (
    <nav aria-label={t('entry.tabs')} data-slot="entry-tabs"
      className={cn('bg-muted flex w-full gap-1 p-1', pill ? 'rounded-full' : 'rounded-lg')}>
      {tab('signIn', signInPath, t('entry.signInTab'), 'sign-in-link')}
      {tab('signUp', signUpPath, t('entry.signUpTab'), 'sign-up-link')}
    </nav>
  )
}

/**
 * Seconds still to wait after the server said "too many requests" (429 RATE_LIMITED with `Retry-After`; gap 5),
 * counting down every second. `hold` starts it from a failure (true when the failure asked to wait) and keeps what to
 * say meanwhile: the server's words, or `fallback` when the answer explained nothing (never "HTTP 429"). The text goes
 * when the wait is over, with the button's hold.
 */
export function useRetryWait(fallback?: string): {
  seconds: number
  hold: (error: unknown) => boolean
  message: string | null
} {
  const [until, setUntil] = useState<number | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const [message, setMessage] = useState<string | null>(null)
  useEffect(() => {
    if (until === null) return undefined
    const timer = window.setInterval(() => {
      const current = Date.now()
      setNow(current)
      if (current >= until) {
        setUntil(null)
        setMessage(null)
      }
    }, 1000)
    return () => window.clearInterval(timer)
  }, [until])
  const hold = (error: unknown) => {
    if (!(error instanceof ApiError) || error.status !== 429 || !error.retryAfter) return false
    const start = Date.now()
    setNow(start)
    setUntil(start + error.retryAfter * 1000)
    setMessage(explained(error) ? error.display : fallback ?? null)
    return true
  }
  return { seconds: until === null ? 0 : Math.max(0, Math.ceil((until - now) / 1000)), hold, message }
}

/** Whether a failure says something of its own (violations, or a detail or title), not just its status. */
function explained(error: ApiError): boolean {
  const said = (value: unknown) => typeof value === 'string' && value.trim() !== ''
  return error.violations.length > 0 || said(error.problem.detail) || said(error.problem.title)
}

function subscribeWide(onChange: () => void) {
  if (typeof window.matchMedia !== 'function') return () => {}
  const query = window.matchMedia(WIDE_QUERY)
  query.addEventListener?.('change', onChange)
  return () => query.removeEventListener?.('change', onChange)
}

const WIDE_QUERY = '(min-width: 1024px)'

/** Whether the window is a wide screen (the `lg` breakpoint, where the entry pages have two columns). */
export function useIsWide(): boolean {
  return useSyncExternalStore(subscribeWide, () => window.innerWidth >= 1024, () => false)
}

/** The footer's links as rows across a phone's page (`compactPhone`, board ㉞g): 44 px high, 24 px in, lines between. */
const FOOTER_ROWS_CLASS = 'max-lg:flex-col max-lg:flex-nowrap max-lg:gap-0 max-lg:[&>*]:flex max-lg:[&>*]:min-h-11 '
  + 'max-lg:[&>*]:items-center max-lg:[&>*]:px-6 max-lg:[&>*]:no-underline max-lg:[&>*:hover]:no-underline '
  + 'max-lg:[&>*+*]:border-t max-lg:[&>*+*]:border-border'

/**
 * The footer's links as one row on a phone (`phoneFooter="row"`, board ㉞2): 52 px under a thin line, each cell as wide
 * as its label with 8 px each side, the first and last at the column's sides and the gaps between equal, 12 px on
 * 16 px lines; a label breaks only at a line break of its own (`\n`), so a long one has fixed lines.
 */
const FOOTER_ROW_CLASS = 'max-lg:h-13 max-lg:flex-nowrap max-lg:justify-between max-lg:gap-0 max-lg:border-t max-lg:border-border '
  + 'max-lg:[&>*]:flex max-lg:[&>*]:shrink-0 max-lg:[&>*]:items-center max-lg:[&>*]:justify-center max-lg:[&>*]:px-2 '
  + 'max-lg:[&>*]:text-center max-lg:[&>*]:leading-4 max-lg:[&>*]:whitespace-pre max-lg:[&>*]:no-underline '
  + 'max-lg:[&>*:hover]:no-underline'

/**
 * The language chip (17zz67, board ㉞2): 96 × 34 in every language, the name centred in the room left of the chevron
 * (13 px / 600), the chevron 14 px; a pill. The same chip wherever the template offers the language as a select.
 */
const LANGUAGE_CHIP_CLASS = 'h-[34px]! w-24 shrink-0 gap-1 rounded-full pr-2.5 pl-3 text-[0.8125rem] font-semibold '
  + '*:data-[slot=select-value]:min-w-0 *:data-[slot=select-value]:flex-1 *:data-[slot=select-value]:justify-center '
  + '[&>svg]:size-3.5! [&>svg]:opacity-100'

/** The appearance beside the language in the brand row (board ㉞2): a round 34 px button with a thin outline. */
const APPEARANCE_CHIP_CLASS = 'border-input size-[34px] rounded-full border [&_svg]:size-[18px]!'

/** A plain link of the footer (help, terms, privacy). */
export function EntryLink({ className, ...props }: ComponentProps<'a'>) {
  return <a {...props} className={cn('hover:text-foreground underline-offset-4 hover:underline', className)} />
}

/**
 * The open look's outlined buttons (passkey, "use your password", "send again", "another address") show the page
 * through them in both appearances (17zz49, 12 §13.1: outlined on the page's own white or black): the theme's dark
 * outline fills them grey. Hovering still tints them.
 */
const OPEN_OUTLINE_CLASS = '[&_[data-slot=button][data-variant=outline]:not(:hover)]:bg-transparent'
