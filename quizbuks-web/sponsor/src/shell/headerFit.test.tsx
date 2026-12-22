import { render, screen } from '@testing-library/react'
import { useRef } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FULL_FROM, narrower, startFit, useHeaderFit, type HeaderFit } from './headerFit'

/** A row whose menu needs `needs[fit]` pixels of the 1000 it has (jsdom draws nothing: the widths are given). */
function Row({ needs, enabled = true }: { needs: Partial<Record<HeaderFit, number>>; enabled?: boolean }) {
  const row = useRef<HTMLDivElement>(null)
  const fit = useHeaderFit(row, enabled, [])
  return (
    <div ref={row} data-testid="row" data-fit={fit}>
      <nav data-header-fit="menu" data-needs={needs[fit] ?? 0} />
    </div>
  )
}

function measured() {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1000)
  vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockImplementation(function (this: HTMLElement) {
    return Number(this.dataset.needs ?? 1000)
  })
}

function width(value: number) {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value })
}

afterEach(() => {
  vi.restoreAllMocks()
  width(1024)
})

describe('the header\'s one line (board SAI-h)', () => {
  it('spells everything out from 1440 px, the short names below', () => {
    expect(FULL_FROM).toBe(1440)
    expect(startFit(1440)).toBe('full')
    expect(startFit(1600)).toBe('full')
    expect(startFit(1439)).toBe('short')
    expect(startFit(1280)).toBe('short')
    expect(narrower('full')).toBe('short')
    expect(narrower('short')).toBe('tight')
    expect(narrower('tight')).toBeNull()
  })

  it('keeps everything where it fits (Chinese and Japanese at 1440: unchanged)', () => {
    measured()
    width(1440)
    render(<Row needs={{ full: 990 }} />)
    expect(screen.getByTestId('row')).toHaveAttribute('data-fit', 'full')
  })

  it('takes the board\'s width rules where the full names do not fit (English at 1440 in wider fonts)', () => {
    measured()
    width(1440)
    render(<Row needs={{ full: 1100, short: 900 }} />)
    expect(screen.getByTestId('row')).toHaveAttribute('data-fit', 'short')
  })

  it('shows 「AI 咨询」 as its sparkle only where even the short row does not fit', () => {
    measured()
    width(1280)
    render(<Row needs={{ short: 1010, tight: 950 }} />)
    expect(screen.getByTestId('row')).toHaveAttribute('data-fit', 'tight')
  })

  it('starts below 1440 with the short names, the words of 「AI 咨询」 kept where they fit', () => {
    measured()
    width(1280)
    render(<Row needs={{ short: 980 }} />)
    expect(screen.getByTestId('row')).toHaveAttribute('data-fit', 'short')
  })
})
