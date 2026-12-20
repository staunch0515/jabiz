import { cn, Skeleton } from '@jabiz/ui'
import { useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { APP } from '../messages'
import { LOADING_DELAY_MS, LOADING_SLOW_MS } from './loadingTimes'
import './messages'

/*
 * Loading as the board ⑦d says (Q120a; the requester, 2026-12-01: grey placeholders, no spinner in the middle): the
 * frame is there at once; where the content will be, grey shapes of the content's own (a picture is a circle, a title
 * a bar, a video a 16:9 frame), replaced by the content in the same place. Unseen for the first 0.3 s (their room taken), so content
 * that comes quickly shows with no flash; past 10 s, a line under the shapes. The shapes are the platform's `Skeleton`
 * (its colour a theme token), still for those who ask for less motion.
 */

const BONE = 'motion-reduce:animate-none'

/** A round picture (a Sponsor's, a taker's): 40 px unless the row's own size is given as a class. */
function Circle({ className }: { className?: string }) {
  return <Skeleton data-bone="circle" className={cn(BONE, 'size-(--x-bone-avatar) shrink-0 rounded-full', className)} />
}

/** A line of text: `width` in per cent of the row; `title` for the taller bar of a title. */
function Bar({ width = 100, title = false, className, 'data-testid': testId }: { width?: number; title?: boolean
  className?: string; 'data-testid'?: string }) {
  return (
    <Skeleton data-bone="bar" style={{ width: `${width}%` }} data-testid={testId}
      className={cn(BONE, 'rounded-(--x-bone-bar-radius)', title ? 'h-(--x-bone-title)' : 'h-(--x-bone-bar)', className)} />
  )
}

/** A picture or a video: a 16:9 frame (⑦d 8, "先占好同样大小的灰框"). */
function Media({ className }: { className?: string }) {
  return <Skeleton data-bone="media" className={cn(BONE, 'aspect-video w-full rounded-(--x-bone-media-radius)', className)} />
}

/**
 * A line of text as tall as the text it stands for (2026-12-20: a placeholder is the content's height, so nothing under
 * it moves): the bar in a box of one line of `className`'s font size and line height (`text-[15px]`, `text-sm` …).
 */
function Line({ width = 100, className }: { width?: number; className?: string }) {
  return (
    <span className={cn('flex h-[1lh] items-center', className)} data-bone="line">
      <Skeleton style={{ width: `${width}%` }} className={cn(BONE, 'h-[0.75em] rounded-(--x-bone-bar-radius)')} />
    </span>
  )
}

/** The shapes a placeholder is drawn with. */
export const Bone = { Circle, Bar, Media, Line }

/**
 * What a page shows while its content is on the way: nothing for 0.3 s, then the shapes given, then after 10 s
 * "网络有点慢，还在加载" under them. One status for assistive technology, named "Loading".
 */
export function Loading({ children, className, 'data-testid': testId = 'loading' }: {
  children: ReactNode
  className?: string
  'data-testid'?: string
}) {
  const { t } = useTranslation(APP)
  const [phase, setPhase] = useState<'wait' | 'shown' | 'slow'>('wait')
  useEffect(() => {
    const shown = window.setTimeout(() => setPhase((p) => (p === 'wait' ? 'shown' : p)), LOADING_DELAY_MS)
    const slow = window.setTimeout(() => setPhase('slow'), LOADING_SLOW_MS)
    return () => {
      window.clearTimeout(shown)
      window.clearTimeout(slow)
    }
  }, [])
  return (
    // The shapes take their place from the start, unseen for the first 0.3 s (2026-12-20: what comes under a placeholder
    // never moves when it shows); the slow line hangs under them without taking room.
    <div role="status" aria-busy="true" aria-label={t('frame.loading.label')} data-testid={testId} data-phase={phase}
      className={cn('relative flex flex-col', phase === 'wait' && 'invisible', className)}>
      {children}
      {phase === 'slow' && (
        <p className="text-muted-foreground absolute inset-x-0 top-full px-(--x-side) py-3 text-center text-sm" data-testid="loading-slow">
          {t('frame.loading.slow')}
        </p>
      )}
    </div>
  )
}

/** A post of the home as ①c draws it: the picture, three lines, the video's frame and a last line. */
export function PostPlaceholder({ count = 2 }: { count?: number }) {
  return Array.from({ length: count }, (_, i) => (
    <div key={i} className="border-border -mx-4 flex gap-2.5 border-b px-3.5 py-3" data-testid="post-placeholder">
      <Circle />
      <div className="flex flex-1 flex-col gap-2 pt-1">
        <Bar width={45} />
        <Bar width={80} title />
        <Bar width={65} />
        <Media />
        <Bar width={50} />
      </div>
    </div>
  ))
}

/** A row of a list (answered, notifications): the picture and two lines. */
export function RowPlaceholder({ count = 3 }: { count?: number }) {
  return Array.from({ length: count }, (_, i) => (
    <div key={i} className="border-border -mx-4 flex items-center gap-2.5 border-b px-3.5 py-3" data-testid="row-placeholder">
      <Circle />
      <div className="flex flex-1 flex-col gap-2">
        <Bar width={70} title />
        <Bar width={45} />
      </div>
    </div>
  ))
}

/** A row of the answered list (⑥, Q121d): the cover's 136 × 77 frame and three lines beside it. */
export function AnsweredPlaceholder({ count = 3 }: { count?: number }) {
  return Array.from({ length: count }, (_, i) => (
    <div key={i} className="border-border -mx-4 flex gap-3 border-b px-3.5 py-3.5" data-testid="answered-placeholder">
      <Skeleton data-bone="media" className={cn(BONE, 'h-(--x-answered-cover-height) w-(--x-answered-cover-width) shrink-0 rounded-(--x-answered-cover-radius)')} />
      <div className="flex flex-1 flex-col gap-2 pt-1">
        <Bar width={85} title />
        <Bar width={55} />
        <Bar width={40} />
      </div>
    </div>
  ))
}

/**
 * The whole app while who is signed in is read (before the frame can be drawn): a quiet page, not a spinner (⑦d;
 * 2026-12-20: a spinner in the middle, then the frame, was another page). It says so to screen readers.
 */
export function AppLoading() {
  return <Loading data-testid="app-loading" className="min-h-dvh">{null}</Loading>
}
