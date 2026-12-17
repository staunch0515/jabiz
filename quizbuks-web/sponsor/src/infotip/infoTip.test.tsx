import { i18n } from '@jabiz/client'
import { Button, Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger, Input, Label } from '@jabiz/ui'
import { expectAccessible } from '@jabiz/ui/testing'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeAll, describe, expect, it } from 'vitest'
import '../messages'
import { InfoTip, tipFreeAutoFocus, WithTip } from './InfoTip'

/*
 * Board S0i (the requester, 2026-12-16): an explanation waits behind an ⓘ that follows its title, field or button, and
 * shows on hover, on Tab and on a tap; Esc or a tap elsewhere closes it, one at a time; the ⓘ is not in the <label>.
 */
beforeAll(async () => { await i18n.changeLanguage('zh') })

function page() {
  return render(
    <main>
      <h1 data-testid="title">知识问答<InfoTip label="知识问答" testId="tip-title">学者答的是保存好的版本。</InfoTip></h1>
      <WithTip label="奖品名称" tip="学者在首页看到的名字" testId="tip-name">
        <Label htmlFor="name">奖品名称</Label>
      </WithTip>
      <Input id="name" />
      <button type="button">别处</button>
    </main>,
  )
}

const bubble = (text: string) => screen.queryAllByRole('tooltip').find((el) => el.textContent?.includes(text)) ?? null

describe('InfoTip (board S0i)', () => {
  it('is an 18 px ring named 「说明：…」, and the heading keeps its own text', () => {
    page()
    const tip = screen.getByTestId('tip-title')
    expect(tip.tagName).toBe('BUTTON')
    expect(tip).toHaveAttribute('type', 'button')
    expect(tip).toHaveAccessibleName('说明：知识问答')
    expect(tip).toHaveClass('size-[18px]', 'rounded-full')
    expect(screen.getByTestId('title')).toHaveTextContent(/^知识问答$/)
    expect(bubble('学者答的是保存好的版本。')).toBeNull()
  })

  it('opens on Tab and closes on Esc and when the focus moves on', async () => {
    const user = userEvent.setup()
    page()
    await user.tab()
    expect(screen.getByTestId('tip-title')).toHaveFocus()
    await waitFor(() => expect(bubble('学者答的是保存好的版本。')).not.toBeNull())
    expect(screen.getByTestId('tip-title')).toHaveAttribute('aria-describedby')
    await user.keyboard('{Escape}')
    await waitFor(() => expect(bubble('学者答的是保存好的版本。')).toBeNull())
    await user.tab()
    expect(screen.getByTestId('tip-name')).toHaveFocus()
    await waitFor(() => expect(bubble('学者在首页看到的名字')).not.toBeNull())
    await user.tab()
    await waitFor(() => expect(bubble('学者在首页看到的名字')).toBeNull())
  })

  it('a tap opens it, a second tap or a tap elsewhere closes it, and only one is open at a time', async () => {
    page()
    const first = screen.getByTestId('tip-title')
    const second = screen.getByTestId('tip-name')
    const tap = (el: Element) => act(() => {
      fireEvent.pointerDown(el, { pointerType: 'touch' })
      fireEvent.pointerUp(el, { pointerType: 'touch' })
      fireEvent.click(el)
    })
    tap(first)
    await waitFor(() => expect(bubble('学者答的是保存好的版本。')).not.toBeNull())
    tap(first)
    await waitFor(() => expect(bubble('学者答的是保存好的版本。')).toBeNull())
    tap(first)
    await waitFor(() => expect(bubble('学者答的是保存好的版本。')).not.toBeNull())
    tap(second)
    await waitFor(() => expect(bubble('学者在首页看到的名字')).not.toBeNull())
    expect(bubble('学者答的是保存好的版本。')).toBeNull()
    act(() => { fireEvent.pointerDown(document.body, { pointerType: 'touch' }) })
    await waitFor(() => expect(bubble('学者在首页看到的名字')).toBeNull())
  })

  it('a mouse click on an open ⓘ keeps it open', async () => {
    page()
    const tip = screen.getByTestId('tip-title')
    act(() => {
      fireEvent.pointerDown(tip, { pointerType: 'mouse' })
      fireEvent.click(tip)
    })
    await waitFor(() => expect(bubble('学者答的是保存好的版本。')).not.toBeNull())
    act(() => {
      fireEvent.pointerDown(tip, { pointerType: 'mouse' })
      fireEvent.click(tip)
    })
    expect(bubble('学者答的是保存好的版本。')).not.toBeNull()
  })

  it('the ⓘ is beside the <label>, not in it: clicking the name focuses the field', async () => {
    const user = userEvent.setup()
    page()
    expect(screen.getByTestId('tip-name').closest('label')).toBeNull()
    await user.click(screen.getByText('奖品名称'))
    expect(screen.getByRole('textbox')).toHaveFocus()
  })

  it('passes axe open and closed, light and dark', async () => {
    const user = userEvent.setup()
    const { container } = page()
    await expectAccessible(container)
    await user.tab()
    await waitFor(() => expect(bubble('学者答的是保存好的版本。')).not.toBeNull())
    await expectAccessible(document.body)
    document.documentElement.classList.add('dark')
    await expectAccessible(document.body)
    document.documentElement.classList.remove('dark')
  })
})

