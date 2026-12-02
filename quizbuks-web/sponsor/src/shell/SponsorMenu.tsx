import { changeLanguage, languages, LANGUAGE_NAMES, type Language } from '@jabiz/client'
import {
  Avatar,
  AvatarFallback,
  Button,
  cn,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
  offerMailLanguage,
  useAppearance,
  type Appearance,
} from '@jabiz/ui'
import { ChevronDown, Languages, LogOut, Palette, ShieldCheck } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { SPONSOR } from '../messages'
import { ACCOUNT_PATH } from '../pages/AccountPage'
import { navigate } from '../qb/router'
import { COMPANY_AREA, shownTabs, tabRoot, type ShellState } from './areas'
import './messages'

const APPEARANCES: readonly Appearance[] = ['light', 'dark', 'system']

/** The first letter of the name shown in the avatar (any script). */
const initialOf = (name: string | null | undefined) => Array.from(name?.trim() ?? '')[0]?.toUpperCase() ?? '?'

/**
 * The menu under the Sponsor's name at the top right (F-F3; Q119a, docs/quizbuks/plans/Q119-sponsor-pages.md section
 * 2.1): the pages about the Sponsor (the tabs of `company` in `areas.ts`, each with a line of what it is for), then
 * "Me": the account and its security, the language, the appearance and signing out. The help is the "?" beside it.
 * Built from the platform's dropdown menu and avatar.
 */
export function SponsorMenu({ name, userName, state, compact, current, onSignOut }: {
  /** The Sponsor's name (the account's until it is known). */
  name: string | null | undefined
  /** The signed-in account's name, over "Me". */
  userName: string | null | undefined
  state: ShellState
  /** On a phone: the avatar alone. */
  compact: boolean
  /** A page under the name is open. */
  current: boolean
  onSignOut: () => void
}) {
  const { t, i18n } = useTranslation(SPONSOR)
  const { appearance, setAppearance } = useAppearance()
  const label = name ? t('shell.avatar.label', { name }) : t('shell.avatar.fallback')
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" aria-label={label} data-testid="avatar-menu-open"
          className={cn('rounded-full', compact ? 'size-10 p-0' : 'h-10 gap-2 ps-1 pe-3',
            current && 'border-foreground bg-secondary')}>
          <Avatar className="size-8">
            <AvatarFallback aria-hidden className="bg-primary text-primary-foreground text-sm font-semibold">
              {initialOf(name)}
            </AvatarFallback>
          </Avatar>
          {!compact && <span aria-hidden className="max-w-40 truncate font-semibold">{name ?? t('shell.avatar.fallback')}</span>}
          {!compact && <ChevronDown aria-hidden className="text-muted-foreground size-4" />}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80 max-w-[calc(100vw-2rem)]" data-testid="avatar-menu">
        <DropdownMenuLabel className="text-muted-foreground truncate text-xs" data-testid="sponsor-name">
          {name ?? t('shell.avatar.fallback')}
        </DropdownMenuLabel>
        {shownTabs(COMPANY_AREA, state).map((tab) => (
          <DropdownMenuItem key={tab.key} data-testid={`name-menu-${tab.key}`} className="flex-col items-start gap-0.5"
            onSelect={() => navigate(tabRoot(tab, state))}>
            <span className="font-medium">{t(`shell.tabs.company.${tab.key}`)}</span>
            <span className="text-muted-foreground text-xs">{t(`shell.avatar.hints.${tab.key}`)}</span>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuLabel className="text-muted-foreground truncate text-xs" data-testid="sponsor-user">
          {t('shell.avatar.me')}{userName ? ` · ${userName}` : ''}
        </DropdownMenuLabel>
        <DropdownMenuItem data-testid="avatar-account" onSelect={() => navigate(ACCOUNT_PATH)}>
          <ShieldCheck aria-hidden />
          {t('shell.avatar.account')}
        </DropdownMenuItem>
        {languages.length > 1 && (
          <DropdownMenuSub>
            <DropdownMenuSubTrigger data-testid="avatar-language">
              <Languages aria-hidden className="text-muted-foreground mr-2 size-4" />
              {t('shell.avatar.language')}
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              {/* As the account page's choice: the mail language is the account's and never changes silently (D49). */}
              <DropdownMenuRadioGroup value={i18n.language} onValueChange={(lang) => {
                void changeLanguage(lang as Language).then(() => offerMailLanguage(lang as Language))
              }}>
                {languages.map((lang) => (
                  <DropdownMenuRadioItem key={lang} value={lang} lang={lang} data-testid={`avatar-language-${lang}`}>
                    {LANGUAGE_NAMES[lang]}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        )}
        <DropdownMenuSub>
          <DropdownMenuSubTrigger data-testid="avatar-appearance">
            <Palette aria-hidden className="text-muted-foreground mr-2 size-4" />
            {t('shell.avatar.appearance')}
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            <DropdownMenuRadioGroup value={appearance} onValueChange={(value) => setAppearance(value as Appearance)}>
              {APPEARANCES.map((value) => (
                <DropdownMenuRadioItem key={value} value={value} data-testid={`avatar-appearance-${value}`}>
                  {t(`shell.avatar.appearances.${value}`)}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuItem data-testid="sign-out" onSelect={onSignOut}>
          <LogOut aria-hidden />
          {t('shell.avatar.signOut')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
