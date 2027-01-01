import { expectAccessible } from '@jabiz/ui/testing'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import i18next from 'i18next'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '../messages'
import { AudienceConditions } from './AudienceConditions'

/** IP-REGION: limited to some regions, the page says that the address (IP) must be there too; nothing to set. */

beforeEach(() => { vi.spyOn(globalThis, 'fetch').mockImplementation(() => new Promise<Response>(() => {})) })
afterEach(async () => {
  vi.restoreAllMocks()
  await i18next.changeLanguage('en')
})

const page = (value: string[]) => render(
  <QueryClientProvider client={new QueryClient()}>
    <AudienceConditions value={[]} onChange={() => {}} disabled={false}
      regions={{ value, options: ['GLOBAL', 'US', 'JP'], label: (region) => region, onChange: () => {} }} />
  </QueryClientProvider>)

describe('the regions and the address (IP-REGION)', () => {
  it.each([['zh', '学者资料里的国家和上网地址（IP）都在这些地区'], ['ja', 'プロフィールの国と IP アドレスの両方'],
    ['en', 'Both the country in the Learner\'s profile and their network address (IP)']])(
    'says so under the regions in %s, without a box to tick', async (language, words) => {
      await i18next.changeLanguage(language)
      const { container } = page(['US'])
      expect(screen.getByTestId('publication-regions-address')).toHaveTextContent(words)
      expect(screen.queryByRole('checkbox')).toBeNull()
      await expectAccessible(container)
    })

  it('does not for everyone', () => {
    page(['GLOBAL'])
    expect(screen.queryByTestId('publication-regions-address')).toBeNull()
  })
})
