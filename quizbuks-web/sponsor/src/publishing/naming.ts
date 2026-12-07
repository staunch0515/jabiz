import { useTranslation } from 'react-i18next'
import { SPONSOR } from '../messages'
import type { RewardMethod } from './api'
import './messages'

/**
 * S-4: a quiz version's number from the label the server writes into it (`VersionLabels`: version 1 is `v1.0`,
 * version 2 `v1.1`, version 11 `v1.10`). The pages say 「第 3 版」 (S10, S11, S12), never the label. A label of another
 * form is given back as it is.
 */
export function versionNo(label: string): string {
  const match = /^v1\.(\d+)$/.exec(label.trim())
  return match ? String(Number(match[1]) + 1) : label
}

/** 「第 3 版」 / "version 3" / 「第3版」 for a version's label (a label of another form as it is). */
export function useVersionName(): (label: string) => string {
  const { t } = useTranslation(SPONSOR)
  return (label) => {
    const no = versionNo(label)
    return no === label ? label : t('publishing.naming.version', { n: no })
  }
}

/**
 * S-4: how a publication rewards, in the Sponsor's words (D1 「平台支付学分」「到店兑换奖品」), never the server dictionary's
 * labels (「平台支付 Kudos」「发起方线下兑付」).
 */
export function useRewardMethodName(): (method: RewardMethod | string) => string {
  const { t } = useTranslation(SPONSOR)
  return (method) => t(`publishing.naming.methods.${method}`, { defaultValue: method })
}

/** The short form in a row's line (S10 「· 到店兑换」, S7 「· 平台支付学分」). */
export function useRewardMethodShort(): (method: RewardMethod | string) => string {
  const { t } = useTranslation(SPONSOR)
  return (method) => t(`publishing.sectionLine.methods.${method}`, { defaultValue: method })
}

/**
 * S-4 (S12 奖励): parts joined by 「 · 」, with no space before the 「·」 after a closing full-width bracket
 * (「（值 20 学分）· 5 分得…」), which already carries its own space.
 */
export function joinDots(parts: readonly string[]): string {
  return parts.reduce((line, part, i) => i === 0 ? part : `${line}${/[）」』】]$/.test(line) ? '· ' : ' · '}${part}`, '')
}
