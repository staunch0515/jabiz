import { Button, cn } from '@jabiz/ui'
import { createContext, useContext, useMemo, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { SPONSOR } from '../messages'
import type { ContentLanguage } from '../qb/api'
import { QB } from '../qb/messages'
import './messages'

/**
 * The language an editor shows (Q119b, docs/quizbuks/plans/Q119-sponsor-pages.md section 2.3): one switch at the top
 * of the page, "中文 · 主 / 日本語 / English · 差 2 处". The base language edits the content; another one shows every
 * text box of the page in that language, the base's text beside it, and what the Taker sees in it. How many texts a
 * language still lacks (missing or out of date) is the editor's to count (a quiz's from the server); pressing a
 * language that lacks some while it is shown goes to the first.
 */
export interface EditorLanguageValue {
  base: ContentLanguage
  /** The languages offered, the base first. */
  languages: readonly ContentLanguage[]
  current: ContentLanguage
  setCurrent: (language: ContentLanguage) => void
  /** How many texts each other language still lacks; absent while not known. */
  left: Partial<Record<ContentLanguage, number>>
  /** Opens the part of the page where the texts to do are, when none is on screen (a closed section). */
  revealPending?: () => void
}

const EditorLanguageContext = createContext<EditorLanguageValue | null>(null)

/** The editor's language; the base language when there is no switch (an editor of one language). */
export function useEditorLanguage(): EditorLanguageValue | null {
  return useContext(EditorLanguageContext)
}

/** Whether the base language is shown (the content's own forms), not a translation. */
export function useEditingBase(): boolean {
  const value = useEditorLanguage()
  return !value || value.current === value.base
}

export function EditorLanguageProvider({ base, others, left, revealPending, children }: {
  base: ContentLanguage
  others: readonly ContentLanguage[]
  left: Partial<Record<ContentLanguage, number>>
  revealPending?: () => void
  children: ReactNode
}) {
  // Nothing chosen is the base, whatever it turns out to be (S13t: the Sponsor's language may arrive after the page).
  // QB2: the bank page's "去翻译" opens the editor in the language it names (`?language=en`).
  const [chosen, setCurrent] = useState<ContentLanguage | null>(
    () => new URLSearchParams(window.location.search).get('language') as ContentLanguage | null)
  const languages = useMemo(() => [base, ...others.filter((l) => l !== base)], [base, others])
  // A language taken away (or a base changed) falls back to the base.
  const current = chosen !== null && languages.includes(chosen) ? chosen : base
  const value = useMemo(() => ({ base, languages, current, setCurrent, left, revealPending }),
    [base, languages, current, left, revealPending])
  return <EditorLanguageContext.Provider value={value}>{children}</EditorLanguageContext.Provider>
}

/** The first text of the shown language that is missing or out of date: scrolled to, its box focused. */
export function goToFirstPending(root: ParentNode = document): boolean {
  const item = root.querySelector<HTMLElement>(
    '[data-testid="translation-text"][data-state="missing"], [data-testid="translation-text"][data-state="stale"]')
  if (!item) return false
  item.scrollIntoView({ block: 'center' })
  item.querySelector<HTMLElement>('textarea, input')?.focus()
  return true
}

/**
 * Goes to the first text to do; when none is on screen, has the editor open where they are and looks again while
 * that part reads its texts (a few seconds at most).
 */
function findPending(reveal: (() => void) | undefined) {
  if (goToFirstPending() || !reveal) return
  reveal()
  let tries = 0
  const timer = setInterval(() => {
    tries += 1
    if (goToFirstPending() || tries >= 30) clearInterval(timer)
  }, 100)
}

/**
 * The switch at the top of an editor: each language, the base marked, another one with how many texts it lacks.
 * Nothing for an editor of one language, unless it asks for its one language shown (`single`; S-2, board S9: the quiz
 * editor's switch is always at the top).
 */
/**
 * `fill`: on a phone the switch is one full-width row that never wraps (S13t, S13bt at 390), its buttons sharing it.
 */
export function LanguageSwitch({ className, single = false, fill = false }: { className?: string; single?: boolean;
  fill?: boolean }) {
  const { t } = useTranslation(SPONSOR)
  const { t: tQb } = useTranslation(QB)
  const value = useEditorLanguage()
  if (!value || (value.languages.length < 2 && !single)) return null
  const { base, languages, current, setCurrent, left, revealPending } = value
  return (
    <div role="group" aria-label={t('editorLanguage.label')} data-testid="editor-language"
      className={cn('bg-muted flex flex-wrap items-center gap-1 rounded-full p-1',
        fill && 'max-md:w-full max-md:flex-nowrap max-md:gap-0.5', className)}>
      {languages.map((language) => {
        const name = tQb(`languages.${language}`)
        const count = language === base ? 0 : left[language]
        const pressed = language === current
        return (
          <Button key={language} type="button" size="sm" variant="ghost" aria-pressed={pressed}
            data-testid={`editor-language-${language}`} data-left={count ?? ''}
            className={cn('h-8 rounded-full px-3', fill && 'max-md:min-w-0 max-md:flex-1 max-md:px-1.5 max-md:text-[13px]',
              pressed ? 'bg-card hover:bg-card font-bold' : 'font-normal',
              count ? 'text-warning' : undefined)}
            onClick={() => {
              if (pressed && count) findPending(revealPending)
              else setCurrent(language)
            }}>
            {language === base ? t('editorLanguage.base', { language: name })
              : count ? t('editorLanguage.pending', { language: name, count }) : name}
          </Button>
        )
      })}
    </div>
  )
}
