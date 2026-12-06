import { useAuth } from '@jabiz/client'
import {
  Button,
  Input,
  Label,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@jabiz/ui'
import { ChevronRight } from 'lucide-react'
import { Fragment, useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { HelpChat } from '../qb/HelpChat'
import { HELP } from '../qb/ids'
import { legalPath, type LegalKind } from '../qb/legal'
import { QB } from '../qb/messages'
import { SPONSOR } from '../messages'
import { spaLink } from '../shell/links'
import './messages'
import { sponsorPageName } from './pages'

/** The event that opens the panel, with a conversation (an inbox message's) or none. */
const OPEN_EVENT = 'qb:help-open'

/** Opens the help's panel, on a conversation (a person's reply in the inbox) or on a new one. */
export function openHelp(threadId: string | null = null) {
  window.dispatchEvent(new CustomEvent<string | null>(OPEN_EVENT, { detail: threadId }))
}

/**
 * The frame's one "?" (S1, board D0; F-C10c): a small window to ask a question — the AI answers in the panel at the
 * right (the whole screen on a phone), over whatever page is open, told that page's name (`pages.ts`), attaching help
 * articles when it cannot — and the way to the help centre. Without the AI help (`HELP.use`) only the help centre.
 * The conversation stays while the panel is closed and opened again; a link of an answer to another page closes it.
 */
export function HelpPanel({ path, search, helpPath, legal = [] }: {
  path: string
  search: string
  helpPath: string
  /** The texts under the help centre, each a row (S1, board D0: the frame has no footer). */
  legal?: readonly LegalKind[]
}) {
  const { t } = useTranslation(SPONSOR)
  const { t: tQb } = useTranslation(QB)
  const { permissions } = useAuth()
  const id = useId()
  const [menu, setMenu] = useState(false)
  const [open, setOpen] = useState(false)
  const [threadId, setThreadId] = useState<string | null>(null)
  const [text, setText] = useState('')
  const [question, setQuestion] = useState<{ text: string; key: number } | null>(null)
  const asked = useRef(0)
  useEffect(() => {
    const opened = (event: Event) => {
      const detail = (event as CustomEvent<string | null>).detail
      if (detail) setThreadId(detail)
      setOpen(true)
    }
    window.addEventListener(OPEN_EVENT, opened)
    return () => window.removeEventListener(OPEN_EVENT, opened)
  }, [])
  const canAsk = permissions.has(HELP.use)

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const value = text.trim()
    if (!value) return
    // A question from here starts a conversation of its own.
    asked.current += 1
    setThreadId(null)
    setQuestion({ text: value, key: asked.current })
    setText('')
    setMenu(false)
    setOpen(true)
  }

  return (
    <>
      <Popover open={menu} onOpenChange={setMenu}>
        <PopoverTrigger asChild>
          <Button type="button" variant="outline" size="icon" className="rounded-full" aria-label={t('helpPanel.open')}
            data-testid="shell-help">
            <span aria-hidden className="text-base">?</span>
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" className="flex w-72 flex-col gap-2.5 p-3.5" data-testid="help-menu">
          {canAsk && (
            <form className="flex flex-col gap-2.5" onSubmit={submit}>
              <Label htmlFor={`${id}-ask`} className="text-muted-foreground text-[13px] font-normal">
                {t('helpPanel.ask')}
              </Label>
              <Input id={`${id}-ask`} value={text} onChange={(event) => setText(event.target.value)}
                placeholder={t('helpPanel.example')} className="h-10" data-testid="help-ask" maxLength={2000}
                aria-describedby={`${id}-note`} />
              <p id={`${id}-note`} className="text-muted-foreground text-[13px]">{t('helpPanel.note')}</p>
            </form>
          )}
          {spaLink(helpPath, {
            children: <><span>{t('helpPanel.center')}</span><ChevronRight aria-hidden className="text-muted-foreground size-4" /></>,
            className: 'bg-muted hover:bg-accent flex items-center justify-between rounded-lg px-3 py-2.5 text-sm '
              + 'outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50',
            'data-testid': 'help-center',
          }, () => setMenu(false))}
          {legal.length > 0 && (
            <nav aria-label={tQb('legal.links')} className="-mx-1 flex flex-col border-t pt-1.5" data-testid="help-legal">
              {legal.map((kind) => <Fragment key={kind}>{spaLink(legalPath(kind), {
                children: <><span>{tQb(`legal.kinds.${kind}`)}</span>
                  <ChevronRight aria-hidden className="text-muted-foreground size-4" /></>,
                className: 'hover:bg-accent flex items-center justify-between rounded-lg px-3 py-2 text-sm '
                  + 'outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50',
                'data-testid': `help-legal-${kind}`,
              }, () => setMenu(false))}</Fragment>)}
            </nav>
          )}
        </PopoverContent>
      </Popover>
      {canAsk && (
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-md" data-testid="help-panel">
            <SheetHeader>
              <SheetTitle>{tQb('helpAi.title')}</SheetTitle>
              <SheetDescription>{tQb('helpAi.intro')}</SheetDescription>
            </SheetHeader>
            <div className="px-4 pb-6">
              <HelpChat entry="sponsor" page={sponsorPageName(path, search)} threadId={threadId}
                onThreadChange={setThreadId} heading={false} onFollowLink={() => setOpen(false)} question={question} />
            </div>
          </SheetContent>
        </Sheet>
      )}
    </>
  )
}
