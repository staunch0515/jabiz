import { Alert, AlertDescription, Button } from '@jabiz/ui'
import { useQuery } from '@tanstack/react-query'
import { CameraOff, QrCode } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { APP } from '../messages'
import { AreaHeader } from '../frame/AreaHeader'
import { MY_PASSES_PATH } from '../frame/areas'
import { DUE_PASSES_QUERY, readDuePasses } from '../frame/prizes'
import '../frame/messages'
import { PassButton } from '../pass/PassDialog'
import { Link, navigate } from '../qb/router'
import { createDecoder } from './decoder'
import './messages'
import { SCAN_PATH } from './path'
import { scanTarget, targetPath } from './target'

export { SCAN_PATH }

/** How often the picture is read: often enough to feel instant, rarely enough to spare an old phone's battery. */
export const SCAN_INTERVAL_MS = 200

/**
 * The back camera at a high resolution (Q52b): asked for nothing more, browsers give 640 × 480, where a code on a
 * screen at arm's length is too small for the script decoder that iPhones and Android phones without Google Play
 * services (most phones sold in China) use. `ideal`, so a camera that cannot is still used at what it can.
 */
export const CAMERA: MediaTrackConstraints = {
  facingMode: { ideal: 'environment' },
  width: { ideal: 1920 },
  height: { ideal: 1080 },
}

type Problem = 'denied' | 'noCamera' | 'unavailable' | 'failed'

/** What a refused `getUserMedia` means for the person. */
function problemOf(error: unknown): Problem {
  const name = error instanceof Error || error instanceof DOMException ? error.name : ''
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'denied'
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'noCamera'
  return 'failed'
}

/**
 * The way to the pass at the counter (F-F4 section 2.3), above the camera: with one prize to collect at a Sponsor's
 * place the button shows its pass at once; with several it opens the tab that lists them; with none it is not there.
 * A failed read shows nothing: the tab "Show my pass" is one tap away.
 */
function PassShortcut() {
  const { t } = useTranslation(APP)
  const passes = useQuery({ queryKey: DUE_PASSES_QUERY, queryFn: readDuePasses, staleTime: 0, gcTime: 0 })
  const due = passes.data ?? []
  if (due.length === 0) return null
  const label = t('pass.mine.button', { count: due.length })
  return due.length === 1 ? (
    <PassButton redemptionId={due[0].prizeId} collected={false} label={label} className="w-full" />
  ) : (
    <Button asChild className="w-full">
      <Link to={MY_PASSES_PATH} data-testid="pass-shortcut"><QrCode aria-hidden />{label}</Link>
    </Button>
  )
}

/**
 * Scans a QuizBuks code with the camera inside the app (Q52): a sponsor's redeem code on their screen or poster, or a
 * publication's code in a shop. The phone's own camera app opens a scanned link in the browser, where a taker using
 * the app from the home screen (or the store app) is not signed in; scanning here keeps them in their session.
 * The camera starts when the page opens (the person asked for it) and stops when it leaves or a code is found. Only this
 * site's own links are opened ({@link scanTarget}); the picture never leaves the phone.
 */
export function ScanPage() {
  const { t } = useTranslation(APP)
  const video = useRef<HTMLVideoElement>(null)
  const [started, setStarted] = useState(false)
  const [foreign, setForeign] = useState(false)
  const [problem, setProblem] = useState<Problem | null>(null)
  // Trying again starts the camera anew.
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let stopped = false
    let stream: MediaStream | null = null
    let timer = 0
    const stop = () => {
      stopped = true
      window.clearTimeout(timer)
      stream?.getTracks().forEach((track) => track.stop())
    }
    const run = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setProblem('unavailable')
        return
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: CAMERA, audio: false })
      } catch (error) {
        if (!stopped) setProblem(problemOf(error))
        return
      }
      const element = video.current
      if (stopped || !element) {
        stop()
        return
      }
      element.srcObject = stream
      // Muted and inline, a video plays without a tap on every phone; a refusal still shows the picture's first frame.
      await element.play().catch(() => undefined)
      const decoder = await createDecoder()
      if (stopped) return
      setStarted(true)
      const read = async () => {
        if (stopped) return
        const text = await decoder.decode(element).catch(() => null)
        if (stopped) return
        if (text) {
          const target = scanTarget(text)
          if (target) {
            stop()
            navigator.vibrate?.(40)
            // The scanner is not a page to come back to: back from the prize goes where the person was before.
            navigate(targetPath(target), { replace: true })
            return
          }
          setForeign(true)
        }
        timer = window.setTimeout(() => void read(), SCAN_INTERVAL_MS)
      }
      void read()
    }
    void run()
    return stop
  }, [attempt])

  const again = () => {
    setProblem(null)
    setStarted(false)
    setForeign(false)
    setAttempt((n) => n + 1)
  }

  return (
    <section className="flex flex-col gap-4" aria-labelledby="scan-title" data-testid="scan-page">
      <AreaHeader area="scan" tab="scan" id="scan-title" title={t('frame.areas.scan')} />
      <PassShortcut />
      {problem ? (
        <Alert variant="warning" data-testid={`scan-${problem}`}>
          <CameraOff aria-hidden />
          <AlertDescription className="text-current">{t(`scan.${problem}`)}</AlertDescription>
        </Alert>
      ) : (
        <>
          <p className="text-muted-foreground text-sm">{t('scan.hint')}</p>
          <div className="bg-muted relative aspect-square w-full overflow-hidden rounded-[16px]">
            <video ref={video} muted playsInline aria-hidden className="size-full object-cover" data-testid="scan-video" />
            {/* Where to hold the code. */}
            <div aria-hidden className="border-primary pointer-events-none absolute inset-[15%] rounded-[16px] border-4" />
          </div>
          <p role="status" className={foreign ? 'text-destructive text-sm' : 'text-muted-foreground text-sm'}
            data-testid="scan-status">
            {foreign ? t('scan.foreign') : started ? t('scan.scanning') : t('scan.starting')}
          </p>
          <p className="text-muted-foreground text-xs">{t('scan.privacy')}</p>
        </>
      )}
      <div className="flex gap-2">
        {problem && problem !== 'unavailable' && problem !== 'noCamera' && (
          <Button onClick={again} data-testid="scan-again">{t('scan.again')}</Button>
        )}
        <Button variant="outline" onClick={() => navigate('/')} data-testid="scan-close">{t('scan.cancel')}</Button>
      </div>
    </section>
  )
}
