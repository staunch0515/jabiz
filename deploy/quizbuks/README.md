# QuizBuks — 部署

一个镜像（`Dockerfile`，两段式：构建 jar 并打包三个前端，再放进 JRE 镜像）加 PostgreSQL 16（`compose.dev.yaml`，只在本机；服务器部署见 `DEPLOY.md`）。
命令都在仓库根目录执行。**共用的 Docker 服务器**（Caddy、共用的 PostgreSQL、GitHub Actions 自动部署）：[`DEPLOY.md`](DEPLOY.md)。

**生产**：环境变量与密钥的完整清单（来源、轮换、缺少时的后果）、数据库规格与备份、恢复演练、首次启动、切换到正式模式、监控与告警、容量与常见故障的处理见
[`docs/quizbuks/operations.md`](../../docs/quizbuks/operations.md)；上线前逐条核对 [`docs/quizbuks/launch-checklist.md`](../../docs/quizbuks/launch-checklist.md)。
**Stripe 测试模式的全流程**（真实测试密钥：充值、答题、开户、转账、退款、争议、打款）：[`docs/quizbuks/stripe-test-mode.md`](../../docs/quizbuks/stripe-test-mode.md)（`tools/quizbuks/stripe-test-mode/run.sh`）。

```sh
QB_LOCAL_SECRETS=true docker compose -f deploy/quizbuks/compose.dev.yaml up -d --build      # 数据库 127.0.0.1:5440，应用 127.0.0.1:8080
docker compose -f deploy/quizbuks/compose.dev.yaml exec app cat /var/lib/jabiz/secrets/admin-password   # 首个管理员的密码
```

- 没有 `deploy/quizbuks/.env` 也能在本机启动，但 Stripe 未配置（占位，日志中有 `quizbuks: WARNING`），充值与转账不能使用；邮件缺省关闭，注册的用户不能验证邮箱
  （见下文"充值与核对"中"本机的 compose"与"前端"中"本机注册"）。服务器上设 `QB_STRIPE_PLACEHOLDERS=false`。
- 管理员密码**不打印**（Q10b，评审 M5）：首次启动时写入 secrets 卷中的只读文件，日志只给出路径；在仓库根目录用
  `docker compose -f deploy/quizbuks/compose.dev.yaml exec app cat /var/lib/jabiz/secrets/admin-password` 读取（应用服务因此命名为 `app`）。
  本机以 `QB_LOCAL_SECRETS=true`（命令前或写进 `.env`）生成平台密钥与这个密码；compose 缺省 `false`（评审 L5）：不设时缺少任一密钥即拒绝启动，
  **服务器上不设它**并给出全部密钥，见下节"密钥与部署"。
- 三个前端（见下节"前端"）：答题 App <http://localhost:8080/>、商家后台 <http://localhost:8080/sponsor/>、管理员后台 <http://localhost:8080/admin/>。
- 首次登录后执行一次流程 `QB_SETUP`（建角色、账本科目、国家、业务参数；可重复执行，只补从未存在过的，不加回已删除的）。它要求二次验证：
  先在后台的"安全设置"中开启两步验证（TOTP）；只在本机演示时可设 `JABIZ_SECURITY_MFA_ADMINISTRATION=false` 跳过。
- `QB_SETUP` 把受控参数（金额、免审核开关）与审批规则（发布审核 `qb.publication.review`，Q4 起；商家入驻审核 `qb.sponsor.review`，Q2 起）
  作为受控变更**提出**，须由另一位持有 `control.publish` 的管理员（财务管理员）在后台发布（`CONTROL_CHANGE_PUBLISH`）。**发布之前，商家的入驻申请与提交发布一律被拒**
  （`PARAM_NOT_FOUND` 或 `QB_REVIEW_NOT_CONFIGURED`），不会未经审核通过。新版本部署后再执行一次 `QB_SETUP`，并发布新的提案（Q2 部署后：新权限、第二条规则）。

## 密钥与部署（Q10b）

安全审查（`docs/quizbuks/plans/Q10b-security-fixes.md`）之后，镜像与启动检查拒绝不安全的部署。运维手册（另一分支）合并后，本节移入其中。

- **密钥**（M5）：入口脚本 `deploy/quizbuks/entrypoint.sh` 在 `JABIZ_JWT_SECRET`、`JABIZ_INTEGRITY_KEY`、`JABIZ_MFA_KEY`、`JABIZ_SEAL_KEY`（Q29）任一缺少时拒绝启动，
  首个管理员的密码 `JABIZ_BOOTSTRAP_ADMIN_PASSWORD` 缺少时也拒绝，除非已设 `QB_BOOTSTRAP_ADMIN_DONE=true`（首个管理员已存在：平台只在空库时建它，
  脚本给一个谁也看不到的随机值，不让平台脚本生成并打印）。只有 `QB_LOCAL_SECRETS=true`（本机演示自己设置：compose 缺省 `false`，`tools/quizbuks/local-demo.sh`
  与 CI 的 `deploy` 作业设置它）才让平台脚本把缺少的密钥生成到 secrets 卷；**正式模式**（`QB_STRIPE_LIVEMODE` 或 `QUIZBUKS_STRIPE_LIVEMODE` 不是 `false`，
  或 `sk_live_` / `rk_live_` 密钥）下一律不生成。生成的管理员密码只写入卷内只读文件 `admin-password`，日志只提示路径。脚本生成（或从卷中读回生成的）密钥或密码时
  导出 `QB_SECRETS_GENERATED=true`，启动检查 `DeploySafetyCheck` 在正式模式下见到它即失败（评审 L5：无论正式模式从哪里打开）。测试：`tools/quizbuks/test/entrypoint.test.sh`。
- **可信代理**（M6）：在反向代理之后必须设置 `JABIZ_TRUSTED_PROXIES`（代理自己的地址或网段），否则登录限流与登录记录看到的都是代理的地址；
  没有代理、应用直接对外时设 `QB_DIRECT_EXPOSURE=true`（`quizbuks.deploy.direct-exposure`）。两者都没有时，测试模式启动告警、正式模式启动失败；
  含过宽的网段时一律启动失败——任何人都可以自称任意地址（评审 L6）：IPv4 前缀短于 /8、IPv6 前缀短于 /32、整个 IPv4 的 IPv6 映射（`::ffff:0:0/96`、`::/96`、
  `64:ff9b::/96`、`64:ff9b:1::/48`），前缀照平台的读法（`+0`、`00` 都是 0），不是数字或超出范围的同样拒绝。检查：`wallet.DeploySafetyCheck`（类别 `QUIZBUKS`）。
- **二次验证**（L1）：正式模式下 `JABIZ_SECURITY_MFA_ADMINISTRATION=false` 即启动失败（只给本机演示与 e2e）。
- **`dev` profile**（L5）：只在监听回环地址（`server.address`，`application-dev.yml` 缺省 `127.0.0.1`）且邮件基础地址为本机时允许启动。
- **数据库密码**（第 11 项）：`application.yml` 不再回退到 `quizbuks`，缺少 `SPRING_R2DBC_PASSWORD` / `SPRING_FLYWAY_PASSWORD`（或 `DB_PASSWORD`）即启动失败；compose 照常显式设置，`dev` profile 保留本机库的密码。
- **职责分离**（L3）：部署后再执行一次 `QB_SETUP`，它提出两条职责分离规则（`qb.sod.control-changes`：提出受控变更者不发布；`qb.sod.security-administration`：
  管理角色与角色分配者不发布受控变更、不做审批），由财务管理员发布。超级管理员角色因此不再含 `approval.decide`；**已有安装**在发布之前先从 `QB_ADMIN_SUPER`
  收回 `approval.decide`（`QB_SETUP` 不收回已授予的权限），否则发布后超级管理员的角色管理与审批都被平台以 `SOD_CONFLICT` 拒绝。
- **残留风险：经用户与角色管理绕过四眼**（评审 M-c）：持有用户与角色管理权限的人可以给自己或同伙分配角色，绕过受控变更与审批的四眼。
  需求方决定由平台 16r（决策 D48）修正；在此之前只有**检查性控制**：按季度的访问审查（下一条）、审计记录 `GET /api/audit/records` 中对
  `SecUserRole` / `SecRole` 的变更逐条复核、只给最少的人用户与角色管理权限。
- **残留风险：保留期按 UTC 计、选项图片的文件编号**（评审 L7、L8）：由平台 16r 修正，本应用不另做处理。
- **上线清单**：正式系统用首发配置建账号、不设首个管理员（`docs/quizbuks/first-launch-guide.md`，`DEPLOY.md`"5. 首次启动之后"）；不用首发配置的系统，首个管理员（`ADMIN`，全部权限）只用于建立各管理员账户，之后在平台管理系统的用户页**停用**（`SecUser.enabled = false`）。访问审查按季度签发
  （模板 `jabiz.security.access_review`，`REPORT_ISSUE`，签核 `ACCESS_REVIEW_SIGN_OFF`）。
