import { cn, RadioGroup, RadioGroupItem } from '@jabiz/ui'
import { ChevronRight } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from '../../qb/router'

/*
 * The rows of the settings and the account's pages (boards ㉖ ㉙ ㉚ ㉛ ㉜ of Q121f): the title of 16 px, a grey line of
 * 13 px under it, and at the right either the arrow (the whole row is the link: no loose text links) or a control.
 */

interface RowText {
  title: ReactNode
  hint?: ReactNode
  /** The hint in the main colour (㉙: two-step verification on, a password to set). */
  hintTone?: 'muted' | 'primary'
}

function Text({ title, hint, hintTone = 'muted', id, wrap = false }: RowText & { id?: string; wrap?: boolean }) {
  return (
    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
      <span className="text-base leading-snug">{title}</span>
      {/* P23: a switch's hint says what it does, so it takes up to two lines in Japanese and English rather than being
          cut; a link row's stays one line (㉖: 58 px), its words short enough to fit. */}
      {hint && (
        <span id={id} className={cn(wrap ? 'line-clamp-2' : 'truncate', 'text-[13px] leading-snug',
          hintTone === 'primary' ? 'text-primary' : 'text-muted-foreground')} data-slot="row-hint">{hint}</span>
      )}
    </span>
  )
}

/**
 * A row that leads to a page: ㉖'s rows (46 px, 58 with a hint, no line between), or the rows of a page under it (60 px,
 * a line under each: `ruled`). `danger`: ㉖'s "Delete account", in red.
 */
export function LinkRow({ to, testId, ruled = false, danger = false, onNavigate, state, ...text }: RowText & {
  to: string
  testId: string
  ruled?: boolean
  danger?: boolean
  /** Told within the tap, just before the app goes to `to`. */
  onNavigate?: () => void
  /** The row's state for tests and styles (`data-state`; ㉙b's password row: `none`). */
  state?: string
}) {
  return (
    <Link to={to} data-testid={testId} data-state={state} onNavigate={onNavigate}
      className={cn('hover:bg-accent/60 -mx-4 flex items-center gap-3 px-4',
        ruled ? 'border-border min-h-[60px] border-b' : text.hint ? 'min-h-[58px]' : 'min-h-[46px]',
        danger && 'text-destructive')}>
      <Text {...text} />
      <ChevronRight aria-hidden className="text-muted-foreground size-[18px] shrink-0" />
    </Link>
  )
}

/** A row with a control at its right (a switch): the control names itself; the hint describes it. */
export function ControlRow({ control, testId, hintId, ...text }: RowText & {
  control: ReactNode
  testId: string
  /** The hint's id, for the control's `aria-describedby`. */
  hintId?: string
}) {
  return (
    <div data-testid={testId} className="border-border -mx-4 flex min-h-[68px] items-center gap-3 border-b px-4">
      <Text {...text} id={hintId} wrap />
      <span className="flex shrink-0">{control}</span>
    </div>
  )
}

/** A group's name over its rows (㉖ "账号 / 使用 / 关于"; ㉙ "最近的登录"). */
export function GroupTitle({ children, id }: { children: ReactNode; id?: string }) {
  return <h2 id={id} className="text-muted-foreground pt-3.5 pb-1 text-[13px] font-bold">{children}</h2>
}

/*
 * The rows of the settings as board ㉖+ draws them (v262): parts split by grey bands, no group names; in a part the
 * rows have a line between them. Here and not in `frame/` for the board's own sizes.
 */

/** The grey band between two parts (8 px across the column). */
export function SettingsBand() {
  return <div aria-hidden className="bg-muted -mx-4 h-2" data-slot="settings-band" />
}

/** A part's rows, a line between each two. */
export function SettingsPart({ children, testId, label }: { children: ReactNode; testId: string; label?: string }) {
  return (
    <div role="group" aria-label={label} data-testid={testId} className="divide-muted -mx-4 flex flex-col divide-y">
      {children}
    </div>
  )
}

/**
 * ㉖+'s row: the title of 16 px, its value at the right in grey (the language, the appearance), the arrow; 52 px, or
 * 62 with the grey line under the title (only the staff counter's).
 */
