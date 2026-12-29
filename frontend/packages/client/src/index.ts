/**
 * `@jabiz/client`: the headless part of a jabiz frontend (decision D34 item 4), shared by the admin frontend, its
 * extensions (through `@jabiz/admin`) and an application's own single-page applications. Signing in, the session and
 * its refresh, idle lock and step-up, the typed API client, processes and SQL templates, the interface language and
 * the formatting of amounts, dates and numbers. No component library: `@jabiz/ui` builds on this.
 */

// The server: typed endpoints and the session.
export {
  api,
  unwrap,
  sessionFetch,
  refreshSession,
  setApiLanguage,
  setStepUpHandler,
  stepUp,
  createApiClient,
  ApiError,
} from './api/client'
export type { RefreshOptions } from './api/client'
export { toApiError, retryAfterSeconds } from './api/problem'
export {
  isProxyUnavailable,
  noteNetworkFailure,
  noteResponse,
  observedFetch,
  onServiceRestored,
  probeService,
  resetServiceAvailability,
  serviceUnavailable,
  useServiceUnavailable,
  PROBE_MAX_MS,
  PROBE_MIN_MS,
} from './api/availability'
export type { ServiceUnavailable } from './api/availability'
export type { Violation } from './api/problem'
export { session } from './api/session'
export type { SessionPersistence } from './api/session'
export { configureClient } from './configure'
export { nativePush, nativeShell } from './native'
export {
  base64urlBytes, disablePush, enablePush, pushEnabledHere, pushSettings, pushSupported, setPushPreference,
} from './push'
export type { PushOutcome, PushSettings } from './push'
export type { NativePush, OpenAuthorization } from './native'
export type { ClientOptions } from './configure'
export type { paths, components, operations } from './api/schema'
export {
  uploadFile,
  fetchFileFromLink,
  fetchFileContent,
  fetchFileDownload,
  fileNameOf,
  previewVariant,
  formatBytes,
} from './api/files'
export type { UploadedFile } from './api/files'
export { runQuery, runProcess } from './lib/calls'
export { countPublic } from './lib/counters'
export { runPublicProcess } from './lib/publicProcess'
export { clientRegion } from './lib/region'
export type { ClientRegion } from './lib/region'
export type { QueryPage, QueryOptions, ProcessOptions, Filter, Sort } from './lib/calls'

// Who is signed in.
export { AuthProvider, useAuth, useOptionalAuth, lastUserName, joinOffer } from './auth/AuthContext'
export type { AuthState, SignInStep, DataPeriod, JoinOffer } from './auth/AuthContext'
export { useIdleLock } from './auth/useIdleLock'
export { startProviderSignIn, startIdentityLink, takeBinder, pendingPurpose, pendingProvider, takeReturnPath } from './auth/oidc'
export type { IdentityLinkOptions, OidcPurpose } from './auth/oidc'
export { keepSignInStep, pendingSignInStep, forgetSignInStep } from './auth/signInStep'
export type { PendingSignInStep } from './auth/signInStep'
export {
  entryInfo,
  register,
  requestPasswordReset,
  requestEmailLink,
  checkEmailLink,
  handSignInAddress,
  handedSignInAddress,
  lastSignInMethod,
  takeSignInAddress,
  rememberSignInMethod,
  confirmPasswordReset,
  checkPasswordReset,
  keepResetAddress,
  takeResetAddress,
  problemEmail,
  acceptInvitation,
  resendVerification,
  checkVerificationLink,
  confirmVerificationLink,
  changePassword,
  listSessions,
  revokeSession,
  revokeOtherSessions,
  listIdentities,
  finishIdentityLink,
  unlinkIdentity,
  joinEntry,
  isProblem,
  useOnline,
} from './auth/account'
export {
  requestVerificationHandoff,
  listenForSessionHandoff,
  HANDOFF_OFFER_WAIT_MS,
  HANDOFF_GIVE_WAIT_MS,
} from './auth/handoff'
export type { HandoffDeps, HandoffOutcome, HandoffPort } from './auth/handoff'
export type {
  EntryInfo,
  Registration,
  EmailLinkRequest,
  EmailLinkSignUp,
  LinkRequested,
  RememberedSignIn,
  VerificationCheck,
  SessionList,
  SessionInfo,
  SessionsRevoked,
  LinkedIdentity,
  IdentityLinked,
} from './auth/account'
export {
  getAccountDeletion,
  requestAccountDeletion,
  cancelAccountDeletion,
  requestAccountDeletionLink,
  confirmAccountDeletion,
  unacknowledgedNotices,
} from './auth/deletion'
export type {
  AccountDeletionStatus,
  AccountDeletionPending,
  AccountDeletionNotice,
  AccountDeletionRequest,
  AccountDeletionRequested,
  AccountDeletionCancelled,
} from './auth/deletion'
export { useEnvironment, setEnvironment, forgetEnvironment, toEnvironment } from './auth/environment'
export type { Environment, EnvironmentOverride } from './auth/environment'
export {
  getMailPreferences,
  setMailPreference,
  getMailLanguage,
  setMailLanguage,
  onMailLanguageChange,
  mailLanguageOffer,
} from './auth/mail'
export type { MailPreference, MailLanguage } from './auth/mail'
export { readMailLink, parseMailLink, useMailLink, useNoReferrer, sitePath } from './auth/mailLink'
export type { MailLink } from './auth/mailLink'
export { default as UserName, useUserName } from './components/UserName'

// Passkeys (decision D71; docs/design/10-security.md section 15.16).
export {
  PasskeyCancelledError, addPasskey, credentialJson, creationOptions, enrolPasskey, fromBase64url, listPasskeys,
  passkeyAutofill, passkeySecondStep, passkeySignIn, passkeySupport, removePasskey, renamePasskey,
  requestOptions, requestPasskeyConfirmation, stepUpWithPasskey, toBase64url,
} from './auth/passkey'
export type {
  Passkey, PasskeyEnvironment, PasskeyProof, PasskeySignInOptions, PasskeySupport, PasskeyTokens,
} from './auth/passkey'

// The PWA: the Service Worker's registration and its update (decision D43 items 6 and 10).
export { registerServiceWorker, useServiceWorkerUpdate, onServiceWorkerUpdate } from './pwa/register'
export type { PwaMode, ServiceWorkerOptions } from './pwa/register'
export {
  captureInstallPrompt, inAppBrowser, installBrowser, installOfferAllowed, installSituation, isIos, readInstallDismissals,
  rememberInstallDismissed, keepInstallDismissals, useInstallPrompt,
} from './pwa/install'
export type {
  InstallBrowser, InstallDismissals, InstallEnvironment, InstallOutcome, InstallPrompt, InstallSituation,
} from './pwa/install'
export type { UserNameProps } from './components/UserName'

// Language and formatting.
export {
  default as i18n, addMessages, changeLanguage, languages, languageReady, languageSource, syncAccountLanguage,
} from './i18n'
export type { LanguageSource } from './i18n'
export { PLATFORM_LANGUAGES, LANGUAGE_NAMES, enabledLanguages, enabledLanguagesOf } from './i18n/languages'
export type { Language } from './i18n/languages'
export {
  parseDecimal,
  decimalFromNumber,
  toDecimal,
  compareDecimal,
  stripTrailingZeros,
  precision,
  signum,
  formatDecimal,
} from './meta/decimal'
export type { Decimal } from './meta/decimal'
export {
  regionOf,
  appRegion,
  displayLocale,
  formatDateTime,
  formatDate,
  formatAmount,
  setAmountUnit,
} from './meta/format'
export type { AmountFormat } from './meta/format'
