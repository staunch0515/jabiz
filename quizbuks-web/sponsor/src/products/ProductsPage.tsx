import { uploadFile } from '@jabiz/client'
import {
  Alert,
  AlertDescription,
  Button,
  Checkbox,
  ConfirmDialog,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Input,
  Label,
  notify,
  PageState,
  Skeleton,
  Textarea,
} from '@jabiz/ui'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Ellipsis, GripVertical, ImageIcon, Plus } from 'lucide-react'
import { useId, useState, type DragEvent, type FormEvent, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { neutralName, searchQuizzes } from '../content/api'
import { TextTranslationsFields, type TextsByLanguage } from '../content/TextTranslationsFields'
import { EditorLanguageProvider, LanguageSwitch, useEditorLanguage } from '../editor/EditorLanguage'
import { SPONSOR } from '../messages'
import { readMySponsorPage } from '../page/api'
import { SPONSOR_PAGE } from '../page/ids'
import { SPONSOR_PAGE_QUERY } from '../page/SponsorPageEditor'
import { PRODUCTS_TAB_PATH } from '../profile/paths'
import type { ContentLanguage } from '../qb/api'
import { FileImage } from '../qb/FileImage'
import { formatPrice } from '../qb/products'
import { fieldProblem, generalProblem, problemText } from '../qb/problems'
import { AreaPageHeader } from '../shell/AreaPageHeader'
import {
  deleteProduct,
  MAX_QUIZ_PRODUCTS,
  placeProduct,
  PRODUCT_CODE_LENGTH,
  PRODUCT_DESCRIPTION_LENGTH,
  PRODUCT_NAME_LENGTH,
  readAllMyQuizLinks,
  readMyProducts,
  readProductLimit,
  saveProduct,
  SHOP_URL_LENGTH,
  type MyProduct,
  type ProductInput,
  type QuizLink,
} from './api'
import './placementMessages'
import { StableLabel } from '../StableLabel'
import { InfoTip, WithTip } from '../infotip/InfoTip'

/** F-C1c: the products' page (S1: under the Sponsor's name). */
export const PRODUCTS_PATH = PRODUCTS_TAB_PATH
export const PRODUCTS_QUERY = ['qb', 'my-products'] as const
/** F-C11: the products' limit (`qb.products.max`), read from the server. */
export const PRODUCT_LIMIT_QUERY = ['qb', 'product-limit'] as const
/** Q119i: the links of all the sponsor's quizzes, for where each product shows. */
export const ALL_LINKS_QUERY = ['qb', 'quiz-products', '*'] as const
const QUIZ_CHOICES_QUERY = ['qb', 'product-quiz-choices'] as const

const FIELDS = ['name', 'description', 'image', 'price', 'currency', 'shopUrl', 'code', 'baseRevision'] as const
const IMAGE_TYPES = 'image/jpeg,image/png'
const IMAGE_BYTES = 5 * 1024 * 1024
/** The quizzes offered as ticks: the sponsor's, newest change first (a sponsor has a few dozen). */
const QUIZ_CHOICES = 200

type Link = QuizLink & { quizId: string }

/** What a product's form starts from: the product, or a new one. */
function inputOf(product: MyProduct | null): ProductInput {
  return {
    productId: product?.productId ?? null,
    name: product?.name ?? '',
    description: product?.description ?? null,
    image: product?.image ?? null,
    price: product?.price ?? '',
    currency: product?.currency ?? 'JPY',
    shopUrl: product?.shopUrl ?? '',
    code: product?.code ?? null,
    listed: product ? product.status === 'LISTED' : true,
    seq: product?.seq ?? null,
    baseRevision: product?.revision ?? null,
  }
}

/** The quizzes a product shows with: those whose whole-quiz list has it. */
export function quizzesOf(productId: string, links: readonly Link[]): string[] {
  return [...new Set(links.filter((link) => link.questionNo === 0 && link.productId === productId)
    .map((link) => link.quizId))]
}

/** Where a row says the product shows: "主页 · 1 个知识问答", "主页", or nowhere when it is not listed. */
export function shownParts(product: Pick<MyProduct, 'status' | 'onPage'>, quizzes: number):
  { page: boolean; quizzes: number } | null {
  if (product.status !== 'LISTED' || (!product.onPage && quizzes === 0)) return null
  return { page: product.onPage, quizzes }
}

/** A currency's own sign ("¥", "$"), the code itself where it has none. */
export function currencySign(currency: string): string {
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency, currencyDisplay: 'narrowSymbol' })
      .formatToParts(0).find((part) => part.type === 'currency')?.value ?? currency
  } catch {
    return currency
  }
}

