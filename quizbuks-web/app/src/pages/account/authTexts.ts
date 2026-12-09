import { addMessages } from '@jabiz/client'
import { AUTH_NAMESPACE } from '@jabiz/ui'
import { APP } from '../../messages'
import { BRAND } from '../../qb/brand'

/*
 * The platform's account-deletion blocks in this app's words (boards ㉖b ㉖c ㉖d; Q121f; ㉚b is the app's own
 * `UnsubscribePage`): "你", the buttons as the boards name them. Only the texts: the blocks' layout stays the platform's (the PR lists where it
 * differs from the boards).
 */
addMessages(AUTH_NAMESPACE, {
  en: {
    accountDeletion: {
      hint: '', hintDays_one: '', hintDays_other: '',
      start: 'Ask to delete the account', withdraw: 'Withdraw, keep it',
      pending: 'Your account will be deleted on {{date}}. Until then it works as usual.',
      requested: 'Received. Your account will be deleted on {{date}}.',
      withdrawn: 'Withdrawn: nothing changes.',
      // The mailed link's page: the app has no "account page", the way back is Settings (as ㉖c).
      linkHint: 'Confirm to delete the account of this e-mail address. It is deleted at the end of a waiting period; sign in before then to withdraw in Settings.',
      linkHintDays_one: 'Confirm to delete the account of this e-mail address. It is deleted {{count}} day after you confirm; sign in before then to withdraw in Settings.',
      linkHintDays_other: 'Confirm to delete the account of this e-mail address. It is deleted {{count}} days after you confirm; sign in before then to withdraw in Settings.',
      linkRequested: 'Received. The account will be deleted on {{date}}. To keep it, sign in before then and withdraw in Settings.',
    },
  },
  zh: {
    accountDeletion: {
      // ㉖b says this at the top of the page: the block's own line under it is left empty (and hidden).
      hint: '', hintDays_one: '', hintDays_other: '',
      notices: '请确认', noticesRequired: '请逐条确认后再继续。', noticesChanged: '要确认的事有变化，请看一下再确认。',
      start: '申请删除账号', confirmTitle: '删除你的账号？', confirmHint: '账号在等待期结束时删除，在此之前随时可以撤回。',
      passwordHint: '输入现在的密码，确认是你本人。', password: '现在的密码', cancel: '取消',
      pending: '账号将在 {{date}} 删除。在那之前账号照常能用。', withdraw: '撤回，不删了',
      withdrawn: '已撤回，什么都不会变。', requested: '已申请。账号将在 {{date}} 删除。',
      unavailable: '这里不能删除你的账号，请联系我们。',
      protected: '你的账号有管理权限，不能这样删除。先请另一位管理员撤销这些权限。',
      alreadyPending: '已经申请过删除这个账号了。', none: '没有要撤回的删除申请。',
      reauthUnavailable: '你的账号没有可用来确认的密码。先开启两步验证并用它重新登录，或用"忘记密码"设一个密码。',
      failed: '没能读取或提交，再试一次。',
      // ㉖d's words. Its last line ("能登录 App 的，也可以在「设置」里删除。") has no place in the block, and the
      // block always ends with "返回登录": both wait for the platform.
      requestTitle: '删除$t(qb:brand)的账号',
      requestHint: '填上账号的邮箱，我们寄一封确认邮件。点邮件里的链接，就申请删除；14 天后删除，之前登录可以撤回。',
      send: '寄确认邮件',
      sent: '如果这个邮箱的账号能在这里删除，确认链接已经寄出了。', unavailableHere: '这里不能删除账号。',
      // The mailed link's page in ㉖c's words; the days are the entry's own cooling-off, from the server.
      linkHint: '确认后将删除此邮箱的账号。账号在等待期结束时删除；在那之前登录，在设置里撤回。',
      linkHintDays_one: '确认后将删除此邮箱的账号。账号在确认 {{count}} 天后删除；在那之前登录，在设置里撤回。',
      linkHintDays_other: '确认后将删除此邮箱的账号。账号在确认 {{count}} 天后删除；在那之前登录，在设置里撤回。',
      linkRequested: '已申请。账号将在 {{date}} 删除。要保留的话，在那之前登录，在设置里撤回。',
      newLink: '重新寄一个链接',
    },
  },
  ja: {
    accountDeletion: {
      hint: '', hintDays_one: '', hintDays_other: '',
      start: 'アカウントの削除を申請', withdraw: '取り消す（削除しない）',
      pending: '{{date}} にアカウントを削除します。それまではふだんどおり使えます。',
      withdrawn: '取り消しました。何も変わりません。',
      linkHint: '確認すると、このメールアドレスのアカウントを削除します。待機期間の終わりに削除されます。それまでにログインすれば、設定で取り消せます。',
      linkHintDays_one: '確認すると、このメールアドレスのアカウントを削除します。確認から {{count}} 日後に削除されます。それまでにログインすれば、設定で取り消せます。',
      linkHintDays_other: '確認すると、このメールアドレスのアカウントを削除します。確認から {{count}} 日後に削除されます。それまでにログインすれば、設定で取り消せます。',
      linkRequested: '申請しました。{{date}} にアカウントを削除します。残したい場合は、それまでにログインして設定で取り消してください。',
    },
  },
})

