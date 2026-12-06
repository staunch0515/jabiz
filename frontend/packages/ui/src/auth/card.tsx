import { createContext, useContext, type ReactNode } from 'react'
import { cn } from '../lib/utils'

/**
 * How the cards of the mailed links' pages present their words and buttons (phase 17zz42, 12 §14), set by
 * `MailLinkPage` for every page it shows. Only the arrangement: nothing a page says or offers is left out.
 */
export interface MailLinkCardLook {
  /** The entry's rule under a new password ("at least 10 characters"); `false` leaves the line out. */
  passwordRule: boolean
  /** `auto`: each sentence in the size of before; `even`: every sentence of the card 15 px with relaxed leading. */
  text: 'auto' | 'even'
  /** `stacked`: the buttons full width, one under the other; `inline`: side by side, as wide as their words. */
  actions: 'stacked' | 'inline'
}

const DEFAULT_LOOK: MailLinkCardLook = { passwordRule: true, text: 'auto', actions: 'stacked' }

const MailLinkCardLookContext = createContext<MailLinkCardLook>(DEFAULT_LOOK)

/** Sets the look of the cards below it; what is not given stays as before. */
export function MailLinkCardLookProvider({ children, ...look }: Partial<MailLinkCardLook> & { children: ReactNode }) {
  const outer = useContext(MailLinkCardLookContext)
  const value: MailLinkCardLook = {
    passwordRule: look.passwordRule ?? outer.passwordRule,
    text: look.text ?? outer.text,
    actions: look.actions ?? outer.actions,
  }
  return <MailLinkCardLookContext.Provider value={value}>{children}</MailLinkCardLookContext.Provider>
}

/** The look of the cards around this block. */
export function useMailLinkCardLook(): MailLinkCardLook {
  return useContext(MailLinkCardLookContext)
}

/** The classes of a sentence of a card: the given ones, at 15 px where the cards' text is `even`. */
export function useCardTextClass(given: string): string {
  return useMailLinkCardLook().text === 'even' ? cn(given, 'text-[0.9375rem] leading-relaxed') : given
}

/**
 * A card's buttons: as they are (stacked, full width) by default; side by side and as wide as their words, wrapping
 * when narrow, where the cards' actions are `inline`.
 */
export function CardActions({ children }: { children: ReactNode }) {
  if (useMailLinkCardLook().actions !== 'inline') return <>{children}</>
  return (
    <div data-slot="entry-actions" data-layout="inline" className="flex flex-wrap items-center gap-2 *:w-auto! *:px-5">
      {children}
    </div>
  )
}