- **限流**（L2）：每用户每实例：开通收款 `QB_PAYOUT_ONBOARD` 每小时 5 次、充值 `QB_TOPUP_START` 每小时 20 次、分录预览每分钟 10 次、保存答案每分钟 120 次、
  首次浏览每分钟 300 次、保存发布每分钟 60 次（`application.yml` 的 `jabiz.process.rate-limits`），超出 429 `RATE_LIMITED`。
- **资金**（M3）：奖励入账后保留 `qb.transfer.hold-days`（7）天才转账，商家有未结争议时其被争议付款之后入账的奖励冻结到结案；新商家首次充值成功前与之后
  `qb.topup.new-sponsor.days`（30）天内累计充值不超过 `qb.topup.new-sponsor.max-total`（100 000 Kudos）。三者都是受控参数：部署后执行 `QB_SETUP` 并发布提案，
  **发布之前每日转账与充值一律不进行**（转账 `INVALID_PARAMS`，充值 `QB_TOPUP_UNAVAILABLE`）。
- **管理员下架**（M2）：内容管理员（`qb.admin.content.write`，总是要求二次验证）在后台发布页以 `QB_PUBLICATION_ADMIN_PAUSE` / `_RESUME` / `_END` 暂停、恢复、结束发布，
  理由商家可见；封禁商家时其进行中的发布在同一事务中被暂停，解封不恢复。
- **保留期**（第 13 项）：分录导出、明细段、外部凭证号、充值、收据与入站 Stripe 事件保留 10 年，自会计年度末起算（平台的保留期报表 `GET /api/retention`）。

## 受保护的授权（平台 16u）

- 平台 16u（决策 D51）按改权限的权限（`security.user-role.write`、`security.role.write`）数管理员：QuizBuks 的管理员即超级管理员。首个管理员之外有两位超级管理员时建立期结束，
  此后分配管理员角色等受保护的变更由一位超级管理员申请、另一位以 `security.protected-change.decide` 审批。**部署后再执行一次 `QB_SETUP`**：超级管理员角色新增
  `security.protected-change.decide` 与 `approval.read`。已有两位以上超级管理员的安装须在升级**之前**给角色加上这两项（或以 `JABIZ_SECURITY_PROTECTEDGRANTS_ENABLED=false` 启动一次执行 `QB_SETUP`），
  步骤与新装系统的顺序见 `docs/quizbuks/operations.md` §3。

## 本机演示（一条命令）

只为在本机试用：`tools/quizbuks/local-demo.sh` 构建并启动打包的 jar（三个前端在其中），附 Stripe 桩与 Mailpit（不连 Stripe，邮件不出本机），
并完成首次设置（`QB_SETUP`，再由演示用的第二位管理员发布它提出的受控变更）。需要 JDK 21、python3、curl、openssl；
PostgreSQL 与 Mailpit 没有在运行时用 Docker 启动（数据库缺省为 compose 的 `localhost:5440`，`QB_DEMO_DB_*` 可改）。

```sh
tools/quizbuks/local-demo.sh start --seed   # 首次构建要几分钟；--seed 加演示数据
tools/quizbuks/local-demo.sh stop           # 停止它启动的进程与容器（数据保留）
tools/quizbuks/local-demo.sh status | logs | seed
```

- 结束时打印地址与账号：后台 `admin`（密码随机生成，存在 `deploy/quizbuks/.local-demo/env`）；`--seed` 另建已通过并充值 10 000 Kudos、
  上架了 Quiz "World capitals" 的商家 `sponsor@quizbuks.local`，与在日本的答题人 `taker@quizbuks.local`（密码都是 `quizbuks-demo-1`）。
  在 Stripe 桩的支付页上点 Pay 即完成充值；邮件在 <http://localhost:8025>。
- 可重复执行：已有的设置与数据保持不变。密钥只生成一次（完整性与二次验证的密钥必须与数据库一起保留）。
- **只用于本机**：管理操作不要求二次验证，演示用的第二位管理员（角色 `QB_DEMO_PUBLISHER`，只有 `control.publish`）没有二次验证，账号密码固定。
  不要让它对外可达，也不要把这些设置用于任何部署。CI 作业 `local-demo` 照此运行一遍。

## 本机 e2e（一条命令）

CI 的端到端作业（`.github/workflows/quizbuks.yml` 的 `e2e`）在本机照样跑：`tools/quizbuks/e2e.sh` 构建（没有时）并启动打包的 jar，
附 compose 的数据库（另建 `quizbuks_e2e`）、两个 Mailpit（第二个带自签证书与任意登录，是测试里商家自己的邮件服务器，Q29）、Stripe 桩与 Claude 桩，
以 `quizbuks-web/e2e/app.env` 的环境变量启动——CI 读的是同一个文件，两边不会漂移——然后在 `quizbuks-web/e2e` 下 `pnpm e2e`，结束后停掉它启动的东西。
需要 JDK 21、pnpm、curl、openssl；数据库与 Mailpit 的端口上没有东西在听时用 Docker 启动（`QB_E2E_DB_*`、`QB_E2E_SMTP_PORT` 等可改）。
这台机器上一次只跑一个：`run` 与 `first-launch` 先取机器上的锁（`/tmp/quizbuks-e2e-<端口>.lock`），别的检出或 worktree 里已有一个在跑时排队等它结束
（至多 `QB_E2E_LOCK_WAIT` 秒，缺省 3600；`0` 不等，直接报出占着的是哪个目录）。几个会话因此不会同时构建、同时启动；`--keep` 留下的应用占着锁，到它的 `stop` 为止。

```sh
tools/quizbuks/e2e.sh run                                   # 全部用例（约 20 分钟）
tools/quizbuks/e2e.sh run --keep -- tests/topup.spec.ts     # 只跑一个文件，跑完不停，下次直接重跑
tools/quizbuks/e2e.sh run -- -g "tops up"                   # Playwright 的参数都放在 -- 之后
tools/quizbuks/e2e.sh run --fresh                           # 先删掉 e2e 数据库（用例只增不删数据，平时不用）
tools/quizbuks/e2e.sh first-launch                          # 首发配置的用例（F-LAUNCH）：另建的空库、空文件目录、没有首个管理员，以示例配置启动
tools/quizbuks/e2e.sh stop | status | logs | env            # env：给应用的环境变量（密钥遮蔽）
```

- 失败的用例在 `quizbuks-web/e2e/test-results/`（截图、`error-context.md`、trace），应用日志在 `quizbuks-web/e2e/.local/app.log`。
- 改了页面或流程的输入输出的 PR，先在本机跑相关的用例再提（`backend/quizbuks/CLAUDE.md` §6）；CI 只是复核。
- **只用于本机**：管理操作不要求二次验证、密钥是一次性的（存在 `quizbuks-web/e2e/.local/env`）。`tools/quizbuks/test/e2e.test.sh` 离线检查脚本给应用的环境变量就是 `app.env` 的。

## 前端（QP1）

- **三个前端在同一个 jar 中**（`docs/quizbuks/plans/QP-pages.md`）：答题 App 在 `/taker/`（`quizbuks-web/app`，PWA，入口 `app`；Q30 从 `/` 搬来，旧地址 301）、招商网站在 `/biz/`（`quizbuks-web/biz`，Q31：三语静态页面，`/biz/zh/…`、`/biz/ja/…`；裸域名 302 到它）、商家后台在 `/sponsor/`
  （`quizbuks-web/sponsor`，入口 `sponsor`）、管理员后台在 `/admin/`（平台通用后台，入口 `admin`）。三者分开登录：一个入口的会话不会登录另一个。
- **会话**：App 的会话保存在设备上（关闭浏览器后仍登录，30 天，不按闲置锁定）；发起方页面、平台管理系统与运营商管理系统只在当前标签页中，闲置 24 小时锁定（`QB_SESSION_IDLE_TIMEOUT`，见下面的环境变量表；需求方 2026-11-21）。
- **已知限制（D43）**：App 的刷新令牌存在设备上（`localStorage` 与 IndexedDB），而三个前端同源：同源的任何页面（含被注入的脚本）都能读到它；
  它只能刷新入口 `app` 的会话（只有 `QB_TAKER` 的权限），缓解是轮换与重用即吊销、不允许内联脚本的 CSP，以及后台与商家后台不用设备保存。
- **生产必须是 HTTPS**：PWA（Service Worker、安装到主屏幕）只在安全来源上工作（本机 `localhost` 除外）；Stripe 支付与开通后跳回的地址（`QB_SPONSOR_LINK`、`QB_APP_LINK`）同样用 HTTPS。
- **PWA 的作用域是整个主机**（`/`）：App 的 Service Worker 只缓存 App 的外壳，放过 `/sponsor/`、`/admin/`、`/api/`；要撤下 PWA，先以 `Pwa.REMOVE` 发布一个版本
  （注销已安装的 Service Worker），至少一个发布周期后再改为 `OFF`（平台指南 `docs/guide/app-spa.md` 第 3 节）。
