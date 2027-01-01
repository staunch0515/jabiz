import { useTranslation } from 'react-i18next'
import { joinDots, useVersionName } from './naming'
import { SPONSOR } from '../messages'
import { QB } from '../qb/messages'
import { pickText, type I18nText } from '../qb/legal'
import { formatKudos } from '../qb/kudos'
import { hasIssue, issueNumber, type Issue } from '../qb/issue'
import type { Condition } from '../qb/audience'
import { CONTENT_LANGUAGES, type ContentLanguage } from '../qb/api'
import type { MissingItem } from './missing'
import type { DraftSection } from './sections'
import { addressCounts, type PublicationForm, type RewardMethod } from './api'
import './checkMessages'

/** What the draft page knows besides the form, for the lines of its closed sections. */
export interface SummaryFacts {
  form: PublicationForm
  rewardMethod: RewardMethod
  quizTitle: string | null
  versionLabel: string | null
  questionCount: number | null
  /** Each question's points when all are equal; null otherwise. */
  points: number | null
  fullScore: number | null
  /** What the check found missing, by item. */
  missing: readonly MissingItem[]
  /**
   * The bound node's names, as the page has read them, and the language they were written in (the Sponsor's for their
   * own map, the platform's for its maps): what a name is shown in when it has none in the interface language.
   */
  node: { tree: I18nText; name: I18nText; original: string | null } | null
  /** The Takers waiting on the bound node (under the minimum group: null). */
  waiting: number | null
  conditions: readonly Condition[]
  /** A condition's line: its item and its values ("年龄：20 – 45 岁"). */
  conditionLine: (condition: Condition) => string
  regions: string
  /** The chosen countries' names, one each (「居住在日本或中国」); 全球 among them means everyone. */
  regionNames?: readonly string[]
  sharedVideo: boolean
  /** The items charged for by condition (their names); null while not read. */
  billable: readonly string[] | null
  /** Whether the platform charges for conditions now. */
  charged: boolean
  /** P28: the version's language, which a publication offering no others is written in; null while unknown. */
  baseLanguage?: string | null
  /** Q119p (S12): a prize says what it is worth (「试饮装 1 份（值 100 学分）」). */
  worth?: boolean
  /**
   * P29b (S11c): the check's recap of a draft the server accepts: an empty budget or number of copies is no limit
   * (the server does not ask for them), never 「还没设」.
   */
  noLimitWhenEmpty?: boolean
  /** P29b (S11c): the check's own words: 「… 开始 · … 截止」 and the reward's 「共 N 份」. */
  check?: boolean
}

/**
 * Q119p (board S11): the line each closed section of a draft shows, built from the draft as typed:
 * 「「一片叶子背后的山」第 3 版 · 10 题、每题 5 分 · 40 分合格（满分 50）」, 「中文、日文已写；英文的名称还没写」,
 * 「还没设：开始和截止」, 「点亮「茶山」的「…」（23 人在等）；奖励在上一节」, 「不开分享奖励 · 不用共享视频」,
 * 「按条件计费的项目 3 个（…），提交时算出金额；平台还没开始收」. The check's section has none.
 */
/** A tier's scores as the board writes them: 「40–50」, or one number when it is one score (「4」). */
export function scoreRange(from: string | number, to: string | number): string {
  const a = String(from).trim()
  const b = String(to).trim()
  return a === b ? a : `${a}–${b}`
}

/** P28 (S11-4): 「系列「一叶一山」第 4 期」, or null in no series. */
export function useSeriesLine() {
  const { t } = useTranslation(SPONSOR)
  return (issue: Issue): string | null => hasIssue(issue)
    ? t('publishing.sectionLine.series', { series: issue.series.trim(), issue: issueNumber(issue, t) }) : null
}

/**
 * 需求方 2026-12-15 (S11, S11c, S12): the languages a publication offers Takers, the main one first: those it lists
 * (none: its version's) less any whose texts are not all written yet (S11: English 差 1 处 is not offered). The home
 * lists a publication only to Takers using one of them.
 */
export function seenInLanguages(form: Pick<PublicationForm, 'languages'>, missing: readonly MissingItem[],
  baseLanguage: string | null | undefined): string[] {
  const listed: readonly string[] = form.languages.length > 0 ? form.languages : baseLanguage ? [baseLanguage] : []
  return listed.filter((code) => !missing.some((item) => item.kind === 'translation' && item.language === code))
}

