package com.jabiz.i18n;

import java.util.List;

/** Error codes raised by the platform itself; each needs a text in every supported language. */
public final class PlatformErrorCodes {

    // Input validation (400)
    public static final String UNKNOWN_FIELD = "UNKNOWN_FIELD";
    public static final String INVALID_VALUE = "INVALID_VALUE";
    public static final String REQUIRED = "REQUIRED";
    public static final String RULE_EVALUATION_FAILED = "RULE_EVALUATION_FAILED";
    public static final String REFERENCE_NOT_FOUND = "REFERENCE_NOT_FOUND";
    public static final String ID_MISMATCH = "ID_MISMATCH";
    public static final String TOO_LONG = "TOO_LONG";
    public static final String NUMERIC_PRECISION = "NUMERIC_PRECISION";
    public static final String MONETARY_SCALE = "MONETARY_SCALE";
    public static final String NOT_IN_DICTIONARY = "NOT_IN_DICTIONARY";
    public static final String UNIQUE_VIOLATION = "UNIQUE_VIOLATION";
    public static final String OPERATOR_NOT_ALLOWED = "OPERATOR_NOT_ALLOWED";
    public static final String FILTER_NOT_ALLOWED = "FILTER_NOT_ALLOWED";
    public static final String SORT_NOT_ALLOWED = "SORT_NOT_ALLOWED";
    public static final String REASON_REQUIRED = "REASON_REQUIRED";
    public static final String NOT_TEMPORAL = "NOT_TEMPORAL";
    public static final String TIME_TRAVEL_NOT_ALLOWED = "TIME_TRAVEL_NOT_ALLOWED";
    public static final String INVALID_IDEMPOTENCY_KEY = "INVALID_IDEMPOTENCY_KEY";
    /**
     * 400: an {@code Idempotency-Key} on a request for an anonymous visitor (decision D100): results are kept per actor
     * and every visitor is the same one, so a key would hand one visitor another's result.
     */
    public static final String IDEMPOTENCY_KEY_NOT_ACCEPTED = "IDEMPOTENCY_KEY_NOT_ACCEPTED";
    /** 413: a visitor's request body larger than {@code jabiz.public.visitor-processes.max-body-size}; param {@code max}. */
    public static final String PUBLIC_BODY_TOO_LARGE = "PUBLIC_BODY_TOO_LARGE";
    public static final String SENSITIVE_FIELD = "SENSITIVE_FIELD";
    public static final String PASSWORD_TOO_SHORT = "PASSWORD_TOO_SHORT";
    public static final String PASSWORD_TOO_LONG = "PASSWORD_TOO_LONG";
    public static final String TRANSLATION_REQUIRED = "TRANSLATION_REQUIRED";
    /** Written through the dataset API or a generic entity process (400), or restored by a revert (422). */
    public static final String PROCESS_ONLY_FIELD = "PROCESS_ONLY_FIELD";
    public static final String DISPLAY_NOT_DECLARED = "DISPLAY_NOT_DECLARED";
    /** A masked field given its masked form, which would replace the plain value (docs/design/10-security.md §13.1). */
    public static final String MASKED_VALUE = "MASKED_VALUE";

