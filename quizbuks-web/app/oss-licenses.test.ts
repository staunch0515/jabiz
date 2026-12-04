import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { homepageOf, packageDir, packagesOf } from './oss-licenses.ts'

/** ㊳b (Q122b): the licences page lists the packages the bundle holds, with their own licence texts. */
describe('the open-source licences', () => {
  it('find the package of a bundled module, scoped or not, pnpm\'s layout included', () => {
    expect(packageDir('/w/node_modules/.pnpm/react@19.3.0/node_modules/react/cjs/react.production.js'))
      .toBe('/w/node_modules/.pnpm/react@19.3.0/node_modules/react')
    expect(packageDir('/w/node_modules/@radix-ui/react-dialog/dist/index.mjs')).toBe('/w/node_modules/@radix-ui/react-dialog')
    expect(packageDir('/w/quizbuks-web/app/src/App.tsx')).toBeNull()
    expect(packageDir('\0vite/preload-helper.js')).toBeNull()
    expect(packageDir('/w/node_modules/react?commonjs-exports')).toBeNull()
  })

  it('give a home page only as an https address', () => {
    expect(homepageOf({ homepage: 'https://react.dev/' })).toBe('https://react.dev/')
    expect(homepageOf({ repository: { url: 'git+https://github.com/facebook/react.git' } }))
      .toBe('https://github.com/facebook/react')
    expect(homepageOf({ repository: 'github:cozmo/jsQR' })).toBe('https://github.com/cozmo/jsQR')
    expect(homepageOf({ repository: 'lukeed/clsx' })).toBe('https://github.com/lukeed/clsx')
    expect(homepageOf({ homepage: 'javascript:alert(1)' })).toBeNull()
    expect(homepageOf({})).toBeNull()
  })

  it('read each package once, its licence and the licence file verbatim, by name', () => {
    const root = mkdtempSync(join(tmpdir(), 'oss-'))
    const make = (name: string, pkg: object, files: Record<string, string> = {}) => {
      const dir = join(root, 'node_modules', name)
      mkdirSync(dir, { recursive: true })
      writeFileSync(join(dir, 'package.json'), JSON.stringify({ name, ...pkg }))
      for (const [file, text] of Object.entries(files)) writeFileSync(join(dir, file), text)
      return dir
    }
    const b = make('b-lib', { version: '2.0.0', license: 'MIT' }, { 'LICENSE.md': 'MIT License\r\n\r\nCopyright (c) B\n' })
    const a = make('@scope/a', { version: '1.0.0', license: { type: 'ISC' } }, { LICENCE: 'ISC text', NOTICE: 'n' })
    make('none', { version: '0.1.0' })
    const packages = packagesOf([`${b}/index.js`, `${b}/other.js`, `${a}/dist/a.mjs`, `${root}/node_modules/none/x.js`,
      '/w/src/main.tsx'])
    expect(packages).toEqual([
      { name: '@scope/a', version: '1.0.0', license: 'ISC', homepage: null, text: 'ISC text' },
      { name: 'b-lib', version: '2.0.0', license: 'MIT', homepage: null, text: 'MIT License\n\nCopyright (c) B' },
      { name: 'none', version: '0.1.0', license: 'UNKNOWN', homepage: null, text: '' },
    ])
  })
})
