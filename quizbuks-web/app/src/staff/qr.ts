import QRCode from 'qrcode'

/**
 * A text as a QR code's SVG image URL for `<img>` (the CSP allows `data:` images); drawn here, nothing asked of a
 * server. With the standard's quiet zone of four modules: the screen's dark edge comes right up to the image (Q52b).
 */
export async function qrImageUrl(text: string): Promise<string> {
  const svg = await QRCode.toString(text, { type: 'svg', margin: 4, errorCorrectionLevel: 'M' })
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}
