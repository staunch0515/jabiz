import { i18n } from '@jabiz/client'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { shownLanguages } from '../qb/api'
import type { SponsorRef } from '../qb/customItems'
import { readFeed, type FeedCard } from '../qb/play'
import { useMainlandChina } from '../qb/region'
import { useSoundSetting } from '../qb/SoundSettings'

/** At most this many of the publications a taker misses for want of answers are read (the home shows one line). */
const PROMPT_LIMIT = 50

export const PROMPTS_QUERY = ['qb', 'feed', 'prompts'] as const

/**
 * The publications the taker misses only for not having answered a Sponsor's custom items (`qb.app.feed` with
 * `prompts`: every other condition of the home applies, so what answering opens is what the home would then show).
 */
export function usePromptCards(country: string | null, enabled = true) {
  const [at] = useState(() => new Date().toISOString())
  const settings = useSoundSetting()
  const languages = shownLanguages(settings.data, i18n.language)
  const region = useMainlandChina()
  return useQuery({
    queryKey: [...PROMPTS_QUERY, at, country, languages, region.mainlandChina],
    queryFn: async () => (await readFeed({ at, country, languages, mainlandChina: region.mainlandChina, prompts: true,
      sort: 'newest', limit: PROMPT_LIMIT })).items,
    enabled: enabled && !settings.isPending && !region.pending,
  })
}

/** A Sponsor the home asks the taker to answer: their name, the way to their questions, how many are missing. */
export interface Prompt {
  company: string | null
  ref: SponsorRef
  keys: string[]
  endAt: string
}

/**
 * The one line of the home (①+): the Sponsor of the publication that ends first among those missed, with every
 * item of theirs missing across their publications.
 */
export function promptOf(cards: readonly FeedCard[]): Prompt | null {
  const bySponsor = new Map<string, Prompt>()
  for (const card of cards) {
    const keys = card.promptKeys ?? []
    if (keys.length === 0) continue
    // Each item belongs to one Sponsor: a card sharing a key with a group is that Sponsor's.
    const found = [...bySponsor.values()].find((p) => keys.some((k) => p.keys.includes(k))
      || (!!card.sponsorHandle && 'handle' in p.ref && p.ref.handle === card.sponsorHandle))
    if (found) {
      found.keys = [...new Set([...found.keys, ...keys])]
      if (card.endAt < found.endAt) found.endAt = card.endAt
    } else {
      const ref: SponsorRef = card.sponsorHandle ? { handle: card.sponsorHandle } : { publicationId: card.publicationId }
      bySponsor.set(card.publicationId, { company: card.sponsorCompany, ref, keys: [...keys], endAt: card.endAt })
    }
  }
  return [...bySponsor.values()].sort((a, b) => a.endAt.localeCompare(b.endAt))[0] ?? null
}

/** How many of the missed publications ask for an item (the page's "Needed for N quizzes"). */
export function opensOf(cards: readonly FeedCard[], key: string): number {
  return cards.filter((card) => card.promptKeys?.includes(key)).length
}
