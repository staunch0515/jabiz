/**
 * The names the QuizBuks front ends call on the server (backend/quizbuks): processes, SQL templates, datasets,
 * dictionaries and file policies. QuizBuks has no endpoints of its own: everything goes through the platform's
 * generic ones (`/api/processes`, `/api/queries`, `/api/datasets`, `/api/dictionaries`, `/api/files`).
 *
 * This folder (`src/qb`) is the same in both SPAs (`quizbuks-web/app`, `quizbuks-web/sponsor`); CI compares them.
 */

/** Processes (`identity.ProfileProcesses`, `identity.SponsorProcesses`, `settings.SettingsProcesses`). */
export const PROCESS = {
  profileSave: 'QB_PROFILE_SAVE',
  settingsSave: 'QB_SETTINGS_SAVE',
  sponsorApply: 'QB_SPONSOR_APPLY',
  sponsorProfileSave: 'QB_SPONSOR_PROFILE_SAVE',
} as const

/** SQL templates. */
export const TEMPLATE = {
  mySignIns: 'qb.me.sign-ins',
  /** F-S9: the word list of topics, as the app (a taker's liked topics) and the sponsor console read it. */
  appTopics: 'qb.app.topics',
  sponsorTopics: 'qb.sponsor.topics',
} as const


/** Datasets (`identity.QbAccounts`, `country.QbCountries`, `settings.QbSettings`). */
export const DATASET = {
  myProfile: 'urn:jabiz:dataset:me:QbProfile',
  mySettings: 'urn:jabiz:dataset:me:QbUserSettings',
  mySponsor: 'urn:jabiz:dataset:sponsor:QbSponsor',
  countries: 'urn:jabiz:dataset:default:QbCountry',
} as const

/** Dictionaries. */
export const DICTIONARY = {
  currency: 'urn:jabiz:dict:quizbuks:currency',
  sponsorReviewStatus: 'urn:jabiz:dict:quizbuks:sponsor-review-status',
  loginOutcome: 'urn:jabiz:dict:platform:login-outcome',
} as const

/** File policies. */
export const FILE_POLICY = {
  sponsorAvatar: 'qb.sponsor-avatar',
} as const

/**
 * Answering (`play.AttemptProcesses`, `play.AttemptFinishing`, `play.PlayConfig`; templates `queries/qb/app`): what
 * the app's feed, detail, play, result and history pages call (docs/quizbuks/plans/QP-pages.md, QP2).
 */
export const PLAY = {
  view: 'QB_VIEW',
  start: 'QB_ATTEMPT_START',
  save: 'QB_ATTEMPT_SAVE',
  submit: 'QB_ATTEMPT_SUBMIT',
  /** A finished attempt's questions as shown and its answers, read any time later (Q20). */
  result: 'QB_ATTEMPT_RESULT',
  /** Q22: the taker confirms or disputes a cash reward; their open ones. */
  cashConfirm: 'QB_CASH_REWARD_CONFIRM',
  cashDispute: 'QB_CASH_REWARD_DISPUTE',
  cashRewards: 'qb.app.cash-rewards',
  /** Q22b: what a scanned redeem code stands for, the collection of a prize by it, and the taker's own prizes. */
  redeemCheck: 'QB_REDEEM_TOKEN_CHECK',
  redeemClaim: 'QB_REDEMPTION_CLAIM',
  redemptions: 'qb.app.redemptions',
  /** Q33: the winner opens a digital prize's content (recorded), says it works, or reports a problem with it. */
  digitalOpen: 'QB_DIGITAL_PRIZE_OPEN',
  digitalConfirm: 'QB_DIGITAL_PRIZE_CONFIRM',
  digitalDispute: 'QB_DIGITAL_PRIZE_DISPUTE',
  feed: 'qb.app.feed',
  /** Q122a: the search's tab "Sponsors" (board ⑫). */
  searchSponsors: 'qb.app.search-sponsors',
  publication: 'qb.app.publication',
  publicationTiers: 'qb.app.publication-tiers',
  /** Q121b: how many hold an achievement (the start page's reward card). */
  achievementHolders: 'qb.app.achievement-holders',
  history: 'qb.app.history',
  /** Q127: one video publication watched long enough in the video mode (`videoview/`). */
  videoView: 'QB_VIDEO_VIEW_REPORT',
} as const

