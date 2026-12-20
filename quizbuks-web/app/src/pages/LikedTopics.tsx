import { Label, notify, Skeleton, Switch } from '@jabiz/ui'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { Loading } from '../frame/Placeholder'
import { APP } from '../messages'
import { DEFAULT_SETTINGS, saveMySettings, type UserSettings } from '../qb/api'
import { TEMPLATE } from '../qb/ids'
import { problemText } from '../qb/problems'
import { SETTINGS_QUERY, useSoundSetting } from '../qb/SoundSettings'
import { byCode, offered, readTopics, topicName } from '../qb/topics'
import './account/messages'
import { ROW_SWITCH } from './account/rowSwitch'
import { Chip } from './location/Chip'

/** The query of the word list as the app reads it. */
export const TOPICS_QUERY = ['qb', 'topics'] as const

/**
 * A taker's liked topics and strict mode (F-S9; board ㉛, Q121f): a pill a word of the platform's list (in the reader's
 * language), each change saved at once; a word liked before and no longer offered stays listed, ticked,
 * until unticked. Strict mode leaves the home and its shelf of short videos only the quizzes sharing a liked topic
 * (the server applies it: `qb.app.feed`); it needs a liked topic to turn on and turns off any time.
 */
export function LikedTopics({ labelledBy }: { labelledBy?: string } = {}) {
  const { t, i18n } = useTranslation(APP)
  const id = useId()
  const queryClient = useQueryClient()
  const settings = useSoundSetting()
  const topics = useQuery({ queryKey: TOPICS_QUERY, queryFn: () => readTopics(TEMPLATE.appTopics), staleTime: 300_000 })
  const liked = settings.data?.likedTopics ?? []
  const strict = settings.data?.strictTopics === true
  const words = byCode(topics.data ?? [])
  const choices = offered(topics.data ?? [], i18n.language)
  // Liked before and no longer offered (deactivated, or merged into another): shown until unticked.
  const kept = liked.filter((code) => !choices.some((topic) => topic.topicId === code))
  const save = useMutation({
    mutationFn: (change: Pick<UserSettings, 'likedTopics' | 'strictTopics'>) => saveMySettings(change),
    onMutate: (change) => {
      const before = queryClient.getQueryData<UserSettings>(SETTINGS_QUERY)
      queryClient.setQueryData<UserSettings>(SETTINGS_QUERY, { ...(before ?? DEFAULT_SETTINGS), ...change })
      return { before }
    },
    onError: (error, _change, saved) => {
      queryClient.setQueryData<UserSettings>(SETTINGS_QUERY, saved?.before ?? DEFAULT_SETTINGS)
      notify.error(problemText(error))
    },
    onSuccess: (saved) => queryClient.setQueryData<UserSettings>(SETTINGS_QUERY, saved),
    // The home asks again (the server reads the settings itself).
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['qb', 'feed'] }),
  })
  const busy = settings.isPending || save.isPending
  const toggle = (code: string, on: boolean) => {
    const next = on ? [...liked, code] : liked.filter((each) => each !== code)
    // The last liked topic stays while strict mode is on (the server refuses it): turn strict mode off first.
    if (next.length === 0 && strict) {
      notify.error(t('topics.strictNeedsTopics'))
      return
    }
    save.mutate({ likedTopics: next })
  }
  const chip = (code: string, on: boolean, note?: string) => (
    <Chip key={code} on={on} disabled={busy} data-testid={`liked-topic-${code}`} onClick={() => toggle(code, !on)}>
      {topicName(code, words, i18n.language)}
      {note && <span className="sr-only">{` (${note})`}</span>}
    </Chip>
  )
  return (
    <div className="flex flex-col gap-2.5" data-testid="liked-topics">
      {topics.isPending ? (
        // A row of chips' shapes, the chips' own height (2026-12-20: a list row's placeholder moved what is under it).
        <Loading data-testid="liked-topics-loading" className="flex-row flex-wrap gap-2">
          {[64, 88, 72, 56].map((width) => (
            <Skeleton key={width} style={{ width }} className="h-[34px] rounded-full motion-reduce:animate-none" />
          ))}
        </Loading>
      ) : topics.isSuccess && choices.length === 0 && kept.length === 0 ? (
        // A chip row's height, as the chips' placeholder (2026-12-20).
        <p className="text-muted-foreground flex min-h-[34px] items-center text-sm" data-testid="liked-topics-none">{t('topics.none')}</p>
      ) : (
        <div role="group" className="flex flex-wrap gap-2" aria-labelledby={labelledBy}>
          {kept.map((code) => chip(code, true, t('topics.noLonger')))}
          {choices.map((topic) => chip(topic.topicId, liked.includes(topic.topicId)))}
        </div>
      )}
      <div className="flex items-center gap-3 pt-1.5" data-testid="strict-topics">
        <span className="flex flex-1 flex-col gap-0.5">
          <Label htmlFor={`${id}-strict`} className="text-[15px] font-normal">{t('set.blocks.strict')}</Label>
          <span id={`${id}-strict-hint`} className="text-muted-foreground text-[13px]">
            {!strict && liked.length === 0 ? t('topics.strictNeedsTopics') : t('set.blocks.strictHint')}
          </span>
        </span>
        {/* On needs a liked topic; off always works. */}
        <Switch id={`${id}-strict`} className={ROW_SWITCH} checked={strict} data-testid="strict-topics-switch"
          disabled={busy || (!strict && liked.length === 0)} aria-describedby={`${id}-strict-hint`}
          onCheckedChange={(checked) => save.mutate({ strictTopics: checked })} />
      </div>
    </div>
  )
}
