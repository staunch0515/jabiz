import { useQuery } from '@tanstack/react-query'
import { ChevronRight, FileText } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { EmptyState } from '../frame/EmptyState'
import { FrameLink } from '../frame/FrameLink'
import { TitleLead } from '../frame/PageLead'
import { APP } from '../messages'
import { BASE } from '../qb/router'
import { OSS_LICENSES_PATH, ossLicensePath, type OssPackage } from './ossPaths'

/*
 * The open-source licences (boards ㊳b OssLicenses and ㊳c OssLicense, v210; Q122b): the list the build wrote
 * (`oss-licenses.ts`, next to the page as `oss-licenses.json`), read once and kept for the visit. The file is small and
 * on the app's own server: nothing is drawn while it comes (㊳c: no grey placeholder).
 */

/** The licences this build carries. */
export async function readLicenses(): Promise<OssPackage[]> {
  const response = await fetch(`${BASE}oss-licenses.json`)
  if (!response.ok) throw new Error(`oss-licenses.json: ${response.status}`)
  return (await response.json()) as OssPackage[]
}

function useLicenses() {
  return useQuery({ queryKey: ['qb', 'oss-licenses'], queryFn: readLicenses, staleTime: Infinity })
}

const ROW = 'border-border text-foreground -mx-4 flex items-center gap-3 border-b px-4 py-2 no-underline '
  + 'hover:bg-muted/50 focus-visible:ring-ring/50 outline-none focus-visible:ring-[3px] focus-visible:ring-inset'
const SECTION = 'text-muted-foreground pb-1.5 text-[13px] font-bold'
/** The rows' ›: 16 px and lighter than the text (㊳b ㊳c). */
const CHEVRON = 'text-muted-foreground/70 size-4 shrink-0'

/** The grey line under the title, starting under the title's text rather than its icon (㊳b ㊳c). */
function IndentedNote({ children, testId }: { children: string; testId: string }) {
  return <span className="block pl-[calc(var(--x-lead-icon)+0.625rem)]" data-testid={testId}>{children}</span>
}

/** The list (㊳b): the data with its source, then the software, each a whole row to its licence. */
export function OssLicensesPage() {
  const { t } = useTranslation(APP)
  const licenses = useLicenses()
  return (
    <section className="flex flex-col" aria-labelledby="oss-title" data-testid="oss-licenses">
      <TitleLead icon={FileText} id="oss-title" title={t('oss.title')}
        note={<IndentedNote testId="oss-note">{t('oss.note')}</IndentedNote>} />
      <h2 className={`${SECTION} pt-3.5`} data-testid="oss-data-title">{t('oss.data')}</h2>
      <a href="https://db-ip.com" target="_blank" rel="noopener noreferrer" className={`${ROW} min-h-[60px]`}
        data-testid="oss-db-ip">
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-[15px] leading-5 font-bold">{t('oss.dbIp')}</span>
          <span className="text-muted-foreground text-[13px] leading-4">{t('oss.dbIpSub')}</span>
        </span>
        <span className="text-muted-foreground shrink-0 text-[13px]">CC BY 4.0</span>
        <ChevronRight aria-hidden className={CHEVRON} />
      </a>
      {licenses.isError && (
        <EmptyState description={t('oss.missingHint')} data-testid="oss-error"
          action={{ label: t('oss.back'), onClick: () => void licenses.refetch() }} />
      )}
      {licenses.data && (
        <>
          <h2 className={`${SECTION} pt-5`} id="oss-software" data-testid="oss-software-title">
            {t('oss.software', { count: licenses.data.length })}
          </h2>
          <div role="list" aria-labelledby="oss-software" className="-mx-4 flex flex-col px-4">
            {licenses.data.map((pkg) => (
              <div role="listitem" key={`${pkg.name}@${pkg.version}`}>
                <FrameLink to={ossLicensePath(pkg.name, pkg.version)} className={`${ROW} min-h-[56px]`}
                  data-testid="oss-package">
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="truncate text-[15px] leading-5 font-bold">{pkg.name}</span>
                    <span className="text-muted-foreground text-[13px] leading-4">{pkg.version}</span>
                  </span>
                  <span className="text-muted-foreground shrink-0 text-[13px]">{pkg.license}</span>
                  <ChevronRight aria-hidden className={CHEVRON} />
                </FrameLink>
              </div>
            ))}
          </div>
          <p className="text-muted-foreground pt-4 text-[12px] leading-5" data-testid="oss-footer">{t('oss.footer')}</p>
        </>
      )}
    </section>
  )
}

/** A home page as the board writes it: host and path, without the scheme. */
function shownAddress(url: string): string {
  return url.replace(/^https:\/\//, '').replace(/\/$/, '')
}

/** One package's licence (㊳c): its version and licence, its home page, the licence's own text in English, verbatim. */
export function OssLicensePage({ id }: { id: string }) {
  const { t } = useTranslation(APP)
  const licenses = useLicenses()
  if (!licenses.data && !licenses.isError) return null
  const pkg = licenses.data?.find((p) => `${p.name}@${p.version}` === id)
  if (!pkg) {
    return <EmptyState titleAs="h1" title={t('oss.missing')} description={t('oss.missingHint')}
      data-testid="oss-missing" action={{ label: t('oss.back'), to: OSS_LICENSES_PATH }} />
  }
  return (
    <section className="flex flex-col" aria-labelledby="oss-license-title" data-testid="oss-license">
      <TitleLead icon={FileText} id="oss-license-title" title={pkg.name}
        note={<IndentedNote testId="oss-license-note">
          {t('oss.licenseNote', { version: pkg.version, license: pkg.license })}</IndentedNote>} />
      {pkg.homepage && (
        <a href={pkg.homepage} target="_blank" rel="noopener noreferrer"
          className={`${ROW} mt-3 min-h-[52px] border-t`} data-testid="oss-homepage">
          <span className="flex-1 text-[15px]">{t('oss.homepage')}</span>
          <span className="text-muted-foreground min-w-0 truncate text-[14px]">{shownAddress(pkg.homepage)}</span>
          <ChevronRight aria-hidden className={CHEVRON} />
        </a>
      )}
      <h2 className={`${SECTION} pt-5`}>{t('oss.fullText')}</h2>
      {pkg.text
        ? <pre lang="en" className="bg-muted overflow-x-auto rounded-[12px] p-3.5 font-mono text-[12px] leading-[1.6] break-words whitespace-pre-wrap"
            data-testid="oss-text">{pkg.text}</pre>
        : <p className="text-muted-foreground text-[14px]" data-testid="oss-text">{t('oss.noText')}</p>}
      <div className="h-7" />
    </section>
  )
}
