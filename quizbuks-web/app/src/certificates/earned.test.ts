import { describe, expect, it, vi } from 'vitest'

vi.mock('../qb/legal', async (original) => ({
  ...(await original<typeof import('../qb/legal')>()),
  publicQuery: vi.fn(async () => [{ source: 'NODE', treeName: 'Coffee', nodeName: '基础', issuerLogo: '',
    issuerHandle: null, recordRule: null, publicationId: 'p1', publicationName: 'Coffee basics', cover: null }]),
}))

const { readEarnedHow, nameOf } = await import('./api')

describe("an achievement's page", () => {
  it('keeps the map and node names the template gives already picked for the reader (package 3)', async () => {
    const earned = await readEarnedHow('ABC')
    expect(earned?.treeName?.en).toBe('Coffee')
    expect(earned?.nodeName?.ja).toBe('基础')
    expect(earned?.issuerLogo).toBeNull()
  })

  it("names a node's certificate by the text the template picked", () => {
    const tQb = ((key: string) => key) as unknown as Parameters<typeof nameOf>[1]
    expect(nameOf({ source: 'NODE', certification: null, certificationNames: null,
      certificateNames: { en: 'Fair dealing certificate', zh: 'Fair dealing certificate', ja: 'Fair dealing certificate' } },
      tQb, 'ja')).toBe('Fair dealing certificate')
  })
})
