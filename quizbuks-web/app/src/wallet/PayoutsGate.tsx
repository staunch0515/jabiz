import { useQuery } from '@tanstack/react-query'
import { Landmark } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { EmptyState } from '../frame/EmptyState'
import { TitleLead } from '../frame/PageLead'
import { Bone, Loading } from '../frame/Placeholder'
import { APP } from '../messages'
import { readWallet, WALLET_SUMMARY_QUERY } from './api'
import './messages'
import './pageMessages'

/**
 * Whether Kudos can be moved out at all (`qb.app.wallet`'s `usable`: transfers or bank withdrawals are on); undefined
 * while it is read. At the first launch both are off (launch audit E-2): nothing about being paid is offered.
 */
export function usePayoutsOpen(): boolean | undefined {
  const wallet = useQuery({ queryKey: WALLET_SUMMARY_QUERY, queryFn: readWallet })
  return wallet.data ? wallet.data.usable === true : wallet.isError ? false : undefined
}

/**
 * The pages about being paid (the payout account, how you are paid, the bank account, paying out) as they are while
 * payouts are open; while they are not, the page's first row and "not open yet" in the empty state's words (⑦c), with
 * no way to set anything up. The server refuses those steps all the same (`QB_PAYOUT_NOT_OPEN` and the switches).
 */
export function PayoutsGate({ title, children }: { title: string; children: ReactNode }) {
  const { t } = useTranslation(APP)
  const open = usePayoutsOpen()
  if (open) return children
  return (
    <section className="flex flex-1 flex-col" aria-labelledby={open === undefined ? undefined : 'payouts-closed-title'}
      data-testid="payouts-closed"
      data-state={open === undefined ? 'loading' : 'closed'}>
      {open === undefined ? (
        // The page's own title is not known yet either (adding or changing a bank account): all in grey.
        <Loading className="gap-3"><Bone.Bar width={50} title /><Bone.Bar width={90} /><Bone.Bar width={40} /></Loading>
      ) : (
        <>
          <TitleLead icon={Landmark} id="payouts-closed-title" title={t(title)} />
          <EmptyState title={t('kudosPage.notOpen.title')} description={t('kudosPage.notOpen.description')}
            data-testid="payouts-not-open" />
        </>
      )}
    </section>
  )
}
