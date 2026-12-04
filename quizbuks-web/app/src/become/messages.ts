import { addMessages } from '@jabiz/client'
import { APP } from '../messages'
import { BRAND } from '../qb/brand'

/**
 * The texts of becoming a scholar and a Sponsor (Q123a; boards ㊹ ㊹b ㊹c ㊹d ㊹e ㉕ ㉕b ㉕c ㉕d, prototype as registered in
 * docs/quizbuks/prototypes.md), in the app's namespace under `become`. The Chinese is the boards' own words; the
 * numbers (minutes, questions, conditions) come from the data. "没合格可以重答" is not said: every quiz is answered
 * once until Q123c (the requester's decision Q2, 2026-12-05).
 */
const en = {
  become: {
    minutes_one: '{{count}} minute', minutes_other: '{{count}} minutes',
    today: 'Today {{time}}',
    scholar: {
      title: 'Become a scholar',
      intro: 'Watch a {{minutes}} video and answer {{count}} questions. Pass, and you are a scholar: you can answer Sponsors\' quizzes, collect prizes and Kudos, light skills and earn achievements.',
      introNoVideo: 'Answer {{count}} questions. Pass, and you are a scholar: you can answer Sponsors\' quizzes, collect prizes and Kudos, light skills and earn achievements.',
      nodeHint: 'Lighting it opens the points after it',
      quizMeta: '{{brand}} · {{count}} questions',
      guest: 'Not a scholar yet? Look around first: the home, the videos and the Sponsors\' pages are all open; you just cannot answer or collect prizes.',
      start: 'Start the challenge',
      later: 'Look around first',
      none: 'The quiz that makes you a scholar is not open yet. Come back a little later.',
      notice: 'Become a scholar first to answer quizzes and collect prizes',
      needed: 'Become a scholar first to answer quizzes and collect prizes: watch a {{minutes}} video and answer {{count}} questions.',
      neededShort: 'Become a scholar first to answer quizzes and collect prizes.',
      action: 'Become a scholar first',
    },
    sponsor: {
      title: 'Become a Sponsor',
      headline: 'Let Takers get to know\nyour products by answering',
      lead: 'Shops, brands and organisations can all hold quizzes, and invite everyone to answer with Kudos and prizes.',
      points: [
        { title: 'Write the quiz', text: 'Upload videos and materials; the AI can write the questions for you.' },
        { title: 'Set the rewards', text: 'Pick one kind of reward for each publication: platform Kudos, cash, a prize collected at your shop or a digital prize, each worth some Kudos.' },
        { title: 'See how it goes', text: 'How many watched, answered and passed, at a glance.' },
      ],
      needs: 'You need: a business licence or proof of your organisation, and an account to be paid into. The review usually takes 1–2 working days.',
      before: 'Before applying',
      gateTitle: 'Light “{{node}}” first',
      gateMeta: 'A skill point of the {{brand}} skill map · {{summary}}',
      summaryAll: 'all {{total}} conditions',
      summaryAny: '1 of {{total}} conditions',
      summaryAtLeast: '{{n}} of {{total}} conditions',
      beforeAnswer: 'Light before answering: {{name}}',
      achievement: 'Earn the achievement “{{name}}”',
      passed: 'Answer “{{name}}” and pass',
      passedMeta: '{{video}}{{count}} questions · No reward',
      passedVideo: '{{duration}} video · ',
      lit: 'Lit',
      notLit: 'Not lit yet',
      start: 'Start the challenge',
      startNote: 'Once it is lit, this becomes “Apply to become a Sponsor”',
      litTitle: '“{{node}}” is lit',
      litMeta: '{{when}} · You can apply now',
      apply: 'Apply to become a Sponsor',
      applyNote: 'Apply with this account; once approved, “Sponsor account” appears in the menu.',
      notOpen: 'Applying is not open yet: the skill point that opens it is not set up. You can still try; we tell you why if it is refused.',
    },
    gates: {
      opened: 'Opened: {{what}}',
      scholar: 'Official status',
      scholarHint: 'You can answer Sponsors\' quizzes, collect prizes and Kudos',
      'sponsor-apply': 'Applying to become a Sponsor',
      'sponsor-applyHint': 'You can also apply later from “Become a Sponsor” in the menu',
      'sponsor-applyStartHint': '“Become a Sponsor” in the menu shows the apply button',
      goHome: 'Go to the home and take a challenge',
      apply: 'Apply to become a Sponsor',
    },
    official: {
      author: 'Official · The platform\'s skill map',
      openEnded: 'Always open · {{count}} answered',
      noReward: 'This quiz has no reward.',
      onceEach: '1 per person',
    },
  },
}

