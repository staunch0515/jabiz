import { cn, Input, Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@jabiz/ui'
import { useQuery } from '@tanstack/react-query'
import { Check } from 'lucide-react'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CITIES } from '../../qb/cities'
import { postalCountry, postalKey, postalText } from '../../qb/postal'
import { SPONSOR } from '../../messages'
import { CREDITS, distanceIn, hasAreas, milesBetween, nearestTo, readAreas } from './areas'
import { StreetMap } from './StreetMap'

/** The code typed and the seven nearest to it (the board's eight tiles). */
const LISTED = 8

/** The country the codes are in when neither the codes chosen nor the publication's regions say it. */
const BY_LANGUAGE: Record<string, string> = { ja: 'JP', zh: 'CN' }

/**
 * The values of the condition 「邮编」 (board 「发起方 1」, confirmed 2027-01-02): the shop's own code, then the codes
 * around it from near to far to tick, and beside them a map that only shows the chosen ones' areas. Codes chosen around
 * another place stay, listed after. In a country without areas each code is typed and ticked.
 */
export function PostalPicker({ label, chosen, regions, disabled, onPick }: { label: string; chosen: readonly string[]
  /** The publication's regions: one country alone is the codes' country. */
  regions: readonly string[]; disabled: boolean; onPick: (keys: string[]) => void }) {
  const { t, i18n } = useTranslation(SPONSOR)
  const id = useId()
  const lang = i18n.language
  const countries = Object.keys(CITIES)
  const only = regions.length === 1 && countries.includes(regions[0]) ? regions[0] : null
  const [picked, setPicked] = useState(() => (chosen[0] ? postalCountry(chosen[0])
    : regions.find((region) => countries.includes(region)) ?? BY_LANGUAGE[lang] ?? 'US'))
  const country = only ?? picked
  const [typed, setTyped] = useState(() => (chosen[0] && postalCountry(chosen[0]) === country ? postalText(chosen[0]) : ''))
  const key = postalKey(country, typed)
  const mapped = hasAreas(country)
  const areas = useQuery({ queryKey: ['postal-areas', key, mapped ? chosen : []], staleTime: Infinity,
    queryFn: () => readAreas([key!, ...chosen]), enabled: mapped && key !== null, placeholderData: (before) => before })
  const all = areas.data
  const centre = all?.find((area) => area.key === key)
  const near = centre ? nearestTo(centre, all!, LISTED) : []
  const listed = near.length > 0 ? near.map(({ area }) => area.key) : key ? [key] : []
  const others = chosen.filter((each) => !listed.includes(each))
  const distance = (each: string) => {
    const area = centre && all?.find((a) => a.key === each)
    return area ? distanceIn(country, milesBetween(centre, area)) : null
  }
  const names = new Intl.DisplayNames([lang], { type: 'region' })
  const tile = (each: string) => {
    const on = chosen.includes(each)
    const away = distance(each)
    return (
      <button key={each} type="button" aria-pressed={on} disabled={disabled} data-testid={`audience-postal-${each}`}
        onClick={() => onPick(on ? chosen.filter((k) => k !== each) : [...chosen, each])}
        className={cn('focus-visible:ring-ring flex min-h-14 items-center gap-2 rounded-lg border-2 px-3 py-1.5 text-left outline-none focus-visible:ring-2 disabled:opacity-50',
          on ? 'border-primary bg-primary/10' : 'border-border bg-background')}>
        <span aria-hidden className={cn('flex size-4.5 flex-none items-center justify-center rounded border',
          on ? 'bg-primary border-primary text-primary-foreground' : 'border-input')}>
          {on && <Check className="size-3.5" strokeWidth={3} />}
        </span>
        <span className="flex min-w-0 flex-col">
          <b className="text-[15px] tabular-nums">{postalText(each)}</b>
          {(each === key || away !== null) && (
            <span className="text-muted-foreground text-xs">
              {each === key ? t('publishing.audience.postal.here')
                : t(`publishing.audience.postal.${away!.unit}`,
                  { n: away!.far.toLocaleString(lang, { maximumFractionDigits: away!.far < 10 ? 1 : 0 }) })}
            </span>
          )}
        </span>
      </button>
    )
  }
  const showMap = mapped && centre !== undefined
  const credit = CREDITS[country]
  const unknown = mapped && key !== null && !areas.isPending && !areas.isPlaceholderData && !centre
  return (
    <div role="group" aria-label={label} className={cn('flex max-w-full flex-col gap-3.5',
      mapped ? 'w-[min(50rem,calc(100vw-4rem))]' : 'w-[min(28rem,calc(100vw-4rem))]')}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {!only && (
          <Select value={country} disabled={disabled} onValueChange={(next) => { setPicked(next); setTyped('') }}>
            <SelectTrigger aria-label={t('publishing.audience.postal.country')} className="h-10 w-auto"
              data-testid="audience-postal-country"><SelectValue /></SelectTrigger>
            <SelectContent>
              {countries.map((code) => <SelectItem key={code} value={code}>{names.of(code) ?? code}</SelectItem>)}
            </SelectContent>
          </Select>
        )}
        <Label htmlFor={`${id}-code`} className="text-[15px] font-bold">{t('publishing.audience.postal.own')}</Label>
        <Input id={`${id}-code`} value={typed} maxLength={20} autoComplete="off" disabled={disabled}
          className="h-10 w-36" aria-describedby={`${id}-hint`} data-testid="audience-postal-own"
          onChange={(event) => setTyped(event.target.value)} />
        <span id={`${id}-hint`} className="text-muted-foreground text-[13px]">
          {t(mapped ? 'publishing.audience.postal.hint' : 'publishing.audience.postal.noMap')}</span>
      </div>
      {(listed.length > 0 || others.length > 0) && (
        <div className={cn('grid items-start gap-3.5', showMap && 'sm:grid-cols-[19.5rem_minmax(0,1fr)]')}>
          <div className="grid grid-cols-2 gap-2" data-testid="audience-postal-codes">
            {[...listed, ...others].map(tile)}
          </div>
          {showMap && (
            <div className="flex flex-col gap-1.5">
              <StreetMap areas={all!} listed={listed} chosen={chosen} />
              {credit && <p className="text-muted-foreground text-xs" data-testid="audience-postal-credit">
                {t('publishing.audience.postal.credit')}<a href={credit.href} target="_blank" rel="noreferrer"
                  className="underline">{credit.name}</a> ({credit.by})</p>}
            </div>
          )}
        </div>
      )}
      {unknown && <p className="text-muted-foreground text-[13px]" data-testid="audience-postal-unknown">
        {t('publishing.audience.postal.unknown')}</p>}
      {areas.isError && <p role="alert" className="text-destructive text-[13px]">{t('publishing.audience.valuesFailed')}</p>}
      {showMap && <p className="text-muted-foreground text-[13px] leading-relaxed">{t('publishing.audience.postal.farther')}</p>}
    </div>
  )
}
