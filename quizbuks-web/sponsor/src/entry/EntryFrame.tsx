import { EntryLayoutProvider, useEntryNotices, type EntryIntro } from '@jabiz/ui'
import { Fragment, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { SPONSOR } from '../messages'
import { APP_BASE } from '../publishing/paths'
import { BrandMark } from '../qb/BrandMark'
import { Phrases } from '../qb/phrases/Phrases'
import { EntryLegalLinks } from '../qb/LegalLinks'
import './words'

/**
 * The texts the entry pages' footer links to: board S1's help · Sponsor terms · privacy policy, and the commerce notice
 * kept for compliance (the client, 2026-12-05).
 */
const ENTRY_LINKS = ['TERMS_SPONSOR', 'PRIVACY', 'COMMERCE_NOTICE'] as const

/**
 * A sentence of the messages broken where it has a newline (S1's heading is two lines), each line breaking only
 * between phrases (qb/phrases).
 */
export function lines(text: string): ReactNode {
  const parts = text.split('\n')
  return parts.map((part, index) => <Fragment key={index}>{index > 0 && <br />}<Phrases>{part}</Phrases></Fragment>)
}

/** S1 S2: the brand's mark, the product's name 800 and 「发起方」 lighter, as the frame's wordmark on the dark column; one line. */
export function EntryWordmark() {
  const { t } = useTranslation(SPONSOR)
  return (
    // One line always (the phone's dark strip, beside the language links); under 380 px a step smaller, so that wider
    // fonts than the boards' (Linux) still leave room for the links.
    <span className="inline-flex items-center gap-2 whitespace-nowrap max-[23.75rem]:gap-1.5" data-testid="wordmark">
      <BrandMark className="size-7 shrink-0 max-[23.75rem]:size-6" />
      <span className="text-[0.9375rem] tracking-tight max-[23.75rem]:text-[0.8125rem]">
        <span className="font-extrabold">{t('shell.wordmark.product')}</span>{' '}
        <span className="font-medium opacity-75">{t('shell.wordmark.role')}</span>
      </span>
    </span>
  )
}

/**
 * The column's sentence, points and the four steps (S1a S1b), in the page's language. The steps are on every entry
 * page, not only signing up: the column must be the same on 登录 and 注册, so switching moves nothing (需求方
 * 2026-12-19, over board S1a, which had no steps). On a phone the template leaves the steps out (the strip has the
 * points only), on both tabs alike.
 */
export function useEntryIntro(): EntryIntro {
  const { t } = useTranslation(SPONSOR)
  return {
    sentence: lines(t('entry.sentence')),
    points: [t('entry.point1'), t('entry.point2'), t('entry.point3')].map((point) => <Phrases key={point}>{point}</Phrases>),
    aside: <BecomingSteps />,
  }
}

/** S1b: the four steps of becoming a Sponsor, under the points of the column. */
export function BecomingSteps() {
  const { t } = useTranslation(SPONSOR)
  return (
    <div className="flex flex-col gap-2.5 rounded-2xl bg-[color-mix(in_oklab,var(--entry-panel-foreground,var(--primary-foreground))_8%,transparent)] px-4.5 py-4" data-testid="entry-steps">
      <span className="text-[0.9375rem] font-extrabold">{t('entry.steps.title')}</span>
      <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-[0.9375rem] leading-normal">
        <li>{t('entry.steps.verify')}</li>
        <li>{t('entry.steps.gate')}</li>
        <li>{t('entry.steps.apply')}</li>
        <li>{t('entry.steps.review')}</li>
      </ol>
    </div>
  )
}

/**
 * The pages before a session in the platform's entry template (phase 17zk; Q119h, boards S1a S1b and S2, platform
 * 17zz38's panel look): a full-height column of the Sponsor app's name, the sentence as the heading, the three points
 * and the way to the Takers' app at its foot; the languages side by side over the card; no appearance switch (the
 * boards have none); the help and the two texts under the card. The offline notice over the page as before.
 */
export function EntryPages({ children }: { children: ReactNode }) {
  const { t } = useTranslation(SPONSOR)
  const notices = useEntryNotices({ update: false })
  return (
    <EntryLayoutProvider
      look="panel"
      languageChoice="links"
      // S1a S1b: the fields' labels above their boxes (17zz42).
      fieldLabels="above"
      // 需求方 2026-12-19: a field's error comes into a line kept for it, so nothing under the field moves (17zz63).
      fieldMessages="reserved"
      appearance={false}
      // S2: the ✓ ✉ ! above each card's title.
      titleIcons
      // S2-6: the ! of a link that is no good in the board's warm orange, not red (17zz43; colours in desk.css).
      alertTone="warning"
      // S1a ③: on a phone the dark column stacks above the card with the three ✓ points (17zz43).
      phonePoints
      brand={<EntryWordmark />}
      intro={useEntryIntro()}
      notices={notices}
      links={<EntryLegalLinks kinds={ENTRY_LINKS} />}
      otherEntry={{ text: t('entry.toTaker'), href: `${APP_BASE}login`, link: t('entry.toTakerLink') }}
    >
      {children}
    </EntryLayoutProvider>
  )
}
