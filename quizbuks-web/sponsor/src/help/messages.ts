import { addMessages } from '@jabiz/client'
import { SPONSOR } from '../messages'

/** The help panel's texts (F-C10c), part of the Sponsor pages' namespace; the conversation's are shared (`qb`). */
const en = {
  helpPanel: {
    open: 'Help',
    openThread: 'Open the conversation',
    ask: 'Ask a question',
    example: 'For example: how do Takers claim a prize in store?',
    note: 'The AI answers first, and adds help articles where it cannot.',
    center: 'Open the help centre',
  },
}

type Texts = typeof en

const zh: Texts = {
  helpPanel: {
    open: '帮助',
    openThread: '查看对话',
    ask: '问一个问题',
    example: '例如：怎样让学者到店领奖？',
    note: 'AI 先回答，答不了的附上帮助文章。',
    center: '打开帮助中心',
  },
}

const ja: Texts = {
  helpPanel: {
    open: 'ヘルプ',
    openThread: '会話を開く',
    ask: '質問する',
    example: '例：テイカーに店頭で賞品を受け取ってもらうには？',
    note: 'まず AI が答え、答えられないときはヘルプ記事を添えます。',
    center: 'ヘルプセンターを開く',
  },
}

export const helpPanelMessages = { en, zh, ja }

addMessages(SPONSOR, helpPanelMessages)
