import { ApiError, i18n, useAuth } from '@jabiz/client'
import { Alert, AlertDescription, Button, cn, Input, Label } from '@jabiz/ui'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CircleCheck, MailWarning } from 'lucide-react'
import { useId, useState, type FormEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Loading, RowPlaceholder } from '../frame/Placeholder'
import { browserHints, currencyOf, guessCountry } from '../country'
import { APP } from '../messages'
import { readMyAnswers, readMyPostalKey, readQuestions, saveMyAnswers, type Criterion } from '../qb/audience'
import { readCountries, readCurrencies, saveProfile, type Country, type Profile, type ProfileOutput } from '../qb/api'
import { CONSENTS_QUERY, useMyConsents } from '../qb/ConsentGate'
import { CODE, LEGAL } from '../qb/ids'
import { QB } from '../qb/messages'
import { postalCode, postalKey, postalText } from '../qb/postal'
import { fieldProblem, generalProblem, problemText } from '../qb/problems'
import { acceptedVersions } from '../qb/TermsAgreement'
import './account/messages'
import { LocationFields } from './location/LocationFields'
import { ANSWERS_QUERY, detailsOf, DetailsFields, QUESTIONS_QUERY, sameDetails, toAnswers, type DetailsValues } from './ProfileDetails'
import { WelcomeAgree } from './WelcomeAgree'

/** The query of the caller's profile, which the routes read too. */
export const PROFILE_QUERY = ['qb', 'profile'] as const

/** The query of the caller's own postal code. */
export const POSTAL_QUERY = ['qb', 'profile', 'postal'] as const

const FIELDS = ['displayName', 'countryCode', 'city', 'postalCode', 'preferredCurrency', 'acceptTerms'] as const

/** The bar at the bottom of the page that holds the button (㉗ ㉟b), above the bottom menu where there is one. */
/** ㉟b's 开始 and ㉗'s 保存: solid like every other primary button of the app (black; a light pill in the dark appearance). */
export const START_BUTTON = 'bg-foreground text-background hover:bg-foreground/90'

export const BOTTOM_BAR = 'bg-background border-border sticky z-10 -mx-4 mt-6 flex flex-col gap-3 border-t px-4 pt-3 pb-6'

/**
 * Says the address is not verified yet: QuizBuks writes need it (D-Q2-1), so the form cannot be saved. After following
 * the mailed link elsewhere, "I have verified it" asks for new tokens, which then say so.
 */
function VerifyFirst() {
  const { t } = useTranslation(QB)
  const { refreshSession, emailVerified } = useAuth()
  const [checked, setChecked] = useState(false)
  if (emailVerified) return null
  return (
    <Alert variant="warning" data-testid="profile-verify-first">
      <MailWarning aria-hidden />
      <AlertDescription className="text-current flex flex-col items-start gap-2">
        <span>{checked ? t('stillUnverified') : t('verifyFirst')}</span>
        <Button variant="outline" size="sm" data-testid="profile-check-verified"
          onClick={() => void refreshSession({ force: true }).then(() => setChecked(true))}>
          {t('checkAgain')}
        </Button>
      </AlertDescription>
    </Alert>
  )
}

/** A name from an address: the part before the @, at most the profile's length. */
export function nameFromEmail(email: string | null | undefined): string {
  const local = (email ?? '').split('@')[0]?.trim() ?? ''
  return local.slice(0, 100)
}

/**
 * The currency to save with a country (the profile shows none since Q121f: board ㉜ has it): the one chosen stays, unless
 * it was the old country's own, which then follows the new country (the requester's approval, 2026-12-03).
 */
export function currencyFor(profile: Profile | null, countryCode: string | null, offered: readonly string[]): string {
  const now = profile?.preferredCurrency
  if (!now) return currencyOf(countryCode, offered)
  if (countryCode !== profile?.countryCode && now === currencyOf(profile?.countryCode ?? null, offered)) {
    return currencyOf(countryCode, offered)
  }
  return now
}

/**
 * A taker's profile (U-02 – U-04, U-70; `QB_PROFILE_SAVE`), as board ㉗ (`mode="profile"`) and board ㉟b
 * (`mode="welcome"`) draw it: the name with what it is for, where they live (`LocationFields`, the boards ㉟c ㉟d
 * rising from it), and the button in a bar at the bottom. The first save completes registration (the welcome page,
 * which also accepts the texts in effect in one line, Q7-3); later ones edit it, refused when somebody changed it
 * meanwhile. On the profile the details for matching follow (Q47, `QB_PROFILE_ATTRIBUTES_SAVE`) and `children` (the
 * answers to Sponsors' questions, ㉗b), and its one "Save" runs both processes, the second only when something of it
 * changed; when only the first went through the page says so (the requester's approval of the plan, 2026-12-03).
 */