- **邮件链接**按入口指向各自的前端：App 的验证、找回密码链接在 `/taker/auth/…`，商家后台的在 `/sponsor/auth/…`。`JABIZ_MAIL_BASE_URL` 必须是主机的根地址。
- **Google 登录（App 与商家后台，Q37）**：在 Google Cloud 控制台建一个 OAuth 客户端（Web 应用），把两个地址都登记为已授权的重定向 URI：
  `https://<主机>/taker/login/oidc`（App）与 `https://<主机>/sponsor/login/oidc`（商家后台）；然后设置
  `SPRING_PROFILES_ACTIVE=google`、`JABIZ_OIDC_GOOGLE_CLIENT_ID`、`JABIZ_OIDC_GOOGLE_CLIENT_SECRET`、`QB_OIDC_REDIRECT_APP` 与 `QB_OIDC_REDIRECT_SPONSOR`（各自同一地址）。
  **已开着 Google 的部署升级时必须加上 `QB_OIDC_REDIRECT_SPONSOR` 并在控制台登记第二个地址**，否则应用不能启动（缺少该变量）。
  首次用 Google 登录且邮箱未被使用时自动开户：在 App 开的是答题人，在商家后台开的是商家（随后照常申请入驻）。
  邮箱已被使用的人先用原来的方式登录，再在账户页关联 Google。已是答题人的人要成为商家：在商家后台用同一邮箱注册、打开"你已有账号"邮件中的链接，
  之后也能用 Google 登录商家后台。管理后台不提供 Google 登录。
- **Facebook 与 LINE 登录（App 与商家后台，Q40）**：改用 `SPRING_PROFILES_ACTIVE=social`（`application-social.yml`，代替 `google`：它同时声明 Google、Facebook、LINE，
  三者都要设）。两个回调地址与 Google 相同（`QB_OIDC_REDIRECT_APP`、`QB_OIDC_REDIRECT_SPONSOR`），在各自的控制台登记：
  - Meta for Developers：建应用并加 Facebook 登录，"有效 OAuth 重定向 URI"登记两个地址；权限要 `email`；应用编号与应用密钥设为 `JABIZ_OIDC_FACEBOOK_CLIENT_ID` / `_SECRET`；上线前切换为正式模式。
  - LINE Developers：建 LINE Login 渠道（Web 应用），回调 URL 登记两个地址；在"OpenID Connect"中申请并获准取得邮箱；Channel ID 与 Channel secret 设为 `JABIZ_OIDC_LINE_CLIENT_ID` / `_SECRET`（secret 至少 32 字节，否则启动失败）。
  Facebook、LINE 不担保邮箱：首次登录开的账号邮箱未验证，并寄出验证邮件；在登录着的浏览器中打开链接即完成验证（账号与关联都保留），之前不能写入任何东西
  （答题人不能保存资料、商家不能申请入驻）。用户拒绝提供邮箱或 LINE 渠道未获准取得邮箱时不开户，请其用邮箱注册。邮箱已被使用的处理同 Google。
- **Apple 登录（App 与商家后台，平台 17j）**：有了 Apple 的凭据后改用 `SPRING_PROFILES_ACTIVE=apple`（`application-apple.yml`，代替 `social`：它声明 Google、Apple、Facebook、LINE，
  四家都要设；App Store 要求有第三方登录的 App 也提供 Apple 登录，审核指南 4.8，上架前须开）。Apple 的五个变量缺少或格式不对（包括留着占位）时，
  部署前的检查（`server/required-env`）即停止部署。`google`、`social`、`apple` 只开一个。在 Apple Developer 中：
  - Identifiers 建 App ID 并勾选 Sign in with Apple；再建一个 **Services ID**（如 `com.example.quizbuks.web`）作为客户端编号 `JABIZ_OIDC_APPLE_CLIENT_ID`，
    勾选 Sign in with Apple，配置中填域名 `<主机>` 与 **Return URL** `https://<主机>/api/auth/oidc/apple/form-post`（同一值设为 `QB_OIDC_APPLE_FORM_POST`）。
    staging 与 production 可共用一个 Services ID，两个主机与两个 Return URL 都登记。
  - Keys 建一把勾选 Sign in with Apple 的密钥，下载 `.p8` 文件（只能下载一次）：其内容设为 `JABIZ_OIDC_APPLE_PRIVATE_KEY`（整个 PEM，换行写成 `\n`，或只写中间的 Base64 正文），
    密钥编号设为 `JABIZ_OIDC_APPLE_KEY_ID`，团队编号（右上角）设为 `JABIZ_OIDC_APPLE_TEAM_ID`。
  - 回调地址与其他三家相同（`QB_OIDC_REDIRECT_APP`、`QB_OIDC_REDIRECT_SPONSOR`），不需要在 Apple 登记：Apple 把答复送到 Return URL，服务器再转到这两个页面。
  Apple 担保邮箱：首次登录即开户、邮箱已验证；用户选择"隐藏邮件地址"时邮箱是 `…@privaterelay.appleid.com`，同样可用，但**要寄到这种地址，须在 Apple Developer 的
  "Sign in with Apple for Email Communication"中登记发信的域名与地址**（`JABIZ_MAIL_FROM` 的域名，并设好 SPF / DKIM），否则 Apple 不转发。名字只在首次授权时给出，用作显示名。
  删除账号时平台撤销 Apple 的授权（定时任务每 15 分钟；令牌以 `JABIZ_SEAL_KEY` 密封保存）；连续失败 12 次后管理后台出现待办，须在 Apple ID 的"使用 Apple 登录的 App"中由用户本人移除或联系 Apple。
- **推送通知（App，平台 17k）**：在 `SPRING_PROFILES_ACTIVE` 中加 `push`（`application-push.yml`，与登录的 profile 并用）。答题者在 App 的"账户 → 通知"中开启此设备的推送，
  可单独关掉"中奖通知"；中奖（平台 Kudos 待发或已发、现金或到店兑换的奖品、数字奖品）时推送一次，点按打开结果页。Android 的 App 与桌面、手机浏览器都用 Web Push，
  iPhone 上的网页只有加到主屏幕后能收到；iOS App 经 Apple 的推送服务（profile `apns`，见下）。VAPID 密钥对只生成一次：
  ```sh
  openssl ecparam -name prime256v1 -genkey -noout -out vapid.pem
  openssl ec -in vapid.pem -pubout -outform DER | tail -c 65 | base64 | tr '/+' '_-' | tr -d '=\n'   # JABIZ_PUSH_PUBLIC_KEY
  openssl ec -in vapid.pem -outform DER | tail -c +8 | head -c 32 | base64 | tr '/+' '_-' | tr -d '=\n'   # JABIZ_PUSH_PRIVATE_KEY
  ```
  两个值放进 `.env` 后删除 `vapid.pem`（私钥另存离线副本）；应用启动时检查两把是一对。`JABIZ_PUSH_SUBJECT` 写运营者的 `mailto:` 地址。
- **iOS App 的推送（平台 17k-b）**：在 `push` 之外再加 `apns`（`application-apns.yml`，如 `production,apple,push,apns`）。在 Apple Developer 的 Keys 中建一把勾选
  **Apple Push Notifications service (APNs)** 的密钥（可与 Sign in with Apple 的是同一把，也可另建），下载 `.p8`（只能下载一次）：其内容设为 `JABIZ_APNS_PRIVATE_KEY`
  （整个 PEM，换行写成 `\n`，或只写中间的 Base64 正文），密钥编号设为 `JABIZ_APNS_KEY_ID`，团队编号设为 `JABIZ_APNS_TEAM_ID`。推送发往 App 的 bundle ID
  `com.quizbuks.app`（`QB_APNS_TOPIC` 可改）的 production 服务，TestFlight 与 App Store 的版本都用它；只有 Xcode 直接装的版本要 `JABIZ_APNS_ENVIRONMENT=sandbox`。
  App 的 Identifier 要勾选 Push Notifications；外壳取得设备令牌、点按打开页面由 iOS 外壳（Q49c-2）做，平台接口见平台指南 `app-spa.md` 6a。
- **Stripe 的返回地址**由配置决定，不在 Stripe 后台设置：充值跳回 `QB_SPONSOR_LINK` 下的 `wallet/topups/<编号>`，开通收款账户跳回 `QB_APP_LINK` 下的 `wallet/payout`。
- **本机注册**：`docker compose -f deploy/quizbuks/compose.dev.yaml --profile tools up -d` 另起 Mailpit（<http://localhost:8025> 查看邮件）；
  在 `.env` 中设 `JABIZ_MAIL_ENABLED=true`、`JABIZ_MAIL_FROM=noreply@quizbuks.local`、`SPRING_MAIL_HOST=mailpit`、`SPRING_MAIL_PORT=1025`。
  邮件不随 `--profile tools` 自动开启：compose 中的应用不知道启用了哪些 profile，不起 Mailpit 时开着邮件只会投递失败，所以仍由 `.env` 显式设置。

## 账户（Q2）

