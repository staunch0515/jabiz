// The brand profile QB_BRAND chooses (docs/quizbuks/plans/Q54-brand-profile.md), read when the site is built: what the
// pages show of it, its mark (an SVG in the --qb-* tokens of its site.css), its stylesheet and its icons.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { iconLinks, loadBrand, publicBrand, socialImage, uniqueIds } from '../../brands/brand.mjs'

const brand = loadBrand()

/** The brand's name, descriptions, support address and site. */
export const BRAND = publicBrand(brand)

let marks = 0

/** The brand's mark, an inline SVG (decorative) with ids of its own; `className` is given to its <svg>. */
export function brandMark(className) {
  const svg = readFileSync(join(brand.dir, 'mark.svg'), 'utf8').trim().replace(/^<svg /, `<svg class="${className}" `)
  return uniqueIds(svg, `m${++marks}`)
}

/** The brand's colours on the static sites, appended to the site's own stylesheet. */
export const BRAND_CSS = readFileSync(join(brand.dir, 'site.css'), 'utf8')

/** The folder of the brand's icons, copied into the site. */
export const BRAND_PUBLIC = join(brand.dir, 'public')

/** The tab and home-screen icons of a page under `base` (the brand's favicons, else its app icon). */
export function brandIcons(base) {
  return iconLinks(brand, base).join('\n    ')
}

/** The brand's image for links shared to social networks (og:image), a file of BRAND_PUBLIC. */
export const BRAND_SOCIAL_IMAGE = socialImage(brand)