/** The platform's languages a publication does not offer, in the language switch's order; none while unknown. */
function missingLanguages(offered: readonly string[]): ContentLanguage[] {
  return offered.length === 0 ? [] : CONTENT_LANGUAGES.filter((code) => !offered.includes(code))
}

/**
 * 需求方 2026-12-15: the audience's words for the languages offered — 「中文或日文」 for the lines, the green panel's
 * 「现在满足条件、用中文或日文的学者」, and the grey line under them for the languages missing: while editing it sends to
 * the language switch at the top (S11, S11c), once submitted to copying it from 「···」 (S12). Words only, no link.
 */
export function useAudienceLanguages() {
  const { t, i18n } = useTranslation(SPONSOR)
  const { t: tQb } = useTranslation(QB)
  const name = (code: string) => t(`publishing.missing.languages.${code}`, { defaultValue: code })
  /** One or two of them (all three are everyone, and never named). */
  const named = (offered: readonly string[]) => offered.length === 0 || missingLanguages(offered).length === 0 ? null
    : offered.map(name).join(t('publishing.audience.languagesOr'))
  // In Chinese and Japanese a Latin name stands apart from the words around it (「切到 English 写」, 「日本語・English に」),
  // but not from the punctuation after it (「切到 English）」).
  const cjk = !i18n.language.startsWith('en')
  const lead = (text: string) => (cjk && /^[A-Za-z]/.test(text) ? ' ' : '') + text
  const spaced = (text: string) => lead(text) + (cjk && /[A-Za-z]$/.test(text) ? ' ' : '')
  const names = (codes: readonly string[], join: string) => codes.map(name).join(t(`publishing.audience.${join}`))
  const switchNames = (codes: readonly string[]) => codes.map((code) => tQb(`languages.${code}`))
    .join(t('publishing.audience.switchJoin'))
  return {
    named,
    countNow: (offered: readonly string[]) => {
      const languages = named(offered)
      return languages ? t('publishing.audience.countNowUsing', { languages }) : t('publishing.audience.countNow')
    },
    /**
     * Who does not see it for its languages, and where they would be added. Once submitted: by copying it from 「···」.
     * While editing, each missing language by its cause (`draft` known): (a) not in the quiz version, which then has
     * no switch at the top — add it to the quiz and pick the new version; (b) in the quiz but not ticked — tick it in
     * 「名称与封面」; (c) ticked but not all written — the switch at the top. One sentence per cause, in that order.
     */
    unseen: (offered: readonly string[], state: 'draft' | 'live',
      draft?: { quiz: readonly string[] | null; listed: readonly string[] }): string | null => {
      const missing = missingLanguages(offered)
      if (missing.length === 0) return null
      const count = (codes: readonly string[]) => (codes.length === 1 ? 'One' : 'Two')
      if (state === 'live') {
        return t(`publishing.audience.unseenLive${count(missing)}`, { missing: names(missing, 'missingJoin') })
      }
      const notInQuiz = draft?.quiz ? missing.filter((code) => !draft.quiz!.includes(code)) : []
      const notTicked = draft ? missing.filter((code) => !notInQuiz.includes(code) && !draft.listed.includes(code)) : []
      const unwritten = missing.filter((code) => !notInQuiz.includes(code) && !notTicked.includes(code))
      return [
        notInQuiz.length > 0 && t(`publishing.audience.unseenQuiz${count(notInQuiz)}`, {
          missing: names(notInQuiz, 'missingJoin'), switch: spaced(switchNames(notInQuiz)),
          switchEnd: lead(switchNames(notInQuiz)), quiz: t('publishing.sections.quiz') }),
        notTicked.length > 0 && t('publishing.audience.unseenTick', { missing: names(notTicked, 'missingJoin'),
          ticked: names(notTicked, 'tickJoin'), section: t('publishing.sections.name') }),
        unwritten.length > 0 && t(`publishing.audience.unseenDraft${count(unwritten)}`, {
          missing: names(unwritten, 'missingJoin'), switch: spaced(switchNames(unwritten)) }),
      ].filter((sentence): sentence is string => !!sentence)
        // An English sentence ends with a full stop and needs a space before the next; 。 needs none.
        .reduce((text, sentence) => text === '' ? sentence : `${text}${/[.!?]$/.test(text) ? ' ' : ''}${sentence}`, '')
    },
  }
}

