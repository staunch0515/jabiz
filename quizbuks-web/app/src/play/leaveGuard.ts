import { useCallback, useEffect, useRef } from 'react'
import { canGoBack, navigate } from '../qb/router'

/** The mark of the history entry that stands in front of the answering page. */
const GUARD = 'qbPlayGuard'

function isGuard(state: unknown): boolean {
  return (state as Record<string, unknown> | null)?.[GUARD] === true
}

function pushGuard() {
  const state = (window.history.state ?? {}) as Record<string, unknown>
  const depth = typeof state.qbDepth === 'number' ? state.qbDepth : 0
  window.history.pushState({ ...state, qbDepth: depth + 1, [GUARD]: true }, '', window.location.href)
}

/**
 * Answering has no way back on screen (board ⑧; the requester: back is the gesture), yet leaving first asks (Q114 D8).
 * The page's address is entered twice: going back pops the second entry, which stays on the page and asks (`onBack`).
 * `stay` puts the entry back; `leave` goes back for real; `release` takes the entry down before the player leaves by
 * itself (to the result), so that back from the result does not return to the answering page's entry twice.
 */
export function useLeaveGuard(onBack: () => void) {
  const armed = useRef(false)
  // Left (or leaving for the result): the dialog's closing no longer puts the entry back.
  const gone = useRef(false)
  const back = useRef(onBack)
  useEffect(() => {
    back.current = onBack
  }, [onBack])
  useEffect(() => {
    if (!isGuard(window.history.state)) pushGuard()
    armed.current = true
    const onPop = () => {
      if (!armed.current || isGuard(window.history.state)) return
      armed.current = false
      back.current()
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  const stay = useCallback(() => {
    if (armed.current || gone.current) return
    pushGuard()
    armed.current = true
  }, [])

  const leave = useCallback(() => {
    armed.current = false
    gone.current = true
    if (isGuard(window.history.state)) window.history.go(-2)
    else if (canGoBack()) window.history.back()
    else navigate('/', { replace: true })
  }, [])

  const release = useCallback(() => new Promise<void>((resolve) => {
    gone.current = true
    if (!armed.current || !isGuard(window.history.state)) {
      armed.current = false
      resolve()
      return
    }
    armed.current = false
    let done = false
    const finish = () => {
      if (done) return
      done = true
      window.removeEventListener('popstate', finish)
      resolve()
    }
    window.addEventListener('popstate', finish)
    // A browser that never answers the traversal does not hold the result back.
    setTimeout(finish, 1_000)
    window.history.back()
  }), [])

  return { stay, leave, release }
}
