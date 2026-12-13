import { useTranslation } from 'react-i18next'
import { LEGAL } from '../qb/ids'
import { legalPath } from '../qb/legal'
import { QB } from '../qb/messages'
import { Link } from '../qb/router'

/** The way to signing in at the top right of a public page signed out (②c ㉑h, v265): a small outlined pill. */
export const SIGN_IN_PILL = 'h-[34px] shrink-0 rounded-full px-4 text-sm font-bold'

/**
 * The foot of a public page read signed out (boards ②c ⑮b2 ㉑h, v265): the help, the terms of use and the privacy
 * policy each a row across the column, as the texts' group of the settings (㉖+: 14 px grey, no ›), under a band of
 * 8 px; not a line of underlined text links. The rows open the public pages of this front end.
 */
export function FooterRows() {
  const { t } = useTranslation(QB)
  const rows = [
    { key: 'help', to: '/help', label: t('help.title') },
    ...LEGAL.appKinds.map((kind) => ({ key: kind, to: legalPath(kind), label: t(`legal.kinds.${kind}`) })),
  ]
  return (
    <nav aria-label={t('legal.links')} data-testid="footer-rows"
      className="border-muted -mx-4 mt-2 flex flex-col border-t-8 pt-1 pb-2">
      {rows.map((row, index) => (
        <Link key={row.key} to={row.to} data-testid={`footer-row-${row.key}`}
          className={'text-muted-foreground hover:text-foreground flex min-h-11 items-center px-4 text-sm no-underline'
            + (index > 0 ? ' border-border border-t' : '')}>
          {row.label}
        </Link>
      ))}
    </nav>
  )
}