const zh: typeof en = {
  become: {
    minutes_one: '{{count}} 分钟', minutes_other: '{{count}} 分钟',
    today: '今天 {{time}}',
    scholar: {
      title: '先成为学者',
      intro: '看一段 {{minutes}}的视频，答 {{count}} 道题。合格以后你就是正式学者：可以答发起方的知识问答、领奖、记学分，点亮技能、得到成就。',
      introNoVideo: '答 {{count}} 道题。合格以后你就是正式学者：可以答发起方的知识问答、领奖、记学分，点亮技能、得到成就。',
      nodeHint: '点亮后，后面的点才打开',
      quizMeta: '{{brand}} · {{count}} 题',
      guest: '还没成为学者也可以先看看：首页、视频和发起方主页都能看，只是不能答题、领奖。',
      start: '开始挑战',
      later: '先看看',
      none: '成为学者的知识问答还没有开放，请稍后再来。',
      notice: '先成为学者，才能答题和领奖',
      needed: '先成为学者才能答题和领奖：看 {{minutes}}视频、答 {{count}} 道题。',
      neededShort: '先成为学者才能答题和领奖。',
      action: '先成为学者',
    },
    sponsor: {
      title: '成为发起方',
      headline: '让学者通过答题\n认识你的产品',
      lead: '店铺、品牌和机构都可以发起知识问答，用学分和奖品请大家来答。',
      points: [
        { title: '出题', text: '上传视频和资料，题目可以让 AI 帮你出。' },
        { title: '定奖励', text: '每个发布选一种奖励：平台学分、现金、到店兑换的奖品或电子奖品，都折合成学分。' },
        { title: '看效果', text: '多少人看了、答了、合格了，一目了然。' },
      ],
      needs: '需要：营业执照或机构证明、一个收款账户。审核一般 1–2 个工作日。',
      before: '申请之前',
      gateTitle: '先点亮「{{node}}」',
      gateMeta: '{{brand}}技能图上的一个技能点 · {{summary}}',
      summaryAll: '{{total}} 条都要满足',
      summaryAny: '{{total}} 条满足 1 条',
      summaryAtLeast: '{{total}} 条满足 {{n}} 条',
      beforeAnswer: '答之前先点亮：{{name}}',
      achievement: '得到成就「{{name}}」',
      passed: '答「{{name}}」并合格',
      passedMeta: '{{video}}{{count}} 题 · 没有奖励',
      passedVideo: '{{duration}}的视频 · ',
      lit: '已点亮',
      notLit: '还没点亮',
      start: '开始挑战',
      startNote: '点亮以后，这里换成「申请成为发起方」',
      litTitle: '已点亮「{{node}}」',
      litMeta: '{{when}} · 现在可以申请了',
      apply: '申请成为发起方',
      applyNote: '用现在的账号申请，通过后菜单里会出现"发起方账号"',
      notOpen: '申请还没有开放：开放申请的技能点还没设好。也可以先试着申请，不行会告诉你原因。',
    },
    gates: {
      opened: '开放了：{{what}}',
      scholar: '正式身份',
      scholarHint: '可以答发起方的知识问答、领奖、记学分',
      'sponsor-apply': '申请成为发起方',
      'sponsor-applyHint': '以后在菜单「成为发起方」里也能申请',
      'sponsor-applyStartHint': '菜单「成为发起方」里出现申请按钮',
      goHome: '去首页挑战',
      apply: '申请成为发起方',
    },
    official: {
      author: '官方 · 平台的技能图',
      openEnded: '长期开放 · {{count}} 人已答',
      noReward: '这个知识问答没有奖励。',
      onceEach: '每人 1 次',
    },
  },
}

