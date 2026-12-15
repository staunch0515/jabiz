import { i18n } from '@jabiz/client'
import type { TFunction } from 'i18next'
import { describe, expect, it } from 'vitest'
import '../App'
import { SPONSOR } from '../messages'
import type { QuizChanges, QuizPublication, QuizRow } from './api'
import { passedLine, changedCount, rowAction, sizeLine, stateLine, usedLine } from './library'

/** Q119o: the library's rows say what board S8 (MoDRs 1796438545-b8a9) says, word for word. */

const zh = () => i18n.getFixedT('zh', SPONSOR) as TFunction

const quiz = (values: Partial<QuizRow>): QuizRow => ({
  quizId: 'q', title: 'T', kind: 'QUIZ', cover: null, versionLabel: 'v1.2', latestVersionNo: 3, questionCount: 10,
  materialCount: 3, status: 'VERSIONED', changedSinceVersion: false, aiGenerated: false, timeLimitSec: null,
  editedAt: '2026-12-01T00:00:00Z', revision: 1, publicationCount: 1, published: true, livePublications: 1,
  answered: 400, passed: 312, publications: [], ...values } as QuizRow)

const changes = (values: Partial<QuizChanges>): QuizChanges => ({ quizId: 'q', versionLabel: 'v1.2', versionedAt: '',
  titleChanged: false, headingChanged: false, materialsChanged: false, changedNos: [], removedCount: 0, ...values })

const pub = (no: number, status: string, values: Partial<QuizPublication> = {}): QuizPublication =>
  ({ no, status, startAt: '2026-12-05T01:00:00Z', endAt: null, node: null, ...values })

describe('the quiz library\'s words (board S8)', () => {
  it('say the version in use and what the draft changed', () => {
    const t = zh()
    expect(stateLine(t, quiz({ changedSinceVersion: true }), changes({ changedNos: [7] })))
      .toBe('第 3 版在用 · 草稿改了第 7 题，还没存成新版本')
    expect(stateLine(t, quiz({ latestVersionNo: 2, changedSinceVersion: true }), changes({ changedNos: [2, 5] })))
      .toBe('第 2 版在用 · 草稿改了 2 题，还没存成新版本')
    expect(stateLine(t, quiz({ latestVersionNo: 2, changedSinceVersion: true }), changes({ titleChanged: true })))
      .toBe('第 2 版在用 · 草稿改了标题，还没存成新版本')
    expect(stateLine(t, quiz({ latestVersionNo: 1 }), undefined)).toBe('第 1 版在用')
    expect(stateLine(t, quiz({ latestVersionNo: 0, versionLabel: null, questionCount: 6, materialCount: 0,
      changedSinceVersion: true }), undefined)).toBe('还没存成版本：草稿 6 题，还差资料')
    // Several places: only the first keeps the space before a number.
    expect(stateLine(t, quiz({ changedSinceVersion: true }), changes({ titleChanged: true, changedNos: [1, 2] })))
      .toBe('第 3 版在用 · 草稿改了标题、2 题，还没存成新版本')
    expect(changedCount(changes({ changedNos: [7] }))).toBe(1)
  })

  it('say the size, the publications using it and how many answered', () => {
    const t = zh()
    expect(sizeLine(t, quiz({}))).toBe('10 题 · 3 份资料')
    expect(sizeLine(t, quiz({ questionCount: 6, materialCount: 0 }))).toBe('6 题')
    expect(usedLine(t, [pub(3, 'LIVE'), pub(4, 'DRAFT')], 'zh')).toBe('2 个发布：第 3 期进行中、第 4 期草稿')
    expect(usedLine(t, [pub(1, 'LIVE')], 'zh')).toBe('1 个发布：进行中')
    expect(usedLine(t, [pub(1, 'SCHEDULED')], 'zh')).toBe('1 个发布：12月5日开始')
    expect(usedLine(t, [pub(1, 'ENDED'), pub(2, 'ENDED')], 'zh')).toBe('2 个发布：都已结束')
    expect(usedLine(t, [1, 2, 3].map((no) => pub(no, 'ENDED', { node: { zh: '初级茶客' } })), 'zh'))
      .toBe('3 个发布：都已结束 · 点亮「初级茶客」')
    expect(usedLine(t, [], 'zh')).toBe('还没发布过')
    // 2026-12-15: the Takers who passed its publications, not the submissions.
    const live = [pub(1, 'LIVE')]
    expect(passedLine(t, quiz({ publications: live }))).toBe('312 人合格')
    expect(passedLine(t, quiz({ publications: [pub(1, 'ENDED')], passed: 1234 }))).toBe('1,234 人合格')
    expect(passedLine(t, quiz({ publications: live, passed: 0 }))).toBe('还没有人合格')
    expect(passedLine(t, quiz({ publications: [pub(1, 'SCHEDULED'), pub(2, 'DRAFT')], passed: 0 }))).toBe('还没开始')
  })

  it('say 「—」 with no publication, 「还没开始」 before one goes on, then how many passed (S8)', () => {
    const t = zh()
    expect(passedLine(t, quiz({ publicationCount: 0, publications: [], passed: 0 }))).toBe('—')
    expect(passedLine(t, quiz({ publicationCount: 1, publications: [pub(1, 'SCHEDULED')], passed: 0 }))).toBe('还没开始')
    expect(passedLine(t, quiz({ publicationCount: 1, publications: [pub(1, 'LIVE')], passed: 0 }))).toBe('还没有人合格')
    expect(passedLine(t, quiz({ publicationCount: 2, publications: [pub(1, 'ENDED'), pub(2, 'LIVE')], passed: 12 })))
      .toBe('12 人合格')
  })

  it('publish a quiz with a version and go on writing one without', () => {
    const t = zh()
    expect(rowAction(quiz({}))).toBe('publish')
    expect(t(`rows.quizzes.${rowAction(quiz({}))}`)).toBe('用它发布')
    expect(t(`rows.quizzes.${rowAction(quiz({ latestVersionNo: 0 }))}`)).toBe('接着写')
  })
})
