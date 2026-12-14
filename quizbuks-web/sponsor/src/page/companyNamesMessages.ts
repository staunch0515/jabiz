import { addMessages } from '@jabiz/client'
import { SPONSOR } from '../messages'

/**
 * Three languages, package 2: the company or brand in three languages (boards S33i and S5bi, canvas version
 * 1797259492-2904), part of the namespace `sponsor` under `s33i` (the public page) and `apply.form` (the onboarding).
 * The Chinese are the boards'; 「AI」 and 「已确认」 are the words of the quiz's AI translations (`ai/messages.ts`),
 * 「原文改过」 the translation page's.
 */
const en = {
  s33i: {
    yours: 'Yours',
    ai: 'AI',
    confirmed: 'Confirmed',
    edited: 'Edited by you',
    stale: 'Original changed',
    untranslated: 'Don\'t translate the name: use this in every language (often so for a brand)',
    also: '{{languages}} show "{{name}}" too.',
    untranslatedHint: 'Whatever language Takers read in, it is "{{name}}". Untick it and the AI fills in the other two.',
    untranslatedReview: 'Shown on every quiz. A change of name is reviewed by your operator, and the company is verified again.',
    hint: 'Write it in any language; the AI fills in the other two. Once you change one or tick "Confirmed", "AI" goes. If you later change the one you wrote, the AI fills in again those still marked "AI"; those you changed or confirmed are marked "Original changed" and left as they are.',
    review: 'Shown on every quiz. Those marked "AI" are submitted for review with the other names, and Takers see them once approved. A change of the one you wrote means verifying the company again.',
  },
  apply: {
    form: {
      untranslated: 'Don\'t translate the name: use this in every language',
      companyHint: 'Write it in any language. When you submit, the AI fills in the other two languages, marked "AI", reviewed by your operator with this one; once approved, see and change them in "{{company}} › Public page".',
      companyHintNoName: 'Write it in any language. When you submit, the AI fills in the other two languages, marked "AI", reviewed by your operator with this one; once approved, see and change them on your public page.',
    },
  },
}

const zh: typeof en = {
  s33i: {
    yours: '你填的',
    ai: 'AI',
    confirmed: '已确认',
    edited: '你改过',
    stale: '原文改过',
    untranslated: '名字不翻译，各语言都用这个（品牌名常是这样）',
    also: '{{languages}} 也显示「{{name}}」。',
    untranslatedHint: '学者用哪种语言看，都是「{{name}}」。取消勾选，AI 就补上另外两种。',
    untranslatedReview: '显示在每个知识问答上。改名要经运营商审核，也要重新做企业实名认证。',
    hint: '你用哪种语言填都行，另外两种由 AI 补上。你改了或勾了「已确认」，「AI」就去掉。以后改了你填的那个，AI 重新补还标着「AI」的；你改过、确认过的标「原文改过」，不替你动。',
    review: '显示在每个知识问答上。标着「AI」的也和其他名字一起提交审核，通过后学者才看到。改了你填的那个，要重新做企业实名认证。',
  },
  apply: {
    form: {
      untranslated: '名字不翻译，各语言都用这个',
      companyHint: '用哪种语言填都行。提交时 AI 补上另外两种语言，标「AI」，和这个一起给运营商审核；通过后在「{{company}} › 公开主页」里看和改。',
      companyHintNoName: '用哪种语言填都行。提交时 AI 补上另外两种语言，标「AI」，和这个一起给运营商审核；通过后在公开主页里看和改。',
    },
  },
}

const ja: typeof en = {
  s33i: {
    yours: 'あなたの入力',
    ai: 'AI',
    confirmed: '確認済み',
    edited: 'あなたが変更',
    stale: '原文が変更',
    untranslated: '名前を翻訳しない：どの言語でもこの名前（ブランド名によくあります）',
    also: '{{languages}}でも「{{name}}」と表示します。',
    untranslatedHint: 'テイカーがどの言語で見ても「{{name}}」です。チェックを外すと、AI がほかの 2 つを補います。',
    untranslatedReview: '各クイズに表示されます。名前の変更は運営パートナーの審査を経て、企業の本人確認もやり直します。',
    hint: 'どの言語で入力しても構いません。ほかの 2 つは AI が補います。変更するか「確認済み」にチェックすると「AI」は消えます。あとで入力した名前を変えると、「AI」のままのものは AI が補い直します。変更・確認済みのものは「原文が変更」と表示し、そのままにします。',
    review: '各クイズに表示されます。「AI」のものもほかの名前と一緒に審査に出し、承認されてからテイカーに表示されます。入力した名前を変えると、企業の本人確認をやり直します。',
  },
  apply: {
    form: {
      untranslated: '名前を翻訳しない：どの言語でもこの名前',
      companyHint: 'どの言語で入力しても構いません。提出時に AI がほかの 2 つの言語を補い「AI」と表示して、この名前と一緒に運営パートナーが審査します。承認後は「{{company}} › 公開ページ」で確認・変更できます。',
      companyHintNoName: 'どの言語で入力しても構いません。提出時に AI がほかの 2 つの言語を補い「AI」と表示して、この名前と一緒に運営パートナーが審査します。承認後は公開ページで確認・変更できます。',
    },
  },
}

export const companyNamesEn = en
export const companyNamesZh = zh
export const companyNamesJa = ja
addMessages(SPONSOR, { en, zh, ja })
