import { describe, expect, it } from 'vitest'
import { postalCode, postalKey, postalText } from './postal'

describe('postal codes', () => {
  it('keeps one form of a code however it is typed', () => {
    expect(postalCode('US', ' 98122 ')).toBe('98122')
    expect(postalCode('US', '98122-4301')).toBe('98122')
    expect(postalCode('JP', '〒150-0001')).toBe('1500001')
    expect(postalCode('JP', '１５０ー０００１')).toBe('1500001')
    expect(postalCode('GB', 'sw1a 1aa')).toBe('SW1A1AA')
    expect(postalCode('US', '')).toBe('')
    expect(postalCode('US', ' ?? ')).toBe('??')
  })

  it('is a condition\'s value only in the country\'s form', () => {
    expect(postalKey('US', '98122')).toBe('US:98122')
    expect(postalKey('US', '9812')).toBeNull()
    expect(postalKey('JP', '150-0001')).toBe('JP:1500001')
    expect(postalKey('JP', '150')).toBeNull()
    expect(postalKey('GB', 'SW1A 1AA')).toBe('GB:SW1A1AA')
  })

  it('reads as people write it', () => {
    expect(postalText('JP:1500001')).toBe('150-0001')
    expect(postalText('US:98122')).toBe('98122')
  })
})