export function useDraftSummaries() {
  const { t, i18n } = useTranslation(SPONSOR)
  const lang = i18n.language
  const join = (parts: readonly string[]) => parts.join(t('rows.publication.itemsJoin'))
  const when = (iso: string) => new Intl.DateTimeFormat(lang, { month: 'short', day: 'numeric', hour: '2-digit',
    minute: '2-digit', hour12: false }).format(new Date(iso))
  const language = (code: string) => t(`publishing.missing.languages.${code}`, { defaultValue: code })
  const versionName = useVersionName()
  const seriesLine = useSeriesLine()
  const audienceLanguages = useAudienceLanguages()

  return (facts: SummaryFacts): Record<DraftSection, string | null> => {
    const { form } = facts
    const quiz = !form.quizId || !facts.quizTitle ? t('publishing.sectionLine.noQuiz')
      : joinDots([
        t('publishing.sectionLine.quizTitle', { title: facts.quizTitle, version: facts.versionLabel ? versionName(facts.versionLabel) : '' }).trim(),
        facts.questionCount != null
          ? (facts.points != null
            ? t('publishing.sectionLine.questionsPoints', { count: facts.questionCount,
              points: t('publishing.sectionLine.pointsEach', { count: facts.points }) })
            : t('publishing.sectionLine.questions', { count: facts.questionCount }))
          : null,
        form.passScore.trim() !== '' && facts.fullScore != null
          ? t('publishing.sectionLine.pass', { pass: form.passScore.trim(), full: facts.fullScore }) : null,
      ].filter((part): part is string => !!part))

    const unwritten = facts.missing.filter((item): item is Extract<MissingItem, { kind: 'translation' }> =>
      item.kind === 'translation')
    const languages: readonly string[] = form.languages.length > 0 ? form.languages
      : facts.baseLanguage ? [facts.baseLanguage] : []
    const written = languages.filter((code) => !unwritten.some((item) => item.language === code))
    // P28 (S11-4, S12-4): the languages written, never the name (「中文、日文、英文都有」, 「中文、日文已写；英文的名称还没写」),
    // after the series where there is one (「系列「一叶一山」第 4 期 · …」).
    const languagesLine = unwritten.length === 0
      ? t(written.length > 1 ? 'publishing.sectionLine.allWritten' : 'publishing.sectionLine.written',
        { languages: join(written.map(language)) })
      : t('publishing.sectionLine.writtenBut', { languages: join(written.map(language)),
        missing: join(unwritten.map((item) => t(`publishing.missing.${item.field === 'name' ? 'nameIn' : 'textIn'}`,
          { language: language(item.language) }))) })
    const series = seriesLine({ series: form.series, issueNo: form.issueNo.trim() === '' ? null : Number(form.issueNo) })
    const name = form.name.trim() === '' ? t('publishing.sectionLine.noName')
      : series ? joinDots([series, languagesLine]) : languagesLine

    const unset = [!form.startAt && t('publishing.sectionLine.start'), !form.endAt && t('publishing.sectionLine.end')]
      .filter((part): part is string => !!part)
    const time = unset.length > 0
      ? t('publishing.sectionLine.notSet', { items: unset.length === 2 ? t('publishing.sectionLine.startAndEnd') : unset[0] })
      // P29b (S11c): the check writes 「12月12日 10:00 开始 · 12月19日 20:00 截止」.
      : t(facts.check ? 'pubCheck.period' : 'publishing.sectionLine.period',
        { start: when(form.startAt!), end: when(form.endAt!) })

    const prize = facts.rewardMethod !== 'PLATFORM' && facts.rewardMethod !== 'SPONSOR_CASH'
    const tiers = form.tiers.filter((tier) => tier.fromScore.trim() !== '' && tier.toScore.trim() !== '')
    const count = prize ? form.maxWinners.trim() : form.budgetCap.trim()
    const untouched = tiers.length === 0 && count === '' && form.prizeName.trim() === ''
    const rewardUnset = [untouched && t('publishing.sectionLine.method'), tiers.length === 0 && t('publishing.sectionLine.tiers'),
      // Board S11: an untouched reward still asks 「份数」, the board's default being a prize.
      count === '' && !facts.noLimitWhenEmpty
        && (prize || untouched ? t('publishing.sectionLine.copies') : t('publishing.sectionLine.budget'))]
      .filter((part): part is string => !!part)
    const reward = rewardUnset.length > 0 ? t('publishing.sectionLine.notSet', { items: join(rewardUnset) })
      : joinDots([
        t(`publishing.sectionLine.methods.${facts.rewardMethod}`, { defaultValue: facts.rewardMethod }),
        // S-4: a tier that gives nothing is left out; a single score is one number (「4 分得 50 学分」, S11).
        ...tiers.filter((tier) => Number(tier.reward || '0') > 0).map((tier) => t(prize ? 'publishing.sectionLine.tier'
          : 'publishing.sectionLine.tierAmount', { range: scoreRange(tier.fromScore, tier.toScore),
          reward: prize ? t(facts.worth ? 'publishing.sectionLine.prizeWorth' : 'publishing.sectionLine.prizeOne', {
            prize: form.prizeName.trim() || t('publishing.sectionLine.prize'), amount: formatKudos(tier.reward || '0') })
            : formatKudos(tier.reward || '0') })),
        count === '' ? t(prize ? 'pubCheck.copiesNoLimit' : 'pubCheck.budgetNoLimit')
          : prize ? t('publishing.sectionLine.copiesOf', { count: Number(count) })
            : t('publishing.sectionLine.budgetOf', { budget: formatKudos(count) }),
        // P29b (S11c): the check's reward line carries 「共 30 份」, where 「奖励最多 … × 30 份」 below comes from.
        ...(!prize && facts.check && form.maxWinners.trim() !== ''
          ? [t('publishing.sectionLine.copiesOf', { count: Number(form.maxWinners) })] : []),
      ])

    const gain = facts.node
      ? t(facts.waiting != null ? 'publishing.sectionLine.lightsWaiting' : 'publishing.sectionLine.lights', {
        tree: pickText(facts.node.tree, lang, facts.node.original).text,
        node: pickText(facts.node.name, lang, facts.node.original).text,
        waiting: facts.waiting?.toLocaleString(lang) })
      : t('publishing.sectionLine.noNode')

    // P29b (S11, S11c, S12; one rule for both boards): without other conditions, 「所有学者」, followed by the countries
    // when they are not 全球 (「所有学者 · 居住的国家或地区：日本、中国」, S12); with any, 「按条件 N 条：居住在日本或中国 · 20–45 岁」
    // (S11c), the countries being one of the N unless they are 全球, which adds nothing and is never printed.
    const regionNames = form.regions.includes('GLOBAL') ? [] : facts.regionNames ?? []
    const conditionItems = facts.conditions.map(facts.conditionLine)
    // IP-REGION: said after the audience, as it narrows whom the countries let in.
    const strict = form.regionsByAddress && addressCounts(form.audience, form.regions)
      ? [t('publishing.sectionLine.byAddress')] : []
    // 需求方 2026-12-15: 「所有用中文的学者」 / 「… · 用中文的学者」 unless it offers all three (none known: as before).
    const spoken = audienceLanguages.named(seenInLanguages(form, facts.missing, facts.baseLanguage))
    const audience = form.audience === 'INVITED' ? t('publishing.audience.scopes.INVITED')
      : conditionItems.length === 0
        ? joinDots([spoken ? t('publishing.sectionLine.everyoneUsing', { languages: spoken }) : t('publishing.sectionLine.everyone'),
          ...(regionNames.length > 0 ? [t('publishing.sectionLine.regions', { regions: facts.regions })] : [])])
        : t('publishing.sectionLine.byConditions', { count: conditionItems.length + (regionNames.length > 0 ? 1 : 0),
          items: joinDots([...(regionNames.length > 0 ? [t('publishing.sectionLine.livesIn', { regions:
            regionNames.length === 1 ? regionNames[0] : `${regionNames.slice(0, -1).join(t('rows.publication.itemsJoin'))}${
              t('publishing.sectionLine.regionsOr')}${regionNames[regionNames.length - 1]}` })] : []),
          ...conditionItems, ...(spoken ? [t('publishing.sectionLine.takersUsing', { languages: spoken })] : [])]) })
    // S11q (PUB-LINK-ONLY): only by QR code or link says so first.
    const placed = form.placement === 'LINK_ONLY'
      ? joinDots([t('publishing.audience.places.LINK_ONLY'), audience, ...strict]) : joinDots([audience, ...strict])

    const share = joinDots([form.referralEnabled ? t('publishing.sectionLine.referralOn') : t('publishing.sectionLine.referralOff'),
      facts.sharedVideo ? t('publishing.sectionLine.sharedOn') : t('publishing.sectionLine.sharedOff')])

    const fees = facts.billable === null ? null
      : facts.billable.length === 0 ? t('publishing.sectionLine.noBillable')
        : t(facts.charged ? 'publishing.sectionLine.billable' : 'publishing.sectionLine.billableNotYet',
          { count: facts.billable.length, items: join(facts.billable) })

    return { quiz, name, time, reward, gain, audience: placed, share, fees, check: null }
  }
}
