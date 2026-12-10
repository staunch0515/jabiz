import { addMessages } from '@jabiz/client'
import { SPONSOR } from '../messages'

/** The help centre's texts (Q119h, board S3), part of the Sponsor pages' namespace. */
const en = {
  helpCentre: {
    title: 'Help',
    sections: 'Sections of the help',
    search: 'Find a question',
    placeholder: 'Find a question, e.g. short of Kudos',
    groups: {
      START: 'Before you start', QUIZZES: 'Quizzes', PUBLISH: 'Publishing', SKILLS: 'Skills and achievements',
      TAKERS: 'Takers and prizes', MONEY: 'Money', COMPANY: 'Sponsor profile', TERMS: 'Terms and policies',
    },
    version: 'Version {{n}} · from {{date}}',
    upcoming: 'Version {{n}} from {{date}}',
    // B-3 S3-3: a notice, not terms to agree to, says when it was last updated (board S3: 2026年4月1日更新).
    updated: 'Updated {{date}}',
    readAll: 'Read in full',
    none: 'Nothing here yet.',
    empty: 'No answers match your search.',
    signedOutNote: 'Once you sign in, these questions are also under "?" at the top right of every page, those about the page you are on first.',
    signIn: 'Sign in',
    signUp: 'Sign up',
    languages: 'Language of the page',
  },
}

type Texts = typeof en

const zh: Texts = {
  helpCentre: {
    title: '帮助',
    sections: '帮助的各节',
    search: '找问题',
    placeholder: '找问题，比如：学分不够怎么办',
    groups: {
      START: '开始之前', QUIZZES: '知识问答', PUBLISH: '发布', SKILLS: '技能与成就',
      TAKERS: '学者与领奖', MONEY: '资金', COMPANY: '发起方资料', TERMS: '条款与政策',
    },
    version: '第 {{n}} 版 · {{date}}起',
    upcoming: '第 {{n}} 版 {{date}}起',
    updated: '{{date}}更新',
    readAll: '看全文',
    none: '这里还没有问题。',
    empty: '没有找到相关的问题。',
    signedOutNote: '登录后，这些问题也在每页右上的「?」里，按你正在看的那页先列出来。',
    signIn: '登录',
    signUp: '注册',
    languages: '页面语言',
  },
}

const ja: Texts = {
  helpCentre: {
    title: 'ヘルプ',
    sections: 'ヘルプの項目',
    search: '質問を探す',
    placeholder: '質問を探す（例：クドス不足）',
    groups: {
      START: 'はじめる前に', QUIZZES: 'クイズ', PUBLISH: '公開', SKILLS: 'スキルと実績',
      TAKERS: 'テイカーと賞品', MONEY: '資金', COMPANY: '主催者情報', TERMS: '規約とポリシー',
    },
    version: '第 {{n}} 版 · {{date}}から',
    upcoming: '第 {{n}} 版 {{date}}から',
    updated: '{{date}}更新',
    readAll: '全文を見る',
    none: 'まだ質問はありません。',
    empty: '該当する質問はありません。',
    signedOutNote: 'ログインすると、これらの質問は各ページ右上の「?」にも表示され、見ているページに関するものから並びます。',
    signIn: 'ログイン',
    signUp: '登録',
    languages: 'ページの言語',
  },
}

addMessages(SPONSOR, { en, zh, ja })
