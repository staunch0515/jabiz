import { addMessages } from '@jabiz/client'
import { SPONSOR } from '../messages'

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
    help: 'Help',
    areas: {
      home: 'Home', quizzes: 'Quizzes', publications: 'Publications', skills: 'Skills & achievements', scholars: 'Takers',
      money: 'Money', company: 'Your Sponsor pages',
    },
    bottom: {
      home: 'Home', quizzes: 'Quizzes', publications: 'Publications', skills: 'Skills', scholars: 'Takers', money: 'Money',
      company: 'You',
    },
    tabs: {
      home: { home: 'Home' },
      quizzes: { quizzes: 'All quizzes', library: 'Media & texts', products: 'Products' },
      publications: { publications: 'All publications' },
      skills: { maps: 'Skill maps' },
      scholars: { prizes: 'Prize claims', conversations: 'Conversations', notices: 'Notices & announcements',
        'custom-items': 'Custom items' },
      money: { accounts: 'Accounts', transactions: 'Transactions', bills: 'Invoices' },
      company: { page: 'Public page', profile: 'Sponsor profile', staff: 'Staff', challenges: 'Challenges & achievements',
        benefits: 'Sponsored benefits', 'mail-server': 'Mail server' },
    },
    views: {
      quizzes: { library: { all: 'All', media: 'Media', text: 'Texts', prize: 'Prizes' } },
      scholars: { prizes: { redeem: 'In store', cash: 'Cash', digital: 'Digital' } },
      money: { accounts: { wallet: 'Kudos wallet', account: 'Platform fee account', ai: 'AI credit' } },
      company: {
        page: { page: 'Your page', basics: 'Basics', stats: 'Statistics' },
        profile: { overview: 'Overview', verification: 'Company verification' },
        challenges: { challenges: 'Challenges', certificates: 'Certificates' },
        benefits: { catalog: 'Catalog', offers: 'My benefits', conversations: 'Inquiries', purchases: 'Purchases' },
      },
    },
    viewsLabel: '{{tab}}: what to show',
    create: {
      label: 'New',
      quiz: 'New quiz',
      publication: 'New publication',
      notice: 'Send a notice',
      importSettings: 'Import publication settings',
      asset: 'New media or text',
    },
    avatar: {
      label: '{{name}}: public page, Sponsor profile, account',
      fallback: 'Your account',
      hints: {
        page: 'What Takers see of you: edit, preview, statistics',
        profile: 'Basics and company verification',
        staff: 'Who confirms prize claims at the counter for you',
        challenges: 'Your operator\'s challenges, the features they open, certificates',
        benefits: 'Buy and offer benefits with other Sponsors',
        'mail-server': 'Send invitations from your own server',
      },
      me: 'Me',
      account: 'Account & security',
      appearance: 'Appearance',
      appearances: { light: 'Light', dark: 'Dark', system: 'As the device' },
      language: 'Language',
      signOut: 'Sign out',
    },
    account: {
      title: 'Platform fee account',
      intro: 'What pays the platform\'s fees: the cash account (top-ups to cash and the entry fees your quizzes collect).',
      topUp: 'Top up',
    },
    bills: { title: 'Invoices', intro: 'The platform\'s invoices to you and how to pay them.' },
    ai: { title: 'AI credit', intro: 'Your AI credit, what you used this month, and how to buy or give back credit.' },
    benefitsEntry: { title: 'Sponsored benefits', hint: 'Offer your benefits to other Sponsors\' Takers, or buy theirs for yours. They appear under your name at the top right once you hold a benefit role; see how to get one.', link: 'How to open them' },
    conversations: { title: 'Conversations' },
    notices: { title: 'Notices & announcements' },
  },
}

const zh: typeof en = {
  shell: {
    menu: '区域',
    bottomMenu: '常用区域',
    drawer: '打开菜单',
    drawerTitle: '全部区域',
    help: '帮助',
    areas: {
      home: '首页', quizzes: '知识问答', publications: '发布', skills: '技能与成就', scholars: '学者', money: '资金',
      company: '发起方的页面',
    },
    bottom: {
      home: '首页', quizzes: '知识问答', publications: '发布', skills: '技能', scholars: '学者', money: '资金', company: '我',
    },
    tabs: {
      home: { home: '首页' },
      quizzes: { quizzes: '全部知识问答', library: '素材与文字', products: '商品' },
      publications: { publications: '全部发布' },
      skills: { maps: '技能图' },
      scholars: { prizes: '领奖', conversations: '对话', notices: '通知与公告', 'custom-items': '自定义项目' },
      money: { accounts: '账户', transactions: '交易', bills: '账单' },
      company: { page: '公开主页', profile: '发起方资料', staff: '店员', challenges: '挑战与成就', benefits: '合作权益',
        'mail-server': '邮件服务器' },
    },
    views: {
      quizzes: { library: { all: '全部', media: '素材', text: '文字', prize: '奖品' } },
      scholars: { prizes: { redeem: '到店', cash: '现金', digital: '电子' } },
      money: { accounts: { wallet: '学分钱包', account: '平台费账户', ai: 'AI 额度' } },
      company: {
        page: { page: '你的主页', basics: '基本信息', stats: '统计' },
        profile: { overview: '概况', verification: '企业认证' },
        challenges: { challenges: '挑战', certificates: '证书' },
        benefits: { catalog: '权益目录', offers: '我的权益', conversations: '洽谈', purchases: '采购单' },
      },
    },
    viewsLabel: '{{tab}}：显示哪些',
    create: {
      label: '新建',
      quiz: '新建知识问答',
      publication: '新建发布',
      notice: '发通知',
      importSettings: '导入发布设置',
      asset: '新建素材或文字',
    },
    avatar: {
      label: '{{name}}：公开主页、发起方资料、账户',
      fallback: '你的账户',
      hints: {
        page: '学者看到的你：编辑、预览、统计',
        profile: '基本信息、企业认证',
        staff: '谁能在柜台替你确认领奖',
        challenges: '答运营商的挑战，开通奖励方式等功能；证书',
        benefits: '和别的发起方互相采购权益',
        'mail-server': '用自己的服务器发邀请',
      },
      me: '我',
      account: '账户与安全',
      appearance: '外观',
      appearances: { light: '浅色', dark: '深色', system: '跟随设备' },
      language: '语言',
      signOut: '退出',
    },
    account: {
      title: '平台费账户',
      intro: '用来支付平台费用的账户：现金账户（充值到现金的部分，以及你的知识问答收到的入场费）。',
      topUp: '充值',
    },
    bills: { title: '账单', intro: '平台给你的账单与付款方式。' },
    ai: { title: 'AI 额度', intro: '你的 AI 额度、本月的使用情况，以及购买与退回。' },
    benefitsEntry: { title: '合作权益', hint: '把你的权益提供给其他发起方的学者，或为你的学者购买他们的权益。取得权益角色后，右上角你的名字下会出现这一项；看看怎样取得。', link: '怎样开通' },
    conversations: { title: '对话' },
    notices: { title: '通知与公告' },
  },
}

