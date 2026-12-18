import { describe, expect, it } from 'vitest'
import { LEGAL_FALLBACK, minuteNow, parseInline, parseMarkdown, pickLegalText, renderBlocks, safeHref } from '../src/assets/site.js'

/*
 * The legal pages (B9) render the published Markdown in the visitor's browser: only elements and text nodes, raw HTML
 * dropped, links only https or on this site (the main session's condition for the rebuild, 2026-12-19).
 */
/** A document that can only make elements and text, serialised as a browser would (text escaped). */
type FakeNode = { tag?: string, text?: string, attrs: [string, string][], children: FakeNode[] }
const escape = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const serialise = (node: FakeNode): string => node.tag === undefined ? escape(node.text ?? '')
  : `<${node.tag}${node.attrs.map(([n, v]) => ` ${n}="${escape(v)}"`).join('')}>${node.children.map(serialise).join('')}</${node.tag}>`
const fakeDocument = {
  createElement: (tag: string) => {
    const node: FakeNode & { setAttribute: (n: string, v: string) => void, appendChild: (c: FakeNode) => void } = {
      tag, attrs: [], children: [],
      setAttribute: (n, v) => { node.attrs.push([n, v]) },
      appendChild: (c) => { node.children.push(c) },
    }
    return node
  },
  createTextNode: (text: string): FakeNode => ({ text, attrs: [], children: [] }),
}
function html(markdown: string): string {
  return renderBlocks(fakeDocument, parseMarkdown(markdown)).map(serialise).join('')
}

describe('the links of a legal text', () => {
  it('keep https and addresses on this site only', () => {
    expect(safeHref('https://example.com/a?b=1')).toBe('https://example.com/a?b=1')
    expect(safeHref('/biz/legal/privacy/')).toBe('/biz/legal/privacy/')
    expect(safeHref('#article-2')).toBe('#article-2')
    for (const bad of ['javascript:alert(1)', ' JavaScript:alert(1)', 'data:text/html,<b>x</b>', 'vbscript:x', 'http://example.com',
      '//evil.example', '/\\evil.example', 'mailto:a@example.com', 'https://a b', 'jav&#x61;script:x', '']) {
      expect(safeHref(bad), bad).toBeNull()
    }
  })

  it('become their text when not allowed', () => {
    const out = html('[click](javascript:alert(1)) [data](data:text/html;base64,PHNjcmlwdD4=) [proto](//evil.example) [ok](https://example.com)')
    expect(out).not.toMatch(/javascript:|data:|evil\.example/)
    expect(out).toContain('<span>click</span>')
    expect(out).toContain('<a href="https://example.com" rel="noopener noreferrer" target="_blank">ok</a>')
  })
})

describe('raw HTML in a legal text', () => {
  it('is never rendered', () => {
    const out = html('# T\n\nHello <script>alert(1)</script> <img src=x onerror=alert(1)> <a href="javascript:x">a</a>\n\n<iframe src="https://evil.example"></iframe>')
    expect(out).not.toMatch(/<script|<img|<iframe|<a /)
    expect(out).not.toContain('onerror')
    // The text between tags stays text (escaped by the DOM), never markup.
    expect(out).toContain('alert(1)')
  })

  it('cannot hide markup in bold, a table or a list', () => {
    const out = html('**<b onclick=x>bold</b>**\n\n| a | b |\n|---|---|\n| <svg onload=x> | [x](javascript:1) |\n\n- <script>1</script>item')
    expect(out).not.toMatch(/onclick|onload|<svg|<script|javascript:/)
    expect(out).toContain('<strong>bold</strong>')
    expect(out).toContain('<th scope="col">a</th>')
  })
})

describe('the shape of a legal text', () => {
  it('drops the leading title, numbers the articles for the table of contents and keeps items, lists and tables', () => {
    const blocks = parseMarkdown('# 利用規約\n\n前文\n\n## 第1条 目的\n\n### 1. 細則\n\n1. 一\n2. 二\n\n- a\n- b\n\n## 第2条 定義\n\n| x | y |\n|---|---|\n| 1 | 2 |')
    expect(blocks.map((b: { t: string }) => b.t)).toEqual(['p', 'h', 'h', 'list', 'list', 'h', 'table'])
    expect(blocks.map((b: { id?: string }) => b.id).filter(Boolean)).toEqual(['article-1', 'article-2'])
    expect(html('see https://example.com/x')).toContain('see https://example.com/x')
    expect(parseInline('**a** and *b*').map((n: { t: string }) => n.t)).toEqual(['strong', 'text', 'em'])
  })
})

describe('the language of a legal text', () => {
  it('is the page\'s, else English with a note (board ㊺), never another', () => {
    expect(pickLegalText({ zh: '中', ja: '日', en: 'E' }, 'zh')).toEqual({ text: '中', language: 'zh', fallback: false })
    expect(pickLegalText({ ja: '日', en: 'E' }, 'zh')).toEqual({ text: 'E', language: LEGAL_FALLBACK, fallback: true })
    expect(pickLegalText({ ja: '日' }, 'en')).toEqual({ text: '日', language: 'ja', fallback: true })
    expect(pickLegalText('plain', 'ja').text).toBe('plain')
  })

  it('is asked for at the current minute (the public templates are cached per minute)', () => {
    expect(minuteNow(Date.UTC(2026, 11, 19, 10, 42, 37, 120))).toBe('2026-12-19T10:42:00.000Z')
  })
})
