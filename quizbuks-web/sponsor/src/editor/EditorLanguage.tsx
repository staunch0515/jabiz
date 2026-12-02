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

export function EditorLanguageProvider({ base, others, left, children }: {
  base: ContentLanguage
  others: readonly ContentLanguage[]
  left: Partial<Record<ContentLanguage, number>>
  children: ReactNode
}) {
  const [chosen, setCurrent] = useState<ContentLanguage>(base)
  const languages = useMemo(() => [base, ...others.filter((l) => l !== base)], [base, others])
  // A language taken away (or a base changed) falls back to the base.
  const current = languages.includes(chosen) ? chosen : base
  const value = useMemo(() => ({ base, languages, current, setCurrent, left }), [base, languages, current, left])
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
 * The switch at the top of an editor: each language, the base marked, another one with how many texts it lacks.
 * Nothing for an editor of one language.
 */
export function LanguageSwitch({ className }: { className?: string }) {
  const { t } = useTranslation(SPONSOR)
  const { t: tQb } = useTranslation(QB)
  const value = useEditorLanguage()
  if (!value || value.languages.length < 2) return null
  const { base, languages, current, setCurrent, left } = value
  return (
    <div role="group" aria-label={t('editorLanguage.label')} data-testid="editor-language"
      className={cn('bg-muted flex flex-wrap items-center gap-1 rounded-full p-1', className)}>
      {languages.map((language) => {
        const name = tQb(`languages.${language}`)
        const count = language === base ? 0 : left[language]
        const pressed = language === current
        return (
          <Button key={language} type="button" size="sm" variant="ghost" aria-pressed={pressed}
            data-testid={`editor-language-${language}`} data-left={count ?? ''}
            className={cn('h-8 rounded-full px-3', pressed ? 'bg-background font-semibold shadow-xs' : 'font-normal',
              count ? 'text-warning' : undefined)}
            onClick={() => {
              if (pressed && count) goToFirstPending()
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
