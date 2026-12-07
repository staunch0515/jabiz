import {
  enablePush, getMailLanguage, getMailPreferences, LANGUAGE_NAMES, pushEnabledHere, pushSettings, setMailLanguage,
  setMailPreference, setPushPreference, type Language,
} from '@jabiz/client'
import { cn, pushAvailability, Sheet, SheetContent, SheetDescription, SheetTitle } from '@jabiz/ui'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Bell } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loading, RowPlaceholder } from '../../frame/Placeholder'
import { TitleLead } from '../../frame/PageLead'
import { APP } from '../../messages'
import { PickRow } from '../location/PickSheet'
import './authTexts'
import './messages'
import { NOTIFY_ROWS, type NotifyRow } from './notifyKinds'
import { SHEET_CLASS, SheetHandle } from '../../report/ReportSheet'
import { SheetRow } from './PreferencesPart'

const MAIL_KEY = ['qb', 'notify', 'mail'] as const
const PUSH_KEY = ['qb', 'notify', 'push'] as const
const LANGUAGE_KEY = ['qb', 'notify', 'mail-language'] as const

/** The push settings and whether push is on here, read together: a push cell is on only when both are. */
async function readPush() {
  const settings = await pushSettings()
  const here = pushAvailability(settings) === 'available' ? await pushEnabledHere(settings).catch(() => false) : false
  return { settings, available: pushAvailability(settings) === 'available', here }
}

/**
 * A switch of the board's: 44 × 26, round, the primary colour when on and the pale grey-green outline when off (the
 * board's track, `--qb-outline` light and dark); a disabled one is fainter still, so off and disabled differ.
 */
function Toggle({ checked, disabled, label, onChange, testId }: {
  checked: boolean
  disabled: boolean
  label: string
  onChange: (next: boolean) => void
  testId: string
}) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled}
      data-testid={testId} onClick={() => onChange(!checked)}
      data-state={disabled ? 'disabled' : checked ? 'on' : 'off'}
      className={cn('flex h-[26px] w-11 rounded-full p-[3px] transition-colors disabled:opacity-40',
        'focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none',
        checked ? 'bg-primary justify-end' : 'bg-qb-outline justify-start')}>
      <span aria-hidden className="bg-background size-5 rounded-full shadow-sm" />
    </button>
  )
}

/**
 * Notifications (board ㉚; T2): one table of what a Taker receives (rows) by push and mail (columns), then the mail's
 * language (a row opening a sheet) and the board's word on which mail always goes. Every cell is the platform's
 * preference of its template (`setPushPreference` / `setMailPreference`, D49, D69); turning a push cell on where push
 * is not on yet first asks for it on this device (`enablePush`). Where push cannot be had, its cells are off and
 * disabled, and the footnote says why.
 */
