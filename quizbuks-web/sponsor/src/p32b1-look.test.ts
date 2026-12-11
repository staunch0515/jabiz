import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * P32b1 (the owner, 12-11: 「外观也照 S0–S38」): what the create, publish and prize pages draw in their own files, as
 * boards S7–S17b draw it. Colours and shapes come from desk.css; these are the classes a page chose for itself.
 */
const source = (file: string) => readFileSync(resolve(process.cwd(), 'src', file), 'utf8')

describe('the boards S7–S17b in the page files', () => {
  it('S9 / S9t: a closed section\'s 「改」 is a green word, not a round outlined button', () => {
    for (const file of ['content/QuizEditorPage.tsx', 'content/TranslateView.tsx', 'content/QuestionsPanel.tsx']) {
      expect(source(file)).not.toMatch(/inline-flex h-8[^']*rounded-full border px-3/)
      expect(source(file)).toMatch(/text-primary[^']*inline-flex[^']*text-sm font-bold/)
    }
    // The open section has the 2 px green border (S9).
    expect(source('content/QuizEditorPage.tsx')).toMatch(/border-primary[^"]*rounded-2xl border-2/)
  })

  it('S8 / S10 / S15 / S19b / S20 / S29: the list heads\' search fields are search inputs, drawn as pills by desk.css', () => {
    for (const file of ['content/QuizListPage.tsx', 'publishing/PublicationListPage.tsx', 'scholars/prizes/PrizesDone.tsx',
      'scholars/invitations/InvitationList.tsx', 'benefits/BenefitsPages.tsx', 'assets/AssetsPage.tsx']) {
      expect(source(file)).toMatch(/<Input [^>]*type="search"/)
      expect(source(file)).not.toMatch(/data-shape="box"/)
    }
    // S3 帮助's search keeps the 10 px corners.
    expect(source('help/HelpCentre.tsx')).toMatch(/data-testid="help-search" data-shape="box"/)
  })

  it('S11: each condition is a warm 12 px tile and its chosen values soft green', () => {
    const audience = source('publishing/AudienceConditions.tsx')
    expect(audience).toMatch(/<li key=\{key\} className="bg-background flex flex-col gap-2 rounded-xl border/)
    expect(audience).toMatch(/bg-qb-desk-ok text-qb-desk-ok-foreground/)
  })

  it('S12: 进行中 is the solid green pill; S12\'s read-only 「看」 is muted', () => {
    expect(source('publishing/shared.tsx')).toMatch(/LIVE: 'default'/)
    expect(source('editor/EditorSections.tsx')).toMatch(/readOnly && !open \? 'text-muted-foreground' : 'text-primary'/)
  })

  it('S13 / S13b / S15: the actions are green, not ink', () => {
    expect(source('tree/SkillsPage.tsx')).not.toMatch(/bg-foreground[^"]*h-10 rounded-full px-4.5 font-bold"\n\s*onClick=\{\(\) => submit/)
    expect(source('achievements/AchievementsPage.tsx')).not.toMatch(/bg-foreground/)
    expect(source('scholars/prizes/PrizeQueue.tsx')).not.toMatch(/<Button className="bg-foreground/)
  })

  it('S14: the page is the boards\' warm grey and the phone white', () => {
    const preview = source('preview/PreviewPage.tsx')
    expect(preview).toMatch(/className="bg-muted min-h-dvh" data-testid="preview"/)
    expect(preview).toMatch(/'bg-card flex max-w-full flex-col overflow-hidden rounded-\[40px\]/)
  })
})
