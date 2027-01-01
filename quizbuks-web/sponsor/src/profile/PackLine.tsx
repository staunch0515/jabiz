import { Button } from '@jabiz/ui'
import { useTranslation } from 'react-i18next'
import '../company/messages'
import { InfoTip } from '../infotip/InfoTip'
import { SPONSOR } from '../messages'
import { useTransferTools } from './TransferTools'

/**
 * The profile package as a line (Q119g): export, import and the prompt for an AI tool. On "Sponsor profile" and on the
 * public page (the requester, 2027-01-02: they looked for the prompt there). Within {@link TransferTools}.
 */
export function PackLine() {
  const { t } = useTranslation(SPONSOR)
  const tools = useTransferTools()
  return (
    <section aria-labelledby="company-pack-title" data-testid="company-pack"
      className="bg-card flex flex-col gap-3 rounded-xl border px-5 py-5 md:flex-row md:items-center md:justify-between">
      <div className="flex min-w-0 flex-col gap-1">
        <h2 id="company-pack-title" className="flex items-center text-lg font-bold">{t('company.profile.pack.title')}
          <InfoTip label={t('company.profile.pack.title')} testId="company-pack-what">{t('company.profile.pack.what')}</InfoTip>
        </h2>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" className="rounded-full" data-testid="profile-export"
          disabled={tools?.profileExporting} onClick={() => tools?.profile.current?.exportNow()}>
          {t('company.profile.pack.export')}
        </Button>
        <Button variant="outline" size="sm" className="rounded-full" data-testid="profile-import"
          onClick={() => tools?.profile.current?.pickFile()}>
          {t('company.profile.pack.import')}
        </Button>
        <Button variant="outline" size="sm" className="rounded-full" data-testid="profile-prompt"
          onClick={() => tools?.profile.current?.openPrompt()}>
          {t('company.profile.pack.prompt')}
        </Button>
      </div>
    </section>
  )
}
