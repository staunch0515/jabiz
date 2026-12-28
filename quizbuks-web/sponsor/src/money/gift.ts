import type { ChargeRow } from '../wallet/api'

/** F-M16: the gift credit that paid these fees: each fee's own, and each invoice's once. */
export function giftOf(charges: ChargeRow[]): number {
  const invoices = new Map<string, number>()
  let gift = 0
  for (const charge of charges) {
    gift += charge.giftDeducted
    if (charge.invoiceId) invoices.set(charge.invoiceId, charge.invoiceGift)
  }
  for (const amount of invoices.values()) gift += amount
  return gift
}

/**
 * F-M16 (the owner, 2026-12-28: gift credit is a discount): 「赠送抵扣 −1,000 · 实付 0」, the gift credit taken off a
 * listed total and what is left of it. Without gift credit it reads 0 and the whole total, so a row keeps its lines.
 */
export function giftText(gift: number, total: number, t: (key: string, options?: Record<string, unknown>) => string,
  format: (value: number) => string): string {
  const off = Math.max(0, Math.min(gift, total))
  return t('money.bills.gift', { gift: off > 0 ? `−${format(off)}` : format(0), net: format(total - off) })
}
