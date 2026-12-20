import { Button, cn, Input, Label, Sheet, SheetContent, SheetDescription, SheetTitle } from '@jabiz/ui'
import { Flashlight, FlashlightOff } from 'lucide-react'
import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useClaimHead } from '../frame/Header'
import { APP } from '../messages'
import { navigate } from '../qb/router'
import { SHEET_CLASS, SheetHandle } from '../report/ReportSheet'
import { createDecoder, decodeImage } from './decoder'
import './messages'
import { SCAN_PATH } from './path'
import { ScanTabs } from './ScanTabs'

/** How far down a swipe on the sheet closes it (as ㊺d's and Q120d's sheets). */
const SWIPE_CLOSE = 60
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

/** A camera track's torch, where the browser offers it (Chrome on Android); others have none and show no button. */
type TorchTrack = Omit<MediaStreamTrack, 'getCapabilities'> & {
  getCapabilities?: () => MediaTrackCapabilities & { torch?: boolean }
}

/** Where `text` leads, or null when it is not one of this site's links. */
function go(text: string): boolean {
  const target = scanTarget(text)
  if (!target) return false
  navigator.vibrate?.(40)
  // The scanner is not a page to come back to: back from the prize goes where the person was before.
  navigate(targetPath(target), { replace: true })
  return true
}

/**
 * Scans a QuizBuks code with the camera inside the app (Q52; Q121e board ⑬): a sponsor's redeem code on their screen
 * or poster, or a publication's code in a shop. The phone's own camera app opens a scanned link in the browser, where
 * a taker using the app from the home screen (or the store app) is not signed in; scanning here keeps them in their
 * session. The whole screen is the camera, black around a 260 px frame; at the top no way back (back by the
 * gesture, board ⑬ v117), the two tabs and the torch; under the frame what to aim at; at the bottom "从相册选图" (a code in a
 * screenshot). The camera starts when the page opens and stops when it leaves or a code is found. Only this site's own
 * links are opened ({@link scanTarget}); the picture never leaves the phone.
 */
