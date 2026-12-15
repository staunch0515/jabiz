import { describe, expect, it } from 'vitest'
import { BRAND } from './brand'
import { brandNameIn, issuerShown, sponsorShown } from './sponsorShown'

describe('sponsorShown (one name per Sponsor, T3)', () => {
  it('is the company, not the contact person', () => {
    expect(sponsorShown({ sponsorCompany: '云岭茶舍（样板）', sponsorName: 'Sam Sponsor' })).toBe('云岭茶舍（样板）')
  })
  it('is the company of the official Sponsor too, its quiz on the platform\'s map included, never the brand (v277)', () => {
    const official = { sponsorCompany: '好好学习吧平台官方', sponsorName: 'x', treeOwnerKind: 'PLATFORM' }
    expect(sponsorShown(official)).toBe('好好学习吧平台官方')
    expect(sponsorShown(official)).not.toBe(brandNameIn('zh'))
  })
  it('falls back to the contact only without a company', () => {
    expect(sponsorShown({ sponsorCompany: null, sponsorName: 'Sam' })).toBe('Sam')
    expect(sponsorShown({ sponsorCompany: '', sponsorName: null })).toBeNull()
    expect(sponsorShown(null)).toBeNull()
  })
})

describe('issuerShown (P6, ㊸b ㊸c: the platform\'s achievements are issued by the brand, in the language shown)', () => {
  it('shows the platform\'s frozen one name as the brand\'s name in the language', () => {
    expect(issuerShown(BRAND.name, 'zh')).toBe(BRAND.names.zh)
    expect(issuerShown(BRAND.name, 'ja-JP')).toBe(BRAND.names.ja)
    expect(issuerShown(` ${BRAND.names.zh} `, 'en')).toBe(BRAND.names.en)
  })
  it('keeps any other issuer as written, and none as none', () => {
    expect(issuerShown('云岭茶舍（样板）', 'zh')).toBe('云岭茶舍（样板）')
    expect(issuerShown(null, 'zh')).toBeNull()
    expect(issuerShown('', 'zh')).toBeNull()
  })
})