- **三个登录入口**：后台 `admin`（只接受管理员角色与首发的待命角色 `FIRST_LAUNCH_PENDING`，`QB_ADMIN_ROLES`；待命角色没有任何权限、要求二次验证，首发配置建的账号凭它登录并绑定二次验证，见 `docs/quizbuks/plans/impl/F-LAUNCH.md` §5.2）、答题 App `app`（`QB_TAKER`，允许自助注册，未验证邮箱也能登录浏览）、商家后台 `sponsor`
  （`QB_SPONSOR`，允许自助注册，**要求已验证邮箱**）。注册的角色由 `QB_SETUP` 建立：执行之前注册一律 422 `SIGN_UP_DISABLED`。
  升级说明：此前在后台登录的商家、答题人的测试账号改用各自的入口（App `/login`、商家后台 `/sponsor/login`）。
- **邮件必须开启**才能激活：`JABIZ_MAIL_ENABLED=true` 并配置发件人与邮件服务器（`JABIZ_MAIL_FROM`、`SPRING_MAIL_*`）；
  否则注册的用户收不到验证邮件，永远"待激活"（启动告警）。`JABIZ_MAIL_BASE_URL` 是**主机的根地址**（如 `https://quizbuks.example.com`，不带 `/admin`）：
  平台 16c 之后，验证、找回密码等链接指向各入口自己的前端（App `/auth/…`、商家后台 `/sponsor/auth/…`、后台 `/admin/auth/…`，D43），
  退订链接同样指向邮件所属入口的前端（平台 16v-1：商家通知 `/sponsor/mail/unsubscribe`、欢迎邮件 `/taker/mail/unsubscribe`，答题人与商家不需要打开 `/admin/`）；此前发出的 `/admin/auth/…` 与 `/admin/mail/unsubscribe` 旧链接仍可用。升级说明：把 `JABIZ_MAIL_BASE_URL` 从 `…/admin` 改为主机的根地址。
  商家邮件（入驻通过、驳回）中的商家后台链接同样取自它（`{entryUrl.sponsor}`，即该主机上的 `/sponsor/`），不再取 `QB_SPONSOR_LINK`。
- **在反向代理之后**运行时设置 `JABIZ_TRUSTED_PROXIES`（代理的地址或网段），否则登录记录中的 IP 都是代理的地址。不要同时设置 `server.forward-headers-strategy`（启动错误）。
- **发起方入驻**：发起方注册、验证邮箱后在发起方页面申请入驻，由其运营商的成员在运营商管理系统审核（审核即终审；推广期可设为免审，`docs/quizbuks/operations.md` §7.13 与 §3「阶段一的设置」）；通过后才能提交发布。
  Q2 之前由管理员手工建的商家账号没有入驻记录，须申请一次（`QB_SPONSOR_APPLY`）。
- **封禁**：超级管理员在后台对用户执行 `QB_USER_BAN`；被封禁的人三个入口都不能登录，已登录的会话在下一次刷新（至多 15 分钟）后失效，期间提交发布等动作被拒。
- 只起数据库做本地开发：`docker compose -f deploy/quizbuks/compose.dev.yaml up -d db`，再在 `backend/` 下
  `./gradlew :quizbuks:bootRun --args='--spring.profiles.active=dev'`。

## 答题（Q5）

- **部署后再执行一次 `QB_SETUP`**：答题人（`QB_TAKER`）新增 `qb.content.file.read`（读题目的封面、图片与资料文件）。Q5 没有新的受控参数或审批规则。
- **开发入账在生产中关闭**：`QB_WALLET_DEV_CREDIT`（不付款就给商家钱包入账，供开发与测试使用；Q6a 起有了充值，生产不需要它）只在
  `quizbuks.wallet.dev-credit.enabled=true` 时注册（只有 `dev` 配置与测试开启）。**生产不得开启**：开启时若为正式模式或 `STRIPE_API_KEY` 是正式密钥
  （`sk_live_…` / `rk_live_…`），启动即失败。其权限 `qb.wallet.dev-credit` 不授予任何角色，但持有 `*` 的首个管理员可以调用。
- **结算与待支付**：答题奖励在提交的同一事务中从商家钱包（科目 2110）记到用户（2120）；商家余额不足时记为待支付、发布进入预算不足，
  有余额后（Q5 只有开发入账，Q6 起为充值）按提交顺序补发，补完后发布自动回到进行中。
- **完成人数**：任务 `qb.publication-stats` 每 10 分钟统计各发布近 1 小时、24 小时、7 天、30 天的完成数（集群中只有一个实例执行）。

## 充值与核对（Q6a）

- **部署后再执行一次 `QB_SETUP`，并由另一位管理员发布新的提案**：受控参数 `qb.topup.min`（1 000）、`qb.topup.max`（1 000 000）；
  财务管理员新增 `inbound.read`（查看 Stripe 的原样事件，可能含付款人姓名与邮箱）与 `external-job.read`（查看调用 Stripe 的作业）。
  发布之前发起充值一律被拒（`PARAM_NOT_FOUND`）。
- **当前只走测试模式**：`QB_STRIPE_LIVEMODE` 缺省 `false`，`STRIPE_API_KEY` 必须是测试密钥（`sk_test_…`，建议受限密钥 `rk_test_…`）；
  正式模式须用正式密钥，且**开发入账必须关闭**，否则启动失败。正式开放之前须取得法务意见（`docs/quizbuks/03-plan.md` 第 4 节）。
  模式与配置不同的 Stripe 事件不入账，只开待办。
- **受限密钥**（Stripe 后台 → 开发者 → API 密钥 → 创建受限密钥）只开：Checkout Sessions 写、PaymentIntents 读（读手续费），
  Q6b 再加 Transfers 写与读、Accounts 与 Account Links 写。密钥只放在环境变量中，不进仓库与日志。
- **Webhook 端点**（Stripe 后台 → 开发者 → Webhook → 添加端点）：
  - 账户端点 `https://<主机>/api/inbound/stripe`，事件只选 `checkout.session.completed`、`checkout.session.expired`、`charge.refunded`、
    `charge.dispute.created`、`charge.dispute.closed`；把该端点的签名密钥（`whsec_…`）放进 `STRIPE_WEBHOOK_SECRET`。**缺少即启动失败**。
  - **API 版本**：端点的 API 版本必须与 `QB_STRIPE_API_VERSION`（缺省 `2025-03-31.basil`）相同。应用以 `Stripe-Version` 固定自己请求的版本，
    但事件正文的结构由端点的版本决定；不一致时字段对不上，事件只会开待办。
  - Q6b 另加 Connect 端点（`/api/inbound/stripe-connect`，另一个签名密钥）。
  - 换签名密钥：Stripe 后台"滚动"密钥时新旧两个同时有效一段时间；期间把两者都配上——环境变量
    `JABIZ_INBOUNDWEBHOOKS_PROVIDERS_STRIPE_SECRETS_0`（新）与 `JABIZ_INBOUNDWEBHOOKS_PROVIDERS_STRIPE_SECRETS_1`（旧），过期后删去旧的。
- **在反向代理之后**必须设置 `JABIZ_TRUSTED_PROXIES`：入站 Webhook 按客户端地址限流，否则 Stripe 的全部投递共用一个桶（每分钟 120 次）。
- **商家后台的地址**（`QB_SPONSOR_LINK`，或 `JABIZ_MAIL_BASE_URL` 主机上的 `/sponsor/`）也是 Stripe 支付后跳回的地址；两者都没有时充值一律被拒（启动告警）。
- **到账只以 Stripe 的签名通知（或向 Stripe 核实的结果）为准**，按服务端记录的金额入账，浏览器跳回不入账。丢失通知的充值由每小时的任务
  `qb.topup-stale` 在支付页过期一小时后向 Stripe 核实。退款与争议只能在 Stripe 后台发生：按可用余额（余额减去冻结）能扣多少扣多少，
  余下的记为差额（`refund_shortfall` / `dispute_shortfall`）并开待办由财务线下处理；**差额记下后不再自动扣回**，以后的退款只扣新增的部分。
  争议一开始就把争议金额（可用余额以内）冻结在商家钱包中（`held`，不是账本分录：余额与 2110 不变，只是不能再付奖励，奖励因此待支付）；
  胜诉释放并支付待付奖励，败诉从冻结中扣回。
- **退款晚于充值确认 30 分钟以上**才到、而充值当时尚未入账的（极少：确认丢失且核实也失败），退款事件只开待办 `UNKNOWN_PAYMENT`，
  须财务在充值入账后人工对照扣回（应用不会再次处理这条事件）。
- **1110（Stripe 余额）在 F-05 之前会与 Stripe 的实际余额有出入**：争议手续费、退款时 Stripe 不退还的手续费等不经 QuizBuks 入账；
  每日核对不比较 Stripe 的余额，由财务按 Stripe 报表调整。
- **正式上线（go-live）**：`QB_STRIPE_LIVEMODE=true` 时，只要数据库中还有测试模式的充值（`livemode=false` 或 `cs_test_` 会话），
  或 2110（商家钱包合计）不为 0 而没有任何正式模式或人工的充值，**启动即失败**（`QUIZBUKS | quizbuks.stripe.allow-live-with-test-data`，启动检查直接读数据库）：
  测试的 Kudos 不能在正式环境中付出真实奖励。正式环境用新的数据库；确需沿用时，核清测试数据后显式设置
  `QB_STRIPE_ALLOW_LIVE_WITH_TEST_DATA=true`（只告警），上线后再删去。
