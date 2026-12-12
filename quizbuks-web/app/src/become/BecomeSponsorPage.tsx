import { joinEntry } from '@jabiz/client'
import { Alert, AlertDescription, Button, Spinner } from '@jabiz/ui'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Check, ExternalLink, Flag, Play } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { TitleLead } from '../frame/PageLead'
import { Bone, Loading } from '../frame/Placeholder'
import { APP } from '../messages'
import { MY_SPONSOR_PATH, useMySponsor } from '../mysponsor/api'
import { SPONSOR_ONBOARDING } from '../mysponsor/BecomeSponsor'
import { i18nOf } from '../pages/result/LitGains'
import { minuteNow, pickText, type I18nText } from '../qb/legal'
import { readPublication } from '../qb/play'
import { problemText } from '../qb/problems'
import { Link, Redirect } from '../qb/router'
import { readMap } from '../qb/tree/api'
import { NodeGlyph } from '../qb/tree/NodeGlyph'
import { usePlatformGates, type PlatformGate } from './api'
import './messages'
import { brandName } from './messages'
import { conditionLines, litWhen, questionsAnswered, summaryOf, type ConditionLine } from './model'
import { publicationHref } from './ScholarIntro'

/**
 * Becoming a Sponsor (Q123a, boards ㉕ and ㉕d; before, a part of the settings, which now has a row to here — Q4, a
 * move): what Sponsors do, then the card of the gate. Its node not lit (㉕): its name, how many conditions and how many
 * must hold, each condition lit or not (from `qb.app.tree`), and "开始挑战" to the quiz bound to it. Lit (㉕d): when,
 * and "申请成为发起方", the platform's signed-in join as before (the sign-up guard decides, and says why when it does
 * not let them). While the gate is not set up (only a system the first launch did not set up: it names the gate,
 * the requester's decision of 2026-12-13) the page says applying is not open and gives no apply button, which could
 * only be refused (audit B-02). A Sponsor already goes to their own page.
 */
export function BecomeSponsorPage({ country }: { country: string | null }) {
  const { t, i18n } = useTranslation(APP)
  const sponsor = useMySponsor()
  const gates = usePlatformGates()
  if (sponsor.isSuccess && sponsor.data) return <Redirect to={MY_SPONSOR_PATH} />
  const points = t('become.sponsor.points', { returnObjects: true }) as { title: string; text: string }[]
  const gate = gates.data?.['sponsor-apply']
  return (
    <section className="flex flex-1 flex-col" aria-labelledby="become-sponsor-title" data-testid="become-sponsor-page">
      {/* T2: the first row in the page, as every page under another (no bar with ←, ㉕). */}
      <TitleLead icon={Flag} id="become-sponsor-title" title={t('become.sponsor.title')} />
      <div className="flex flex-col gap-2 pt-2 pb-[18px]">
        <span className="text-[24px] leading-[1.35] font-extrabold whitespace-pre-line">{t('become.sponsor.headline')}</span>
        <span className="text-muted-foreground text-[15px] leading-[1.6]">{t('become.sponsor.lead')}</span>
      </div>
      <ol className="border-border flex flex-col border-t" data-testid="become-sponsor-points">
        {points.map((point, index) => (
          <li key={point.title} className="border-border flex gap-3.5 border-b py-3">
            <span aria-hidden className="bg-primary/10 text-primary flex size-7 shrink-0 items-center justify-center rounded-full text-sm font-extrabold">
              {index + 1}
            </span>
            <span className="flex flex-col gap-0.5">
              <b className="text-[16px]">{point.title}</b>
              <span className="text-muted-foreground text-[14px] leading-[1.5]">{point.text}</span>
            </span>
          </li>
        ))}
      </ol>
      <p className="text-muted-foreground pt-2 text-[13px] leading-[1.6]">{t('become.sponsor.needs')}</p>
      {gates.isPending || sponsor.isPending
        ? (
          <Loading className="mt-3 gap-2" data-testid="become-sponsor-loading">
            <Bone.Bar title width={60} />
            <Bone.Bar width={90} />
            <Bone.Bar width={80} />
          </Loading>
        )
        : gate && gate.enabled && !gate.open
          ? <GateToLight gate={gate} country={country} language={i18n.language} />
          : gate && gate.enabled
            ? <Apply gate={gate} language={i18n.language} />
            : <NotOpen />}
    </section>
  )
}

