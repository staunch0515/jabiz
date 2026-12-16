import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expectAccessible } from '@jabiz/ui/testing'
import { describe, expect, it, vi } from 'vitest'
import { EmptyState } from './EmptyState'

// Board S8e (the sponsor canvas, 2026-12-16; the taker's ⑦c rule 1): words in a white card, at most one button, no picture.
describe('EmptyState', () => {
  it('says how things are and when there will be something, with one green button across the row and no picture',
    async () => {
      const create = vi.fn()
      const { container } = render(<EmptyState testId="quizzes-empty" title="还没有知识问答。"
        description="写好题目并存成版本后，它会出现在这里，就能用它发布。"
        action={{ label: '新建知识问答', onClick: create, testId: 'quizzes-empty-new' }} />)
      const card = screen.getByTestId('quizzes-empty')
      // S8e, ⑦c: a white card, its words to the left, the button across the card's whole width.
      expect(card).toHaveClass('bg-card', 'rounded-2xl', 'border', 'text-left', 'items-stretch')
      expect(screen.getByTestId('empty-title')).toHaveTextContent(/^还没有知识问答。$/)
      expect(screen.getByTestId('empty-text')).toHaveTextContent(/^写好题目并存成版本后，它会出现在这里，就能用它发布。$/)
      expect(container.querySelector('svg, img')).toBeNull()
      expect(screen.getAllByRole('button')).toHaveLength(1)
      const button = screen.getByTestId('quizzes-empty-new')
      expect(button).toHaveTextContent('新建知识问答')
      expect(button).toHaveClass('w-full')
      expect(button.className).not.toMatch(/max-w-/)
      expect(button).not.toHaveClass('border')
      await userEvent.click(button)
      expect(create).toHaveBeenCalledOnce()
      await expectAccessible()
    })

  it('empty only by its filters: "no … matches" and a quiet "clear filters"', async () => {
    const clear = vi.fn()
    render(<EmptyState testId="quizzes-no-match" title="没有符合的知识问答。"
      action={{ label: '清除筛选', onClick: clear, testId: 'clear', quiet: true }} />)
    expect(screen.getByTestId('quizzes-no-match')).not.toHaveTextContent('还没有')
    expect(screen.queryByTestId('empty-text')).toBeNull()
    await userEvent.click(screen.getByTestId('clear'))
    expect(clear).toHaveBeenCalledOnce()
    await expectAccessible()
  })
})
