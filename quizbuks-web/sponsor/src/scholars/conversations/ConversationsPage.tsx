import { useIsMobile } from '@jabiz/ui'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CONVERSATIONS_QUERY, readConversationList, type ConversationStatus } from '../../conversations/api'
import { SPONSOR } from '../../messages'
import { useLocation } from '../../qb/router'
import { AreaPageHeader } from '../../shell/AreaPageHeader'
import { CONV_IDS } from './ids'
import { Thread } from './Thread'
import { ThreadList } from './ThreadList'
import './messages'

const listKey = (status: ConversationStatus) => [...CONVERSATIONS_QUERY, 'list', status] as const

/**
 * The Takers' conversations (Q119e, board S18; Q82 before it): on a wide screen the list on the left and the open
 * conversation on the right, the first row's when the address names none; on a phone the list alone at
 * `/scholars/conversations` and the conversation alone at its own address (back by the gesture, no back bar). The
 * closed filter rides on the address (`?status=closed`), so that it stays while going from row to row.
 */
export function ConversationsPage({ conversationId }: { conversationId?: string }) {
  const { t } = useTranslation(SPONSOR)
  const { search } = useLocation()
  const phone = useIsMobile()
  const [now] = useState(() => new Date())
  const status: ConversationStatus = new URLSearchParams(search).get('status') === 'closed' ? 'CLOSED' : 'OPEN'
  const open = useQuery({ queryKey: listKey('OPEN'), queryFn: () => readConversationList('OPEN') })
  const closed = useQuery({ queryKey: listKey('CLOSED'), queryFn: () => readConversationList('CLOSED'),
    enabled: status === 'CLOSED' })
  const list = status === 'CLOSED' ? closed : open
  const selected = conversationId ?? (phone ? null : list.data?.rows[0]?.conversationId ?? null)
  const showList = !phone || !conversationId
  return (
    <div className="flex flex-col gap-[18px]" data-testid={CONV_IDS.page}>
      <AreaPageHeader title={t('conversations.title')} description={t('conversations.intro')} />
      <div className="flex flex-wrap items-stretch gap-5">
        {showList && (
          <ThreadList status={status} openCount={open.data?.total} rows={list.data?.rows}
            loading={list.isPending} failed={list.isError} onRetry={() => void list.refetch()} selected={selected}
            now={now} />
        )}
        {selected && <Thread key={selected} conversationId={selected} now={now} />}
      </div>
    </div>
  )
}