/** ㉕: the gate's node is not lit yet; its conditions and the way to its quiz. */
function GateToLight({ gate, country, language }: { gate: PlatformGate; country: string | null; language: string }) {
  const { t } = useTranslation(APP)
  const map = useQuery({ queryKey: ['qb', 'tree', 'map', gate.treeId], queryFn: () => readMap(gate.treeId!),
    enabled: !!gate.treeId, retry: false })
  const quiz = useQuery({
    queryKey: ['qb', 'become-sponsor-quiz', gate.publicationId, country],
    queryFn: () => readPublication({ publicationId: gate.publicationId!, at: minuteNow(), country, languages: [language] }),
    enabled: !!gate.publicationId,
    retry: false,
  })
  const node = map.data?.nodes.find((n) => n.nodeId === gate.nodeId) ?? null
  const nodeName = pickText(i18nOf(gate.nodeName) as I18nText | null, language).text
  const summary = node ? summaryOf(node.condition) : null
  const summaryText = summary
    ? t(`become.sponsor.summary${summary.kind === 'all' ? 'All' : summary.kind === 'any' ? 'Any' : 'AtLeast'}`,
      { total: summary.total, n: summary.n })
    : ''
  const lines = node ? conditionLines(node) : []
  const quizData = quiz.data ?? null
  const lineText = (line: ConditionLine) => {
    if (line.kind === 'passed') return t('become.sponsor.passed', { name: quizData?.name ?? nodeName })
    const name = pickText(line.name, language).text
    if (line.kind === 'achievement') return t('become.sponsor.achievement', { name })
    return line.beforeAnswer ? t('become.sponsor.beforeAnswer', { name }) : name
  }
  const lineMeta = (line: ConditionLine) => {
    if (line.kind !== 'passed' || line.lit || !quizData) return line.lit ? t('become.sponsor.lit') : t('become.sponsor.notLit')
    const minutes = quizData.videoDurationSec
    const video = minutes ? t('become.sponsor.passedVideo', { duration: durationWords(minutes, language) }) : ''
    return t('become.sponsor.passedMeta', { video, count: questionsAnswered(quizData) })
  }
  return (
    <>
      <section aria-label={t('become.sponsor.before')} data-testid="become-sponsor-gate"
        className="border-border mt-3 flex flex-col gap-1 rounded-[18px] border px-3.5 py-3">
        <div className="flex items-center gap-2 pb-1.5">
          <span aria-hidden className="border-qb-reward bg-primary flex size-[46px] shrink-0 items-center justify-center rounded-full border-[3px]">
            <Play className="size-4 fill-white text-white" />
          </span>
          <span className="flex flex-col gap-0.5">
            <b className="text-[16px] font-extrabold">{t('become.sponsor.gateTitle', { node: nodeName })}</b>
            <span className="text-muted-foreground text-[13px]">
              {summaryText
                ? t('become.sponsor.gateMeta', { brand: brandName(language), summary: summaryText })
                // Before the map is read: the sentence without its count.
                : t('become.sponsor.gateMeta', { brand: brandName(language), summary: '' }).replace(/\s*·\s*$/, '')}
            </span>
          </span>
        </div>
        {map.isPending && !!gate.treeId
          ? <Loading className="gap-2"><Bone.Bar width={70} /><Bone.Bar width={60} /></Loading>
          : lines.map((line, index) => (
            <div key={index} className="border-border flex items-start gap-2.5 border-t py-2"
              data-testid={`become-sponsor-condition-${index + 1}`} data-lit={line.lit}>
              {line.lit
                ? <span aria-hidden className="bg-primary flex size-5 shrink-0 items-center justify-center rounded-full"><Check className="size-3.5 text-white" /></span>
                : <span aria-hidden className="border-muted-foreground size-5 shrink-0 rounded-full border-[1.5px]" />}
              <span className="flex flex-col gap-0.5">
                <b className="text-[14px]">{lineText(line)}</b>
                <span className="text-muted-foreground text-[12.5px]">{lineMeta(line)}</span>
              </span>
            </div>
          ))}
      </section>
      <div className="border-border bg-background sticky bottom-0 mt-auto -mx-4 flex flex-col gap-2 border-t px-4 pt-3 pb-6">
        {gate.publicationId && (
          <Button asChild className="h-12 rounded-full text-[16px]">
            <Link to={publicationHref(gate.publicationId)} data-testid="become-sponsor-challenge">
              <Play aria-hidden className="fill-current" />
              {t('become.sponsor.start')}
            </Link>
          </Button>
        )}
        <span className="text-muted-foreground text-center text-[12px]">{t('become.sponsor.startNote')}</span>
      </div>
    </>
  )
}

