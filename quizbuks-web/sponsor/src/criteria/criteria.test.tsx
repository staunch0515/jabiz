import { changeLanguage, configureClient, session } from '@jabiz/client'
import { expectAccessible } from '@jabiz/ui/testing'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import { SPONSOR } from '../messages'
import { bundle, emptyTexts, keyPaths, LANGUAGES } from '../qb/messageKeys'
import { barShare, bucketsOf, itemOf, kindChange, shownBuckets } from './api'
import { criteriaMessages } from './messages'
import { eventually, tipText } from '../test/infoTips'

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

const ENTRY = { name: 'sponsor', selfRegistration: true, requireVerifiedEmail: true, appPath: '/',
  sessionPersistence: 'tab' }

const USES = JSON.stringify([
  { id: 'p1', name: 'Shade trees · Round 4', status: 'DRAFT', codes: ['o2'], min: null, max: null },
  { id: 'p2', name: 'Tea basics', status: 'LIVE', codes: ['o1', 'o2'], min: null, max: null }])
const TEAS = { itemId: 'i1', criterionKey: 'c-teas', answerKind: 'MULTI',
  name: JSON.stringify({ en: 'Teas bought', zh: '常买的茶' }), question: JSON.stringify({ en: 'Which teas?' }),
  unit: null, options: JSON.stringify([{ code: 'o1', name: { en: 'Green' } }, { code: 'o2', name: { en: 'Black' } }]),
  minValue: null, maxValue: null, breaks: null, status: 'ACTIVE', sortOrder: 10, revision: 3,
  figures: JSON.stringify({ '*': 12, o1: 9, o2: null }), countedAt: '2026-12-02T18:41:00Z', usedBy: USES }
const CUPS = { ...TEAS, itemId: 'i2', criterionKey: 'c-cups', answerKind: 'NUMBER',
  name: JSON.stringify({ en: 'Cups a week', zh: '每周喝几次茶' }), question: JSON.stringify({ en: 'Cups a week?' }), unit: JSON.stringify({ en: 'cups' }), options: '[]', minValue: 0,
  maxValue: 50, breaks: '[3,7]', sortOrder: 20, revision: 1, figures: null, countedAt: null, usedBy: null }

function server(items: Record<string, unknown>[] = [TEAS, CUPS]) {
  const calls: { path: string; body: Record<string, unknown> }[] = []
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = input instanceof Request ? input : new Request(new URL(String(input), window.location.origin), init)
    const path = decodeURIComponent(new URL(request.url, window.location.origin).pathname)
    const body = request.method === 'POST' ? await request.clone().json().catch(() => null) : null
    if (path.startsWith('/api/processes/')) calls.push({ path, body })
    switch (path) {
      case '/api/auth/entries/sponsor':
        return json(200, ENTRY)
      case '/api/auth/oidc/providers':
        return json(200, [])
      case '/api/auth/me':
        return json(200, { userId: 's1', displayName: 'Sara', email: 'sara@example.com', roles: ['QB_SPONSOR'],
          permissions: ['qb.publication.write'], emailVerified: true, idleTimeoutSeconds: 1800 })
      case '/api/datasets/urn:jabiz:dataset:sponsor:QbSponsor/query':
        return json(200, { items: [{ id: 's', version: 1, attributes: { reviewStatus: 'APPROVED', company: 'Acme',
          contactName: 'Sara' } }] })
      case '/api/queries/qb.sponsor.criteria':
        return json(200, { items, offset: 0, limit: 100 })
      case '/api/processes/QB_SPONSOR_CRITERION_SAVE/latest':
      case '/api/processes/QB_SPONSOR_CRITERION_DISABLE/latest':
        return json(200, { output: { itemId: 'i9', criterionKey: 'c-new', status: 'ACTIVE', revision: 1 } })
      default:
        if (path.startsWith('/api/datasets/')) return json(200, { items: [] })
        if (path.startsWith('/api/queries/')) return json(200, { items: [], offset: 0, limit: 10 })
        return json(404, {})
    }
  })
  return calls
}

