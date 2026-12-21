import type { Condition, GraphNode } from '../qb/tree/states'
import type { I18nText } from '../qb/legal'

/*
 * Becoming someone's pure reckoning (Q123a), so the boards' words can be checked without a page.
 */

/** A video's length in whole minutes as the sentence says it ("看一段 2 分钟的视频": 2:10 is 2); at least 1. */
export function wholeMinutes(seconds: number | null | undefined): number | null {
  if (seconds == null || !Number.isFinite(seconds) || seconds <= 0) return null
  return Math.max(1, Math.round(seconds / 60))
}

/** How many questions a taker answers: the picked ones, else all. */
export function questionsAnswered(publication: { questionCount: number; pickCount: number | null }): number {
  return publication.pickCount ?? publication.questionCount
}

/**
 * How many right answers pass (board ㊹2 「答对 M 题合格」): every question worth the same (the full score shared out
 * evenly over the questions answered), the pass mark in questions, rounded up; null when the points are not even.
 */
export function rightToPass(publication: { questionCount: number; pickCount: number | null; fullScore: number
  passScore: number }): number | null {
  const count = questionsAnswered(publication)
  if (count <= 0 || publication.fullScore <= 0 || publication.fullScore % count !== 0) return null
  return Math.min(count, Math.ceil(publication.passScore / (publication.fullScore / count)))
}

/** The condition's top-level summary (㉕ "3 条满足 2 条"): how many items, and how many must hold. */
export type ConditionSummary = { kind: 'all' | 'any' | 'atLeast'; total: number; n: number }

export function summaryOf(condition: Condition): ConditionSummary {
  if ('op' in condition) {
    const total = condition.items.length
    if (condition.op === 'ALL') return { kind: 'all', total, n: total }
    if (condition.op === 'ANY') return { kind: 'any', total, n: 1 }
    return { kind: 'atLeast', total, n: condition.op === 'AT_LEAST' ? condition.n : total }
  }
  return { kind: 'all', total: 1, n: 1 }
}

/** One line of the gate card (㉕): a node to light (before answering, or not), an achievement, or a pass of its quiz. */
export type ConditionLine =
  | { kind: 'node'; name: I18nText | null; lit: boolean; beforeAnswer: boolean }
  | { kind: 'achievement'; name: I18nText | null; lit: boolean; beforeAnswer: boolean }
  | { kind: 'passed'; lit: boolean }

/**
 * The lines of a node's condition, flattened one level (the boards draw the top-level items; a nested group shows its
 * items in turn): a referenced node lit or not as the server resolved it, an achievement held or not, and the pass.
 */
export function conditionLines(node: GraphNode): ConditionLine[] {
  const lines: ConditionLine[] = []
  const walk = (condition: Condition) => {
    if ('op' in condition) {
      condition.items.forEach(walk)
      return
    }
    if ('node' in condition) {
      const ref = node.refs.find((r) => r.node === condition.node)
      lines.push({ kind: 'node', name: ref?.name ?? null, lit: ref?.lit ?? false, beforeAnswer: !!condition.beforeAnswer })
    } else if ('achievement' in condition) {
      const ref = node.achievements.find((a) => a.achievement === condition.achievement)
      lines.push({ kind: 'achievement', name: ref?.name ?? null, lit: ref?.held ?? false,
        beforeAnswer: !!condition.beforeAnswer })
    } else {
      lines.push({ kind: 'passed', lit: node.lit })
    }
  }
  walk(node.condition)
  return lines
}

/** "今天 13:40" when it was today (the device's day), else the month and day with the time. */
export function litWhen(value: string | null, language: string, now: Date, today: (time: string) => string): string {
  if (!value) return ''
  const when = new Date(value)
  if (Number.isNaN(when.getTime())) return ''
  const time = new Intl.DateTimeFormat(language, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(when)
  const sameDay = when.getFullYear() === now.getFullYear() && when.getMonth() === now.getMonth()
    && when.getDate() === now.getDate()
  if (sameDay) return today(time)
  return new Intl.DateTimeFormat(language, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
    hourCycle: 'h23' }).format(when)
}