- **Adaptive Pricing 已关闭**：创建支付页时发送 `adaptive_pricing[enabled]=false`，只收日元（D-Q6-5）；若 Stripe 仍报告了买方币种，照常记录。
- **每日核对** `qb.reconcile`（UTC 18:37，即东京 03:37）比较商家钱包、待支付、2110 合计、账本平衡与每笔充值的分录；有差异时开待办（`qb.reconcile`
  权限）并记录在 `qb.admin.recon-runs` / `qb.admin.recon-items`。
- **Stripe 的原样事件保留 7 年**（与会计凭证相同，`RetentionPolicy`），只有财务管理员能读。
- **本地开发**：`java tools/quizbuks/stripe-stub/StripeStub.java` 起桩服务（端口 8093），`dev` 配置已指向它（API、支付页、开发用签名密钥）；
  支付页上的按钮把签名的事件发回 `http://localhost:8080/api/inbound/stripe`。改用 Stripe 的真实测试模式：设置 `STRIPE_API_KEY`、
  `QB_STRIPE_API_URL=https://api.stripe.com`、`QB_STRIPE_API_HOSTS=api.stripe.com`、`QB_STRIPE_CHECKOUT_URL_PREFIX=https://checkout.stripe.com/`，
  并用 Stripe CLI 转发事件：`stripe listen --forward-to localhost:8080/api/inbound/stripe`（把它打印的 `whsec_…` 放进 `STRIPE_WEBHOOK_SECRET`）。
  整个资金流程的脚本（本机启动、Connect 事件的转发与逐步核对）：`tools/quizbuks/stripe-test-mode/run.sh`，手册 `docs/quizbuks/stripe-test-mode.md`。
- **本机的 compose** 没有 `.env` 也能启动，但 **Stripe 未配置**：compose 设 `QB_STRIPE_PLACEHOLDERS=true`，镜像的入口脚本（`deploy/quizbuks/entrypoint.sh`，
  之后交给平台的入口脚本）只为**没有设置**的值填占位：`STRIPE_API_KEY` 为明显是假的测试密钥（`sk_test_quizbuks_local_placeholder_…`，调用 Stripe 一律被拒），
  `STRIPE_WEBHOOK_SECRET` 与 `STRIPE_CONNECT_WEBHOOK_SECRET` 在首次启动时随机生成（`whsec_` + 48 位十六进制）到 secrets 卷（`stripe-webhook-secret`、
  `stripe-connect-webhook-secret`）并在之后沿用；Stripe 后台没有这两个密钥，任何人都不能用它签名事件。每个占位在每次启动时打印一行
  `quizbuks: WARNING: …`：**充值与转账不能使用**，直到在 `deploy/quizbuks/.env` 中放上真实的值（测试密钥与两个端点的签名密钥；只想在本机签名事件时
  `echo "STRIPE_WEBHOOK_SECRET=whsec_$(openssl rand -hex 24)" >> deploy/quizbuks/.env`，Connect 的同样），设置的值总是优先。
  占位**只在测试模式**：`QB_STRIPE_LIVEMODE`（或 `QUIZBUKS_STRIPE_LIVEMODE`）不是 `false` 时不填任何占位，缺少的值照旧在启动检查中失败；
  镜像单独运行（不经这个 compose）时也不填。**服务器上**用这个 compose 时设 `QB_STRIPE_PLACEHOLDERS=false`，缺少的值即启动失败。
  入口脚本的测试：`tools/quizbuks/test/entrypoint.test.sh`；CI 作业 `deploy` 运行它，并在没有 `.env` 时以 compose 构建、启动整套系统直到健康。仓库中不放任何签名密钥：
  知道签名密钥的人可以伪造到账通知。`dev` 配置中固定的开发用签名密钥是公开的：**绝不能**让以 `dev` 配置启动的实例对外可达，
  也不能在任何可访问的环境中使用该密钥。

## 收款账户与自动转账（Q6b）

- **部署后再执行一次 `QB_SETUP`，并由另一位管理员发布新的提案**：受控参数 `qb.transfer.fee`（转账手续费，缺省 0 = 不收）与审批规则 `qb.transfer.review`
  （超过 `qb.transfer.review-above` 的转账由持有 `qb.payout.review` 的财务审核；收款人不能审核自己的转账）。规则未发布或停用时，大额转账跳过（不写记录，用户看不到失败），每天开一个待办。
- **自动转账缺省关闭**（受控参数 `qb.transfer.enabled = false`，四眼）。**正式开放转账（以及正式模式）之前必须先取得法务意见**（资金決済法，`docs/quizbuks/03-plan.md` 第 4 节）；
  测试模式下可以打开以演示。门槛 `qb.transfer.threshold`、审核额 `qb.transfer.review-above`、手续费 `qb.transfer.fee` 都是受控参数。
- **Connect 端点**（Stripe 后台 → 开发者 → Webhook → 添加端点，选择"已连接的账户"）：`https://<主机>/api/inbound/stripe-connect`，事件只选
  `account.updated`、`account.application.deauthorized`；把该端点的签名密钥放进 `STRIPE_CONNECT_WEBHOOK_SECRET`（**缺少即启动失败**），API 版本同账户端点。
  账户端点另加事件 `transfer.reversed`、`payout.paid`、`payout.failed`。
- **受限密钥**另开：Accounts 与 Account Links 写、Transfers 写与读。
- **App 的地址**（`QB_APP_LINK`，如 `https://quizbuks.example.com/`）是 Stripe 开通页面完成后跳回的地址（`…/wallet/payout?onboarding=done|refresh`）；没有它开通一律被拒（启动告警）。
  收款账户只在 `QB_STRIPE_CONNECT_COUNTRY`（缺省 `JP`）开通，资料国家不同即拒绝（不跨境）。平台不保存银行信息，由 Stripe 的页面收集。
- **转账只转一次**：每人至多一笔未结束的转账（数据库部分唯一索引）；发出作业先按 `transfer_group = qb-<转账号>` 查询，已有即作为结果，否则以固定的幂等键
  `qb-transfer-<转账号>` 创建。Stripe 明确拒绝创建时冲正、钱回到用户余额；结果不明（超时、429、5xx、租约丢失）时进入 `CHECK` 并开待办，**不冲回**，
  由每小时的 `qb.transfer-stale` 按组查询定论（只有晚于发送结束至少 10 分钟的查询说"没有"才冲正）。同一用户因账户连续 3 次失败后不再自动转账，开待办等财务处理。
- **暂停与放行**：转账被审核驳回、或被 Stripe 撤回（含部分）后，该用户不再自动转账，直到财务（`qb.payout.review`）执行 `QB_TRANSFER_HOLD_RELEASE` 放行。
- **Stripe 的可用余额**：充值几天后才变为可用余额，余额不足时 Stripe 拒绝创建并把拒绝保存在幂等键下：该转账立即冲正，次日以新的转账（新键）再试，不计入用户的连续失败。上线前要定资金调度。
- 被 Stripe 撤回的转账（`transfer.reversed`）按累计金额退回用户余额（手续费不退），并开待办。打款到银行（`payout.paid`）记借 1120 / 贷 1110，失败冲正。

## 分录导出与充值收据（Q9d）

- **部署后再执行一次 `QB_SETUP`，并由另一位管理员发布新的提案**：科目映射 `qb.journal.account.<1110 … 5110>`（每个账本科目在会计系统中的科目代码）与收据开具方
  `qb.issuer.name`、`qb.issuer.address`、`qb.issuer.registration-no`，首个值都是空。随后由超级管理员提出实际的值（受控变更 `CONTROL_CHANGE_PROPOSE`，
  `targetEntity: SysParam`），财务管理员发布。新权限：财务 `qb.journal.export`、`qb.journal.confirm`、`file.generated.read`；商家 `document.archive.read`。
- **分录导出**（后台"QuizBuks 财务 → 分录导出"）：一月（按日本日期）一张汇总凭证，按顺序导出；要求该月已结束、月末之后的每日核对通过、所动的科目都已映射；
  导入用的凭证 CSV 与明细 CSV 原样存档（`sys_generated_file`，下载记入显示记录）。月份导出后才记录的分录（退款、冲正）进入下一次导出，已导出的凭证不再改变。
- **收据**：开具方名称未设置时商家开不出收据（`QB_RECEIPT_NO_ISSUER`）。镜像已装中文与日文字体（`JABIZ_REPORTS_PDF_FONTS`），镜像外运行时自行设置。

## 条款、隐私与帮助（Q7b）

