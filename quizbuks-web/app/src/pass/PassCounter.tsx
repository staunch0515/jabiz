import { Button, cn, Input, Label, notify } from '@jabiz/ui'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CircleCheck, ScanLine } from 'lucide-react'
import { useId, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Bone, Loading } from '../frame/Placeholder'
import { FrameLink } from '../frame/FrameLink'
import { APP } from '../messages'
import { formatKudos } from '../qb/kudos'
import { QB_OUTLINE } from '../qb/outline'
import { problemText } from '../qb/problems'
import { playSound } from '../qb/sound'
import { SCAN_PATH } from '../scan/ScanPage'
import { checkPass, COUNTER_QUERY, digitsOf, HANDLED_QUERY, notStaff, redeemPass, STAFF_QUERY,
  type PassPrize, type PassRead } from '../staff/api'
import './messages'

/** "知识问答 · 45 分", or the quiz alone where the prize was won without a score (a referral's). */
function fromLine(t: (key: string, options?: Record<string, unknown>) => string, prize: PassPrize): string {
  const name = prize.publicationName ?? '—'
  return prize.score == null || prize.score === '' ? name
    : t('pass.counter.fromScore', { publication: name, score: String(prize.score) })
}

/**
 * What a taker's pass is for, read at the counter (Q89c; board ㊱b): the prize on a gold card, the taker (only the
 * first character of their name, Q121e), where it was won and its value, and the button that hands it over in the
 * staff member's name; "不是这个" goes back to reading another. Handed over, a green tick and "下一位学者". Asked
 * once per pass read; the server decides everything.
 */
