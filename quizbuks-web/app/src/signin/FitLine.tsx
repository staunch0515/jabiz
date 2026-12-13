import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'

/**
 * The font size that puts a line of `natural` px (at `max`) into `available` px: `max` when it fits, else smaller in
 * proportion (rounded down to a tenth), never under `min`.
 */
export function fittedFontSize(natural: number, available: number, max: number, min: number): number {
  if (natural <= available || natural <= 0) return max
  return Math.max(min, Math.floor(((max * available) / natural) * 10) / 10)
}

/**
 * One line of text that never wraps: drawn at `max` px, and made only as much smaller as its column needs (a narrow
 * phone, a longer language). Measured after layout and again when the column's width or the text changes.
 */
export function FitLine({ max, min, className, children, 'data-testid': testId }: {
  max: number
  min: number
  className?: string
  children: ReactNode
  'data-testid'?: string
}) {
  const ref = useRef<HTMLParagraphElement>(null)
  const [size, setSize] = useState(max)
  useLayoutEffect(() => {
    const line = ref.current
    if (!line) return undefined
    const fit = () => {
      // Measured at the full size: the text's width at `max` is what the proportion is taken from.
      line.style.fontSize = `${max}px`
      const next = fittedFontSize(line.scrollWidth, line.clientWidth, max, min)
      line.style.fontSize = `${next}px`
      setSize(next)
    }
    fit()
    if (typeof ResizeObserver === 'undefined') return undefined
    const observer = new ResizeObserver(fit)
    if (line.parentElement) observer.observe(line.parentElement)
    return () => observer.disconnect()
  }, [max, min, children])
  return (
    <p ref={ref} className={className} style={{ fontSize: `${size}px`, whiteSpace: 'nowrap' }} data-testid={testId}>
      {children}
    </p>
  )
}
