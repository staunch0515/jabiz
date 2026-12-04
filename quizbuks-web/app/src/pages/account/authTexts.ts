import { addMessages } from '@jabiz/client'
import { AUTH_NAMESPACE } from '@jabiz/ui'
import { APP } from '../../messages'
import { BRAND } from '../../qb/brand'

/*
 * The platform's account-deletion and unsubscribe blocks in this app's words (boards ㉖b ㉖c ㉖d ㉚b; Q121f): "你", the
 * buttons as the boards name them. Only the texts: the blocks' layout stays the platform's (the PR lists where it
 * differs from the boards).
 */
addMessages(AUTH_NAMESPACE, {
  en: {
    accountDeletion: {
      start: 'Ask to delete the account', withdraw: 'Withdraw, keep it',
      pending: 'Your account will be deleted on {{date}}. Until then it works as usual.',
      requested: 'Received. Your account will be deleted on {{date}}.',
      withdrawn: 'Withdrawn: nothing changes.',
    },
    unsubscribe: { done: 'You won\'t get this kind of mail any more. You can turn it back on in Settings > Notifications.' },
  },
  zh: {
    accountDeletion: {
      // ㉖b says this at the top of the page: the block's own line under it is left empty (and hidden).
      hint: '',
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
      linkHint: '确认后，这个邮箱的账号会在等待期结束时删除；在那之前登录就能撤回。',
      linkRequested: '已申请。账号将在 {{date}} 删除。要保留的话，在那之前登录，在设置里撤回。',
      newLink: '重新寄一个链接',
    },
    unsubscribe: {
      title: '退订', working: '正在退订…', done: '不再寄这类邮件了。想再收到，可以在"设置 › 通知"里打开。',
      invalid: '这个退订链接无效。', failed: '出了点问题，过一会儿再打开这个链接。',
    },
  },
  ja: {
    accountDeletion: {
      start: 'アカウントの削除を申請', withdraw: '取り消す（削除しない）',
      pending: '{{date}} にアカウントを削除します。それまではふだんどおり使えます。',
      withdrawn: '取り消しました。何も変わりません。',
    },
    unsubscribe: { done: 'この種類のメールはもう送りません。「設定 › 通知」でまたオンにできます。' },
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
