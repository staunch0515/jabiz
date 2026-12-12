import { addMessages } from '@jabiz/client'
import { SPONSOR } from '../messages'
import { BRAND } from '../qb/brand'

/**
 * The frame's texts (F-F3; Q119a), part of the Sponsor app's namespace `sponsor`: the areas' names (in the top row and
 * the phone's drawer), their short names in the phone's bottom menu, the tabs and their views, "+ New", the menu under
 * the Sponsor's name and the pages the areas added. The names are in docs/quizbuks/glossary.md (the requester may
 * change them).
 */
const en = {
  shell: {
    menu: 'Areas',
    bottomMenu: 'Main areas',
    drawer: 'Open the menu',
    drawerTitle: 'All areas',
    /** Boards S6a, S7: the mark's words, the product's name and the role, apart. */
    wordmark: { product: BRAND.names.en, role: 'for Sponsors' },
    waiting: '{{count}} waiting on you',
    help: 'Help',
    areas: {
      home: 'Today', quizzes: 'Quizzes', publications: 'Publications', skills: 'Skills', scholars: 'Takers',
      money: 'Money', company: 'Your Sponsor pages',
    },
    bottom: {
      home: 'Today', quizzes: 'Quizzes', publications: 'Publications', skills: 'Skills', scholars: 'Takers', money: 'Money',
      company: 'You',
    },
    tabs: {
      home: { home: 'Today' },
      quizzes: { quizzes: 'All quizzes' },
      publications: { publications: 'All publications' },
      skills: { maps: 'Skill maps', achievements: 'Achievements' },
      scholars: { prizes: 'Prize claims', conversations: 'Conversations', notices: 'Notices & announcements', invitations: 'Invitation lists',
        'custom-items': 'Custom items' },
      money: { accounts: 'Accounts', transactions: 'Transactions', bills: 'Invoices' },
      company: { inbox: 'Platform messages', page: 'Public page', products: 'Products', library: 'Asset library',
        staff: 'Staff', challenges: 'Challenges & achievements', profile: 'Sponsor profile', 'mail-server': 'Mail server',
        benefits: 'Sponsored benefits' },
    },
    views: {
    },
    viewsLabel: '{{tab}}: what to show',
    create: {
      label: 'New',
      quiz: 'Quiz',
      publication: 'Publication',
      notice: 'Notice',
      skill: 'Skill map',
      achievement: 'Achievement',
      hints: {
        quiz: 'Write a set of questions',
        publication: 'Pick a quiz, set the dates and the rewards',
        notice: 'To Takers who answered or may take the challenge',
        skill: 'Another map of skills for Takers to light',
        achievement: 'Recognition Takers earn on the way',
      },
    },
    avatar: {
      label: '{{name}}: public page, Sponsor profile, account',
      fallback: 'Your account',
      unread: '{{count}} unread',
      account: 'Account & security',
      appearance: 'Language & appearance',
      signOut: 'Sign out',
      me: 'Me',
      hints: {
        page: 'How Takers see you: edit, preview, statistics',
        products: 'Products beside your page and your quizzes',
        library: 'Videos, articles, pictures, prize cards and texts you reuse',
        profile: 'Basic details, company verification',
        staff: 'Who may confirm prizes at the counter for you',
        challenges: "Your operator's challenges open reward methods and more; certificates",
        benefits: 'Buy from and sell to other Sponsors',
        'mail-server': 'Send invitations from your own server',
        account: 'Password, passkeys, devices signed in',
      },
    },
    account: {
      title: 'Platform fee account',
      intro: 'What pays the platform\'s fees: the cash account (top-ups to cash and the entry fees your quizzes collect).',
      topUp: 'Top up',
    },
    bills: { title: 'Invoices', intro: 'The platform\'s invoices to you and how to pay them.' },
    ai: { title: 'AI credit', intro: 'Your AI credit, what you used this month, and how to buy or give back credit.' },
    conversations: { title: 'Conversations' },
    notices: { title: 'Notices & announcements' },
    settings: { title: 'Language & appearance', language: 'Language', appearance: 'Appearance',
      appearances: { light: 'Light', dark: 'Dark', system: 'As the device' } },
    inbox: { title: 'Platform messages', intro: 'What the platform tells you: announcements, and messages that ask you to do something.' },
    /** Staging 12-12: a part of a page that failed while drawing; the frame stays (`PageErrorBoundary`). */
    failed: { title: 'This part of the page could not be shown', text: 'Nothing you saved is lost. Try again, or reload the page.',
      retry: 'Try again', reload: 'Reload the page' },
  },
}

