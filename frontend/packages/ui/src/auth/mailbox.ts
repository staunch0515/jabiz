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
