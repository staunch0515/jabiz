import { Button } from '@jabiz/ui'
import { QrCode } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { passShowPath } from '../frame/areas'
import { APP } from '../messages'
import { Link } from '../qb/router'
import './messages'

export { passShowPath }
export { spaced } from './PassShowPage'

/**
 * The way to a prize's pass (Q89c): Q121e made the pass a page of its own (board ㊶, `/scan/pass/<prize>`) in place of
 * the dialog, so this is now a link to it. A collected prize has no pass to show.
 */
export function PassButton({ redemptionId, collected, label, className, icon = true }: {
  redemptionId: string
  collected: boolean
  /** In place of "Show my pass". */
  label?: string
  className?: string
  /** The QR mark before the words (board ⑨'s button has none). */
  icon?: boolean
}) {
  const { t } = useTranslation(APP)
  if (collected) return null
  return (
    <Button asChild size="sm" className={className ?? 'self-start'}>
      <Link to={passShowPath(redemptionId)} data-testid="pass-show">{icon && <QrCode aria-hidden />}{label ?? t('pass.show')}</Link>
    </Button>
  )
}
