import { cn } from '@jabiz/ui'
import { useTranslation } from 'react-i18next'
import { SPONSOR } from '../../messages'
import type { ContentLanguage } from '../../qb/api'
import './messages'

/**
 * Q127 (board V2): what a Taker sees of the video in the App's videos — the publisher, the title and at most two
 * lines under it, over a still block (the video itself is not played here). No 「开始挑战」 and no reward.
 */
export function PhonePreview({ sponsor, language, title, lead, vertical }: {
  sponsor: string | null
  /** The language shown: the one last typed in, else the first written; none while no title is written. */
  language: ContentLanguage | null
  title: string
  lead: string
  vertical: boolean | null
}) {
  const { t } = useTranslation(SPONSOR)
  return (
    <figure className="flex flex-col items-center gap-3" data-testid="video-preview" data-language={language ?? ''}>
      {/* The caption keeps its line whether a language is known or not. */}
      <figcaption className="text-muted-foreground min-h-5 text-center text-sm">
        {t('videoPub.preview.caption', { language: t(`videoPub.languageNames.${language ?? 'zh'}`) })}
      </figcaption>
      <div className="border-foreground bg-[var(--qb-cover-blank)] relative flex h-[32.5rem] w-[16.5rem] flex-col justify-end
        overflow-hidden rounded-[1.75rem] border-[6px]" data-shape={vertical === false ? 'horizontal' : 'vertical'}>
        {vertical === false && <span aria-hidden className="bg-foreground/20 absolute inset-x-0 top-1/3 block aspect-video" />}
        <div className="text-background relative flex flex-col gap-1.5 bg-gradient-to-t from-black/70 to-transparent px-4 pt-10 pb-5
          text-white" lang={language ?? undefined}>
          <span className="flex items-center gap-2 text-sm font-bold">
            <span aria-hidden className="flex size-6 items-center justify-center rounded-full bg-white/20 text-xs">
              {(sponsor ?? '').trim().slice(0, 1)}</span>
            <span className="truncate" data-testid="video-preview-sponsor">{sponsor ?? ''}</span>
          </span>
          <span className={cn('line-clamp-2 text-base font-extrabold', title.trim() === '' && 'opacity-70')}
            data-testid="video-preview-title">{title.trim() === '' ? t('videoPub.preview.noTitle') : title}</span>
          {/* Two lines are kept for the line under the title, written or not. */}
          <span className="line-clamp-2 min-h-10 text-sm leading-5" data-testid="video-preview-lead">{lead}</span>
        </div>
      </div>
      <p className="text-muted-foreground text-center text-sm">{t('videoPub.preview.note')}</p>
    </figure>
  )
}
