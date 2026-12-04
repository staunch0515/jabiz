import { MailPreferences, PushPreferences } from '@jabiz/ui'
import { Bell } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { TitleLead } from '../../frame/PageLead'
import { APP } from '../../messages'
import './authTexts'
import './messages'

/**
 * Notifications (board ㉚; Q121f): for now the platform's blocks, the mail (its kinds and the mail language, D49) and
 * push on this device (17k), then the board's word on which mail always goes. The board's one table of kinds by push
 * and mail needs the platform's blocks to change: a package of its own (the main session's approval, 2026-12-03).
 */
export function MailPart() {
  const { t } = useTranslation(APP)
  return (
    <section className="flex flex-col gap-6" aria-labelledby="account-part-title" data-testid="account-mail-page">
      <TitleLead icon={Bell} id="account-part-title" title={t('set.mail.title')} />
      <div data-testid="account-mail"><MailPreferences /></div>
      {/* ㉚: no push section where push cannot be had here (platform 17zz37). */}
      <div data-testid="account-push"><PushPreferences whenUnavailable="hide" /></div>
      <p className="text-muted-foreground text-[13px] leading-relaxed" data-testid="mail-footnote">{t('set.mail.footnote')}</p>
    </section>
  )
}
