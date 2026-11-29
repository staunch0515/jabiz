import { ExternalLink, ShoppingBag } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { FileImage } from '../FileImage'
import { formatPrice, httpsLink, type PublicProduct } from '../products'
import { QBVIEW } from './messages'

/**
 * A product's row (the content of the link, or not a link): 2026-11-29 (the requester) in two parts, at the left the
 * picture (112 px), the name and the words; at the right a fifth of the row with the price at its right edge, and under
 * it the arrow of a link to the shop.
 */
function ProductRow({ product, testId, language, link }: { product: PublicProduct; testId: string; language: string;
  link: boolean }) {
  return (
    <>
      <span className="flex min-w-0 flex-1 gap-3" data-testid={`${testId}-main`}>
        {product.image && (
          // The products' policy (qb.sponsor-page-image) makes 256, 640 and 1280 px: 256 for the 112 px box.
          <FileImage fileId={product.image} variant="w256" alt=""
            className="border-qb-outline size-28 shrink-0 rounded-[16px] border object-cover" />
        )}
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="font-bold" lang={product.textLanguage ?? undefined}>{product.name}</span>
          {product.description && (
            <span className="text-muted-foreground text-sm whitespace-pre-line"
              lang={product.textLanguage ?? undefined}>{product.description}</span>
          )}
        </span>
      </span>
      <span className="flex w-1/5 shrink-0 flex-col items-end justify-between gap-2 text-right" data-testid={`${testId}-side`}>
        <span className="font-bold tabular-nums break-words" data-testid={`${testId}-price`}>
          {formatPrice(product.price, product.currency, language)}
        </span>
        {link && (
          <ExternalLink aria-hidden className="text-muted-foreground group-hover:text-foreground size-4 shrink-0"
            data-testid={`${testId}-shop-mark`} />
        )}
      </span>
    </>
  )
}

/**
 * A sponsor's products as takers see them (Q60b): on the sponsor's page, with a publication (its quiz's) and under a
 * question of its result. Each opens the sponsor's own shop in a new tab; a link that is not https is never made one.
 * `onOpen` hears of each opening (Q60c: the app counts the click; a preview does not pass it). Part of the shared
 * folder `src/qb`.
 */
export function ProductCards({ products, title, label, testId = 'products', headingLevel = 'h2', onOpen }: {
  products: PublicProduct[]
  /** Without a heading, the block's name for assistive technology (a tab that names them already). */
  label?: string
  /** The block's heading; none: the products alone (under a question, which names them). */
  title?: string
  testId?: string
  headingLevel?: 'h2' | 'h3'
  /** Called when a product's shop link is opened (clicked, or opened with the keyboard or the middle button). */
  onOpen?: (product: PublicProduct) => void
}) {
  const { t, i18n } = useTranslation(QBVIEW)
  if (products.length === 0) return null
  const Heading = headingLevel
  return (
    <section className="flex flex-col gap-2" data-testid={testId} aria-label={title ?? label ?? t('products.questionTitle')}>
      {title && (
        <Heading className="flex items-center gap-2 text-base font-semibold">
          <ShoppingBag aria-hidden className="size-4" />{title}
        </Heading>
      )}
      {/* Q113 X2 (2026-11-28): each product a row between dividers, its picture with 16 px corners, no box. */}
      {/* 2026-11-29 (the requester): no line over the first product (under a tab bar, two lines met); a divider between
          the products and under the last. */}
      <ul className="border-border flex flex-col divide-y divide-border border-b" data-testid={`${testId}-list`}>
        {products.map((product) => {
          const shop = httpsLink(product.shopUrl)
          return (
            <li key={product.productId} data-testid={`${testId}-item`}>
              {/* 2026-11-29 (the requester): the whole row is the link to the shop, marked by the arrow at its end
                  and its hover; no line "View in the shop" of its own. */}
              {shop ? (
                <a href={shop} target="_blank" rel="noopener noreferrer nofollow sponsored"
                  className="hover:bg-accent/60 focus-visible:ring-ring group flex gap-3 py-3 outline-none focus-visible:ring-2 focus-visible:ring-inset"
                  aria-label={t('products.shopOf', { name: product.name })} data-testid={`${testId}-shop`}
                  onClick={onOpen && (() => onOpen(product))}
                  onAuxClick={onOpen && ((event) => { if (event.button === 1) onOpen(product) })}>
                  <ProductRow product={product} testId={testId} language={i18n.language} link />
                </a>
              ) : (
                <div className="flex gap-3 py-3"><ProductRow product={product} testId={testId} language={i18n.language} link={false} /></div>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