- 迁移 V12。**部署后再执行一次 `QB_SETUP`**：它为四种法律文本（答题人条款、商家条款、隐私政策、特定商取引法表记）各建一份标注 `[TEST PLACEHOLDER]` 的草稿（不发布），并建普通参数 `qb.support.email`（空）。
  正式文本由需求方或律师提供，内容管理员在后台替换草稿后以 `QB_LEGAL_PUBLISH` 发布（每次二次验证；步骤见 `docs/quizbuks/operations.md` §3 第 9 步）。
  评审修正（Q7b）后的部署：`QB_SETUP` 多提出一个受控参数 `qb.legal.max-announce-days`（180），由财务管理员发布；未发布前按 180 天。
  "关于"页的构建时间取 `SOURCE_DATE_EPOCH` 或所构建提交的时间（没有 git 的构建中显示"—"）。
- 帮助中心与条款页不需登录，经公开接口 `/api/public/queries/qb.public.*`：`JABIZ_PUBLIC_ENABLED` 缺省 `true`，设 `false` 时这些页面打不开。
- 有已生效的条款而用户未同意其须同意的版本时，充值、提交发布、开通收款被拒（`QB_CONSENT_REQUIRED`），页面在登录后要求同意；开始答题不受影响。

## AI 生成题目与封面（Q8a、Q8b）

- 提供方是 Claude（Anthropic API，`docs/quizbuks/plans/Q8-ai.md` A-1），外部服务 `anthropic`，只经平台的 JDK HTTP；密钥 `ANTHROPIC_API_KEY` 只来自环境变量（密钥库）。
- **缺省关闭**：`qb.ai.enabled` 是受控参数，`QB_SETUP` 提出 `false`；有了正式密钥、AI 说明（法律文本种类 `AI_NOTICE`）以正式文本发布之后，由一位管理员在后台 `/qb/ai`（或平台的受控变更）提出开启，另一位发布。没有已生效的 AI 说明时，开关打开也不发送任何内容（`QB_AI_NOTICE_MISSING`）。
- 模型 `qb.ai.model`（只能是 `claude-opus-5-5`（缺省）、`claude-sonnet-5-5`、`claude-haiku-5-5`）、`qb.ai.effort`（`low` / `medium`（缺省）/ `high`）与限额（每商家每日次数、每月 Token、全体每月 Token）都是受控参数；Q8a 之前装过的库中 `qb.ai.model` 是旧的 `gpt-4o-mini`：AI 因此不可用，须以受控变更改为清单中的值（该参数的种类在旧库中仍是文本，改值时只认清单中的三个之一由请求时再查保证）。
- **PDF 资料（Q8b）**：同一个外部服务与密钥。（AI 封面已于 Q98a 撤销。）
  封面图与上传的图一样存于 `JABIZ_FILES_LOCAL_ROOT`（未选的候选在 24 小时后由清扫删除）；PDF 资料由作业执行器在尝试期间复制到同一卷的上传区（平台检查可用空间，`jabiz.external-jobs.files.min-free-disk`）。每实例的输出预算（`jabiz.external-jobs.files.output-budget`，缺省 256 MB）足够封面作业（每次尝试至多 3 × 4 MiB）。
- 本机开发：`java tools/quizbuks/claude-stub/ClaudeStub.java`（端口 8094，`dev` 配置已指向它），它只按请求生成假的题目，从不访问网络；标题含 `[refuse]` 的模版被拒答，含 `[busy]` 的得到 529。
- 发送给提供方的只有商家自己的模版内容（标题、简介、所选资料、已有题干），`metadata.user_id` 是商家编号的 HMAC（以 `JABIZ_INTEGRITY_KEY` 派生的密钥），不含答题人的任何数据与商家的身份信息。
- **暂停与紧急停止（平台 16v-2 之后）**：两种作业类型声明 `enabledBy("qb.ai.enabled")`（平台 D52 第 4 条）。以四眼关闭开关不但拒绝新请求，还使每个实例在约一个轮询间隔（缺省 1 秒）内
  不再领取 AI 作业：排队与等待重试的作业原地等待（不调用提供方、不用掉尝试、仍计入商家的未结束上限，商家看到它在排队并可取消），正在运行的尝试照常结束；重新打开即恢复。
  事故时按快慢：Anthropic Console 吊销密钥 → 四眼关闭 `qb.ai.enabled` → 逐个取消作业（`docs/quizbuks/operations.md` §7.8）。此前的本实例开关 `QB_AI_HALTED` 已删去，部署时从环境中去掉（留着也不再起作用）。
  **升级**：不需要迁移或新的 `QB_SETUP` 提案。已开启 AI 的安装中参数已是 `true`，作业照常；还没有发布 `QB_SETUP` 的 `qb.ai.enabled` 提案的安装没有该参数，
  启动检查 `EXTERNAL` 对两种作业类型各报一条警告（参数缺失即暂停；那时请求本来也被拒），发布提案（`false`）后消失。

## 环境变量

放在 `deploy/quizbuks/.env`（不提交，已在 `.gitignore` 中）或部署平台的密钥库中。密钥都是 Base64、至少 32 字节（`openssl rand -base64 48`）。
下表是简表；生产用的完整清单（每个变量的来源、轮换方法、缺少时的后果，以及正式模式拒绝的测试开关）在 `docs/quizbuks/operations.md` §1。

