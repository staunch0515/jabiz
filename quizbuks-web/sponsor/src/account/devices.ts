import type { SessionInfo } from '@jabiz/client'

type Device = NonNullable<SessionInfo['device']>

/**
 * The message key that names a session's device (board S38's "这台电脑", "iPhone"): this one by its kind, the others by
 * what they are. The platform keeps no place (no city): only the device and the browser.
 */
export function deviceKey(device: Device | undefined, current: boolean): string {
  const type = device?.deviceType ?? 'OTHER'
  if (current) return `s38.devices.current.${type}`
  const os = device?.os ?? 'OTHER'
  const named = os === 'IOS' ? (type === 'TABLET' ? 'ipad' : 'iphone')
    : os === 'MACOS' ? 'mac'
      : os === 'WINDOWS' ? 'windows'
        : os === 'ANDROID' ? (type === 'TABLET' ? 'androidTablet' : 'androidPhone')
          : os === 'CHROME_OS' ? 'chromebook'
            : os === 'LINUX' ? 'linux' : 'other'
  return `s38.devices.named.${named}`
}

/** The message key of a session's browser. */
export const browserKey = (device: Device | undefined) => `s38.devices.browsers.${device?.browser ?? 'OTHER'}`

const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()

/** When a device was last used, as board S38 writes it: "今天 9:05", "昨天 21:10", "12月1日 21:30". */
export function deviceWhen(at: string, now: Date, language: string,
  t: (key: string, values: Record<string, string>) => string): string {
  const when = new Date(at)
  if (Number.isNaN(when.getTime())) return at
  const time = new Intl.DateTimeFormat(language, { hour: '2-digit', minute: '2-digit', hour12: false }).format(when)
  if (sameDay(when, now)) return t('s38.devices.when.today', { time })
  const yesterday = new Date(now)
  yesterday.setDate(now.getDate() - 1)
  if (sameDay(when, yesterday)) return t('s38.devices.when.yesterday', { time })
  const date = new Intl.DateTimeFormat(language, { month: language.startsWith('en') ? 'short' : 'long', day: 'numeric',
    ...(when.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) }).format(when)
  return t('s38.devices.when.date', { date, time })
}
