import { formatKudos } from '../qb/kudos'
import { changeLanguage } from 'i18next'
import i18next from 'i18next'
import { afterAll, describe, expect, it } from 'vitest'
import { SPONSOR } from '../messages'
import type { ChargeRow } from '../wallet/api'
import { chargeParts } from './AccountsPage'
import { giftOf, giftText } from './gift'
import './messages'

const t = (key: string, options?: Record<string, unknown>) => i18next.t(key, { ns: SPONSOR, ...options }) as string
const plain = (value: number) => Math.round(value).toLocaleString('en')

const charge = (over: Partial<ChargeRow>): ChargeRow => ({
  chargeId: 'c1', kind: 'MONTHLY', kindCode: 'DISTRIBUTION', period: '2026-11', billingMode: 'PREPAID', amount: 910,
  tax: 90, total: 1000, reason: null, chargedAt: '2026-11-03T00:00:00Z', invoiceId: 'i1', invoiceNo: 'QB-1',
  invoiceStatus: 'PAID', giftDeducted: 0, invoiceGift: 0, ...over })

describe('the gift credit taken off a fee (F-M16)', () => {
  afterAll(() => changeLanguage('zh'))

  it('writes what gift credit took off and what is left, in the three languages', async () => {
    await changeLanguage('zh')
    expect(giftText(1000, 1000, t, plain)).toBe('赠送抵扣 −1,000 · 实付 0')
    expect(giftText(400, 1000, t, plain)).toBe('赠送抵扣 −400 · 实付 600')
    // Without gift credit the same line reads 0 and the whole amount: a row keeps its lines.
    expect(giftText(0, 1000, t, plain)).toBe('赠送抵扣 0 · 实付 1,000')
    await changeLanguage('ja')
    expect(giftText(1000, 1000, t, plain)).toBe('付与分の値引き −1,000 · お支払い額 0')
    await changeLanguage('en')
    expect(giftText(1000, 1000, t, plain)).toBe('Gift credit applied −1,000 · Net paid 0')
  })

  it('never takes off more than the fee lists', async () => {
    await changeLanguage('zh')
    expect(giftText(5000, 1000, t, plain)).toBe('赠送抵扣 −1,000 · 实付 0')
  })

  it('counts each fee\'s own gift credit, and an invoice\'s once however many fees it has', () => {
    expect(giftOf([charge({ giftDeducted: 300 }), charge({ chargeId: 'c2', giftDeducted: 200 })])).toBe(500)
    expect(giftOf([charge({ invoiceGift: 700 }), charge({ chargeId: 'c2', invoiceGift: 700 })])).toBe(700)
    expect(giftOf([charge({ invoiceId: null, invoiceGift: 0 })])).toBe(0)
  })

  it('adds the deduction and the net to what a paid bill was for, only when gift credit paid some of it', async () => {
    await changeLanguage('zh')
    expect(chargeParts([charge({ giftDeducted: 1000 })], t)).toBe(`配送费 ${formatKudos(1000)} · 赠送抵扣 −${formatKudos(1000)} · 实付 ${formatKudos(0)}`)
    expect(chargeParts([charge({})], t)).toBe(`配送费 ${formatKudos(1000)}`)
  })
})
