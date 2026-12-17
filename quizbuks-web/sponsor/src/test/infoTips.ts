import { act, screen, within } from '@testing-library/react'

/**
 * The words behind an ⓘ (board S0i): focuses it as Tab does, reads its bubble and closes it again with Esc, so that a
 * test can say what the explanation is without leaving a bubble open over the page.
 */
export function tipText(testId: string, scope: HTMLElement = document.body): string {
  const trigger = within(scope).getByTestId(testId)
  act(() => trigger.focus())
  // Radix draws the words twice: the bubble, and a copy for screen readers in it (role tooltip).
  const bubble = screen.getByTestId(`${testId}-bubble`)
  const text = (within(bubble).queryByRole('tooltip') ?? bubble).textContent ?? ''
  act(() => trigger.blur())
  return text
}

/** The list items behind an ⓘ (a tip that holds steps), in order. */
export function tipItems(testId: string, scope: HTMLElement = document.body): (string | null)[] {
  const trigger = within(scope).getByTestId(testId)
  act(() => trigger.focus())
  const bubble = screen.getByTestId(`${testId}-bubble`)
  const items = within(within(bubble).queryByRole('tooltip') ?? bubble).getAllByRole('listitem').map((li) => li.textContent)
  act(() => trigger.blur())
  return items
}

/** The words behind the ⓘ that follows a field's name (S0i: `WithTip` around its label). */
export function fieldTipText(control: HTMLElement): string {
  const label = (control as HTMLInputElement).labels?.[0]
    ?? document.querySelector<HTMLElement>(`label[for="${control.id}"]`)
  const trigger = label?.closest('[data-slot="with-tip"]')?.querySelector<HTMLElement>('[data-slot="info-tip"]')
  if (!trigger) throw new Error(`no ⓘ after the name of #${control.id}`)
  act(() => trigger.focus())
  const id = trigger.getAttribute('aria-describedby')
  const text = (id ? document.getElementById(id)?.textContent : null) ?? ''
  act(() => trigger.blur())
  return text
}

/**
 * Runs an assertion that reads a bubble (`tipText`, `fieldTipText`) until it passes: polls on a timer, never inside
 * `waitFor` (opening a bubble changes the page, which would run `waitFor`'s callback again and again).
 */
export async function eventually(assertion: () => void): Promise<void> {
  const deadline = Date.now() + 3000
  for (;;) {
    try {
      assertion()
      return
    } catch (error) {
      if (Date.now() > deadline) throw error
      await act(() => new Promise((resolve) => setTimeout(resolve, 50)))
    }
  }
}
