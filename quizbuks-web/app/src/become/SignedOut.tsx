import { useQuery } from '@tanstack/react-query'
import { Link2Off } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Bone, Loading } from '../frame/Placeholder'
import { FitLine } from '../signin/FitLine'
import { BrandMark } from '../qb/Illustrations'
import { Redirect } from '../qb/router'
import { APP } from '../messages'
import { becomeSponsorHref, pushCodeOf, readPushCode, trialKeyOf } from './api'
import './messages'
import { brandName } from './messages'
import { BECOME_SPONSOR_PATH } from './paths'

/** `/r/<code>`: the short link of an operator's QR code (`/r` → `/taker/r`), or null for another path. */
export function pushLinkOf(path: string): string | null {
  const match = /^\/r\/([^/?#]{1,32})$/.exec(path)
  return match ? decodeURIComponent(match[1]!) : null
}

/**
 * Where `/r/<code>` leads: becoming a Sponsor with the code in the address (decision 3: never on the device), and the
 * trial's key when the link came from a prospecting trial (`?src=`).
 */
export function pushLinkTarget(code: string, search = ''): string {
  return becomeSponsorHref(code.trim().toUpperCase(), trialKeyOf(search))
}

const signInWith = (path: string, search: string) => `/login?next=${encodeURIComponent(path + search)}`

/**
 * `/become-sponsor` before signing in: a code that does not work says so at once (㉕+c, read anonymously); otherwise the
 * sign-in page with the card of ㉕+b, coming back here with the code in the address.
 */
export function BecomeSponsorSignedOut({ search }: { search: string }) {
  const { t } = useTranslation(APP)
  const { given, code } = pushCodeOf(search)
  const src = trialKeyOf(search)
  const push = useQuery({ queryKey: ['qb', 'push-code', code], queryFn: () => readPushCode(code!), enabled: !!code,
    retry: false })
  if (!given) return <Redirect to={signInWith(becomeSponsorHref(null, src), '')} />
  if (code && push.isPending) {
    return <Loading className="mx-auto w-full max-w-[600px] gap-3 px-4 pt-6"><Bone.Bar title width={60} /><Bone.Bar width={80} /></Loading>
  }
  // A code that cannot be read is let through: the page after signing in asks again.
  if (code && (push.isError || push.data?.active)) return <Redirect to={signInWith(becomeSponsorHref(code, src), '')} />
  return (
    <section className="mx-auto flex min-h-dvh w-full max-w-[600px] flex-col px-4 py-4" data-testid="become-sponsor-stopped">
      <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 text-center">
        <span aria-hidden className="bg-muted text-muted-foreground mb-2 flex size-16 items-center justify-center rounded-full">
          <Link2Off className="size-7" />
        </span>
        <h1 className="text-[22px] font-extrabold" data-testid="become-sponsor-stopped-title">{t('become.sponsor.stoppedTitle')}</h1>
        <p className="text-muted-foreground text-[15px] leading-[1.6]">{t('become.sponsor.stopped')}</p>
      </div>
      <a href={import.meta.env.BASE_URL} data-testid="become-sponsor-home"
        className="border-qb-outline bg-background text-foreground flex h-[46px] w-full items-center justify-center rounded-full border text-[15px] font-bold no-underline">
        {t('become.sponsor.home')}
      </a>
    </section>
  )
}

/**
 * ㉕+b: over the sign-in form when signing in leads to becoming a Sponsor: "登录后就能挑战", the card (the title, the
 * brand's official and who recommended), and that it comes back here with no scholar first (decision 6).
 */
export function BecomeSponsorAbove({ next }: { next: string }) {
  const { t, i18n } = useTranslation(APP)
  const [path, query = ''] = next.split('?')
  const { code } = path === BECOME_SPONSOR_PATH ? pushCodeOf(`?${query}`) : { code: null }
  const push = useQuery({ queryKey: ['qb', 'push-code', code], queryFn: () => readPushCode(code!), enabled: !!code,
    retry: false })
  if (code && push.isPending) return <Loading className="gap-2"><Bone.Bar title width={60} /><Bone.Media className="h-16" /></Loading>
  const operator = push.data?.operatorName ?? null
  const brand = brandName(i18n.language)
  return (
    <div className="flex flex-col gap-2.5" data-testid="signin-become-sponsor">
      <FitLine max={26} min={18} className="pt-1 leading-tight font-extrabold">{t('become.sponsor.signInTitle')}</FitLine>
      <div className="border-border flex items-center gap-3 rounded-[14px] border p-2.5">
        <BrandMark className="size-11 shrink-0" />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="truncate text-[15px] font-bold" data-testid="signin-become-sponsor-title">{t('become.sponsor.titleRef')}</span>
          <span className="text-muted-foreground truncate text-[13px]" data-testid="signin-become-sponsor-meta">
            {operator ? t('become.sponsor.signInMetaRef', { brand, operator }) : t('become.sponsor.signInMeta', { brand })}
          </span>
        </span>
      </div>
      <p className="text-muted-foreground text-[13px]">{t('become.sponsor.signInBack')}</p>
    </div>
  )
}

/** Whether signing in leads to becoming a Sponsor. */
export const leadsToBecomeSponsor = (next: string | null) =>
  !!next && (next === BECOME_SPONSOR_PATH || next.startsWith(`${BECOME_SPONSOR_PATH}?`))
