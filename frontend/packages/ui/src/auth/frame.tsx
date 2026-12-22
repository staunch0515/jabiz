import type { LucideIcon } from 'lucide-react'
import { CircleCheck, TriangleAlert } from 'lucide-react'
import { useId, type ComponentProps, type MouseEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Spinner } from '../components/spinner'
import { cn } from '../lib/utils'
import { Alert, AlertDescription } from '../components/ui/alert'
import { Button } from '../components/ui/button'
import { Input } from '../components/ui/input'
import { FloatingInput, type FloatingInputFieldProps } from '../components/floating-input'
import { CardActions, useCardTextClass } from './card'
import { EntryLayout, useEntryLayout, type EntryLayoutProps } from './entry'
import { useEntryFieldLabels, useEntryFieldMessages, useEntryLook } from './look'
import { AUTH_NAMESPACE } from './messages'
import { PasswordInput } from './PasswordInput'

/**
 * How the blocks lead elsewhere without a router of their own (decision D43; ROADMAP 16c-3): a frontend with a
 * router passes its `navigate` and the address of its paths (its base); without, links are plain links and leaving a
 * page is a full page load.
 */
export interface AuthNavigation {
  /** Goes to a path of this frontend; a full page load when absent. */
  onNavigate?: (path: string) => void
  /** The address of a path of this frontend, as links show it (a router's base path); the path itself when absent. */
  hrefOf?: (path: string) => string
}

/** Goes to a path: the frontend's navigation, else a full page load. */
export function navigateTo(navigation: AuthNavigation, path: string) {
  if (navigation.onNavigate) navigation.onNavigate(path)
  else window.location.assign(navigation.hrefOf ? navigation.hrefOf(path) : path)
}

/** A link to a path of this frontend: the frontend's navigation on a plain click, the browser's otherwise. */
export function AuthLink({
  to,
  onNavigate,
  hrefOf,
  onClick,
  ...anchor
}: { to: string } & AuthNavigation & Omit<ComponentProps<'a'>, 'href'>) {
  const follow = (event: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event)
    if (!onNavigate || event.defaultPrevented || event.button !== 0) return
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    onNavigate(to)
  }
  return <a {...anchor} href={hrefOf ? hrefOf(to) : to} onClick={follow} />
}

/** The props of {@link AuthFrame}: those of the entry pages' template (phase 17zk). */
export type AuthFrameProps = EntryLayoutProps

/**
 * The frame of the pages before a session (signing in, signing up, the pages of mailed links): since phase 17zk the
 * entry pages' template {@link EntryLayout} — the application's name, the page's title, the choice of language (when
 * the application has several) at the top right and of appearance in the footer, and what an
 * {@link EntryLayoutProvider} around it adds. The props of before keep their meaning.
 */
export function AuthFrame(props: AuthFrameProps) {
  return <EntryLayout {...props} />
}

/**
 * A text field of these forms: an icon, the placeholder as its name, and its error under it. A password field
 * (`type="password"`) has a button at its end that shows what was typed (`PasswordInput`, phase 17p). A `hint` (phase
 * 17zz36: "at least 10 characters") stays under the field, before any error. `labelEnd` (phase 17zz42: "forgot your
 * password?") sits at the end of the label's row where the label is above the box, else right-aligned under the box.
 */
