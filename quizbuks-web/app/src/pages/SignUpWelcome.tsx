import { entryInfo } from '@jabiz/client'
import { Alert, AlertDescription, Button, Checkbox, cn, Input, Label, PasswordInput, type SignUpStep } from '@jabiz/ui'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useId, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { PLATFORM_GATES_QUERY, readPlatformGates, welcomeNext } from '../become/api'
import { browserHints, guessCountry } from '../country'
import { Loading, RowPlaceholder } from '../frame/Placeholder'
import { APP } from '../messages'
import { readCurrencies, saveProfile } from '../qb/api'
import { CONSENTS_QUERY, LegalLink } from '../qb/ConsentGate'
import { readLegal, readPublicCountries, serverNow } from '../qb/legal'
import { QB } from '../qb/messages'
import { BASE } from '../qb/router'
import { forgetShareNext, shareNext } from '../share/share'
import './account/messages'
import { LocationFields } from './location/LocationFields'
import { currencyFor, PROFILE_QUERY, START_BUTTON } from './ProfileForm'

/*
 * Where the page goes once the account the link opened is signed in and its profile saved: the welcome step's own
 * next page (a share link's publication, "先成为学者" while the scholar gate wants it, else home), taken once by the
 * mail link page's `onSignedIn`. Null when nothing was saved here (the link's own path then).
 */
let welcomeTarget: string | null = null

/** The welcome step's next page, once, for a link to the app's root; the link's own path otherwise. */
export function afterSignUp(to: string): string {
  const target = welcomeTarget
  welcomeTarget = null
  const root = BASE.endsWith('/') ? BASE : `${BASE}/`
  return target && (to === root || to === root.slice(0, -1) || to === '/') ? target : to
}

/**
 * The texts one agrees to on the welcome step (as `TermsAgreement` reads them, but anonymously: no account yet). At the
 * server's time, this very second, not to the minute as the legal pages read them: the save accepts only the versions
 * in effect when the server checks it, and a version that took effect seconds ago would otherwise be missing here
 * (no checkbox, then `QB_TERMS_REQUIRED`) or older (`QB_TERMS_OUTDATED`) for the rest of that minute.
 */
async function readTermsInEffect(): Promise<{ termsVersionNo: number | null; privacyVersionNo: number | null }> {
  const at = new Date(serverNow()).toISOString()
  const [terms, privacy] = await Promise.all([readLegal('TERMS_APP', at), readLegal('PRIVACY', at)])
  return { termsVersionNo: terms?.versionNo ?? null, privacyVersionNo: privacy?.versionNo ?? null }
}

/**
 * Board ㉟b where a new address's sign-up link opens (T3; platform 17zz46, decision D91): the welcome step is the last
 * step of signing up, so the name is asked once. The sentence, the name, where one lives (㉟c ㉟d), the texts in effect
 * and "开始", as the signed-in welcome page draws them; "欢迎" is the page's title (`signUpTitle`). "开始" opens the
 * account with the name, then saves the profile with the session (`QB_PROFILE_SAVE`). Should that fail, the signed-in
 * welcome page asks again, the name filled in from the account.
 *
 * Board ㉟b2 (requester 2026-12-22; platform 17zz66, decision D101): where the entry asks for it (`sign-up-password`),
 * the step also sets the password, one field with the show toggle under where one lives; its length is checked on
 * "开始" against the platform's minimum, and the error line keeps its place whether shown or not. Sign-ups through an
 * identity provider never come here (the signed-in welcome page, ㉟b, asks no password).
 */