beforeAll(() => configureClient({ entry: 'sponsor' }))
beforeEach(() => {
  session.clear()
  session.store('access', 'refresh')
  window.history.replaceState(null, '', '/scholars/custom-items')
})
afterEach(() => vi.restoreAllMocks())

describe('the custom items (Q119d; Q119q, board S19c)', () => {
  it('has the Scholars head, tabs and the board\'s intro box with 新建项目', async () => {
    server()
    render(<App />)
    const page = await screen.findByTestId('custom-items')
    expect(within(page).getByRole('heading', { level: 1 })).toHaveTextContent('Learners')
    expect(tipText('page-intro-tip')).toContain('People who took your quizzes: the prizes they claim')
    expect(within(page).getByRole('link', { name: /Custom items/ })).toHaveAttribute('aria-current', 'page')
    const intro = screen.getByTestId('custom-items-intro')
    // S0i (CustomItems): the box holds 新建项目 alone; the intro is behind the ⓘ after the current tab.
    expect(intro).toHaveTextContent(/^New item$/)
    expect(within(intro).getByTestId('custom-item-new')).toHaveTextContent('New item')
    await eventually(() => expect(tipText('page-tab-tip')).toContain('once for Acme in their profile'))
    expect(tipText('page-tab-tip')).toContain('only decide who can see and answer your publications')
  })

  it('lists each item by its short name, options by count with bars as shares, and the uses named', async () => {
    server()
    render(<App />)
    const rows = await screen.findAllByTestId('custom-item')
    expect(rows.map((row) => row.dataset.key)).toEqual(['c-teas', 'c-cups'])
    // Q119v (S19c at 390): the count heading stays on one line.
    expect(document.getElementById('custom-items-list')).toHaveClass('whitespace-nowrap')
    expect(within(rows[0]).getByTestId('custom-item-name')).toHaveTextContent('Teas bought')
    expect(within(rows[0]).getByTestId('custom-item-answered')).toHaveTextContent('12 answered')
    expect(within(rows[0]).getAllByTestId('custom-item-bucket').map((b) => b.textContent))
      .toEqual(['Green9', 'BlackFewer than 5'])
    expect(within(rows[0]).getAllByTestId('custom-item-bar').map((b) => b.dataset.share)).toEqual(['75', '1'])
    expect(within(rows[0]).getByTestId('custom-item-used')).toHaveTextContent('Used in the conditions of 2 '
      + 'publications: Shade trees · Round 4 (draft, Black); Tea basics (running, Green, Black)')
    expect(within(rows[1]).getByTestId('custom-item-kind-line')).toHaveTextContent('A number · unit: cups')
    expect(within(rows[1]).getByTestId('custom-item-answered')).toHaveTextContent('Not counted yet')
    expect(rows[1]).toHaveTextContent('Not used in any condition yet')
    await expectAccessible()
  })

  it('reads as the board in Chinese: 单位：次, 7 次以上, the named use with its condition', async () => {
    const cups = { ...CUPS, sortOrder: 5, unit: JSON.stringify({ en: 'cups', zh: '次' }), breaks: '[3,7]',
      figures: JSON.stringify({ '*': 930, b0: 290, b1: 420, b2: 220 }),
      usedBy: JSON.stringify([{ id: 'p4', name: '遮阴树与生物多样性 · 第 4 期', status: 'DRAFT', codes: [], min: 3,
        max: 50 }]) }
    const teas = { ...TEAS, options: JSON.stringify([{ code: 'o1', name: { zh: '绿茶' } }, { code: 'o2', name: { zh: '红茶' } },
      { code: 'o3', name: { zh: '普洱' } }, { code: 'o4', name: { zh: '乌龙' } }, { code: 'o5', name: { zh: '白茶' } }]),
    figures: JSON.stringify({ '*': 610, o1: 250, o2: 340, o3: 280, o4: 120, o5: null }), usedBy: null }
    server([cups, teas])
    await changeLanguage('zh')
    try {
      render(<App />)
      const rows = await screen.findAllByTestId('custom-item')
      expect(within(rows[0]).getByTestId('custom-item-name')).toHaveTextContent('每周喝几次茶')
      expect(within(rows[0]).getByTestId('custom-item-kind-line')).toHaveTextContent('填一个数 · 单位：次')
      expect(within(rows[0]).getAllByTestId('custom-item-bucket').map((b) => b.textContent))
        .toEqual(['0–2 次290', '3–6 次420', '7 次以上220'])
      expect(within(rows[0]).getAllByTestId('custom-item-bar').map((b) => b.dataset.share)).toEqual(['31', '45', '24'])
      expect(within(rows[0]).getByTestId('custom-item-used'))
        .toHaveTextContent('用在 1 个发布的条件里：遮阴树与生物多样性 · 第 4 期（草稿，至少 3 次）')
      expect(within(rows[1]).getByTestId('custom-item-kind-line')).toHaveTextContent('多选 · 5 个选项')
      expect(within(rows[1]).getAllByTestId('custom-item-bucket').map((b) => b.textContent))
        .toEqual(['红茶340', '普洱280', '绿茶250', '乌龙120', '白茶少于 5'])
      expect(within(rows[1]).getAllByTestId('custom-item-bar').map((b) => b.dataset.share))
        .toEqual(['56', '46', '41', '20', '1'])
      expect(rows[1]).toHaveTextContent('还没用在条件里')
      // The first item is open as drawn: its name is the title; 停用 · 保存 only; the phone asks for the company.
      const editor = screen.getByTestId('custom-item-editor')
      expect(within(editor).getByTestId('custom-item-name-input')).toHaveValue('每周喝几次茶')
      expect(within(editor).getByRole('textbox', { name: '项目名称' })).toBeInTheDocument()
      expect(within(editor).getAllByRole('button').map((b) => b.textContent))
        .toEqual(expect.arrayContaining(['停用', '保存']))
      expect(within(editor).queryByRole('button', { name: '取消' })).toBeNull()
      const preview = within(editor).getByTestId('custom-item-preview')
      await waitFor(() => expect(preview).toHaveTextContent('Acme想知道'))
      expect(preview).toHaveTextContent('学者在两处答：自己资料里的「Acme」一栏；或者首页上"回答Acme的 1 个问题，就能看到更多"。'
        + '答案随时可以改，也可以清掉。')
      await userEvent.click(rows[1])
      expect(within(screen.getByTestId('custom-item-editor')).getByTestId('custom-item-add-option'))
        .toHaveTextContent('＋ 加一个选项')
    } finally {
      await changeLanguage('en')
    }
  })

  it('makes a new item with its short name, and keeps an answered item\'s options', async () => {
    const calls = server()
    render(<App />)
    await userEvent.click(await screen.findByTestId('custom-item-new'))
    await userEvent.type(screen.getByTestId('custom-item-name-input'), 'Time of day')
    await userEvent.type(screen.getByTestId('custom-item-question'), 'Morning or evening?')
    const options = screen.getAllByTestId('custom-item-option')
    await userEvent.type(options[0], 'Morning')
    await userEvent.type(options[1], 'Evening')
    expect(within(screen.getByTestId('custom-item-preview')).getByText('Morning or evening?')).toBeInTheDocument()
    expect(screen.getByTestId('custom-item-preview')).toHaveTextContent('Acme would like to know')
    expect(within(screen.getByTestId('custom-item-editor')).queryByRole('button', { name: 'Cancel' })).toBeNull()
    await expectAccessible()
    await userEvent.click(screen.getByTestId('custom-item-save'))
    await waitFor(() => expect(calls).toHaveLength(1))
    expect(calls[0].body).toMatchObject({ itemId: null, answerKind: 'MULTI', name: { en: 'Time of day' },
      question: { en: 'Morning or evening?' },
      options: [{ code: null, name: { en: 'Morning' } }, { code: null, name: { en: 'Evening' } }] })
    // An answered item: its options stay (no remove button), the rule is said; disabling asks the server.
    await userEvent.click((await screen.findAllByTestId('custom-item'))[0])
    const editor = screen.getByTestId('custom-item-editor')
    expect(within(editor).getByTestId('custom-item-name-input')).toHaveValue('Teas bought')
    expect(within(editor).queryByRole('button', { name: /Remove option/ })).toBeNull()
    expect(tipText('custom-item-answered-rule', editor)).toContain('Learners have answered')
    await userEvent.click(within(editor).getByTestId('custom-item-status'))
    await waitFor(() => expect(calls.at(-1)).toMatchObject({ path: '/api/processes/QB_SPONSOR_CRITERION_DISABLE/latest',
      body: { itemId: 'i1', baseRevision: 3 } }))
  })

  it('keeps 怎么答 open: the kinds an item may not change to show disabled', async () => {
    const calls = server([{ ...TEAS, answerKind: 'SINGLE' }, CUPS])
    render(<App />)
    await screen.findAllByTestId('custom-item')
    const editor = screen.getByTestId('custom-item-editor')
    expect(within(editor).getByTestId('custom-item-kind')).not.toBeDisabled()
    await userEvent.click(within(editor).getByTestId('custom-item-kind'))
    expect(await screen.findByTestId('custom-item-kind-NUMBER')).toHaveAttribute('data-disabled')
    expect(screen.getByTestId('custom-item-kind-MULTI')).not.toHaveAttribute('data-disabled')
    await userEvent.click(screen.getByTestId('custom-item-kind-MULTI'))
    await userEvent.click(screen.getByTestId('custom-item-save'))
    await waitFor(() => expect(calls).toHaveLength(1))
    expect(calls[0].body).toMatchObject({ itemId: 'i1', answerKind: 'MULTI', name: { en: 'Teas bought', zh: '常买的茶' } })
  })

  it('changes kind only where the answers stay valid (CriterionRules.kindChange)', () => {
    expect(kindChange('SINGLE', 'MULTI', true)).toBe(true)
    expect(kindChange('MULTI', 'SINGLE', false)).toBe(true)
    expect(kindChange('MULTI', 'SINGLE', true)).toBe(false)
    expect(kindChange('NUMBER', 'SINGLE', false)).toBe(false)
    expect(kindChange('SINGLE', 'NUMBER', false)).toBe(false)
  })

  it('reads a number\'s ranges from its breaks, the last open, and orders options by count', () => {
    expect(bucketsOf(itemOf(CUPS), 'en').map((b) => [b.start, b.end])).toEqual([[0, 2], [3, 6], [7, null]])
    const teas = itemOf({ ...TEAS, figures: JSON.stringify({ '*': 12, o1: null, o2: 9 }) })
    expect(shownBuckets(teas, bucketsOf(teas, 'en')).map((b) => b.key)).toEqual(['o2', 'o1'])
    expect(barShare(teas, 'o2')).toBe(75)
    expect(barShare(teas, 'o1')).toBe(1)
    expect(barShare(itemOf(CUPS), 'b0')).toBe(0)
  })

  it('names everything in every language', () => {
    const english = keyPaths(criteriaMessages.en)
    for (const lng of LANGUAGES) {
      expect(keyPaths(criteriaMessages[lng]), lng).toEqual(english)
      expect(keyPaths(bundle(SPONSOR, lng)), lng).toEqual(expect.arrayContaining(english))
      expect(emptyTexts(SPONSOR, lng), lng).toEqual([])
    }
  })
})