export function AuthField({
  icon: Icon,
  error,
  hint,
  labelEnd,
  type,
  hintTestId,
  ...input
}: { icon: LucideIcon; error?: string; hint?: ReactNode; hintTestId?: string; labelEnd?: ReactNode } & ComponentProps<'input'>) {
  const errorId = useId()
  const hintId = useId()
  const inputId = useId()
  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(' ') || undefined
  const hintLine = hint ? <p id={hintId} className="text-muted-foreground text-sm" data-slot="entry-field-hint" data-testid={hintTestId}>{hint}</p>
    : null
  const look = useEntryLook()
  const labels = useEntryFieldLabels()
  const reserved = useEntryFieldMessages() === 'reserved'
  const endLine = labelEnd ? <div className="flex justify-end" data-slot="entry-field-end">{labelEnd}</div> : null
  if ((look === 'open' || look === 'panel') && labels === 'above') {
    // Phase 17zz35: the label above the box, 48 px high, no icon and no placeholder; the panel look's box (17zz42) is
    // 44 px with the card's rounder corners.
    const { placeholder, id, ...rest } = input
    const field = {
      ...rest,
      id: id ?? inputId,
      'aria-invalid': error ? true : undefined,
      'aria-describedby': describedBy,
      className: look === 'panel' ? 'h-11 rounded-[10px] px-3 text-[0.9375rem] md:text-[0.9375rem] shadow-none'
        : 'h-12 rounded-[6px] px-3.5 text-base md:text-base shadow-none',
    }
    const label = <label htmlFor={field.id} className="text-sm font-bold">{placeholder}</label>
    if (reserved) {
      // Reserved (17zz63): one slot under the box holds the hint or, in its place, the error — as high as the higher
      // of the two and never less than a line — so an error coming or going moves nothing. Without a hint the empty
      // line is part of the gap to the next field (the field's negative margin), not space added to it.
      field['aria-describedby'] = error ? errorId : hint ? hintId : undefined
      return (
        <div className={cn('flex flex-col gap-1.5', !hint && '-mb-3')} data-slot="entry-field" data-labels="above">
          {labelEnd ? (
            <div className="flex items-baseline gap-2" data-slot="entry-field-label-row">
              <span className="flex-1">{label}</span>
              {labelEnd}
            </div>
          ) : label}
          {type === 'password' ? <PasswordInput {...field} /> : <Input {...field} type={type} />}
          <div className="-mt-1 grid min-h-5" data-slot="entry-field-slot">
            {hint && (
              <p id={hintId} className={cn('text-muted-foreground text-sm [grid-area:1/1]', error && 'invisible')}
                aria-hidden={error ? true : undefined} data-slot="entry-field-hint" data-testid={hintTestId}>{hint}</p>
            )}
            <p id={errorId} className="text-destructive text-sm [grid-area:1/1]" data-slot="entry-field-message">{error}</p>
          </div>
        </div>
      )
    }
    return (
      <div className="flex flex-col gap-1.5" data-slot="entry-field" data-labels="above">
        {labelEnd ? (
          <div className="flex items-baseline gap-2" data-slot="entry-field-label-row">
            <span className="flex-1">{label}</span>
            {labelEnd}
          </div>
        ) : label}
        {type === 'password' ? <PasswordInput {...field} /> : <Input {...field} type={type} />}
        {hintLine}
        {error && <p id={errorId} className="text-destructive text-sm" data-slot="entry-field-message">{error}</p>}
      </div>
    )
  }
  if (look === 'open') {
    // Phase 17zz30: the label inside the box, no icon (12 §13.1).
    const { placeholder, ...rest } = input
    const floating = (
      <FloatingInput {...rest} aria-describedby={hint ? hintId : undefined} label={placeholder ?? ''} error={error}
        type={type} renderInput={type === 'password' ? passwordField : undefined} />
    )
    return hint || endLine ? <div className="flex flex-col gap-1.5">{floating}{hintLine}{endLine}</div> : floating
  }
  const field = {
    ...input,
    'aria-label': input.placeholder,
    'aria-invalid': error ? true : undefined,
    'aria-describedby': describedBy,
    className: 'h-10 pl-9',
  }
  return (
    <div className="flex flex-col gap-1.5">
      <div className="relative">
        <Icon aria-hidden className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
        {type === 'password' ? <PasswordInput {...field} /> : <Input {...field} type={type} />}
      </div>
      {hintLine}
      {error && (
        <p id={errorId} className="text-destructive text-sm">
          {error}
        </p>
      )}
      {endLine}
    </div>
  )
}

/** A password field with its "show" button, for {@link FloatingInput} (the field's own type is the button's to set). */
function passwordField(props: FloatingInputFieldProps) {
  const field = { ...props }
  delete field.type
  return <PasswordInput {...field} />
}

/**
 * The submit button of these forms, busy while the form is sent; while the server asks to wait (`wait` seconds after
 * 429 RATE_LIMITED, phase 17zk) it is held and says how long.
 */
export function AuthSubmit({ busy, children, wait = 0, tone = 'main' }: {
  busy: boolean; children: ReactNode; wait?: number
  /**
   * `main` (the default) is the page's main button; `foreground` (phase 17zz42) is near black, for a form whose page
   * gives the main colour to another way (`SignInForm`'s `primary="passkey"`).
   */
  tone?: 'main' | 'foreground'
}) {
  const { t } = useTranslation(AUTH_NAMESPACE)
  const waiting = wait > 0
  const open = useEntryLook() === 'open'
  const shared = useMainButtonClass()
  const main = tone === 'foreground' ? FOREGROUND_BUTTON_CLASS : shared
  return (
    <Button type="submit" size="lg" className={open ? `${main} text-[1.0625rem]` : main}
      disabled={busy || waiting} aria-busy={busy || undefined}
      data-waiting={waiting ? wait : undefined}>
      {busy && <Spinner className="text-current" />}
      {waiting ? t('common.retryIn', { seconds: wait }) : children}
    </Button>
  )
}

/**
 * The classes of a page's main button (phase 17zz35): near black with the `open` look, as the submit buttons are
 * (12 §13.1); the theme's primary otherwise. Always full width. Read inside the page's frame, or around it from
 * the shared settings (`EntryLayoutProvider`), as a panel decides its buttons before its frame.
 */
