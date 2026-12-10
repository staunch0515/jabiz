import { addMessages } from '@jabiz/client'
import { SPONSOR } from '../../messages'

/**
 * The conversations' texts (Q119e, board S18; Q82 before it), part of the Sponsor app's namespace `sponsor`. The
 * Chinese ones are the board's. The server words the rules a reply breaks (`QB_CONVERSATION_*`).
 */
const en = {
  conversations: {
    title: 'Takers',
    intro: 'People who took your quizzes: the prizes they claim, the questions they ask, the notices you send them.',
    listLabel: 'Conversations',
    filtersLabel: 'Which conversations',
    open: 'Open',
    openCount: 'Open {{count}}',
    closed: 'Closed',
    empty: 'No Taker has written to you yet',
    emptyClosed: 'No closed conversations',
    taker: 'A Taker',
    you: 'You',
    youPrefix: 'You: ',
    yesterday: 'Yesterday',
    yesterdayAt: 'Yesterday {{time}}',
    threadLabel: 'Conversation with {{name}}',
    asked: 'Asked after taking “{{publication}}”',
    askedIssue: 'Asked after taking “{{publication}}”, {{issue}}',
    passedScore: 'passed, {{score}} points',
    failedScore: 'not passed, {{score}} points',
    score: '{{score}} points',
    close: 'Close conversation',
    closedDone: 'The conversation is closed.',
    messages: 'Messages',
    erased: 'This message was deleted with its writer\'s account.',
    reply: 'Reply to {{name}}',
    hint: 'Plain text only: no web addresses or contact details',
    note: 'The Taker sees your reply in the app\'s notifications. A conversation closes by itself after 90 days without new messages.',
    send: 'Send',
    failed: 'Couldn\'t load the conversations.',
    retry: 'Try again',
  },
}

type Texts = typeof en

const zh: Texts = {
  conversations: {
    title: '学者',
    intro: '答过你的知识问答的人：他们领的奖、问的问题、你发给他们的通知。',
    listLabel: '对话',
    filtersLabel: '哪些对话',
    open: '进行中',
    openCount: '进行中 {{count}}',
    closed: '已关闭',
    empty: '还没有学者找你',
    emptyClosed: '没有已关闭的对话',
    taker: '学者',
    you: '你',
    youPrefix: '你：',
    yesterday: '昨天',
    yesterdayAt: '昨天 {{time}}',
    threadLabel: '和{{name}}的对话',
    asked: '答「{{publication}}」时问的',
    askedIssue: '答「{{publication}}」{{issue}}时问的',
    passedScore: '合格 {{score}} 分',
    failedScore: '未合格 {{score}} 分',
    score: '{{score}} 分',
    close: '关闭对话',
    closedDone: '对话已关闭。',
    messages: '消息',
    erased: '该消息已随发送人的账户删除。',
    reply: '回复{{name}}',
    hint: '纯文字，不能写网址或联系方式',
    note: '学者会在 App 的通知里看到你的回复。90 天没有新消息会自动关闭。',
    send: '发送',
    failed: '对话没有加载出来。',
    retry: '重试',
  },
}

const ja: Texts = {
  conversations: {
    title: 'テイカー',
    intro: 'あなたのクイズに答えた人：受け取る賞品、寄せられた質問、あなたが送るお知らせ。',
    listLabel: 'やり取り',
    filtersLabel: '表示するやり取り',
    open: '進行中',
    openCount: '進行中 {{count}}',
    closed: '終了',
    empty: 'まだテイカーからのメッセージはありません',
    emptyClosed: '終了したやり取りはありません',
    taker: 'テイカー',
    you: 'あなた',
    youPrefix: 'あなた：',
    yesterday: '昨日',
    yesterdayAt: '昨日 {{time}}',
    threadLabel: '{{name}}さんとのやり取り',
    asked: '「{{publication}}」に回答したときの質問',
    askedIssue: '「{{publication}}」{{issue}}に回答したときの質問',
    passedScore: '合格 {{score}} 点',
    failedScore: '不合格 {{score}} 点',
    score: '{{score}} 点',
    close: 'やり取りを終了',
    closedDone: 'やり取りを終了しました。',
    messages: 'メッセージ',
    erased: 'このメッセージは送信者のアカウントとともに削除されました。',
    reply: '{{name}}さんに返信',
    hint: 'テキストのみ。URLや連絡先は書けません',
    note: 'テイカーにはアプリの通知で返信が届きます。新しいメッセージが 90 日ないと自動で終了します。',
    send: '送信',
    failed: 'やり取りを読み込めませんでした。',
    retry: '再試行',
  },
}

export const conversationsMessages = { en, zh, ja }

addMessages(SPONSOR, conversationsMessages)