    // Business rules (422)
    public static final String IMMUTABLE_FIELD = "IMMUTABLE_FIELD";
    public static final String ILLEGAL_TRANSITION = "ILLEGAL_TRANSITION";
    public static final String INVALID_INITIAL_STATE = "INVALID_INITIAL_STATE";
    public static final String STATE_REQUIRED = "STATE_REQUIRED";
    public static final String STATE_CLEARED = "STATE_CLEARED";
    public static final String OUT_OF_SCOPE = "OUT_OF_SCOPE";
    public static final String GUARD_EVALUATION_FAILED = "GUARD_EVALUATION_FAILED";
    public static final String DATASET_READ_ONLY = "DATASET_READ_ONLY";
    public static final String ENTITY_READ_ONLY = "ENTITY_READ_ONLY";
    public static final String BATCH_TOO_LARGE = "BATCH_TOO_LARGE";
    public static final String STILL_REFERENCED = "STILL_REFERENCED";
    public static final String SCHEDULING_NOT_ALLOWED = "SCHEDULING_NOT_ALLOWED";
    public static final String NOT_SCHEDULED = "NOT_SCHEDULED";
    public static final String NOTHING_TO_REVERT = "NOTHING_TO_REVERT";
    public static final String CHECK_EVALUATION_FAILED = "CHECK_EVALUATION_FAILED";
    public static final String PARAM_NOT_FOUND = "PARAM_NOT_FOUND";
    public static final String PARAM_VALUE_INVALID = "PARAM_VALUE_INVALID";
    public static final String EFFECTIVE_TIME_NOT_FUTURE = "EFFECTIVE_TIME_NOT_FUTURE";
    /** A controlled parameter changes only through a published controlled change (decision D40). */
    public static final String PARAM_CONTROLLED = "PARAM_CONTROLLED";
    public static final String PROCESS_ONLY_DATASET = "PROCESS_ONLY_DATASET";
    public static final String REVERT_NOT_ALLOWED = "REVERT_NOT_ALLOWED";
    /** An instance of a write-once temporal entity (decision D29) was to be updated, deleted or reverted. */
    public static final String WRITE_ONCE = "WRITE_ONCE";
    public static final String LEDGER_TOO_FEW_LINES = "LEDGER_TOO_FEW_LINES";
    public static final String LEDGER_TOO_MANY_LINES = "LEDGER_TOO_MANY_LINES";
    public static final String LEDGER_AMOUNT_NOT_POSITIVE = "LEDGER_AMOUNT_NOT_POSITIVE";
    public static final String LEDGER_AMOUNT_SCALE = "LEDGER_AMOUNT_SCALE";
    public static final String LEDGER_UNBALANCED = "LEDGER_UNBALANCED";
    public static final String LEDGER_ACCOUNT_NOT_FOUND = "LEDGER_ACCOUNT_NOT_FOUND";
    public static final String LEDGER_ACCOUNT_DISABLED = "LEDGER_ACCOUNT_DISABLED";
    public static final String LEDGER_ALREADY_REVERSED = "LEDGER_ALREADY_REVERSED";
    public static final String LEDGER_REVERSAL_NOT_REVERSIBLE = "LEDGER_REVERSAL_NOT_REVERSIBLE";
    public static final String LEDGER_ACCOUNT_NOT_POSTABLE = "LEDGER_ACCOUNT_NOT_POSTABLE";
    public static final String LEDGER_DIMENSION_UNKNOWN = "LEDGER_DIMENSION_UNKNOWN";
    public static final String LEDGER_DIMENSION_INVALID = "LEDGER_DIMENSION_INVALID";
    public static final String LEDGER_SOURCE_NOT_FOUND = "LEDGER_SOURCE_NOT_FOUND";
    public static final String LEDGER_PARENT_NOT_SUMMARY = "LEDGER_PARENT_NOT_SUMMARY";
    public static final String LEDGER_ACCOUNT_CYCLE = "LEDGER_ACCOUNT_CYCLE";
    public static final String LEDGER_SUMMARY_HAS_ENTRIES = "LEDGER_SUMMARY_HAS_ENTRIES";
    public static final String LEDGER_ACCOUNT_HAS_CHILDREN = "LEDGER_ACCOUNT_HAS_CHILDREN";
    public static final String LEDGER_CURRENCY_INVALID = "LEDGER_CURRENCY_INVALID";
    public static final String LEDGER_RATE_INVALID = "LEDGER_RATE_INVALID";
    public static final String LEDGER_FX_AMOUNT_MISMATCH = "LEDGER_FX_AMOUNT_MISMATCH";
    public static final String LEDGER_UNBALANCED_IN_CURRENCY = "LEDGER_UNBALANCED_IN_CURRENCY";
    /** An export would have more rows than {@code jabiz.reports.export.max-rows} (docs/design/19-reports.md section 4). */
    public static final String REPORT_TOO_LARGE = "REPORT_TOO_LARGE";
    /**
     * A read that takes a whole result (a template or an entity query in a process, a SQL dictionary) would have more
     * rows than {@code jabiz.process.max-read-rows} (decision D32): refused rather than cut short.
     */
    public static final String PROCESS_READ_TOO_LARGE = "PROCESS_READ_TOO_LARGE";
    /**
     * A query did not finish within its time limit (the dataset's {@code queryTimeout} or the template's
     * {@code timeoutMs}): stopped by the database, answered 503 (phase 14q).
     */
    public static final String QUERY_TIMEOUT = "QUERY_TIMEOUT";
    /**
     * A call to an external service failed: refused, timed out, too large an answer, no connection, or an answer the
     * step could not use (decision D38); answered 502.
     */
    public static final String EXTERNAL_CALL_FAILED = "EXTERNAL_CALL_FAILED";
    /** 422: an external job's input holds a secret, which would be stored with the job (decision D38). */
    public static final String EXTERNAL_JOB_INPUT_SECRET = "EXTERNAL_JOB_INPUT_SECRET";
    /**
     * 422: an external job's input is larger than its type stores (64 KiB of JSON unless declared, at most 1 MiB;
     * decisions D38, D50).
     */
    public static final String EXTERNAL_JOB_INPUT_TOO_LARGE = "EXTERNAL_JOB_INPUT_TOO_LARGE";
    /**
     * 422: a file given to an external job does not exist, is of a policy the job does not read, or the requester may
     * not read it; one answer for all three, so that it tells nothing of other people's files (decision D50).
     */
    public static final String EXTERNAL_JOB_INPUT_FILE = "EXTERNAL_JOB_INPUT_FILE";
    /** 422: an external job is given more files, or a larger one, than its type reads (decision D50). */
    public static final String EXTERNAL_JOB_INPUT_FILE_LIMIT = "EXTERNAL_JOB_INPUT_FILE_LIMIT";
    /** 422: the external job to cancel has finished, or was cancelled already (decision D38 item 5). */
    public static final String EXTERNAL_JOB_FINISHED = "EXTERNAL_JOB_FINISHED";
    /**
     * 422: the requester has as many open jobs of the type as it allows, or the reference has one open already
     * (decision D38).
     */
    public static final String EXTERNAL_JOB_LIMIT = "EXTERNAL_JOB_LIMIT";
    /** A report run can supersede an earlier run of the same template only (19 section 5). */
    public static final String REPORT_SUPERSEDE_MISMATCH = "REPORT_SUPERSEDE_MISMATCH";
    /** The run to supersede has been superseded already (19 section 5). */
    public static final String REPORT_ALREADY_SUPERSEDED = "REPORT_ALREADY_SUPERSEDED";
    /** A template a document reads for one row returned none or several (docs/design/22-documents.md section 3). */
    public static final String DOCUMENT_NOT_SINGLE = "DOCUMENT_NOT_SINGLE";
    /** A document would have more rows or bytes than allowed (22 section 3). */
    public static final String DOCUMENT_TOO_LARGE = "DOCUMENT_TOO_LARGE";
    /** Sending a document to an address its data does not name needs {@code document.send.any} (22 section 5). */
    public static final String DOCUMENT_RECIPIENT_NOT_ALLOWED = "DOCUMENT_RECIPIENT_NOT_ALLOWED";
    /** A document was to be sent but neither the request nor its data names an address (22 section 5). */
    public static final String DOCUMENT_NO_RECIPIENT = "DOCUMENT_NO_RECIPIENT";
    /** Sending e-mail needs {@code jabiz.mail.enabled} (22 section 5). */
    public static final String MAIL_DISABLED = "MAIL_DISABLED";
    /** A mail was to go to a user without an e-mail address (18 section 5.6). */
    public static final String MAIL_NO_ADDRESS = "MAIL_NO_ADDRESS";
    /** A mail sent via a sender of the application's ({@code SendMail.via}) was given no sender key (decision D56). */
    public static final String MAIL_SENDER_MISSING = "MAIL_SENDER_MISSING";
    /** A mail's source key (decision D87) longer than 100 characters. */
    public static final String MAIL_SOURCE_INVALID = "MAIL_SOURCE_INVALID";
    /** A mail text uses a placeholder its template does not declare (decision D72); param {@code placeholder}. */
    public static final String MAIL_TEXT_UNKNOWN_PLACEHOLDER = "MAIL_TEXT_UNKNOWN_PLACEHOLDER";
    /**
     * A mail text leaves out a declared parameter or token, or a notification its unsubscribe link (decision D72);
     * param {@code placeholder}.
     */
    public static final String MAIL_TEXT_REQUIRED_PLACEHOLDER = "MAIL_TEXT_REQUIRED_PLACEHOLDER";
    /**
     * A token, sign-in or unsubscribe link of a mail text stands elsewhere than in a link target leading to the
     * application ({@code {baseUrl}}, {@code {entryUrl...}}), e.g. in the text or the subject (decision D72).
     */
    public static final String MAIL_TEXT_SECRET_PLACEMENT = "MAIL_TEXT_SECRET_PLACEMENT";
    /** A link of a mail text is neither http, https, mailto nor relative (decision D72); param {@code url}. */
    public static final String MAIL_TEXT_LINK_NOT_ALLOWED = "MAIL_TEXT_LINK_NOT_ALLOWED";
    /** A link of a mail text leads to a host other than the application's or an allowed one (D72); param {@code host}. */
    public static final String MAIL_TEXT_LINK_HOST = "MAIL_TEXT_LINK_HOST";
    /** A mail text contains an image (decision D72: no tracking pixels). */
    public static final String MAIL_TEXT_IMAGE = "MAIL_TEXT_IMAGE";
    /** A mail text contains raw HTML (decision D72). */
    public static final String MAIL_TEXT_HTML = "MAIL_TEXT_HTML";
    /** The subject or body of a mail text is empty (decision D72). */
    public static final String MAIL_TEXT_EMPTY = "MAIL_TEXT_EMPTY";
    /** The subject of a mail text has more than one line (decision D72). */
    public static final String MAIL_TEXT_SUBJECT_LINE = "MAIL_TEXT_SUBJECT_LINE";
    /** The subject or body of a mail text is longer than configured (decision D72); param {@code limit}. */
    public static final String MAIL_TEXT_TOO_LONG = "MAIL_TEXT_TOO_LONG";
    /**
     * The texts of a mail with a token, sign-in link or declared protected text change only through a controlled
     * change another administrator publishes (decision D72 item 3).
     */
    public static final String MAIL_TEXT_NEEDS_APPROVAL = "MAIL_TEXT_NEEDS_APPROVAL";
    /**
     * The logo of a mail layout is not the application's own ({@code {baseUrl}/...} or a path), e.g. an image of
     * another host (decision D72); param {@code url}.
     */
    public static final String MAIL_LAYOUT_LOGO = "MAIL_LAYOUT_LOGO";
    /** The logo of a mail layout has no alternative text (decision D72). */
    public static final String MAIL_LAYOUT_LOGO_ALT = "MAIL_LAYOUT_LOGO_ALT";
    /** The display name or logo text of a mail layout is more than one line or too long (D72); param {@code limit}. */
    public static final String MAIL_LAYOUT_LINE = "MAIL_LAYOUT_LINE";
    /** The mail layout changes only through a controlled change another administrator publishes (decision D72). */
    public static final String MAIL_LAYOUT_NEEDS_APPROVAL = "MAIL_LAYOUT_NEEDS_APPROVAL";
    /** A one-time token of a mail is unknown, expired, used, superseded or of another purpose (18 section 5.6). */
    public static final String TOKEN_INVALID = "TOKEN_INVALID";
    /**
     * 422: the current password given to verify the address of an account that may have been registered by somebody
     * else is wrong (docs/design/10-security.md section 15.7), or to change one's own password (section 15.8).
     */
    public static final String PASSWORD_INCORRECT = "PASSWORD_INCORRECT";
    /**
     * 422: a user who signs in through an identity provider only has no password to change; a password is set through
     * the password reset (docs/design/10-security.md section 15.8).
     */
    public static final String PASSWORD_NOT_SET = "PASSWORD_NOT_SET";
    /**
     * 404: no live session of the caller's (at the caller's entry) with this id, or of the user named; told alike
     * whether it never existed, has ended or is somebody else's (docs/design/10-security.md section 15.9).
     */
    public static final String SESSION_NOT_FOUND = "SESSION_NOT_FOUND";
    /**
     * 422: the caller's access token does not name its session (issued before sessions were listed), so "the other
     * sessions" cannot be told apart; signing in again gives one that does (section 15.9).
     */
    public static final String SESSION_UNKNOWN = "SESSION_UNKNOWN";
    /**
     * 403: an identity provider vouched for an address that belongs to an account already, so no account is opened and
     * nothing is linked (decision D39 item 2): the user signs in as before and links the provider in their account
     * settings. Told only to whom the provider has just proven the address (docs/design/10-security.md section 12).
     */
    public static final String OIDC_ACCOUNT_EXISTS = "OIDC_ACCOUNT_EXISTS";
    /**
     * 422: starting to link a provider account needs a recent second factor or the current password
     * (docs/design/10-security.md section 12).
     */
    public static final String REAUTHENTICATION_REQUIRED = "REAUTHENTICATION_REQUIRED";
    /**
     * 422: starting to link a provider account needs a recent second factor, and the account has no password to confirm
     * with instead (an account a provider opened): set up a second factor and confirm with it, or set a password through
     * the password reset (docs/design/10-security.md section 12).
     */
    public static final String REAUTHENTICATION_UNAVAILABLE = "REAUTHENTICATION_UNAVAILABLE";
    /** 422: the provider account is linked to another user already. */
    public static final String IDENTITY_IN_USE = "IDENTITY_IN_USE";
    /** 422: the user has linked another account of this provider already (one per provider). */
    public static final String IDENTITY_PROVIDER_LINKED = "IDENTITY_PROVIDER_LINKED";
    /**
     * 422: the account registered itself and its address was never verified, so whoever owns the mailbox may still
     * take it over: it cannot be linked to a provider until the address is verified (section 15.7).
     */
    public static final String IDENTITY_LINK_UNAVAILABLE = "IDENTITY_LINK_UNAVAILABLE";
    /** 422: the round trip of a link through the provider failed (state, code or ID token not accepted). */
    public static final String IDENTITY_LINK_FAILED = "IDENTITY_LINK_FAILED";
    /** 422: removing the link would leave the account without a way to sign in (no password, no other link). */
    public static final String LAST_SIGN_IN_METHOD = "LAST_SIGN_IN_METHOD";
    /** 422: the account was erased already (decision D62): there is nothing left to erase. */
    public static final String ACCOUNT_ERASED = "ACCOUNT_ERASED";
    /**
     * 422: the purge of an erasure cannot run: no maintenance connection is configured
     * ({@code jabiz.erasure.datasource.*}, decision D62 item 3).
     */
    public static final String ERASURE_PURGE_UNAVAILABLE = "ERASURE_PURGE_UNAVAILABLE";

