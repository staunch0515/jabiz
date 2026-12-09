/**
 * The inboxes of common mail services on the web, by the domain of the address (phase 17zz35). Only the inbox's
 * address: the person's own address is never put into it.
 */
const INBOXES: ReadonlyMap<string, string> = new Map(Object.entries({
  'gmail.com': 'https://mail.google.com/mail/',
  'googlemail.com': 'https://mail.google.com/mail/',
  'outlook.com': 'https://outlook.live.com/mail/',
  'hotmail.com': 'https://outlook.live.com/mail/',
  'live.com': 'https://outlook.live.com/mail/',
  'msn.com': 'https://outlook.live.com/mail/',
  'yahoo.com': 'https://mail.yahoo.com/',
  'icloud.com': 'https://www.icloud.com/mail/',
  'me.com': 'https://www.icloud.com/mail/',
  'mac.com': 'https://www.icloud.com/mail/',
  'qq.com': 'https://mail.qq.com/',
  'foxmail.com': 'https://mail.qq.com/',
  '163.com': 'https://mail.163.com/',
  '126.com': 'https://mail.126.com/',
  'yeah.net': 'https://mail.yeah.net/',
  'sina.com': 'https://mail.sina.com.cn/',
  'sina.cn': 'https://mail.sina.com.cn/',
  'sohu.com': 'https://mail.sohu.com/',
  'aliyun.com': 'https://mail.aliyun.com/',
  'naver.com': 'https://mail.naver.com/',
  'yahoo.co.jp': 'https://mail.yahoo.co.jp/',
}))

/**
 * Where "open your mailbox" leads for an address: the inbox of its mail service on the web when the domain is a known
 * one, else `null` (no button). Worked out on this device; nothing is sent anywhere.
 */
export function mailboxUrl(email: string): string | null {
  const at = email.lastIndexOf('@')
  if (at < 0) return null
  const domain = email.slice(at + 1).trim().toLowerCase()
  return INBOXES.get(domain) ?? null
}

/**
 * The phone's own mail app, for an address of no known mail service on the web (phase 17zz51, QuizBuks board ㉟:
 * "open your mailbox" for any address): Apple's Mail on iPhone and iPad (`message:`), the default mail app on Android
 * (an intent for the e-mail category; Chrome-family browsers), else `null` — a computer has no one place that is
 * "the mailbox".
 */
export function mailAppUrl(
  userAgent: string = typeof navigator === 'undefined' ? '' : navigator.userAgent,
  touchPoints: number = typeof navigator === 'undefined' ? 0 : navigator.maxTouchPoints ?? 0,
): string | null {
  // iPadOS Safari says "Macintosh"; only its touch screen tells it from a Mac.
  if (/iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && touchPoints > 1)) return 'message://'
  if (/Android/.test(userAgent)) {
    return 'intent://#Intent;action=android.intent.action.MAIN;category=android.intent.category.APP_EMAIL;end'
  }
  return null
}

/** Where "open your mailbox" leads: the web inbox of a known service (`mailboxUrl`), else the phone's mail app. */
export function mailboxOrMailApp(email: string): string | null {
  return mailboxUrl(email) ?? mailAppUrl()
}
