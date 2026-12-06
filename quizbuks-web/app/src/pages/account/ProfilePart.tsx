import { useQuery } from '@tanstack/react-query'
import { UserRound } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { AvatarPicker } from '../../avatar/AvatarPicker'
import { TitleLead } from '../../frame/PageLead'
import { Loading, RowPlaceholder } from '../../frame/Placeholder'
import { APP } from '../../messages'
import { readMyProfile } from '../../qb/api'
import { QB } from '../../qb/messages'
import { problemText } from '../../qb/problems'
import { AnsweredSponsors } from '../../questions/Entries'
import { PROFILE_QUERY, ProfileForm } from '../ProfileForm'
import './messages'

/**
 * The profile (board ㉗ and, further down, ㉗b; Q121f): the banner, the picture over it (saved on its own, not part of the
 * form, Q114a), the name and where the taker lives, then what they tell for matching (the old "About me", Q47) and the
 * answers they gave to Sponsors' own questions (Q119d), one "Save" at the bottom.
 */
export function ProfilePart() {
  const { t } = useTranslation(APP)
  const { t: tQb } = useTranslation(QB)
  const profile = useQuery({ queryKey: PROFILE_QUERY, queryFn: readMyProfile })
  return (
    <section className="flex flex-col" aria-labelledby="account-part-title" data-testid="account-profile-page">
      <TitleLead icon={UserRound} id="account-part-title" title={t('set.profile.title')} />
      <div className="bg-secondary -mx-4 mt-2 h-[110px]" data-testid="profile-cover" aria-hidden />
      <div className="-mt-10 flex items-end gap-3"><AvatarPicker cover /></div>
      <div data-testid="account-profile">
        {profile.isPending && <Loading><RowPlaceholder count={4} /></Loading>}
        {profile.isError && <p className="text-destructive pt-4 text-sm" role="alert">{problemText(profile.error) || tQb('failed')}</p>}
        {profile.isSuccess && (
          // The form keeps what was typed; each save sends the revision the server answered last.
          <ProfileForm profile={profile.data} mode="profile">
            <div className="pt-6"><AnsweredSponsors compact /></div>
          </ProfileForm>
        )}
      </div>
    </section>
  )
}