// Board ㉖d: asking to delete the account by a mailed link, without the app (platform 17zz37: the page takes the app's
// words and has no button back). The cooling-off is the platform's default, 14 days.
addMessages(APP, {
  en: {
    set: {
      deletionRequest: {
        title: `Delete your ${BRAND.names.en} account`,
        hint: 'Enter the account\'s e-mail address and we\'ll send a confirmation mail. Open its link to ask for the deletion; the account is deleted 14 days later, and signing in before then lets you withdraw.',
        send: 'Send the confirmation mail',
        below: 'If you can sign in to the app, you can also delete the account in Settings.',
      },
    },
  },
  zh: {
    set: {
      deletionRequest: {
        title: `删除${BRAND.names.zh}的账号`,
        hint: '填上账号的邮箱，我们寄一封确认邮件。点邮件里的链接，就申请删除；14 天后删除，之前登录可以撤回。',
        send: '寄确认邮件',
        below: '能登录 App 的，也可以在「设置」里删除。',
      },
    },
  },
  ja: {
    set: {
      deletionRequest: {
        title: `${BRAND.names.ja}のアカウントを削除`,
        hint: 'アカウントのメールアドレスを入力すると、確認メールを送ります。メールのリンクを開くと削除を申請します。14 日後に削除され、それまでにログインすれば取り下げられます。',
        send: '確認メールを送る',
        below: 'アプリにログインできる場合は、「設定」からも削除できます。',
      },
    },
  },
})

/*
 * Board ㉟e (v249): when and from which device the link was asked for, "today" on the day itself, and why only the
 * button signs in (D54). ㉟m (v249) takes the platform's words as they are.
 * Boards ㉟g ㉟h (v197): the verification link's page and its done state, in the boards' words (the address and the
 * way to "Sign-in and security" are the platform's, 17zz50). ㉟g's second sentence (the old address no longer signs
 * in) needs the old address, which the link's page does not have: left out (reported, P7 g3).
 * Board ㉟k (v197): the provider's name in the sentences is the platform's; the row the board names is the app's own.
 */
