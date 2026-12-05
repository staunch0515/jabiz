import type { PrizesFilter } from '../../shell/paths'

/** Stub (Q119e): replaced by the board S15–17 page. */
export function PrizesPage({ filter }: { filter: PrizesFilter }) {
  return <section data-testid="prizes-page" data-filter={filter} />
}

/** Stub (Q119e): every prize done, one row each. */
export function PrizesDonePage() {
  return <section data-testid="prizes-done-page" />
}
