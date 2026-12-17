import { Button, cn, Input } from '@jabiz/ui'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { SPONSOR } from '../messages'
import type { MapKind } from '../qb/tree/api'
import { InfoTip, WithTip } from '../infotip/InfoTip'

export const MAP_KINDS: readonly MapKind[] = ['KNOWLEDGE', 'TIERS']

/**
 * Board S13c 「再建一张图」: which kind the new map is (知识树: what the Taker learned, a node a piece of knowledge;
 * 层级树: their level with the Sponsor, lit from the bottom up), with a small drawing of each, and the map's name. The
 * kinds are a radio group of two cards (the arrow keys move and choose). 「建这张…」 is ready once a name is written.
 */
export function NewMapCard({ example, busy, problem, onCancel, onCreate }: {
  /** 「例：茶山（32 个点）」: one of the Sponsor's knowledge trees, when they have one. */
  example: { name: string; count: number } | null
  busy: boolean
  problem: string | null
  onCancel: () => void
  onCreate: (kind: MapKind, name: string) => void
}) {
  const { t } = useTranslation(SPONSOR)
  const [kind, setKind] = useState<MapKind>('KNOWLEDGE')
  const [name, setName] = useState('')
  const titleId = useId()
  const nameId = useId()
  const kindName = t(`skills.kinds.${kind}`)
  const move = (from: number, step: number) => {
    const next = MAP_KINDS[(from + step + MAP_KINDS.length) % MAP_KINDS.length]
    setKind(next)
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-testid="new-map-kind-${next}"]`)?.focus())
  }
  const ready = name.trim() !== '' && !busy
  return (
    <section role="dialog" aria-labelledby={titleId} data-testid="new-map-card"
      className="bg-card border-primary flex max-w-[840px] flex-col gap-4.5 rounded-2xl border-2 p-6 shadow-lg"
      onKeyDown={(event) => {
        if (event.key === 'Escape') onCancel()
      }}>
      <h2 id={titleId} className="text-[22px] font-extrabold">{t('skills.newMapCard.title')}</h2>
      <div role="radiogroup" aria-label={t('skills.newMapCard.kindGroup')} data-testid="new-map-kinds"
        className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {MAP_KINDS.map((value, i) => {
          const chosen = value === kind
          return (
            <button key={value} type="button" role="radio" aria-checked={chosen} tabIndex={chosen ? 0 : -1}
              data-testid={`new-map-kind-${value}`} onClick={() => setKind(value)}
              onKeyDown={(event) => {
                if (event.key === 'ArrowRight' || event.key === 'ArrowDown') { event.preventDefault(); move(i, 1) }
                if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') { event.preventDefault(); move(i, -1) }
              }}
              className={cn('focus-visible:ring-ring flex flex-col gap-2.5 rounded-[14px] p-4 text-start outline-none focus-visible:ring-2',
                chosen ? 'border-primary bg-primary/5 border-2' : 'border-border bg-card hover:bg-accent border')}>
              <span className="flex items-center gap-2.5">
                <span aria-hidden className={cn('size-5 shrink-0 rounded-full',
                  chosen ? 'border-primary border-[6px]' : 'border-qb-outline border-2')} />
                <span className="text-[17px] font-extrabold">{t(`skills.kinds.${value}`)}</span>
              </span>
              <span className="text-foreground/85 text-sm leading-relaxed">
                {t(value === 'TIERS' ? 'skills.newMapCard.tiers' : 'skills.newMapCard.knowledge')}
              </span>
              {value === 'TIERS' ? <TiersSample /> : <KnowledgeSample />}
              <span className="text-muted-foreground text-[13px]" data-testid={`new-map-kind-${value}-note`}>
                {value === 'TIERS' ? t('skills.newMapCard.tiersUse')
                  : example ? t('skills.newMapCard.knowledgeExample', example) : null}
              </span>
            </button>
          )
        })}
      </div>
      <div className="flex flex-col gap-1.5">
        <WithTip label={t('skills.newMapCard.name')} tip={t('skills.newMapCard.nameHint')} testId="new-map-name-tip">
          <label htmlFor={nameId} className="text-sm font-bold">{t('skills.newMapCard.name')}</label>
        </WithTip>
        <Input id={nameId} value={name} maxLength={120} data-testid="new-map-name"
          className="h-10 rounded-[10px]"
          onChange={(event) => setName(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && ready) onCreate(kind, name.trim())
          }} />
      </div>
      {problem && <p className="text-destructive text-sm" role="alert" data-testid="new-map-problem">{problem}</p>}
      <div className="flex flex-wrap items-center gap-2.5">
        {/* S0i: what 建 does, behind an ⓘ after the button; the place keeps the buttons on the right. */}
        <span aria-hidden className="flex-[1_1_300px]" />
        <Button type="button" variant="outline" className="h-9.5 rounded-full px-3.5 font-bold"
          data-testid="new-map-cancel" onClick={onCancel}>{t('skills.newMapCard.cancel')}</Button>
        <Button type="button" disabled={!ready} className="h-10 rounded-full px-5 font-bold"
          data-testid="new-map-create" onClick={() => onCreate(kind, name.trim())}>
          {t('skills.newMapCard.create', { kind: kindName })}
        </Button>
        <InfoTip label={t('skills.newMapCard.create', { kind: kindName })} testId="new-map-after">
          {t(kind === 'TIERS' ? 'skills.newMapCard.afterTiers' : 'skills.newMapCard.afterKnowledge')}
        </InfoTip>
      </div>
    </section>
  )
}

/** The knowledge tree's small drawing: three pieces of knowledge in a row, the last one not lit (dashed). */
function KnowledgeSample() {
  const { t } = useTranslation(SPONSOR)
  return (
    <span aria-hidden className="bg-muted/60 flex flex-wrap items-center gap-1.5 rounded-[10px] p-2.5">
      <span className="bg-primary/10 rounded-lg px-2 py-1 text-xs font-bold">{t('skills.newMapCard.knowledgeSample.s1')}</span>
      <span className="text-muted-foreground">—</span>
      <span className="bg-primary/10 rounded-lg px-2 py-1 text-xs font-bold">{t('skills.newMapCard.knowledgeSample.s2')}</span>
      <span className="text-muted-foreground">—</span>
      <span className="border-qb-outline rounded-lg border border-dashed px-2 py-1 text-xs">{t('skills.newMapCard.knowledgeSample.s3')}</span>
    </span>
  )
}

/** The level tree's small drawing: a ladder from level 1 at the bottom, the top one not lit (dashed). */
function TiersSample() {
  const { t } = useTranslation(SPONSOR)
  return (
    <span aria-hidden className="bg-muted/60 flex flex-col-reverse gap-1 rounded-[10px] p-2.5">
      <span className="bg-primary/10 rounded-lg px-2 py-1 text-xs font-bold">{t('skills.newMapCard.tiersSample.s1')}</span>
      <span className="bg-primary/10 rounded-lg px-2 py-1 text-xs font-bold">{t('skills.newMapCard.tiersSample.s2')}</span>
      <span className="border-qb-outline rounded-lg border border-dashed px-2 py-1 text-xs">{t('skills.newMapCard.tiersSample.s3')}</span>
    </span>
  )
}
