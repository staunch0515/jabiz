import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { EmptyState } from './EmptyState'

afterEach(cleanup)

describe('an empty page as ⑦c draws one (Q120a; the look of ⑨b)', () => {
  it('is in the middle: a title, one sentence, one button across the row, no picture', () => {
    render(<EmptyState title="没有待领的奖品" description="你赢得的奖品会显示在这里，直到领取或处理完。" titleAs="h1"
      action={{ label: '去首页找知识问答', to: '/' }} data-testid="empty" />)
    const empty = screen.getByTestId('empty')
    // ⑨b: 24 px from the screen's sides (the page's 16 and 8 more).
    expect(empty).toHaveClass('items-center', 'text-center', 'pt-(--x-empty-top)', 'px-2')
    const title = screen.getByRole('heading', { level: 1, name: '没有待领的奖品' })
    expect(title).toHaveClass('text-xl', 'font-extrabold')
    expect(empty).toHaveTextContent('你赢得的奖品会显示在这里，直到领取或处理完。')
    const button = screen.getByRole('link', { name: '去首页找知识问答' })
    expect(button).toHaveAttribute('data-testid', 'empty-action')
    expect(button).toHaveClass('w-full', 'h-11', 'rounded-full')
    expect(screen.getByTestId('empty-action-row')).toHaveClass('self-stretch')
    expect(screen.getAllByRole('link')).toHaveLength(1)
    expect(empty.querySelector('svg, img')).toBeNull()
  })

  it('takes a button that does something (⑦c "清除筛选")', async () => {
    const clear = vi.fn()
    render(<EmptyState title="没有符合的知识问答" action={{ label: '清除筛选', onClick: clear, testId: 'clear' }} />)
    await userEvent.click(screen.getByRole('button', { name: '清除筛选' }))
    expect(clear).toHaveBeenCalledOnce()
    expect(screen.getByTestId('clear')).toHaveClass('w-full')
  })

  it('stretches across the row a button the page still gives itself', () => {
    render(<EmptyState title="Nothing yet" action={<a href="/">Find a quiz</a>} />)
    // ⑨b's look for it too: 44 px high, a pill, 15 px bold.
    expect(screen.getByTestId('empty-action-row')).toHaveClass('self-stretch', '[&>*]:w-full', '[&>*]:h-11',
      '[&>*]:rounded-full', '[&>*]:text-[15px]', '[&>*]:font-bold')
    expect(screen.getByRole('link', { name: 'Find a quiz' })).toBeInTheDocument()
  })

  it('has no button row when there is no way on', () => {
    render(<EmptyState title="还没有消息" description="奖励、转账和发起方的消息会显示在这里。" />)
    expect(screen.queryByTestId('empty-action-row')).toBeNull()
  })
})
