import { useAuth } from '@jabiz/client'
import { Button, cn, Label, Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, Switch } from '@jabiz/ui'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { APP } from '../messages'
import type { FeedCard } from '../qb/play'
import { chosenCaptions, setCaptions, setRate, SPEEDS, useStageTime } from '../video/stage'
import { speedLabel } from './Controls'
import { otherSite } from './site'

/** A row of the menu that does something (a full-width key, its text at the start). */
const ROW = 'h-12 w-full justify-start rounded-none px-4 text-[15px] font-normal'

/**
 * Q120d (board ⑤): the video mode's "···" menu, a panel from the bottom on the theme's dark colours: the speed (the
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
  const act = (then: () => void) => () => {
    onOpenChange(false)
    then()
  }
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="dark bg-background text-foreground mx-auto w-full max-w-[600px] gap-0 rounded-t-2xl pb-[max(env(safe-area-inset-bottom),1rem)]"
        data-testid="shorts-menu">
        <SheetHeader className="pb-2">
          <SheetTitle className="truncate pr-8">{card.name}</SheetTitle>
          <SheetDescription className="sr-only">{t('shorts.more')}</SheetDescription>
        </SheetHeader>
        {speedOff ? (
          <p className="bg-muted text-muted-foreground mx-4 mb-2 flex h-[42px] items-center justify-center rounded-xl px-3 text-center text-sm"
            data-testid="shorts-menu-speed-refused">{t('shorts.menu.speedRefused')}</p>
        ) : (
        <div className="flex flex-col gap-2 px-4 py-2">
          <span id={`${id}-speeds`} className="text-muted-foreground text-[13px]">{t('shorts.menu.speeds')}</span>
          <div role="radiogroup" aria-labelledby={`${id}-speeds`} className="bg-muted flex rounded-full p-1">
            {SPEEDS.map((speed) => {
              const checked = Math.abs(rate - speed) < 1e-6
              return (
                <button key={speed} type="button" role="radio" aria-checked={checked}
                  className={cn('h-8 flex-1 rounded-full text-[13px] font-bold',
                    checked ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground')}
                  onClick={() => setRate(speed)} data-testid={`shorts-menu-speed-${speed}`}>
                  {speedLabel(speed)}
                </button>
              )
            })}
          </div>
        </div>
        )}
        <div className="flex min-h-12 items-center gap-3 px-4">
          <Label htmlFor={`${id}-captions`} className="flex-1 flex-col items-start gap-0.5 text-[15px] font-normal">
            {t('shorts.menu.captions')}
            {captionsOff && <span className="text-muted-foreground text-[13px]" data-testid="shorts-menu-no-captions">{t('shorts.menu.noCaptions')}</span>}
          </Label>
          <Switch id={`${id}-captions`} checked={captionsOn} disabled={captionsOff}
            onCheckedChange={(on) => { setCaptions(on, i18n.language); switched((n) => n + 1) }} data-testid="shorts-menu-captions" />
        </div>
        <div className="flex min-h-12 items-center gap-3 px-4">
          <Label htmlFor={`${id}-auto-next`} className="flex-1 flex-col items-start gap-0.5 text-[15px] font-normal">
            {t('shorts.menu.autoNext')}
            {otherSite(card.video) && (
              <span className="text-muted-foreground text-[13px]" data-testid="shorts-menu-other-site-next">{t('shorts.menu.otherSiteNext')}</span>
            )}
          </Label>
          <Switch id={`${id}-auto-next`} checked={autoNext} onCheckedChange={onAutoNext} data-testid="shorts-menu-auto-next" />
        </div>
        <div className="border-border mt-2 flex flex-col border-t pt-2">
          <Button type="button" variant="ghost" className={ROW} onClick={act(onPublication)} data-testid="shorts-menu-publication">
            {t('shorts.menu.publication')}
          </Button>
          {emailVerified && (
            <>
              <Button type="button" variant="ghost" className={ROW} onClick={act(() => onBlock('PUBLICATION'))}
                data-testid="shorts-menu-not-interested">
                {t('shorts.menu.notInterested')}
              </Button>
              {sponsor && (
                <Button type="button" variant="ghost" className={ROW} onClick={act(() => onBlock('SPONSOR'))}
                  data-testid="shorts-menu-block-sponsor">
                  <span className="truncate">{t('shorts.menu.block', { name: sponsor })}</span>
                </Button>
              )}
              <Button type="button" variant="ghost" className={cn(ROW, 'text-destructive hover:text-destructive')}
                onClick={act(onReport)} data-testid="shorts-menu-report">
                {t('shorts.menu.report')}
              </Button>
            </>
          )}
        </div>
      </SheetContent>
    </Sheet>
  )
}
