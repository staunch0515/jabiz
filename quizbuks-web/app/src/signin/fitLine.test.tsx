import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FitLine, fittedFontSize } from './FitLine'

/*
 * ㉞'s slogan is one line of 30 px / 800 (v144). "Learn | Answer | Achieve" needs ~348 px at 30 px, more than the entry
 * template's column on a phone (284 px at 360, 308 at 390), so it wrapped "Achieve" alone onto a second line. The line
 * keeps the board's 30 px where it fits and is made only as much smaller as the column needs.
 */

describe('fittedFontSize', () => {
  it('keeps the board\'s size when the line fits', () => {
    expect(fittedFontSize(228, 284, 30, 18)).toBe(30)
    expect(fittedFontSize(284, 284, 30, 18)).toBe(30)
  })
  it('shrinks a line that does not fit to the column\'s width, never past the least size', () => {
    // English at 360 px: 348 px of text in a column of 284.
    const size = fittedFontSize(348, 284, 30, 18)
    expect(size).toBeLessThan(30)
    expect((348 * size) / 30).toBeLessThanOrEqual(284)
    expect(size).toBeGreaterThan(24)
    expect(fittedFontSize(1000, 100, 30, 18)).toBe(18)
  })
})

describe('FitLine', () => {
  afterEach(() => vi.restoreAllMocks())

  function layout(natural: number, available: number) {
    // jsdom lays nothing out: the text's width scales with the font size the line is given.
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(available)
    vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockImplementation(function (this: HTMLElement) {
      const size = Number.parseFloat(this.style.fontSize) || 30
      return Math.ceil((natural * size) / 30)
    })
  }

  it('draws one line that never wraps, at 30 px when it fits', () => {
    layout(228, 284)
    render(<FitLine max={30} min={18} data-testid="line">知識｜回答｜達成</FitLine>)
    const line = screen.getByTestId('line')
    expect(line).toHaveStyle({ whiteSpace: 'nowrap', fontSize: '30px' })
  })

  it('makes a line too wide for the column smaller, so that it stays on one line', () => {
    layout(348, 284)
    render(<FitLine max={30} min={18} data-testid="line">Learn | Answer | Achieve</FitLine>)
    const line = screen.getByTestId('line')
    const size = Number.parseFloat(line.style.fontSize)
    expect(size).toBeLessThan(30)
    expect(line.scrollWidth).toBeLessThanOrEqual(284)
  })
})
