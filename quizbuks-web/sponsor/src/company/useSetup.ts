import { useQuery } from '@tanstack/react-query'
import { readMySponsorPage } from '../page/api'
import { SPONSOR_PAGE_QUERY } from '../page/SponsorPageEditor'
import { readMyProducts } from '../products/api'
import { PRODUCTS_QUERY } from '../products/ProductsPage'
import { useMySponsor } from '../profile/api'
import { readMailServer, readStaff } from '../publishing/api'
import { MAIL_SERVER_QUERY } from '../publishing/paths'
import { STAFF_QUERY } from '../publishing/StaffPage'
import { readVerification, VERIFICATION_QUERY } from '../verification/api'
import { setupItems, type SetupItem } from './setup'

export interface Setup {
  /** The board's six lines (S30–32 设置进度). */
  items: SetupItem[]
  /** How many of them are not done: 今天's 「发起方资料还差 N 项」 and the card's 「还差 N 项」 alike. */
  left: number
  /** Every part is read (a part not read yet is not taken for one that is missing). */
  ready: boolean
  /** A read failed: the card offers to read again. */
  failed: boolean
  retry: () => void
  /** The reads behind the lines, for the card's values. */
  reviewStatus: string | null
  listedProducts: number
  staff: number
}

/**
 * S-5 (walk 12-07: 今天 said 「发起方资料还差 1 项」 while 发起方资料 said 「1 / 6 · 还差 5 项」): the one count of what is
 * left of the Sponsor's setup, read once for both pages.
 */
export function useSetup(): Setup {
  const sponsor = useMySponsor()
  const page = useQuery({ queryKey: SPONSOR_PAGE_QUERY, queryFn: readMySponsorPage })
  const products = useQuery({ queryKey: PRODUCTS_QUERY, queryFn: readMyProducts })
  const staff = useQuery({ queryKey: STAFF_QUERY, queryFn: readStaff })
  const verification = useQuery({ queryKey: VERIFICATION_QUERY, queryFn: readVerification })
  const mailServer = useQuery({ queryKey: MAIL_SERVER_QUERY, queryFn: readMailServer })
  const parts = [sponsor, page, products, staff, verification, mailServer]
  const ready = parts.every((part) => part.isSuccess)
  const listedProducts = (products.data ?? []).filter((p) => p.status === 'LISTED').length
  const staffCount = (staff.data ?? []).length
  const items = setupItems({
    review: sponsor.data?.reviewStatus ?? null,
    pagePublished: page.data?.status === 'PUBLISHED',
    listedProducts,
    staff: staffCount,
    verified: verification.data?.verified ?? false,
    mailServerVerified: !!mailServer.data?.verifiedAt,
  })
  return { items, left: items.filter((item) => !item.done).length, ready,
    failed: parts.some((part) => part.isError), retry: () => parts.forEach((part) => void part.refetch()),
    reviewStatus: sponsor.data?.reviewStatus ?? null, listedProducts, staff: staffCount }
}
