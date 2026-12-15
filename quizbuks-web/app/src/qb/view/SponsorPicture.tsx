import { cn } from '@jabiz/ui'
import { sponsorBackground } from '../avatarColour'
import { BrandMark } from '../Illustrations'
import { FileImage } from '../FileImage'
import { LazyImage } from './LazyImage'

/**
 * A Sponsor's round picture (Q113d-1; Q113 §9.1 "条目": 40 px beside a row, 32 px in a notification; a page's lead
 * passes `size-full`): their avatar, else the first letter of their name on their own solid colour (T5: one colour per
 * Sponsor on every page, `sponsorBackground`). Decoration: the name is always written beside it.
 *
 * Two identities, each from one source (the requester, 2026-12-15: 「平台用的保持方形。作为发起方用的使用圆形。」):
 * whatever the platform itself owns (`platform`: its maps, ownerKind PLATFORM) is the platform's square mark; every
 * Sponsor, the official one too, is their own avatar, as stored (the official Sponsor's is the mark drawn for a round
 * frame, written by the first launch). No page decides which: every picture of a Sponsor is this component
 * (`sponsorPictureSources.test.ts` keeps it so).
 */
export function SponsorPicture({ platform = false, avatar, name, size = 40, className, variant = 'w128',
  imageTestId, initialClass, initialTestId = 'sponsor-initial', publicFile = false }: {
  /** The platform's own (its maps): the platform's square mark, there is no Sponsor. */
  platform?: boolean
  avatar: string | null | undefined
  /** The sponsor's name (else the quiz's), whose first letter stands in for a missing avatar. */
  name: string
  /** 16: beside an issuer's name in a line (v277 ㊹b ㊹c). */
  size?: 16 | 32 | 40
  className?: string
  /** The image's variant: a page's lead, larger, asks for `w256`. */
  variant?: 'w128' | 'w256'
  /** A page's lead (one picture, at the top): the image's testid; it is fetched at once, not when near the screen. */
  imageTestId?: string
  /** The initial's own ground where a board draws another one than the Sponsor's colour (㉒'s head: the brand's). */
  initialClass?: string
  /** The initial's testid where a list names its own (the block list's `block-list-initial`). */
  initialTestId?: string
  /** A public page's picture, read without the session (`FileImage`'s `publicFile`). */
  publicFile?: boolean }) {
  const box = size === 16 ? 'size-4 text-[9px]' : size === 32 ? 'size-8 text-xs' : 'size-10 text-sm'
  if (platform) return <BrandMark className={cn(box, 'shrink-0', className)} />
  const image = cn(box, 'shrink-0 rounded-full object-cover', className)
  if (avatar && imageTestId) {
    return <FileImage fileId={avatar} variant={variant} alt="" className={image} publicFile={publicFile}
      data-testid={imageTestId} />
  }
  return avatar
    ? <LazyImage fileId={avatar} variant={variant} alt="" className={image} publicFile={publicFile} />
    : (
      <span aria-hidden data-testid={initialTestId}
        className={cn(box, initialClass ?? cn(sponsorBackground(name), 'text-qb-avatar-foreground'),
          'flex shrink-0 items-center justify-center rounded-full font-bold', className)}>
        {initialOf(name)}
      </span>
    )
}

/** The first letter of a name (any script), upper-cased. */
export function initialOf(name: string): string {
  return Array.from(name.trim())[0]?.toUpperCase() ?? ''
}

/**
 * "<issuer>颁发" with the issuer's small round picture before it (v277 ㊹b ㊹c): the achievement's owner, the official
 * Sponsor as any Sponsor, its name and picture from the same row (`achievementIssuer` / `achievementIssuerAvatar`).
 */
export function IssuerLine({ issuer, avatar, text, testId }: { issuer: string; avatar: string | null | undefined
  text: string; testId?: string }) {
  return (
    <span className="flex min-w-0 items-center gap-1.5" data-testid={testId}>
      <SponsorPicture size={16} avatar={avatar} name={issuer} />
      <span className="truncate">{text}</span>
    </span>
  )
}
