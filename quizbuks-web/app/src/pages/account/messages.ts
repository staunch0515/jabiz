import { addMessages } from '@jabiz/client'
import { APP } from '../../messages'

/**
 * The texts of the settings and the account's pages as the boards of Q121f draw them (㉖ ㉖b ㉖c ㉗ ㉗b ㉙ ㉙b ㉚ ㉛ ㉜ ㉟b
 * ㉟c ㉟d; prototype v209; ㉖+ ㉖+b ㉜ v262), in the app's namespace under `set`. The Chinese is the boards' own words.
 */
const en = {
  set: {
    title: 'Settings',
    rows: {
      mail: 'Notifications', language: 'Language', appearance: 'Appearance',
      security: 'Sign-in and security', blocks: 'Blocks and topics', preferences: 'App settings',
      id: 'Staff counter', idHint: 'For handing over prizes for a Sponsor',
      help: 'Help', terms: 'Terms of use', privacy: 'Privacy policy', contest: 'Prize contest rules', about: 'About this app',
      delete: 'Delete account', mySponsor: 'Sponsor account',
    },
    profile: {
      title: 'Profile', cover: 'Banner', changeAvatar: 'Change picture',
      name: 'Name', nameHint: 'Your picture and name show on your page',
      place: 'Where you live', country: 'Country or region of residence', countryChange: 'Country or region of residence: {{name}}, tap to change',
      chooseCountry: 'Choose', city: 'City', otherCity: 'Other city…', placeHint: 'The country or region is required: some quizzes are open to some countries or regions only. The city is optional.',
      postalCleared: '{{code}} is not in {{city}}, so the postal code was cleared.',
      postal: 'Postal code', placeHintPostal: 'The country or region is required: some quizzes are open to some countries or regions only. The city and the postal code are optional.',
      optional: 'Everything below is optional. Filling it in shows you more quizzes that suit you; nobody, Sponsors included, sees what you fill in: Sponsors only learn about how many people match.',
      gender: 'Gender', birthYear: 'Year of birth', birthYearPlaceholder: 'e.g. 1990', occupation: 'Occupation', interest: 'Interests (choose any)',
      answersHint: 'The questions Sponsors wrote themselves that you answered are all here. Your answers only decide which of their quizzes you can see; Sponsors never see them.',
      save: 'Save', saved: 'Saved', partial: 'Your name and where you live were saved; the rest was not. Try again.',
    },
    welcome: {
      title: 'Welcome', intro: 'Check your name and where you live, and you can start the challenges.',
      // Boards ㉟b2 (2026-12-22), the same on ㉟b: the hint and the agree line as the board writes them.
      nameHint: 'Shown on your profile. You can change it later in Personal details',
      agreeLine: 'I agree to the {{terms}} and {{privacy}}', start: 'Start',
      // Board ㉟b2 (2026-12-22): the link sign-up's welcome step also sets the password.
      introPassword: 'Check your name and where you live, set a password, and you can start taking on quizzes.',
      password: 'Password',
      passwordHint: 'At least {{count}} characters. Next time you can sign in with your email and this password.',
      passwordShort: 'Use at least {{count}} characters (now {{length}})',
    },
    country: {
      title: 'Country or region of residence', search: 'Search, in Chinese or English', guess: 'Guessed from your language and time zone',
      common: 'Common', none: 'No country or region matches.', note: 'Some quizzes are open to some countries or regions only.',
    },
    city: {
      title: 'Choose a city · {{country}}', search: 'Search cities', current: 'Now', none: 'No city', noneHint: 'Country only',
      hot: 'Popular', use: 'Use "{{name}}"', note: 'The city is only used to suggest quizzes of Sponsors near you; nobody else sees it.',
    },
    security: {
      title: 'Sign-in and security', email: 'E-mail', password: 'Password', passwordChange: 'Change password',
      passwordNone: 'Never set · set a password', mfa: 'Two-step verification', mfaOn: 'On · {{count}} recovery codes left',
      mfaOff: 'Off', passkeys: 'Passkeys', passkeysNone: 'None yet', passkeysCount_one: '{{count}} · {{name}}',
      passkeysCount_other: '{{count}} · {{name}}', identities: 'Sign in with other accounts',
      identitiesNone: 'Not linked · can link {{names}}', identitiesNoneNoProvider: 'Not linked',
      sessions: 'Signed-in devices', sessionsCount_one: '{{count}} · this one is {{device}}', sessionsCount_other: '{{count}} · this one is {{device}}',
      latest: 'Latest sign-ins', all: 'All sign-ins', loading: 'Loading', thisDevice: 'this device',
      emailHint: 'The address you sign in with and get mail at.',
      what: {
        SUCCESS: 'Signed in', MFA_PENDING: 'Password entered, waiting for two-step verification', FAILURE: 'Could not sign in',
        EMAIL_LINK: 'Signed in with a mailed link', OIDC: 'Signed in with another account', PASSKEY: 'Signed in with a passkey',
      },
    },
    mail: {
      title: 'Notifications',
      tableLabel: 'How you are notified', columns: { what: 'Notification', push: 'Push', mail: 'Mail' },
      pushOf: '{{kind}}: push', mailOf: '{{kind}}: mail',
      failed: 'Could not save. Try again.', pushDenied: 'Notifications are blocked for this site. Allow them in the browser\'s settings, then try again.',
      kinds: {
        prizes: { title: 'Prizes and Kudos', hint: 'Won, to collect, expiring soon, paid' },
        replies: { title: 'Sponsors\' replies', hint: 'New messages in a conversation' },
        sponsors: { title: 'Sponsors you answered', hint: 'New quizzes' },
        invitations: { title: 'Quiz invitations', hint: 'A Sponsor invites you to answer' },
        platform: { title: 'Platform news', hint: 'New features and events' },
      },
      footnote: 'Mail about your account, such as verifying your address, resetting your password and transfers, is always sent. Push notifications come only once the app is installed or the site added to the home screen.',
    },
    blocks: {
      title: 'Blocks and topics', liked: 'Topics you like', strict: 'Home shows only topics you like',
      strictHint: 'Invitations and conversations from Sponsors still reach you', blocked: 'Blocked',
      blockedHint: 'Not shown on the home, in videos, in search or in notifications until you unblock them',
      unblock: 'Unblock', empty: 'Nothing blocked.',
    },
    prefs: {
      title: 'App settings',
      currency: 'Currency', currencyHint: '{{currency}} · follows the country where you live; cash rewards and transfers are shown in it',
      appearances: { light: 'Light', dark: 'Dark', system: 'System' },
      appearance: 'Appearance', sound: 'Sound effects', soundHint: 'Short sounds when you hand in and when you win',
      install: 'Install the app', installHint: 'Push notifications need the app installed',
    },
    language: {
      title: 'Language', lead: 'Pages and the mail we send you are in this language, and quizzes are shown in it where they can be.',
    },
    deletion: {
      title: 'Delete account', lead: 'The account is deleted <b>14 days</b> after you ask. Meanwhile it works as usual, and you can withdraw the request any time after signing in.',
      erased: 'Deleted', erasedItems: ['Your name, picture, e-mail, where you live, your answers in your profile', 'Your answers to Sponsors, your bank account', 'Your signed-in devices and passkeys'],
      kept: 'Kept (without your name)', keptItems: ['The quizzes you answered and your results, which Sponsors\' statistics still use', 'Records the law requires us to keep, such as Kudos and transfers'],
      wallet: 'Transfer Kudos first',
      mail: { lead: 'You sign in by mail; the account has no password. We mail a link to <b>{{email}}</b>: open it to ask for the deletion.', send: 'Mail me the link', sent: 'The link was mailed to <b>{{email}}</b>. Open it to ask for the deletion.', resend: 'Didn\'t get it? Send it again', failed: 'The mail could not be sent. Try again in a moment.' },
      noticeLines: { kudosLeft: 'You still have <b>{balance} platform-paid Kudos</b>. Once the account is deleted, they can no longer be transferred.', kudosAndRewardsLeft: 'You still have <b>{balance} platform-paid Kudos</b> and <b>{count} prizes to collect</b>. Once the account is deleted, they can no longer be transferred or collected.' },
      pendingTitle: 'Account deleted on {{date}}', pendingSince: 'Asked on {{date}}. Until then the account works as usual.', pendingNote: 'Withdrawing changes nothing. We mailed you too; the mail can withdraw it as well.',
    },
  },
}

