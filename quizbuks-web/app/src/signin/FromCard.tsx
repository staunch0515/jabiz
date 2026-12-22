import { i18n } from '@jabiz/client'
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { APP } from '../messages'
import { FileImage } from '../qb/FileImage'
import { CoverBlank } from '../qb/view/CoverBlank'
import { useMainlandChina } from '../qb/region'
import { itemPage } from '../routes'
import { readSharedPublication } from '../share/share'
import { FitLine } from './FitLine'
import { useWideEntry } from './wide'
import { BecomeSponsorAbove, leadsToBecomeSponsor } from '../become/SignedOut'

/**
 * Above the sign-in form (boards ㉞ and ㉞b, v144; Q122b): a person sent to sign in from a quiz (`next=/p/<id>`) sees
 * why and where they go back to: "Sign in to take part", the quiz as a small card (cover, title, Sponsor) and "You
 * come back to this quiz". Read with the share page's public template (the same request); anyone else, or a quiz that
 * cannot be read, sees the slogan (㉞). Nothing is drawn while the quiz is on its way.
 */
export function SignInAbove({ next }: { next: string | null }) {
  // Q124 (㉕+b): signing in on the way to becoming a Sponsor.
  if (leadsToBecomeSponsor(next)) return <BecomeSponsorAbove next={next!} />
  return <QuizAbove next={next} />
}

function QuizAbove({ next }: { next: string | null }) {
  const { t } = useTranslation(APP)
  const item = next ? itemPage(next.split('?')[0]) : null
  const publicationId = item?.page === 'p' ? item.id : null
  const region = useMainlandChina()
  // ㉞w (v286): 34 px on a wide screen.
  const wide = useWideEntry()
  const language = i18n.language.slice(0, 2)
  const shared = useQuery({
    queryKey: ['qb', 'share', publicationId, region.mainlandChina, language],
    queryFn: () => readSharedPublication(publicationId!, region.mainlandChina),
    enabled: !!publicationId && !region.pending,
    retry: false,
  })
  if (publicationId && (region.pending || shared.isPending)) return null
  const p = shared.data
  if (!publicationId || !p || p.regionBlocked) {
    // ㉞: one line of 30 px / 800. "Learn | Answer | Achieve" is wider than the entry column of a phone, so the line
    // is made only as much smaller as it needs (Chinese and Japanese stay at 30 px).
    return (
      <FitLine max={wide ? 34 : 30} min={18} className="pt-2 leading-tight font-extrabold" data-testid="signin-slogan">
        {t('entry.slogan')}
      </FitLine>
    )
  }
  return (
    <div className="flex flex-col gap-2.5" data-testid="signin-from">
      <p className="text-[15px] font-bold">{t('entry.fromLead')}</p>
      <div className="border-border flex items-center gap-3 rounded-[14px] border p-2.5">
        <span className="bg-muted relative block h-[45px] w-20 shrink-0 overflow-hidden rounded-lg" aria-hidden>
          {/* ⑦c rule 7: a quiz without a cover shows the still block, not the grey of something loading. */}
          {p.cover ? <FileImage fileId={p.cover} variant="w640" alt="" publicFile className="absolute inset-0 size-full" />
            : <CoverBlank className="absolute inset-0 size-full" />}
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="truncate text-[15px] font-bold" data-testid="signin-from-title">{p.name}</span>
          {p.sponsorCompany && (
            <span className="text-muted-foreground truncate text-[13px]" data-testid="signin-from-sponsor">
              {p.sponsorCompany}
            </span>
          )}
        </span>
      </div>
      <p className="text-muted-foreground text-[13px]">{t('entry.fromBack')}</p>
    </div>
  )
}