export function useMainButtonClass(): string {
  const look = useEntryLook()
  const shared = useEntryLayout()
  const open = look === 'open' || shared.look === 'open'
  return open ? FOREGROUND_BUTTON_CLASS : 'w-full'
}

/** A full-width near-black button: the `open` look's main button, and a second strong one (17zz42). */
const FOREGROUND_BUTTON_CLASS = 'bg-foreground text-background hover:bg-foreground/90 w-full'

/** The class of a small link that belongs to a field, at the end of its label's row ("forgot your password?", 17zz42). */
export const AUTH_FIELD_LINK_CLASS = 'text-primary text-[0.8125rem] font-semibold underline-offset-4 hover:underline'


/** A refusal shown above a form. */
export function AuthError({ message, testId }: { message: string; testId?: string }) {
  return (
    <Alert variant="destructive" data-testid={testId}>
      <TriangleAlert aria-hidden />
      <AlertDescription>{message}</AlertDescription>
    </Alert>
  )
}

/**
 * The outcome of an account page: what happened, and the way on. Where the cards have a sign above the title
 * (`titleIcons`, phase 17zz39) the sign already says it went well: a good outcome is then plain words.
 */
export function Outcome({ ok, children, testId, next }: { ok: boolean; children: ReactNode; testId: string; next?: ReactNode }) {
  const signed = useEntryLayout().titleIcons
  const text = useCardTextClass('text-base leading-relaxed')
  const actions = next ? <CardActions>{next}</CardActions> : null
  if (ok && signed) {
    return (
      <>
        <p role="status" className={text} data-testid={testId}>{children}</p>
        {actions}
      </>
    )
  }
  return (
    <>
      <Alert variant={ok ? 'default' : 'destructive'} role={ok ? 'status' : 'alert'} data-testid={testId}>
        {ok ? <CircleCheck aria-hidden className="text-success" /> : <TriangleAlert aria-hidden />}
        <AlertDescription className={ok ? 'text-foreground' : undefined}>{children}</AlertDescription>
      </Alert>
      {actions}
    </>
  )
}

/** A link to where the entry's pages are, as a button: a full page load, since it may be another application. */
export function ContinueTo({ path, label, main }: {
  path: string; label?: string
  /** Styled as the page's main button ({@link useMainButtonClass}: near black with the `open` look, phase 17zz50). */
  main?: boolean
}) {
  const { t } = useTranslation(AUTH_NAMESPACE)
  const mainButton = useMainButtonClass()
  return (
    <Button asChild size="lg" className={main ? mainButton : 'w-full'}>
      <a href={path} data-testid="auth-continue">
        {label ?? t('account.continue')}
      </a>
    </Button>
  )
}

/**
 * "Use another address" on a page of a mailed link (phase 17zz35): back to this frontend's sign-in page, else to the
 * entry's frontend (`app-path`), as an outlined button.
 */
export function OtherAddressButton({ signInPath, appPath, onNavigate, hrefOf, testId }:
  { signInPath?: string; appPath: string; testId: string } & AuthNavigation) {
  const { t } = useTranslation(AUTH_NAMESPACE)
  return (
    <Button asChild size="lg" variant="outline" className="w-full">
      {signInPath ? (
        <AuthLink to={signInPath} onNavigate={onNavigate} hrefOf={hrefOf} data-testid={testId}>
          {t('emailLink.joinOtherAddress')}
        </AuthLink>
      ) : (
        <a href={appPath} data-testid={testId}>{t('emailLink.joinOtherAddress')}</a>
      )}
    </Button>
  )
}

/**
 * A link that is no good, said in the frontend's words with only the way back to signing in (`invalidLink="signIn"`,
 * phase 17zz39): the sign-in page is where a new one is asked for.
 */
export function InvalidLinkBack({ body, signInPath, appPath, onNavigate, hrefOf, testId }:
  { body: ReactNode; signInPath?: string; appPath: string; testId: string } & AuthNavigation) {
  const { t } = useTranslation(AUTH_NAMESPACE)
  const text = useCardTextClass('text-base leading-relaxed')
  return (
    <>
      <p className={text} data-testid={testId} data-state="invalid">{body}</p>
      <CardActions>
      <Button asChild size="lg" className="w-full">
        {signInPath ? (
          <AuthLink to={signInPath} onNavigate={onNavigate} hrefOf={hrefOf} data-testid="invalid-link-back">
            {t('account.backToSignIn')}
          </AuthLink>
        ) : (
          <a href={appPath} data-testid="invalid-link-back">{t('account.backToSignIn')}</a>
        )}
      </Button>
      </CardActions>
    </>
  )
}

/** The class of the small links under a form. */
export const AUTH_LINK_CLASS = 'text-primary self-center text-sm underline-offset-4 hover:underline'
