import { Button } from '@jabiz/ui'
import { Search } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { APP } from '../messages'

const ICON = 'size-9 rounded-full'

/**
 * The button at the right of the answered list's head (board ⑦e, v289): "search the answered". The Sponsor account is
 * in the menu only, not in the bar. Other tabs of the area have no search button (⑨: the prizes have none of their own).
 */
export function AnsweredTools({ searchOpen, onSearch }: {
  searchOpen: boolean
  /** Opens or closes the page's own search. */
  onSearch: () => void
}) {
  const { t } = useTranslation(APP)
  return (
    <span className="flex" data-testid="history-tools">
      <Button type="button" variant="ghost" size="icon" className={ICON} aria-label={t('history.searchOpen')}
        title={t('history.searchOpen')} aria-expanded={searchOpen} data-testid="history-search-open" onClick={onSearch}>
        <Search aria-hidden className="size-5" />
      </Button>
    </span>
  )
}

/**
 * The place of the search button on the area's tabs that have no search (the prizes, ⑨), so the top bar's row stays
 * where it is when the tab changes (2026-12-20: it moved 6 px).
 */
export function AnsweredToolsSlot() {
  return <span aria-hidden className={`${ICON} shrink-0`} data-testid="history-tools-slot" />
}
