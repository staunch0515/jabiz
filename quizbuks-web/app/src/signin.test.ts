import { i18n } from '@jabiz/client'
import { AUTH_NAMESPACE } from '@jabiz/ui'
import { describe, expect, it } from 'vitest'
import { BRAND } from './qb/brand'
import { mailFirst, sentNextZh, signInOrder } from './signin'

/** A text of the sign-in pages in a language, as the app shows it. */
const text = (language: string, key: string) => i18n.getFixedT(language, AUTH_NAMESPACE)(key)

describe('the sign-in pages\' texts (Q122b)', () => {
  it('say what boards ㉞e ㉟ ㉞c ㉞d ㉟i ㉟j say, in Chinese', () => {
    expect(text('zh', 'account.email')).toBe('邮箱')
    expect(text('zh', 'account.emailRequired')).toBe('请输入邮箱。')
    // ㉞ ㉞b: the line between the providers and the address (Q122b2)
    expect(text('zh', 'login.orWith')).toBe('或')
    // ㉟
    expect(text('zh', 'continue.sentTitle')).toBe('去邮箱点链接')
    expect(text('zh', 'continue.sentLead')).toBe('我们发了一封邮件到')
    expect(text('zh', 'continue.sentNext')).toBe('点邮件里的"登录"就回到这里。链接 15 分钟内有效，只能用一次。')
    expect(text('zh', 'continue.usePassword')).toBe('改用密码登录')
    expect(text('zh', 'continue.otherAddress')).toBe('换一个邮箱')
    // ㉞c ㉞d
    expect(text('zh', 'continue.passwordTitle')).toBe('输入密码')
    expect(text('zh', 'continue.useLink')).toBe('改用邮件链接登录')
    expect(text('zh', 'continue.passwordWrong')).toBe('邮箱或密码不对。')
    // ㉞e
    expect(text('zh', 'reset.requestTitle')).toBe('找回密码')
    expect(text('zh', 'reset.firstPassword')).toBe('用邮件链接或 Google / Apple / Facebook / LINE 注册、从没设过密码的，也在这里设第一个密码。')
    // ㉟i
    expect(text('zh', 'emailLink.joinTitle')).toBe('这个邮箱已经有账号')
    expect(text('zh', 'emailLink.joinHintAfter'))
      .toBe(` 已经在${BRAND.names.zh}的发起方那边用着。继续，就在这里用同一个账号当学者，不用再注册。`)
    expect(text('zh', 'emailLink.joinNote')).toBe('发起方那边的东西不会变。')
    // ㉟j
    expect(text('zh', 'passkeys.confirmPageTitle')).toBe('在这台设备上添加通行密钥')
    expect(text('zh', 'passkeys.confirmPageHint')).toBe('以后在这台设备上登录，不用等邮件，用指纹、面容或锁屏密码就行。')
    expect(text('zh', 'passkeys.confirmPageDetail'))
      .toBe(`按下去，设备会请你验证一次。通行密钥存在设备里，${BRAND.names.zh}拿不到你的指纹和面容。`)
    expect(text('zh', 'passkeys.manageRow')).toBe('以后在「登录与安全」的「通行密钥」里管理')
    expect(text('zh', 'passkeys.confirmPageNotYou')).toBe('不是你要加的？不用理会这封邮件，账号不会有变化。')
  })

  it('name the app\'s four providers in ㉞e\'s footer in every language', () => {
    for (const language of ['en', 'ja', 'zh']) expect(text(language, 'reset.firstPassword')).toContain('Google / Apple / Facebook / LINE')
  })

  it('keep the address first in Chinese (decision 11), the providers first in Japanese and English', () => {
    expect(mailFirst('zh-CN')).toBe(true)
    expect(signInOrder('zh', true)[0]).toBe('password')
    expect(signInOrder('ja', true)[0]).toBe('providers')
  })
})

describe('sentNextZh (S2-4: the entry\'s own lifetime)', () => {
  it('says minutes, or whole hours from two on', () => {
    expect(sentNextZh(900)).toBe('点邮件里的"登录"就回到这里。链接 15 分钟内有效，只能用一次。')
    expect(sentNextZh(1800)).toContain('链接 30 分钟内有效')
    expect(sentNextZh(7200)).toContain('链接 2 小时内有效')
  })
})
