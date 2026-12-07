import { useAuth } from '@jabiz/client'
import { Button, cn, EntryLayout, MailUnsubscribe, type MailUnsubscribeResult } from '@jabiz/ui'
import { Trans, useTranslation } from 'react-i18next'
import { Bone, Loading } from '../../frame/Placeholder'
import { APP } from '../../messages'
import { ChevronRight } from 'lucide-react'
import { Link } from '../../qb/router'
import { OUTLINE_PILL } from '../../share/site/style'
import './unsubscribeTexts'

/** ㉚ 通知: where the row under the answer leads; signed out, through the sign-in and back. */
const NOTIFY_PATH = '/account/mail'

/**
 * Board ㉚b 退订 (taker canvas, `Unsubscribe.dc.html`): the page a notification mail's unsubscribe link opens, drawn
 * with the platform's block (decision D92) in the entry pages' template. It names what is off and for which masked
 * address, offers 「点错了，继续寄」 (the same link turns it on again within seven days), leads to all of ㉚'s settings,
 * and says which mails cannot be unsubscribed.
 */
export function UnsubscribePage({ search }: { search: string }) {
  return <MailUnsubscribe search={search} render={(result) => <Answer {...result} />} />
}

function Answer({ state, displayName, address, undo }: MailUnsubscribeResult) {
  const { t } = useTranslation(APP)
  const { signedIn } = useAuth()
  const off = state === 'done' || state === 'restoring'
  const named = displayName != null
  // The kind and the address in the board's words; the platform's generic sentence when the server named neither.
  const lead = (key: 'off' | 'on') => named
    ? <Trans t={t} i18nKey={address ? `unsub.${key}Named` : `unsub.${key}NamedNoAddress`}
      values={{ name: displayName, address }} components={{ b: <b className="font-bold" /> }} />
    : t(`unsub.${key}`)
  const title = state === 'working' ? t('unsub.workingTitle')
    : off ? t('unsub.offTitle')
      : state === 'restored' ? t('unsub.onTitle')
        : t(`unsub.${state}Title`)
  const text = off ? lead('off')
    : state === 'restored' ? lead('on')
      : state === 'working' ? null : t(`unsub.${state}`)
  return (
    <EntryLayout title={title} testId="mail-unsubscribe">
      {/* One live region whose content changes, as the platform's own page: the answer is announced once. */}
      <div aria-live="polite" aria-atomic="true" data-testid="unsubscribe-state" data-state={state}
        className="flex flex-col gap-3">
        {state === 'working' ? (
          // ⑦d: grey placeholders, never a spinner, while the link is posted.
          <Loading className="gap-2" data-testid="unsubscribe-working">
            <Bone.Bar />
            <Bone.Bar width={66} />
          </Loading>
        ) : (
          <p className="text-base leading-relaxed" data-testid="unsubscribe-text">{text}</p>
        )}
      </div>
      {off && (
        // Unfilled in both appearances (the platform's outline fills itself in dark, where it reads as disabled); the
        // board's pill has the darker outline line (#cfd9d6, `--qb-outline`).
        <Button type="button" variant="outline" className={cn(OUTLINE_PILL, 'w-full border-(--qb-outline)')}
          onClick={undo} disabled={state === 'restoring'}
          data-testid="unsubscribe-undo">
          {t('unsub.undo')}
        </Button>
      )}
      {state !== 'working' && (
        // ㉚b: one row between two lines, as wide as the text; the whole row is the link (no loose text links).
        <Link to={signedIn ? NOTIFY_PATH : `/login?next=${encodeURIComponent(NOTIFY_PATH)}`}
          data-testid="unsubscribe-settings"
          className="border-border hover:bg-accent/60 flex items-center gap-3 border-y py-3.5">
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="text-[15px] leading-snug font-bold">{t('unsub.settings')}</span>
            <span className="text-muted-foreground text-[13px] leading-snug">{t('unsub.settingsHint')}</span>
          </span>
          <ChevronRight aria-hidden className="text-muted-foreground size-[18px] shrink-0" />
        </Link>
      )}
      <p className="text-muted-foreground text-[13px] leading-normal" data-testid="unsubscribe-foot">
        {t('unsub.foot')}
      </p>
    </EntryLayout>
  )
}
