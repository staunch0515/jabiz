import { fetchFileContent, uploadFile } from '@jabiz/client'
import {
  Alert,
  AlertDescription,
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Checkbox,
  ConfirmDialog,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  FileUpload,
  Input,
  Label,
  PageState,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  Textarea,
  cn,
  notify,
} from '@jabiz/ui'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Plus } from 'lucide-react'
import { useDeferredValue, useEffect, useId, useState, type FormEvent, type ReactNode } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { dateTime } from '../rows/RowList'
import { neutralName } from '../content/api'
import { SPONSOR } from '../messages'
import { type PublicationStatus } from '../publishing/api'
import { DigitalPoolSection } from '../publishing/DigitalPool'
import { useStatusLabel } from '../publishing/shared'
import { FileImage } from '../qb/FileImage'
import { pickText } from '../qb/legal'
import { formatKudos } from '../qb/kudos'
import { QB } from '../qb/messages'
import { fieldProblem, generalProblem, problemText } from '../qb/problems'
import { Link, navigate } from '../qb/router'
import {
  BENEFIT_CONVERSATIONS_PATH,
  BENEFITS_PATH,
  BENEFITS_QUERY,
  cancelPurchase,
  confirmPurchase,
  conversationPath,
  declinePurchase,
  markRead,
  newPurchasePath,
  OFFERS_PATH,
  openConversation,
  PURCHASES_PATH,
  purchasePath,
  readAccess,
  readCatalog,
  readConversations,
  readMessages,
  readMyOffers,
  readProvidedPublications,
  readPurchases,
  saveOffer,
  savePurchase,
  sendMessage,
  sideOf,
  submitPurchase,
  type Conversation,
  type Offer,
  type OfferInput,
  type Purchase,
  type PurchaseInput,
  type Side,
} from './api'
import { BENEFIT, type BenefitKind } from './ids'
import { PurchaseFollowUp } from './PurchaseFollowUp'
import './messages'
import './s20Messages'
import { Bar, DetailPlaceholder, FieldsPlaceholder, Loading, MessagesPlaceholder } from '../shell/Placeholder'

const IMAGE_TYPES = 'image/jpeg,image/png'

/** A proof's upload name: neutral, like the content's (the policy keeps the name private anyway). */
function proofName(fileName: string): string {
  const extension = /\.([A-Za-z0-9]{1,8})$/.exec(fileName)?.[1]
  return extension ? `proof.${extension.toLowerCase()}` : 'proof'
}
const PROOF_TYPES = 'application/pdf,image/jpeg,image/png'

// ---- the list (Q119g, boards S20–S23) --------------------------------------------------------------------------------

export type BenefitsFilter = 'catalog' | 'offers' | 'conversations' | 'purchases'

const INK = 'bg-foreground text-background hover:bg-foreground/90'
const FILTER_PATHS: Record<BenefitsFilter, string> = {
  catalog: BENEFITS_PATH, offers: OFFERS_PATH, conversations: BENEFIT_CONVERSATIONS_PATH, purchases: PURCHASES_PATH,
}
/** The colour square of a benefit without an image, by kind (theme tokens only). */
const KIND_SQUARE: Record<BenefitKind, string> = {
  GOODS: 'bg-primary/15', SERVICE: 'bg-qb-reward/25', DIGITAL: 'bg-accent',
}

/** How the Taker gets a benefit (board S20's second line), from its kind and where it is collected. */
export function howOf(offer: Pick<Offer, 'kind' | 'pickupAddress' | 'pickupHours'>,
  t: (key: string, options?: Record<string, unknown>) => string): string {
  if (offer.kind === 'DIGITAL') return t('s20.how.DIGITAL')
  if (!offer.pickupAddress) return t('s20.how.shipped')
  const place = [offer.pickupAddress, offer.pickupHours].filter(Boolean).join(' · ')
  return t(`s20.how.${offer.kind}`, { place })
}

/**
 * Benefit partners (Q119g, boards S20–S23): one page with four filters, each an address of its own: what others offer
 * (the board), what the caller offers (with the editor), the inquiries and the purchases (each with its two sides).
 * The company header and its tab row are the layout's; the detail pages stay as they were.
 */
