import { ApiError } from '@jabiz/client'
import { Alert, AlertDescription } from '@jabiz/ui'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { TFunction } from 'i18next'
import { Check, ChevronRight, Landmark } from 'lucide-react'
import { useState, type FormEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useClaimHead } from '../frame/Header'
import { TitleLead } from '../frame/PageLead'
import { Bone, Loading } from '../frame/Placeholder'
import { APP } from '../messages'
import { formatKudos, kudosName } from '../qb/kudos'
import { noticeConsentProblem } from '../qb/ConsentGate'
import { problemText } from '../qb/problems'
import { Link, Redirect } from '../qb/router'
import {
  BANK_PATH,
  BANK_QUERY,
  bankLine,
  netOf,
  PAYOUT_PATH,
  payoutTarget,
  readBankSettings,
  readWallet,
  requestWithdrawal,
  smallestWithdrawal,
  transferable,
  usableFrom,
  WALLET_PATH,
  WALLET_QUERY,
  WALLET_SUMMARY_QUERY,
  yen,
  type BankSettings,
} from './api'
import { coolingDay } from './BankPage'
import './messages'

/*
 * A payout of the platform's Kudos to the taker's bank account (board ⑰, v226), then what was asked for (⑰e, v226).
 * How many (all that can go, to start with), what can go and the smallest payout, the account it goes to (to ⑰b),
 * what reaches the bank (1 Kudos = ¥1), the fee of each payout, when; the button names the amount. The smallest payout
 * is the server's (`BankAccounts.amountProblem`: the transfer threshold, and above the fee); the largest is what can
 * go now. The server checks it all again under the taker's wallet lock (`QB_WITHDRAWAL_REQUEST`); its refusals are
 * told in words (`transferProblem`). Not paid by bank: the page is ⑰b (or Stripe's, when only Stripe pays).
 */

export function TransferPage() {
  const settings = useQuery({ queryKey: BANK_QUERY, queryFn: readBankSettings })
  const wallet = useQuery({ queryKey: WALLET_SUMMARY_QUERY, queryFn: readWallet })
  const [done, setDone] = useState<Done | null>(null)
  if (done) return <TransferDone done={done} />
  if (settings.isError || wallet.isError) return <Shell><Problem error={settings.error ?? wallet.error} /></Shell>
  if (!settings.data || !wallet.data) return <Shell><TransferLoading /></Shell>
  const target = payoutTarget(settings.data)
  if (target === 'method') return <Redirect to={BANK_PATH} />
  if (target === 'stripe') return <Redirect to={PAYOUT_PATH} />
  return <TransferForm settings={settings.data} most={transferable(wallet.data)} onDone={setDone} />
}

interface Done {
  amount: number
  net: number
  bank: string
}

/** The page with its first row, around what is not the form yet. */
function Shell({ children }: { children: ReactNode }) {
  const { t } = useTranslation(APP)
  return (
    <section className="flex flex-1 flex-col" aria-labelledby="transfer-title" data-testid="transfer">
      <TitleLead icon={Landmark} id="transfer-title" title={t('transfer.title')} />
      {children}
    </section>
  )
}

function TransferLoading() {
  return (
    <Loading className="mt-4 gap-3">
      <Bone.Bar width={45} /><Bone.Bar width={35} title /><Bone.Bar width={80} /><Bone.Bar width={90} /><Bone.Bar width={90} />
    </Loading>
  )
}

function Problem({ error }: { error: unknown }) {
  return <Alert variant="destructive" className="mt-3"><AlertDescription>{problemText(error)}</AlertDescription></Alert>
}

/** A row of ⑰'s list: the label of 64 px in grey, the value. */
function Row({ label, children, last = false, testId }: { label: string; children: ReactNode; last?: boolean; testId: string }) {
  return (
    <div className={last ? 'flex items-center gap-3 py-3' : 'border-border flex items-center gap-3 border-b py-3'}
      data-testid={testId}>
      <span className="text-muted-foreground w-16 shrink-0">{label}</span>
      <span className="min-w-0 flex-1">{children}</span>
    </div>
  )
}

