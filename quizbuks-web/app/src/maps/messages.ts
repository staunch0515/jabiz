import { addMessages } from '@jabiz/client'
import { APP } from '../messages'

/**
 * Board ⑱ (v290): the skills page's words added after Q122d, part of the app's namespace `app` under `mapsPage`
 * (the rest are `maps.*` in `messages.ts`).
 */
const en = {
  mapsPage: {
    all: 'Skill maps: all ({{count}})',
  },
}

const zh: typeof en = {
  mapsPage: {
    all: '技能图：全部（{{count}}）',
  },
}

const ja: typeof en = {
  mapsPage: {
    all: 'スキルマップ：すべて（{{count}}）',
  },
}

export const mapsPageMessages = { en, zh, ja }

addMessages(APP, mapsPageMessages)