/**
 * A typed price with its thousands grouped ("2800" → "2,800"; board S29b), shown while the field is not being edited;
 * anything that is not a plain number is shown as typed, for the save to report.
 */
export function groupedPrice(price: string): string {
  const match = /^(\d+)(\.\d*)?$/.exec(price.trim())
  if (!match) return price
  return match[1].replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (match[2] ?? '')
}

/** A product's state as the board colours it: 上架 green, taken down red, unlisted grey. */
function stateClass(status: MyProduct['status']): string {
  return status === 'TAKEN_DOWN' ? 'text-destructive' : status === 'LISTED' ? 'text-success' : 'text-muted-foreground'
}

/** The new order after moving the product at `from` to `to`. */
export function moved<T>(list: readonly T[], from: number, to: number): T[] {
  const order = [...list]
  const [item] = order.splice(from, 1)
  order.splice(to, 0, item)
  return order
}

/**
 * The sponsor's products as board S29b draws them (Q119i): "N 件 · 至多 M 件", one product a row in the order of the
 * public page (dragged, or moved with the arrow keys on its handle), where it shows and whether it is listed, "···"
 * to unlist or delete; on the right the chosen product with the page's language switch on top, its fields and the
 * ticks of where it shows (the public page, each quiz), saved together (`QB_PRODUCT_PLACEMENT_SET`). Ticked nowhere,
 * it is not listed. A product taken down by the platform says why.
 */
