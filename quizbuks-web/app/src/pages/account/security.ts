import { api, unwrap, type components } from '@jabiz/client'
import type { TFunction } from 'i18next'
import { deviceOf } from '../../qb/device'
import { formatWhen } from '../../qb/when'

/** Two-step verification as the server tells it (`GET /api/auth/mfa`). */
export type MfaStatus = components['schemas']['MfaStatus']
type Device = components['schemas']['Device']

/** The signed-in user's two-step verification, for ㉙'s summary row. */
export async function readMfaStatus(): Promise<MfaStatus> {
  return unwrap(api.GET('/api/auth/mfa'))
}

const BROWSERS: Record<string, string> = {
  EDGE: 'Edge', OPERA: 'Opera', SAMSUNG: 'Samsung Internet', WECHAT: 'WeChat', FIREFOX: 'Firefox', CHROME: 'Chrome',
  SAFARI: 'Safari',
}
const SYSTEMS: Record<string, string> = {
  WINDOWS: 'Windows', IOS: 'iOS', ANDROID: 'Android', CHROME_OS: 'ChromeOS', MACOS: 'macOS', LINUX: 'Linux',
}

/** "Chrome on Android" ("Android 上的 Chrome"), or as much of it as is known. */
function deviceText(t: TFunction, browser: string | undefined, os: string | undefined): string {
  if (browser && os) return t('set.security.device', { browser, os })
  return browser ?? os ?? t('set.security.unknownDevice')
}

/** A session's device, as the platform names its parts. */
export function sessionDevice(t: TFunction, device: Device | undefined): string {
  return deviceText(t, BROWSERS[device?.browser ?? ''], SYSTEMS[device?.os ?? ''])
}

/** A sign-in's device, from the User-Agent the platform recorded (`qb/device.ts` names the parts). */
export function signInDevice(t: TFunction, userAgent: string | null): string {
  const named = deviceOf(userAgent)
  if (!named) return t('set.security.unknownDevice')
  const [browser, os] = named.split(' · ')
  return os ? deviceText(t, browser, os) : deviceText(t, browser, undefined)
}

/** When, as ㉙ says it: "today 06:51", "yesterday 21:10", otherwise the date and the minute. */
export function whenShort(t: TFunction, value: string, language: string, now: Date = new Date()): string {
  const time = new Date(value)
  if (Number.isNaN(time.getTime())) return value
  const day = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
  const days = Math.round((day(now) - day(time)) / 86_400_000)
  const clock = new Intl.DateTimeFormat(language, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(time)
  if (days === 0) return t('set.when.today', { time: clock })
  if (days === 1) return t('set.when.yesterday', { time: clock })
  return formatWhen(value)
}

/** The colour of a sign-in's dot: done, half done (waiting for the second step), refused. */
export function outcomeTone(outcome: string): 'done' | 'waiting' | 'refused' {
  if (outcome === 'SUCCESS') return 'done'
  if (outcome === 'MFA_PENDING') return 'waiting'
  return 'refused'
}

/** What a sign-in was: by how, when it worked and the way says more than "signed in"; otherwise by the outcome. */
export function signInWhat(t: TFunction, outcome: string, factor: string | null): string {
  if (outcome === 'SUCCESS') {
    if (factor === 'EMAIL_LINK' || factor === 'OIDC' || factor === 'PASSKEY') return t(`set.security.what.${factor}`)
  }
  return t(`set.security.what.${outcome}`, { defaultValue: t('set.security.what.FAILURE') })
}