    /** The sign-in entry does not let its users ask for the deletion of their account (section 17.5). 422. */
    public static final String ACCOUNT_DELETION_UNAVAILABLE = "ACCOUNT_DELETION_UNAVAILABLE";

    /**
     * The user holds a protected permission (decision D48): the account is not deleted on a request; its protected
     * roles are removed first, through the four-eyes change. 422.
     */
    public static final String ACCOUNT_DELETION_PROTECTED = "ACCOUNT_DELETION_PROTECTED";

    /** A request to delete the account is pending already (section 17.5). 422. */
    public static final String ACCOUNT_DELETION_PENDING = "ACCOUNT_DELETION_PENDING";

    /** No request to delete the account is pending: nothing to withdraw (section 17.5). 422. */
    public static final String ACCOUNT_DELETION_NONE = "ACCOUNT_DELETION_NONE";

    /**
     * The request did not acknowledge every notice of the application (decision D62 item 7); each notice follows as a
     * violation of its own, with the code {@code erasure.notice.<code>}. 422.
     */
    public static final String ACCOUNT_DELETION_NOTICES = "ACCOUNT_DELETION_NOTICES";
    /** A mail parameter's value is a secret ({@code @Sensitive}); a mail carries no secret but its tokens. */
    public static final String MAIL_PARAM_SECRET = "MAIL_PARAM_SECRET";
    /** Push notifications are off on this system (decision D69). */
    public static final String PUSH_DISABLED = "PUSH_DISABLED";
    /** A device's subscription is not one this server may push to (an endpoint of no allowed push service, bad keys). */
    public static final String PUSH_SUBSCRIPTION_INVALID = "PUSH_SUBSCRIPTION_INVALID";
    /** A push notification was given a secret as a parameter. */
    public static final String PUSH_PARAM_SECRET = "PUSH_PARAM_SECRET";
    /** The parameters of a mail are larger than {limit} characters as JSON. */
    public static final String MAIL_PARAMS_TOO_LARGE = "MAIL_PARAMS_TOO_LARGE";
    /**
     * A mail with a sign-in link names an entry that does not sign in by mailed link, or a path to return to outside
     * that entry's frontend (decision D55).
     */
    public static final String MAIL_SIGN_IN_LINK = "MAIL_SIGN_IN_LINK";
    /** The entry is within its retention period (docs/design/21-audit-retention.md section 3). */
    public static final String RETENTION_ACTIVE = "RETENTION_ACTIVE";
    /** The entry is under a legal hold (21 section 3.3). */
    public static final String LEGAL_HOLD = "LEGAL_HOLD";
    /** The hold has been released already (21 section 3.3). */
    public static final String LEGAL_HOLD_NOT_ACTIVE = "LEGAL_HOLD_NOT_ACTIVE";
    /** A task that is closed already cannot be resolved again (docs/design/18 section 5.3a); params {@code status}. */
    public static final String TASK_NOT_OPEN = "TASK_NOT_OPEN";
    /** An approval's task is closed by deciding the approval, never resolved by hand (18 section 5.3a). */
    public static final String TASK_CLOSED_BY_ITS_PROCESS = "TASK_CLOSED_BY_ITS_PROCESS";
    public static final String APPROVAL_NOT_PENDING = "APPROVAL_NOT_PENDING";
    /**
     * A session of an entry scope prepares or withdraws a case whose open request belongs to another scope, or to none
     * (decision D64): it would supersede what it cannot see.
     */
    public static final String APPROVAL_OTHER_SCOPE = "APPROVAL_OTHER_SCOPE";
    /**
     * {@code APPROVAL_SCOPE_MOVE} was asked to move a request or task whose entry scope has another name, or none,
     * than the one given (decision D76); params {@code id}, {@code scopeName}.
     */
    public static final String APPROVAL_SCOPE_MISMATCH = "APPROVAL_SCOPE_MISMATCH";
    public static final String APPROVAL_OWN_REQUEST = "APPROVAL_OWN_REQUEST";
    public static final String APPROVAL_ALREADY_DECIDED = "APPROVAL_ALREADY_DECIDED";
    public static final String APPROVAL_LIMIT_EXCEEDED = "APPROVAL_LIMIT_EXCEEDED";
    /** Also 400, for an invalid draft rule of the impact preview. */
    public static final String CONTROL_CHANGE_INVALID = "CONTROL_CHANGE_INVALID";
    public static final String CONTROL_CHANGE_NOT_PROPOSED = "CONTROL_CHANGE_NOT_PROPOSED";
    public static final String CONTROL_SAME_PERSON = "CONTROL_SAME_PERSON";
    /** The instance a change was proposed for is no longer the one it would change (decision D40). */
    public static final String CONTROL_TARGET_CHANGED = "CONTROL_TARGET_CHANGED";
    /** 422 where access is given; 403 at the entry of a process. */
    public static final String SOD_CONFLICT = "SOD_CONFLICT";
    /**
     * 422: the write gives a user a protected permission, or resets the credentials of a holder of one, and needs a
     * second administrator's approval (decision D48); params {@code entity}, {@code process} (the one to request it).
     */
    public static final String PROTECTED_CHANGE_REQUIRES_APPROVAL = "PROTECTED_CHANGE_REQUIRES_APPROVAL";
    /** 403: the first administrator may no longer make or decide protected changes once another exists (D48). */
    public static final String BOOTSTRAP_ADMIN_RETIRED = "BOOTSTRAP_ADMIN_RETIRED";
    /** 422: the approver is a user the protected change is for (D48). */
    public static final String APPROVAL_TARGET_USER = "APPROVAL_TARGET_USER";
    /** 422: the protected change is no longer pending (D48). */
    public static final String PROTECTED_CHANGE_NOT_PENDING = "PROTECTED_CHANGE_NOT_PENDING";
    /** A request that everyone set up a new second factor waits for its approval already (decision D78). */
    public static final String MFA_REENROLLMENT_OPEN = "MFA_REENROLLMENT_OPEN";
    /** The request is not waiting for an approval: unknown, approved already or expired (decision D78). */
    public static final String MFA_REENROLLMENT_NOT_PENDING = "MFA_REENROLLMENT_NOT_PENDING";
    /**
     * Values under a retired seal key remain in fields not declared as sealed, which the re-keying does not reach: the
     * retired key cannot be removed (decision D78 item 8).
     */
    public static final String KEY_ROTATION_UNDECLARED_SEALED = "KEY_ROTATION_UNDECLARED_SEALED";
    /**
     * 422: a signed-in user asked to verify an address someone else changed while someone else may know a way into the
     * account (D48, review M-b): the one asking may not be the user.
     */
    public static final String EMAIL_SET_BY_ANOTHER = "EMAIL_SET_BY_ANOTHER";
    /** 422: the user's address is verified already; they set a password with a password reset (D63). */
    public static final String INVITATION_NOT_NEEDED = "INVITATION_NOT_NEEDED";
    /**
     * 422: someone else changed the user's address after the account was created (D63): an invitation goes only to the
     * address entered when it was created, since changing the address is how an account is taken over.
     */
    public static final String INVITATION_ADDRESS_CHANGED = "INVITATION_ADDRESS_CHANGED";
    /**
     * 422: the first launch's waiting role ({@code FIRST_LAUNCH_PENDING}, D82) is given, enabled or changed only by the
     * first launch, and never holds a permission.
     */
    public static final String FIRST_LAUNCH_ROLE_RESERVED = "FIRST_LAUNCH_ROLE_RESERVED";
    /** 422: the user is disabled (D63). */
    public static final String INVITATION_USER_DISABLED = "INVITATION_USER_DISABLED";
    /** The second factor code (or recovery code) is wrong, or the account is locked (10 section 9). */
    public static final String MFA_CODE_INVALID = "MFA_CODE_INVALID";
    /** The user has not set up a second factor. */
    public static final String MFA_NOT_ENROLLED = "MFA_NOT_ENROLLED";
    /** The user has set up a second factor already; an administrator resets it first. */
    public static final String MFA_ALREADY_ENROLLED = "MFA_ALREADY_ENROLLED";
    /** 422: the sign-in entry does not take passkeys, or none are configured (decision D71). */
    public static final String PASSKEY_DISABLED = "PASSKEY_DISABLED";
    /** 422: the user keeps the most passkeys allowed already ({@code jabiz.security.passkeys.max-per-user}). */
    public static final String PASSKEY_LIMIT = "PASSKEY_LIMIT";
    /** 422: the passkey is registered already. */
    public static final String PASSKEY_EXISTS = "PASSKEY_EXISTS";
    /** 422: the passkey's answer does not hold: another challenge, origin or relying party, or a bad signature. */
    public static final String PASSKEY_INVALID = "PASSKEY_INVALID";

