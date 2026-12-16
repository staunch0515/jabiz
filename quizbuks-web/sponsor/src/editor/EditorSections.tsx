import { cn } from '@jabiz/ui'
import { Check } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { SPONSOR } from '../messages'
import './messages'
import { InfoTip } from '../infotip/InfoTip'

/**
 * The editor page's sections (Q119b, docs/quizbuks/plans/Q119-sponsor-pages.md section 2.2, S9): a list of them on
 * the left, each marked complete (✓), needing the Sponsor (!) or neither; in the middle each a heading with that mark
 * and a line of what it holds, the one open to change it (one at a time: opening one closes the other). The heading's button
 * keeps the test id the tabs had (`tab-<key>`).
 */
export type SectionMark = 'done' | 'todo' | 'none'

export interface EditorSection {
  key: string
  title: string
  mark: SectionMark
  /** One line of what it holds, shown while it is closed. */
  summary?: ReactNode
  /** S9t: a short note at the right of its line in the outline ("差 2", "2 份用中文"). */
  note?: string
  /** S0i: what the section is about, behind an ⓘ after its title while it is open. */
  tip?: ReactNode
}

/**
 * A section's mark as boards S9, S9t, S11 and S33 draw it: a filled 20 px disc, a green ✓ when complete, an alert-coloured
 * ! when it needs the Sponsor, the outline's pale disc otherwise.
 */
function Mark({ mark, className }: { mark: SectionMark; className?: string }) {
  const { t } = useTranslation(SPONSOR)
  const disc = 'flex size-5 shrink-0 items-center justify-center rounded-full'
  if (mark === 'done') {
    return (
      <span role="img" aria-label={t('editorPage.done')} data-mark="done"
        className={cn(disc, 'bg-primary text-primary-foreground', className)}>
        <Check aria-hidden strokeWidth={3.5} className="size-3" />
      </span>
    )
  }
  if (mark === 'todo') {
    return (
      <span role="img" aria-label={t('editorPage.todo')} data-mark="todo"
        className={cn(disc, 'bg-qb-desk-alert text-qb-desk-alert-foreground', className)}>
        <Exclamation />
      </span>
    )
  }
  return <span aria-hidden data-mark="none" className={cn(disc, 'bg-qb-outline', className)} />
}

/** The "!" of a mark: a bar and a dot, drawn so it sits centred like the ✓ (a text "!" rides on the baseline). */
function Exclamation() {
  return (
    <svg aria-hidden viewBox="0 0 12 12" className="size-3" fill="currentColor">
      <rect x="4.75" y="1.5" width="2.5" height="6" rx="1.25" />
      <circle cx="6" cy="9.75" r="1.35" />
    </svg>
  )
}

/** The list of the sections on the left: each opens and scrolls to its section. */
export function SectionOutline({ sections, open, onOpen, plain, chips, label }: { sections: readonly EditorSection[]
  open: string | null
  onOpen: (key: string) => void
  /** Q119p (S12): a page that cannot be changed draws its sections without marks. */
  plain?: boolean
  /** Q119v (S12 at 390): below the wide layout, a row of chips that wraps instead of a column. */
  chips?: boolean
  /** S9t: the outline's name when it is of a language ("这个知识问答的各节（English）"). */
  label?: string }) {
  const { t } = useTranslation(SPONSOR)
  return (
    <nav aria-label={label ?? t('editorPage.outline')} data-testid="editor-outline"
      className={cn('flex flex-col gap-0.5', chips && 'max-lg:flex-row max-lg:flex-wrap max-lg:gap-2')}>
      {sections.map((section) => (
        <a key={section.key} href={`#section-${section.key}`} data-testid={`outline-${section.key}`}
          aria-current={open === section.key ? 'step' : undefined}
          // S-4: only the open section is filled; hover underlines, so the pointer never looks like a second current one.
          className={cn('flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm outline-none',
            'focus-visible:ring-ring focus-visible:ring-2',
            open === section.key ? 'bg-secondary font-extrabold' : 'hover:underline hover:underline-offset-4',
            chips && 'max-lg:rounded-full max-lg:border max-lg:px-3 max-lg:py-1')}
          onClick={(event) => {
            event.preventDefault()
            onOpen(section.key)
            requestAnimationFrame(() => document.getElementById(`section-${section.key}`)
              ?.scrollIntoView({ block: 'start', behavior: 'smooth' }))
          }}>
          {!plain && <Mark mark={section.mark} />}
          <span className={cn('min-w-0 flex-1 truncate', chips && 'max-lg:flex-none')}>{section.title}</span>
          {section.note && ' '}
          {section.note && (
            <span className={cn('shrink-0 text-xs font-normal', section.mark === 'todo' ? 'text-warning'
              : 'text-muted-foreground')} data-testid={`outline-note-${section.key}`}>{section.note}</span>
          )}
        </a>
      ))}
    </nav>
  )
}

