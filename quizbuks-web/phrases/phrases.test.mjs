import assert from 'node:assert/strict'
import { test } from 'node:test'
import { keepTogether, linePhrases, mergePhrases, phraseBoundaries, phraseLanguage } from './phrases.mjs'

// BudouX 0.11's phrases of the requester's examples (2026-12-19), then these rules.
const cases = [
  ['zh', ['难懂', '的', '好产品'], ['难懂的', '好产品']],
  ['zh', ['体验', '树', '与', '路径'], ['体验树', '与路径']],
  ['zh', ['愿意', '来', '店'], ['愿意来店']],
  ['zh', ['出', '一套', '知识问答，', '认识', '愿意', '了解', '你', '的', '学者'], ['出一套', '知识问答，', '认识', '愿意', '了解你的', '学者']],
  ['ja', ['わかりにくい', '良い', '製品'], ['わかりにくい', '良い', '製品']],
  ['ja', ['お客様を', '招く'], ['お客様を', '招く']],
  ['ja', ['認定と', '証明書'], ['認定と', '証明書']],
  ['ja', ['今日', 'は', '晴れ'], ['今日は', '晴れ']],
]

test('no phrase of one Chinese or Japanese character is left on its own', () => {
  for (const [language, phrases, expected] of cases) {
    const merged = mergePhrases(phrases, language)
    assert.deepEqual(merged, expected, phrases.join('|'))
    assert.equal(merged.join(''), phrases.join(''))
  }
})

test('a one-character text stays as it is', () => {
  assert.deepEqual(mergePhrases(['店'], 'zh'), ['店'])
})

test('boundaries are the offsets between phrases', () => {
  assert.deepEqual(phraseBoundaries(['难懂的', '好产品']), [3])
  assert.deepEqual(phraseBoundaries(['一']), [])
})

test('only Chinese and Japanese are segmented', () => {
  assert.equal(phraseLanguage('zh-CN'), 'zh')
  assert.equal(phraseLanguage('ja'), 'ja')
  assert.equal(phraseLanguage('en'), null)
})

test('the product\'s words and the brand stay whole; a short Latin or number lead stays with what follows', () => {
  assert.deepEqual(linePhrases(['发起', '方能做', '什么'], 'zh'), ['发起方能做', '什么'])
  assert.deepEqual(linePhrases(['1 ', '分钟', '看懂', '好好', '学习吧'], 'zh', ['好好学习吧']), ['1 分钟', '看懂', '好好学习吧'])
  assert.deepEqual(keepTogether(['AI ', '出题'], []), ['AI 出题'])
  assert.deepEqual(keepTogether(['SaaS ', '工具'], []), ['SaaS ', '工具'])
})

test('a long phrase is cut into words when a word parser is given', () => {
  const fine = { parse: (t) => t === 'テックツリーのように、' ? ['テックツリー', 'の', 'よう', 'に', '、'] : [t] }
  assert.deepEqual(linePhrases(['ゲームの', 'テックツリーのように、'], 'ja', [], fine), ['ゲームの', 'テックツリーの', 'ように、'])
  assert.deepEqual(linePhrases(['ゲームの', 'テックツリーのように、'], 'ja'), ['ゲームの', 'テックツリーのように、'])
})

test('punctuation that may not begin a line goes with the phrase before', () => {
  const fine = { parse: () => ['テレビ・ラジオ', '・新聞・雑誌'] }
  assert.deepEqual(linePhrases(['テレビ・ラジオ・新聞・雑誌'], 'ja', [], fine), ['テレビ・ラジオ・', '新聞・雑誌'])
  assert.deepEqual(linePhrases(['你好', '，世界'], 'zh'), ['你好，', '世界'])
})
