import { Button, DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel,
  DropdownMenuTrigger } from '@jabiz/ui'
import { ArrowDownUp, Download, Globe, Sparkles, Upload } from 'lucide-react'
import { createContext, useContext, useRef, useState, type ReactNode, type RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import { useQuery } from '@tanstack/react-query'
import { AI_USAGE_QUERY } from '../ai/AiQuestionsPanel'
import { readAiUsage } from '../ai/api'
import { SPONSOR } from '../messages'
import { ProfileTransfer, type ProfileTransferControls } from './ProfileTransfer'

interface TransferTools {
  profile: RefObject<ProfileTransferControls | null>
  profileExporting: boolean
}

const Tools = createContext<TransferTools | null>(null)

/**
 * The profile package (Q100): its dialogs and file choice are mounted once here; the page's 导出 / 导入 line and
 * {@link TransferMenu} reach them through it.
 */
export function TransferTools({ children }: { children: ReactNode }) {
  const profile = useRef<ProfileTransferControls>(null)
  const [profileExporting, setProfileExporting] = useState(false)
  return (
    <Tools.Provider value={{ profile, profileExporting }}>
      <ProfileTransfer controls={profile} onExporting={setProfileExporting} />
      {children}
    </Tools.Provider>
  )
}

/** The profile package's controls (Q119g: the profile package card of "Sponsor profile"); null outside {@link TransferTools}. */
export function useTransferTools() {
  return useContext(Tools)
}

/**
 * "Import and export" as a menu: the profile package (export, import, the prompt for an AI tool). The items keep the
 * ids the buttons of the card had.
 */
export function TransferMenu() {
  const { t } = useTranslation(SPONSOR)
  const tools = useContext(Tools)
  // F-C7: only where the deployment has drafting from a website on.
  const usage = useQuery({ queryKey: AI_USAGE_QUERY, queryFn: () => readAiUsage(), enabled: tools !== null })
  if (!tools) return null
  const { profile, profileExporting } = tools
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" data-testid="profile-transfer">
          <ArrowDownUp aria-hidden />
          {t('profile.transfer.menu')}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-64" data-testid="profile-transfer-menu">
        <DropdownMenuGroup>
          <DropdownMenuLabel>{t('profile.transfer.title')}</DropdownMenuLabel>
          <DropdownMenuItem disabled={profileExporting} data-testid="profile-export"
            onSelect={() => profile.current?.exportNow()}>
            <Download aria-hidden />
            {profileExporting ? t('profile.transfer.exporting') : t('profile.transfer.export')}
          </DropdownMenuItem>
          <DropdownMenuItem data-testid="profile-import" onSelect={() => profile.current?.pickFile()}>
            <Upload aria-hidden />
            {t('profile.transfer.import')}
          </DropdownMenuItem>
          {usage.data?.siteProfileEnabled && (
            <DropdownMenuItem data-testid="profile-site" onSelect={() => profile.current?.openSite()}>
              <Globe aria-hidden />
              {t('site.menu')}
            </DropdownMenuItem>
          )}
          <DropdownMenuItem data-testid="profile-prompt" onSelect={() => profile.current?.openPrompt()}>
            <Sparkles aria-hidden />
            {t('profile.transfer.prompt.open')}
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
