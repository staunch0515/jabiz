import { expectAccessible } from '@jabiz/ui/testing'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import '../messages'
import { AppErrorBoundary, PageErrorBoundary } from './PageErrorBoundary'

let throwing = true
function Page() {
  if (throwing) throw new Error('drawing failed')
  return <p>The page</p>
}

describe('PageErrorBoundary (staging 12-12: an error while drawing blanked the whole page)', () => {
  afterEach(() => {
    cleanup()
    throwing = true
    vi.restoreAllMocks()
  })

  it('keeps what is around the page and says so, with a retry', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const { container } = render(<div><nav>The frame</nav>
      <PageErrorBoundary resetKey="/publications/p1"><Page /></PageErrorBoundary></div>)
    expect(screen.getByText('The frame')).toBeInTheDocument()
    const failed = screen.getByTestId('page-failed')
    expect(failed).toHaveAttribute('data-state', 'error')
    expect(failed).toHaveTextContent('This part of the page could not be shown')
    expect(screen.getByTestId('page-failed-reload')).toHaveTextContent('Reload the page')
    await expectAccessible(container)
    throwing = false
    await userEvent.click(screen.getByTestId('page-failed-retry'))
    expect(screen.getByText('The page')).toBeInTheDocument()
  })

  it('clears on another page', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const { rerender } = render(<PageErrorBoundary resetKey="/a"><Page /></PageErrorBoundary>)
    expect(screen.getByTestId('page-failed')).toBeInTheDocument()
    throwing = false
    rerender(<PageErrorBoundary resetKey="/b"><Page /></PageErrorBoundary>)
    expect(screen.getByText('The page')).toBeInTheDocument()
  })

  it('never leaves the app blank when everything fails', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    render(<AppErrorBoundary><Page /></AppErrorBoundary>)
    expect(screen.getByTestId('page-failed')).toBeInTheDocument()
    expect(screen.queryByTestId('page-failed-retry')).toBeNull()
  })
})
