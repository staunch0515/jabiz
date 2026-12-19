import { Button } from '@jabiz/ui'
import { Search } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { APP } from '../messages'
import { Link } from '../qb/router'

/** The answered page's address with its search open (from a tab that has no search of its own, ⑨). */
export const HISTORY_SEARCH_PATH = '/history?search=1'

const ICON = 'size-9 rounded-full'

/**
 * The button at the right of the answered area's head (board ⑦e, v289): "search the answered". The Sponsor account is
 * in the menu only, not in the bar (an icon whose meaning is not plain, a store, is not used). On a tab without its own
 * search the button leads to the answered list with its search open.
 */
export function AnsweredTools({ searchOpen, onSearch }: {
  searchOpen?: boolean
  /** Opens or closes the page's own search; absent, the button leads to the answered list's. */
  onSearch?: () => void
}) {
  const { t } = useTranslation(APP)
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
    </span>
  )
}
