import { cn } from '@jabiz/ui'
import { SponsorPicture } from './SponsorPicture'

/**
 * A list's small thumbnail without a cover (board ⑦c rule 7, as amended 2026-12-19): no block, the Sponsor's round
 * picture in the middle (their avatar or logo, else their initial on their colour); the badges are drawn on it as
 * ever. A large cover without a picture stays the still block (`CoverBlank`).
 */
export function ThumbBlank({ avatar, name, className, publicFile = false }: {
  avatar: string | null | undefined
  /** The Sponsor's name (else the quiz's): its first letter stands in for a missing avatar. */
  name: string
  /** The picture's size and its letter's (the board's 56 px with 22 px in a 136 × 77 thumbnail). */
  className: string
  publicFile?: boolean
}) {
  return (
    <span aria-hidden className="absolute inset-0 flex items-center justify-center" data-testid="thumb-blank">
      <SponsorPicture avatar={avatar} name={name} publicFile={publicFile} className={cn(className)} />
    </span>
  )
}