export function SignUpWelcome({ step }: { step: SignUpStep }) {
  const { t } = useTranslation(APP)
  const { t: tQb } = useTranslation(QB)
  const id = useId()
  const queryClient = useQueryClient()
  const countries = useQuery({ queryKey: ['qb', 'public', 'countries'], queryFn: readPublicCountries,
    staleTime: Infinity })
  const terms = useQuery({ queryKey: ['qb', 'public', 'terms-in-effect'], queryFn: readTermsInEffect })
  // Whether the step asks for the password, known before the form draws so that the field never pops in: the step's
  // own rule, or the entry's (the step may get it a moment later).
  const entry = useQuery({ queryKey: ['qb', 'entry'], queryFn: () => entryInfo(), staleTime: Infinity })
  const [password, setPassword] = useState('')
  const [passwordError, setPasswordError] = useState<string | null>(null)
  const [displayName, setDisplayName] = useState('')
  const [countryCode, setCountryCode] = useState<string | null>(null)
  const [city, setCity] = useState('')
  const [acceptTerms, setAcceptTerms] = useState(false)
  const [busy, setBusy] = useState(false)

  if (countries.error || terms.error || entry.error) {
    return <p className="text-destructive text-sm" role="alert" data-testid="profile-load-error">{tQb('failed')}</p>
  }
  if (!countries.data || !terms.data || !entry.data) {
    return <Loading data-testid="profile-loading"><RowPlaceholder count={4} /></Loading>
  }
  const versions = terms.data
  // The platform's minimum (`jabiz.security.password.min-length`), never one of the page's own.
  const minLength = entry.data.passwordMinLength
  const passwordRule = step.password ?? (entry.data.signUpPassword && minLength !== undefined
    ? { minLength } : undefined)
  const asksTerms = versions.termsVersionNo !== null || versions.privacyVersionNo !== null
  // The guess as the signed-in page makes it, until one is chosen.
  const { languages, timeZone } = browserHints()
  const shownCountry = countryCode ?? guessCountry(languages, timeZone, new Set(countries.data.map((c) => c.code)))

  const save = async () => {
    const currencies = (await readCurrencies()).map((c) => c.code)
    await saveProfile({
      displayName: displayName.trim(),
      countryCode: shownCountry ?? '',
      city: city.trim() === '' ? null : city.trim(),
      preferredCurrency: currencyFor(null, shownCountry, currencies),
      baseRevision: null,
      ...(asksTerms ? { acceptTerms, ...versions } : {}),
    })
    await queryClient.invalidateQueries({ queryKey: CONSENTS_QUERY })
    await queryClient.invalidateQueries({ queryKey: PROFILE_QUERY })
    const next = shareNext()
    forgetShareNext()
    const gates = next ? null : await queryClient.fetchQuery({ queryKey: PLATFORM_GATES_QUERY,
      queryFn: readPlatformGates }).catch(() => null)
    welcomeTarget = welcomeNext(next, gates)
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (passwordRule) {
      // Characters as the server counts them (code points).
      const length = [...password].length
      if (length < passwordRule.minLength) {
        setPasswordError(t('set.welcome.passwordShort', { count: passwordRule.minLength, length }))
        return
      }
    }
    setPasswordError(null)
    setBusy(true)
    try {
      await step.complete(displayName.trim(), save, passwordRule ? password : undefined)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form noValidate onSubmit={(event) => void submit(event)} className="flex flex-col" data-testid="welcome">
      <p className="text-muted-foreground text-[15px] leading-relaxed" data-testid="welcome-intro">
        {t(passwordRule ? 'set.welcome.introPassword' : 'set.welcome.intro')}
      </p>
      <div className="flex flex-col gap-1.5 pt-4 pb-[18px]">
        <Label htmlFor={`${id}-name`} className="text-[15px] font-bold">{t('set.profile.name')}</Label>
        <Input id={`${id}-name`} value={displayName} required maxLength={100} autoComplete="nickname" className="h-11"
          aria-describedby={`${id}-name-hint`} data-testid="profile-name"
          onChange={(event) => setDisplayName(event.target.value)} />
        <span id={`${id}-name-hint`} className="text-muted-foreground text-[13px]" data-testid="profile-name-hint">
          {t('set.welcome.nameHint')}
        </span>
      </div>
      <LocationFields countries={countries.data} countryCode={shownCountry} onCountry={setCountryCode}
        city={city} onCity={setCity} />
      {passwordRule && (
        <div className="flex flex-col gap-1.5 pt-[18px]" data-testid="welcome-password">
          <Label htmlFor={`${id}-password`} className="text-[15px] font-bold">{t('set.welcome.password')}</Label>
          <PasswordInput id={`${id}-password`} value={password} autoComplete="new-password" className="h-11"
            aria-invalid={passwordError ? true : undefined}
            aria-describedby={`${id}-password-hint ${id}-password-error`} data-testid="welcome-password-input"
            onChange={(event) => {
              setPassword(event.target.value)
              setPasswordError(null)
            }} />
          <span id={`${id}-password-hint`} className="text-muted-foreground text-[13px] leading-snug"
            data-testid="welcome-password-hint">
            {t('set.welcome.passwordHint', { count: passwordRule.minLength })}
          </span>
          {/* Always in place, one line high: showing the error moves nothing (no layout jump). */}
          <span id={`${id}-password-error`} role="alert" data-testid="welcome-password-error"
            className={cn('text-destructive min-h-[18px] text-[13px] leading-[18px]', !passwordError && 'invisible')}>
            {passwordError ?? ''}
          </span>
        </div>
      )}
      <div className="mt-6 flex flex-col gap-3" data-testid="profile-bar">
        {step.error && (
          <Alert variant="destructive" data-testid="profile-error">
            <AlertDescription>{step.error}</AlertDescription>
          </Alert>
        )}
        {asksTerms && (
          <div className="flex items-start gap-2.5 text-sm leading-normal">
            <Checkbox id={`${id}-terms`} checked={acceptTerms} className="mt-0.5 size-[22px] rounded-md"
              data-testid="profile-terms" onCheckedChange={(value) => setAcceptTerms(value === true)} />
            <span>
              <Label htmlFor={`${id}-terms`} className="inline font-normal">{t('set.welcome.agree')}</Label>{' '}
              <LegalLink kind="TERMS_APP" />{` ${t('set.welcome.and')} `}<LegalLink kind="PRIVACY" />
            </span>
          </div>
        )}
        <Button type="submit" className={cn('h-12 w-full rounded-full text-base font-bold', START_BUTTON)}
          disabled={busy || !shownCountry || !displayName.trim() || (asksTerms && !acceptTerms)}
          aria-busy={busy || undefined} data-testid="profile-save">
          {t('set.welcome.start')}
        </Button>
      </div>
    </form>
  )
}
