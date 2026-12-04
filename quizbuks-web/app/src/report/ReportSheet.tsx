import { Button, cn, Sheet, SheetContent, SheetDescription, SheetTitle, notify } from '@jabiz/ui'
import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { APP } from '../messages'
import { problemText } from '../qb/problems'
import { reportSponsor } from './api'
import { REPORT_REASONS, type ReportReason } from './ids'

/** Board ㉓'s sheet: white, its top corners rounded, a drag handle. Shared with the start page's menu. */
export const SHEET_CLASS = 'bg-background inset-x-0 bottom-0 mx-auto max-w-[600px] gap-0 rounded-t-[20px] border-0 px-4 pt-2 pb-[max(env(safe-area-inset-bottom),1rem)]'

/** The drag handle at the top of a ㉓ sheet. */
export function SheetHandle() {
  return <span aria-hidden className="bg-muted-foreground/30 mx-auto mb-3 block h-1 w-10 rounded-full" />
}

/**
 * "举报{发起方}" (Q121b, board ㉓): the closest of five reasons, then 提交. The report is of the quiz's Sponsor
 * (subject `SPONSOR`, decision 6 of 2026-12-03), from the start page's menu and the video mode's. The server decides
 * whether it is taken (one open report of a Sponsor a taker, so many a day); its refusal is said in the sheet.
 */
export function ReportSheet({ publicationId, sponsor, open, onOpenChange }: { publicationId: string
  sponsor: string
  open: boolean
  onOpenChange: (open: boolean) => void }) {
  const { t } = useTranslation(APP)
  const [reason, setReason] = useState<ReportReason | ''>('')
  const send = useMutation({
    mutationFn: () => reportSponsor(publicationId, reason as ReportReason),
    onSuccess: () => {
      notify.success(t('report.sent'))
      onOpenChange(false)
      setReason('')
    },
  })
  const close = (next: boolean) => {
    onOpenChange(next)
    if (!next) send.reset()
  }
  return (
    <Sheet open={open} onOpenChange={close}>
      <SheetContent side="bottom" showCloseButton={false} className={SHEET_CLASS} data-testid="report-sheet">
        <SheetHandle />
        <SheetTitle className="text-[19px] font-extrabold">{t('report.title', { name: sponsor })}</SheetTitle>
        <SheetDescription className="text-muted-foreground mt-1 text-[14px]">{t('report.hint')}</SheetDescription>
        <div role="radiogroup" aria-label={t('report.reason')} className="mt-3 flex flex-col" data-testid="report-reasons">
          {REPORT_REASONS.map((code) => {
            const checked = reason === code
            return (
              <button key={code} type="button" role="radio" aria-checked={checked}
                className="border-border flex h-[52px] items-center justify-between gap-3 border-b text-left text-[16px] last:border-b-0"
                onClick={() => setReason(code)} data-testid={`report-reason-${code}`}>
                {t(`report.reasons.${code}`)}
                <span aria-hidden className={cn('flex size-[22px] shrink-0 items-center justify-center rounded-full border-2',
                  checked ? 'border-foreground' : 'border-muted-foreground/40')}>
                  {checked && <span className="bg-foreground size-2.5 rounded-full" />}
                </span>
              </button>
            )
          })}
        </div>
        {send.isError && (
          <p className="text-destructive mt-2 text-sm" role="alert" data-testid="report-error">{problemText(send.error)}</p>
        )}
        <div className="mt-4 flex gap-3">
          <Button type="button" variant="outline" className="h-12 w-[100px] rounded-full text-[16px] font-bold"
            onClick={() => close(false)} data-testid="report-back">{t('report.back')}</Button>
          <Button type="button" className="bg-foreground text-background hover:bg-foreground/90 h-12 flex-1 rounded-full text-[16px] font-bold"
            disabled={!reason || send.isPending} onClick={() => send.mutate()} data-testid="report-send">
            {t('report.submit')}</Button>
        </div>
      </SheetContent>
    </Sheet>
  )
}
