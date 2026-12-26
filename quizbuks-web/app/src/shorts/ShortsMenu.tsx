import { useAuth } from '@jabiz/client'
import { Button, cn, Label, Sheet, SheetContent, SheetDescription, SheetTitle, Switch } from '@jabiz/ui'
import { Ban, Captions as CaptionsIcon, CirclePlay, EyeOff, Flag } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { APP } from '../messages'
import type { FeedCard } from '../qb/play'
import { askCaptions, chosenCaptions, setCaptions, setRate, SPEEDS, useStageTime } from '../video/stage'
import { speedLabel } from './Controls'
import { otherSite } from './site'

// Board ⑤'s corners are written out: the brand's theme squares its radius steps (Q34; Q113 §9.1 writes them per page).
/** A row of the menu that does something (board ⑤: 54 px, its icon and text at the start). */
const ROW = 'h-[54px] w-full justify-start gap-4 rounded-none px-5 has-[>svg]:px-5 text-base font-normal [&_svg]:size-[22px]'
/** A row with a switch at the end. */
const LINE = 'flex min-h-[54px] items-center gap-4 px-5 py-1.5'
/** Board ⑤'s switch: 48 by 28, its knob 22 (the platform's is smaller). */
const SWITCH = 'h-7 w-12 border-0 px-[3px] [&>span]:size-[22px]'
/** How far down a swipe on the card closes it. */
const SWIPE_CLOSE = 60

/**
 * Q120d (board ⑤): the video mode's "···" menu, a card from the bottom on the theme's dark colours (no title, no ×),
 * each row with its icon: the speed (the
 * same as the controls row's "1x"), the captions, playing the next one when a video ends, the publication's page
 * (②), not wanting this quiz (blocks the publication, and moves on), blocking its Sponsor, and reporting it. Blocking
 * and reporting are writes, which need a verified address (D-Q40-4): not shown without one. What a player cannot do
 * (a speed its owner's account does not allow, no captions) is said, and its row is off: the speeds give way to a
 * line saying so (boards ⑤e, ⑤f); another site's video does not end into the next one, which the auto-next row says
 * (⑤f).
 */
