/*
 * What the iOS store app's shell does for the page (docs/quizbuks/plans/Q49c-2-ios-platform.md; platform decision D68,
 * D69), handed to the platform through `configureClient` in main.tsx: identity providers' pages open in the system's
 * browser (the shell's plugin `QuizBuksAuth`, quizbuks-mobile/ios/xcode/App/App/NativeAuth.swift), and push
 * notifications go through Apple's push service with the device token from the plugin `QuizBuksPush` (NativePush.swift).
 * The plugins are reached through the bridge Capacitor puts into the shell's pages (`window.Capacitor`), so the app
 * carries no Capacitor package: in a browser and in the Android app (Chrome, which signs in and pushes as a browser
 * does) there is no bridge and both stay null, as they do in an iOS app too old to have the plugins.
 */
import type { NativePush, OpenAuthorization } from '@jabiz/client'
import type { NativeShell } from './shell'

/** The shell's sign-in plugin (`jsName`). */
export const AUTH_PLUGIN = 'QuizBuksAuth'
/** The shell's push plugin (`jsName`). */
export const PUSH_PLUGIN = 'QuizBuksPush'

type Bridge = {
  nativePromise: (plugin: string, method: string, options?: Record<string, unknown>) => Promise<unknown>
  getPlatform?: () => string
  PluginHeaders?: { name: string }[]
}

function bridge(win: Window): Bridge | null {
  const cap = (win as Window & { Capacitor?: Partial<Bridge> }).Capacitor
  if (!cap || typeof cap.nativePromise !== 'function') return null
  if (cap.getPlatform && cap.getPlatform() !== 'ios') return null
  return cap as Bridge
}

/** Whether the shell has the plugin (an older build of the app may not). */
function has(cap: Bridge, plugin: string): boolean {
  return !cap.PluginHeaders || cap.PluginHeaders.some((header) => header.name === plugin)
}

function tokenOf(answer: unknown): string | null {
  const token = (answer as { token?: unknown } | null | undefined)?.token
  return typeof token === 'string' && token !== '' ? token : null
}

/** The native parts for `configureClient`; all null outside the iOS app. */
export function nativeParts(shell: NativeShell | null, win: Window = window): {
  openAuthorization: OpenAuthorization | null
  nativePush: NativePush | null
} {
  const cap = shell === 'ios' ? bridge(win) : null
  if (!cap) return { openAuthorization: null, nativePush: null }
  const openAuthorization: OpenAuthorization | null = has(cap, AUTH_PLUGIN)
    // A closed sheet resolves: the page stays where it was, its buttons ready again.
    ? async (url) => { await cap.nativePromise(AUTH_PLUGIN, 'open', { url }) }
    : null
  const nativePush: NativePush | null = has(cap, PUSH_PLUGIN)
    ? {
        kind: 'apns',
        register: async () => tokenOf(await cap.nativePromise(PUSH_PLUGIN, 'register')),
        token: async () => tokenOf(await cap.nativePromise(PUSH_PLUGIN, 'token')),
        unregister: async () => { await cap.nativePromise(PUSH_PLUGIN, 'unregister') },
      }
    : null
  return { openAuthorization, nativePush }
}
