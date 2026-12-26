/** The sections of a video draft (board V2), in the page's order. */
export const VIDEO_SECTIONS = ['kind', 'video', 'titles', 'audience', 'time', 'views', 'check'] as const
export type VideoSection = (typeof VIDEO_SECTIONS)[number]

/** The section a refused field belongs to (the save's problems name fields); the rest is the check's. */
export function videoSectionOf(field: string | null | undefined): VideoSection {
  const head = (field ?? '').split(/[.[]/)[0]
  if (head === 'assetId' || head === 'video') return 'video'
  if (['titles', 'leads', 'name', 'lead', 'translations', 'languages'].includes(head)) return 'titles'
  if (['audience', 'regions', 'criteria', 'placement'].includes(head)) return 'audience'
  if (head === 'endAt') return 'time'
  if (head === 'viewsPlanned') return 'views'
  return 'check'
}
