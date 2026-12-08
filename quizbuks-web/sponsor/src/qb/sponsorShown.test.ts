import { describe, expect, it } from 'vitest'
import { brandNameIn, sponsorShown } from './sponsorShown'

describe('sponsorShown (one name per Sponsor, T3)', () => {
  it('is the company, not the contact person', () => {
    expect(sponsorShown({ sponsorCompany: '云岭茶舍（样板）', sponsorName: 'Sam Sponsor' }, 'zh')).toBe('云岭茶舍（样板）')
  })
  it('is the brand for the platform’s own quizzes', () => {
    expect(sponsorShown({ sponsorCompany: 'QuizBuks', sponsorName: 'x', treeOwnerKind: 'PLATFORM' }, 'zh'))
      .toBe(brandNameIn('zh'))
  })
  it('falls back to the contact only without a company', () => {
    expect(sponsorShown({ sponsorCompany: null, sponsorName: 'Sam' }, 'zh')).toBe('Sam')
    expect(sponsorShown({ sponsorCompany: '', sponsorName: null }, 'zh')).toBeNull()
    expect(sponsorShown(null, 'zh')).toBeNull()
  })
})