    // Conflicts (409)
    public static final String IDEMPOTENCY_KEY_REUSED = "IDEMPOTENCY_KEY_REUSED";

    // Authentication (401)
    public static final String UNAUTHENTICATED = "UNAUTHENTICATED";
    public static final String LOGIN_FAILED = "LOGIN_FAILED";
    /**
     * The challenge of a sign-in's second step is genuine but out of time (decision D103): sign in again. Every
     * other refusal of a challenge stays {@link #LOGIN_FAILED}.
     */
    public static final String CHALLENGE_EXPIRED = "CHALLENGE_EXPIRED";
    /**
     * The password, and the second factor where one applies, are right, but the account does not hold the roles of
     * the sign-in entry, and may join it (decision D104): the problem carries the {@code challenge} that joins and
     * signs in ({@code POST /api/auth/challenge/join}). Never answered before the credentials are proven.
     */
    public static final String JOIN_AVAILABLE = "JOIN_AVAILABLE";
    public static final String INVALID_REFRESH_TOKEN = "INVALID_REFRESH_TOKEN";
    /** A request through an app proxy whose signature, time or tenant does not hold (decision D60); never says which. */
    public static final String APP_PROXY_REFUSED = "APP_PROXY_REFUSED";

    // Access (403)
    public static final String SCOPE_UNAVAILABLE = "SCOPE_UNAVAILABLE";
    public static final String PERMISSION_DENIED = "PERMISSION_DENIED";
    /** The operation needs a recent second factor (docs/design/10-security.md section 10). */
    public static final String MFA_REQUIRED = "MFA_REQUIRED";
    /**
     * The operation, or signing in through this entry, needs a verified e-mail address (decision D36 item 3; 10
     * section 15).
     */
    public static final String EMAIL_NOT_VERIFIED = "EMAIL_NOT_VERIFIED";
    /**
     * The process runs as the system only, through its platform entry point only, or as a sub-process only (decision
     * D41), whatever the caller's permissions.
     */
    public static final String PROCESS_INTERNAL = "PROCESS_INTERNAL";
    /** An application's sign-in guard refused the sign-in after the credentials were found right (D36 item 6). */
    public static final String SIGN_IN_REFUSED = "SIGN_IN_REFUSED";
    /**
     * 422: the sign-in entry does not exist or does not let people register themselves, or its registration roles do
     * not exist (decision D36 item 2). Which entries allow registration is no secret.
     */
    public static final String SIGN_UP_DISABLED = "SIGN_UP_DISABLED";
    /**
     * 403: an application's sign-up guard refused to give the account the entry's registration roles (decision D66);
     * the message is the text of the guard's reason ({@code SIGN_UP_REFUSED.reason.<code>}).
     */
    public static final String SIGN_UP_REFUSED = "SIGN_UP_REFUSED";

