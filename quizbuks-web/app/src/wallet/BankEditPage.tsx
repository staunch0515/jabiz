import { Alert, AlertDescription, Input, SegmentedControl } from '@jabiz/ui'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Landmark } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { TitleLead } from '../frame/PageLead'
import { Bone, Loading } from '../frame/Placeholder'
import { APP } from '../messages'
import { fieldProblem, generalProblem } from '../qb/problems'
import { navigate } from '../qb/router'
import {
  ACCOUNT_TYPES,
  BANK_PATH,
  BANK_QUERY,
  readBankSettings,
  saveBankAccount,
  setPayoutMethod,
  WALLET_QUERY,
  type AccountType,
  type BankAccountForm,
  type BankSettings,
} from './api'
import { FULL_WIDTH_SEGMENTS } from './KudosMethodPage'
import './messages'

/*
 * The bank account typed in (board ⑰c): a Japanese account as the Zengin format has it. The board's six fields, and
 * the branch code (3 digits) after the bank's: a bank transfer in Japan cannot be made without it
 * (`BankAccounts.problems`), so it stays though the board leaves it out (reported to the main session). The server
 * normalises and checks every field again; a change starts the cooling-off period and is mailed to the taker, then ⑰d
 * says from which day. The first account saved also makes the bank the way of being paid: the taker came here by
 * choosing it on ⑰b.
 */

const FIELDS = ['bankCode', 'bankName', 'branchCode', 'branchName', 'accountType', 'bankAccountNumber',
  'accountHolder'] as const

const EMPTY: BankAccountForm = {
  bankCode: '', bankName: '', branchCode: '', branchName: '', accountType: 'ORDINARY', bankAccountNumber: '',
  accountHolder: '',
}

/** ⑰c offers 普通 and 当座; 储蓄, which the server also takes, is kept as a third (no feature is taken out unasked). */
const TYPES: readonly AccountType[] = ACCOUNT_TYPES

export function BankEditPage() {
  const settings = useQuery({ queryKey: BANK_QUERY, queryFn: readBankSettings })
  if (settings.isPending) {
    return (
      <section className="flex flex-1 flex-col" data-testid="bank-edit">
        <Loading className="mt-4 gap-3"><Bone.Bar width={50} title /><Bone.Bar width={90} /><Bone.Bar width={90} /></Loading>
      </section>
    )
  }
  return <BankEditForm settings={settings.data ?? null} />
}

function BankEditForm({ settings }: { settings: BankSettings | null }) {
  const { t } = useTranslation(APP)
  const queryClient = useQueryClient()
  const account = settings?.account ?? null
  const [form, setForm] = useState<BankAccountForm>(account ? {
    ...EMPTY, bankCode: account.bankCode, bankName: account.bankName, branchCode: account.branchCode,
    branchName: account.branchName, accountType: account.accountType, accountHolder: account.accountHolder,
  } : EMPTY)
  const [inUse, setInUse] = useState(false)
  const save = useMutation({
    mutationFn: async (value: BankAccountForm) => {
      const output = await saveBankAccount(value)
      // The first account: the taker chose the bank on ⑰b to come here.
      if (output.saved && !account && settings?.method !== 'BANK') {
        await setPayoutMethod('BANK').catch(() => undefined)
      }
      return output
    },
    onSuccess: (output) => {
      setInUse(!output.saved)
      if (!output.saved) return
      void queryClient.invalidateQueries({ queryKey: WALLET_QUERY })
      navigate(BANK_PATH, { replace: true })
    },
  })
  const field = (name: Exclude<(typeof FIELDS)[number], 'accountType'>,
    props: { inputMode?: 'numeric'; maxLength: number }) => {
    const id = `bank-edit-${name}`
    const problem = save.isError ? fieldProblem(save.error, name) : undefined
    return (
      <label className="flex flex-col gap-1.5 pt-3.5" htmlFor={id}>
        <span className="text-sm font-bold">{t(`bank.edit.${name}`)}</span>
        <Input id={id} value={form[name]} required data-testid={`bank-${name}`} autoComplete="off"
          aria-describedby={`${id}-hint`} aria-invalid={problem ? true : undefined}
          className="h-12 rounded-md px-3.5 text-base" {...props}
          onChange={(event) => setForm({ ...form, [name]: event.target.value })} />
        <span id={`${id}-hint`} className="text-muted-foreground text-[13px]">{t(`bank.edit.${name}Hint`)}</span>
        {problem && <span className="text-destructive text-[13px]" data-testid={`bank-${name}-problem`}>{problem}</span>}
      </label>
    )
  }
  const submit = (event: FormEvent) => {
    event.preventDefault()
    save.mutate(form)
  }
  const general = save.isError ? generalProblem(save.error, FIELDS) : undefined
  return (
    <form className="flex flex-1 flex-col" onSubmit={submit} aria-labelledby="bank-edit-title" data-testid="bank-edit">
      <TitleLead icon={Landmark} id="bank-edit-title" title={account ? t('bank.edit.title') : t('bank.edit.titleNew')} />
      <p className="text-muted-foreground pt-3 text-[13px] leading-relaxed" data-testid="bank-edit-intro">{t('bank.edit.intro')}</p>
      {field('bankCode', { inputMode: 'numeric', maxLength: 8 })}
      {field('bankName', { maxLength: 60 })}
      {field('branchCode', { inputMode: 'numeric', maxLength: 6 })}
      {field('branchName', { maxLength: 60 })}
      <div className="flex flex-col gap-1.5 pt-3.5">
        <span id="bank-edit-type" className="text-sm font-bold">{t('bank.edit.accountType')}</span>
        <SegmentedControl value={form.accountType} aria-labelledby="bank-edit-type" data-testid="bank-accountType"
          className={FULL_WIDTH_SEGMENTS}
          onChange={(value) => setForm({ ...form, accountType: value as AccountType })}
          options={TYPES.map((value) => ({ value, label: t(`bank.types.${value}`) }))} />
      </div>
      {field('bankAccountNumber', { inputMode: 'numeric', maxLength: 14 })}
      {field('accountHolder', { maxLength: 96 })}
      {inUse && (
        <Alert variant="destructive" className="mt-3" data-testid="bank-in-use">
          <AlertDescription>{t('bank.edit.inUse')}</AlertDescription>
        </Alert>
      )}
      {general && (
        <Alert variant="destructive" className="mt-3" data-testid="bank-account-problem">
          <AlertDescription>{general}</AlertDescription>
        </Alert>
      )}
      <div aria-hidden className="min-h-6 flex-1" />
      <div className="border-border bg-background sticky bottom-[calc(var(--bottom-bar-offset,0px)+env(safe-area-inset-bottom))] z-10 -mx-4 border-t px-4 pt-3 pb-6 md:bottom-0">
        <button type="submit" disabled={save.isPending} data-testid="bank-account-save"
          className="bg-foreground text-background flex h-[50px] w-full items-center justify-center rounded-full text-base font-bold disabled:opacity-50">
          {t('bank.edit.save')}
        </button>
      </div>
    </form>
  )
}
