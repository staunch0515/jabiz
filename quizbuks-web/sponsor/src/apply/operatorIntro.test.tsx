import { cleanup, render, screen } from '@testing-library/react'
import i18next from 'i18next'
import { afterEach, describe, expect, it } from 'vitest'
import '../messages'
import type { ApplyGate } from './api'
import { OperatorCard } from './ApplyPage'

/*
 * The three languages: an operator's introduction in the interface language, else in the operator's original (the
 * platform's Chinese, QbTexts.PLATFORM_ORIGINAL), never the first written by code.
 */
const gate = (intro: Record<string, string>): ApplyGate => ({
  gated: true, open: true, passedAt: null, publicationId: null, questions: null, operatorName: 'Tokyo Tea',
  operatorIntro: intro, operatorContactName: null, operatorContactEmail: null, operatorPlatform: false,
  operatorReason: null,
})

async function shown(language: string, intro: Record<string, string>) {
  await i18next.changeLanguage(language)
  render(<OperatorCard gate={gate(intro)} />)
  return screen.getByTestId('apply-operator-intro')
}

describe('the operator\'s introduction', () => {
  afterEach(async () => {
    cleanup()
    await i18next.changeLanguage('en')
  })

  it('is in the interface language when written', async () => {
    expect(await shown('ja', { en: 'Quizzes in Tokyo.', ja: '東京のクイズ。', zh: '东京的问答。' })).toHaveTextContent('東京のクイズ。')
    cleanup()
    expect(await shown('en', { en: 'Quizzes in Tokyo.', zh: '东京的问答。' })).toHaveTextContent('Quizzes in Tokyo.')
  })

  it('falls back to the Chinese original, not the English first by code', async () => {
    const intro = await shown('ja', { en: 'Quizzes in Tokyo.', zh: '东京的问答。' })
    expect(intro).toHaveTextContent('东京的问答。')
    expect(intro).toHaveAttribute('lang', 'zh')
  })
})
