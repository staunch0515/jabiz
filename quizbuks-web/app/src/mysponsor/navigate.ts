/** The sponsor console, the other SPA of the same site (everything that moves Kudos is there). */
export const SPONSOR_CONSOLE = '/sponsor/'

/** Leaves the app for the Sponsor app (a whole-page navigation: it is another SPA with its own sign-in). */
export function openSponsorConsole() {
  window.location.assign(SPONSOR_CONSOLE)
}
