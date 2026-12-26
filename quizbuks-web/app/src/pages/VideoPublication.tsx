import { i18n, useAuth } from '@jabiz/client'
import { PageState, Button } from '@jabiz/ui'
import { useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useExposureSettings } from '../exposure/ExposureWatch'
import { APP } from '../messages'
import { readFeed, videoCardOf, type PublicationView } from '../qb/play'
import { canGoBack, Link, navigate } from '../qb/router'
import { videoFailed } from '../qb/videoFailures'
import { ShortsViewer } from '../shorts/ShortsViewer'
import { useWatchedVideos } from '../videoview/reporter'

/** How many of the home's posts are read for the pages after the video. */
const AFTER = 20

/**
 * Q127: a video publication opened by its address (`/p/<id>`: a row of History, a row of a Sponsor's publications, a
 * shared link opened signed in). It has no page of its own: the video mode opens on it, as from the home (taker canvas
 * v304: "点开进 ⑤v 播放，再看不计"), and goes on to the home's videos after it. Leaving the mode goes back to where
 * the taker came from. One that cannot be watched now (ended, paused, out of the audience) says so.
 */
export function VideoPublication({ publication, at, country, languages, mainlandChina }: {
  publication: PublicationView
  at: string
  country: string | null
  languages: readonly string[]
  mainlandChina: boolean
}) {
  const { t } = useTranslation(APP)
  const { emailVerified } = useAuth()
  useExposureSettings(emailVerified)
  const first = useMemo(() => videoCardOf(publication), [publication])
  const playable = publication.canView !== false && !!first.video && !videoFailed(first.video)
  // The home's videos after it, as the home lists them now; none when they cannot be read.
  const more = useQuery({ queryKey: ['qb', 'feed', 'after-video', publication.publicationId, at, country, i18n.language,
    mainlandChina], queryFn: () => readFeed({ at, country, languages, mainlandChina, offset: 0, limit: AFTER }),
  enabled: playable, retry: false, staleTime: Infinity })
  // The list is the one the mode opened with: a video watched here stays where it is (as on the home).
  const watched = useWatchedVideos()
  const [watchedAtOpen] = useState(watched)
  const cards = useMemo(() => [first, ...(more.data?.items ?? []).filter((card) => !!card.video
    && !videoFailed(card.video) && card.publicationId !== first.publicationId && !watchedAtOpen.has(card.publicationId))],
  [first, more.data, watchedAtOpen])
  const close = () => {
    if (canGoBack()) window.history.back()
    else navigate('/', { replace: true })
  }
  if (!playable) {
    return <PageState kind="notFound" titleAs="h1" title={t('detail.videoUnavailable')}
      action={<Button asChild variant="outline"><Link to="/">{t('detail.backHome')}</Link></Button>}
      data-testid="detail-video-unavailable" />
  }
  return (
    <div data-testid="detail-video">
      <h1 className="sr-only">{publication.name}</h1>
      <ShortsViewer cards={cards} startId={first.publicationId} onClose={close} exposure={emailVerified}
        title={t('shorts.videoTitle')} onDetails={(card) => navigate(`/p/${card.publicationId}`)}
        onBlocked={close} />
    </div>
  )
}