export function PassPrizeCard({ read, onNotThis, onNext }: {
  read: PassRead
  /** Back to reading another pass, nothing handed over. */
  onNotThis: () => void
  /** On to the next Taker, after handing over (or after a pass that could not be read). */
  onNext: () => void
}) {
  const { t } = useTranslation(APP)
  const queryClient = useQueryClient()
  const [done, setDone] = useState(false)
  const prize = useQuery({ queryKey: ['qb', 'staff-pass', read], queryFn: () => checkPass(read), retry: false,
    staleTime: Infinity, gcTime: 0 })
  const handOver = useMutation({
    mutationFn: () => redeemPass(prize.data!.passId),
    onSuccess: async () => {
      setDone(true)
      notify.success(t('pass.counter.handedOver'))
      playSound('reward')
      await queryClient.invalidateQueries({ queryKey: COUNTER_QUERY })
      await queryClient.invalidateQueries({ queryKey: HANDLED_QUERY })
    },
    onError: async (error) => {
      if (notStaff(error)) await queryClient.invalidateQueries({ queryKey: STAFF_QUERY })
    },
  })
  if (prize.isPending) {
    return (
      <Loading className="gap-3">
        <Bone.Bar width={70} title />
        <Bone.Bar width={50} />
        <Bone.Bar width={60} />
      </Loading>
    )
  }
  if (prize.isError) {
    return (
      <div className="flex flex-col gap-3" data-testid="pass-prize-error">
        <p role="alert" className="text-destructive text-[15px]">{problemText(prize.error)}</p>
        <Button variant="outline" className="h-11 rounded-full" onClick={onNext} data-testid="pass-next">
          {t('pass.counter.another')}
        </Button>
      </div>
    )
  }
  const data = prize.data
  // Q123e: the name the Sponsor gave the prize; what they wrote of it for a publication from before the name.
  const description = data.prizeName ?? data.description ?? ''
  if (done) {
    return (
      <div className="flex flex-col items-center gap-2 pt-6 text-center" data-testid="pass-handed">
        <CircleCheck aria-hidden className="text-primary size-[72px]" strokeWidth={1.75} />
        <h2 className="text-[22px] leading-7 font-extrabold">{t('pass.counter.handedTitle')}</h2>
        <p className="text-muted-foreground text-[15px]">{t('pass.counter.handedText', { prize: description })}</p>
        <Button className="mt-3 h-12 w-full rounded-full text-[15px] font-bold" onClick={onNext} data-testid="pass-next">
          {t('pass.counter.another')}
        </Button>
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-3" data-testid="pass-prize">
      {/* ㊱b: the board's card of 16 px corners, its labels in the reward's ink. */}
      <div className="bg-qb-reward/15 border-qb-reward flex flex-col gap-3 rounded-[16px] border p-4">
        <p className="text-[22px] leading-7 font-extrabold whitespace-pre-line" data-testid="pass-prize-description">
          {description}
        </p>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-[15px]">
          <dt className="text-qb-reward-foreground">{t('pass.counter.taker')}</dt>
          <dd className="font-semibold" data-testid="pass-prize-taker">{data.takerName ?? '?'}</dd>
          <dt className="text-qb-reward-foreground">{t('pass.counter.from')}</dt>
          <dd data-testid="pass-prize-from">{fromLine(t, data)}</dd>
          <dt className="text-qb-reward-foreground">{t('pass.counter.value')}</dt>
          <dd data-testid="pass-prize-value">{formatKudos(data.amount)}</dd>
        </dl>
      </div>
      {handOver.isError && <p role="alert" className="text-destructive text-[15px]">{problemText(handOver.error)}</p>}
      {/* ㊱b: 交给学者 is the board's ink button; 不是这个 its outline pill, unfilled in the dark look too. */}
      <Button className="bg-foreground text-background hover:bg-foreground/90 h-13 rounded-full text-[17px] font-bold"
        onClick={() => handOver.mutate()}
        disabled={handOver.isPending} data-testid="pass-hand-over">
        {t('pass.counter.handOver')}
      </Button>
      <Button variant="outline" className={cn(QB_OUTLINE, 'h-11 rounded-full text-[15px] font-bold')} onClick={onNotThis}
        disabled={handOver.isPending} data-testid="pass-not-this">
        {t('pass.counter.notThis')}
      </Button>
    </div>
  )
}

/**
 * The counter's "查领奖码" (Q89c; board ㊱b): the Taker shows their pass; the staff member scans it (the app's scanner
 * opens its page, which comes back here with it read) or types the six digits read out. `initialRead` is a pass
 * already scanned; `onCleared` is told when the staff member leaves it (another pass, the next Taker).
 */
export function CustomerPass({ initialRead = null, onCleared }: {
  initialRead?: PassRead | null
  onCleared?: () => void
}) {
  const { t } = useTranslation(APP)
  const id = useId()
  const [text, setText] = useState('')
  const [read, setRead] = useState<PassRead | null>(initialRead)
  const digits = digitsOf(text)
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (digits) setRead({ typedDigits: digits })
  }
  const clear = () => {
    setRead(null)
    setText('')
    onCleared?.()
  }
  if (read) {
    return (
      <div data-testid="staff-customer-pass">
        <PassPrizeCard read={read} onNotThis={clear} onNext={clear} />
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-5" data-testid="staff-customer-pass">
      <FrameLink to={SCAN_PATH} data-testid="staff-scan-taker"
        className={cn('border-input text-foreground flex h-30 flex-col items-center justify-center gap-2 rounded-2xl',
          'border-2 border-dashed text-base font-bold no-underline',
          'focus-visible:ring-ring outline-none focus-visible:ring-2')}>
        <ScanLine aria-hidden className="size-8" />
        {t('pass.counter.scan')}
      </FrameLink>
      <div className="text-muted-foreground flex items-center gap-3 text-[13px]" data-testid="staff-pass-or">
        <span aria-hidden className="bg-border h-px flex-1" />
        <span>{t('pass.counter.orDigits')}</span>
        <span aria-hidden className="bg-border h-px flex-1" />
      </div>
      <form noValidate className="flex items-center gap-2" onSubmit={submit}>
        <Label htmlFor={`${id}-digits`} className="sr-only">{t('pass.counter.digits')}</Label>
        <Input id={`${id}-digits`} value={text} inputMode="numeric" autoComplete="off" maxLength={12}
          className="h-13 flex-1 text-center font-mono text-2xl font-bold tracking-widest md:text-2xl"
          data-testid="staff-pass-digits" onChange={(event) => setText(event.target.value)} />
        <Button type="submit" className="h-13 rounded-full px-6 text-base font-bold" disabled={!digits}
          data-testid="staff-pass-read">
          {t('pass.counter.read')}
        </Button>
      </form>
    </div>
  )
}
