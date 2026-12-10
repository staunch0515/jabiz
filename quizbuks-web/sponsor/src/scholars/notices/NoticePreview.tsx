import { useTranslation } from 'react-i18next'
import { SPONSOR } from '../../messages'
import { useMySponsor } from '../../profile/api'
import { NOTICE_ID } from './ids'
import './messages'

/**
 * "学者在 App 的通知里看到的样子" (board S19): a phone's notification with the Sponsor as sender, the title, the plain
 * text and the one button, beside the note on when it goes out.
 */
export function NoticePreview({ title, body, lang, note }: { title: string; body: string; lang?: string;
  note: string }) {
  const { t } = useTranslation(SPONSOR)
  const sponsor = useMySponsor()
  const name = sponsor.data?.company || sponsor.data?.contactName || ''
  return (
    <div className="bg-background flex flex-wrap items-start gap-3.5 rounded-xl p-3" data-testid={NOTICE_ID.preview}>
      <div className="bg-card border-qb-device-frame flex w-[210px] flex-none flex-col gap-1.5 rounded-[20px] border-[6px] p-3"
        aria-hidden>
        <span className="text-muted-foreground text-[10px]">{t('scholarNotices.preview.from', { name })}</span>
        <span className="text-[13px] font-extrabold break-words" lang={lang}>{title}</span>
        <span className="text-[11px] leading-relaxed break-words whitespace-pre-wrap" lang={lang}>{body}</span>
        <span className="bg-foreground text-background flex h-7 items-center justify-center rounded-full text-[11px]
          font-bold">{t('scholarNotices.preview.viewQuiz')}</span>
      </div>
      <p className="text-muted-foreground min-w-[160px] flex-1 text-[13px] leading-relaxed">{note}</p>
    </div>
  )
}