export function ProductsPage({ adding = false }: { adding?: boolean } = {}) {
  const { t, i18n } = useTranslation(SPONSOR)
  const queryClient = useQueryClient()
  const products = useQuery({ queryKey: PRODUCTS_QUERY, queryFn: readMyProducts })
  const links = useQuery({ queryKey: ALL_LINKS_QUERY, queryFn: readAllMyQuizLinks })
  const limit = useQuery({ queryKey: PRODUCT_LIMIT_QUERY, queryFn: readProductLimit })
  const max = limit.data ?? null
  const list = products.data ?? []
  const full = max != null && list.length >= max
  const fullId = useId()
  const countText = products.data ? (max != null ? t('products.board.count', { count: list.length, max })
    : t('products.board.countAny', { count: list.length })) : null
  const [chosenId, setChosenId] = useState<string | 'new' | null>(adding ? 'new' : null)
  const [dragging, setDragging] = useState<number | null>(null)
  // An id rather than a ref: `choose` is handed to the header while rendering.
  const panelId = useId()
  const chosen = chosenId === 'new' ? 'new' as const
    : list.find((product) => product.productId === chosenId) ?? (chosenId === null ? list[0] ?? null : null)
  const refresh = () => Promise.all([PRODUCTS_QUERY, ['qb', 'quiz-products']]
    .map((queryKey) => queryClient.invalidateQueries({ queryKey }))).then(() => undefined)
  const choose = (id: string | 'new') => {
    setChosenId(id)
    if (window.matchMedia?.('(max-width: 1023px)').matches) {
      requestAnimationFrame(() => document.getElementById(panelId)?.scrollIntoView?.({ behavior: 'smooth', block: 'start' }))
    }
  }

  // Each product whose place changed is saved with its new place (numbered again from 0, with the revision read).
  const reorder = useMutation({
    mutationFn: async (order: MyProduct[]) => {
      for (const [place, product] of order.entries()) {
        if (product.seq !== place) await saveProduct({ ...inputOf(product), seq: place })
      }
    },
    onError: (error) => notify.error(problemText(error)),
    onSettled: refresh,
  })
  const move = (from: number, to: number) => {
    if (to < 0 || to >= list.length || from === to || reorder.isPending) return
    reorder.mutate(moved(list, from, to))
  }
  const remove = useMutation({
    mutationFn: (productId: string) => deleteProduct(productId),
    onSuccess: async () => {
      notify.success(t('products.deleted'))
      setChosenId(null)
      await refresh()
    },
    onError: (error) => notify.error(problemText(error)),
  })
  const unlist = useMutation({
    mutationFn: (product: MyProduct) => placeProduct({ ...inputOf(product) }, false, []),
    onSuccess: async () => {
      notify.success(t('products.board.unlisted'))
      await refresh()
    },
    onError: (error) => notify.error(problemText(error)),
  })

  return (
    <section className="flex flex-col gap-4" data-testid="products">
      <AreaPageHeader title={t('products.board.title')} description={t('products.board.intro')}
        // Board S29b: 添加商品 at the head's right, at every width (no floating button at 390).
        actions={(
          <div className="flex items-center gap-3">
            {/* The limit reached: said beside the disabled button, not in an ⓘ (it blocks the action). */}
            {full && <span id={fullId} className="text-muted-foreground text-sm" data-testid="products-full">
              {t('products.full', { max })}</span>}
            {/* Board S29b-full: aria-disabled, so the button stays focusable and its reason is read; full, a grey
                button (the theme's muted colours), not a faded green one. */}
            <Button className={full ? 'bg-muted text-muted-foreground pointer-events-none rounded-full shadow-none'
              : 'rounded-full'} variant={full ? 'secondary' : 'default'}
              data-testid="product-add" aria-disabled={full || undefined}
              aria-describedby={full ? fullId : undefined} onClick={() => { if (!full) choose('new') }}>
              <Plus aria-hidden />{t('products.board.add')}
            </Button>
          </div>
        )} />
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_400px]">
        <div className="bg-card flex min-w-0 flex-col overflow-hidden rounded-2xl border">
          <div className="flex flex-wrap items-center gap-2 border-b px-4 py-3">
            <span className="font-medium" data-testid="products-count">
              {/* As wide as a full list's count from the start, so the ⓘ after it stays (2026-12-20). */}
              <StableLabel start shown={countText} others={[t('products.board.count', { count: 12, max: 12 })]} />
            </span>
            {/* S0i: how the order works, behind an ⓘ after the list's count, named by it (「说明：3 件 · 至多 12 件」). */}
            <InfoTip label={countText ?? t('products.board.list')} testId="products-drag-note">{t('products.board.dragNote')}</InfoTip>
          </div>
          {products.isPending && <ProductsLoading label={t('products.board.list')} />}
          {products.isError && <PageState kind="error" description={t('products.board.failed')} />}
          {products.data && (list.length === 0
            ? <p className="text-muted-foreground px-4 py-8 text-center text-sm" data-testid="products-none">
              {t('products.board.empty')}</p>
            : (
              <ul aria-label={t('products.board.list')} className="divide-border flex flex-col divide-y">
                {list.map((product, index) => {
                  const shown = shownParts(product, quizzesOf(product.productId, links.data ?? []).length)
                  const selected = chosen !== 'new' && chosen?.productId === product.productId
                  return (
                    <li key={product.productId} data-testid="product" data-status={product.status}
                      data-id={product.productId}
                      className={`flex items-center gap-3 px-3 py-3 ${selected ? 'bg-accent' : ''}
                        ${dragging === index ? 'opacity-50' : ''}`}
                      onDragOver={(event: DragEvent) => event.preventDefault()}
                      onDrop={(event: DragEvent) => {
                        event.preventDefault()
                        if (dragging !== null) move(dragging, index)
                        setDragging(null)
                      }}>
                      <button type="button" draggable data-testid="product-drag"
                        aria-label={t('products.board.drag', { name: product.name })}
                        className="text-muted-foreground/70 hover:text-foreground -mx-1 cursor-grab rounded p-1"
                        onDragStart={(event: DragEvent) => {
                          event.dataTransfer.effectAllowed = 'move'
                          setDragging(index)
                        }}
                        onDragEnd={() => setDragging(null)}
                        onKeyDown={(event: KeyboardEvent) => {
                          if (event.key === 'ArrowUp') { event.preventDefault(); move(index, index - 1) }
                          if (event.key === 'ArrowDown') { event.preventDefault(); move(index, index + 1) }
                        }}>
                        {/* Board S29b: "⋮⋮" at 18 px, two columns of dots. */}
                        <GripVertical className="size-5" strokeWidth={2.5} aria-hidden />
                      </button>
                      <button type="button" aria-pressed={selected} onClick={() => choose(product.productId)}
                        className="flex min-w-0 flex-1 items-center gap-3 text-left" data-testid="product-open">
                        {product.image
                          ? <FileImage fileId={product.image} variant="w256" alt=""
                            className="bg-muted size-16 shrink-0 rounded-lg object-cover" />
                          : <span className="bg-muted text-muted-foreground flex size-16 shrink-0 items-center justify-center rounded-lg"
                            aria-hidden><ImageIcon className="size-5" /></span>}
                        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                          <span className="truncate font-medium" data-testid="product-name-cell">{product.name}</span>
                          <span className="text-muted-foreground truncate text-sm tabular-nums" data-testid="product-code-price">
                            {[product.code, formatPrice(product.price, product.currency, i18n.language, true)].filter(Boolean).join(' · ')}
                          </span>
                          {/* Board S29b at 390: where it shows and its state on one line. */}
                          <span className="text-muted-foreground truncate text-sm sm:hidden" data-testid="product-shown-narrow">
                            <ShownText shown={shown} />
                            <span className={stateClass(product.status)} data-testid="product-state-narrow">
                              {' · '}{t(`products.board.status.${product.status}`)}
                            </span>
                          </span>
                        </span>
                        <span className="text-muted-foreground hidden w-44 truncate text-sm sm:block" data-testid="product-shown">
                          <ShownText shown={shown} />
                        </span>
                        <span className={`hidden w-20 text-sm sm:block ${stateClass(product.status)}`} data-testid="product-state">
                          {t(`products.board.status.${product.status}`)}
                        </span>
                      </button>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" data-testid="product-more"
                            aria-label={t('products.board.more', { name: product.name })}>
                            <Ellipsis aria-hidden />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          {product.status === 'LISTED' && (
                            <DropdownMenuItem data-testid="product-unlist" disabled={unlist.isPending}
                              onSelect={() => unlist.mutate(product)}>
                              {t('products.board.unlist')}
                            </DropdownMenuItem>
                          )}
                          <ConfirmDialog destructive title={t('products.deleteTitle')} description={t('products.deleteText')}
                            confirmLabel={t('products.board.delete')} cancelLabel={t('products.cancel')}
                            onConfirm={() => remove.mutate(product.productId)}
                            trigger={<DropdownMenuItem data-testid="product-delete" variant="destructive"
                              onSelect={(event) => event.preventDefault()}>{t('products.board.delete')}</DropdownMenuItem>} />
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </li>
                  )
                })}
              </ul>
            ))}
        </div>
        <aside id={panelId} className="lg:sticky lg:top-4" aria-label={chosen === 'new' ? t('products.board.newTitle')
          : chosen?.name}>
          {chosen && links.isPending ? <PanelLoading /> : chosen ? (
            <ProductPanel key={chosen === 'new' ? 'new' : `${chosen.productId}:${chosen.revision}`}
              product={chosen === 'new' ? null : chosen} links={links.data ?? []}
              seq={Math.max(-1, ...list.map((p) => p.seq)) + 1} currency={list[0]?.currency ?? 'JPY'}
              onCancel={() => setChosenId(null)}
              onSaved={async (productId) => {
                notify.success(t('products.board.saved'))
                setChosenId(productId)
                await refresh()
              }} />
          ) : products.data && list.length > 0 ? null : products.data && (
            <p className="text-muted-foreground rounded-2xl border border-dashed p-6 text-sm">{t('products.board.pick')}</p>
          )}
        </aside>
      </div>
    </section>
  )
}

