import { afterEach, describe, expect, it, vi } from 'vitest'
import { AUTH_PLUGIN, PUSH_PLUGIN, nativeParts } from './native'

type Win = Window & { Capacitor?: unknown }

function withBridge(answers: Record<string, unknown>, platform = 'ios', plugins = [AUTH_PLUGIN, PUSH_PLUGIN]) {
  const nativePromise = vi.fn(async (plugin: string, method: string) => {
    const answer = answers[`${plugin}.${method}`]
    if (answer instanceof Error) throw answer
    return answer
  })
  ;(window as Win).Capacitor = {
    nativePromise,
    getPlatform: () => platform,
    PluginHeaders: plugins.map((name) => ({ name, methods: [] })),
  }
  return nativePromise
}

afterEach(() => {
  delete (window as Win).Capacitor
})

describe('the iOS shell\'s sign-in and push (Q49c-2)', () => {
  it('leaves a browser, the Android app and an iOS page without the bridge to the browser\'s own ways', () => {
    expect(nativeParts(null)).toEqual({ openAuthorization: null, nativePush: null })
    withBridge({})
    expect(nativeParts(null)).toEqual({ openAuthorization: null, nativePush: null })
    expect(nativeParts('android')).toEqual({ openAuthorization: null, nativePush: null })
    delete (window as Win).Capacitor
    expect(nativeParts('ios')).toEqual({ openAuthorization: null, nativePush: null })
  })

  it('does not take a bridge of another platform, nor plugins an older app lacks', () => {
    withBridge({}, 'android')
    expect(nativeParts('ios')).toEqual({ openAuthorization: null, nativePush: null })
    withBridge({}, 'ios', [AUTH_PLUGIN])
    const parts = nativeParts('ios')
    expect(parts.openAuthorization).not.toBeNull()
    expect(parts.nativePush).toBeNull()
  })

  it('opens a provider\'s page with the shell\'s plugin; a closed sheet is no error, a failure is', async () => {
    const call = withBridge({ [`${AUTH_PLUGIN}.open`]: { cancelled: true } })
    const { openAuthorization } = nativeParts('ios')
    await expect(openAuthorization!('https://accounts.example/auth?state=s')).resolves.toBeUndefined()
    expect(call).toHaveBeenCalledWith(AUTH_PLUGIN, 'open', { url: 'https://accounts.example/auth?state=s' })
    withBridge({ [`${AUTH_PLUGIN}.open`]: new Error('sign-in could not start') })
    await expect(nativeParts('ios').openAuthorization!('https://accounts.example/')).rejects.toThrow('could not start')
  })

  it('hands Apple\'s device token to the platform, null when refused or absent', async () => {
    const call = withBridge({
      [`${PUSH_PLUGIN}.register`]: { token: 'ab'.repeat(32) },
      [`${PUSH_PLUGIN}.token`]: { token: null },
      [`${PUSH_PLUGIN}.unregister`]: undefined,
    })
    const push = nativeParts('ios').nativePush!
    expect(push.kind).toBe('apns')
    await expect(push.register()).resolves.toBe('ab'.repeat(32))
    await expect(push.token()).resolves.toBeNull()
    await push.unregister!()
    expect(call).toHaveBeenLastCalledWith(PUSH_PLUGIN, 'unregister')
    withBridge({ [`${PUSH_PLUGIN}.register`]: { token: null } })
    await expect(nativeParts('ios').nativePush!.register()).resolves.toBeNull()
  })
})
