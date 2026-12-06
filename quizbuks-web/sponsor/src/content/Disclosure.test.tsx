import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Disclosure } from './Disclosure'

describe('Disclosure', () => {
  it('grows with a summary that wraps, so its badges stay inside the row (board S9: 没写解析)', () => {
    render(
      <Disclosure expanded={false} onToggle={() => {}} label="展开第 7 题" testId="question-row"
        summary={<><span>第 7 题</span><span>一道很长的题干</span><span>没写解析</span></>}
        actions={<button type="button">编辑</button>}>
        detail
      </Disclosure>,
    )
    const toggle = screen.getByTestId('question-row-toggle')
    // The button's fixed height and single line (h-9, whitespace-nowrap) let the wrapped line poke out over the
    // border and the row's buttons.
    expect(toggle).toHaveClass('h-auto', 'whitespace-normal')
    expect(toggle).not.toHaveClass('h-9', 'whitespace-nowrap')
  })
})