const ja: typeof en = {
  shell: {
    menu: 'エリア',
    bottomMenu: 'よく使うエリア',
    drawer: 'メニューを開く',
    drawerTitle: 'すべてのエリア',
    help: 'ヘルプ',
    areas: {
      home: 'ホーム', quizzes: 'クイズ', publications: '公開', skills: 'スキルと実績', scholars: 'テイカー', money: '資金',
      company: '主催者のページ',
    },
    bottom: {
      home: 'ホーム', quizzes: 'クイズ', publications: '公開', skills: 'スキル', scholars: 'テイカー', money: '資金',
      company: 'わたし',
    },
    tabs: {
      home: { home: 'ホーム' },
      quizzes: { quizzes: 'すべてのクイズ', library: '素材とテキスト', products: '商品' },
      publications: { publications: 'すべての公開' },
      skills: { maps: 'スキルマップ' },
      scholars: { prizes: '景品の受け取り', conversations: 'やり取り', notices: 'お知らせ', 'custom-items': 'カスタム項目' },
      money: { accounts: 'アカウント', transactions: '取引', bills: '請求書' },
      company: { page: '公開ページ', profile: '主催者情報', staff: 'スタッフ', challenges: 'チャレンジと実績',
        benefits: '協賛特典', 'mail-server': 'メールサーバー' },
    },
    views: {
      quizzes: { library: { all: 'すべて', media: '素材', text: 'テキスト', prize: '賞品' } },
      scholars: { prizes: { redeem: '店頭', cash: '現金', digital: 'デジタル' } },
      money: { accounts: { wallet: 'クドスウォレット', account: 'プラットフォーム利用料アカウント', ai: 'AI クレジット' } },
      company: {
        page: { page: 'あなたのページ', basics: '基本情報', stats: '統計' },
        profile: { overview: '概要', verification: '企業認証' },
        challenges: { challenges: 'チャレンジ', certificates: '証明書' },
        benefits: { catalog: '特典カタログ', offers: '自社の特典', conversations: '商談', purchases: '購入' },
      },
    },
    viewsLabel: '{{tab}}：表示するもの',
    create: {
      label: '新規作成',
      quiz: '新しいクイズ',
      publication: '新しい公開',
      notice: 'お知らせを送る',
      importSettings: '公開の設定を読み込む',
      asset: '素材やテキストの新規作成',
    },
    avatar: {
      label: '{{name}}：公開ページ、主催者情報、アカウント',
      fallback: 'あなたのアカウント',
      hints: {
        page: 'テイカーから見えるあなた：編集、プレビュー、統計',
        profile: '基本情報、企業認証',
        staff: 'カウンターで景品の受け取りを確認する人',
        challenges: '運営会社のチャレンジ、開放される機能、証明書',
        benefits: 'ほかの主催者と特典を提供・購入する',
        'mail-server': '自社のサーバーから招待を送る',
      },
      me: 'わたし',
      account: 'アカウントとセキュリティ',
      appearance: '表示',
      appearances: { light: 'ライト', dark: 'ダーク', system: '端末の設定' },
      language: '言語',
      signOut: 'ログアウト',
    },
    account: {
      title: 'プラットフォーム利用料アカウント',
      intro: 'プラットフォームの利用料を支払うアカウント：現金アカウント（現金へのチャージと、クイズの参加費）。',
      topUp: 'チャージ',
    },
    bills: { title: '請求書', intro: 'プラットフォームからの請求書と支払い方法。' },
    ai: { title: 'AI クレジット', intro: 'AI クレジットの残高、今月の利用状況、購入と払い戻し。' },
    benefitsEntry: { title: '協賛特典', hint: '自社の特典をほかの主催者のテイカーに提供したり、ほかの主催者の特典を自社のテイカーのために購入したりできます。特典の権限を得ると、右上のあなたの名前の下にこの項目が表示されます。権限の得かたをご覧ください。', link: '開きかた' },
    conversations: { title: 'やり取り' },
    notices: { title: 'お知らせ' },
  },
}

export const shellMessages = { en, zh, ja }

addMessages(SPONSOR, shellMessages)
