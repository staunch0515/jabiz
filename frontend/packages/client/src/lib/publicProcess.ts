import { apiLanguage } from '../api/client'
import { toApiError } from '../api/problem'

/**
 * Runs a process for an anonymous visitor of the application's own pages (docs/design/15-public-access.md section 11;
 * decision D100): `POST /api/public/processes/{process}` with the input as JSON, from the page's own origin. Never
 * with the session's token or cookies (`credentials: 'omit'`): the server runs it for an anonymous visitor whoever
 * is signed in, so a page uses it only for what a visitor may do. Without an idempotency key (the server refuses
 * one). Resolves to the process's output; rejects with an `ApiError` (400 violations, 404 when the process is not one
 * visitors run or visitor processes are off, 413, 422, 429 with `retryAfter`, 503).
 */
export async function runPublicProcess<O = unknown>(process: string, input: unknown = {}): Promise<O> {
  if (!process) throw new Error('A process name is required')
  const response = await fetch(`/api/public/processes/${encodeURIComponent(process)}`, {
    method: 'POST',
    credentials: 'omit',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'Accept-Language': apiLanguage() },
    body: JSON.stringify(input ?? {}),
  })
  if (!response.ok) throw await toApiError(response)
  return (await response.json()) as O
}