export function MailPart() {
  const { t, i18n } = useTranslation(APP)
  const client = useQueryClient()
  const [sheet, setSheet] = useState(false)
  const [problem, setProblem] = useState<'failed' | 'pushDenied' | null>(null)
  const mail = useQuery({ queryKey: MAIL_KEY, queryFn: getMailPreferences })
  const push = useQuery({ queryKey: PUSH_KEY, queryFn: readPush })
  const language = useQuery({ queryKey: LANGUAGE_KEY, queryFn: getMailLanguage })

  const failed = () => setProblem('failed')
  const saveMail = useMutation({
    mutationFn: ({ template, on }: { template: string; on: boolean }) => setMailPreference(template, on),
    onSuccess: () => setProblem(null),
    onSettled: () => client.invalidateQueries({ queryKey: MAIL_KEY }),
    onError: failed,
  })
  const savePush = useMutation({
    mutationFn: async ({ template, on }: { template: string; on: boolean }) => {
      if (on && !push.data?.here) {
        const outcome = await enablePush()
        if (outcome !== 'enabled') return outcome
      }
      await setPushPreference(template, on)
      return 'enabled' as const
    },
    onSuccess: (outcome) => {
      if (outcome === 'denied') setProblem('pushDenied')
      else if (outcome !== 'enabled') failed()
      else setProblem(null)
    },
    onSettled: () => client.invalidateQueries({ queryKey: PUSH_KEY }),
    onError: failed,
  })
  const saveLanguage = useMutation({
    mutationFn: (locale: Language) => setMailLanguage(locale),
    onSettled: () => client.invalidateQueries({ queryKey: LANGUAGE_KEY }),
    onError: failed,
  })

  const mailOf = (template: string | null) => mail.data?.find((each) => each.template === template)
  const pushOf = (template: string | null) => push.data?.settings.templates?.find((each) => each.template === template)
  const title = (row: NotifyRow) => t(`set.mail.kinds.${row.kind}.title`)

  // The mail's language is the account's (D49): the row says which, and "as the app" when it is the interface's.
  const effective = (language.data?.effective ?? i18n.language) as Language
  const languageHint = t(effective === i18n.language ? 'set.mail.languageValue' : 'set.mail.languageOther',
    { language: LANGUAGE_NAMES[effective] ?? effective })

  return (
    <section className="flex flex-col" aria-labelledby="account-part-title" data-testid="account-mail-page">
      <TitleLead icon={Bell} id="account-part-title" title={t('set.mail.title')} />
      {mail.isPending || push.isPending ? (
        <Loading data-testid="notify-loading"><RowPlaceholder count={5} /></Loading>
      ) : (
        <div role="table" aria-label={t('set.mail.tableLabel')} data-testid="notify-table" className="-mx-4">
          <div role="rowgroup">
            <div role="row" className="text-muted-foreground border-border grid grid-cols-[1fr_64px_64px] border-b px-4 py-1.5 text-[13px] font-bold">
              <span role="columnheader">{t('set.mail.columns.what')}</span>
              <span role="columnheader" className="text-center">{t('set.mail.columns.push')}</span>
              <span role="columnheader" className="text-center">{t('set.mail.columns.mail')}</span>
            </div>
          </div>
          <div role="rowgroup">
            {NOTIFY_ROWS.map((row) => {
              const pushPref = pushOf(row.push)
              const mailPref = mailOf(row.mail)
              return (
                <div role="row" key={row.kind} data-testid="notify-row" data-kind={row.kind}
                  className="border-border grid min-h-16 grid-cols-[1fr_64px_64px] items-center border-b px-4">
                  <span role="rowheader" className="flex flex-col gap-0.5 py-2">
                    <span className="text-[15px] leading-snug">{title(row)}</span>
                    <span className="text-muted-foreground text-xs leading-snug">{t(`set.mail.kinds.${row.kind}.hint`)}</span>
                  </span>
                  <span role="cell" className="flex justify-center">
                    {row.push && (
                      <Toggle testId={`notify-push-${row.kind}`} label={t('set.mail.pushOf', { kind: title(row) })}
                        checked={!!push.data?.here && !!pushPref?.subscribed}
                        disabled={!push.data?.available || !pushPref || savePush.isPending}
                        onChange={(on) => savePush.mutate({ template: row.push!, on })} />
                    )}
                  </span>
                  <span role="cell" className="flex justify-center">
                    {row.mail && (
                      <Toggle testId={`notify-mail-${row.kind}`} label={t('set.mail.mailOf', { kind: title(row) })}
                        checked={!!mailPref?.subscribed}
                        disabled={!mailPref || saveMail.isPending}
                        onChange={(on) => saveMail.mutate({ template: row.mail!, on })} />
                    )}
                  </span>
                </div>
              )
            })}
          </div>
        </div>
      )}
      {problem && (
        <p role="alert" className="text-destructive pt-3 text-[13px]" data-testid="notify-problem">
          {t(`set.mail.${problem}`)}
        </p>
      )}
      {(language.data?.languages?.length ?? 0) > 1 && (
        <SheetRow title={t('set.mail.language')} hint={languageHint} testId="notify-language"
          onOpen={() => setSheet(true)} />
      )}
      <p className="text-muted-foreground py-3 text-[13px] leading-relaxed" data-testid="mail-footnote">{t('set.mail.footnote')}</p>

      {/* As ⑬ and ⑲d: a handle and no ×; it closes, as they do, by a tap outside or Escape. */}
      <Sheet open={sheet} onOpenChange={setSheet}>
        <SheetContent side="bottom" showCloseButton={false} className={SHEET_CLASS} data-testid="notify-language-sheet">
          <SheetHandle />
          <SheetTitle className="pb-2 text-lg font-extrabold">{t('set.mail.language')}</SheetTitle>
          <SheetDescription className="sr-only">{t('set.mail.language')}</SheetDescription>
          <div className="flex max-h-[70dvh] flex-col overflow-y-auto">
            {(language.data?.languages ?? []).map((each) => (
              <PickRow key={each} lang={each} chosen={effective === each} testId={`notify-language-${each}`}
                onPick={() => { setSheet(false); if (effective !== each) saveLanguage.mutate(each as Language) }}>
                {LANGUAGE_NAMES[each as Language] ?? each}
              </PickRow>
            ))}
          </div>
        </SheetContent>
      </Sheet>
    </section>
  )
}
