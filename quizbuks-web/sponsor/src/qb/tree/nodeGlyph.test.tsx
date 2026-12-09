import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { NodeGlyph } from './NodeGlyph'

/*
 * P11: the platform's gate node as the becoming boards draw it (㊹ at r 22, ㊹b ㊹d ㊹e at r 11): the halo 9 beyond the
 * circle, the main colour's ring 4.5 beyond and the gold ring 3.5 beyond, and the play mark.
 */
function radii(r: number) {
  const { container } = render(<svg><NodeGlyph cx={50} cy={50} r={r} state="CAN_ANSWER" gate /></svg>)
  return [...container.querySelectorAll('circle')].map((c) => Number(c.getAttribute('r')))
}

describe('the gate node', () => {
  it('has the boards\' halo, rings and circle at the 42 px size (㊹b ㊹d ㊹e)', () => {
    expect(radii(11)).toEqual([20, 15.5, 14.5, 11])
  })

  it('keeps the same offsets at ㊹\'s size', () => {
    expect(radii(22)).toEqual([31, 26.5, 25.5, 22])
  })

  it('is to be challenged, with the gold ring and the play mark', () => {
    const { container } = render(<svg><NodeGlyph cx={21} cy={21} r={11} state="CAN_ANSWER" gate /></svg>)
    const glyph = container.querySelector('[data-glyph="CAN_ANSWER"]')!
    expect(glyph).toHaveAttribute('data-gate', 'true')
    expect(glyph.querySelector('[data-testid="glyph-gold"]')).toHaveClass('stroke-qb-reward')
    expect(glyph.querySelectorAll('path')).toHaveLength(1)
  })
})