| 变量 | 必需 | 说明 |
|---|---|---|
| `DB_PASSWORD` | 是 | 数据库用户 `quizbuks` 的密码；没有缺省值（Q10b），缺少即启动失败。compose 缺省 `quizbuks` 只用于本机 |
| `JABIZ_JWT_SECRET` | 是 | 访问令牌签名密钥。本机首次启动时入口脚本自动生成到 secrets 卷 |
| `JABIZ_INTEGRITY_KEY` | 是 | 只追加表的封存密钥（平台 21 §2）。**保留副本**：没有它无法核验已有封存 |
| `JABIZ_MFA_KEY` | 是 | TOTP 密钥的加密密钥（平台 10 §9）。**保留副本**：没有它已绑定的用户无法二次验证 |
| `JABIZ_SEAL_KEY` | 是 | 商家邮件服务器密码的密封密钥（Q29，平台 D56）。**保留副本**：没有它商家要重新输入密码。本机（`QB_LOCAL_SECRETS=true`）由应用的入口脚本生成到 secrets 卷 |
| `JABIZ_BOOTSTRAP_ADMIN_USER` / `JABIZ_BOOTSTRAP_ADMIN_PASSWORD` | 首次启动 | 第一个管理员（拥有全部权限）；本机（`QB_LOCAL_SECRETS=true`）未给密码时生成到卷内只读文件，不打印 |
| `QB_LOCAL_SECRETS` | 否 | 缺省 `false`（Q10b 评审 L5）：缺少任一平台密钥即拒绝启动。只在本机演示设 `true`：缺少的平台密钥与管理员密码生成到 secrets 卷（并导出 `QB_SECRETS_GENERATED=true`）；正式模式下无效 |
| `QB_BOOTSTRAP_ADMIN_DONE` | 首个管理员建好后 | `true`：首个管理员已存在，不再需要 `JABIZ_BOOTSTRAP_ADMIN_PASSWORD` |
| `QB_DIRECT_EXPOSURE` | 没有反向代理时 | `true`：应用直接对外，不列可信代理（否则正式模式下缺少 `JABIZ_TRUSTED_PROXIES` 即启动失败） |
| `QB_DEPLOY_KEEP_IMAGES` | 否 | 服务器上本环境保留的镜像数，缺省 `3`，至少 `2`（正在运行的与一个可回滚的）。部署工作流读它，应用不读（F-F13，`DEPLOY.md`"旧镜像的清理"）；不是不小于 2 的整数时部署前的检查即拒绝 |
| `JABIZ_FILES_LOCAL_ROOT` | 是 | 上传文件目录；镜像中已设为卷 `/var/lib/jabiz/files` |
| `JABIZ_GEOIP_DATABASE` | 正式模式（F-S11） | IP 地址库（DB-IP "IP to Country Lite" 的 CSV，可为 `.gz`），服务器上放在卷 `geoip`：`/var/lib/jabiz/geoip/dbip-country-lite.csv.gz`，每月更新（`docs/quizbuks/operations.md` §7.24）。正式模式下不设即启动失败；其他模式只警告，所有地址按 `qb.region.unknown-ip-country`（缺省中国大陆）处理 |
| `SPRING_R2DBC_URL` / `SPRING_R2DBC_USERNAME` / `SPRING_R2DBC_PASSWORD`、`SPRING_FLYWAY_URL` / `SPRING_FLYWAY_USER` / `SPRING_FLYWAY_PASSWORD` | compose 已给 | 数据库连接（请求路径用 R2DBC，迁移用 JDBC） |
| `JABIZ_ERASURE_DATASOURCE_URL` / `_USERNAME` / `_PASSWORD` | 开启账号删除时 | 清除被删账号个人信息的维护连接（平台 17i）：**R2DBC** URL（同 `SPRING_R2DBC_URL`，不是 JDBC）与属于 `jabiz_maintenance` 的单独登录；服务器上由 `deploy/quizbuks/server/create-maintenance-login.sh` 建立（`DEPLOY.md`"1a"） |
| `JABIZ_SECURITY_MFA_ADMINISTRATION` | 否 | `false` 时平台管理操作（含 `QB_SETUP`）不要求二次验证；只用于本机演示与 e2e |
| `QUIZBUKS_PORT` / `QUIZBUKS_DB_PORT` | 否 | 本机端口，缺省 8080 / 5440 |
| `LOGGING_STRUCTURED_FORMAT_CONSOLE` | 否 | `ecs` 输出 JSON 日志（compose 已设） |
| `QB_ADMIN_ROLES` | 否 | 后台入口接受的角色，逗号分隔；缺省 `ADMIN,QB_ADMIN_SUPER,QB_ADMIN_CONTENT,QB_ADMIN_FINANCE,FIRST_LAUNCH_PENDING`。**不得**含 `*`、`QB_TAKER`、`QB_SPONSOR`（启动错误） |
| `QB_SESSION_IDLE_TIMEOUT` | 否 | 平台管理系统、发起方页面、运营商管理系统与 Shopify 内嵌页闲置多久后需要重新登录（四个入口共用这一个变量）；缺省 `PT24H`（App 不因闲置锁定）。不能为 `0`（平台管理系统的入口必须闲置锁定：启动错误），不能短于访问令牌的有效期 15 分钟（启动错误） |
| `QB_SESSION_REFRESH_TOKEN_TTL` | 否 | 上述入口的刷新令牌自最后一次刷新起的有效期；缺省 `P2D`，须不短于 15 分钟加闲置时长（否则启动警告） |
| `QB_APP_SELF_REGISTRATION` / `QB_SPONSOR_SELF_REGISTRATION` | 否 | 学者 App（`/taker/`）、发起方页面（`/sponsor/`）是否允许自助注册，缺省 `true` |
| `JABIZ_MAIL_ENABLED` | 注册时必需 | `true` 开启邮件（缺省关闭：消息只记录为 `SKIPPED`） |
| `JABIZ_MAIL_FROM` | 开启邮件时 | 发件人地址 |
| `JABIZ_MAIL_BASE_URL` | 开启邮件时 | 主机的根地址，如 `https://quizbuks.example.com`（链接按入口指向各自的前端，退订页也是） |
| `QB_PASSKEYS` | 否 | 通行密钥（指纹、面容登录，Q97）：缺省开（App、商家后台、管理后台、运营商后台）；`false` 全部关闭。依赖方取 `JABIZ_MAIL_BASE_URL` 的主机（staging 与正式环境的通行密钥互不通用），得不出时自动不开 |
| `QB_PASSKEY_RP_ID` / `QB_PASSKEY_ORIGINS` | 否 | 显式给出通行密钥的依赖方（域名）与来源（`https://主机`，逗号分隔）；两者都给才生效。**有用户绑定之后不要再改依赖方**：已有的通行密钥会全部失效 |
| `QB_PASSKEY_RP_NAME` | 否 | 系统对话框中显示的名称，缺省为品牌名 |
| `SPRING_MAIL_HOST` / `SPRING_MAIL_PORT` / `SPRING_MAIL_USERNAME` / `SPRING_MAIL_PASSWORD` | 开启邮件时 | 邮件服务器（SMTP） |
| `QB_SPONSOR_LINK` | 否 | 商家后台的绝对地址，Stripe 支付后跳回（`…/wallet/topups/…`）；缺省为 `JABIZ_MAIL_BASE_URL` 主机上的 `/sponsor/` |
| `SPRING_PROFILES_ACTIVE` | 否 | `google` 开启 App 与商家后台的 Google 登录（`application-google.yml`）；`social` 开启 Google、Facebook 与 LINE（`application-social.yml`，Q40）；`apple` 开启这三家与 Apple（`application-apple.yml`，平台 17j）；只开其中一个，见"前端" |
| `JABIZ_OIDC_GOOGLE_CLIENT_ID` / `JABIZ_OIDC_GOOGLE_CLIENT_SECRET` | 开启 Google 时 | Google OAuth 客户端（Web 应用）；密钥只放在环境变量中 |
| `QB_OIDC_REDIRECT_APP` | 开启 Google 时 | App 的回调地址 `https://<主机>/taker/login/oidc`，与 Google 控制台中登记的完全相同 |
| `QB_OIDC_REDIRECT_SPONSOR` | 开启 Google 时 | 商家后台的回调地址 `https://<主机>/sponsor/login/oidc`（Q37），与 Google 控制台中登记的完全相同 |
| `JABIZ_OIDC_FACEBOOK_CLIENT_ID` / `JABIZ_OIDC_FACEBOOK_CLIENT_SECRET` | 开启 `social` 时 | Facebook 应用的编号与密钥（Q40） |
| `JABIZ_OIDC_LINE_CLIENT_ID` / `JABIZ_OIDC_LINE_CLIENT_SECRET` | 开启 `social` 时 | LINE Login 渠道的 Channel ID 与 Channel secret（至少 32 字节，Q40） |
| `JABIZ_OIDC_APPLE_CLIENT_ID` | 开启 `apple` 时 | Apple 的 Services ID（平台 17j） |
| `JABIZ_OIDC_APPLE_TEAM_ID` / `JABIZ_OIDC_APPLE_KEY_ID` | 开启 `apple` 时 | Apple 的团队编号与 Sign in with Apple 密钥的编号（各 10 个字符） |
| `JABIZ_OIDC_APPLE_PRIVATE_KEY` | 开启 `apple` 时 | 该密钥的 `.p8` 文件内容（EC P-256；PEM 的换行可写成 `\n`）；只放在环境变量中 |
| `QB_OIDC_APPLE_FORM_POST` | 开启 `apple` 时 | `https://<主机>/api/auth/oidc/apple/form-post`，与 Services ID 中登记的 Return URL 完全相同 |
| `JABIZ_PUSH_PUBLIC_KEY` / `JABIZ_PUSH_PRIVATE_KEY` | 开启 `push` 时 | 推送通知的 VAPID 密钥对（Base64url，公钥 87 个字符、私钥 43 个字符；见"推送通知"）；私钥只放在环境变量中，**保留副本**：换了密钥对，所有设备都要重新开启推送 |
| `JABIZ_APNS_TEAM_ID` / `JABIZ_APNS_KEY_ID` | 开启 `apns` 时 | Apple 的团队编号与 APNs 密钥的编号（各 10 个字符，平台 17k-b） |
| `JABIZ_APNS_PRIVATE_KEY` | 开启 `apns` 时 | 该密钥的 `.p8` 文件内容（EC P-256；PEM 的换行可写成 `\n`）；只放在环境变量中 |
| `QB_APNS_TOPIC` / `JABIZ_APNS_ENVIRONMENT` | 否 | App 的 bundle ID（缺省 `com.quizbuks.app`）与 APNs 的环境（缺省 `production`；Xcode 直接装的版本用 `sandbox`） |
| `JABIZ_PUSH_SUBJECT` | 开启 `push` 时 | 推送服务联系运营者的地址 `mailto:<地址>`（部署前的检查要求以 `mailto:` 开头） |
| `JABIZ_TRUSTED_PROXIES` | 在代理之后 | 可信代理的地址或网段（逗号分隔），登录记录与限流据此取客户端地址；不得含 `0.0.0.0/0`、`::/0`（启动错误），见"密钥与部署" |

外部服务（Q6a 起 Stripe 为必需；见上节"充值与核对"）：

