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
