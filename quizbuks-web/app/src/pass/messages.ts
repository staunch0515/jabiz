import { addMessages } from '@jabiz/client'
import { APP } from '../messages'

/** The taker's pass (Q89c), part of the app's namespace `app`: shown by the taker, read at the counter. */
const en = {
  pass: {
    show: 'Show my pass',
    qrAlt: 'QR code of your prize pass',
    digitsLabel: 'Digits',
    qrFailed: 'The code could not be drawn: read out the digits instead.',
    // Q121e: the pass's own page (㊶) and the list of passes (㊵).
    page: {
      lead: 'Prize pass',
      worth: 'Worth {{amount}}',
      cantScan: 'If it does not scan, read out the digits',
      validFor_one: 'Good for {{count}} more second',
      validFor_other: 'Good for {{count}} more seconds',
      hint: 'Show it to the staff at the counter. It renews by itself when it runs out, and works once.',
      done: 'Collected. Enjoy!',
      gone: 'This prize cannot be collected any more.',
    },
    remaining: {
      days_one: '{{count}} day left',
      days_other: '{{count}} days left',
      hours_one: '{{count}} hour left',
      hours_other: '{{count}} hours left',
      minutes_one: '{{count}} minute left',
      minutes_other: '{{count}} minutes left',
    },
    counter: {
      scan: 'Scan the Taker\'s code',
      orDigits: 'or type the 6 digits the Taker reads out',
      digits: '6 digits',
      read: 'Look up',
      taker: 'Taker',
      from: 'From',
      fromScore: '{{publication}} · {{score}} points',
      value: 'Value',
      handOver: 'Hand to the Taker',
      notThis: 'Not this one',
      handedOver: 'Prize handed over.',
      handedTitle: 'Handed over',
      handedText: '{{prize}} · the Taker\'s phone shows "Collected" too',
      another: 'Next Taker',
      notStaffTitle: 'This is a Taker\'s prize pass',
      notStaff: 'It is for the staff at the Sponsor\'s counter to scan. If it is yours, show it at the counter.',
    },
  },
}

const zh: typeof en = {
  pass: {
    show: '出示领奖码',
    qrAlt: '领奖码的二维码',
    digitsLabel: '数字',
    qrFailed: '二维码没能显示，请报出数字。',
    page: {
      lead: '领奖码',
      worth: '值 {{amount}}',
      cantScan: '扫不了就报数字',
      validFor_one: '还有 {{count}} 秒有效',
      validFor_other: '还有 {{count}} 秒有效',
      hint: '请给柜台的店员看。过期会自动换新码，只能用一次。',
      done: '已领取，请享用！',
      gone: '这份奖品已经不能领了。',
    },
    remaining: {
      days_one: '还剩 {{count}} 天',
      days_other: '还剩 {{count}} 天',
      hours_one: '还剩 {{count}} 小时',
      hours_other: '还剩 {{count}} 小时',
      minutes_one: '还剩 {{count}} 分钟',
      minutes_other: '还剩 {{count}} 分钟',
    },
    counter: {
      scan: '扫学者的码',
      orDigits: '或输入学者报的 6 位数字',
      digits: '6 位数字',
      read: '查询',
      taker: '学者',
      from: '来自',
      fromScore: '{{publication}} · {{score}} 分',
      value: '价值',
      handOver: '交给学者',
      notThis: '不是这个',
      handedOver: '奖品已交付。',
      handedTitle: '已交付',
      handedText: '{{prize}} · 学者的手机上也显示了"已领取"',
      another: '下一位学者',
      notStaffTitle: '这是学者的领奖码',
      notStaff: '它是给发起方柜台的店员扫描的。如果是你的，请在柜台出示。',
    },
  },
}

const ja: typeof en = {
  pass: {
    show: '引き換えパスを表示',
    qrAlt: '引き換えパスの QR コード',
    digitsLabel: '数字',
    qrFailed: 'コードを表示できませんでした。数字を伝えてください。',
    page: {
      lead: '引き換えパス',
      worth: '{{amount}} 相当',
      cantScan: '読み取れないときは数字を伝えてください',
      validFor_one: 'あと {{count}} 秒有効',
      validFor_other: 'あと {{count}} 秒有効',
      hint: 'カウンターのスタッフに見せてください。期限が切れると自動で新しいパスになります。1 回だけ使えます。',
      done: '受け取りました。お楽しみください！',
      gone: 'この賞品はもう受け取れません。',
    },
    remaining: {
      days_one: 'あと {{count}} 日',
      days_other: 'あと {{count}} 日',
      hours_one: 'あと {{count}} 時間',
      hours_other: 'あと {{count}} 時間',
      minutes_one: 'あと {{count}} 分',
      minutes_other: 'あと {{count}} 分',
    },
    counter: {
      scan: 'テイカーのコードを読み取る',
      orDigits: 'またはテイカーが伝える 6 桁の数字を入力',
      digits: '6 桁の数字',
      read: '照会',
      taker: 'テイカー',
      from: '出題',
      fromScore: '{{publication}} · {{score}} 点',
      value: '価値',
      handOver: 'テイカーに渡す',
      notThis: 'これではない',
      handedOver: '賞品を渡しました。',
      handedTitle: '渡しました',
      handedText: '{{prize}} · テイカーのスマートフォンにも「受け取り済み」と表示されています',
      another: '次のテイカー',
      notStaffTitle: 'これはテイカーの受け取りパスです',
      notStaff: '主催者のカウンターのスタッフが読み取るためのものです。ご自身のものならカウンターで見せてください。',
    },
  },
}

export const passMessages = { en, zh, ja }

addMessages(APP, passMessages)
