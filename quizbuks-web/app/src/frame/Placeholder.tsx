import { cn, Skeleton } from '@jabiz/ui'
import { useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { APP } from '../messages'
import { LOADING_DELAY_MS, LOADING_SLOW_MS } from './loadingTimes'
import './messages'

/*
 * Loading as the board ⑦d says (Q120a; the requester, 2026-12-01: grey placeholders, no spinner in the middle): the
 * frame is there at once; where the content will be, grey shapes of the content's own (a picture is a circle, a title
 * a bar, a video a 16:9 frame), replaced by the content in the same place. Nothing for the first 0.3 s, so content that
 * comes quickly shows with no flash; past 10 s, a line under the shapes. The shapes are the platform's `Skeleton`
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

/** The shapes a placeholder is drawn with. */
export const Bone = { Circle, Bar, Media }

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
    <div role="status" aria-busy="true" aria-label={t('frame.loading.label')} data-testid={testId} data-phase={phase}
      className={cn('flex flex-col', className)}>
      {phase !== 'wait' && children}
      {phase === 'slow' && (
        <p className="text-muted-foreground px-(--x-side) py-3 text-center text-sm" data-testid="loading-slow">
          {t('frame.loading.slow')}
        </p>
      )}
    </div>
  )
}

/**
 * A post of the home as ①c draws it: the picture, three lines, the video's frame and a last line. In the post's own
 * box (`FeedCard`: 16 px in, 8 px between the picture and the text), so that the post comes where its shapes were
 * (需求方 2026-12-19; it stood 16 px further left, half its picture off the column).
 */
export function PostPlaceholder({ count = 2 }: { count?: number }) {
  return Array.from({ length: count }, (_, i) => (
    <div key={i} className="border-border flex gap-2 border-b px-4 py-3" data-testid="post-placeholder">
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
