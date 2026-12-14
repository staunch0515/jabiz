import { useEffect, useState } from 'react'
import { DownloadIcon } from 'lucide-react'
import QRCode from 'qrcode'
import { useTranslation } from 'react-i18next'

import { UI_NAMESPACE } from '../i18n'
import { cn } from '../lib/utils'
import { Button } from './ui/button'
import { Skeleton } from './ui/skeleton'

/** The edge of the downloaded PNG in pixels: enough for a printed poster or a stand on a counter. */
export const QR_CODE_PNG_SIZE = 1024

/**
 * A QR code as an SVG image URL for `<img>` (`data:` images are allowed by the platform's CSP), with the standard's
 * quiet zone of four modules: on a screen the page's edge, and the dark appearance, come right up to the image.
 */
export async function qrCodeImageUrl(value: string): Promise<string> {
  const svg = await QRCode.toString(value, { type: 'svg', margin: 4, errorCorrectionLevel: 'M' })
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

/** A QR code as a PNG file: black on white, a quiet zone and the highest error correction (a dirty print still scans). */
export async function qrCodePng(value: string, size: number = QR_CODE_PNG_SIZE): Promise<Blob> {
  const canvas = document.createElement('canvas')
  await QRCode.toCanvas(canvas, value, { width: size, margin: 4, errorCorrectionLevel: 'H' })
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('canvas'))), 'image/png')
  })
}

/** A file name the file systems allow: control characters and the reserved ones become spaces; never empty. */
export function qrCodeFileName(name: string): string {
  // eslint-disable-next-line no-control-regex -- control characters are exactly what a file name must not hold
  const cleaned = name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ')
  const base = Array.from(cleaned.trim().replace(/\.png$/i, '')).slice(0, 80).join('').replace(/[\s.]+$/, '')
  return `${base || 'qr-code'}.png`
}

export interface QrCodeProps {
  /** What the code holds: usually an address (a referral link, a page to open on a phone). */
  value: string
  /** The image's accessible name: say what scanning it opens ("QR code: the referral page"), not "QR code" alone. */
  label: string
  /** The edge on the screen in CSS pixels (the image is a vector: sharp at any size). 200 when absent. */
  size?: number
  /**
   * With a file name, a button under the code saves it as a PNG of {@link QR_CODE_PNG_SIZE} pixels (black on white,
   * the highest error correction) for printing; without, the code alone.
   */
  download?: string
  /** The button's text; "Download the QR code image" when absent. */
  downloadLabel?: string
  className?: string
  'data-testid'?: string
}

/**
 * A QR code drawn in the browser from its value alone (nothing is sent to a server), black on white in both
 * appearances (scanners want dark modules on a light ground) with a thin edge, and optionally a button that saves it
 * as a PNG. A grey placeholder of the same size while it is drawn; if it cannot be drawn (a value too long for a QR
 * code), it says so in its place.
 */
export function QrCode({ value, label, size = 200, download, downloadLabel, className, ...rest }: QrCodeProps) {
  const { t } = useTranslation(UI_NAMESPACE)
  const [image, setImage] = useState<{ value: string; url: string | null } | null>(null)
  const [saving, setSaving] = useState<'idle' | 'saving' | 'failed'>('idle')
  const testId = rest['data-testid'] ?? 'qr-code'

  useEffect(() => {
    let current = true
    qrCodeImageUrl(value).then(
      (url) => { if (current) setImage({ value, url }) },
      () => { if (current) setImage({ value, url: null }) })
    return () => { current = false }
  }, [value])

  const save = async () => {
    setSaving('saving')
    try {
      const blob = await qrCodePng(value)
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = qrCodeFileName(download ?? '')
      document.body.appendChild(link)
      link.click()
      link.remove()
      // After the click has handed the file over.
      window.setTimeout(() => URL.revokeObjectURL(url), 0)
      setSaving('idle')
    } catch {
      setSaving('failed')
    }
  }

  // A value changed since: its own placeholder until it is drawn, never the old code.
  const shown = image?.value === value ? image : null
  return (
    <div data-slot="qr-code" className={cn('flex flex-col items-center gap-3', className)} data-testid={testId}>
      {!shown ? (
        <Skeleton className="rounded-xl" style={{ width: size, height: size }} data-testid={`${testId}-loading`} />
      ) : shown.url ? (
        <img src={shown.url} alt={label} width={size} height={size} data-testid={`${testId}-image`}
          data-value={value} className="rounded-xl border bg-white" />
      ) : (
        <p role="alert" style={{ width: size, minHeight: size }} data-testid={`${testId}-failed`}
          className="text-destructive flex items-center justify-center rounded-xl border p-4 text-center text-sm">
          {t('qrCode.failed')}
        </p>
      )}
      {download !== undefined && (
        <Button type="button" variant="outline" disabled={!shown?.url || saving === 'saving'}
          aria-busy={saving === 'saving' || undefined} onClick={() => void save()} data-testid={`${testId}-download`}>
          <DownloadIcon aria-hidden />
          {downloadLabel ?? t('qrCode.download')}
        </Button>
      )}
      <span role="status" className="sr-only">{saving === 'failed' ? t('qrCode.saveFailed') : ''}</span>
    </div>
  )
}
