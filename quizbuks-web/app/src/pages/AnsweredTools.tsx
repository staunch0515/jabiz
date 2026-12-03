import { Button } from '@jabiz/ui'
import { Search, Store } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { APP } from '../messages'
import { MY_SPONSOR_PATH, useMySponsor } from '../mysponsor/api'
import { Link } from '../qb/router'

/** The answered page's address with its search open (from a tab that has no search of its own, ⑨). */
export const HISTORY_SEARCH_PATH = '/history?search=1'

const ICON = 'size-9 rounded-full'

/**
 * The buttons at the right of the answered area's head (⑥ ⑨, Q121d): "search the answered" and the Sponsor account
 * (a store), as the boards draw them. The Sponsor account is for a taker who is a Sponsor only, as in the drawer
 * (`DRAWER_MORE`). On a tab without its own search the search button leads to the answered list with it open.
 */
export function AnsweredTools({ searchOpen, onSearch }: {
  searchOpen?: boolean
  /** Opens or closes the page's own search; absent, the button leads to the answered list's. */
  onSearch?: () => void
}) {
  const { t } = useTranslation(APP)
  const sponsor = !!useMySponsor().data
  return (
    <span className="flex" data-testid="history-tools">
      {onSearch ? (
        <Button type="button" variant="ghost" size="icon" className={ICON} aria-label={t('history.searchOpen')}
          title={t('history.searchOpen')} aria-expanded={!!searchOpen} data-testid="history-search-open" onClick={onSearch}>
          <Search aria-hidden className="size-5" />
        </Button>
      ) : (
        <Button asChild variant="ghost" size="icon" className={ICON}>
          <Link to={HISTORY_SEARCH_PATH} aria-label={t('history.searchOpen')}
            data-testid="history-search-open">
            <Search aria-hidden className="size-5" />
          </Link>
        </Button>
      )}
      {sponsor && (
        <Button asChild variant="ghost" size="icon" className={ICON}>
          <Link to={MY_SPONSOR_PATH} aria-label={t('frame.drawer.more.sponsor')}
            data-testid="history-sponsor">
            <Store aria-hidden className="size-5" />
          </Link>
        </Button>
      )}
    </span>
  )
}
