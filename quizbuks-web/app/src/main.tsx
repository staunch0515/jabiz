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
import { loadAds } from './qb/ads'
import { nativeShell, rememberShell } from './shell'
import { takeReferralFromAddress } from './referral/api'
import { siteEnvironment } from './qb/environment'
import { followAppearanceInStatusBar } from './statusBar'

// The app's sign-in entry (jabizApp passes it as VITE_JABIZ_ENTRY; named here as well for `pnpm dev`): its sessions,
// kept on the device for 30 days, and its identity providers are the app's, apart from the sponsor console's and the
// administration's in the same browser.
// Platform 17ze: the brand's own site (shared with staging until production) shows no test-system banner.
configureClient({ entry: 'app', environment: siteEnvironment() })
// Opened by a store app (Q49b): noted for the tab before the router reads the address, which loses the shell's mark.
rememberShell()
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
// Google AdSense in the browser and the installed PWA; not in the store apps' shells (qb/ads.ts).
loadAds({ skip: nativeShell() !== null })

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