/**
 * One section: its heading is the button that opens or closes it (the accordion's pattern: the mark, the title, the
 * line of what it holds while closed, and "Change" / "Done"), then its body.
 */
export function SectionCard({ section, open, onToggle, readOnly, outlineMarks, fixed, aside, children }: {
  section: EditorSection; open: boolean
  onToggle: () => void
  /** Q119p (S12): opened only to look at, its button says "View" (「看」) and it has no mark. */
  readOnly?: boolean
  /** Q119p (S11, S12): the marks are only in the outline; open, a section is its heading alone (no mark, no "Done"). */
  outlineMarks?: boolean
  /** Q119p (S12 实况): always open, a heading and no button. */
  fixed?: boolean
  /** P28 (S12 实况): what sits at a fixed card's top right (「14:00 更新」). */
  aside?: ReactNode
  children: ReactNode }) {
  const { t } = useTranslation(SPONSOR)
  const id = `section-${section.key}`
  if (fixed || (open && outlineMarks)) {
    return (
      // The section is named by the title alone (`-name`), not by the ⓘ's 「说明：…」 inside the heading.
      <section id={id} aria-labelledby={`${id}-name`} data-testid={`editor-section-${section.key}`} data-open="true"
        className="bg-card border-primary scroll-mt-24 rounded-2xl border-2">
        <div className="flex items-baseline justify-between gap-3 px-5 pt-5">
          <h2 id={`${id}-title`} tabIndex={-1} className="flex items-center text-lg font-extrabold outline-none"
            data-testid={`tab-${section.key}`}>
            <span id={`${id}-name`}>{section.title}</span>
            {section.tip && <InfoTip label={section.title} testId={`section-${section.key}-tip`}>{section.tip}</InfoTip>}
          </h2>
          {fixed && aside}
        </div>
        <div id={`${id}-body`} className="flex flex-col gap-6 px-5 pt-4 pb-5">{children}</div>
      </section>
    )
  }
  return (
    <section id={id} aria-labelledby={`${id}-title`} data-testid={`editor-section-${section.key}`}
      data-open={open ? 'true' : 'false'}
      className={cn('bg-card scroll-mt-24 rounded-2xl', open ? 'border-primary border-2' : 'border')}>
      <h2 id={`${id}-title`} className="text-base">
        <button type="button" aria-expanded={open} aria-controls={`${id}-body`} data-testid={`tab-${section.key}`}
          onClick={onToggle}
          className={cn('hover:bg-accent/40 flex w-full items-center gap-3 rounded-2xl px-5 py-4 text-left',
            'focus-visible:ring-ring outline-none focus-visible:ring-2 focus-visible:ring-inset')}>
          {/* The title and its line in one column (the line under the title when narrow, written out in full), so the
              button keeps its place at the right whatever the line's length (Q119p, S11 / S12 at 390). */}
          <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3 gap-y-1">
            {!readOnly && !outlineMarks && <Mark mark={section.mark} className="self-center" />}
            <span className="font-bold">{section.title}</span>
            {!open && section.summary && (
              <span className="text-muted-foreground min-w-0 flex-[1_1_16rem] text-sm font-normal break-words">
                {section.summary}
              </span>
            )}
          </span>
          {/* Boards S11, S12: 「改」 a green word at the right, not a button; S12's read-only 「看」 muted. */}
          <span aria-hidden className={cn('inline-flex shrink-0 items-center text-[0.9375rem] font-bold',
            readOnly && !open ? 'text-muted-foreground' : 'text-primary')}>
            {open ? t('editorPage.close') : t(readOnly ? 'editorPage.view' : 'editorPage.edit')}
          </span>
        </button>
      </h2>
      {open && <div id={`${id}-body`} className="flex flex-col gap-6 border-t px-5 py-5">{children}</div>}
    </section>
  )
}
