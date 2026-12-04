/** The open-source licences' pages (boards ㊳b, ㊳c; Q122b). */
export const OSS_LICENSES_PATH = '/about/licenses'

/** A package's page: its name and version, as the list may hold two versions of one name. */
export function ossLicensePath(name: string, version: string): string {
  return `${OSS_LICENSES_PATH}/${encodeURIComponent(`${name}@${version}`)}`
}

/** The package (`name@version`) of a licence page's path, or null. */
export function ossLicenseOf(path: string): string | null {
  const match = /^\/about\/licenses\/([^/]+)$/.exec(path)
  if (!match) return null
  try {
    return decodeURIComponent(match[1])
  } catch {
    return null
  }
}

/** One package of the list the build writes (`oss-licenses.ts` writes the same shape). */
export interface OssPackage {
  name: string
  version: string
  license: string
  homepage: string | null
  text: string
}