addMessages(AUTH_NAMESPACE, {
  en: {
    emailLink: {
      requestedFrom: 'Requested at {{time}} from {{device}}',
      requestedFromToday: 'Requested today at {{time}} from {{device}}',
      requestedAtToday: 'Requested today at {{time}}',
      clickNote: 'Only pressing "Sign in" signs you in. Mail security checks open links first, so they don\'t sign in for you.',
    },
    account: {
      verifyTitle: 'Confirm this address is yours',
      verifyHint: 'After you confirm, sign-in links and notifications go to this address.',
      verify: 'Confirm',
      verifyNotYou: 'Didn\'t change your address? Ignore this mail; nothing changes.',
      verifiedTitle: 'Address confirmed',
      verifiedAsBefore: 'From now on, sign in with ',
      verifiedAsAfter: '.',
      verifiedNext: 'Back to Sign-in and security',
    },
    oidc: {
      existsAfter: ` has signed in to ${BRAND.names.en} by mail before. To be safe, {{provider}} is not linked to that account by itself.`,
      existsNext: 'Sign in by mail first, then link {{provider}} under "Sign in with other accounts" in "Sign-in and security". After that, {{provider}} signs you in directly.',
    },
  },
  zh: {
    emailLink: {
      requestedFrom: '{{time}} 从 {{device}} 请求的',
      requestedFromToday: '今天 {{time}} 从 {{device}} 请求的',
      requestedAtToday: '今天 {{time}} 请求的',
      clickNote: '按了「登录」才会登录。邮箱的安全检查会先打开链接看看，这样它不会替你登录。',
    },
    account: {
      verifyTitle: '确认这个邮箱是你的',
      verifyHint: '确认后，登录链接和通知都发到这个邮箱。',
      verify: '确认',
      verifyNotYou: '不是你换的邮箱？不用理会这封邮件，什么都不会改。',
      verifiedTitle: '邮箱已确认',
      verifiedAsBefore: '以后用 ',
      verifiedAsAfter: ' 登录。',
      verifiedNext: '回到登录与安全',
    },
    oidc: {
      existsAfter: ` 已经用邮件登录过${BRAND.names.zh}。为了安全，不会把 {{provider}} 自动连到这个账号上。`,
      existsNext: '先用邮件登录，再到「登录与安全」的「用其他账号登录」连上 {{provider}}，以后就能直接用 {{provider}} 登录。',
    },
  },
  ja: {
    emailLink: {
      requestedFrom: '{{time}} に {{device}} からリクエストされました',
      requestedFromToday: '今日 {{time}} に {{device}} からリクエストされました',
      requestedAtToday: '今日 {{time}} にリクエストされました',
      clickNote: '「ログイン」を押したときだけログインします。メールのセキュリティチェックが先にリンクを開いても、ログインはされません。',
    },
    account: {
      verifyTitle: 'このメールアドレスがご本人のものか確認',
      verifyHint: '確認すると、ログインリンクとお知らせはこのアドレスに届きます。',
      verify: '確認する',
      verifyNotYou: '心当たりがない場合は、このメールを無視してください。何も変わりません。',
      verifiedTitle: 'メールアドレスを確認しました',
      verifiedAsBefore: 'これからは ',
      verifiedAsAfter: ' でログインします。',
      verifiedNext: '「ログインとセキュリティ」に戻る',
    },
    oidc: {
      existsAfter: ` は以前メールで${BRAND.names.ja}にログインしています。安全のため、{{provider}} はこのアカウントに自動では連携されません。`,
      existsNext: 'まずメールでログインし、「ログインとセキュリティ」の「ほかのアカウントでログイン」で {{provider}} を連携してください。以後は {{provider}} で直接ログインできます。',
    },
  },
})

/*
 * The page "Sign in with other accounts" (from board ㉙'s row; no board of its own): the platform's lines in the
 * boards' voice, without "identity provider" (board check of P12, 2026-12-09). The rest stays the platform's.
 */
addMessages(AUTH_NAMESPACE, {
  en: { identities: { hint: 'Besides your password, you can sign in with these accounts.', none: 'Not linked yet.' } },
  zh: { identities: { hint: '除了密码，也可以用这些账号登录。', none: '还没有关联。' } },
  ja: { identities: { hint: 'パスワードのほかに、これらのアカウントでもログインできます。', none: 'まだ連携していません。' } },
})
