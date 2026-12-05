import { parseStoredTranslations, type TextsByLanguage } from '../content/TextTranslationsFields'
import { api, runProcess, runQuery, unwrap } from '@jabiz/client'
import { PRODUCT } from './ids'

/* The sponsor's products as the console edits them (Q60b): types after `SponsorProductProcesses`'s records, and its calls. */

export type ProductStatus = 'LISTED' | 'UNLISTED' | 'TAKEN_DOWN'

/** The currencies a price may be in (the server's `qb.currency` dictionary). */
export const PRODUCT_CURRENCIES = ['JPY', 'USD', 'EUR', 'GBP', 'CNY', 'INR'] as const
export const MAX_QUIZ_PRODUCTS = 3
export const PRODUCT_NAME_LENGTH = 100
export const PRODUCT_DESCRIPTION_LENGTH = 500
export const SHOP_URL_LENGTH = 300
/** Q100e: the sponsor's own code of a product (`QbSponsorProducts.CODE_LENGTH`). */
export const PRODUCT_CODE_LENGTH = 40

/** One of the sponsor's own products. */
export interface MyProduct {
  productId: string
  name: string
  description: string | null
  image: string | null
  price: string
  currency: string
  shopUrl: string
  /** Q100e: the sponsor's own code, if any. */
  code: string | null
  status: ProductStatus
  /** Q119i: shown on the public page (the quizzes it shows with are their links). */
  onPage: boolean
  seq: number
  takedownReason: string | null
  revision: number
  /** Q73c: its name and description in other languages, and the hashes of the texts they translate. */
  translations: TextsByLanguage
  translationHashes: TextsByLanguage
}

/** `SponsorProductProcesses.SaveInput`. */
export interface ProductInput {
  productId: string | null
  name: string
  description: string | null
  image: string | null
  price: string
  currency: string
  shopUrl: string
  /** Q100e: the sponsor's own code; none to have none. */
  code: string | null
  listed: boolean
  seq: number | null
  baseRevision: number | null
  /** Q73c: the name and description in other languages, and those confirmed as still right after a change. */
  translations?: TextsByLanguage
  confirmed?: string[]
}

/** A link of the sponsor's quiz to one of their products. */
export interface QuizLink {
  questionNo: number
  productId: string
  seq: number
}

type Row = Record<string, unknown>
const text = (value: unknown) => (value == null || value === '' ? null : String(value))

const PAGE_SIZE = 200

/**
 * All the caller's rows of a dataset, a page at a time (F-C11: the products' limit is a parameter and may be above one
 * page; a list cut short would also make an exported profile package delete the rest when imported again).
 */
async function ownRows(dataset: string, filters: { field: string; op: string; value: unknown }[] = []): Promise<Row[]> {
  const rows: Row[] = []
  for (;;) {
    const page = await unwrap(api.POST('/api/datasets/{resourceId}/query', {
      params: { path: { resourceId: dataset } },
      body: { limit: PAGE_SIZE, offset: rows.length, filters },
    }))
    const items = page.items ?? []
    rows.push(...items.map((item) => (item.attributes ?? {}) as Row))
    const total = typeof page.total === 'number' ? page.total : null
    if (items.length === 0 || (total != null ? rows.length >= total : items.length < PAGE_SIZE)) return rows
  }
}

/**
 * The most products the caller may have (`qb.products.max`, F-C11), read from the server as the save reads it; null
 * when the parameter is not set, and then the page sets no limit of its own (the save decides).
 */
export async function readProductLimit(): Promise<number | null> {
  const row = (await runQuery<Row>(PRODUCT.limitTemplate, { limit: 1 })).items[0]
  const max = row?.max
  return max == null || max === '' || !Number.isFinite(Number(max)) ? null : Number(max)
}

/** The caller's products, in their order. */
export async function readMyProducts(): Promise<MyProduct[]> {
  const rows = await ownRows(PRODUCT.myDataset)
  return rows.map((row) => ({
    productId: String(row.productId ?? ''),
    name: String(row.name ?? ''),
    description: text(row.description),
    translations: parseStoredTranslations(row.translations).texts,
    translationHashes: parseStoredTranslations(row.translations).hashes,
    image: text(row.image),
    price: String(row.price ?? '0'),
    currency: String(row.currency ?? 'JPY'),
    shopUrl: String(row.shopUrl ?? ''),
    code: text(row.code),
    status: row.status as ProductStatus,
    onPage: row.onPage !== false && row.onPage !== 'false',
    seq: Number(row.seq) || 0,
    takedownReason: text(row.takedownReason),
    revision: Number(row.revision) || 0,
  })).sort((a, b) => a.seq - b.seq || a.name.localeCompare(b.name))
}

/** The links of one of the caller's quizzes. */
export async function readMyQuizLinks(quizId: string): Promise<QuizLink[]> {
  const rows = await ownRows(PRODUCT.myLinks, [{ field: 'quizId', op: 'eq', value: quizId }])
  return rows.map((row) => ({ questionNo: Number(row.questionNo) || 0, productId: String(row.productId ?? ''),
    seq: Number(row.seq) || 0 }))
}

export const saveProduct = (input: ProductInput) => runProcess<{ productId: string; status: ProductStatus;
  revision: number }>(PRODUCT.save, { ...input })

export const deleteProduct = (productId: string) => runProcess(PRODUCT.delete, { productId })

export const setQuizProducts = (quizId: string, quizProducts: string[],
  questionProducts: { questionNo: number; productId: string }[]) =>
  runProcess<{ quizId: string; links: number }>(PRODUCT.quizProducts, { quizId, quizProducts, questionProducts })

/** The links of all the caller's quizzes (Q119i: where each product shows). */
export async function readAllMyQuizLinks(): Promise<(QuizLink & { quizId: string })[]> {
  const rows = await ownRows(PRODUCT.myLinks)
  return rows.map((row) => ({ quizId: String(row.quizId ?? ''), questionNo: Number(row.questionNo) || 0,
    productId: String(row.productId ?? ''), seq: Number(row.seq) || 0 }))
}

/** `SponsorProductProcesses.PlacementOutput`: the product saved, and how many quizzes' lists changed. */
export interface PlacementOutput {
  productId: string
  status: ProductStatus
  revision: number
  quizzes: number
}

/**
 * Q119i (board S29b): the product and where it shows, saved at once (`QB_PRODUCT_PLACEMENT_SET`): on the public page
 * when `onPage`, with exactly the ticked quizzes; ticked nowhere, it is not listed.
 */
export const placeProduct = (product: ProductInput, onPage: boolean, quizIds: string[]) =>
  runProcess<PlacementOutput>(PRODUCT.placement, { product: { ...product }, onPage, quizIds })
