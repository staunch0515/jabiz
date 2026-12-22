import { Button } from '@jabiz/ui'
import { Search } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { APP } from '../messages'

const ICON = 'size-9 rounded-full'

/**
 * The button at the right of the area's head (boards ⑦e and ⑨, v289): "search the answered" on the answered list,
 * "search prizes" on the prizes, each opening the page's own search in place (the same spot on both tabs, so the top
 * bar's row stays where it is when the tab changes). The Sponsor account is in the menu only, not in the bar.
 */
export function AnsweredTools({ searchOpen, onSearch, label, testId = 'history-search-open' }: {
  searchOpen: boolean
  /** Opens or closes the page's own search. */
  onSearch: () => void
  /** The button's name for screen readers and its tooltip; the answered list's by default. */
  label?: string
  testId?: string
}) {
  const { t } = useTranslation(APP)
  const name = label ?? t('history.searchOpen')
  return (
    <span className="flex" data-testid="history-tools">
      <Button type="button" variant="ghost" size="icon" className={ICON} aria-label={name}
        title={name} aria-expanded={searchOpen} data-testid={testId} onClick={onSearch}>
        <Search aria-hidden className="size-5" />
      </Button>
    </span>
  )
}
