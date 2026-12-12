import { addMessages } from '@jabiz/client'
import { APP } from '../messages'
import { BRAND } from '../qb/brand'

/**
 * The texts of the Kudos page (T1, boards ⑯ ⑯b; the Chinese are the boards' words), part of the app's namespace `app`
 * under `kudosPage`. Amounts are written by `formatKudos` or as bare numbers beside the unit, as the boards do.
 */
const en = {
  kudosPage: {
    total: 'All rewards in Kudos',
    rewards_one: '{{count}} reward',
    rewards_other: '{{count}} rewards',
    totalEmpty: 'Pass a quiz and its reward is counted here in Kudos',
    settledLine: 'Settled {{settled}} · Still owed {{owed}}',
    methods: {
      PLATFORM: 'Kudos paid by the platform',
      SPONSOR_CASH: 'Cash from the Sponsor',
      OFFLINE_REDEEM: 'In-store prize',
      DIGITAL_PRIZE: 'Digital prize',
    },
    earned: 'Earned {{amount}}',
    settledBy: { PLATFORM: 'Paid out', SPONSOR_CASH: 'Received', OFFLINE_REDEEM: 'Collected', DIGITAL_PRIZE: 'Received' },
    owedBy: { PLATFORM: 'Here', SPONSOR_CASH: 'To receive', OFFLINE_REDEEM: 'To collect', DIGITAL_PRIZE: 'To be sent' },
    none: 'None yet',
    open: 'Details of {{method}}',
    transferable: 'Can be paid out {{amount}}',
    held: 'Held {{amount}}',
    heldWhy: 'new rewards are held for a few days',
    heldFrom: 'new rewards are held for a few days, can be paid out from {{date}}',
    payout: 'Pay out {{amount}} Kudos to the bank',
    hint: `Every reward is counted in Kudos. Only Kudos paid by ${BRAND.names.en} stay here and can go to the bank; cash, in-store prizes and digital prizes are settled with the Sponsor.`,
    hintClosed: `Every reward is counted in Kudos. Only Kudos paid by ${BRAND.names.en} can be paid out, and paying out is not open yet; cash, in-store prizes and digital prizes are settled with the Sponsor.`,
    notOpen: {
      title: "Payouts aren't open yet",
      description: `Only Kudos paid by ${BRAND.names.en} can be paid out. We'll let you know when they open.`,
    },
    method: {
      title: 'How you are paid',
      bank: 'Pay out to {{bank}} ending {{last4}}',
      bankOnly: 'Pay out to {{bank}}',
      stripe: 'Pay out to your Stripe account',
      none: 'Not set up yet; set it up to pay out to the bank',
    },
    records: {
      title: 'Records of Kudos paid by the platform',
      show: 'Show',
      all: 'All',
      rewards: 'Rewards',
      transfers: 'Payouts',
      arrived: 'Received {{date}}',
      waiting: 'waiting for the Sponsor to pay',
      transferTo: 'To {{bank}} ending {{last4}}',
      transferToBank: 'To {{bank}}',
      transferStripe: 'To your Stripe account',
      entryFee: 'Entry fee',
      statuses: { COMPLETED: 'Completed', PROCESSING: 'Processing', FAILED: 'Did not go through, returned', REVERSED: 'Reversed, returned' },
      empty: 'No records yet. Pass a quiz and there will be.',
      scroll: 'Scroll down for earlier records',
    },
  },
}

