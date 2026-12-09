import { addMessages } from '@jabiz/client'
import { APP } from '../messages'
import { BRAND } from '../qb/brand'

/**
 * The texts of a way of being paid (T1, boards ⑯c ⑯d ⑯e ⑯f; the Chinese are the boards' words), part of the app's
 * namespace `app` under `kudosMethod`. The page's title and the figures' labels are `kudosPage`'s (the same words as
 * ⑯'s rows). `{{amount}}` is written by `formatKudos` ("50 学分"); `{{cash}}` is the cash in hand ("¥500", the reward's
 * number: a cash reward is as many yen as it is worth in Kudos).
 */
const en = {
  kudosMethod: {
    earned: 'Earned',
    note: {
      PLATFORM: 'Kudos paid by the platform stay here. New ones are held for a few days, then they can go to the bank.',
      SPONSOR_CASH: `The Sponsor pays you the cash themselves, not through ${BRAND.names.en}. Once you have it, press "Confirm received" and the Sponsor's side is settled.`,
      OFFLINE_REDEEM: "Show the prize code at the Sponsor's shop; when the staff hand it over it is collected. Each prize has a date to collect it by.",
      DIGITAL_PRIZE: 'The Sponsor sends digital prizes (codes, download links and so on); once sent, you also see them in your notifications.',
    },
    list: 'Which rewards',
    empty: {
      PLATFORM: 'No Kudos paid by the platform yet',
      SPONSOR_CASH: 'No cash rewards from Sponsors yet',
      OFFLINE_REDEEM: 'No prizes to collect at a shop yet',
      DIGITAL_PRIZE: 'No digital prizes yet',
    },
    emptyWhen: 'Pass a quiz with this kind of reward and it is recorded here.',
    platform: {
      HELD: '{{amount}} · Held, can be paid out from {{date}}',
      HELD_OPEN: '{{amount}} · Held while a payment is checked',
      TRANSFERABLE: '{{amount}} · Can be paid out',
      HERE: '{{amount}} · Here',
      TRANSFERRED: '{{amount}} · Paid out',
      PENDING: '{{amount}} · Waiting for the Sponsor to pay',
    },
    cash: {
      OWED: 'To receive {{cash}} (worth {{amount}}) ·',
      // Kept on one line, so the row breaks before the code rather than inside it (⑯d).
      OWED_CODE: 'code {{code}}',
      CONFIRMED: 'Received {{cash}} (worth {{amount}})',
      DISPUTED: '{{cash}} (worth {{amount}}) · Reported',
      VOID: '{{cash}} (worth {{amount}}) · Cancelled',
    },
    confirm: 'Confirm received',
    confirmed: 'Confirmed: you received it.',
    worth: '{{name}} · worth {{amount}}',
    worthOnly: 'Worth {{amount}}',
    redeem: {
      daysLeft_one: '{{count}} day left',
      daysLeft_other: '{{count}} days left',
      lastDay: 'Last day today',
      CLAIMED: 'Waiting for the staff',
      collectedOn: 'Collected {{date}}',
      REDEEMED: 'Collected',
      expiredOn: 'Expired {{date}}, not collected',
      EXPIRED: 'Expired, not collected',
      VOID: 'Cancelled',
    },
    code: 'Prize code',
    sponsorNote: 'Note from the Sponsor: {{note}}',
    digital: {
      DUE: 'Waiting for the Sponsor to send it',
      DELIVERED: 'Sent',
      CONFIRMED: 'Received',
      DISPUTED: 'Reported',
      OVERDUE: 'Overdue',
      VOID: 'Cancelled',
    },
  },
}

