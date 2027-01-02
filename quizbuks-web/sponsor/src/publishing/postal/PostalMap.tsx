import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '@jabiz/ui'
import { postalText } from '../../qb/postal'
import { SPONSOR } from '../../messages'
import { narrowing, type Area } from './areas'

/** The map is drawn this wide, in its own units; the labels' size and room are in them too. */
const WIDTH = 480
const HEIGHT = 320
const MARGIN = 14
const LABEL = { size: 13, digit: 9, height: 15 }

/**
 * The plain map beside the picker of 「邮编」, where the streets are not (yet) there (`StreetMap`): it only shows. The areas of the codes `listed` fill it, those `chosen` are lit;
 * the other areas around are drawn plain. A label that would cover another is left out, the chosen ones' drawn first.
 */
export function PostalMap({ areas, listed, chosen }: { areas: readonly Area[]; listed: readonly string[]
  chosen: readonly string[] }) {
  const { t } = useTranslation(SPONSOR)
  const view = useMemo(() => {
    const framed = areas.filter((area) => listed.includes(area.key))
    if (framed.length === 0) return null
    const left = Math.min(...framed.map((a) => a.box.left))
    const right = Math.max(...framed.map((a) => a.box.right))
    const top = Math.min(...framed.map((a) => a.box.top))
    const bottom = Math.max(...framed.map((a) => a.box.bottom))
    const narrow = narrowing((top + bottom) / 2)
    const scale = Math.min((WIDTH - 2 * MARGIN) / ((right - left) * narrow), (HEIGHT - 2 * MARGIN) / (bottom - top))
    const x0 = WIDTH / 2 - ((left + right) / 2) * narrow * scale
    const y0 = HEIGHT / 2 - ((top + bottom) / 2) * scale
    const at = (x: number, y: number) => [x0 + x * narrow * scale, y0 + y * scale] as const
    const shown = areas.filter((area) => {
      const [l, u] = at(area.box.left, area.box.top)
      const [r, d] = at(area.box.right, area.box.bottom)
      return r > 0 && l < WIDTH && d > 0 && u < HEIGHT
    })
    return { shown, at, transform: `translate(${x0} ${y0}) scale(${narrow * scale} ${scale})` }
  }, [areas, listed])
  if (!view) return null
  const labels: { key: string; x: number; y: number; width: number }[] = []
  for (const key of [...chosen, ...listed.filter((each) => !chosen.includes(each))]) {
    const area = view.shown.find((each) => each.key === key)
    if (!area) continue
    const [x, y] = view.at(area.x, area.y)
    const width = postalText(key).length * LABEL.digit
    if (x < width / 2 || x > WIDTH - width / 2 || y < LABEL.height || y > HEIGHT - LABEL.height / 2
      || labels.some((l) => Math.abs(l.x - x) < (l.width + width) / 2 && Math.abs(l.y - y) < LABEL.height)) continue
    labels.push({ key, x, y, width })
  }
  // The lit ones last, so that their outline is whole.
  const ordered = [...view.shown.filter((a) => !chosen.includes(a.key)), ...view.shown.filter((a) => chosen.includes(a.key))]
  return (
    <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label={t('publishing.audience.postal.map')}
      className="bg-muted block h-auto w-full rounded-lg">
      <g transform={view.transform}>
        {ordered.map((area) => {
          const lit = chosen.includes(area.key)
          return <path key={area.key} d={area.path} vectorEffect="non-scaling-stroke" strokeWidth={lit ? 1.75 : 1}
            fillRule="evenodd" data-postal={area.key} data-lit={lit}
            className={cn(lit ? 'fill-qb-leaf stroke-primary' : 'fill-background stroke-muted-foreground/50')} />
        })}
      </g>
      {labels.map((label) => (
        <text key={label.key} x={label.x} y={label.y + LABEL.size / 3} textAnchor="middle" fontSize={LABEL.size}
          className={cn('font-bold', chosen.includes(label.key) ? 'fill-qb-ink' : 'fill-foreground')}>
          {postalText(label.key)}</text>
      ))}
    </svg>
  )
}