/** "3 分 20 秒" / "2 分钟": a video's length in words. */
function durationWords(seconds: number, language: string): string {
  const m = Math.floor(seconds / 60)
  const s = Math.round(seconds % 60)
  if (language.startsWith('zh')) return s ? `${m} 分 ${s} 秒` : `${m} 分钟`
  if (language.startsWith('ja')) return s ? `${m} 分 ${s} 秒` : `${m} 分`
  return s ? `${m} min ${s} s` : `${m} min`
}

/**
 * The gate is not set up (a system the first launch did not set up): applying is not open, and there is no apply
 * button, which the sign-up guard could only refuse (audit B-02). Where ㉕'s gate card sits, in ㉕d's tinted box; the
 * text as ⑦c has it, one line for the state and one for when it changes (the taker board check of #1052).
 */
function NotOpen() {
  const { t } = useTranslation(APP)
  return (
    <div className="bg-muted mt-3 flex flex-col gap-0.5 rounded-[18px] px-3.5 py-3" data-testid="become-sponsor-not-open">
      <b className="text-[16px] font-extrabold">{t('become.sponsor.notOpenTitle')}</b>
      <span className="text-muted-foreground text-[13px] leading-[1.6]">{t('become.sponsor.notOpen')}</span>
    </div>
  )
}

/** ㉕d: the gate's node is lit. Applying is the platform's signed-in join; the server decides. */
function Apply({ gate, language }: { gate: PlatformGate; language: string }) {
  const { t } = useTranslation(APP)
  const join = useMutation({ mutationFn: () => joinEntry('sponsor') })
  const nodeName = pickText(i18nOf(gate.nodeName) as I18nText | null, language).text
  return (
    <>
      {/* ㉕d: a tinted box with the lit node as the maps draw it (gold ring), as the board has it. */}
      <div className="bg-muted mt-3 flex items-center gap-2 rounded-[18px] px-3.5 py-3" data-testid="become-sponsor-lit">
        <svg aria-hidden width={46} height={46} className="shrink-0" data-testid="become-sponsor-lit-glyph">
          <NodeGlyph cx={23} cy={23} r={13} state="LIT" gold />
        </svg>
        <span className="flex flex-col gap-0.5">
          <b className="text-[16px] font-extrabold">{t('become.sponsor.litTitle', { node: nodeName })}</b>
          <span className="text-muted-foreground text-[13px]">
            {t('become.sponsor.litMeta', { when: litWhen(gate.litAt, language, new Date(),
              (time) => t('become.today', { time })) })}
          </span>
        </span>
      </div>
      {join.isError && (
        <Alert variant="destructive" className="mt-3" data-testid="become-sponsor-refused">
          <AlertDescription>{problemText(join.error)}</AlertDescription>
        </Alert>
      )}
      <div className="border-border bg-background sticky bottom-0 mt-auto -mx-4 flex flex-col gap-2 border-t px-4 pt-3 pb-6">
        {join.isSuccess ? (
          <div className="flex flex-col gap-2" data-testid="become-sponsor-joined">
            <p className="text-[15px] leading-5">{t('becomeSponsor.joined')}</p>
            <Button asChild className="h-12 rounded-full">
              <a href={SPONSOR_ONBOARDING} data-testid="become-sponsor-onboarding">
                <ExternalLink aria-hidden />
                {t('becomeSponsor.onboarding')}
              </a>
            </Button>
          </div>
        ) : (
          <>
            <Button className="bg-foreground text-background hover:bg-foreground/90 h-12 rounded-full text-[16px] font-bold"
              disabled={join.isPending} onClick={() => join.mutate()}
              data-testid="become-sponsor-apply">
              {join.isPending && <Spinner />}
              {t('become.sponsor.apply')}
            </Button>
            <span className="text-muted-foreground text-center text-[12px]">{t('become.sponsor.applyNote')}</span>
          </>
        )}
      </div>
    </>
  )
}
