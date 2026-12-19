// Where Chinese and Japanese short lines may break (需求方 2026-12-19: 「わかりにく／い良い製品」「招／く」「愿／意来店」).
// BudouX (Apache-2.0) cuts a text into phrases; these rules make its cuts fit for headings, titles, buttons and labels:
// no phrase of one character on its own, so no line can hold a single character. The /biz/ build, the two SPAs (their
// `qb/phrases.ts`) and the e2e check all use these rules; BudouX itself is loaded by each of them.

/** A Han, kana or prolonged-sound character (not the middle dot 「・」, which is punctuation): the ones a line must not be broken between except at a phrase boundary. */
export const CJK_CHAR = /[\u3005\u3040-\u30fa\u30fc-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uff66-\uff9f]/u

/** Whether a text has Chinese or Japanese in it. */
export function hasCjk(text) {
  return CJK_CHAR.test(text)
}

/** The languages these rules know; every other language breaks as the browser does. */
export function phraseLanguage(language) {
  const code = String(language ?? '').toLowerCase()
  if (code.startsWith('ja')) return 'ja'
  if (code.startsWith('zh')) return 'zh'
  return null
}

// Chinese one-character words that lead what follows (prepositions, conjunctions, demonstratives): they go with the
// next phrase, so 「体验树|与路径」, not 「体验树与|路径」. Every other single character goes with the phrase before it
// (的、了、来、树…).
const ZH_LEADS = new Set([...'与和跟及或在对把被从向给为以将让由每各这那该此'])

/**
 * The product's own words (docs/quizbuks/glossary.md), never broken inside: BudouX does not know them (「发起｜方」).
 * Callers add the brand's names in each language (the brand profile, Q54/Q61).
 */
export const KEEP_WORDS = Object.freeze({
  zh: ['发起方', '学者', '学分', '运营商', '知识问答', '调查问卷', '知识结构图', '知识树', '层级树', '技能树', '体验树',
    '成就', '证书', '核实页', '领奖码', '待领奖', '平台费', '赠送额度', '扫一扫', '视频提供方'],
  ja: ['主催者', '学者', 'クドス', 'クイズ', 'アンケート', '運営パートナー', '知識マップ', '実績', '証明書', '確認ページ',
    '引き換えパス'],
})

const cjkCount = (text) => [...text].filter((c) => CJK_CHAR.test(c)).length

/**
 * BudouX's phrases of `text`, joined where one of them has a single Chinese or Japanese character (and nothing else
 * but punctuation or spaces). Japanese joins it to the phrase before (its particles follow); Chinese to the phrase
 * after for the words in ZH_LEADS, else to the one before; the first phrase always to the one after. The phrases
 * still make up `text` exactly.
 */
export function mergePhrases(phrases, language) {
  const lang = phraseLanguage(language)
  const list = [...phrases]
  const out = []
  for (let k = 0; k < list.length; k++) {
    const phrase = list[k]
    // Punctuation and spaces alone go with the phrase before them (「よう｜に｜、」 → 「ように、」).
    if (out.length > 0 && !/[\p{L}\p{N}]/u.test(phrase)) {
      out[out.length - 1] += phrase
      continue
    }
    if (cjkCount(phrase) !== 1) {
      out.push(phrase)
      continue
    }
    const leads = lang === 'zh' && ZH_LEADS.has(phrase.trim()[0])
    if (k + 1 < list.length && (out.length === 0 || leads)) {
      list[k + 1] = phrase + list[k + 1]
    } else if (out.length > 0) {
      out[out.length - 1] += phrase
    } else {
      out.push(phrase)
    }
  }
  return out
}

/**
 * Joins phrases so that no boundary falls inside one of `words` (KEEP_WORDS of the language and the caller's), and a
 * lead of at most two Latin letters or digits with no Chinese or Japanese (「1 」「AI」) stays with the phrase after it.
 */
export function keepTogether(phrases, words) {
  const text = phrases.join('')
  const inside = new Set()
  for (const word of words) {
    if (!word) continue
    for (let at = text.indexOf(word); at >= 0; at = text.indexOf(word, at + 1)) {
      for (let k = at + 1; k < at + word.length; k++) inside.add(k)
    }
  }
  const out = []
  let at = 0
  let joinNext = false
  for (const phrase of phrases) {
    if (out.length > 0 && (joinNext || inside.has(at))) out[out.length - 1] += phrase
    else out.push(phrase)
    at += phrase.length
    const last = out[out.length - 1]
    joinNext = cjkCount(last) === 0 && last.trim().length <= 2
  }
  return out
}

/** A phrase of at least this many Chinese or Japanese characters is split further when a finer parser is given. */
export const LONG_PHRASE = 9

/**
 * The phrases for a line: BudouX's, kept together (keepTogether), then merged (mergePhrases). With `fine` (a parser of
 * words, as BudouX's Japanese word model; the business site has it at build time, the apps do not) a phrase of
 * LONG_PHRASE or more characters, wider than many a title's line, is cut into its words by the same rules
 * (「テックツリーのように、」 → 「テックツリーの｜ように、」), so it does not break just anywhere.
 */
export function linePhrases(phrases, language, words = [], fine = undefined) {
  const lang = phraseLanguage(language)
  const keep = [...(KEEP_WORDS[lang] ?? []), ...words]
  const kept = mergePhrases(keepTogether(phrases, keep), language)
  if (!fine) return noLeadingPunctuation(kept)
  return noLeadingPunctuation(kept.flatMap((phrase) => cjkCount(phrase) >= LONG_PHRASE
    ? mergePhrases(keepTogether(fine.parse(phrase), keep), language)
    : [phrase]))
}

/** Punctuation that may not begin a line (the middle dot, commas, stops, closing brackets). */
const NO_START = /^[・、。，．,.!?！？：；:;」』）)\]】〉》〕]+/u

/** Moves the punctuation a phrase begins with to the end of the phrase before (「テレビ・ラジオ｜・新聞」 → 「テレビ・ラジオ・｜新聞」). */
function noLeadingPunctuation(phrases) {
  const out = []
  for (const phrase of phrases) {
    const lead = out.length > 0 ? phrase.match(NO_START)?.[0] : undefined
    if (lead) {
      out[out.length - 1] += lead
      if (phrase.length > lead.length) out.push(phrase.slice(lead.length))
    } else {
      out.push(phrase)
    }
  }
  return out
}

/** The offsets in `text` where a line may break between phrases (after each phrase but the last). */
export function phraseBoundaries(phrases) {
  const ends = []
  let at = 0
  for (const phrase of phrases.slice(0, -1)) {
    at += phrase.length
    ends.push(at)
  }
  return ends
}