const zh: typeof en = {
  set: {
    title: '设置',
    rows: {
      mail: '通知', language: '语言', appearance: '外观',
      security: '登录与安全', blocks: '屏蔽与主题', preferences: 'App 设置',
      id: '店员柜台', idHint: '替发起方交付奖品时用',
      help: '帮助', terms: '用户条款', privacy: '隐私政策', contest: '有奖活动规则', about: '关于本 App',
      delete: '删除账号', mySponsor: '发起方账户',
    },
    profile: {
      title: '资料', cover: '封面', changeAvatar: '更换头像',
      name: '名字', nameHint: '头像和名字会显示在你的主页上',
      place: '所在地', country: '居住的国家或地区', countryChange: '居住的国家或地区：{{name}}，点开更换',
      chooseCountry: '选择', city: '城市', otherCity: '其他城市…', placeHint: '居住的国家或地区必填：有的知识问答只对某些国家或地区开放。城市可以不填。',
      postalCleared: '{{code}} 不在{{city}}，已清空邮编。',
      postal: '邮编', placeHintPostal: '居住的国家或地区必填：有的知识问答只对某些国家或地区开放。城市和邮编可以不填。',
      optional: '下面的都可以不填。填了能看到更多适合你的知识问答；别人和发起方都看不到你填的内容，发起方只知道大约有多少人符合条件。',
      gender: '性别', birthYear: '出生年份', birthYearPlaceholder: '例如 1990', occupation: '职业', interest: '兴趣（可多选）',
      answersHint: '发起方自己写的问题，你答过的都在这里。回答只用来决定你能看到它们的哪些知识问答，发起方看不到你的回答。',
      save: '保存', saved: '已保存', partial: '名字和所在地已保存，其他的没保存，再试一次。',
    },
    welcome: {
      title: '欢迎', intro: '确认一下名字和所在地，就可以开始挑战了。',
      nameHint: '会显示在你的主页上，以后可以在"资料"里改',
      agreeLine: '我同意 {{terms}} 和 {{privacy}}', start: '开始',
      // 画板 ㉟b2（2026-12-22）：邮件链接注册的欢迎一步同时设密码。
      introPassword: '确认名字和所在地，再设一个密码，就可以开始挑战了。',
      password: '密码',
      passwordHint: '至少 {{count}} 个字。下次可以用邮箱和这个密码登录。',
      passwordShort: '至少要 {{count}} 个字（现在 {{length}} 个）',
    },
    country: {
      title: '居住的国家或地区', search: '搜索，中文、英文都可以', guess: '按你的语言和时区猜的',
      common: '常用', none: '没有找到这个国家或地区。', note: '有的知识问答只对某些国家或地区开放。',
    },
    city: {
      title: '选择城市 · {{country}}', search: '搜索城市', current: '现在', none: '不填城市', noneHint: '只用国家',
      hot: '热门', use: '就填「{{name}}」', note: '城市只用来推荐附近发起方的知识问答，别人看不到。',
    },
    security: {
      title: '登录与安全', email: '邮箱', password: '密码', passwordChange: '修改密码',
      passwordNone: '还没设过 · 设一个密码', mfa: '两步验证', mfaOn: '已开启 · 还有 {{count}} 个恢复码',
      mfaOff: '未开启', passkeys: '通行密钥', passkeysNone: '还没有', passkeysCount_one: '{{count}} 个 · {{name}}',
      passkeysCount_other: '{{count}} 个 · {{name}}', identities: '用其他账号登录',
      identitiesNone: '未关联 · 可关联 {{names}}', identitiesNoneNoProvider: '未关联',
      sessions: '登录的设备', sessionsCount_one: '{{count}} 台 · 本机是 {{device}}', sessionsCount_other: '{{count}} 台 · 本机是 {{device}}',
      latest: '最近的登录', all: '全部登录记录', loading: '正在读取', thisDevice: '这台设备',
      emailHint: '登录和收邮件用的地址。',
      what: {
        SUCCESS: '登录成功', MFA_PENDING: '已输入密码，等待两步验证', FAILURE: '没能登录',
        EMAIL_LINK: '用邮件链接登录', OIDC: '用其他账号登录', PASSKEY: '用通行密钥登录',
      },
    },
    mail: {
      title: '通知',
      tableLabel: '通知方式', columns: { what: '通知内容', push: '推送', mail: '邮件' },
      pushOf: '{{kind}}：推送', mailOf: '{{kind}}：邮件',
      failed: '没能保存，请再试一次。', pushDenied: '这个网站的通知被浏览器挡住了。请在浏览器设置里允许通知后再试。',
      kinds: {
        prizes: { title: '奖品与学分', hint: '获奖、待领取、快到期、到账' },
        replies: { title: '发起方的回复', hint: '对话里有新消息' },
        sponsors: { title: '答过的发起方', hint: '有新的知识问答' },
        invitations: { title: '知识问答邀请', hint: '发起方邀请你来答' },
        platform: { title: '平台消息', hint: '新功能与活动' },
      },
      footnote: '验证邮箱、重设密码、转账这类和账号有关的邮件总会发送。推送只在装了 App 或把网页加到主屏幕后才有。',
    },
    blocks: {
      title: '屏蔽与主题', liked: '喜欢的主题', strict: '首页只看喜欢的主题',
      strictHint: '发起方给你的邀请和对话照常收到', blocked: '屏蔽的',
      blockedHint: '不会出现在首页、视频、搜索和通知里，解除后才会再看到',
      unblock: '解除', empty: '没有屏蔽的。',
    },
    prefs: {
      title: 'App 设置',
      currency: '币种', currencyHint: '{{currency}} · 跟着所在国家，现金奖励和转出金额用它显示',
      appearances: { light: '浅色', dark: '深色', system: '跟随系统' },
      appearance: '外观', sound: '音效', soundHint: '交卷、获奖时的短提示音',
      install: '安装 App', installHint: '装了才能收到推送',
    },
    language: { title: '语言', lead: '页面和寄给你的邮件都用这种语言，知识问答也尽量用它。' },
    deletion: {
      title: '删除账号', lead: '申请后 <b>14 天</b>删除。这 14 天里账号照常能用，登录后随时可以撤回。',
      erased: '会删掉', erasedItems: ['名字、头像、邮箱、所在地、资料里的回答', '给发起方的回答、银行账户', '登录的设备和通行密钥'],
      kept: '会留下（不带名字）', keptItems: ['答过的题和成绩，发起方的统计还要用', '法律要求保存的记录，比如学分和转出的记录'],
      wallet: '先去转出学分',
      mail: { lead: '你用邮件登录，账号没有密码。我们把确认链接寄到 <b>{{email}}</b>，点邮件里的链接就申请删除。', send: '寄确认邮件', sent: '确认邮件已寄到 <b>{{email}}</b>。点邮件里的链接，就申请删除。', resend: '没收到，再寄一次', failed: '邮件没有寄出，请稍后再试。' },
      noticeLines: { kudosLeft: '你还有 <b>{balance} 平台支付学分</b>。删除后就不能再转出。', kudosAndRewardsLeft: '你还有 <b>{balance} 平台支付学分</b>和 <b>{count} 份待领的奖品</b>。删除后就不能再转出或领取。' },
      pendingTitle: '账号将在 {{date}} 删除', pendingSince: '{{date}}申请。在那之前账号照常能用。', pendingNote: '撤回后什么都不会变。我们也发了邮件，邮件里同样可以撤回。',
    },
  },
}