const zh: typeof en = {
  shell: {
    menu: '区域',
    bottomMenu: '常用区域',
    drawer: '打开菜单',
    drawerTitle: '全部区域',
    /** Boards S6a, S7: the mark's words, the product's name and the role, apart. */
    wordmark: { product: BRAND.names.zh, role: '发起方' },
    waiting: '{{count}} 件等你处理',
    help: '帮助',
    areas: {
      home: '今天', quizzes: '知识问答', publications: '发布', skills: '技能', scholars: '学者', money: '资金',
      company: '发起方的页面',
    },
    bottom: {
      home: '今天', quizzes: '知识问答', publications: '发布', skills: '技能', scholars: '学者', money: '资金', company: '我',
    },
    tabs: {
      home: { home: '今天' },
      quizzes: { quizzes: '全部知识问答' },
      publications: { publications: '全部发布' },
      skills: { maps: '技能图', achievements: '成就' },
      scholars: { prizes: '领奖', conversations: '对话', notices: '通知与公告', invitations: '邀请名单', 'custom-items': '自定义项目' },
      money: { accounts: '账户', transactions: '交易', bills: '账单' },
      company: { inbox: '平台的消息', page: '公开主页', products: '商品', library: '素材库', staff: '店员',
        challenges: '挑战与成就', profile: '发起方资料', 'mail-server': '邮件服务器', benefits: '合作权益' },
    },
    views: {
    },
    viewsLabel: '{{tab}}：显示哪些',
    create: {
      label: '新建',
      quiz: '知识问答',
      publication: '发布',
      notice: '通知',
      skill: '技能',
      achievement: '成就',
      hints: {
        quiz: '写一套题',
        publication: '选一个知识问答，定时间和奖励',
        notice: '发给答过或能挑战的学者',
        skill: '再建一张技能图，给学者画成长路线',
        achievement: '学者一路上得到的表彰',
      },
    },
    avatar: {
      label: '{{name}}：公开主页、发起方资料、账户',
      fallback: '你的账户',
      unread: '{{count}} 条未读',
      account: '账户与安全',
      appearance: '语言与外观',
      signOut: '退出',
      me: '我',
      hints: {
        page: '学者看到的你：编辑、预览、统计',
        products: '主页和知识问答旁的商品',
        library: '视频、文章、图片、奖品卡片和常用文字',
        profile: '基本信息、企业认证',
        staff: '谁能在柜台替你确认领奖',
        challenges: '答运营商的挑战，开通奖励方式等功能；证书',
        benefits: '和别的发起方互相采购',
        'mail-server': '用自己的服务器发邀请',
        account: '密码、通行密钥、登录设备',
      },
    },
    account: {
      title: '平台费账户',
      intro: '用来支付平台费用的账户：现金账户（充值到现金的部分，以及你的知识问答收到的入场费）。',
      topUp: '充值',
    },
    bills: { title: '账单', intro: '平台给你的账单与付款方式。' },
    ai: { title: 'AI 额度', intro: '你的 AI 额度、本月的使用情况，以及购买与退回。' },
    conversations: { title: '对话' },
    notices: { title: '通知与公告' },
    settings: { title: '语言与外观', language: '语言', appearance: '外观',
      appearances: { light: '浅色', dark: '深色', system: '跟随设备' } },
    inbox: { title: '平台的消息', intro: '平台告诉你的事：公告，以及需要你处理的消息。' },
    failed: { title: '这部分页面没能显示', text: '已保存的内容不会丢失。请重试，或重新加载页面。', retry: '重试', reload: '重新加载页面' },
  },
}

