import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { i18n } from '@jabiz/client'
import QRCode from 'qrcode'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { expectAccessible } from '@jabiz/ui/testing'
import { QrCode, QR_CODE_PNG_SIZE, qrCodeFileName, qrCodeImageUrl, qrCodePng } from './qr-code'

/** jsdom has no canvas: the PNG is a stand-in of the canvas's size. */
function fakeCanvas() {
  const toCanvas = vi.spyOn(QRCode, 'toCanvas').mockImplementation((async (canvas: HTMLCanvasElement,
    _text: string, options: { width: number }) => {
    canvas.width = options.width
    canvas.height = options.width
  }) as unknown as typeof QRCode.toCanvas)
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (this: HTMLCanvasElement, callback) {
    callback(new Blob([`${this.width}x${this.height}`], { type: 'image/png' }))
  })
  return toCanvas
}

describe('QrCode (phase 17zz60)', () => {
  beforeEach(async () => {
    await act(() => i18n.changeLanguage('en'))
  })
  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
    document.documentElement.classList.remove('dark')
  })

  it('draws the value as an SVG image named by its label, black on white with a quiet zone', async () => {
    const { container } = render(<QrCode value="https://example.com/r/K7Q2M9" label="QR code: the referral page" />)
    // A grey placeholder of the code's size first, never a spinner.
    expect(screen.getByTestId('qr-code-loading')).toHaveStyle({ width: '200px', height: '200px' })
    const image = await screen.findByRole('img', { name: 'QR code: the referral page' })
    expect(image).toHaveAttribute('src', expect.stringMatching(/^data:image\/svg\+xml;charset=utf-8,/))
    expect(image).toHaveAttribute('data-value', 'https://example.com/r/K7Q2M9')
    expect(image).toHaveAttribute('width', '200')
    expect(image).toHaveClass('bg-white')
    // No button unless a file name is given.
    expect(screen.queryByTestId('qr-code-download')).toBeNull()
    await expectAccessible(container)
    document.documentElement.classList.add('dark')
    await expectAccessible(container)
  })

  it('draws the new value when it changes, the old code never shown for it', async () => {
    const { rerender } = render(<QrCode value="https://example.com/r/AAAA" label="Referral" size={120} />)
    expect(await screen.findByTestId('qr-code-image')).toHaveAttribute('data-value', 'https://example.com/r/AAAA')
    rerender(<QrCode value="https://example.com/r/BBBB" label="Referral" size={120} />)
    await waitFor(() => expect(screen.getByTestId('qr-code-image')).toHaveAttribute('data-value', 'https://example.com/r/BBBB'))
    expect(screen.getByTestId('qr-code-image')).toHaveAttribute('width', '120')
  })

  it('saves a large PNG under the given name with the button', async () => {
    const toCanvas = fakeCanvas()
    const created = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:qr')
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)
    const clicked: { href: string; download: string }[] = []
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clicked.push({ href: this.href, download: this.download })
    })
    const { container } = render(<QrCode value="https://example.com/r/K7Q2M9" label="Referral" download="Tokyo/Tea: QR" />)
    const button = await screen.findByRole('button', { name: 'Download the QR code image' })
    await waitFor(() => expect(button).toBeEnabled())
    await expectAccessible(container)
    await userEvent.click(button)
    await waitFor(() => expect(clicked).toEqual([{ href: 'blob:qr', download: 'Tokyo Tea QR.png' }]))
    expect(toCanvas).toHaveBeenCalledWith(expect.any(HTMLCanvasElement), 'https://example.com/r/K7Q2M9',
      { width: QR_CODE_PNG_SIZE, margin: 4, errorCorrectionLevel: 'H' })
    expect(await (created.mock.calls[0]![0] as Blob).text()).toBe(`${QR_CODE_PNG_SIZE}x${QR_CODE_PNG_SIZE}`)
    // The anchor does not stay in the page.
    expect(document.querySelector('a[download]')).toBeNull()
  })

  it('names the button in the page\'s language, or as given', async () => {
    await act(() => i18n.changeLanguage('zh'))
    render(<QrCode value="https://example.com/r/K7" label="推荐页" download="qr" />)
    expect(await screen.findByRole('button', { name: '下载二维码图片' })).toBeInTheDocument()
    cleanup()
    render(<QrCode value="https://example.com/r/K7" label="推荐页" download="qr" downloadLabel="下载 PNG" />)
    expect(await screen.findByRole('button', { name: '下载 PNG' })).toBeInTheDocument()
  })

  it('says when the value cannot be a QR code, and when the image cannot be saved', async () => {
    render(<QrCode value={'x'.repeat(8000)} label="Too long" download="qr" />)
    expect(await screen.findByTestId('qr-code-failed')).toHaveTextContent('This cannot be made into a QR code.')
    expect(screen.getByTestId('qr-code-download')).toBeDisabled()
    cleanup()
    vi.spyOn(QRCode, 'toCanvas').mockRejectedValue(new Error('no canvas') as never)
    render(<QrCode value="https://example.com/r/K7" label="Referral" download="qr" />)
    const button = await screen.findByTestId('qr-code-download')
    await waitFor(() => expect(button).toBeEnabled())
    await userEvent.click(button)
    expect(await screen.findByRole('status')).toHaveTextContent('Could not save the image')
  })
})

describe('the QR code helpers', () => {
  afterEach(() => vi.restoreAllMocks())

  it('make an SVG image URL that decodes to an SVG of the value', async () => {
    const url = await qrCodeImageUrl('https://example.com/r/K7')
    expect(decodeURIComponent(url.split(',')[1]!)).toMatch(/^<svg[^>]*>/)
  })

  it('make a PNG of the size asked for', async () => {
    fakeCanvas()
    expect(await (await qrCodePng('https://example.com', 256)).text()).toBe('256x256')
  })

  it('make a file name the file systems allow', () => {
    expect(qrCodeFileName('Tokyo/Tea: QR')).toBe('Tokyo Tea QR.png')
    expect(qrCodeFileName('poster.png')).toBe('poster.png')
    expect(qrCodeFileName('  ')).toBe('qr-code.png')
    expect(qrCodeFileName('a\u0001b')).toBe('a b.png')
    expect(qrCodeFileName('x'.repeat(100))).toBe(`${'x'.repeat(80)}.png`)
  })
})