export function ValueRow({ to, title, value, hint, testId }: {
  to: string
  title: ReactNode
  value?: ReactNode
  hint?: ReactNode
  testId: string
}) {
  return (
    <Link to={to} data-testid={testId}
      className={cn('hover:bg-accent/60 flex items-center gap-3 px-4', hint ? 'min-h-[62px]' : 'min-h-13')}>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-base leading-snug">{title}</span>
        {hint && <span className="text-muted-foreground truncate text-[13px] leading-snug" data-slot="row-hint">{hint}</span>}
      </span>
      {value && <span className="text-muted-foreground shrink-0 text-[15px]" data-slot="row-value">{value}</span>}
      <ChevronRight aria-hidden className="text-muted-foreground size-[18px] shrink-0" />
    </Link>
  )
}

/** ㉖+'s texts: 14 px in grey, 40 px, no arrow; the whole row is the link. */
export function QuietRow({ to, title, testId }: { to: string; title: ReactNode; testId: string }) {
  return (
    <Link to={to} data-testid={testId}
      className="text-muted-foreground hover:bg-accent/60 flex min-h-10 items-center px-4 text-sm">
      {title}
    </Link>
  )
}

/**
 * A page that is one choice (boards ㉖+b, the language; and the appearance in its shape): rows of 56 px with a radio
 * circle at the left, the chosen one in the light green. Choosing takes effect at once.
 */
export function ChoiceRows<T extends string>({ label, options, chosen, onChoose, testId, lang }: {
  label: string
  options: readonly { value: T; name: ReactNode }[]
  chosen: T
  onChoose: (value: T) => void
  testId: (value: T) => string
  /** The language of each option's name (a language's own name: 日本語, English). */
  lang?: (value: T) => string | undefined
}) {
  return (
    <RadioGroup value={chosen} onValueChange={(value) => onChoose(value as T)} aria-label={label}
      className="border-muted -mx-4 gap-0 border-b">
      {options.map(({ value, name }) => {
        const id = `choice-${value}`
        const checked = value === chosen
        return (
          <label key={value} htmlFor={id} data-testid={testId(value)} data-state={checked ? 'checked' : 'unchecked'}
            className={cn('border-muted flex min-h-14 cursor-pointer items-center gap-3.5 border-t px-4',
              checked ? 'bg-accent' : 'hover:bg-accent/60')}>
            <RadioGroupItem id={id} value={value}
              className="data-[state=checked]:border-primary size-[22px] border-2 [&_svg]:size-2.5" />
            <span className="flex-1 text-base" lang={lang?.(value)}>{name}</span>
          </label>
        )
      })}
    </RadioGroup>
  )
}

/**
 * ㉖+'s first block, the account: the name (18 px, bold) and the address under it (13 px grey), the arrow; the whole
 * block leads to the profile (㉗). Board ⑦e2b (v292): no picture, the page has none (the top bar has ← since).
 */
export function AccountBlock({ to, name, email }: { to: string; name: string; email?: string }) {
  return (
    <Link to={to} data-testid="settings-account"
      className="hover:bg-accent/60 -mx-4 flex min-h-[68px] items-center gap-3 px-4 pb-1.5">
      <span className="flex min-w-0 flex-1 flex-col gap-[3px]">
        <span className="truncate text-lg leading-snug font-bold" data-testid="account-name">{name}</span>
        {email && <span className="text-muted-foreground truncate text-[13px]" data-testid="account-who">{email}</span>}
      </span>
      <ChevronRight aria-hidden className="text-muted-foreground size-[18px] shrink-0" />
    </Link>
  )
}

/** ㉖+'s last row, deleting the account: 14 px in red, 44 px, a line over it, no arrow. */
export function DeleteRow({ to, title, testId }: { to: string; title: ReactNode; testId: string }) {
  return (
    <Link to={to} data-testid={testId}
      className="text-destructive hover:bg-accent/60 border-muted -mx-4 flex min-h-11 items-center border-t px-4 text-sm">
      {title}
    </Link>
  )
}
