import { cleanup, render, screen } from '@testing-library/react'
import { Settings } from 'lucide-react'
import { afterEach, describe, expect, it } from 'vitest'
import '../messages'
import { HeadsProvider, usePageHasOwnHead } from './Header'
import { EntityLead, TitleLead } from './PageLead'

afterEach(cleanup)

function FrameHead() {
  return usePageHasOwnHead() ? null : <div data-testid="frame-head" />
}

describe('the first row of a page under another: no bar, ← at its left (Q120a; ㉖ ㉗ ⑩; ⑦e2)', () => {
  it('is a title with its icon and a grey line under it (㉖), and the frame\'s head stands back', () => {
    render(<HeadsProvider><FrameHead /><TitleLead icon={Settings} title="设置" note="quizbuks@gmail.com" /></HeadsProvider>)
    const lead = screen.getByTestId('page-lead')
    expect(lead).toHaveAttribute('data-lead', 'title')
    const title = screen.getByRole('heading', { level: 1, name: '设置' })
    expect(title).toHaveAttribute('data-slot', 'page-title')
    expect(title).toHaveClass('text-(length:--x-lead-title)', 'font-extrabold')
    expect(screen.getByTestId('lead-icon')).toHaveClass('size-(--x-lead-icon)', 'text-primary')
    expect(screen.getByTestId('lead-note')).toHaveTextContent('quizbuks@gmail.com')
    expect(lead).toHaveClass('pt-(--x-lead-top)')
    // ⑦e2 (v292): ← first in the row, in the avatar's slot, before the icon; the row keeps its height.
    const back = screen.getByTestId('lead-back')
    expect(back.getAttribute('aria-label')).toMatch(/^(返回|戻る|Back)$/)
    expect(back).toHaveClass('size-(--x-avatar)')
    expect(lead.firstElementChild).toContainElement(back)
    expect(screen.getByTestId('lead-back-slot')).toHaveClass('h-[calc(var(--x-lead-title)*1.25)]')
    expect(screen.queryByRole('banner')).toBeNull()
    expect(screen.queryByTestId('frame-head')).toBeNull()
  })

  it('is the one the page is about, their picture of 52 px and their name (⑩), the whole leading to their page', () => {
    render(<EntityLead avatar={<span>云</span>} name="云岭茶舍（样板）" note="柜台" to="/s/yunling"
      actions={<button type="button">···</button>} />)
    expect(screen.getByTestId('page-lead')).toHaveAttribute('data-lead', 'entity')
    expect(screen.getByTestId('lead-avatar')).toHaveClass('size-(--x-lead-avatar)', 'rounded-full')
    expect(screen.getByRole('heading', { level: 1, name: '云岭茶舍（样板）' })).toHaveClass('text-(length:--x-lead-name)')
    const link = screen.getByTestId('lead-link')
    expect(link).toHaveAttribute('href', '/s/yunling')
    expect(link).toHaveTextContent('柜台')
    // The buttons at the right are apart from the link.
    expect(link).not.toContainElement(screen.getByRole('button', { name: '···' }))
    // ⑦e2 (decision 2): ← at the row's left, before the picture, outside the link.
    const back = screen.getByTestId('lead-back')
    expect(screen.getByTestId('page-lead').firstElementChild).toContainElement(back)
    expect(link).not.toContainElement(back)
  })

  it('leaves ← out of a step of its own (the welcome step)', () => {
    render(<TitleLead title="欢迎" back={false} />)
    expect(screen.queryByTestId('lead-back')).toBeNull()
  })

  it('keeps the page\'s tabs in a band that sticks to the top, without a head row (⑦)', () => {
    render(<TitleLead title="扫码" tabs={<nav data-testid="tabs" />} />)
    const band = screen.getByTestId('lead-tabs')
    expect(band).toHaveClass('sticky', 'top-0')
    expect(band).toContainElement(screen.getByTestId('tabs'))
    expect(band.querySelector('.h-\\(--x-header\\)')).toBeNull()
  })
})
