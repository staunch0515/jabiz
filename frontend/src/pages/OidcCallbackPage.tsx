import { useAuth, takeBinder, takeReturnPath } from '@jabiz/client'
import { OidcCallback } from '@jabiz/ui'
import { useLocation, useNavigate } from 'react-router'
import { BrandTitle } from '../extension/BrandTitle'
import { extension } from '../extension'
import { homePath } from '../extension/registry'
import { useRouterNavigation } from '../auth/routerNavigation'

/**
 * Where an identity provider sends the user back (docs/design/10-security.md section 12): @jabiz/ui's OidcCallback
 * (decision D43) on the admin's router, inside the entry pages' template (phase 17zk); a second step continues on the sign-in page, and a link of a provider account
 * goes back to the page it started from (the security page), which says what was linked.
 */
export default function OidcCallbackPage() {
  const { signInWithProvider } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  // The mailed link's way back lies under the admin's base path, as the sign-in page's (phase 17zz64).
  const { hrefOf } = useRouterNavigation()
  return (
    <OidcCallback
      brand={<BrandTitle brand={extension.brand} />}
      appearance={false}
      search={location.search}
      fallbackPath={homePath(extension)}
      auth={{ signInWithProvider }}
      takeBinder={takeBinder}
      takeReturnPath={takeReturnPath}
      hrefOf={hrefOf}
      onSignedIn={(path) => void navigate(path, { replace: true })}
      onLinked={(path, linked) => void navigate(path, { replace: true, state: { linked } })}
      onSecondStep={(step, path) => void navigate('/login', { replace: true, state: { from: path, step } })}
      onBack={() => void navigate('/login', { replace: true })}
    />
  )
}