export function ScanPage() {
  const { t } = useTranslation(APP)
  // Board ⑬: the whole screen is the camera, with no way back but the gesture: the frame draws no head (and no back
  // button) behind it.
  useClaimHead()
  const video = useRef<HTMLVideoElement>(null)
  const track = useRef<TorchTrack | null>(null)
  const photo = useRef<HTMLInputElement>(null)
  const [started, setStarted] = useState(false)
  const [foreign, setForeign] = useState(false)
  const [noCode, setNoCode] = useState(false)
  const [torch, setTorch] = useState<boolean | null>(null)
  const [problem, setProblem] = useState<Problem | null>(null)
  // Trying again starts the camera anew.
  const [attempt, setAttempt] = useState(0)
  const [typing, setTyping] = useState(false)

  useEffect(() => {
    let stopped = false
    let stream: MediaStream | null = null
    let timer = 0
    const stop = () => {
      stopped = true
      window.clearTimeout(timer)
      stream?.getTracks().forEach((each) => each.stop())
      track.current = null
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
      const camera = stream.getVideoTracks?.()[0] as TorchTrack | undefined
      track.current = camera ?? null
      setTorch(camera?.getCapabilities?.().torch ? false : null)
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
          if (go(text)) {
            stop()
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
    setTorch(null)
    setAttempt((n) => n + 1)
  }

  const switchTorch = () => {
    const on = !torch
    void track.current?.applyConstraints({ advanced: [{ torch: on } as MediaTrackConstraintSet] })
      .then(() => setTorch(on)).catch(() => setTorch(null))
  }

  const fromPhoto = async (file: File | undefined) => {
    if (!file) return
    setNoCode(false)
    const text = await decodeImage(file).catch(() => null)
    if (text && go(text)) return
    if (text) setForeign(true)
    else setNoCode(true)
  }

  const status = noCode ? t('scan.noCodeInPhoto') : foreign ? t('scan.foreign') : problem ? t(`scan.${problem}`)
    : started ? null : t('scan.starting')

  return (
    <section data-edge-to-edge className="fixed inset-0 z-50 flex flex-col overflow-hidden bg-black text-white" aria-label={t('frame.areas.scan')}
      data-testid="scan-page">
      <video ref={video} muted playsInline aria-hidden className="absolute inset-0 size-full object-cover"
        data-testid="scan-video" />
      {/* A 24px-rounded frame, dimmed around: the frame's own shadow covers the rest of the screen. */}
      <div aria-hidden className="pointer-events-none absolute top-1/2 left-1/2 size-65 -translate-x-1/2 -translate-y-[60%]
        rounded-[24px] border-3 border-white shadow-[0_0_0_100vmax_rgb(0_0_0/0.55)]" data-testid="scan-frame" />
      <div className="relative flex items-center justify-between gap-2 px-4 pt-[calc(env(safe-area-inset-top)+0.75rem)]">
        {/* Board ⑬ v117: nothing at the top left (back by the gesture); a spacer keeps the tabs in the middle. */}
        <span aria-hidden className="size-11 shrink-0" />
        <ScanTabs current="scan" variant="pill" />
        {torch === null ? <span aria-hidden className="size-11 shrink-0" /> : (
          <button type="button" onClick={switchTorch} aria-pressed={torch} data-testid="scan-torch"
            aria-label={t(torch ? 'scan.torchOff' : 'scan.torchOn')}
            className="flex size-11 shrink-0 items-center justify-center rounded-full bg-white/15 text-white">
            {torch ? <FlashlightOff aria-hidden className="size-5" /> : <Flashlight aria-hidden className="size-5" />}
          </button>
        )}
      </div>
      <div className="relative mt-auto flex flex-col items-center gap-2 px-6 pb-[calc(env(safe-area-inset-bottom)+1.5rem)]
        text-center">
        <span className="text-lg font-bold">{t('scan.aim')}</span>
        <span className="flex flex-col text-[14px] leading-normal text-white/80" data-testid="scan-aims">
          <span>{t('scan.aimCounter')}</span>
          <span>{t('scan.aimPoster')}</span>
        </span>
        <p role="status" className={cn('min-h-5 text-[14px]', (noCode || foreign || problem) && 'font-semibold')}
          data-testid={problem ? `scan-${problem}` : 'scan-status'}>{status}</p>
        <div className="flex w-full flex-col gap-3">
          {problem && problem !== 'unavailable' && problem !== 'noCamera' && (
            <Button onClick={again} className="h-12 rounded-full text-[16px] font-bold" data-testid="scan-again">
              {t('scan.again')}
            </Button>
          )}
          {/* Board ⑬: "从相册选图" and "输入码" side by side. */}
          <div className="flex gap-2.5">
            <Button variant="outline" onClick={() => photo.current?.click()} data-testid="scan-from-photo"
              className="h-12 flex-1 rounded-full border-white/70 bg-transparent text-[15px] font-bold text-white hover:bg-white/10 hover:text-white">
              {t('scan.fromPhoto')}
            </Button>
            <Button variant="outline" onClick={() => setTyping(true)} data-testid="scan-type-code"
              className="h-12 flex-1 rounded-full border-white/70 bg-transparent text-[15px] font-bold text-white hover:bg-white/10 hover:text-white">
              {t('scan.typeCode')}
            </Button>
          </div>
          <input ref={photo} type="file" accept="image/*" hidden data-testid="scan-photo-input"
            onChange={(event) => {
              void fromPhoto(event.target.files?.[0])
              event.target.value = ''
            }} />
        </div>
      </div>
      <TypeCode open={typing} onOpenChange={setTyping} />
    </section>
  )
}

/**
 * "输入码" (board ⑬, T3): where the camera cannot read a code, the link printed under it is typed or pasted here. It
 * opens what a scan of it would (`scanTarget`: only this site's publication, prize and pass links); anything else gets
 * the scanner's own sentence and stays. The sheet of ⑲d and ㉓ (the main session's board check, 2026-12-08): a handle
 * and no ×; a swipe down, a tap outside or Escape closes it, a close button only for screen readers.
 */
export function TypeCode({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { t } = useTranslation(APP)
  const id = useId()
  const [text, setText] = useState('')
  const [foreign, setForeign] = useState(false)
  const swipeFrom = useRef<number | null>(null)
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (go(text)) return
    setForeign(true)
  }
  return (
    <Sheet open={open} onOpenChange={(next) => {
      onOpenChange(next)
      if (!next) setForeign(false)
    }}>
      <SheetContent side="bottom" showCloseButton={false} className={SHEET_CLASS} data-testid="scan-code-sheet"
        onPointerDown={(event) => {
          // Not from the field: a drag there selects its text.
          swipeFrom.current = (event.target as HTMLElement).closest('input') ? null : event.clientY
        }}
        onPointerUp={(event) => {
          const from = swipeFrom.current
          swipeFrom.current = null
          if (from !== null && event.clientY - from > SWIPE_CLOSE) onOpenChange(false)
        }}
        onPointerCancel={() => { swipeFrom.current = null }}>
        <SheetHandle />
        <SheetTitle className="text-[19px] font-extrabold">{t('scan.typeCode')}</SheetTitle>
        <SheetDescription className="text-muted-foreground mt-1 text-[14px]">{t('scan.typeHint')}</SheetDescription>
        <form noValidate onSubmit={submit} className="mt-4 flex flex-col gap-3">
          {/* ⑬: the field's name only for screen readers. */}
          <Label htmlFor={`${id}-code`} className="sr-only">{t('scan.typeLabel')}</Label>
          <Input id={`${id}-code`} value={text} inputMode="url" autoComplete="off" autoCapitalize="off" spellCheck={false}
            className="h-11" data-testid="scan-code-input" aria-invalid={foreign || undefined}
            aria-describedby={foreign ? `${id}-foreign` : undefined}
            onChange={(event) => {
              setText(event.target.value)
              setForeign(false)
            }} />
          {foreign && (
            <p id={`${id}-foreign`} role="alert" className="text-destructive text-sm" data-testid="scan-code-foreign">
              {t('scan.typedForeign')}
            </p>
          )}
          <Button type="submit" disabled={!text.trim()} className="h-12 rounded-full text-base font-bold"
            data-testid="scan-code-open">{t('scan.typeOpen')}</Button>
        </form>
        <Button variant="ghost" className="sr-only" data-testid="scan-code-close" onClick={() => onOpenChange(false)}>
          {t('scan.typeClose')}
        </Button>
      </SheetContent>
    </Sheet>
  )
}
