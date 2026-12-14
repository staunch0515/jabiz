import { Button, cn, Dialog, DialogContent, DialogTitle } from '@jabiz/ui'
import { Compass, Lock, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { APP } from '../messages'
import { PAGE_SANDBOX } from '../qb/video'
import { OUTLINE_PILL } from '../share/site/style'
import { FRAME_TIMEOUT_MS, inAppTarget, refusal, rememberBrowserHost, type FrameRefusal } from './inAppLinks'
import { Bone, Loading } from '../frame/Placeholder'
import { xspecVariables } from '../frame/xspec'
import '../frame/messages'

/** The mark of the history entry that stands for the open view: back (the button, the gesture, ×) takes it down. */
const MARK = 'qbInAppLink'

function isMark(state: unknown): boolean {
  return (state as Record<string, unknown> | null)?.[MARK] === true
}

type Phase = 'loading' | 'loaded' | 'refused'

interface Shown {
  url: URL
  /** The link tapped: focus goes back to it, without scrolling, when the view closes. */
  from: HTMLElement | null
}

/**
 * Board ④ (the requester, 2026-12-11, in place of QP2-packages item 17): every link of the taker app to another site
 * opens inside the app, over the page the taker was on, with a bar at the bottom: 「× 返回」 back to where they were,
 * the site's host, and 「在浏览器中打开」. Nothing leaves the app unless the taker asks.
 *
 * Mounted once in the app; it takes the taps on anchors to other sites wherever they are (materials, products, the
 * Sponsor's site, prizes, licences, Markdown), so the pages keep plain anchors, as the Sponsor console sharing `qb/`
 * does. The page underneath stays mounted, so closing returns to the same scroll position. Opening enters a history
 * entry: the browser's back and the swipe-back gesture close the view without leaving the app.
 *
 * The page is framed as other sites' video pages are (F-S15: `PAGE_SANDBOX`, no referrer; `frame-src https:`), the
 * same for every site. A site that refuses frames cannot be told apart from one that loaded (its frame is closed to
 * the app), so the view says plainly that it does not open here, with a button to the browser, when: the address is
 * not https, the site is known to refuse (`refusal`), the taker already sent the site to the browser in this tab, or
 * the frame has not loaded within 8 s. The bar's browser button is always there besides.
 */
export function InAppBrowser() {
  const { t } = useTranslation(APP)
  const [shown, setShown] = useState<Shown | null>(null)
  const [phase, setPhase] = useState<Phase>('loading')
  const [why, setWhy] = useState<FrameRefusal | 'timeout' | null>(null)
  const pushed = useRef(false)

  const open = useCallback((url: URL, from: HTMLElement | null) => {
    const refused = refusal(url)
    setShown({ url, from })
    setPhase(refused ? 'refused' : 'loading')
    setWhy(refused)
    if (!isMark(window.history.state)) {
      // The entry keeps the page's own state (its depth, the answering page's guard), so that the app's router and
      // the guard read the same page when it is taken down.
      const state = (window.history.state ?? {}) as Record<string, unknown>
      window.history.pushState({ ...state, [MARK]: true }, '', window.location.href)
    }
    pushed.current = true
  }, [])

  const close = useCallback(() => {
    if (pushed.current && isMark(window.history.state)) window.history.back()
    else {
      pushed.current = false
      setShown(null)
    }
  }, [])

  // Taps on links to other sites, after the page's own handlers (a handler that keeps its link prevents the default).
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented) return
      const target = event.target as Element | null
      const anchor = target?.closest?.('a[href]') as HTMLAnchorElement | null
      if (!anchor) return
      const url = inAppTarget(anchor, event)
      if (!url) return
      event.preventDefault()
      open(url, anchor)
    }
    document.addEventListener('click', onClick)
    return () => document.removeEventListener('click', onClick)
  }, [open])

  // Back (the browser's, the gesture, or ×'s history.back) takes the entry down: the view closes.
  useEffect(() => {
    const onPop = () => {
      if (!pushed.current || isMark(window.history.state)) return
      pushed.current = false
      setShown(null)
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  // A frame that has not loaded in 8 s is taken for refused; a later load still shows the page.
  useEffect(() => {
    if (!shown || phase !== 'loading') return
    const timer = window.setTimeout(() => {
      setPhase('refused')
      setWhy('timeout')
    }, FRAME_TIMEOUT_MS)
    return () => window.clearTimeout(timer)
  }, [shown, phase])

  const toBrowser = useCallback(() => {
    if (!shown) return
    rememberBrowserHost(shown.url)
    window.open(shown.url.href, '_blank', 'noopener,noreferrer')
  }, [shown])

  const host = shown?.url.hostname ?? ''
  const framed = shown && (why === null || why === 'timeout')
  return (
    <Dialog open={shown !== null} onOpenChange={(next) => { if (!next) close() }}>
      <DialogContent showCloseButton={false} aria-describedby={undefined} style={xspecVariables()}
        data-testid="in-app-browser" data-phase={phase}
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          shown?.from?.focus({ preventScroll: true })
        }}
        className={cn('top-0 left-0 grid h-[100dvh] max-h-none w-full max-w-none translate-x-0 translate-y-0 grid-rows-[1fr_auto]',
          'gap-0 overflow-hidden rounded-none border-0 p-0 shadow-none sm:max-w-none',
          'data-[state=closed]:zoom-out-100 data-[state=open]:zoom-in-100')}>
        <DialogTitle className="sr-only">{t('frame.inApp.page', { host })}</DialogTitle>
        {/* Board ④: the page area is opaque, so a page without a background of its own, or one still loading, never
            lets the page underneath show through (prototype review of #1099). */}
        <div className="bg-background relative min-h-0 overscroll-contain" data-testid="in-app-page">
          {framed && (
            // The frame's canvas is white in both appearances: it is the other site's page, not our interface, and a
            // browser gives a page without a background of its own white, which the site was made for (black text on
            // the dark token would not read). Like D44's third-party marks in their own colours; the placeholders,
            // the bar and ④b's notice are ours and follow the appearance (prototype review of #1099).
            <iframe key={shown.url.href} src={shown.url.href} title={t('frame.inApp.page', { host })}
              sandbox={PAGE_SANDBOX} referrerPolicy="no-referrer" data-testid="in-app-frame"
              onLoad={() => {
                setPhase('loaded')
                setWhy(null)
              }}
              className={cn('absolute inset-0 size-full border-0 bg-white', phase !== 'loaded' && 'invisible')} />
          )}
          {phase === 'loading' && (
            <Loading className="bg-background absolute inset-0 gap-3.5 p-5" data-testid="in-app-loading">
              <Bone.Media className="h-[300px] aspect-auto" />
              <Bone.Bar title width={70} />
              <Bone.Bar width={30} />
              <Bone.Bar width={80} />
              <Bone.Bar width={65} />
            </Loading>
          )}
          {phase === 'refused' && (
            // Board ④b (v257): white, in the middle, 28 px from the sides; a round mark, the title, the reason with
            // the host, and the dark pill across to the browser.
            <div className="bg-card absolute inset-0 flex flex-col items-center justify-center overflow-y-auto px-7 text-center"
              data-testid="in-app-refused" data-reason={why ?? undefined}>
              <span aria-hidden className="bg-muted text-muted-foreground mb-5 flex size-16 items-center justify-center rounded-full">
                <BlockedPage />
              </span>
              <h2 className="text-[19px] leading-[1.4] font-bold" data-testid="in-app-refused-title">{t('frame.inApp.refusedTitle')}</h2>
              <p className="text-muted-foreground mt-2 text-[15px] leading-[1.6]" data-testid="in-app-refused-reason">
                {t(why === 'insecure' ? 'frame.inApp.insecureText' : 'frame.inApp.refusedText', { host })}
              </p>
              <Button onClick={toBrowser} data-testid="in-app-refused-open"
                className="bg-foreground text-background hover:bg-foreground/90 mt-7 h-12 w-full gap-2 rounded-full text-base font-semibold">
                <Compass aria-hidden className="size-[18px]" />
                {t('frame.inApp.browser')}
              </Button>
            </div>
          )}
        </div>
        {/* Board ④'s bar (v256): 76 px over the safe area, 「× 返回」 left, the host in the middle, the browser right. */}
        <div className="bg-card flex min-h-[76px] min-w-0 items-center gap-2.5 border-t px-3 pt-2.5 pb-[calc(14px+env(safe-area-inset-bottom))]">
          <Button onClick={close} data-testid="in-app-back"
            className="bg-foreground text-background hover:bg-foreground/90 h-11 shrink-0 gap-1.5 rounded-full pr-4 pl-3 text-[15px] font-semibold">
            <X aria-hidden className="size-[18px]" strokeWidth={2.4} />
            {t('frame.inApp.back')}
          </Button>
          <span className="text-muted-foreground flex min-w-0 flex-1 items-center justify-center gap-1 text-[13px]">
            {shown?.url.protocol === 'https:' && <Lock aria-hidden className="size-3 shrink-0" strokeWidth={2.4} />}
            <span className="min-w-0 truncate" data-testid="in-app-host">{host}</span>
          </span>
          <Button variant="outline" size="icon" onClick={toBrowser} aria-label={t('frame.inApp.browser')}
            data-testid="in-app-open-browser" className={cn(OUTLINE_PILL, 'size-11 shrink-0 px-0')}>
            <Compass aria-hidden className="size-[18px]" />
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

/** Board ④b's mark: a page whose window is crossed out. */
function BlockedPage() {
  return (
    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"
      strokeLinejoin="round">
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M3 9h18" />
      <path d="M9.5 13.5l5 5M14.5 13.5l-5 5" />
    </svg>
  )
}
