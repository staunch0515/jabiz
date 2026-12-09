import { Button, ConfirmDialog, notify } from '@jabiz/ui'
import { QB_OUTLINE } from '../qb/outline'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Bone, Loading } from '../frame/Placeholder'
import { APP } from '../messages'
import { problemText } from '../qb/problems'
import { Link } from '../qb/router'
import { SponsorPicture } from '../qb/view/SponsorPicture'
import {
  HANDLED_QUERY,
  leaveStaff,
  readHandledTotals,
  readStaffCode,
  readStaffOf,
  STAFF_CODE_QUERY,
  STAFF_PATH,
  STAFF_QUERY,
} from './api'
import './messages'
import { qrImageUrl } from './qr'

/**
 * A part of board ㉝: its heading (16 px, extra bold, smaller than the account pages' 20 px) and the line under it 6 px
 * below, then the part's content.
 */
function StaffSection({ title, text, children, testId }: { title: string; text?: ReactNode; children?: ReactNode;
  testId: string }) {
  return (
    <section className="flex flex-col gap-1.5" data-testid={testId}>
      <h2 className="text-base font-extrabold">{title}</h2>
      {text}
      {children}
    </section>
  )
}

/** ㉝'s ink button: the app's solid primary (black; a light pill in the dark appearance). */
const INK = 'bg-foreground text-background hover:bg-foreground/90'

/** "我在帮忙的店" (㉝): the shop the taker is on the staff of (one at most), the way to its counter, and leaving it. */
function MyShop() {
  const { t } = useTranslation(APP)
  const queryClient = useQueryClient()
  const place = useQuery({ queryKey: STAFF_QUERY, queryFn: readStaffOf })
  const totals = useQuery({ queryKey: [...HANDLED_QUERY, 'totals'], queryFn: readHandledTotals,
    enabled: !!place.data })
  const leave = useMutation({
    mutationFn: leaveStaff,
    onSuccess: async () => {
      notify.success(t('staff.shops.left'))
      await queryClient.invalidateQueries({ queryKey: STAFF_QUERY })
    },
    onError: (error) => notify.error(problemText(error)),
  })
  if (place.isPending) {
    return <Loading><Bone.Bar width={40} title /><Bone.Bar width={70} /></Loading>
  }
  // On no staff the section stays, saying so (board ㉝, its empty line as ⑦c draws it).
  if (!place.data) {
    return (
      <StaffSection title={t('staff.shops.title')} testId="account-staff"
        text={<p className="text-muted-foreground text-[13px]" data-testid="staff-shop-none">{t('staff.shops.none')}</p>} />
    )
  }
  const sponsor = place.data.sponsorCompany ?? t('staff.theSponsor')
  return (
    <StaffSection title={t('staff.shops.title')} testId="account-staff"
      text={<p className="text-muted-foreground text-[13px]">{t('staff.shops.text')}</p>}>
      <div className="mt-3 flex items-center gap-3" data-testid="staff-shop">
        <SponsorPicture avatar={place.data.sponsorAvatar} name={sponsor} />
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-[15px] font-bold" data-testid="staff-shop-name">{sponsor}</span>
          {totals.data && (
            <span className="text-muted-foreground text-[13px]" data-testid="staff-shop-today">
              {t('staff.shops.today', { count: totals.data.todayCount })}
            </span>
          )}
        </div>
        <Button asChild className={`h-9 rounded-full px-4 font-bold ${INK}`}>
          <Link to={STAFF_PATH} data-testid="staff-desk-link">{t('staff.shops.openDesk')}</Link>
        </Button>
      </div>
      <ConfirmDialog title={t('staff.shops.leaveTitle', { sponsor })} description={t('staff.shops.leaveText')}
        confirmLabel={t('staff.shops.leaveConfirm')} cancelLabel={t('staff.shops.cancel')} destructive
        onConfirm={() => leave.mutateAsync().then(() => undefined)}
        trigger={<Button type="button" variant="outline" className={`${QB_OUTLINE} h-11 w-full rounded-full font-bold`}
          disabled={leave.isPending} data-testid="staff-leave">{t('staff.shops.leave')}</Button>} />
    </StaffSection>
  )
}

/**
 * "让店主加你为店员" (㉝): the taker's staff code, `ST-XXXX-XX` (Q121e §6: made the first time it is asked for), as a
 * QR code and as text with a copy button. A Sponsor names them to their staff by it.
 */
function MyStaffCode() {
  const { t } = useTranslation(APP)
  const code = useQuery({ queryKey: STAFF_CODE_QUERY, queryFn: readStaffCode, staleTime: Infinity })
  const image = useQuery({ queryKey: ['staff-code-qr', code.data], queryFn: () => qrImageUrl(code.data!),
    enabled: !!code.data, staleTime: Infinity })
  // The clipboard is denied in some browsers and insecure contexts: the code stays on screen to copy by hand.
  const copy = async () => {
    if (!code.data) return
    try {
      await navigator.clipboard.writeText(code.data)
      notify.success(t('staff.myCode.copied'))
    } catch {
      notify.error(t('staff.myCode.copyFailed'))
    }
  }
  return (
    <StaffSection title={t('staff.myCode.title')} testId="account-my-id"
      text={<p className="text-muted-foreground text-[13px]">{t('staff.myCode.text')}</p>}>
      {code.isError ? (
        <p role="alert" className="text-destructive text-sm">{problemText(code.error)}</p>
      ) : (
        <div className="mt-1.5 flex flex-col items-center gap-2.5">
          {image.data ? (
            // Its own light background: it stays scannable in the dark appearance.
            <img src={image.data} alt={t('staff.myCode.alt')} width={160} height={160} className="rounded-xl"
              data-testid="staff-code-qr" />
          ) : (
            <Loading><Bone.Media className="aspect-square w-40 rounded-xl" /></Loading>
          )}
          {code.data && (
            <div className="flex items-center gap-2.5">
              <code className="text-lg font-extrabold select-all" data-testid="my-id">
                {code.data}
              </code>
              <Button type="button" variant="outline" className={`${QB_OUTLINE} h-[30px] rounded-full px-3 text-[13px]`}
                data-testid="my-id-copy" onClick={() => void copy()}>
                {t('staff.myCode.copy')}
              </Button>
            </div>
          )}
        </div>
      )}
    </StaffSection>
  )
}

/**
 * The account page's staff sections (Q39; board ㉝ SetStaff): the shop the taker helps at (or that they help at none),
 * then a divider and their staff code, which a Sponsor names them to their staff by.
 */
export function StaffAccount() {
  const place = useQuery({ queryKey: STAFF_QUERY, queryFn: readStaffOf })
  return (
    <>
      <MyShop />
      {!place.isPending && <hr className="border-border mx-[-2px]" data-testid="staff-divider" />}
      <MyStaffCode />
    </>
  )
}