export function ProfileForm({ profile, mode, onSaved, children }: {
  profile: Profile | null
  mode: 'profile' | 'welcome'
  onSaved?: (output: ProfileOutput) => void
  children?: ReactNode
}) {
  const countries = useQuery({ queryKey: ['qb', 'countries'], queryFn: readCountries, staleTime: Infinity })
  const currencies = useQuery({ queryKey: ['qb', 'currencies', i18n.language], queryFn: readCurrencies })
  const questions = useQuery({ queryKey: QUESTIONS_QUERY, queryFn: readQuestions, enabled: mode === 'profile' })
  const answers = useQuery({ queryKey: ANSWERS_QUERY, queryFn: () => readMyAnswers(questions.data!),
    enabled: mode === 'profile' && questions.data !== undefined })
  const postal = useQuery({ queryKey: POSTAL_QUERY, queryFn: readMyPostalKey, enabled: mode === 'profile' })
  const { t } = useTranslation(QB)
  const failed = countries.error ?? currencies.error ?? (mode === 'profile' ? questions.error ?? answers.error ?? postal.error : null)
  if (failed) {
    return <p className="text-destructive text-sm" role="alert" data-testid="profile-load-error">{problemText(failed) || t('failed')}</p>
  }
  if (!countries.data || !currencies.data || (mode === 'profile' && (!questions.data || !answers.data || postal.data === undefined))) {
    return <Loading data-testid="profile-loading"><RowPlaceholder count={4} /></Loading>
  }
  return <ProfileFields profile={profile} countries={countries.data} currencies={currencies.data.map((c) => c.code)}
    questions={questions.data ?? []} details={mode === 'profile' ? detailsOf(questions.data ?? [], answers.data ?? []) : null} mode={mode}
    savedPostal={postal.data ? postalText(postal.data) : ''} onSaved={onSaved}>
    {children}
  </ProfileFields>
}

