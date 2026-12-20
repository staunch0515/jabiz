import { cn } from '@jabiz/ui'
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { MY_PASSES_PATH } from '../frame/areas'
import { DUE_PASSES_QUERY, readDuePasses } from '../frame/prizes'
import '../frame/messages'
import { APP } from '../messages'
import { Link } from '../qb/router'
import { SCAN_PATH } from './path'

/**
 * The two tabs of scanning (Q121e boards ⑬ ㊵): "扫码 | 出示领奖码 N", N the passes that can be shown now (none: no
 * number). On the camera's black (⑬) a pill pair in the middle; on the list (㊵) two columns underlined, N a pill.
 */
export function ScanTabs({ current, variant }: { current: 'scan' | 'pass'; variant: 'pill' | 'underline' }) {
  const { t } = useTranslation(APP)
  const passes = useQuery({ queryKey: DUE_PASSES_QUERY, queryFn: readDuePasses, staleTime: 0 })
  const count = passes.data?.length ?? 0
  const tabs = [
    { key: 'scan' as const, to: SCAN_PATH, label: t('frame.tabs.scan'), count: 0 },
    { key: 'pass' as const, to: MY_PASSES_PATH, label: t('frame.tabs.pass'), count },
  ]
  if (variant === 'pill') {
    return (
      <nav aria-label={t('frame.areas.scan')} className="flex justify-center" data-testid="scan-tabs">
        <span className="flex rounded-full bg-white/15 p-1">
          {tabs.map((tab) => (
            <Link key={tab.key} to={tab.to} current={tab.key === current}
              data-testid={`scan-tab-${tab.key}`}
              className={cn('rounded-full px-4 py-2 text-[15px] font-bold no-underline',
                tab.key === current ? 'bg-white text-black' : 'text-white')}>
              {/* The number hangs at the label's right (2026-12-20: when it came the pill grew and the label moved). */}
              <span className="relative">
                {tab.label}
                {tab.count > 0 && <span className="absolute top-0 left-full ml-1" data-testid="scan-tab-count">{' '}{tab.count}</span>}
              </span>
            </Link>
          ))}
        </span>
      </nav>
    )
  }
  return (
    <nav aria-label={t('frame.areas.scan')} className="border-border -mx-4 -mt-4 grid grid-cols-2 border-b"
      data-testid="scan-tabs">
      {tabs.map((tab) => (
        <Link key={tab.key} to={tab.to} current={tab.key === current}
          data-testid={`scan-tab-${tab.key}`}
          className={cn('relative flex h-13 items-center justify-center text-[15px] no-underline',
            tab.key === current ? 'text-foreground font-bold' : 'text-muted-foreground font-medium')}>
          {/* The number as a pill (the requester 2026-12-04), as the platform's page tabs draw it; it hangs at the
              label's right, so the label stays in the middle whether it is there or not (2026-12-20). */}
          <span className="relative">
            {tab.label}
            {tab.count > 0 && (
              <span className="bg-primary text-primary-foreground absolute top-1/2 left-full ml-1.5 -translate-y-1/2 rounded-full px-1.5 text-xs leading-5 font-semibold"
                data-testid="scan-tab-count">{tab.count}</span>
            )}
          </span>
          {tab.key === current && <span aria-hidden className="bg-primary absolute bottom-0 h-1 w-21 rounded-full" />}
        </Link>
      ))}
    </nav>
  )
}
