import { describe, expect, it } from 'vitest'
import { howToKinds } from './CounterAside'

/** Walk B S15-2: 「标了以后」 explains a kind only when it may be paid with and the list is about it. */
describe('howToKinds', () => {
  const all = ['PLATFORM', 'SPONSOR_CASH', 'OFFLINE_REDEEM', 'DIGITAL_PRIZE']
  it('says nothing on board S15: waiting with in-store claims only', () => {
    expect(howToKinds('waiting', all, ['STORE', 'STORE'])).toEqual([])
  })
  it('explains both on board S15–17b: waiting with cash and digital rows', () => {
    expect(howToKinds('waiting', all, ['STORE', 'CASH', 'DIGITAL'])).toEqual(['cash', 'digital'])
  })
  it('follows the filter, and the disputes are about both', () => {
    expect(howToKinds('cash', all, [])).toEqual(['cash'])
    expect(howToKinds('digital', all, [])).toEqual(['digital'])
    expect(howToKinds('disputes', all, [])).toEqual(['cash', 'digital'])
  })
  it('never explains a kind the Sponsor may not pay with', () => {
    expect(howToKinds('cash', ['PLATFORM', 'OFFLINE_REDEEM'], ['CASH'])).toEqual([])
    expect(howToKinds('disputes', ['SPONSOR_CASH'], [])).toEqual(['cash'])
    expect(howToKinds('waiting', [], ['CASH', 'DIGITAL'])).toEqual([])
  })
})