export function BenefitsListPage({ filter, search }: { filter: BenefitsFilter; search: string }) {
  const { t } = useTranslation(SPONSOR)
  const side = sideOf(search)
  const offers = useQuery({ queryKey: [...BENEFITS_QUERY, 'offers'], queryFn: readMyOffers })
  const asked = useQuery({ queryKey: [...BENEFITS_QUERY, 'conversations', 'SPONSOR'],
    queryFn: () => readConversations('SPONSOR') })
  const askedOfMe = useQuery({ queryKey: [...BENEFITS_QUERY, 'conversations', 'PROVIDER'],
    queryFn: () => readConversations('PROVIDER') })
  const bought = useQuery({ queryKey: [...BENEFITS_QUERY, 'purchases', 'SPONSOR'], queryFn: () => readPurchases('SPONSOR') })
  const sold = useQuery({ queryKey: [...BENEFITS_QUERY, 'purchases', 'PROVIDER'], queryFn: () => readPurchases('PROVIDER') })
  const unread = [...(asked.data ?? []), ...(askedOfMe.data ?? [])].filter((c) => c.unread).length
  const purchases = (bought.data?.length ?? 0) + (sold.data?.length ?? 0)
  // S20: the name / provider search and 全部种类 sit at the right end of the tab row, on 其他发起方提供的.
  const [kind, setKind] = useState<BenefitKind | 'ALL'>('ALL')
  const [q, setQ] = useState('')
  const deferredQ = useDeferredValue(q.trim())
  const pills: { key: BenefitsFilter; label: string }[] = [
    { key: 'catalog', label: t('s20.filters.catalog') },
    { key: 'offers', label: t('s20.filters.offers', { count: offers.data?.length ?? 0 }) },
    { key: 'conversations', label: unread > 0 ? t('s20.filters.conversationsNew', { count: unread })
      : t('s20.filters.conversations') },
    { key: 'purchases', label: t('s20.filters.purchases', { count: purchases }) },
  ]
  return (
    <section className="flex min-w-0 flex-col gap-4" data-testid="benefits-list" data-filter={filter}>
      <AccessStrip />
      <div className="flex flex-wrap items-center gap-2" data-testid="benefits-filter-row">
      <nav aria-label={t('s20.filtersLabel')} className="flex flex-wrap gap-2" data-testid="benefits-filters">
        {pills.map((pill) => (
          <Link key={pill.key} to={FILTER_PATHS[pill.key]} current={pill.key === filter}
            data-testid={`benefits-filter-${pill.key}`}
            className={cn('flex h-9 items-center rounded-full border px-3.5 text-sm font-bold',
              pill.key === filter ? 'bg-foreground text-background border-foreground' : 'bg-card border-qb-outline hover:bg-muted')}>
            {pill.label}
          </Link>
        ))}
      </nav>
        {filter === 'catalog' && (
          <div className="ms-auto flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <Input type="search" value={q} onChange={(event) => setQ(event.target.value)} maxLength={100}
              aria-label={t('s20.search')} placeholder={t('s20.search')} data-testid="benefit-catalog-search"
              className="h-[38px] w-full !rounded-full px-3.5 !text-sm sm:w-60" />
            <Select value={kind} onValueChange={(value) => setKind(value as BenefitKind | 'ALL')}>
              <SelectTrigger className="!h-[38px] w-40 !rounded-full !text-sm" aria-label={t('s20.kindLabel')} data-testid="benefit-catalog-kind">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">{t('s20.allKinds')}</SelectItem>
                {BENEFIT.kinds.map((k) => <SelectItem key={k} value={k}>{t(`s20.kinds.${k}`)}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        )}
      </div>
      {filter === 'catalog' ? <CatalogRows kind={kind} q={deferredQ} own={new Set((offers.data ?? []).map((o) => o.offerId))} />
        : filter === 'offers' ? <OfferRows offers={offers} />
          : filter === 'conversations' ? <ConversationRows side={side} list={side === 'PROVIDER' ? askedOfMe : asked} />
            : <PurchaseRows side={side} list={side === 'PROVIDER' ? sold : bought} />}
    </section>
  )
}

/** The intro strip with the two roles (F-S2c: the server decides with the same rule; this only says where one stands). */
function AccessStrip() {
  const { t, i18n } = useTranslation(SPONSOR)
  const access = useQuery({ queryKey: [...BENEFITS_QUERY, 'access'], queryFn: readAccess, staleTime: 60_000 })
  const order = ['BENEFIT_SPONSOR', 'BENEFIT_PROVIDER']
  const rows = [...(access.data ?? [])].sort((a, b) => order.indexOf(a.certification) - order.indexOf(b.certification))
  return (
    <div className="bg-card flex flex-wrap items-center gap-x-4 gap-y-2 rounded-[14px] border px-[18px] py-3.5"
      data-testid="benefit-access">
      {/* At 390 the text takes the whole line and the two roles go under it. */}
      <p className="min-w-0 flex-1 text-[15px] leading-6 max-sm:basis-full" data-testid="benefit-access-intro">
        <Trans t={t} i18nKey="s20.intro" components={[<strong key="b" />]} />
      </p>
      <ul className="flex flex-wrap gap-2">
        {rows.map((row) => {
          const node = pickText(row.nodeName, i18n.language)
          return (
            <li key={row.certification} data-testid="benefit-access-row" data-certification={row.certification}
              data-held={row.open ? 'true' : 'false'}
              className={cn('flex h-[30px] items-center rounded-full px-3 text-[13px] font-bold', row.open
                ? 'bg-qb-desk-ok text-qb-desk-ok-foreground' : 'border-qb-outline text-muted-foreground border')}>
              {row.open ? t(`s20.can.${row.certification}`) : node.text
                ? <span lang={node.lang}>{t('s20.light', { what: t(`s20.cannot.${row.certification}`), node: node.text })}</span>
                : t(`s20.cannot.${row.certification}`)}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/** One row of the list: a square (an image or the kind's colour), the text, a figure on the right and the actions. */
function BenefitRow({ image, kind, title, sub, how, figure, actions, unread, ...rest }: {
  image?: string | null
  kind: BenefitKind
  title: ReactNode
  sub: ReactNode
  how?: ReactNode
  figure?: ReactNode
  actions?: ReactNode
  unread?: boolean
  'data-testid': string
  'data-id': string
  'data-unread'?: string
}) {
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 px-[18px] py-3.5" {...rest}>
      {image ? (
        <FileImage fileId={image} variant="w640" alt="" className="size-12 shrink-0 rounded-lg border object-cover" />
      ) : <span aria-hidden className={cn('size-12 shrink-0 rounded-lg', KIND_SQUARE[kind])} />}
      <div className="flex min-w-0 flex-1 basis-48 flex-col gap-0.5">
        <p className={cn('text-[15px] leading-5 break-words', unread ? 'font-extrabold' : 'font-bold')}>{title}</p>
        <p className="text-muted-foreground text-sm break-words">{sub}</p>
        {how && <p className="text-muted-foreground text-sm break-words" data-testid="benefit-row-how">{how}</p>}
      </div>
      {(figure || actions) && (
        // Board S20 at 390: 每份值 and the buttons share one line under the text, value right-aligned before the buttons.
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-x-4 gap-y-2 max-sm:w-full" data-testid="benefit-row-end">
          {figure && <div className="shrink-0 text-right text-sm" data-testid="benefit-row-figure">{figure}</div>}
          {/* Board S20: the buttons in a fixed 220px column from sm, so 每份值 lines up row under row. */}
          {actions && <div className="flex shrink-0 flex-wrap gap-2 sm:w-[220px] sm:justify-end" data-testid="benefit-row-actions">
            {actions}</div>}
        </div>
      )}
    </li>
  )
}

function RowsCard({ children, testId }: { children: ReactNode; testId: string }) {
  return <ul className="bg-card divide-qb-desk-divider divide-y overflow-hidden rounded-2xl border" data-testid={testId}>{children}</ul>
}

/** Grey placeholders, an error with a retry, or the rows. */
function RowsState({ query, empty, children }: {
  query: { isPending: boolean; isError: boolean; refetch: () => unknown }
  empty: ReactNode | null
  children: () => ReactNode
}) {
  const { t } = useTranslation(SPONSOR)
  if (query.isPending) {
    return (
      <RowsCard testId="benefits-loading">
        {[0, 1, 2].map((i) => (
          <li key={i} className="flex items-center gap-4 px-[18px] py-3.5">
            <Skeleton className="size-12 rounded-lg" />
            <div className="flex flex-1 flex-col gap-1.5">
              <Skeleton className="h-[15px] w-1/3" />
              <Skeleton className="h-3 w-1/2" />
            </div>
          </li>
        ))}
      </RowsCard>
    )
  }
  if (query.isError) {
    return (
      <div role="status" className="bg-card flex items-center gap-3.5 rounded-xl border px-[18px] py-3.5"
        data-testid="benefits-error">
        <span className="text-muted-foreground flex-1">{t('s20.failed')}</span>
        <Button variant="outline" onClick={() => void query.refetch()}>{t('s20.retry')}</Button>
      </div>
    )
  }
  return <>{empty ?? children()}</>
}

function Value({ amount }: { amount: number }) {
  const { t } = useTranslation(SPONSOR)
  return (
    <>
      <span className="text-muted-foreground block text-xs">{t('s20.each')}</span>
      <span className="text-[17px] font-extrabold">{formatKudos(amount)}</span>
    </>
  )
}

function CatalogRows({ own, kind, q }: { own: ReadonlySet<string>; kind: BenefitKind | 'ALL'; q: string }) {
  const { t } = useTranslation(SPONSOR)
  const [asking, setAsking] = useState<Offer | null>(null)
  const catalog = useQuery({ queryKey: [...BENEFITS_QUERY, 'catalog', kind, q],
    queryFn: () => readCatalog({ kind: kind === 'ALL' ? null : kind, q }), placeholderData: keepPreviousData })
  // S20 「别人提供的」: only other Sponsors' offers; one's own are under 「我提供的」.
  const others = catalog.data?.filter((offer) => !own.has(offer.offerId))
  return (
    <>
      <RowsState query={catalog} empty={others?.length === 0 ? (
        <div className="bg-card rounded-xl border px-[18px] py-4" data-testid="benefit-catalog-empty">
          <p className="font-bold">{t('s20.empty')}</p>
          <p className="text-muted-foreground text-sm">{t('s20.emptyHint')}</p>
        </div>
      ) : null}>{() => (
        <RowsCard testId="benefit-catalog">
          {others!.map((offer) => (
            <BenefitRow key={offer.offerId} data-testid="benefit-offer" data-id={offer.offerId} image={offer.images[0]}
              kind={offer.kind} title={offer.name}
              sub={`${offer.providerCompany ?? '—'} · ${t(`s20.kinds.${offer.kind}`)}`}
              how={howOf(offer, t)} figure={<Value amount={offer.unitValue} />}
              actions={(
                <>
                  {offer.conversationId ? (
                    <Button className="h-[38px] rounded-full px-3.5 text-sm" asChild variant="outline" size="sm">
                      <Link to={conversationPath(offer.conversationId, 'SPONSOR')} data-testid="benefit-conversation-link">
                        {t('s20.openConversation')}</Link>
                    </Button>
                  ) : (
                    <Button className="h-[38px] rounded-full px-3.5 text-sm" variant="outline" size="sm" onClick={() => setAsking(offer)} data-testid="benefit-ask">
                      {t('s20.ask')}</Button>
                  )}
                  {/* Ink on the board (S20): the row's one decisive action. */}
                  <Button asChild size="sm" className={cn('h-[38px] rounded-full px-3.5 text-sm', INK)}>
                    <Link to={newPurchasePath(offer.offerId)} data-testid="benefit-buy">{t('s20.buy')}</Link>
                  </Button>
                </>
              )} />
          ))}
        </RowsCard>
      )}</RowsState>
      {asking && <AskDialog offer={asking} onClose={() => setAsking(null)} />}
    </>
  )
}

function OfferRows({ offers }: { offers: { data?: Offer[]; isPending: boolean; isError: boolean; refetch: () => unknown } }) {
  const { t } = useTranslation(SPONSOR)
  const queryClient = useQueryClient()
  const [editing, setEditing] = useState<Offer | 'new' | null>(null)
  return (
    <>
      <div className="flex justify-end">
        <Button onClick={() => setEditing('new')} data-testid="benefit-offer-add">
          <Plus aria-hidden className="size-4" />{t('s20.add')}</Button>
      </div>
      <RowsState query={offers} empty={offers.data?.length === 0 ? (
        <p className="bg-card text-muted-foreground rounded-xl border px-[18px] py-4" data-testid="benefit-offers-empty">
          {t('s20.offersEmpty')}</p>
      ) : null}>{() => (
        <RowsCard testId="benefit-offers">
          {offers.data!.map((offer) => (
            <BenefitRow key={offer.offerId} data-testid="benefit-offer-row" data-id={offer.offerId}
              image={offer.images[0]} kind={offer.kind} title={offer.name}
              sub={<>{t(`s20.kinds.${offer.kind}`)} · <span data-testid="benefit-offer-status">
                {t(`benefits.offers.status.${offer.status ?? 'UNLISTED'}`)}</span></>}
              how={howOf(offer, t)} figure={<Value amount={offer.unitValue} />}
              actions={<Button variant="outline" size="sm" onClick={() => setEditing(offer)}
                data-testid="benefit-offer-edit">{t('s20.edit')}</Button>} />
          ))}
        </RowsCard>
      )}</RowsState>
      {editing && <OfferDialog offer={editing === 'new' ? null : editing} onClose={() => setEditing(null)}
        onSaved={() => {
          notify.success(t('benefits.offers.saved'))
          setEditing(null)
          void queryClient.invalidateQueries({ queryKey: BENEFITS_QUERY })
        }} />}
    </>
  )
}

type ListQuery<T> = { data?: T[]; isPending: boolean; isError: boolean; refetch: () => unknown }

function ConversationRows({ side, list }: { side: Side; list: ListQuery<Conversation> }) {
  const { t, i18n } = useTranslation(SPONSOR)
  return (
    <>
      <SideTabs side={side} base={BENEFIT_CONVERSATIONS_PATH} mine={t('s20.mine.conversations')}
        received={t('s20.received.conversations')} />
      <RowsState query={list} empty={list.data?.length === 0 ? (
        <p className="bg-card text-muted-foreground rounded-xl border px-[18px] py-4" data-testid="benefit-conversations-empty">
          {t('s20.conversationsEmpty')}</p>
      ) : null}>{() => (
        <RowsCard testId="benefit-conversations">
          {list.data!.map((c) => (
            <BenefitRow key={c.conversationId} data-testid="benefit-conversation-row" data-id={c.conversationId}
              data-unread={c.unread ? 'true' : 'false'} unread={c.unread} kind="GOODS"
              title={<>{c.offerName}{c.unread && <Badge className="ml-2 align-middle">{t('s20.newMessage')}</Badge>}</>}
              sub={`${c.otherCompany ?? '—'} · ${dateTime(c.lastMessageAt, i18n.language)}`}
              how={c.lastBody ?? undefined}
              actions={<Button asChild variant="outline" size="sm">
                <Link to={conversationPath(c.conversationId, side)} data-testid="benefit-conversation-open">
                  {t('s20.open')}</Link>
              </Button>} />
          ))}
        </RowsCard>
      )}</RowsState>
    </>
  )
}

function PurchaseRows({ side, list }: { side: Side; list: ListQuery<Purchase> }) {
  const { t } = useTranslation(SPONSOR)
  return (
    <>
      <SideTabs side={side} base={PURCHASES_PATH} mine={t('s20.mine.purchases')} received={t('s20.received.purchases')} />
      <RowsState query={list} empty={list.data?.length === 0 ? (
        <p className="bg-card text-muted-foreground rounded-xl border px-[18px] py-4" data-testid="benefit-purchases-empty">
          {t('s20.purchasesEmpty')}</p>
      ) : null}>{() => (
        <RowsCard testId="benefit-purchases">
          {list.data!.map((p) => (
            <BenefitRow key={p.purchaseId} data-testid="benefit-purchase-row" data-id={p.purchaseId} kind={p.kind}
              title={p.title} sub={`${p.otherCompany ?? '—'} · ${t(`s20.kinds.${p.kind}`)}`}
              how={t('s20.bought', { quantity: p.quantity.toLocaleString(), paid: formatKudos(p.paidAmount) })}
              figure={<Badge variant={p.status === 'CONFIRMED' ? 'success' : 'secondary'}
                data-testid="benefit-purchase-status">{t(`benefits.purchases.status.${p.status}`)}</Badge>}
              actions={<Button asChild variant="outline" size="sm" className="h-[38px] px-3.5 text-sm">
                <Link to={purchasePath(p.purchaseId, side)} data-testid="benefit-purchase-open">{t('s20.open')}</Link>
              </Button>} />
          ))}
        </RowsCard>
      )}</RowsState>
    </>
  )
}

/** The first message to a benefit's provider: it opens the conversation, which the page then shows. */
function AskDialog({ offer, onClose }: { offer: Offer; onClose: () => void }) {
  const { t } = useTranslation(SPONSOR)
  const id = useId()
  const queryClient = useQueryClient()
  const [body, setBody] = useState('')
  const ask = useMutation({
    mutationFn: () => openConversation(offer.offerId, body),
    onSuccess: (output) => {
      void queryClient.invalidateQueries({ queryKey: BENEFITS_QUERY })
      navigate(conversationPath(output.conversationId, 'SPONSOR'))
    },
  })
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent data-testid="benefit-ask-dialog">
        <DialogHeader>
          <DialogTitle>{t('benefits.catalog.askTitle', { company: offer.providerCompany ?? '—' })}</DialogTitle>
          <DialogDescription>{t('benefits.catalog.askHint')}</DialogDescription>
        </DialogHeader>
        <form id={`${id}-form`} className="flex flex-col gap-2" onSubmit={(event) => {
          event.preventDefault()
          if (body.trim()) ask.mutate()
        }}>
          <Label htmlFor={`${id}-body`}>{t('benefits.catalog.askBody')}</Label>
          <Textarea id={`${id}-body`} rows={5} value={body} maxLength={BENEFIT.messageLength}
            onChange={(event) => setBody(event.target.value)} data-testid="benefit-ask-body" />
          {ask.isError && <p className="text-destructive text-sm" role="alert">{problemText(ask.error)}</p>}
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>{t('benefits.offers.cancel')}</Button>
          <Button type="submit" form={`${id}-form`} disabled={!body.trim() || ask.isPending}
            data-testid="benefit-ask-send">{t('benefits.catalog.askSend')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ---- the provider's benefits -----------------------------------------------------------------------------------------

const OFFER_FIELDS = ['kind', 'name', 'description', 'images', 'unitValue', 'pickupAddress', 'pickupHours', 'terms']

function OfferDialog({ offer, onClose, onSaved }: { offer: Offer | null; onClose: () => void; onSaved: () => void }) {
  const { t } = useTranslation(SPONSOR)
  const id = useId()
  const [form, setForm] = useState<OfferInput>(() => ({
    offerId: offer?.offerId, kind: offer?.kind ?? 'GOODS', name: offer?.name ?? '', description: offer?.description ?? '',
    images: offer?.images ?? [], unitValue: offer ? String(offer.unitValue) : '', pickupAddress: offer?.pickupAddress ?? '',
    pickupHours: offer?.pickupHours ?? '', terms: offer?.terms ?? '', listed: offer ? offer.status === 'LISTED' : true,
    baseRevision: offer?.revision,
  }))
  const [uploading, setUploading] = useState(0)
  const set = <K extends keyof OfferInput>(key: K, value: OfferInput[K]) =>
    setForm((current) => ({ ...current, [key]: value }))
  const save = useMutation({ mutationFn: () => saveOffer(form), onSuccess: onSaved })
  const problem = (field: string) => fieldProblem(save.error, field)
  const error = (field: string) => problem(field) && <p className="text-destructive text-sm">{problem(field)}</p>
  const general = generalProblem(save.error, OFFER_FIELDS)
  const digital = form.kind === 'DIGITAL'
  const submit = (event: FormEvent) => {
    event.preventDefault()
    save.mutate()
  }
  const field = (key: 'name' | 'pickupAddress' | 'pickupHours', max: number) => (
    <div className="flex flex-col gap-2">
      <Label htmlFor={`${id}-${key}`}>{t(`benefits.offers.${key}`)}</Label>
      <Input id={`${id}-${key}`} value={form[key]} maxLength={max} aria-invalid={problem(key) ? true : undefined}
        onChange={(event) => set(key, event.target.value)} data-testid={`benefit-offer-${key}`} />
      {error(key)}
    </div>
  )
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg" data-testid="benefit-offer-dialog">
        <DialogHeader>
          <DialogTitle>{offer ? t('benefits.offers.dialogEdit') : t('benefits.offers.dialogNew')}</DialogTitle>
          <DialogDescription>{t('benefits.offers.intro')}</DialogDescription>
        </DialogHeader>
        <form id={`${id}-form`} noValidate onSubmit={submit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${id}-kind`}>{t('benefits.catalog.kind')}</Label>
            <Select value={form.kind} onValueChange={(value) => set('kind', value as BenefitKind)}>
              <SelectTrigger id={`${id}-kind`} data-testid="benefit-offer-kind"><SelectValue /></SelectTrigger>
              <SelectContent>
                {BENEFIT.kinds.map((k) => <SelectItem key={k} value={k}>{t(`benefits.kinds.${k}`)}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          {field('name', BENEFIT.nameLength)}
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${id}-description`}>{t('benefits.offers.description')}</Label>
            <Textarea id={`${id}-description`} rows={4} value={form.description} maxLength={BENEFIT.descriptionLength}
              aria-invalid={problem('description') ? true : undefined} data-testid="benefit-offer-description"
              onChange={(event) => set('description', event.target.value)} />
            {error('description')}
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${id}-images`}>{t('benefits.offers.images', { max: BENEFIT.maxImages })}</Label>
            {form.images.length > 0 && (
              <ul className="flex flex-wrap gap-2">
                {form.images.map((image) => (
                  <li key={image} className="flex flex-col items-center gap-1">
                    <FileImage fileId={image} variant="w256" alt={t('benefits.offers.imageAlt')}
                      className="size-16 rounded border" />
                    <Button type="button" variant="ghost" size="sm"
                      onClick={() => set('images', form.images.filter((other) => other !== image))}>
                      {t('benefits.offers.removeImage')}</Button>
                  </li>
                ))}
              </ul>
            )}
            {form.images.length < BENEFIT.maxImages && (
              <FileUpload id={`${id}-images`} accept={IMAGE_TYPES} maxSize={5 * 1024 * 1024} maxSizeText="5 MB"
                label={t('benefits.offers.upload')} hint={t('benefits.offers.imageHint')} data-testid="benefit-offer-image"
                onUpload={async (file) => {
                  setUploading((count) => count + 1)
                  try {
                    const uploaded = await uploadFile(BENEFIT.imagePolicy, file, neutralName('image', file.name))
                    if (uploaded.fileId) setForm((current) => ({ ...current, images: [...current.images, uploaded.fileId!] }))
                  } finally {
                    setUploading((count) => count - 1)
                  }
                }} />
            )}
            {error('images')}
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${id}-value`}>{t('benefits.offers.unitValue')}</Label>
            <Input id={`${id}-value`} value={form.unitValue} inputMode="numeric" className="w-40"
              aria-invalid={problem('unitValue') ? true : undefined} aria-describedby={`${id}-value-hint`}
              onChange={(event) => set('unitValue', event.target.value)} data-testid="benefit-offer-value" />
            <p id={`${id}-value-hint`} className="text-muted-foreground text-sm">{t('benefits.offers.unitValueHint')}</p>
            {error('unitValue')}
          </div>
          {!digital && field('pickupAddress', BENEFIT.addressLength)}
          {!digital && field('pickupHours', BENEFIT.hoursLength)}
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${id}-terms`}>{t('benefits.offers.terms')}</Label>
            <Textarea id={`${id}-terms`} rows={2} value={form.terms} maxLength={BENEFIT.termsLength}
              onChange={(event) => set('terms', event.target.value)} data-testid="benefit-offer-terms" />
          </div>
          <div className="flex items-center gap-2">
            <Checkbox id={`${id}-listed`} checked={form.listed} disabled={offer?.status === 'TAKEN_DOWN'}
              onCheckedChange={(value) => set('listed', value === true)} data-testid="benefit-offer-listed" />
            <Label htmlFor={`${id}-listed`} className="font-normal">{t('benefits.offers.listed')}</Label>
          </div>
          {general && <Alert variant="destructive" data-testid="benefit-offer-error"><AlertDescription>{general}</AlertDescription></Alert>}
        </form>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>{t('benefits.offers.cancel')}</Button>
          <Button type="submit" form={`${id}-form`} disabled={save.isPending || uploading > 0}
            data-testid="benefit-offer-save">{t('benefits.offers.save')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ---- conversations ---------------------------------------------------------------------------------------------------

/** The two sides as links (`?as=provider`), so that an address opens either one. */
function SideTabs({ side, base, mine, received }: { side: Side; base: string; mine: string; received: string }) {
  const sides: { key: Side; to: string; label: string; testId: string }[] = [
    { key: 'SPONSOR', to: base, label: mine, testId: 'benefit-side-sponsor' },
    { key: 'PROVIDER', to: `${base}?as=provider`, label: received, testId: 'benefit-side-provider' },
  ]
  return (
    <div className="bg-qb-desk-divider inline-flex self-start rounded-full p-1" data-testid="benefit-sides">
      {sides.map((s) => (
        <Link key={s.key} to={s.to} current={s.key === side} data-testid={s.testId}
          className={cn('flex h-8 items-center rounded-full px-3.5 text-sm',
            s.key === side ? 'bg-card text-foreground font-bold' : 'text-muted-foreground hover:text-foreground')}>
          {s.label}
        </Link>
      ))}
    </div>
  )
}

/** One conversation about a benefit: the messages and a box to write; opening it marks it read. */
export function BenefitConversationPage({ conversationId, side }: { conversationId: string; side: Side }) {
  const { t, i18n } = useTranslation(SPONSOR)
  const { t: tQb } = useTranslation(QB)
  const queryClient = useQueryClient()
  const key = [...BENEFITS_QUERY, 'conversation', side, conversationId]
  const conversation = useQuery({ queryKey: key,
    queryFn: async () => (await readConversations(side, conversationId))[0] ?? null })
  const messages = useQuery({ queryKey: [...key, 'messages'], queryFn: () => readMessages(side, conversationId) })
  const unread = conversation.data?.unread === true
  useEffect(() => {
    if (!unread) return
    void markRead(conversationId).then(() => queryClient.invalidateQueries({ queryKey: BENEFITS_QUERY }),
      () => undefined)
  }, [unread, conversationId, queryClient])
  if (conversation.isPending || messages.isPending) {
    return (
      <Loading data-testid="benefit-conversation-placeholder">
        <div className="flex flex-col gap-2"><Bar width="6rem" className="h-4" /><Bar width="14rem" className="h-6" /><Bar width="8rem" /></div>
        <MessagesPlaceholder />
      </Loading>
    )
  }
  if (conversation.isError || messages.isError) {
    return <PageState kind="error" description={problemText(conversation.error ?? messages.error)} />
  }
  const data = conversation.data
  if (!data) return <PageState kind="notFound" titleAs="h1" description={tQb('notFound')} />
  const other = data.otherCompany ?? '—'
  return (
    <section className="flex flex-col gap-4" aria-labelledby="benefit-conversation-title" data-testid="benefit-conversation">
      <div className="flex flex-col gap-1">
        <Link to={side === 'PROVIDER' ? `${BENEFIT_CONVERSATIONS_PATH}?as=provider` : BENEFIT_CONVERSATIONS_PATH}
          className="text-muted-foreground inline-flex w-fit items-center gap-1 text-sm">
          <ArrowLeft aria-hidden className="size-4" />{t('benefits.conversations.back')}
        </Link>
        <h1 id="benefit-conversation-title" className="text-[28px] leading-tight font-extrabold">{data.offerName}</h1>
        <p className="text-muted-foreground text-sm" data-testid="benefit-conversation-company">{other}</p>
      </div>
      <ol className="flex flex-col gap-2" aria-label={t('benefits.conversations.messages')}>
        {messages.data.map((message) => (
          <li key={message.messageId} data-testid="benefit-message" data-mine={message.mine ? 'true' : 'false'}
            className={cn('flex max-w-[85%] flex-col gap-1 rounded-[14px] px-3.5 py-2.5',
              message.mine ? 'bg-primary text-primary-foreground self-end' : 'bg-accent self-start')}>
            <span className={cn('text-xs', !message.mine && 'text-muted-foreground')}>
              {message.mine ? t('benefits.conversations.you') : other}{' · '}{dateTime(message.createdAt, i18n.language)}
            </span>
            <span className="text-sm whitespace-pre-wrap break-words">
              {message.body ?? <em className={cn(!message.mine && 'text-muted-foreground')}>{t('benefits.conversations.erased')}</em>}
            </span>
          </li>
        ))}
      </ol>
      <Reply conversationId={conversationId}
        onSent={() => void queryClient.invalidateQueries({ queryKey: BENEFITS_QUERY })} />
      {side === 'SPONSOR' && (
        <Button asChild variant="outline" size="sm" className="self-start">
          <Link to={newPurchasePath(data.offerId)}>{t('benefits.catalog.buy')}</Link>
        </Button>
      )}
    </section>
  )
}

function Reply({ conversationId, onSent }: { conversationId: string; onSent: () => void }) {
  const { t } = useTranslation(SPONSOR)
  const id = useId()
  const [body, setBody] = useState('')
  const send = useMutation({ mutationFn: () => sendMessage(conversationId, body), onSuccess: () => {
    setBody('')
    onSent()
  } })
  return (
    <form className="flex flex-col gap-2" data-testid="benefit-reply" onSubmit={(event) => {
      event.preventDefault()
      if (body.trim()) send.mutate()
    }}>
      <Label htmlFor={`${id}-body`}>{t('benefits.conversations.reply')}</Label>
      <Textarea id={`${id}-body`} value={body} rows={4} maxLength={BENEFIT.messageLength}
        aria-describedby={`${id}-hint`} onChange={(event) => setBody(event.target.value)} data-testid="benefit-reply-body" />
      <p id={`${id}-hint`} className="text-muted-foreground text-xs">{t('benefits.conversations.hint')}</p>
      {send.isError && <p className="text-destructive text-sm" role="alert">{problemText(send.error)}</p>}
      <Button type="submit" className="self-end" disabled={!body.trim() || send.isPending}
        data-testid="benefit-reply-send">{t('benefits.conversations.send')}</Button>
    </form>
  )
}

// ---- purchases -------------------------------------------------------------------------------------------------------

/** Opens a proof (a PDF or an image) in a new tab: files need the session, so through an object URL. */
function ProofButton({ fileId, n }: { fileId: string; n: number }) {
  const { t } = useTranslation(SPONSOR)
  return (
    <Button type="button" variant="link" size="sm" className="h-auto p-0" data-testid="benefit-proof"
      onClick={() => void fetchFileContent(fileId).then((blob) => {
        const url = URL.createObjectURL(blob)
        window.open(url, '_blank', 'noopener')
        setTimeout(() => URL.revokeObjectURL(url), 60_000)
      }, (error) => notify.error(problemText(error)))}>
      {t('benefits.purchases.proof', { n })}
    </Button>
  )
}

/**
 * One purchase. The sponsor writes it (a new one from a benefit of the catalog), sends it and withdraws it; the
 * provider confirms the revision it reads or sends it back. Every answer carries the revision the page read.
 */
export function PurchasePage({ purchaseId, side, offerId }: { purchaseId: string | null; side: Side; offerId?: string | null }) {
  const { t } = useTranslation(SPONSOR)
  const { t: tQb } = useTranslation(QB)
  const purchase = useQuery({ queryKey: [...BENEFITS_QUERY, 'purchase', side, purchaseId],
    queryFn: async () => (await readPurchases(side, purchaseId!))[0] ?? null, enabled: !!purchaseId })
  const offer = useQuery({ queryKey: [...BENEFITS_QUERY, 'catalog', 'one', offerId],
    queryFn: async () => (await readCatalog({ offerId: offerId! }))[0] ?? null, enabled: !purchaseId && !!offerId })
  if (purchaseId ? purchase.isPending : offer.isPending) {
    return <Loading data-testid="benefit-purchase-placeholder"><DetailPlaceholder /><FieldsPlaceholder fields={2} /></Loading>
  }
  if (purchase.isError || offer.isError) return <PageState kind="error" description={problemText(purchase.error ?? offer.error)} />
  const data = purchaseId ? purchase.data : null
  if (purchaseId && !data) return <PageState kind="notFound" titleAs="h1" description={tQb('notFound')} />
  if (!purchaseId && !offer.data) return <PageState kind="notFound" titleAs="h1" description={tQb('notFound')} />
  const title = data ? data.title : t('benefits.purchases.newTitle', { name: offer.data!.name })
  const benefit = data ?? offer.data!
  return (
    <section className="flex flex-col gap-4" aria-labelledby="benefit-purchase-title" data-testid="benefit-purchase">
      <div className="flex flex-col gap-1">
        <Link to={side === 'PROVIDER' ? `${PURCHASES_PATH}?as=provider` : PURCHASES_PATH}
          className="text-muted-foreground inline-flex w-fit items-center gap-1 text-sm">
          <ArrowLeft aria-hidden className="size-4" />{t('benefits.purchases.back')}
        </Link>
        <h1 id="benefit-purchase-title" className="text-[28px] leading-tight font-extrabold">{title}</h1>
        {data && (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <Badge variant={data.status === 'CONFIRMED' ? 'success' : 'secondary'} data-testid="benefit-purchase-state">
              {t(`benefits.purchases.status.${data.status}`)}</Badge>
            <span className="text-muted-foreground">{data.otherCompany ?? '—'}</span>
          </div>
        )}
      </div>
      <Card>
        <CardHeader><CardTitle className="text-base">{t('benefits.purchases.benefit')}</CardTitle></CardHeader>
        <CardContent className="flex flex-col gap-1 text-sm">
          <p>{t(`benefits.kinds.${benefit.kind}`)}{' · '}
            {t('benefits.catalog.value', { value: formatKudos(benefit.unitValue) })}</p>
          {benefit.pickupAddress && <p className="text-muted-foreground">{t('benefits.catalog.pickup', {
            address: benefit.pickupAddress, hours: benefit.pickupHours ?? '' })}</p>}
          {benefit.terms && <p className="text-muted-foreground whitespace-pre-wrap">{benefit.terms}</p>}
        </CardContent>
      </Card>
      <p className="text-muted-foreground text-sm">{t('benefits.purchases.noPayment')}</p>
      {data?.declineReason && data.status === 'DRAFT' && (
        <Alert data-testid="benefit-purchase-sent-back"><AlertDescription>
          {t('benefits.purchases.sentBack', { reason: data.declineReason })}</AlertDescription></Alert>
      )}
      {side === 'SPONSOR'
        ? <PurchaseForm key={`${data?.purchaseId}:${data?.revision}`} purchase={data ?? null} offerId={offerId ?? null} />
        : <ProviderAnswer purchase={data!} />}
      {side === 'PROVIDER' && data && data.status !== 'DRAFT' && <ProvidedPublications purchase={data} />}
      {/* Q89d-1: what became of it, its suspension and incidents (both sides). */}
      {data && (data.status === 'CONFIRMED' || data.status === 'SUSPENDED' || data.status === 'CLOSED') && (
        <PurchaseFollowUp purchase={data} side={side} />
      )}
    </section>
  )
}

const PURCHASE_FIELDS = ['quantity', 'paidAmount', 'paidOn', 'proofs', 'note', 'baseRevision']

function PurchaseForm({ purchase, offerId }: { purchase: Purchase | null; offerId: string | null }) {
  const { t } = useTranslation(SPONSOR)
  const id = useId()
  const queryClient = useQueryClient()
  const editable = !purchase || ['DRAFT', 'PENDING_PROVIDER', 'CONFIRMED'].includes(purchase.status)
  const [form, setForm] = useState<PurchaseInput>(() => ({
    purchaseId: purchase?.purchaseId, offerId: purchase ? undefined : offerId ?? undefined,
    quantity: purchase ? String(purchase.quantity) : '', paidAmount: purchase ? String(purchase.paidAmount) : '',
    paidOn: purchase?.paidOn ?? '', proofs: purchase?.proofs ?? [], note: purchase?.note ?? '',
    baseRevision: purchase?.revision,
  }))
  const [uploading, setUploading] = useState(0)
  const set = <K extends keyof PurchaseInput>(key: K, value: PurchaseInput[K]) =>
    setForm((current) => ({ ...current, [key]: value }))
  const done = (message: string) => (output: { purchaseId: string }) => {
    notify.success(message)
    void queryClient.invalidateQueries({ queryKey: BENEFITS_QUERY })
    if (!purchase) navigate(purchasePath(output.purchaseId, 'SPONSOR'), { replace: true })
  }
  const save = useMutation({ mutationFn: () => savePurchase(form), onSuccess: done(t('benefits.purchases.saved')) })
  const submit = useMutation({ mutationFn: () => submitPurchase(purchase!.purchaseId, purchase!.revision),
    onSuccess: done(t('benefits.purchases.submitted')), onError: (error) => notify.error(problemText(error)) })
  const problem = (field: string) => fieldProblem(save.error, field)
  const error = (field: string) => problem(field) && <p className="text-destructive text-sm">{problem(field)}</p>
  const general = generalProblem(save.error, PURCHASE_FIELDS.filter((field) => field !== 'baseRevision'))
  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    save.mutate()
  }
  if (!editable) return null
  return (
    <form noValidate onSubmit={onSubmit} className="flex max-w-xl flex-col gap-4" data-testid="benefit-purchase-form">
      {purchase?.status === 'CONFIRMED' && <p className="text-muted-foreground text-sm">{t('benefits.purchases.changedConfirmed')}</p>}
      {purchase?.status === 'PENDING_PROVIDER' && <p className="text-muted-foreground text-sm">{t('benefits.purchases.waiting')}</p>}
      <div className="flex flex-wrap gap-4">
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${id}-quantity`}>{t('benefits.purchases.quantity')}</Label>
          <Input id={`${id}-quantity`} inputMode="numeric" className="w-32" value={form.quantity}
            aria-invalid={problem('quantity') ? true : undefined} data-testid="benefit-purchase-quantity"
            onChange={(event) => set('quantity', event.target.value)} />
          {error('quantity')}
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${id}-paid`}>{t('benefits.purchases.paidAmount')}</Label>
          <Input id={`${id}-paid`} inputMode="numeric" className="w-40" value={form.paidAmount}
            aria-invalid={problem('paidAmount') ? true : undefined} data-testid="benefit-purchase-paid"
            onChange={(event) => set('paidAmount', event.target.value)} />
          {error('paidAmount')}
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${id}-paidOn`}>{t('benefits.purchases.paidOn')}</Label>
          <Input id={`${id}-paidOn`} type="date" className="w-44" value={form.paidOn}
            aria-invalid={problem('paidOn') ? true : undefined} data-testid="benefit-purchase-paid-on"
            onChange={(event) => set('paidOn', event.target.value)} />
          {error('paidOn')}
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor={`${id}-proofs`}>{t('benefits.purchases.proofs', { max: BENEFIT.maxProofs })}</Label>
        <ul className="flex flex-col gap-1">
          {form.proofs.map((proof, i) => (
            <li key={proof} className="flex items-center gap-2" data-testid="benefit-purchase-proof">
              <ProofButton fileId={proof} n={i + 1} />
              <Button type="button" variant="ghost" size="sm"
                onClick={() => set('proofs', form.proofs.filter((other) => other !== proof))}>
                {t('benefits.purchases.remove')}</Button>
            </li>
          ))}
        </ul>
        {form.proofs.length < BENEFIT.maxProofs && (
          <FileUpload id={`${id}-proofs`} accept={PROOF_TYPES} maxSize={10 * 1024 * 1024} maxSizeText="10 MB"
            label={t('benefits.purchases.upload')} hint={t('benefits.purchases.proofHint')}
            data-testid="benefit-purchase-upload"
            onUpload={async (file) => {
              setUploading((count) => count + 1)
              try {
                const uploaded = await uploadFile(BENEFIT.proofPolicy, file, proofName(file.name))
                if (uploaded.fileId) setForm((current) => ({ ...current, proofs: [...current.proofs, uploaded.fileId!] }))
              } finally {
                setUploading((count) => count - 1)
              }
            }} />
        )}
        {error('proofs')}
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor={`${id}-note`}>{t('benefits.purchases.note')}</Label>
        <Textarea id={`${id}-note`} rows={3} value={form.note} maxLength={BENEFIT.noteLength}
          onChange={(event) => set('note', event.target.value)} data-testid="benefit-purchase-note" />
      </div>
      {general && <Alert variant="destructive" data-testid="benefit-purchase-error"><AlertDescription>{general}</AlertDescription></Alert>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={save.isPending || uploading > 0} data-testid="benefit-purchase-save">
          {t('benefits.purchases.save')}</Button>
        {purchase?.status === 'DRAFT' && (
          <Button type="button" variant="secondary" disabled={submit.isPending} onClick={() => submit.mutate()}
            data-testid="benefit-purchase-submit">{t('benefits.purchases.submit')}</Button>
        )}
        {purchase && (
          <ConfirmDialog destructive title={t('benefits.purchases.cancelTitle')} description={t('benefits.purchases.cancelBody')}
            confirmLabel={t('benefits.purchases.cancel')} cancelLabel={t('benefits.offers.cancel')}
            onConfirm={() => cancelPurchase(purchase.purchaseId, purchase.revision).then(() => {
              notify.success(t('benefits.purchases.cancelled'))
              void queryClient.invalidateQueries({ queryKey: BENEFITS_QUERY })
            }, (problem) => {
              notify.error(problemText(problem))
              throw problem
            })}
            trigger={<Button type="button" variant="outline" data-testid="benefit-purchase-cancel">
              {t('benefits.purchases.cancel')}</Button>} />
        )}
      </div>
    </form>
  )
}

/** The provider's view: what the sponsor says, the proofs, and the answer to a purchase waiting for it. */
function ProviderAnswer({ purchase }: { purchase: Purchase }) {
  const { t, i18n } = useTranslation(SPONSOR)
  const id = useId()
  const queryClient = useQueryClient()
  const [declining, setDeclining] = useState(false)
  const [reason, setReason] = useState('')
  const refresh = () => void queryClient.invalidateQueries({ queryKey: BENEFITS_QUERY })
  const decline = useMutation({ mutationFn: () => declinePurchase(purchase.purchaseId, reason, purchase.revision),
    onSuccess: () => {
      notify.success(t('benefits.purchases.declined'))
      setDeclining(false)
      refresh()
    } })
  return (
    <div className="flex max-w-xl flex-col gap-4" data-testid="benefit-purchase-answer">
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        <dt className="text-muted-foreground">{t('benefits.purchases.quantity')}</dt>
        <dd data-testid="benefit-purchase-quantity">{purchase.quantity.toLocaleString()}</dd>
        <dt className="text-muted-foreground">{t('benefits.purchases.paidAmount')}</dt>
        <dd>{formatKudos(purchase.paidAmount)}</dd>
        <dt className="text-muted-foreground">{t('benefits.purchases.paidOn')}</dt>
        <dd>{purchase.paidOn}</dd>
        <dt className="text-muted-foreground">{t('benefits.purchases.proofs', { max: BENEFIT.maxProofs })}</dt>
        <dd className="flex flex-wrap gap-3">{purchase.proofs.map((proof, i) =>
          <ProofButton key={proof} fileId={proof} n={i + 1} />)}</dd>
        {purchase.note && <>
          <dt className="text-muted-foreground">{t('benefits.purchases.note')}</dt>
          <dd className="whitespace-pre-wrap">{purchase.note}</dd>
        </>}
      </dl>
      {purchase.status === 'CONFIRMED' && purchase.confirmedAt && (
        <p className="text-sm">{t('benefits.purchases.confirmedAt', { when: dateTime(purchase.confirmedAt, i18n.language) })}</p>
      )}
      {purchase.status === 'PENDING_PROVIDER' && (
        <div className="flex flex-wrap gap-2">
          <ConfirmDialog title={t('benefits.purchases.confirmTitle')}
            description={t('benefits.purchases.confirmBody', { paid: formatKudos(purchase.paidAmount),
              quantity: purchase.quantity.toLocaleString() })}
            confirmLabel={t('benefits.purchases.confirm')} cancelLabel={t('benefits.offers.cancel')}
            onConfirm={() => confirmPurchase(purchase.purchaseId, purchase.revision).then(() => {
              notify.success(t('benefits.purchases.confirmed'))
              refresh()
            }, (problem) => {
              notify.error(problemText(problem))
              refresh()
              throw problem
            })}
            trigger={<Button data-testid="benefit-purchase-confirm">{t('benefits.purchases.confirm')}</Button>} />
          <Button variant="outline" onClick={() => setDeclining(true)} data-testid="benefit-purchase-decline">
            {t('benefits.purchases.decline')}</Button>
        </div>
      )}
      <Dialog open={declining} onOpenChange={setDeclining}>
        <DialogContent data-testid="benefit-decline-dialog">
          <DialogHeader>
            <DialogTitle>{t('benefits.purchases.declineTitle')}</DialogTitle>
            <DialogDescription>{purchase.title}</DialogDescription>
          </DialogHeader>
          <form id={`${id}-decline`} className="flex flex-col gap-2" onSubmit={(event) => {
            event.preventDefault()
            if (reason.trim()) decline.mutate()
          }}>
            <Label htmlFor={`${id}-reason`}>{t('benefits.purchases.reason')}</Label>
            <Textarea id={`${id}-reason`} rows={3} value={reason} maxLength={BENEFIT.reasonLength}
              onChange={(event) => setReason(event.target.value)} data-testid="benefit-decline-reason" />
            {decline.isError && <p className="text-destructive text-sm" role="alert">{problemText(decline.error)}</p>}
          </form>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeclining(false)}>{t('benefits.offers.cancel')}</Button>
            <Button type="submit" form={`${id}-decline`} disabled={!reason.trim() || decline.isPending}
              data-testid="benefit-decline-send">{t('benefits.purchases.decline')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

/**
 * Q89b-2: the buyer's publications that give the purchase away. A digital product's pool is the provider's to load
 * (its codes are sealed under the provider's key and opened under it), so each pooled one opens its pool here.
 */
function ProvidedPublications({ purchase }: { purchase: Purchase }) {
  const { t } = useTranslation(SPONSOR)
  const statusLabel = useStatusLabel()
  const [open, setOpen] = useState<string | null>(null)
  const publications = useQuery({ queryKey: [...BENEFITS_QUERY, 'provided', purchase.purchaseId],
    queryFn: () => readProvidedPublications(purchase.purchaseId) })
  return (
    <section className="flex flex-col gap-3" aria-labelledby="benefit-provided-title" data-testid="benefit-provided">
      <h2 id="benefit-provided-title" className="text-lg font-extrabold">{t('benefits.provided.title')}</h2>
      <p className="text-muted-foreground text-sm">{t('benefits.provided.intro')}</p>
      {publications.isError && <p className="text-destructive text-sm" role="alert">{problemText(publications.error)}</p>}
      {publications.data?.length === 0 && (
        <p className="text-muted-foreground text-sm" data-testid="benefit-provided-empty">{t('benefits.provided.empty')}</p>
      )}
      <ul className="flex flex-col gap-3">
        {publications.data?.map((p) => {
          const pooled = p.rewardMethod === 'DIGITAL_PRIZE' && p.digitalDelivery === 'POOL'
          return (
            <li key={p.publicationId} className="bg-card flex flex-col gap-3 rounded-xl border p-3.5" data-testid="benefit-provided-row">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-bold">{p.name}</span>
                <Badge variant="secondary">{statusLabel(p.status)}</Badge>
                {p.sponsorCompany && <span className="text-muted-foreground text-sm">
                  {t('benefits.provided.by', { company: p.sponsorCompany })}</span>}
                {pooled && <span className="text-muted-foreground text-sm tabular-nums">
                  {t('benefits.provided.pool', { available: p.available, issued: p.issued })}</span>}
                {pooled && (
                  <Button variant="outline" size="sm" className="ml-auto" aria-expanded={open === p.publicationId}
                    onClick={() => setOpen(open === p.publicationId ? null : p.publicationId)}
                    data-testid="benefit-provided-codes">{t('benefits.provided.manage')}</Button>
                )}
              </div>
              {pooled && open === p.publicationId && (
                <DigitalPoolSection publicationId={p.publicationId} status={p.status as PublicationStatus} mode="provided" />
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