const ja: typeof en = {
  become: {
    minutes_one: '{{count}} 分', minutes_other: '{{count}} 分',
    today: '今日 {{time}}',
    scholar: {
      title: 'まずテイカーになる',
      intro: '{{minutes}}の動画を見て、{{count}} 問に答えます。合格すると正式なテイカーになり、主催者のクイズに答えて賞品を受け取り、クドスを記録し、スキルを点灯して実績を得られます。',
      introNoVideo: '{{count}} 問に答えます。合格すると正式なテイカーになり、主催者のクイズに答えて賞品を受け取り、クドスを記録し、スキルを点灯して実績を得られます。',
      nodeHint: '点灯すると、この先のポイントが開きます',
      quizMeta: '{{brand}} · {{count}} 問',
      guest: 'テイカーになる前でも見ることはできます：ホーム、動画、主催者のページはすべて見られます。回答と賞品の受け取りだけができません。',
      start: 'チャレンジを始める',
      later: 'まず見てみる',
      none: 'テイカーになるクイズはまだ公開されていません。しばらくしてからもう一度どうぞ。',
      notice: '回答して賞品を受け取るには、まずテイカーになってください',
      needed: '回答して賞品を受け取るには、まずテイカーになってください：{{minutes}}の動画を見て、{{count}} 問に答えます。',
      neededShort: '回答して賞品を受け取るには、まずテイカーになってください。',
      action: 'まずテイカーになる',
    },
    sponsor: {
      title: '主催者になる',
      headline: '回答を通じて\nテイカーに商品を知ってもらう',
      lead: 'お店、ブランド、団体はだれでもクイズを主催し、クドスや賞品で回答を呼びかけられます。',
      points: [
        { title: '出題する', text: '動画や資料をアップロード。問題は AI に作ってもらえます。' },
        { title: '報酬を決める', text: '公開ごとに報酬を 1 つ選びます：プラットフォームのクドス、現金、店頭で引き換える賞品、デジタル賞品。どれもクドスに換算します。' },
        { title: '効果を見る', text: '何人が見て、答えて、合格したかがひと目でわかります。' },
      ],
      needs: '必要なもの：営業許可証または団体の証明、受取口座 1 つ。審査は通常 1〜2 営業日です。',
      before: '申請の前に',
      gateTitle: 'まず「{{node}}」を点灯',
      gateMeta: '{{brand}}のスキルマップのスキルポイント · {{summary}}',
      summaryAll: '{{total}} 条件すべて',
      summaryAny: '{{total}} 条件のうち 1 つ',
      summaryAtLeast: '{{total}} 条件のうち {{n}} つ',
      beforeAnswer: '回答の前に点灯：{{name}}',
      achievement: '実績「{{name}}」を得る',
      passed: '「{{name}}」に答えて合格する',
      passedMeta: '{{video}}{{count}} 問 · 報酬なし',
      passedVideo: '{{duration}}の動画 · ',
      lit: '点灯済み',
      notLit: '未点灯',
      start: 'チャレンジを始める',
      startNote: '点灯すると、ここが「主催者に申請する」に変わります',
      litTitle: '「{{node}}」を点灯しました',
      litMeta: '{{when}} · 申請できます',
      apply: '主催者に申請する',
      applyNote: '今のアカウントで申請します。承認されるとメニューに「主催者アカウント」が表示されます。',
      notOpen: '申請はまだ開いていません：申請を開くスキルポイントが設定されていません。申請してみることはでき、断られたときは理由をお知らせします。',
    },
    gates: {
      opened: '開放：{{what}}',
      scholar: '正式な資格',
      scholarHint: '主催者のクイズに答え、賞品を受け取り、クドスを記録できます',
      'sponsor-apply': '主催者への申請',
      'sponsor-applyHint': 'あとからメニューの「主催者になる」でも申請できます',
      'sponsor-applyStartHint': 'メニューの「主催者になる」に申請ボタンが表示されます',
      goHome: 'ホームでチャレンジする',
      apply: '主催者に申請する',
    },
    official: {
      author: '公式 · プラットフォームのスキルマップ',
      openEnded: '常時公開 · {{count}} 人が回答',
      noReward: 'このクイズには報酬がありません。',
      onceEach: '1 人 1 回',
    },
  },
}

addMessages(APP, { en, zh, ja })

/** The brand's name in the language shown (the boards' "好好学习吧"). */
export function brandName(language: string): string {
  const names = BRAND.names as Record<string, string>
  return names[language.slice(0, 2)] ?? names.en ?? BRAND.name
}
