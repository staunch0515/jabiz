import { CertificateCards, CERTIFICATES_QUERY } from './CertificateCards'

export { CERTIFICATES_QUERY }

/**
 * The Sponsor's certificates (F-S5b). Q119g shows them on the challenges page (board S37, `CertificateCards`); this
 * export stays for the old address until the routes send it there.
 */
export function CertificatesPage() {
  return (
    <div className="flex flex-col gap-4" data-testid="sponsor-certificates">
      <CertificateCards />
    </div>
  )
}
