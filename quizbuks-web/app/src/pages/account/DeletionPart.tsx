import { getAccountDeletion, requestAccountDeletion, type AccountDeletionNotice, type AccountDeletionRequest,
  type AccountDeletionStatus } from '@jabiz/client'
import { AccountDeletion, Button } from '@jabiz/ui'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Trash2 } from 'lucide-react'
import { useCallback, useRef, useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { DELETION_QUERY } from '../../frame/SettingsPage'
import { TitleLead } from '../../frame/PageLead'
import { APP } from '../../messages'
import { Link } from '../../qb/router'
import { monthDay } from '../result/model'
import { emphasized, NOTICE_LINES } from './noticeLine'
import { WALLET_PATH } from '../../wallet/api'
import './authTexts'
import './messages'

/**
 * The platform's block as boards ㉖b ㉖c draw the page (walk 12-08). The block's own lines that the boards do not have
 * are hidden: its hint (the page's lead says the fourteen days), its "pending" note and the checklist of notices.
 */
const BLOCK = [
  'pt-5 [&_p:empty]:hidden',
  '[&_[data-testid=account-deletion-hint]]:hidden [&_[data-testid=account-deletion-pending]]:hidden',
  // ㉖b: the red button across the page; ㉖c: "撤回，不删了", near-black across the page.
  '[&_[data-testid=account-deletion-start]]:h-12 [&_[data-testid=account-deletion-start]]:self-stretch',
  '[&_[data-testid=account-deletion-start]]:rounded-full [&_[data-testid=account-deletion-start]]:text-base',
  '[&_[data-testid=account-deletion-start]]:font-bold',
  '[&_[data-testid=account-deletion-withdraw]]:h-12 [&_[data-testid=account-deletion-withdraw]]:self-stretch',
  '[&_[data-testid=account-deletion-withdraw]]:rounded-full [&_[data-testid=account-deletion-withdraw]]:text-base',
  '[&_[data-testid=account-deletion-withdraw]]:font-bold [&_[data-testid=account-deletion-withdraw]]:border-0',
  '[&_[data-testid=account-deletion-withdraw]]:bg-foreground! [&_[data-testid=account-deletion-withdraw]]:text-background!',
].join(' ')

/**
 * Deleting the account (boards ㉖b and, once asked, ㉖c; Q121f; walk 12-08): fourteen days, what is deleted and what
 * stays, what the server says the person gives up as one plain line ("你还有 120 平台支付学分和 1 份待领的奖品。删除后就
 * 不能再转出或领取。", the notices of D62 in the app's words, only those that apply), the platform's block that asks
 * (its confirmation, and the current password when the server wants it), and the way to transfer Kudos first. The
 * notices are shown here rather than as the block's checklist (the boards have no boxes to tick), and asking
 * acknowledges the ones shown. Once asked, the board's red box says when, and the block withdraws.
 */
export function DeletionPart() {
  const { t, i18n } = useTranslation(APP)
  const queryClient = useQueryClient()
  const deletion = useQuery({ queryKey: DELETION_QUERY, queryFn: getAccountDeletion, retry: false })
  const [notices, setNotices] = useState<readonly AccountDeletionNotice[]>([])
  const shown = useRef<readonly AccountDeletionNotice[]>([])
  // The block reads through this: the notices stay on the page, the block gets none to tick; the settings' row and
  // this page read the same answer.
  const load = useCallback(async (): Promise<AccountDeletionStatus> => {
    const status = await getAccountDeletion()
    shown.current = status.notices ?? []
    setNotices(shown.current)
    queryClient.setQueryData(DELETION_QUERY, status)
    return { ...status, notices: [] }
  }, [queryClient])
  const request = useCallback((asked: AccountDeletionRequest) => requestAccountDeletion({ ...asked,
    acknowledgedNotices: [...new Set([...asked.acknowledgedNotices, ...shown.current.flatMap((n) => n.code ? [n.code] : [])])] }), [])
  const pending = deletion.data?.pending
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
      {pending ? (
        <div role="status" className="bg-destructive/10 mt-2 flex flex-col gap-1 rounded-[12px] p-3.5"
          data-testid="deletion-pending">
          <span className="text-destructive text-base font-extrabold" data-testid="deletion-pending-title">
            {t('set.deletion.pendingTitle', { date: monthDay(pending.dueTime, i18n.language) })}</span>
          <span className="text-sm leading-relaxed" data-testid="deletion-pending-since">
            {t('set.deletion.pendingSince', { date: monthDay(pending.requestedTime, i18n.language) })}</span>
        </div>
      ) : (
        <>
          <p className="pt-2.5 text-base leading-relaxed" data-testid="deletion-lead">
            <Trans t={t} i18nKey="set.deletion.lead" components={{ b: <b /> }} />
          </p>
          {list('erased')}
          {list('kept')}
          {notices.length > 0 && (
            <div role="note" className="bg-qb-reward/15 mt-[18px] flex flex-col gap-1 rounded-[12px] px-3.5 py-3 text-sm leading-relaxed"
              data-testid="deletion-notices">
              {notices.map((notice) => {
                const line = notice.code ? NOTICE_LINES[notice.code] : undefined
                return <p key={notice.code} data-testid="deletion-notice">
                  {emphasized(notice.message ?? '', line && t(`set.deletion.noticeLines.${line}`))}</p>
              })}
            </div>
          )}
        </>
      )}
      <AccountDeletion className={BLOCK} load={load} request={request}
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
