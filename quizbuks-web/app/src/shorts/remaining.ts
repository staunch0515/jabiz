/** The video mode's clock (its open time is `qb/view/openTime.ts`, board ⑦e). */

/** A playing time as "1:03" (minutes and seconds; hours first when there are any). */
export function clockOf(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = String(total % 60).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`
}