    // Files (docs/design/14-files.md): 400 unless noted
    public static final String FILE_TYPE_NOT_ALLOWED = "FILE_TYPE_NOT_ALLOWED";
    /** 413. */
    public static final String FILE_TOO_LARGE = "FILE_TOO_LARGE";
    public static final String FILE_INVALID = "FILE_INVALID";
    public static final String FILE_NOT_FOUND = "FILE_NOT_FOUND";
    public static final String FILE_POLICY_MISMATCH = "FILE_POLICY_MISMATCH";
    /** 422. */
    public static final String FILE_IN_USE = "FILE_IN_USE";
    // Images downloaded from links (decision D75, 14-files.md section 12): 422, one code per reason a link fails
    /** The link is not https (also a redirect to one that is not). */
    public static final String FILE_FETCH_NOT_HTTPS = "FILE_FETCH_NOT_HTTPS";
    /** The link is malformed, carries credentials, or names an unusual host or a port not followed. */
    public static final String FILE_FETCH_LINK_INVALID = "FILE_FETCH_LINK_INVALID";
    /** A host of the link or of a redirect resolves to an address that is not public. */
    public static final String FILE_FETCH_ADDRESS_NOT_PUBLIC = "FILE_FETCH_ADDRESS_NOT_PUBLIC";
    /** More redirects than {@code jabiz.files.fetch.max-redirects}; param {@code max}. */
    public static final String FILE_FETCH_TOO_MANY_REDIRECTS = "FILE_FETCH_TOO_MANY_REDIRECTS";
    /** More bytes than the file policy allows; param {@code max}. */
    public static final String FILE_FETCH_TOO_LARGE = "FILE_FETCH_TOO_LARGE";
    /** What arrived is not an image type the policy accepts; param {@code allowed}. */
    public static final String FILE_FETCH_NOT_IMAGE = "FILE_FETCH_NOT_IMAGE";
    /** Connecting, waiting for data or the whole download took too long. */
    public static final String FILE_FETCH_TIMEOUT = "FILE_FETCH_TIMEOUT";
    /**
     * The download failed otherwise; param {@code reason}: {@code UNRESOLVED}, {@code UNREACHABLE}, {@code TLS},
     * {@code STATUS} or {@code EMPTY}.
     */
    public static final String FILE_FETCH_FAILED = "FILE_FETCH_FAILED";
    /** 422: a role assignment's data period ends before it starts (docs/design/10-security.md section 13.2). */
    public static final String DATA_PERIOD_ORDER = "DATA_PERIOD_ORDER";
    /** 422: an access review of a period that has not ended, or ends before it starts (10 section 13.3). */
    public static final String ACCESS_REVIEW_PERIOD = "ACCESS_REVIEW_PERIOD";
    /** 422: the report an access review refers to is not the access report issued at the end of its period. */
    public static final String ACCESS_REVIEW_REPORT = "ACCESS_REVIEW_REPORT";

