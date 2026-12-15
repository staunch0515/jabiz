import { Button } from '@jabiz/ui'
import { useQuery } from '@tanstack/react-query'
import { ChevronRight, Play } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useClaimHead, useHideNav } from '../frame/Header'
import { Bone, Loading } from '../frame/Placeholder'
import { APP } from '../messages'
import { sponsorShown } from '../qb/sponsorShown'
import { SponsorPicture } from '../qb/view/SponsorPicture'
import { pickText, type I18nText } from '../qb/legal'
import { Link, Redirect } from '../qb/router'
import { videoLength } from '../qb/view/FeedCard'
import { FileImage } from '../qb/FileImage'
import { readMap } from '../qb/tree/api'
import { named } from '../qb/tree/layout'
import { NodeGlyph } from '../qb/tree/NodeGlyph'
import type { Graph } from '../qb/tree/states'
import { i18nTextOf } from '../qb/text'
import { needsScholar, usePlatformGates } from './api'
import { useScholarQuiz } from './scholar'
import './messages'
import { brandName } from './messages'
import { questionsAnswered, wholeMinutes } from './model'

/** Where a publication's page is. */
export const publicationHref = (publicationId: string) => `/p/${encodeURIComponent(publicationId)}`

/**
 * Becoming a scholar (Q123a, board ㊹): right after the welcome step while the scholar gate is on and the caller has not
 * lit its node. The quiz's Sponsor's row, the title, what it takes (the official quiz's video minutes and questions, from the
 * publication), the node with what lighting it does, the quiz as a row, a sentence on looking around first; at the foot
 * "开始挑战" (the quiz's page) and "先看看" (the home). Once a scholar, or while the gate is off, the home.
 */
export function ScholarIntro({ country }: { country: string | null }) {
  const { t, i18n } = useTranslation(APP)
  const language = i18n.language
  // T2 (㊹): the page stands alone, its own first row (the quiz's Sponsor, v277), no bar with ← (the frame's head stands back).
  useClaimHead()
  useHideNav()
  const gates = usePlatformGates()
  const gate = gates.data?.scholar
  const publicationId = gate?.publicationId ?? null
  const publication = useScholarQuiz(gate, country)
  const map = useQuery({ queryKey: ['qb', 'tree', 'map', gate?.treeId ?? null], queryFn: () => readMap(gate!.treeId!),
    enabled: !!gate?.treeId, retry: false })
  if (gates.isSuccess && !needsScholar(gate)) return <Redirect to="/" />
  const brand = brandName(language)
  const loading = gates.isPending || (!!publicationId && publication.isPending)
  const quiz = publication.data ?? null
  const nodeName = pickText(i18nTextOf(gate?.nodeName) as I18nText | null, language).text
  const minutes = wholeMinutes(quiz?.videoDurationSec)
  const count = quiz ? questionsAnswered(quiz) : 0
  return (
    <section className="flex flex-1 flex-col" aria-labelledby="scholar-intro-title" data-testid="scholar-intro">
      {/* The scholar quiz's Sponsor, the official one as any other (v277 ㊹): its round picture and company. */}
      {quiz && sponsorShown(quiz) ? (
        <div className="flex items-center gap-2.5 pt-1" data-testid="scholar-intro-publisher">
          <SponsorPicture avatar={quiz.sponsorAvatar} name={sponsorShown(quiz)!} />
          <span className="text-[18px] font-extrabold">{sponsorShown(quiz)}</span>
        </div>
      ) : loading && <Loading className="pt-1"><Bone.Bar width={45} /></Loading>}
      <h1 id="scholar-intro-title" className="pt-[18px] text-[26px] leading-[1.35] font-extrabold">{t('become.scholar.title')}</h1>
      {loading ? (
        <Loading className="gap-3 pt-3" data-testid="scholar-intro-loading">
          <Bone.Bar width={95} />
          <Bone.Bar width={70} />
          <Bone.Media className="mt-2 h-20" />
        </Loading>
      ) : !quiz ? (
        <p className="text-muted-foreground pt-2 text-[15px] leading-[1.7]" data-testid="scholar-intro-none">
          {t('become.scholar.none')}
        </p>
      ) : (
        <>
          <p className="text-foreground/85 pt-2 text-[15px] leading-[1.7]" data-testid="scholar-intro-text">
            {minutes != null
              ? t('become.scholar.intro', { minutes: t('become.minutes', { count: minutes }), count })
              : t('become.scholar.introNoVideo', { count })}
          </p>
          {nodeName && (
            <section aria-label={t('become.scholar.mapTitle')} className="border-border -mx-0.5 mt-4 rounded-[18px] border px-2 pt-3 pb-1.5">
              <ScholarMiniMap graph={map.data ?? null} nodeId={gate?.nodeId ?? null} nodeName={nodeName} brand={brand}
                language={language} />
            </section>
          )}
          <Link to={publicationHref(quiz.publicationId)} data-testid="scholar-intro-video"
            className="bg-muted/60 text-foreground -mx-0.5 mt-3.5 flex items-center gap-2.5 rounded-[12px] p-2 no-underline">
            <span className="bg-primary/80 relative h-11 w-[72px] shrink-0 overflow-hidden rounded-[8px]">
              {quiz.cover && <FileImage fileId={quiz.cover} variant="w640" alt="" className="size-full object-cover" />}
              {videoLength(quiz.videoDurationSec) && (
                <span className="absolute right-1 bottom-0.5 text-[10px] font-bold text-white">
                  {videoLength(quiz.videoDurationSec)}
                </span>
              )}
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <b className="truncate text-[15px]">{quiz.name}</b>
              {/* The quiz's Sponsor, as every quiz row names it (the official one by its company, v277's rule). */}
              <span className="text-muted-foreground text-[12.5px]">
                {t('become.scholar.quizMeta', { brand: sponsorShown(quiz) ?? brand, count })}</span>
            </span>
            <ChevronRight aria-hidden data-testid="row-more" className="text-muted-foreground size-[18px] shrink-0" />
          </Link>
        </>
      )}
      <p className="text-muted-foreground pt-3.5 text-[13px] leading-[1.6]" data-testid="scholar-intro-guest">
        {t('become.scholar.guest')}
      </p>
      <div className="border-border bg-background sticky bottom-0 mt-auto -mx-4 flex flex-col gap-2.5 border-t px-4 pt-3 pb-6">
        {quiz && (
          <Button asChild className="h-[50px] rounded-full text-[17px]">
            <Link to={publicationHref(quiz.publicationId)} data-testid="scholar-intro-start">
              <Play aria-hidden className="fill-current" />
              {t('become.scholar.start')}
            </Link>
          </Button>
        )}
        {/* The outline of the page's other buttons, the same in the dark (T2: not the platform's light-filled one). */}
        <Link to="/" data-testid="scholar-intro-later"
          className="border-qb-outline bg-background text-foreground flex h-[46px] items-center justify-center rounded-full border text-[15px] font-bold no-underline">
          {t('become.scholar.later')}
        </Link>
      </div>
    </section>
  )
}

