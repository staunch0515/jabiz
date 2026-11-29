import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const fetchFileContent = vi.fn(() => Promise.resolve(new Blob(['x'], { type: 'image/png' })))
vi.mock('@jabiz/client', async (importOriginal) => ({ ...await importOriginal<object>(),
  fetchFileContent: (...args: unknown[]) => fetchFileContent(...(args as [])) }))

const { FileImage } = await import('./FileImage')

afterEach(cleanup)

describe('FileImage', () => {
  it('paints an image shown again at once, from the one fetch (no empty box between)', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:cover')
    URL.revokeObjectURL = vi.fn()
    const first = render(<FileImage fileId="f1" variant="w640" alt="" data-testid="img" />)
    expect(await screen.findByTestId('img')).toHaveAttribute('src', 'blob:cover')
    first.unmount()
    // A card that starts its video shows its cover anew: the image is there from the first paint.
    render(<FileImage fileId="f1" variant="w640" alt="" data-testid="img" />)
    expect(screen.getByTestId('img')).toHaveAttribute('src', 'blob:cover')
    expect(fetchFileContent).toHaveBeenCalledTimes(1)
    expect(URL.revokeObjectURL).not.toHaveBeenCalled()
  })

  it('marks its grey box as a picture still to come until the image is there', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:other')
    URL.revokeObjectURL = vi.fn()
    let resolve!: (blob: Blob) => void
    fetchFileContent.mockImplementationOnce(() => new Promise<Blob>((done) => { resolve = done }))
    const { container } = render(<FileImage fileId="f2" alt="" data-testid="img" />)
    expect(container.querySelector('[data-slot="image-loading"]')).not.toBeNull()
    // Q114 M13: on its way it pulses (where motion is not turned down), not a still grey box.
    expect(container.querySelector('[data-slot="image-loading"]')).toHaveClass('motion-safe:animate-pulse')
    resolve(new Blob(['x'], { type: 'image/png' }))
    expect(await screen.findByTestId('img')).toHaveAttribute('src', 'blob:other')
    expect(container.querySelector('[data-slot="image-loading"]')).toBeNull()
  })

  it('reads a public file without the session, apart from the same file read with it (Q115)', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:public')
    URL.revokeObjectURL = vi.fn()
    fetchFileContent.mockClear()
    const fetched = vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
      new Response('x', { status: 200, headers: { 'Content-Type': 'image/png' } }))
    render(<FileImage fileId="f9" variant="w320" alt="" publicFile data-testid="img" />)
    expect(await screen.findByTestId('img')).toHaveAttribute('src', 'blob:public')
    const asked = fetched.mock.calls.map(([input]) => String(input instanceof Request ? input.url : input))
    expect(asked.some((url) => url.endsWith('/api/public/files/f9/w320'))).toBe(true)
    expect(fetchFileContent).not.toHaveBeenCalled()
    fetched.mockRestore()
  })
})
