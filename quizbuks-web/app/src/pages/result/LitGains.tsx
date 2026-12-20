import { cn, Skeleton } from '@jabiz/ui'
import { useQuery } from '@tanstack/react-query'
import { ChevronRight, Key } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { mapPath } from '../../maps/paths'
import { APP } from '../../messages'
import { pickText } from '../../qb/legal'
import { i18nTextOf } from '../../qb/text'
import type { LightingView } from '../../qb/play'
import { Link } from '../../qb/router'
import { QBVIEW } from '../../qb/view/messages'
import { IssuerLine } from '../../qb/view/SponsorPicture'
import { readMap } from '../../qb/tree/api'
import { LitMiniMap } from './LitMiniMap'
import { litCount, litOpenedBy } from './model'

/**
 * What the pass lit (board ③, plan §2a, decision 1): the bound node only. While the server has still to light it
 * (PENDING) grey placeholders; after `slow` a sentence that it comes later. Once DONE: "Lit 1 skill point" with the
 * graph's "name lit/all", the small map with the nodes it opened, the note, and the node's achievement. Nothing when
 * nothing was lit (NONE). Q123a (boards ㊹c ㉕c): a node of the platform's own map that opens a gate says so between the
 * map and the achievement ("开放了：正式身份" with what it means). Q123e: the lighting that followed in every graph and
 * through achievements counts too ("点亮了 3 个技能点 · 往深处走了 3 层"); the small map numbers those of this graph.
 */
