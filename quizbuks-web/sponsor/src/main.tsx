import { configureClient, languageReady } from '@jabiz/client'
import { applyAppearance } from '@jabiz/ui'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import './index.css'
import { phrasesReady } from './qb/phrases/Phrases'
import './messages'
import './qb/kudos'
import { siteEnvironment } from './qb/environment'
import { trackScrollbarWidth } from './qb/scrollbarWidth'

// The page keeps the scrollbar's place; a locked page gets it back as a margin (qb/scrollbarWidth.ts).
trackScrollbarWidth()

// The sponsor console's sign-in entry (jabizApp passes it as VITE_JABIZ_ENTRY; named here as well for `pnpm dev`):
// its sessions (this tab only, locked after 24 hours idle) are the console's, apart from the app's and the
// administration's in the same browser.
// Platform 17ze: the brand's own site (shared with staging until production) shows no test-system banner.
configureClient({ entry: 'sponsor', environment: siteEnvironment() })
// The remembered appearance before the first paint.
applyAppearance()
// Not a PWA (jabizApp's pwa = OFF): no Service Worker. The app's worker at / leaves /sponsor/ alone.

// Platform D99: on a first visit the country picks the language (at most 1.5 s); the first paint is already in it, and
// a later answer only counts from the next visit, so the page never changes language by itself.
// The interface language's phrase model (qb/phrases) is loaded before the first paint too, so Chinese and Japanese
// headings never rewrap once shown.
void languageReady().then(() => phrasesReady()).then(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
})
