import { addMessages, entryInfo } from '@jabiz/client'
import { useEffect, useState } from 'react'
import { AUTH_NAMESPACE, type SignInMethod } from '@jabiz/ui'
import { BRAND } from './qb/brand'

/*
 * The button that opens the mailed link's form, in the words of the timeline's sign-in ("Continue with …", Q113 §9.4):
 * the platform's longer text ("… (no password)") does not fit a pill one line high on a 360 px phone in English and
 * Japanese. Changed for this app only, as the platform's texts allow (addMessages on its namespace).
 */
addMessages(AUTH_NAMESPACE, {
  // ㉞2 (v298): the footer's navigation is named after its four links in every language.
  en: { entry: { emailLink: 'Continue with a link by mail', links: 'Help and terms' } },
  zh: { entry: { emailLink: '通过邮件链接继续' } },
  ja: { entry: { emailLink: 'メールのリンクで続ける' } },
})

/**
 * ㉟: the line under "去邮箱点链接" with the link's lifetime, which is the entry's (platform D96: the Takers' 15 minutes,
 * the global value); said in minutes, or in hours when whole hours from two on.
 */
export function sentNextZh(seconds: number): string {
  const minutes = Math.max(1, Math.round(seconds / 60))
  const span = minutes >= 120 && minutes % 60 === 0 ? `${minutes / 60} 小时` : `${minutes} 分钟`
  return `点邮件里的"登录"就回到这里。链接 ${span}内有效，只能用一次。`
}

/*
 * The sign-in pages in the Taker's words (Q122b; boards ㉞ ㉞b ㉞c ㉞d ㉞e ㉟ ㉟i ㉟j, v144 and v197; #843's check):
 * Chinese as the boards write it ("邮箱", not "电子邮箱"; the brand's name where the board names it). Japanese and
 * English keep the platform's texts, but for ㉞e's footer, which names the app's four providers in every language.
 */
const brandZh = BRAND.names.zh
addMessages(AUTH_NAMESPACE, {
  en: {
    // ㉞2 (v298): the field is named "Email", as the English board writes it.
    account: { email: 'Email' },
    reset: { firstPassword: 'Signed up with a mailed link or Google / Apple / Facebook / LINE and never set a password? Set your first one here too.' },
  },
  ja: {
    reset: { firstPassword: 'メールのリンクや Google / Apple / Facebook / LINE で登録し、パスワードを設定したことがない場合も、ここで最初のパスワードを設定できます。' },
  },
  zh: {
    account: { email: '邮箱', emailRequired: '请输入邮箱。' },
    // ㉞ ㉞b: the line between the providers and the address says only "或" (Q122b2).
    login: { orWith: '或' },
    continue: {
      sentTitle: '去邮箱点链接',
      sentLead: '我们发了一封邮件到',
      sentNext: sentNextZh(15 * 60),
      usePassword: '改用密码登录',
      otherAddress: '换一个邮箱',
      useLink: '改用邮件链接登录',
    },
    emailLink: {
      joinHintAfter: ` 已经在${brandZh}的发起方那边用着。继续，就在这里用同一个账号当学者，不用再注册。`,
      joinNote: '发起方那边的东西不会变。',
    },
    passkeys: {
      confirmPageTitle: '在这台设备上添加通行密钥',
      confirmPageHint: '以后在这台设备上登录，不用等邮件，用指纹、面容或锁屏密码就行。',
      confirmPageDetail: `按下去，设备会请你验证一次。通行密钥存在设备里，${brandZh}拿不到你的指纹和面容。`,
      manageRow: '以后在「登录与安全」的「通行密钥」里管理',
    },
    reset: { firstPassword: '用邮件链接或 Google / Apple / Facebook / LINE 注册、从没设过密码的，也在这里设第一个密码。' },
  },
})

/**
 * Whether the sign-in page offers the mailed link first (Q50; platform 17m): in Chinese, since Google, Facebook and LINE
 * do not open in mainland China, where the app is reached as a website and a home-screen app only. Their buttons stay,
 * after the address.
 */
export function mailFirst(language: string): boolean {
  return language === 'zh' || language.startsWith('zh-')
}

/**
 * The order of the ways of signing in by the page's language (platform 17zk, suggestion ③ and gap 1): in Chinese the
 * mailed link's form first; in Japanese and English the providers first and the mailed link behind a button among the
 * other ways. The password is always there, last; a way the entry does not offer is not shown.
 */
export function signInOrder(language: string, unified = false): readonly SignInMethod[] {
  // Q113f-2: with one "continue" (platform D84) the address and its button stand where the password was, and the mailed
  // link is that button: in Chinese first, in Japanese and English after the providers and the passkey.
  if (unified) return mailFirst(language) ? ['password', 'providers', 'passkey'] : ['providers', 'passkey', 'password']
  return mailFirst(language)
    ? ['emailLink', 'providers', 'passkey', 'password']
    : ['providers', 'emailLinkButton', 'passkey', 'password']
}

/**
 * Whether the app's entry signs in and signs up with one "continue" (Q113f-2; `QB_APP_UNIFIED_SIGN_IN`, platform D84):
 * null until known. Without it the page has its two tabs and password registration again.
 */
export function useUnifiedSignIn(): boolean | null {
  const [unified, setUnified] = useState<boolean | null>(null)
  useEffect(() => {
    let live = true
    entryInfo()
      .then((info) => {
        // The line after the link is mailed says the entry's own lifetime (S2-4), not a number of its own.
        if (info.emailLinkTtlSeconds) {
          addMessages(AUTH_NAMESPACE, { zh: { continue: { sentNext: sentNextZh(info.emailLinkTtlSeconds) } } })
        }
        if (live) setUnified(!!info.unifiedSignIn)
      })
      // Not read: the page as it was, which works without the entry's settings.
      .catch(() => {
        if (live) setUnified(false)
      })
    return () => {
      live = false
    }
  }, [])
  return unified
}