const zh: typeof en = {
  kudosMethod: {
    earned: '获得',
    note: {
      PLATFORM: '平台支付的学分留在这里。新到的先保留几天，然后可以转到银行。',
      SPONSOR_CASH: `现金由发起方直接付给你，不经过${BRAND.names.zh}。收到后按"确认收到"，发起方那边就结清了。`,
      OFFLINE_REDEEM: '到发起方的店里出示领奖码，店员交给你就算领了。每份奖品有领取期限。',
      DIGITAL_PRIZE: '电子奖品由发起方发来（兑换码、下载链接等），发来后在通知里也能看到。',
    },
    list: '哪些奖励',
    empty: {
      PLATFORM: '还没有平台支付学分的奖励',
      SPONSOR_CASH: '还没有发起方直接付现金的奖励',
      OFFLINE_REDEEM: '还没有到店兑换的奖品',
      DIGITAL_PRIZE: '还没有电子奖品',
    },
    emptyWhen: '答这种奖励的知识问答合格，就会记在这里',
    platform: {
      HELD: '{{amount}} · 保留中，{{date}}起可转',
      HELD_OPEN: '{{amount}} · 保留中，付款核查结束后可转',
      TRANSFERABLE: '{{amount}} · 可转出',
      HERE: '{{amount}} · 在这里',
      TRANSFERRED: '{{amount}} · 已转出',
      PENDING: '{{amount}} · 等发起方付款',
    },
    cash: {
      OWED: '待收 {{cash}}（值 {{amount}}）·',
      OWED_CODE: '编码 {{code}}',
      CONFIRMED: '已收到 {{cash}}（值 {{amount}}）',
      DISPUTED: '{{cash}}（值 {{amount}}）· 已反馈',
      VOID: '{{cash}}（值 {{amount}}）· 已作废',
    },
    confirm: '确认收到',
    confirmed: '已确认收到。',
    worth: '{{name}} · 值 {{amount}}',
    worthOnly: '值 {{amount}}',
    redeem: {
      daysLeft_one: '还剩 {{count}} 天',
      daysLeft_other: '还剩 {{count}} 天',
      lastDay: '今天是最后一天',
      CLAIMED: '等店员确认',
      collectedOn: '{{date}}已领',
      REDEEMED: '已领',
      expiredOn: '{{date}}过期，没领',
      EXPIRED: '已过期，没领',
      VOID: '已作废',
    },
    code: '领奖码',
    sponsorNote: '发起方附注：{{note}}',
    digital: {
      DUE: '等发起方发来',
      DELIVERED: '已发来',
      CONFIRMED: '已收到',
      DISPUTED: '已反馈',
      OVERDUE: '发起方逾期未发',
      VOID: '已作废',
    },
  },
}

const ja: typeof en = {
  kudosMethod: {
    earned: '獲得',
    note: {
      PLATFORM: 'プラットフォームが支払うクドスはここに残ります。新しいものは数日保留され、その後銀行に送金できます。',
      SPONSOR_CASH: `現金は主催者から直接受け取ります。${BRAND.names.ja}は経由しません。受け取ったら「受け取りを確認」を押すと、主催者側の精算が済みます。`,
      OFFLINE_REDEEM: '主催者のお店で引換コードを見せ、スタッフから受け取れば引き換え済みです。景品には引き換え期限があります。',
      DIGITAL_PRIZE: 'デジタル景品は主催者から送られます（引換コード、ダウンロードリンクなど）。送られると通知でも確認できます。',
    },
    list: 'どの報酬か',
    empty: {
      PLATFORM: 'プラットフォームが支払うクドスはまだありません',
      SPONSOR_CASH: '主催者から現金で受け取る報酬はまだありません',
      OFFLINE_REDEEM: '店舗で受け取る賞品はまだありません',
      DIGITAL_PRIZE: 'デジタル賞品はまだありません',
    },
    emptyWhen: 'この種類の報酬のクイズに合格すると、ここに記録されます',
    platform: {
      HELD: '{{amount}} · 保留中、{{date}}から送金できます',
      HELD_OPEN: '{{amount}} · 保留中、支払いの確認が終わると送金できます',
      TRANSFERABLE: '{{amount}} · 送金できます',
      HERE: '{{amount}} · ここにあります',
      TRANSFERRED: '{{amount}} · 送金済み',
      PENDING: '{{amount}} · 主催者の支払い待ち',
    },
    cash: {
      OWED: '受け取り待ち {{cash}}（{{amount}} 相当）·',
      OWED_CODE: 'コード {{code}}',
      CONFIRMED: '受け取り済み {{cash}}（{{amount}} 相当）',
      DISPUTED: '{{cash}}（{{amount}} 相当）· 報告済み',
      VOID: '{{cash}}（{{amount}} 相当）· 取り消し',
    },
    confirm: '受け取りを確認',
    confirmed: '受け取りを確認しました。',
    worth: '{{name}} · {{amount}} 相当',
    worthOnly: '{{amount}} 相当',
    redeem: {
      daysLeft_one: 'あと {{count}} 日',
      daysLeft_other: 'あと {{count}} 日',
      lastDay: '今日が最終日',
      CLAIMED: 'スタッフの確認待ち',
      collectedOn: '{{date}}に引き換え済み',
      REDEEMED: '引き換え済み',
      expiredOn: '{{date}}に期限切れ、未引き換え',
      EXPIRED: '期限切れ、未引き換え',
      VOID: '取り消し',
    },
    code: '引換コード',
    sponsorNote: '主催者からのメモ：{{note}}',
    digital: {
      DUE: '主催者からの送付待ち',
      DELIVERED: '送付済み',
      CONFIRMED: '受け取り済み',
      DISPUTED: '報告済み',
      OVERDUE: '主催者の送付遅れ',
      VOID: '取り消し',
    },
  },
}

export const kudosMethodMessages = { en, zh, ja }

addMessages(APP, kudosMethodMessages)
