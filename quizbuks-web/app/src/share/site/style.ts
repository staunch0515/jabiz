/*
 * The site's shapes as the boards draw them (T4). The brand's theme has square corners (Q34: every radius step is
 * zero), so the boards' rounded cards and pictures say their radius in pixels.
 */

/** A card or the banner: 12 px corners, a thin border. */
export const CARD = 'border-border rounded-[12px] border'

/** A product's or publication's picture: 10 px corners. */
export const PICTURE = 'rounded-[10px]'

/**
 * A full-width outline button (看全部…, 看它的发布, 清掉我的回答, 保留): the boards' outline line (#cfd9d6,
 * `--qb-outline`) and no fill in both appearances. The platform's outline fills itself in the dark one, where it reads
 * as a disabled button.
 */
export const OUTLINE_PILL = 'border-(--qb-outline) text-foreground h-11 rounded-full bg-transparent text-[15px] font-bold dark:border-(--qb-outline) dark:bg-transparent dark:hover:bg-accent'
