import { act, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import '../messages'
import { GATE_PLACEHOLDER_DELAY_MS, GatePlaceholder } from './GatePlaceholder'

describe('the gates\' placeholder (rule ⑦d; P16)', () => {
  afterEach(() => vi.useRealTimers())

  it('draws nothing for the first 0.3 s, then the page\'s shape in grey', () => {
    vi.useFakeTimers()
    render(<GatePlaceholder />)
    const gate = screen.getByTestId('gate-placeholder')
    expect(gate).toHaveAttribute('role', 'status')
    expect(gate).toHaveAttribute('data-shown', 'false')
    expect(gate.querySelector('[data-slot="skeleton"]')).toBeNull()
    act(() => { vi.advanceTimersByTime(GATE_PLACEHOLDER_DELAY_MS) })
    expect(gate).toHaveAttribute('data-shown', 'true')
    expect(gate.querySelectorAll('[data-slot="skeleton"]').length).toBeGreaterThan(5)
    expect(gate.querySelector('.animate-spin')).toBeNull()
  })
})
