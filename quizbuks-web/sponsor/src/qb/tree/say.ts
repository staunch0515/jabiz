import { useTranslation } from 'react-i18next'
import { pickText, type I18nText } from '../legal'
import { QB } from '../messages'
import './messages'
import type { Piece } from './skill'

/** Q122d: a day as the map says when a node was lit ("9月18日", "September 18"). */
export function dayOf(at: string, language: string): string {
  const date = new Date(at)
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat(language, { month: 'long', day: 'numeric' }).format(date)
}

function isText(value: unknown): value is I18nText {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Q122d: says a piece of `skill.ts` under `tree.skill`: a name given by language in the reader's, several names as
 * 「…」「…」 (the boards' quotes), a time as its day.
 */
export function useSay() {
  const { t, i18n } = useTranslation(QB)
  const text = (value: I18nText | null | undefined) => pickText(value ?? null, i18n.language).text
  const say = (piece: Piece): string => {
    const params: Record<string, unknown> = {}
    for (const [key, value] of Object.entries(piece.params ?? {})) {
      if (key === 'names' && Array.isArray(value)) {
        params[key] = value.map((name) => t('tree.skill.quote', { name: isText(name) ? text(name) : String(name ?? '') }))
          .join('')
      } else if (key === 'at' && typeof value === 'string') {
        params[key] = dayOf(value, i18n.language)
      } else {
        params[key] = isText(value) ? text(value) : value
      }
    }
    return t(`tree.skill.${piece.key}`, params)
  }
  return { say, text, t, language: i18n.language }
}
