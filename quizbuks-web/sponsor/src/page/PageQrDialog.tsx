import { Button, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@jabiz/ui'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { SPONSOR } from '../messages'
import { qrFileName, qrImageUrl, qrPng, qrSvg } from '../publishing/qr'
import './s33Messages'

/** The page's QR code, drawn in the browser, with the files to download (as a publication's, Q21). */
export function PageQrDialog({ link, name, onClose }: { link: string; name: string; onClose: () => void }) {
  const { t } = useTranslation(SPONSOR)
  const [image, setImage] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    void qrImageUrl(link).then((url) => {
      if (live) setImage(url)
    })
    return () => {
      live = false
    }
  }, [link])
  const download = async (make: () => Promise<Blob>, extension: 'png' | 'svg') => {
    const blob = await make()
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = qrFileName(name, 'page', extension)
    a.click()
    URL.revokeObjectURL(url)
  }
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-sm" data-testid="s33-qr-dialog">
        <DialogHeader>
          <DialogTitle>{t('s33.qrTitle')}</DialogTitle>
          <DialogDescription className="break-all">{link}</DialogDescription>
        </DialogHeader>
        {image && <img src={image} alt={t('s33.qrAlt')} className="mx-auto size-48" data-testid="s33-qr-image" />}
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" size="sm" data-testid="s33-qr-png"
            onClick={() => void download(() => qrPng(link), 'png')}>{t('s33.downloadPng')}</Button>
          <Button type="button" variant="outline" size="sm" data-testid="s33-qr-svg"
            onClick={() => void download(() => qrSvg(link), 'svg')}>{t('s33.downloadSvg')}</Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