export function ShortsMenu({ card, player, open, onOpenChange, autoNext, onAutoNext, onPublication, onBlock, onReport }: {
  card: FeedCard
  /** The stage's player of the card (its speed and captions), or null when another site's plays it. */
  player: string | null
  open: boolean
  onOpenChange: (open: boolean) => void
  autoNext: boolean
  onAutoNext: (on: boolean) => void
  onPublication: () => void
  onBlock: (kind: 'PUBLICATION' | 'SPONSOR') => void
  onReport: () => void
}) {
  const { t, i18n } = useTranslation(APP)
  const { emailVerified } = useAuth()
  const id = useId()
  const time = useStageTime()
  const mine = !!player && time.player === player
  const rate = mine ? time.rate : 1
  const speedOff = !mine || time.rateRefused
  const captionsOff = !mine || time.captionsRefused
  // The choice is the stage's (it applies to every short after); re-read when switched here.
  const [, switched] = useState(0)
  const captionsOn = !captionsOff && chosenCaptions()
  const sponsor = card.sponsorCompany ?? card.sponsorName
  const videoOnly = card.kind === 'VIDEO'
  const act = (then: () => void) => () => {
    onOpenChange(false)
    then()
  }
  // Board ⑤e: whether the player has captions at all is asked as the menu opens.
  useEffect(() => {
    if (open && mine) askCaptions()
  }, [open, mine])
  // Board ⑤: no title and no ×: a swipe down on the card, a tap outside or Escape closes it.
  const swipeFrom = useRef<number | null>(null)
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" showCloseButton={false}
        className="dark bg-popover text-popover-foreground inset-x-2 bottom-[max(env(safe-area-inset-bottom),0.5rem)] mx-auto max-w-[584px] gap-0 rounded-[24px] border-0 border-t-0 pt-[18px] pb-2.5"
        onPointerDown={(event) => { swipeFrom.current = event.clientY }}
        onPointerUp={(event) => {
          const from = swipeFrom.current
          swipeFrom.current = null
          if (from !== null && event.clientY - from > SWIPE_CLOSE) onOpenChange(false)
        }}
        onPointerCancel={() => { swipeFrom.current = null }}
        data-testid="shorts-menu">
        <SheetTitle className="sr-only">{t('shorts.more')}</SheetTitle>
        <SheetDescription className="sr-only">{card.name}</SheetDescription>
        {speedOff ? (
          <p className="bg-muted text-muted-foreground mx-[18px] mb-2 flex h-[42px] items-center justify-center rounded-[12px] px-3 text-center text-sm"
            data-testid="shorts-menu-speed-refused">{t('shorts.menu.speedRefused')}</p>
        ) : (
          <div role="radiogroup" aria-label={t('shorts.menu.speeds')}
            className="bg-muted mx-[18px] mb-2 grid grid-cols-5 rounded-[12px] p-[3px]">
            {SPEEDS.map((speed) => {
              const checked = Math.abs(rate - speed) < 1e-6
              return (
                <button key={speed} type="button" role="radio" aria-checked={checked}
                  className={cn('h-9 rounded-[9px] text-[15px]', checked ? 'bg-foreground/25 font-bold' : 'text-foreground')}
                  onClick={() => setRate(speed)} data-testid={`shorts-menu-speed-${speed}`}>
                  {speedLabel(speed)}
                </button>
              )
            })}
          </div>
        )}
        <div className={cn(LINE, captionsOff && 'text-muted-foreground')}>
          <CaptionsIcon aria-hidden className="size-[22px] shrink-0" />
          <Label htmlFor={`${id}-captions`} className="flex-1 flex-col items-start gap-0.5 text-base font-normal">
            {t('shorts.menu.captions')}
            {captionsOff && <span className="text-muted-foreground text-[13px]" data-testid="shorts-menu-no-captions">{t('shorts.menu.noCaptions')}</span>}
          </Label>
          <Switch id={`${id}-captions`} className={SWITCH} checked={captionsOn} disabled={captionsOff}
            onCheckedChange={(on) => { setCaptions(on, i18n.language); switched((n) => n + 1) }} data-testid="shorts-menu-captions" />
        </div>
        <div className={LINE}>
          <CirclePlay aria-hidden className="size-[22px] shrink-0" />
          <Label htmlFor={`${id}-auto-next`} className="flex-1 flex-col items-start gap-0.5 text-base font-normal">
            {t('shorts.menu.autoNext')}
            {otherSite(card.video) && (
              <span className="text-muted-foreground text-[13px]" data-testid="shorts-menu-other-site-next">{t('shorts.menu.otherSiteNext')}</span>
            )}
          </Label>
          <Switch id={`${id}-auto-next`} className={SWITCH} checked={autoNext} onCheckedChange={onAutoNext} data-testid="shorts-menu-auto-next" />
        </div>
        {/* Q127 (⑤v): a video alone has no page to go to. */}
        {!videoOnly && (
          <Button type="button" variant="ghost" className={ROW} onClick={act(onPublication)} data-testid="shorts-menu-publication">
            <PublicationIcon />
            {t('shorts.menu.publication')}
          </Button>
        )}
        {emailVerified && (
          <>
            <Button type="button" variant="ghost" className={ROW} onClick={act(() => onBlock('PUBLICATION'))}
              data-testid="shorts-menu-not-interested">
              <EyeOff aria-hidden className="size-[22px]" />
              {t(videoOnly ? 'shorts.menu.notInterestedVideo' : 'shorts.menu.notInterested')}
            </Button>
            {sponsor && (
              <Button type="button" variant="ghost" className={ROW} onClick={act(() => onBlock('SPONSOR'))}
                data-testid="shorts-menu-block-sponsor">
                <Ban aria-hidden className="size-[22px]" />
                <span className="truncate">{t('shorts.menu.block', { name: sponsor })}</span>
              </Button>
            )}
            <Button type="button" variant="ghost" className={cn(ROW, 'text-destructive hover:text-destructive')}
              onClick={act(onReport)} data-testid="shorts-menu-report">
              <Flag aria-hidden className="size-[22px]" />
              {t('shorts.menu.report')}
            </Button>
          </>
        )}
      </SheetContent>
    </Sheet>
  )
}

/** Board ⑤'s mark for 「去看这条发布」: a page split in two, lines of text on the right (no icon of the set draws it). */
function PublicationIcon() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round"
      strokeLinejoin="round" className="size-[22px] shrink-0" data-testid="shorts-menu-publication-icon">
      <path d="M4 4h16v16H4zM12 4v16M15 8h2M15 12h2" />
    </svg>
  )
}
