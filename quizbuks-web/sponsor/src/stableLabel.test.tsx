import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { StableLabel } from './StableLabel'

describe('StableLabel', () => {
  it('shows one label and keeps the others in the same cell, unseen and not read out', () => {
    render(<button type="button"><StableLabel shown="AI 出题" others={['AI 已暂停', 'AI 出题 · 还能 20 题']} /></button>)
    expect(screen.getByRole('button')).toHaveAccessibleName('AI 出题')
    const cells = screen.getByRole('button').querySelectorAll('span > span')
    expect(cells).toHaveLength(3)
    for (const cell of Array.from(cells)) expect(cell).toHaveClass('col-start-1', 'row-start-1')
    expect(cells[1]).toHaveClass('invisible')
    expect(cells[1]).toHaveAttribute('aria-hidden', 'true')
  })
})
