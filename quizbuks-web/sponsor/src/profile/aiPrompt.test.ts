import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { ContentLanguage } from '../qb/api'
import { BRAND_TOKEN, FORMAT_TOKEN, fixPrompt, profilePrompt, type PromptParams } from './aiPrompt'
import { PROMPT_TEXTS } from './aiPromptTexts'

// The document the sponsor may also be given (F-C5): its prompts are the ones this page fills in, per language.
const DOCUMENT = resolve(__dirname, '../../../../docs/quizbuks/profile-package-prompts.md')
// The document spells the brand and the format out; the page takes them from the build (tokens in the constants).
const tokens = (text: string) => text.replaceAll('QuizBuks', BRAND_TOKEN).replaceAll('quizbuks-profile', FORMAT_TOKEN)
const blocks = [...readFileSync(DOCUMENT, 'utf-8').matchAll(/^````text\n([\s\S]*?)^````/gm)].map((m) => tokens(m[1]))
const LANGUAGES: ContentLanguage[] = ['zh', 'ja', 'en']
const PARAMS: PromptParams = { website: ' https://aini.example/ ', about: '', contactName: ' 山田 花子 ', baseLanguage: 'ja',
  otherLanguages: ['ja', 'en'], withProducts: false, maxProducts: 20 }
/** A parameter's name: its line up to the colon or the remark in brackets. */
const names = (text: string) => text.split('\n').filter((line) => line.startsWith('- '))
  .map((line) => line.split(/[：:（(]/)[0].trim())

describe('the prompt for another AI tool', () => {
  it('has the document\'s six: the main and the fixing prompt in three languages', () => {
    expect(blocks).toHaveLength(6)
  })

  it.each(LANGUAGES)('is the document\'s in %s, around the parameters', (language) => {
    const i = LANGUAGES.indexOf(language)
    const [main, fix] = [blocks[i], blocks[i + 3]]
    const { before, after, fixBefore, fixAfter } = PROMPT_TEXTS[language]
    expect(main.startsWith(before)).toBe(true)
    expect(main.endsWith(after)).toBe(true)
    // The parameters of the document and of the page carry the same names, in the same order.
    const typed = tokens(profilePrompt(language, PARAMS))
    const filled = names(typed.slice(before.length, typed.length - after.length))
    expect(filled).toHaveLength(7)
    expect(filled).toEqual(names(main.slice(before.length, main.length - after.length)))
    expect(fix.startsWith(fixBefore)).toBe(true)
    expect(fix.endsWith(fixAfter)).toBe(true)
  })

  it('fills in what the sponsor typed', () => {
    const text = profilePrompt('zh', PARAMS)
    expect(text).toContain('- 官网地址：https://aini.example/\n')
    expect(text).toContain('：山田 花子\n')
    expect(text).toContain('- 基准语言：ja')
    expect(text).toContain('- 其他语言：en（')
    expect(text).toContain('- 要不要商品：不要\n')
    expect(text).toContain('- 商品个数上限：20（')
    const none = { ...PARAMS, otherLanguages: [], withProducts: true }
    expect(profilePrompt('zh', none)).toContain('- 其他语言：无（')
    expect(profilePrompt('ja', none)).toContain('- ほかの言語：なし（')
    expect(profilePrompt('ja', none)).toContain('- 商品を入れるか：はい\n')
    expect(profilePrompt('en', none)).toContain('- Other languages: none (')
    expect(profilePrompt('en', PARAMS)).toContain('- Include products: no\n')
  })

  it('takes what the sponsor wrote when there is no website', () => {
    const own = { ...PARAMS, website: ' ', about: ' 我在东京教中文。 ' }
    expect(profilePrompt('zh', own)).toContain('- 官网地址：无\n')
    expect(profilePrompt('zh', own)).toContain('- 自己写的介绍：我在东京教中文。\n')
    expect(profilePrompt('ja', own)).toContain('- 公式サイトの URL：なし\n')
    expect(profilePrompt('en', own)).toContain('- Website: none\n')
    expect(profilePrompt('en', PARAMS)).toContain('- Your own introduction: none\n')
  })

  it.each(LANGUAGES)('puts the problems into the fixing prompt as they are (%s)', (language) => {
    const text = fixPrompt(language, ['products[3].price: A price', 'page.handle: Not valid'])
    expect(text).toContain('\nproducts[3].price: A price\npage.handle: Not valid\n\n')
    expect(text).not.toMatch(/%(BRAND|FORMAT)%/)
  })
})
