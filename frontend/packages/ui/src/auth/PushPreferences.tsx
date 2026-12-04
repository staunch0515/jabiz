import {
  disablePush,
  enablePush,
  nativePush,
  pushEnabledHere,
  pushSettings,
  pushSupported,
  setPushPreference,
  type NativePush,
  type PushOutcome,
  type PushSettings,
} from '@jabiz/client'
import { useEffect, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Spinner } from '../components/spinner'
import { Label } from '../components/ui/label'
import { Switch } from '../components/ui/switch'
import { cn } from '../lib/utils'
import { AuthError, Outcome } from './frame'
import { AUTH_NAMESPACE } from './messages'
import { failure } from './problems'

type Template = NonNullable<PushSettings['templates']>[number]

export interface PushPreferencesProps {
  /** Reads the settings; `pushSettings` of `@jabiz/client` by default. Pass a stable function. */
  load?: () => Promise<PushSettings>
  /** Whether this browser can receive push; `pushSupported` by default. */
  supported?: () => boolean
  /** The native shell's push, if any; `nativePush` of `@jabiz/client` (set by `configureClient`) by default. */
  native?: () => NativePush | null
  /** Whether push is on here for the session, given the settings; `pushEnabledHere` by default. Pass a stable function. */
  enabledHere?: (settings: PushSettings) => Promise<boolean>
  /** Turns push on for this device; `enablePush` by default. */
  enable?: () => Promise<PushOutcome>
  /** Turns push off for this device; `disablePush` by default. */
  disable?: () => Promise<void>
  /** Turns one template off or on; `setPushPreference` by default. */
  save?: (template: string, subscribed: boolean) => Promise<void>
  /**
   * When push cannot be had here (the system has it off, the native shell has no APNs, the browser cannot receive it):
   * `say` (default) says so; `hide` shows nothing, for an application that leaves out the whole section (phase
   * 17zz37; with its own heading, through {@link usePushAvailability}).
   */
  whenUnavailable?: 'say' | 'hide'
  className?: string
}

/** Whether push can be had here: `off` when the system (or, in a native shell, APNs) is off, `unsupported` when the browser cannot. */
export type PushAvailability = 'available' | 'off' | 'unsupported'

/** Whether push can be had here, given the settings: the same judgement as {@link PushPreferences} (phase 17zz37). */
export function pushAvailability(settings: PushSettings, supported: () => boolean = pushSupported,
  native: () => NativePush | null = nativePush): PushAvailability {
  // In a native shell the device is Apple's token: unavailable while the server has no APNs.
  if (!settings.enabled || (native() && !settings.apns)) return 'off'
  return supported() ? 'available' : 'unsupported'
}

/**
 * Whether push can be had here (phase 17zz37, board ㉚), for an application that leaves out its notifications section
 * (heading included) when it cannot: `loading` until known, `unknown` when the settings could not be read.
 */
