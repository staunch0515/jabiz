# Q49c-2 iOS App 接平台：系统浏览器登录、Apple 登录、推送、关联文件、隐私清单（计划，2026-12-30）

前一步：`Q49c-ios.md`（Q49c-1 外壳，已合入）。平台 17j（Apple 登录，D67）、17k-b（APNs，D69）、17l（原生外壳，D68）都已合入 `1.3/quizbuks`；
服务器端的 Apple 登录（profile `apple`，PR #1268）与 APNs（profile `apns`，`application-apns.yml`）已就绪。本包只做**外壳与 App 网页的接线**，
使 App 满足 `docs/quizbuks/store/appstore-review.md` §1 余下的前提（4.8 Apple 登录与系统浏览器登录、4.2 原生功能）。
分支 `1.3/quizbuks-49c2-ios`（自 `origin/1.3/quizbuks`），PR 的 base 为 `1.3/quizbuks`。只改 `.jabiz-app-paths` 中的路径，不改平台。

## 0. 决定（协调会话 2026-12-30 批准：A–D 均按建议）

A 保留 Caddy、只加 `webcredentials`；B 最低 iOS 17.4（`Q49c-ios.md` D-Q49c-7）；C Android 不做；D 不新增画板。风险中的"原生 Apple 登录表单"与"推送只有一种"写进 `appstore-review.md` §1 作提交前的核对项，不扩大范围。

当时的问题与建议：

| # | 问题 | 建议 |
|---|---|---|
| A | **关联文件（AASA）是否改由平台的 `jabiz.web.native-apps` 提供？** Android 的 `assetlinks.json` 在 2026-11-02 由需求方决定**不改**用平台的，理由是维护模式（Caddy 返回 503）中也要能取到（`quizbuks-mobile/CLAUDE.md`、`DEPLOY.md`）。AASA 同理：平台的过滤器在维护时取不到，Apple 的 CDN 恰在那时刷新会得到错误。 | **保留 Caddy 提供（与 Android 一致），不撤下脚本**；只在脚本中加 `webcredentials`（见 §2.4，系统浏览器登录与通行密钥都要它）。若坚持改用平台：在 `application.yml` 加 `jabiz.web.native-apps`（`path: /taker/`，`ios: ${QUIZBUKS_IOS_APP_ID}`），部署顺序为"先上带配置的版本，确认 `/.well-known/apple-app-site-association` 由应用回答后，再删 Caddy 的 `@aasa` 与 workflow 的生成步骤"，两步分两次部署，过渡不断；平台在配置了通行密钥时自己列出 `webcredentials`。 |
| B | **最低 iOS 版本**：`ASWebAuthenticationSession` 以 https 回调（`.https(host:path:)`）要 iOS 17.4；更早的系统只能以自定义 scheme 回调，而 D68 明确放弃 scheme（会被别的 App 截走授权码）。D68 说的"更早的系统由 Universal Link 打开 App"在实际中不可靠（服务器的 303 跳转不触发 Universal Link）。 | **把 D-Q49c-4 的"iOS 16 及以上"改为"iOS 17.4 及以上"**（新增决定 D-Q49c-7）。2027 年初 iOS 16 与 17.0–17.3 的用户很少；否则这些用户在 App 中只能用邮箱登录，第三方登录按钮要在这些系统上隐藏（多一条分支、审核时也可能被问）。 |
| C | Android（TWA）是否有同样的问题？ | **没有，不做**：TWA 就是 Chrome（不是 WebView），Google 允许在其中登录；Facebook、LINE、Apple 同样在 Chrome 中完成并回到同一个标签页的 `login/oidc`。Q49b 的计划与代码不用改。 |
| D | 学者页上的可见变化 | **不新增画板**：Apple 按钮已由 PR #1268 在登录页出现（顺序 Google、Apple、Facebook、LINE，平台 `OidcButtons`）；推送用已确认的画板 ㉚（"账户 → 通知"的推送列），在 iOS App 中由"不可用"变为可开关，开启时出现 iOS 系统的权限对话框；第三方登录时出现系统的"'QuizBuks'想要使用'quizbuks.com'登录"提示与 Safari 的登录页，都是系统界面。没有新的推送开关或提示页。 |

## 1. 现状核对

