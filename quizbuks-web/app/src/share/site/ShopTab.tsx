import { ExternalLink } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { EmptyState } from '../../frame/EmptyState'
import { Bone, Loading } from '../../frame/Placeholder'
import { APP } from '../../messages'
import { FileImage } from '../../qb/FileImage'
import { formatPrice, httpsLink, type PublicProduct } from '../../qb/products'
import { QBVIEW } from '../../qb/view/messages'
import { countProductClick } from '../counting'
import './messages'

/**
 * Board ㉑e 商品: the Sponsor's listed products in two columns (a square picture, the name on at most two lines, the
 * price), each opening the Sponsor's own shop (④: outside the app; a link that is not https is never made one). The
 * products are few (at most `qb.products.max`), so all come at once.
 */
export function ShopTab({ company, products }: { company: string
  /** The page's products: undefined while read, null when they could not be. */
  products: PublicProduct[] | null | undefined }) {
  const { t, i18n } = useTranslation(APP)
  const { t: tView } = useTranslation(QBVIEW)
  if (products === undefined) {
    return (
      <Loading className="grid grid-cols-2 gap-x-3 gap-y-4 px-3.5 pt-5" data-testid="site-shop-loading">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="flex flex-col gap-1.5">
            <Bone.Media className="aspect-square rounded-[10px]" /><Bone.Bar width={80} /><Bone.Bar width={30} title />
          </div>
        ))}
      </Loading>
    )
  }
  if (!products || products.length === 0) return <EmptyState title={t('site.shop.none')} data-testid="site-shop-empty" />
  return (
    <section aria-label={t('site.tab.shop')} className="flex flex-col" data-testid="site-shop">
      <p className="text-muted-foreground flex items-center gap-1.5 px-3.5 pt-3.5 pb-1.5 text-[13px]"
        data-testid="site-shop-count">
        <ExternalLink aria-hidden className="size-3.5 shrink-0" />
        {t('site.shop.count', { count: products.length, company })}
      </p>
      <ul className="grid grid-cols-2 gap-x-3 gap-y-4 px-3.5 pt-1.5 pb-4">
        {products.map((product) => {
          const shop = httpsLink(product.shopUrl)
          const body = (
            <>
              {product.image
                ? <FileImage fileId={product.image} variant="w640" alt="" publicFile className="aspect-square w-full rounded-[10px] object-cover" />
                : <span aria-hidden className="bg-muted aspect-square w-full rounded-[10px]" />}
              <span className="line-clamp-2 text-sm leading-[1.4]" lang={product.textLanguage ?? undefined}>{product.name}</span>
              <span className="text-[15px] font-extrabold tabular-nums">
                {formatPrice(product.price, product.currency, i18n.language)}
              </span>
            </>
          )
          return (
            <li key={product.productId} data-testid="site-product">
              {shop ? (
                <a href={shop} target="_blank" rel="noopener noreferrer nofollow sponsored"
                  aria-label={tView('products.shopOf', { name: product.name })} data-testid="site-product-shop"
                  className="text-foreground flex flex-col gap-1.5 no-underline"
                  onClick={() => countProductClick(product)}
                  onAuxClick={(event) => { if (event.button === 1) countProductClick(product) }}>
                  {body}
                </a>
              ) : <div className="flex flex-col gap-1.5">{body}</div>}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