export function usePushAvailability({ load = pushSettings, supported = pushSupported, native = nativePush }:
  Pick<PushPreferencesProps, 'load' | 'supported' | 'native'> = {}): PushAvailability | 'loading' | 'unknown' {
  const [availability, setAvailability] = useState<PushAvailability | 'loading' | 'unknown'>('loading')
  useEffect(() => {
    let live = true
    load()
      .then((loaded) => live && setAvailability(pushAvailability(loaded, supported, native)))
      .catch(() => live && setAvailability('unknown'))
    return () => {
      live = false
    }
    // `supported` and `native` are read once the settings are in.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load])
  return availability
}

/**
 * Push notifications on this device and per kind (decision D69): a switch for this device (asks the browser's
 * permission, subscribes and registers it for the session) and one per template of the session's entry, as the mail
 * preferences. Says so instead when the system has push off or the browser cannot receive it.
 */
export function PushPreferences({
  load = pushSettings,
  supported = pushSupported,
  native = nativePush,
  enabledHere = pushEnabledHere,
  enable = enablePush,
  disable = disablePush,
  save = setPushPreference,
  whenUnavailable = 'say',
  className,
}: PushPreferencesProps) {
  const { t } = useTranslation(AUTH_NAMESPACE)
  const listId = useId()
  const deviceId = useId()
  const [settings, setSettings] = useState<PushSettings | null>(null)
  const [here, setHere] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let live = true
    load()
      .then(async (loaded) => {
        const subscribed = await enabledHere(loaded).catch(() => false)
        if (!live) return
        setSettings(loaded)
        setHere(subscribed)
      })
      .catch((e: unknown) => live && setError(failure(e, t('pushPreferences.failed'))))
    return () => {
      live = false
    }
  }, [load, enabledHere, t])

  const toggleDevice = async (on: boolean) => {
    setBusy(true)
    setError(null)
    setDone(null)
    try {
      if (on) {
        const outcome = await enable()
        if (outcome === 'enabled') {
          setHere(true)
          setDone(t('pushPreferences.deviceOn'))
        } else {
          setError(t(`pushPreferences.${outcome}`))
        }
      } else {
        await disable()
        setHere(false)
        setDone(t('pushPreferences.deviceOff'))
      }
    } catch (e) {
      setError(failure(e, t('pushPreferences.failed')))
    } finally {
      setBusy(false)
    }
  }

  const toggle = async (template: Template, on: boolean) => {
    setBusy(true)
    setError(null)
    setDone(null)
    try {
      await save(template.template!, on)
      setSettings((current) => current && {
        ...current,
        templates: current.templates?.map((item) => item.template === template.template ? { ...item, subscribed: on } : item),
      })
      const name = template.name ?? template.template
      setDone(on ? t('pushPreferences.on', { name }) : t('pushPreferences.off', { name }))
    } catch (e) {
      setError(failure(e, t('pushPreferences.failed')))
    } finally {
      setBusy(false)
    }
  }

  if (!settings && !error) return <Spinner />
  const availability = settings ? pushAvailability(settings, supported, native) : supported() ? 'available'
    : 'unsupported'
  const unavailable = availability === 'off' ? t('pushPreferences.disabled')
    : availability === 'unsupported' ? t('pushPreferences.unsupported') : null
  if (unavailable && whenUnavailable === 'hide') return null
  return (
    <div className={cn('flex flex-col gap-4', className)} data-testid="push-preferences">
      <p className="text-muted-foreground text-sm">{t('pushPreferences.hint')}</p>
      {done && <Outcome ok testId="push-preferences-state">{done}</Outcome>}
      {error && <AuthError message={error} testId="push-preferences-error" />}
      {unavailable && (
        <p className="text-muted-foreground text-sm" data-testid="push-preferences-unavailable">{unavailable}</p>
      )}
      {settings && !unavailable && (
        <>
          <div className="flex items-center justify-between gap-4 rounded-md border p-3">
            <Label htmlFor={deviceId} className="font-normal">{t('pushPreferences.device')}</Label>
            <Switch id={deviceId} checked={here} disabled={busy} onCheckedChange={(on) => void toggleDevice(on)}
              data-testid="push-device" />
          </div>
          {(settings.templates?.length ?? 0) > 0 && (
            <ul className="divide-border flex flex-col divide-y rounded-md border" aria-label={t('pushPreferences.list')}
              data-testid="push-preferences-list">
              {settings.templates!.map((template) => {
                const id = `${listId}-${template.template}`
                return (
                  <li key={template.template} className="flex items-center justify-between gap-4 p-3"
                    data-testid="push-preference">
                    <Label htmlFor={id} className="font-normal">{template.name ?? template.template}</Label>
                    <Switch id={id} checked={template.subscribed ?? true} disabled={busy}
                      onCheckedChange={(on) => void toggle(template, on)} data-testid={`push-preference-${template.template}`} />
                  </li>
                )
              })}
            </ul>
          )}
        </>
      )}
    </div>
  )
}
