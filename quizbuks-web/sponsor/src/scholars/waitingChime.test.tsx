import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query'
import { act, cleanup, render, waitFor } from '@testing-library/react'
import { useEffect, type ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PRIZE_COUNTS_QUERY } from './badges'
import { rose, useWaitingChime } from './waitingChime'

const played = vi.hoisted(() => [] as string[])
vi.mock('../qb/sound', () => ({ playSound: (cue: string) => played.push(cue) }))
vi.mock('./badges', async (original) => ({
  ...(await original<typeof import('./badges')>()),
  readPrizeCounts: () => new Promise(() => {}),
}))

let rendered = 0
function Chime() {
  useWaitingChime()
  const { data } = useQuery({ queryKey: PRIZE_COUNTS_QUERY, queryFn: () => new Promise<never>(() => {}), enabled: false })
  useEffect(() => {
    if (data) rendered++
  }, [data])
  return null
}

afterEach(() => {
  cleanup()
  played.length = 0
  rendered = 0
})

/** B-5 S38-4: board S38's 提示音「有学者等你确认时响」. */
describe('the chime when a Learner starts waiting', () => {
  it('rings only when the count goes up from a known one', () => {
    expect(rose(undefined, 3)).toBe(false)
    expect(rose(2, 3)).toBe(true)
    expect(rose(3, 3)).toBe(false)
    expect(rose(3, 1)).toBe(false)
  })

  it('does not ring for the prizes already waiting, rings for one more, not for one handled', async () => {
    const client = new QueryClient()
    const seen: number[] = []
    const counts = async (waiting: number) => {
      act(() => {
        client.setQueryData(PRIZE_COUNTS_QUERY, { waiting, store: waiting, cash: 0, digital: 0, disputes: 0 })
      })
      seen.push(waiting)
      // The query tells its observers on the next tick: wait until the hook has seen this count.
      await waitFor(() => expect(rendered).toBe(seen.length))
    }
    const wrap = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>
    render(<Chime />, { wrapper: wrap })
    await counts(2)
    expect(played).toEqual([])
    await counts(3)
    expect(played).toEqual(['reward'])
    await counts(2)
    expect(played).toEqual(['reward'])
  })
})
