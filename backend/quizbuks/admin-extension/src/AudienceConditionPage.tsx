import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Plus, X } from 'lucide-react'
import { useId, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useParams } from 'react-router'
import {
  ApiError,
  Badge,
  Button,
  EXTENSION_NAMESPACE,
  Input,
  Label,
  notify,
  PageHeader,
  RadioGroup,
  RadioGroupItem,
  Switch,
} from '@jabiz/admin'
import {
  ANSWER_KINDS,
  AUDIENCE_PRICING_KEY,
  readRules,
  saveCondition,
  type AnswerKind,
  type AudienceRule,
  type Texts,
} from './audience-pricing-api'
import { LoadFailed } from './components'
import { textIn } from './hooks'
import { PATH } from './ids'

/*
 * A condition takers answer in their profile, new or changed (`QB_AUDIENCE_CONDITION_SAVE`, audience/README.md): it is
 * data, so saving it is all it takes. How it is answered and its bounds are set when it is made; the server checks.
 */

const LANGUAGES = ['zh', 'en', 'ja'] as const
const NAME_MAX = 60
const MAX_OPTIONS = 20

interface OptionRow {
  /** What React tells the rows apart by: an option taken out must not hand its text on to the next. */
  id: number
  code: string | null
  name: Texts
}

export function AudienceConditionPage() {
  const { t, i18n } = useTranslation(EXTENSION_NAMESPACE)
  const { ruleKey = 'new' } = useParams()
  const creating = ruleKey === 'new'
  const rules = useQuery({ queryKey: [...AUDIENCE_PRICING_KEY, 'rules'], queryFn: readRules, enabled: !creating })
  const rule = rules.data?.find((r) => r.ruleKey === ruleKey && r.definition.source === 'ANSWER')
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={creating ? t('audiencePricing.addCondition')
          : t('audiencePricing.editCondition', { name: textIn(rule?.definition.name, i18n.language) })}
        breadcrumb={(
          <Link to={PATH.audienceRules} className="inline-flex items-center gap-1 text-sm underline-offset-4 hover:underline">
            <ArrowLeft aria-hidden className="size-4" />{t('audiencePricing.rulesTitle')}
          </Link>
        )} />
      {creating
        ? <ConditionForm key="new" rule={null} />
        : rules.isError
          ? <LoadFailed error={rules.error} onRetry={() => void rules.refetch()} />
          : rule
            ? <ConditionForm key={`${ruleKey}-${rule.updatedAt ?? ''}`} rule={rule} />
            : <p className="text-muted-foreground text-sm">{t(`audiencePricing.${rules.data ? 'notFound' : 'loading'}`)}</p>}
    </div>
  )
}

/** One text in the three languages, side by side. */
function LanguageInputs({ label, value, maxLength, testId, onChange }: {
  label: string
  value: Texts
  maxLength: number
  testId: string
  onChange: (value: Texts) => void
}) {
  const { t } = useTranslation(EXTENSION_NAMESPACE)
  const id = useId()
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      {LANGUAGES.map((language) => (
        <div key={language} className="flex flex-col gap-2">
          <Label htmlFor={`${id}-${language}`}>{label} · {t(`audiencePricing.inLang.${language}`)}</Label>
          <Input id={`${id}-${language}`} value={value[language] ?? ''} maxLength={maxLength}
            data-testid={`${testId}-${language}`}
            onChange={(event) => onChange({ ...value, [language]: event.target.value })} />
        </div>
      ))}
    </div>
  )
}

const wholeOf = (text: string) => (/^\d{1,6}$/.test(text.trim()) ? Number(text.trim()) : null)

