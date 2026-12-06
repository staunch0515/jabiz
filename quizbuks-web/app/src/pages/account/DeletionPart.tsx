import { getAccountDeletion } from '@jabiz/client'
import { AccountDeletion, Button } from '@jabiz/ui'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Trash2 } from 'lucide-react'
import { Trans, useTranslation } from 'react-i18next'
import { DELETION_QUERY } from '../../frame/SettingsPage'
import { TitleLead } from '../../frame/PageLead'
import { APP } from '../../messages'
import { Link } from '../../qb/router'
import { WALLET_PATH } from '../../wallet/api'
import './authTexts'
import './messages'

/**
 * Deleting the account (boards ㉖b and, once asked, ㉖c; Q121f): fourteen days, what is deleted and what stays, then
 * the platform's block (D62: its notices to tick, such as Kudos left and prizes unclaimed, the request and its
 * withdrawal), and the way to transfer Kudos first. Once asked, the block says when and offers to withdraw.
 */
export function DeletionPart() {
  const { t } = useTranslation(APP)
  const queryClient = useQueryClient()
  const deletion = useQuery({ queryKey: DELETION_QUERY, queryFn: getAccountDeletion, retry: false })
  const pending = !!deletion.data?.pending
  const list = (key: 'erased' | 'kept') => (
    <>
      <h2 className="text-muted-foreground pt-[18px] pb-1.5 text-[13px] font-bold">{t(`set.deletion.${key}`)}</h2>
      <ul className="list-disc ps-5 text-[15px] leading-[1.8]" data-testid={`deletion-${key}`}>
        {(t(`set.deletion.${key}Items`, { returnObjects: true }) as string[]).map((item) => <li key={item}>{item}</li>)}
      </ul>
    </>
  )
  return (
    <section className="flex flex-col" aria-labelledby="account-part-title" data-testid="account-delete-page">
      <TitleLead icon={Trash2} id="account-part-title" title={t('set.deletion.title')} />
      {!pending && (
        <>
          <p className="pt-2.5 text-base leading-relaxed" data-testid="deletion-lead">
            <Trans t={t} i18nKey="set.deletion.lead" components={{ b: <b /> }} />
          </p>
          {list('erased')}
          {list('kept')}
        </>
      )}
      <AccountDeletion className="pt-5 [&_p:empty]:hidden"
        onRequested={() => void queryClient.invalidateQueries({ queryKey: DELETION_QUERY })} />
      {pending ? (
        <p className="text-muted-foreground pt-2.5 text-[13px] leading-relaxed" data-testid="deletion-pending-note">
          {t('set.deletion.pendingNote')}
        </p>
      ) : (
        <Button asChild variant="outline" className="mt-2.5 h-12 rounded-full text-base font-bold">
          <Link to={WALLET_PATH} data-testid="deletion-wallet">{t('set.deletion.wallet')}</Link>
        </Button>
      )}
    </section>
  )
}
