// The iOS shell agrees with the app it opens and with the Android shell (docs/quizbuks/plans/Q49c-ios.md): run with
// `node --test` by the QuizBuks iOS workflow, no dependencies.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const root = new URL('../../../', import.meta.url)
const read = (path) => readFileSync(new URL(path, root), 'utf8')
const config = JSON.parse(read('quizbuks-mobile/ios/capacitor.config.json'))
const twa = JSON.parse(read('quizbuks-mobile/android/twa-manifest.json'))
const swift = read('quizbuks-mobile/ios/xcode/App/App/SceneDelegate.swift')
const constant = (name) => swift.match(new RegExp(`static let ${name} = "([^"]*)"`))?.[1]
const project = read('quizbuks-mobile/ios/xcode/App/App.xcodeproj/project.pbxproj')

test('opens the app\'s own prefix on the Android app\'s host, marked as the iOS shell', () => {
  const start = new URL(config.server.url)
  assert.equal(start.protocol, 'https:')
  assert.equal(start.host, twa.host)
  assert.equal(start.pathname, twa.scope)
  assert.equal(start.searchParams.get('shell'), 'ios')
  assert.equal(constant('host'), twa.host)
  assert.equal(constant('path'), twa.scope)
  assert.equal(constant('shell'), 'ios')
  assert.deepEqual(config.server.allowNavigation, [])
})

test('the page knows the shell\'s user agent; one bundle ID everywhere', () => {
  assert.equal(read('quizbuks-web/app/src/shell.ts').match(/IOS_USER_AGENT = '([^']+)'/)?.[1], config.ios.appendUserAgent)
  assert.equal(config.appId, twa.packageId)
  const ids = [...project.matchAll(/PRODUCT_BUNDLE_IDENTIFIER = ([^;]+);/g)].map((m) => m[1])
  assert.ok(ids.length > 0 && ids.every((id) => id === config.appId), ids.join(', '))
})

test('Universal Links for the host, and only /taker/ in the site association', () => {
  const entitlements = read('quizbuks-mobile/ios/xcode/App/App/App.entitlements')
  assert.deepEqual([...entitlements.matchAll(/<string>applinks:([^<]+)<\/string>/g)].map((m) => m[1]), [twa.host])
  assert.match(read('deploy/quizbuks/apple-app-site-association.sh'), new RegExp(`"/": "${twa.scope}\\*"`))
})

test('iPhone only, iOS 17.4 and later (D-Q49c-7: the system browser\'s https callback), portrait', () => {
  const families = [...project.matchAll(/TARGETED_DEVICE_FAMILY = ([^;]+);/g)].map((m) => m[1])
  assert.ok(families.length > 0 && families.every((f) => f === '1'), families.join(', '))
  const targets = [...project.matchAll(/IPHONEOS_DEPLOYMENT_TARGET = ([^;]+);/g)].map((m) => m[1])
  assert.ok(targets.length > 0 && targets.every((t) => t === '17.4'), targets.join(', '))
  const plist = read('quizbuks-mobile/ios/xcode/App/App/Info.plist')
  assert.doesNotMatch(plist, /~ipad/)
  assert.doesNotMatch(plist, /Landscape/)
})

test('says why it uses the camera: the scanner in the app (Q52) asks for it, and iOS ends an app that does not say', () => {
  const plist = read('quizbuks-mobile/ios/xcode/App/App/Info.plist')
  assert.match(plist, /<key>NSCameraUsageDescription<\/key>\s*<string>[^<]*Scan[^<]*<\/string>/)
})

// Q49c-2 (docs/quizbuks/plans/Q49c-2-ios-platform.md): the platform's native hooks.
const app = (name) => read(`quizbuks-mobile/ios/xcode/App/App/${name}`)
const entitlements = app('App.entitlements')
const nativeTs = read('quizbuks-web/app/src/native.ts')
const jsName = (file) => app(file).match(/jsName = "([^"]+)"/)?.[1]

test('the system browser\'s sign-in comes back to the app entry\'s callback page', () => {
  const callback = constant('callbackPath')
  assert.equal(callback, `${twa.scope}login/oidc`)
  // The deployment's QB_OIDC_REDIRECT_APP, and the page the app answers it with.
  const row = read('deploy/quizbuks/README.md').split('\n').find((line) => line.startsWith('| `QB_OIDC_REDIRECT_APP`'))
  assert.ok(row?.includes(`\`https://<主机>${callback}\``), row)
  assert.match(read('quizbuks-web/app/src/App.tsx'), /path === '\/login\/oidc'/)
  assert.match(app('NativeAuth.swift'), /\.https\(host: QuizBuksScope\.host, path: QuizBuksScope\.callbackPath\)/)
})

