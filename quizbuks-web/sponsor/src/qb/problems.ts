import { ApiError, i18n, type Violation } from '@jabiz/client'
import { CODE } from './ids'
import { QB } from './messages'

/**
 * What to tell the user about a failed call. The server translates its own problems by the request's language
 * (`QB_USER_BANNED`, `QB_PROFILE_CHANGED`, `EMAIL_NOT_VERIFIED`, a field's rule…), so their text is shown as it is;
 * anything else (offline, a server error without a message) gets the generic text.
 */
export function problemText(error: unknown): string {
  if (error instanceof ApiError && error.status < 500) {
    const unavailable = unavailableText(error)
    if (unavailable) return unavailable
    const text = error.display
    if (text && !/^HTTP \d+$/.test(text)) return text
  }
  return i18n.t('failed', { ns: QB })
}

/**
 * Whether the server refused because the caller must first accept a version of their terms (`QB_CONSENT_REQUIRED`,
 * Q7b): the pages then read the caller's standing again, and the prompt comes up (review M3).
 */
export function consentRequired(error: unknown): boolean {
  return error instanceof ApiError && error.violations.some((v) => v.ruleCode === CODE.consentRequired)
}

/** The server's message for one field of a refused form, if any. */
export function fieldProblem(error: unknown, field: string): string | undefined {
  if (!(error instanceof ApiError)) return undefined
  const messages = distinct(error.forField(field).map(violationText))
  return messages.length > 0 ? messages.join(' ') : undefined
}

/** A refusal that names no field (or names one the form does not show), for the form's general message. */
export function generalProblem(error: unknown, fields: readonly string[]): string | undefined {
  if (error === undefined || error === null) return undefined
  if (!(error instanceof ApiError) || error.violations.length === 0) return problemText(error)
  const rest = error.violations.filter((v) => !v.field || !fields.includes(v.field))
  return rest.length > 0 ? distinct(rest.map(violationText)).join(' ') : undefined
}

/**
 * What to show for one violation: its message, except a setting the server needs that has no value yet
 * (`PARAM_NOT_FOUND`, a launch's parameter still a proposal): its message names the parameter and a time, so the
 * user reads "not available at the moment" instead (staging reset, 2026-12-14). The server logs it as it is.
 */
export function violationText(violation: Violation): string {
  return violation.ruleCode === CODE.paramNotFound ? i18n.t('unavailable', { ns: QB }) : violation.message
}

/** The "not available" text when the call failed for a setting without a value (`PARAM_NOT_FOUND`), else undefined. */
export function unavailableText(error: unknown): string | undefined {
  return error instanceof ApiError && error.violations.some((v) => v.ruleCode === CODE.paramNotFound)
    ? i18n.t('unavailable', { ns: QB })
    : undefined
}

function distinct(texts: string[]): string[] {
  return [...new Set(texts)]
}
