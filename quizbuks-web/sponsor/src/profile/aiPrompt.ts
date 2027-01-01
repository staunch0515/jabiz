import type { ContentLanguage } from '../qb/api'
import { BRAND } from '../qb/brand'
import { PROMPT_TEXTS } from './aiPromptTexts'

// F-C5: the prompt sponsors give an AI tool to write a profile package from their website, in the interface's language.
// The page fills in the parameters the sponsor typed, so nothing is copied by hand; the texts are aiPromptTexts.ts.

/** The brand's name and the package format's name stand in the texts as tokens; the document spells them out. */
export const BRAND_TOKEN = '%BRAND%'
export const FORMAT_TOKEN = '%FORMAT%'
const FORMAT = 'quizbuks-profile'
const spelt = (text: string) => text.replaceAll(BRAND_TOKEN, BRAND.name).replaceAll(FORMAT_TOKEN, FORMAT)

export interface PromptParams {
  /** Blank without one: the introduction is then the only source. */
  website: string
  /** What the sponsor wrote about themselves; blank when the website says it all. */
  about: string
  contactName: string
  baseLanguage: ContentLanguage
  otherLanguages: ContentLanguage[]
  withProducts: boolean
  /** The products limit as the server says (`qb.products.max`); the document's default when unknown. */
  maxProducts: number
}

/** The default of `qb.products.max`, for a page that could not read it. */
export const DEFAULT_MAX_PRODUCTS = 12

/** The parameters' lines, named as in the document. */
const PARAMETER_LINES: Record<ContentLanguage, (p: PromptParams, others: string) => string[]> = {
  zh: (p, others) => [
    `- 官网地址：${p.website.trim() || '无'}`,
    `- 联系人姓名（由使用者填写；你只照抄，不要从网站上找）：${p.contactName.trim()}`,
    `- 基准语言：${p.baseLanguage}（ja / zh / en 之一，先用它写）`,
    `- 其他语言：${others || '无'}（译文由你翻译）`,
    `- 要不要商品：${p.withProducts ? '要' : '不要'}`,
    `- 商品个数上限：${p.maxProducts}（超过时只取网站上靠前的）`,
    `- 自己写的介绍：${p.about.trim() || '无'}`,
  ],
  ja: (p, others) => [
    `- 公式サイトの URL：${p.website.trim() || 'なし'}`,
    `- 担当者名（利用者が入力します。そのまま写し、サイトから探さないでください）：${p.contactName.trim()}`,
    `- 基準言語：${p.baseLanguage}（ja / zh / en のいずれか。まずこの言語で書く）`,
    `- ほかの言語：${others || 'なし'}（訳文はあなたが書く）`,
    `- 商品を入れるか：${p.withProducts ? 'はい' : 'いいえ'}`,
    `- 商品の上限：${p.maxProducts}（超えるときはサイトで先に出てくるものだけ）`,
    `- 自分で書いた紹介：${p.about.trim() || 'なし'}`,
  ],
  en: (p, others) => [
    `- Website: ${p.website.trim() || 'none'}`,
    `- Contact name (typed by the user; copy it as it is, never look for it on the website): ${p.contactName.trim()}`,
    `- Base language: ${p.baseLanguage} (one of ja / zh / en; write in it first)`,
    `- Other languages: ${others || 'none'} (you translate)`,
    `- Include products: ${p.withProducts ? 'yes' : 'no'}`,
    `- Most products: ${p.maxProducts} (if there are more, take those that come first on the website)`,
    `- Your own introduction: ${p.about.trim() || 'none'}`,
  ],
}

/** The main prompt in a language, with the sponsor's parameters. */
export function profilePrompt(language: ContentLanguage, p: PromptParams): string {
  const others = p.otherLanguages.filter((other) => other !== p.baseLanguage).join(', ')
  const text = PROMPT_TEXTS[language]
  return spelt(text.before) + PARAMETER_LINES[language](p, others).join('\n') + '\n' + spelt(text.after)
}

/** The fixing prompt in a language, with the problems the confirmation listed, as they are. */
export function fixPrompt(language: ContentLanguage, problems: string[]): string {
  const text = PROMPT_TEXTS[language]
  return spelt(text.fixBefore) + problems.join('\n') + spelt(text.fixAfter)
}
