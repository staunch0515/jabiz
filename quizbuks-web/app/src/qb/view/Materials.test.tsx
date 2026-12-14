import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import i18n from 'i18next'
import './messages'
import { Materials } from './Materials'
import { markVideoFailed, resetVideoFailures } from '../videoFailures'
import { videoPlayer } from '../video'
import type { Material } from '../play'

const FILE = 'https://cdn.example.com/clip.mp4'

function video(url: string): Material {
  return { no: 1, kind: 'VIDEO_LINK', title: 'Clip', description: null, body: null, url, pdf: null, audio: null,
    images: [], watchToAnswer: false, durationSec: null }
}

afterEach(() => {
  cleanup()
  resetVideoFailures()
})

describe('a video the App cannot play (main session 2026-12-15)', () => {
  it.each(['en', 'zh', 'ja'])('links to its site with the whole width of the video frame, centred (%s)', async (lng) => {
    await i18n.changeLanguage(lng)
    markVideoFailed(videoPlayer(FILE)!)
    render(<Materials materials={[video(FILE)]} />)
    const link = screen.getByTestId('material-link')
    expect(link).toHaveAttribute('href', FILE)
    // Not inline text against the frame's left edge: a full-width row, its text and ↗ in the middle.
    expect(link).toHaveClass('flex', 'w-full', 'justify-center', 'text-center')
    expect(link).not.toHaveClass('inline-flex')
  })
})
