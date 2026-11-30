import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { EmptyState } from './EmptyState'

afterEach(cleanup)

describe('an empty page as x.com draws one (Q113 X12, P9)', () => {
  it('has a bold title, one sentence and one way on, at the left, with no picture', () => {
    render(<EmptyState title="Nothing yet" description="Answer a quiz to see it here." titleAs="h1"
      action={<a href="/">Find a quiz</a>} data-testid="empty" />)
    const empty = screen.getByTestId('empty')
    expect(empty).toHaveClass('items-start')
    expect(screen.getByRole('heading', { level: 1, name: 'Nothing yet' })).toHaveClass('font-extrabold', 'text-[23px]')
    expect(empty).toHaveTextContent('Answer a quiz to see it here.')
    expect(screen.getByRole('link', { name: 'Find a quiz' })).toBeInTheDocument()
    expect(empty.querySelector('svg, img')).toBeNull()
  })
})