    /**
     * 400: an inbound webhook request was not accepted (decision D37); the same whatever the reason, which is only
     * logged.
     */
    public static final String INBOUND_REJECTED = "INBOUND_REJECTED";

    /**
     * 422: a run by hand of a time the job's schedule never names (decision D77); params {@code job},
     * {@code scheduledTime}.
     */
    public static final String JOB_RUN_NOT_SCHEDULED = "JOB_RUN_NOT_SCHEDULED";
    /** 422: a run by hand of a scheduled time still to come (decision D77); params {@code job}, {@code scheduledTime}. */
    public static final String JOB_RUN_NOT_DUE = "JOB_RUN_NOT_DUE";
    /**
     * 422: a run by hand of a scheduled time older than {@code jabiz.jobs.manual-run.max-age} (decision D77); params
     * {@code job}, {@code scheduledTime}, {@code maxAgeDays}.
     */
    public static final String JOB_RUN_TOO_OLD = "JOB_RUN_TOO_OLD";
    /** 409: a run of the job holds its cluster lock, so it cannot be run by hand now (decision D77); param {@code job}. */
    public static final String JOB_BUSY = "JOB_BUSY";

    // Too many requests (429)
    public static final String RATE_LIMITED = "RATE_LIMITED";

    /**
     * 503: the queue before a hot named lock is full, or the wait in it ran out (decision D45); params {@code reason}
     * ({@code QUEUE_FULL} / {@code WAIT_TIMEOUT}) and {@code retryAfter} (seconds).
     */
    public static final String PROCESS_BUSY = "PROCESS_BUSY";

