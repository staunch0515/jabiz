import { Button, PageState } from '@jabiz/ui'
import { Component, type ErrorInfo, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { SPONSOR } from '../messages'
import './messages'

/**
 * Catches an error thrown while a part of the page draws, so that it does not unmount the whole tree (staging 12-12:
 * the AI translation of a publication's texts blanked the page). `resetKey` changing (another page) clears it.
 * React has no hook for this, hence the one class.
 */
class Boundary extends Component<{ resetKey: string; fallback: (retry: () => void) => ReactNode; children: ReactNode },
  { failed: boolean; key: string }> {
  state = { failed: false, key: this.props.resetKey }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  static getDerivedStateFromProps(props: { resetKey: string }, state: { failed: boolean; key: string }) {
    return props.resetKey === state.key ? null : { failed: false, key: props.resetKey }
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    // Still in the browser's console for a report; the page shows its own words.
    console.error(error, info.componentStack)
  }

  render() {
    return this.state.failed ? this.props.fallback(() => this.setState({ failed: false })) : this.props.children
  }
}

function Failed({ retry, titleAs }: { retry?: () => void; titleAs: 'h1' | 'h2' }) {
  const { t } = useTranslation(SPONSOR)
  return (
    <PageState kind="error" titleAs={titleAs} title={t('shell.failed.title')} description={t('shell.failed.text')}
      data-testid="page-failed"
      action={<div className="flex flex-wrap justify-center gap-2">
        {retry && <Button type="button" onClick={retry} data-testid="page-failed-retry">{t('shell.failed.retry')}</Button>}
        <Button type="button" variant="outline" onClick={() => window.location.reload()}
          data-testid="page-failed-reload">{t('shell.failed.reload')}</Button>
      </div>} />
  )
}

/** A page inside the frame: on an error the frame (areas, menu, help) stays and the page says so, with a retry. */
export function PageErrorBoundary({ resetKey, children }: { resetKey: string; children: ReactNode }) {
  return <Boundary resetKey={resetKey} fallback={(retry) => <Failed retry={retry} titleAs="h1" />}>{children}</Boundary>
}

/** The last guard around everything (the frame itself failing): never a blank page, a reload instead. */
export function AppErrorBoundary({ children }: { children: ReactNode }) {
  return <Boundary resetKey="" fallback={() => <main className="p-4"><Failed titleAs="h1" /></main>}>{children}</Boundary>
}