const zh: typeof en = {
  kudosPage: {
    total: '全部奖励折合',
    rewards_one: '奖励 {{count}} 份',
    rewards_other: '奖励 {{count}} 份',
    totalEmpty: '答题合格，奖励会折合成学分记在这里',
    settledLine: '已兑现 {{settled}} · 待兑现 {{owed}}',
    methods: {
      PLATFORM: '平台支付学分',
      SPONSOR_CASH: '发起方直接付现金',
      OFFLINE_REDEEM: '到店兑换奖品',
      DIGITAL_PRIZE: '电子奖品',
    },
    earned: '获得 {{amount}}',
    settledBy: { PLATFORM: '已转出', SPONSOR_CASH: '已收到', OFFLINE_REDEEM: '已领取', DIGITAL_PRIZE: '已收到' },
    owedBy: { PLATFORM: '在这里', SPONSOR_CASH: '待收', OFFLINE_REDEEM: '待领取', DIGITAL_PRIZE: '待发来' },
    none: '暂无',
    open: '{{method}}的明细',
    transferable: '可转出 {{amount}}',
    held: '保留中 {{amount}}',
    heldWhy: '新到的奖励先保留几天',
    heldFrom: '新到的奖励先保留几天，{{date}}起可转',
    payout: '转出 {{amount}} 学分到银行',
    hint: '每份奖励都折合成学分。只有平台支付的学分留在这里、可以转到银行；现金、到店兑换和电子奖品在发起方那里兑现。',
    hintClosed: '每份奖励都折合成学分。只有平台支付学分能转出，转出暂未开放；现金、到店兑换和电子奖品在发起方那里兑现。',
    notOpen: {
      title: '转出暂未开放',
      description: '只有平台支付学分能转出。开放后会通知你。',
    },
    method: {
      title: '收款方式',
      bank: '转到{{bank}} 尾号 {{last4}}',
      bankOnly: '转到{{bank}}',
      stripe: '转到 Stripe 账户',
      none: '还没开通，开通后才能转到银行',
    },
    records: {
      title: '平台支付学分的记录',
      show: '显示',
      all: '全部',
      rewards: '奖励',
      transfers: '转出',
      arrived: '{{date}}到账',
      waiting: '等发起方付款',
      transferTo: '转到 {{bank}} 尾号 {{last4}}',
      transferToBank: '转到 {{bank}}',
      transferStripe: '转到 Stripe 账户',
      entryFee: '报名费',
      statuses: { COMPLETED: '已完成', PROCESSING: '处理中', FAILED: '没成功，已退回', REVERSED: '被撤回，已退回' },
      empty: '还没有记录，答题合格就有。',
      scroll: '往下划，接着加载更早的记录',
    },
  },
}

const ja: typeof en = {
  kudosPage: {
    total: 'すべての報酬のクドス換算',
    rewards_one: '報酬 {{count}} 件',
    rewards_other: '報酬 {{count}} 件',
    totalEmpty: 'クイズに合格すると、報酬がクドスに換算されてここに記録されます',
    settledLine: '受け取り済み {{settled}} · 未受け取り {{owed}}',
    methods: {
      PLATFORM: 'プラットフォームが支払うクドス',
      SPONSOR_CASH: '主催者からの現金',
      OFFLINE_REDEEM: '店頭で引き換える賞品',
      DIGITAL_PRIZE: 'デジタル賞品',
    },
    earned: '獲得 {{amount}}',
    settledBy: { PLATFORM: '送金済み', SPONSOR_CASH: '受け取り済み', OFFLINE_REDEEM: '引き換え済み', DIGITAL_PRIZE: '受け取り済み' },
    owedBy: { PLATFORM: 'ここに', SPONSOR_CASH: '受け取り待ち', OFFLINE_REDEEM: '引き換え待ち', DIGITAL_PRIZE: '送付待ち' },
    none: 'まだありません',
    open: '{{method}}の明細',
    transferable: '送金できる {{amount}}',
    held: '保留中 {{amount}}',
    heldWhy: '新しい報酬は数日保留されます',
    heldFrom: '新しい報酬は数日保留されます。{{date}}から送金できます',
    payout: '{{amount}} クドスを銀行に送金',
    hint: 'すべての報酬はクドスに換算されます。プラットフォームが支払うクドスだけがここに残り、銀行に送金できます。現金、店頭の賞品、デジタル賞品は主催者のところで受け取ります。',
    hintClosed: 'すべての報酬はクドスに換算されます。送金できるのはプラットフォームが支払うクドスだけで、送金はまだ始まっていません。現金、店頭の賞品、デジタル賞品は主催者のところで受け取ります。',
    notOpen: {
      title: '送金はまだ始まっていません',
      description: '送金できるのはプラットフォームが支払うクドスだけです。始まったらお知らせします。',
    },
    method: {
      title: '受け取り方法',
      bank: '{{bank}} 末尾 {{last4}} に送金',
      bankOnly: '{{bank}} に送金',
      stripe: 'Stripe アカウントに送金',
      none: 'まだ設定していません。設定すると銀行に送金できます',
    },
    records: {
      title: 'プラットフォームが支払うクドスの記録',
      show: '表示',
      all: 'すべて',
      rewards: '報酬',
      transfers: '送金',
      arrived: '{{date}}に入金',
      waiting: '主催者の支払い待ち',
      transferTo: '{{bank}} 末尾 {{last4}} へ',
      transferToBank: '{{bank}} へ',
      transferStripe: 'Stripe アカウントへ',
      entryFee: '参加費',
      statuses: { COMPLETED: '完了', PROCESSING: '処理中', FAILED: '失敗しました。戻されました', REVERSED: '取り消されました。戻されました' },
      empty: 'まだ記録はありません。クイズに合格すると記録されます。',
      scroll: '下にスクロールすると、以前の記録を読み込みます',
    },
  },
}

export const kudosPageMessages = { en, zh, ja }

addMessages(APP, kudosPageMessages)