- `quizbuks-web/app/src/main.tsx`：`configureClient({ entry: 'app', environment })`，**没有** `nativeShell` / `openAuthorization` / `nativePush`；安装提示由 App 自己的 `install.tsx` 按 `shell.ts` 隐藏。
- 平台：`@jabiz/client` 的 `native.ts`（`OpenAuthorization`、`NativePush { kind: 'apns', register, token, unregister? }`）；`oidc.ts` 的 `open()` 在 `openAuthorization` 抛出时清掉本轮的 binder 等并重新抛出（按钮显示错误）；
  `PushPreferences` / `pushAvailability` 在有 `nativePush` 时看服务器的 `apns`；APNs 负载 `{aps: {alert, sound}, url, tag}`，`url` 是入口的路径（`/taker/…`）。
- iOS 外壳：Capacitor 8.5.3（SPM），`SceneDelegate.swift`（`QuizBuksScope`、`ScopePlugin`、Universal Link 打开）、`App.entitlements` 只有 `applinks:quizbuks.com`，`Info.plist` 只有英文的相机说明，没有隐私清单，部署目标 16.0。
- 服务器：`application-apple.yml`（四家提供方，回调 `QB_OIDC_REDIRECT_APP` = `https://<主机>/taker/login/oidc`）、`application-push.yml`、`application-apns.yml`；`deploy/quizbuks/README.md` 已写好 Apple 与 APNs 的变量。

## 2. 实现

### 2.1 iOS 外壳（`quizbuks-mobile/ios/xcode/App/App/`）

1. **`NativeAuthPlugin.swift`**（Capacitor 插件，`jsName` `StoreAppAuth`，方法 `open({url})`）：
   - 只接受 `https` 的地址；以 `ASWebAuthenticationSession(url:callback: .https(host: "quizbuks.com", path: "/taker/login/oidc"))` 打开，`prefersEphemeralWebBrowserSession = false`（用 Safari 中已有的 Google / Apple 登录）；
   - 完成时把回调地址（带 `state`、`code` 或 `error`）交给 `QuizBuksViewController.open(_:)`，在**同一个**网页视图中加载（binder 在那里，D68），并 resolve；
   - 用户取消（`canceledLogin`）时 resolve `{cancelled: true}`，不报错：页面停在登录页，按钮可再按；其他错误 reject（平台清掉本轮并显示错误）；
   - 同时只开一个会话；`presentationContextProvider` 为当前窗口。
   - Apple 的答复先 POST 到 `/api/auth/oidc/apple/form-post`，服务器 303 到同一个回调路径，因此 Apple 与其他三家用同一个回调匹配。
2. **`NativePushPlugin.swift`**（`jsName` `StoreAppPush`，方法 `register()`、`token()`、`unregister()`）：
   - `register`：`UNUserNotificationCenter.requestAuthorization([.alert, .sound, .badge])`，拒绝即 `null`；同意后 `registerForRemoteNotifications()`，等 `AppDelegate` 的 `didRegisterForRemoteNotificationsWithDeviceToken` 给出令牌，转为小写十六进制返回（失败回调即 reject）；
   - `token`：已授权且本次启动已拿到（或再注册一次可拿到）时返回令牌，否则 `null`；令牌只在内存中，不写 `UserDefaults`（不需要隐私清单的 required-reason 声明）；
   - `unregister`：`unregisterForRemoteNotifications()`。
   - **点按通知**：`AppDelegate` 作为 `UNUserNotificationCenterDelegate`，`didReceive` 取负载的 `url`；只接受以 `/taker/` 开头的路径，拼成 `https://quizbuks.com<url>` 交给 `QuizBuksViewController.open(_:)`（冷启动时同 Universal Link，等视图出现）；
     App 在前台时 `willPresent` 照常显示横幅与声音。
3. **`QuizBuksScope`** 加 `callbackPath = "/taker/login/oidc"` 与 `notificationTarget(_ path:) -> URL?`；`ScopePlugin` 不变。
4. **`App.entitlements`**：加 `webcredentials:quizbuks.com`（https 回调与通行密钥都要求），加 `aps-environment`（`development`；归档上传时 Xcode 的自动签名改为 `production`）。
5. **`AppDelegate.swift`**：转发设备令牌的两个回调与通知中心的代理到 `NativePushPlugin`；去掉模板留下的空方法。
6. **部署目标**改为 17.4（若 §0 B 同意；`project.pbxproj` 四处，`Package.swift` 由 `cap sync` 生成不改）。
7. **`PrivacyInfo.xcprivacy`**（加入工程与 Copy Bundle Resources）：`NSPrivacyTracking = false`、没有追踪域名、`NSPrivacyCollectedDataTypes` 与 `appstore-privacy.md` §2 的六项逐一对应（与用户关联、不追踪、用途同表）；
   `NSPrivacyAccessedAPITypes` 为空（外壳自己不用 required-reason API；Capacitor 的 SPM 包自带其清单）。
