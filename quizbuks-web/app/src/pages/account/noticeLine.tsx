import type { ReactNode } from 'react'

/**
 * The notices whose figures board ㉖b writes in bold ("你还有 **120 平台支付学分**和 **1 份待领的奖品**。…"), by code, to the
 * name of their template in `set.deletion.noticeLines`. A notice comes as the server's sentence only (code and
 * message, D62): the page bolds it by matching it to its own copy of that sentence with the figures marked `<b>…</b>`
 * (the copies are the server's messages word for word: `settings.test.tsx` checks them).
 */
export const NOTICE_LINES: Record<string, string> = {
  'qb.kudos-left': 'kudosLeft',
  'qb.kudos-and-rewards-left': 'kudosAndRewardsLeft',
}

const TOKEN = /(<b>|<\/b>|\{\w+\})/

/**
 * The server's sentence with the template's marked parts in bold; the sentence as it is when it does not read as the
 * template (a wording changed on one side only: never a wrong figure, only no bold).
 */
export function emphasized(message: string, template: string | undefined): ReactNode {
  if (!template) return message
  const tokens = template.split(TOKEN).filter((token) => token !== '')
  const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const pattern = tokens.map((token) => token === '<b>' || token === '</b>' ? ''
    : /^\{\w+\}$/.test(token) ? '(.+?)' : literal(token)).join('')
  const match = new RegExp(`^${pattern}$`, 's').exec(message)
  if (!match) return message
  const values = match.slice(1)
  const parts: ReactNode[] = []
  let bold = false
  let run = ''
  let next = 0
  const flush = () => {
    if (run) parts.push(bold ? <b key={parts.length}>{run}</b> : run)
    run = ''
  }
  for (const token of tokens) {
    if (token === '<b>' || token === '</b>') {
      flush()
      bold = token === '<b>'
    } else {
      run += /^\{\w+\}$/.test(token) ? values[next++] : token
    }
  }
  flush()
  return <>{parts}</>
}
