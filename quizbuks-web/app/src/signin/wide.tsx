import { i18n } from '@jabiz/client'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { APP } from '../messages'

/*
 * Board ㉞w (v286, 方案甲, 1280 wide): on a wide screen the sign-in page is one centred column under a bar with the small
 * mark and the name; the passkey button says under its name 「已设置过的账号」. The arrangement is the platform's open
 * look re-laid in `index.css` (from the platform's `lg`, 64rem); the phone boards (390) are as before.
 */

/** The platform's wide layout (`lg`). */
export const WIDE_ENTRY = '(min-width: 64rem)'

/** Whether the entry pages have their wide layout now. */
export function useWideEntry(): boolean {
  const [wide, setWide] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.(WIDE_ENTRY).matches)
  useEffect(() => {
    const media = window.matchMedia?.(WIDE_ENTRY)
    if (!media) return undefined
    const change = () => setWide(media.matches)
    change()
    media.addEventListener('change', change)
    return () => media.removeEventListener('change', change)
  }, [])
  return wide
}

/**
 * ㉞w: the passkey button's second line, given to `SignInForm` as its `passkeyHint` (the line under the button, which
 * describes it to screen readers). On a wide screen `index.css` lays it inside the button under the name, its start
 * under the name's (measured here: the name is centred with its sign); on a phone it is not shown.
 */
export function PasskeySubLine() {
  const { t } = useTranslation(APP)
  const ref = useRef<HTMLSpanElement>(null)
  const language = i18n.language
  useLayoutEffect(() => {
    const hint = ref.current?.parentElement
    const box = hint?.parentElement
    const button = box?.querySelector('[data-testid="login-passkey"]')
    if (!hint || !box || !button || typeof document.createRange !== 'function') return undefined
    const align = () => {
      const label = [...button.childNodes].reverse().find((node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim())
      if (!label) return
      const range = document.createRange()
      range.selectNodeContents(label)
      const at = range.getBoundingClientRect?.()
      if (!at || !at.width) return
      hint.style.setProperty('--qb-passkey-name-start', `${at.left - box.getBoundingClientRect().left}px`)
    }
    align()
    if (typeof ResizeObserver === 'undefined') return undefined
    const observer = new ResizeObserver(align)
    observer.observe(box)
    return () => observer.disconnect()
  }, [language])
  return <span ref={ref} data-qb="passkey-sub">{t('entry.passkeySub')}</span>
}
