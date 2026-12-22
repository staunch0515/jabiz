import { useAuth } from '@jabiz/client'
import {
  Avatar,
  AvatarFallback,
  Button,
  cn,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@jabiz/ui'
import { useQuery } from '@tanstack/react-query'
import { useId, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { SPONSOR } from '../messages'
import { readMySponsorPage } from '../page/api'
import { SPONSOR_PAGE_QUERY } from '../page/SponsorPageEditor'
import { useMySponsor } from '../profile/api'
import { SponsorPicture } from '../qb/view/SponsorPicture'
import { ACCOUNT_PATH, openAppearance } from '../pages/AccountPage'
import { navigate } from '../qb/router'
import { COMPANY_AREA, shownTabs, tabRoot, type ShellState } from './areas'
import './messages'

/** The first letter of the name shown in the avatar (any script). */
export const initialOf = (name: string | null | undefined) =>
  Array.from(name?.trim() ?? '')[0]?.toUpperCase() ?? '?'

/** A count as a badge says it: "99+" beyond 99. */
export const countText = (count: number) => (count > 99 ? '99+' : String(count))

/**
 * The menu under the Sponsor's name at the top right (board S6m, version 1797876738-93cf, confirmed 2026-12-22; it
 * replaces S6a's grey labels and the lines under each entry). Two groups, each named by a row that only says who it is
 * about (not an entry: neither clickable nor focusable, the group's `aria-labelledby`):
 *
 * - the Sponsor (their round picture, the official one too, from `SponsorPicture`; the name; their public page's
 *   `@handle` when they have one), over the pages about the Sponsor (the tabs of `company` in `areas.ts`, in that
 *   order; partner benefits after the mail server when open to them);
 * - the person signed in (their initial, name and sign-in address), over the account and its security, the language
 *   and appearance (a section of the account page) and signing out.
 *
 * Each entry is one line; what it is for is behind a trailing ⓘ (S0i's ring), its bubble to the left outside the menu
 * while the entry is highlighted (the pointer on the row or on the ⓘ, or the keyboard on it). Only the background
 * changes then: the ⓘ is always there and the bubble floats, so nothing moves (the requester, 2026-12-19). The help is
 * the "?" beside it.
 */
export function SponsorMenu({ name, state, compact, current, onSignOut }: {
  /** The Sponsor's name (the account's until it is known). */
  name: string | null | undefined
  state: ShellState
  /** On a phone: the avatar alone. */
  compact: boolean
  /** A page under the name is open. */
  current: boolean
  onSignOut: () => void
}) {
  const { t } = useTranslation(SPONSOR)
  const { displayName, email } = useAuth()
  const [open, setOpen] = useState(false)
  // The ring around the highlighted entry is the keyboard's (S6m's English figure); under the pointer only the
  // background changes.
  const [keyboard, setKeyboard] = useState(false)
  const sponsor = useMySponsor()
  const page = useQuery({ queryKey: SPONSOR_PAGE_QUERY, queryFn: readMySponsorPage, retry: false })
  const ids = useId()
  const sponsorRow = `${ids}-sponsor`
  const personRow = `${ids}-person`
  const label = name ? t('shell.avatar.label', { name }) : t('shell.avatar.fallback')
  const shownName = name ?? t('shell.avatar.fallback')
  const handle = page.data?.handle ? `@${page.data.handle}` : null
  const person = displayName || email || ''
  return (
    <DropdownMenu open={open} onOpenChange={(next) => { setOpen(next); setKeyboard(false) }}>
      <DropdownMenuTrigger asChild>
        {/* Boards S6a, S7: a pill with a thin outline, the initial on the deep green, the name 15 / 700 and 「▾」; on a
            phone the initial alone. */}
        {/* On the company pages (S20, S30, S33–S36) and while the menu is open (S6m) the pill is the current area:
            the chip colour, an ink outline (not green); open, the arrow points up. */}
        <Button variant="ghost" aria-label={label} data-testid="avatar-menu-open" aria-current={current ? 'page' : undefined}
          className={cn('h-10 gap-2 rounded-full p-0', compact ? 'hover:bg-transparent'
            : ['border ps-1 pe-3', current ? 'border-foreground bg-secondary text-foreground hover:bg-secondary font-extrabold'
              : 'border-qb-outline bg-card hover:bg-accent data-[state=open]:border-foreground data-[state=open]:bg-secondary data-[state=open]:hover:bg-secondary'])}>
          <Avatar className={compact ? 'size-[38px]' : 'size-8'}>
            <AvatarFallback aria-hidden className="bg-qb-desk-avatar text-qb-desk-avatar-foreground text-[13px] font-bold">
              {initialOf(name)}
            </AvatarFallback>
          </Avatar>
          {/* Board SAI-h rule 3: the name beside the avatar only where the header spells everything out (1440 px and
              wider); narrower, the avatar and ▾ alone, the name in the label, the tooltip and the open menu. */}
          {!compact && <span aria-hidden data-testid="avatar-menu-name"
            className={cn('hidden max-w-48 truncate text-[0.9375rem] group-data-[fit=full]/head:inline',
              current ? 'font-extrabold' : 'font-bold')}>
            {shownName}</span>}
          {!compact && <span aria-hidden className="text-xs" data-testid="avatar-menu-arrow">{open ? '▴' : '▾'}</span>}
        </Button>
      </DropdownMenuTrigger>
      {/* The bubbles stand outside the menu, to its left: the menu does not clip them (it is never taller than the
          window on a wide screen, where the Sponsor's pages are used). */}
      <DropdownMenuContent align="end" className="group/menu w-80 max-w-[calc(100vw-2rem)] overflow-visible rounded-2xl p-1.5 text-[0.9375rem]"
        data-testid="avatar-menu" aria-label={shownName} data-keyboard={keyboard ? '' : undefined}
        onKeyDown={() => setKeyboard(true)} onPointerMove={() => { if (keyboard) setKeyboard(false) }}>
        <IdentityRow id={sponsorRow} testId="name-menu-sponsor" name={shownName} line={handle}
          picture={<SponsorPicture avatar={sponsor.data?.avatar} name={shownName} size={40} className="text-base"
            initialClass="bg-qb-desk-avatar text-qb-desk-avatar-foreground" initialTestId="name-menu-sponsor-initial" />} />
        <DropdownMenuGroup aria-labelledby={sponsorRow}>
          {shownTabs(COMPANY_AREA, state).map((tab) => (
            <MenuEntry key={tab.key} testId={`name-menu-${tab.key}`} onSelect={() => navigate(tabRoot(tab, state))}
              label={t(`shell.tabs.company.${tab.key}`)} hint={t(`shell.avatar.hints.${tab.key}`, { defaultValue: '' })} />
          ))}
        </DropdownMenuGroup>
        <DropdownMenuSeparator className="mx-1.5 my-1.5" />
        <IdentityRow id={personRow} testId="sponsor-user" name={person} line={displayName ? email : null}
          picture={(
            <span aria-hidden data-testid="sponsor-user-initial"
              className="bg-qb-desk-person-avatar text-qb-desk-person-avatar-foreground flex size-10 shrink-0 items-center justify-center rounded-full text-base font-bold">
              {initialOf(person)}
            </span>
          )} />
        <DropdownMenuGroup aria-labelledby={personRow}>
          <MenuEntry testId="avatar-account" onSelect={() => navigate(ACCOUNT_PATH)} label={t('shell.avatar.account')}
            hint={t('shell.avatar.hints.account')} />
          <MenuEntry testId="avatar-appearance" onSelect={openAppearance} label={t('shell.avatar.appearance')} />
          <MenuEntry testId="sign-out" onSelect={onSignOut} label={t('shell.avatar.signOut')} />
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** A group's name (S6m): a 56 px row with a 40 px round picture, the name 15 / 800 and a grey line when there is one. */
function IdentityRow({ id, testId, name, line, picture }: {
  id: string
  testId: string
  name: string
  line: string | null | undefined
  picture: ReactNode
}) {
  return (
    <div role="presentation" id={id} data-testid={testId} className="flex h-14 items-center gap-3 px-3">
      {picture}
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-foreground truncate text-[0.9375rem] font-extrabold" data-testid={`${testId}-name`}>{name}</span>
        {line && <span className="text-muted-foreground truncate text-[13px]" data-testid={`${testId}-line`}>{line}</span>}
      </span>
    </div>
  )
}

/**
 * An entry (S6m): one line 15 / 700, at least 40 px; its explanation behind an ⓘ at the end, or an empty place as
 * wide, so that every title lines up.
 */
function MenuEntry({ testId, label, hint, onSelect }: {
  testId: string
  label: string
  hint?: string
  onSelect: () => void
}) {
  const hintId = useId()
  return (
    <DropdownMenuItem data-testid={testId} textValue={label} aria-describedby={hint ? hintId : undefined} onSelect={onSelect}
      className="group/entry relative min-h-10 gap-3 rounded-[10px] px-3 py-0 text-[0.9375rem] font-bold group-data-[keyboard]/menu:data-[highlighted]:shadow-[inset_0_0_0_2px_var(--ring)]">
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {hint ? (
        <>
          {/* S0i's ring, drawn (not a button: the entry is what takes the keyboard). */}
          <span aria-hidden data-slot="menu-info" data-testid={`${testId}-info`}
            className={cn('relative inline-flex size-[18px] shrink-0 items-center justify-center rounded-full',
              'border-[1.5px] border-qb-desk-tip-ring text-qb-desk-tip-icon',
              "before:[font-family:Georgia,'Times_New_Roman',serif] before:text-[12px] before:leading-none before:font-bold before:italic before:content-['i']",
              'group-data-[highlighted]/entry:border-qb-desk-tip-active group-data-[highlighted]/entry:bg-qb-desk-tip-active-bg group-data-[highlighted]/entry:text-qb-desk-tip-active')} />
          {/* The bubble: to the left, 20 px from the row (14 px outside the menu), centred on it, at most 280 px. It is
              the entry's description (read even while hidden), and hidden from the entry's name. */}
          <span id={hintId} aria-hidden data-testid={`${testId}-tip`}
            className={cn('bg-qb-desk-tip text-qb-desk-tip-foreground pointer-events-none absolute top-1/2 right-[calc(100%+20px)] z-10',
              'hidden w-max max-w-[280px] -translate-y-1/2 rounded-[10px] px-3 py-2.5 text-[13px] leading-[1.6] font-normal whitespace-normal',
              'shadow-[0_8px_24px_rgb(0_0_0/0.18)] dark:shadow-[0_8px_24px_rgb(0_0_0/0.4)] group-data-[highlighted]/entry:block')}>
            {hint}
            <span aria-hidden className="bg-qb-desk-tip absolute top-1/2 -right-[5px] -mt-[5px] size-2.5 rotate-45" />
          </span>
        </>
      ) : <span aria-hidden className="w-[18px] shrink-0" />}
    </DropdownMenuItem>
  )
}
