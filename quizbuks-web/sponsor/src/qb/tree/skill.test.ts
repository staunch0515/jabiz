import { describe, expect, it } from 'vitest'
import { afterLighting, chainFrom, conditionHead, conditionItems, defaultCenter, groupLabel, layerGroups, leadsNote, parentName,
  rewardPiece, rowLine, skillMap, summary } from './skill'
import { graphOf, holds, statesOf } from './states'
import { TEA_ROWS, TEA_ROWS_NEW, TEA_STARTABLE, TEA_STARTABLE_NEW } from './teaMountain.fixture'

function mapOf(rows: Record<string, unknown>[], startable: Record<string, string>) {
  const graph = graphOf(rows)!
  return skillMap(graph, statesOf(graph, new Set(Object.keys(startable))))
}

const tea = () => mapOf(TEA_ROWS, TEA_STARTABLE)

describe('the skill map (Q122d)', () => {
  it('gives each skill its state, layer, what it needs and where it leads', () => {
    const map = tea()
    expect(Object.fromEntries([...map.nodes].map(([id, skill]) => [id, skill.state]))).toEqual({
      gt: 'LIT', tr: 'LIT', nt: 'LIT', gw: 'WAITING', yb: 'MISSING', hb: 'LIT', cz: 'LIT', zy: 'WAITING',
      td: 'CAN_ANSWER', sc: 'CAN_ANSWER', gn: 'LOCKED', bz: 'MISSING' })
    expect(map.layers).toBe(4)
    expect(map.order).toEqual(['gt', 'tr', 'nt', 'gw', 'yb', 'hb', 'cz', 'zy', 'td', 'sc', 'gn', 'bz'])
    const sc = map.nodes.get('sc')!
    expect(sc.layer).toBe(3)
    expect(sc.before).toEqual(['cz', 'gt', 'tr', 'nt'])
    expect(sc.after).toEqual(['gn', 'bz'])
    expect(map.nodes.get('hb')).toMatchObject({ auto: true, start: false })
    expect(map.nodes.get('gt')).toMatchObject({ auto: false, start: true })
    // A medal is a condition: not a start.
    expect(map.nodes.get('yb')).toMatchObject({ start: false, missing: 1 })
    expect(map.nodes.get('bz')!.missing).toBe(2)
  })

  it('groups the list by layer and says one sentence a row (⑱, v290)', () => {
    const map = tea()
    expect(layerGroups(map).map(({ layer, skills }) => [layer, skills.map((skill) => skill.node.nodeId)])).toEqual([
      [1, ['yb', 'gw']], [2, ['zy']], [3, ['td', 'sc']], [4, ['bz', 'gn']]])
    const line = (id: string) => rowLine(map.nodes.get(id)!, map.nodes)
    expect(line('sc')).toEqual({ key: 'line.ready' })
    expect(line('bz')).toEqual({ key: 'line.missing', params: { count: 2 } })
    expect(line('gn')).toEqual({ key: 'line.locked', params: { names: [map.nodes.get('sc')!.node.name] } })
    expect(line('gw')).toEqual({ key: 'row.waiting' })
    expect(parentName(map.nodes.get('sc')!, map.nodes)).toEqual(map.nodes.get('cz')!.node.name)
    expect(parentName(map.nodes.get('gt')!, map.nodes)).toBeNull()
    const sc = map.nodes.get('sc')!
    expect(conditionHead(sc, conditionItems(sc, map.nodes))).toEqual({ key: 'cond.all', params: { count: 3 } })
  })

  it('says a row as ⑱ does, by state', () => {
    const map = tea()
    const line = (id: string, publication: string | null = null) => summary(map.nodes.get(id)!, map.nodes, publication)
    expect(line('sc', TEA_STARTABLE.sc).map((piece) => piece.key))
      .toEqual(['row.beforeMet', 'row.atLeastMet', 'row.passOne'])
    expect(line('td').map((piece) => piece.key)).toEqual(['row.beforeMet', 'row.pass'])
    expect(line('yb')).toEqual([{ key: 'row.missing', params: { count: 1 } },
      { key: 'row.needAchievementFrom', params: { name: { zh: '茶叶加工安全' }, issuer: '茶研社' } }])
    expect(line('bz').map((piece) => piece.key)).toEqual(['row.missing', 'row.needNode', 'row.needNode'])
    expect(line('gn')).toEqual([{ key: 'row.locked', params: { names: [{ zh: '山头与产区' }] } }])
    expect(line('zy')).toEqual([{ key: 'row.waitingMet' }])
    expect(line('gw')).toEqual([{ key: 'row.waiting' }])
    expect(line('gt')).toEqual([{ key: 'row.litOn', params: { at: '2026-09-18T03:00:00Z' } }])
  })

  it('names the scheduled issue a waiting row waits for (P25, ⑱)', () => {
    const map = tea()
    const next = { series: '一片叶子背后的山', issueNo: 4 }
    expect(summary(map.nodes.get('zy')!, map.nodes, null, next))
      .toEqual([{ key: 'row.waitingMetIssue', params: { series: '一片叶子背后的山', n: 4 } }])
    expect(summary(map.nodes.get('gw')!, map.nodes, null, next))
      .toEqual([{ key: 'row.waitingIssue', params: { series: '一片叶子背后的山', n: 4 } }])
    // Only a waiting row says it.
    expect(summary(map.nodes.get('td')!, map.nodes, null, next).map((piece) => piece.key))
      .toEqual(['row.beforeMet', 'row.pass'])
  })

  it('lists the conditions item by item, a group of at least N as one', () => {
    const map = tea()
    const items = conditionItems(map.nodes.get('sc')!, map.nodes)
    expect(items.map((item) => [item.kind, item.met])).toEqual([['node', true], ['group', true], ['pass', false]])
    expect(items[1]).toMatchObject({ op: 'AT_LEAST', n: 2, litCount: 3 })
    expect(groupLabel(map.nodes.get('sc')!, 'gt')).toEqual({ key: 'edge.atLeast', params: { n: 2 } })
    expect(groupLabel(map.nodes.get('sc')!, 'cz')).toBeNull()
  })

  it('says what lighting does: unlocks, nearer an achievement (⑱c ⑱c3)', () => {
    const map = tea()
    const after = afterLighting('sc', map)
    expect(after.map((item) => item.kind)).toEqual(['unlock', 'closer'])
    expect(after[1]).toMatchObject({ name: { zh: '茶园半熟人' }, have: 2, total: 4 })
    expect(afterLighting('gt', map)).toEqual([])
  })

  it('follows the chain lighting a start sets off (⑱c2)', () => {
    const map = mapOf(TEA_ROWS_NEW, TEA_STARTABLE_NEW)
    expect(chainFrom('gt', map).map((skill) => skill.node.nodeId)).toEqual(['hb', 'cz'])
    const after = afterLighting('gt', map)
    expect(after.map((item) => item.kind)).toEqual(['chain', 'achievement', 'closer'])
    expect(after[0]).toMatchObject({ count: 3 })
    expect(leadsNote(map.nodes.get('hb')!, 'gt', new Set(['hb', 'cz']))).toEqual({ key: 'center.followsAuto' })
    expect(leadsNote(map.nodes.get('sc')!, 'gt', new Set(['hb', 'cz'])))
      .toEqual({ key: 'center.oneOfAtLeast', params: { n: 2 } })
    expect(leadsNote(map.nodes.get('gn')!, 'sc', new Set())).toEqual({ key: 'center.needsCenter' })
  })

  it('starts the centre view where the boards say', () => {
    expect(defaultCenter(mapOf(TEA_ROWS_NEW, TEA_STARTABLE_NEW), null, null)).toBe('gt')
    expect(defaultCenter(tea(), null, null)).toBe('td')
    expect(defaultCenter(tea(), null, 'sc')).toBe('sc')
    expect(defaultCenter(tea(), 'gn', 'sc')).toBe('gn')
    expect(defaultCenter(tea(), 'gone', null)).toBe('td')
  })

  it('reads a medal needed before answering from unmet as a:<id> (Q118a2-2)', () => {
    const rows = TEA_ROWS.map((row) => (row.nodeId !== 'yb' ? row : {
      ...row,
      condition: JSON.stringify({ op: 'ALL', items: [{ achievement: 'a-safe', beforeAnswer: true }, { passed: true }] }),
      unmet: JSON.stringify(['a:a-safe']),
      achievements: JSON.stringify([{ achievement: 'a-safe', name: { zh: '茶叶加工安全' }, issuerId: null,
        issuerName: null, held: false, heldAt: null, beforeAnswer: true, grantedBy: [] }]),
    }))
    const map = mapOf(rows, TEA_STARTABLE)
    const yb = map.nodes.get('yb')!
    expect(yb.state).toBe('LOCKED')
    expect(yb.node.achievements).toMatchObject([{ achievement: 'a-safe', issuerName: null, beforeAnswer: true }])
    expect(summary(yb, map.nodes, null)).toEqual([{ key: 'row.locked', params: { names: [{ zh: '茶叶加工安全' }] } }])
    expect(conditionItems(yb, map.nodes)[0]).toMatchObject({ kind: 'achievement', met: false, beforeAnswer: true,
      issuer: null })
  })

  it('reads who grants a medal (Q118a2-2)', () => {
    expect(tea().nodes.get('yb')!.node.achievements[0]).toMatchObject({ issuerName: '茶研社', held: false,
      grantedBy: [{ tree: 'safe', node: 'jg', lit: false }] })
  })

  it('holds a medal only when it is held (Q118a2-2)', () => {
    const condition = { op: 'ALL' as const, items: [{ achievement: 'a' }] }
    expect(holds(condition, new Set(), false)).toBe(false)
    expect(holds(condition, new Set(), false, new Set(['a']))).toBe(true)
  })

  it('says what a quiz card pays, never "最高 0" (⑱c ⑱c2)', () => {
    expect(rewardPiece({ rewardMethod: 'PLATFORM', maxReward: '60' })).toEqual({ key: 'reward.upTo', params: { amount: 60 } })
    expect(rewardPiece({ rewardMethod: 'PLATFORM', maxReward: '0' })).toBeNull()
    expect(rewardPiece({ rewardMethod: 'PLATFORM', maxReward: null })).toBeNull()
    expect(rewardPiece({ rewardMethod: 'OFFLINE_REDEEM', redeemDescription: '古树普洱试饮装 1 份\n到柜台领取。',
      maxReward: '100' })).toEqual({ key: 'reward.prizeWorth', params: { prize: '古树普洱试饮装 1 份', amount: 100 } })
    expect(rewardPiece({ rewardMethod: 'DIGITAL_PRIZE', digitalDescription: '咖啡券', maxReward: 0 }))
      .toEqual({ key: 'reward.prize', params: { prize: '咖啡券' } })
    expect(rewardPiece({ kind: 'SURVEY', rewardMethod: 'PLATFORM', maxReward: 10 }))
      .toEqual({ key: 'reward.survey', params: { amount: 10 } })
  })
})
