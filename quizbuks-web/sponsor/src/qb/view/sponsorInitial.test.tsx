import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { AVATAR_BACKGROUNDS, sponsorBackground } from '../avatarColour'
import { KudosIcon } from './icons'
import { SponsorPicture } from './SponsorPicture'

afterEach(cleanup)

/** The background class of an element, one of the brand's eight. */
const backgroundOf = (element: Element) => AVATAR_BACKGROUNDS.filter((name) => element.classList.contains(name))

describe('a Sponsor\'s initial (T5: one solid colour per Sponsor on every page)', () => {
  it('is the first letter on one of the brand\'s solid colours, the same for the same name at every size', () => {
    render(<>
      <SponsorPicture avatar={null} name="云岭茶舍（样板）" />
      <SponsorPicture avatar={null} name=" 云岭茶舍（样板） " size={32} />
    </>)
    const [a, b] = screen.getAllByTestId('sponsor-initial')
    expect(a).toHaveTextContent('云')
    expect(backgroundOf(a)).toHaveLength(1)
    expect(backgroundOf(b)).toEqual(backgroundOf(a))
    expect(a).toHaveClass('text-qb-avatar-foreground', 'rounded-full')
    expect(a).not.toHaveClass('bg-accent')
    expect(a.className).toContain(sponsorBackground('云岭茶舍（样板）'))
  })

  it('spreads different Sponsors over the colours', () => {
    const names = ['云岭茶舍（样板）', '好好学习吧', '山茶书屋', 'Blue Bottle', '一叶一山', '茶山合作社', 'Kyoto Tea', '米']
    expect(new Set(names.map(sponsorBackground)).size).toBeGreaterThan(3)
  })
})

describe('the 学分 icon (boards ⑭ ⑯)', () => {
  it('is the board\'s circle with a P-like mark', () => {
    const { container } = render(<KudosIcon />)
    expect(container.querySelector('path')).toHaveAttribute('d',
      'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM9 9.5h4.5a2 2 0 0 1 0 4H10m-1-4v7')
  })
})
