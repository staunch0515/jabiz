import { Sheet, SheetContent, SheetDescription, SheetTitle, cn } from '@jabiz/ui'
import { Check, Search, type LucideIcon } from 'lucide-react'
import { useId, useRef, type ReactNode } from 'react'
import type { LetterGroup } from './letters'

/*
 * The frame of the lists that rise from the bottom (boards ㉟c ㉟d): a grabber, the title with its icon, a search, the
 * list with its sections on a pale band and a column of letters at the right, and a note under it all.
 */

/** One row of a list: a whole button, bold with a check when it is the chosen one. */
export function PickRow({ chosen = false, note, onPick, testId, children, lang }: {
  chosen?: boolean
  note?: ReactNode
  onPick: () => void
  testId: string
  children: ReactNode
  lang?: string
}) {
  return (
    <button type="button" onClick={onPick} data-testid={testId} aria-current={chosen || undefined} lang={lang}
      className={cn('border-border hover:bg-accent/60 flex h-12 w-full items-center border-b pr-10 pl-4 text-left text-base',
        chosen && 'font-bold')}>
      <span className="min-w-0 truncate">{children}</span>
      {note && <span className="text-muted-foreground ml-2 text-[13px] font-normal">{note}</span>}
      {chosen && <Check aria-hidden className="text-primary ml-auto size-5 shrink-0" strokeWidth={2.6} />}
    </button>
  )
}

/** A section's name on its band. */
export function PickSection({ children, testId, letter }: { children: ReactNode; testId?: string; letter?: string }) {
  return (
    <div data-testid={testId} data-letter={letter} className="bg-muted/50 text-muted-foreground scroll-mt-0 pt-2.5 pr-10 pb-1 pl-4 text-[13px] font-bold">
      {children}
    </div>
  )
}

/** The frame. `groups` are the lettered parts (shown by the caller); their letters make the column at the right. */
export function PickSheet({ open, onOpenChange, icon: Icon, title, search, onSearch, searchLabel, note, letters,
  testId, children }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  icon: LucideIcon
  title: string
  search: string
  onSearch: (text: string) => void
  searchLabel: string
  note: string
  /** The letters of the lettered parts shown now; none while searching. */
  letters: readonly LetterGroup<unknown>[]
  testId: string
  children: ReactNode
}) {
  const id = useId()
  const list = useRef<HTMLDivElement>(null)
  const jump = (letter: string) => {
    const target = list.current?.querySelector<HTMLElement>(`[data-letter="${letter}"]`)
    if (target && list.current) list.current.scrollTop = target.offsetTop - list.current.offsetTop
  }
  const jumpAt = (x: number, y: number) => {
    const letter = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-jump]')?.dataset.jump
    if (letter) jump(letter)
  }
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" showCloseButton={false} data-testid={testId}
        className="mx-auto flex h-[calc(100dvh-48px)] max-w-[600px] flex-col gap-0 overflow-hidden rounded-t-[20px] border-0 p-0">
        <div aria-hidden className="bg-border mx-auto mt-2 h-1 w-10 shrink-0 rounded-full" />
        <SheetTitle className="flex shrink-0 items-center gap-2.5 px-4 pt-3 pb-2.5 text-[22px] font-extrabold">
          <Icon aria-hidden className="text-primary size-6 shrink-0" />
          {title}
        </SheetTitle>
        <SheetDescription className="sr-only">{note}</SheetDescription>
        <div className="shrink-0 px-4 pb-2.5">
          <div className="bg-muted flex h-[42px] items-center gap-2 rounded-full px-3.5">
            <Search aria-hidden className="text-muted-foreground size-[18px] shrink-0" />
            <label htmlFor={`${id}-q`} className="sr-only">{searchLabel}</label>
            <input id={`${id}-q`} type="search" value={search} placeholder={searchLabel} maxLength={60}
              onChange={(event) => onSearch(event.target.value)} data-testid={`${testId}-search`}
              className="placeholder:text-muted-foreground min-w-0 flex-1 bg-transparent text-[15px] outline-none" />
          </div>
        </div>
        <div className="relative min-h-0 flex-1">
          <div ref={list} className="h-full overflow-y-auto overscroll-contain" data-testid={`${testId}-list`}>
            {children}
          </div>
          {letters.length > 0 && (
            // A strip to touch or drag along, as on a phone's contacts (not a row of buttons of 15 px, too small to
            // aim at): the letter under the finger is the one jumped to. Keyboards and screen readers have the
            // search above, which finds any entry, so the strip is not announced.
            <div aria-hidden className="absolute top-2 right-0 flex w-7 touch-none flex-col items-center select-none"
              data-testid={`${testId}-letters`}
              onPointerDown={(event) => {
                event.currentTarget.setPointerCapture?.(event.pointerId)
                jumpAt(event.clientX, event.clientY)
              }}
              onPointerMove={(event) => { if (event.buttons) jumpAt(event.clientX, event.clientY) }}>
              {letters.map((group) => (
                <span key={group.letter} data-jump={group.letter}
                  className="text-primary w-full text-center text-[11px] leading-[15px] font-semibold"
                  data-testid={`${testId}-jump-${group.letter}`}>
                  {group.letter}
                </span>
              ))}
            </div>
          )}
        </div>
        <p className="text-muted-foreground border-border shrink-0 border-t px-4 pt-2.5 pb-[max(22px,env(safe-area-inset-bottom))] text-xs">
          {note}
        </p>
      </SheetContent>
    </Sheet>
  )
}
