import { createLucideIcon } from 'lucide-react'

/**
 * 学分 as the boards draw it (⑭ ⑯): a circle with a P-like mark, not a coin. The one icon for 学分 in both SPAs (the
 * drawer, the left column, the wallet, the reward methods and the feed's reward line).
 */
export const KudosIcon = createLucideIcon('x-kudos', [
  ['path', { d: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM9 9.5h4.5a2 2 0 0 1 0 4H10m-1-4v7', key: 'p' }],
])
