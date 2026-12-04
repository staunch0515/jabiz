import { Skeleton } from '@jabiz/ui'
import { useQuery } from '@tanstack/react-query'
import { ChevronRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { mapPath } from '../../maps/paths'
import { APP } from '../../messages'
import { pickText, type I18nText } from '../../qb/legal'
import type { LightingView } from '../../qb/play'
import { Link } from '../../qb/router'
import { readMap } from '../../qb/tree/api'
import { LitMiniMap } from './LitMiniMap'
import { litCount, litOpened } from './model'

/** An I18n text as the server gives it: its JSON as text, or the object. */
export function i18nOf(value: unknown): I18nText | null {
  if (value == null || value === '') return null
  if (typeof value === 'object') return value as I18nText
  try {
    const parsed = JSON.parse(String(value)) as unknown
    return parsed && typeof parsed === 'object' ? parsed as I18nText : null
  } catch {
    return null
  }
}

/**
 * What the pass lit (board ③, plan §2a, decision 1): the bound node only. While the server has still to light it
 * (PENDING) grey placeholders; after `slow` a sentence that it comes later. Once DONE: "Lit 1 skill point" with the
 * graph's "name lit/all", the small map with the nodes it opened, the note, and the node's achievement. Nothing when
 * nothing was lit (NONE). Q123a (boards ㊹c ㉕c): a node of the platform's own map that opens a gate says so between the
 * map and the achievement ("开放了：正式身份" with what it means).
 */
export function LitGains({ lighting, slow, gates = [] }: { lighting: LightingView; slow: boolean
  gates?: readonly { title: string; hint: string }[] }) {
  const { t, i18n } = useTranslation(APP)
  const treeId = lighting.treeId
  const graph = useQuery({ queryKey: ['qb', 'tree', 'map', treeId], queryFn: () => readMap(treeId!),
    enabled: lighting.state === 'DONE' && !!treeId, retry: false })
  if (lighting.state === 'NONE' || !treeId || !lighting.nodeId) return null
  if (lighting.state === 'PENDING') {
    return (
      <div className="border-qb-reward/30 flex flex-col gap-2 border-t pt-2.5" data-testid="result-lit" data-state="PENDING">
        {slow
          ? <p className="text-qb-reward-foreground text-[12.5px]" data-testid="result-lit-later">{t('result.litLater')}</p>
          : (
            <div role="status" aria-busy="true" aria-label={t('result.litLoading')} className="flex flex-col gap-2"
              data-testid="result-lit-loading">
              <Skeleton className="h-4 w-2/5 motion-reduce:animate-none" />
              <Skeleton className="h-24 w-full rounded-lg motion-reduce:animate-none" />
            </div>
          )}
      </div>
    )
  }
  const nodeId = lighting.nodeId
  const nodeName = pickText(i18nOf(lighting.nodeName), i18n.language).text
  const achievement = pickText(i18nOf(lighting.achievementName), i18n.language).text
  const map = graph.data ?? null
  const counts = map ? litCount(map, nodeId) : null
  const opened = map ? litOpened(map, nodeId).map((node) => ({ nodeId: node.nodeId,
    name: pickText(node.name, i18n.language).text })) : []
  const treeName = map ? pickText(map.name, i18n.language).text : ''
  return (
    <div className="border-qb-reward/30 flex flex-col gap-1.5 border-t pt-2.5 text-sm" data-testid="result-lit" data-state="DONE">
      <Link to={mapPath(treeId)} className="text-foreground flex flex-col gap-1.5 rounded-md no-underline"
        data-testid="result-lit-link">
        <span className="flex items-baseline justify-between gap-2">
          <b data-testid="result-lit-count">{t('result.lit', { count: 1 })}</b>
          {counts && (
            <span className="text-muted-foreground shrink-0" data-testid="result-lit-tree">
              {t('result.litMap', { tree: treeName, lit: counts.lit, total: counts.total })} ›
            </span>
          )}
        </span>
        {graph.isPending
          ? <Skeleton className="h-24 w-full rounded-lg motion-reduce:animate-none" />
          : <LitMiniMap lit={{ nodeId, name: nodeName }} opened={opened} />}
        {nodeName && (
          <span className="text-qb-reward-foreground text-[12.5px]" data-testid="result-lit-note">
            {t('result.litNote', { node: nodeName })}
          </span>
        )}
      </Link>
      {gates.map((gate, index) => (
        <span key={index} className="flex flex-col gap-0.5" data-testid="result-gate-opened">
          <b>{gate.title}</b>
          <span className="text-qb-reward-foreground text-[12.5px]">{gate.hint}</span>
        </span>
      ))}
      {achievement && (
        <Link to={mapPath(treeId)} className="text-foreground flex items-center justify-between gap-2 rounded-md no-underline"
          data-testid="result-achievement">
          <b>{t('result.achievement', { name: achievement })}</b>
          <ChevronRight aria-hidden className="text-muted-foreground size-4 shrink-0" />
        </Link>
      )}
    </div>
  )
}
