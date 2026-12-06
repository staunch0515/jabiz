import { useAuth, type IdentityLinked } from '@jabiz/client'
import { ChangePasswordForm, LinkedIdentities, MfaSettings, Passkeys, SessionList, useOidcProviders } from '@jabiz/ui'
import { ShieldCheck } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { TitleLead } from '../../frame/PageLead'
import { APP } from '../../messages'
import { navigate, navigation } from '../../qb/router'
import { securityPath, type SecurityRow } from '../accountPaths'
import './messages'
import { AllSignIns, PASSWORD_RESET } from './SecurityPart'

let justLinked: IdentityLinked | null = null

/** Remembers what the identity provider's return linked, for the linked accounts' page to say once. */
export function rememberLinked(linked: IdentityLinked) {
  justLinked = linked
}

function takeLinked(): IdentityLinked | null {
  const linked = justLinked
  justLinked = null
  return linked
}

const TITLES: Record<SecurityRow, string> = {
  email: 'set.security.email', password: 'set.security.password', mfa: 'set.security.mfa',
  passkeys: 'set.security.passkeys', identities: 'set.security.identities', sessions: 'set.security.sessions',
  'sign-ins': 'set.security.all',
}

/** The platform's block of one row of "Sign-in and security" (board ㉙ leads to each), on a page of its own. */
export function SecurityRowPage({ row }: { row: SecurityRow }) {
  const { t } = useTranslation(APP)
  return (
    <section className="flex flex-col gap-4" aria-labelledby="account-part-title" data-testid={`security-${row}-page`}>
      <TitleLead icon={ShieldCheck} id="account-part-title" title={t(TITLES[row])} />
      <RowContent row={row} />
    </section>
  )
}

function RowContent({ row }: { row: SecurityRow }) {
  const { t } = useTranslation(APP)
  const { email } = useAuth()
  const providers = useOidcProviders()
  const [linked] = useState(takeLinked)
  switch (row) {
    case 'email':
      return (
        <div className="flex flex-col gap-1" data-testid="account-email">
          <p className="text-base">{email}</p>
          <p className="text-muted-foreground text-sm">{t('set.security.emailHint')}</p>
        </div>
      )
    // Reached by its address only when there is no password yet (㉙b's row leads to ㉞e): the platform's line for it.
    case 'password': return <ChangePasswordForm layout="row" setPasswordPath={PASSWORD_RESET} {...navigation} />
    case 'mfa': return <MfaSettings />
    case 'passkeys': return <Passkeys offered />
    case 'identities':
      return <LinkedIdentities returnTo={securityPath('identities')} linked={linked} providers={providers} />
    case 'sessions': return <SessionList onSignedOut={() => navigate('/login', { replace: true })} />
    case 'sign-ins': return <AllSignIns />
  }
}
