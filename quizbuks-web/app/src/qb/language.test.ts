import { beforeEach, describe, expect, it, vi } from 'vitest'

const client = vi.hoisted(() => ({
  changeLanguage: vi.fn(async () => undefined),
  mailLanguageOffer: vi.fn(async (): Promise<string | null> => null),
  setMailLanguage: vi.fn(async () => undefined),
}))
vi.mock('@jabiz/client', () => client)

const { chooseLanguage } = await import('./language')

describe('the one language (the requester, 2026-12-13)', () => {
  beforeEach(() => vi.clearAllMocks())

  it('changes the interface and, signed in, the mail with it, without asking', async () => {
    client.mailLanguageOffer.mockResolvedValueOnce('ja')
    await chooseLanguage('ja')
    expect(client.changeLanguage).toHaveBeenCalledWith('ja')
    expect(client.setMailLanguage).toHaveBeenCalledWith('ja')
  })

  it('leaves the mail alone when signed out or already in that language', async () => {
    await chooseLanguage('zh')
    expect(client.changeLanguage).toHaveBeenCalledWith('zh')
    expect(client.setMailLanguage).not.toHaveBeenCalled()
  })

  it('keeps the interface changed when the mail cannot be saved', async () => {
    client.mailLanguageOffer.mockResolvedValueOnce('en')
    client.setMailLanguage.mockRejectedValueOnce(new Error('offline'))
    await expect(chooseLanguage('en')).resolves.toBeUndefined()
    expect(client.changeLanguage).toHaveBeenCalledWith('en')
  })
})