export function LitGains({ lighting, slow, gates = [], official }: { lighting: LightingView; slow: boolean
  gates?: readonly { title: string; hint: string }[]
  /**
   * T2 (㊹c ㉕c): the platform's own quiz: the title names the node ("点亮了「成为学者」"), the count is the brand's, no
   * sentence under the map, and the way on (`action`) closes the box.
   */
  official?: { brand: string; action?: ReactNode
    /** v277 ㊹c: the achievement's issuer under it, its small round picture and "…颁发" (the publication's columns). */
    issuer?: { name: string; avatar: string | null } | null } }) {
  const { t, i18n } = useTranslation(APP)
  const { t: tView } = useTranslation(QBVIEW)
  const treeId = lighting.treeId
  const graph = useQuery({ queryKey: ['qb', 'tree', 'map', treeId, 'chain', lighting.chainCount ?? 1], queryFn: () => readMap(treeId!),
    enabled: lighting.state === 'DONE' && !!treeId, retry: false })
  if (lighting.state === 'NONE' || !treeId || !lighting.nodeId) return null
  if (lighting.state === 'PENDING') {
    return (
      <div className="border-qb-reward/30 flex flex-col gap-2 border-t pt-2.5 first:border-t-0 first:pt-0" data-testid="result-lit" data-state="PENDING">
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
  const nodeName = pickText(i18nTextOf(lighting.nodeName), i18n.language, lighting.original).text
  const achievement = pickText(i18nTextOf(lighting.achievementName), i18n.language, lighting.original).text
  const map = graph.data ?? null
  const counts = map ? litCount(map, nodeId) : null
  const chain = chainInGraph(lighting, treeId, nodeId)
  const chainIds = chain.map((node) => node.nodeId)
  // v289 ③: each opened node hangs from the lit node it names (the last of the chain it names), else the last lit.
  const opened = map ? litOpenedBy(map, chainIds).map((node) => ({ nodeId: node.nodeId,
    name: pickText(node.name, i18n.language).text,
    from: [...chainIds].reverse().find((id) => node.refs.some((ref) => ref.node === id
      && (ref.tree == null || ref.tree === map.treeId))) ?? null })) : []
  const miniChain = chain.map((node) => ({ nodeId: node.nodeId,
    name: node.nodeId === nodeId ? nodeName : pickText(i18nTextOf(node.nodeName), i18n.language, lighting.original).text }))
  const count = Math.max(1, lighting.chainCount ?? 1)
  const depth = Math.max(1, lighting.chainDepth ?? 1)
  const after = count - 1
  const treeName = map ? pickText(map.name, i18n.language).text : ''
  return (
    <div className={cn('flex flex-col gap-1.5 text-sm', official ? 'pt-0.5' : 'border-qb-reward/30 border-t pt-2.5 first:border-t-0 first:pt-0')}
      data-testid="result-lit" data-state="DONE">
      <Link to={mapPath(treeId)} className="text-foreground flex flex-col gap-1.5 rounded-md no-underline"
        data-testid="result-lit-link">
        <span className="flex items-baseline justify-between gap-2">
          <b className={official ? 'text-base' : undefined} data-testid="result-lit-count">
            {official && count === 1 ? t('result.litNode', { node: nodeName })
              : depth > 1 ? t('result.litChain', { count, depth }) : t('result.lit', { count })}
          </b>
          {counts && (
            <span className="text-muted-foreground shrink-0" data-testid="result-lit-tree">
              {t('result.litMap', { tree: official ? official.brand : treeName, lit: counts.lit, total: counts.total })} ›
            </span>
          )}
        </span>
        {graph.isPending
          ? <Skeleton className="h-24 w-full rounded-lg motion-reduce:animate-none" />
          : <LitMiniMap lit={miniChain} opened={opened} />}
        {nodeName && !official && (
          <span className="text-qb-reward-foreground text-[12.5px]" data-testid="result-lit-note">
            {after > 0 ? t('result.litNoteChain', { node: nodeName, count: after }) : t('result.litNote', { node: nodeName })}
          </span>
        )}
      </Link>
      {gates.map((gate, index) => official ? (
        // T2 (㊹c): the board's row: a key, the title, the hint in grey, under a thin line (primary at 10%, as the board).
        <span key={index} className="border-primary/10 flex items-start gap-2.5 border-t pt-2.5" data-testid="result-gate-opened">
          <Key aria-hidden className="text-primary mt-0.5 size-5 shrink-0" />
          <span className="flex flex-col gap-0.5">
            <b>{gate.title}</b>
            <span className="text-muted-foreground text-[12.5px]">{gate.hint}</span>
          </span>
        </span>
      ) : (
        <span key={index} className="flex flex-col gap-0.5" data-testid="result-gate-opened">
          <b>{gate.title}</b>
          <span className="text-qb-reward-foreground text-[12.5px]">{gate.hint}</span>
        </span>
      ))}
      {achievement && (
        <Link to={mapPath(treeId)} className="text-foreground flex items-center justify-between gap-2 rounded-md no-underline"
          data-testid="result-achievement">
          <span className="flex min-w-0 flex-col gap-0.5">
            <b>{t('result.achievement', { name: achievement })}</b>
            {official?.issuer && (
              <span className="text-muted-foreground text-[12.5px]">
                <IssuerLine issuer={official.issuer.name} avatar={official.issuer.avatar} testId="result-achievement-issuer"
                  text={tView('start.outcome.issuer', { issuer: official.issuer.name })} />
              </span>
            )}
          </span>
          <ChevronRight aria-hidden className="text-muted-foreground size-4 shrink-0" />
        </Link>
      )}
      {official?.action}
    </div>
  )
}

/**
 * Q123e: the nodes of the bound graph lit by this pass, in the order they were lit (the level, then the name): the
 * bound node first, then those the server's chain names in this graph. Just the bound node when it names none.
 */
export function chainInGraph(lighting: LightingView, treeId: string, nodeId: string): { nodeId: string; nodeName: unknown }[] {
  const rest = (lighting.chain ?? [])
    .filter((node) => node.treeId === treeId && node.nodeId !== nodeId)
    .sort((a, b) => a.depth - b.depth || String(a.nodeName ?? '').localeCompare(String(b.nodeName ?? '')))
  return [{ nodeId, nodeName: lighting.nodeName }, ...rest.map((node) => ({ nodeId: node.nodeId, nodeName: node.nodeName }))]
}
