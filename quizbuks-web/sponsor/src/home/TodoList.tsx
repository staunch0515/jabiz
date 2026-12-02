import { cn } from '@jabiz/ui'
import { ChevronRight, CircleCheck } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { SPONSOR } from '../messages'
import { Link } from '../qb/router'
import { type TodoItem } from './todo'
import './messages'
import '../rows/messages'

/** The items that are money the Sponsor owes or a Taker waits for: their count drawn as a warning. */
const URGENT: ReadonlySet<string> = new Set(['claimsToConfirm', 'digitalToSend', 'invoicesOverdue',
  'feeInvoicesUncovered', 'fundsShort', 'rewardsWaiting'])

/**
 * The home's "to do" list (F-F3b; Q119a, S7: first on the page, one row each): how many, what it is, and the whole
 * row leading straight to the page that handles it; an item with nothing to do is not shown, and when the list is
 * known to be empty it says so.
 */
export function TodoList({ items, ready }: { items: readonly TodoItem[]; ready: boolean }) {
  const { t } = useTranslation(SPONSOR)
  if (items.length === 0 && !ready) return null
  return (
    <section aria-labelledby="todo-title" className="flex flex-col gap-2" data-testid="todo">
      <div className="flex items-baseline gap-3">
        <h2 id="todo-title" className="text-lg font-semibold">{t('home.todo.title')}</h2>
        {items.length > 0 && (
          <span className="text-muted-foreground text-sm">{t('rows.home.todoCount', { count: items.length })}</span>
        )}
      </div>
      {items.length === 0 ? (
        <p className="bg-card text-muted-foreground flex items-center gap-2 rounded-2xl border px-5 py-4 text-sm"
          data-testid="todo-empty">
          <CircleCheck aria-hidden className="text-success size-5 shrink-0" />
          {t('home.todo.empty')}
        </p>
      ) : (
        <ul className="bg-card divide-border flex flex-col divide-y overflow-hidden rounded-2xl border"
          aria-label={t('home.todo.label')}>
          {items.map((item) => (
            <li key={item.key}>
              <Link to={item.path} data-testid={`todo-${item.key}`} data-count={item.count}
                className="hover:bg-accent/40 focus-visible:ring-ring flex items-center gap-4 px-5 py-4 outline-none focus-visible:ring-2 focus-visible:ring-inset">
                <span data-testid="todo-count" className={cn(
                  'flex h-8 min-w-11 shrink-0 items-center justify-center rounded-full px-2.5 text-sm font-semibold tabular-nums',
                  URGENT.has(item.key) ? 'bg-warning/15 text-warning' : 'bg-primary/10 text-primary')}>
                  {item.count}
                </span>
                <span className="min-w-0 flex-1 font-medium">{t(`home.todo.items.${item.key}`)}</span>
                <ChevronRight aria-hidden className="text-muted-foreground size-5 shrink-0" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