function ShownText({ shown }: { shown: { page: boolean; quizzes: number } | null }) {
  const { t } = useTranslation(SPONSOR)
  if (!shown) return t('products.board.nowhere')
  return [shown.page ? t('products.board.shownPage') : null,
    shown.quizzes > 0 ? t('products.board.shownQuizzes', { count: shown.quizzes }) : null].filter(Boolean).join(' · ')
}

function ProductsLoading({ label }: { label: string }) {
  return (
    <div aria-busy="true" aria-label={label} role="status" data-testid="products-loading"
      className="divide-border flex flex-col divide-y">
      {Array.from({ length: 3 }, (_, i) => (
        <div key={i} className="flex items-center gap-3 px-3 py-3">
          <Skeleton className="size-16 rounded-lg" />
          <div className="flex flex-1 flex-col gap-2">
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-3 w-1/3" />
          </div>
        </div>
      ))}
    </div>
  )
}

function PanelLoading() {
  return (
    <div className="bg-card flex flex-col gap-3 rounded-2xl border p-4" aria-busy="true" data-testid="product-panel-loading">
      <Skeleton className="h-6 w-1/2" />
      <Skeleton className="h-28 w-28" />
      <Skeleton className="h-9 w-full" />
      <Skeleton className="h-9 w-full" />
      <Skeleton className="h-20 w-full" />
    </div>
  )
}