const ja: typeof en = {
  set: {
    title: '設定',
    rows: {
      mail: '通知', language: '言語', appearance: '外観',
      security: 'ログインとセキュリティ', blocks: 'ブロックとトピック', preferences: 'アプリの設定',
      id: 'スタッフカウンター', idHint: '主催者の代わりに賞品を渡すときに使います',
      help: 'ヘルプ', terms: '利用規約', privacy: 'プライバシーポリシー', contest: '懸賞キャンペーンの規約', about: 'このアプリについて',
      delete: 'アカウントを削除', mySponsor: '主催者アカウント',
    },
    profile: {
      title: 'プロフィール', cover: 'カバー', changeAvatar: 'アイコンを変える',
      name: '名前', nameHint: 'アイコンと名前はあなたのページに表示されます',
      place: '住んでいる場所', country: '住んでいる国・地域', countryChange: '住んでいる国・地域：{{name}}（タップして変更）',
      chooseCountry: '選ぶ', city: '都市', otherCity: 'ほかの都市…', placeHint: '国・地域は必須です：一部の国・地域だけで受けられるクイズがあります。都市は空欄でもかまいません。',
      postalCleared: '{{code}} は{{city}}の郵便番号ではないため、消しました。',
      postal: '郵便番号', placeHintPostal: '国・地域は必須です：一部の国・地域だけで受けられるクイズがあります。都市と郵便番号は空欄でもかまいません。',
      optional: '以下はすべて任意です。入力すると、あなたに合うクイズが増えます。入力した内容はほかの人にも主催者にも見えません。主催者にわかるのは、条件に合う人のおおよその数だけです。',
      gender: '性別', birthYear: '生まれた年', birthYearPlaceholder: '例：1990', occupation: '職業', interest: '興味（複数選べます）',
      answersHint: '主催者が自分で書いた質問のうち、あなたが答えたものはすべてここにあります。回答は、その主催者のどのクイズが見られるかを決めるためだけに使い、主催者には見えません。',
      save: '保存', saved: '保存しました', partial: '名前と住んでいる場所は保存しました。ほかは保存できませんでした。もう一度お試しください。',
    },
    welcome: {
      title: 'ようこそ', intro: '名前と住んでいる場所を確かめれば、チャレンジを始められます。',
      // 画板 ㉟b2（2026-12-22），㉟b 同样：名字的提示与同意行照画板。
      nameHint: 'プロフィールに表示されます。あとで「基本情報」で変更できます',
      agreeLine: '{{terms}}と{{privacy}}に同意します', start: '始める',
      // 画板 ㉟b2（2026-12-22）：メールリンクの登録の最後でパスワードも決める。
      introPassword: '名前とお住まいの地域を確認し、パスワードを決めれば、挑戦を始められます。',
      password: 'パスワード',
      passwordHint: '{{count}} 文字以上。次回からメールアドレスとこのパスワードでログインできます。',
      passwordShort: '{{count}} 文字以上にしてください（いま {{length}} 文字）',
    },
    country: {
      title: '住んでいる国・地域', search: '検索（日本語・英語）', guess: '言語とタイムゾーンからの推測',
      common: 'よく使う', none: '該当する国・地域がありません。', note: '一部の国・地域だけで受けられるクイズがあります。',
    },
    city: {
      title: '都市を選ぶ · {{country}}', search: '都市を検索', current: '現在', none: '都市を入れない', noneHint: '国だけ',
      hot: '人気', use: '「{{name}}」にする', note: '都市は近くの主催者のクイズをおすすめするためだけに使います。ほかの人には見えません。',
    },
    security: {
      title: 'ログインとセキュリティ', email: 'メールアドレス', password: 'パスワード', passwordChange: 'パスワードを変える',
      passwordNone: '未設定 · パスワードを設定', mfa: '2 段階認証', mfaOn: 'オン · リカバリーコード残り {{count}} 個',
      mfaOff: 'オフ', passkeys: 'パスキー', passkeysNone: 'まだありません', passkeysCount_one: '{{count}} 個 · {{name}}',
      passkeysCount_other: '{{count}} 個 · {{name}}', identities: 'ほかのアカウントでログイン',
      identitiesNone: '未連携 · {{names}} と連携できます', identitiesNoneNoProvider: '未連携',
      sessions: 'ログイン中の端末', sessionsCount_one: '{{count}} 台 · この端末は {{device}}', sessionsCount_other: '{{count}} 台 · この端末は {{device}}',
      latest: '最近のログイン', all: 'すべてのログイン記録', loading: '読み込み中', thisDevice: 'この端末',
      emailHint: 'ログインとメールの受け取りに使うアドレスです。',
      what: {
        SUCCESS: 'ログインしました', MFA_PENDING: 'パスワードを入力、2 段階認証待ち', FAILURE: 'ログインできませんでした',
        EMAIL_LINK: 'メールのリンクでログイン', OIDC: 'ほかのアカウントでログイン', PASSKEY: 'パスキーでログイン',
      },
    },
    mail: {
      title: '通知',
      tableLabel: '通知の方法', columns: { what: '通知内容', push: 'プッシュ', mail: 'メール' },
      pushOf: '{{kind}}：プッシュ', mailOf: '{{kind}}：メール',
      failed: '保存できませんでした。もう一度お試しください。', pushDenied: 'このサイトの通知はブラウザーでブロックされています。ブラウザーの設定で許可してから、もう一度お試しください。',
      kinds: {
        prizes: { title: '賞品とクドス', hint: '当選、受け取り待ち、期限間近、入金' },
        replies: { title: '主催者からの返信', hint: '会話に新しいメッセージ' },
        sponsors: { title: '回答した主催者', hint: '新しいクイズ' },
        invitations: { title: 'クイズへの招待', hint: '主催者からの回答の招待' },
        platform: { title: 'プラットフォームのお知らせ', hint: '新機能とイベント' },
      },
      footnote: 'メールアドレスの確認、パスワードの再設定、送金などアカウントに関するメールは必ず送ります。プッシュ通知は、アプリを入れるかホーム画面に追加したときだけ届きます。',
    },
    blocks: {
      title: 'ブロックとトピック', liked: '好きなトピック', strict: 'ホームは好きなトピックだけ',
      strictHint: '主催者からの招待と会話はこれまでどおり届きます', blocked: 'ブロック中',
      blockedHint: '解除するまで、ホーム、動画、検索、通知に表示されません',
      unblock: '解除', empty: 'ブロックしているものはありません。',
    },
    prefs: {
      title: 'アプリの設定',
      currency: '通貨', currencyHint: '{{currency}} · 住んでいる国に合わせます。現金の報酬と出金額はこの通貨で表示します',
      // P23: one short word each in the board's segment; the platform's 「システムに合わせる」 wraps in it.
      appearances: { light: 'ライト', dark: 'ダーク', system: 'システム' },
      appearance: '外観', sound: '効果音', soundHint: '提出と当選のときの短い音',
      install: 'アプリを入れる', installHint: 'プッシュ通知はアプリを入れると届きます',
    },
    language: { title: '言語', lead: '画面とお送りするメールはこの言語になります。クイズもできるだけこの言語で表示します。' },
    deletion: {
      title: 'アカウントを削除', lead: '申請から <b>14 日後</b>に削除します。その間もアカウントはふだんどおり使え、ログインすればいつでも取り消せます。',
      erased: '削除するもの', erasedItems: ['名前、アイコン、メールアドレス、住んでいる場所、プロフィールの回答', '主催者への回答、銀行口座', 'ログイン中の端末とパスキー'],
      kept: '残るもの（名前なし）', keptItems: ['回答したクイズと成績（主催者の統計に使われます）', '法律で保存が必要な記録（クドスや出金の記録など）'],
      wallet: '先にクドスを出金する',
      mail: { lead: 'メールでログインしているため、パスワードがありません。確認のリンクを <b>{{email}}</b> に送ります。メールのリンクを開くと削除を申請します。', send: '確認メールを送る', sent: '確認メールを <b>{{email}}</b> に送りました。メールのリンクを開くと削除を申請します。', resend: '届かないときはもう一度送る', failed: 'メールを送れませんでした。しばらくしてからもう一度お試しください。' },
      noticeLines: { kudosLeft: 'プラットフォーム支払いのクドスが <b>{balance}</b> 残っています。削除すると出金できなくなります。', kudosAndRewardsLeft: 'プラットフォーム支払いのクドスが <b>{balance}</b>、受け取っていない賞品が <b>{count} 個</b>残っています。削除すると出金も受け取りもできなくなります。' },
      pendingTitle: '{{date}} にアカウントを削除します', pendingSince: '{{date}}に申請しました。それまではふだんどおり使えます。', pendingNote: '取り消しても何も変わりません。メールもお送りしました。メールからも取り消せます。',
    },
  },
}

