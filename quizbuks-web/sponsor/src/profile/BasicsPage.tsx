import { ApiError, formatDateTime, uploadFile, useAuth } from '@jabiz/client'
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Checkbox,
  FileUpload,
  Input,
  Label,
  PageState,
  Textarea,
} from '@jabiz/ui'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { CircleCheck } from 'lucide-react'
import { useId, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { neutralName } from '../content/api'
import { parseStoredTranslations, TextTranslationsFields, type TextsByLanguage } from '../content/TextTranslationsFields'
import { takeApplyDraft } from './transfer'
import { SPONSOR } from '../messages'
import { ShownAt } from '../content/ShownAt'
import { applyAsSponsor, CONTENT_LANGUAGES, saveSponsorProfile, type ContentLanguage, type Sponsor,
  type SponsorOutput } from '../qb/api'
import { claimSource, remembered } from '../trial/claim'
import { FileImage } from '../qb/FileImage'
import { CONSENTS_QUERY, useMyConsents } from '../qb/ConsentGate'
import { CODE, FILE_POLICY, LEGAL } from '../qb/ids'
import { QB } from '../qb/messages'
import { fieldProblem, generalProblem } from '../qb/problems'
import { TermsAgreement, acceptedVersions } from '../qb/TermsAgreement'

import { SPONSOR_QUERY, useMySponsor } from './api'
import { ProfileColumns } from './ProfileLayout'
import { Bar, Block, FieldsPlaceholder, Loading } from '../shell/Placeholder'

const FIELDS = ['displayName', 'company', 'intro', 'avatar', 'acceptTerms'] as const
/** `AccountLimits.INTRO_LENGTH`: the shop page's "About us" too (Q65b). */
const INTRO_LENGTH = 5_000
const AVATAR_TYPES = 'image/jpeg,image/png'
const AVATAR_BYTES = 2 * 1024 * 1024

/** Where the onboarding stands: not applied, in review, approved or sent back with the reviewer's reason. */
function OnboardingStatus({ sponsor }: { sponsor: Sponsor | null }) {
  const { t } = useTranslation(SPONSOR)
  const status = sponsor?.reviewStatus ?? 'NONE'
  const variant = status === 'APPROVED' ? 'success' : status === 'REJECTED' ? 'destructive' : 'secondary'
  return (
    <div className="flex flex-col gap-2" data-testid="onboarding-status" data-status={status}>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-muted-foreground">{t('onboarding.statusLabel')}</span>
        <Badge variant={variant}>{t(`onboarding.status.${status}`)}</Badge>
        {status === 'PENDING' && sponsor?.submittedAt && (
          <span className="text-muted-foreground">
            {t('onboarding.submittedAt', { time: formatDateTime(sponsor.submittedAt) })}
          </span>
        )}
        {status === 'APPROVED' && sponsor?.approvedAt && (
          <span className="text-muted-foreground">
            {t('onboarding.approvedAt', { time: formatDateTime(sponsor.approvedAt) })}
          </span>
        )}
      </div>
      {status === 'REJECTED' && sponsor?.rejectReason && (
        <Alert variant="destructive" data-testid="onboarding-reject-reason">
          <AlertTitle>{t('onboarding.rejectReason')}</AlertTitle>
          <AlertDescription className="whitespace-pre-wrap">{sponsor.rejectReason}</AlertDescription>
        </Alert>
      )}
    </div>
  )
}

/**
 * The basic profile (Q79, the hub's "Basics"; before, the first section of the one-page sponsor profile, Q65b): the
 * onboarding (M-01, M-03, P-09; D-Q2-3): name, company, introduction (Markdown) and a logo. Before approval, saving
 * applies (`QB_SPONSOR_APPLY`, with the terms accepted; applying again while in review replaces the request); after
 * approval it changes the profile without a review (`QB_SPONSOR_PROFILE_SAVE`). The shop page is the hub's next
 * section; it shows this profile's logo and introduction.
 */
export function BasicsPage() {
  const { t } = useTranslation(SPONSOR)
  const { t: tQb } = useTranslation(QB)
  const sponsor = useMySponsor()
  return (
    <section className="flex flex-col gap-4" aria-labelledby="onboarding-title" data-testid="onboarding">
      <div className="flex flex-col gap-1">
        <h2 id="onboarding-title" className="text-xl font-semibold">{t('onboarding.basicTitle')}</h2>
        <p className="text-muted-foreground text-sm">{t('onboarding.intro')}</p>
      </div>
      {sponsor.isPending && (
        <Loading data-testid="basics-placeholder">
          <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
            <div className="flex flex-col gap-4">
              <Block className="h-14 w-full rounded-lg" />
              <FieldsPlaceholder fields={4} tall />
            </div>
            <div className="bg-card flex flex-col gap-3 rounded-xl border p-6">
              <Bar width="60%" className="h-4" />
              <Bar width="90%" className="h-3" />
              <Bar width="80%" className="h-3" />
              <Bar width="70%" className="h-3" />
            </div>
          </div>
        </Loading>
      )}
      {sponsor.isError && <PageState kind="error" description={tQb('failed')} />}
      {sponsor.isSuccess && (
        <ProfileColumns aside={<BasicsAside />}>
          <div className="flex flex-col gap-4" data-testid="onboarding-basic">
            <OnboardingStatus sponsor={sponsor.data} />
            <OnboardingForm sponsor={sponsor.data} />
          </div>
        </ProfileColumns>
      )}
    </section>
  )
}

/** What the review looks at and where the profile shows (D-Q79-5). */
function BasicsAside() {
  const { t } = useTranslation(SPONSOR)
  return (
    <Card data-testid="profile-basics-aside">
      <CardHeader>
        <CardTitle className="text-base">{t('profile.aside.basics.title')}</CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="text-muted-foreground flex flex-col gap-2 text-sm">
          {(['review', 'shown', 'logo'] as const).map((key) => <li key={key}>{t(`profile.aside.basics.${key}`)}</li>)}
        </ul>
      </CardContent>
    </Card>
  )
}

function OnboardingForm({ sponsor }: { sponsor: Sponsor | null }) {
  const { t } = useTranslation(SPONSOR)
  const { t: tQb } = useTranslation(QB)
  const { displayName: signedUpAs } = useAuth()
  const queryClient = useQueryClient()
  const id = useId()
  const approved = sponsor?.reviewStatus === 'APPROVED'
  // Q100 (D-Q100-3): the basics of an imported profile package fill the application, which the sponsor sends.
  const [draft] = useState(() => (sponsor?.reviewStatus === 'APPROVED' || sponsor?.reviewStatus === 'PENDING' ? null
    : takeApplyDraft()))
  const [displayName, setDisplayName] = useState(() => draft?.contactName || sponsor?.contactName || signedUpAs || '')
  const [company, setCompany] = useState(() => draft?.company || sponsor?.company || '')
  const [intro, setIntro] = useState(() => draft?.intro || sponsor?.intro || '')
  // Q73c: the introduction in other languages (optional), those chosen, and those confirmed after a change of it.
  const storedIntro = parseStoredTranslations(sponsor?.introTranslations)
  const [introLanguages, setIntroLanguages] = useState<ContentLanguage[]>(
    () => Object.keys(draft?.introTranslations ?? storedIntro.texts) as ContentLanguage[])
  const [introTranslations, setIntroTranslations] = useState<TextsByLanguage>(
    () => draft?.introTranslations ?? storedIntro.texts)
  const [introConfirmed, setIntroConfirmed] = useState<string[]>([])
  const translatedIntro = introLanguages.length > 0 || Object.keys(storedIntro.texts).length > 0
  const [avatar, setAvatar] = useState<string | null>(() => sponsor?.avatar ?? null)
  const [acceptTerms, setAcceptTerms] = useState(false)
  const [done, setDone] = useState<string | null>(null)
  // The texts in effect, accepted with the application (Q7b); none in effect: the terms box alone.
  const terms = useMyConsents(LEGAL.sponsorKinds, !approved)

  const save = useMutation({
    mutationFn: () => {
      const input = {
        displayName: displayName.trim(),
        company: company.trim(),
        intro: intro.trim() === '' ? null : intro,
        avatar,
        baseRevision: sponsor?.revision ?? null,
        ...(translatedIntro ? { introTranslations: Object.fromEntries(introLanguages.map((l) =>
          [l, introTranslations[l] ?? {}])), introConfirmed } : {}),
      }
      return approved ? saveSponsorProfile(input)
        : applyAsSponsor({ ...input, acceptTerms, ...acceptedVersions(terms.data), trialKey: remembered() })
    },
    onSuccess: async (output: SponsorOutput) => {
      setDone(approved ? t('onboarding.saved')
        : output.reviewStatus === 'APPROVED' ? t('onboarding.approvedNow') : t('onboarding.applied'))
      setAcceptTerms(false)
      // Q48d: the prospecting trial the sponsor came by, if any (once their onboarding exists).
      void claimSource()
      // The consents first: once the application is there, the prompt reads them, and must not see the old ones.
      await queryClient.invalidateQueries({ queryKey: CONSENTS_QUERY })
      await queryClient.invalidateQueries({ queryKey: SPONSOR_QUERY })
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
    setDone(null)
    save.mutate()
  }
  const problem = (field: string) => fieldProblem(save.error, field)
  // A field's refusal is tied to it (aria-describedby, with its hint when it has one) and marks it invalid.
  const errorId = (field: string) => `${id}-${field}-error`
  const describedBy = (field: string, hint?: string) =>
    [hint, problem(field) ? errorId(field) : undefined].filter(Boolean).join(' ') || undefined
  const invalid = (field: string) => (problem(field) ? true : undefined)
  const errorOf = (field: string) => problem(field)
    && <p id={errorId(field)} className="text-destructive text-sm">{problem(field)}</p>
  const general = generalProblem(save.error, [...FIELDS, ...introLanguages.map((l) => `translations.${l}.intro`)])
  const label = approved ? t('onboarding.save') : sponsor ? t('onboarding.applyAgain') : t('onboarding.apply')

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-4" data-testid="onboarding-form">
      <Card>
      <CardHeader>
        <CardTitle className="text-base">{t('profile.basics.identity')}</CardTitle>
        <CardDescription>{t('profile.basics.identityHint')}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Label htmlFor={`${id}-name`}>{t('onboarding.displayName')}</Label>
        <Input id={`${id}-name`} value={displayName} required maxLength={100} autoComplete="name"
          aria-invalid={invalid('displayName')} aria-describedby={describedBy('displayName')}
          data-testid="onboarding-name" onChange={(event) => setDisplayName(event.target.value)} />
        {errorOf('displayName')}
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor={`${id}-company`}>{t('onboarding.company')}</Label>
        <Input id={`${id}-company`} value={company} required maxLength={100} autoComplete="organization"
          aria-invalid={invalid('company')} aria-describedby={describedBy('company')}
          data-testid="onboarding-company" onChange={(event) => setCompany(event.target.value)} />
        {errorOf('company')}
      </div>
      </CardContent>
      </Card>
      <Card>
      <CardHeader>
        <CardTitle className="text-base">{t('profile.basics.story')}</CardTitle>
        <CardDescription>{t('profile.basics.storyHint')}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Label htmlFor={`${id}-intro`}>{t('onboarding.intro2')}</Label>
        <Textarea id={`${id}-intro`} value={intro} rows={6} maxLength={INTRO_LENGTH}
          aria-describedby={describedBy('intro', `${id}-intro-hint`)} aria-invalid={invalid('intro')}
          data-testid="onboarding-intro" onChange={(event) => setIntro(event.target.value)} />
        <p id={`${id}-intro-hint`} className="text-muted-foreground text-sm">{t('onboarding.introHint')}</p>
        {errorOf('intro')}
        <ShownAt field="sponsorIntro" />
      </div>
      {intro.trim() !== '' && (
        <fieldset className="flex flex-col gap-2" data-testid="onboarding-intro-languages">
          <legend className="text-sm font-medium">{t('pageLanguages.intro')}</legend>
          <p className="text-muted-foreground text-sm">{t('pageLanguages.introHint')}</p>
          <div className="flex flex-wrap gap-4">
            {CONTENT_LANGUAGES.map((language) => (
              <div key={language} className="flex items-center gap-2">
                <Checkbox id={`${id}-intro-${language}`} checked={introLanguages.includes(language)}
                  data-testid={`onboarding-intro-language-${language}`}
                  onCheckedChange={(checked) => setIntroLanguages((all) => checked === true
                    ? [...all.filter((l) => l !== language), language] : all.filter((l) => l !== language))} />
                <Label htmlFor={`${id}-intro-${language}`} className="font-normal">{tQb(`languages.${language}`)}</Label>
              </div>
            ))}
          </div>
          <TextTranslationsFields id={`${id}-intro-tr`} languages={introLanguages} value={introTranslations}
            hashes={storedIntro.hashes} confirmed={introConfirmed} onChange={setIntroTranslations}
            onConfirmed={setIntroConfirmed} problemOf={problem} testId="onboarding-intro-translations"
            fields={[{ field: 'intro', label: t('onboarding.intro2'), source: intro, maxLength: INTRO_LENGTH,
              multiline: true }]} />
        </fieldset>
      )}
      </CardContent>
      </Card>
      <Card>
      <CardHeader>
        <CardTitle className="text-base">{t('onboarding.avatar')}</CardTitle>
        <CardDescription>{t('profile.basics.logoHint')}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Label htmlFor={`${id}-avatar`} className="sr-only">{t('onboarding.avatar')}</Label>
        {avatar && (
          <div className="flex items-center gap-3">
            <FileImage fileId={avatar} variant="w128" alt={t('onboarding.avatarAlt')}
              className="size-16 rounded-full border" data-testid="onboarding-avatar-image" />
            <Button type="button" variant="outline" size="sm" data-testid="onboarding-avatar-remove"
              onClick={() => setAvatar(null)}>
              {t('onboarding.removeAvatar')}
            </Button>
          </div>
        )}
        <FileUpload id={`${id}-avatar`} accept={AVATAR_TYPES} maxSize={AVATAR_BYTES} maxSizeText="2 MB"
          label={t('onboarding.uploadAvatar')} hint={t('onboarding.avatarHint')}
          aria-invalid={invalid('avatar')} aria-describedby={describedBy('avatar')} data-testid="onboarding-avatar"
          onUpload={async (file) => {
            // A neutral name: takers and other sponsors read the avatar (its metadata is private, Q10b).
            const uploaded = await uploadFile(FILE_POLICY.sponsorAvatar, file, neutralName('avatar', file.name))
            setAvatar(uploaded.fileId ?? null)
          }} />
        {errorOf('avatar')}
      </div>
      </CardContent>
      </Card>
      {!approved && (
        <div className="flex flex-col gap-2">
          <TermsAgreement id={`${id}-terms`} kinds={LEGAL.sponsorKinds} rows={terms.data ?? []}
            checked={acceptTerms} onChange={setAcceptTerms} invalid={invalid('acceptTerms')}
            describedBy={describedBy('acceptTerms')} testId="onboarding-terms" />
          {errorOf('acceptTerms')}
        </div>
      )}
      {general && (
        <Alert variant="destructive" data-testid="onboarding-error">
          <AlertDescription>{general}</AlertDescription>
        </Alert>
      )}
      {done && !save.isPending && (
        <p role="status" className="text-success flex items-center gap-2 text-sm" data-testid="onboarding-done">
          <CircleCheck aria-hidden className="size-4" />
          {done}
        </p>
      )}
      <Button type="submit" className="self-start" disabled={save.isPending || (!approved && terms.isPending)}
        aria-busy={save.isPending || undefined}
        data-testid="onboarding-submit">
        {label}
      </Button>
    </form>
  )
}