function ProfileFields({ profile, countries, currencies, questions, details: savedDetails, savedPostal, mode, onSaved, children }: {
  profile: Profile | null
  countries: Country[]
  currencies: string[]
  /** What the profile asks for matching; its values are `details` (none on the welcome page). */
  questions: readonly Criterion[]
  details: DetailsValues | null
  savedPostal: string
  mode: 'profile' | 'welcome'
  onSaved?: (output: ProfileOutput) => void
  children?: ReactNode
}) {
  const { t } = useTranslation(APP)
  const { displayName: signedUpAs, emailVerified } = useAuth()
  const queryClient = useQueryClient()
  const id = useId()
  const welcome = mode === 'welcome'
  // Never the address itself as a name (an account a mailed link opened has none other): it would be shown to
  // Sponsors. Without a name signed up with, the field starts empty and must be filled (board ㉟b shows it always).
  const [displayName, setDisplayName] = useState(() => profile?.displayName
    || (signedUpAs && !signedUpAs.includes('@') ? signedUpAs : ''))
  const [countryCode, setCountryCode] = useState<string | null>(() => {
    if (profile?.countryCode) return profile.countryCode
    const { languages, timeZone } = browserHints()
    return guessCountry(languages, timeZone, new Set(countries.map((c) => c.code)))
  })
  const [city, setCity] = useState(() => profile?.city ?? '')
  const [postal, setPostal] = useState(savedPostal)
  const [details, setDetails] = useState<DetailsValues | null>(savedDetails)
  const [savedAs, setSavedAs] = useState(savedDetails)
  const [outcome, setOutcome] = useState<'saved' | 'partial' | null>(null)
  const [acceptTerms, setAcceptTerms] = useState(false)
  // The texts in effect, accepted with the first save (none in effect: nothing to accept).
  const terms = useMyConsents(LEGAL.appKinds, welcome && emailVerified)
  const asksTerms = welcome && (terms.data?.length ?? 0) > 0

  const save = useMutation({
    mutationFn: async (sent: string) => {
      const output = await saveProfile({
        displayName: displayName.trim(),
        countryCode: countryCode ?? '',
        city: city.trim() === '' ? null : city.trim(),
        preferredCurrency: currencyFor(profile, countryCode, currencies),
        baseRevision: profile?.revision ?? null,
        ...(welcome ? {} : { postalCode: postalCode(countryCode, sent) }),
        ...(asksTerms ? { acceptTerms, ...acceptedVersions(terms.data) } : {}),
      })
      // The consents first: once the profile is complete, the prompt reads them, and must not see the old ones.
      await queryClient.invalidateQueries({ queryKey: CONSENTS_QUERY })
      await queryClient.invalidateQueries({ queryKey: PROFILE_QUERY })
      if (!welcome) {
        // The next visit starts from it; what the taker can answer follows it.
        queryClient.setQueryData(POSTAL_QUERY, postalKey(countryCode ?? '', postal))
        if (postal !== savedPostal) {
          await Promise.all([['qb', 'feed'], ['qb', 'publication']].map((queryKey) =>
            queryClient.invalidateQueries({ queryKey })))
        }
      }
      if (details && savedAs && !sameDetails(questions, details, savedAs)) {
        try {
          await saveMyAnswers(toAnswers(questions, details))
        } catch {
          return { output, partial: true }
        }
        setSavedAs(details)
        // What the taker can answer follows what they told (Q47): the feed and the pages read it again.
        await Promise.all([ANSWERS_QUERY, ['qb', 'feed'], ['qb', 'publication']].map((queryKey) =>
          queryClient.invalidateQueries({ queryKey })))
      }
      return { output, partial: false }
    },
    onSuccess: ({ output, partial }) => {
      setOutcome(partial ? 'partial' : 'saved')
      onSaved?.(output)
    },
    // A text changed meanwhile: read it again, and the agreement with it.
    onError: (error) => {
      if (error instanceof ApiError && error.violations.some((v) => v.ruleCode === CODE.termsOutdated)) {
        setAcceptTerms(false)
        void queryClient.invalidateQueries({ queryKey: CONSENTS_QUERY })
      }
    },
  })

  const submit = (event: FormEvent) => {
    event.preventDefault()
    setOutcome(null)
    save.mutate(postal)
  }
  const problem = (field: string) => fieldProblem(save.error, field)
  const general = generalProblem(save.error, FIELDS)
  const edit = <V,>(set: (value: V) => void) => (value: V) => {
    setOutcome(null)
    set(value)
  }

  return (
    <form noValidate onSubmit={submit} className={cn('flex flex-col', welcome && 'flex-1')} data-testid="profile-form">
      <VerifyFirst />
      <div className="flex flex-col gap-1.5 pt-4 pb-[18px]">
        <Label htmlFor={`${id}-name`} className="text-[15px] font-bold">{t('set.profile.name')}</Label>
        <Input id={`${id}-name`} value={displayName} required maxLength={100} autoComplete="nickname" className="h-11"
          aria-invalid={problem('displayName') ? true : undefined}
          aria-describedby={`${id}-name-hint${problem('displayName') ? ` ${id}-name-error` : ''}`}
          data-testid="profile-name" onChange={(event) => edit(setDisplayName)(event.target.value)} />
        <span id={`${id}-name-hint`} className="text-muted-foreground text-[13px]" data-testid="profile-name-hint">
          {welcome ? t('set.welcome.nameHint') : t('set.profile.nameHint')}
        </span>
        {problem('displayName') && (
          <p id={`${id}-name-error`} className="text-destructive text-sm">{problem('displayName')}</p>
        )}
      </div>
      <LocationFields countries={countries} countryCode={countryCode} onCountry={edit(setCountryCode)}
        city={city} onCity={edit(setCity)} countryError={problem('countryCode')} cityError={problem('city')}
        postal={welcome ? undefined : { value: postal, onChange: edit(setPostal), 
          // Of the code sent, not of another given since (the city may have cleared it).
          error: save.variables === postal ? problem('postalCode') : undefined }} />
      {details && (
        <>
          <div aria-hidden className="bg-border mt-[18px] h-px" />
          <DetailsFields questions={questions} values={details} onChange={edit(setDetails)} />
        </>
      )}
      {children}
      {/* Board ㉟b: on a short page the bar still stands at the bottom of the screen (`mt-auto` in a page as tall as it). */}
      <div className={cn(BOTTOM_BAR, welcome ? 'bottom-0 mt-auto'
        : 'bottom-[calc(var(--bottom-bar-height)+env(safe-area-inset-bottom))] md:bottom-0')} data-testid="profile-bar">
        {general && (
          <Alert variant="destructive" data-testid="profile-error">
            <AlertDescription>{general}</AlertDescription>
          </Alert>
        )}
        {outcome && !save.isPending && (
          <p role="status" className={cn('flex items-center gap-2 text-sm', outcome === 'saved' ? 'text-success' : 'text-destructive')}
            data-testid={outcome === 'saved' ? 'profile-saved' : 'profile-partial'}>
            {outcome === 'saved' && <CircleCheck aria-hidden className="size-4" />}
            {outcome === 'saved' ? t('set.profile.saved') : t('set.profile.partial')}
          </p>
        )}
        {asksTerms && (
          <WelcomeAgree id={`${id}-terms`} checked={acceptTerms} invalid={!!problem('acceptTerms')}
            onChange={(value) => edit(setAcceptTerms)(value)} />
        )}
        {problem('acceptTerms') && <p className="text-destructive text-sm">{problem('acceptTerms')}</p>}
        <Button type="submit" className={cn('h-12 w-full rounded-full text-base font-bold', START_BUTTON)}
          disabled={save.isPending || !emailVerified || !countryCode || !displayName.trim()
            || (welcome && terms.isPending && emailVerified) || (asksTerms && !acceptTerms)}
          aria-busy={save.isPending || undefined} data-testid="profile-save">
          {welcome ? t('set.welcome.start') : t('set.profile.save')}
        </Button>
      </div>
    </form>
  )
}
