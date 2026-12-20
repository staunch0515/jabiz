import { addMessages } from '@jabiz/client'
import { APP } from '../messages'

/**
 * The profile's texts (T1, boards ⑮ ⑮e; the Chinese are the boards' words), part of the app's namespace `app`.
 */
const en = {
  profile: {
    share: 'Share profile',
    shareTitle: 'My achievements',
    copied: 'Link copied',
    edit: 'Edit profile',
    joined: 'Joined {{date}}',
    streak_one: 'Learning {{count}} day in a row',
    streak_other: 'Learning {{count}} days in a row',
    numbersLabel: 'Totals',
    numbers: { answered: 'Answered', passed: 'Passed', lit: 'Skill items unlocked', achievements: 'Achievements' },
    heat: {
      title: 'Last 12 weeks',
      days_one: 'Answered on {{count}} day',
      days_other: 'Answered on {{count}} days',
      empty: 'Answer a quiz and this turns green',
      legend: 'The darker, the more answered that day · the right-hand column is this week (to today)',
      less: 'Less',
      more: 'More',
    },
    skills: {
      title: 'Skills',
      note: '{{lit}} lit, in {{maps}} fields',
      lastLit: 'Lit “{{name}}” last',
      tier: 'You are {{name}}',
      all_one: 'See the {{count}} skill map',
      all_other: 'See all {{count}} skill maps',
      empty: 'No skills lit yet.',
    },
    achievements: {
      title: 'Achievements',
      note_one: '{{count}}',
      note_other: '{{count}}',
      all_one: 'See the {{count}} achievement',
      all_other: 'See all {{count}} achievements',
      empty: 'No achievements yet.',
    },
    toFeed: 'Find quizzes on Home',
    sponsors: {
      title: 'Sponsors you visit',
      answered_one: 'Answered {{count}} time',
      answered_other: 'Answered {{count}} times',
      more_one: '{{count}} more Sponsor',
      more_other: '{{count}} more Sponsors',
    },
    recent: {
      title: 'Answered lately',
      all_one: 'See the {{count}} attempt',
      all_other: 'See all {{count}} attempts',
      passed: 'Passed',
      failed: 'Not passed',
      inProgress: 'In progress',
      submitted: 'Done',
    },
    retry: 'Retry',
  },
}

const zh: typeof en = {
  profile: {
    share: '分享主页',
    shareTitle: '我的成就',
    copied: '已复制链接',
    edit: '编辑资料',
    joined: '{{date}}加入',
    streak_one: '已连续学习 {{count}} 天',
    streak_other: '已连续学习 {{count}} 天',
    numbersLabel: '合计',
    numbers: { answered: '答过', passed: '合格', lit: '点亮的技能点', achievements: '成就' },
    heat: {
      title: '最近 12 周',
      days_one: '答了 {{count}} 天',
      days_other: '答了 {{count}} 天',
      empty: '答了题，这里会变绿',
      legend: '颜色越深，那天答得越多 · 最右一列是本周（到今天）',
      less: '少',
      more: '多',
    },
    skills: {
      title: '技能',
      note: '点亮 {{lit}} 个，在 {{maps}} 个领域',
      lastLit: '最近点亮「{{name}}」',
      tier: '你是{{name}}',
      all_one: '看全部 {{count}} 张技能图',
      all_other: '看全部 {{count}} 张技能图',
      empty: '还没有点亮的技能。',
    },
    achievements: {
      title: '成就',
      note_one: '{{count}} 个',
      note_other: '{{count}} 个',
      all_one: '看全部 {{count}} 个成就',
      all_other: '看全部 {{count}} 个成就',
      empty: '还没有成就。',
    },
    toFeed: '去首页找知识问答',
    sponsors: {
      title: '常去的发起方',
      answered_one: '答过 {{count}} 次',
      answered_other: '答过 {{count}} 次',
      more_one: '还有 {{count}} 个发起方',
      more_other: '还有 {{count}} 个发起方',
    },
    recent: {
      title: '最近答过',
      all_one: '看全部 {{count}} 次',
      all_other: '看全部 {{count}} 次',
      passed: '合格',
      failed: '未合格',
      inProgress: '进行中',
      submitted: '已完成',
    },
    retry: '重试',
  },
}

const ja: typeof en = {
  profile: {
    share: 'プロフィールを共有',
    shareTitle: '私の実績',
    copied: 'リンクをコピーしました',
    edit: 'プロフィールを編集',
    joined: '{{date}}に参加',
    streak_one: '{{count}} 日連続で学習中',
    streak_other: '{{count}} 日連続で学習中',
    numbersLabel: '合計',
    numbers: { answered: '回答', passed: '合格', lit: '解放したスキル項目', achievements: '実績' },
    heat: {
      title: '最近 12 週間',
      days_one: '回答した日 {{count}} 日',
      days_other: '回答した日 {{count}} 日',
      empty: '回答するとここが緑になります',
      legend: '色が濃いほど、その日に多く回答 · 右端の列は今週（今日まで）',
      less: '少',
      more: '多',
    },
    skills: {
      title: 'スキル',
      note: '{{maps}} 分野で {{lit}} 個解放',
      lastLit: '最近解放「{{name}}」',
      tier: 'あなたは{{name}}',
      all_one: 'スキルマップを全部見る（{{count}}）',
      all_other: 'スキルマップを全部見る（{{count}}）',
      empty: '解放したスキルはまだありません。',
    },
    achievements: {
      title: '実績',
      note_one: '{{count}} 個',
      note_other: '{{count}} 個',
      all_one: '{{count}} 個の実績をすべて見る',
      all_other: '{{count}} 個の実績をすべて見る',
      empty: '実績はまだありません。',
    },
    toFeed: 'ホームでクイズを探す',
    sponsors: {
      title: 'よく利用する主催者',
      answered_one: '{{count}} 回回答',
      answered_other: '{{count}} 回回答',
      more_one: 'ほかに {{count}} 件の主催者',
      more_other: 'ほかに {{count}} 件の主催者',
    },
    recent: {
      title: '最近の回答',
      all_one: '{{count}} 回をすべて見る',
      all_other: '{{count}} 回をすべて見る',
      passed: '合格',
      failed: '不合格',
      inProgress: '回答中',
      submitted: '完了',
    },
    retry: '再試行',
  },
}

export const profileMessages = { en, zh, ja }

addMessages(APP, profileMessages)
