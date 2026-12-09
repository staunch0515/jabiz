/**
 * The boards' outline button in both SPAs' shared pages (条款 ㊺b ㊺d, 同意 ㊺c): the outline line (`--qb-outline`) and
 * no fill in both appearances, as the App's `OUTLINE_PILL`. The platform's outline fills itself in the dark one, where
 * it reads as a disabled button. Sizes and corners stay with each button.
 */
export const QB_OUTLINE = 'border-(--qb-outline) text-foreground bg-transparent dark:border-(--qb-outline) '
  + 'dark:bg-transparent hover:bg-accent dark:hover:bg-accent'

/** The same on a grey note box: white in the light appearance, as the boards draw it (㊺b ㊺d), no fill in the dark. */
export const QB_OUTLINE_ON_NOTE = 'border-(--qb-outline) text-foreground bg-background dark:border-(--qb-outline) '
  + 'dark:bg-transparent hover:bg-accent dark:hover:bg-accent'
