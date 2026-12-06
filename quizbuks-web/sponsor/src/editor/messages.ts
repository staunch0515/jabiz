import { addMessages } from '@jabiz/client'
import { SPONSOR } from '../messages'

/** The texts of the editors' shared parts (Q119b): the language switch and the page's sections. */
const en = {
  editorLanguage: {
    label: 'Language of the texts',
    base: '{{language}} · main',
    pending_one: '{{language}} · {{count}} to do',
    pending_other: '{{language}} · {{count}} to do',
  },
  editorPage: {
    outline: 'Parts of the page',
    edit: 'Change',
    view: 'View',
    close: 'Done',
    done: 'Complete',
    todo: 'Needs you',
    takerSees: 'What Takers see',
    topics: 'Topics',
    inLanguage: 'In {{language}}: write each text below the original. Questions, options, right answers and points are the main language\'s.',
  },
}

const zh: typeof en = {
  editorLanguage: {
    label: '文字的语言',
    base: '{{language}} · 主',
    pending_one: '{{language}} · 差 {{count}} 处',
    pending_other: '{{language}} · 差 {{count}} 处',
  },
  editorPage: {
    outline: '页面的各节',
    edit: '改',
    view: '看',
    close: '收起',
    done: '已完成',
    todo: '要你处理',
    takerSees: '学者看到的',
    topics: '主题词',
    inLanguage: '{{language}}：在每段原文下面写译文。题目、选项、正确答案与分值都照主语言。',
  },
}

const ja: typeof en = {
  editorLanguage: {
    label: 'テキストの言語',
    base: '{{language}} · メイン',
    pending_one: '{{language}} · 残り {{count}}',
    pending_other: '{{language}} · 残り {{count}}',
  },
  editorPage: {
    outline: 'ページの各部',
    edit: '変更',
    view: '見る',
    close: '閉じる',
    done: '完了',
    todo: '要対応',
    takerSees: 'テイカーに見える画面',
    topics: 'トピック',
    inLanguage: '{{language}}：原文の下にそれぞれの訳を書きます。問題、選択肢、正解、配点はメイン言語のものです。',
  },
}

export const editorMessages = { en, zh, ja }

addMessages(SPONSOR, editorMessages)
