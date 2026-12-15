import { describe, expect, it, vi } from 'vitest'

vi.mock('@jabiz/client', async (original) => ({
  ...(await original<typeof import('@jabiz/client')>()),
  runQuery: vi.fn(async () => ({ items: [{ publicationId: 'p1', name: 'See basics', quizTitle: 'q', nodeName: 'Basics',
    treeName: 'Coffee', achievementName: '咖啡师' }], offset: 0, limit: 1 })),
}))

const { readPublication } = await import('./play')

describe("a publication's page", () => {
  it('keeps the names the template gives already picked for the reader as plain texts (package 3)', async () => {
    const view = await readPublication({ publicationId: 'p1', at: '2026-12-15T00:00:00Z' } as Parameters<typeof readPublication>[0])
    // The node it lights: what the outcome ("点亮「…」", detail-outcome-skills) needs; it was dropped as not an object.
    expect(view?.nodeName).toEqual({ en: 'Basics', zh: 'Basics', ja: 'Basics' })
    expect(view?.treeName?.ja).toBe('Coffee')
    expect(view?.achievementName?.en).toBe('咖啡师')
  })
})