8. **三语的 `InfoPlist.strings`**（`en.lproj`、`ja.lproj`、`zh-Hans.lproj`）：`NSCameraUsageDescription`（扫一扫，画面不离开手机）；`CFBundleDisplayName` 三语都是 `QuizBuks`。英文用 Learner 的说法，中文日文用"学者"，不出现"顾客"。
   通知的权限对话框由系统显示，没有可写的说明（iOS 不提供通知的用途字符串）。

### 2.2 App 的网页（`quizbuks-web/app/src/`）

1. 新文件 **`native.ts`**：只在 `nativeShell() === 'ios'` 时给出 `openAuthorization` 与 `nativePush`，调用外壳插件时经 `window.Capacitor`（Capacitor 在 `server.url` 的页面中注入的桥，`Capacitor.nativePromise(插件, 方法, 参数)`）；
   **不在网页中加 `@capacitor/core` 依赖**（浏览器与 Android 用不到它，也不必让 `app:check` 多管一个包）。桥不在（旧版本的 App、浏览器中带了 `shell=ios`）时两者都为 `null`，行为同浏览器。
2. **`main.tsx`**：`rememberShell()` 移到 `configureClient` 之前，`configureClient({ entry: 'app', environment, nativeShell: nativeShell(), openAuthorization, nativePush })`。
   `install.tsx` 的隐藏逻辑保留（平台的 `nativeShell` 只管平台自己的安装积木，App 的安装提示是自己的）。
3. 通知的页面（`MailPart.tsx`）不改：平台的 `enablePush` / `pushEnabledHere` 在有 `nativePush` 时自动用外壳。

### 2.3 CI（`.github/workflows/quizbuks-ios.yml`）

- 路径触发加 `quizbuks-web/app/src/native.ts`、`main.tsx`；不签名的构建照旧；`consistency.test.mjs` 增加的检查一起跑。
- 构建中加 `plutil -lint`（`PrivacyInfo.xcprivacy`、三个 `InfoPlist.strings`、`App.entitlements`）。

### 2.4 关联文件（按 §0 A 的建议）

- `deploy/quizbuks/apple-app-site-association.sh`：在 `applinks` 之外加 `webcredentials: { apps: [<app ID>] }`；`tools/quizbuks/test/apple-app-site-association.test.sh` 同步。
- `DEPLOY.md` 的"iOS App 的 apple-app-site-association"一节写明 `webcredentials` 的用途与"改了之后 Apple 的 CDN 要一段时间"。
- 若 §0 A 选平台：改为 §0 A 中的两步部署，并删除上面的脚本、测试、workflow 中的两段与 `site.caddy.tpl` 的 `@aasa`。

## 3. 测试

| 测试 | 内容 |
|---|---|
| `quizbuks-mobile/ios/scripts/consistency.test.mjs`（加） | Swift 的回调主机与路径 = `QuizBuksScope` 的主机 + 前缀 + `login/oidc`，且与 `application-apple.yml` / README 中 `QB_OIDC_REDIRECT_APP` 的形式一致；entitlements 有 `applinks`、`webcredentials`、`aps-environment`；三语 `InfoPlist.strings` 都有 `NSCameraUsageDescription` 且键相同；`PrivacyInfo.xcprivacy` 在工程的资源中、`NSPrivacyTracking` 为 false、收集的类型与 `appstore-privacy.md` §2 的行数相同；部署目标处处相同（17.4）；JS 名 `StoreAppAuth` / `StoreAppPush` 与 `native.ts` 相同 |
| `quizbuks-web/app/src/native.test.ts`（新） | 浏览器、Android、没有桥的 iOS：两者为 `null`；有桥的 iOS：`openAuthorization` 以 `{url}` 调用 `StoreAppAuth.open`，取消时 resolve、错误时 reject；`register` / `token` 把插件的结果（令牌或 `null`）原样交出，`unregister` 调用插件 |
| `quizbuks-web/app/src/main` 的配置（`native.test.ts` 中） | `configureClient` 收到的 `nativeShell` 为 `ios` / `android` / `null` |
| `tools/quizbuks/test/apple-app-site-association.test.sh`（改） | `webcredentials.apps` 与 `applinks` 的 appIDs 相同 |
| CI `quizbuks-ios.yml` | `cap sync` 与不签名的 `xcodebuild`（Swift 编译通过）、`plutil -lint` |
| 本机 | `pnpm test`（`quizbuks-mobile/ios`）、App 的 Vitest 中相关文件、`pnpm lint && pnpm typecheck`（App）、上面的 shell 测试 |
| 真机（TestFlight，等需求方的会员与 production，写进 `launch-checklist.md`） | Google、Apple、Facebook、LINE 各登录一次（系统浏览器打开、回到 App 已登录）；取消后停在登录页；"账户 → 通知"开推送 → 系统对话框 → 中奖时收到通知、点按打开对应页；退出登录后不再收到；邮件链接打开 App；扫一扫的相机说明为手机的语言 |

