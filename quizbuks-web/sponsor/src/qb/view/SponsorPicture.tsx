import { cn } from '@jabiz/ui'
import { sponsorBackground } from '../avatarColour'
import { BrandMark } from '../Illustrations'
import { LazyImage } from './LazyImage'

/**
 * A sponsor's round picture in a list (Q113d-1; Q113 §9.1 "条目": 40 px beside a row, 32 px in a notification): their
 * avatar, else the first letter of their name on their own solid colour (T5: one colour per Sponsor on every page,
 * `sponsorBackground`). Decoration: the name is always written beside it.
 *
 * Q126 (㉕+ ㉕+f): the platform's own (its maps and quizzes, and the official Sponsor's) is the platform's mark, the
 * one picture the quiz's page heads it with; every page that shows who published a quiz asks here, so they agree.
 */
export function SponsorPicture({ avatar, name, size = 40, className, official = false }: {
  avatar: string | null | undefined
  /** The sponsor's name (else the quiz's), whose first letter stands in for a missing avatar. */
  name: string
  size?: 32 | 40
  className?: string
  /** The platform's own or the official Sponsor's: the platform's mark, whatever the avatar. */
  official?: boolean }) {
  const box = size === 32 ? 'size-8 text-xs' : 'size-10 text-sm'
  if (official) return <BrandMark className={cn(box, 'shrink-0', className)} />
  return avatar
    ? <LazyImage fileId={avatar} variant="w128" alt="" className={cn(box, 'shrink-0 rounded-full', className)} />
    : (
      <span aria-hidden data-testid="sponsor-initial"
        className={cn(box, sponsorBackground(name), 'text-qb-avatar-foreground flex shrink-0 items-center justify-center rounded-full font-bold', className)}>
        {initialOf(name)}
      </span>
    )
}

/** The first letter of a name, as the picture shows it (none for a blank name). */
export function initialOf(name: string): string {
  return Array.from(name.trim())[0]?.toUpperCase() ?? ''
}
