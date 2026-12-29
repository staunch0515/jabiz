// The product's terms (F-F5, docs/quizbuks/first-launch-spec.md; backend/quizbuks/CLAUDE.md "称呼"): the side that
// answers is 学者 / 学者 / Learner (in Japanese too since 2026-12-19, replacing テイカー; in English Learner since
// 2026-12-29, replacing Taker), the side that publishes is
// 发起方 / 主催者 / Sponsor. Every text a person reads
// is scanned for the words they replace; an exception names its file, its word and why. F-F5b: the parts of the
// product have names of their own, never "后台" / "管理画面" / "console" (glossary.md). Run with `node --test`.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..', '..')

/** The words replaced, in every language's texts (a Chinese word in a Japanese text is as wrong). */
export const STOP_WORDS = [
  { word: /商户/g, use: '发起方' },
  { word: /商家/g, use: '发起方' },
  { word: /答题者/g, use: '学者' },
  // 「答题人次」 is 答题 + the count unit 人次 (person-times, board ㉑c), not the replaced name 答题人.
  { word: /答题人(?!次)/g, use: '学者' },
  { word: /回答者/g, use: '学者' },
  // 2026-12-19 (the requester): the Japanese texts call the one who answers 学者 too, no longer テイカー (F-F5).
  { word: /テイカー/g, use: '学者（日文也是学者，需求方 2026-12-19）' },
  { word: /スポンサー/g, use: '主催者' },
  { word: /加盟店/g, use: '主催者' },
  { word: /\bmerchants?\b/gi, use: 'Sponsor' },
  { word: /\bquiz[- ]takers?\b/gi, use: 'Learner' },
  // 2026-12-29 (the requester): in English the one who answers is a Learner, no longer a Taker. Texts only, outside
  // comments: the code's word stays taker (TAKER, /taker/, the message keys), only what people read changes.
  { word: /\bTakers?\b/g, use: 'Learner（英文，需求方 2026-12-29）', textsOnly: true },
  // 2026-11-29 (the requester): in Chinese a quiz is 知识问答, never "Quiz" or 测验; Chinese lines only (a line with
  // Han characters and no kana), the brand QuizBuks and code words (quizId, QUIZ) not being the word.
  { word: /(?<![A-Za-z0-9_.{@/-])Quiz(?![A-Za-z0-9_])/g, use: '知识问答（中文）', zhOnly: true },
  { word: /测验/g, use: '知识问答', zhOnly: true },
  // The same day, later: 模版 (the sponsor's quiz) and 答卷 (the quiz a taker answers) are 知识问答 too.
  { word: /模版/g, use: '知识问答', zhOnly: true },
  { word: /答卷/g, use: '知识问答', zhOnly: true },
  // 2026-12-12 launch audit (A-08～A-10, A-18, A-20, B-12, B-13, C-1, C-6, E-10): the one who answers is never a
  // customer, the counter's code is 领奖码, buttons say 挑战 (never 去答), the granted credit is 赠送额度, the library is
  // 素材库, the platform is not 总部, and watching a video is no longer needed before answering (Q121b).
  { word: /顾客/g, use: '学者', launchAudit: true },
  { word: /お客様/g, use: '学者 / 主催者', launchAudit: true },
  { word: /\bcustomers?\b/gi, use: 'Learner', textsOnly: true, launchAudit: true },
  { word: /通行码/g, use: '领奖码', launchAudit: true },
  { word: /去答/g, use: '挑战 / 去挑战', zhOnly: true, launchAudit: true },
  { word: /平台费 ?Kudos/g, use: '赠送额度', launchAudit: true },
  { word: /\bplatform fee Kudos\b/gi, use: 'granted credit', textsOnly: true, launchAudit: true },
  { word: /プラットフォーム料金の ?Kudos|利用料 ?(?:クドス|Kudos)/g, use: '付与クレジット', launchAudit: true },
  { word: /资源库/g, use: '素材库', launchAudit: true },
  { word: /リソースライブラリ/g, use: '素材ライブラリ', launchAudit: true },
  { word: /参加者|受験者|解答者/g, use: '学者', launchAudit: true },
  { word: /客户匹配/g, use: '受众', launchAudit: true },
  { word: /顧客マッチング/g, use: '対象', launchAudit: true },
  { word: /总部/g, use: '平台', launchAudit: true },
  { word: /赞助商/g, use: '发起方', launchAudit: true },
  { word: /看完(?:才能|即可)答|须先?看完|見終わってから回答|見れば回答/g, use: '（不再要求看完视频，Q121b）', launchAudit: true },
  { word: /\bmust (?:be )?watch(?:ed)?\b/gi, use: '(watching is no longer required, Q121b)', textsOnly: true, launchAudit: true },
  // 2026-12-20 (the requester): a skill-tree node is unlocked, 解放する (解放済み, 解放の条件), and an achievement is
  // 獲得 (実績を獲得); 点灯 is no longer the Japanese word (Chinese keeps 点亮).
  { word: /点灯/g, use: '解放（スキル）/ 獲得（実績）', kaihou: true },
]

/** A line of Chinese text: Han characters and no kana (a Japanese line has kana, and keeps クイズ / Quiz). */
const isChinese = (text) => /[\u4e00-\u9fff]/.test(text) && !/[\u3040-\u30ff]/.test(text)

/**
 * Where people's texts are: the three front ends' messages and pages, the server's messages and the display texts in
 * its code (roles, dictionaries), the business site, the legal drafts, the store listings and the help texts. Tests are left out:
 * they assert the texts, and a test of a refused word must name it.
 */
const SCANNED = [
  { dir: 'quizbuks-web/app/src', ext: ['.ts', '.tsx'] },
  { dir: 'quizbuks-web/sponsor/src', ext: ['.ts', '.tsx'] },
  { dir: 'quizbuks-web/maintenance', ext: ['.html', '.js', '.mjs', '.json'] },
  { dir: 'quizbuks-web/biz/src', ext: ['.mjs', '.json', '.js'] },
  { dir: 'quizbuks-web/brands', ext: ['.json'] },
  { dir: 'backend/quizbuks/admin-extension/src', ext: ['.ts', '.tsx'] },
  // The AI help's manuals in all three languages (the launch audit, 2026-12-12: the Japanese and English ones too).
  { dir: 'backend/quizbuks/src/main/resources', ext: ['.properties', '.txt', '.json', '.sql', '.html', '.zh.md', '.ja.md', '.en.md'] },
  // The code's display texts: role names, dictionaries, legal drafts' titles. Its comments are in English.
  { dir: 'backend/quizbuks/src/main/java', ext: ['.java'], cjkOnly: true },
  { dir: 'docs/quizbuks/legal', ext: ['.md'] },
  { dir: 'docs/quizbuks/store', ext: ['.md'] },
  // The help centre's texts kept in the repository (F-C1d), published by the content administrators.
  { dir: 'docs/quizbuks/help', ext: ['.md'] },
  // F-LAUNCH: the first launch's sample handed to the requester (its comments and content are read and copied).
  { dir: 'docs/quizbuks/first-launch-sample', ext: ['.yml', '.json', '.md'] },
]

/**
 * F-F5b (requester, 2026-11-07): no text a person reads calls a part of the product "后台" (back office) or the like.
 * The sponsor side is 好好学习吧发起方 / 发起方页面, the operators' 运营商管理系统, the platform's 好好学习吧平台管理系统
 * (and the same in Japanese and English, docs/quizbuks/glossary.md). Other companies' names for their own products
 * stay as they are: "Shopify 后台" / "Shopify 管理画面" (Shopify's admin), Google's "Play Console".
 * The English words are looked for in texts only (messages, content, Markdown, pages): code comments say "console".
 */
export const RETIRED_NAMES = [
  { word: /(?<!Shopify ?)后台/g, use: '发起方页面 / 运营商管理系统 / 平台管理系统' },
  { word: /(?<!Shopify ?)管理画面/g, use: '主催者ページ / 運営パートナー管理システム / <ブランド> 管理システム' },
  { word: /コンソール/g, use: '主催者ページ' },
  // 2026-11-07: the operators are 運営パートナー in Japanese; their system's earlier name is retired.
  { word: /運営会社管理システム/g, use: '運営パートナー管理システム' },
  { word: /\bsponsors?(?:'|’)?s? console\b/gi, use: 'the Sponsor app / <brand> for Sponsors', textsOnly: true },
  { word: /\b(?:your|the) console\b/gi, use: 'the Sponsor app', textsOnly: true },
  { word: /\bAdministration\b/g, use: '<brand> Management System', textsOnly: true },
  { word: /\bback[- ]?office\b/gi, use: 'Operator Management System', textsOnly: true },
]

/** Files that are texts as a whole (not code with comments): the English retired names are looked for there. */
const isText = (file) => /messages[^/]*\.ts$|biz\/src\/content\/|\.(properties|md|html)$/.test(file)

/** A comment line of code (the English words are looked for in the texts, not in what the code says to developers). */
const isComment = (file, text) =>
  file.endsWith('.properties') ? /^\s*#/.test(text) : /\.m?[jt]sx?$/.test(file) && /^\s*(\/\/|\/\*|\*)/.test(text)

/** Documents written for the requester to read, scanned as a whole for the replaced terms too (F-LAUNCH). */
const WHOLE_DOCS = ['docs/quizbuks/first-launch-guide.md']

/** Whole documents people read besides SCANNED, for the retired names: the operators' manual and troubleshooting. */
const RETIRED_DOCS = [
  'docs/quizbuks/operations.md',
  'docs/quizbuks/troubleshooting.md',
  // F-LAUNCH: the one page for the requester.
  'docs/quizbuks/first-launch-guide.md',
]

/**
 * Folders where the launch audit's words (2026-12-12, `launchAudit` above) are not yet looked for, while another work
 * package rewrites their texts. Empty since the help centre's drafts, the legal drafts, the troubleshooting entries and
 * the business site follow the glossary (the words they keep on purpose are in EXCEPTIONS, line by line).
 */
export const LAUNCH_AUDIT_PENDING = []

/**
 * Folders where 点灯 (2026-12-20, `kaihou` above) is not yet looked for. Empty: #1174 rewrote the taker app and the
 * sponsor side's copy of its shared parts to 解放, so 点灯 is checked everywhere.
 */
export const KAIHOU_PENDING = []

/**
 * Files whose texts may keep a word, each with the reason; `line` (text the line contains) narrows it to the lines
 * meant, so the rest of the file is still checked.
 */
export const EXCEPTIONS = [
  {
    file: 'quizbuks-web/sponsor/src/publishing/MailServerPage.tsx',
    word: /merchant/,
    why: 'A comment names the plan file docs/quizbuks/plans/Q29-merchant-mail-server.md, kept as it was written.',
  },
  { file: 'docs/quizbuks/help/sponsor-areas.md', word: /资源库|リソースライブラリ/, line: '素材', why: '旧菜单名对照：迁移说明写出原来的菜单名（左）与现在的位置（右），供记得旧菜单的发起方查找。' },
  { file: 'docs/quizbuks/help/sponsor-areas.md', word: /お客様/, line: '学者', why: '旧菜单名对照：迁移说明写出原来的菜单名（左）与现在的位置（右），供记得旧菜单的发起方查找。' },
  { file: 'docs/quizbuks/help/sponsor-areas.md', word: /[Cc]ustomers?/, line: 'Learners', why: '旧菜单名对照：迁移说明写出原来的菜单名（左）与现在的位置（右），供记得旧菜单的发起方查找。' },
  { file: 'docs/quizbuks/troubleshooting.md', word: /看完(?:才能|即可)答|見終わってから回答|\bmust (?:be )?watch(?:ed)?\b/, line: '中文 · 问：', why: '说明已取消的旧设置：T4 的帮助页文案回答记得旧设置的发起方，问题照旧设置的名字写，答案写明这个要求已经取消（Q121b）。' },
  { file: 'docs/quizbuks/troubleshooting.md', word: /看完(?:才能|即可)答|見終わってから回答|\bmust (?:be )?watch(?:ed)?\b/, line: '日本語 · 問：', why: '说明已取消的旧设置：T4 的帮助页文案回答记得旧设置的发起方，问题照旧设置的名字写，答案写明这个要求已经取消（Q121b）。' },
  { file: 'docs/quizbuks/troubleshooting.md', word: /看完(?:才能|即可)答|見終わってから回答|\bmust (?:be )?watch(?:ed)?\b/, line: 'English · Q:', why: '说明已取消的旧设置：T4 的帮助页文案回答记得旧设置的发起方，问题照旧设置的名字写，答案写明这个要求已经取消（Q121b）。' },
  { file: 'quizbuks-web/biz/src/content/en.mjs', word: /\b[Cc]ustomers?\b/, line: "grow customers who really know you",
    why: "A Sponsor's own customers (the shop's clientele and its customer list), not the people who answer (Learners)." },
  { file: 'quizbuks-web/biz/src/content/en.mjs', word: /\b[Cc]ustomers?\b/, line: "invitation to your customer list",
    why: "A Sponsor's own customers (the shop's clientele and its customer list), not the people who answer (Learners)." },
  { file: 'quizbuks-web/biz/src/content/en.mjs', word: /\b[Cc]ustomers?\b/, line: "Invitation-only for your own customer list",
    why: "A Sponsor's own customers (the shop's clientele and its customer list), not the people who answer (Learners)." },
  { file: 'quizbuks-web/biz/src/content/en.mjs', word: /\b[Cc]ustomers?\b/, line: "Can I ask only my own customers?",
    why: "A Sponsor's own customers (the shop's clientele and its customer list), not the people who answer (Learners)." },
  { file: 'quizbuks-web/biz/src/content/en.mjs', word: /\b[Cc]ustomers?\b/, line: "grow customers who know you",
    why: "A Sponsor's own customers (the shop's clientele and its customer list), not the people who answer (Learners)." },
  { file: 'quizbuks-web/biz/src/content/en.mjs', word: /\b[Cc]ustomers?\b/, line: "or only to your own customer list",
    why: "A Sponsor's own customers (the shop's clientele and its customer list), not the people who answer (Learners)." },
  { file: 'quizbuks-web/biz/src/content/en.mjs', word: /\b[Cc]ustomers?\b/, line: "Share where your customers are",
    why: "A Sponsor's own customers (the shop's clientele and its customer list), not the people who answer (Learners)." },
  { file: 'quizbuks-web/biz/src/content/en.mjs', word: /\b[Cc]ustomers?\b/, line: "Ask your customers what they think",
    why: "A Sponsor's own customers (the shop's clientele and its customer list), not the people who answer (Learners)." },
  { file: 'quizbuks-web/biz/src/content/en.mjs', word: /\b[Cc]ustomers?\b/, line: "or only to your customer list",
    why: "A Sponsor's own customers (the shop's clientele and its customer list), not the people who answer (Learners)." },
  { file: 'quizbuks-web/biz/src/content/en.mjs', word: /\b[Cc]ustomers?\b/, line: "Invitation-only surveys for your customer list",
    why: "A Sponsor's own customers (the shop's clientele and its customer list), not the people who answer (Learners)." },
  { file: 'quizbuks-web/biz/src/content/ja.mjs', word: /お客様/, line: "本当に理解したお客様を育てます",
    why: "主催者自身のお客様（お店の顧客と顧客リスト）で、回答する人（学者）ではない。" },
  { file: 'quizbuks-web/biz/src/content/ja.mjs', word: /お客様/, line: "お客様リストへのワンタップ招待",
    why: "主催者自身のお客様（お店の顧客と顧客リスト）で、回答する人（学者）ではない。" },
  { file: 'quizbuks-web/biz/src/content/ja.mjs', word: /お客様/, line: "お客様だけに開く招待制",
    why: "主催者自身のお客様（お店の顧客と顧客リスト）で、回答する人（学者）ではない。" },
  { file: 'quizbuks-web/biz/src/content/ja.mjs', word: /お客様/, line: "自分のお客様だけに聞けますか",
    why: "主催者自身のお客様（お店の顧客と顧客リスト）で、回答する人（学者）ではない。" },
  { file: 'quizbuks-web/biz/src/content/ja.mjs', word: /お客様/, line: "一歩ずつお客様を育て",
    why: "主催者自身のお客様（お店の顧客と顧客リスト）で、回答する人（学者）ではない。" },
  { file: 'quizbuks-web/biz/src/content/ja.mjs', word: /お客様/, line: "自分のお客様リストだけに公開",
    why: "主催者自身のお客様（お店の顧客と顧客リスト）で、回答する人（学者）ではない。" },
  { file: 'quizbuks-web/biz/src/content/ja.mjs', word: /お客様/, line: "お客様のいる場所で共有",
    why: "主催者自身のお客様（お店の顧客と顧客リスト）で、回答する人（学者）ではない。" },
  { file: 'quizbuks-web/biz/src/content/ja.mjs', word: /お客様/, line: "お客様の考えを聞いて",
    why: "主催者自身のお客様（お店の顧客と顧客リスト）で、回答する人（学者）ではない。" },
  { file: 'quizbuks-web/biz/src/content/ja.mjs', word: /お客様/, line: "お客様リスト向けの招待制アンケート",
    why: "主催者自身のお客様（お店の顧客と顧客リスト）で、回答する人（学者）ではない。" },
  // 最佳实践 04 and 10 (/biz/ boards Sponsors / PracticesText, confirmed 2026-12-22): word for word as the boards say.
  { file: 'quizbuks-web/biz/src/content/zh.mjs', word: /顾客/, line: '会员和老顾客，或报名了活动的人',
    why: '最佳实践 04（需求方 2026-12-22 确认的画板原文）：发起方自己店里的老顾客，不是答题的人（学者）。' },
  { file: 'quizbuks-web/biz/src/content/ja.mjs', word: /お客様/, line: '会員やなじみのお客様',
    why: 'ベストプラクティス 04（2026-12-22 確認の画板どおり）：主催者自身の店のなじみ客で、回答する人（学者）ではない。' },
  { file: 'quizbuks-web/biz/src/content/ja.mjs', word: /お客様/, line: '海外のお客様を迎えたいなら',
    why: 'ベストプラクティス 10（2026-12-22 確認の画板どおり）：主催者の店に来る海外からの客で、回答する人（学者）ではない。' },
  { file: 'quizbuks-web/biz/src/content/ja.mjs', word: /お客様/, line: '海外のお客様がよく来る店なら',
    why: 'ベストプラクティス 10（2026-12-22 確認の画板どおり）：主催者の店に来る海外からの客で、回答する人（学者）ではない。' },
]

/** Whether EXCEPTIONS let this file keep this word on this line. */
export const excepted = (file, found, text) =>
  EXCEPTIONS.some((e) => e.file === file && e.word.test(found) && (!e.line || text.includes(e.line)))

const isTest = (path) => /\.test\.|[/\\]test[/\\]|[/\\]testing[/\\]/.test(path)

function* files(dir, ext) {
  let names
  try {
    names = readdirSync(dir)
  } catch {
    return
  }
  for (const name of names) {
    // Migrations are history (their comments are not read by people, and Flyway checks their sums).
    if (name === 'node_modules' || name === 'dist' || name === 'build' || name === 'db') continue
    const path = join(dir, name)
    if (statSync(path).isDirectory()) yield* files(path, ext)
    else if (ext.some((e) => name.endsWith(e)) && !isTest(path)) yield path
  }
}

/** The troubleshooting entries' help texts (`帮助页文案`): what goes into the help centre as it is. */
function helpTexts() {
  const path = join(ROOT, 'docs/quizbuks/troubleshooting.md')
  const lines = readFileSync(path, 'utf8').split('\n')
  const found = []
  let inHelp = false
  lines.forEach((line, i) => {
    if (/^#{1,3} /.test(line) || /^- \*\*(?!帮助页文案)/.test(line) || /^---/.test(line)) inHelp = false
    if (/^(- )?\*\*帮助页文案/.test(line)) inHelp = true
    else if (inHelp) found.push({ line: i + 1, text: line })
  })
  return { file: 'docs/quizbuks/troubleshooting.md', lines: found }
}

/** Every use of a replaced word, as `file:line word (use …)`. */
export function findOldTerms() {
  const problems = []
  const check = (file, lineNo, text, cjkOnly) => {
    for (const { word, use, zhOnly, textsOnly, launchAudit, kaihou } of STOP_WORDS) {
      if (launchAudit && LAUNCH_AUDIT_PENDING.some((path) => file.startsWith(path))) continue
      if (kaihou && KAIHOU_PENDING.some((path) => file.startsWith(path))) continue
      if (cjkOnly && word.flags.includes('i')) continue
      if (zhOnly && !isChinese(text)) continue
      if (textsOnly && (cjkOnly || !isText(file) || isComment(file, text))) continue
      for (const match of text.matchAll(word)) {
        if (excepted(file, match[0], text)) continue
        problems.push(`${file}:${lineNo} ${match[0]} (use ${use})`)
      }
    }
  }
  for (const { dir, ext, cjkOnly } of SCANNED) {
    for (const path of files(join(ROOT, dir), ext)) {
      const file = relative(ROOT, path).split(sep).join('/')
      readFileSync(path, 'utf8').split('\n').forEach((text, i) => check(file, i + 1, text, cjkOnly))
    }
  }
  const help = helpTexts()
  for (const { line, text } of help.lines) check(help.file, line, text, false)
  for (const file of WHOLE_DOCS) {
    readFileSync(join(ROOT, file), 'utf8').split('\n').forEach((text, i) => check(file, i + 1, text, false))
  }
  return problems
}

/** Every use of a retired name of a part of the product (F-F5b), as `file:line word (use …)`. */
export function findRetiredNames() {
  const problems = []
  const check = (file, lineNo, text, cjkOnly) => {
    for (const { word, use, textsOnly } of RETIRED_NAMES) {
      if (textsOnly && (cjkOnly || !isText(file) || isComment(file, text))) continue
      for (const match of text.matchAll(word)) problems.push(`${file}:${lineNo} ${match[0]} (use ${use})`)
    }
  }
  const scan = (file) => readFileSync(join(ROOT, file), 'utf8').split('\n')
  for (const { dir, ext, cjkOnly } of SCANNED) {
    for (const path of files(join(ROOT, dir), ext)) {
      const file = relative(ROOT, path).split(sep).join('/')
      scan(file).forEach((text, i) => check(file, i + 1, text, cjkOnly))
    }
  }
  for (const file of RETIRED_DOCS) scan(file).forEach((text, i) => check(file, i + 1, text, false))
  return problems
}

test('no text a person reads uses the replaced terms (F-F5)', () => {
  const problems = findOldTerms()
  assert.deepEqual(problems, [], `${problems.length} uses of replaced terms:\n${problems.slice(0, 200).join('\n')}`)
})

test('the scan finds a replaced word where it is (the test itself works)', () => {
  const word = STOP_WORDS.find((w) => w.word.source === '商家').word
  assert.equal([...'联系商家'.matchAll(word)].length, 1)
  assert.equal([...'Contact the merchant'.matchAll(STOP_WORDS.find((w) => w.use === 'Sponsor').word)].length, 1)
  assert.equal([...'a quiz taker'.matchAll(STOP_WORDS.find((w) => w.use === 'Learner').word)].length, 1)
  // 2026-12-29: Taker is replaced by Learner in English; the code's taker (lower case, /taker/) is not the word.
  const takerEn = STOP_WORDS.find((w) => w.word.source === '\\bTakers?\\b').word
  assert.equal([...'Shown to Takers; a Taker\'s pass'.matchAll(takerEn)].length, 2)
  assert.equal([...'/taker/login, TakerHome, a Learner'.matchAll(takerEn)].length, 0)
  // 2026-12-19: テイカー is replaced by 学者 in Japanese; 学者 itself is the word to use.
  const katakana = STOP_WORDS.find((w) => w.word.source === 'テイカー').word
  assert.equal([...'テイカーに表示されます'.matchAll(katakana)].length, 1)
  assert.equal([...'学者に表示されます'.matchAll(katakana)].length, 0)
  // 答题人 is refused, 答题人次 (the count unit 人次, board ㉑c) is not.
  const taker = STOP_WORDS.find((w) => w.use === '学者' && w.word.source.startsWith('答题人')).word
  assert.equal([...'联系答题人'.matchAll(taker)].length, 1)
  assert.equal([...'每月答题人次'.matchAll(taker)].length, 0)
  // 2026-11-29: "Quiz" is refused in a Chinese line only; the brand and code words are not the word.
  const quiz = STOP_WORDS.find((w) => w.use === '知识问答（中文）')
  assert.equal([...'打开这个 Quiz'.matchAll(quiz.word)].length, 1)
  assert.equal([...'QuizBuks 的 quizId'.matchAll(quiz.word)].length, 0)
  assert.ok(isChinese('打开这个 Quiz') && !isChinese('クイズ Quiz を開く') && !isChinese('Open the Quiz'))
  // The launch audit's words (2026-12-12), in all three languages.
  const hits = (text) => STOP_WORDS.filter((w) => w.launchAudit && (!w.zhOnly || isChinese(text)))
    .flatMap(({ word }) => [...text.matchAll(word)].map((m) => m[0]))
  assert.deepEqual(hits('请顾客出示通行码'), ['顾客', '通行码'])
  assert.deepEqual(hits('お客様の QR コード'), ['お客様'])
  assert.deepEqual(hits("Scan the customer's QR code"), ['customer'])
  assert.deepEqual(hits('去答题'), ['去答'])
  assert.deepEqual(hits('去挑战'), [])
  assert.deepEqual(hits('你的平台费 Kudos 即将到期'), ['平台费 Kudos'])
  assert.deepEqual(hits('Your platform fee Kudos expire'), ['platform fee Kudos'])
  assert.deepEqual(hits('プラットフォーム料金の Kudos と利用料クドス'), ['プラットフォーム料金の Kudos', '利用料クドス'])
  assert.deepEqual(hits('在资源库中'), ['资源库'])
  assert.deepEqual(hits('参加者数、受験者、解答者ごと'), ['参加者', '受験者', '解答者'])
  assert.deepEqual(hits('参加費'), [])
  assert.deepEqual(hits('客户匹配、顧客マッチング'), ['客户匹配', '顧客マッチング'])
  assert.deepEqual(hits('请联系总部；赞助商认证'), ['总部', '赞助商'])
  assert.deepEqual(hits('看完才能答题；看完即可答题；学者须先看完'), ['看完才能答', '看完即可答', '须先看完'])
  // An exception with `line` keeps the word on its own line only: the same word elsewhere in the file is still found.
  const biz = 'quizbuks-web/biz/src/content/en.mjs'
  assert.ok(excepted(biz, 'customers', 'Ask your customers what they think; results come in by day.'))
  assert.ok(!excepted(biz, 'customers', 'Customers answer on their phones'))
  assert.ok(!excepted('quizbuks-web/biz/src/content/ja.mjs', 'お客様', 'お客様はスマートフォンで回答'))
  assert.deepEqual(hits('Learners must watch it'), ['must watch'])
  // 2026-12-20: 点灯 is refused in Japanese; 解放 (a node) and 獲得 (an achievement) are the words, 点亮 stays in Chinese.
  const kaihou = STOP_WORDS.find((w) => w.kaihou).word
  assert.equal([...'ノードを点灯すると点灯済みになります'.matchAll(kaihou)].length, 2)
  assert.equal([...'ノードを解放すると実績を獲得します；点亮技能点'.matchAll(kaihou)].length, 0)
  // A scanned folder holds files: a moved folder would make the first test pass by finding nothing.
  for (const { dir, ext } of SCANNED.filter((s) => !s.dir.includes('maintenance'))) {
    assert.ok([...files(join(ROOT, dir), ext)].length > 0, `${dir} has no files to scan`)
  }
})

test('no text a person reads calls a part of the product 后台 / 管理画面 / console (F-F5b)', () => {
  const problems = findRetiredNames()
  assert.deepEqual(problems, [], `${problems.length} retired names:\n${problems.slice(0, 200).join('\n')}`)
})

test('the retired names are found where they are, and other companies’ names are kept (the test itself works)', () => {
  const hits = (text) => RETIRED_NAMES.flatMap(({ word }) => [...text.matchAll(word)].map((m) => m[0]))
  assert.deepEqual(hits('请在发起方后台修改'), ['后台'])
  assert.deepEqual(hits('主催者管理画面を開く'), ['管理画面'])
  assert.deepEqual(hits('主催者コンソールから'), ['コンソール'])
  assert.deepEqual(hits('Open the Sponsor console'), ['Sponsor console'])
  assert.deepEqual(hits('Your console shows attempts'), ['Your console'])
  assert.deepEqual(hits('Sponsors’ console'), ['Sponsors’ console'])
  assert.deepEqual(hits('Administration'), ['Administration'])
  assert.deepEqual(hits('在 Shopify 后台安装；Shopify 管理画面から；the Play Console'), [])
  assert.ok(isText('quizbuks-web/sponsor/src/messages.ts') && !isText('quizbuks-web/sponsor/src/App.tsx'))
  for (const file of RETIRED_DOCS) assert.ok(readFileSync(join(ROOT, file), 'utf8').length > 0, file)
})