没有 Swift 单元测试：外壳的逻辑很少（地址的判断），由一致性测试与真机核对；要加 XCTest 目标需要改工程文件且 CI 要跑模拟器，不值得。

## 4. 文档

- `Q49c-ios.md` §1 加 D-Q49c-7（若 §0 B 同意），§5 状态改为"Q49c-2 已实现，等真机"；§4 需求方步骤按下节更新。
- `appstore-review.md` §1：Apple 登录与系统浏览器登录、推送改为"已实现（Q49c-2），等真机核对"；删除账号、规则页、举报按实际状态改为已完成（核对 Q49a 的合入）；§3 的备注按实现补全（登录方式、推送内容为中奖通知、删除账号的位置以 App 中的实际菜单名为准）。
- `quizbuks-mobile/CLAUDE.md` 与 `ios/README.md`：插件、回调、推送、隐私清单与三语字符串的位置；"改了回调路径要两边一起改"。
- `deploy/quizbuks/DEPLOY.md`：AASA 一节（§2.4）。

## 5. 需求方要做的事（Apple 与服务器）

会员批准后，按顺序（`Q49c-ios.md` §4 合并进来）：

1. **Identifiers → App ID** `com.quizbuks.app`：勾选 Associated Domains、Push Notifications（Sign in with Apple 不必勾：App 中的 Apple 登录走网页，用的是服务器的 Services ID）。
2. **Apple 登录（服务器）**：照 `deploy/quizbuks/README.md` 的 Apple 一节建 Services ID、登记域名与 Return URL、建 Sign in with Apple 的密钥；production 的环境变量设好五个 Apple 变量，`SPRING_PROFILES_ACTIVE` 用 `apple` 代替 `social`；登记发信域名（隐藏邮箱的转发）。
3. **APNs（服务器）**：Keys 中建（或在上一把密钥上加勾）APNs 密钥，设 `JABIZ_APNS_TEAM_ID`、`JABIZ_APNS_KEY_ID`、`JABIZ_APNS_PRIVATE_KEY`；`SPRING_PROFILES_ACTIVE` 加 `push,apns`（`push` 另要 VAPID 的三个变量，见 README）。
4. **GitHub**：Environment `quizbuks-prod` 的变量 `QUIZBUKS_IOS_APP_ID` = `<Team ID>.com.quizbuks.app`，部署一次，确认 `https://quizbuks.com/.well-known/apple-app-site-association` 含 `applinks` 与 `webcredentials`；
   Environment `appstore` 的三个 secret 与变量 `APPLE_TEAM_ID`（`Q49c-ios.md` §4 第 4 步）。
5. App Store Connect 建 App（英文为主要语言），Actions → QuizBuks iOS → Run workflow，TestFlight 内部测试装到 iPhone，按 §3 的真机清单核对一遍，把结果告诉开发方。
6. 审核账号与备注照 `appstore-review.md` §3。

## 6. 风险

- **系统浏览器登录只能在真机与 production 上核对**：https 回调要求 Apple 的 CDN 已取到含 `webcredentials` 的 AASA；在那之前 App 中的第三方登录会失败（邮箱登录不受影响）。上线顺序：先部署 AASA，再发 TestFlight。
- **审核员可能要求原生的"通过 Apple 登录"表单**（`ASAuthorizationAppleIDButton`）：网页流程在系统浏览器中进行、标题与标志按 Apple 的规定（D67 第 6 条），一般可以通过；被拒时再加原生 Apple 登录，那需要平台接受 App 的身份令牌（平台的改动，另开计划）。
- **审核指南 4.2（最低功能）**：推送目前只有中奖通知一种。若被认为原生功能不足，可加"新问卷"一类的推送（应用的 `PushTemplate`，需要画板 ㉚ 增加一行，另行决定）。
- 推送的令牌随会话（D69）：换账号、退出后设备即被服务器删除，再登录需在"通知"中重新开启——与网页的 Web Push 相同，不另做。
- APNs 的环境：TestFlight 与 App Store 都是 production；只有 Xcode 直接装的版本要 sandbox（README 已写）。
- Capacitor 的 `window.Capacitor.nativePromise` 是桥的内部接口，升级 Capacitor 时要核对（`consistency.test.mjs` 固定版本号；升级时手动在真机上走一遍登录与推送）。
