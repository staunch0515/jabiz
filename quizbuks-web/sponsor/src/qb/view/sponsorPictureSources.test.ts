import { describe, expect, it } from 'vitest'

/**
 * Two identities, each from one source (the requester, 2026-12-15: 「平台用的保持方形。作为发起方用的使用圆形。你不要
 * 搞乱了。」): what the platform owns is its square mark, decided by the data (ownerKind PLATFORM); every Sponsor, the
 * official one too, is their own avatar. Only `SponsorPicture` draws either, and no page decides that a Sponsor is the
 * official one: these checks fail when a page draws a picture on its own again, so a new page cannot differ.
 */
const SOURCES = import.meta.glob(['/src/**/*.{ts,tsx}', '!/src/**/*.test.{ts,tsx}', '!/src/**/*.fixture.{ts,tsx}'],
  { query: '?raw', import: 'default', eager: true }) as Record<string, string>

const files = Object.entries(SOURCES).map(([path, text]) => ({ path: path.replace(/^\//, ''), text }))
const PICTURE = 'src/qb/view/SponsorPicture.tsx'

describe('a Sponsor\'s picture has one source (SponsorPicture)', () => {
  it('reads the sources (the check is not empty)', () => {
    expect(files.length).toBeGreaterThan(50)
    expect(files.find((file) => file.path === PICTURE)?.text).toContain('sponsorBackground(')
  })

  it('no other file draws a Sponsor\'s initial on their colour', () => {
    const drawing = files.filter((file) => /\bsponsorBackground\s*\(/.test(file.text)
      && ![PICTURE, 'src/qb/avatarColour.ts'].includes(file.path))
    expect(drawing.map((file) => file.path)).toEqual([])
  })

  it('no other file shows a Sponsor\'s stored avatar or logo as an image', () => {
    const image = /<(?:FileImage|LazyImage)\b[^>]*fileId=\{[^}]*\b(?:sponsorAvatar|logo|issuerLogo)\b/s
    const drawing = files.filter((file) => image.test(file.text) && file.path !== PICTURE)
    expect(drawing.map((file) => file.path)).toEqual([])
  })

  it('no page decides by itself that a Sponsor is the official one, to draw it otherwise', () => {
    // Q126's flags (officialPublisher / officialOwner) and the client's own lookup are gone: the official Sponsor's
    // picture is its avatar, as any Sponsor's.
    const deciding = files.filter((file) => /\bofficial(?:Publisher|Owner)\b|official-sponsor|useOfficialSponsor/
      .test(file.text))
    expect(deciding.map((file) => file.path)).toEqual([])
  })

  it('the square mark stands for the platform only where the data says the platform owns it', () => {
    // Every `platform` given to a picture is the data's PLATFORM, not a page's notion of "official".
    const given: string[] = []
    for (const file of files) {
      for (const match of file.text.matchAll(/platform(?:=\{([^}]*)\}|: ([^,}\n]*))/g)) {
        const value = (match[1] ?? match[2] ?? '').trim()
        if (/official/i.test(value)) given.push(`${file.path}: ${value}`)
      }
    }
    expect(given).toEqual([])
  })
})