| 变量 | 必需 | 说明 |
|---|---|---|
| `STRIPE_API_KEY` | 是 | Stripe 密钥，模式须与 `QB_STRIPE_LIVEMODE` 相同（测试模式 `sk_test_…` / `rk_test_…`，建议受限密钥）；每个部署（美国、日本）用本国的 Stripe 账户。本机 compose 未设置时填假的占位（Stripe 不可用） |
| `STRIPE_WEBHOOK_SECRET` | 是 | 账户端点 `/api/inbound/stripe` 的签名密钥（`whsec_…`，至少 32 字符）；缺少即启动失败。本机 compose 未设置时生成占位到 secrets 卷 |
| `QB_STRIPE_PLACEHOLDERS` | 否 | compose 缺省 `true`：测试模式下为未设置的 `STRIPE_API_KEY` 与两个签名密钥填占位（见"充值与核对"中"本机的 compose"）；**服务器上设为 `false`**。镜像单独运行时不填 |
| `QB_STRIPE_LIVEMODE` | 否 | 缺省 `false`（测试模式）；`true` 时须正式密钥、开发入账关闭 |
| `QB_STRIPE_API_VERSION` | 否 | 缺省 `2025-03-31.basil`，须与 Stripe 后台端点的 API 版本相同 |
| `QB_STRIPE_CHECKOUT_TTL` | 否 | 支付页的有效期，缺省 `PT1H`（40 分钟到 23 小时） |
| `QB_STRIPE_SETTLEMENT_CURRENCY` | 否 | Stripe 账户余额的币种（手续费与净额的币种），缺省 `jpy`；收款与退款始终是日元，非日元的结算手续费不自动过账，开待办 |
| `QB_STRIPE_ALLOW_LIVE_WITH_TEST_DATA` | 否 | 缺省 `false`；`true` 时允许在留有测试模式数据的数据库上以正式模式启动（只告警），只在有意为之时设置 |
| `QB_STRIPE_CHECKOUT_URL_PREFIX` | 否 | 支付页地址必须的前缀，缺省 `https://checkout.stripe.com/`（只在开发与端到端测试中改指桩服务；正式模式只接受缺省值）；须为以 `/` 结尾的完整地址 `https://主机[:端口]/…/`（不含用户信息、查询与片段；本机桩 `localhost`、`127.0.0.1`、`[::1]` 可用 `http`） |
| `QB_STRIPE_API_URL` / `QB_STRIPE_API_HOSTS` | 否 | Stripe API 的地址与允许的主机，缺省 `https://api.stripe.com` / `api.stripe.com`（只在开发中改指桩服务） |
| `STRIPE_CONNECT_WEBHOOK_SECRET` | 是（Q6b） | Connect 端点 `/api/inbound/stripe-connect` 的签名密钥（`whsec_…`）；缺少即启动失败。本机 compose 未设置时生成占位到 secrets 卷 |
| `QB_APP_LINK` | 收款时 | App 的地址，Stripe 开通收款账户后跳回（缺省空：开通被拒） |
| `QB_STRIPE_CONNECT_COUNTRY` | 否 | 收款账户的国家，缺省 `JP` |
| `QB_STRIPE_CONNECT_URL_PREFIX` | 否 | 开通链接必须的前缀，缺省 `https://connect.stripe.com/`（只在开发与端到端测试中改指桩服务；正式模式只接受缺省值）；格式同上 |
| `QB_TRANSFER_RUN_CRON` | **不设** | **只给端到端测试**：每日自动转账的时间（六段 cron，UTC），缺省 `0 7 1 * * *`。CI 的 e2e 设为每分钟，好在测试中等到大额转账进入审批。生产中不要设置：每分钟运行会每次收手续费、几分钟内就达到“连续 3 次失败”（本意是 3 天）并多次调用 Stripe；正式模式或正式密钥下设成其他值即启动失败（`TransferScheduleCheck`） |
| `QB_RECONCILE_RUN_CRON` | **不设** | **只给端到端测试**（Q9d）：每日核对的时间（六段 cron，UTC），缺省 `0 37 18 * * *`。CI 的 e2e 设为每分钟，好在测试中等到月末之后的一次核对（分录导出要求它通过）。生产中不要设置：每分钟有差异就每分钟建待办；正式模式或正式密钥下设成其他值即启动失败（`TransferScheduleCheck`） |
| `QB_ANALYTICS_RUN_CRON` | **不设** | **只给端到端测试**（Q9e2）：商家分析任务 `qb.analytics` 的时间（六段 cron，UTC），缺省 `0 */10 * * * *`（每 10 分钟，页面如此注明）。CI 的 e2e 设为每分钟（同时设 `QB_E2E_ENABLED=true`），好在测试中等到答题被统计。这是**隐私控制**（概览是任务的快照，频率决定能把一个答题人的作答定位到多细）：缺省以外的值没有 `QB_E2E_ENABLED=true` 即启动失败，比每分钟更频繁的值一律启动失败，正式模式或正式密钥下设成其他值也启动失败（`TransferScheduleCheck`） |
| `QB_E2E_ENABLED` | **不设** | **只给端到端测试**（Q9e2 评审 M1）：允许改分析任务的时间；缺省 `false`；正式模式或正式密钥下设为 `true` 即启动失败（`TransferScheduleCheck`） |
| `JABIZ_REPORTS_PDF_FONTS` | 否 | PDF（充值收据、月报）中中文与日文的 TrueType 字体文件，逗号分隔、按顺序尝试；镜像已装 IPA Gothic 与 Droid Sans Fallback 并设好（`Dockerfile`），镜像外缺省为空（这些字为 `?`）。设了读不到的文件即启动失败 |
| `ANTHROPIC_API_KEY` | 是（Q8a） | Claude（Anthropic API）的密钥，AI 生成题目；缺少即启动失败。还没有密钥时可设任意占位（如 `not-configured`）：AI 缺省关闭（`qb.ai.enabled`），关闭时什么也不发送；占位被打开后提供方拒绝（401，作业失败）。本机 compose 未设置时填占位 |
| `SHOPIFY_API_KEY` / `SHOPIFY_API_SECRET` | 只在 Shopify 打开时（S1；构建时 `QB_SHOPIFY=on`，`DEPLOY.md`"Shopify 的开关"；2026-12-13 起缺省关闭） | QuizBuks for Shopify 的应用的 Client ID 与 Client secret（Shopify Partner 后台）；会话令牌、webhook 与 Admin API 都用它们，Client ID 也在启动时写进内嵌页供 App Bridge 读取（S4a，平台 17g）（`docs/quizbuks/shopify/S1-install.md`）。缺少即启动失败；还没有 Shopify 应用时设占位（密钥至少 32 个字符），本机 compose 未设置时填占位 |
| `QB_SHOPIFY`（构建参数） | 否 | QuizBuks for Shopify 的开关：`on` 时镜像带 `/shopify/`、`/shopify-app/` 与 `application-shopify.yml` 的全部配置；其余（缺省）一概不带，服务器不需要 Shopify 的密钥。部署 workflow 取 GitHub 变量 `QUIZBUKS_SHOPIFY`（`DEPLOY.md`"Shopify 的开关"） |
| `QB_SHOPIFY_SHOP_URL` | 否 | 店铺 Admin API 的地址形式，缺省 `https://{shop}`（只在测试中改指桩服务） |
| `QB_SHOPIFY_APP_HANDLE` | 否（S3a） | Shopify 应用的 handle（Partner 后台的应用地址中的那一段），用于打开 Shopify 托管的套餐页 `admin.shopify.com/store/<店铺>/charges/<handle>/pricing_plans`；缺省 `quizbuks`。只能是小写字母、数字与 `-`，否则启动失败 |
| `QB_SHOPIFY_PLAN_STARTER` / `_GROWTH` / `_PRO` | 否（S3a） | 套餐在 Partner 后台（Shopify App Pricing）中的名字，缺省 `Starter` / `Growth` / `Pro`（不分大小写）；Shopify 的订阅名对不上任何一个时按免费套餐计并在后台提示。名字不能为空或重复，否则启动失败（`docs/quizbuks/shopify/S3-billing.md`） |
| `QB_SHOPIFY_SUPPORT_EMAIL` | 否（S4a） | QuizBuks for Shopify 的支持邮箱，内嵌页（启动时写入，平台 17g）与公开页面 `/shopify-app/`（构建时写入）都显示它；缺省 `quizbuks@gmail.com`。两处要一致：改了它就以同一值构建镜像（构建时同名环境变量） |
| ~~`VITE_SHOPIFY_API_KEY`~~（构建参数，S4a 起不再使用） | — | 内嵌页的 Client ID 改为启动时由 `SHOPIFY_API_KEY` 写入（平台 17g），一个镜像可用于 staging 与正式两个 Shopify 应用 |
| `QB_ANTHROPIC_API_URL` / `QB_ANTHROPIC_API_HOSTS` | 否 | Anthropic API 的地址与允许的主机，缺省 `https://api.anthropic.com` / `api.anthropic.com`（只在开发与 e2e 中改指本地桩 `tools/quizbuks/claude-stub`） |
| `QB_AI_REQUEST_TIMEOUT` / `QB_AI_MAX_CONCURRENCY` | 否 | 等 Claude 整个回答的最长时间（缺省与上限 `PT2M`；没有回答的尝试按预估计入用量）；全实例同时运行的 AI 作业数，**每种作业各自计**（缺省 4：题目与封面合计至多 8 个同时的调用）。带 PDF 的题目作业每个约占 PDF 合计的 5–6 倍堆（20 MiB 时约 120 MiB）：JVM 堆至少给"512 MiB + 120 MiB × 并发"（缺省约 1 GiB 以上），内存紧张时降低并发或 `QB_AI_PDF_MAX_BYTES` |
| `QB_AI_PDF_MAX_BYTES` / `QB_AI_PDF_MAX_PAGES` | 否 | Q8b：PDF 资料作为文件本身发送给 Claude，每个至多多少字节（缺省 10485760，上限 20 MiB，一次请求合计也至多 20 MiB）、一次请求按至多多少页预留（缺省 100；须放得进模型的上下文窗口，至多约 179 页，否则启动检查 `AiPdfLimitsCheck` 拒绝启动）。服务器不解析 PDF：作业在付费调用前以提供方免费的 `count_tokens` 数同一请求的输入，超过预留（页数上限 × 每页 5 000 加文字）即 `QB_AI_PDF_TOO_LONG`、不发送不计费；请求按页数上限预留月 Token（3 次尝试），降低页数上限可同时进行更多 PDF 请求（`docs/quizbuks/operations.md` §7.8） |

可观测性（OTLP）与单点登录的变量同平台：见 `docs/guide/quickstart.md`。
