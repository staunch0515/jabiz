import { afterEach, describe, expect, it, vi } from 'vitest'

const runQuery = vi.fn()
vi.mock('@jabiz/client', async (original) => ({ ...(await original<object>()), runQuery: (...args: unknown[]) => runQuery(...args) }))

const { readMyLinks } = await import('./api')

const POLICY = JSON.stringify({ quota: 5, method: 'OFFLINE_REDEEM', amount: 100, description: '一杯茶', days: 7 })

function row(referralDescription: string | null) {
  return { linkKey: 'k', publicationId: 'p', publicationName: 'Tea', referral: POLICY, referralDescription,
    placesLeft: 1, broughtByMe: 0, passedByMe: 0, rewardWorth: 0 }
}

describe('readMyLinks (2026-12-16: the reward described in the interface language)', () => {
  afterEach(() => runQuery.mockReset())

  it('shows the description the template gives in the reader language', async () => {
    runQuery.mockResolvedValue({ items: [row('A cup of tea')] })
    const [link] = await readMyLinks()
    expect(link.referral?.description).toBe('A cup of tea')
  })

  it("keeps the Sponsor's own words when the template gives none", async () => {
    runQuery.mockResolvedValue({ items: [row(null)] })
    const [link] = await readMyLinks()
    expect(link.referral?.description).toBe('一杯茶')
  })
})
