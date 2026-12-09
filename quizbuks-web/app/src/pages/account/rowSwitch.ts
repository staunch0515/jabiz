/** Off, the track is the boards' outline grey (#cfd9d6, `--qb-outline`) in the light appearance; the dark one keeps the platform's. */
export const ROW_SWITCH_OFF = 'data-[state=unchecked]:bg-(--qb-outline)'

/**
 * The switch at the end of a settings row, as boards ㉛ and ㉜ draw it: 52 × 30 px with a 24 px knob (the platform's
 * `Switch` is smaller). The knob travels its own width less 2 px, which is the track's width less the padding.
 */
export const ROW_SWITCH = `h-[30px] w-[52px] border-0 px-[3px] [&>span]:size-6 ${ROW_SWITCH_OFF}`
