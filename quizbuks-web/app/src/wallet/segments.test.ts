import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { FULL_WIDTH_SEGMENTS } from './KudosMethodPage'

/*
 * ⑯ and ⑰c draw the segmented controls with a 12 px track around 9 px options (platform 17zz49's variables); the brand
 * squares every other corner (Q34), so the App gives the control its own corners and no page overrides them.
 */
describe('the segmented controls\' corners', () => {
  it('are the App\'s variables: 12 px around 9 px', () => {
    const css = readFileSync(join(__dirname, '../index.css'), 'utf8')
    expect(css).toMatch(/--segmented-radius:\s*12px;/)
    expect(css).toMatch(/--segmented-item-radius:\s*9px;/)
  })

  it('are not overridden by the full-width layout', () => {
    expect(FULL_WIDTH_SEGMENTS.split(' ').filter((c) => c.startsWith('rounded'))).toEqual([])
  })
})
