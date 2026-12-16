import { addMessages } from '@jabiz/client'
import { SPONSOR } from '../messages'

/** The ⓘ's name for screen readers (board S0i: 「说明：栏名」), part of the Sponsor app's namespace `sponsor`. */
const en = { infoTip: { label: 'About: {{label}}', fallback: 'About this' } }
const zh: typeof en = { infoTip: { label: '说明：{{label}}', fallback: '说明' } }
const ja: typeof en = { infoTip: { label: '説明：{{label}}', fallback: '説明' } }

export const infoTipMessages = { en, zh, ja }

addMessages(SPONSOR, infoTipMessages)
