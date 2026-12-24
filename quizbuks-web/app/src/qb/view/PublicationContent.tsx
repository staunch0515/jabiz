import { MarkdownView, cn } from '@jabiz/ui'
import { ChevronRight, createLucideIcon, Gift, Key, KeyRound } from 'lucide-react'
import { Fragment, type ReactNode, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { FileImage } from '../FileImage'
import { seriesIssue } from '../issue'
import { pickText } from '../legal'
import { QB } from '../messages'
import { sponsorPagePath } from '../page'
import { formatKudos } from '../kudos'
import { Link } from '../router'
import { NodeGlyph } from '../tree/NodeGlyph'
import type { PublicationView, Tier } from '../play'
import { leadVideo, Materials } from './Materials'
import { QBVIEW } from './messages'
import { IssuerLine, SponsorPicture } from './SponsorPicture'
import { VideoPlayer } from './VideoPlayer'
import { useVideoFailed } from '../videoFailures'
import { useFirstVertical } from '../videoShape'
import { isShorts } from '../video'
import { scoreBands } from './startPage'
import { openTime } from './openTime'
import { OpenTimeText } from './OpenTimeText'
import { prizeOf } from './prize'
import { PrizeNotes } from './PrizeNotes'

/** The time limit as people read it: minutes, with seconds when not whole. */
export function useDuration() {
  const { t } = useTranslation(QBVIEW)
  return (seconds: number) => {
    const minutes = Math.floor(seconds / 60)
    const rest = seconds % 60
    if (minutes === 0) return t('detail.seconds', { count: rest })
    return rest === 0 ? t('detail.minutes', { count: minutes }) : t('detail.minutesSeconds', { minutes, seconds: rest })
  }
}

/** "12月2日 20:00", "December 2 at 20:00": the end as the time line says it, in the page's language. */
function endTime(time: string, language: string): string {
  const date = new Date(time)
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat(language, { month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit',
    hourCycle: 'h23' }).format(date)
}

/** A number of the template, or null when it has none. */
function count(value: number | null | undefined): number | null {
  return value == null || !Number.isFinite(value) ? null : value
}

/** Whether a reward is above zero (the card's `maxReward`, a tier's reward). */
function positive(value: unknown): boolean {
  const n = Number(value)
  return Number.isFinite(n) && n > 0
}

/** The medal of an achievement, as boards ② ㊹b ㉕b draw it (the drawer ⑭'s 成就 too). */
const MedalIcon = createLucideIcon('qb-medal', [['path', { d: 'M12 3a6 6 0 1 0 0 12 6 6 0 0 0 0-12zM9 14l-2 7 5-3 5 3-2-7', key: 'm' }]])

/** A skill point lit, as board ② draws it in the reward box: rays around the middle. */
const LitIcon = createLucideIcon('qb-lit', [['path', {
  d: 'M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5L18 18M6 18l2.5-2.5M15.5 8.5L18 6', key: 'l' }]])

/** The 1 px line between the page's blocks (board ②). */
function Divider() {
  return <div role="separator" className="bg-border h-px shrink-0" data-testid="detail-divider" />
}

/**
 * A row of the reward card (board ②): a round 40 px icon, a bold first line and a smaller second one; a link to more
 * (the knowledge map) ends with ›.
 */
function OutcomeRow({ icon, first, second, to, testId, plain = false, prize = false, notes }: { icon: ReactNode
  first: ReactNode; second: ReactNode; to?: string | null; testId: string
  /** Board ②d: the prize's notes under its two lines, in the same column (the row then aligns to the top). */
  notes?: ReactNode
  /** T2 (㊹b ㉕b): the platform's own box, its lines in the platform's tone. */
  plain?: boolean
  /** Board ②: the prize's second line in the box's brown; the others' are grey. */
  prize?: boolean }) {
  const quiet = prize ? 'text-qb-reward-foreground' : 'text-muted-foreground'
  const inner = (
    <>
      {icon}
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-[15px] leading-5 font-bold" data-testid={`${testId}-first`}>{first}</span>
        <span className={cn(quiet, 'text-[13px] leading-[18px]')} data-testid={`${testId}-second`}>{second}</span>
        {notes}
      </span>
      {to && <ChevronRight aria-hidden className="text-muted-foreground size-[18px] shrink-0" />}
    </>
  )
  // Boards ② ㊹b ㉕b: the rows split by a line in the box's own tone, 12 px above and below.
  const row = cn(plain ? 'flex items-center gap-2.5 border-t border-primary/15 py-3' : 'flex items-center gap-3 border-t border-qb-reward/30 py-3',
    notes && 'items-start')
  return to
    ? <Link to={to} className={cn(row, 'focus-visible:ring-ring -mx-2 rounded-xl px-2 outline-none hover:bg-foreground/5 focus-visible:ring-2')}
      data-testid={testId}>{inner}</Link>
    : <div className={row} data-testid={testId}>{inner}</div>
}

/** Where the reward card's rows lead (the App's knowledge map; none on the console's preview). */
export interface OutcomeLinks {
  skills?: string | null
  achievement?: string | null
}

/**
 * The start page (Q121b, boards ② Main): one page from the top to the end, in five blocks between 1 px lines, no tabs.
 * From the top: the author row (the Sponsor's picture, name and slogan, and the "···" menu at its right); the name
 * (21 px) and the whole introduction (16 px); the time line (what is left, in the warning colour under a day; when it
 * ends; how many answered). Then the materials (every video with its title; one other material and "N more"), the
 * products (three, and "N more"), the reward (the card "合格后你会得到": the prize, the skill point the pass lights and
 * the node's achievement; the score bands; how to collect; the share card), and the rules (questions, pass mark, time
 * limit, tries; the official rules). The start is the App's, under it. The sponsor console's preview draws the same
 * from the Sponsor's own data (`draft`): what only a live publication has reads "–" or is left out.
 */
/**
 * Q123a (boards ㊹b ㉕b): a quiz on the platform's own map, the way to become someone. The App gives the words (the
 * brand, the open line, the gates passing it opens); the page then names the platform as its author, says it is
 * always open, lists what passing opens among the gains and says it has no reward.
 */
export interface OfficialView {
  /**
   * Under the publishing Sponsor's company in the author row, in the slogan's place: "平台的技能图" (v277: the official
   * Sponsor is named and drawn as any Sponsor; only this line says the quiz is on the platform's map).
   */
  tagline: string
  /** The time line: "长期开放 · N 人合格". */
  openEnded: string
  /**
   * v290 ㊹b: the box's last row when it pays nothing, "没有奖品和学分", and the grey line under it ("平台官方的知识问答只
   * 点亮技能点、颁发成就").
   */
  noReward: string
  noRewardHint?: string
  /** "开放：…" with what it means, one per gate the node opens, and where its row leads. */
  gates: { title: string; hint: string; to?: string | null }[]
  /** P11b: board ㊹b draws no title under the video (㉕b and the Sponsors' pages, as ㊹e, do). */
  noVideoCaption?: boolean
}

export function PublicationContent({ publication: p, tiers, titleAs: Title = 'h1', draft = false,
  linkSponsor = false, autoplay = false, video, now, back, more, achievementHolders, links, extra = {}, official }: {
  publication: PublicationView
  tiers: Tier[]
  /** The name's heading: the page's own on the taker's page, under the preview's heading in the console. */
  titleAs?: 'h1' | 'h2'
  /** A quiz before it is published (the console's preview): what only a publication sets reads "–". */
  draft?: boolean
  /** Q60a: whether the author row links to the Sponsor's published page (the app's own route; not the console's). */
  linkSponsor?: boolean
  /** Q63: whether the video leading the page starts by itself (the app's start page; not the console's preview). */
  autoplay?: boolean
  /**
   * Q65: the app's own place for the leading video (its one player, carried over from the home's card). `card`: it is
   * the card's video, perhaps the language shown's own version of it (`leadVideo`).
   */
  video?: (player: string, title: string, lead: { card: boolean; vertical: boolean }) => ReactNode
  /** The time the line counts from (the page's; by default the device's). */
  now?: number
  /**
   * Board ⑦e2 (v292, decision 2): the App's ← at the start of the author row, before the picture, in the slot of the
   * top bar's avatar; the row keeps its height. None in the console's preview.
   */
  back?: ReactNode
  /** The "···" button at the end of the author row (the App's menu). */
  more?: ReactNode
  /** How many hold the node's achievement (read on its own); none: the count is left out. */
  achievementHolders?: number | null
  links?: OutcomeLinks
  /** What only the App has: the products under the materials, the share card, the official rules' row. */
  extra?: { products?: ReactNode; share?: ReactNode; rules?: ReactNode }
  /** Q123a: the platform's own quiz (㊹b ㉕b); none: a Sponsor's, as before. */
  official?: OfficialView
}) {
  const { t } = useTranslation(QBVIEW)
  const { i18n } = useTranslation(QB)
  const duration = useDuration()
  const language = i18n.language
  const sponsor = p.sponsorCompany ?? p.sponsorName
  const survey = p.kind === 'SURVEY'
  const found = leadVideo(p.materials, p.video ?? null, p.videoShared)
  // F-S15: a video file that failed to play does not lead the page: the cover does, the file stays in the materials.
  const leadFailed = useVideoFailed(found?.player)
  const lead = leadFailed ? null : found
  // The card's vertical video (the flag is the card video's, F-S10), when it is the one leading the page (in the
  // language shown, its own version of the same material: the author marks the material, not each language's link).
  // 2026-12-24: a video file in its own shape where the device knows it (its metadata, read before the page's first
  // paint, `videoShape`), whichever video leads; kept while the same video leads (never a jump).
  const vertical = useFirstVertical(lead?.player,
    lead ? (lead.card ? p.videoVertical === true : isShorts(lead.material?.url)) : false) && !!lead
  const leadTitle = lead?.material?.title ?? t('feed.videoTitle', { name: p.name })
  // T5: without a video, a cover or any other material the block and its divider are left out (no empty band, ②).
  const leadNo = lead?.material?.no
  const hasMaterials = !!lead || !!p.cover || p.materials.some((m) => m.no !== leadNo)

  // The author row (board ②): the picture 40 px, the name 15/700 and the slogan 13 px under it (decision 1 of
  // 2026-12-03: the page's headline, else the name alone); the whole row leads to the Sponsor's page when published.
  // P25: an issue of a series says so in the slogan's place, 「一叶一山 · 第 3 期」 as the board draws it.
  const second = seriesIssue(p, t) || p.sponsorHeadline
  const pagePath = p.sponsorHandle && linkSponsor && !draft ? sponsorPagePath(p.sponsorHandle) : null
  // One row for every Sponsor, the official one too (the requester, 2026-12-15: 「官方就是一个普通的发起方」, v277 ㊹b):
  // its round picture, its company and the way into its mini site; a quiz of the platform's map says so under it.
  const who = sponsor && (
    <>
      <SponsorPicture avatar={p.sponsorAvatar} name={sponsor} />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-[15px] leading-5 font-bold" data-testid="detail-sponsor">{sponsor}</span>
        {official ? <span className="text-muted-foreground truncate text-[13px] leading-[18px]"
          data-testid="detail-platform-map">{official.tagline}</span>
          : second && <span className="text-muted-foreground truncate text-[13px] leading-[18px]"
            data-testid="detail-sponsor-slogan">{second}</span>}
      </span>
    </>
  )
  const author = (who || more || back) && (
    <div className="flex items-center gap-2" data-testid="detail-author-row">
      {back}
      {who && (pagePath
        ? <Link to={pagePath} data-testid="detail-author"
          className="focus-visible:ring-ring -mx-2 flex min-w-0 flex-1 items-center gap-2 rounded-[16px] px-2 py-1 outline-none hover:bg-accent/60 focus-visible:ring-2">
          {who}</Link>
        : <div data-testid="detail-author" className="flex min-w-0 flex-1 items-center gap-2">{who}</div>)}
      {more}
    </div>
  )

  // The time line: "还剩 6小时 · 12月2日 20:00 截止 · 41 人合格" (the time left in the warning colour under a day).
  // The time is read once when the page opens (a render must not read the clock).
  const [openedAt] = useState(() => Date.now())
  // Board ⑦e: the same sentence as the home's card; a countdown is followed by the moment it ends.
  const open = draft ? null : openTime(p.endAt, now ?? openedAt)
  const line = official ? (
    <p className="text-muted-foreground text-[13px] leading-5" data-testid="detail-time">
      <span data-testid="detail-open-ended">{official.openEnded}</span>
    </p>
  ) : (
    <p className="text-muted-foreground text-[14px] leading-5" data-testid="detail-time">
      {open && (
        <>
          <OpenTimeText endAt={p.endAt} now={now ?? openedAt} testId="detail-left" className="text-foreground font-semibold"
            soonClassName="text-warning" />
          <span aria-hidden> · </span>
        </>
      )}
      {open?.form === 'left' && <><span data-testid="detail-ends">{t('start.ends', { time: endTime(p.endAt, language) })}</span>
        <span aria-hidden> · </span></>}
      <span data-testid="detail-passed">{t('passed', { count: p.passes })}</span>
      {p.audience === 'INVITED' && <><span aria-hidden> · </span>
        <span data-testid="detail-invited">{t('start.invitedOnly')}</span></>}
    </p>
  )

  // The reward card: the prize (what the highest tier pays, its name from the Sponsor's words), the skill point
  // passing lights (decision of 2026-12-03: only the bound node, while not lit) and the node's achievement.
  // Q123e: cash is "现金奖励 · 值 N 学分" (no money, decision of batch 2).
  const prize = prizeOf(p) ?? (p.rewardMethod === 'SPONSOR_CASH' ? t('feed.cashReward') : null)
  const amount = formatKudos(p.maxReward)
  const winners = count(p.winners)
  const placesLeft = count(p.maxWinners) == null || winners == null ? null : Math.max(0, p.maxWinners! - winners)
  const prizeFirst = p.rewardMethod === 'PLATFORM'
    ? amount
    : t('start.outcome.prize', { prize: prize ?? t(`methods.${p.rewardMethod}Short`), amount })
  const prizeSecond = [t(`start.how.${p.rewardMethod}`),
    ...(winners != null && !draft ? [t('start.outcome.winners', { count: winners })] : []),
    ...(placesLeft != null && !draft ? [t('start.outcome.placesLeft', { count: placesLeft })] : [])]
  // Board ②d (v283): what the Sponsor wrote about the prize, under it, before the challenge. Collected in person, it is
  // required and always shown; a digital prize's how-to-use is optional and leaves no block when blank. The text is
  // the one the card holds (translated by `qb_text` in the template), the same the prize and collect pages read.
  const notesText = (p.rewardMethod === 'OFFLINE_REDEEM' ? p.redeemDescription
    : p.rewardMethod === 'DIGITAL_PRIZE' ? p.digitalDescription : null)?.trim()
  const prizeNotes = notesText
    ? <PrizeNotes kind={p.rewardMethod === 'OFFLINE_REDEEM' ? 'redeem' : 'digital'} text={notesText} /> : undefined
  const nodeName = p.nodeName ? pickText(p.nodeName, language).text : ''
  const treeName = p.treeName ? pickText(p.treeName, language).text : ''
  const lights = !!nodeName && !p.nodeLit
  const achievementName = p.achievementName ? pickText(p.achievementName, language).text : ''
  const achievement = !!achievementName && !p.nodeLit
  const gates = official && !p.nodeLit ? official.gates : []
  // v290 ㊹b: the platform's own quiz that pays nothing says so as the box's last row (no sentence under the box).
  const noReward = !!official && !survey && !positive(p.maxReward)
  // T2 (㊹b ㉕b): the platform's own quiz pays nothing; its box names the node, what it opens and who awards the
  // achievement, each a row that leads on, on the platform's quiet ground (the Sponsor's beige is for prizes).
  const officialOutcome = official && (lights || gates.length > 0 || achievement || noReward) && (
    <section className="bg-primary/5 flex flex-col rounded-[16px] px-3.5 pt-3 pb-0.5" aria-labelledby="detail-outcome-title"
      data-testid="detail-outcome" data-official="true">
      <h2 id="detail-outcome-title" className="pb-2 text-[15px] leading-5 font-extrabold">{t('start.outcome.title')}</h2>
      {lights && (
        <OutcomeRow plain testId="detail-outcome-skills" to={links?.skills}
          first={t('start.outcome.lightNode', { node: nodeName })}
          second={[...(treeName ? [treeName] : []), count(p.litInTree) === 0 ? t('start.outcome.firstPoint')
            : count(p.litInTree) != null && count(p.nodesInTree) != null
              ? t('start.outcome.litSoFar', { lit: p.litInTree, total: p.nodesInTree }) : null]
            .filter(Boolean).join(' · ')}
          // The platform's gate node always wears the gold ring, drawn as the becoming boards draw it (㊹b ㉕b): lighting it opens a status.
          icon={<svg aria-hidden width={42} height={42} className="shrink-0"><NodeGlyph cx={21} cy={21} r={11}
            state="CAN_ANSWER" gate /></svg>} />
      )}
      {gates.map((gate, index) => (
        <OutcomeRow plain key={index} testId="detail-gains-gate" first={gate.title} second={gate.hint} to={gate.to}
          icon={<Key aria-hidden className="text-primary size-[22px] shrink-0" />} />
      ))}
      {achievement && (
        <OutcomeRow plain testId="detail-outcome-achievement" to={links?.achievement}
          first={t('start.outcome.achievement', { name: achievementName })}
          second={p.achievementIssuer ? <IssuerLine issuer={p.achievementIssuer} avatar={p.achievementIssuerAvatar}
            text={t('start.outcome.issuer', { issuer: p.achievementIssuer })} testId="detail-outcome-issuer" /> : ''}
          icon={<span aria-hidden className="bg-qb-reward/15 border-qb-reward text-qb-reward-foreground flex size-[22px] shrink-0 items-center justify-center rounded-full border">
            <MedalIcon className="size-[14px]" strokeWidth={1.6} /></span>} />
      )}
      {noReward && (
        <OutcomeRow plain testId="detail-no-reward" first={official.noReward} second={official.noRewardHint ?? ''}
          icon={<Gift aria-hidden className="text-muted-foreground size-[22px] shrink-0" strokeWidth={2} />} />
      )}
    </section>
  )
  const outcome = officialOutcome || ((positive(p.maxReward) || lights || gates.length > 0 || achievement) && (
    <section className="bg-qb-reward/15 flex flex-col rounded-[16px] px-3.5 pt-3.5 pb-0.5" aria-labelledby="detail-outcome-title"
      data-testid="detail-outcome">
      <h2 id="detail-outcome-title" className="pb-2.5 text-[15px] leading-5 font-extrabold">
        {survey ? t('start.outcome.titleSurvey') : t('start.outcome.title')}</h2>
      {positive(p.maxReward) && (
        <OutcomeRow prize testId="detail-outcome-prize" first={prizeFirst} second={prizeSecond.join(' · ')}
          notes={prizeNotes}
          icon={<span aria-hidden className="bg-qb-reward text-qb-reward-foreground flex size-10 shrink-0 items-center justify-center rounded-full">
            <Gift className="size-5" /></span>} />
      )}
      {lights && (
        <OutcomeRow testId="detail-outcome-skills" to={links?.skills}
          first={t('start.outcome.skills', { count: 1 })}
          second={[treeName ? t('start.outcome.inTree', { tree: treeName, node: nodeName }) : nodeName,
            ...(count(p.litInTree) != null && count(p.nodesInTree) != null
              ? [t('start.outcome.litSoFar', { lit: p.litInTree, total: p.nodesInTree })] : [])].join(' · ')}
          icon={<span aria-hidden className="bg-primary text-primary-foreground flex size-10 shrink-0 items-center justify-center rounded-full"
            data-icon="lit"><LitIcon className="size-5" strokeWidth={2.2} /></span>} />
      )}
      {gates.map((gate, index) => (
        <OutcomeRow key={index} testId="detail-gains-gate" first={gate.title} second={gate.hint}
          icon={<span aria-hidden className="bg-primary text-primary-foreground flex size-10 shrink-0 items-center justify-center rounded-full">
            <KeyRound className="size-5" /></span>} />
      ))}
      {achievement && (
        <OutcomeRow testId="detail-outcome-achievement" to={links?.achievement}
          first={t('start.outcome.achievement', { name: achievementName })}
          second={[...(p.achievementIssuer ? [t('start.outcome.issuer', { issuer: p.achievementIssuer })] : []),
            ...(achievementHolders != null ? [t('start.outcome.holders', { count: achievementHolders })] : [])].join(' · ')}
          icon={<span aria-hidden className="bg-background border-qb-reward text-qb-reward-foreground flex size-10 shrink-0 items-center justify-center rounded-full border-2"
            data-icon="medal"><MedalIcon className="size-5" /></span>} />
      )}
    </section>
  ))

  // The score bands as full rows, the highest first, then how to collect (board ②: no table).
  const bands = survey ? [] : scoreBands(tiers, p.pointsEach)
  const bandReward = (reward: unknown) => {
    if (reward == null || !positive(reward)) return t('start.noReward')
    if (p.rewardMethod === 'PLATFORM') return formatKudos(reward)
    return t('start.prizeWorth', { prize: prize ?? t(`methods.${p.rewardMethod}Short`), amount: formatKudos(reward) })
  }
  const howTo = p.rewardMethod === 'OFFLINE_REDEEM' && p.fulfillerCompany
    ? t('start.collect.atFulfiller', { company: p.fulfillerCompany })
    : t(`start.collect.${p.rewardMethod}`)
  const rewardRows: [string, ReactNode, string, boolean][] = [
    ...bands.map((band): [string, ReactNode, string, boolean] => [
      band.fromScore === band.toScore ? t('start.band', { count: band.fromScore })
        : t('start.bandRange', { from: band.fromScore, to: band.toScore }),
      bandReward(band.reward), 'detail-tier', band.reward == null || !positive(band.reward)]),
    ...(positive(p.maxReward) ? [[t('start.howLabel'), howTo, 'detail-how', false] as [string, ReactNode, string, boolean]] : []),
  ]

  // The rules: questions (how many, the order, the points each), the pass mark, the time limit, the tries, the fee.
  const order = survey ? null : p.shuffleQuestions === true ? t('start.rules.shuffled')
    : p.shuffleQuestions === false ? t('start.rules.optionsShuffled') : null
  const questions = [p.pickCount != null
    ? t('start.rules.picked', { count: p.pickCount, total: p.questionCount })
    : t('start.rules.count', { count: p.questionCount }),
  ...(order ? [order] : []),
  ...(!survey && count(p.pointsEach) != null ? [t('start.rules.pointsEach', { count: p.pointsEach })] : [])]
  const rules: [string, ReactNode, string][] = [
    [t('start.rules.questions'), questions.join(t('start.rules.join')), 'detail-rule-questions'],
    ...(survey ? [] : [[t('start.rules.pass'), t('start.rules.passOf', {
      // S-4 (A14): a quiz draft's preview shows the pass mark of its latest publication; '–' only when it has none.
      pass: draft && !(Number(p.passScore) > 0) ? '–' : p.passScore, full: p.fullScore,
      // English says 「1 point」: the count picks the form; '–' passes none and keeps the plain key.
      ...(draft && !(Number(p.passScore) > 0) ? {} : { count: Number(p.passScore) }) }),
      'detail-rule-pass'] as [string, ReactNode, string]]),
    [t('start.rules.time'), t('start.rules.timeOf', { time: duration(p.timeLimitSec) }), 'detail-rule-time'],
    // Q126 (㉕+): a quiz that may be tried again after a fail says so in place of one per person.
    [t('start.rules.tries'), t(p.retakes ? 'start.rules.retakes' : 'start.rules.once'), 'detail-rule-tries'],
    ...(p.entryFee ? [[t('start.rules.fee'), formatKudos(p.entryFee), 'detail-entry-fee'] as [string, ReactNode, string]] : []),
  ]
  // Boards ② ㊹b ㉕b: the label at the left, the value at the right (right-aligned when it wraps), 10 px above and below;
  // the platform's own quiz in 14.5 px.
  const rowClass = cn('flex justify-between gap-4 border-b py-2.5 leading-5 last:border-b-0', official ? 'text-[14.5px]' : 'text-[15px]')
  // Q126 (prototype check of ②): a quiz that pays nothing but gives something for passing (a skill point, an
  // achievement) lists that only: no "0 – 50 分 没有奖励" row under it.
  const bandsHidden = !survey && !positive(p.maxReward) && !!outcome
  // ㊹b ㉕b draw no line between the blocks; ② does.
  const divider = official ? null : <Divider />

  return (
    <div className="flex flex-col gap-4" data-testid="detail-content">
      <div className="flex flex-col gap-2">
        {author}
        <Title id="detail-title" className="mt-1 text-[21px] leading-[1.35] font-bold" data-testid="detail-name">{p.name}</Title>
        {/* Q121b: the whole introduction (board ②: no "show more"). */}
        {p.intro && (
          <section aria-label={t('detail.intro')} className={official
            ? '[&_.markdown-view]:text-[15px] [&_.markdown-view]:leading-[1.6]'
            : '[&_.markdown-view]:text-[16px] [&_.markdown-view]:leading-normal'}
            data-testid="detail-intro">
            <MarkdownView text={p.intro} />
          </section>
        )}
        {line}
      </div>
      {hasMaterials && divider}
      {/* The materials: the leading video (Q63, Q65: the home's player carries on; muted at first) and its title,
          every other video, and the other materials folded under the first. Without a video, the cover. */}
      {hasMaterials && <section aria-labelledby="materials-title" className="flex flex-col gap-3" data-testid="detail-materials">
        <h2 id="materials-title" className="sr-only">{t('detail.materials')}</h2>
        {(lead || p.cover) && (
          <div className="flex flex-col gap-2">
            <div className={cn('border-qb-outline bg-muted relative overflow-hidden rounded-[16px] border',
              // The home's rule for an upright video (Q113 §9.3), on this page too (2026-12-24): 9:16, at most 287 px
              // across, at the left.
              vertical ? 'mx-auto aspect-[9/16] w-[min(100%,calc(70dvh*9/16))]' : 'aspect-video w-full')}
              data-testid="detail-hero" data-video={lead ? true : undefined} data-vertical={vertical || undefined}>
              {lead
                ? video ? video(lead.player, leadTitle, { card: lead.card, vertical })
                  : <VideoPlayer player={lead.player} autoplay={autoplay} title={leadTitle} className="size-full" />
                : <FileImage fileId={p.cover!} variant="w640" alt="" className="absolute inset-0 size-full object-cover" />}
            </div>
            {lead?.material?.title && !official?.noVideoCaption && <p className="text-[15px] leading-5 font-semibold" data-testid="detail-hero-title">
              {lead.material.title}</p>}
          </div>
        )}
        <Materials materials={p.materials} exclude={lead?.material?.no} />
      </section>}
      {extra.products && <>{divider}{extra.products}</>}
      {(outcome || rewardRows.length > 0 || noReward || extra.share) && (
        <>
          {divider}
          <section className={cn('flex flex-col', official ? 'gap-2' : 'gap-3')} aria-label={t('start.rewardSection')}
            data-testid="detail-reward">
            {outcome}
            {!noReward && !bandsHidden && rewardRows.length > 0 && (
              <dl className="flex flex-col" data-testid="detail-tiers" aria-label={t('detail.tiers')}>
                {rewardRows.map(([label, value, testId, none], index) => (
                  <div key={index} className={rowClass} data-testid={testId} data-none={none || undefined}>
                    {/* Board ②: the bands' labels in the text's colour; the value at the right, the prize semibold, "没有奖励"
                        grey, how to collect plain. */}
                    <dt className="shrink-0 tabular-nums">{label}</dt>
                    <dd className={cn('min-w-0 text-right', none ? 'text-muted-foreground'
                      : testId === 'detail-how' ? 'text-foreground/85' : 'font-semibold')}>{value}</dd>
                  </div>
                ))}
              </dl>
            )}
            {survey && <p className="text-muted-foreground text-sm" data-testid="detail-survey">{t('detail.surveyHint')}</p>}
            {extra.share}
          </section>
        </>
      )}
      {divider}
      <section className={cn('flex flex-col', official && '-mt-2')} aria-labelledby="detail-rules-title"
        data-testid="detail-rules-section">
        <h2 id="detail-rules-title" className="sr-only">{t('start.rules.title')}</h2>
        <dl className="flex flex-col" data-testid="detail-rules">
          {rules.map(([label, value, testId]) => (
            <Fragment key={testId}>
              <div className={cn(rowClass, 'last:border-b')} data-testid={testId}>
                <dt className="text-muted-foreground shrink-0">{label}</dt>
                <dd className="min-w-0 text-right">{value}</dd>
              </div>
            </Fragment>
          ))}
        </dl>
        {extra.rules}
      </section>
    </div>
  )
}
