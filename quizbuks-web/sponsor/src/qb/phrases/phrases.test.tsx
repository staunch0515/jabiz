import { i18n } from '@jabiz/client'
import { render } from '@testing-library/react'
import { Parser, jaModel, zhHansModel } from 'budoux'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { Phrases, phrasesOf, setPhraseParserForTests } from './Phrases'

// 需求方 2026-12-19: 「わかりにく／い良い製品」「認定と証明／書」「招／く」「体验树与路／径」「愿／意来店」.
describe('Phrases', () => {
  beforeAll(() => {
    setPhraseParserForTests('ja', new Parser(jaModel))
    setPhraseParserForTests('zh', new Parser(zhHansModel))
  })
  afterEach(() => void i18n.changeLanguage('en'))

  it('breaks the reported titles only between phrases, with no phrase of one character', () => {
    expect(phrasesOf('难懂的好产品', 'zh')).toEqual(['难懂的', '好产品'])
    expect(phrasesOf('体验树与路径', 'zh')).toEqual(['体验树', '与路径'])
    expect(phrasesOf('愿意来店', 'zh')).toEqual(['愿意来店'])
    expect(phrasesOf('わかりにくい良い製品', 'ja')).toEqual(['わかりにくい', '良い', '製品'])
    expect(phrasesOf('認定と証明書', 'ja')).toEqual(['認定と', '証明書'])
    expect(phrasesOf('お客様を招く', 'ja')).toEqual(['お客様を', '招く'])
  })

  it('keeps the product\'s words and the brand whole', () => {
    expect(phrasesOf('发起方能做什么', 'zh')).toEqual(['发起方能做', '什么'])
    expect(phrasesOf('1 分钟看懂好好学习吧', 'zh').join('|')).not.toMatch(/好好\|学习吧|1 \|/)
  })

  it('puts <wbr> between phrases in the interface language, and nothing in English', async () => {
    await i18n.changeLanguage('zh')
    const zh = render(<h2><Phrases>难懂的好产品</Phrases></h2>)
    expect(zh.container.innerHTML).toBe('<h2><span class="qb-phrases">难懂的<wbr>好产品</span></h2>')
    await i18n.changeLanguage('en')
    const en = render(<h2><Phrases>Hard-to-explain good products</Phrases></h2>)
    expect(en.container.querySelector('wbr')).toBeNull()
  })

  it('follows a text\'s own language when it is not the interface\'s', () => {
    const view = render(<Phrases lang="ja">認定と証明書</Phrases>)
    expect(view.container.innerHTML).toBe('<span class="qb-phrases" lang="ja">認定と<wbr>証明書</span>')
  })
})