const ja: typeof en = {
  shell: {
    menu: 'エリア',
    bottomMenu: 'よく使うエリア',
    drawer: 'メニューを開く',
    drawerTitle: 'すべてのエリア',
    /** Boards S6a, S7: the mark's words, the product's name and the role, apart. */
    wordmark: { product: BRAND.names.ja, role: '主催者' },
    waiting: '対応待ち {{count}} 件',
    help: 'ヘルプ',
    areas: {
      home: '今日', quizzes: 'クイズ', publications: '公開', skills: 'スキル', scholars: 'テイカー', money: '資金',
      company: '主催者のページ',
    },
    bottom: {
      home: '今日', quizzes: 'クイズ', publications: '公開', skills: 'スキル', scholars: 'テイカー', money: '資金',
      company: 'わたし',
    },
    tabs: {
      home: { home: '今日' },
      quizzes: { quizzes: 'すべてのクイズ' },
      publications: { publications: 'すべての公開' },
      skills: { maps: 'スキルマップ', achievements: '実績' },
      scholars: { prizes: '賞品の受け取り', conversations: 'やり取り', notices: 'お知らせ', invitations: '招待リスト', 'custom-items': 'カスタム項目' },
      money: { accounts: 'アカウント', transactions: '取引', bills: '請求書' },
      company: { inbox: 'プラットフォームからのメッセージ', page: '公開ページ', products: '商品', library: '素材ライブラリ',
        staff: 'スタッフ', challenges: 'チャレンジと実績', profile: '主催者情報', 'mail-server': 'メールサーバー',
        benefits: '協賛特典' },
    },
    views: {
    },
    viewsLabel: '{{tab}}：表示するもの',
    create: {
      label: '新規作成',
      quiz: 'クイズ',
      publication: '公開',
      notice: 'お知らせ',
      skill: 'スキル',
      achievement: '実績',
      hints: {
        quiz: '問題をひとそろい書く',
        publication: 'クイズを選び、期間と報酬を決める',
        notice: '答えたテイカー、挑戦できるテイカーに送る',
        skill: 'もう一枚スキルマップを作り、テイカーの成長の道を描く',
        achievement: 'テイカーが道の途中で受け取る表彰',
      },
    },
    avatar: {
      label: '{{name}}：公開ページ、主催者情報、アカウント',
      fallback: 'あなたのアカウント',
      unread: '未読 {{count}} 件',
      account: 'アカウントとセキュリティ',
      appearance: '言語と表示',
      signOut: 'ログアウト',
      me: 'わたし',
      hints: {
        page: 'テイカーから見たあなた：編集、プレビュー、統計',
        products: '公開ページとクイズの横に出す商品',
        library: '動画、記事、画像、賞品カード、よく使う文章',
        profile: '基本情報、企業認証',
        staff: 'カウンターで代わりに賞品の受け取りを確認できる人',
        challenges: '運営パートナーのチャレンジに答えて報酬の方法などを開く；証明書',
        benefits: 'ほかの主催者と互いに仕入れる',
        'mail-server': '自分のサーバーから招待を送る',
        account: 'パスワード、パスキー、ログイン中の端末',
      },
    },
    account: {
      title: 'プラットフォーム利用料アカウント',
      intro: 'プラットフォームの利用料を支払うアカウント：現金アカウント（現金へのチャージと、クイズの参加費）。',
      topUp: 'チャージ',
    },
    bills: { title: '請求書', intro: 'プラットフォームからの請求書と支払い方法。' },
    ai: { title: 'AI クレジット', intro: 'AI クレジットの残高、今月の利用状況、購入と払い戻し。' },
    conversations: { title: 'やり取り' },
    notices: { title: 'お知らせ' },
    settings: { title: '言語と表示', language: '言語', appearance: '表示',
      appearances: { light: 'ライト', dark: 'ダーク', system: '端末の設定' } },
    inbox: { title: 'プラットフォームからのメッセージ', intro: 'プラットフォームからのお知らせと、対応が必要なメッセージ。' },
    failed: { title: 'ページのこの部分を表示できませんでした', text: '保存した内容は失われていません。もう一度試すか、ページを再読み込みしてください。',
      retry: 'もう一度試す', reload: 'ページを再読み込み' },
  },
}

export const shellMessages = { en, zh, ja }

addMessages(SPONSOR, shellMessages)
