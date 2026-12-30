import { configureClient, languageReady, registerServiceWorker } from '@jabiz/client'
import { applyAppearance } from '@jabiz/ui'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import './index.css'
import { phrasesReady } from './qb/phrases/Phrases'
import './messages'
import './qb/kudos'
import { rememberInstalled } from './install'
import { dropLinkLanguage } from './linkLanguage'
import { nativeShell, rememberShell } from './shell'
import { nativeParts } from './native'
import { takeReferralFromAddress } from './referral/api'
import { siteEnvironment } from './qb/environment'
import { trackScrollbarWidth } from './qb/scrollbarWidth'
import { followAppearanceInStatusBar } from './statusBar'

// The page keeps the scrollbar's place; a locked page gets it back as a margin (qb/scrollbarWidth.ts).
trackScrollbarWidth()

// The app's sign-in entry (jabizApp passes it as VITE_JABIZ_ENTRY; named here as well for `pnpm dev`): its sessions,
// kept on the device for 30 days, and its identity providers are the app's, apart from the sponsor console's and the
// administration's in the same browser.
// Opened by a store app (Q49b): noted for the tab before the router reads the address, which loses the shell's mark,
// and before the client is configured with it.
rememberShell()
// Platform 17ze: the brand's own site (shared with staging until production) shows no test-system banner.
// Q49c-2 (platform D68, D69): in the iOS app, providers' pages open in the system's browser and push goes through
// Apple's push service, both by the shell's plugins (native.ts); elsewhere these stay null.
configureClient({ entry: 'app', environment: siteEnvironment(), nativeShell: nativeShell(), ...nativeParts(nativeShell()) })
// An old link's ?lang= (Q59b / Q73b) chooses nothing since the rule of 2026-12-14 (everything a Taker sees follows the
// interface language); the parameter only leaves the address.
dropLinkLanguage()
// Q70: a friend's referral link: its key noted for the tab, the parameter gone, before the router reads the address.
takeReferralFromAddress()
// The remembered appearance before the first paint; the status bar follows it (Q113 P11).
applyAppearance()
followAppearanceInStatusBar()
// The PWA's Service Worker (VITE_JABIZ_PWA=on in the jar's build); a new version waits for PwaUpdatePrompt.
void registerServiceWorker()
// Installed (now or while open): the business site's "start answering" then opens the app's window (Q41).
rememberInstalled()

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