    /**
     * 503: too many sign-ins, registrations or password changes are waiting for password hashing (decision D47);
     * param {@code retryAfter} (seconds).
     */
    public static final String AUTH_BUSY = "AUTH_BUSY";
    /**
     * 503: the first launch is putting the content in place and the application does not serve yet
     * (docs/design/23-first-launch.md section 3); param {@code retryAfter} (seconds).
     */
    public static final String FIRST_LAUNCH_IN_PROGRESS = "FIRST_LAUNCH_IN_PROGRESS";

    public static final List<String> ALL = List.of(
        UNKNOWN_FIELD, INVALID_VALUE, REQUIRED, RULE_EVALUATION_FAILED, REFERENCE_NOT_FOUND, ID_MISMATCH,
        TOO_LONG, NUMERIC_PRECISION, MONETARY_SCALE, NOT_IN_DICTIONARY, UNIQUE_VIOLATION, OPERATOR_NOT_ALLOWED, FILTER_NOT_ALLOWED,
        SORT_NOT_ALLOWED, REASON_REQUIRED, NOT_TEMPORAL, TIME_TRAVEL_NOT_ALLOWED, INVALID_IDEMPOTENCY_KEY,
        IDEMPOTENCY_KEY_NOT_ACCEPTED, PUBLIC_BODY_TOO_LARGE,
        SENSITIVE_FIELD, PASSWORD_TOO_SHORT, PASSWORD_TOO_LONG, TRANSLATION_REQUIRED, PROCESS_ONLY_FIELD,
        DISPLAY_NOT_DECLARED, MASKED_VALUE, DATA_PERIOD_ORDER, ACCESS_REVIEW_PERIOD, ACCESS_REVIEW_REPORT,
        IMMUTABLE_FIELD, ILLEGAL_TRANSITION, INVALID_INITIAL_STATE, STATE_REQUIRED, STATE_CLEARED, OUT_OF_SCOPE,
        GUARD_EVALUATION_FAILED, DATASET_READ_ONLY, ENTITY_READ_ONLY, BATCH_TOO_LARGE, STILL_REFERENCED,
        SCHEDULING_NOT_ALLOWED, NOT_SCHEDULED, NOTHING_TO_REVERT,
        CHECK_EVALUATION_FAILED, PARAM_NOT_FOUND, PARAM_VALUE_INVALID, EFFECTIVE_TIME_NOT_FUTURE, PARAM_CONTROLLED,
        PROCESS_ONLY_DATASET, REVERT_NOT_ALLOWED, WRITE_ONCE,
        LEDGER_TOO_FEW_LINES, LEDGER_TOO_MANY_LINES, LEDGER_AMOUNT_NOT_POSITIVE, LEDGER_AMOUNT_SCALE,
        LEDGER_UNBALANCED, LEDGER_ACCOUNT_NOT_FOUND, LEDGER_ACCOUNT_DISABLED, LEDGER_ALREADY_REVERSED,
        LEDGER_REVERSAL_NOT_REVERSIBLE, LEDGER_ACCOUNT_NOT_POSTABLE, LEDGER_DIMENSION_UNKNOWN, LEDGER_DIMENSION_INVALID,
        LEDGER_SOURCE_NOT_FOUND, LEDGER_PARENT_NOT_SUMMARY, LEDGER_ACCOUNT_CYCLE, LEDGER_SUMMARY_HAS_ENTRIES,
        LEDGER_ACCOUNT_HAS_CHILDREN, LEDGER_CURRENCY_INVALID, LEDGER_RATE_INVALID, LEDGER_FX_AMOUNT_MISMATCH,
        LEDGER_UNBALANCED_IN_CURRENCY, REPORT_TOO_LARGE, PROCESS_READ_TOO_LARGE, QUERY_TIMEOUT, REPORT_SUPERSEDE_MISMATCH,
        EXTERNAL_JOB_INPUT_SECRET, EXTERNAL_JOB_INPUT_TOO_LARGE, EXTERNAL_JOB_FINISHED, EXTERNAL_JOB_LIMIT,
        EXTERNAL_JOB_INPUT_FILE, EXTERNAL_JOB_INPUT_FILE_LIMIT,
        REPORT_ALREADY_SUPERSEDED, DOCUMENT_NOT_SINGLE, DOCUMENT_TOO_LARGE,
        DOCUMENT_RECIPIENT_NOT_ALLOWED, DOCUMENT_NO_RECIPIENT, MAIL_DISABLED, MAIL_NO_ADDRESS, MAIL_SENDER_MISSING, MAIL_SOURCE_INVALID,
        MAIL_TEXT_UNKNOWN_PLACEHOLDER, MAIL_TEXT_REQUIRED_PLACEHOLDER, MAIL_TEXT_SECRET_PLACEMENT,
        MAIL_TEXT_LINK_NOT_ALLOWED, MAIL_TEXT_LINK_HOST, MAIL_TEXT_IMAGE, MAIL_TEXT_HTML, MAIL_TEXT_EMPTY,
        MAIL_TEXT_SUBJECT_LINE, MAIL_TEXT_TOO_LONG, MAIL_TEXT_NEEDS_APPROVAL, MAIL_LAYOUT_LOGO, MAIL_LAYOUT_LOGO_ALT,
        MAIL_LAYOUT_LINE, MAIL_LAYOUT_NEEDS_APPROVAL, TOKEN_INVALID, PASSWORD_INCORRECT, PASSWORD_NOT_SET, SESSION_NOT_FOUND, SESSION_UNKNOWN,
        OIDC_ACCOUNT_EXISTS, REAUTHENTICATION_REQUIRED, REAUTHENTICATION_UNAVAILABLE, IDENTITY_IN_USE, IDENTITY_PROVIDER_LINKED, IDENTITY_LINK_UNAVAILABLE,
        IDENTITY_LINK_FAILED, LAST_SIGN_IN_METHOD, ACCOUNT_ERASED, ERASURE_PURGE_UNAVAILABLE, ACCOUNT_DELETION_UNAVAILABLE,
        ACCOUNT_DELETION_PROTECTED, ACCOUNT_DELETION_PENDING, ACCOUNT_DELETION_NONE, ACCOUNT_DELETION_NOTICES, MAIL_PARAM_SECRET, MAIL_PARAMS_TOO_LARGE, MAIL_SIGN_IN_LINK,
        PUSH_DISABLED, PUSH_SUBSCRIPTION_INVALID, PUSH_PARAM_SECRET,
        RETENTION_ACTIVE, LEGAL_HOLD, LEGAL_HOLD_NOT_ACTIVE,
        TASK_NOT_OPEN, TASK_CLOSED_BY_ITS_PROCESS, APPROVAL_NOT_PENDING, APPROVAL_OTHER_SCOPE, APPROVAL_SCOPE_MISMATCH, APPROVAL_OWN_REQUEST, APPROVAL_ALREADY_DECIDED, APPROVAL_LIMIT_EXCEEDED,
        MFA_REENROLLMENT_OPEN, MFA_REENROLLMENT_NOT_PENDING, KEY_ROTATION_UNDECLARED_SEALED, CONTROL_CHANGE_INVALID, CONTROL_CHANGE_NOT_PROPOSED, CONTROL_SAME_PERSON, CONTROL_TARGET_CHANGED, SOD_CONFLICT,
        PROTECTED_CHANGE_REQUIRES_APPROVAL, BOOTSTRAP_ADMIN_RETIRED, APPROVAL_TARGET_USER, PROTECTED_CHANGE_NOT_PENDING,
        EMAIL_SET_BY_ANOTHER, INVITATION_NOT_NEEDED, INVITATION_ADDRESS_CHANGED, INVITATION_USER_DISABLED,
        FIRST_LAUNCH_ROLE_RESERVED,
        MFA_CODE_INVALID, MFA_NOT_ENROLLED, MFA_ALREADY_ENROLLED,
        PASSKEY_DISABLED, PASSKEY_LIMIT, PASSKEY_EXISTS, PASSKEY_INVALID,
        IDEMPOTENCY_KEY_REUSED,
        UNAUTHENTICATED, LOGIN_FAILED, CHALLENGE_EXPIRED, JOIN_AVAILABLE, INVALID_REFRESH_TOKEN, APP_PROXY_REFUSED,
        SCOPE_UNAVAILABLE, PERMISSION_DENIED, MFA_REQUIRED, EMAIL_NOT_VERIFIED, PROCESS_INTERNAL, SIGN_IN_REFUSED, SIGN_UP_DISABLED, SIGN_UP_REFUSED,
        FILE_TYPE_NOT_ALLOWED, FILE_TOO_LARGE, FILE_INVALID, FILE_NOT_FOUND, FILE_POLICY_MISMATCH, FILE_IN_USE,
        FILE_FETCH_NOT_HTTPS, FILE_FETCH_LINK_INVALID, FILE_FETCH_ADDRESS_NOT_PUBLIC, FILE_FETCH_TOO_MANY_REDIRECTS,
        FILE_FETCH_TOO_LARGE, FILE_FETCH_NOT_IMAGE, FILE_FETCH_TIMEOUT, FILE_FETCH_FAILED,
        INBOUND_REJECTED, JOB_RUN_NOT_SCHEDULED, JOB_RUN_NOT_DUE, JOB_RUN_TOO_OLD, JOB_BUSY,
        RATE_LIMITED, PROCESS_BUSY, AUTH_BUSY, FIRST_LAUNCH_IN_PROGRESS);

    private PlatformErrorCodes() {}
}
