import { addMessages } from '@jabiz/client'
import { SPONSOR } from '../messages'

/** Board QB5 (canvas MoDRs 1797821444-da09): which questions each Taker answers, in the publication's quiz section. */
const zh = {
  publishing: {
    draw: {
      title: '每人答哪些题',
      all: '每人全部都考',
      allHint: '每人答这个版本的全部题目。',
      allTooMany: '这个知识问答有 {{questionCount}} 题，超过每次至多 {{max}} 题，不能全考。',
      random: '从全部里随机抽',
      randomHint: '每人从 {{questionCount}} 题中随机抽一定数量。',
      randomHintNone: '每人从版本的题目中随机抽一定数量。',
      difficulty: '按难度抽',
      difficultyHint: '每人抽易、中、难各几题。',
      group: '按分组抽',
      groupHint: '每人从每组抽几题；不看难度。',
      groupNone: '这个版本没有分组：先在题库里把题目分组，存成新版本。',
      groupName: '组',
      groupQuota: '每人抽几题',
      groupHas_other: '这组有 {{count}} 题',
      groupEach: '每人',
      groupUnit: '题',
      ungrouped: '未分组',
      total: '每人 {{total}} 题 · 满分 {{fullScore}} 分',
      totalNoScore: '每人 {{total}} 题',
      takerSees: '学者看到「从 {{n}} 题中随机 {{k}} 题」',
      refill: '所选版本的分组变了，要重新填。',
    },
  },
}

const ja: typeof zh = {
  publishing: {
    draw: {
      title: '各学者に出題する問題',
      all: '全問出題する',
      allHint: 'このバージョンの全問題を出題します。',
      allTooMany: 'このクイズは {{questionCount}} 問あり、1 回あたりの上限 {{max}} 問を超えるため、全問出題はできません。',
      random: '全問題から無作為に出題',
      randomHint: '{{questionCount}} 問から決まった数を無作為に出題します。',
      randomHintNone: 'バージョンの問題から決まった数を無作為に出題します。',
      difficulty: '難易度別に出題',
      difficultyHint: '易・中・難をそれぞれ何問出題するか決めます。',
      group: 'グループ別に出題',
      groupHint: 'グループごとに何問出題するか決めます。難易度は見ません。',
      groupNone: 'このバージョンにはグループがありません。問題バンクで問題をグループに分け、新しいバージョンを保存してください。',
      groupName: 'グループ',
      groupQuota: '出題数',
      groupHas_other: 'このグループは {{count}} 問',
      groupEach: '1 人',
      groupUnit: '問',
      ungrouped: '未分類',
      total: '1 人 {{total}} 問 · 満点 {{fullScore}} 点',
      totalNoScore: '1 人 {{total}} 問',
      takerSees: '学者には「{{n}} 問から無作為に {{k}} 問」と表示されます',
      refill: '選んだバージョンのグループが変わりました。入力し直してください。',
    },
  },
}

const en = {
  publishing: {
    draw: {
      title: 'Which questions each Learner answers',
      all: 'Ask every question',
      allHint: 'Each Learner answers all questions of the version.',
      allTooMany: 'This quiz has {{questionCount}} questions, more than the {{max}} allowed per attempt, so not all can be asked.',
      random: 'Draw from all questions',
      randomHint: 'Each Learner gets a number of the {{questionCount}} questions, drawn at random.',
      randomHintNone: 'Each Learner gets a number of the version\'s questions, drawn at random.',
      difficulty: 'Draw by difficulty',
      difficultyHint: 'Each Learner gets a number of easy, medium and hard questions.',
      group: 'Draw by group',
      groupHint: 'Each Learner gets a number of questions from each group; difficulty is not used.',
      groupNone: 'This version has no groups: group the questions in the question bank and save a new version first.',
      groupName: 'Group',
      groupQuota: 'Questions per Learner',
      groupHas_one: '{{count}} question in this group',
      groupHas_other: '{{count}} questions in this group',
      groupEach: 'Each',
      groupUnit: 'questions',
      ungrouped: 'Not grouped',
      total: '{{total}} questions per Learner · full score {{fullScore}}',
      totalNoScore: '{{total}} questions per Learner',
      takerSees: 'Learners see "{{k}} of {{n}} at random"',
      refill: 'The groups of the chosen version changed: fill them in again.',
    },
  },
}

export const drawMessages = { en, zh, ja }

addMessages(SPONSOR, drawMessages)
