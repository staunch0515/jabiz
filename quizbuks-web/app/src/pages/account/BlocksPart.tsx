import { Ban } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { BlockList } from '../../blocks/BlockList'
import { TitleLead } from '../../frame/PageLead'
import { APP } from '../../messages'
import { LikedTopics } from '../LikedTopics'
import './messages'

/**
 * Blocks and topics (board ㉛; Q121f): the topics liked first, as pills, with "home shows only topics you like" (F-S9);
 * a line, then everything blocked, each unblocked on its own (F-S8).
 */
export function BlocksPart() {
  const { t } = useTranslation(APP)
  return (
    <section className="flex flex-col" aria-labelledby="account-part-title" data-testid="account-blocks-page">
      <TitleLead icon={Ban} id="account-part-title" title={t('set.blocks.title')} />
      <section className="flex flex-col gap-2.5 pt-1 pb-3.5" data-testid="account-topics">
        <h2 id="blocks-liked" className="text-base font-extrabold">{t('set.blocks.liked')}</h2>
        <LikedTopics labelledBy="blocks-liked" />
      </section>
      <div aria-hidden className="bg-border h-px" />
      <section className="flex flex-col gap-1 pt-3.5 pb-1.5" data-testid="account-blocks">
        <h2 id="blocks-blocked" className="text-base font-extrabold">{t('set.blocks.blocked')}</h2>
        <p className="text-muted-foreground text-[13px] leading-normal">{t('set.blocks.blockedHint')}</p>
      </section>
      <BlockList labelledBy="blocks-blocked" />
    </section>
  )
}