function TransferForm({ settings, most, onDone }: { settings: BankSettings; most: number; onDone: (done: Done) => void }) {
  const { t } = useTranslation(APP)
  const queryClient = useQueryClient()
  const account = settings.account!
  const least = smallestWithdrawal(settings)
  // ⑰ starts with all that can go; once the taker types, what they typed.
  const [typed, setTyped] = useState<string | null>(null)
  const [key] = useState(() => crypto.randomUUID())
  const text = typed ?? String(most)
  const amount = /^[0-9]{1,12}$/.test(text.trim()) ? Number(text.trim()) : null
  const fits = amount !== null && amount >= least && amount <= most
  const request = useMutation({
    mutationFn: (value: number) => requestWithdrawal(value, key),
    onSuccess: (_, value) => {
      void queryClient.invalidateQueries({ queryKey: WALLET_QUERY })
      onDone({ amount: value, net: netOf(value, settings.fee), bank: bankLine(account) })
    },
    onError: (error) => noticeConsentProblem(queryClient, error),
  })
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (fits && amount !== null) request.mutate(amount)
  }
  const shown = amount ?? 0
  return (
    <form className="flex flex-1 flex-col" onSubmit={submit} aria-labelledby="transfer-title" data-testid="transfer"
      data-state={most < least ? 'below-minimum' : 'ready'}>
      <TitleLead icon={Landmark} id="transfer-title" title={t('transfer.title')} />
      <div className="flex flex-col gap-2.5 py-4">
        <label htmlFor="transfer-amount" className="text-muted-foreground text-sm">{t('transfer.amount')}</label>
        <div className="border-foreground flex items-baseline gap-2 border-b-2 pb-1.5">
          <input id="transfer-amount" inputMode="numeric" autoComplete="off" value={text} data-testid="transfer-amount"
            aria-describedby="transfer-limits"
            onChange={(event) => setTyped(event.target.value)}
            className="text-foreground min-w-0 flex-1 bg-transparent p-0 text-[40px] leading-tight font-extrabold tabular-nums outline-none" />
          <span aria-hidden className="text-lg font-bold">{kudosName()}</span>
        </div>
        <div className="text-muted-foreground flex items-center justify-between gap-2 text-sm">
          <span id="transfer-limits" data-testid="transfer-limits">
            {t('transfer.limits', { available: formatKudos(most), min: least.toLocaleString('en-US') })}
          </span>
          <button type="button" data-testid="transfer-all" onClick={() => setTyped(String(most))}
            className="border-qb-outline text-foreground flex h-8 shrink-0 items-center rounded-full border px-3.5 text-sm font-bold">
            {t('transfer.all')}
          </button>
        </div>
      </div>
      <div aria-hidden className="bg-border h-px" />
      <div className="flex flex-col py-1.5 text-[15px]">
        <Link to={BANK_PATH} data-testid="transfer-to"
          className="text-foreground border-border flex items-center gap-3 border-b py-3">
          <span className="text-muted-foreground w-16 shrink-0">{t('transfer.to')}</span>
          <span className="min-w-0 flex-1">{bankLine(account)}</span>
          <ChevronRight aria-hidden className="text-muted-foreground size-[18px] shrink-0" />
        </Link>
        <Row label={t('transfer.receive')} testId="transfer-receive">
          <b data-testid="transfer-net">{yen(netOf(shown, settings.fee))}</b>
        </Row>
        <Row label={t('transfer.fee')} testId="transfer-fee">{t('transfer.feeValue', { fee: formatKudos(settings.fee) })}</Row>
        <Row label={t('transfer.time')} testId="transfer-time" last>{t('transfer.timeValue')}</Row>
      </div>
      {request.isError && (
        <Alert variant="destructive" className="mt-2" data-testid="transfer-problem">
          <AlertDescription>{transferProblem(request.error, t, settings)}</AlertDescription>
        </Alert>
      )}
      <div aria-hidden className="min-h-6 flex-1" />
      <div className="border-border bg-background sticky bottom-[calc(var(--bottom-bar-offset,0px)+env(safe-area-inset-bottom))] z-10 -mx-4 flex flex-col gap-2 border-t px-4 pt-3 pb-6 md:bottom-0">
        <span className="text-muted-foreground text-center text-xs" data-testid="transfer-note">
          {t('transfer.note', { unit: kudosName() })}
        </span>
        <button type="submit" disabled={!fits || request.isPending} data-testid="transfer-submit"
          className="bg-foreground text-background flex h-[50px] items-center justify-center rounded-full text-base font-bold disabled:opacity-50">
          {t('transfer.submit', { amount: formatKudos(shown) })}
        </button>
      </div>
    </form>
  )
}

/** ⑰e: what was asked for, what reaches which bank, what happens next, back to Kudos. */
function TransferDone({ done }: { done: Done }) {
  const { t } = useTranslation(APP)
  useClaimHead()
  return (
    <section className="flex flex-1 flex-col" aria-labelledby="transfer-done-title" data-testid="transfer-done">
      <div className="flex flex-col items-center gap-3 px-2 pt-24 text-center">
        <span aria-hidden className="bg-accent flex size-14 items-center justify-center rounded-full">
          <Check className="text-primary size-7" strokeWidth={3} />
        </span>
        <h1 id="transfer-done-title" tabIndex={-1} data-slot="page-title" className="text-2xl font-extrabold outline-none">
          {t('transfer.done.title', { amount: formatKudos(done.amount) })}
        </h1>
        <p className="text-base leading-relaxed" data-testid="transfer-done-line">
          {t('transfer.done.line', { money: yen(done.net), bank: done.bank })}
        </p>
        <p className="text-muted-foreground text-sm leading-relaxed">{t('transfer.done.note')}</p>
      </div>
      <Link to={WALLET_PATH} data-testid="transfer-done-back"
        className="bg-foreground text-background mx-2 mt-8 flex h-12 items-center justify-center rounded-full text-base font-bold">
        {t('transfer.done.back')}
      </Link>
    </section>
  )
}

const REASONS = ['OFF', 'BANNED', 'HELD', 'OPEN_TRANSFER', 'NOT_BANK', 'COOLDOWN', 'NO_REVIEW', 'INVALID_PARAMS']

/**
 * A refused payout in words (the server's `reason` is a code, `QB_WITHDRAWAL_UNAVAILABLE`): each reason a sentence of
 * its own; the cooling-off day as ⑰d writes it; the amount's range; anything else as the server words it.
 */
export function transferProblem(error: unknown, t: TFunction, settings: BankSettings): string {
  if (!(error instanceof ApiError)) return problemText(error)
  for (const violation of error.violations) {
    const params = violation.params ?? {}
    if (violation.ruleCode === 'QB_WITHDRAWAL_UNAVAILABLE') {
      const reason = String(params.reason ?? '')
      if (!REASONS.includes(reason)) return t('transfer.refused.other', { ns: APP })
      const from = usableFrom(settings)
      return t(`transfer.refused.${reason}`, { ns: APP, until: from ? coolingDay(from) : String(params.until ?? '') })
    }
    if (violation.ruleCode === 'QB_WITHDRAWAL_AMOUNT') {
      return t('transfer.refused.amount', { ns: APP, min: formatKudos(params.min), max: formatKudos(params.max) })
    }
    if (violation.ruleCode === 'QB_BANK_ACCOUNT_MISSING') return t('transfer.refused.missing', { ns: APP })
  }
  return problemText(error)
}