describe('the bubble (board S0i)', () => {
  it('has no point: S0i draws a plain rounded box', async () => {
    page()
    act(() => screen.getByTestId('tip-title').focus())
    const bubble = await screen.findByTestId('tip-title-bubble')
    expect(bubble).toHaveClass('[&>span:has(>svg)]:hidden', 'rounded-[10px]', 'max-w-[320px]', 'text-[13px]')
    act(() => screen.getByTestId('tip-title').blur())
  })
})

describe('on a dark bar (8199: the preview head)', () => {
  it('takes the dark set on the ring and the bubble', async () => {
    render(<header><h1>预览<InfoTip label="预览" tone="dark" testId="tip-dark">按知识问答里的顺序。</InfoTip></h1></header>)
    const ring = screen.getByTestId('tip-dark')
    expect(ring).toHaveAttribute('data-tip-tone', 'dark')
    act(() => ring.focus())
    expect(await screen.findByTestId('tip-dark-bubble')).toHaveAttribute('data-tip-tone', 'dark')
    act(() => ring.blur())
  })
})

describe('the bubble\'s lines (prototype check, 4277)', () => {
  it('fills the width: the Tooltip\'s text-balance is replaced by text-wrap', async () => {
    page()
    act(() => screen.getByTestId('tip-title').focus())
    const bubble = await screen.findByTestId('tip-title-bubble')
    expect(bubble).toHaveClass('text-wrap')
    expect(bubble).not.toHaveClass('text-balance')
    act(() => screen.getByTestId('tip-title').blur())
  })
})

describe('beside a field\'s name (prototype check, 4277)', () => {
  it('does not make the name\'s row taller than the name', () => {
    page()
    expect(screen.getByTestId('tip-name')).toHaveClass('-my-0.5', 'size-[18px]')
  })
})

describe('a line with an icon in the bubble (prototype check, 4277: 「👁 学者在这里看到…」)', () => {
  it('is shown: only the Tooltip\'s arrow is hidden', async () => {
    render(<p>封面<InfoTip label="封面" testId="tip-icon">JPEG 或 PNG。<span data-testid="eye-line"><svg aria-hidden />学者在这里看到</span></InfoTip></p>)
    act(() => screen.getByTestId('tip-icon').focus())
    const bubble = await screen.findByTestId('tip-icon-bubble')
    const line = bubble.querySelector('[data-testid="eye-line"]')!
    expect(line.parentElement).toHaveAttribute('data-slot', 'info-tip-text')
    expect(line.parentElement!.parentElement).toBe(bubble)
    act(() => screen.getByTestId('tip-icon').blur())
  })
})

describe('a dialog whose first control is an ⓘ (e2e, the printed code\'s dialog)', () => {
  function dialog() {
    return render(
      <Dialog>
        <DialogTrigger asChild><Button>打开</Button></DialogTrigger>
        <DialogContent onOpenAutoFocus={tipFreeAutoFocus} data-testid="dialog">
          <DialogTitle>打印固定码<InfoTip label="打印固定码" testId="dialog-tip">印出来贴在店里。</InfoTip></DialogTitle>
          <DialogDescription>印出来贴在店里。</DialogDescription>
          <Button>下载</Button>
        </DialogContent>
      </Dialog>,
    )
  }

  it('opens with the focus on the dialog, not on the ⓘ: no bubble, and Esc closes the dialog', async () => {
    dialog()
    await userEvent.click(screen.getByRole('button', { name: '打开' }))
    const content = await screen.findByTestId('dialog')
    await waitFor(() => expect(document.activeElement).toBe(content))
    expect(bubble('印出来贴在店里')).toBeNull()
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByTestId('dialog')).toBeNull())
  })

  it('still opens the bubble on Tab', async () => {
    dialog()
    await userEvent.click(screen.getByRole('button', { name: '打开' }))
    await screen.findByTestId('dialog')
    await userEvent.tab()
    expect(document.activeElement).toBe(screen.getByTestId('dialog-tip'))
    await waitFor(() => expect(bubble('印出来贴在店里')).not.toBeNull())
  })
})
