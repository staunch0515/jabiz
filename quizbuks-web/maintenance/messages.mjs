// The maintenance page's texts (Q55; board ㊴ Maintenance, v59, Q122b), one set per language; {name} is the brand's
// name, {when} when the app is expected back (today / tomorrow / a day, with {time} and {date}). The page shows one
// language only (page.mjs chooses it in the browser). The Learner is "你", not "您" (Q122b).

export const LANGUAGES = ['ja', 'zh', 'en']

export const MESSAGES = {
  ja: {
    lang: 'ja',
    title: '{name} — メンテナンス中',
    heading: 'メンテナンス中',
    eta: '{when}に再開予定',
    today: '今日 {time}',
    tomorrow: '明日 {time}',
    onDate: '{date} {time}',
    lead: '回答の進み具合と賞品はなくなりません。',
    checking: '確認しています…',
    back: '再開しました。元の画面に戻ります…',
    retry: 'もう一度試す',
    language: '言語',
  },
  zh: {
    lang: 'zh-CN',
    title: '{name} — 正在维护',
    heading: '正在维护',
    eta: '预计 {when} 恢复',
    today: '今天 {time}',
    tomorrow: '明天 {time}',
    onDate: '{date} {time}',
    lead: '你的答题进度和奖品都不会丢。',
    checking: '正在检查…',
    back: '已恢复，正在返回原页面…',
    retry: '再试一次',
    language: '语言',
  },
  en: {
    lang: 'en',
    title: '{name} — Maintenance',
    heading: 'Under maintenance',
    eta: 'Expected back {when}',
    today: 'today at {time}',
    tomorrow: 'tomorrow at {time}',
    onDate: 'on {date} at {time}',
    lead: 'Your quiz progress and prizes are safe.',
    checking: 'Checking…',
    back: 'We’re back. Taking you there…',
    retry: 'Try again',
    language: 'Language',
  },
}

export const LANGUAGE_NAMES = { ja: '日本語', zh: '中文', en: 'English' }
