import { useAuth } from '@jabiz/client'
import {
  Avatar,
  AvatarFallback,
  Button,
  cn,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@jabiz/ui'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { SPONSOR } from '../messages'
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
 * The menu under the Sponsor's name at the top right (S1, board D0; S-5, board S6a): under the Sponsor's name, the pages
 * about the Sponsor (the tabs of `company` in `areas.ts`, in the board's order, "Platform messages" first with its
 * unread count, not drawn on S6a), each with its line; under 「我」 (the person's name and address as its title), the
 * account and its security, the language and appearance (a section of the account page) and signing out. The help is the "?" beside it. Built from the platform's dropdown menu and avatar.
 */
export function SponsorMenu({ name, state, compact, current, unread, onSignOut }: {
  /** The Sponsor's name (the account's until it is known). */
  name: string | null | undefined
  state: ShellState
  /** On a phone: the avatar alone. */
  compact: boolean
  /** A page under the name is open. */
  current: boolean
  /** The platform's unread messages (`qb.sponsor.inbox`). */
  unread: number
  onSignOut: () => void
}) {
  const { t } = useTranslation(SPONSOR)
  const { displayName, email } = useAuth()
  const label = name ? t('shell.avatar.label', { name }) : t('shell.avatar.fallback')
  // The person signed in, as the 「我」 heading's title (the board writes 「我」 alone).
  const me = [displayName, email].filter(Boolean).join(' · ')
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        {/* Boards S6a, S7: a pill with a thin outline, the initial on the deep green, the name 15 / 700 and 「▾」; on a
            phone the initial alone. */}
        {/* On the company pages (S20, S30, S33–S36) the pill is the current area: the chip colour, an ink outline and
            800, as the top row's current area (not green). */}
        <Button variant="ghost" aria-label={label} data-testid="avatar-menu-open" aria-current={current ? 'page' : undefined}
          className={cn('h-10 gap-2 rounded-full p-0', compact ? 'hover:bg-transparent'
            : ['border ps-1 pe-3', current ? 'border-foreground bg-secondary text-foreground hover:bg-secondary font-extrabold'
              : 'border-qb-outline bg-card hover:bg-accent'])}>
          <Avatar className={compact ? 'size-[38px]' : 'size-8'}>
            <AvatarFallback aria-hidden className="bg-qb-desk-avatar text-qb-desk-avatar-foreground text-[13px] font-bold">
              {initialOf(name)}
            </AvatarFallback>
          </Avatar>
          {!compact && <span aria-hidden className={cn('max-w-48 truncate text-[0.9375rem]', current ? 'font-extrabold' : 'font-bold')}>
            {name ?? t('shell.avatar.fallback')}</span>}
          {!compact && <span aria-hidden className="text-xs">▾</span>}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80 max-w-[calc(100vw-2rem)] p-1.5 text-[0.9375rem]"
        data-testid="avatar-menu">
        {/* S-5 (board S6a): the Sponsor's name over their pages, 「我」 over the person's; each entry with its line. */}
        <MenuHead testId="name-menu-sponsor">{name ?? t('shell.avatar.fallback')}</MenuHead>
        {shownTabs(COMPANY_AREA, state).map((tab) => (
          <MenuEntry key={tab.key} testId={`name-menu-${tab.key}`} onSelect={() => navigate(tabRoot(tab, state))}
            label={t(`shell.tabs.company.${tab.key}`)} hint={t(`shell.avatar.hints.${tab.key}`, { defaultValue: '' })}
            count={tab.key === 'inbox' && unread > 0 ? (
              <span className="bg-qb-desk-alert text-qb-desk-alert-foreground min-w-5 rounded-full px-1.5 text-center text-xs leading-5 font-extrabold"
                aria-label={t('shell.avatar.unread', { count: unread })} data-testid="name-menu-inbox-count">
                {countText(unread)}
              </span>
            ) : undefined} />
        ))}
        <DropdownMenuSeparator />
        <MenuHead testId="sponsor-user" title={me || undefined}>{t('shell.avatar.me')}</MenuHead>
        <MenuEntry testId="avatar-account" onSelect={() => navigate(ACCOUNT_PATH)} label={t('shell.avatar.account')}
          hint={t('shell.avatar.hints.account')} />
        <MenuEntry testId="avatar-appearance" onSelect={openAppearance} label={t('shell.avatar.appearance')} />
        <MenuEntry testId="sign-out" onSelect={onSignOut} label={t('shell.avatar.signOut')} />
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function MenuHead({ testId, title, children }: { testId: string; title?: string; children: ReactNode }) {
  return (
    <DropdownMenuLabel className="text-muted-foreground truncate px-3 pt-2 pb-1 text-[13px] font-semibold"
      data-testid={testId} title={title}>
      {children}
    </DropdownMenuLabel>
  )
}

function MenuEntry({ testId, label, hint, count, onSelect }: {
  testId: string
  label: string
  hint?: string
  count?: ReactNode
  onSelect: () => void
}) {
  return (
    <DropdownMenuItem data-testid={testId} className="items-start px-3 py-2 text-[0.9375rem]" onSelect={onSelect}>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="font-bold">{label}</span>
        {hint && <span className="text-muted-foreground text-[13px] leading-snug" data-testid={`${testId}-hint`}>{hint}</span>}
      </span>
      {count}
    </DropdownMenuItem>
  )
}