/**
 * Customer matching (`audience.ProfileAttributeProcesses`, `publishing.PublicationAudience`, `audience.QbAudience`;
 * docs/quizbuks/plans/Q47-audience.md): the taker's own answers, a draft's conditions and their rounded count.
 */
export const AUDIENCE = {
  attributesSave: 'QB_PROFILE_ATTRIBUTES_SAVE',
  myAttributes: 'urn:jabiz:dataset:me:QbProfileAttribute',
  conditionsSave: 'QB_PUBLICATION_AUDIENCE_SAVE',
  count: 'QB_AUDIENCE_COUNT',
  sponsorConditions: 'urn:jabiz:dataset:sponsor:QbPublicationCriterion',
  /** Q119r: the platform's achievements a condition may name. */
  platformAchievements: 'qb.sponsor.platform-achievements',
  /** P30 (「在我这里」): the Sponsor's quizzes, tier levels and achievements a condition may name. */
  hereValues: 'qb.sponsor.audience-here-values',
  /** 422: the caller's profile does not meet the publication's conditions. */
  notMatched: 'QB_AUDIENCE_NOT_MATCHED',
  /**
   * Q47c (docs/quizbuks/plans/Q47c-audience-billing.md): a draft's rule fee as its saved conditions and run would
   * cost, with each rule's state and the daily price that applies to the sponsor.
   */
  feeQuote: 'QB_AUDIENCE_FEE_QUOTE',
  /** 422: headquarters closed the rule; sponsors cannot choose it now. */
  ruleClosed: 'QB_AUDIENCE_RULE_CLOSED',
} as const

/** The widths the policy `qb.content.image` keeps of every image (covers, questions, options, materials). */
export const CONTENT_IMAGE_VARIANTS = ['w320', 'w640', 'w1280'] as const

/**
 * Terms, privacy and help (`messaging.LegalProcesses`, `messaging.QbLegal`; templates `queries/qb/public`,
 * `queries/qb/me`; docs/quizbuks/plans/Q7-messages-legal.md, Q7b).
 */
export const LEGAL = {
  accept: 'QB_CONSENT_ACCEPT',
  /** Anonymous (`GET /api/public/queries/{id}`). */
  publicLegal: 'qb.public.legal',
  /** Every country's code and name, for the welcome step at the sign-up link (T3, ㉟b). */
  publicCountries: 'qb.public.countries',
  publicLegalVersion: 'qb.public.legal-version',
  publicLegalHistory: 'qb.public.legal-history',
  publicFaq: 'qb.public.faq',
  myConsents: 'qb.me.consents',
  mySupport: 'qb.me.support',
  /** What each front end asks its users to accept. */
  appKinds: ['TERMS_APP', 'PRIVACY'],
  sponsorKinds: ['TERMS_SPONSOR', 'PRIVACY'],
} as const