function ConditionForm({ rule }: { rule: AudienceRule | null }) {
  const { t, i18n } = useTranslation(EXTENSION_NAMESPACE)
  const id = useId()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const was = rule?.definition
  const [name, setName] = useState<Texts>(was?.name ?? {})
  const [question, setQuestion] = useState<Texts>(was?.question ?? {})
  const [kind, setKind] = useState<AnswerKind>((was?.kind as AnswerKind | undefined) ?? 'SINGLE')
  const [options, setOptions] = useState<OptionRow[]>(was?.options?.length
    ? was.options.map((option, i) => ({ id: i, ...option }))
    : [0, 1].map((i) => ({ id: i, code: null, name: {} })))
  const [unit, setUnit] = useState<Texts>(was?.unit ?? {})
  const [min, setMin] = useState(was?.min == null ? '' : String(was.min))
  const [max, setMax] = useState(was?.max == null ? '' : String(was.max))
  const [codeChars, setCodeChars] = useState<'DIGITS' | 'ALNUM'>(was?.codeChars ?? 'DIGITS')
  const [enabled, setEnabled] = useState(rule?.enabled ?? true)
  const [billable, setBillable] = useState(rule?.billable ?? true)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const chosen = kind === 'SINGLE' || kind === 'MULTI'
  const bounded = kind === 'NUMBER' || kind === 'CODE'
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setProblem(null)
    try {
      await saveCondition({ ruleKey: rule?.ruleKey ?? null, name, question: was?.question ? question : null, answerKind: kind,
        options: chosen ? options.map(({ code, name: texts }) => ({ code, name: texts })) : null,
        unit: kind === 'NUMBER' || was?.unit ? unit : null,
        // A year's bounds are as they came: only its texts change.
        min: bounded ? wholeOf(min) : was?.min ?? null, max: bounded ? wholeOf(max) : was?.max ?? null,
        codeChars: kind === 'CODE' ? codeChars : null, enabled, billable })
      notify.success(t('audiencePricing.saved'))
      await queryClient.invalidateQueries({ queryKey: AUDIENCE_PRICING_KEY })
      await navigate(PATH.audienceRules)
    } catch (e) {
      setProblem(e instanceof ApiError ? e.display : String(e))
      setBusy(false)
    }
  }
  const putOption = (row: OptionRow, language: string, text: string) => setOptions((current) => current.map((o) =>
    (o.id === row.id ? { ...o, name: { ...o.name, [language]: text } } : o)))
  return (
    <div className="flex flex-col gap-8 lg:flex-row lg:items-start">
      <form noValidate onSubmit={(event) => void submit(event)} className="flex min-w-0 flex-1 flex-col gap-6"
        data-testid="audience-condition-form">
        <LanguageInputs label={t('audiencePricing.name')} value={name} maxLength={NAME_MAX} testId="condition-name"
          onChange={setName} />
        {was?.question && (
          <LanguageInputs label={t('audiencePricing.question')} value={question} maxLength={200}
            testId="condition-question" onChange={setQuestion} />
        )}
        <p className="text-muted-foreground text-sm">{t('audiencePricing.sensitive')}</p>
        {rule
          ? (
            <p className="text-sm" data-testid="condition-kind-fixed">
              <span className="font-medium">{t('audiencePricing.answerKind')}</span>: {t(`audiencePricing.kinds.${kind}`)}
              {' '}<span className="text-muted-foreground">{t('audiencePricing.kindFixed')}</span>
            </p>
          )
          : (
            <fieldset className="flex flex-col gap-2">
              <legend className="pb-2 text-sm font-medium">{t('audiencePricing.answerKind')}</legend>
              <RadioGroup value={kind} onValueChange={(value) => setKind(value as AnswerKind)} className="grid gap-3 sm:grid-cols-2">
                {ANSWER_KINDS.map((value) => (
                  <Label key={value} htmlFor={`${id}-${value}`}
                    className="has-[[data-state=checked]]:border-primary flex items-start gap-3 rounded-lg border p-3">
                    <RadioGroupItem id={`${id}-${value}`} value={value} data-testid={`condition-kind-${value}`}
                      aria-describedby={`${id}-${value}-hint`} />
                    <span className="flex flex-col gap-1">
                      <span>{t(`audiencePricing.kinds.${value}`)}</span>
                      <span id={`${id}-${value}-hint`} className="text-muted-foreground font-normal">
                        {t(`audiencePricing.kindHints.${value}`)}
                      </span>
                    </span>
                  </Label>
                ))}
              </RadioGroup>
            </fieldset>
          )}
        {chosen && (
          <fieldset className="flex flex-col gap-3">
            <legend className="pb-2 text-sm font-medium">
              {t('audiencePricing.options')} ({LANGUAGES.map((l) => t(`audiencePricing.inLang.${l}`)).join(' / ')})
            </legend>
            {options.map((option, i) => (
              <div key={option.id} className="flex items-center gap-2" data-testid="condition-option">
                <div className="grid flex-1 gap-2 sm:grid-cols-3">
                  {LANGUAGES.map((language) => (
                    <Input key={language} value={option.name[language] ?? ''} maxLength={NAME_MAX}
                      aria-label={`${t('audiencePricing.option', { n: i + 1 })} · ${t(`audiencePricing.inLang.${language}`)}`}
                      data-testid={`condition-option-${language}`}
                      onChange={(event) => putOption(option, language, event.target.value)} />
                  ))}
                </div>
                <Button type="button" variant="ghost" size="icon" disabled={options.length <= 2}
                  aria-label={t('audiencePricing.removeOption', { n: i + 1 })} data-testid="condition-option-remove"
                  onClick={() => setOptions((current) => current.filter((o) => o.id !== option.id))}>
                  <X aria-hidden />
                </Button>
              </div>
            ))}
            <div>
              <Button type="button" variant="outline" disabled={options.length >= MAX_OPTIONS} data-testid="condition-option-add"
                onClick={() => setOptions((current) => [...current,
                  { id: Math.max(...current.map((o) => o.id)) + 1, code: null, name: {} }])}>
                <Plus aria-hidden />{t('audiencePricing.addOption')}
              </Button>
            </div>
            <p className="text-muted-foreground text-sm">{t('audiencePricing.optionsHint')}</p>
          </fieldset>
        )}
        {bounded && (
          <div className="grid gap-3 sm:grid-cols-3">
            {([['min', min, setMin], ['max', max, setMax]] as const).map(([bound, value, put]) => (
              <div key={bound} className="flex flex-col gap-2">
                <Label htmlFor={`${id}-${bound}`}>
                  {t(`audiencePricing.${kind === 'CODE' ? `${bound}Chars` : bound}`)}
                </Label>
                <Input id={`${id}-${bound}`} inputMode="numeric" maxLength={6} value={value} disabled={!!rule}
                  data-testid={`condition-${bound}`} onChange={(event) => put(event.target.value)} />
              </div>
            ))}
            {kind === 'CODE' && (
              <fieldset className="flex flex-col gap-2" disabled={!!rule}>
                <legend className="pb-2 text-sm font-medium">{t('audiencePricing.codeChars')}</legend>
                <RadioGroup value={codeChars} disabled={!!rule} className="flex gap-4"
                  onValueChange={(value) => setCodeChars(value as 'DIGITS' | 'ALNUM')}>
                  {(['DIGITS', 'ALNUM'] as const).map((value) => (
                    <div key={value} className="flex items-center gap-2">
                      <RadioGroupItem id={`${id}-${value}`} value={value} data-testid={`condition-chars-${value}`} />
                      <Label htmlFor={`${id}-${value}`}>{t(`audiencePricing.chars.${value}`)}</Label>
                    </div>
                  ))}
                </RadioGroup>
              </fieldset>
            )}
          </div>
        )}
        {(kind === 'NUMBER' || was?.unit) && (
          <LanguageInputs label={t('audiencePricing.unit')} value={unit} maxLength={20} testId="condition-unit"
            onChange={setUnit} />
        )}
        <div className="flex flex-wrap gap-8">
          <div className="flex items-center gap-2">
            <Switch id={`${id}-enabled`} checked={enabled} onCheckedChange={setEnabled} data-testid="condition-enabled" />
            <Label htmlFor={`${id}-enabled`}>{t('audiencePricing.offer')}</Label>
          </div>
          <div className="flex items-center gap-2">
            <Switch id={`${id}-billable`} checked={billable} onCheckedChange={setBillable} data-testid="condition-billable" />
            <Label htmlFor={`${id}-billable`}>{t('audiencePricing.billable')}</Label>
          </div>
        </div>
        {problem && <p className="text-destructive text-sm" role="alert">{problem}</p>}
        <div className="flex gap-3">
          <Button type="submit" disabled={busy} aria-busy={busy || undefined} data-testid="condition-save">
            {t('audiencePricing.save')}
          </Button>
          <Button asChild variant="outline"><Link to={PATH.audienceRules}>{t('audiencePricing.cancel')}</Link></Button>
        </div>
      </form>
      <aside className="flex w-full flex-col gap-3 rounded-lg border p-4 lg:w-72" data-testid="condition-preview">
        <p className="text-muted-foreground text-sm">{t('audiencePricing.preview')}</p>
        <p className="font-medium">
          {textIn(question, i18n.language) || textIn(name, i18n.language) || t('audiencePricing.previewEmpty')}
        </p>
        {chosen
          ? (
            <div className="flex flex-wrap gap-2">
              {options.map((option) => ({ id: option.id, text: textIn(option.name, i18n.language) })).filter((o) => o.text)
                .map((o) => <Badge key={o.id} variant="outline">{o.text}</Badge>)}
            </div>
          )
          : (
            <p className="text-muted-foreground text-sm">
              {min && max ? `${min}–${max}` : ''} {kind === 'CODE' ? t(`audiencePricing.chars.${codeChars}`)
                : textIn(unit, i18n.language)}
            </p>
          )}
        {!rule && <p className="text-muted-foreground border-t pt-3 text-sm">{t('audiencePricing.atOnce')}</p>}
      </aside>
    </div>
  )
}
