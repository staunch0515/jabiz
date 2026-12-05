import { addMessages } from '@jabiz/client'
import { AUTH_NAMESPACE } from '@jabiz/ui'

/*
 * The entry pages and the mailed links' pages in the Sponsor app's words (Q119h, boards S1a S1b S2, canvas
 * 1796438545-b8a9): Chinese as the boards write it. Japanese and English keep the platform's texts, as the Takers'
 * app does (its `signin.ts`). Only this app's texts change (addMessages on the platform's namespace).
 */
addMessages(AUTH_NAMESPACE, {
  zh: {
    account: {
      email: '邮箱',
      emailRequired: '请输入邮箱。',
      newPassword: '新密码',
      // S2 ②: the verified mail's card says what comes next.
      verified: '邮箱验证好了。下一步：看平台的官方视频、答几道题，点亮「成为发起方」，然后填写申请。',
      // S2 ④: a Taker's account joins the Sponsors.
      joinTitle: '你的账号也能当发起方了',
      joinHint: '同一个账号，App 里的答题记录不变。之后在这里用同样的密码或 Google 登录。',
      joined: '你的账号也能当发起方了。之后在这里用同样的密码或 Google 登录。',
    },
    // S1a: the one line between the other ways and the address.
    login: { orPassword: '或者用邮箱', forgotPassword: '忘了密码' },
    // S2 ①: after signing up.
    signUp: {
      sent: '我们给 {{email}} 寄了一封信。打开信里的链接，邮箱就验证好了。',
      sentHint: '没收到？看看垃圾邮件，或者过一分钟再寄。',
    },
    // S2 ③.
    reset: {
      confirmTitle: '设一个新密码',
      signsOut: '设好后，其他设备上的登录都会退出。',
      confirmSubmit: '保存新密码',
    },
    // S2 ⑤ ⑥.
    emailLink: {
      title: '在这台设备上登录？',
      signInHint: '是你本人就按下面登录；不是就关掉这页，什么也不会发生。',
      signIn: '登录',
      invalidTitle: '这个链接不能用了',
      invalidBody: '链接只能用一次，{{duration}}内有效。回到登录页重新要一封就行。',
    },
  },
})