/** The chosen product: the page's languages around its form (the switch at the top). */
function ProductPanel(props: PanelProps) {
  const page = useQuery({ queryKey: SPONSOR_PAGE_QUERY, queryFn: readMySponsorPage })
  // The form starts from the page's languages and the links: placeholders until they are read.
  if (page.isPending) return <PanelLoading />
  const base = (page.data?.language ?? 'ja') as ContentLanguage
  const others = ((page.data?.languages ?? []) as ContentLanguage[]).filter((l) => l !== base)
  return (
    <EditorLanguageProvider base={base} others={others} left={{}}>
      <ProductForm {...props} others={others} />
    </EditorLanguageProvider>
  )
}

interface PanelProps {
  /** A new product's currency: the Sponsor's, as its products have it (JPY before the first). */
  currency: string
  product: MyProduct | null
  links: readonly Link[]
  /** A new product's place: last. */
  seq: number
  onCancel: () => void
  onSaved: (productId: string) => Promise<void>
}

function ProductForm({ product, links, seq, currency, onCancel, onSaved, others }: PanelProps & { others: ContentLanguage[] }) {
  const { t } = useTranslation(SPONSOR)
  const id = useId()
  const language = useEditorLanguage()
  const inBase = !language || language.current === language.base
  const [form, setForm] = useState<ProductInput>(() => ({ ...inputOf(product), seq: product ? product.seq : seq,
    currency: product ? product.currency : currency }))
  const [onPage, setOnPage] = useState(product ? product.status === 'LISTED' && product.onPage : true)
  const [quizIds, setQuizIds] = useState<string[]>(() => product && product.status === 'LISTED'
    ? quizzesOf(product.productId, links) : [])
  const [translations, setTranslations] = useState<TextsByLanguage>(product?.translations ?? {})
  const [confirmed, setConfirmed] = useState<string[]>([])
  const [uploading, setUploading] = useState(0)
  const [editingPrice, setEditingPrice] = useState(false)
  const quizzes = useQuery({ queryKey: QUIZ_CHOICES_QUERY, queryFn: () => searchQuizzes({ offset: 0, limit: QUIZ_CHOICES }) })
  const set = <K extends keyof ProductInput>(key: K, value: ProductInput[K]) =>
    setForm((current) => ({ ...current, [key]: value }))
  const save = useMutation({
    mutationFn: () => placeProduct({ ...form, listed: true, name: form.name.trim(), price: form.price.trim(),
      shopUrl: form.shopUrl.trim(), description: form.description?.trim() ? form.description.trim() : null,
      code: form.code?.trim() ? form.code.trim() : null,
      translations: { ...product?.translations, ...Object.fromEntries(others.map((l) => [l, translations[l] ?? {}])) },
      confirmed }, onPage, quizIds),
    onSuccess: (out) => onSaved(out.productId),
  })
  const problem = (field: string) => fieldProblem(save.error, field) ?? fieldProblem(save.error, `product.${field}`)
  const errorOf = (field: string) => problem(field)
    && <p id={`${id}-${field}-error`} className="text-destructive text-sm">{problem(field)}</p>
  const describedBy = (field: string, hint?: string) =>
    [hint, problem(field) ? `${id}-${field}-error` : undefined].filter(Boolean).join(' ') || undefined
  const invalid = (field: string) => (problem(field) ? true : undefined)
  const general = generalProblem(save.error, [...FIELDS, ...FIELDS.map((f) => `product.${f}`),
    ...others.flatMap((l) => [`translations.${l}.name`, `translations.${l}.description`,
      `product.translations.${l}.name`, `product.translations.${l}.description`])])
  // A quiz with its whole list full of other products cannot take this one.
  const othersOn = (quizId: string) => links.filter((link) => link.quizId === quizId && link.questionNo === 0
    && link.productId !== product?.productId).length
  const submit = (event: FormEvent) => {
    event.preventDefault()
    save.mutate()
  }
  return (
    <form noValidate onSubmit={submit} className="bg-card flex flex-col gap-4 rounded-2xl border p-4"
      data-testid="product-panel">
      {/* Board S29b: the page's languages always on top ("名称和简介跟着上面的语言切换写译文"), one alone too. */}
      <LanguageSwitch className="self-start" single />
      <h2 className="text-lg font-extrabold" data-testid="product-panel-name">
        {product ? product.name : t('products.board.newTitle')}
      </h2>
      {product?.status === 'TAKEN_DOWN' && product.takedownReason && (
        <p className="text-destructive text-sm" data-testid="product-takedown">
          {t('products.takedownReason', { reason: product.takedownReason })}
        </p>
      )}
      {inBase ? (
        <>
          {/* Board S29b: the image left of 名称; 价格 and 商品编号 side by side. */}
          <div className="flex items-start gap-4" data-testid="product-image-row">
          <div className="flex shrink-0 flex-col items-start gap-2">
            {form.image
              ? <FileImage fileId={form.image} variant="w256" alt={t('products.imageAlt')}
                className="bg-muted size-[110px] rounded-[14px] object-cover" />
              : <span className="bg-muted text-muted-foreground flex size-[110px] items-center justify-center rounded-[14px]"
                aria-hidden><ImageIcon className="size-6" /></span>}
            <div className="flex flex-col gap-1">
              <Button type="button" variant="outline" size="sm" className="border-qb-outline rounded-full" disabled={uploading > 0} data-testid="product-image-change"
                onClick={() => document.getElementById(`${id}-image`)?.click()}>
                {form.image ? t('products.board.changeImage') : t('products.board.addImage')}
              </Button>
              {/* Reached only through the button above (S29b has no "图片" label); named for assistive tech all the same. */}
              <input id={`${id}-image`} type="file" accept={IMAGE_TYPES} className="sr-only" tabIndex={-1}
                aria-label={t('products.image')}
                data-testid="product-image" onChange={async (event) => {
                  const file = event.target.files?.[0]
                  event.target.value = ''
                  if (!file) return
                  if (file.size > IMAGE_BYTES) {
                    notify.error(t('products.imageHint'))
                    return
                  }
                  setUploading((count) => count + 1)
                  try {
                    const uploaded = await uploadFile(SPONSOR_PAGE.imagePolicy, file, neutralName('image', file.name))
                    set('image', uploaded.fileId ?? null)
                  } catch (error) {
                    notify.error(problemText(error))
                  } finally {
                    setUploading((count) => count - 1)
                  }
                }} />
              {errorOf('image')}
            </div>
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <Label htmlFor={`${id}-name`}>{t('products.board.name')}</Label>
            <Input id={`${id}-name`} value={form.name} required maxLength={PRODUCT_NAME_LENGTH}
              aria-invalid={invalid('name')} aria-describedby={describedBy('name')} data-testid="product-name"
              onChange={(event) => set('name', event.target.value)} />
            {errorOf('name')}
            {/* Board S29b: 价格 and 商品编号 side by side under 名称, to the right of the image. */}
            <div className="mt-1.5 grid grid-cols-2 gap-3" data-testid="product-price-code">
            <div className="flex min-w-0 flex-col gap-1.5">
              <Label htmlFor={`${id}-price`}>{t('products.board.price')}</Label>
              {/* Board S29b: the price alone, in the Sponsor's currency (a product keeps its own); its sign before it. */}
              <div className="relative">
                <span className="text-muted-foreground pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm"
                  data-testid="product-currency" aria-hidden>{currencySign(form.currency)}</span>
                <Input id={`${id}-price`} value={editingPrice ? form.price : groupedPrice(form.price)} inputMode="decimal"
                  onFocus={() => setEditingPrice(true)} onBlur={() => setEditingPrice(false)} className="pl-8" required
                  aria-invalid={invalid('price')} aria-describedby={describedBy('price')}
                  aria-label={`${t('products.board.price')} (${form.currency})`}
                  data-testid="product-price" onChange={(event) => set('price', event.target.value)} />
              </div>
              {errorOf('price')}
            </div>
            <div className="flex min-w-0 flex-col gap-1.5">
              <Label htmlFor={`${id}-code`}>{t('products.board.code')}</Label>
              <Input id={`${id}-code`} value={form.code ?? ''} maxLength={PRODUCT_CODE_LENGTH} autoComplete="off"
                aria-invalid={invalid('code')} aria-describedby={describedBy('code')}
                data-testid="product-code" onChange={(event) => set('code', event.target.value)} />
              {errorOf('code')}
            </div>
            </div>
          </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <WithTip label={t('products.board.description')} tip={t('products.board.descriptionHint')}
              testId="product-description-hint">
              <Label htmlFor={`${id}-description`}>{t('products.board.description')}</Label>
            </WithTip>
            <Textarea id={`${id}-description`} value={form.description ?? ''} rows={3}
              maxLength={PRODUCT_DESCRIPTION_LENGTH} aria-describedby={describedBy('description')}
              data-testid="product-description" onChange={(event) => set('description', event.target.value)} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`${id}-shop`}>{t('products.board.shopUrl')}</Label>
            <Input id={`${id}-shop`} type="url" inputMode="url" value={form.shopUrl} required maxLength={SHOP_URL_LENGTH}
              placeholder="https://" aria-invalid={invalid('shopUrl')} aria-describedby={describedBy('shopUrl')}
              data-testid="product-shop" onChange={(event) => set('shopUrl', event.target.value)} />
            {errorOf('shopUrl')}
          </div>
        </>
      ) : (
        <TextTranslationsFields id={`${id}-tr`} languages={[language.current]} value={translations}
          hashes={product?.translationHashes ?? {}} confirmed={confirmed} onChange={setTranslations}
          onConfirmed={setConfirmed} problemOf={problem} testId="product-translations"
          fields={[
            { field: 'name', label: t('products.board.name'), source: form.name, maxLength: PRODUCT_NAME_LENGTH },
            { field: 'description', label: t('products.board.description'), source: form.description ?? '',
              maxLength: PRODUCT_DESCRIPTION_LENGTH, multiline: true },
          ]} />
      )}
      <fieldset className="flex flex-col gap-2" data-testid="product-placement"
        disabled={product?.status === 'TAKEN_DOWN'}>
        <legend className="mb-1 text-sm font-medium">{t('products.board.shownIn')}
          <InfoTip label={t('products.board.shownIn')} testId="product-shown-in-hint">{t('products.board.footnote')}</InfoTip>
        </legend>
        <div className="flex items-center gap-2">
          <Checkbox id={`${id}-page`} checked={onPage} data-testid="product-on-page"
            onCheckedChange={(value) => setOnPage(value === true)} />
          <Label htmlFor={`${id}-page`} className="font-normal">{t('products.board.onPage')}</Label>
        </div>
        {quizzes.isPending && <Skeleton className="h-4 w-2/3" />}
        {quizzes.data && quizzes.data.items.length === 0 && (
          <p className="text-muted-foreground text-sm">{t('products.board.noQuizzes')}</p>
        )}
        {quizzes.data?.items.map((quiz) => {
          const ticked = quizIds.includes(quiz.quizId)
          const quizFull = !ticked && othersOn(quiz.quizId) >= MAX_QUIZ_PRODUCTS
          return (
            <div key={quiz.quizId} className="flex items-center gap-2" data-testid="product-quiz">
              <Checkbox id={`${id}-q-${quiz.quizId}`} checked={ticked} disabled={quizFull}
                data-testid="product-quiz-check" aria-describedby={quizFull ? `${id}-q-${quiz.quizId}-full` : undefined}
                onCheckedChange={(value) => setQuizIds((current) => value === true
                  ? [...current, quiz.quizId] : current.filter((quizId) => quizId !== quiz.quizId))} />
              <Label htmlFor={`${id}-q-${quiz.quizId}`} className="font-normal">
                {t('products.board.quiz', { name: quiz.title })}
              </Label>
              {quizFull && <span id={`${id}-q-${quiz.quizId}-full`} className="text-muted-foreground text-xs">
                {t('products.board.quizFull', { max: MAX_QUIZ_PRODUCTS })}</span>}
            </div>
          )
        })}
      </fieldset>
      {general && (
        <Alert variant="destructive" data-testid="product-error"><AlertDescription>{general}</AlertDescription></Alert>
      )}
      <div className="flex justify-end gap-2 border-t pt-3">
        <Button type="button" variant="outline" className="border-qb-outline rounded-full" onClick={onCancel}>
          {t('products.board.cancel')}</Button>
        <Button type="submit" className="rounded-full" disabled={save.isPending || uploading > 0} aria-busy={save.isPending || undefined}
          data-testid="product-save">{t('products.board.save')}</Button>
      </div>
    </form>
  )
}
