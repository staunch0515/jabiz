import { useTranslation } from 'react-i18next'
import { APP } from '../messages'
import { LEGAL } from '../qb/ids'
import { legalPath } from '../qb/legal'
import { QB } from '../qb/messages'
import { Link } from '../qb/router'

/** The business site's language for an interface language: Chinese, Japanese, else English. */
export function bizLanguage(language: string): 'zh' | 'ja' | 'en' {
  const short = language.slice(0, 2)
  return short === 'zh' || short === 'ja' ? short : 'en'
}

/**
 * The entry pages' footer (board ㉞2, v298): one row of four cells — about the app (the business site /biz/ in the
 * interface language, in this tab: another site of ours, a page load), the help, the terms of use and the privacy
 * policy. The template lays them out (`phoneFooter="row"`); a label breaks only where its text has a line break (the
 * Japanese about and privacy cells, two lines each).
 */
export function EntryFooterLinks() {
  const { t, i18n } = useTranslation(APP)
  const { t: tq } = useTranslation(QB)
  const linkClass = 'hover:text-foreground underline-offset-4 hover:underline'
  const [terms, privacy] = LEGAL.appKinds
  return (
    <>
      <a href={`/biz/${bizLanguage(i18n.language)}/`} className={linkClass} data-testid="entry-link-about">
        {t('entry.footerAbout')}
      </a>
      <Link to="/help" className={linkClass} data-testid="entry-link-help">{tq('help.title')}</Link>
      <Link to={legalPath(terms)} className={linkClass} data-testid={`entry-link-${terms}`}>
        {tq(`legal.kinds.${terms}`)}
      </Link>
      <Link to={legalPath(privacy)} className={linkClass} data-testid={`entry-link-${privacy}`}>
        {t('entry.footerPrivacy')}
      </Link>
    </>
  )
}
