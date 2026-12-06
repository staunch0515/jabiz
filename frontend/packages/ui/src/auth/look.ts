import { createContext, useContext } from 'react'

/**
 * How the entry pages look (phase 17zz30, 12 §13.1): `card` (the default) is the form in its card; `open` is the
 * timeline look, no card, pill buttons and fields with their label inside; `panel` (phase 17zz39) is a full-height
 * column of the brand beside the form's card, with pill buttons and fields labelled above.
 */
export type EntryLook = 'card' | 'open' | 'panel'

/** The look of the entry page around a form, set by `EntryLayout`. */
export const EntryLookContext = createContext<EntryLook>('card')

/** The look of the entry page this form is on. */
export function useEntryLook(): EntryLook {
  return useContext(EntryLookContext)
}

/**
 * Where the fields of the entry pages have their label (phase 17zz35; with the `panel` look since 17zz42): `inside`
 * the box (the default, 12 §13.1; the icon and placeholder of the `panel` look) or `above` it.
 */
export type EntryFieldLabels = 'inside' | 'above'

/** Where this entry page's fields have their label, set by `EntryLayout`. */
export const EntryFieldLabelsContext = createContext<EntryFieldLabels>('inside')

/** Where the fields of the entry page this form is on have their label. */
export function useEntryFieldLabels(): EntryFieldLabels {
  return useContext(EntryFieldLabelsContext)
}