/** The board's box: 358 × 124, the first node on the left, the nodes after it in two columns of two on the right. */
const MAP_W = 358
const MAP_H = 124
const FIRST = { x: 70, y: 70, r: 22 }
const NEXT = [{ x: 200, y: 22 }, { x: 200, y: 70 }, { x: 300, y: 22 }, { x: 300, y: 70 }]
const NEXT_R = 12

/**
 * ㊹'s small map (T2): the gate's node of the platform map, to be challenged (the gold ring when lighting it grants an
 * achievement), and the nodes right after it (those whose condition names it), at most four, locked for someone who
 * is not a scholar yet; under them the first node's name and why the others are shut. Decorative figures, said in
 * the label; colours are the theme's tokens.
 */
export function ScholarMiniMap({ graph, nodeId, nodeName, brand, language }: { graph: Graph | null
  nodeId: string | null; nodeName: string; brand: string; language: string }) {
  const { t } = useTranslation(APP)
  const first = graph?.nodes.find((node) => node.nodeId === nodeId) ?? null
  const after = !graph || !nodeId ? []
    : graph.nodes.filter((node) => node.nodeId !== nodeId && named(node.condition).includes(nodeId)).slice(0, NEXT.length)
  const label = after.length > 0
    ? t('become.scholar.mapLabel', { brand, node: nodeName, count: after.length })
    : t('become.scholar.mapLabelAlone', { brand, node: nodeName })
  return (
    <svg viewBox={`0 0 ${MAP_W} ${MAP_H}`} width="100%" role="img" aria-label={label} data-testid="scholar-intro-map"
      className="block">
      {after.map((node, i) => {
        const to = NEXT[i]!
        const fromX = FIRST.x + FIRST.r
        const midX = (fromX + to.x - 16) / 2
        return <path key={node.nodeId} fill="none" strokeWidth={1.4} className="stroke-border"
          d={`M${fromX} ${FIRST.y}C${midX} ${FIRST.y} ${midX} ${to.y} ${to.x - 16} ${to.y}`} />
      })}
      {/* The gate node wears the gold ring (board ㊹, as ㉕'s): lighting it opens the scholar's status. */}
      <NodeGlyph cx={FIRST.x} cy={FIRST.y} r={FIRST.r} state="CAN_ANSWER" gate />
      {after.map((node, i) => <NodeGlyph key={node.nodeId} cx={NEXT[i]!.x} cy={NEXT[i]!.y} r={NEXT_R} state="LOCKED" />)}
      <text x={FIRST.x} y={114} textAnchor="middle" fontSize={12.5} fontWeight={800} className="fill-foreground">
        {first ? pickText(i18nTextOf(first.name) as I18nText | null, language).text || nodeName : nodeName}
      </text>
      {after.length > 0 && (
        <text x={250} y={114} textAnchor="middle" fontSize={11.5} className="fill-muted-foreground">
          {t('become.scholar.nodeHint')}
        </text>
      )}
    </svg>
  )
}
