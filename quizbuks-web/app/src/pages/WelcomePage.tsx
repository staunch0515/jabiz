import { Button } from '@jabiz/ui'
import { Hand, LogOut } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { TitleLead } from '../frame/PageLead'
import { useSignOut } from '../frame/signOut'
import { APP } from '../messages'
import type { Profile } from '../qb/api'
import { QB } from '../qb/messages'
import { navigate } from '../qb/router'
import { forgetShareNext, shareNext } from '../share/share'
import './account/messages'
import { ProfileForm } from './ProfileForm'

/**
 * Registration's second step (U-02; D-Q2-2; board ㉟b, v208): a signed-in taker without a complete profile comes here
 * first. "Welcome", what is left to do, then the name, where they live, and at the bottom the texts in effect accepted
 * in one line (Q7-3) and "Start". Saving it (`QB_PROFILE_SAVE`, which needs a verified address) completes registration
 * and sends the welcome mail; then home, or the publication a share link led from (Q15). The board shows the name
 * after a share link too (the requester's approval, 2026-12-03): the short step without it is gone.
 */
export function WelcomePage({ profile }: { profile: Profile | null }) {
  const { t } = useTranslation(APP)
  const { t: tQb } = useTranslation(QB)
  const [next] = useState(shareNext)
  const signOut = useSignOut()
  return (
    <section className="flex flex-col" aria-labelledby="welcome-title" data-testid="welcome">
      <TitleLead icon={Hand} id="welcome-title" title={t('set.welcome.title')} actions={(
        // The welcome step has no "Me" (F-F4): signing out is here, at the end of its first row.
        <Button variant="ghost" size="sm" onClick={signOut} data-testid="sign-out">
          <LogOut aria-hidden />
          {tQb('signOut')}
        </Button>
      )} />
      <p className="text-muted-foreground text-[15px] leading-relaxed" data-testid="welcome-intro">{t('set.welcome.intro')}</p>
      <ProfileForm profile={profile} mode="welcome" onSaved={() => {
        forgetShareNext()
        navigate(next ?? '/', { replace: true })
      }} />
    </section>
  )
}
