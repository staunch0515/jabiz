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
 * The menu under the Sponsor's name at the top right (S1, board D0): the pages about the Sponsor (the tabs of
 * `company` in `areas.ts`, in the board's order, "Platform messages" first with its unread count), then the signed-in
 * person's name and address, the account and its security, the language and appearance (a section of the account
 * page) and signing out. The help is the "?" beside it. Built from the platform's dropdown menu and avatar.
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
  const me = [displayName, email].filter(Boolean).join(' · ')
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" aria-label={label} data-testid="avatar-menu-open"
          className={cn('h-10 gap-2.5 rounded-full p-0 hover:bg-transparent', !compact && 'pe-1',
            current && 'text-primary')}>
          <Avatar className="size-10">
            <AvatarFallback aria-hidden className="bg-qb-desk-avatar text-qb-desk-avatar-foreground font-desk-serif font-bold">
              {initialOf(name)}
            </AvatarFallback>
          </Avatar>
          {!compact && <span aria-hidden className="max-w-48 truncate text-[0.9375rem] font-semibold">
            {name ?? t('shell.avatar.fallback')}</span>}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64 max-w-[calc(100vw-2rem)] p-1.5 text-[0.9375rem]"
        data-testid="avatar-menu">
        {shownTabs(COMPANY_AREA, state).map((tab) => (
          <DropdownMenuItem key={tab.key} data-testid={`name-menu-${tab.key}`} className="px-3 py-2 text-[0.9375rem]"
            onSelect={() => navigate(tabRoot(tab, state))}>
            <span className="flex-1">{t(`shell.tabs.company.${tab.key}`)}</span>
            {tab.key === 'inbox' && unread > 0 && (
              <span className="bg-primary text-primary-foreground min-w-5 rounded-full px-1.5 text-center text-xs leading-5"
                aria-label={t('shell.avatar.unread', { count: unread })} data-testid="name-menu-inbox-count">
                {countText(unread)}
              </span>
            )}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        {me && (
          <DropdownMenuLabel className="text-muted-foreground truncate px-3 pt-1.5 pb-0.5 text-[13px] font-normal"
            data-testid="sponsor-user">
            {me}
          </DropdownMenuLabel>
        )}
        <DropdownMenuItem data-testid="avatar-account" className="px-3 py-2 text-[0.9375rem]"
          onSelect={() => navigate(ACCOUNT_PATH)}>
          {t('shell.avatar.account')}
        </DropdownMenuItem>
        <DropdownMenuItem data-testid="avatar-appearance" className="px-3 py-2 text-[0.9375rem]"
          onSelect={openAppearance}>
          {t('shell.avatar.appearance')}
        </DropdownMenuItem>
        <DropdownMenuItem data-testid="sign-out" className="px-3 py-2 text-[0.9375rem]" onSelect={onSignOut}>
          {t('shell.avatar.signOut')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
