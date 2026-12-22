import { changeLanguage } from '@jabiz/client'
import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { BRAND } from '../qb/brand'
import { bizLanguage, EntryFooterLinks } from './EntryFooterLinks'

/*
 * Board ㉞2 (v298, 2026-12-22): the entry pages' footer is one row — 关于<name> · 帮助 · 用户条款 · 隐私政策 — the first
 * going to the business site in the interface language; the Japanese about and privacy cells break at fixed points.
 */
describe('EntryFooterLinks', () => {
  afterEach(async () => { await changeLanguage('en') })

  const cells = () => [...document.querySelectorAll('a')].map((a) => [a.textContent, a.getAttribute('href')])

  it('lists about, help, terms and privacy in Chinese, about going to /biz/zh/', async () => {
    await changeLanguage('zh')
    render(<EntryFooterLinks />)
    expect(cells()).toEqual([
      [`关于${BRAND.names.zh}`, '/biz/zh/'], ['帮助', '/help'], ['用户条款', '/legal/terms'], ['隐私政策', '/legal/privacy'],
    ])
    expect(screen.getByTestId('entry-link-about')).toHaveTextContent('关于好好学习吧')
  })

  it('breaks the Japanese about and privacy cells at their fixed points', async () => {
    await changeLanguage('ja')
    render(<EntryFooterLinks />)
    expect(cells()).toEqual([
      [`${BRAND.names.ja}\nについて`, '/biz/ja/'], ['ヘルプ', '/help'], ['利用規約', '/legal/terms'],
      ['プライバシー\nポリシー', '/legal/privacy'],
    ])
    expect(screen.getByTestId('entry-link-about').textContent).toBe('クイズdeおトク\nについて')
  })

  it('says About QuizBuks in English, about going to /biz/en/', async () => {
    await changeLanguage('en')
    render(<EntryFooterLinks />)
    expect(cells()).toEqual([
      ['About QuizBuks', '/biz/en/'], ['Help', '/help'], ['Terms of use', '/legal/terms'], ['Privacy policy', '/legal/privacy'],
    ])
  })

  it('takes the business site in Chinese, Japanese, else English', () => {
    expect(bizLanguage('zh-CN')).toBe('zh')
    expect(bizLanguage('ja')).toBe('ja')
    expect(bizLanguage('ko')).toBe('en')
    expect(bizLanguage('en-US')).toBe('en')
  })
})