/** The texts of the account pages, for the tests that compare them with the server's. */
export const accountMessages = { en, zh, ja }
addMessages(APP, accountMessages)

// What the pages say beyond the boards' fixed texts: the device of a session or sign-in, "today" and "yesterday", and
// the titles of the sheets the rows open.
addMessages(APP, {
  en: {
    set: {
      security: { device: '{{browser}} on {{os}}', unknownDevice: 'Unknown device', none: 'No sign-ins yet.' },
      when: { today: 'Today {{time}}', yesterday: 'Yesterday {{time}}' },
      prefs: { currencyTitle: 'Currency', installTitle: 'Install the app' },
    },
  },
  zh: {
    set: {
      security: { device: '{{os}} 上的 {{browser}}', unknownDevice: '不明设备', none: '还没有登录记录。' },
      when: { today: '今天 {{time}}', yesterday: '昨天 {{time}}' },
      prefs: { currencyTitle: '币种', installTitle: '安装 App' },
    },
  },
  ja: {
    set: {
      security: { device: '{{os}} の {{browser}}', unknownDevice: '不明な端末', none: 'ログインの記録はまだありません。' },
      when: { today: '今日 {{time}}', yesterday: '昨日 {{time}}' },
      prefs: { currencyTitle: '通貨', installTitle: 'アプリを入れる' },
    },
  },
})
