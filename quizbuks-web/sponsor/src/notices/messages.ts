import { addMessages } from '@jabiz/client'
import { SPONSOR } from '../messages'

/*
 * The texts of the platform's messages to the Sponsor ("Platform messages" under the name, S1), part of the console's
 * namespace `sponsor`. The Sponsor's own notices to their Takers have theirs in `scholars/notices/messages.ts`.
 */
const en = {
  notices: {
    inbox: {
      empty: 'Nothing in your inbox.',
      unread: 'Unread',
      open: 'Read',
      close: 'Close',
      until: 'Until {{time}}',
      openCash: 'Open the cash rewards',
      openRedeem: 'Open the prizes page',
      openAssets: 'Open the asset library',
      openVerification: 'Open the company verification',
    },
  },
}

type Texts = typeof en

const zh: Texts = {
  notices: {
    inbox: {
      empty: '收件箱是空的。',
      unread: '未读',
      open: '阅读',
      close: '收起',
      until: '至 {{time}}',
      openCash: '打开现金奖励',
      openRedeem: '打开奖品领取页',
      openAssets: '打开素材库',
      openVerification: '打开企业认证',
    },
  },
}

const ja: Texts = {
  notices: {
    inbox: {
      empty: '受信箱は空です。',
      unread: '未読',
      open: '読む',
      close: '閉じる',
      until: '{{time}} まで',
      openCash: '現金報酬を開く',
      openRedeem: '賞品の引き換えページを開く',
      openAssets: '素材ライブラリを開く',
      openVerification: '企業認証を開く',
    },
  },
}

export const noticesMessages = { en, zh, ja }

addMessages(SPONSOR, noticesMessages)
