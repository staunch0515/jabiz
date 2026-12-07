import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expectAccessible } from '@jabiz/ui/testing'
import { describe, expect, it, vi } from 'vitest'
import { SPONSOR } from '../messages'
import { bundle, emptyTexts, keyPaths, LANGUAGES } from '../qb/messageKeys'
import { EditorLanguageProvider, LanguageSwitch, useEditingBase, useEditorLanguage } from './EditorLanguage'
import { editorMessages } from './messages'

function Shown() {
  const value = useEditorLanguage()
  const base = useEditingBase()
  return <p data-testid="shown" data-base={base ? 'yes' : 'no'}>{value?.current}</p>
}

function Page({ left = {} as Record<string, number> }) {
  return (
    <EditorLanguageProvider base="zh" others={['en', 'ja']} left={left}>
      <LanguageSwitch />
      <Shown />
      <div data-testid="translation-text" data-state="done"><textarea aria-label="done one" /></div>
      <div data-testid="translation-text" data-state="stale"><textarea aria-label="stale one" /></div>
    </EditorLanguageProvider>
  )
}

describe('the editor\'s language switch (Q119b)', () => {
  it('offers the main language first, then the others with what each still lacks', async () => {
    render(<Page left={{ en: 2, ja: 0 }} />)
    const group = screen.getByRole('group', { name: 'Language of the texts' })
    expect(within(group).getAllByRole('button').map((b) => b.textContent))
      .toEqual(['中文 · main', 'English · 2 to do', '日本語'])
    expect(screen.getByTestId('editor-language-zh')).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByTestId('shown')).toHaveAttribute('data-base', 'yes')
    await expectAccessible()
  })

  it('shows another language when pressed, and its first text to do when pressed again', async () => {
    render(<Page left={{ en: 2 }} />)
    await userEvent.click(screen.getByTestId('editor-language-en'))
    expect(screen.getByTestId('shown')).toHaveTextContent('en')
    expect(screen.getByTestId('shown')).toHaveAttribute('data-base', 'no')
    expect(screen.getByTestId('editor-language-en')).toHaveAttribute('aria-pressed', 'true')
    await userEvent.click(screen.getByTestId('editor-language-en'))
    expect(document.activeElement).toHaveAccessibleName('stale one')
  })

  it('asks the editor to open where the texts to do are when none is on screen', async () => {
    const reveal = vi.fn()
    render(
      <EditorLanguageProvider base="zh" others={['en']} left={{ en: 3 }} revealPending={reveal}>
        <LanguageSwitch />
      </EditorLanguageProvider>)
    await userEvent.click(screen.getByTestId('editor-language-en'))
    expect(reveal).not.toHaveBeenCalled()
    await userEvent.click(screen.getByTestId('editor-language-en'))
    expect(reveal).toHaveBeenCalledOnce()
  })

  it('shows nothing for one language, and the main language without a provider', () => {
    render(
      <EditorLanguageProvider base="ja" others={[]} left={{}}>
        <LanguageSwitch />
      </EditorLanguageProvider>)
    expect(screen.queryByTestId('editor-language')).toBeNull()
    // S-2 (board S9): the quiz editor shows its one language, marked main.
    render(
      <EditorLanguageProvider base="ja" others={[]} left={{}}>
        <LanguageSwitch single />
      </EditorLanguageProvider>)
    expect(screen.getByTestId('editor-language-ja')).toHaveAttribute('aria-pressed', 'true')
    render(<Shown />)
    expect(screen.getAllByTestId('shown').at(-1)).toHaveAttribute('data-base', 'yes')
  })

  it('names everything in every language', () => {
    const english = keyPaths(editorMessages.en)
    for (const lng of LANGUAGES) {
      expect(keyPaths(editorMessages[lng]), lng).toEqual(english)
      expect(keyPaths(bundle(SPONSOR, lng)), lng).toEqual(expect.arrayContaining(english))
      expect(emptyTexts(SPONSOR, lng), lng).toEqual([])
    }
  })
})