/** Error codes the pages react to (the server translates every `QB_*` message itself). */
export const CODE = {
  /** 422 from the platform: a setting the server reads has no value yet; shown as `unavailable`, never as is. */
  paramNotFound: 'PARAM_NOT_FOUND',
  userBanned: 'QB_USER_BANNED',
  emailNotVerified: 'EMAIL_NOT_VERIFIED',
  attemptAlreadyTaken: 'QB_ATTEMPT_ALREADY_TAKEN',
  attemptExpired: 'QB_ATTEMPT_EXPIRED',
  /** Q124: a new attempt of the gate quiz of becoming a Sponsor with a push code that was stopped (board ㉕+c). */
  pushCodeStopped: 'QB_PUSH_CODE_STOPPED',
  attemptNotInProgress: 'QB_ATTEMPT_NOT_IN_PROGRESS',
  attemptFinished: 'QB_ATTEMPT_FINISHED',
  /** 422: the terms in effect are to be accepted first (the consent prompt shows them). */
  consentRequired: 'QB_CONSENT_REQUIRED',
  /** 422: the page showed versions no longer in effect (reload them). */
  termsOutdated: 'QB_TERMS_OUTDATED',
  /** 503: the queue before a hot quiz's lock is full or its wait ran out (platform decision D45); try again later. */
  processBusy: 'PROCESS_BUSY',
} as const

/**
 * The AI help (F-C10, `help.HelpProcesses`, templates `queries/qb/me/help-*`; docs/quizbuks/plans/impl/F-C10.md): a
 * Taker's at the help page, a Sponsor's in the header's panel. Each process is the caller's own.
 */
export const HELP = {
  ask: 'QB_HELP_ASK',
  rate: 'QB_HELP_RATE',
  escalate: 'QB_HELP_ESCALATE',
  close: 'QB_HELP_CLOSE',
  settings: 'qb.me.help-settings',
  threads: 'qb.me.help-threads',
  messages: 'qb.me.help-messages',
  /** The permission of asking (Takers and Sponsors hold it). */
  use: 'qb.help.use',
} as const

/** The AI help's problems the pages answer with something of their own (the server's text shows besides). */
export const HELP_CODE = {
  disabled: 'QB_HELP_DISABLED',
  dailyLimit: 'QB_HELP_DAILY_LIMIT',
  monthlyLimit: 'QB_HELP_MONTHLY_LIMIT',
  waiting: 'QB_HELP_WAITING',
  closed: 'QB_HELP_CLOSED',
  alreadyEscalated: 'QB_HELP_ALREADY_ESCALATED',
  textTooLong: 'QB_HELP_TEXT_TOO_LONG',
  /** A job's failure: the help was asked to answer a quiz. */
  quizRefused: 'QB_HELP_QUIZ_REFUSED',
} as const

/**
 * Knowledge graphs as the pages read them (F-S3, docs/quizbuks/plans/impl/F-S3.md §2): a Taker's ("my maps", one map,
 * and the feed's `tree` parameter for what they can start), anybody's on a Sponsor's page, and a Sponsor's own.
 */
export const TREE = {
  myTrees: 'qb.app.trees',
  tree: 'qb.app.tree',
  /** Q122d: how many have lit each node (from the minimum group up). */
  litCounts: 'qb.app.tree-lit-counts',
  /** P25: the next issues of series bound to a graph's nodes (⑱). */
  upcoming: 'qb.app.tree-upcoming',
  publicPageTree: 'qb.public.sponsor-page-tree',
  sponsorTrees: 'qb.sponsor.trees',
  sponsorVersions: 'qb.sponsor.tree-versions',
  sponsorTree: 'qb.sponsor.tree',
  sponsorBindable: 'qb.sponsor.tree-bindable-nodes',
  /** F-S3e: the platform's nodes a Sponsor's map may name in its conditions. */
  sponsorReferenceable: 'qb.sponsor.tree-referenceable-nodes',
  /** Q118a2-2: the achievements the conditions of the caller's graph may name. */
  sponsorConditionAchievements: 'qb.sponsor.condition-achievements',
  /** F-S3d: the Sponsor's editor (`tree.TreeProcesses`). */
  create: 'QB_TREE_CREATE',
  save: 'QB_TREE_DRAFT_SAVE',
  submit: 'QB_TREE_SUBMIT',
  withdraw: 'QB_TREE_WITHDRAW',
  /** A save or submit refused because the graph changed since the page read it. */
  changedCode: 'QB_TREE_CHANGED',
} as const
