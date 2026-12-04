import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Plugin } from 'vite'

/*
 * The open-source licences page (boards ㊳b OssLicenses, ㊳c OssLicense, v210; Q122b): the packages this build of the
 * app carries, each with its version, licence and the licence's own text, written by the build as `oss-licenses.json`
 * next to the page. The list is what the bundle holds (the modules Rollup kept), not what package.json names: a
 * dependency tree-shaken away is not listed, a dependency of a dependency that is bundled is. No dependency of its own.
 */

/** One package in the list. */
export interface OssPackage {
  name: string
  version: string
  /** Its SPDX expression as the package declares it ("MIT", "(MIT OR Apache-2.0)"), or "UNKNOWN". */
  license: string
  /** Its home page or repository, as an https address; null when it gives none. */
  homepage: string | null
  /** The licence file's text, verbatim; empty when the package ships none. */
  text: string
}

export const OSS_LICENSES_FILE = 'oss-licenses.json'

const NODE_MODULES = '/node_modules/'
const LICENSE_FILE = /^(licen[cs]e|copying|notice)(\.(md|txt|markdown))?$/i

/** The directory of the package a module belongs to (the last node_modules on its path), or null for the app's own. */
export function packageDir(moduleId: string): string | null {
  const id = moduleId.replace(/\\/g, '/').split('?')[0]
  if (id.startsWith('\0')) return null
  const at = id.lastIndexOf(NODE_MODULES)
  if (at < 0) return null
  const rest = id.slice(at + NODE_MODULES.length).split('/')
  const length = rest[0]?.startsWith('@') ? 2 : 1
  if (rest.length <= length) return null
  return id.slice(0, at + NODE_MODULES.length) + rest.slice(0, length).join('/')
}

/** An https address from a package.json's homepage or repository. */
export function homepageOf(pkg: { homepage?: unknown; repository?: unknown }): string | null {
  const repository = typeof pkg.repository === 'string' ? pkg.repository
    : (pkg.repository as { url?: unknown } | undefined)?.url
  for (const candidate of [pkg.homepage, repository]) {
    if (typeof candidate !== 'string') continue
    const github = /^github:(.+)$/.exec(candidate) ?? /^([\w.-]+\/[\w.-]+)$/.exec(candidate)
    const url = github ? `https://github.com/${github[1]}`
      : candidate.replace(/^git\+/, '').replace(/^git:\/\//, 'https://').replace(/^ssh:\/\/git@/, 'https://')
        .replace(/\.git$/, '').replace(/#.*$/, '')
    if (/^https:\/\/[^\s"<>]+$/.test(url)) return url
  }
  return null
}

/** The licence of a package.json, in its own words. */
function licenseOf(pkg: { license?: unknown; licenses?: unknown }): string {
  if (typeof pkg.license === 'string' && pkg.license.trim()) return pkg.license.trim()
  const typed = (pkg.license as { type?: unknown } | undefined)?.type
  if (typeof typed === 'string') return typed
  if (Array.isArray(pkg.licenses)) {
    const types = pkg.licenses.map((l: { type?: unknown }) => l?.type).filter((t): t is string => typeof t === 'string')
    if (types.length) return types.length === 1 ? types[0] : `(${types.join(' OR ')})`
  }
  return 'UNKNOWN'
}

/** The package in a directory, or null when it has no package.json with a name and version. */
export function readPackage(dir: string): OssPackage | null {
  const file = join(dir, 'package.json')
  if (!existsSync(file)) return null
  const pkg = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>
  if (typeof pkg.name !== 'string' || typeof pkg.version !== 'string') return null
  const licenseFile = readdirSync(dir).filter((name) => LICENSE_FILE.test(name)).sort()
    .sort((a, b) => Number(/^notice/i.test(a)) - Number(/^notice/i.test(b)))[0]
  return {
    name: pkg.name,
    version: pkg.version,
    license: licenseOf(pkg),
    homepage: homepageOf(pkg),
    text: licenseFile ? readFileSync(join(dir, licenseFile), 'utf8').replace(/\r\n/g, '\n').trim() : '',
  }
}

/** The packages of these module ids, once each, by name. */
export function packagesOf(moduleIds: Iterable<string>): OssPackage[] {
  const dirs = new Set<string>()
  for (const id of moduleIds) {
    const dir = packageDir(id)
    if (dir) dirs.add(dir)
  }
  const byName = new Map<string, OssPackage>()
  for (const dir of dirs) {
    const pkg = readPackage(dir)
    if (pkg && !byName.has(`${pkg.name}@${pkg.version}`)) byName.set(`${pkg.name}@${pkg.version}`, pkg)
  }
  return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name, 'en') || a.version.localeCompare(b.version))
}

/** The plugin: at build, the bundle's packages; in the dev server, an empty list (nothing is bundled there). */
export function ossLicenses(): Plugin {
  return {
    name: 'qb-oss-licenses',
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        if (!request.url?.split('?')[0].endsWith(`/${OSS_LICENSES_FILE}`)) return next()
        response.setHeader('Content-Type', 'application/json')
        response.end('[]')
      })
    },
    generateBundle(_options, bundle) {
      const ids: string[] = []
      for (const output of Object.values(bundle)) {
        if (output.type === 'chunk') ids.push(...Object.keys(output.modules))
      }
      this.emitFile({ type: 'asset', fileName: OSS_LICENSES_FILE, source: JSON.stringify(packagesOf(ids)) })
    },
  }
}
