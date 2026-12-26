import { useExposureSettings, useWatchedRun } from '../exposure/ExposureWatch'
import { DEFAULT_SECONDS } from '../exposure/rules'
import { queueView, viewReported } from './reporter'
import { neededSec, type Surface } from './rules'

/**
 * Q127 §1 rule 3: times the watching of a video publication on a counting surface while `active` (the same runs as
 * the exposures': `useWatchedRun`), and reports the view once a run without a break reaches `qb.exposure.seconds`, or
 * the whole of a shorter video. Mounted only for a signed-in taker with a verified address: nobody else's watching is
 * recorded. Renders nothing.
 */
export function VideoViewWatch({ publicationId, surface, video, durationSec, active }: {
  publicationId: string
  surface: Surface
  video: string | null | undefined
  durationSec: number | null | undefined
  active: boolean
}) {
  const settings = useExposureSettings(active)
  const needed = neededSec(settings?.seconds ?? DEFAULT_SECONDS, durationSec)
  useWatchedRun({ publicationId, video, needed, active: active && !viewReported(publicationId),
    onReached: (seconds, timer) => { queueView({ publicationId, surface, seconds, timer }) } })
  return null
}