test('the plugins the page calls are the ones the shell registers', () => {
  assert.equal(jsName('NativeAuth.swift'), nativeTs.match(/AUTH_PLUGIN = '([^']+)'/)?.[1])
  assert.equal(jsName('NativePush.swift'), nativeTs.match(/PUSH_PLUGIN = '([^']+)'/)?.[1])
  for (const method of ['register', 'token', 'unregister']) {
    assert.match(app('NativePush.swift'), new RegExp(`@objc func ${method}\\(_ call: CAPPluginCall\\)`))
    assert.match(nativeTs, new RegExp(`PUSH_PLUGIN, '${method}'`))
  }
  for (const file of ['NativeAuth.swift', 'NativePush.swift']) {
    assert.match(project, new RegExp(`/\\* ${file} in Sources \\*/,`), `${file} is compiled`)
  }
  const scene = app('SceneDelegate.swift')
  assert.match(scene, /registerPluginInstance\(auth\)/)
  assert.match(scene, /registerPluginInstance\(NativePushPlugin\(\)\)/)
})

test('web credentials beside the links, and push, in the entitlements and the site association', () => {
  const domains = [...entitlements.matchAll(/<string>(applinks|webcredentials):([^<]+)<\/string>/g)].map((m) => `${m[1]}:${m[2]}`)
  assert.deepEqual(domains.sort(), [`applinks:${twa.host}`, `webcredentials:${twa.host}`])
  assert.match(entitlements, /<key>aps-environment<\/key>\s*<string>development<\/string>/)
  assert.match(read('deploy/quizbuks/apple-app-site-association.sh'), /webcredentials: \{ apps: \[\$app\] \}/)
})

test('the system\'s words in English, Japanese and Chinese, with the same keys', () => {
  const regions = project.match(/knownRegions = \(([^)]*)\)/)[1]
  const keysOf = (language) => {
    const text = app(`${language}.lproj/InfoPlist.strings`)
    assert.match(project, new RegExp(`path = "?${language}\\.lproj/InfoPlist\\.strings"?;`), `${language} is in the project`)
    assert.ok(regions.includes(language), `${language} is a known region`)
    return [...text.matchAll(/^"([A-Za-z]+)" = "(.+)";$/gm)].map((m) => {
      assert.ok(m[2].trim() !== '', `${language} ${m[1]}`)
      return m[1]
    })
  }
  const english = keysOf('en')
  assert.deepEqual(english, ['CFBundleDisplayName', 'NSCameraUsageDescription'])
  assert.deepEqual(keysOf('ja'), english)
  assert.deepEqual(keysOf('zh-Hans'), english)
  for (const language of ['en', 'ja', 'zh-Hans']) assert.doesNotMatch(app(`${language}.lproj/InfoPlist.strings`), /顾客|customer|顧客/i)
  assert.match(project, /\/\* InfoPlist\.strings in Resources \*\/,/)
})

test('the privacy manifest is the App Privacy answers of appstore-privacy.md, and goes into the app', () => {
  const manifest = app('PrivacyInfo.xcprivacy')
  assert.match(project, /\/\* PrivacyInfo\.xcprivacy in Resources \*\/,/)
  assert.match(manifest, /<key>NSPrivacyTracking<\/key>\s*<false\/>/)
  const types = [...manifest.matchAll(/<string>NSPrivacyCollectedDataType([A-Za-z]+)<\/string>\s*<key>NSPrivacyCollectedDataTypeLinked/g)].map((m) => m[1])
  // Section 2's table: one row a type, in its order.
  const privacy = read('docs/quizbuks/store/appstore-privacy.md')
  const table = privacy.slice(privacy.indexOf('## 2.'), privacy.indexOf('**不申报的类型**'))
  const rows = [...table.matchAll(/^\| ([^|]+→[^|]+) \|/gm)].map((m) => m[1].trim())
    .filter((row) => !row.startsWith('Apple 的类别'))
  assert.deepEqual(types, ['Name', 'EmailAddress', 'UserID', 'ProductInteraction', 'OtherDataTypes', 'CustomerSupport'])
  assert.equal(rows.length, types.length, rows.join(' / '))
  assert.equal([...manifest.matchAll(/NSPrivacyCollectedDataTypeTracking<\/key>\s*<false\/>/g)].length, types.length)
})
