import { addMessages } from '@jabiz/client'
import { SPONSOR } from '../messages'
import { BRAND } from '../qb/brand'

/**
 * The AI consultation's drawer (boards SAI, SAI-s; SAI-m withdrawn 2026-12-21), part of the console's namespace `sponsor`. The fee words are
 * the page's own, never the AI's: the three platform fees and the granted credit, no amounts (board SAI-s rules).
 */
const zh = {
  consult: {
    open: 'AI 咨询',
    title: 'AI 咨询',
    close: '关闭',
    credit: 'AI 额度剩余 {{amount}}',
    buy: '买额度',
    intro: '我能看到{{name}}的知识问答、发布、技能与成就和奖励。我先问几个问题，再给你一份方案。',
    introNoName: '我能看到你的知识问答、发布、技能与成就和奖励。我先问几个问题，再给你一份方案。',
    firstQuestion: '这次最想解决什么？',
    own: '也可以自己写',
    follow: '接着问，比如「第 4 期的奖励给多少合适？」',
    send: '发送',
    thinking: 'AI 正在回答',
    plan: {
      title: '方案',
      scope: `只用${BRAND.names.zh}现有的功能`,
      cases: '推荐的案例',
      steps: '具体做法',
      fees: '费用怎么算',
      feesText: '配送费按开始答题的人数，受众规则费按自定义项目按天，曝光费只在用别人共享的视频时付；从平台费账户付，先用赠送额度。单价见价目表。',
    },
    areas: {
      QUIZ: '知识问答', PUBLICATION: '发布', SKILLS: '技能与成就', REWARD: '奖励', AUDIENCE: '受众',
    },
    go: {
      QUIZ: '新建知识问答', PUBLICATION: '新建发布', SKILLS: '打开技能与成就',
    },
    used: '本次用了 {{amount}} AI 额度',
    short: {
      title: 'AI 额度不够了：',
      figures: '最多可能花费 {{needed}}，目前可用 {{available}}。',
      after: '买了额度就能接着问；之前的对话都留着。',
    },
    failed: {
      title: 'AI 现在有点忙，没能回答。',
      text: '这次没有扣额度，请稍后再试。',
      retry: '再试一次',
    },
    tooLong: '这次对话已经很长了，可以开始新的对话。',
    loadFailed: '没能读出对话，请稍后再试。',
    notice: '对话内容会发给 AI 服务处理，并由平台保存，供改进服务；请勿输入个人信息。',
    noticeLink: 'AI 使用说明',
    privacyLink: '隐私政策',
    agree: '先读一下 AI 使用说明并同意，再开始。',
    newConsult: '开始新的对话',
  },
}

const ja: typeof zh = {
  consult: {
    open: 'AI 相談',
    title: 'AI 相談',
    close: '閉じる',
    credit: 'AI クレジット残り {{amount}}',
    buy: 'クレジットを購入',
    intro: '{{name}}のクイズ、公開、スキルと実績、報酬が見えています。いくつか質問してから、プランをお出しします。',
    introNoName: 'あなたのクイズ、公開、スキルと実績、報酬が見えています。いくつか質問してから、プランをお出しします。',
    firstQuestion: '今回いちばん解決したいことは？',
    own: '自分で書くこともできます',
    follow: '続けて質問できます（例：「第 4 回の報酬はいくらが適切？」）',
    send: '送信',
    thinking: 'AI が回答中',
    plan: {
      title: 'プラン',
      scope: `${BRAND.names.ja}の今ある機能だけで`,
      cases: 'おすすめの事例',
      steps: '具体的なやり方',
      fees: '費用の考え方',
      feesText: '配信料は回答を始めた人数、オーディエンス条件料はカスタム項目ごとの日数、露出料は他の主催者が共有した動画を使うときだけかかります。プラットフォーム料金アカウントから、付与クレジットを先に使って支払います。単価は料金表をご覧ください。',
    },
    areas: {
      QUIZ: 'クイズ', PUBLICATION: '公開', SKILLS: 'スキルと実績', REWARD: '報酬', AUDIENCE: 'オーディエンス',
    },
    go: {
      QUIZ: 'クイズを新規作成', PUBLICATION: '公開を新規作成', SKILLS: 'スキルと実績を開く',
    },
    used: '今回の AI クレジット使用量：{{amount}}',
    short: {
      title: 'AI クレジットが足りません：',
      figures: '最大 {{needed}} かかる可能性があり、利用できるのは {{available}} です。',
      after: 'クレジットを購入すれば続けられます。これまでの会話は残っています。',
    },
    failed: {
      title: 'AI が混み合っていて回答できませんでした。',
      text: 'クレジットは使われていません。少し待ってからもう一度お試しください。',
      retry: 'もう一度試す',
    },
    tooLong: '会話が長くなりました。新しい会話を始めてください。',
    loadFailed: '会話を読み込めませんでした。少し待ってからお試しください。',
    notice: '会話の内容は AI サービスで処理され、サービス改善のためプラットフォームが保存します。個人情報は入力しないでください。',
    noticeLink: 'AI の利用について',
    privacyLink: 'プライバシーポリシー',
    agree: '始める前に「AI の利用について」を読んで同意してください。',
    newConsult: '新しい会話を始める',
  },
}

const en: typeof zh = {
  consult: {
    open: 'AI consultation',
    title: 'AI consultation',
    close: 'Close',
    credit: 'AI credit left {{amount}}',
    buy: 'Buy credit',
    intro: 'I can see {{name}}\'s quizzes, publications, skills and achievements, and rewards. I will ask a few questions, then give you a plan.',
    introNoName: 'I can see your quizzes, publications, skills and achievements, and rewards. I will ask a few questions, then give you a plan.',
    firstQuestion: 'What do you most want to solve this time?',
    own: 'Or write your own',
    follow: 'Ask more, for example "How large should the 4th round\'s reward be?"',
    send: 'Send',
    thinking: 'The AI is answering',
    plan: {
      title: 'Plan',
      scope: `Only with what ${BRAND.names.en} has today`,
      cases: 'Recommended cases',
      steps: 'What to do',
      fees: 'How the fees work',
      feesText: 'The delivery fee is by the number of people who start answering, the audience rule fee by custom item and day, and the exposure fee only when you use a video another Sponsor shared. They are paid from your Platform fee account, granted credit first. See the price list for the rates.',
    },
    areas: {
      QUIZ: 'Quiz', PUBLICATION: 'Publication', SKILLS: 'Skills and achievements', REWARD: 'Reward', AUDIENCE: 'Audience',
    },
    go: {
      QUIZ: 'New quiz', PUBLICATION: 'New publication', SKILLS: 'Open skills and achievements',
    },
    used: 'This answer used {{amount}} of AI credit',
    short: {
      title: 'Not enough AI credit:',
      figures: 'this may cost up to {{needed}} and {{available}} is left. ',
      after: 'Buy credit to go on; the conversation so far stays.',
    },
    failed: {
      title: 'The AI is busy and could not answer.',
      text: 'No credit was used. Please try again in a moment.',
      retry: 'Try again',
    },
    tooLong: 'This conversation has grown long. Start a new one.',
    loadFailed: 'The conversation could not be read. Please try again later.',
    notice: 'The conversation is processed by an AI service and kept by the platform to improve the service. Do not enter personal information.',
    noticeLink: 'AI notice',
    privacyLink: 'Privacy policy',
    agree: 'Read the AI notice and agree to it before you start.',
    newConsult: 'Start a new conversation',
  },
}

export const consultMessages = { en, zh, ja }

addMessages(SPONSOR, consultMessages)
