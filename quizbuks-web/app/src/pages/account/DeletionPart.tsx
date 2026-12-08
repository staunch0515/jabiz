import { getAccountDeletion, isProblem, requestAccountDeletion, requestAccountDeletionLink, useAuth,
  type AccountDeletionNotice, type AccountDeletionRequest, type AccountDeletionStatus } from '@jabiz/client'
import { AccountDeletion, Button, cn } from '@jabiz/ui'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Mail, Trash2 } from 'lucide-react'
import { useCallback, useRef, useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { DELETION_QUERY } from '../../frame/SettingsPage'
import { TitleLead } from '../../frame/PageLead'
import { APP } from '../../messages'
import { Link } from '../../qb/router'
import { monthDay } from '../result/model'
import { emphasized, NOTICE_LINES } from './noticeLine'
import { OUTLINE_PILL } from '../../share/site/style'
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
  // Read again on coming back to the page: a request asked through the mailed link (㉖e ㉖f) shows as ㉖c.
  const deletion = useQuery({ queryKey: DELETION_QUERY, queryFn: getAccountDeletion, retry: false,
    refetchOnWindowFocus: 'always' })
  const { email, passwordSet } = useAuth()
  const [loaded, setNotices] = useState<readonly AccountDeletionNotice[]>([])
  const shown = useRef<readonly AccountDeletionNotice[]>([])
  // ㉖e: a Taker without a password (signed up by mailed link) cannot confirm here; the platform mails them the link
  // of ㉖d instead (D62). Known from the session, or from the server's answer when the session did not say.
  const [unconfirmable, setUnconfirmable] = useState(false)
  // The block reads through this: the notices stay on the page, the block gets none to tick; the settings' row and
  // this page read the same answer.
  const load = useCallback(async (): Promise<AccountDeletionStatus> => {
    const status = await getAccountDeletion()
    shown.current = status.notices ?? []
    setNotices(shown.current)
    queryClient.setQueryData(DELETION_QUERY, status)
    return { ...status, notices: [] }
  }, [queryClient])
  const request = useCallback(async (asked: AccountDeletionRequest) => {
    try {
      return await requestAccountDeletion({ ...asked, acknowledgedNotices: [...new Set([...asked.acknowledgedNotices,
        ...shown.current.flatMap((n) => n.code ? [n.code] : [])])] })
    } catch (e) {
      if (isProblem(e, 'REAUTHENTICATION_UNAVAILABLE', 422)) setUnconfirmable(true)
      throw e
    }
  }, [])
  const pending = deletion.data?.pending
  const byMail = !pending && !!email && (!passwordSet || unconfirmable)
  // By mail the block is not there to read the notices: the page's own answer has them.
  const notices = byMail ? deletion.data?.notices ?? [] : loaded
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
      {/* By mail once the server says the account can be deleted; until it answers nothing, and when it cannot be
          (or did not answer) the block says so as on ㉖b. */}
      {byMail && deletion.data?.available ? <ByMail email={email} /> : byMail && deletion.isPending ? null : (
        <AccountDeletion className={BLOCK} load={load} request={request}
          onRequested={() => void queryClient.invalidateQueries({ queryKey: DELETION_QUERY })} />
      )}
      {pending ? (
        <p className="text-muted-foreground pt-2.5 text-[13px] leading-relaxed" data-testid="deletion-pending-note">
          {t('set.deletion.pendingNote')}
        </p>
      ) : !byMail && <WalletFirst />}
    </section>
  )
}

/** The boards' outline pill at their 48 px: a line and no fill in both appearances (#946). */
const PILL = cn(OUTLINE_PILL, 'h-12 text-base')

/** "先去转出学分": ㉖b and ㉖e, under the button that asks. */
function WalletFirst() {
  const { t } = useTranslation(APP)
  return (
    <Button asChild variant="outline" className={cn(PILL, 'mt-2.5')}>
      <Link to={WALLET_PATH} data-testid="deletion-wallet">{t('set.deletion.wallet')}</Link>
    </Button>
  )
}

/**
 * ㉖e and ㉖f: the platform mails the account's own address the link of ㉖d (`requestAccountDeletionLink`, the same
 * request as ㉖d's form; D62), and opening it asks for the deletion. The address is the session's, so nobody types one;
 * once mailed the page says where, and it can be mailed again (the platform limits how often).
 */
function ByMail({ email }: { email: string }) {
  const { t } = useTranslation(APP)
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const send = async () => {
    setBusy(true)
    setFailed(false)
    try {
      await requestAccountDeletionLink({ email })
      setSent(true)
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }
  const address = { email, interpolation: { escapeValue: false } }
  return (
    <>
      {sent ? (
        <div role="status" className="bg-primary/10 mt-[22px] flex items-start gap-2.5 rounded-[12px] px-3.5 py-3 text-[15px] leading-relaxed"
          data-testid="deletion-mail-sent">
          <Mail aria-hidden className="text-primary mt-0.5 size-5 flex-none" />
          <span><Trans t={t} i18nKey="set.deletion.mail.sent" values={address} components={{ b: <b /> }} /></span>
        </div>
      ) : (
        <p className="mt-[22px] text-[15px] leading-relaxed" data-testid="deletion-mail-lead">
          <Trans t={t} i18nKey="set.deletion.mail.lead" values={address} components={{ b: <b /> }} />
        </p>
      )}
      {failed && <p role="alert" className="text-destructive pt-2.5 text-sm" data-testid="deletion-mail-failed">
        {t('set.deletion.mail.failed')}</p>}
      <Button variant={sent ? 'outline' : 'destructive'} disabled={busy} aria-busy={busy || undefined}
        className={sent ? cn(PILL, 'mt-4') : 'mt-4 h-12 rounded-full text-base font-bold'} data-testid={sent ? 'deletion-mail-resend' : 'deletion-mail-send'}
        onClick={() => void send()}>
        {t(sent ? 'set.deletion.mail.resend' : 'set.deletion.mail.send')}
      </Button>
      {!sent && <WalletFirst />}
    </>
  )
}
