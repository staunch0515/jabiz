/**
 * The width of this browser's classic scrollbar, kept in `--qb-scrollbar-width` on <html> (0 with overlay scrollbars,
 * as on phones and a Mac with a trackpad). The page keeps the scrollbar's place whether it scrolls or not
 * (`scrollbar-gutter: stable` in index.css); while a dialog locks the page the place is given back to the body as a
 * margin of this width. Radix's scroll lock measures the gap itself, but Chromium reports no gap for a kept gutter of a
 * page that fits in the window, so its margin would be 0 and the page would widen behind the dialog (2026-12-20).
 */
export function trackScrollbarWidth(doc: Document = document): () => void {
  const measure = () => {
    const probe = doc.createElement('div')
    probe.style.cssText = 'position:absolute;top:-9999px;width:100px;height:100px;overflow:scroll;visibility:hidden'
    doc.body.appendChild(probe)
    const width = probe.offsetWidth - probe.clientWidth
    probe.remove()
    doc.documentElement.style.setProperty('--qb-scrollbar-width', `${width}px`)
  }
  measure()
  // The width changes with the page's zoom.
  const view = doc.defaultView
  view?.addEventListener('resize', measure)
  return () => view?.removeEventListener('resize', measure)
}
