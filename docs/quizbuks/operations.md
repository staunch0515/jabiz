# QuizBuks — 生产运维手册（Q10d）

`deploy/quizbuks/README.md` 讲镜像、compose 与各阶段部署后要做的事；本手册是生产环境的操作手册：密钥清单、数据库与备份、首次启动、切换到正式模式、监控、容量与常见故障。
上线前逐条核对 `launch-checklist.md`。计划：`plans/Q10-launch.md` §6。

## 1. 环境变量与密钥

放在部署平台的密钥库（或服务器上不提交的 `deploy/quizbuks/.env`，权限 600）。密钥类的值都用 `openssl rand -base64 48` 生成（Base64、≥ 32 字节）。
"缺少时"一栏写的是**没设置**时发生什么；"轮换"写的是换值的代价。

### 1.1 平台与数据库

| 变量 | 必需 | 来源 | 轮换 | 缺少时 |
|---|---|---|---|---|
| `JABIZ_JWT_SECRET` | 是 | 生成，只放密钥库 | 可以轮换，不必重新登录（平台 D78，`docs/guide/key-rotation.md`）：旧值放进 `JABIZ_JWT_SECRET_PREVIOUS`（逗号分隔），新值设为当前值，滚动重启；旧值在保留期（`jabiz.security.jwt.previous-retention`，缺省 365 天，覆盖旧邮件中的退订链接）之后删去。泄露时立即换且不保留旧值（所有人重新登录） | 启动失败 |
| `JABIZ_INTEGRITY_KEY` | 是 | 生成；**另存离线副本**（与数据库备份分开保管） | 可以轮换（D78）：旧值放进 `JABIZ_INTEGRITY_KEY_PREVIOUS`，**永久保留**（封存块从不重签，旧块要一直能核验）；新的封存块用新密钥。每次轮换后更新离线副本（新旧密钥都在） | 启动失败；丢失 = 已有封存无法核验 |
| `JABIZ_MFA_KEY` | 是 | 生成；**另存离线副本** | 可以轮换（D78）：旧值放进 `JABIZ_MFA_KEY_PREVIOUS`，任务 `jabiz.key-rotation`（每 10 分钟）把 TOTP 密钥重新加密完（输出 `mfaSecrets` 为 0、`more=false`）后删去旧值并重启；用户不必重新绑定。密钥与库一同泄露时全员重新绑定（`SEC_MFA_REENROLL_ALL_REQUEST` / `_APPROVE`，见手册"泄露时"）。每次轮换后更新离线副本 | 启动失败；丢失 = 所有人的二次验证失效 |
| `JABIZ_SEAL_KEY` | 是（Q29） | 生成；**另存离线副本** | 可以轮换（D78）：旧值放进 `JABIZ_SEAL_KEY_PREVIOUS`，任务 `jabiz.key-rotation` 把 `SealedFields` 声明的密封值（发起方邮件服务器的密码、Shopify 折扣码等，F-F14）重新加密完（`sealedValues` 为 0、`more=false`、`unreadable` 为 0）后删去旧值并重启；没有声明的密封值在撤下旧值后解不开。**丢失**（没有旧值可用）时全部发起方要在「邮件服务器」页重新输入密码（在此之前邀请投递失败、平台自己的邮件不受影响）。每次轮换后更新离线副本 | 启动失败（应用声明了 `MailSenderSource`） |
| `JABIZ_BOOTSTRAP_ADMIN_USER` / `_PASSWORD` | 只首次启动 | 运维 | 首个管理员建好后从环境中**删去**（它只在库中没有用户时起作用） | 没有用户时无人能登录 |
| `JABIZ_FILES_LOCAL_ROOT` | 是 | 镜像已设 `/var/lib/jabiz/files`（卷） | — | 启动失败；卷丢失 = 上传的图片、PDF 丢失（备份见 §2.3） |
| `SPRING_R2DBC_URL` / `_USERNAME`、`SPRING_FLYWAY_URL` / `_USER`、`DB_PASSWORD`（或 `SPRING_R2DBC_PASSWORD` / `SPRING_FLYWAY_PASSWORD`） | 是 | 数据库 | 换密码：先在库中加新密码可用的窗口（`ALTER ROLE`），改环境变量、滚动重启 | 连不上库，启动失败 |
| `JABIZ_ERASURE_DATASOURCE_URL` / `_USERNAME` / `_PASSWORD` | 开启账号删除时（平台 17i：账号删除的申请入口 `account-deletion`）；否则可不设 | `deploy/quizbuks/server/create-maintenance-login.sh <库名>` 的输出（`DEPLOY.md`"1a"）：**R2DBC** URL（`r2dbc:postgresql://…`，与 `SPRING_R2DBC_URL` 相同，**不是** Flyway 的 JDBC URL）与一个单独的维护登录（属于角色 `jabiz_maintenance`；应用自己的登录绝不能属于它） | 再运行一次脚本即给同一登录换新密码，改 `.env` 后重新部署 | 不设：抹除账号照常完成，个人信息的清除 422 `ERASURE_PURGE_UNAVAILABLE`，有入口开启账号删除时启动失败。写成 JDBC 格式：启动失败，检查报一行 `ERASURE \| jabiz.erasure.datasource.url`（平台 17q 之前是一大段堆栈，部署回滚） |
| `QB_APP_ACCOUNT_DELETION` / `QB_SPONSOR_ACCOUNT_DELETION` | 学者的设为 `true` 是上架 App Store 与 Google Play 的前提（Q71）；发起方的可选（Q72） | 设为 `true` 即开启该入口的账号删除：App 与发起方页面的账户页出现"删除账号"，学者另有不装 App 的申请页 `/taker/delete-account` | — | 缺省 `false`：没有删除入口。开启而没有上一行的维护连接：启动失败 |
| `QB_SPONSOR_ACCOUNT_DELETION_COOLING_OFF` | 否 | 发起方申请删除后可以撤回的时间（17zz41，平台 D88；画板 S38「30 天」），ISO-8601 时长，缺省 `P30D`；学者用平台的全局值（`JABIZ_SECURITY_ACCOUNT_DELETION_COOLING_OFF`，缺省 14 天） | 改后重新部署；已有的申请不变（到期时间在申请时算定） | 不大于 0 或超过 365 天：启动失败（`SECURITY`）。发起方删除未开启时只是启动警告 |
| `JABIZ_GEOIP_DATABASE` | 正式模式必需（F-S11） | IP 地址库文件的路径（DB-IP "IP to Country Lite" 的 CSV，可为 `.gz`；服务器上放在卷 `geoip`，`/var/lib/jabiz/geoip/…`，§7.24） | 每月换文件（同一路径覆盖即可，平台一分钟内读入新文件，无需重启；新文件读不懂即继续用旧的） | 正式模式下启动失败（`QUIZBUKS \| jabiz.geoip.database`），其他模式警告：所有地址查不到、按 `qb.region.unknown-ip-country`（缺省中国大陆）处理，含境外视频的发布谁也不能答。设了而读不了：启动失败（`GEOIP`）。文件旧于 `JABIZ_GEOIP_MAX_AGE`（缺省 45 天）：启动检查与每日检查告警 |
| `JABIZ_TRUSTED_PROXIES` | 在代理之后必需 | 代理的地址或网段 | 代理变化时 | 登录记录的 IP 都是代理的；入站 Webhook 按地址的限流把 Stripe 全部投递算成一个客户端（每分钟 120 次） |
| `JABIZ_REPORTS_PDF_FONTS` | 镜像已设 | 镜像中的 IPA Gothic、Droid Sans Fallback | — | 镜像外运行时收据与月报的中日文为 `?`；设了读不到的文件即启动失败 |
| `LOGGING_STRUCTURED_FORMAT_CONSOLE` | 建议 `ecs` | — | — | 文本日志 |
| `JABIZ_STORAGE_WRITE_BATCHING_ENABLED` | **不设** | — | — | 缺省 `true`：平台在事务中缓冲写入（决策 D46，16p-2）。应急开关：只在怀疑写缓冲有缺陷时设 `false` 并重启，行为与保证不变，热门发布的容量约降 30 %（`perf/Q10a-load-test.md` §11） |
| `QB_ADMIN_ROLES` | 否 | 缺省 `ADMIN,QB_ADMIN_SUPER,QB_ADMIN_CONTENT,QB_ADMIN_FINANCE,FIRST_LAUNCH_PENDING` | — | 用缺省（含首发的待命角色 `FIRST_LAUNCH_PENDING`：没有权限、要求二次验证，首发配置建的账号凭它登录并绑定二次验证；首发建立它之前启动检查警告"role FIRST_LAUNCH_PENDING does not exist (yet)"，可忽略）。**永远不要**加 `*`、`QB_TAKER`、`QB_SPONSOR`（自己注册的人会进入平台管理系统）。启动检查只在相应入口开放注册时拒绝（`SignInEntries`）：`*` 在 App 或发起方任一入口开放注册时、`QB_TAKER` 在 App 开放注册时（`QB_APP_SELF_REGISTRATION`）、`QB_SPONSOR` 在发起方开放注册时（`QB_SPONSOR_SELF_REGISTRATION`）启动失败；关掉注册后不再拦，但仍不要这样配置。也不得含测试的 `QB_E2E_*`（正式模式下启动失败） |
| `QB_SESSION_IDLE_TIMEOUT` | 否 | 缺省 `PT24H`：平台管理系统、发起方页面、运营商管理系统与 Shopify 内嵌页闲置多久后需要重新登录（需求方 2026-11-21；App 不因闲置锁定，不受它影响） | — | 用缺省。四个入口共用这一个变量。**不能为 `0`**（平台管理系统的入口必须闲置锁定，`SignInEntries` 启动错误）、**不能短于访问令牌的有效期**（15 分钟，`SessionChecks` 启动错误）；改它时同时看 `QB_SESSION_REFRESH_TOKEN_TTL` |
| `QB_SESSION_REFRESH_TOKEN_TTL` | 否 | 缺省 `P2D`：上述四个入口的刷新令牌自最后一次刷新起的有效期 | — | 须不短于访问令牌（15 分钟）加闲置时长，否则闲置的会话提前结束：启动检查 `QUIZBUKS \| jabiz.security.entries.<入口>.session.refresh-token-ttl` 警告（`identity.SessionLengthCheck`）；至多 90 天（平台） |
| `QB_APP_SELF_REGISTRATION` / `QB_SPONSOR_SELF_REGISTRATION` | 否 | 缺省 `true` | — | — |
| `QB_APP_EMAIL_LINK` | 否 | 缺省 `true` | — | App 以邮件中的链接登录（Q15 的分享链接，平台 D54）；关掉后分享页仍显示，但只能用密码登录 |
| `QB_APP_UNIFIED_SIGN_IN` | 否 | 缺省 `true` | — | App 的登录与注册是同一个"继续"（Q113f-2，平台 D84）：寄链接、同一步可改用密码，新地址在链接处填名字开户，App 不接受口令注册。须同时开启 `QB_APP_EMAIL_LINK`（否则启动失败）；设为 `false` 即回到登录与注册两个标签 |
| `QB_SIGNIN_VIDEO_ZH` / `QB_SIGNIN_VIDEO_JA` / `QB_SIGNIN_VIDEO_EN`、`QB_SIGNIN_VIDEO_SECONDS` | 否 | 学者登录页的说明视频「看视频：怎么注册和登录」（v285 画板 ㉞ ㉞b ㉞g ㉟ ㉞h ㉞i），每种界面语言一个 https 地址：视频文件（`.mp4` / `.webm` / `.mov`，字幕烧进画面）、YouTube 或 Vimeo；时长（秒）缺省 `105`，即入口行的「1 分 45 秒」。写进 `/taker` 入口页的 `<meta>`（平台 17g 的 `index-values`） | 换视频时改地址并重新部署（或重启） | 缺省 `none`：该语言的登录页没有入口行（不放点开是空的播放器）。地址不是 https 或不是上述三种：同样不显示 |
| `JABIZ_PUBLIC_ENABLED` | 否 | 缺省 `true`（Q7b） | — | 设 `false` 时 `/api/public/**` 一律 404：帮助中心与条款、隐私政策页（App 与发起方页面，也给未登录的人看）都打不开。只有四个公开模板 `qb.public.*`（已发布的法律文本版本与已发布的 FAQ），没有公开的文件；按客户端地址限流（平台缺省每分钟 300 次），结果缓存 5 分钟 |

- `JABIZ_WEB_ENVIRONMENT`（平台 16zd）：页面上的系统标志。只有正式环境设 `production`；其他值（`staging`、`local`，不设即 `test`）让 App、发起方页面与平台管理系统的
  **每一页**（含登录页）顶部显示警示色横条 "<环境名> · 测试环境，不是正式版"、标题前加 `[<环境名>]`。设置来自各环境的 `.env`（`deploy/quizbuks/DEPLOY.md`），
  deploy workflow 部署前检查 production 有这一行、staging 没有写 production。

### 1.2 邮件与登录

| 变量 | 必需 | 来源 | 轮换 | 缺少时 |
|---|---|---|---|---|
| `JABIZ_MAIL_ENABLED` | 是（`true`） | — | — | 邮件只记为 `SKIPPED`：注册的人永远不能验证邮箱、找回密码不可用（启动告警） |
| `JABIZ_MAIL_FROM` | 是 | 发件域（配好 SPF / DKIM / DMARC） | — | 邮件发不出 |
| `JABIZ_MAIL_BASE_URL` | 是 | 主机根地址 `https://<主机>`（不带 `/admin`） | 换域名时 | 邮件中的链接错误；也是发起方页面地址的缺省来源 |
| `SPRING_MAIL_HOST` / `_PORT` / `_USERNAME` / `_PASSWORD` | 是 | 邮件服务商（SMTP） | 按服务商；改环境变量、重启 | 投递失败 |
| `SPRING_PROFILES_ACTIVE` | 否 | `google` 开启 App 与发起方页面的 Google 登录，`social` 开启 Google、Facebook 与 LINE（Q40），`apple` 开启这三家与 Apple（平台 17j），只开一个。**绝不能含 `dev`**（`dev` 的签名密钥与操作人请求头是公开的） | — | 无 Google 登录 |
| `JABIZ_OIDC_GOOGLE_CLIENT_ID` / `_CLIENT_SECRET` | 开 Google 时 | Google Cloud 控制台 | 在控制台建新密钥、改环境变量、重启、删旧密钥 | Google 登录启动失败 |
| `JABIZ_OIDC_FACEBOOK_CLIENT_ID` / `_CLIENT_SECRET` | 开 `social` 时 | Meta for Developers | 在控制台重置应用密钥、改环境变量、重启（重置即旧密钥失效，换的那一刻 Facebook 登录失败） | 启动失败 |
| `JABIZ_OIDC_LINE_CLIENT_ID` / `_CLIENT_SECRET` | 开 `social` 时 | LINE Developers | 在控制台签发新 Channel secret、改环境变量、重启（旧的立即失效；它也是 ID 令牌的签名密钥） | 启动失败（不足 32 字节同样） |
| `JABIZ_OIDC_APPLE_CLIENT_ID` / `_TEAM_ID` / `_KEY_ID` / `_PRIVATE_KEY` | 开 `apple` 时 | Apple Developer（Services ID；Keys 中勾选 Sign in with Apple 的密钥，`.p8` 只能下载一次） | 建一把新密钥、改 `_KEY_ID` 与 `_PRIVATE_KEY`、重启，确认 Apple 登录可用后撤销旧密钥（客户端密钥由平台每小时以它签出，换的那一刻不中断） | 部署前的检查停止部署；格式不对即启动失败 |
| `QB_OIDC_APPLE_FORM_POST` | 开 `apple` 时 | `https://<主机>/api/auth/oidc/apple/form-post`（与 Services ID 的 Return URL 完全相同） | 换域名时（Apple 中同时改） | Apple 拒绝回传 |
| `JABIZ_PUSH_PUBLIC_KEY` / `_PRIVATE_KEY` / `_SUBJECT` | 开 `push` 时（平台 17k） | 生成一次（README"推送通知"）；私钥**另存离线副本** | 不要换：换了密钥对，学者在各设备上要重新开启推送（旧订阅随之失效） | 部署前的检查停止部署；两把不是一对即启动失败 |
| `JABIZ_APNS_TEAM_ID` / `_KEY_ID` / `_PRIVATE_KEY` | 开 `apns` 时（平台 17k-b） | Apple Developer 的 Keys（勾选 APNs 的密钥，`.p8` 只能下载一次） | 建一把新密钥、改 `_KEY_ID` 与 `_PRIVATE_KEY`、重启，确认 iPhone 收到推送后撤销旧密钥（设备令牌不受影响） | 部署前的检查停止部署；格式不对即启动失败；Apple 拒绝令牌时只记警告、推送稍后重试 |
| `QB_OIDC_REDIRECT_APP` | 开 Google 时 | `https://<主机>/taker/login/oidc`（与控制台登记的完全相同；Q30 之前没有 `/taker`） | 换域名时 | Google 拒绝回调 |
| `QB_OIDC_REDIRECT_SPONSOR` | 开 Google 时 | `https://<主机>/sponsor/login/oidc`（Q37；与控制台登记的完全相同） | 换域名时 | Google 拒绝回调；缺少即不能启动 |
| `JABIZ_WEB_ROOT_REDIRECT` | 否 | 裸域名转到的路径，缺省 `/biz/`（招商网站，Q30）；`QB_APP_LINK` 须以 `/taker/` 结尾 | — | 裸域名打开招商站 |
| `JABIZ_SECURITY_MFA_ADMINISTRATION` | **不设** | — | — | 缺省 `true`：管理操作要求二次验证。`false` 只给本机演示、e2e 与 Stripe 测试模式的本机运行 |

**应用的邮件**（Q7a，`plans/Q7-messages-legal.md` D-Q7-1）：除注册、验证、找回密码与入驻结果外，QuizBuks 在以下事件后发信（都由事件的消费者以系统身份发出，不在答题与支付的提交路径上）：

| 收件人 | 邮件（模板） | 可退订 |
|---|---|---|
| 学者 | 转账已发出 `qb.transfer.sent`、转账失败 `qb.transfer.failed`（只在转账仍是该状态时发）、收款账户需补资料 `qb.payout.action-needed`（每人 24 小时内至多一封） | 否 |
| 发起方 | 充值到账 `qb.topup.paid`、发布通过 / 驳回 / 被下架 `qb.publication.approved` / `.rejected` / `.taken-down` | 否 |
| 发起方 | 有学者等你确认领奖 `qb.prize-claim.waiting`（学者以印出的码申领、待发起方确认时）、有新对话 `qb.conversation.new`（学者开启或重开对话时）：每个发起方每种每小时至多一封，小时内的再次发生记为待发（`qb_mail_notice`），由每 10 分钟的任务 `qb.mail-waiting-due`（`quizbuks.mail.waiting-due-cron`，缺省 `0 */10 * * * *`，UTC）在小时过后仍有待确认的申领或学者最后发言的未关闭对话时补发（Q119v） | 是（同下） |
| 发起方 | 发布预算不足 `qb.publication.funds-short`（每个发起方 24 小时内至多一封，列出当时全部预算不足的发布；窗口内的再次不足记为待发，由每小时 11 分的任务 `qb.mail-funds-short-due` 在窗口过后仍不足时补发）、发布已结束 `qb.publication.ended`（下架后或发起方被封禁时不发） | 是（邮件中的链接，或发起方页面"账户 → 邮件"） |

邮件中的时刻按日本时间、标为 `JST`（取自 `jabiz.fiscal-year-zone`）。`JABIZ_MAIL_ENABLED` 未开时这些邮件同样只记为 `SKIPPED`（`sys_mail_message` / `sys_mail_attempt`），不会补发。事件太晚才被消费（投递积压、或新消费者收到历史事件）时不发信：通知（可退订的两种）超过 3 天、事务邮件（转账、收款账户、充值、发布的审核结果与下架）超过 14 天（`NotificationMails.MAX_AGE` / `TRANSACTIONAL_MAX_AGE`）。补发任务的时间可以 `quizbuks.mail.funds-short-due-cron`（Spring 的六段 cron，缺省 `0 11 * * * *`，UTC）改；它只读待发的行（`qb_mail_notice` 的部分索引）。

**退订链接**：可退订邮件中的退订链接由平台生成，指向邮件所属入口自己的前端（平台 D52 第 3 条，`jabiz.mail.unsubscribe-paths`）：发起方的两种通知（`.entries("sponsor")`）指向 `/sponsor/mail/unsubscribe`，欢迎邮件（`.entries("app")`）指向 `/mail/unsubscribe`，两个 SPA 都挂载平台的退订页（无需登录：链接中的令牌即凭证）。学者与发起方因此不需要打开 `/admin/`；平台管理系统的旧页 `/admin/mail/unsubscribe` 保留，此前发出的链接照常有效（`/admin/` 是否对外开放只取决于管理员从哪里登录）。

### 1.3 Stripe 与资金（`deploy/quizbuks/README.md`"充值与核对""收款账户与自动转账"）

| 变量 | 必需 | 来源 | 轮换 | 缺少时 |
|---|---|---|---|---|
| `STRIPE_API_KEY` | 是 | Stripe Dashboard → 开发者 → API 密钥：**受限密钥**（`rk_live_…`），只开 Checkout Sessions 写、PaymentIntents 读、Transfers 读写、Accounts 与 Account Links 写 | 在 Stripe Dashboard "滚动"受限密钥（可设旧密钥的过期时间），改环境变量、重启，再让旧密钥过期。泄露时立即滚动 | 启动失败（模式不符也失败，`StripeModeCheck`） |
| `STRIPE_WEBHOOK_SECRET` | 是 | 账户端点 `/api/inbound/stripe` 的签名密钥 | 在 Stripe Dashboard 滚动：新旧同时有效一段时间，期间配 `JABIZ_INBOUNDWEBHOOKS_PROVIDERS_STRIPE_SECRETS_0`（新）与 `_1`（旧），过期后删旧的 | 启动失败 |
| `STRIPE_CONNECT_WEBHOOK_SECRET` | 是 | Connect 端点 `/api/inbound/stripe-connect` 的签名密钥 | 同上，但提供方的名字带连字符（`stripe-connect`），环境变量写不出这个键：滚动期间以 `SPRING_APPLICATION_JSON='{"jabiz":{"inbound-webhooks":{"providers":{"stripe-connect":{"secrets":["<新>","<旧>"]}}}}}'` 配两个（同样只放在密钥库），过期后删去 | 启动失败 |
| `QB_STRIPE_LIVEMODE` | 正式时 `true` | — | — | 测试模式 |
| `QB_STRIPE_API_VERSION` | 否 | 缺省 `2025-03-31.basil`，**与两个端点的 API 版本相同** | 升级版本是代码改动（字段可能变化），不是运维操作 | — |
| `QB_SPONSOR_LINK` | 否（建议设） | `https://<主机>/sponsor/`；不设时取 `JABIZ_MAIL_BASE_URL` 的 `/sponsor/`（§1.2） | 换域名时 | 用 `JABIZ_MAIL_BASE_URL` + `/sponsor/`；两者都没有时充值一律被拒（启动告警） |
| `QB_APP_LINK` | 是 | `https://<主机>/`（没有缺省来源） | 换域名时 | 开通收款账户一律被拒（启动告警） |
| `QB_STRIPE_CONNECT_COUNTRY` | 否 | 缺省 `JP` | — | — |
| `QB_STRIPE_SETTLEMENT_CURRENCY` | 否 | 缺省 `jpy`，与 Stripe 账户的结算币种相同 | — | — |
| `QB_STRIPE_CHECKOUT_TTL` | 否 | 缺省 `PT1H` | — | — |
| `QB_STRIPE_PLACEHOLDERS` | 服务器上 `false` | compose 缺省 `true`（只在测试模式填占位） | — | 用本仓库 compose 而没设 `false` 时，测试模式缺的密钥被填成占位（告警）而不是启动失败 |
| `QB_STRIPE_ALLOW_LIVE_WITH_TEST_DATA` | **不设** | — | — | 缺省 `false`：库中有测试数据时正式模式启动失败（§4） |
| `ANTHROPIC_API_KEY` | 是（Q8a；Q8b 的封面与 PDF 资料同一把） | Anthropic Console → API Keys：为本部署新建的密钥（建议单独的工作区，在 Console 设工作区的月支出上限作为最后一道防线） | Console 新建密钥、改环境变量、重启，再删除旧密钥。泄露时立即删除，并先以受控变更关闭 `qb.ai.enabled` | 启动失败（EXTERNAL）；没有密钥时设占位，AI 保持关闭 |
| `SHOPIFY_API_KEY` / `SHOPIFY_API_SECRET` | 只在 Shopify 打开时（S1，QuizBuks for Shopify；2026-12-13 起缺省关闭：镜像以 `QB_SHOPIFY=on` 构建时才需要，GitHub 变量 `QUIZBUKS_SHOPIFY`，`DEPLOY.md`"Shopify 的开关"） | Shopify Partner → 应用 → 客户端凭据（Client ID / Client secret）；staging 与正式各用自己的应用 | 在 Partner Dashboard 轮换密钥：新密钥生效后会话令牌与 webhook 都以它签名，先改环境变量并重启（平台的提供方与入站 webhook 都只认一把，S1 不支持两把并存，轮换时有短暂的拒绝） | 启动失败（SECURITY / INBOUND）；关着时不需要、也不读 |

### 1.3a 银行转账充值（Q13a，`plans/Q13-bank-transfer.md`）

不需要环境变量。开启的步骤（都在平台管理系统，四眼）：

1. 新版本部署后运行一次 `QB_SETUP`：给角色加上 `qb.topup.bank.record` / `qb.topup.bank.approve`，并提出审批规则 `qb.topup-bank.review` 与新的受控参数；**另一位管理员发布这些提议**（审批规则生效之前，财务登记一律被拒 `QB_TOPUP_BANK_NO_REVIEW`）。
2. 以受控变更设收款账户：`qb.bank.receiving.bank`、`.branch`（名称带代码）、`.account-type`、`.account-number`、`.account-holder`（片假名），以及 `qb.topup.bank.min` / `max`。五项都设了之前，发起方的银行转账充值一律被拒（`QB_TOPUP_BANK_UNAVAILABLE`）。
3. 日常：发起方报告汇款后财务会收到待办；在平台管理系统"银行转账充值"中对照银行流水登记实收、到账日与流水号；另一位管理员（内容或财务）在同一页审批后才入账。登记人不能审批自己的登记。驳回会回到登记前的状态，可重新登记。
4. 30 天没有到账的申请由每日任务（19:23 UTC）置为过期；之后才到的钱仍可在"已过期"的申请上登记。

### 1.3b 自动转账的开启与"立即转账"（Q14）

自动转账缺省关闭。开启：以受控变更设 `qb.transfer.enabled = true`（以及门槛、手续费、审核额），另一位管理员发布。
收款人须已在 App 中开通 Stripe 收款账户并为 `ENABLED`。平台管理系统用户页的"收款状态"给出此刻不转的原因（开关关闭、没有账户、账户未启用、低于门槛、暂停等）；
持有 `qb.transfer.now` 的财务可以"立即转账"（同样的检查，不能转给自己；超过审核额的由每日任务提出审批）。

### 1.3c 银行提现（Q13b）

不需要环境变量。开启：部署后运行 `QB_SETUP`（财务角色加 `qb.payout.bank.reveal` / `qb.withdrawal.pay`，并提出 `qb.withdrawal.bank.enabled` / `.fee` / `.cooldown-hours`），另一位管理员发布；
再以受控变更设 `qb.withdrawal.bank.enabled = true` 与手续费。转账审核规则 `qb.transfer.review` 须生效（每笔银行提现都要审核）。

日常：学者申请后，持有 `qb.payout.review` 的财务（不是本人）在转账审核中批准；批准后有"请打款"待办。在平台管理系统"银行提现"中点"显示账号"（每次记录），
在网银中打款，再点"已打款"填流水日与流水号；被银行退回时点"退回"填原因，Kudos 回到学者余额。**不要**在库中改状态。

### 1.4 只给测试的开关（生产不设）

正式模式（或正式密钥）下设了即**启动失败**的：

| 开关 | 用途 | 由谁拒绝 |
|---|---|---|
| `QB_TRANSFER_RUN_CRON`、`QB_RECONCILE_RUN_CRON` | e2e 与 Stripe 测试模式：每分钟转账、每分钟核对 | `TransferScheduleCheck` |
| `QB_ANALYTICS_RUN_CRON` | e2e：每分钟运行发起方分析（Q9e2）。**隐私控制**：概览是任务的快照，频率决定能把一个学者的作答定位到多细；缺省（每 10 分钟）以外的值**任何环境**都要同时设 `QB_E2E_ENABLED=true`，否则启动失败；**比每分钟更频繁的值一律拒绝**（评审 M1） | `TransferScheduleCheck` |
| `QB_DISTRIBUTION_MONTHLY_CRON` / `QB_DISTRIBUTION_FINAL_CRON` | 配送费的月度结算（缺省每月 2 日 00:37）与结束结算（缺省每天 03:07），按 `jabiz.fiscal-year-zone`（F-M6，§7.48）。e2e 把结束结算设为每分钟（`'45 * * * * *'`）；项都可重复运行，更频繁只是多读几次 | — |
| `QB_EXPOSURE_MONTHLY_CRON` / `QB_EXPOSURE_FINAL_CRON` / `QB_EXPOSURE_LOW_CRON` | 曝光费的月度结算（缺省每月 2 日 00:47）、结束结算（缺省每天 03:12）与"即将用完"的提醒（缺省每 10 分钟），月度与结束按 `jabiz.fiscal-year-zone`（F-M8，§7.54）；项都可重复运行 | — |
| `QB_E2E_ENABLED`（`quizbuks.e2e.enabled`） | e2e 的开关（Q9e2 评审 M1）：允许改分析任务的时间；正式模式或正式密钥下设了即启动失败 | `TransferScheduleCheck` |
| `QB_ADMIN_ROLES` 中的 `QB_E2E_*` | e2e 的无二次验证的测试角色 | `TransferScheduleCheck` |
| 开发入账 `quizbuks.wallet.dev-credit.enabled`（`dev` 配置开启） | 不付款给发起方钱包入账 | `StripeModeCheck` |
| `QB_STRIPE_CHECKOUT_URL_PREFIX` / `QB_STRIPE_CONNECT_URL_PREFIX` 不是 Stripe 的地址 | 指向本地桩 | `StripeSettings` / `PayoutSettings`（启动检查） |

不会被拒、但生产**绝不能**设的：`JABIZ_MAIL_SENDERS_TRUST_ALL_FOR_TESTS=true`（e2e：接受本机上任何端口与证书的发起方邮件服务器；非 dev 启动告警，Q29）、`JABIZ_SECURITY_MFA_ADMINISTRATION=false`、`JABIZ_SECURITY_SIGN_UP_RATE_LIMIT_PER_ADDRESS`（e2e 放宽的注册限流）、`JABIZ_SECURITY_SIGN_IN_RATE_LIMIT_PER_USER_ADDRESS` / `JABIZ_SECURITY_SIGN_IN_RATE_LIMIT_USER_BURST`（e2e 放宽的登录限流）、`QB_STRIPE_API_URL` / `QB_STRIPE_API_HOSTS`（指向桩）、`SPRING_PROFILES_ACTIVE` 含 `dev`、`QB_STM_PUBLISHER` / `QB_DEMO_PUBLISHER` 等演示与测试的角色。上线检查清单逐项核对。

### 1.5 可观测性

| 变量 | 说明 |
|---|---|
| `MANAGEMENT_OPENTELEMETRY_TRACING_EXPORT_OTLP_ENDPOINT` | 追踪（如 `http://otel-collector:4318/v1/traces`） |
| `MANAGEMENT_OTLP_METRICS_EXPORT_ENABLED=true`、`MANAGEMENT_OTLP_METRICS_EXPORT_URL` | 指标（`…/v1/metrics`） |
| `MANAGEMENT_OPENTELEMETRY_LOGGING_EXPORT_OTLP_ENDPOINT` | 日志 |
| `COMPOSE_PROFILES=observability` | 启动本环境的 LGTM（`deploy/quizbuks/server/compose.yaml` 的 `lgtm`）；上面三项即 `http://lgtm:4318/v1/traces`、`…/v1/metrics`、`…/v1/logs` |
| `JABIZ_ALERT_EMAIL`、`GF_SMTP_ENABLED=true`、`GF_SMTP_HOST`、`GF_SMTP_USER`、`GF_SMTP_PASSWORD`、`GF_SMTP_FROM_ADDRESS` | 告警的收件人（值班的人，几个以 `;` 分隔）与 Grafana 发信用的 SMTP（§5） |
| `JABIZ_ALERT_*` 的阈值 | 缺省见 compose（平台 13 §7）；QuizBuks 的 `JABIZ_ALERT_QB_AI_HELD_MAX`（§5"AI 作业暂停"）、`JABIZ_ALERT_QB_HELP_COST_PERCENT`（§5“AI 费用接近美元阈值”）、`JABIZ_ALERT_QB_HELP_USAGE_PERCENT`（§5"AI 问题解答的用量"，缺省 80）、`JABIZ_ALERT_QB_AI_EXPIRE_ITEMS_MAX`（§5"AI 额度到期的项数"，缺省 1000） |
| `QB_GRAFANA_PORT` | Grafana 在服务器 `127.0.0.1` 上的端口（缺省 3000；staging 与 production 在同一台服务器上时各用一个），经 SSH 隧道访问 |

遥测缺省不外发、只经 OTLP 推送；**不开放**匿名的指标端点（应用端口上的 `/actuator/metrics` 不要暴露，平台 13）。

## 2. 数据库

### 2.1 规格

- PostgreSQL 16，与应用分开的主机（或托管服务），SSD。起步建议 4 vCPU / 16 GB / 100 GB，按增长调整：每次答题约写会话一行、分录一笔（3 行）、审计若干行；只追加表（审计、分录、时态版本）不删。
- 应用的连接池缺省 10（`spring.r2dbc.pool.max-size`）、准入 `max-active` 为其一半；`max_connections` ≥ 实例数 × 池 + 迁移、备份与运维的余量（如 2 实例 → 至少 40）。
- 压测的结论（`perf/Q10a-load-test.md` §7 第 3 条）：每条语句约 0.8 ms 的往返决定热门发布的容量，**数据库与应用之间的网络往返越短越好**（同一可用区）；独立部署时每条语句多 0.1–0.3 ms，容量约降 10–20 %。
- 参数起点：`shared_buffers` 约内存的 25 %、`effective_cache_size` 约 70 %、`work_mem` 16–32 MB、`random_page_cost 1.1`、`track_io_timing on`；`idle_in_transaction_session_timeout` 不要短于分录导出允许的事务（`quizbuks.journal.max-open-transaction`）。

### 2.2 `pg_stat_statements`

```sql
-- postgresql.conf：shared_preload_libraries = 'pg_stat_statements'（需要重启），pg_stat_statements.track = top
CREATE EXTENSION IF NOT EXISTS pg_stat_statements;   -- 在 quizbuks 库中
SELECT calls, round(mean_exec_time::numeric, 2) AS ms, rows, left(query, 120)
FROM pg_stat_statements ORDER BY total_exec_time DESC LIMIT 20;
```

用来看最耗时的语句与新版本上线后的变化；压测工具 `loadTest` 可选地读取它（只重置应用库）。每次大版本上线后看一次，与上线前比较。

### 2.3 备份与时间点恢复

**配置与操作见 `deploy/quizbuks/DEPLOY.md`"备份"（pgBackRest + Cloudflare R2，WAL 归档；上传文件 restic；死人开关）。** 下面只是要求：

- **连续归档 + 定期基础备份**：WAL 归档（`archive_mode on`，用 pgBackRest、WAL-G，或托管服务的时间点恢复），基础备份每天一次，保留至少 14 天的时间点恢复窗口；另按会计要求保留月末的全量备份（凭证与分录是 10 年，L-4）。
- **一起备份的**：上传文件卷（`/var/lib/jabiz/files`：与库同一时刻的快照或每日同步）、`JABIZ_INTEGRITY_KEY`、`JABIZ_MFA_KEY` 与 `JABIZ_SEAL_KEY` 的离线副本（**不与备份放在一起**：拿到备份的人不应同时拿到密钥）。生成的文件（导出 CSV、收据 PDF）在库中（`sys_generated_file`、`sys_document_run`），随库备份。
- 备份加密、异地（另一区域或账户）、只追加或带对象锁，防误删与勒索。
- 监控：最近一次成功的基础备份与 WAL 归档的延迟（§5）。
- **采用的做法**（需求方 2026-11-07 决定）：pgBackRest + Cloudflare R2（两个仓库：14 天时间点恢复、月末全量 10 年，都由 pgBackRest 加密），上传文件以 restic 每小时备份到同一个桶；
  失败发邮件给值班，另可接死人开关服务。设置、首次启用、回退与恢复演练的步骤见 `deploy/quizbuks/DEPLOY.md`"备份的做法"。

### 2.4 恢复演练（每季度，上线前一次）

在**隔离的环境**中做（不能连 Stripe 正式环境、不能发邮件，否则恢复出的实例会转账、发信）。第 2、3 步由平台的脚本 `tools/ops/restore-drill.sh` 完成（平台 13 §8：
应用以核对模式启动一次，邮件、推送、定时任务、事件投递与外部作业一律关闭，只监听本机回环地址，核对完即停止，并写出演练记录）。

1. 选一个时刻 T（如昨天 12:00 UTC），按 `deploy/quizbuks/DEPLOY.md`"备份"中的"C. 恢复演练"把备份恢复到新的 PostgreSQL 实例（时间点恢复到 T），文件卷恢复到同一时刻；记录用时。
   恢复命令可以交给脚本计时（`DRILL_RESTORE_COMMAND`，即 DEPLOY.md"C. 恢复演练"中的 pgBackRest 恢复命令）。
2. 准备副本的设置文件 `DRILL_ENV_FILE`：指向恢复的库（`SPRING_R2DBC_*`、`SPRING_FLYWAY_*`）与恢复的文件目录（`JABIZ_FILES_LOCAL_ROOT`）；
   `JABIZ_JWT_SECRET`、`JABIZ_INTEGRITY_KEY`、`JABIZ_MFA_KEY`、`JABIZ_SEAL_KEY` 用生产的值（从离线副本取）；让副本远离线上服务：`QB_STRIPE_LIVEMODE=false`、
   `STRIPE_API_KEY=sk_test_restore_drill`、两个签名密钥随机生成、`JABIZ_MAIL_ENABLED=false`（正式数据在测试模式下启动不被拒绝；反过来"正式模式 + 测试数据"才被拒）。
   `DRILL_DOCKER_ARGS` 给出只通向恢复的库的内部网络（网络上禁止对外连接）。
3. 以生产同版本的镜像运行脚本；**上线前的那一次加 `DRILL_ROTATE=true`**（在同一副本上演练密钥轮换：新密钥 + 生产密钥作旧密钥并重新加密到底，再以新密钥单独核对；D78，`docs/guide/key-rotation.md`）：

   ```sh
   DRILL_TARGET_TIME=2026-11-06T12:00:00Z DRILL_ENV_FILE=drill.env \
   DRILL_IMAGE=ghcr.io/staunch0515/jabiz-quizbuks:<生产的提交> DRILL_DOCKER_ARGS="--network drill-internal" \
   DRILL_TEMPLATES=qb.admin.verify-unbalanced-periods,qb.admin.verify-overdrawn-wallets,qb.system.recon-totals \
   DRILL_ROTATE=true tools/ops/restore-drill.sh
   ```

   平台的核对：启动检查通过、最后的操作不晚于 T（恢复点）、`INTEGRITY_VERIFY`（`JABIZ_INTEGRITY_KEY` 正确）、每个二次验证能解开（`JABIZ_MFA_KEY` 正确）、
   声明的密封值能解开（`JABIZ_SEAL_KEY` 正确，F-F14）、每个登记的文件都在（文件卷与库一致）。QuizBuks 自己的核对是 `DRILL_TEMPLATES` 中的模板，**只在有问题时返回行**：

   | 模板 | 返回的行 |
   |---|---|
   | `qb.admin.verify-unbalanced-periods` | 借贷不相等的月份（按记账时间，UTC） |
   | `qb.admin.verify-overdrawn-wallets` | 账本中余额为负的钱包（2110、2120、2130、2160 按对象） |
   | `qb.system.recon-totals` | 2110 合计与发起方钱包余额合计之差（`TOTAL_2110`）、2160 与现金账户（`TOTAL_2160`）、账本合计不为 0（`LEDGER_ZERO`）；与每日核对的同一模板 |

   脚本的退出码为 0 即全部通过；它写出的 Markdown（`restore-drill-<日期>.md`：T、恢复与核对的用时即 RTO、恢复点即 RPO、每项核对的结果）就是演练记录。
4. 与生产在 T 时的数字比较（T 之前已完成的每日核对 `qb.admin.recon-runs`、T 所在月的 `qb.admin.balances`）：生产上以 `knownAt` = T 运行月报；
   副本上以第 2 步的设置另加 `JABIZ_JOBS_SCHEDULER_ENABLED=false`、`JABIZ_EVENTS_DELIVERY_ENABLED=false`、`JABIZ_EXTERNALJOBS_EXECUTOR_ENABLED=false` 以普通模式启动（同样隔离）运行同一报表
   （演练过轮换的副本用新密钥）。差异记入演练记录的"Problems and follow-ups"。
5. 演练记录存档（日期、T、RTO、RPO、问题），删除隔离环境。

## 3. 首次启动

**首发用按职责分开的账号初始化**（需求方 2026-12-24，取代 2026-11-17 的两账号做法）：两位超级管理员、财务管理员、内容管理员、运营商负责人与两位审核成员各用一个账号（全部收件的域名邮箱，各自本人的二次验证），分工见 `two-account-setup.md`。没有账号同时持有职责分离规则两边的权限，所以首发把三条职责分离规则一并发布，有了第二位超级管理员即结束建立期。两个账号的做法只作退路（`two-account-setup.md` 末节）。本节下面的手工步骤保留，给不用首发配置的系统。

**首发配置**（F-LAUNCH，平台 23、D82，`docs/guide/first-launch.md`；给需求方的一页说明 `first-launch-guide.md`；可改的示例 `first-launch-sample/`）：正式系统用一个配置目录初始化，代替下面第 2–6 步中由首个管理员与两位管理员手工做的部分（账号、`QB_SETUP`、受控参数与审批规则的首个值：`QB_SETUP` 的提议全部由首发当场生效（需求方 2026-12-15：「以后重置，就直接发布。」）；三条职责分离规则 `qb.sod.*` 在没有账号冲突时同样由首发发布（2026-12-24，`QbFirstLaunch.publishesSod`，紧接 `QB_SETUP` 与审批规则之后、配置的角色授予之前，所以之后的每次授予都按它们检查），有冲突时留作提案、试运行逐个警告 `sodConflict`、`sodUnknownRole`、默认运营商与负责人、直营发起方的内容与发布）。账号的人数与角色照 `two-account-setup.md`，只是由配置建立。

1. **准备**：把整个 `first-launch-sample/`（`first-launch.yml`、`sponsors/` 与 `legal/`）复制到服务器的 `/opt/apps/<APP_NAME>/first-launch/`（正式系统 `/opt/apps/quizbuks/first-launch/`；`deploy/quizbuks/server/compose.yaml` 把它以只读卷挂到容器的 `/var/lib/jabiz/first-launch`，第 3 步的 `JABIZ_FIRST_LAUNCH_CONFIG` 即 `/var/lib/jabiz/first-launch/first-launch.yml`），只改服务器上的这一份（真实邮箱不写回仓库：仓库公开，测试也用这份示例），按注释改 `first-launch.yml`（账号、`allowedEmailDomains`、运营商、发起方（直营发起方，与 `account` 写出的运营商的其他发起方，Q119m）的包与发布的设置、首发可设的参数 `setup.FirstLaunchParams.SETTABLE`）；包是已有的发起方包文件（格式 `quizbuks.sponsor-package` 第 2 版；发起方页面自 Q119g 起不再导出发起方包，§7.33）。不写密码与兑换码（键名中带 password、secret、token、codes 等的一律被拒）。首发只允许线下兑换（兑换说明至多 500 字）与电子奖品（码池与共用码只限测试系统的样板，§7.49），发布的期间至多 366 天（`PublishingLimits.MAX_RUNNING`），发布须绑定知识结构图的节点，不能动钱。
2. **试运行**：空库上加 `JABIZ_FIRST_LAUNCH_DRY_RUN=true` 启动：有问题即启动失败，日志逐条写"位置 | 问题 | 怎么改"（其中 `requiredParam`：某流程以"必须有值"读取的参数首发后不会有值；`proposalLeft`：`QB_SETUP` 的某个提议首发后仍会待发布：都要由开发者修正）；没有问题即列出步骤后退出，什么也不写。核对日志中的每个邮箱。
3. **正式运行**：全新的空库与空的文件卷（`/var/lib/jabiz/files`），设 `JABIZ_FIRST_LAUNCH_CONFIG=/var/lib/jabiz/first-launch/first-launch.yml`（容器中的路径，第 1 步的目录以只读卷挂进容器），**不设** `JABIZ_BOOTSTRAP_ADMIN_USER` / `_PASSWORD`（镜像的入口脚本与平台都拒绝两者同时出现；入口脚本此时自己给平台入口脚本一个不打印的密码与空的首个管理员名）；四把密钥（§1.1）与邮件（§1.2，`JABIZ_MAIL_ENABLED=true`）照常。内容就位之前对外 503（`FIRST_LAUNCH_IN_PROGRESS`），完成时日志"首发：内容已就位，开始对外服务"。
4. **出错即重来**：内容阶段任一步失败时日志写出步骤与原因并退出，之后每次启动同样失败（首发不续做）。按日志改配置（或程序）→ **清空数据库与文件卷** → 重新启动。
5. **等人阶段**（任务 `jabiz.first-launch`，每分钟）：给每个账号寄邀请；本人设密码、在 `/admin/` 登录并绑定二次验证后一分钟内得到配置的角色（经 `SEC_USER_ROLE_ASSIGN`）。使人成为管理员的角色（`QB_ADMIN_SUPER`，平台 D51）同样如此，不再要运维确认。旧变量 `JABIZ_FIRST_LAUNCH_CONFIRM_ADMINS` 已不需要（平台 D98）：`.env` 里有的可以删，留着只会在日志中警告、不起作用。
   - **邮箱写错**：该账号尚未接受邀请时，改配置中的 `email` 后重启即重寄（旧链接作废；仍受 `allowedEmailDomains` 约束）；其他改动不执行，日志说明，在平台管理系统中照常办理。
   - **可疑的账号**：在平台管理系统中停用它，首发即不再为它邀请或授予，报告列出它。
   - 未接受的账号 3 天后再邀请一次（`JABIZ_FIRST_LAUNCH_REMIND_AFTER`）。
   - `members` 中的账号在得到角色之后才加入运营商（`QB_LAUNCH_MEMBER_ADD`，见下面"以首发配置初始化时的人工处理"）。
   - **运营商的负责人与成员都要有 `QB_OPERATOR`**（写在它们的 `roles` 中）：缺了即校验失败（`operatorRole`），否则它登录不了运营商管理系统，运营商页面显示"尚无角色"。
   - **至少要有一位不是负责人、能审批的成员**：直营发起方（负责人）的发布只能由别的成员审核。超级管理员当审核成员只在两账号的做法中可行：职责分离规则 `qb.sod.security-administration` 一旦发布，超级管理员即不能审批（平台拒绝其决定）。按职责分开的账号写两位只持 `QB_OPERATOR` 的成员（示例的 `reviewer-1`、`reviewer-2`），一位不在时另一位审。首发对此只在日志中**警告**（`First launch: warning:`，`memberSod`、`operatorReviewer`；超级管理员是成员时还有 `sodConflict`，三条规则因此留作提案），不挡启动；那样的话，发布该规则之前，先加一位持有 `QB_OPERATOR`、不是超级管理员的成员（§7.13"签下一个运营商"），否则直营发起方的发布没有人能审，每日核对报 `FEW_REVIEWERS`。
6. **结束**：全部授予即 `DONE`；自内容阶段完成起 14 天（`JABIZ_FIRST_LAUNCH_DEADLINE`）仍未完成即 `EXPIRED`（待命角色 `FIRST_LAUNCH_PENDING` 停用）。两种结局都给 `report: true` 的账号寄报告 `jabiz.first-launch.report`，列出未完成的账号与剩下的人工事项：正式法律文本（`QB_LEGAL_PUBLISH`）、负责人与其他发起方账号自己在学者 App「我的发起方」中点「打开好好学习吧发起方」（页面先替本人加入发起方入口）、三条职责分离规则（只在有账号冲突、首发没有发布它们时）、等前提的开关（`FirstLaunchSwitches` 的 `prerequisite`：首发已让它们以"关"生效，前提确定后以受控变更打开）、公司认证、运营商价格、银行设定、赠送额度与其他奖励方式。
7. **之后**：撤下配置目录与 `JABIZ_FIRST_LAUNCH_CONFIG`（留着只得到一行警告，有用户的库永不再执行），设 `QB_BOOTSTRAP_ADMIN_DONE=true`（没有首个管理员的密码时入口脚本要它）。部署新版本后照常执行 `QB_SETUP`（下面第 8 步）。

| 变量 | 何时 | 说明 |
|---|---|---|
| `JABIZ_FIRST_LAUNCH_CONFIG` | 首发 | `first-launch.yml` 在容器中的路径 |
| `JABIZ_FIRST_LAUNCH_DRY_RUN` | 试运行 | `true`：只校验并列出步骤 |
| `JABIZ_FIRST_LAUNCH_DEADLINE` / `_REMIND_AFTER` / `_CONTENT_TIMEOUT` | 可选 | 缺省 14 天 / 3 天 / 10 分钟 |
| `JABIZ_BOOTSTRAP_ADMIN_USER` / `_PASSWORD` | 首发时不设 | 与首发互斥 |
| `QB_BOOTSTRAP_ADMIN_DONE` | 首发之后 | `true` |

场景回放 `FirstLaunchScenarioTest`（`backend/quizbuks/src/test/resources/first-launch/`）以 `first-launch-sample/` 原样运行首发，示例因此总是能用。

**以首发配置初始化时的人工处理**（F-LAUNCH Q3；配置与运行见首发的方案 `plans/impl/F-LAUNCH.md`）：
- **运营商成员**：配置中列为某运营商成员的账号，在本人接受邀请、绑定二次验证并拿到角色之后，由首发以系统身份加入其负责人的运营商（`QB_LAUNCH_MEMBER_ADD`，经 `QB_OPERATOR_MEMBER_ADD`，每个账号只做一次）。已是该运营商成员的不再加入（总部此前若已把他设为负责人，不会被改回成员）。
  这一步失败时（`QB_OPERATOR_MEMBER_ELSEWHERE`：已是另一个运营商的成员；`QB_OPERATOR_MEMBERS_FULL`：运营商已满员），首发不重试：总部确认原因后在管理系统中手工执行 `QB_OPERATOR_MEMBER_ADD`。
  成员的角色要由超级管理员批准时（两位超级管理员都已就位之后），首发把待批准的授予视为已移交：其余账号都办完即结束，之后才批准的成员不会再自动加入。批准后在管理系统的运营商页「成员」中看一下，缺的按姓名或邮箱选人手工添加。
- **转账审批**：转账审批的消费者（`QB_TRANSFER_APPROVAL_RESULT`）收到所有已决定的审批，首发期间转账的参数（`qb.transfer.enabled`、`qb.transfer.hold-days`、`qb.withdrawal.bank.enabled`）可能还没有值；这只影响转账，不影响内容的审批。
  批准的转账若当时这些参数没有值，转账不会发出，而是以 `NOT_SENDABLE` 驳回，并给财务一条待办；学者随之暂停自动转账，财务确认参数已设好之后，以 `QB_TRANSFER_HOLD_RELEASE` 放行。

1. 准备 §1 的全部变量（`QB_STRIPE_PLACEHOLDERS=false`）、HTTPS 的反向代理（`JABIZ_TRUSTED_PROXIES`）、邮件。先以**测试模式**启动（§4 之前），确认 `docker compose … logs app` 中没有 `Platform check failed`。
2. 以 `JABIZ_BOOTSTRAP_ADMIN_USER` 登录 `/admin/`，在"安全设置"中**开启两步验证**（TOTP），保存恢复码。随后从环境中删去 `JABIZ_BOOTSTRAP_ADMIN_USER` 与 `JABIZ_BOOTSTRAP_ADMIN_PASSWORD` 并设 `QB_BOOTSTRAP_ADMIN_DONE=true`（密码与这一行都没有时镜像的入口脚本拒绝启动；共用服务器上的步骤见 `deploy/quizbuks/DEPLOY.md`）。
3. 执行 `QB_SETUP`（流程页面；要求二次验证）：建角色、账本科目、国家、业务参数，并把受控参数与审批规则作为**提案**提出。
4. 首个管理员建**财务管理员**（`QB_ADMIN_FINANCE`，持有 `control.publish`）与**内容管理员**（`QB_ADMIN_CONTENT`）：`SEC_USER_CREATE` 时填用户名与本人的邮箱、**勾选 `invite`、不填密码**，
   再以 `SEC_USER_ROLE_ASSIGN` 分配角色；本人按邀请邮件中的链接（72 小时内有效）设定密码，用邮箱登录、开启两步验证。链接过期或邮件没收到时，在平台管理系统用户列表对该行执行"发送邀请"（`SEC_USER_INVITE`）再寄一封。
   给管理员角色设"要求二次验证"（`SecRole.requireMfa`），使未绑定的管理员无法登录。各自一人一号、各自二次验证；不共用账号。
   这两种角色不持有改权限的权限（`security.user-role.write` / `security.role.write`），平台不把它们算作管理员（D51），建立期内的分配当即生效。
   **建管理员账号时不设密码，用邀请**（平台 17o，D63）：管理员填写的邮箱在本人证明之前不收"忘记密码"的邮件，所以不能靠"忘记密码"；邀请的链接同时证明邮箱、设定本人的密码。
   建立期结束后，平台不把受保护的权限给一个由别人设过密码的账号（批准后生效时 `TARGET_CREDENTIALS_NOT_OWN`，本人之后自己改过也不算；平台 10 §16.2），以后给这些角色增加受保护的权限也会因此失败。
   邀请要求邮件已开启（`JABIZ_MAIL_ENABLED=true`，否则 422 `MAIL_DISABLED`），只寄到建号时填写、之后没改过的邮箱：邮箱填错时重新建号。
   已用临时密码建好、尚未经邮件设定密码的管理员账号，同样对其执行"发送邀请"（替换已有密码另需 `security.user.password`，首个管理员持有）。
5. 财务管理员在平台管理系统**发布** `QB_SETUP` 的提案（`CONTROL_CHANGE_PUBLISH`，四眼：提出人不能发布自己的），**包括三条职责分离规则**（含 F-C8、F-C9 的 `qb.sod.mail-texts`；用首发配置、账号按职责分开时它们已由首发发布；**两账号的做法下三条规则保持待发布**，`two-account-setup.md` 末节）。发布之前发起方入驻与提交发布一律被拒。
   发布的顺序有要求：**先发布 `qb.reward.kudos.enabled` 与 `qb.reward.default-methods` 这两个参数，再发布审批规则 `qb.sponsor.review` 与 `qb.publication.review`**，另有几项要等前置条件满足后才发布（见 §4 的"首次上线的开关"）。
   操作：平台管理系统"数据 → SysControlChange"列出提案，在状态为待发布（`PROPOSED`）的一行执行行操作 `CONTROL_CHANGE_PUBLISH`。财务角色以 `approval.read` 读这个视图；
   这项权限在 2026-10-29 才加入财务角色，此前建好的系统要由超级管理员再执行一次 `QB_SETUP` 补上（不是受保护的权限，当即生效），财务管理员重新登录后才看得到。
   职责分离规则须在建立期结束（下一步）之前发布：之后任命内容或财务管理员要由一位超级管理员审批，而超级管理员不持有、也不能持有 `approval.decide` 与 `control.publish`，
   平台只按**已发布的** `qb.sod.security-administration` 免去对这两项的覆盖要求（D51 修订 H1）。
   然后建**两位超级管理员**（`QB_ADMIN_SUPER`，各自一人一号、各自二次验证）：首个管理员建第一位（此后首个管理员退役，不能再做受保护的变更，403 `BOOTSTRAP_ADMIN_RETIRED`），
   **第一位超级管理员建第二位**（仍在建立期，当即生效）。第二位出现后建立期结束（平台 16u，D51），此后的受保护变更（见本节末"受保护的授权"）由一位超级管理员申请、另一位审批。
   `QB_SETUP` 必须在第二位超级管理员出现**之前**执行过（第 3 步）：超级管理员的角色由它得到审批受保护变更的 `security.protected-change.decide`，这项权限本身受保护，建立期结束后再给需要审批，而那时无人能批。
   **默认运营商**（F-S1）：提案发布后，超级管理员（已验证邮箱，持 `qb.admin.operators.write`）在 好好学习吧平台管理系统中以 `QB_OPERATOR_SAVE` 建第一个运营商并设为默认（`defaultForNew: true`），同时指定负责人（已验证邮箱的账号，同一事务成为它的直营发起方）。没有默认运营商时发起方入驻一律被拒（`QB_OPERATOR_DEFAULT_MISSING`），每日核对 `qb.operator-check` 给平台一个待办（`NO_DEFAULT_OPERATOR`）。以后把另一个运营商设为默认即取代原来的（至多一个；默认的运营商不能停用，也不能直接取消默认）。
6. 由超级管理员提出、财务管理员发布（`CONTROL_CHANGE_PROPOSE` → `CONTROL_CHANGE_PUBLISH`，目标 `SysParam`）：每个参数的类型、示例值与可直接粘贴的 `values` 见 `param-samples.md`。
   - **收据开具方** `qb.issuer.name`、`qb.issuer.address`、`qb.issuer.registration-no`（登记号与税的措辞须财务、法务确认，上线检查清单）；未设名称时发起方开不出收据；
   - **科目映射** `qb.journal.account.1110 … 5110`（会计系统中的科目代码；平台管理系统"QuizBuks 财务 → 分录导出 → 科目映射"只读显示，修改走受控变更）；没映射的科目使分录导出被拒；
   - 金额参数按业务确认：`qb.creator-fee-rate`、`qb.transfer.threshold`、`qb.transfer.review-above`、`qb.transfer.fee`、`qb.topup.min` / `max`；
   - `qb.transfer.enabled` **保持 false**，直到取得法务意见（§4）；
   - **奖励的缺省**（Q28）：`qb.reward.default-methods`（**所有**发起方都可用的支付方式，逗号分隔；F-S4b 起与单独设定、点亮门槛开通的取并集；声明值与非正式环境中 `QB_SETUP` 提出的首个值都是**空 = 没有任何方式**；首次上线（首发配置）的值是 `DIGITAL_PRIZE,OFFLINE_REDEEM`：新发起方缺省有电子奖品与线下兑奖（需求方 2026-12-13，`setup.RewardDefaults`；首发配置只能设这两种）；参数还不存在时（`QB_SETUP` 之前）按平台 Kudos；见下文"阶段一的设置"）与 `qb.reward.max-per-attempt`（每次答题可得的最高奖励，Kudos；`0` 不限；景品表示法的上限由法务给出）；
   - 法律文本的最长预告期 `qb.legal.max-announce-days`（缺省 180 天；未发布时同样按 180 天）。
   - `qb.ai.enabled`：`JABIZ_WEB_ENVIRONMENT` 为 `production` 或 `staging` 时 `QB_SETUP` 提出 `true`（其他环境提出声明值 `false`），**AI 使用说明（法律文本 `AI_NOTICE`，发布方法见本节第 9 步，上线条件见 `launch-checklist.md`）发布之后才发布这条提案**（学者的 AI 问题解答 `qb.help.enabled` 同样，见 §4 的"首次上线的开关"）。
     发布之前参数不存在：启动检查 `EXTERNAL` 对 `job qb.ai.questions` 与 `job qb.ai.cover` 各报一条**警告**
     `enabledBy: parameter qb.ai.enabled has no value in effect now; the type is paused …`，执行器第一次轮询时也记一条 WARN。这在新安装上是预期的（参数缺失与 `false` 一样：请求被拒、没有作业），
     提案发布之后不再出现；已发布之后仍出现即参数被删或读不出来，应调查（§5"AI 作业暂停"）。
7. 在测试模式下做一次 Stripe 测试模式全流程（`stripe-test-mode.md`），并按 §2.4 做一次恢复演练。
8. 每次部署新版本后：再执行一次 `QB_SETUP`，发布它的新提案（README 各阶段的"部署后"）。忘了的话，启动日志与 `platformCheck` 对每个没有生效值的业务参数各报一条警告 `QUIZBUKS | parameter <键>`（从未执行过设置的数据库只报一条 `QB_SETUP has not run yet`）；读这些参数的流程在那之前一律失败（`PARAM_NOT_FOUND`）。
9. **条款、隐私政策与帮助**（Q7b）：`QB_SETUP` 为四种法律文本（学者条款、发起方条款、隐私政策、特定商取引法表记）各建一份**明确标注 `[TEST PLACEHOLDER]` 的草稿**，什么也不发布。
   **用首发配置时，首发以配置的 `aiNotice` 与 `legalTexts` 发布全部六种的第一版**（需求方 2026-12-23：法律文本由我们定稿，定稿在 `first-launch-sample/legal/`，`legal/README.md`；经营者的名称、住所等由内容管理员在平台管理系统的"经营者资料"填写，可以在首发之后），不用下面的粘贴。以后改文本（英文为准据文本，日文须一并提供；中文可缺，页面显示英文并注明）：内容管理员在平台管理系统的"法律文本（草稿）"中把草稿换成正式文本（标题、正文，第二版起还有"改定的概要"，日英必填），
   再在管理系统扩展的"QuizBuks → 规约类"页（`/qb/legal`）预览草稿并"发布"（`QB_LEGAL_PUBLISH`，每次要求二次验证，留审计；发布的是页面读到的草稿版本，期间被改即拒绝）：生效时间留空即立即生效，或填以后的时间作预告（至多 `qb.legal.max-announce-days` 天；预告期间不能再发布同一种文本）；
   预告有误时在同一页的版本列表中填理由"撤回"（`QB_LEGAL_WITHDRAW`，只能在生效前；撤回的版本永不生效、不要求同意，版本号不再使用，公开的历史中标为"已撤回"）；
   实质性变更勾选"须重新同意"，措辞修订不勾。已发布的版本不可修改，改错只能发布新版本。正式模式下缺少已生效的学者条款、发起方条款或隐私政策时**启动告警**（`LiveModeDataCheck`）。
   帮助中心的问答在平台管理系统"帮助中心问答"中维护（英语必填、`seq` 排序、"公开中"才出现在页面）。问答的对象有 App、发起方页面、两者（ALL）与**运营商帮助（OPERATOR）**：运营商帮助只给登录后的运营商成员（运营商管理系统 `/operator/` 的菜单"帮助"，页面 `/qb/operator/help`，可按文字搜索、答案按 Markdown 显示，读模板 `qb.operator.faq`，权限 `qb.operator.use`），**不是公开的**——公开的帮助中心模板 `qb.public.faq` 不会给出它，ALL 也不包含它；新建时选对象"运营商帮助（登录后）"并勾选"公开中"（这里的"公开中"指已发布）。草稿文案放在 `docs/quizbuks/help/`，由内容管理员粘贴发布。支持邮箱 `qb.support.email`（普通参数，空即不显示"仍需帮助"的联系方式）在平台管理系统参数中设；Q41 起 `QB_SETUP` 新建它时为 `quizbuks@gmail.com`，已建过的（空）不会被改，要在平台管理系统参数中改一次。
   发布条款时可勾选"在收件箱中公告"：一分钟内（任务 `qb.broadcast-dispatch`）给相关的人发一条系统公告（学者条款 → App，隐私政策 → App 与发起方页面，其余 → 发起方页面），有效 30 天。
10. **站内信与公告**（Q7c）：个人消息（奖励、转账、收款账户）由事件的消费者写入，不需设置；公告在管理系统扩展的"QuizBuks → 公告与通知"（`/qb/broadcasts`）编写与发送（发送要求二次验证，撤回每次二次验证并填理由，发起方可见）。
   普通参数（`QB_SETUP` 建立，可在平台管理系统参数中直接改）：发起方每个发布的通知上限 `qb.broadcast.sponsor.max-per-publication`（3）、两条之间的最短间隔 `qb.broadcast.sponsor.min-interval-hours`（24）、
   公告的缺省有效期 `qb.broadcast.expires-days`（30）、收款提醒的间隔 `qb.payout.reminder-days`（30）。发起方通知不预审（Q7-10）：内容有问题时由内容管理员撤回；封禁发起方即撤回其全部通知。
   任务：`qb.broadcast-dispatch`（每分钟，定时发送；`quizbuks.messaging.dispatch-cron`）、`qb.broadcast-expire`（每分钟第 30 秒，把过期的与发布已结束的通知移出收件箱；`quizbuks.messaging.expire-cron`；停了它，过期的公告与已结束发布的通知会留在收件箱中直到它恢复，读取也随之变慢；恢复后一次补做）、
   `qb.broadcast-stats`（每日 04:47 UTC，发起方通知统计的快照；`quizbuks.messaging.stats-cron`）、`qb.payout-reminder`（每日 03:17 UTC；`quizbuks.messaging.payout-reminder-cron`）。
   画板 ㉚（T2）的推送与邮件：任务 `qb.broadcast-notify`（每分钟第 15 秒；`quizbuks.messaging.notify-cron`）把一天内发出的发起方通告告诉答过该发起方的学者（`qb.sponsor-news`），把平台的公告与推广（不含系统消息）告诉其对象（`qb.platform-news`），每人每条一次（`qb_broadcast_notified`），每次至多 2,000 人、其余下一分钟；两种都缺省关闭，学者在“通知”中开启（平台 D90）。停了它不超过一天，恢复后补做；超过一天的不再补发（收件箱中照常可见）。
   发起方看到的统计的下限 `qb.broadcast.stats.min-audience`（50，普通参数）：到达不足它时不显示点击与开始答题（评审 M2）。
   限流（`application.yml` 的 `jabiz.process.rate-limits`）：已读与点击每人每分钟 120 次、全部已读与推广开关各 30 次、发起方保存通知 60 次、发送每小时 10 次。
   对话（Q82，`plans/Q82-conversations.md`）：任务 `qb.conversation-expire`（每日 03:41 UTC，关闭 `qb.conversation.close-days`（90，普通参数）天无消息的对话；`quizbuks.conversations.expire-cron`；停了它只是安静的对话不自动关闭，恢复后一次补做）；每侧每对话每日条数 `qb.conversation.daily-cap`（20，普通参数）；限流：发送每人每小时 30 次、开启 10 次。发起方的回复经消费者 `qb.msg-conversation-reply` 写站内信并推送。对话内容的纠纷由内容管理员（与运营商，限其发起方）在管理系统扩展的举报页经“查看对话”只读查看。

**阶段一（推广期）的设置（Q28，`plans/Q28-phase1-defaults.md`）**：推广期只有线下奖品、不经手资金。首次上线起免费只对学者，发起方付配送费、受众规则费、曝光费（2026-12-13 定；招商网站 §7.11 的费用页照此写）。由超级管理员提出、财务管理员发布（都是受控参数，四眼），按顺序：

- [ ] `qb.reward.default-methods` 为 `DIGITAL_PRIZE,OFFLINE_REDEEM`（首次上线由首发配置设好：新发起方缺省有电子奖品与线下兑奖，需求方 2026-12-13；两个奖励方式的门槛参数可选，见 §7.41）；发起方页面在没有 Kudos 方式时不显示学分钱包（资金 → 学分钱包），平台费账户与账单照常显示（F-F3）。要让所有发起方都能用某种方式，把它写进这个参数（逗号分隔，如 `OFFLINE_REDEEM,DIGITAL_PRIZE`）；只给某个发起方，在平台管理系统"发起方审核"页单独允许（`QB_SPONSOR_REWARD_METHODS_SET`，单个管理员，与缺省取并集）。
- [ ] `qb.reward.max-per-attempt` = 法务给出的上限（Kudos 等值）。按答对与否给奖是景品表示法的"懸賞"而不是"総付"：与购买或到店挂钩的一般懸賞，单个景品至多交易额的 20 倍（交易额不足 5,000 日元）或 10 万日元（5,000 日元以上），总额不超过预计销售额的 2%；不要求购买的开放式懸賞没有上限（填 `0`）。线下兑换是否算与购买挂钩由法务认定。高于它的奖励档在保存时报 `QB_REWARD_ABOVE_MAX`、提交被拒。
- [ ] `qb.review.sponsor.auto` = `true`、`qb.review.publication.auto` = **`false`**：发起方的入驻在推广期不逐个人工审核（线下奖品不经手资金；封禁照常可用），**发布一律在发布前审核**（需求方 2026-10-28，商店 App 的上架要求，`plans/Q49d-store.md` D-Q49d-7）。首发配置不能改它（`FirstLaunchParams.FIXED_VALUES`，写了即校验失败）；`qb.review.sponsor.auto` 可以在首发配置中设。
  审核员拒绝以酒类、烟草或毒品为题材或奖品的问卷（商店的内容分级按"没有受管制物质"申报，`docs/quizbuks/store/play-content-rating.md`）。
- [ ] `qb.transfer.enabled` 保持 `false`、`qb.ai.enabled` 按上线检查清单。
- [ ] 开始收费（招商网站价格页的"计划中"项）前：把 `qb.reward.default-methods` 改为所售套餐的方式（或按发起方单独开通），发布 `qb.creator-fee-rate`，并在网站去掉"计划中"。

**受保护的授权（平台 16r / 16u，决策 D48、D51；10 §16）**：分配或增加 `security.user-role.write`、`security.role.write`、`security.protected-change.decide`、`approval.decide`、`control.publish`、`ledger.*`、
`platform.param.write`、`*`，以及对持有它们的用户重设密码、二次验证、邮箱或关联外部账号，平台要求**另一位管理员审批**——但只在建立期结束之后。
平台按管理员的权限（`security.user-role.write`、`security.role.write`，`administrator-permissions` 的缺省值）数管理员：QuizBuks 的管理员就是 `QB_ADMIN_SUPER` 的持有人。
首个管理员之外出现一位，首个管理员即退役；出现**两位**，建立期即结束（永不回退）。所以 QuizBuks 需要**至少两位超级管理员**，按上面第 4–5 步的顺序建立，并始终保持两位在职
（只剩一位时没有人能批准第二位；出路同平台 10 §16.3：运维以 `JABIZ_SECURITY_PROTECTEDGRANTS_ENABLED=false` 启动一次、建好后改回，记录在变更记录中）。
- **审批**：待审批的变更出现在平台管理系统"待办"中（平台的 `ApprovalPanel`，`APPROVAL_DECIDE`），由另一位超级管理员以 `security.protected-change.decide` 决定（要求近期二次验证；申请人与所针对的用户不能批；
  `approval.read` 让超级管理员读到请求的事实）。超级管理员不持有 `approval.decide`，不能决定业务审批（入驻、发布、大额转账），这些仍由内容与财务管理员决定。
- **新的管理员账号**：建立期结束后任命的人，其账号的密码须由本人设定（建号时勾选 `invite`、不设密码，本人经邀请邮件设定），否则批准后不生效（`TARGET_CREDENTIALS_NOT_OWN`）。
  建立期结束后不能邀请已持有受保护权限的人（422 `PROTECTED_CHANGE_REQUIRES_APPROVAL`；寄出后才得到这类权限的，链接作废）：先邀请、本人设好密码，再申请授权。
- **任命内容与财务管理员**：给出的 `approval.decide`、`control.publish` 不要求审批人持有，因为已发布的职责分离规则 `qb.sod.security-administration` 禁止超级管理员持有它们（D51 修订 H1）；
  该规则被撤下或停用时这类任命无法批准。
- **以后的 `QB_SETUP`**：它直接写入角色的权限。建立期结束后，若新版本给已有持有人的角色增加受保护的权限，平台以 422 `PROTECTED_CHANGE_REQUIRES_APPROVAL` 拒绝整个 `QB_SETUP`；
  这时由一位超级管理员以 `SEC_ROLE_PERMISSION_ADD` 申请、另一位审批，之后再执行 `QB_SETUP`（它把已存在的授权只记下，不再写）。迄今各阶段新增的权限中，受保护的只有 16u 的 `security.protected-change.decide`；F-C8、F-C9 新增的 `mail.text.read|write` 与内容管理员的 `control.propose` 不受保护（`mail.text.write` 由职责分离规则 `qb.sod.mail-texts` 隔离，见 §7.44），所以它们加进角色时 `QB_SETUP` 当即生效，不需要审批。
- **已有的安装**（16u 之前建立、已有两位以上超级管理员；16r 按 `*` 计管理员，它们一直处于建立期）：升级之后建立期立刻结束，`QB_SETUP` 给超级管理员的角色加 `security.protected-change.decide` 需要审批而无人能批（整个 `QB_SETUP` 被拒）。
  所以**升级前**，在旧版本上由超级管理员给角色 `QB_ADMIN_SUPER` 直接加上 `security.protected-change.decide` 与 `approval.read`（`SEC_ROLE_PERMISSION_ADD`：那时仍在建立期、它还只是普通的权限码，当即生效），
  升级后再执行 `QB_SETUP`（它只记下已有的授权）。来不及时，以 `JABIZ_SECURITY_PROTECTEDGRANTS_ENABLED=false` 启动一次、执行 `QB_SETUP`、再改回（关闭的时间留在操作记录中）。
  另外，升级前先确认没有人同时持有内容管理员和财务管理员两个角色，否则 `QB_SETUP` 给内容管理员加 `control.propose` 时会被职责分离规则 `qb.sod.control-changes` 拒绝（整个 `QB_SETUP` 被拒）。
  检测性控制照旧：季度访问审查 `ACCESS_REVIEW_SIGN_OFF`、审计中逐条复核角色变更（Q10b M-c）。

**会计年度的时区**：保留期自会计年度末起算，日期按日本时间判断（`application.yml` 的 `jabiz.fiscal-year-zone: Asia/Tokyo`，平台 D48 第 2 条；Q10b 评审 L7），不需另设。
1 月 1 日 00:00–08:59（日本时间）记录的数据因此属于新的会计年度。

## 4. 切换到正式模式

应用在启动与 `platformCheck` 中检查（类别 `QUIZBUKS`），任何一条不成立即**启动失败**：

| 检查 | 规则 |
|---|---|
| `StripeModeCheck` | `QB_STRIPE_LIVEMODE=true` 须正式密钥（`sk_live_` / `rk_live_`），测试模式须测试密钥；开发入账（`dev`）不能与正式模式或正式密钥同时开启；支付页与开通页的地址前缀在正式模式只能是 Stripe 自己的；Stripe 设置本身（API 版本格式、Checkout 有效期、结算币种）有效；缺发起方页面或 App 地址只告警（充值、开通被拒） |
| `TransferScheduleCheck` | 正式模式或正式密钥下，每日转账与每日核对必须是缺省的每日时间（不能设 `QB_TRANSFER_RUN_CRON`、`QB_RECONCILE_RUN_CRON`），平台管理系统入口不能接受 `QB_E2E_*` 角色 |
| `LiveModeDataCheck`（`quizbuks.stripe.allow-live-with-test-data`） | 正式模式下库中有测试模式的充值（`livemode=false` 或 `cs_test_` 会话），或 2110（发起方钱包合计）不为 0 而没有任何正式模式或人工的充值能解释它，即失败（已有真实充值的正式站可以照常重启）：测试的 Kudos 不能在正式环境中付出真实奖励 |
| 入站 Webhook | 两个签名密钥都必须有 |
| `AiPdfLimitsCheck`（Q8b） | `QB_AI_PDF_MAX_PAGES` × 5 000 加上最大的文字输入与输出须放得进模型的上下文窗口（100 万 Token：至多约 179 页），且不超过提供方每次请求的 600 页（§7.8；不论模式都查） |
| `LiveModeDataCheck`（Q7b，告警） | 正式模式下没有已生效的学者条款、发起方条款或隐私政策即告警（不能报错：要先启动才能发布）；上线前必须消除 |

**部署当天的只读干跑**：`tools/quizbuks/ops/launch-day-check.sh` 把上线检查清单第 2 部分中能读出来的项逐项核对（数据库、站点、`.env` 与启动日志，缺哪个就跳过对应的项），其余的列为人工项。它只读：数据库会话为只读、只执行 SELECT，站点只用 GET 与 HEAD，不启动任何流程、不打开任何开关；不输出秘密与个人信息（管理员只报人数）。期望值取自代码与数据：首次上线开关取自模板 `qb.admin.first-launch-switches`，科目取自账本的科目表，并发建的索引取自迁移，脚本里不写业务数字。前一天在 staging 跑一次（`EXPECT_ENVIRONMENT=staging`），当天在正式系统跑一次：

```sh
DATABASE_URL=postgres://<只读账号>@<库>/quizbuks BASE_URL=https://quizbuks.com ENV_FILE=/opt/apps/quizbuks/.env \
  LOG_CMD='docker compose logs app' EXPECT_ENVIRONMENT=production tools/quizbuks/ops/launch-day-check.sh
```

每行 `OK | WARN | FAIL | SKIP`，最后一行 `n error(s), m warning(s)`，有 FAIL 时退出码为 1。待发布的受控变更与还未生效的首次上线开关是 WARN：第 3 部分各开关的前提满足之前本来就待发布。

**检查清单**（按顺序）：

- [ ] 法务意见已取得（资金決済法：Q6b 的转账），收据措辞、隐私政策与条款已确认（`launch-checklist.md`）
- [ ] Stripe 正式账户（日本）已通过审核，Connect 平台资料与 Express 设置完成，打款银行账户与打款计划已设
- [ ] **新的数据库**（不沿用测试库；确需沿用时先核清测试数据，见 README"正式上线"）
- [ ] **价目都在范围内**：部署含核对项 `DISTRIBUTION_PRICE_RANGE` 的版本之前（此前这项因码超长从未报出，见 §7.48），在要部署的库（staging 与正式各一次）上执行 `psql "$DATABASE_URL" -f tools/quizbuks/sql/distribution-price-range.sql`（只读）。结果为空才部署；有行时先把这些运营商的价目改回范围内（或按总部决定调整范围），否则部署后的第一次核对即为 `DIFF`，分录导出被挡（§7.2）
- [ ] 正式的受限密钥（§1.3 的权限）放进 `STRIPE_API_KEY`；正式模式的两个 Webhook 端点（事件同测试，API 版本 `2025-03-31.basil`），两个签名密钥放进环境
- [ ] `QB_STRIPE_LIVEMODE=true`；§1.4 的测试开关一个都没有；`JABIZ_SECURITY_MFA_ADMINISTRATION` 未设；`SPRING_PROFILES_ACTIVE` 不含 `dev`
- [ ] `QB_SPONSOR_LINK`、`QB_APP_LINK`、`JABIZ_MAIL_BASE_URL` 都是正式的 `https` 地址；正式域名写进 `tools/quizbuks/stripe-test-mode/production-hosts`
- [ ] `./gradlew :quizbuks:platformCheck` 以正式的设置（不含密钥值的同形假值）跑一遍；启动日志中没有 `Platform check failed`
- [ ] 首次启动（§3）完成：两位管理员都有二次验证，提案已发布，开具方与科目映射已设
- [ ] **首次上线的开关**（F-F10；`setup.FirstLaunchSwitches` 是唯一的清单，`JABIZ_WEB_ENVIRONMENT` 须为 `production`，测试系统为 `staging`：只有这两个环境的 `QB_SETUP` 提出首次上线的值，其他环境提出声明值，卡片上会显示"不同"）：
  1. 执行 `QB_SETUP` 后，核对平台管理系统"数据 → SysControlChange"中待发布的提案，与"QuizBuks 财务"总览页的卡片"首次上线的资金开关"一致（每行：首次上线的值、现值、状态；读提案需要 `approval.read`，财务角色已有）。卡片显示"待发布的值与首次上线的值不同"时**不要发布**：多半是 `JABIZ_WEB_ENVIRONMENT` 没设成 `production` 就执行了 `QB_SETUP`，改好环境变量重新部署，然后：
     - **撤回**：只有提案人能撤回，即当初执行 `QB_SETUP` 的管理员。在"数据 → SysControlChange"中对这几行执行行操作"撤回"（`CONTROL_CHANGE_WITHDRAW`）；
     - **重提**（`QB_SETUP` 每项只提一次，再执行不会重新提出）：首次上线的值与声明值不同的有这 11 条（以 `setup.FirstLaunchSwitches` 为准，2026-12-12 核对）：`qb.fee-credit.grant.enabled` → `true`、`qb.help.enabled` → `true`、`qb.ai.enabled` → `true`、`qb.topup.targets` → `CASH`、`qb.topup.default-target` → `CASH`、`qb.kudos.buy.enabled` → `false`、`qb.reward.kudos.enabled` → `false`、`qb.distribution.billing.enabled` → `true`、`qb.audience.billing.enabled` → `true`、`qb.exposure.billing.enabled` → `true`、`qb.erasure.close.enabled` → `true`。以被撤回提案的 `changeValues` 为准，原样填 `paramKey`、`valueKind`、`description`，只改 `value`（字符串）；
     - **用接口提交**（本机演练过：撤回后重提得到新的待发布提案）：先 `POST /api/auth/login`（`{"userName":…,"password":…,"entry":"admin"}`）取 `accessToken`，再以 `Authorization: Bearer <accessToken>`、每次新的 `Idempotency-Key` 调用 `POST /api/processes/CONTROL_CHANGE_PROPOSE/latest`，正文如 `{"targetEntity":"SysParam","values":{"paramKey":"qb.kudos.buy.enabled","valueKind":{"type":"bool"},"value":"false","description":"Whether sponsors may turn cash into Kudos"},"reason":"首次上线的值：QB_SETUP 未按 production 执行后重提"}`（不带 `targetId` 即新建参数）。平台管理系统的流程表单中 `values` 是一个 JSON 输入框，按理也能提交同样的内容，但没有在浏览器里演练过，以接口为准；
     - 重提后卡片应显示"待发布"（值与首次上线的值相同），再由另一位管理员发布；
  2. 发布的顺序：
     - 先发布 `qb.reward.kudos.enabled` 与 `qb.reward.default-methods` 这两个键，**再**发布审批规则（`qb.sponsor.review`、`qb.publication.review`）：正式环境里学分奖励的开关没有发布就算关，这样发起方入驻与发布的流程不会出现不一致的中间状态；
     - 法务相关的不打开：`qb.transfer.enabled`、`qb.withdrawal.bank.enabled` 保持 `false`（§1.3b、§1.3c）；`qb.kudos.buy.enabled`、`qb.kudos.sell.enabled`、`qb.reward.kudos.enabled`、`qb.play.entry-fee.enabled` 的首次上线的值也是 `false`（学分只显示、不使用，学分的帮助见 `help/fee-account.md`）；
     - `qb.fee.monthly`、`qb.creator-fee-rate`（与 `qb.transfer.fee-rate`）的提案值是 0，**必须先发布**（与其他提案一起，不等价目表）：首次上线不收这些费用，发布后参数才存在、卡片才显示"一致"，以后改声明值也不会改到已上线的系统；价目表设好、收费开始前再由受控变更改为实际金额；赠送额度的开关 `qb.fee-credit.grant.enabled` 与它们一起发布（自首发起即开，2026-12-13 定），赠送的金额与有效期（`qb.fee-credit.grant.*`、`qb.fee-credit.valid-days`）在第一位发起方入驻之前发布（未发布时确认入驻赠送被拒，不会多发；用首发配置时首发按提议的值与开关一起发布，配送费、受众规则费、曝光费的范围与小时数同样，`FirstLaunchSwitches.REQUIRES`）；
     - AI 使用说明发布、**且 AI 使用手册（`manual-sponsor.*.md`、`manual-app.*.md`）已按首次上线的状态（学分只显示、不使用，无报名费）改好并由内容管理员重新载入、发布**之后，才发布 `qb.ai.enabled` 与 `qb.help.enabled`（两条提案的值都是 `true`）；
     - 收费组的行都已是生效行（登记表中已没有"等待"的行，2026-12-12 核对）：`qb.ai.fee.enabled`、`qb.ai.site-profile.enabled`、自动付款 `qb.fee.auto-pay.enabled` 由 `QB_SETUP` 提出 `false`，**照常发布**（自动付款要打开时另提 `true`，`launch-checklist.md` 3.6），卡片比较它们的现值（为开即"不同"，启动检查警告）；受众规则费 `qb.audience.billing.enabled`、注销收尾 `qb.erasure.close.enabled`、赠送额度 `qb.fee-credit.grant.enabled` 的提案值为 `true`，自首发起即开（2026-12-13 定）：与其他提案一起发布，不等价目表与法务确认（没有受众规则价目表的运营商收 0；注销收尾不等自动付款）；配送费 `qb.distribution.billing.enabled` 与曝光费 `qb.exposure.billing.enabled` 的提案值同样为 `true`，自首发起即收（2026-12-13 定：两种费已实现，五个范围值即上线值，清单 3.2、3.3）。**用首发配置时**，登记表中不带前提的行（含赠送额度、受众规则费、注销收尾、配送费、曝光费、AI 与上面三个 `false`）由首发当场发布，`qb.help.enabled` 以"关"生效（清单 2.4）；AI 自 2026-12-16 起首发即开，AI 使用说明由首发以配置的 `aiNotice` 发布（`first-launch-guide.md` §4），发起方仍须申请 AI、运营商批准；上线顺序见 `plans/impl/F-M.md` §4；
  3. 财务页卡片中可比较的行全部显示"一致"（金额类的行显示"金额，不比较"）。新建的测试系统（`staging`）同样应全部一致；只有此前已经建过参数的测试系统，以及本地环境（不是 `production` / `staging`，提出声明值），才会显示"不同"；
  4. 启动日志没有 `FirstLaunchSwitchesCheck` 的警告（`production` 上：学分买卖、转账、提现、学分奖励、报名费的开关为开，AI 收费 `qb.ai.fee.enabled`、网站资料的 AI `qb.ai.site-profile.enabled` 或自动付款 `qb.fee.auto-pay.enabled` 为开，或学分奖励的开关从未发布；Stripe 正式模式而环境不是 `production`）。
  运营商自己的提现（`qb.operator.withdrawal.*`）没有开关：那是运营商的收入，不是学分，不由本项挡住。
- [ ] 小额实测：一位内部发起方用真实卡充值最小额（`qb.topup.min`），确认到账、手续费分录、收据；在 Stripe Dashboard 全额退款，确认扣回；次日核对为 `OK`
- [ ] 资金调度：充值在 Stripe 上几天后才变为可用余额，转账从可用余额转出；定好打开转账前的余额与打款计划
- [ ] 法务意见允许后，才提出并发布 `qb.transfer.enabled=true`；第一次每日转账（01:07 UTC）后核对每一笔

## 5. 监控与告警

按 §1.5 开启 OTLP（追踪、指标、日志），推到本环境自己的 LGTM（`deploy/quizbuks/server/compose.yaml` 的 `lgtm`，`.env` 设 `COMPOSE_PROFILES=observability`，`DEPLOY.md`"监控与告警"）。
平台的观测名与标签见平台设计 13（标签只有名字与结果，没有主键与操作人）；指标名在 Prometheus 中：计时器 `<名>_milliseconds_count`（点换成下划线），仪表不带后缀。

告警规则都是文件，不在 Grafana 界面上手工建，全部经平台的联系点 `jabiz-oncall`（收件人 `JABIZ_ALERT_EMAIL`，Grafana 的 SMTP `GF_SMTP_*`）送到值班的人：

- **平台的规则**：`docker/grafana/alerting/jabiz-alerts.yaml`（文件夹 `jabiz`；规则、阈值的设置与处理见平台 13 §7）。其中已有刷新令牌重用宽限的两条（F-F6，D73）、地址库的两条（P5，D74）与应用测量的磁盘用量（F-F13）。
- **QuizBuks 的规则**：`deploy/quizbuks/alerting/quizbuks-alerts.yaml`（文件夹 `quizbuks`，只有规则组，没有联系点与路由：一个组织只有一棵路由树，另写一份会盖掉平台的）。
  部署时与平台的文件一起上传到服务器的 `alerting/`，容器启动时由平台的 `render.sh` 填入 `$JABIZ_ALERT_*`（测试：`tools/quizbuks/test/alerts.test.sh`）。
- **试发**：平台的 `tools/ops/alert-fire-test.sh`（只对 staging）：`rules`（规则载入且求值无误；脚本只看文件夹 `jabiz`，QuizBuks 的规则在 Grafana 的"Alerting → Alert rules"文件夹 `quizbuks` 中看健康状态）、
  `notify`（经 `jabiz-oncall` 发一封测试告警）、`fire`（平台规则的假数据）、`disk <目录>`（把文件系统填到阈值以上）。

| 关注点 | 告警（uid） | 说明 |
|---|---|---|
| 健康 | 平台 `jabiz-metrics-absent`、`jabiz-platform-check-failed` | 主机另可探测 `/actuator/health`（只在内网） |
| 答题过载（准入） | 平台 `jabiz-admission-overload` | 仪表 `jabiz.process.admission.waiting` / `.active` 只在仪表盘上看：`waiting` 持续 > 25（队列 50 的一半）、`active` 持续等于 `max-active` 时考虑扩容 |
| 提交被拒（已知的上线风险，§7.6） | QuizBuks `qb-attempt-submit-busy`（`QB_ATTEMPT_SUBMIT` 的 503 比率 5 分钟 > 1 %） | 超时结束的会话数（`QB_ATTEMPT_EXPIRE`）在仪表盘上看 |
| 每次运行的语句数 | 没有告警，发布新版本后看仪表盘 | `jabiz.process.statements{process}`：`QB_ATTEMPT_START` / `QB_ATTEMPT_SUBMIT` 的平均超过语句预算（`AttemptStatementBudgetIT`：开始共 10、付奖的提交共 13，指标不含 `COMMIT`，即 9 与 12；写缓冲的应急开关关时为 11 与 19）的 1.2 倍即查原因——锁内语句变多会直接降低热门发布的容量 |
| 流程错误 | 平台 `jabiz-process-errors` | 503 以外的错误；查询超时（`QUERY_TIMEOUT`）的 503 在仪表盘上看 |
| 核对差异（§7.2） | QuizBuks `qb-reconcile-diff`（仪表 `qb.reconcile.differences`，本实例最近一次核对的差异数）、`qb-reconcile-missing`（26 小时没有成功的核对）；平台 `jabiz-job-failed` | 差异本身在 `qb.admin.recon-runs` 与待办（权限 `qb.reconcile`）；仪表在重启后为 0，直到下一次核对 |
| 转账失败（§7.4） | QuizBuks `qb-transfer-failed`（`qb.stripe.transfer` / `transfer-check` 的作业 `FAILED` / `DISCARDED`）；平台 `jabiz-job-item-failed`（`qb.transfer-run`、`qb.transfer-stale` 的项） | 处于 `CHECK` 超过 2 小时的转账：平台管理系统财务页"转账"按状态筛选（没有指标） |
| Stripe（§7.1） | QuizBuks `qb-stripe-webhooks`（`stripe` / `stripe-connect` 的 Webhook 被拒或失败）、`qb-stripe-calls`（调用失败 > 5 %）；平台 `jabiz-inbound-rejected`、`jabiz-external-call-errors` | 资金相关，QuizBuks 的两条为 `page`；Stripe Dashboard 的端点"失败的投递"同时会发邮件 |
| 事件消费 | 平台 `jabiz-outbox-failed` | |
| 分录导出被拒（§7.3） | QuizBuks `qb-journal-export-rejected` | 看错误码 |
| AI 作业暂停（§7.8） | QuizBuks `qb-ai-paused`（仪表 `jabiz.external.job.held{job_type=~"qb.ai.*"}`，不含 AI 问题解答的 `qb.ai.help`） | 缺省 `JABIZ_ALERT_QB_AI_HELD_MAX=1`：AI 有意关闭时不告警；开启 `qb.ai.enabled` 后在 `.env` 设为 `0` 并重启 LGTM，此后暂停超过 5 分钟即告警 |
| AI 问题解答的用量（§7.34） | QuizBuks `qb-help-usage-high`（仪表 `qb.help.usage.percent`：本月已用 `qb.help.global-monthly-tokens` 的百分比，作业结局与每日任务 `qb.help-usage` 更新） | 缺省 `JABIZ_ALERT_QB_HELP_USAGE_PERCENT=80`；到 100 % 时新的提问被拒（可直接转人工），到月底或经受控变更调高上限 |
| AI 费用接近美元阈值（§7.53） | QuizBuks `qb-help-cost-high`（仪表 `qb.help.cost.percent`：本月帮助与审核人翻译核对的估算美元占 `qb.help.global-monthly-usd-alert` 的百分比，作业结局与每日任务 `qb.help-usage` 更新；仪表带月份，换月后读 0） | 缺省 `JABIZ_ALERT_QB_HELP_COST_PERCENT=100`；只提醒，不停。每日任务同时给财务和超级管理员建待办 `qb.help.cost-high`（每月至多一个，上个月的也检查，不自动关闭） |
| AI 额度到期的项数（§7.56） | QuizBuks `qb-ai-expire-items`（26 小时内 `QB_AI_CREDIT_EXPIRE_ITEM` 的流程数，即每日任务 `qb.ai-credit-expire` 的项数） | 缺省 `JABIZ_ALERT_QB_AI_EXPIRE_ITEMS_MAX=1000`；只提醒。一次至多 10000 项，其余留到次日；规模见 §7.56"AI 额度的到期" |
| 任务 | 平台 `jabiz-job-failed`（`FAILED` / `PARTIAL`）、`jabiz-job-locked` | 包括 `qb.analytics`、`qb.usage-snapshot`、`qb.fee-*`、`qb.broadcast-*` 等每个任务 |
| 站内信、平台费、邮件补发 | 平台 `jabiz-job-item-failed`、`jabiz-outbox-failed` | 平台费的核对项 `FEES_RECEIVABLE` 属于 `qb-reconcile-diff`；`sys_mail_message` 中 `FAILED` 增多看发件服务商；徽标模板 `qb.app.inbox-unread` 的耗时（目标 < 5 ms，`perf/Q7c-inbox.md`）在仪表盘上看 |
| 发起方分析（§7.7）、资源占用的计量（§7.22） | 平台 `jabiz-job-failed` | 30 分钟内没有成功的分析、当天缺少计量快照（`SELECT max(snapshot_day) FROM qb_usage_day` 早于今天）：仪表盘与只读查询 |
| 邮件发送（T15） | 平台 `jabiz-outbox-failed`，标签 `consumer=jabiz.mail`（每次发信失败都算一次失败的投递；持续 15 分钟即告警，标题是"Event delivery failing"） | 邮件服务器连不上或认证失败：`sys_mail_attempt` 的 `detail`、`troubleshooting.md` T15、`DEPLOY.md`"2b"。告警邮件本身经 Grafana 的 `GF_SMTP_*` 发出：与应用的发信走同一条路时一起断，上线后让它们分开 |
| 安全 | 平台 `jabiz-refresh-reuse-granted`、`jabiz-refresh-reuse-revoked`（F-F6） | |
| 地址库 | 平台 `jabiz-geoip-stale`、`jabiz-geoip-empty`（P5） | |
| 境外视频（F-S11，§7.24） | 平台 `jabiz-job-failed`（`qb.region-check`、`qb.region-refusals`）；地址库的待办 `qb.region-check`（权限 `qb.admin.region.monitor`，只有总部）；被拒次数在 `/admin/qb/region` | 地址库的待办出现（缺失、读不了或过旧）；某天被拒次数突然上升（地址库误判，或发布方大量用了境外视频；`jabiz.process{process="QB_ATTEMPT_START", outcome="rejected"}` 在仪表盘上看） |
| 知识结构图（F-S2，§7.27） | 平台 `jabiz-job-failed`（`qb.tree-check`、`qb.tree-recheck`、`qb.tree-review-remind`、`qb.tree-node-counts`、Q118d 的 `qb.achievement-records` 与 `qb.achievement-records-daily`、Q118d-2 的 `qb.achievement-reaward`、F-S5 的 `qb.tree-certificate-retry`）；每日核对的待办 `qb.tree-health`（权限 `qb.admin.trees.read`）；审核提醒的待办 `qb.tree-review` | `UNLIT_PASS` 连续两天出现（点亮的事件消费或 `QB_TREE_EVALUATE` 一直失败）；`ORPHAN_LIT` 出现；`REVIEW_OVERDUE` 持续增加（审核方人手不足）；`GATE_INVALID` 出现（门槛参数指不到可点亮的节点，功能对所有人关闭）；`CERTIFICATE_MISSING` 出现（有证书名称、没有撤销的点亮没有证书，每日补发之后仍缺：补发任务一直失败）；`CERTIFICATE_OF_ERASED` 出现（已删除账号被写入了证书行，下一次任务会删除）；Q118d 的 `AWARD_MISSING` 出现（颁发成就的点亮没有得到记录，`qb.achievement-records` 一直失败，§7.62）；Q118d-2 的 `REAWARD_STUCK` 出现（"现在就判断"一天未结束，`qb.achievement-reaward` 一直失败，§7.62） |
| 题库（F-S6，§7.37） | 平台 `jabiz-job-failed`（`qb.content-check`）；每日核对的待办 `qb.content-health`（权限 `qb.admin.quiz.read`） | `SNAPSHOT_NEAR_LIMIT` 出现（某个版本的快照超过上限的 80 %，题库再增长即不能保存下一个版本） |
| 应用的磁盘 | 平台 `jabiz-disk-usage`（`JABIZ_ALERT_DISK_PERCENT`，缺省 80，F-F13）；应用停止时没有这个指标，由 `jabiz-metrics-absent` 告警 | 应用测量两个文件系统：工作目录 `/app`（在容器的文件系统上，也就是服务器上存放 Docker 镜像与容器日志的那块盘，T8 满的就是它）与上传文件的卷。处理：`df -h /`、`docker system df` 看占用；旧镜像部署时自动只留最近几个（`DEPLOY.md`"旧镜像的清理"，`QB_DEPLOY_KEEP_IMAGES`），仍不够时删不用的镜像与已停止的容器（`docker image prune`、`docker container prune`，只删没有容器在用的），再看日志与上传文件；扩容。试发：`tools/ops/alert-fire-test.sh disk <目录>` |
| 数据库主机 | **托管方或主机监控的告警**（不由应用测量；pgBackRest 的备份与 WAL 归档见 `deploy/quizbuks/DEPLOY.md`"备份"，失败由死人开关与邮件通知） | WAL 归档延迟 > 15 分钟、最近的基础备份超过 26 小时、数据库所在磁盘 > 80 %、连接数、死锁 > 0、`pg_stat_statements` 的前几名 |
| 主机 | 主机监控 | 应用或数据库的 CPU 在业务高峰持续 > 70 %（§6）、内存、JVM 堆 |

日志：结构化 JSON（`LOGGING_STRUCTURED_FORMAT_CONSOLE=ecs`）；`Platform check failed` 是平台的规则 `jabiz-platform-check-failed`（Loki）；`quizbuks: WARNING`、`Inbound webhook request of … rejected` 在 Loki 中查看（Webhook 被拒另有指标上的告警）。日志与追踪中不应出现密钥、令牌与原始卡信息（平台已遮蔽；发现即视为缺陷）。

## 6. 容量

来自 `perf/Q10a-load-test.md`（本机 4 vCPU、应用与数据库同机，绝对值偏低，适合前后比较）：平台 16p-2 之后单个热门发布约 **45–54 次完成 / 秒**（§11，本机安静时），每秒 50 次在本机达到（提交 p95 158–1048 ms），但**没有 1.3 倍的余量**：上线前必须在目标规格上重测。

- **2 ÷ 许可持有**：每个发布每族 2 个许可，热门发布的容量 ≈ 2 ÷ 每次完成的许可持有时间（`jabiz.process` 减去 `jabiz.process.admission` 的排队，饱和时测得），应高于预期峰值的约 **1.3 倍**；或直接用锁内时间：容量 ≈ 1 ÷ 提交在发布锁内的时间（报告 §9.4、§10.3）。
- **`max-active` ≥ 同时热门的发布数 × 4 + 1**：一个热门发布至多占 4 个许可（开始 2 + 完成 2），否则其他发布的答题在队列里等许可；提高 `max-active`（`jabiz.process.admission.max-active`）时把连接池设为它的两倍（读取另需一半连接）。
- **CPU < 60–70 %**：在预期读取量下，应用与数据库的 CPU 保持在约 60–70 % 以下；88 % 时许可持有翻倍、吞吐减半（§8.3 第 4 条）。
- **上线前在目标硬件上重测**：压测程序放在另一台主机，读者按预期的读取量限速（`LOAD_READ_RATE`），对打包的 jar 运行 `./gradlew :quizbuks:loadTest`（`LOAD_*` 参数，`LOAD_METRICS=yes` 从回环的管理端口读许可持有与语句数）；确认峰值低于饱和点并有 1.3 倍余量，结果写进报告。
- **大题库与继续答题**（上线清单"性能"）：`LOAD_QUESTIONS`（题数，缺省 2）使版本快照变大，开始、继续与提交都随之变重；`LOAD_CONTINUE=yes` 让每个学者在开始之后再打开一次答题（`QB_ATTEMPT_START` 对进行中的答题即继续），单列一行。
  本机对比（60 人、16 并发，2026-11-08，应用与数据库同机、CPU 饱和，只看相对值）：2 题 24.5 次完成 / 秒，开始 p95 249 ms、提交 p95 566 ms；100 题 15.9 次 / 秒，开始 p95 444 ms、继续 p95 437 ms、提交 p95 656 ms。
  题库的题数现在是参数 `qb.content.max-questions`（缺省 1000，F-S6，§7.37）；抽题与乱序（F-S7）合入后，以 1000 题、每人抽 20 题重测（届时给压测程序加上抽题的参数）。
- 单实例：准入的队列与限流按实例（D45 的已知限制）；多实例时热门发布的锁仍在数据库中串行，加实例不提高单个发布的容量。

## 7. 常见故障

使用者（学者、发起方、店员、运营商）遇到的问题与给他们的解决办法记在 `docs/quizbuks/troubleshooting.md`（同时作为帮助页 FAQ 的底稿）；本节只写运维的故障。

**首次上线的功能与小节**（F-F14；规格 `first-launch-spec.md`）。每个首次上线的功能在下表中找到它的处理步骤；"随功能交付"的小节由该功能的 PR 写，写好后把这一格换成小节号（上线清单"运维"的最后一项检查这张表）。

| 功能 | 处理步骤 |
|---|---|
| F-S1 运营商化 | §7.13 |
| F-S2 知识结构图、F-S3 界面、F-S5 节点证书 | §7.27 |
| F-S4 点亮的好处 | §7.41 |
| F-S6 题库、F-S7 抽题与乱序 | §7.37；容量 §6 |
| F-S8 屏蔽 | §7.30 |
| F-S9 主题词 | §7.26 |
| F-S10 竖屏短视频 | §7.25 |
| F-S11 境外视频与中国大陆 | §7.24 |
| F-S12 视频共享、F-C3 共享视频 | §7.28 |
| F-S13 推送与曝光的计数 | §7.31 |
| F-S14 视频使用台账 | §7.32 |
| F-S15 任意网址的视频 | §7.29 |
| F-C1 资源库 | §7.21 |
| F-C2 资源占用的计量 | §7.22 |
| F-C4 发起方包 | §7.33 |
| F-C6 链接图片 | §7.36 |
| F-C7 从官网生成资料 | §7.46 |
| F-C8 邮件文字、F-C9 信纸 | §7.45、§7.44 |
| F-C10 AI 问题解答 | §7.34 |
| F-C11 商品上限 | §7.23 |
| F-M1 可支付平台费的账户 | §7.38 |
| F-M2 赠送平台费 Kudos | §7.39 |
| F-M3 企业实名认证 | §7.42 |
| F-M4 运营商的账、F-M11 运营商归属 | §7.43 |
| F-M5 提交时的资金检查与预付款 | §7.47 |
| F-M6 配送费 | §7.48 |
| F-M7 受众规则费（退回与贷项凭证） | §7.50 |
| F-M8 曝光费 | §7.54 |
| F-M9 AI 额度 | §7.56 |
| F-M10 平台承担的 AI | §7.53 |
| F-M12 运营商结算 | §7.60 |
| F-M13 账单与收据 | §7.57、§7.58 |
| F-M14 月报与核对 | §7.52、§7.55 |
| F-M15 封禁与抹除 | §7.51、§7.59 |
| F-F3 发起方页面的区域 | §7.40 |
| F-F6 刷新令牌的重用宽限 | §5（安全） |
| F-F8 AI 获客的开关 | §7.14 |
| F-F10 首次上线的资金开关 | §4"首次上线的开关" |
| F-F11 样板发起方 | §7.49 |
| F-F13 CI 与运维 | §2、§5 |
| F-F1、F-F2（平台模板）、F-F4（学者 App 的布局）、F-F5（用词）、F-F7、F-F9（帮助问答，在 `troubleshooting.md`）、F-F12（测试）、F-C5（提示词模板） | 没有运维步骤 |

### 7.1 Webhook 签名失败

- **现象**：`jabiz.inbound.receive{result="REJECTED", reason="no_match"}`； Stripe Dashboard 该端点的投递 400；充值停在"处理中"、收款账户停在"待开通"。
- **原因**：签名密钥与端点不符（换了端点或滚动了密钥而没改环境；账户端点与 Connect 端点的密钥配反）；`too_old`：服务器时钟偏差或代理延迟太久。
- **处理**：在 Stripe Dashboard 复制该端点的签名密钥，与环境中的比较（只比较末尾几位）；滚动期间按 §1.3 同时配新旧两个；修正后在 Stripe Dashboard 对失败的事件"重新发送"（Stripe 自动重试最多 3 天）。
  已过期而未到账的充值由每小时的 `qb.topup-stale` 在支付页过期一小时后向 Stripe 核实入账，不需要手工入账。检查 NTP。

### 7.2 核对差异

- **现象**：每日核对 `DIFF`，平台管理系统待办（`qb.reconcile`），`qb.admin.recon-items` 列出差异项（钱包与账本、待支付、2110 合计、账本平衡、充值与分录）。
- **处理**：按差异项的种类在平台管理系统读对应的记录与分录；**不直接改表**（只追加表有触发器，普通表的修改会让核对与审计更难对上）。账本只经冲正修正（`LEDGER_REVERSE`，由对应的业务流程）；
  确属缺陷时开问题、写复现测试再修。差异消除后的下一次核对为 `OK`，分录导出才能继续（它要求月末之后最近一次核对为 `OK`）。
- **核对没有运行，而是失败**（`qb-reconcile-missing`，任务的运行记录中 `QB_RECONCILE_RUN` 失败、错误为 "A reconciliation template returned the check code …"）：某个核对模板给出了 `ReconChecks.ALL` 之外的码（拼错，或超过列宽 30 被截短）。整次核对失败，而不是悄悄少核一项。这是缺陷：开问题、写复现测试再修（`ReconChecksTest` 检查模板中的码都已知、都不超过 30 个字符）；修好部署后补跑错过的时刻。
- 1110（Stripe 余额）与 Stripe 实际余额的出入（争议手续费、不退还的手续费、测试资金）不在核对中，由财务按 Stripe 报表调整。

### 7.3 分录导出被拒

导出前一次报告全部问题（`QB_JOURNAL_EXPORT` 422）：

| 错误码 | 处理 |
|---|---|
| `QB_JOURNAL_PERIOD_OPEN` | 该月（日本日期）还没结束 |
| `QB_JOURNAL_PERIOD_NOT_NEXT` | 按顺序导出：先导出更早的月份 |
| `QB_JOURNAL_RECON_NOT_OK` | 月末之后最近一次核对不是 `OK`：先处理 §7.2 |
| `QB_JOURNAL_ACCOUNT_UNMAPPED` / `_INVALID` | 科目映射缺失或代码不合格（`[A-Za-z0-9][A-Za-z0-9._-]{0,19}`）：受控变更 `qb.journal.account.<科目>` |
| `QB_JOURNAL_UNBALANCED` | 借贷不等：缺陷，开问题 |
| `QB_JOURNAL_TRANSACTION_OPEN` | 库中有打开太久的事务：查 `pg_stat_activity` 中 `xact_start` 最早的会话（多半是手工的 `psql` 或卡住的批处理），结束它后重试 |
| `QB_JOURNAL_TOO_LARGE` | 一笔交易超过半段：缺陷或异常数据，开问题 |
| `QB_JOURNAL_NOTHING_POSTED` | 该期没有分录（正常） |

**凭证按发起方的科目**：2110、2160、2190、1130（应收平台费）与 2180（预付款）每个发起方、借贷各一行（`sponsor_id` 为发起方），会计系统按客户辅助账导入；其余科目每个科目、借贷各一行。明细中每一行的 `line_no` 是它所属的凭证行，同一行号的明细合计等于该凭证行（`JournalFeeAccountsIT`）。本修复（#683）部署之前导出的凭证中 1130 与 2180 没有发起方（1130 每个发起方一行但 `sponsor_id` 为空、明细的行号对不上；2180 全体合为一行）：这些月份不重新导出，需要时按明细文件中分录的来源核对。

### 7.4 卡住的转账

- **现象**：转账停在 `SENDING` 或 `CHECK`；待办"转账结果不明"；`jabiz.external.job{job_type="qb.stripe.transfer"}` 失败。
- **机制**：结果不明（超时、429、5xx、租约丢失）时进入 `CHECK`、**不冲回**，每小时的 `qb.transfer-stale` 按 `transfer_group = qb-<转账号>` 向 Stripe 查询定论（只有晚于发送结束至少 10 分钟的"没有"才冲正）。
- **处理**：等下一次 `qb.transfer-stale`（每小时 47 分）；在 Stripe Dashboard 按转账组 `qb-<转账号>` 搜索确认；看 `GET /api/external-jobs/{作业号}`（`external-job.read`；没有列表接口）中该作业的状态、尝试次数与最后的错误码。作业号以只读账号按转账号查：`SELECT job_id, job_type, created_time FROM sys_external_job WHERE reference = '<转账号>' ORDER BY job_seq`（发送 `qb.stripe.transfer` 与核实 `qb.stripe.transfer-check` 各有作业）。
  **不要**在 Stripe Dashboard 手工再转一笔或在库中改状态：重复转账只能事后追回。用户因 3 次失败或被撤回而暂停时，财务确认原因后 `QB_TRANSFER_HOLD_RELEASE` 放行。
- 余额不足（`balance_insufficient`）不是卡住：该笔立即冲正，次日以新转账重试；持续出现说明资金调度不够（§4 最后两条）。

### 7.5 退款与争议的差额

- **现象**：待办 `REFUND_SHORTFALL` / 争议差额，充值的 `refundShortfall` / `disputeShortfall` 不为 0。
- **机制**：退款与败诉的争议只能从发起方可用余额扣回（Kudos 已作为奖励付出的部分扣不回），余下记为差额、开待办；**记下后不再自动扣回**。
- **处理**：财务线下向发起方追收（或核销），在待办中写明处理结果并关闭。退款只能在 Stripe Dashboard 发起（QuizBuks 不提供退款流程），发起前先看发起方的可用余额以预估差额。
  待办 `UNKNOWN_PAYMENT`（退款晚于充值确认且充值当时未入账）须在充值入账后人工对照（README"充值与核对"）。

### 7.6 提交时过载（503）——已知的上线风险

- **现象**：热门发布上 `QB_ATTEMPT_SUBMIT` 返回 503 `PROCESS_BUSY`（`jabiz.process.admission{family="qb.pub", result="QUEUE_FULL"|"WAIT_TIMEOUT"}`），App 显示"人多，正在重试"；截止前按下的提交可能排队、重试到截止加宽限之后，以 `EXPIRED` 结束（超时任务以已保存的答案结束，可能少了最后不到一秒的改动）。
- **原因**：锁拆分之后开始一侧有余量，人人进入答题，过载落在提交上（`perf/Q10a-load-test.md` §10.3 第 3 条）；单个发布的容量本机约 45–54 次 / 秒（16p-2 之后，报告 §11）。
- **处理**：
  1. 看是否单个发布：平台管理系统发布页的完成人数与 `jabiz.process.admission.waiting` 按族；
  2. 机器 CPU 是否 > 70 %（读取量是否异常：爬虫、首页刷新）→ 扩 CPU、拦截异常流量；
  3. 必要时内容管理员**暂停**该发布（`QB_PUBLICATION_PAUSE`：立即停止新的开始，进行中的会话照常提交），队列消化后恢复（`QB_PUBLICATION_RESUME`）；
  4. 事后：用户投诉 `EXPIRED` 时按会话的已保存答案与结果解释；评估开始一侧的背压（报告 §10.3 的可选缓解）与报告 §11.4 的其他选项。
- **上线前**：在目标硬件上确认预期峰值低于饱和点（§6）。

### 7.7 发起方分析的数据（Q9e）

- **任务** `qb.analytics`（每 10 分钟，:00、:10 …；逐项任务，每项一个事务的 `QB_ANALYTICS_ITEM`）：读进行中、暂停、预算不足、1 天内结束与结束后尚未定稿的发布，按发布编号分块（每块一项），把计数的增量写进按小时的桶，从水位线读已完成的会话（滞后 5 分钟）；结束 30 分钟后每个发布一项整体重算并定稿；最后一项写运行记录并删除 400 天前的小时桶（每次至多 2 000 行）。不取业务锁，不影响答题。
  **一项失败不影响其他项**：其他项照常提交，运行记为 `PARTIAL`，失败的项由平台退避后在以后的运行中重试（平台的任务项记录中有错误），其间该块的发布的数字停在上次。
  发起方页面首页上的"每 10 分钟更新，最近更新 hh:mm"就是这个任务最近一次运行的时刻（`qb_stats_run` 中 `job = 'qb.analytics'` 的行，`zone` 是它按哪个时区分日：`jabiz.fiscal-year-zone`，日本部署 `Asia/Tokyo`）。
- **每题的"被抽到"**（F-S7，`QbQuestionStat.drawn`）：已结束（完成或超时）的答题中被给出这一题的次数，**完成后才计入**：进行中的答题不算，结束后由下一次运行计入（总部 2026-11-09 确认）。与其他每题数字一起按最小分组发表；今天它与完成数相同。发起方的题目统计在这一栏旁注明"完成后才计入"。
- **参数** `qb.stats.min-group`（普通参数，缺省 5，任何值都至少按 3）：分组小于它时每题正确率、平均用时与超时人数不显示，且这些数字只在新增至少这么多个完成后才变化。调大立即生效（模板按现值隐藏）；调小只在下次新增够数时显示新值。
- **配置**（`application.yml` 的 `quizbuks.analytics.*`，通常不改）：`chunk-size`（每块的发布数，缺省 100，至多 200）、`max-attempts-per-chunk`（每块每次至多读的已完成会话，缺省 50 000，至多 200 000；热门发布每 10 分钟约 3 万个，`perf/Q9e-analytics.md`）、`max-recount`（结束后整体重算的发布至多有多少个完成，缺省 1 000 000，使重算在读取时限 2 分钟之内；更大的发布在逐块读完之后不重算即定稿）。
  部署时区 `jabiz.fiscal-year-zone` 只能是 `UTC` 或地区名（如 `Asia/Tokyo`）：`+09:00`、`GMT+9`、`Etc/GMT-9` 这类偏移写法在 PostgreSQL 中方向相反，启动检查拒绝（类别 `QUIZBUKS`）。
- **停机与补跑**：任务停了之后的第一次运行把期间的增量全部记在停机前最后一次运行的那一小时，并标 `gap`（趋势注明），累计数字始终正确；积压的会话按块上限分几次读完。不需要手工补跑；同一计划时刻重复运行不会重复计数。
- **告警**：`jabiz.job.run{job="qb.analytics", result="PARTIAL"}` 连续出现（某一项一直失败：看任务项的错误，常见为读取超时或约束）；最近一次运行早于 30 分钟（发起方页面的"最近更新"随之变旧）。运行时间见 `jabiz.process{process="QB_ANALYTICS_ITEM"}`，热门发布积压时变长。
- 日志中的 `Analytics: the counters of publication … went down` 表示计数被别的方式改动（计数只增不减），该发布本次不写；`… recounted … finalized anyway` 表示结束一天后整体重算与计数仍不一致，按重算的值定稿：两者都应调查。

### 7.8 AI 生成题目（Q8a、Q8b；封面 Q98a 撤销）

- **开关与限额**（平台管理系统 `/qb/ai`，受控参数）：`qb.ai.enabled`（缺省 false）、`qb.ai.model`、`qb.ai.effort`、`qb.ai.sponsor.daily-jobs`（20）、`qb.ai.sponsor.monthly-tokens`（200 万）、`qb.ai.global.monthly-tokens`（5 000 万）；普通参数 `qb.ai.candidates.expire-days`（7）与只用于估算的价格 `qb.ai.price.*`。限额在 `qb.ai:<发起方>` → `qb.ai:*` 锁内按已记录的用量与未结束作业的预估检查（全体上限也加上所有发起方未结束作业的预估）；一个作业的预估是 3 次尝试各自完整的输入与所要的全部输出（`max_tokens` 随题数：4 000 + 600 / 题，至多 16 000；effort `high` 时一次至多 10 题）。
- **作业** `qb.ai.questions`：每次尝试至多 5 分钟（请求本身至多 `QB_AI_REQUEST_TIMEOUT`，缺省也是上限 2 分钟）、3 次尝试（429、408、5xx、529、超时、断线与回退忙时的拒答重试，退避 10 秒起、至多 2 分钟；其他拒答、截断、其他 4xx 立即失败）、全实例并发 `QB_AI_MAX_CONCURRENCY`（缺省 4）。**这个并发是每种作业各自的**：题目 `qb.ai.questions` 与封面 `qb.ai.cover` 各至多这么多，所以同时打到提供方的调用至多是两者之和（缺省 4 + 4 = 8）；按提供方的速率限制与堆（见下面"PDF 资料"）取值时按和计。提供方不按幂等键去重：重试可能重复计费，用量按每次尝试记录，也计入限额；**没有得到回答的尝试**（超时、断线、回答过大）按预估计入（带 PDF 的请求按提供方数出的输入，其他按文字的估计，加所要的全部输出），因为提供方可能已为没人读到的回答计费。
  **用量与预留**：带 PDF 的请求不带提供方的回退（`fallbacks`；复审 M-a：回退会在另一个模型上把输入再算一次，计费就会超过计数），所以每次付费的 PDF 调用正好是计过数的请求，**每次计过数的调用的输入不超过预留**；带 PDF 的请求被拒答时由下一次尝试重试（再计一次数）。
  只有文字的请求不计数、只按文字估计，并照常带回退：它的实际输入可能超过预留（回退时约为两倍）。某次尝试的实际用量超过请求为它预留的会记一条告警日志 `AI usage of one attempt above its reservation (job type …)`（只有作业种类，不含编号，D16）：偶尔出现可以接受，经常出现时调高预估或月上限。
  **价格**：`costUsd` 按每次调用计价。较大的两个模型不论提示多长都是同一价格；最小的模型在一次调用的输入超过 10 万 Token 时整个调用按较高的长提示价格计（`AiCost`），所以按每次尝试分别计入，不按作业平均。
- **任务** `qb.ai-expire`（每日 18:43 UTC）：把过期未校对的候选从作业中移除（之后不能再加入；提供方的原始回答仍在平台只追加的 `sys_external_job` 结果中），逐项一个事务。
- **提供方故障**：平台管理系统 `/qb/ai` 的"最近的请求"按失败原因看（`QB_AI_RATE_LIMITED`、`QB_AI_PROVIDER_UNAVAILABLE`、`QB_AI_AUTH`：密钥错或被删，`EXTERNAL_CALL_FAILED`：没有回答）；长时间故障时以受控变更关闭开关（发起方页面显示"暂时不可用"，手动编辑不受影响；排队与重试中的作业随之暂停、不再用掉尝试次数，见下面第 2 步）。不自动切换到其他提供方。
- **事故时的紧急停止**（花费异常、密钥泄露），按快慢：
  1. **最快：在 Anthropic Console 吊销（删除）密钥**。立即生效、不需要部署或第二个人；之后每次尝试得到 401，作业以 `QB_AI_AUTH` 立即失败、不再重试（排队与重试中的作业都一样），发起方看到"暂时不可用"。恢复时新建密钥、改 `ANTHROPIC_API_KEY`、重启。
  2. **以四眼关闭开关 `qb.ai.enabled`**：受控参数，**需要两位管理员**（一位在 `/qb/ai` 提出、另一位发布），所以不是一个人能立刻做到的。发布之后：新的请求一律 `QB_AI_UNAVAILABLE`；
     两种作业类型声明了 `enabledBy("qb.ai.enabled")`（平台 16v-2，D52 第 4 条），**每个实例在约一个轮询间隔（`poll-interval`，缺省 1 秒）之内**不再领取 `qb.ai.questions` 与 `qb.ai.cover` 的作业：
     排队的与等待重试的作业**原地等待**，不调用提供方、不用掉尝试次数、不失败；**正在运行的尝试照常进行到结束**（处理器看不到开关），其用量照常计入。参数读过之后才关闭时，那一次轮询仍可能多领取一轮。
  3. **逐个取消作业**：持有 `external-job.cancel` 的管理员（平台的 `ADMIN` 角色）对作业调用 `POST /api/external-jobs/{作业号}/cancel`（作业号在 `/qb/ai` 的"最近的请求"与 `qb.admin.ai-jobs` 中）：没在运行的（包括第 2 步暂停中等待的）立即结束、正在运行的在本次尝试后结束、不再重试；作业结束后平台调用两种作业类型的取消结局 `QB_AI_JOB_CANCELLED`（平台 D52 第 2 条），它关闭本地作业（`QB_AI_STOPPED`），没有尝试运行过的不计费。
  **没有 Console 权限、也找不到第二位管理员时**（只有基础设施的权限）：把 `ANTHROPIC_API_KEY` 改为占位值（如 `revoked-placeholder`）并重启全部实例。之后每次尝试得到 401，作业以 `QB_AI_AUTH` 立即失败、不再重试（排队与重试中的也一样，与第 1 步相同；正在运行的尝试照常结束），
  新的请求仍会被接受并随即失败。能联系上 Console 的负责人或第二位管理员后，按第 1、2 步处理，再换回真实密钥并重启。
  **不要**为此设 `JABIZ_EXTERNALJOBS_EXECUTOR_ENABLED=false`（`jabiz.external-jobs.executor.enabled`）：它停掉本实例的**全部**外部作业，包括 Stripe 的转账与核对（`qb.stripe.*`），资金流程随之停住。
  **暂停期间的作业**（第 2 步之后）：仍是未结束的作业，所以**照常计入发起方同时未结束的上限**（每发起方 2 个、每模版每种类 1 个）与月 Token 的预留；发起方在编辑器中看到它仍在排队（`QUEUED`，面板注明 AI 暂停、请求会等待、可以取消），可以自己取消（不计费）。
  重新打开（同样四眼）后的下一次轮询即恢复，积压的作业按并发上限与退避逐步执行；长时间暂停后，不再需要的作业由发起方或第 3 步取消。日志在每个实例上只在变化时记一条 `External job type qb.ai.… is paused: parameter qb.ai.enabled …`（INFO）与恢复时的一条；量规 `jabiz.external.job.held{job_type}` 暂停时为 1。
  此前的本实例开关 `QB_AI_HALTED`（需要重启、让排队与重试中的作业以 `QB_AI_HALTED` 永久失败）已删去：第 2 步做到了它的事而不需要重启、也不让作业失败。
- **拒答**：请求带服务端回退（`fallbacks: "default"`，Haiku 无），回退后仍拒答即 `QB_AI_REFUSED`；`/qb/ai` 的"实际回答"列显示回退所用的模型。
- **取消怎样计费**（平台 16v-1 之后）：发起方取消（`QB_AI_CANCEL`）与运维停止（上面第 3 条）都取消平台的作业：排队中的不再调用提供方；正在运行的尝试照常进行到结束，回答被丢弃。作业结束后 `QB_AI_JOB_CANCELLED` 只运行一次，按平台记下的**实际用量**（全部尝试，含被取消的那次：处理器在每次调用后记下的输入、输出、回退模型与长提示的部分，没有得到回答的调用按预估）计入作业与月用量，美元估算同失败的作业（`AiCost`，不知道回答的模型时回退部分按回退模型的价格）；**没有任何尝试运行过的作业不计费**（不计入用量行）。
  此前的做法：发起方取消只改本地状态，平台的作业照常运行到完成（排队中的也会调用一次提供方），由完成或失败流程按实际用量计入；运维停止由 `QB_AI_JOB_STOPPED`（订阅 `jabiz.external-job.finished`）按**完整预估**计入。两者都已删去，同一作业只经取消结局计费一次。取消的作业计入用量行的作业数，但**不计为失败**（`failedJobs` 与平台管理系统 `/qb/ai` 的失败率只算失败的作业）。
  **没有记下用量的尝试**（平台 16w-1 之后，D52 第 5 条）：处理器在每次调用之后（没有回答的调用在放弃时按预估）就记下用量；实例在尝试中途崩溃或卡住、租约过期（或超时）而什么也没记下的尝试，平台在完成、失败与取消的结局中报告其**个数**，
  `QB_AI_JOB_COMPLETED`、`QB_AI_JOB_FAILED` 与 `QB_AI_JOB_CANCELLED` 对每一次都按没有回答的调用同一依据计入：作业为一次尝试预留的输入（作业参数 `reservedInputTokens`：文字的估计，带 PDF 的再加页数上限）加所要的全部输出（题目 `maxTokens(题数)`，封面按风格 `AiCoverJob.maxTokens`：图形 8 000、插画 12 000），美元按 `AiCost`（长提示的规则同记下的调用）。
  因此不再有计为零的尝试。迟到的实例（租约过期后才回来）的用量由平台记到那次尝试上；结局流程运行之前回来的，那次尝试不再算"没有记下"，按它实际报告的用量计入而不是按估计；之后回来的只出现在平台的用量报表（`jabiz.external_job_usage`）中，QuizBuks 不再改动已计的用量（按估计计入的那次可能偏高或偏低）。
  **有意偏高**：实例在到达提供方之前就死掉的尝试（计数 `count_tokens`、读文件或画图时）同样按完整的估计计入；带 PDF 的作业即页数上限（`QB_AI_PDF_MAX_PAGES` × 5 000，缺省约 50 万 Token）。平台只报告个数、不知道尝试走到了哪一步，所以按估计宁高勿低（D52 第 5 条）。
  **已知的偏低**：有回退模型的请求（只有不带文档的文字请求，Haiku 除外）没有得到回答时只计一次输入，而提供方的回退会把输入再运行一次、可能计两次；这一缺口是接受的，由提供方的支出上限兜底。
  提供方仍可能对重试重复计费，**提供方控制台上的支出上限仍是最后的防线**（上线前设好，§1.3）。
- **告警**：`jabiz.external_job` 中 `qb.ai.questions` 与 `qb.ai.cover` 的失败率；某发起方或全体本月用量接近上限（`qb.admin.ai-usage`）。
- **封面**：AI 生成封面已撤销（Q98a，`plans/Q98-covers.md`）。作业类型 `qb.ai.cover` 仍登记，只为让撤销前排队的作业结束：处理器不调用 Claude，以 `QB_AI_COVER_WITHDRAWN` 失败（不计费），之后的版本删去。
  **作业完成迟到的风险**：画好的图在作业结束时已登记为文件，到 QuizBuks 的完成流程（订阅作业结束事件）把它们写进作业的三列之前没有任何引用。事件投递停住（实例长时间停机、投递故障）超过 `orphan-after` 时，清扫可能先删掉这些图，之后的完成流程记下的是已删除的文件：作业显示为就绪，但图片显示不出、选定被拒绝（发起方丢弃后重新请求即可，用量照常计入）。恢复投递后不要手动重放早于 `orphan-after` 的封面完成；长时间停机后先确认事件已投递，再看 `/qb/ai` 中这段时间结束的封面作业。
- **PDF 资料（Q8b）**：所选的 PDF 资料作为文件本身发送（平台的文件输入，D50：登记时检查发起方能读该文件）：每个至多 `QB_AI_PDF_MAX_BYTES`（缺省 10 MiB，上限 20 MiB），一次请求的全部 PDF 合计至多 20 MiB，按至多 `QB_AI_PDF_MAX_PAGES` 页（缺省 100）预留。
  页数上限必须放得进模型的上下文窗口（三个可选模型都是 100 万 Token）：页数 × 5 000 加上最大的文字输入与输出不得超过它（约 179 页），也不得超过提供方每次请求的 600 页；否则启动检查 `AiPdfLimitsCheck`（类别 `QUIZBUKS`）拒绝启动。
  **服务器不解析 PDF**（Q8b 评审 H1、H2）：发起方的文件可以构造成在解析器的内存中无限展开（对象流炸弹，使 JVM 内存耗尽），也可以在页树中谎报页数，所以本地数页既不安全也不可信。作业在付费调用之前，以完全相同的请求调用提供方免费的 `POST /v1/messages/count_tokens`（同一外部服务 `anthropic`、同样的请求头；计数有自己的速率限制），以**提供方数出的输入 Token** 为准：
  超过请求为一次尝试预留的输入即 `QB_AI_PDF_TOO_LONG`（永久、不发送、不计费）；提供方以 400 说请求过长（超过上下文窗口或每次请求的 PDF 页数）同样是 `QB_AI_PDF_TOO_LONG`；提供方说某个 PDF 读不了（无效、有密码、加密、损坏）即 `QB_AI_PDF_UNREADABLE`（都永久，400 不计费）。
  这些文字 API 文档没有给出，按常见的说法宽松匹配（`ClaudeErrors`）；其他 400，尤其是以字段路径开头的校验错误（如 `messages.0.content.0.document…`），一律是 `QB_AI_REQUEST_INVALID`：那是我们自己的请求有错，运维应当看到并调查。
  计数本身断线、超时、429 或 5xx 照常重试、不计费，但**会用掉作业 3 次尝试中的一次**（复审 L-d）：计数接连失败的作业可能在发送之前就用完尝试而失败（不计费，发起方可重新请求）。之后的付费调用没有回答时按这个数计入。本地只查字节上限（存储的文件大小）。
  请求时还不知道页数，所以**按上限预留**：每页按 5 000 Token（文字与页面图像），3 次尝试，即缺省一个带 PDF 的请求预留约 150 万 Token，直到作业结束才按实际用量计；计数超过预留的作业在发送前即失败，带 PDF 的调用又不带回退，所以带 PDF 的调用计入的输入不超过预留。取消的 PDF 作业按实际用量计入（排队中被取消的不计费，预留随之释放）。发起方的月上限（缺省 200 万）因此只容得下一个进行中的 PDF 请求；常用 PDF 时提高 `qb.ai.sponsor.monthly-tokens` 或降低 `QB_AI_PDF_MAX_PAGES`（预留随之按比例减少）。
  作业输入上限 256 KiB（文字资料；Q8a 为 60 KiB），作业输入照旧永久存于平台的 `sys_external_job`，PDF 只记文件编号与摘要（内容随 `sys_file` 删除而删除）。
  **堆**：一次带 PDF 的尝试在内存中同时持有文件的字节、Base64 一份（只编码一次，计数与调用共用）、请求体的字节与平台发送时的副本，约为该请求 PDF 合计的 5–6 倍，即 20 MiB 的上限下每个运行中的题目作业约 120 MiB（封面作业不带 PDF）。JVM 堆至少按"基础 512 MiB + 120 MiB × `QB_AI_MAX_CONCURRENCY`"给出（缺省并发 4 时约 1 GiB 以上）；容器内存紧张时降低 `QB_AI_MAX_CONCURRENCY` 或 `QB_AI_PDF_MAX_BYTES`。

### 7.9 其他

- **邮件发不出**：`jabiz.mail` 的失败、发件服务商的退信；用户可在登录页重新请求验证邮件。
- **启动失败**：日志中的 `Platform check failed` 后列出全部问题（`类别 | 定位 | 描述`），逐项修正环境；`QUIZBUKS` 类别是本应用的检查（§4）。
- **证书、域名更换**：同时改 `JABIZ_MAIL_BASE_URL`、`QB_SPONSOR_LINK`、`QB_APP_LINK`、`QB_OIDC_REDIRECT_APP` 与 `QB_OIDC_REDIRECT_SPONSOR`（与 Google 控制台）与两个 Stripe 端点的地址。
### 7.10 投资人指标（Q27）

平台管理系统「QuizBuks 财务 → 投资人指标」（`/admin/qb/finance/investor-metrics`，`qb.admin.finance.read`）按 UTC 月给出发起方、学者、答题、奖品、邀请与资金的数字，起止月在地址中（缺省最近六个月，至多 36 个月；直接调用模板时超过 36 个月的部分不出现）。给投资人的数字每月初**签发**一次（页面上的「签发」，`REPORT_ISSUE`，带内容哈希存档），之后发出去的都取存档的那一份；临时查看用导出（CSV / XLSX / PDF）即可。数字按发生时间归月（发起方按审核通过、答题按开始、完成按提交、奖品按获得与领取、充值与奖励按支付），与 `qb.admin.monthly`（按过账时间）的资金列可能差几笔月边上的记录，口径见 `plans/Q27-investor-metrics.md`。

### 7.11 招商网站（Q31）

`/biz/` 是静态站点（`quizbuks-web/biz`），随 jar 一起构建与发布；照 /biz/ 原型（画板 B0–B10，2026-12-19 重做）。要改文案改 `src/content/{en,zh,ja}.mjs`（中文逐字照画板，三种语言结构必须一致，`pnpm test` 检查）。
唯一读服务器的是法律页（`/biz/legal/<terms|sponsor-terms|privacy|commerce|contest-rules|ai>/`，B9）：正文、版本、生效日与历史版本取自公开模板 `qb.public.legal` / `-history` / `-version`，没有已生效的版本即显示「尚未发布」；页面不写条款原文。旧地址 `/biz/surveys/`、`/biz/use-cases/` 是转到新位置的静态页。首页的「1 分钟看懂」与学者页的「怎么注册和登录」现在只有封面（视频待拍摄）。
费用页（`pricing`）写首次上线的收费：学者免费；发起方没有月费，付配送费、受众规则费、曝光费三种平台费，先用赠送额度（2026-12-13 定）。页面不写单价（单价是各运营商的价目表），页脚链接到特定商取引法的表示 `/biz/legal/commerce/`（App 的 `/taker/legal/*` 不变，Meta 与 LINE 的控制台填的是它）；`test/content.test.ts` 检查三种费用都在、不再写"全部免费"。页面的 `canonical`、`hreflang` 与 `sitemap.xml` 用完整地址，源自构建时的 `SITE_URL`（缺省 `https://quizbuks.com`，换域名时在构建环境设置）。裸域名 302 到 `/biz/`；中文与日文在 `/biz/zh/…`、`/biz/ja/…`，首次访问按国家转向（`localStorage` 记住切换；站内点击的语言从不被改）；语言切换全站只在页脚一处（B7）。

### 7.12 发起方的邮件服务器（Q29）

邀请邮件只经发起方在发起方页面右上角发起方名下的「邮件服务器」验证过的 SMTP 服务器、以发起方的名义发出（平台决策 D56）；平台自己的邮件（验证、重置、欢迎、给发起方的通知）仍经 `SPRING_MAIL_*`。
保存即经该服务器给发起方自己的地址发测试邮件：寄出即"已验证"，否则页面显示服务器或连接的回答（`qb_sponsor_mail_server.last_error`），邀请在验证之前被拒（422 `QB_INVITATION_NO_MAIL_SERVER`）。
平台拒绝的设置（主机不是公开域名、端口不在 25 / 465 / 587 / 2525、没有 TLS）在保存时按字段报错，不会保存。

- **发起方说邀请没寄到**：先看页面是否"已验证"；验证过的服务器在投递时拒收，是平台邮件尝试的 `FAILED`（`sys_mail_attempt.detail` 是服务器的回答，`sys_mail_message.sender_key` 是发起方的用户编号），Outbox 照常重试，绝不改经平台的服务器；邀请行此时已是 `SENT`。让发起方重新保存（再发一封测试邮件）或检查服务商的限制（发信配额、SPF / DKIM）。
- **`JABIZ_SEAL_KEY` 换了或丢了**：已存的密码打不开，投递记 `FAILED`（"cannot be opened"）；每个发起方重新输入密码并保存即可（页面照常），不需要运维介入。
- **发起方的服务器很慢**：投递事务等到平台的超时（`jabiz.mail.timeout`）；一次失败只让该轮投递停在它那里，下一轮继续其他邮件。

### 7.13 运营商（Q48a、F-S1）

每个发起方都由一个运营商负责：审核（入驻、发布、发起方主页与商品）、举报、兑换与数字奖品争议、奖励方式、获客（~~与认证~~已由 F-S2c2b 删去，D1）都在运营商管理系统 `/operator/` 中由运营商的成员做，审核即终审；平台只做财务、抽查、全局规则与应急，并在平台管理系统中**只读**查看全部运营商的这些列表（可按运营商筛选）（`plans/Q48-operators.md`、`plans/impl/F-S1.md`）。

**第一个运营商（上线前必做）**：没有默认运营商时，谁也不能申请成为发起方（入驻 422 `QB_OPERATOR_DEFAULT_MISSING`），平台管理系统首页（`/admin/` 登录后的"首页"）以红色提示"请先建默认运营商"。

1. 超级管理员先在「用户」中为负责人建账户（`invite`，本人经邮件设定密码），确认邮箱已验证；
2. 在「运营商」新建运营商：名称、联系人、联系邮箱、**负责人**（必填，按姓名或邮箱搜索）；第一个运营商自动成为默认运营商（"新发起方归此"），之后新建的可勾选"设为默认"；
3. 负责人的账号在同一事务中成为该运营商的**直营发起方**（已通过的入驻、不能改派的归属）。负责人本人在学者 App 登录（`/taker/`，邮箱已验证），打开「我的发起方」（`/taker/my-sponsor`），点「打开好好学习吧发起方」：还没有发起方角色时页面先静默加入、再打开 `/sponsor/`（平台的加入入口 `POST /api/auth/account/entries/sponsor/join`，流程不授予角色；加入之前在 `/sponsor/` 登录会被拒，日志为 `NO_ROLE`）；
4. 按下面"签下一个运营商"的第 2–5 步加第二位能审核的成员：直营发起方的发布由同一运营商的**另一位**成员审核（平台的"准备人不能审批"），只有负责人一人时每日核对报 `FEW_REVIEWERS`。

用首发配置时这四步由配置完成（§3"首发配置"）：默认运营商、负责人与它的直营发起方在内容阶段建立；`members` 写两位只持 `QB_OPERATOR` 的审核成员（示例 `first-launch-sample/first-launch.yml` 的 `reviewer-1`、`reviewer-2`，2026-12-24），本人接受邀请、绑定二次验证并得到角色后由首发加入运营商。成员不要写超级管理员：那是职责分离的冲突，首发因此不发布 `qb.sod.*`（`sodConflict`），发布之后超级管理员也不能审。

**签下一个运营商**：

1. 同上第 1–2 步建运营商（不勾"设为默认"）；
2. 在「用户」中为它的每位成员建账户（成员本人经邮件找回设置密码，管理员知道的密码不能接受受保护的授权），确认邮箱已验证；
3. 在运营商页面添加成员（按姓名或邮箱搜索；可勾选负责人。运营商已有直营发起方时，新的负责人只是负责人）；
4. 在「用户与角色」中给成员分配角色 `QB_OPERATOR`：这是受保护的授权（含 `approval.decide`），由另一位超级管理员审批后生效；运营商页面的成员表在授予之前标"尚无角色"。负责人与审核成员都要有它。**审核成员不要用超级管理员**：职责分离规则 `qb.sod.security-administration` 发布后，持有角色管理权限的人不能审批（发布了该规则时，平台也拒绝给超级管理员分配 `QB_OPERATOR`）；至少要有一位不是负责人、能审批的成员，否则直营发起方的发布没有人能审；
5. 成员登录 `/operator/`，第一次即要求绑定二次验证（角色要求）。

- **默认运营商**：至多一个。要换，在另一个运营商的页面"设为默认"（确认后取代原来的）；默认的不能停用、不能直接取消。默认只决定以后自己注册的发起方归谁，已有的不动。
- **新发起方归谁**：经运营商的开拓链接（`?src=` 的键）来的归该运营商（审核也由它做，Q48e-1），否则归默认运营商。运营商的语言只作展示与获客，不决定归属。提交入驻申请时即写入归属；发起方在发起方页面"发起方资料 → 概况"的"你的运营商"卡片上看到运营商的名称与联系方式（帮助底稿 `help/your-operator.md`）。
- **改派**（`QB_SPONSOR_OPERATOR_ASSIGN`，超级管理员在运营商页面的发起方列表中选目标运营商并写原因，历史在审计中）：目标须在运营、接收发起方；**直营发起方不能改派**（422 `QB_DIRECT_SPONSOR_FIXED`）。改派时：发起方（作为准备人）待审的审批请求与其待办经平台的 `APPROVAL_SCOPE_MOVE` 一起移到新运营商（调用者另需 `approval.scope.move`，只有超级管理员持有），已批准的不动；一次至多移动 `jabiz.approval.scope-move.max-items`（部署配置，缺省 500）个，超过即 422 `QB_SPONSOR_REVIEW_PENDING`，不分批：先请原运营商处理掉一部分，或请运维调高这个上限后重启；举报与数字奖品争议的待办在旧运营商处取消、在新运营商处重建；发起方收到站内信。已上线发布的收入仍归上线时的运营商。
- **成员离职**：负责人在运营商首页移除，或平台在运营商页面移除；下一次动作与下一次刷新会话即被拒。角色另在「用户与角色」中收回。离开的是负责人时，直营发起方仍是原账号（换负责人时的移交未定，见规格 F-S1 的未决）。
- **合同结束**：先把它的发起方逐个改派到其他运营商（直营发起方除外），再把运营商设为"已停用"：全部成员立即不能登录或操作。默认运营商要先把默认交给另一个才能停用。
- **每日核对**（任务 `qb.operator-check`，模板 `qb.admin.operator-health`）：没有默认运营商（`NO_DEFAULT_OPERATOR`）、没有运营商负责的发起方（`NO_OPERATOR`）、直营发起方不是恰好一个的运营商（`DIRECT_SPONSOR`）、能审核的成员不足两位的运营商（`FEW_REVIEWERS`：能审核即未移除、持有 `QB_OPERATOR`，且没有被已发布并启用的职责分离规则排除审批——`qb.sod.security-administration` 发布后超级管理员不算，未发布时（两账号的做法）照算；负责人算在内，两位中总有一位不是负责人，由他审直营发起方的发布）。有问题即给持有 `qb.admin.operators.read` 的人一个待办（每天一个），平台管理系统首页同样列出，并链到出问题的运营商或发起方。处理：建或指定默认运营商；为 `NO_OPERATOR` 的发起方改派；为 `FEW_REVIEWERS` 的运营商加一位持有 `QB_OPERATOR`、不是超级管理员的成员（或给已有的成员补上 `QB_OPERATOR`）。
- **审核积压**：平台管理系统首页的"各运营商的审核"列出每个运营商现在待处理的审核与最近 30 天决定的审核（模板 `qb.admin.operator-workload`），按列排序看谁积压；积压时联系该运营商的负责人，必要时改派发起方。
- **运营商看到什么**（Q59c-2、Q48e）：只有自己发起方的内容、发布、奖励与审核；兑换与电子奖品的列表含学者的显示名（处理兑换与争议需要）；发起方改派后，新运营商看得到它以前的发布；内容与头像的文件、国家与参数是公共的参考数据。运营商不读用户资料、财务、法律文本、参数与角色。
- **抽查**：「运营商审核记录」缺省只列未抽查的决定；有问题时记下说明，再由平台自己下架或封禁（运营商不能恢复平台的下架、不能解除平台的封禁）。
- **现金奖励的争议**（F-S1）：平台不处理。学者提出争议只通知发起方；双方解决后由发起方再次"标记已支付"（确认期限重新起算），或学者直接确认。平台的现金奖励列表只读、可按运营商筛选，没有裁决。
- **已有安装的授权**（F-S1）：`QB_SETUP` 只补、不收回。F-S1 之前已执行过 `QB_SETUP` 的安装，在「用户与角色」中从角色 `QB_ADMIN_CONTENT` 去掉 `qb.review.sponsor`、`qb.review.publication`、`qb.admin.reward-methods`、`qb.redemption.void`、`qb.digital.resolve`、`qb.prospect.use`、`qb.certification.manage`（`approval.decide` 保留，财务四眼要它），并去掉已删除的 `qb.cash.resolve`（任何角色上都去掉）；超级管理员角色补上 `approval.scope.move`（不是受保护的权限：再执行一次 `QB_SETUP` 即补）。原来由内容管理员做审核的人，改为某个运营商（通常是默认运营商）的成员并取得 `QB_OPERATOR`。测试系统直接重置数据库。
- **方案**（Q48e-2）：五种方案（每月固定费、平台分成；受控参数 `qb.operator.plan.<1..5>.fee|share`，`QB_SETUP` 提出 0/50%、20,000/40%、40,000/30%、60,000/20%、100,000/10%）。新运营商为方案 1；总部在运营商页面提出从以后某月起的方案，另一位管理员（`qb.topup.bank.approve`）在待办中批准后生效。
- **月结算**（Q48b、Q48e-2、F-M12）：每天 02:13（日本时间，1 日除外）任务 `qb.operator-settlement` 为每个运营商结算它最早的、已结束而还没有结算的月份：它的发起方的平台费（税前，种类在 `qb.operator.share.kinds` 中的，去掉成本部分）减去用平台承担的赠送额度付的部分，×（1 − 当月方案的平台分成），再减去当月方案的固定费（停用的运营商不收）、获客费用与扣除，余下的分成扣回运营商承担的赠送额度，记入运营商的账户（不够扣的结转到下月），并可签发结算单。发起方发布的奖励抽成不再进运营商的结算（需求方 2026-11-13 同意）。规则、就绪条件与核对见 §7.60。前提：分录导出的 `qb.journal.account.2140` / `5130` / `5140` / `4110` 已设。
- **提现**（Q48e-2）：钱都在平台。运营商负责人在运营商管理系统「账户」设银行账户（改后 `qb.operator.withdrawal.cooldown-hours` 小时内不能提现）、申请提现（至少 `qb.operator.withdrawal.min`，至多余额，同时一笔）；财务在「运营商提现」银行付款后点"登记付款"，另一位管理员在待办中批准后才过账（2140 / 1120），驳回即回到"已申请"；财务也可驳回申请并写理由。手续费由平台承担。Q48e-2 之前签发的结算单照旧逐张付款。
- **平台运营商不开放提现**（F-M12 a0，需求方 2026-11-13）：平台运营商（`defaultForNew` 为真的那一个，即自助注册的发起方所归的默认运营商）的账户不能提现：负责人申请即 422 `QB_OPERATOR_WITHDRAWAL_PLATFORM`，什么也不写；「账户」页不显示提现表单，改为一行说明。结算照常记入它的账户，转给直营发起方照常可用。默认运营商改为另一家后，以申请时的标志为准：新的默认运营商被拒，原来的可以申请。**部署本项前**查一次有没有平台运营商未结的提现申请：`SELECT w.withdrawal_id, w.amount, w.status FROM qb_operator_withdrawal w JOIN qb_operator o ON o.operator_id = w.operator_id WHERE o.default_for_new AND w.status IN ('REQUESTED', 'PAYING')`；有的照现有流程由财务处理（驳回或登记付款），本项不自动改它们。

### 7.14 AI 获客（Q48c）

AI 为运营商找发起方（F-S1：所有者一律是运营商；平台不自己获客，在平台管理系统中选一个运营商只读查看它的获客）、调研、写体验问卷与邮件，人批准后从所有者自己的邮件服务器发出（`plans/Q48-operators.md` §3、§7 Q48c）。开始之前：

1. 平台的超级管理员在平台管理系统「AI 获客 → 设置」的**平台开关**一栏（F-F8）勾选"运行 AI 获客"、选好模型（如 `claude-sonnet-5-5`）与强度、填理由后"提出"（只为改动了的参数各提一个受控变更），另一位持有 `control.publish` 的管理员在"受控变更"中发布（缺一个即两种作业都不被领取，`EXTERNAL` 启动警告）。该栏同时显示三个参数的现值、待发布的提案和搜索的运行时刻；所有者勾了"每天获客"而开关是关的时显示警告。`ANTHROPIC_API_KEY` 与 AI 出题共用；
2. 所有者（运营商的成员）在运营商管理系统的「AI 获客 → 设置」填发件人名称、住所与联系邮箱（法律要求的表示），登记并验证邮件服务器（建议独立的发件子域名与 Google Workspace / Zoho 等的 SMTP，不与平台的发件域混用），添加搜索方向，打开"每天获客"。

- **任务**：`qb.prospect-find`（每天 23:17 UTC，日本 08:17）每个启用的方向搜索一次（错过的时刻不补跑，设置页按读者的时区显示这个时刻）；`qb.prospect-research`（每小时 :23）调研找到的发起方，每天至多每日邮件数的两倍；`qb.prospect-send`（每 10 分钟）只在日本时间 9–18 点发出已批准的，每天至多每日邮件数。都是逐项一个事务。
- **跟进**（Q48d）：`qb.prospect-follow-up`（每小时 :37）为 7 天前发出、没有带来发起方的邮件发一次跟进，计入每日上限。
- **运营商的费用**（Q48d）：运营商每月的获客费用另受受控参数 `qb.prospect.operator-monthly-cap-usd`（美元，缺省 100）约束；月结算按 `qb.prospect.usd-jpy`（缺省 150）把当月费用折成日元从分成中扣除，扣不完的结转下月。汇率按需以四眼更新。
- **配置**：`quizbuks.prospect.max-concurrency`（每种作业的全实例并发，缺省 4）。
- **费用**：每次搜索 0.01 美元加 tokens（按所选模型的标价）；平台管理系统或运营商管理系统的「设置」页按月显示。达到所有者的每月上限后不再开新的找与研究，已批准的邮件照常发出。
- **事故**：Console 吊销密钥 → 在同一栏取消勾选并提出、另一位管理员发布（四眼关闭 `qb.prospect.enabled`）（排队的作业等待，不用掉尝试）→ 必要时平台的 `EXTERNAL_JOB_CANCEL` 逐个取消（类型 `qb.prospect.find` / `qb.prospect.research`）。投诉或要求停止时：平台管理系统「AI 获客」丢弃并勾选"屏蔽"，或 `QB_PROSPECT_BLOCK_ADD`（地址或整个域名，全平台不再发送）。

### 7.15 按规则计费（Q47c）

客户匹配的规则是平台的产品，运营商自定价格（`plans/Q47c-audience-billing.md`）。Q47c-1 只给出价目与报价，**不扣款**（扣款与退回在 Q87 之后的 Q47c-2）。

- **规则目录**：内容管理员（`qb.audience.rules.write`）在平台管理系统「受众规则」决定每种规则是否开放给发起方、是否计费、排序；没改过的规则即开放、计费。关闭的规则发起方不能再选，已提交的发布照旧。学者自己填的条件在同一页「新增条件」加，保存后马上可用；要计算的条件写一个文件夹、随下一次更新上线（`plans/impl/AUDIENCE-PLUGINS.md`）。没有定价的条件不收费。
- **价目表**：每个运营商一张（总部自己的 `direct` 价目表与参数 `qb.audience.price.fallback` 已由需求方 2026-11-09 确认删除，见 §7.50）：每种规则的日价与每次最低使用费，理由必填，历史在审计中。财务（`qb.audience.prices.write`）在平台管理系统为任何运营商改，运营商的负责人在 `/operator/` 改自己的。没有价目表的运营商下，规则按 0 计费。
- **费用** = max（最低使用费，Σ 所用计费规则的日价 × 天数），天数为发布期间按 24 小时向上取整；没用计费规则的不收。
- **开关**（受控参数，四眼）：`qb.audience.billing.enabled`（缺省关：报价为 0）、`qb.audience.fee.refund-unused-days`（Q47c-2 才起作用）。打开之前先设好各运营商的价目表（没有价目表的运营商下，规则按 0 计费）。提交发布时的预留与上架时的记费已在 F-M5、F-M7 上线，所以**首次上线即开**：首次上线的登记行是"生效行、值为开"，部署后执行一次 `QB_SETUP` 提出这三个参数（`qb.audience.billing.enabled` 的提案值为 `true`），由另一位管理员在价目表设好之后发布。

### 7.16 ~~协议答题（Q86）~~

~~三种协议理解的认证（`TERMS_APP_UNDERSTOOD`、`CONTEST_RULES_UNDERSTOOD`、`TERMS_SPONSOR_UNDERSTOOD`）、由官方账号出题并登记为认证的一轮（`QB_CERTIFICATION_ROUND_ADD` / `_CLOSE`，权限 `qb.certification.manage` / `qb.certification.admin`）、启动检查 `CERTIFICATION_LEGAL`~~已由 F-S2c2 删去（D3：答题卡；D1：认证、轮与记录，F-S2c2b）。同意的流程一字不改。以后在学者的平台图上建"了解条款"的节点（F-S3 的看图显示）。

- ~~**发起方的前置**（向导"客户匹配"一步要求先持有认证）~~已由 F-S2c2 删去（D4）。
- **已有安装**：已删除的权限 `qb.certification.manage`、`qb.certification.admin` 由 `QB_SETUP` 自动从所有角色（不只 QuizBuks 的角色）上去掉（输出 `permissionsRemoved`，审计中记为删除）：部署后执行一次即可，不用手工改「用户与角色」。排程在以后才开始的这类授予，在开始之后的下一次执行时去掉。

### 7.17 现金账户（Q87a）

发起方除学分钱包外有现金账户（科目 2160），平台上的钱，需要时一比一换成学分（`plans/Q87-fee-account.md`）。部署后执行一次 `QB_SETUP`（开立 2160、提出新参数），由另一位管理员发布。

| 受控参数 | 首个值 | 含义 |
|---|---|---|
| `qb.topup.targets` | `KUDOS,CASH` | 充值可以进入的地方；只给一个时发起方不用选 |
| `qb.topup.default-target` | `KUDOS` | 发起方不选时的去向（须在上一项之内） |
| `qb.kudos.buy.enabled` | 开 | 现金换学分 |
| `qb.kudos.sell.enabled` | 关 | 学分换回现金（不越过待支付的奖励） |
| `qb.transfer.fee-rate` | 0 | 转账按比例的手续费，与固定的 `qb.transfer.fee` 相加，向下取整 |
| `qb.journal.account.2160` | 空 | 分录导出 2160 的科目代码：现金账户有过账后，导出前必须设好 |

- 发布之前一切同 Q87 之前（只进学分钱包、不能兑换）。
- 首个值是声明值（`QB_SETUP` 在 `production` / `staging` 以外的环境提出的值）。**首次上线**在 `production` / `staging` 提出的是 `CASH`、`CASH`、关（现金只进现金账户、不能换学分，学分只显示、不使用），见 §4 的"首次上线的开关"。
- 进现金账户的卡充值被退款或争议败诉时从现金账户扣回；每日核对多两项（`CASH_ACCOUNT`、`TOTAL_2160`）。
- 月报多一列"2160 发起方现金账户"与六类（现金充值、银行转账进现金、现金退款、现金争议、现金换学分、学分换回现金）。

### 7.18 平台费（Q87b）

平台费记在发起方的现金账户上（§7.17）：**学分只有三个来源**（充值直接成为学分、现金换学分、手工加币），费用从现金账户付。缺省 = 现状：不收月费、预付。

- **开关都是受控参数**（`QB_SETUP` 提出缺省值，另一位管理员发布；之后改任何一个都是四眼）：`qb.fee.monthly`（每发起方每月的平台费，`0` = 不收，也不出账单）、`qb.fee.tax-rate`（消费税率，`0.10`）、
  `qb.fee.default-billing-mode`（`PREPAID`）、`qb.fee.overdue.block-submit`（有未付账单时拦提交与换学分，`true`）；普通参数 `qb.fee.due-days`（账单到期天数，`30`）。
  开关未发布时同 Q87 之前（不拦、不记费），与 §7.17 的读法一样。抽成 `qb.creator-fee-rate` 两处都保留（结算、提现）：需求方决定上线时设为 `0`（受控变更），什么时候收、收多少都只改参数。
- **部署后**：运行一次 `QB_SETUP`（新科目 1130 / 4120 / 2150、新权限 `qb.fee.manage` / `qb.fee.billing`、四个受控参数与审批规则 `qb.fee-request.review` 的提案），发布提案；科目映射多三项 `qb.journal.account.1130 / 4120 / 2150`（不设即下个月的分录导出被拒 `QB_JOURNAL_ACCOUNT_UNMAPPED`）；
  账单 PDF 的开具方沿用收据的 `qb.issuer.*`（没设名称时发起方下载账单被拒 `QB_FEE_PARAMS`）。
- **预付 / 后付**：缺省全平台预付；运营商（或总部财务）在「运营商 → 发起方」给单个发起方设后付与信用额（理由必填，`QB_OPERATOR_BILLING_SET`，审计中可查）。预付的发起方记费时立即从现金扣、不够即一张 `OPEN` 账单；后付的发起方每月 2 日 01:17（日本时间）出上月的账单。
  **有未付账单的发起方不能换学分、不能提交新发布**（预付：任何未付；后付：未付合计超过信用额；开关 `qb.fee.overdue.block-submit`），其他一切照常；不自动停用。
  后付的发起方可以在月底之前**提前付清**尚未开账单的费用（发起方页面「资金 → 账单」的"现在用现金账户付清"，`QB_FEE_PAY_EARLY`）：每笔费用各开一张已付的账单，月初的账单只合成剩下的。运营商在「运营商 → 发起方的计费方式」看到每个发起方的计费方式、未付、逾期与尚未开账单的金额，并在那里改。
- **任务**：`qb.fee-monthly`（每月 2 日 01:07 日本时间，记当月月费）、`qb.fee-invoice`（每月 2 日 01:17，后付的账单）、`qb.fee-overdue`（每日 02:37，过期的账单 → `OVERDUE`，提醒邮件 7 天一封至多三封，待办给 `qb.fee.manage` 与发起方的运营商）。都是逐项任务、每项一个事务，可补跑（已记过的月份不再记）。
- **手工记费与作废**：平台管理系统「QuizBuks 财务 → 平台费」：财务（`qb.fee.manage`）登记手工记费（发起方、金额、理由）或作废账单（理由），另一位持有 `qb.topup.bank.approve` 的管理员在待办中批准；作废 = 冲正该账单的分录，已付的退回发起方的现金账户。更正一律这样做，不改记录。
- **核对**（每日 `qb.reconcile`）多一项 `FEES_RECEIVABLE`（1130 ≠ 未付账单 + 尚未开账单的后付记费）；处理同 §7.2。
- **月报** `qb.admin.monthly` 多三类：`FEE_CHARGED`、`FEE_PAID`、`FEE_VOIDED`，多三列 1130 / 4120 / 2150；运营商的结算单多一行"平台费"（并入分成的基数）。
- **收据与邮件**：进现金账户的充值，收据的"计入"一行与邮件（`qb.topup.paid-cash`）写明进了现金账户，不说存入学分。
- **告警**：`jabiz.job.item{job="qb.fee-monthly"|"qb.fee-invoice"|"qb.fee-overdue", result="FAILED"}`；`qb.fee.invoice-overdue` 的待办堆积（发起方长期不付）。

### 7.19 ~~发起方自己的认证（Q88a）~~

~~发起方定义自己的认证、把发布登记为它的轮、0 奖励的轮、受控开关 `qb.certification.sponsor-rounds.enabled`~~已由 F-S2c2 删去（D6，需求方 2026-11-08 确认）。以后的门槛与证书都按知识结构图的节点（§7.27、F-S5）。

- **留下的**：之前定义的认证、学者持有的记录与签发的证书照旧有效（D8）：App 的"我的认证"、公开核实页与学者公开页照常写明"由 <发起方> 颁发"，持有到有效期为止。这些行只读，没有人能再建立、修改或停用。
- **之前登记的轮不再算**：合格不再记入（认领不再补记），发布卡片与发布页不再显示"合格授予"；草稿删除时连同它的轮一起删除；各档位都是 0 学分的发布不能提交（绑定节点的除外，F-S2b1）。
- 发起方页面资源库的「认证」标签、发布向导的"合格授予的认证"、发布页的"关闭这一轮"与平台管理系统「认证」页的"发起方自己的认证"一节都已去掉；旧的 `/certifications` 地址转到资源库。

### 7.20 报名费（Q88b）

发起方可以给测验设报名费（`plans/Q88-sponsor-certifications-entry-fee.md` §11）：学者开始时从**可转出的学分**中付（近期与争议中的奖励、审核中的转账所占的不能用；`qb.transfer.hold-days` 不合格时一律不收），一人一次、不退；钱先记在 2170 报名费待入账，每日由任务入账到发起方的现金账户。缺省 = 现状：不开放。

- **开关是受控参数** `qb.play.entry-fee.enabled`（缺省 `false`，`QB_SETUP` 提出，另一位管理员发布）。它只管**能不能设**：关着时保存带报名费的草稿被拒（`QB_ENTRY_FEE_OFF`），已上架的照收（要停就由运营商下架或发起方结束）。问卷不能设（`QB_ENTRY_FEE_NOT_ALLOWED`），店面的发布没有报名费。
- **部署后**：运行一次 `QB_SETUP`（开出科目 2170、提出参数 `qb.play.entry-fee.enabled` 与科目映射 `qb.journal.account.2170`）并发布提案；**上线前给 2170 配好会计科目代码**（`JournalMappingCheck` 否则告警，分录导出拒绝未映射的科目）。
- **任务** `qb.entry-fee-settle`：每天 18:07 UTC（03:07 日本），每个 2170 有余额的发起方一个事务（发起方钱包锁内 2170 → 2160 并更新现金缓存）；`quizbuks.entry-fee.settle-cron`（`QB_ENTRY_FEE_SETTLE_CRON`）一般不改（e2e 也不改：测试以补跑 `POST /api/jobs/qb.entry-fee-settle/runs` 当即入账，F-F13）。失败的发起方下次照常入账（按余额，不按日期）。
- **核对**：每日核对多一项 `ENTRY_FEES_UNSETTLED`（2170 按发起方不为负）；2120 = 学者缓存、2160 = 现金缓存照旧。月报多两类 `ENTRY_FEE`（付报名费）与 `ENTRY_FEE_SETTLED`（入账）；财务总览的"钱包"一节多"报名费待入账（2170）"。
- **答题路径**：只有收报名费的开始多取用户的钱包锁（在开始锁之前）、多读钱包行与可转出额、多一笔分录；普通的开始一条语句也不多（`AttemptStatementBudgetIT`）。
- **争议**：报名费不退（超时、放弃、下架都不退）；学者投诉时由运营商以手工加币处理。报名费不是平台收入，不进月结算与运营商分成。

### 7.21 发起方的资源库（F-C1）

发起方把常用的图片、文件、链接、文章、文字与奖品卡片存进自己的资源库（`docs/quizbuks/plans/impl/F-C1.md`），在 Quiz 编辑器与发布向导中"从库里选"（复制进去）与"存入资源库"。两张普通表：资源 `QbAsset` 与"用在哪里" `QbAssetUse`；写入只经 `QB_ASSET_SAVE` / `QB_ASSET_DELETE` / `QB_ASSET_COLLECT`（发起方本人，锁 `qb.assets:<发起方>`）与四个内容保存流程登记的使用记录。答题路径不读资源。给发起方的帮助文案在 `docs/quizbuks/help/asset-library.md`（由内容管理员发布为 FAQ）。

- **参数**（普通参数，不受控：不涉及钱与审核；`QB_SETUP` 提出缺省值，之后以平台的 `PARAM_SET` 修改，对之后的保存立即生效）：

  | 参数 | 缺省 | 作用 | 调整的影响 |
  |---|---|---|---|
  | `qb.assets.max-count` | 1000 | 每个发起方的资源个数上限（锁内检查，`QB_ASSET_LIMIT`；收集超出即整批拒绝） | 调低不删已有的资源，只是不能再新建或收集，已有的照常修改 |
  | `qb.assets.max-tags` | 10 | 每个资源的标签个数 | 每次保存都检查：调低以后，标签多于上限的资源要先删掉几个标签才能保存 |
  | `qb.assets.tag-length` | 30 | 每个标签的字数 | 同上 |

  一次收集至多 200 项（`AssetRules.MAX_COLLECT`，代码中的常数）；名称、说明与文字的长度沿用要复制到的那一栏的上限。
- **部署后**：运行一次 `QB_SETUP`（建上面三个参数）；没有新任务、新科目、新告警、新环境变量。
- **客服能看到什么**：平台管理系统中发起方详情页（`/admin/qb/reviews/sponsors/<用户>`，从发起方的链接进入）的"资源库"一栏，持有 `qb.admin.publication.read` 的人（客服、内容与财务管理员）看得到：名称与说明、种类（文字带用途）、标签、修订号、修改时间、用在几处；"用在哪里"列出每个使用处（种类、编号、复制时的修订号与时间），复制在资源最近一次修改之前的标"用的是旧的内容"；Quiz 的封面与简介链到 Quiz 详情，发布的各处链到发布页；资料、题目、选项只有编号（在 Quiz 详情中找）。运营商的成员在运营商管理系统中同样看得到（`/operator/qb/reviews/sponsors/<用户>`），但只限辖下的发起方（`OperatorScopes`；别的发起方读不到，显示为空）。
  **只读**：客服与运营商不能代为修改、删除、恢复或收集；文件的内容在发起方页面上看。要改只能由发起方自己做。
- **"资源不见了"的排查**：
  1. 先确认看的是哪个账号：资源属于发起方本人的账号（`sponsorId` 是用户编号），店员或另一个账号登录看不到。在发起方详情的"资源库"一栏按种类筛选查找。
  2. 不在列表中：请持有 `audit.read` 的管理员查审计（平台的 `/admin/audit` 页，或 `GET /api/audit/records`）：
     - `entityType=QbAsset&processName=QB_ASSET_DELETE&actorId=<发起方的用户编号>`：这个人删了哪些资源、何时删的（审计中有删除前的名称与内容）；知道资源编号时用 `entityType=QbAsset&entityId=<编号>` 看它的全部历史（建立、每次修改、删除）；
     - 删除只能由发起方本人做（`QB_ASSET_DELETE`），平台没有别的删除途径（除删除账号，见第 4 步）。
  3. 资源在、但"用在哪里"少了：使用记录（`QbAssetUse`）在以下情况随之删掉：资源被删除；使用处被删除（删资料、删题目或选项、移除 Quiz、删除发布草稿）；同一处改选了另一个资源（一处只记一个来源）。审计中查 `entityType=QbAssetUse`。发起方之后在那一处手工改了内容，记录不会删（"用在哪里"只是提示）。复制、提交、版本切换出来的新草稿不带使用记录。
  4. 删除账号：账号删除（`ACCOUNT_ERASE`）时两张表随之删除（`SponsorErasure`），之后 `ERASURE_PURGE` 覆盖审计中这些行的个人内容，只剩编号与时间。删除账号之后无法恢复资源。
  5. 告诉发起方：已复制到 Quiz 与发布中的内容不受资源删除的影响；丢了的资源可以用"从我的内容收集"从已有的内容重新收进来，或重新"存入资源库"。平台不替发起方恢复（没有恢复流程，也不直接改表）。
- **"用的是旧的内容"不是故障**：资源改过以后，之前复制的地方仍是旧内容（选了就复制，已提交的发布更不能变）；要用新内容就在那一处重新"从库里选"并保存。
- **文件**：资源的图片、PDF、音频按种类分三列引用平台的文件（不复制文件），被资源或任何使用处引用的文件不会被平台的孤儿文件清扫删掉；资源删除后，没有其他引用的文件由清扫照常删除。

### 7.22 资源占用的计量（F-C2）

每天记下每个发起方占用的存储与内容（`docs/quizbuks/plans/impl/F-C2.md`），显示在发起方的资源库顶部与平台管理系统 / 运营商管理系统的"资源用量"页（`/admin/qb/usage`、`/operator/qb/usage`，模板 `qb.admin.usage`，可导出 CSV / Excel）。**首次上线只计量、显示和提示，不拒绝上传、不收费。** 给发起方的帮助文案在 `docs/quizbuks/help/storage-usage.md`。

- **计量项**只在代码 `usage.UsageMeters` 一处列出：`storage.bytes`（上传的原文件字节，不含缩略图等变体）、`storage.files`、`assets.count`、`assets.text-bytes`、`content.quizzes`、`content.versions`、`content.materials`、`ai.tokens`（当月该发起方 AI 作业的输入 + 输出 token，来自 `QbAiUsage`；AI 问题解答不在其中）。文件按上传者（平台文件的 `uploadedBy`）归属，一个文件一行，不论被几处引用只算一次；外部视频链接只计个数。快照模板 `qb.system.usage-measure` 与这张清单不一致时启动失败（`UsageMetersCheck`）。
- **任务** `qb.usage-snapshot`：每天一次，时刻是部署配置 `quizbuks.usage.snapshot-time`（环境变量 `QB_USAGE_SNAPSHOT_TIME`，`HH:mm`，缺省 `03:17`），按 `jabiz.fiscal-year-zone`（东京）的时刻，不是写死的 UTC；改了要重启，格式不对启动失败（需求方 2026-11-07）。逐项任务，每个发起方（有入驻记录、账号未删除）一项 `QB_USAGE_SNAPSHOT_ITEM`（`internal()`，不取业务锁，一个事务），写普通表 `QbUsageDay`：每个发起方每天一行，全部计量项在 `meters` 列的 JSON 对象中（`{"storage.bytes": …, …}`，审计因此每人每天一条），日期是计划时刻在部署时区的日期。同一天再跑一次只覆盖当天的那一行（数值没变不写），不会重复。只读查询某一项：`SELECT snapshot_day, CAST(meters AS jsonb) ->> 'storage.bytes' FROM qb_usage_day WHERE sponsor_id = …`。答题、发布、上传的路径一条语句也不加。
- **参数**：

  | 参数 | 缺省 | 作用 | 调整的影响 |
  |---|---|---|---|
  | `qb.usage.storage.free-bytes` | 524288000（500 MB） | 免费额度，**受控参数**（四眼：`CONTROL_CHANGE_PROPOSE` 后由另一位管理员发布），只用于提示 | 之后的快照按新额度判断"超过"；调低可能让很多发起方同时收到一条站内信。没有已发布的值时不提示、不发信（页面显示已用而不显示额度） |
  | `qb.usage.retention-days` | 800 | 快照的保留天数（普通参数，`PARAM_SET`） | 之后的每次快照删掉该发起方更早的行；调短会删掉月度统计要用的旧行 |

- **超过免费额度**：只提示。快照项发现 `storage.bytes` 从额度以下（或没有前一次快照）变成超过时发事件 `qb.usage.free-exceeded`，消费者 `qb.msg-usage-over` 以 `QB_MESSAGE_FROM_EVENT` 写一条站内信（种类 `USAGE_OVER_FREE`，链到资源库）；同一次越过只一条（`sourceKey` = `usage-over-free:<发起方>|<日期>`，重跑与重投都不重复），降到额度以下后再超过另发一条；消费者重读最新快照，已不超过即不发。
- **部署后**：运行一次 `QB_SETUP`（提出两个参数，其中免费额度是受控的，由另一位管理员发布提案）；迁移 `V79`（合并前重编号）建表 `qb_usage_day`；需要时设 `QB_USAGE_SNAPSHOT_TIME`。没有新科目、新权限给角色（`qb.usage.system` 不授予任何角色）。
- **告警**：见 §5 的"资源占用的计量"一行：任务 `FAILED` / `PARTIAL`、当天在快照时刻后 2 小时内没有成功的运行、`qb_usage_day` 最新日期早于今天。失败项的错误在 `GET /api/jobs`（`job.read`）的"连续失败中的项"中。
- **补跑**：快照记的是运行那一刻的占用，**只能补跑当天**（过去的某一天无法事后补出当时的数字；月度统计按有快照的天数平均，"天数"一列看得出缺了哪几天）。
  1. 先看 `GET /api/jobs` 中 `qb.usage-snapshot` 最近的运行与失败的项，排除原因（多为数据库超时或约束；修好再跑）。
  2. 在平台管理系统的「定时任务」页补跑（平台 17zs，决策 D77；需要 `job.run` 与近期二次验证，写原因）：任务 `qb.usage-snapshot`，计划时刻选**当天**的那一次（部署时区的 `QB_USAGE_SNAPSHOT_TIME`）。已成功的项照旧（重放），失败或没跑到的项照常测量。**不要选过去某天的时刻**：快照记的是运行那一刻的占用，选过去的时刻会把今天的数字记到那一天。当天的行被覆盖，不会重复；越过额度的站内信不会重复。
  3. 开发与测试中直接以 `JobRunner.run(qbUsageSnapshotJob, 当天的某一时刻)` 重跑当天（`UsageSnapshotIT` 照此）。同一计划时刻再跑一次只会重放（`REPLAYED`），要用当天另一个时刻。
  4. 单个发起方的项失败时，平台在之后的运行中按退避重试；重试记的是重试那一天的快照，失败的那一天仍然缺（照第 2 步当天补跑）。
- **自动收尾**：超过保留期的行由每天的快照删除（每项删本人的旧行）；删除账号时随 `SponsorErasure` 删除。没有需要手工清理的表。
- **谁看得到**：发起方本人（资源库顶部，`qb.sponsor.usage`；每个资源的大小与使用处 `qb.sponsor.asset-stats`）；持有 `qb.admin.publication.read` 的管理员（客服、内容与财务管理员）看全部发起方；运营商的成员只看辖下的发起方（`OperatorScopes`）。发起方详情页的"资源库"一栏有"用量"链接，打开该发起方的用量。
- **收费不在首次上线**：月度的平均与峰值（`qb.admin.usage`）是以后收费的依据；上传上限、变体字节、下载流量都不在本条。

### 7.23 发起方的商品上限（F-C11）

- **参数** `qb.products.max`（普通参数，不受控，缺省 12，画板 S29b"至多 12 件"；`QB_SETUP` 建立，之后以平台的 `PARAM_SET` 修改，对之后的保存与资料包检查立即生效）：每个发起方的商品件数上限。保存新商品时已满即 422 `QB_PRODUCT_LIMIT`；资料包里的商品多于上限即整包拒绝（同一错误码）；商品页从模板 `qb.sponsor.product-limit` 读同一个值。
- **调整的影响**：调低不删已有的商品，只是不能再新增，已有的照常修改、上下架与删除；多于新上限的发起方导出的资料包要先删掉几件才能再导入。
- **部署后**：运行一次 `QB_SETUP`（建这个参数；缺少时启动检查警告，流程按缺省值 50）。没有新任务、新科目、新环境变量。

### 7.24 含境外视频的发布与中国大陆（F-S11）

含有中国大陆无法播放的视频（YouTube 等）的发布，不能从中国大陆的 IP 地址作答（`docs/quizbuks/plans/impl/F-S11.md`）。判断在开始答题时由服务端做（422 `QB_PUBLICATION_REGION_VIDEO`），
首页、发起方主页与分享页只是按页面问到的地区隐藏或说明。地区只按请求的 IP 地址（平台 D74 的 `ClientCountry`，可信代理 `JABIZ_TRUSTED_PROXIES` 之后的地址），与资料中的国家无关；地区定向、人数估算与受众规则费仍按资料中的国家（A3-19）。
给用户的帮助文案在 `docs/quizbuks/help/mainland-china.md`（由内容管理员发布为 FAQ）。

- **IP 地址库**（DB-IP "IP to Country Lite"，CSV，许可 CC BY 4.0）：
  1. 下载：https://db-ip.com/db/download/ip-to-country-lite 的 CSV（`dbip-country-lite-YYYY-MM.csv.gz`，每月初更新）。不需要账号。下载后核对文件不是空的（`zcat … | wc -l`，约 60 万行）。
  2. 放到服务器的卷 `geoip`（`server/compose.yaml` 挂在 `/var/lib/jabiz/geoip`）：复制成临时名，再改名为固定的 `dbip-country-lite.csv.gz`（改名是原子的，平台不会读到一半的文件）：
     `docker cp dbip-country-lite-2026-12.csv.gz <APP_NAME>-app:/var/lib/jabiz/geoip/.next.csv.gz && docker exec <APP_NAME>-app mv /var/lib/jabiz/geoip/.next.csv.gz /var/lib/jabiz/geoip/dbip-country-lite.csv.gz`
  3. 第一次：在环境的 `.env` 中设 `JABIZ_GEOIP_DATABASE=/var/lib/jabiz/geoip/dbip-country-lite.csv.gz`，重新部署。之后每月只做第 2 步：平台一分钟内读入新文件（日志 `Address database …: N ranges`），无需重启。
  4. 核对：用中国大陆与日本的网络（或可信代理之后的测试请求）打开 `/api/client/region`，`country` 分别为 `CN`、`JP`。
  5. **署名**（CC BY 4.0 的要求）：隐私政策写明了使用 DB-IP 的数据（第二条第3项，`docs/quizbuks/legal/`），App 的"关于本 App"（`/about`）"第三方数据"一节也列出并链接 db-ip.com；不要删去这两处。改用别的地址库（如 MaxMind 的 CSV 转换）时同步改隐私政策与本节。
  6. **隐私政策的新版本须重新同意**（需求方 2026-11-07）：加入"按 IP 判断所在地区"与 DB-IP 署名的隐私政策新版本，在"QuizBuks → 规约类"（`/qb/legal`，§3 第 9 步）发布时**勾选"须重新同意"**（是实质性变更，不按措辞修订处理）；三语一起换好再发布，可以填以后的生效时间作预告（建议在部署 F-S11 之前或同时生效）。
     发布时同时勾选"在收件箱中公告"（隐私政策 → App 与发起方页面）。发布后核对：用一个已同意旧版的测试账号登录 App 与发起方页面，应要求同意新版。
  - 过旧（`JABIZ_GEOIP_MAX_AGE`，缺省 45 天）或缺失：启动检查（`GEOIP`；正式模式下没有配置为 `QUIZBUKS` 错误）与每日任务 `qb.region-check`（每天 19:23 UTC）给 `qb.admin.region.monitor`（总部的内容管理员，运营商没有）一个待办（每天一个，链到 `/admin/qb/region`）。处理：照第 1–2 步更新，待办在下一次检查后不再出现，旧的待办手工关闭（`task.resolve`）。
  - 测试系统（staging）可以不放地址库：所有地址查不到，按参数处理（缺省中国大陆，含境外视频的发布在那里不能答）。要在 staging 试答，放地址库，或把 `qb.region.unknown-ip-country` 设为别的国家（见下）。
- **参数**：

  | 参数 | 缺省 | 受控 | 作用 |
  |---|---|---|---|
  | `qb.video.mainland-accessible-sites` | `bilibili,youku,tencent` | 是（提出与发布两人） | 中国大陆可以播放的视频网站（`youtube`、`vimeo`、`bilibili`、`niconico`、`dailymotion`、`youku`、`tencent`）。不在其中的网站与认不出的网站都算"境外"。只影响以后上线与切换版本的发布（卡片在那时冻结）；已上线的卡片不变 |
  | `qb.region.unknown-ip-country` | `CN` | 否（不授予任何角色，由首个管理员以 `PARAM_SET` 改） | 地址库查不到的地址（内网、没有地址库）按哪个国家处理；空 = 不按任何国家（放行）。e2e 设为 `JP` |

  部署 F-S11 后运行一次 `QB_SETUP` 并由另一位管理员发布它提出的 `qb.video.mainland-accessible-sites`；发布之前按缺省值。
- **例外**（A3-15）："中国大陆"页（平台管理系统 `/admin/qb/region`，运营商管理系统 `/operator/qb/region`；读 `qb.admin.region.read`，新增、改到期日、撤销要 `qb.admin.region.write`）。按发布或按发起方（其全部发布，含以后的），**必须写原因**，到期日可选（UTC 的日期，当天有效，过了自动失效，不需要任务）。撤销后不能再改，要恢复就新增一个。
  **谁来设**（需求方 2026-11-07）：总部的内容管理员可以为所有发起方设、看到全部；运营商（角色 `QB_OPERATOR`）只为自己的发起方设、只看到自己发起方的（入口范围；按发布的例外按该发布的发起方归属，记在 `ownerId`）。别的运营商的发起方或发布：新增、修改、撤销一律 404（与不存在相同）。平台管理系统的列表带"运营商"一栏，可按运营商筛选（F-S1b）。发起方改派到别的运营商后，它的例外随之归新运营商。
  每次新增、修改、撤销都经平台审计（`/admin/audit`，`entityType=QbRegionException`；记下是谁做的，运营商的成员同样）。例外只放开本规则，不改变地区定向等其他条件。
- **被拒次数**：答题被本规则拒绝时只计数（不记是谁、不记地址），在内存中按 UTC 日累计，任务 `qb.region-refusals` 每小时写入 `QbRegionRefusalDay`；平台管理系统的"中国大陆"页显示最近 30 天。这是全平台的合计（不分发起方），只给总部看（`qb.admin.region.monitor`），运营商管理系统的同一页没有这一栏。实例停止时最近一小时内未写出的次数会丢（这只是统计）。
- **"在中国大陆不能答"的排查**：
  1. 问用户所在的网络：VPN、公司网络、漫游的手机线路都可能被判为别的地区（地址库按看到的地址判断，需求方接受）。
  2. 平台管理系统的发布详情：卡片的"含中国大陆无法播放的视频"为是（或空：上线于 F-S11 之前且回填没有找到版本；按"是"处理）。看资料中的视频链接是哪个网站。
  3. 是否有生效的例外（"中国大陆"页，"生效中"；运营商只看到自己发起方的）。
  4. 用户说不在中国大陆却被拒：请他打开 `/api/client/region` 看 `country`；是 `CN` 即地址库的判断（可等下月更新，或经例外放开该发布）；`known` 为 `false` 即地址查不到，按参数处理（检查 `JABIZ_TRUSTED_PROXIES` 是否包括反向代理：不包括时所有人都是代理的内网地址）。

### 7.25 竖屏短视频与竖屏模式（F-S10）

**2026-11-28 起首页的"短视频一排"已删除**（需求方决定；`publishing/CLAUDE.md`"首页没有短视频一排"）：首页不再插入竖屏小卡，下表两个参数仍由 `QB_SETUP` 建立但**不再起作用**；全屏的视频模式照常（从首页点进的那条视频开始，往回划即退出）。2026-12（Q121b）起答题也不再要求看完视频，"卡片视频"只决定卡片与视频模式里显示哪个视频。下文按删除之前写的说明保留，只作历史。

原来的做法：App 首页在参数给出的位置插入一排竖屏小卡（"短视频"），点开进入全屏的竖屏模式，一个一个滑动（`docs/quizbuks/plans/impl/F-S10.md`）。给用户的帮助文案在 `docs/quizbuks/help/shorts.md`（由内容管理员发布为 FAQ）。

- **哪些算竖屏**：卡片视频（发起方勾选显示在首页的视频，否则第一个能播放的视频）是 YouTube 的 Shorts 链接，或发起方在视频资料上勾选了"竖屏视频"。上线与切换版本时冻结到卡片 `videoVertical`（平台管理系统发布卡片的"竖屏视频"）；已上线的卡片不随资料的修改而变，要变就保存新版本并切换。迁移 `V85`（合并前按最大号 + 1 重编）按版本快照回填了已上线卡片中的 Shorts 链接。
- **参数**（普通参数，`PARAM_SET`，不受控；部署后运行一次 `QB_SETUP` 建立）：

  | 参数 | 缺省 | 作用 | 调整的影响 |
  |---|---|---|---|
  | `qb.feed.shorts.positions` | `3,12` | （已不起作用）在第几张卡之后放一排（以逗号分隔，第一张卡为 1；空 = 不放） | 第 n 个位置放第 n 组短视频；卡片不够时第一排放在列表末尾。App 下次打开首页时生效 |
  | `qb.feed.shorts.per-shelf` | `10` | （已不起作用）每排的个数（1–50） | 全屏模式可以滑过全部读到的短视频（至多 50 个） |

- **数据**：短视频由首页模板 `qb.app.feed` 加参数 `shorts=true` 读取，条件与首页相同（地区、客户匹配、语言、搜索与筛选、F-S11 的中国大陆、以后 F-S8 的屏蔽）；没有竖屏发布时不显示这一排。答题路径一条语句也不加。
- **打开数**：每次打开竖屏模式计入平台的公开计数器 `qb.shorts-open`（按打开时的发布 `publicationId`，每个访客每个发布每天一次，日期按 `jabiz.fiscal-year-zone`），写入 `sys_public_counter_day`。只读查询：`SELECT day, sum(hits) FROM sys_public_counter_day WHERE counter_name = 'qb.shorts-open' GROUP BY day ORDER BY day DESC`。发起方经 `me:PublicCounterDay` 只看到自己发布的数字；显示页面随 F-S13（推送与曝光的计数）一起做。
- **"短视频不出现"的排查**：
  1. 发布卡片的"竖屏视频"是否为是（平台管理系统的发布卡片；审核页的"竖屏"提示）。不是：卡片视频不是 Shorts 链接也没有勾选，或者勾选显示在首页的视频是另一个横屏视频。
  2. 学者在首页能否看到这张卡（短视频与首页同样的条件）；看不到就按首页的排查（地区、客户匹配、中国大陆 §7.24 等）。
  3. （一排已删除，这一条不再适用。）
  4. 全屏模式中只有一个播放器：YouTube、Vimeo 由 App 的播放器播放并可以开声音；其他网站点播放器本身开声音（A3-18）。系统设为"减少动态效果"时不自动播放，要点"播放"。

### 7.26 主题词的词表（F-S9）

Quiz 与发布有主题词（平台词表中的词与自定义词），学者可以选喜欢的主题并打开"只看喜欢的主题"（`docs/quizbuks/plans/impl/F-S9.md`）。给用户的帮助文案在 `docs/quizbuks/help/topics.md`（由内容管理员发布为 FAQ）。**词表由总部维护**：平台管理系统的"主题词"页（`/qb/topics`，权限 `qb.admin.topic.read` / `.write`，内容管理员与超级管理员有），新增词不改代码、不用部署。

- **一个词**：代码（`topic_id`，小写字母与数字，单词之间一个连字符，2–40 字，以后不能改，Quiz、发布与学者的选择都记代码）与三语名称（中文、日文、英文都必填）。
- **维护**（都在平台的流程页上做，每次修改由平台留审计记录，`GET /api/audit/records?entityType=QbTopic`）：

  | 操作 | 流程 | 效果 |
  |---|---|---|
  | 新增 | `QB_TOPIC_ADD` | 填代码与三语名称；代码已被用时拒绝（`QB_TOPIC_CODE_TAKEN`） |
  | 改名 | `QB_TOPIC_RENAME` | 三语名称一起改；已选的地方随之显示新名称 |
  | 停用 / 重新启用 | `QB_TOPIC_DEACTIVATE` / `QB_TOPIC_REACTIVATE` | 停用后不能再选；已选的 Quiz、发布与学者照常显示（标为"已不再提供"），"只看喜欢的主题"与统计照常算它 |
  | 合并 | `QB_TOPIC_MERGE`（词、合并到哪个词） | 被合并的词停用，以后在"只看喜欢的主题"与统计中算作目标词，显示目标词的名称；以前合并到它的词一起改为目标词（合并总是一步）。只能合并到可选的词；合并后不能再改、不能撤销（要撤销就新建一个词） |

  不删除词。名称写错了改名；不再用的停用；与另一个词重复的合并。
- **启动检查**：词表中有词缺少某种语言的名称时（只可能来自手工改库或迁移，流程都要求三语），启动检查与 `platformCheck` 报错（类别 `QUIZBUKS`，定位 `topic:<代码>`），**正式模式下应用起不来**。处理：用 `QB_TOPIC_RENAME` 补全名称后重启（应用起不来时先在数据库中补上 `name` 的 JSON，再重启并用流程改一次名留下审计）。
- **参数**（普通参数，`PARAM_SET`，不受控；部署后运行一次 `QB_SETUP` 建立）：

  | 参数 | 缺省 | 作用 | 调整的影响 |
  |---|---|---|---|
  | `qb.topic.max-per-quiz` | `10` | 一个 Quiz 或发布最多的主题词（词表中的词与自定义词合计，最多 30） | 只在保存主题词时检查；调低后已有的不受影响，下次修改时要先减到上限以内 |
  | `qb.topic.custom-max-length` | `30` | 一个自定义词最多的字数（最多 60） | 同上 |

- **数据**：Quiz `qb_quiz_version.topics` / `custom_topics`（`QB_QUIZ_TOPICS_SET`）；版本保存时复制到 `qb_quiz_version_version`；发布的增删 `qb_publication_version.topic_changes`（`QB_PUBLICATION_TOPICS_SET`，只在草稿）；上线与切换版本时冻结到卡片 `qb_publication_card.topics` / `custom_topics`；学者的 `qb_user_settings.liked_topics` / `strict_topics`（删除账号时随设置一起删除，审计中遮蔽）。迁移 `V87`（临时编号，合并前按最大号 + 1 重编）之前上线的卡片没有主题词：在"只看喜欢的主题"中不出现，直到切换版本。
- **"只看喜欢的主题"**：首页模板 `qb.app.feed`（首页与搜索都用它）读学者自己的设置，只列卡片的词表中的词（合并的词按目标词）与喜欢的主题有交集的发布；自定义词、没有主题词的发布不列。指定邮箱的邀请（不进首页）、对话不受影响。推送（F-S13）做时套用同一条件。答题路径不读主题词，`AttemptStatementBudgetIT` 不变。
- **统计**：同一页显示每个词的发布数（全部、进行中）与喜欢的人数（其中打开"只看喜欢的主题"的人数）；人数只在达到最小分组（`qb.stats.min-group`，缺省 5、下限 3）时显示，否则"少于 k"。合并的词的数字算在目标词上。模板 `qb.admin.topics`。
- **现状**：自定义词的搜索已接上（首页模板按 `customTopics` 搜索）；推送自 2026-11-28 停用。
- **"学者说看不到发布"的排查**（打开了"只看喜欢的主题"时）：
  1. 学者的设置：`SELECT liked_topics, strict_topics FROM qb_user_settings WHERE user_id = '<学者>'`。
  2. 发布卡片的主题词：`SELECT topics, custom_topics FROM qb_publication_card WHERE publication_id = '<发布>'`；只有自定义词或为空时不会列出（发起方在新版本中加词表中的词后切换版本）。
  3. 合并：`SELECT topic_id, merged_into, active FROM qb_topic WHERE topic_id IN (…)`。
  4. 其余按首页的排查（地区、客户匹配、中国大陆 §7.24 等）；关掉"只看喜欢的主题"后能看到即是主题词的原因。

### 7.27 知识结构图：审核、点亮与撤销（F-S2）

知识结构图的定义、审核与点亮（`docs/quizbuks/plans/impl/F-S2.md`）。页面（F-S3，`docs/quizbuks/plans/impl/F-S3.md`）：

- **编辑**：发起方在发起方页面"技能 → 技能图"编辑自己的图；平台模板（持 `qb.tree.platform.write`）与运营商的副本（运营商成员）在平台管理系统 / 运营商管理系统的"知识结构图"中打开一张图后按"编辑"：按层级列出节点与条件的文字列表编辑器，保存即给出全部问题（按节点），提交后由另一位管理员或成员审核；审核中的版本可撤回，保存改动也会撤回审核。新建模板在列表页"新建模板"；运营商在列表页"复制模板"（每个模板一份副本），副本的页面有"模板的改动"：逐个勾选要采用的节点（`QB_TREE_ADOPT`，模板中已没有的节点采用即从副本中去掉），采用后照常提交审核。
- **客服按人查看**：列表页的"按人查看点亮"（`/qb/tree-support`，持 `qb.admin.tree-state.read`：内容管理员与运营商成员）输入用户与图，给出每个节点的状态、要先点亮的节点与点亮、撤销记录。每次查看是一次 `QB_SUPPORT_TREE_STATE`，记在平台的操作记录中（输入摘要只有两个编号）；运营商成员只能看本运营商的发起方的图与平台的图，其他一律"找不到"。

- **审核**：发起方的图由其运营商的另一位成员审（规则 `qb.tree.review`，持 `qb.review.tree`），运营商的副本由同一运营商的另一位成员审（`qb.tree.copy.review`），平台模板由另一位持 `qb.tree.platform.write` 的平台管理员审（`qb.tree.platform.review`）。三条规则与撤销点亮的规则 `qb.tree.lit-revoke.review` 由 `QB_SETUP` 提出、另一位管理员发布；没有规则时提交被拒（`QB_REVIEW_NOT_CONFIGURED`），从不免审。审核超过 `qb.tree.review.remind-after` 天（普通参数，缺省 3）由任务 `qb.tree-review-remind`（每天 00:43 UTC）给审核方一个提醒待办（每个版本一次，审核结束、撤回或停用时关闭），并计入每日核对的 `REVIEW_OVERDUE`。
- **新版本与停用**：新版本不能去掉仍有进行中发布（排程、进行中、暂停、预算不足）绑定的节点（`QB_TREE_NODE_IN_USE`，列出这些发布）：保留节点，或等发布结束。停用整张图时其节点失效，绑定的进行中发布在同一事务中结束（结束原因 `TREE`，发起方照结束通知收到邮件）。
- **点亮**：学者在绑定节点的发布上合格后，事件 `qb.tree.passed` 由 `QB_TREE_EVALUATE` 在答题之外判断并写只追加的点亮记录，再逐层连带判断依赖它的节点（每层一个事务，至多 `qb.tree.max-depth` 层）。点亮永久；已点亮的再合格不写新记录。
- **挑战（发起方点亮的图）**（F-S4a，**Q125c 起已删去**：发起方不再点亮节点，新模板只由学者点亮，运营商不再复制模板，点亮者为发起方的图不能绑定发布；以下只为读懂旧的记录）：平台模板中点亮者为发起方的图不直接绑定发布；运营商复制并经另一位成员审核生效后，由该运营商的**直营发起方**发布绑定副本节点的"挑战"：所有档位为 0，不能邀请、推荐、收参加费或用共享视频（保存时列出 `QB_PUBLICATION_CHALLENGE_*`），不收配送费、不扣预算。挑战只给本运营商的发起方：在发起方页面作答（`QB_SPONSOR_ATTEMPT_*`，权限 `qb.sponsor.challenge`，店员没有），合格即在副本上为该发起方点亮节点（点亮记录的主体为 `SPONSOR`）。学者看不到挑战（首页、详情、收件箱、公开页都没有），打开链接开始答题即 422 `QB_ATTEMPT_FOR_SPONSORS`；别的运营商的发起方打开即 404。客服在答题记录（`qb.admin.attempts`）的 `onBehalfOf` 看到是哪位发起方答的；分析与发起方的学者统计不含挑战。发起方问"为什么看不到挑战"：先看他所属的运营商是否就是挑战发布方的运营商，再看入驻是否已通过。
- **节点对一个人的三态与不可见**（F-S2d）：节点对每个学者是三态之一：**未满足前置**（答题前须点亮的节点还有没点亮的）、**可挑战**（前置都已点亮，含挑战中）、**已点亮**。未满足前置时，绑定该节点的发布对这个人**等同于不存在**：首页不列出，详情与档位读不到，查看（`QB_VIEW`）、开始答题、推荐链接的生成与领取都 404，收件箱中发起方关于它的通知与推广不显示、不计入未读（系统公告照旧）；本人已有答题记录的发布照旧能看自己的结果。公开页（不登录）只列没有答题前条件的绑定发布。前置点亮后发布即出现，发布页写明节点名与"合格即点亮"，合格并点亮后写"已点亮"。点亮一律按**图与节点两者**核对（节点编号只在一张图内唯一，副本沿用模板的编号）：条件中的节点在版本生效时解析到一张图（本图优先，否则可引用的生效图中唯一有它的一张）；两张以上都有即提交时拒绝（`QB_TREE_AMBIGUOUS_NODE`，启动检查 `QB_TREE` 也报告）。学者问"为什么看不到某个发布"：多半是还没点亮它要求的前置节点。
- **撤销点亮**：运营商成员（本运营商的发起方的图与副本）或平台（任何图）以 `QB_TREE_LIT_REVOKE` 填写原因申请（持 `qb.tree.lit.revoke`；本人的点亮不能自己申请），另一位成员或管理员在审批中批准后才写撤销记录（只追加），学者收到站内信（`TREE_LIT_REVOKED`，含原因）；驳回则点亮照旧、记下驳回理由。撤销后，原来那次合格不再点亮它；之后新的合格照常点亮（新的一条记录）。撤销**不连带下游**：已经因它点亮的节点照旧点亮；前置因此不再满足的发布按上面的规则对这个人不可见（已有答题记录的仍能看自己的结果）。节点证书随之作废：核实页与持有人的证书列表读撤销记录，撤销一提交即生效（证书行不改，不依赖事件；核实页有最长 60 秒的缓存，见下）；赠送剩余部分的扣回见 §7.41。
- **每日核对**（任务 `qb.tree-check`，每天 19:23 UTC，模板 `qb.admin.tree-health`）：合格了却没有点亮的（`UNLIT_PASS`：事件丢失或判断失败）、点亮记录指向不存在的节点（`ORPHAN_LIT`：绕过流程写入的数据）、等待审核过久的版本（`REVIEW_OVERDUE`）、门槛参数指不到可点亮的节点（`GATE_INVALID`，见下）、生效的节点引用了没有唯一一张图的节点（`BEFORE_ANSWER_UNRESOLVED`：这个引用永远不算点亮，绑定的发布对所有人不可见）。有问题即给持 `qb.admin.trees.read` 的人一个待办（每天一个）。`UNLIT_PASS` 由随后的任务 `qb.tree-recheck`（19:33 UTC，逐项）自动重新判断；次日仍有即查 `QB_TREE_EVALUATE` 的失败记录（平台的操作记录）。`ORPHAN_LIT` 不自动处理：查是谁写入的，按撤销点亮的流程更正。`BEFORE_ANSWER_UNRESOLVED` 不自动处理：引用的节点所在的图停用、去掉了该节点或出现了同编号的另一张图；改图后重新提交审核。 节点证书的两类见下（`CERTIFICATE_MISSING`、`CERTIFICATE_OF_ERASED`）。
- **答过未点亮的人数**（F-S3f，任务 `qb.tree-node-counts`，每天 00:53 UTC，逐项：每张生效的、点亮者为学者的图一项，流程 `QB_TREE_NODE_COUNT`，模板 `qb.system.tree-node-unlit`）：按节点数出在绑定它的发布上答完（合格与否）、此刻没有点亮的人，只算前一天（UTC）结束前提交的答题，写入 `qb_tree_node_count`（迁移 `V108`，每个节点一行、就地更新，不在生效版本中的节点的行删去）。发起方的图与管理系统的审核页显示这一数和"截至"的日期，少于统计下限 `qb.stats.min-group` 不显示人数。任务失败只是数字停在上一天（平台 `jabiz-job-failed`）；补跑用 `JOB_RUN_REQUEST`（`POST /api/jobs/qb.tree-node-counts/runs`，`job.run`），同一天再跑不改变已写的行。
- **指定门槛节点**（F-S2c）：点亮平台图上指定的节点即开放的平台功能，由三个受控参数各指一个节点：`qb.tree.gate.referrer-node`（推荐朋友）、`qb.tree.gate.benefit-provider-node`（提供权益）、`qb.tree.gate.benefit-sponsor-node`（赞助权益）。另有 Q123a 的 `qb.tree.gate.scholar-node`（成为学者），它**没有即不启用、人人能答**，见 §7.64。以上三个**缺省没有参数 = 关闭**（谁也不能推荐、不能上架或赞助权益），`QB_SETUP` 不建立它们。首次上线由首发配置把 `qb.tree.gate.scholar-node` 与 `qb.tree.gate.referrer-node` 指向官方平台图的「学者」「可以推荐」两个节点（需求方 2026-12-13，§7.64）。成为发起方不再是节点（Q124，§7.66）：以前的 `qb.tree.gate.sponsor-apply-node` 不再读取（留在库中的值无效，可不理会）。
  - 指定：内容管理员先建好、审核通过一张**平台图、点亮者为学者**，节点要求合格（`bindable`），并请运营商的直营发起方发布一个绑定该节点的发布（可以不设奖励档位）；然后一位管理员以受控变更提出 `SysParam`：`paramKey` 为上述键、`value` 为 `<图编号>/<节点编号>`（小写，如管理系统的知识结构图页所示）、第一次另给 `valueKind` `{type: text, maxLength: 73}`，另一位管理员发布。改指另一个节点、关闭（删除该参数）照样是受控变更。
  - 判断（`tree.TreeGates`，流程与发起方页面的模板同一规则）：参数指向生效的、点亮者为学者的平台图中生效的节点，且本人此刻点亮了它（点亮记录没有撤销）。撤销点亮即关闭；图停用、节点去掉或参数写错即对所有人关闭，并由每日核对报 `GATE_INVALID`：改正参数或节点。已生成的推荐链接照旧有效。
  - 申请成为发起方由平台的注册守卫判断（`tree.SponsorApplyGuard`，同一规则；平台决策 D80：按参数的值预读节点与图、本人的点亮与撤销）：只管已登录学者加入发起方入口；运营商自己的发起方（其第一位负责人）与入驻已通过的账号（首发的其他发起方）不受门槛限制，它们在 App「我的发起方」中加入。被拒时 App 显示原因"先点亮……的节点"。
  - 旧证书（D8、F-S2c2b）：Q77 的认证与签发已停（`QB_CERTIFICATE_PAUSED` 取消），已签发的旧证书（`source = CERTIFICATION`）照常核实、下载与过期，列在"我的证书"中到有效期为止，之前记下的撤销照旧使它失效；只读表 `qb_certification_record`、`qb_sponsor_certification` 长期保留（旧证书的核实依赖它们）。旧证书没有 PDF 可签发、没有分享可设（`QB_CERTIFICATE_NOT_NODE`）。
- **节点证书**（F-S5，`docs/quizbuks/plans/impl/F-S5.md`）：节点声明证书名称（三语至少一种）就是"点亮此节点颁发证书"：平台模板与发起方自己的图可设（随版本经已有的审核，证书名称是审核内容的一部分），运营商的副本照抄模板、不能改（`QB_TREE_CERTIFICATE_COPY`；模板改了要采用才到副本）；名称为空白、过长或语言不在平台内是 `QB_TREE_CERTIFICATE_INVALID`。
  - **签发**：点亮时只冻结（名称、颁发方、持有人名、点亮时刻写在点亮记录上），随后事件 `qb.tree.certificate-due` 由 `QB_TREE_LIT_CERTIFICATE`（`internal()`，锁 `qb.certificate:<用户编号>`，一次处理这个人的学者与发起方两种点亮记录）写证书行：证书**点亮即有**，核实页立刻可用；行上 `lit_id` 唯一，重复事件与重复补发只有一张。节点后来才加上证书的，已点亮的人不补发（冻结于点亮时）；节点后来改名或去掉证书，已点亮的人照旧。撤销后再点亮得到新的点亮记录与新的证书（新的核实键），旧证书保持"已撤销"。**颁发方**是图的主人：平台图为受控参数 `qb.issuer.name`（与收据同一个值；**上线前必须设好**，没设则证书上写消息 `certificate.issuer.platform` 的缺省名，见上线检查清单），运营商的副本写运营商名，发起方自己的图写其公司名；已发出的证书保持当时的名字，发起方日后删除账号，别人证书上它的公司名照旧（不是个人信息，总控 2026-11-10 接受）。
  - **补发**：每日任务 `qb.tree-certificate-retry`（每天 03:41，`jabiz.fiscal-year-zone`，模板 `qb.system.tree-certificates-due`，每人一项）补上事件失败或丢失的；错过或失败的以 `JOB_RUN_REQUEST`（`POST /api/jobs/qb.tree-certificate-retry/runs`，`job.run`）补跑。已删除的账号不补发。
  - **每日核对**（并入 `qb.admin.tree-health`，19:23 UTC，在 03:41 的补发之后，所以出现即是真的失败）：`CERTIFICATE_MISSING`（有证书名称、没有撤销、没有证书行的点亮：查 `QB_TREE_LIT_CERTIFICATE` 的失败记录，修好后补跑上面的任务）；`CERTIFICATE_OF_ERASED`（已删除账号的证书行：账号删除与签发赛跑留下的，下一次任务的运行会删除它，不需要处理）。
  - **PDF**：持有人第一次下载时由持有人自己的流程签发并存档（单据只有签发人读得到，所以不在点亮时由系统签发）；之后一律取存档字节，不重新排版。单据上写点亮日期、**没有有效期一栏**；被撤销的点亮、从未下载过的证书不再签发（`QB_CERTIFICATE_REVOKED`），已签发的照常下载。
  - **核实页与公开认证页**：公开模板 `qb.public.certificate`（按核实键）与 `qb.public.taker-page`（按公开名，持有人在"我的 → 证书"开启并取公开名）。核实页显示证书名称、颁发方、持有人名、点亮日期与状态（有效 / 已收回 / 链接已停用），不显示有效期、用户编号或分数；未知的键与已删除账号的证书都是"没有这张证书"，页面带 `noindex`。持有人可以随时停用与恢复分享（`QB_CERTIFICATE_SHARE_SET`，缺省开启；核实键 128 位随机，不列在任何地方），停用后只显示"链接已停用"，公开认证页不列；发起方的证书不上任何公开页。**核实页有最长 60 秒的缓存**（模板头部 `cacheSeconds: 60`，与 Q77 一样）：撤销点亮与停用分享最多晚一分钟才在核实页上显示；这是已接受的取舍（总控 2026-11-10），不要为此缩短缓存或绕过缓存，向来问的人说明即可（帮助"怎样核实证书"也写了）。
  - **查询**：平台的"证书查询"（平台管理系统菜单，`/qb/certificates`，持 `qb.admin.users.read`，模板 `qb.admin.certificates`）按证书号（核实人给的那串）或持有人查，给出状态与点亮记录所在图的链接；运营商成员在运营商管理系统的同名页只查自己运营商负责的图（副本与旗下发起方的图，模板 `qb.operator.certificates`），别的运营商与平台图的证书查不到。用户页的"证书"一节列出该用户的全部证书与状态。
  - **删除账号**：持有人的证书行与 PDF 随账号清除（`TakerErasure`，学者与发起方同一条声明），核实页此后"没有这张证书"。
  - **证书名称与节点编辑器**：平台管理系统的节点编辑器（模板）与发起方的结构图编辑器各有"证书名称"一栏，保存时一律把读到的名称原样带回（F-S4b 的教训）；运营商的副本只读显示。
### 7.28 共享视频的审核与下架（F-S12、F-C3）

发起方可以把资源库中的视频链接共享给其他发起方，其他发起方在发布向导中从共享目录选用（`docs/quizbuks/plans/impl/F-S12.md`；资源库一侧与运营闭合见 `docs/quizbuks/plans/impl/F-C3.md`）。目录不列发起方本人的视频（自己的视频从资料中选；草稿以前选过自己的，照常保留）。给发起方的帮助文案在 `docs/quizbuks/help/shared-videos.md`（由内容管理员发布为 FAQ）。

- **部署**：迁移 `V90`建 `qb_shared_video`，发布与卡片各加列。部署后运行一次 `QB_SETUP`：补上新权限 `qb.admin.shared-video.read` / `.write`（内容管理员与运营商），并**提出审批规则 `qb.shared-video.review`，由另一位管理员发布**。发布之前，共享一律被拒（`QB_REVIEW_NOT_CONFIGURED`）。
- **审核**（提供方所属的运营商，F-S1 的审核去向）：共享的视频出现在运营商管理系统的待办与"共享视频"页（`/operator/qb/shared-videos`，缺省列出待审核的）。打开一个视频：三语标题、在视频网站上观看的链接、时长、竖横、主题词；用平台的审批面板通过或驳回（驳回写理由，提供方看得到）。标准是娱乐内容：合法、不侵权、适合所有学者。**通过一次即可**：其他发起方使用时只审核他们的发布，不再审视频。审批人要持 `qb.review.publication`（运营商角色 `QB_OPERATOR` 有）。每个发起方都有运营商（F-S1），所以没有"直营"的单独队列：总部的审核人员（不带入口范围的会话）照平台的审批规则也能看到并决定任何运营商的案件。审核的待办随共享开立，决定、撤回或封禁撤回时关闭。驳回时提供方收到站内信（带理由，链到资源库）。
- **平台**：平台管理系统的同一页（`/admin/qb/shared-videos`）列出所有运营商的共享视频，带"运营商"一栏，可按运营商筛选；平台不审核（规则的审批人是运营商的审核人员），只在紧急时下架。
- **下架**（违法、侵权）：视频的页面上"下架"（平台的流程页 `QB_SHARED_VIDEO_TAKEDOWN`，理由必填，总是要求二次验证）。运营商只能下架自己发起方的视频（别的 404），平台可以下架任何一个。只能下架"共享中"或"已撤回"的（已撤回的视频仍可能被已提交的发布使用）；待审核的请驳回。下架不能撤销。
  1. 提供方立即收到邮件 `qb.shared-video.taken-down`（带理由）与一条站内信（F-C3，链到资源库；没有邮箱的也收到站内信），"我共享的视频"与资源库该行显示"被下架"与理由。
  2. 用到它的发布由每分钟的任务 `qb.shared-video-ends` 逐个结束（结束原因"所用的共享视频已下架"，`end_reason = SHARED_VIDEO`），进行中的答题照常完成；每个使用方收到邮件 `qb.publication.shared-video-ended`。这**不是**下架发布：不算使用方违约，可以复制，同一 Quiz 以后的发布照常审核。
  3. 费用（曝光费的结算等）随 F-M8，本项不收不退。
  4. 核对：视频的页面下方"用过它的发布"（F-C3，模板 `qb.admin.shared-video-uses`）列出用这个视频上架过的发布，带发起方、状态、结束原因与时间；一分钟后应全部为"已结束 / 所用的共享视频已下架"（页面顶部的"使用中的发布"随之变为 0）。运营商只看到自己发起方的发布，总部看到全部。也可直接查：`SELECT c.publication_id, c.status FROM qb_publication_card c WHERE c.shared_video_id = '<编号>'`。没有结束的：查任务的执行（`/admin/jobs`，`qb.shared-video-ends`）与失败的项。
- **撤回**：提供方自己在资源库中撤回；只影响以后的新发布（已提交的照常用到结束）。撤回的视频仍可下架。提供方的账号删除（Q72）时，其待审核与共享中的视频自动撤回（`QB_SHARED_VIDEO_ERASED_WITHDRAW`，总控 2026-11-08）。**封禁**提供方（总部的 `QB_USER_BAN` 或运营商的 `QB_OPERATOR_SPONSOR_BAN`）时同样在封禁的事务中撤回（F-C3；审核中的连同审批撤回，已驳回、已下架的不动，已提交的发布照常进行）；解封不恢复共享，提供方需要时重新共享（重新审核）。
- **审核期间被下架**：发布审核通过、要上架时再查一次；所用的共享视频已下架即不上架，退回草稿（`reject_code = QB_SHARED_VIDEO_TAKEN_DOWN`），发起方收到"发布被退回"的邮件并在发布页看到原因。
- **使用数**：运营商看到的"使用中的发布"只含自己发起方的发布；平台看到全部。共享视频的主题词只用于目录搜索，不并入发布的主题词。
- **审计**：共享、审核结果、撤回、下架都经平台的写入路径（`GET /api/audit/records?entityType=QbSharedVideo`）；发布的结束在发布的历史中。
- **"选不到某个共享视频"的排查**：视频的状态（平台管理系统的"共享视频"页；只有"共享中"的在目录中）；提供方的入驻记录被删除（账号删除）时目录不列它。
- **数据**：`qb_shared_video`（共享的内容不变；状态、理由、时间由流程写）；发布 `qb_publication_version.shared_video_id`（草稿时 `QB_PUBLICATION_SHARED_VIDEO_SET`，提交即冻结）；卡片 `qb_publication_card.shared_video_id`、`video_provider_id`（上线时冻结，供以后的屏蔽 F-S8 与统计）。卡片的视频即共享视频，除非 Quiz 勾选了显示在首页的视频（2026-12 起不再要求看完，Q121b）；App 的开始答题页以卡片的共享视频开头（Quiz 自己的视频仍在资料中）；共享视频的链接计入"中国大陆看不到"（§7.24）与竖屏（§7.25）。答题路径不变。

### 7.29 任意网址的视频（F-S15）

视频资料可以是任何 https 地址（`docs/quizbuks/plans/impl/F-S15.md`）：七个已知网站照旧用各自的播放器；**视频文件**（路径以 `.mp4`、`.webm`、`.mov` 结尾，查询串与片段不算）用 App 自己的 `<video>`（2026-12 起不再要求看完才能答，Q121b）；**其他网页**原样嵌入（iframe，沙箱中不能跳转、弹窗、提交表单）。给用户的帮助文案在 `docs/quizbuks/help/any-video.md`，常见问题见 `troubleshooting.md` T16、T17。没有新的环境变量、参数或部署设置。

- **放视频的服务器的要求**（平台自己的服务器 `videos.quizbuks.com`，正式与测试环境共用；需求方 2026-12-14 确认，取代 2026-11-08 的测试环境 `videos.staging.quizbuks.com`）：
  1. https（http 的地址不算视频）；用标准端口（地址中不能写端口）。
  2. 支持 HTTP Range 请求（`Accept-Ranges: bytes`、`206 Partial Content`）：浏览器拖动进度条、iPhone 播放都要靠它。
  3. 正确的 `Content-Type`（`video/mp4`、`video/webm`、`video/quicktime`），不要 `application/octet-stream`。
  4. mp4 的 moov 放在文件开头（faststart，如 `ffmpeg -i in.mp4 -c copy -movflags +faststart out.mp4`）：否则要下载完才开始播放。最好用 H.264 + AAC；`.webm` 在部分 iPhone 上放不了。
  5. 普通播放与读时长都不需要 CORS（`<video>` 不带 `crossorigin`）；不需要 Cookie。
  6. 要用签名地址时，签名的有效期要长于发布的期间：地址随版本冻结，过期即打不开（App 改为封面与链接）。
- **中国大陆**：程序只保证**不拦截**这些视频；能不能看到、多久开始播放取决于服务器与线路（海外机房或 Cloudflare 在中国大陆可能很慢或打不开）。要让中国大陆的学者能答含这类视频的发布：
  1. 确认服务器从中国大陆能访问（上线检查清单"从中国大陆访问"一行，含开始播放的等待时间）；
  2. 总部经受控变更（四眼，`CONTROL_CHANGE_PROPOSE` / `_PUBLISH`）把主机名加进 `qb.video.mainland-accessible-sites`（主机名小写、不带协议与路径）：**正式与测试环境都登记 `videos.quizbuks.com`**（值如 `bilibili,youku,tencent,videos.quizbuks.com`；首发时写在首发配置的 `params` 中，`DEPLOY.md`"重置 staging"）。这个主机**不写在 `QB_SETUP` 或代码中**：`QB_SETUP` 提出的初值仍只有三个网站的键。首发的试运行检查它：官方问答与门槛问答的视频按它在中国大陆被判为境外即报错，参数中一个视频都对不上的主机给警告。**参数值至多 200 个字符**（参数定义 `maxLength` 200，已有安装的定义不随代码改变），只够登记几个主机：主机多了先合并到少数几个域名。之后上线或切换版本的发布按新值冻结，**已上线的卡片不变**（要变就切换版本）；
  3. 只对个别发布或发起方放行时，用 §7.24 的例外（总部或运营商设）。
- **审核**：审核页对所审的版本标出"非已知网站的嵌入页"并逐个列出地址：嵌入页的内容由对方网站控制，审核人照内容标准检查；上线后内容被改，照常经举报下架（Q10b）。
- **安全**：学者 App 与发起方页面的内容安全策略是 `frame-src https:`、`media-src 'self' https:`（`application.yml`，`QuizbuksAppIT` 检查）；其他网页的 iframe 有固定的沙箱与 `referrerpolicy="no-referrer"`。不要为某个网站放宽沙箱。
- **没有做的**：服务器端探测（判断地址是不是视频、能不能嵌入）要发往任意主机，须先改平台决策 D38；HLS（`.m3u8`）；发起方把视频上传到平台的服务器（需求方 2026-11-08 定：只放平台自己的视频，发起方贴链接使用）。
- **共享视频（F-S12）**：共享的视频链接同样可以是三类中的任何一类（共享时按同一规则判断"QuizBuks 能播放"）；卡片上共享视频照旧优先（除非 Quiz 勾选了显示在首页的视频），即使它是其他网页；审核运营商对其他网页的共享视频同样照内容标准检查。

### 7.30 屏蔽（F-S8）

学者可以屏蔽一个发布（"不想看"）、一个 Quiz 的所有期（含以后新发的）、一个发起方，或者共享视频的制作方（`docs/quizbuks/plans/impl/F-S8.md`）。给用户的帮助文案在 `docs/quizbuks/help/blocks.md`（由内容管理员发布为 FAQ）。**硬屏蔽是平台原则：付多少钱都越不过**（奖励、推广、受众规则，以后的付费曝光同样不能越过）。

- **部署**：迁移 `V95`建 `qb_block`，卡片加列 `quiz_id` 并按版本回填（一条 `UPDATE`，卡片多时几秒）。部署后运行一次 `QB_SETUP`：建两个普通参数，给内容管理员补上 `qb.admin.block.read`。没有任务，没有新的环境变量。
- **生效的地方**：App 的首页、视频模式、搜索、发布的页面（显示"你已屏蔽"与解除，不显示内容；已经开始或答过的照常可以看结果、继续答）、收件箱中发起方的通知与带发布的推广（未读数一致）；开始答题 422 `QB_PUBLICATION_BLOCKED`。系统公告照常；发送时的触达人数不减去屏蔽的人（否则发起方能推算出屏蔽人数）。
- **学者自己**：卡片、竖屏模式与发布页面的菜单（⋮）屏蔽，提示中可以撤销；"我的 → 设置 → 屏蔽与主题"列出全部，逐个解除。
- **参数**（普通参数，`PARAM_SET`，不受控）：

  | 参数 | 缺省 | 作用 | 调整的影响 |
  |---|---|---|---|
  | `qb.block.max-per-user` | `1000` | 一个学者最多的屏蔽数（四种合计，最多 10000） | 满了的学者再屏蔽被拒（`QB_BLOCK_LIMIT`）；调低后已有的照常生效 |
  | `qb.block.count-min-group` | `20` | 屏蔽人数少于它时发起方只看到"少于 N"（下限 5） | 达到时向下取整到 10 的倍数（不小于 N）；调低会让人数更早出现，不要低于 20 除非需求方同意 |

- **发起方**：模板 `qb.sponsor.blockers`（原发起方首页的"屏蔽你的学者"一格；S1 的"今天"不再显示它，模板保留）：屏蔽了它、它的 Quiz 或发布、或它作为视频制作方的不同学者，取整；看不到是谁、屏蔽了什么。
- **总部**：平台管理系统的"屏蔽"页（`/qb/blocks`，平台组，`qb.admin.block.read`，内容管理员与超级管理员有，运营商没有）：按种类的屏蔽数与学者数、有屏蔽的学者总数、被屏蔽最多的发起方（取整，少于 N 不列）。**只有汇总**：屏蔽表的数据视图没有角色能读；排查个别学者时只在数据库中查（下面），不对发起方透露。
- **删除账号**：学者的屏蔽随之删除（`PersonalDataEraser`）；被屏蔽的发起方删除账号时，别人屏蔽它的行保留（只有编号）。
- **审计**：屏蔽与解除都经平台的写入路径（`GET /api/audit/records?entityType=QbBlock`，只有持 `audit.read` 的人）。
- **"学者说看不到某个发布"的排查**：
  1. 学者的屏蔽：`SELECT kind, object_id, created_at FROM qb_block WHERE user_id = '<学者>'`。
  2. 卡片的对象：`SELECT publication_id, quiz_id, publisher_id, video_provider_id FROM qb_publication_card WHERE publication_id = '<发布>'`；四者之一出现在第 1 步即被屏蔽（请学者在"App 设置 → 屏蔽"中解除）。
  3. 其余按首页的排查（地区、客户匹配、中国大陆 §7.24、只看喜欢的主题 §7.26）。
- **"发起方问谁屏蔽了我"**：不回答。屏蔽只属于学者本人，发起方只看到取整的人数。

### 7.31 曝光计数与争议（F-S13）

用了**其他发起方共享视频**（F-S12，卡片的提供方不是发布方）的发布，学者看得够久即计一次曝光（`docs/quizbuks/plans/impl/F-S13.md`）：App 的视频模式中竖横都计（横视频自 2026-12-13 起，需求方决定；上线清单待定项 ⑥ 2026-12-23 定为"乙"，即此规则；**推送自 2026-11-28 停用**：App 不再插入推送、不再读 `qb.exposure.push.every`；`exposure/CLAUDE.md`），开始答题页计横视频（视频在画面上、页面在前台）；同一学者在两处合计至多一次；首页的预览与自动播放从不计。每位学者每个发布至多一次，每天至多 `qb.exposure.daily-cap-per-user` 次（日界按 `jabiz.fiscal-year-zone`，即日本时间的午夜，每日核对同）；发布方、提供方本人及两边的店员（Q39）不计；用自己视频的发布不计、不推送。给用户的帮助文案在 `docs/quizbuks/help/exposure.md`。屏蔽（§7.30）与"只看喜欢的主题"（§7.26）同样作用于推送：付多少钱都越不过。

- **部署**：迁移 `V97`建 `qb_exposure`，发布（只追加表，只加列）与卡片加列 `exposure_purchased`。部署后运行一次 `QB_SETUP`：建九个普通参数（下表），给内容管理员补上 `qb.admin.exposure.read` / `.monitor`、给运营商补上 `qb.admin.exposure.read`。两个任务：`qb.exposure-ends`（每分钟，逐项）、`qb.exposure-check`（每天 UTC 19:47）。没有新的环境变量。
- **谁的观看计入**（2026-12-28 更正，`F-S13.md` §6c）：卡片放的是共享视频才计（资料勾了"把这个视频显示在首页"的发布放的是自己的视频，是普通问答，上报一律答 `OWN_VIDEO`）；上报时重新判断学者能不能看到这场发布（受邀或地区与受众条件、屏蔽、境外视频与中国大陆）、是否已经答过，不符合的答 `NOT_VISIBLE`，不计；需要的秒数是 `min(qb.exposure.seconds, max(1, 登记时长 − 1))`。发起方问"为什么有人看了没计"时照这三条查：`qb_exposure` 里没有该学者的 `counted_at`，再看发布的地区与条件、该学者的屏蔽与答题记录。
- **已购次数**（总控决定 A）：发布的 `exposurePurchased`，空即不限（永不因曝光结束）。只由 F-M8 的购买流程经子流程 `QB_EXPOSURE_PURCHASED_SET` 写入；**本项没有任何页面能改它**（F-M8 之前所有发布都是"不限"）。
- **用完即停**：每分钟的 `qb.exposure-ends` 找出成功次数 ≥ 已购的进行中发布，每个以 `QB_PUBLICATION_EXPOSURE_END` 结束（结束原因"曝光已用完" `EXPOSURE`，不是下架，可以复制）；进行中的答题照常完成，发起方收到"发布已结束"的邮件。补跑用平台的"定时任务"页（`job.run`）。
- **超出不计费**：上报不取发布锁，任务每分钟一次，所以成功次数可能略超已购；超出的照记，**计费次数 = min（成功，已购）**（F-M8 按它结算）。发起方页面的发布页"共享视频的曝光"一节显示已购（或"不限"）、已成功、计费、超出、推送被打开、去答题。
- **参数**（普通参数，`PARAM_SET`，不受控）：

  | 参数 | 缺省 | 作用 | 调整的影响 |
  |---|---|---|---|
  | `qb.exposure.seconds` | `10` | 连续观看多少秒算一次（视频更短时看完即算；1–600） | 调高后难计；App 在下次读设置时（约 10 分钟内）照新值计时 |
  | `qb.exposure.daily-cap-per-user` | `200` | 每位学者每天（日本时间，`jabiz.fiscal-year-zone`）至多计多少次（1–10000） | 调低会让更多账号出现在可疑刷量页 |
  | `qb.exposure.push.every` | `5` | （已不起作用：推送停用）竖屏模式中每几屏一个推送（1–50） | 无 |
  | `qb.exposure.report.batch` | `20` | App 攒多少条报告后上报（1–50） | 调低请求更多（限流每人每分钟 30 次） |
  | `qb.exposure.report.interval-sec` | `30` | App 至多攒多少秒后上报（5–600） | 调高时数字更新得慢（切到别的应用、锁屏或离开页面时会先发，未发出的下一个页面补发） |
  | `qb.exposure.report.max-per-call` | `50` | App 一次调用至多上报几条（1–200） | 超过的调用被拒（`QB_EXPOSURE_BATCH_TOO_LARGE`）；App 读到新值后照分批 |
  | `qb.exposure.reconcile.min-tolerance` | `20` | 每日核对允许成功超出已购的最少次数 | 调低会让并发造成的小超出也成为差异 |
  | `qb.exposure.reconcile.tolerance-percent` | `5` | 或超出已购的百分比（向上取整），取较大者（0–100） | 同上 |
  | `qb.exposure.reconcile.end-grace-sec` | `60` | 结束后多少秒内的计数不算差异（途中的报告；0–86400） | 调低会让结束时途中的报告成为差异 |

- **限流**：`QB_EXPOSURE_REPORT` 每人每分钟 30 次（`application.yml` 的 `jabiz.process.rate-limits`）。
- **可疑刷量**：平台管理系统的"曝光计数"页（`/qb/exposure`，两边共用的组，`qb.admin.exposure.read`）按账号列出被每日上限拒绝过的学者（命中次数：一个发布一天（日本时间）记一次；被拒的发布数；最近一次；已成功次数），总部看全部，运营商只看自己发起方的发布上的。命中多的账号先看它的成功集中在哪些发布（下面的查询），确认刷量时按封禁流程处理（`QB_USER_BAN`）；已记的成功不删除（计费按 min（成功，已购），F-M8 的争议在那里处理）。
- **每日核对**（`qb.exposure-check`）：成功次数超过已购 + 容差（max（`min-tolerance`，⌈已购 × `tolerance-percent`%⌉）），或已结束的发布在结束 `end-grace-sec` 秒之后还有成功，即给内容管理员（`qb.admin.exposure.monitor`）一个待办（一天一个）。差异不改钱（超出本来就不计费）；常见原因：任务停了（看"定时任务"页的 `qb.exposure-ends`）、迁移或手工改了数据。
- **删除账号**：曝光行只有编号，保留（同答题与浏览，平台决策 D62 第 4 条）。
- **"发起方说曝光数不对"的排查**：
  1. 发布的数字：`SELECT count(*) FILTER (WHERE counted_at IS NOT NULL) AS successes, count(*) FILTER (WHERE opened_at IS NOT NULL) AS opens FROM qb_exposure WHERE publication_id = '<发布>'`；已购：`SELECT exposure_purchased, status, ended_at FROM qb_publication_card WHERE publication_id = '<发布>'`。
  2. 按天与地方：`SELECT date_trunc('day', counted_at) AS day, surface, timer, count(*) FROM qb_exposure WHERE publication_id = '<发布>' AND counted_at IS NOT NULL GROUP BY 1, 2, 3 ORDER BY 1`。
  3. 集中的账号：`SELECT user_id, capped_days, last_capped_on FROM qb_exposure WHERE publication_id = '<发布>' ORDER BY capped_days DESC LIMIT 20`。
  4. 不计的常见原因：用自己的视频、方向不对（竖视频在开始页不计；横视频在开始页与视频模式都计；`surface` 列的 `VERTICAL` 即视频模式，2026-12-13 之前的横视频在那里不计）、学者没验证邮箱、店员、到了每日上限、发布已结束、系统设为"减少动态效果"时视频不自动播放（学者点播放才开始计）。
- **"学者说竖屏模式里总是同一家"**：推送已停用（2026-11-28），这一条不再适用；视频模式照首页的顺序。

### 7.32 共享视频的使用台账（F-S14）

用了**其他发起方共享视频**的发布（F-S12，卡片的提供方不是发布方），使用方（发布的发起方）在发布页"共享视频的台账"中记下与提供方的线下约定：期间、计价方式（固定价、每千次曝光成功、每位去答题的学者）与价格，提交给提供方；提供方在资源页"我的视频的使用台账"中确认，或写原因拒绝，使用方更正后重新提交（`docs/quizbuks/plans/impl/F-S14.md`）。**平台不代收代付**，台账不进平台的会计账本。给用户的帮助文案在 `docs/quizbuks/help/video-uses.md`。

- **部署**：迁移 `V99`建只追加表 `qb_video_use_version` 与普通表 `qb_video_use_figures`。部署后运行一次 `QB_SETUP`：建两个普通参数（下表），给内容管理员与运营商补上 `qb.admin.video-use.read`。三个任务都每天一次：`qb.video-use-figures`（UTC 19:53，逐项）、`qb.video-use-check`（UTC 20:07）、`qb.video-use-remind`（UTC 00:47，逐项）。没有新的环境变量。
- **版本**：每次保存、提交、确认、拒绝都是 `qb_video_use_version` 的新版本（不改旧行，平台的审计 `GET /api/audit/records` 有前后值）。**版本记录**在双方的页面上（"查看版本记录"）与管理页（每行的"版本记录"）：每个版本的操作（填写、更正、提交、确认、拒绝）、谁（发起方页面上为哪一方，管理页为平台用户）、时间、当时的计价与期间、拒绝原因；读的是只读视图 `qb_video_use_history`（版本行 + 平台的操作记录 `op_process`）。等待提供方确认时使用方不能改；已确认的更正后回到草稿，须重新确认（确认记下所确认的版本号）。
- **数字**：打开、曝光成功、去答题的人数、合格人数（去答题的人中合格的），每天由 `qb.video-use-figures` 从计数表 `qb_exposure` 与 `qb_attempt` 重算一次（截止为运行时刻），发布结束后的第一次运行**定稿**（截止为卡片的 `ended_at`），之后不再写。两边与运营商的页面上，少于统计的最小分组 `qb.stats.min-group`（Q9e，不小于 3）的数字不显示，所依据的数字不显示时参考金额也不显示。
- **核对**（`qb.video-use-check`）：每天把定稿的数字按同一截止从计数表重算比较，不一致即给内容管理员（`qb.admin.exposure.monitor`）一个待办（一天一个）。计数表的行只设置一次，正常情况下不会不一致；常见原因是手工改了 `qb_exposure` 或迁移补了旧时间的行。
- **提醒**：等待提供方确认超过 `qb.video-use.remind-days` 天，给双方各一个待办（每个提交的版本一次，有邮件时随待办通知），答复后关闭。
- **参数**（普通参数，`PARAM_SET`，不受控）：

  | 参数 | 缺省 | 作用 | 调整的影响 |
  |---|---|---|---|
  | `qb.video-use.remind-days` | `7` | 等待提供方确认超过多少天提醒双方（1–90） | 调低提醒更早；每个提交的版本只提醒一次 |
  | `qb.video-use.max-period-days` | `3660` | 一条台账的期间至多多少天（1–36600） | 只约束以后的保存；已保存的台账不受影响 |

- **管理页**：平台管理系统的"视频使用台账"页（`/qb/video-uses`，两边共用的组，`qb.admin.video-use.read`，**只读**）：每条台账的使用方、提供方、状态、计价、期间、数字与参考金额；总部看全部；运营商看自己发起方的台账，不论它是使用方（经 `qb.admin.video-uses`）还是提供方（经 `qb.admin.video-uses-provided`，只含已提交过的台账；读路径为 `urn:jabiz:dataset:operator-provider:*`），页面把两条路径合并，每条台账一行。双方的争议由运营商联系双方处理，平台不改台账。
- **删除账号**：台账保留（双方的记录），使用方的备注与提供方的拒绝原因由抹除流程覆盖（`SponsorErasure`）。
- **"数字不对"的排查**：
  1. 定稿与截止：`SELECT opens, successes, goes, qualified, cutoff_at, finalised_at FROM qb_video_use_figures WHERE publication_id = '<发布>'`。
  2. 按截止重算：`SELECT count(*) FILTER (WHERE counted_at <= '<截止>') AS successes, count(*) FILTER (WHERE went_to_answer_at <= '<截止>') AS goes FROM qb_exposure WHERE publication_id = '<发布>'`。
  3. 台账的全部版本：`SELECT version_no, status, pricing, price, period_from, period_to, reject_reason, created_time FROM qb_video_use_version WHERE publication_id = '<发布>' ORDER BY version_no`。

### 7.33 发起方包与测试期的导回（F-C4；Q119g / Q119l 起只经首发配置）

发起方包（`docs/quizbuks/plans/impl/F-C4.md`）把一个发起方的资料、Quiz（含没结束的发布用到的版本）、没结束的发布与知识结构图写进一个文件（格式 `quizbuks.sponsor-package` 第 2 版，第 1 版照旧能读）。只带内容与设置，不带状态、记录、钱、店员、密码、码与邀请名单、资源库。

**发起方页面已没有发起方包**（需求方确认照原型删掉：Q119g 删了页面的导出、导入与"从网站起草"，Q119l 删了只供页面的后端）。现在**只有首发配置**（§3"首发配置"）导入发起方包：它以代行运行 `QB_PACKAGE_IMPORT_START` 与 `QB_PACKAGE_IMPORT_STEP`，两者是 `subProcessOnly()`，经流程接口调用一律 403 `PROCESS_INTERNAL`。已有的包文件（仓库中的样板包 `first-launch-samples/sponsors/`、示例 `first-launch-sample/`）照旧能读；新的包不再由页面导出。帮助文案 `help/sponsor-package.md` 已撤下（合并 Q119l 后由内容管理员撤下对应的 FAQ）。

- **部署**：迁移 `V102` 建普通表 `qb_package_import`（V118 加 `batch_bytes`）。任务 `qb.package-import-expire`（每天 UTC 18:53，逐项）。没有新的环境变量、新角色权限。
- **参数**（普通参数，`PARAM_SET`）：

  | 参数 | 缺省 | 作用 |
  |---|---|---|
  | `qb.package.confirm-bytes` | `104857600`（100 MB） | Quiz 文件的导出超过它即先问发起方再保存 |
  | `qb.package.import-retention-days` | `90` | 导入记录在最后一次更新后保留的天数；过期即由任务删除（已生成的内容留下） |

  大题库按 `qb.content.import.batch-size` 分批导入、总数受 `qb.content.max-questions` 限制（§7.37）。
- **导入记录**：首发为每个直营发起方的包记一行：发起方、包的 SHA-256、方式、状态（`RUNNING` / `DONE`；`ABANDONED` 只出现在 Q119g 之前页面放弃的旧记录中）、已完成的步数与每一步生成的编号。每一步与记录在同一个事务中提交。总部与运营商在平台管理系统的发起方详情页（"发起方包的导入记录"，`qb.admin.publication.read`）只读查看，运营商只看到自己的发起方；删除账号时一并删除。
- **排查**：首发的某一步失败时，首发记录并退出（§3"首发配置"：修改后清空数据库与文件目录重来）；拒绝原因是那一步的流程的原文（例如图超过上限 `QB_TREE_LIMIT`）。记录的细节：`SELECT status, mode, steps_done, steps_total, last_step, started_at, updated_at, done FROM qb_package_import WHERE sponsor_id = '<用户编号>' ORDER BY started_at DESC`（`done` 只有编号，没有内容与秘密）。
- **测试期重置数据库之后**：页面不再导出、导入发起方包，原来"重置前导出、重置后在概况页导入"的步骤已不可用。样板以首发配置恢复（§7.49，Q119m）。不在样板之列的发起方重置后从空开始。

### 7.34 AI 问题解答（F-C10）

学者（App"我的 → 帮助"）与发起方（页头"？"）可以问 AI 使用方法；没解决的可以**转人工**：发起方的转给其运营商（待办在运营商的范围内），直营发起方与学者的转给总部（内容管理员）。依据只有公开的 FAQ、条款与使用手册（a 是后端，b 是资料快照与可编辑的手册，页面在 c：`docs/quizbuks/plans/impl/F-C10.md`）。**对用户免费**，用量记在 `qb_help_usage`（按用户 × 月，另有全平台一行 `*`），**不计入发起方的 AI 用量、AI 费与 AI 限额**。

- **部署**：迁移 `V104` 建三张普通表 `qb_help_thread`、`qb_help_message`、`qb_help_usage`。部署后运行一次 `QB_SETUP`：建十二个普通参数、提出两个受控参数（另一位管理员发布），给学者与发起方补上 `qb.help.use`，给内容管理员与运营商补上 `qb.admin.help`。四个任务：`qb.help-retention`（UTC 19:13，逐项）、`qb.help-auto-close`（UTC 19:23，逐项）、`qb.help-remind`（UTC 00:37，逐项）、`qb.help-usage`（UTC 23:53）。外部服务沿用 `anthropic`（`ANTHROPIC_API_KEY`）；并发 `quizbuks.help.max-concurrency`（缺省 4）。
- **开关**：`qb.help.enabled`（受控，缺省关）。**两份使用手册发布、快照生成之前不要打开**（没有资料时 AI 只会说"不确定"；见下面的"资料与使用手册"）。关掉以后：新的提问 422 `QB_HELP_DISABLED`（页面提示并可直接转人工），排队中的作业暂停（平台 D52 第 4 条，不用掉尝试），转人工与客服回复照常。
- **限额**：每人每天 `qb.help.user-daily` 次（在本人的锁内数当天的提问；一个对话同时只问一个）；全平台每月 `qb.help.global-monthly-tokens`（按已记的用量判断，**不取全平台锁**，并发下可能略超）；入口限流在 `application.yml` 的 `jabiz.process.rate-limits`（`QB_HELP_ASK` 每人、每地址）。没有回答的尝试按预估计入（预留的输入 + 最大输出），作业的完成、失败、取消都计入。
- **发给 AI 的**：问题、同一对话最近 `qb.help.history-turns` 轮、白名单中的页面名（`help.HelpPages`；答题页没有入口）与匿名键（`AiUserKeys`）。不发送题目、选项、答案与版本内容，也不发送本人或他人的数据。回答中只保留本站的链接；模型标了"被要求答题"即换成固定的拒绝（尽力而为）。
- **转人工**：待办 `qb.help.escalated`（来源键 `qb.help:<对话>`），客服在管理系统的帮助页回复（`QB_HELP_REPLY`，运营商只能回复转给自己的），用户收到站内信 `HELP_REPLY`。用户标"解决了"、关闭对话、或客服回复后 `qb.help.auto-close-days` 天没有再问（自动关闭）时待办关闭。等待客服超过 `qb.help.escalation-remind-days` 天，给处理人再建一个提醒待办 `qb.help.remind`（每等一次一个）。
- **参数**：

  | 参数 | 缺省 | 受控 | 作用 |
  |---|---|---|---|
  | `qb.help.enabled` | `false` | 是 | 总开关 |
  | `qb.help.model` | `claude-haiku-5-5` | 否 | 只能是平台允许的三个模型 |
  | `qb.help.user-daily` | `20` | 是（F-M10 起） | 每人每天的提问次数。此后只经受控变更改（另一位管理员发布）。**已有的安装**：`QB_SETUP` 遇到已经存在的参数就跳过，现值原样保留（不会回到 20，也不会再提出一个受控变更）；新安装才提出缺省值 20 |
  | `qb.help.global-monthly-tokens` | `20000000` | 是 | 全平台每月的 Token 数（Token：AI 计算用量的单位） |
  | `qb.help.history-turns` | `6` | 否 | 一起发送的最近轮数（至多 20） |
  | `qb.help.retention-days` | `180` | 否 | 对话在最后一次活动后保留的天数。**改它必须同时改**隐私政策第8条（三语，`first-launch-sample/legal/privacy.*.md`，重新发布）与商店的数据申报（`store/play-data-safety.md` 的"其他用户生成的内容"、`store/appstore-privacy.md` 的"客户支持"，并在 Play Console 与 App Store Connect 中更新），三处都写着 180 日 |
  | `qb.help.manual-max-bytes` | `204800` | 否 | 一个入口 × 语言的资料快照（手册 + FAQ + 条款）的上限，字节；发布超过的手册被拒，生成的快照超过即不保存并且启动检查报错（`QB_HELP_MATERIALS`）。无论参数多大，快照至多 800 KiB |
  | `qb.help.poll-seconds` / `qb.help.poll-max-minutes` | `3` / `3` | 否 | 页面查询回答的间隔与最长等待 |
  | `qb.help.escalation-remind-days` | `2` | 否 | 转人工后多少天没人处理即提醒 |
  | `qb.help.auto-close-days` | `14` | 否 | 客服回复后多少天没再问即自动关闭 |
  | `qb.help.question-max-length` | `2000` | 否 | 提问（及转给客服的内容）的最长字数（100–4000） |
  | `qb.help.answer-max-length` | `8000` | 否 | 保存的 AI 回答的最长字数（500–8000，超过截断） |
  | `qb.help.max-links` | `5` | 否 | 一个回答最多保留的本站链接（0–10） |
  | `qb.help.global-monthly-usd-alert` | `8` | 否 | 帮助与审核人的翻译核对合计，一个月的估算美元达到多少时发出告警和待办（0–1 000 000；0 为不告警）。它只决定何时提醒，不改变能花多少，**也不会自动停**（停只靠 Token 上限）。算法与改动时的重算见 §7.52 |
  | `qb.help.cache-read-weight` | `0.10` | 是 | 从提示缓存读取的输入Token计入 `qb.help.global-monthly-tokens` 的权重（0–1，向上取整；提供方按约十分之一的价格计费）。其他输入与输出Token照常全额计入；`qb.admin.help-usage` 的已用百分比与告警仪表同样按它计（F-C10b） |

  部署配置（改后重启；超出范围即启动失败）：`quizbuks.help.max-concurrency`（缺省 4）、`quizbuks.help.attempts`（每个提问的尝试次数，缺省 2，1–5）、`quizbuks.help.attempt-timeout`（每次尝试的时限，缺省 `PT3M`，30 秒–10 分钟）。

- **统计**：每月"没解决"与转人工的提问 `qb.admin.help-gaps`（内容管理员据此补 FAQ 与手册；专用权限 `qb.admin.help.gaps`，只有总部内容管理员有，运营商没有；月份按 `jabiz.fiscal-year-zone`）；帮助用量 `qb.admin.help-usage`（总部 AI 页，与发起方的 AI 用量分开）。
- **资料与使用手册（F-C10b）**：AI 只依据**快照**回答：每个入口（学者 `app` / 发起方 `sponsor`）× 语言（中日英）一份，内容是已发布的使用手册、已发布的 FAQ（该入口与"两者"）和当前生效的法律文本（学者：用户条款、隐私政策、有奖活动规则、AI 使用说明；发起方：发起方条款、隐私政策、特定商取引法标示、AI 使用说明）。快照存成文件（策略 `qb.help.materials`），每次提问作为作业的文件交给 AI，并经提供方的提示缓存（5 分钟）复用。
  - **部署**：迁移 `V105` 建 `qb_help_manual_version`（手册，只追加）与 `qb_help_material`（快照），`qb_help_usage` 加缓存的两列。部署后运行一次 `QB_SETUP`：建两份手册的草稿（仓库中的初稿，**不发布**）。新任务 `qb.help-materials`（每小时第 41 分，UTC）；新外部作业 `qb.help.materials`（只把文本存成文件，不调用外部服务）。
  - **编辑与发布手册**：平台管理系统 → "AI 问题解答使用手册"（`QbHelpManual`），编辑草稿（三语 Markdown，写本站路径如 `/taker/help`、`/sponsor/publications`，让回答能附链接；不要写外部网址，回答中的外部链接会被去掉）；行操作"发布"（`QB_HELP_PUBLISH`，内容管理员）。三语缺一、超过上限即 422，什么都不改。发布后几秒内生成新快照（事件），下一次提问就用新内容。快照的状态在"AI 问题解答资料"（`QbHelpMaterial`：在用的大小、生成时间，最近一次生成的大小，保存中）。
  - **改了 FAQ 或法律文本**：每小时的任务会把它们放进快照；要立刻生效，不选手册运行 `QB_HELP_PUBLISH`（只重新生成快照）。以后生效的法律文本在生效后的一小时内进入快照。
  - **功能变化后的手册**：开发者在功能的 PR 中改仓库的初稿（`backend/quizbuks/src/main/resources/quizbuks/help/manual-*.md`）。部署后启动检查 `QB_HELP_MANUAL_SOURCE` 警告"仓库的使用手册不是草稿最近载入的"：内容管理员在手册的行上运行 `QB_HELP_MANUAL_LOAD`。草稿在管理系统中没改过就直接换成新文本；改过则拒绝（`QB_HELP_MANUAL_EDITED`），这时对照 PR 的改动手工合进草稿，再以"保留草稿"（`keepDraft`）记为已合并，或以"覆盖"（`replace`）放弃管理系统中的修改。然后检查并发布。
  - **大小超过上限**（启动检查 `QB_HELP_MATERIALS` 报错，或发布被拒 `QB_HELP_MATERIALS_TOO_LARGE`）：错误中写着入口、语言与字节数。缩短手册或删减 FAQ（多半是 FAQ 增多），或调高 `qb.help.manual-max-bytes`（每次提问的费用随之增加；预留的Token按快照大小每 3 字节一个计）。超过上限的新快照不会保存，在用的旧快照照旧，所以服务不中断；改好后发布或等每小时的任务，检查在下次启动时通过。
  - **快照一直"保存中"**：看平台的作业 `qb.help.materials`（`sys_external_job`）；失败或 30 分钟没完成时下一次生成会重试。
  - **缓存的用量**：`qb.admin.help-usage` 显示缓存写入与读取的Token（已包含在输入Token中）；读取多说明缓存在起作用。全平台月上限中，缓存读取按 `qb.help.cache-read-weight`（缺省 0.1）计。美元估算按标价计，缓存读取按标价的十分之一计（F-M10，只影响以后的行：部署当月的合计是新旧口径的混合，旧行偏高，对照提供方的账单从第一个整月开始），并加上缓存写入多出的部分；通常略高于账单，不会低于账单（§7.52）。
- **事故处理**：回答明显有误或被诱导（例如帮人答题）：先关 `qb.help.enabled`（受控，另一位管理员发布），再查 `qb_help_message`（`kind = 'ANSWER'`）与平台的作业记录（`sys_external_job` 的 `qb.ai.help`），补资料或手册后再开。提供方故障：作业按平台规则重试后失败，用户看到失败说明并可转人工。用量突增：看 `qb.admin.help-usage` 与 `qb-help-usage-high`、`qb-help-cost-high`（§7.52），必要时调低 `qb.help.user-daily`（受控，另一位管理员发布）。
- **改派运营商**：发起方改派时，其转人工、由原运营商回答的对话与待办（含等待的提醒）随之移到新运营商（平台的 `APPROVAL_SCOPE_MOVE`，与待审的审批同一上限，超过即 422 `QB_SPONSOR_HELP_PENDING`：先关闭一些对话）；总部回答的不动。
- **删除账号**：三张表中本人的行由抹除流程删除（`help.HelpConfig` 的 `PersonalDataEraser`），作业的输入与结果由平台按请求人清除；全平台的用量行保留（不含个人）。

### 7.35 通行密钥（Q97）

指纹、面容登录（平台 D71）在 App、发起方页面、平台管理系统与运营商管理系统开启（`QB_PASSKEYS`，缺省开；`docs/quizbuks/plans/Q97-passkeys.md`）。

- **依赖方**是部署自己的主机（取 `JABIZ_MAIL_BASE_URL`，或 `QB_PASSKEY_RP_ID` / `QB_PASSKEY_ORIGINS`）。**换域名或改依赖方会使全部已绑定的通行密钥失效**：用户只能改用密码或邮件登录后重新绑定。换之前先发公告。
- 用户在"我的 → 设置 → 账户与安全"中添加、改名、删除；没有密码的用户（邮件链接、Google / Facebook / LINE 登录）先经确认邮件（`auth/passkey-confirm`），所以需要邮件已开启。
- 用户丢了设备：本人在另一台设备上删除；管理员可代为删除（平台的 `SEC_PASSKEY_REMOVE_ADMIN`，要求二次验证），不能代为绑定。
- 通行密钥登录算两个因素：要求二次验证的管理员与运营商可以只用它登录。封禁与运营商成员关系的检查照旧。
- 商店 App（iOS / Android 外壳）暂未开启：外壳中的网页暂时不能用通行密钥（需要 `apple-app-site-association` 的 `webcredentials` 与 `assetlinks.json` 的登录凭据授权，另立阶段）。

### 7.36 资料包中的链接图片（F-C6）

发起方导入的资料包里，图片可以写成 `{"url": "https://…"}`。导入时由发起方页面请服务器**逐张下载一次**（平台能力 D75：`POST /api/files/fetch`，不在导入的事务中；
下载得到的是发起方自己的文件，与上传同一条流水线：按内容判断类型、重新编码、去掉 EXIF 与位置信息）。链接不保存，以后不再访问原网站。

- **没有新的参数、迁移或定时任务**。下载的限制是平台的 `jabiz.files.fetch.*`（缺省：只 https/443、至多 3 跳、连接 5 秒、读 20 秒、整个下载 60 秒、每人同时 2 个、每实例同时 16 个）
  与 `jabiz.process.rate-limits.FILE_FETCH`（缺省每人每分钟 30、每主机 60、每实例 300；整体替换缺省），见 `docs/design/14-files.md` §12。QuizBuks 没有改它们。
- **导入不改变审核**：下载失败不会让导入失败。确认页逐张显示结果；没取到的图片可以重试、换成发起方自己上传的图片，或勾选"保持现状"后导入（现有的图片留着）。
- **发起方常见的失败原因**（确认页显示服务器的原文，三语）：

| 错误码 | 意思 | 发起方可以做的 |
|---|---|---|
| `FILE_FETCH_NOT_HTTPS` / `FILE_FETCH_LINK_INVALID` | 不是 https，或链接写法不对（含用户名密码、奇怪的主机或端口） | 改链接，或自己上传 |
| `FILE_FETCH_ADDRESS_NOT_PUBLIC` | 链接指向内网、本机或云的元数据地址 | 自己上传（这是有意的限制，不会放开） |
| `FILE_FETCH_TOO_MANY_REDIRECTS` | 跳转超过缺省 3 次 | 用最终的图片地址 |
| `FILE_FETCH_NOT_IMAGE` | 不是可接受的图片（只收 JPEG、PNG） | 换成图片的直接地址 |
| `FILE_FETCH_TOO_LARGE` | 超过该文件策略的大小上限（封面与商品图 5 MB，头像 2 MB） | 缩小后上传 |
| `FILE_FETCH_TIMEOUT` / `FILE_FETCH_FAILED`（`reason`：找不到主机、连不上、证书、状态码、空） | 对方网站慢、关闭或拒绝 | 稍后重试，或自己上传 |
| `RATE_LIMITED` / `PROCESS_BUSY` | 下载太频繁，或本实例的下载名额满了 | 稍后重试 |

- **观测**：平台的 `jabiz.file.fetch`（标签只有结果，失败的原因按错误码计数），告警照平台（13 §7）。看到某个发起方大量失败时，通常是他的网站拒绝机器访问（robots 之外的防护），请他改为自己上传。
- **测试**：后端 `ProfileLinkImagesIT`（本机 HTTPS 桩，测试配置以 `@Primary` 的 `RemoteFetchNetwork` 替换网络；下载 → 导入、没有文件时保留现有图片、别人的文件被拒），页面 `transfer.test.tsx`，
  e2e `profile-links.spec.ts` 只测失败路径（e2e 没有公网图片源，D75 没有"只在测试中放行"的属性，有意如此）。

### 7.37 题库的上限与每日核对（F-S6）

- **参数**（普通参数，`QB_SETUP` 建立，平台管理系统的参数页可以改，改动即时生效）：
  - `qb.content.max-questions`（缺省 1000）：一个 Quiz（题库）至多几题。至多 2000（代码的技术上限 `ContentLimits.MAX_QUESTIONS_TECH`），填得更大也按 2000。调低后已有的大题库照常读取、修改、删除，只是不能再加题（`QB_TOO_MANY_QUESTIONS`，提示中带上限）。
  - `qb.play.max-questions-per-attempt`（缺省 100）：一次答题至多几题，题库更大时发布必须抽题。至多 200（`PlayLimits.MAX_PER_ATTEMPT_TECH`，答题记录的列宽按它）。在 F-S7 合入前，发布只按 200 检查（`QB_PUBLICATION_PICK_REQUIRED` / `QB_PUBLICATION_PICK_TOO_MANY`）。
  - `qb.content.import.batch-size`（缺省 200）：往已有的 Quiz 中导入时每批的题数（分批导入随 F-S6 的编辑器一起提供）。
  - `qb.content.import.batch-bytes`（缺省 3145728，即 3 MiB；F-F11a）：一次导入请求的正文字节数上限，页面除了按题数，也按它把大题库切成几批。至少 65536、至多 3500000（`ContentLimits.IMPORT_BATCH_BYTES_TECH`，必须小于 `application.yml` 的 `spring.http.codecs.max-in-memory-size`（4 MB）并留出信封与字段名：超过 4 MB 的请求在框架解码前就被拒绝（413），业务代码看不到；`QuizBankLimitsTest` 断言这一点，调高 `max-in-memory-size` 时才可同步调高这个上限）。最坏的一批（200 题 × 题干 1000 字 + 6 个选项各 300 字 × 三语，全是三字节字符）约 5 MB，所以不按字节切就会被拒；`LargeBankIT` 证实了这一点。包导入把开始时的值记在导入记录（`qb_package_import.batch_bytes`，V118），继续时沿用，参数此后被改也不影响；V118 之前开始的导入没有这个值，按只有题数的计划继续。
  - 部署后没有重跑 `QB_SETUP` 时，四个参数都按缺省值。
- **每日核对**：任务 `qb.content-check`，每天 19:13 UTC，模板 `qb.admin.content-health`。
  - `SNAPSHOT_NEAR_LIMIT`：版本的快照超过上限（6 MB）的 80 %。
  - 有问题即给持 `qb.admin.quiz.read` 的人一个待办，每天一个。
  - 处理：
    - 模板 `qb.admin.large-versions`（参数 `overBytes`，每日核对用的是 5033164，即 6 MB 的 80 %）列出是哪些 Quiz 的哪个版本、多大；
    - 请发起方把题库拆成两个 Quiz，或删去不用的题和翻译，之后才能保存新版本；
    - 已有的版本照常可用。
- **耗时**：千题、6 个选项、三语的题库实测见 `docs/quizbuks/perf/F-S6-large-bank.md`。

### 7.38 可支付平台费的账户（F-M1）

每个发起方有一个"可支付平台费的账户"（`docs/quizbuks/plans/impl/F-M.md` §M1）：**赠送额度**（平台费 Kudos，科目 2190，钱包种类 `FEE_CREDIT`，按笔 `qb_fee_credit_grant`，各有到期）与**现金**（2160，钱包种类 `CASH`，按进账一笔一行 `qb_cash_lot`，来源 `CARD` / `BANK` / `OPERATOR` / `OTHER`）。平台费一律经子流程 `QB_FEE_SETTLE` 支付：先用赠送额度（最早到期的先用，同时到期的先发放的），再按进账先后用现金（不超过未被争议冻结的部分）；账户有多少付多少，其余留在账单上（状态 `PARTIAL`，`paid_amount`）。每次付款一笔分录（借 2190 / 2160、贷 1130，来源为费用或账单），每用到一笔记一行 `qb_fee_payment_version`（只追加）；作废账单（`QB_FEE_REQUEST` 的作废）冲正这些分录，并以 `QB_FEE_REFUND` 把每一部分退回原来的那一笔（F-M1 之前已付的账单没有分摊，退回为一笔新的现金 `OTHER`）。学分钱包（2110）从不用来付平台费。

- **部署**：迁移（开 PR 时定号）建三张表、允许钱包种类 `FEE_CREDIT` 与账单状态 `PARTIAL`、给账单加 `paid_amount`（已付的账单记为全额），并把每个发起方**此刻的 2160 余额写成一笔** `OTHER`（`source_entity = 'MIGRATION'`，进账时刻 = 迁移时；它排在以后的进账之前，总控答复 c3）。之后：
  1. 运行一次 `QB_SETUP`：建科目 2190 与受控参数 `qb.journal.account.2190`（首个值为空，作为提案）。
  2. **另一位管理员发布** `qb.journal.account.2190` 的提案（受控变更，四眼）：值是会计系统中"平台费 Kudos（赠送额度）"的科目代码。没有发布之前分录导出会被拒（`JournalMappingCheck` 与导出的"所动科目未映射"），一旦 F-M2 开始赠送，2190 就会出现在分录里。
  3. 没有新的环境变量与任务；F-M1 本身不赠送（赠送是 F-M2），所以上线时所有发起方的赠送额度为 0，行为与之前相同，只是付款记分摊、账单可以部分付。
- **页面**：发起方页面的钱包页"平台费账户"一块（合计、赠送额度、现金；剩余的各笔按使用顺序与到期；每笔付款的分摊）；平台管理系统的发起方页（财务，`qb.admin.finance.read`）与运营商管理系统的发起方页（只限自己的发起方）只读同样内容；财务总览"平台费账户（按子账户）"给出全平台的余额、各笔剩余与本月付款。
- **每日核对**（`qb.reconcile`，模板 `qb.system.recon-fee-credit`）：`FEE_CREDIT`（某发起方的 2190 = 其 `FEE_CREDIT` 钱包 = 各笔赠送剩余之和）、`CASH_LOTS`（2160 = 各笔现金剩余之和）、`FEE_PAYMENTS`（费用与账单的付款分录从 2160 / 2190 取走的 = 分摊之和；F-M1 之前的付款没有分摊，不核）。差异照旧给 `qb.reconcile` 待办。常见原因：有人绕过流程直接改了表；一笔现金被取走时各笔加起来不够（买学分、扣回从不因此被拒，差异由 `CASH_LOTS` 报出）。
- **月报**（`qb.admin.monthly`）：付款仍是 `FEE_PAID`，新列 `feeCredit`（2190）与 `sponsorCash`（2160）分别是两种来源付的（借方为正）；作废的冲正在 `FEE_VOIDED`。余额表（`qb.admin.balances`）多 2190 一行，检查 `SPONSOR_WALLETS` 与 `NO_OVERDRAWN_WALLET` 含 2190。
- **"发起方说平台费付得不对"的排查**：
  1. 账户：`SELECT kind, balance, held FROM qb_wallet WHERE owner_id = '<发起方>' AND kind IN ('FEE_CREDIT', 'CASH')`；各笔：`SELECT grant_id, source, remaining, expires_at FROM qb_fee_credit_grant WHERE sponsor_id = '<发起方>' AND remaining > 0 ORDER BY expires_at, granted_at`，`SELECT lot_id, source, remaining, arrived_at FROM qb_cash_lot WHERE sponsor_id = '<发起方>' AND remaining > 0 ORDER BY arrived_at`。
  2. 一张账单的付款：`SELECT paid_at, sub_account, coalesce(grant_id, cash_lot_id) AS lot, amount, transaction_id FROM qb_fee_payment_version WHERE target_id IN ('<账单>', '<账单的 charge_id>') ORDER BY process_seq_id, row_id`。
  3. 部分付款的账单：`SELECT status, total, paid_amount, due_on FROM qb_fee_invoice WHERE invoice_id = '<账单>'`；剩余 = `total - paid_amount`，到期后照旧变为 `OVERDUE` 并提醒。

### 7.39 赠送平台费 Kudos：入驻、追加、到期作废与提醒（F-M2）

平台把**平台费 Kudos**（赠送额度，7.38 的 2190 / `FEE_CREDIT`）直接赠送给发起方，费用由平台作为**推广费**承担：科目 **5140 推广费（平台费 Kudos）**（费用），与学分的推广费 5120 分开。每笔赠送只经子流程 `QB_FEE_CREDIT_GRANT`（借 5140 / 贷 2190，维度 `party` = 发起方，来源为该笔 `QbFeeCreditGrant`）；同一发起方 + 来源键至多一笔（再调用一次只返回原来那笔），每笔记下**发放时**发起方所属的运营商（改派之后不变）。这一版的来源有两种：

- **入驻赠送**（`ONBOARDING`，来源键 `onboarding`）：发起方入驻通过之后，**所属运营商的负责人**在运营商管理系统的发起方页"平台费账户"一块点"确认资料完整并发放"（`QB_FEE_CREDIT_ONBOARDING`，权限 `qb.fee-credit.onboarding.confirm`，角色 `QB_OPERATOR` 持有，流程另查调用者是该运营商的负责人）。未认证发 `qb.fee-credit.grant.basic`（1,000），已认证发 `qb.fee-credit.grant.certified`（6,000，即认证后再送 5,000；企业认证 F-M3 之前所有发起方都按未认证，认证后的补差额随 F-M3）。拒绝（422）：开关 `qb.fee-credit.grant.enabled` 未开 `QB_FEE_CREDIT_OFF`、发起方未通过或已封禁 `QB_FEE_CREDIT_SPONSOR`、已领过 `QB_FEE_CREDIT_GIVEN`、不是负责人 `QB_FEE_CREDIT_LEAD`；别的运营商的发起方 404。
- **追加赠送**（`MANUAL`，来源键 `manual:<申请>`）：总部财务在平台管理系统"平台费"页点"追加赠送平台费 Kudos"（`QB_FEE_REQUEST`，种类 `CREDIT`：发起方、金额、理由，可另定有效天数 1–999），与手工记费一样由另一位管理员批准（审批对象 `qb.fee-request`，规则 `qb.fee-request.review`）。受控参数 `qb.fee-credit.manual.max` 是每笔上限：**`QB_SETUP` 不建它，不设即不限**；要设时以受控变更新建（`valueKind` 为 JPY 整数），由另一位管理员发布。超过上限在申请时即拒（`QB_FEE_CREDIT_MAX`）；批准时上限已调低的，申请被拒绝而不发放。

有效期：每笔自发放起 `qb.fee-credit.valid-days`（90）天（追加可另定）。

- **部署**：迁移 V106 给 `qb_fee_credit_grant` 加 `voided_amount`、`voided_at`、`reminded_at`，给 `qb_fee_request` 加种类 `CREDIT`、`valid_days`、`grant_id`。之后：
  1. 运行一次 `QB_SETUP`：建科目 5140、受控参数 `qb.journal.account.5140`（空值提案）与赠送的参数（受控的四个作为提案：`qb.fee-credit.grant.enabled` = false、`.grant.basic` = 1000、`.grant.certified` = 6000、`qb.fee-credit.valid-days` = 90；普通的 `qb.fee-credit.expiry-notice-days` = 14 直接建立），角色 `QB_OPERATOR` 得到 `qb.fee-credit.onboarding.confirm`。
  2. **另一位管理员发布**这些提案；`qb.journal.account.5140` 是会计系统中"推广费（平台费 Kudos）"的科目代码，未发布之前分录导出会被拒。
  3. 活动开始时，以受控变更把 `qb.fee-credit.grant.enabled` 改为 `true`（另一位管理员发布）；关掉即不再能确认入驻赠送（已发的照旧可用、照旧到期）。追加赠送不受这个开关影响。
- **到期作废**：任务 `qb.fee-credit-expire`（每天 02:47，`jabiz.fiscal-year-zone`），逐笔（`QB_FEE_CREDIT_EXPIRE`，`internal()`）在发起方钱包锁内重读，把**到期时剩余的部分**作废：借 2190 / 贷 5140，`remaining` 归零、记 `voided_amount` 与 `voided_at`，钱包 `FEE_CREDIT` 减少。已用掉的部分不受影响。错过的运行以 `JOB_RUN_REQUEST` 补跑（同一时刻幂等）。冻结在预付中的赠送部分随 M4。
- **到期前提醒**：任务 `qb.fee-credit-remind`（每天 10:13，同一时区）选出有一笔将在 `qb.fee-credit.expiry-notice-days` 天内到期、还有剩余、尚未提醒过的发起方（"剩余"含已转进 AI 额度、仍在额度中的部分，包括进行中的 AI 作业预留占着的：它在 AI 额度中同样到期作废，F-M9c；作废过的一笔不算。邮件写明其中多少在 AI 额度中并链接到 AI 额度页；金额是提醒时读到的值，之后的费用与请求还会用掉一部分）；逐个（`QB_FEE_CREDIT_REMIND`）在钱包锁内把这些笔记上 `reminded_at`（每笔只提醒一次），距上一封不足 24 小时的不发（下一天再发），发出事件 `qb.fee-credit.expiring`，由 `QB_MAIL_FEE_CREDIT` 寄邮件 `qb.fee-credit.expiring`（通知类，可退订，只在发起方入口的偏好中）。
- **页面**：发起方钱包页的"平台费账户"各笔显示来源、金额、已用、剩余与到期；运营商的发起方页显示入驻赠送是否已发与"确认"按钮（只有持权限者看得到，负责人之外的成员由服务器拒绝）；平台管理系统"平台费"页的"平台费 Kudos"标签（财务只读）按运营商（发放时）、发起方或来源汇总，并列出每一笔的赠送、已用、剩余与到期作废。
- **每日核对**（`qb.system.recon-fee-credit`）：新项 `FEE_CREDIT_PROMOTION`——按运营商（发放时记在笔上的；`-` 为无），以赠送为来源的分录在 5140 上的借减贷 = 各笔金额 − 到期作废之和（`sponsorId` 一列此处是运营商）。`FEE_CREDIT`（2190 = 钱包 = 各笔剩余）照旧覆盖赠送与作废。
- **赠送是折扣**（F-M16，需求方 2026-12-28，`plans/impl/F-M16-gift-discount.md`）：发放时在笔上记下由谁承担（`treatment`）：发起方属于平台自己的运营商（缺省运营商）的一律是平台，其他运营商的按来源的参数 `qb.operator.gift.treatment.<来源>`（没有值即平台）；运营商结算读笔上的这个值。平台承担的笔：发放 借 2195 / 贷 2190，到期与作废反向，都不进损益；它付费用时另过一笔 借 4125 + 2150 / 贷 2195，所以损益表上平台费收入看 4120 − 4125，应交消费税只含实收部分。运营商承担的与 V188 之前发放的笔照旧（5140）。核对 `FEE_CREDIT_ALLOWANCE` 报差异时：先看该发起方的赠送笔（`treatment` = `PLATFORM`）的 发放 − 作废，再看它付过的费用的分摊行（`gift_tax` 非空的）合计，与 2195 的借方余额比；对不上的那一笔过账报开发，不手工调账。月报的类 `FEE_GIFT_DEDUCTED` 即这些抵扣。
- **月报**（`qb.admin.monthly`）：两个新种类 `FEE_CREDIT_GRANTED`（借 5140 / 贷 2190）与 `FEE_CREDIT_VOIDED`（借 2190 / 贷 5140），新列 `feeCreditPromotion`（5140）；用赠送支付的平台费照旧在 `FEE_PAID` 的 `feeCredit` 一列。余额表多 5140 一行。
- **排查**：
  1. 某发起方的赠送：`SELECT grant_id, source, source_key, operator_id, amount, remaining, voided_amount, granted_at, expires_at, reminded_at FROM qb_fee_credit_grant WHERE sponsor_id = '<发起方>' ORDER BY granted_at`。
  2. 一笔的分录：`SELECT t.description, a.account_code, e.direction, e.amount FROM ledger_transaction_version t JOIN ledger_entry_version e USING (transaction_id) JOIN ledger_account_version a ON a.account_id = e.account_id WHERE t.source_entity = 'QbFeeCreditGrant' AND t.source_id = '<grant_id>'`。
  3. "说没收到提醒"：看 `reminded_at`（已提醒过的笔不再提醒）、该发起方最近一封 `qb.fee-credit.expiring`（`sys_mail_message`），以及其邮件偏好是否退订了这一类。

### 7.40 发起方页面的区域与旧地址（F-F3）

发起方页面的菜单是"首页 + 8 个区域"（`quizbuks-web/sponsor/src/shell/areas.ts`，计划 `plans/impl/F-F3.md`）。客服与运营描述位置时用下表（三语叫法见 `glossary.md`，帮助底稿 `help/sponsor-areas.md`）：

| 区域 | 地址（`/sponsor` 之后） | 标签 |
|---|---|---|
| 首页 | `/home` | 仪表盘（分析、屏蔽你的学者、AI 用量） |
| Quiz | `/quizzes` | 列表；编辑 `/quizzes/<id>` |
| 发布 | `/publications` | 全部发布 / 知识结构图 `/publications/map`；单个发布 `/publications/<id>` |
| 奖品与兑换 | `/prizes/redeem` | 到店兑换 / 现金奖励 `/prizes/cash` / 电子奖品 `/prizes/digital` |
| 客户与消息 | `/messages/conversations` | 对话 / 通知与公告 `/messages/notices` |
| 合作权益 | `/benefits` | 目录 / 我的权益 / 洽谈 / 采购单（菜单只对有权益角色的发起方显示；没有角色的从"发起方中心 → 概况"的"合作权益"卡片进入，看怎样开通） |
| 资金 | `/money/transactions` | 交易 / 学分钱包 `/money/wallet`（只在可付 Kudos 时）/ 平台费账户 `/money/account` / AI 额度 `/money/ai` / 账单 `/money/bills` |
| 资源库 | `/assets` | 全部 / 素材 / 文字 / 奖品 / 商品（`/assets/<标签>`） |
| 发起方中心 | `/profile` | 概况 / 基本信息 / 公开主页（含统计 `/profile/page/stats`）/ 店员 / 邮件服务器 |

账户与安全（`/account`）、外观、语言、帮助（`/help`）与退出在右上角的头像菜单中。

- **旧地址**：全部在 `shell/legacy-paths.json` 中转到新地址（书签、已发出的邮件、进行中的 Stripe Checkout 的返回地址 `/wallet/topups/<id>?checkout=…`，查询照带）。发起方说"旧链接打不开"时，先核对该地址是否在清单中；不在即缺一条，按 `backend/quizbuks/CLAUDE.md` 第 5 节加。
- **邮件中的链接**用新地址（充值与收据 → `money/wallet`，平台费账单 → `money/bills`）；在平台管理系统"邮件模版"中覆盖过这些邮件文字的（F-C8），旧链接靠转向照样能用，有空时按新的缺省改一次。
- **手机底部菜单**：普通参数 `qb.sponsor.bottom-bar`（`PARAM_SET`，不受控），缺省 `home,publications,prizes,messages`；值是区域键，以逗号分隔（home、quizzes、publications、prizes、messages、benefits、money、assets、hub），不认识的键与重复的被忽略，至多四个（后面是"更多"），空即缺省。**改了它要同时改帮助**（`help/sponsor-areas.md` 中"手机上"一句，请内容管理员照改 FAQ）。

### 7.41 点亮的好处：奖励方式与赠送平台费 Kudos（F-S4b）

> **Q125c 起整节停用**（需求方 2026-12-13）：发起方不再点亮节点，挑战、奖励方式的点亮门槛与点亮的赠送都已删去（`QB_TREE_LIT_GRANT`、`qb.tree-grant-retry`、`qb.admin.tree-grants-pending`、`QB_SPONSOR_ATTEMPT_*` 都不存在；核对 `LIGHT_GRANTS` / `LIGHT_VOIDS` 停用）。奖励方式与 AI 改由申请开通，见 §7.68。下面的内容只为读懂旧的记录：之前发出的来源 `LIGHT` 的赠送照常到期、作废与核对（`FEE_CREDIT` 等），下面的排查 SQL 照样可用。

发起方在运营商的副本上答挑战合格（点亮节点）得到两种好处（`docs/quizbuks/plans/impl/F-S4.md` §3）。

- **奖励方式按节点开通**：受控参数 `qb.tree.gate.digital-prize-node`（电子奖品）、`qb.tree.gate.offline-redeem-node`（到店领取的奖品），值是**发起方点亮的平台模板**的 `<图编号>/<节点编号>`（不是副本的）；`QB_SETUP` 不建立，没有即关闭。**两个都是可选的**（需求方 2026-12-13）：首次上线这两种已是缺省方式（`qb.reward.default-methods`），不设门槛也人人可用；设了只是在缺省之外多一条开通的路（缺省方式以后改窄时才有区别）。发起方在该模板或任一运营商的副本中点亮了同一节点、没有撤销即开通；撤销点亮即关闭。可用的奖励方式 = 缺省参数 `qb.reward.default-methods` ∪ 对单个发起方的设定（`QB_SPONSOR_REWARD_METHODS_SET`）∪ 已开通的（需求方 2026-11-10；以前单独设定取代缺省，现在是并集）。参数写错或节点失效即对所有人关闭、每日核对报 `GATE_INVALID`（同其他门槛参数，§7.27）。
- **节点的赠送**：平台模板（点亮者为发起方）的节点可设"点亮时赠送的平台费 Kudos"（节点定义 `grantAmount`），不超过受控参数 `qb.tree.grant.max-per-node`（`QB_SETUP` 不建立；没有即不能设，保存给出 `QB_TREE_GRANT_NOT_ALLOWED`）；随版本经已有的四眼审核（审批内容含它）。副本照抄模板的金额、不能改（`QB_TREE_GRANT_COPY`），采用模板的改动时一起更新；点亮时按**模板生效版本**的金额冻结在点亮记录上（`qb_tree_lit_version.grant_amount`，迁移 V110）。
- **一次终身**：每个发起方对平台模板的每个节点**终身只得一笔**（来源 `LIGHT`，来源键 `light:<模板>/<节点>`；需求方 2026-11-10）：撤销后再答合格、改派后在另一个运营商的副本中点亮同一节点都不再发。
- **结算**：`QB_TREE_LIT_GRANT`（`internal()`，发起方钱包锁内）按发起方两个方向结算：节点"仍被点亮"（有没有撤销、有金额的点亮记录）而没有赠送的，以子流程 `QB_FEE_CREDIT_GRANT` 按最早一条点亮冻结的金额发一笔（有效期、记账、到期与提醒同 §7.39；每次至多 `quizbuks.tree-grants.max-per-run` 笔，缺省 50，其余下次）；有赠送而节点不再被点亮、还有剩余的作废剩余（借 2190 / 贷 5140，`remaining` 归零、`voided_amount` 累加；已用掉的不追回，需求方 2026-11-10）。总开关 `qb.fee-credit.grant.enabled` 关闭时、发起方已封禁或入驻未通过时不发（作废照做）。由三处触发：点亮后的事件 `qb.tree.grant-due`、撤销点亮（§7.27 的四眼）之后的事件 `qb.tree.lit-revoked`、每日任务 `qb.tree-grant-retry`（每天 03:29，`jabiz.fiscal-year-zone`，模板 `qb.system.tree-grants-due` 列出有待发或有待作废的发起方，逐个结算）——事件消费失败、开关开启之前点亮的、账单作废退回到撤销而未作废的赠送，都由它补上。开启之前已经撤销的点亮不发。待发的赠送在平台管理系统的模板 `qb.admin.tree-grants-pending`（`qb.admin.finance.read`，每个发起方每个来源键一行）中可见。错过的运行以 `JOB_RUN_REQUEST`（`POST /api/jobs/qb.tree-grant-retry/runs`，`job.run`）补跑（同一来源键不会发第二笔）。
- **账单作废的退回**：作废账单时退回到**已作废**的赠送（到期作废或撤销作废）的部分当即再作废（`QB_FEE_REFUND` 过账借 2190 / 贷 5140，钱包不增加），不会让作废过的赠送重新可用。
- **每日核对**（`qb.system.recon-fee-credit`）：`LIGHT_GRANTS`——开关开着、节点仍被点亮而没有赠送（事件与补发都失败）；`LIGHT_VOIDS`——节点不再被点亮而赠送还有剩余（撤销的作废失败、或作废之后有退回而尚未补作废）。差异先看 `qb.admin.tree-grants-pending` 与任务 `qb.tree-grant-retry` 的最近一次运行；`LIGHT_VOIDS` 一般在次日的任务之后消失。月报沿用 `FEE_CREDIT_GRANTED` / `FEE_CREDIT_VOIDED`。
- **部署**：迁移 V110；之后需要时以受控变更设 `qb.tree.grant.max-per-node` 与两个门槛参数（另一位管理员发布），再在平台管理系统的模板编辑器（`/admin/qb/trees`，只对点亮者为发起方的平台模板给出"点亮时的赠送额度"，副本只读显示模板的金额）上设赠送金额并提交审核。
- **挑战（F-S4c）**：发起方在发起方中心的"挑战"标签（`/sponsor/profile/challenges`，模板 `qb.sponsor.challenges`，可开始与否同 `QB_SPONSOR_ATTEMPT_START`）看到所属运营商副本的节点、开放的功能与赠送额度，并以与学者相同的答题页（共用的 `qb/answer/`）作答；结果页说明点亮、开放的奖励方式与赠送额度，或等下一场。挑战不要求奖励方式（档位都是 0；缺省奖励方式为空的发起方照样能发布挑战）。发布向导绑定发起方点亮的节点时不给出奖励、预算、受众与共享视频等字段。审核页与运营商的副本页按节点显示"已点亮"人数（达到统计最低人数才显示）与"答过未点亮"人数（每日任务 `qb.tree-node-counts` 起也统计点亮者为发起方的图）。
- **排查（挑战）**：发起方说看不到挑战：确认其入驻已通过、其归属的运营商（`qb.sponsor.operator`）与挑战卡片的 `operatorId` 一致、卡片 `forSponsors` 且在期间内；答过的挑战只列在"答过的挑战"中。
- **排查**：某发起方点亮的赠送：`SELECT l.lit_id, l.tree_id, l.node_id, l.lit_at, l.grant_amount, g.amount, g.remaining, g.voided_amount FROM qb_tree_lit_version l JOIN qb_tree t ON t.tree_id = l.tree_id LEFT JOIN qb_fee_credit_grant g ON g.sponsor_id = l.subject_id AND g.source = 'LIGHT' AND g.source_key = 'light:' || coalesce(t.template_tree_id, t.tree_id) || '/' || l.node_id WHERE l.subject_kind = 'SPONSOR' AND l.subject_id = '<发起方>'`。

### 7.42 企业实名认证（F-M3）

发起方以公司自己的邮箱域名证明公司身份（`docs/quizbuks/plans/impl/F-M.md` §6）。

- **流程**：发起方在发起方中心的"企业认证"标签（`/sponsor/profile/verification`）提交公司的正式名称与域名（`QB_SPONSOR_VERIFICATION_SUBMIT`）。账户的已验证邮箱在该域名或其子域下的直接进入审核；否则发起方填该域名下的一个地址，平台向它发一次性确认链接（邮件 `qb.sponsor-verification.confirm`，有效期为普通参数 `qb.sponsor-verification.link-hours`，缺省 48 小时、至多 168）。发起方须在**登录本人账户**的状态下打开链接（`/sponsor/profile/verification/confirm?token=…`，`QB_SPONSOR_VERIFICATION_CONFIRM`）；只认最新的一封，重新发送后旧链接失效。之后进入所属运营商的审核（审批对象 `qb.sponsor-verification`，规则 `qb.sponsor-verification.review` 由 `QB_SETUP` 提出，审批人持 `qb.review.sponsor`，同一运营商的另一位成员；平台挡住本人审核自己的）。通过即"已认证"，公开主页显示"已实名认证 · 域名"；驳回附理由，发起方改正后重新提交。结果都以站内信告知发起方（`VERIFICATION_APPROVED` / `_REJECTED` / `_REVOKED`）。
- **不接受**：公共邮箱服务的域名及其子域（gmail.com、outlook.com、yahoo.co.jp、qq.com、163.com、docomo.ne.jp 等，清单在代码 `verification.VerificationRules.PUBLIC_MAIL_DOMAINS`，需要补充时改代码）；已为别的发起方认证的域名（提交时与批准时各查一次，部分唯一索引兜底，`QB_VERIFICATION_DOMAIN_TAKEN`，不说是谁）。
- **审核的判断方法**：打开该域名的官网，确认网站上的公司名称与申请的名称一致（含法人格的写法）、网站确实是这家公司的（备案、会社概要、联系方式）；确认方式是"链接"的，看收件地址是否是公司的通用地址或员工地址。不以 WHOIS 作为依据（多为代理登记）。拿不准就驳回并写明需要发起方补充什么。
- **变更与撤销**：发起方提交不同的名称或域名，原认证**当场结束**（`SUPERSEDED`，总控 2026-11-10），直到新的通过。总部内容管理员与运营商的任一成员可撤销（`QB_SPONSOR_VERIFICATION_REVOKE`，平台管理系统 `/admin/qb/sponsor-verifications`，总是二次验证、理由必填、发起方可见）；撤销**不收回**已发的赠送额度。删除账号时认证记录随之删除（确认地址在审计中遮蔽），域名可再被认证。
- **认证补发**：已领开户赠送（未认证金额 `qb.fee-credit.grant.basic`）的发起方通过认证时，补发到认证金额的差额（来源 `CERTIFIED_TOP_UP`，来源键 `certified`，终身一笔；`QB_FEE_CREDIT_CERTIFIED_TOP_UP` 在钱包锁内）。认证金额是**开户赠送发放时**的 `qb.fee-credit.grant.certified`（记在那一笔的 `certified_amount`），不超过现在的参数：**调高参数不对已发的开户赠送补差**，调低之后只补到调低后的金额；已按认证金额开户的永不补。补发在批准提交之后、自己的事务中进行（事件 `qb.sponsor-verification.decided` 的消费者 `qb.fee-credit-certified`），补发失败不影响认证。**要看赠送开关** `qb.fee-credit.grant.enabled`（总控 2026-11-10）：开关关闭或发起方封禁中时不补，每日任务 `qb.fee-credit-certified-due`（03:41，`jabiz.fiscal-year-zone`，模板 `qb.system.fee-credit-certified-due`）在开启、解封后补上；错过的运行以 `JOB_RUN_REQUEST` 补跑。先认证、后确认资料完整的，开户赠送直接按认证金额发。发起方的平台费账户页在可补发时提示"认证后补到"并链到企业认证。
- **部署**：迁移 V111；部署后执行一次 `QB_SETUP`（新的参数、审核规则与权限 `qb.sponsor.verification`、`qb.admin.verification.read`、`qb.sponsor-verification.revoke`），由另一位管理员发布审核规则的提案。邮件需 `jabiz.mail.enabled` 与 `jabiz.mail.base-url`（链接指向发起方页面）。
- **排查**：发起方说收不到链接：查 `sys_mail_message` 中模板 `qb.sponsor-verification.confirm` 给该地址的记录与发送状态，再请对方查垃圾邮件、公司邮件网关是否拦截外部邮件；链接用不了（`QB_VERIFICATION_LINK_INVALID`）：是否过期、是否已被后发的链接取代、是否用别的账户登录打开。某发起方的认证记录：`SELECT verification_id, company_name, domain, method, status, submitted_at, verified_at, ended_at, reject_reason, revoke_reason FROM qb_sponsor_verification WHERE sponsor_id = '<发起方>' ORDER BY submitted_at DESC`。补发：`SELECT * FROM qb_fee_credit_grant WHERE sponsor_id = '<发起方>' AND source_key IN ('onboarding', 'certified')`。
- **补发失败**（已认证、平台费账户页仍提示"认证后补到"、次日仍未补）：查任务 `qb.fee-credit-certified-due` 最近一次运行中该发起方一项的结果，与消费者 `qb.fee-credit-certified` 对该事件的尝试（`sys_outbox_attempt`）。常见原因：赠送开关关着（开启后次日补）、封禁中（解封后次日补）、赠送参数不合格（`qb.fee-credit.valid-days` 不在 1–999、`qb.fee-credit.grant.certified` 不是整数日元：以受控变更改正并发布）、过账失败（科目 5140 / 2190 未启用等，修好后）。改正后等次日的任务，或以 `JOB_RUN_REQUEST` 补跑 `qb.fee-credit-certified-due`（带原因）；不手工写赠送或分录。认证本身不受影响，不必重新审核。
- **每日核对 `CERTIFIED_GRANTS`**（`qb.system.recon-fee-credit`）：有补发而从未认证过（`expected` 0、`actual` 补发金额），或开户 + 补发超过补发时记下的认证金额（`expected` 记下的金额、`actual` 两笔之和）。都不应出现：出现即停开关（`qb.fee-credit.grant.enabled` 改为 false）、保留现场，报开发；多发的部分由财务以人工调整的流程处理，不改赠送表。

### 7.43 运营商转给直营发起方（F-M4）

运营商负责人可以把运营商账户的余额转进本运营商的直营发起方的平台费账户（`docs/quizbuks/plans/impl/F-M.md` §7）。

- **规则**：只经 `QB_OPERATOR_TRANSFER_TO_DIRECT`（运营商管理系统「账户」页的"转给直营发起方"，负责人、每次二次验证；每次提交带页面生成的请求键 `requestKey`（必填，缺少即 400），同时作为该请求的 `Idempotency-Key`：重发同一次提交得到第一次的回答，同一运营商的同一请求键不会转第二次（`QB_OPERATOR_TRANSFER_REPEATED`））。金额为不超过余额的整数（余额 = 结算记入 − 未驳回未取消的提现 − 已转出，模板 `qb.system.operator-balance`，提现与转入共用）；直营发起方取自运营商行，不能转给别的发起方；直营发起方入驻未通过或被封禁即拒绝（`QB_OPERATOR_TRANSFER_NO_DIRECT` / `_DIRECT_BANNED`，什么也不写）。不设四眼（钱给本运营商自己的发起方、不出平台），转出后**不能撤回**。
- **账务**：每笔转入只记一次（`qb_operator_transfer_version`，保留 10 年）；过账借 2140 / 贷 2160（维度：直营发起方），同一事务中直营发起方的现金账户与现金笔（来源 `OPERATOR`）随之增加。这笔钱照 F-M1 的顺序付平台费（赠送额度先用，再按进账先后），**不能换学分**（`QB_KUDOS_BUY` 的可用额不含 `OPERATOR` 笔，页面显示"运营商转入（只用于支付平台费）"），发起方没有现金提现。
- **充值被退款或争议扣回**：扣回的顺序是该充值自己的那一笔 → 发起方自己的其他现金笔（按进账先后）→ 最后才是 `OPERATOR` 笔。只有不得不取 `OPERATOR` 笔时（发起方自己的现金已不够），才取它，并给总部财务（`qb.reconcile`）一个待办"运营商转入的钱随充值的退款回到了卡上"（`task.qb.refund-check.OPERATOR_CASH`，来源 `stripe-operator-cash:<事件>`，一个事件一个）。处理：确认金额（待办中的金额）与该运营商、发起方；这笔钱已经离开平台，不冲正、不手工补；与运营商联系说明情况（它的平台费账户少了这笔），需要追偿时按合同处理。
- **核对与月报**：每日核对 `OPERATOR_ACCOUNT`（`qb.system.recon-operator-account`，`sponsorId` 一列此处是运营商）比较 2140（经来源单据：结算、提现、转入）与"各结算的应付 − 单独付清的结算 − 已付的提现 − 转入"；`CASH_LOTS` 照旧比较 2160 与各笔。月报新类 `OPERATOR_TRANSFER_TO_DIRECT`。
- **差异的处理**：`OPERATOR_ACCOUNT` 出现差异时，先查 `SELECT * FROM qb_operator_transfer_version WHERE operator_id = '<运营商>'` 与来源为 `QbOperatorTransfer` 的分录是否一一对应（每笔转入恰有一笔借 2140 / 贷 2160），再查该运营商的结算与提现。不手工写分录或改表；报开发。
- **常见询问**：负责人说按钮不出现——运营商没有直营发起方（每日核对 `qb.admin.operator-health`），或登录的不是负责人；发起方说现金不能换学分——见页面的"运营商转入"一行。

### 7.44 统一信纸：所有邮件共用的页眉与页脚（F-C9）

所有邮件（含验证邮箱、找回密码、待办通知与单据邮件）都套同一张信纸：页眉是显示名（可加标志），页脚是一段 Markdown。每种语言各一份（平台决策 D72 第 6 条，`docs/quizbuks/plans/impl/F-C9.md`）。邮件文字本身的定制见紧随其后的一节（F-C8）。

- **缺省信纸**来自品牌档案：打包时把品牌在各语言的名字、客服邮箱与官网写进 `application.yml` 的 `jabiz.mail.layout.<语言>.*`（页眉是品牌名，页脚是"品牌名 · 客服邮箱 · 官网"）。首次上线没有标志（`logo-url` 为空：多数邮件客户端不显示 SVG），也不写住所。品牌档案没有官网或客服邮箱时，页脚不放那一条链接。
- **谁能改**：平台管理系统「邮件信纸」页（`/admin/mail/layout`）。内容管理员**提出**（受控变更 `mail-layout`），**财务管理员发布**（另一位；本人不能发布自己提出的）。两者都须持有 `mail.text.write`、邮箱已验证；超级管理员不持有。提出之后再改须重新提出（审批绑定内容）。恢复默认（`MAIL_LAYOUT_RESET`）由内容管理员即时生效，不需要审批。
- **`mail.text.write` 由职责分离规则保护**（账号按职责分开时由首发发布，2026-12-24；两账号的做法下这条规则保持待发布、受保护的文字与信纸首发不改，`two-account-setup.md` 末节）：职责分离规则 `qb.sod.mail-texts`（`QB_SETUP` 提出、另一位管理员发布，和 `qb.sod.control-changes` 等同一做法）规定，管理角色与角色分配的人（`security.role.write`、`security.user-role.write`，即超级管理员）不能同时持有 `mail.text.write`，所以他们没法给自己加。持有 `mail.text.write` 的只有内容管理员与财务管理员。**规则发布之前**（`QB_SETUP` 刚运行、提案还没发布时）这一条只能靠季度访问审查（`ACCESS_REVIEW_SIGN_OFF`）。规则发布之后访问审查**仍然**要查 `mail.text.write` 的持有人，不只是发布之前：超级管理员仍可把只含这个权限的角色分配给别的账号（规则只拦同一个人同时持有），审查时发现不是内容管理员或财务管理员的持有人即须撤销。
- **`control.propose` 的副作用**：内容管理员为了提出信纸与邮件文字的修改，持有通用的受控变更提出权限 `control.propose`，因此也能提出别的受控变更（业务参数、审批规则等）。提出不生效，仍须财务管理员发布（四眼不变），但待发布的列表里会出现内容管理员提出的这类变更，发布前要看清是什么。
- **规则**：标志只能是本站（`{baseUrl}/…`）的图片；页脚不能含令牌、登录链接与退订链接（退订行由平台自动加），不许原始 HTML 与图片；链接只许 `http`、`https`、`mailto`。页脚里的外部链接只许本站和 `jabiz.mail.texts.allowed-link-hosts` 中的主机。
- **官网主机**：`JABIZ_MAIL_BASE_URL` 按部署而定（staging 是 `staging.quizbuks.com`），与官网主机不同；打包时把品牌档案 `siteUrl` 的主机写进 `allowed-link-hosts`，所以缺省页脚的官网链接在任何部署上都合格。**换品牌或改 `siteUrl` 必须重新打包**；在部署的环境变量里覆盖 `JABIZ_MAIL_TEXTS_ALLOWED_LINK_HOSTS` 时，要把官网主机保留在内，否则启动失败。
- **出了问题**：缺省信纸不合格（启动检查 `MAIL`）即启动失败，信息指出是哪种语言、哪条规则。已存的信纸后来不合格（例如缩小了允许的主机）时，邮件改用缺省信纸发出，日志告警并计入观测 `jabiz.mail.layout.fallback`；管理员在「邮件信纸」页看到"已失效"，改正后重新提出，或恢复默认。
- **看寄出的是哪一版**：投递记录写明所用的信纸版本（`sys_mail_attempt.layout_version_no`，空 = 缺省）。
- **试发**：「邮件信纸」页的预览用一封示例邮件，"发一封测试信给我"只发给自己已验证的邮箱，标题带 `[TEST]`。
- **页脚不写公司住所**（需求方 2026-11-11 确认）。以后若要加，由管理员按上面的方式在线提出，不必改程序。

### 7.45 邮件文字的定制（F-C8）

系统发出的所有邮件（模版邮件、待办通知、单据邮件）的标题与正文，按（模版，语言）由总部在平台管理系统「邮件模版」页修改，不必改程序、不必重新部署（平台决策 D72，`docs/quizbuks/plans/impl/F-C8.md`）。所有邮件共用的页眉页脚见前一节（统一信纸）。

- **谁能改**：内容管理员保存与提出，财务管理员发布；两者都须持有 `mail.text.write`、邮箱已验证。超级管理员不持有。
  - **普通通知**（发布与入驻结果、充值到账、获客等）：内容管理员保存即生效。
  - **须另一位管理员发布的**：带令牌或登录链接的邮件（验证邮箱、找回密码、邀请、企业实名认证的确认链接……，自动判定），加上声明了 `protectedText()` 的：`qb.bank-account.changed`（提现银行账户已变更）、`qb.payout.action-needed`（收款账户受限）、`qb.transfer.sent` / `qb.transfer.failed`（转账完成、失败）、`qb.fee.invoice-issued` / `qb.fee.invoice-overdue`（平台费账单与催缴）、`qb.topup.paid-cash`（现金充值到账，写到用现金账户付账单）、`qb.publication.funds-short`（预算不足，要充值）。**判定原则：凡是让收件人付款、转账，或讲到收款账户、付款方式的邮件，一律受保护**，文字被改坏就可能诱导用户付款、转账或改账户；新增的邮件模版照此原则判断。内容管理员在页面点「提出修改」，财务管理员在受控变更的待办里发布；本人不能发布自己提出的，提出之后再改须重新提出，发布时再校验一次。不涉及付款方式的确认类（`qb.topup.paid`、`qb.topup.granted`、`qb.fee-credit.expiring`）、发布结果与入驻结果仍是普通通知。
- **规则**（保存、提出、发布时一次报全部问题）：只能用模版声明的占位符，声明的参数与令牌都要用到，通知要保留退订链接；令牌、登录链接、退订链接只能放在以 `{entryUrl…}` 或 `{baseUrl}` 开头的链接目标中，标题和正文文字里不行；链接只许 `http`、`https`、`mailto`，网页链接只许本站和 `jabiz.mail.texts.allowed-link-hosts` 的主机；正文不能有图片（防追踪像素）与原始 HTML；标题一行，长度不超过 `jabiz.mail.texts.max-subject-length`（缺省 300），正文不超过 `max-body-length`（缺省 20000）。
- **遇到 409**：别人刚改过。重新读取页面再改，或"以此版为草稿"。
- **缺省文字与已改的文字**：程序里的文字永远是缺省，改动只是覆盖。程序升级改了缺省文字时，列表标「缺省已更新」，管理员对照后决定是否跟进。已改的文字后来不合格（参数被删、令牌改名、允许的主机缩小）时，邮件改用缺省文字发出，日志告警并计入观测 `jabiz.mail.text.fallback`，启动检查 `MAIL` 告警，列表标「已失效，正在使用缺省」；改正后重新保存（或提出），或恢复默认。
- **出了误导内容的邮件怎么办**：在「邮件模版」页点「恢复默认」。**恢复默认两类都即时生效**（缺省文字随程序评审过，不需要第二个人），之后寄出的邮件就是缺省文字。已寄出的邮件收不回；需要时由客服另行通知用户。
- **试发**：「邮件模版」页的预览用模版的示例值，令牌换成不能用的示例；"发一封测试信给我"只发给自己已验证的邮箱，标题带 `[TEST]`，不生成令牌，每人每小时有次数限制（`jabiz.process.rate-limits`，缺省 10 次）。
- **看寄出的是哪一版**：投递记录写明所用的文字版本（`sys_mail_attempt`、`sys_notification`、`sys_document_delivery` 的 `text_version_no`，空 = 缺省）。
- **新增模版的开发规则**：每个模版必须有三语的 `mail.<名>.name` 与每个参数的 `.sample(…)`（`MailTemplatesCoverageTest`）；让收件人付款、转账或讲到收款账户、付款方式的、又没有令牌的通知，一律加 `protectedText()`（见上面的判定原则）。

### 7.46 从官网生成资料与“认识我们”的 Quiz（F-C7）

> **关闭、不提供**（2026-12-13 定）：从官网生成是线下服务，系统中不提供，也不在页面、帮助、手册与 FAQ 中出现。`qb.ai.site-profile.enabled` 保持关（首发配置提出 `false`），不要发布 `true`；后端作业与流程 `QB_SITE_PROFILE_REQUEST` 留着、没有页面调用；AI 收费（`qb.ai.fee.enabled`）不以它为前提。帮助底稿 `help/site-profile.md` 已删去（三语 FAQ 若曾发布，由内容管理员撤下）。下文只记后端的现状。

发起方给自己官网的地址，AI 读该网站，起草资料包与一份“认识我们”的 Quiz（`docs/quizbuks/plans/impl/F-C7.md`）。作业类型 `qb.ai.site-profile`（外部作业，平台 D38），请求流程 `QB_SITE_PROFILE_REQUEST`，Quiz 由 `QB_SITE_PROFILE_QUIZ` 建立。它只起草：结果存在作业里（`READY`），发起方在确认页确认后才经现有的 `QB_PROFILE_IMPORT` 写入；题目只经 `QB_AI_ACCEPT` 逐题由人确认入库。

- **开关与参数**：`qb.ai.site-profile.enabled`（受控参数，**缺省关**，四眼：一人提出、另一人发布）与 `qb.ai.enabled` 都开才可用；`qb.ai.site-profile.monthly`（每月次数，受控，缺省 10）；普通参数 `.daily`（每天次数 3）、`.max-pages`（最多读几页 10）、`.questions`（题数 5）、`.options`（选项数 4）、`.materials-max`（文章数 5）、`.handle-alternatives`（链接名被占用时给几个备选 3）。失败的也计入每日与每月次数。发起方页面没有入口（2026-12-13 起页面也不再读 `siteProfileEnabled`，模板 `qb.sponsor.ai-usage` 的这一列留着）。
- **若以后要重新提供**（须需求方另定，现在不做）：开关保持关闭，直到（1）在 staging 用一个真实网站测一次耗时。平台对一次外部调用封顶 2 分钟、没有流式，读多页再写三语资料包可能超过；若超过，需要平台支持流式（须总控决定）或降低页数、输出上限；配置 `quizbuks.ai.site-profile.request-timeout`（缺省用 `quizbuks.ai.request-timeout`，至多 PT2M）。（2）核对输入 token 是否按轮累计：服务端工具多轮读取时每轮的输入可能累计，预留（页数 × 每页上限 + 固定部分，`SiteProfileJob.reservedInput`）是否够，不够就提高预留。结果记在 `plans/impl/F-C7.md`「待核实」。F-M9（预付 AI 额度）做好之前费用由平台承担，用量照 `QbAiUsage` 计入并受 AI 额度限制。
- **只读该网站**：请求带 `allowed_domains`（主机与其 `www.` 的另一种写法）、不用网页搜索；地址须是 `https://` 的公网主机，不收账号、端口、IP、内网名，也不收**公共后缀**本身（`co.jp`、`github.io` 等）；写了路径就从那个路径读，查询与片段丢掉；Unicode 域名转 punycode。**补公共后缀**：在资源文件 `backend/quizbuks/src/main/resources/quizbuks/ai/public-suffixes.txt` 加一行（小写、punycode，一行一个）并发版，没有别处读它；清单是下限，不是公共后缀表的全部。社交服务的主机清单在同目录的 `social-hosts.txt`，补法相同。
- **个人信息**：联系人姓名不取；电话、邮箱、社交账号在 `PersonalDetails` 中去掉（NFKC 归一后匹配，没有可去掉的文字原样保留），被改动的字段列在草稿的 `dropped` 里，确认页逐项给发起方看。已知限制（也写在帮助里）：不以 0 或 + 开头的境外号码、“LINE ID xxx”这类写法不去掉；订单号、品番等长数字可能被误去掉；站外店铺链接会被去掉。
- **图片**：处理器不下载图片，只给链接，确认页导入时才按 D75 逐张下载。
- **超时不重试**：一次调用超时，作业直接失败（`QB_AI_SITE_TIMEOUT`），只计一次尝试的预留用量，免得损失翻倍。
- **费用事故**：同 §7.8（先撤提供方的密钥，再把 `qb.ai.enabled` 关闭）；只停这一项就把 `qb.ai.site-profile.enabled` 关闭（四眼），已请求的作业照常结束并计费，新请求被拒。取消作业只经 `QB_AI_CANCEL`。
- **待办**：草稿就绪时给发起方一条待办（`task.qb.ai.site-profile`，来源键 `site-profile:<作业号>`），丢弃或过期时经子流程 `QB_SITE_PROFILE_REVIEW_CLOSE` 关闭。
- **出了问题**：发起方说读不了：看作业的 `failure_code`（`QB_AI_SITE_UNREACHABLE` 打不开、`QB_AI_SITE_ROBOTS` robots.txt 不允许、`QB_AI_SITE_NO_TEXT` 几乎没有文字、`QB_AI_SITE_TIMEOUT` 用时过长、`QB_AI_NO_CANDIDATES` 没有可用的内容）；这几种都请发起方改用“给 AI 工具的提示词”或手填。作业输入里的官网地址在操作记录中被遮蔽（`siteAddress` 标 `@Sensitive`），要查就看作业本身的 `params`。
- **部署**：迁移 V114；部署后执行一次 `QB_SETUP`（新的参数与审核规则），再由另一位管理员发布。

### 7.47 提交时的资金检查与预付款（F-M5）

发布提交时一次算清它要预留的费用，按整个平台费账户检查，并冻结为预付款（`docs/quizbuks/plans/impl/F-M.md` §8）。现在预留的只有受众规则费（F-M7 的提交部分）；配送费（F-M6）、曝光费（F-M8）随各自的项加入同一检查。

- **规则**：提交（`QB_PUBLICATION_SUBMIT`）在申请审核之后、发起方的钱包锁内检查一次：预付的发起方可用额（未到期的赠送额度 + 现金）≥ 合计；后付的发起方未付（1130，含未开账单的费用）+ 其他已提交发布占用的额度 + 本次 ≤ 信用额。不足即 422 `QB_PUBLICATION_FUNDS`（各项金额、合计、可用额、差额），整个提交什么也不写。通过时冻结（`QB_PREPAYMENT_FREEZE`）：按平台费账户的顺序取（赠送先、现金后），借 2190 / 2160、贷 2180（维度：发起方、发布、用途）；后付的只占信用额、不过账。同时在发布上冻结费用的归属运营商（F-M11，`billingOperatorId`）。
- **记费**：发布**开始时**（进入 `LIVE`，不是审核通过时；开始前暂停、开始后恢复的，恢复时记）从预付款记受众规则费（`QB_PREPAYMENT_CHARGE` → `QB_FEE_CHARGE` 种类 `AUDIENCE`，归属冻结的运营商；借 2180、贷 1130）。批准后、开始前就结束的发布不记费，预付款由每日任务全额退回。怎样付按**预付款冻结时的方式**，不看发起方此刻的计费方式：预付的冻结了钱，开出即付的账单（不进入后付的月账单）；后付的只占过信用额，费用记为应收、进入当月的后付账单。审核期间税率变了、预付款不够时，余额按平台费账户的顺序（赠送先、现金后）从账户扣，同一张账单；仍不够即 `PARTIAL` / `OPEN`。
- **从实际上线算起**（需求方 2026-12-28）：提交时照旧按计划的开始到结束冻结全期（审核可能当天就过）。审核在计划的开始时间**之后**才通过的，发布当即上线，受众规则费只记**从批准那一刻到结束**的天数（天数照旧：整天向上取整、至少一天；日价与最低使用费是冻结的那份报价），审核占去的天数不收；为这些天冻结的金额留在预付款里，发布结束后由每日任务按原分摊退回（赠送回原笔，作为折扣入账的赠送连同折扣一起冲回，现金回现金）。批准早于计划开始的照旧在开始时记全期；审核到计划的结束时间还没过的照旧退回草稿（`REVIEW_EXPIRED`）、全额退回、不收费。暂停不改变天数：暂停的日子照旧算已用。提前结束时已用天数也从实际上线算起（§7.50）。发起方页面"预付款"一行的已付、仍冻结、已退回就是这些数。视频发布自 Q127 起就是这样（§7.72）。
- **退回**：撤回、驳回、审核过期时全额退回（`QB_PREPAYMENT_RELEASE`）：按原分摊退回各笔，赠送退回原笔；原笔已到期或已作废的，当即连同其剩余一起作废（2190 / 5140）。发布结束后由每日任务 `qb.prepayment-release` 退回剩余，即"结束后一天内退回"；时刻与每次的上限是部署设置 `QB_PREPAYMENT_RELEASE_CRON`（缺省 `0 23 3 * * *`，`jabiz.fiscal-year-zone` 的时间）与 `QB_PREPAYMENT_RELEASE_MAX_ITEMS`（缺省 10000，余下的下次运行）。
- **记费失败时发布上不了架**：记费与"进入 `LIVE`"在同一个事务里。记费失败（如 `qb.fee.tax-rate` 缺失或不可用、发起方已不是审核通过的状态）时，整个上架回滚，发布停在 `SCHEDULED`（或 `PAUSED`）。每分钟的 `QB_PUBLICATION_ADVANCE` 都会再试，再失败。
  - **怎样发现**：现有告警已经覆盖：
    - "Job items failing"（`jabiz-job-item-failed`）：任务 `qb.publication-tick` 每次运行都有失败的项，规则拒绝（422）与意外错误都算；
    - 意外错误（参数不可用等）同时触发 "Process errors"（`jabiz-process-errors`，流程 `QB_PUBLICATION_ADVANCE`）。

    失败的项记在平台的任务项失败记录中（任务页可查）。

    另外有两处可以看到：日志中该流程的错误带违规码（如 `QB_FEE_PARAMS`、`QB_FEE_SPONSOR`）；平台管理系统的发布列表里，开始时间已过仍是"已排期"的发布。不另加告警。
  - **怎样处理**：
    - 参数问题：以受控变更补上参数（另一位管理员发布），下一分钟自动上架，记费一次。
    - 发起方状态问题：先由总部暂停该发布（`QB_PUBLICATION_ADMIN_PAUSE`，停止重试），处理发起方后再恢复（恢复时记费）。
    - 不要改表、不要绕过记费。
- **作废从预付款付的账单**：作废（`FeeRequests` 的 `VOID`，四眼）冲正付款分录后，把从预付款付的部分退回账户（不退回预付款）：另过一笔借 2180、贷 2190 / 2160（来源为该预付款，月报 `PREPAYMENT_RELEASED`），赠送退回原笔、原笔已作废即再作废；冲正本身在月报 `FEE_VOIDED`。
- **核对与月报**：每日核对 `PREPAYMENTS`（2180 按发起方 = 未关闭预付款的剩余）、`PREPAYMENT_STALE`（按发起方：已回到草稿、结束超过 `qb.prepayment.release.overdue-days`（受控，缺省 2 天，§7.52）或发布不存在，仍有未关闭的预付款）、`PREPAYMENT_PARTS`（预付的预付款的分摊——冻结、退回，减去费用取走的——与其剩余不符）与 `PREPAYMENT_UNCHARGED`（发布已开始——LIVE、`FUNDS_SHORT` 或已有学者开始——而受众规则费还没有记，多半是某条进入 LIVE 的路径漏了记费，报开发）；月报新类 `PREPAYMENT_FROZEN`、`PREPAYMENT_USED`、`PREPAYMENT_RELEASED`，新列 `feePrepayments`（2180）。分录导出需要映射 `qb.journal.account.2180`（受控，`QB_SETUP` 提出，另一位管理员发布）。
- **差异的处理**：`PREPAYMENTS` 有差异时，先查 `SELECT * FROM qb_prepayment WHERE sponsor_id = '<发起方>'` 与来源为 `QbPrepayment` 的分录、`qb_fee_payment_version` 中 `target_id` 或 `prepayment_id` 为该预付款的分摊是否对应；`PREPAYMENT_STALE` 多半是退回失败或每日任务没有运行，查该发布的操作记录与任务的运行；`PREPAYMENT_PARTS` 是缺陷（分摊与剩余不一致时付款与退回都会拒绝而不是少付），报开发。`ENDED` 的发布仍有预付款而任务已跑过：手工运行任务的补跑（`JOB_RUN_REQUEST` `qb.prepayment-release`，带原因）。不手工写分录或改表；报开发。
- **常见询问**：发起方说提交被拒——向导最后一步的"资金"一栏写明各项与差额，充值或等赠送到账后再提交；发起方问钱去了哪里——发布页的"预付款"与平台费账户的"冻结在预付款中"一行；预付款不是费用，回到草稿时全额退回、结束后一天内退回剩余。
- **受众规则价目**：需求方 2026-11-09 确认删除总部自己的 `direct` 价目表与参数 `qb.audience.price.fallback`：只有运营商的价目表（负责人或总部为它设置），运营商没有价目表即不收。已有安装中 `direct` 的价目行与该参数保留不读，下次清理时删除。
### 7.48 配送费（F-M6）

发起方按开始答题的人数向平台付配送费，由运营商定价、每月结算（`docs/quizbuks/plans/impl/F-M.md` §9）。学者读到的内容不变。

- **价目与范围**：每个运营商一行价目（`QbDistributionPrice`）：比例（**日元 / Kudos**：发布最高档位每 1 Kudos、每人收多少日元，不是百分比）、单价下限、单价上限、最低预付（没有中奖名额上限的发布冻结它）。由运营商负责人在运营商管理系统的"配送费价目"页（`QB_OPERATOR_DISTRIBUTION_PRICE_SET`）或总部在平台管理系统的"配送费价目"页（`QB_DISTRIBUTION_PRICE_SET`，`qb.fee.manage`：只有总部的财务管理员，运营商没有）保存，理由必填；没有价目的运营商不收配送费。总部的范围是受控参数 `qb.distribution.rate.min|max`、`unit-floor.min|max`、`unit-ceiling.max`、`minimum-deposit.max`（一位管理员提出、另一位发布）；保存价目时按当时的范围检查，范围改窄后已有的价目不变，每日核对报 `DISTRIBUTION_PRICE_RANGE`（`sponsorId` 一列是运营商），请运营商或总部改价。`qb.distribution.unit-floor.min` 的缺省值 1 日元是上线值（2026-12-13 定），以后照常经受控变更修改。**上线价目**（2026-12-23 定）：总部运营商（默认运营商）比例 0.05 円 / Kudos、单价下限 5 円、上限 50 円、最低预付 3,000 円，由首发配置的 `prices.distribution` 写入（首发以 `QB_DISTRIBUTION_PRICE_SET` 代行，理由"首发：上线价目"，`first-launch-guide.md`）；不用首发配置时由财务照此在价目页保存。
- **开关**：`qb.distribution.billing.enabled`（受控，声明的缺省关；首次上线的值为开，自首发起即收，2026-12-13 定）只在提交时读。打开后提交的发布冻结单价（clamp（比例 × 最高档位，下限，上限），四位小数）与预付（`⌈名额 × 单价⌉ + 税`，或最低预付），预付是 F-M5 的预付款，用途 `DISTRIBUTION`。**关掉不追溯**：已冻结单价的发布照常结算到结束。挑战与店面的发布不收；直营发起方照付。名额乘单价超过一笔费用的上限即 422 `QB_DISTRIBUTION_DEPOSIT_RANGE`。
- **结算**（`QB_DISTRIBUTION_SETTLE`，逐项任务，每项一个事务，只取发起方的钱包锁）：
  - 月度 `qb.distribution-fee`：每月 2 日 00:37（`jabiz.fiscal-year-zone`，部署设置 `QB_DISTRIBUTION_MONTHLY_CRON`），结算上个月该结算的发布（上架时间早于月末、月初之前没有结束、还没有 `final` 行）；已结束超过宽限的直接写成 `final` 并退回剩余。
  - 结束 `qb.distribution-final`：每天 03:07（`QB_DISTRIBUTION_FINAL_CRON`），在 03:23 的预付款退回之前；结束超过宽限 `qb.distribution.final.end-grace-sec`（受控，缺省 3600 秒）而没有 `final` 行的发布写 `final`，期间是结束所在的月（该月已有行即其后第一个没有行的月），并退回剩余（按用途，`DISTRIBUTION` 只在有 `final` 行之后退回）。
  - **月份的边界**：月度结算记的是运行那一刻的计数器，所以 M 月的行包含次月 1 日 0 时到 2 日 00:37 之间开始的人（约一天，不按开始时间数：答题表上不加索引；总控 2026-11-12 接受）。发起方或运营商问"10 月的人数为什么多于 10 月 31 日之前开始的人数"即此；运营商的分成（F-M12）按费用的月份，月界后约一天的人数在上一个月。月度补跑得晚，这一段就更长（补跑时刻的计数器）。
  - 每行记累计的开始人数与金额，本次 = ⌈累计人数 × 单价⌉ − 此前已收，另加税（向下取整）；为 0 不记费。记费是 `QB_FEE_CHARGE` 种类 `DISTRIBUTION`，归属提交时冻结的运营商：预付的先从该发布的预付款扣（赠送先、现金后），不够从平台费账户扣，再不够成未付；后付的记应收，预付款按本次金额减少。
  - 一次运行至多 10000 项；余下的由每日核对报出，用平台的补跑（`JOB_RUN_REQUEST`，带原因）再运行该时刻。
- **账单的先后**：后付的月账单任务 `qb.fee-invoice` 改为每天 01:17（每月 1 日不运行），一个发起方某月的账单要等该月应结算的发布都有该月或 `final` 的结算行才开；结算晚了，补上后的下一次运行即开出。那个月的账单开出之后才记的费用（补跑的结算）进入记费当月的账单；`final` 行可能把结束所在月最后一段的人数晚一个月收（运营商结算按费用的月份分成，这部分在下一个月）。对账时区分结算行的 `period`（人数的月份）与费用的 `period`（账单的月份）。
- **核对**（每日对账）：`DISTRIBUTION_DEPOSITS`（2180 用途 `DISTRIBUTION` 按发起方 = 未关闭的配送费预付款）；`DISTRIBUTION_UNSETTLED`（按（发起方，月份）列出：本月之前的每个月，月末之后过了 `qb.distribution.unsettled-after-hours` 小时（受控，缺省 30，即 2 日 06:00）仍没有该月或 `final` 结算行的发布个数，参照列是月份 `YYYY-MM`；包含后付发起方的账单在等的月份（`qb.system.fee-invoices-due` 的应开减已可开），也包含预付发起方的）；`DISTRIBUTION_FINAL_MISSING`（结束超过 `qb.distribution.final-missing-after-hours` 小时（受控，缺省 48）仍没有 `final` 行）；`DISTRIBUTION_PRICE_RANGE`（按运营商：价目超出总部现在的范围。原名 `DISTRIBUTION_PRICE_OUT_OF_RANGE` 有 31 个字符，超过核对项的列宽 30，被截短后不被认出，所以 2026-11-13 之前从未报过；早先运行的汇总里仍是旧名，值都是 0，字典中保留为停用的项，核对页照常读。现在模板给出不认识的码时整次核对失败（§7.2），核对码一律不超过 30 个字符，`ReconChecksTest` 检查。部署前先查价目，见 §4 检查清单）；`DISTRIBUTION_AT_FLOOR` 只提示（不算差异）：按下限计费的进行中的发布，非平台付奖的档位金额是发起方自报的，过低即落到下限，供运营商与总部查看。月报新类 `DISTRIBUTION_CHARGED`、`DISTRIBUTION_DEPOSIT`、`DISTRIBUTION_RELEASED`；全部结算在平台管理系统的"配送费结算"页（`qb.admin.distribution-settlements`，可按月份与"只看按下限"筛选，以平台的导出导出）。
- **差异的处理**：`DISTRIBUTION_UNSETTLED` / `DISTRIBUTION_FINAL_MISSING` 多半是任务没有运行或该项失败：看任务的运行与失败的项，修好原因后补跑该时刻。补跑哪一个时刻：`DISTRIBUTION_UNSETTLED` 的月份 M 补跑 `qb.distribution-fee` 在 M 的次月 2 日 00:37 的计划时刻（`POST /api/jobs/qb.distribution-fee/runs`，带该时刻与原因；同一时刻幂等，已结的项不再写）；几个月都缺时从最早的月份起逐月补跑，一次只补一个月（期间由时刻决定）。`DISTRIBUTION_FINAL_MISSING` 补跑 `qb.distribution-final` 最近一次的计划时刻（任何一天的都结所有已过宽限的结束发布）。后付发起方的账单在补上之后的下一次 01:17 开出。`DISTRIBUTION_DEPOSITS` 有差异同 §7.47 的 `PREPAYMENTS`，报开发。不手工写结算行（只追加、只写一次）、分录或改表。
- **常见询问**：发起方问配送费怎么算——发布页的"配送费"写明单价、上次结算以来开始的人数与目前约多少；"学者得到的奖励就是您设定的全部，配送费另由平台按开始答题的人数收取"。

### 7.49 样板发起方与重置后的恢复（F-F11；Q119m 起经首发配置）

样板发起方（`docs/quizbuks/plans/impl/F-F11.md`）：5 个发起方，共 15 套 Quiz、30 个发布，其中"安全生产知识库"一套 1000 题（6 个选项、三语），每人抽 20 题；公司名带"（样板）"，电子奖品的码是编出来的。**样板只在测试系统**（需求方 2026-11-12）：正式系统从空开始，不导入样板、没有"样板"标记。

> **样板配置还没有进仓库**（Q119m 的后续 PR，等需求方的 5 个包文件）：`docs/quizbuks/first-launch-samples/` 与 `SampleFirstLaunchIT` 都还不存在，所以本节的首发恢复与 DEPLOY"重置 staging"的第 5' 步**暂时不能用**。在此之前重置后**手工重建样板**：照 DEPLOY 原来的第 5 步以首个管理员部署、运行 `QB_SETUP`，建立运营商与 5 个发起方账户并审核入驻，由各发起方在发起方页面重新做内容与发布（奖励方式、电子奖品的码由运营商与发起方照常设定），由运营商的另一位成员逐个审核；境外视频的例外等照下面"首发不做、恢复后按需由人做的事"。样板配置进仓库时删去这段提示。

测试期数据库会被重置。**重置后以首发配置恢复样板**（需求方 2026-12-05，`plans/impl/Q119m.md`）：发起方页面自 Q119g 起没有发起方包的导出与导入，首发是全新系统唯一的导入途径（§3"首发配置"、§7.33）。样板配置与 5 个包将放在仓库 `docs/quizbuks/first-launch-samples/`（待补，见上面的提示；`first-launch.yml` 与 `sponsors/*.json`；内容是虚构的，不含秘密与真实的个人信息，提交前逐个核对过），测试 `SampleFirstLaunchIT` 以它原样首发，所以程序改了而样板不再能导入时 CI 即失败。包已是最终版本：页面不再导出新包，要改样板就改这些文件。

- **配置写了什么**：样板运营商（负责人 + 一位审核成员）；5 个样板发起方账号，每个是 `sponsors[]` 的一项 `account`（Q119m：一个运营商下多个发起方；不写 `account` 的一项是负责人自己的直营发起方，至多一项）；各包的发布的奖励方式、兑换说明、期间。账号的邮箱在 `example.com` 之下（或按测试系统改成能收信的地址，须在 `allowedEmailDomains` 中）。样板发起方的账号只写最小的角色 `QB_TAKER`：发起方角色只由本人加入发起方入口取得（对条款的同意不能代做）。
- **首发为样板做的事**（内容阶段，几分钟）：`QB_SETUP` 与参数、审批规则的首个值；样板运营商；每个样板发起方一份**已通过的入驻**与**不固定的归属**（`QB_FIRST_LAUNCH_SPONSOR`，系统运行，只对本运行建的账号、只在内容阶段；归属记为 `auto:first-launch`，总部以后可照常改派）；各自的奖励方式；以本人代行导入各自的包、提交页面与图、提交发布；页面、图与发布由首发审批（`APPROVAL_FIRST_LAUNCH_DECIDE`，只批本运行的请求）。
- **电子奖品**（Q119m，需求方 2026-12-06 选 A）：配置的发布写 `rewardMethod: DIGITAL_PRIZE`，发放方式与说明不写即取包里的。码池（`POOL`）与共用码（`SHARED`）的码不能写进配置（首发配置不含秘密），所以样板的这两种发布写 `sampleDigital: true`：首发编出形如 `SAMPLE-S2P1-0001` 的码（码池按中奖人数，每次至多 1000 个以 `QB_DIGITAL_CODES_LOAD` 代行装入并密封；共用码一个，`…-SHARED`），恢复后可以直接开奖。`jabiz.web.environment = production` 时检查拒绝 `sampleDigital`（`sampleProduction`）；`SPONSOR_SENT` 不需要码，不写它。编出的码不进运行的记录（装入的输入是敏感字段，遮蔽）。
- **恢复的步骤**：
  1. （运维）测试系统停下应用，**清空数据库与文件卷**（首发只在从未有过用户的库上执行；§3"首发配置"第 3、4 步）。
  2. （运维）把 `docs/quizbuks/first-launch-samples/` 以只读卷挂进容器，设 `JABIZ_FIRST_LAUNCH_CONFIG` 指向其中的 `first-launch.yml`，不设首个管理员；先加 `JABIZ_FIRST_LAUNCH_DRY_RUN=true` 试运行，核对日志中的每个邮箱与步骤，再去掉它正式运行。内容就位之前对外 503；完成时日志"首发：内容已就位，开始对外服务"。出错即按日志改配置（或程序）、清空、重来。
  3. （账号本人）收邀请、设密码、在 `/admin/` 登录并绑定二次验证，一分钟内得到配置的角色（管理员也一样，§3"首发配置"第 5 步）。审核成员得到角色后由首发加入运营商。
  4. （负责人与 5 位样板发起方）各自在学者 App 登录，打开「我的发起方」（`/taker/my-sponsor`），点「打开好好学习吧发起方」（页面先替本人加入发起方入口），再在发起方页面登录（同意条款），照常验证公司。加入之前在 `/sponsor/` 登录会被拒（`NO_ROLE`）。加入之前他们的内容已上线，只是本人还不能在发起方页面管理。
  5. 首发的报告（寄给 `report: true` 的账号）列出剩下的人工事项；与样板有关的是下面几项。
- **首发不做、恢复后按需由人做的事**：入驻赠送（`QB_FEE_CREDIT_ONBOARDING`，动钱）与充值；邮件服务器的密码（包里从不带，发起方在 `/sponsor/profile/mail-server` 重新输入）；含境外视频的发布 / 发起方的**中国大陆例外**（§7.24；原因写"样板：测试中国大陆访问"）；共享视频（由提供方重新共享并审核，§7.33；首发拒绝用他人视频的发布）；店员、邀请名单、资源库、发布封面与福利购买；领奖码。首发同样拒绝预算、报名费、推荐与付费的受众条件（不动钱，F-LAUNCH §4）；档位的奖励额照包写入，它只说明奖励"值多少"，奖励方式是线下或电子奖品，不动钱（Q119m）。
- **用时**：人的操作只剩第 3、4 步（每个账号一次邀请、一次绑定、一次加入）与上面按需的几项；审核由首发代做，不再逐个审核 30 个发布。机器时间以 `SampleFirstLaunchIT` 实测（本机、PostgreSQL 同机；写在下面"实测"）。内容阶段时限 `JABIZ_FIRST_LAUNCH_CONTENT_TIMEOUT` 缺省 10 分钟；千题库的包若超过单个文件上限（`jabiz.first-launch.max-file-bytes`，缺省 20 MiB）或总量上限（`max-total-bytes`，缺省 200 MiB），在测试系统调高它们（运维设置，不改代码）。
- **实测（机器时间）**：包导入本身以 `SampleRestoreIT` 量过（本机，PostgreSQL 同机）：5 个样板共 125 步（15 套 Quiz、30 个发布；其中 35 步是清除旧内容的"清除"步），合计约 2.4 分钟，其中千题库的样板（1000 题 × 6 选项 × 三语，当前内容加 2 个版本）53 步约 2 分钟，其余四个各 18 步 4–8 秒；最长一步 5.4 秒（清除步），千题库每批（200 题，按 3 MiB 再切）1–2.3 秒。首发整体（含审批与等待）的用时在样板包进仓库后由 `SampleFirstLaunchIT` 量出写在这里。从 1000 题中每人抽 20 题：开始答题的语句数与 `AttemptStatementBudgetIT` 的预算相同（`SampleDrawBudgetIT`）。
- **测试系统的地址库**：要验证"在中国的手机上能答设了例外的 YouTube 发布"，测试系统须放 IP 地址库（§7.24 第 1–4 步）。没放时所有地址按 `qb.region.unknown-ip-country`（缺省中国大陆）处理：含境外视频且没有例外的发布谁也答不了、有例外的谁都能答，**不能证明地址库工作**。验收用手机的做法见 `china-access-check.md`。
- **赠送 90 天到期**：入驻赠送的有效期是 `qb.fee-credit.valid-days`（缺省 90 天）。需要时由总部以 `MANUAL`（四眼）追加（§7.39）；入驻赠送一个账户一生一次，重置后是新账户，再领一次。**不要为此调长 `qb.fee-credit.valid-days`**：它是全局受控参数。
- **配送费**（§7.48）：首发时配送费的开关当场发布为开（2026-12-13 定），但运营商还没有价目，所以首发提交的样板发布不收配送费；运营商设好价目之后提交的发布照 §7.48 收取。赠送额度先于现金由 `SampleSponsorFeesIT` 与 `DistributionIT` 证明。
- **自动收尾**：样板中已经结束的发布照常结算，没有人付费的部分为 0（`SampleRestoreIT`：奖励在实物、电子奖品与绑定节点的发布，到期结束后账本与费用表都没有新行）。样板人员的问题记录即验收材料，由需求方保管，本系统不另建。
- **千题库的 AI 生成**：站内 AI 每天至多 400 题（`qb.ai.sponsor.daily-jobs`，受控），1000 题的题库用外部 AI 按 `quiz-file-prompts.md` 生成 Quiz 文件再导入；样板做成后靠仓库中的包恢复，不需要反复生成。
- **部署**：Q119m 没有迁移、环境变量、角色权限或任务；新的系统流程 `QB_FIRST_LAUNCH_SPONSOR`（`internal()`，经流程接口一律 403 `PROCESS_INTERNAL`）。

### 7.50 受众规则费的退回与贷项凭证（F-M7）

受众规则费上架时一次记全期（F-M5；审核晚于计划开始的，记从实际上线到结束的天数，§7.47）；发布提前结束时按未用天数开**贷项凭证**；财务也可以对任何一笔费用手工开凭证（四眼）。原费用与它的账单从不修改（`docs/quizbuks/plans/impl/F-M.md` §10）。

- **上线价目**（2026-12-23 定）：总部运营商的受众规则价目表为每次最低使用费 300 円、每条计费规则的日价 30 円（哪些规则开放、哪些计费沿用 `QB_SETUP` 的缺省），由首发配置的 `prices.audience` 以 `QB_AUDIENCE_PRICES_SET` 写入（理由"首发：上线价目"）；退回按冻结时的这份报价算。
- **开关**：`qb.audience.billing.enabled`（受控，首次上线为开）；`qb.audience.fee.refund-unused-days`（受控，缺省关，由需求方另定）。退不退按**发布结束那一刻**的开关：结束时关、之后打开不补退；结束时开、之后关掉照退。结束那一刻开关还没有发布过值的，按"关"处理（`NONE_SWITCH_OFF`）。下架（`ADMIN`）与到期结束（`EXPIRED`）不退。
- **退回任务** `qb.audience-refund`：每天 03:37（`jabiz.fiscal-year-zone`，部署设置 `QB_AUDIENCE_REFUND_CRON`；一次至多 `quizbuks.audience-refund.max-items`，缺省 10000），在 03:07 的配送费结束结算与 03:23 的预付款退回之后。每项一笔已记费的受众规则费，只判定一次，结果写在预付款上（`refund_decided_at` / `refund_outcome`：`REFUNDED` 退回、`CREDITED` 成为贷项、`NONE_SWITCH_OFF`、`NONE_REASON`、`NONE_ZERO`、`NONE_NO_PERIOD`）。已用天数 = 从计费的开始到结束，按 24 小时向上取整、至少 1 天（暂停的天也算）；应收 = max（最低使用费，日价合计 × 已用天数），按冻结时的报价；退回额 = 原费用 − 应收。F-M7 之前冻结的预付款没有计费期间，取冻结时刻的发布期间；读不到即 `NONE_NO_PERIOD`。
- **凭证的去向（一条规则）**：先抵这笔费用所在账单还欠的部分（`OPEN` / `PARTIAL` / `OVERDUE`）；**预付**的费用再把超出部分退回付款的地方（最后付的先退：同一时刻先退账户付的、再退预付款付的，各自先现金后赠送），从预付款付的部分经预付款退回（与作废时同一条路径），退到已作废的赠送当即再作废；**后付**的从不退现金。再剩下的是**贷项**：立即按开具时刻抵该发起方其他未付的账单，抵不完的留给下一张账单（预付记费、后付月账单、提前付清都先用贷项）。所以"有未用贷项"与"有未付账单"不会同时出现（核对 `CREDIT_UNUSED_WITH_DUE`）。
- **开具日期**：凭证带开具日期（`issued_on`，按 `jabiz.fiscal-year-zone` 即日本时间的那一天，与账单的开具日期一致），印在 PDF 上。
- **欠多少**：账单的欠额 = 合计 − 已抵（`creditApplied`）− 已付。被凭证抵完的账单为 `PAID`（`paid_at` 有值，没有付款分录，不开收据）。
- **过账**：凭证 借 4120（金额）、2150（税）/ 贷 1130（合计），来源 `QbFeeCreditNote`；退回 借 1130 / 贷 2160、2190（账户付的）与 2180（预付款付的），再 借 2180 / 贷 2160、2190（来源预付款）。月报：凭证为 `FEE_CREDIT_NOTE`；退回为 `FEE_PAID` 的负数；出 2180 为 `PREPAYMENT_RELEASED`；再作废为 `FEE_CREDIT_VOIDED`。抵用不过账。
- **手工开凭证**（平台管理系统"平台费"页，费用行的"开贷项凭证"）：财务（`qb.fee.manage`）提出原费用、金额（不含税）与原因（印在凭证上），另一位管理员批准（`qb.fee-request.review`）。**上限**：一笔费用的全部凭证（自动与手工）的金额 ≤ 原费用的金额，税 ≤ 原费用的税；每张凭证的税 = min（⌊金额 × 原费用税率⌋，税的余额），开满的那张取税的余额。超出即 422 `QB_FEE_CREDIT_NOTE_EXCEEDS`。**批准时余额已不够**（期间开了别的凭证）：不少开，申请为 `FAILED`，财务收到待办"已批准的平台费申请未能执行"，按新的余额重新提出。账单已作废的费用不能开凭证（422 `QB_FEE_CREDIT_NOTE_VOIDED`）。
- **何时作废、何时开凭证**：账单整张开错、还没有凭证也没被凭证抵过时作废；有凭证或被抵过的账单不能作废（422 `QB_FEE_INVOICE_HAS_CREDIT_NOTE`，批准时才出现的也同样以 `FAILED` 结束并给财务待办），更正只能开凭证。
- **运营商分成**：运营商月结算多两列：当月开具的凭证金额（不含税，按费用记费时的运营商）与扣减 = ⌊凭证 × （1 − 当月方案的平台比例）⌋。扣减是成本（与固定费、获客费用并列），不够扣的结转下月；结算单上有"贷项凭证扣减"一行。
- **核对**（每日对账）：`AUDIENCE_REFUND_MISSING`（结束超过 `qb.audience.refund.missing-after-hours` 小时（受控，缺省 30，§7.52）仍未判定：看任务的运行与失败的项，修好后用 `JOB_RUN_REQUEST` 补跑 `qb.audience-refund` 最近的计划时刻）；`AUDIENCE_REFUND_NO_PERIOD`（按预付款列出判定为没有期间、财务还没处理的：财务决定退就手工开凭证，不退就对该预付款（核对行的参照）运行流程 `QB_AUDIENCE_REFUND_CLOSE` 并写明原因（`qb.fee.manage`；核对页上的按钮随 F-M14），结果为 `NONE_FINANCE`；两者都会让这一行消失）；`AUDIENCE_FEE_NOT_LIVE`（有受众规则费而发布从未上架：报开发）；`CREDIT_NOTE_USES`、`CREDIT_NOTE_LIMITS`、`CREDIT_NOTE_USE_VOID`、`CREDIT_UNUSED_WITH_DUE`（报开发，不手工改表）；`FEES_RECEIVABLE` 已含未用贷项。
- **发起方看到的**：发布页"预付款"下列出该发布的凭证（号、天数、金额）；"资金 → 账单"有"贷项凭证"一栏（可下载 PDF，首次下载时签发，之后给同一份），账单上写明已用凭证抵减的金额，平台费账户显示未用的贷项。凭证的 PDF 与收据一同保留（十年）。

### 7.51 封禁与钱（F-M15 a0）

封禁后，已签发的访问令牌在到期前仍能调用接口，所以每个由人发起的动钱流程自己再读封禁（422 `QB_USER_BANNED`，什么也不写）。`docs/quizbuks/plans/impl/F-M15.md` §5.4。

- **运营商一侧**：负责人或成员被封禁后，确认入驻赠送、设付费方式、保存提现银行账户、申请与取消提现、移除成员、撤销认证、设配送价、转入直营发起方都被拒绝；解封后照常。总部的动作（建运营商、加减成员、指派发起方、抽查、方案、结算与付款、提现的付款与驳回、平台费申请、关闭无期间的退回）不检查：总部角色的持有人只能停用、不能封禁。新增由人发起的流程忘了检查，测试 `BanCoverageTest` 会失败（豁免表写明理由）。
- **运营商一侧的其余动作与学者的曝光上报**（F-ban-coverage）：被封禁的成员也不能作废奖品、裁决电子奖品、设奖励方式、做潜在客户的各项（设置、方向、批准、放弃、拒收名单、发信服务器）、给区域例外（增加、改期、撤销）、下架共享视频、回复帮助、请求 AI 翻译检查、暂停 / 恢复 / 结束发布、下架页面与商品、处理举报、封禁或解封发起方、复制 / 采用 / 退役知识图；被封禁的学者的 App 上报曝光（`QB_EXPOSURE_REPORT`）也被拒；被封禁的学者或发起方也不能改自己的设置（含公开名与证书公开页，`QB_SETTINGS_SAVE`）、开关证书核实页（`QB_CERTIFICATE_SHARE_SET`、`QB_SPONSOR_CERTIFICATE_SHARE_SET`）或改素材库。奖励方式另检查成员关系：被移出团队或运营商被暂停后，令牌未到期也被拒（`QB_OPERATOR_NOT_MEMBER` / `QB_OPERATOR_SUSPENDED`）。范围由角色推出，`BanCoverageTest` 固定；豁免写在该测试里并附理由（只读、本人偏好、撤回自己尚无后果的东西）。
- **令牌窗口与审批的残留风险**：封禁不吊销会话，已签发的访问令牌在到期前（缺省 15 分钟，`jabiz.security.jwt.access-token-ttl`）仍有效；刷新令牌在下一次刷新时被登录守卫拒绝。平台的审批决定流程 `APPROVAL_DECIDE` 不能带应用层的封禁检查：被封禁的运营商成员持有效令牌，在这个窗口内仍可批准或驳回发起方入驻与发布的评审。缓解：窗口有限；评审是两人的（须另一位成员）；运营商入口每个动作要二次验证，封禁后无法重新验证。真正的修补需要平台的审批人检查接入点（平台请求，ROADMAP 候选），不在应用里做。
- **赠送**：被封禁的发起方不再得到新的赠送（入驻、点亮、认证补发、追加）。追加赠送在提出时即拒绝（422 `QB_FEE_CREDIT_BANNED`；手工记费照常可以提出）；审核期间被封禁的，批准时申请以"驳回"（`REJECTED`）结束，什么也不发，解封后由财务重新提出。同一来源键已经发过的仍返回原笔（重放不报错）。
- **到期提醒**：封禁期间不寄"赠送即将到期"的邮件，也不记已提醒；解封后仍在提醒期内的照常提醒。赠送照常到期。
- **注销时钱表的文字**：账单、费用、申请、充值、转入直营的记录都保留；只抹去其中的自由文字（手工费用与申请的理由、账单的作废理由、手工入账的理由与汇款人名、负责人在转入时写的备注；可空的列写空，必填的写 `***`）。转入的备注随写的负责人或收款的直营发起方任一方的注销而抹去。手工入账的理由因此可以为空（迁移 V120 放宽了检查），流程仍要求填写。
- **注销前的提示**（F-M15 a，`plans/impl/F-M15.md` §3）：发起方本人申请删除账户时，申请页逐条列出要确认的事项：进行中的发布、学分钱包的余额（只算学分钱包，不含现金与赠送额度）、欠学者的现金奖励、未付的平台费账单与合计（后付的发起方即使没有账单也提示）、平台费账户付不完的差额、进行中发布的预付款、赠送额度的作废、平台费账户的现金不退银行、没有到账的充值；学者另有提现与未领奖励两条。提示只告知、不拒绝；读取一律是数量与合计（`ErasureLoad.count` / `sum`），用户的记录再多也不会让申请失败（以前一个用户超过 100 行即报错）。**提示里的数字是申请那一刻的**，删除在冷静期之后执行，实际按删除时的账户为准（帮助 `help/fee-account.md` 写明）。**管理员安排的删除（`SEC_USER_DELETION_SCHEDULE`）不显示任何提示**：安排之前先在平台管理系统看这位发起方的平台费账户、账单、进行中的预付款与没有到账的充值，必要时先联系本人。
  - **以 F-M15b 为前提**：提示、帮助（`help/fee-account.md` 的"删除账户时，账户里的钱怎么办？"）与发起方使用手册（`manual-sponsor.*.md` 的账户一行）描述的是 b 的注销收尾（付欠费、作废赠送额度）。**b 合并之前，内容管理员不要载入并发布这份手册（`QB_HELP_MANUAL_LOAD`）与这组 FAQ**，生产也不上线（`launch-checklist.md`）。
  - **后付的判定**：入驻行上明写 `POSTPAID`、有未关闭的后付预付款，或曾经记过后付的费用，都按"可能有还没开账单的费用"提示（`qb.fee-unbilled`；有未付账单时并进 `qb.fee-unpaid`）。提示读不了参数：**把 `qb.fee.default-billing-mode` 改为 `POSTPAID` 之前，先改这条提示**（`identity.SponsorErasure` 的 `POSTPAID` 加载；`SponsorErasureTest` 锁住缺省为 `PREPAID`），否则从未记过费的新发起方不会被提示。

### 7.52 每日核对的级别与待办（F-M14a）

每个核对项有一个级别（`docs/quizbuks/plans/impl/F-M14.md` §1.2、§3.1b）。逐项的总表（含义、常见原因、怎么办）见 §7.55。

- **差异**：已结束月份的账会因此错或不全。运行为 `DIFF`，告警 `qb-reconcile-diff`，月末分录导出被拒（`QB_JOURNAL_RECON_NOT_OK`）；财务（`qb.reconcile`）每天至多一个待办"核对发现差异"，标题写明差异条数与涉及几项核对。
- **需关注**：账是平的、已结束月份不受影响，只需要有人看或做一个决定。运行仍为 `OK`，不告警、不拦导出；每个（核对项, 对象）给负责的人一个待办"核对需关注"，标题写明核对项、对象、应为与实际。现在的五项：`DISTRIBUTION_PRICE_RANGE`（运营商的配送费价目超出总部范围：改价目或改范围）、`EXPOSURE_PRICE_RANGE`（运营商的曝光费价目超出总部范围，同上，§7.54）、`AUDIENCE_REFUND_NO_PERIOD`（财务决定开凭证或用 `QB_AUDIENCE_REFUND_CLOSE` 记下不开，§7.50）、`CREDIT_UNUSED_WITH_DUE`（下一次开账单或抵用时自行了结）、`HELP_USAGE_TOTAL`（AI 帮助的月用量，由内容管理员负责，见 §7.53）。
- **提示**：只是信息（`TAKER_WALLET_LAG`、`DISTRIBUTION_AT_FLOOR`、`EXPOSURE_UNPURCHASED`、`AI_RESERVATION_SHORT`），不建待办。平台承担 AI 费用的明细（含没有回答的尝试按估计记下的美元）看总部 AI 费报表（`qb.admin.ai-fees`，F-M9 b2）；每月合计超过 `qb.ai.fee.absorbed-alert-yen` 时由 `QB_AI_ABSORBED_CHECK` 给财务待办（§7.56"平台承担"），不是核对项。
  其中 `DISTRIBUTION_AT_FLOOR` 与 `EXPOSURE_UNPURCHASED` 也给运营商看（F-M14b）：运营商管理系统「发起方的计费方式」页下方的「每日核对的提示」块，列出最近一次核对中关于**现在分配给本运营商的**发起方的这两种提示（发起方、发布个数），每种一句说明。块只读，不建待办，运营商不需要处理。它读模板 `qb.operator.recon-notes`，按会话的运营商限定（D64）；其他核对项的条目与金额运营商都看不到。**改派之后**：提示按读取时发起方的分配显示，与核对何时运行无关。发起方改派到另一个运营商，连同它在原运营商时提交的发布，立即出现在新运营商的块里，原运营商不再看到；"按运营商的配送费下限计费"指的是发布提交时的运营商的下限（发布的卡片冻结了当时的运营商），不一定是新运营商的。没有提示时块里写「最近一次核对没有关于这些发起方的提示」并给出核对时刻，从未运行过时写「每日核对还没有运行过」。
- **待办的建立与关闭**：任务 `qb.recon-attention` 与 `qb.recon-tasks-close`，每天 UTC 18:52（日本时间 03:52，核对之后 15 分钟），每次至多 200 项，剩下的次日继续；补跑用 `JOB_RUN_REQUEST`。
  - **关注待办**：同一对象只要有一个未办的就不再建；不再出现即以完成关闭。人手工关了而条件还在，次日会重建：要处理的是条件，不是待办。
  - **差异待办**：后一天的取代前一天的（前一天的以取消关闭）；一次没有差异的运行把它以完成关闭。
  - **不动的情况**：当天的核对没有运行时，两个任务什么也不做（由 `qb-reconcile-missing` 叫人）。补跑的核对（`JOB_RUN_REQUEST`）晚于 UTC 18:52 完成时，当天的两个任务已经跑过、什么也没做：核对补跑之后，再对这两个任务各补跑一次当天的计划时刻。补跑更早的时刻（其后已有更晚的运行）时，两个任务也什么都不做：待办只按最新的一次运行建立与关闭。一次运行的条目超过 1,000 条而被截断时，不关任何关注待办：不见不等于没有。
- **截断时保留的次序**：学者钱包三项最先，然后差异、关注、提示。摘要里只列出有条目的核对项，其计数是全的（未列出的核对项即为 0）。
- **两个阈值改为受控**（四眼）：`qb.prepayment.release.overdue-days`（预付款在发布结束后几天未退回即报）与 `qb.audience.refund.missing-after-hours`（受众规则费在发布结束后几小时未判定即报）。原则：决定核对报不报的阈值受控，只决定何时提醒的不受控。已有的安装保留现值（设置流程不再动已有的参数），以后修改要提出受控变更、由另一位管理员发布；新安装由 `QB_SETUP` 提出缺省值（2 天、30 小时），发布之前天数按 2 天计、小时数的检查不执行。
- **模板**：原来的 `qb.system.recon-fee-account` 按领域拆成 `recon-fee-credit`、`recon-operator-account`、`recon-prepayments`、`recon-credit-notes` 四个，结果不变。
- **运营商结算的核对读多长的历史（F-M12 c，`qb.system.recon-operator-settlement`）**：这几项核对只读"锚点"之前三个月以来的历史，锚点是**上一次干净（`OK`）、且包含这几项核对的运行**的计划时刻；没有这样的运行时读全部历史。锚点从**上线后的第一次核对**算起：上线前的 `OK` 运行没有这几项核对，不算锚点。运行仍是 `DIFF` 时锚点不前移，所以一个差异不会因为拖得久而从窗口里掉出去。窗口之内的结算逐列对明细行；窗口之内的赠送额度付款去找没写行的；运营商只要在窗口内有结算或为结算做过分录（冲正沿用原分录的来源），它的"扣回"就按全部历史核对；两次结算本应数入的费用与付款不按时间截断（一笔费用可以因分批数入或运营商落后而久久没有被数入）。
- **`OPERATOR_CHARGE_NO_OPERATOR` 怎么消除**：费用写入后不能改，所以不能给它补上运营商。只问最早的切换点（各运营商最后一张旧结算的结束时刻）之后记的费用；这样的费用只会来自没有运营商的发起方。处理：财务以四眼的"作废账单"（`QB_FEE_REQUEST`，种类 `VOID`）作废它的账单，作废了账单的费用不再被问；已开过贷项凭证的账单不能作废，这种情况转给开发处理。
- **`waiting-after-hours` 的范围**：核对取 30 到 9999 小时（任务每月 1 日不运行，少于约 27 小时每月都会差异）；提案超过 4 位数被拒，小于 30 的提案能通过、核对按 30 算。提案发布之前这项核对不检查。

### 7.53 平台承担的 AI 成本与提供方的支出上限（F-M10）

**谁付什么**：学者与发起方问使用方法的 AI 帮助，和审核人用 AI 对照翻译（`TRANSLATION_CHECK`），是**平台出的钱**，不向发起方收；两者的估算美元合计后与同一个阈值比较（同一条告警、同一个待办），总部 AI 页分开列出。AI 获客（Q48d）由运营商承担，但付给提供方的是平台同一把密钥，向运营商收回由 F-M9 或财务处理；发起方自己用 AI 的费用见 F-M9 的那一节。**不记账**：账本里没有“AI 成本”科目，记的又是估算，月底与发票对不上；每月由财务拿提供方的账单对照。

- **估算怎么算**：每个输入 Token 按模型标价，缓存读取按标价的十分之一（提供方的价格，常量 `AiCost.CACHE_READ_FRACTION`，**不是**参数 `qb.help.cache-read-weight`，后者只管月上限怎么计 Token），缓存写入多收四分之一；没有回答的尝试按预留的输入加最大输出估算。作业回退到更贵的模型、长提示等情形折扣仍按普通价，所以估算偏高、不会偏低（前提：模型是认识的，帮助与核对都限于平台允许的三个模型）。
- **对照账单**：提供方管理页面的账单是同一把密钥的全部用途之和，要与总部 AI 页各项估算美元之和（发起方的 AI、帮助、审核人的翻译核对、AI 获客）对照。正常：**估算不低于账单，且不高于账单的 1.15 倍**。低于账单：立即查（价目表变了、用了不认识的模型使费用为空、有别的程序共用这把密钥）。高出 15 % 以上：查没有回答的尝试（按预留估算，偏高）与回退到更贵模型的次数。部署当月含旧口径的行，不按此对照。
- **阈值怎么定**：`qb.help.global-monthly-usd-alert` 缺省 8 美元 = 缺省模型（Haiku 5.5）下“Token 上限全是输出”的最坏值（10 美元）的 8 成；缓存正常时用满上限约 2.5 美元，所以缺省设置下几乎不会响，它的作用是**换了更贵的模型或调高了 Token 上限之后**的第二道提醒。**阈值 = `qb.help.global-monthly-tokens` × 当前模型的输出价 × 0.8 ÷ 100 万**。各模型 2 000 万 Token 上限折成美元（每百万 Token 的输入 / 输出价：Haiku 5.5 为 0.10 / 0.50，Sonnet 5.5 为 2 / 10，Opus 5.5 为 4 / 20，回退模型为 5 / 25；价目表变了要重算）：

  | 模型 | 全是新输入或全是读缓存 | 全是缓存写入 | 全是输出 | 回退到 5 / 25 的模型时（下限 / 写入 / 上限） |
  |---|---|---|---|---|
  | Haiku 5.5（缺省） | 2 | 2.5 | 10 | 没有回退模型 |
  | Sonnet 5.5 | 40 | 50 | 200 | 100 / 125 / 500 |
  | Opus 5.5 | 80 | 100 | 400 | 100 / 125 / 500 |

  （单位：美元；每次尝试至多 4 000 个输出 Token，所以接近上限的情形在现实中不会出现。把 `qb.help.manual-max-bytes` 调到约 30 万字节以上才会进入 Haiku 的长提示价，那时估算最多可到账单的约 8 倍，对照范围不再适用。）**改模型（`qb.help.model`）或改 Token 上限的人，在同一次操作里重算并改阈值**；财务每月对照时复核。
- **告警与待办**：仪表 `qb.help.cost.percent` 与 Grafana 规则 `qb-help-cost-high`（§5）在帮助的作业结局和审核人翻译核对完成（或失败）时更新，每日任务 `qb.help-usage`（UTC 23:53）也更新（重启后的实例靠它补上）。每日任务同时检查**本月和上个月**，估算美元合计达到阈值（且阈值大于 0）就给**财务和超级管理员**（权限 `qb.reconcile`，总部）建待办 `qb.help.cost-high`（来源键 `qb.help-cost:<月>`，每月至多一个，手工关闭后同月不再建；每日任务取锁 `qb.help-cost`，两次运行不会各建一个）。**上个月的待办不会自动关闭**：处理的人看过总部 AI 页的用量（帮助块含审核人的翻译核对一列）、必要时调整之后手工关闭（财务有 `task.resolve`）。作业结局流程不建待办，所以待办最迟隔一天出现。**改阈值以后**：总部 AI 页立即按新值显示；仪表在下一次作业结局或当天的每日任务时重算，待办也在每日任务里判断，最迟隔一天。**部署后的第一次每日任务**会检查上个月：上个月的行是旧口径（缓存读取按全价，偏高），超过阈值时可能建一个上个月的待办；对照账单后手工关闭即可。
- **提供方的支出上限清单**（整个应用只用一把密钥 `ANTHROPIC_API_KEY`，提供方的上限一到，发起方的 AI 与帮助一起停）：

  | 项 | 怎么算 | 谁来做 | 缺省设置下的数 |
  |---|---|---|---|
  | 各项上限折成美元的最坏值 | 帮助 = `qb.help.global-monthly-tokens` × 当前模型输出价；发起方的 AI（含审核人的翻译核对，它走同一套限额）= `qb.ai.global.monthly-tokens` × `qb.ai.model` 的输出价；AI 获客 = 各运营商的 `monthlyCostCap` 之和 | 财务算，超级管理员复核 | 帮助 10；发起方的 AI 5 000 万 × 20 美元 = 1 000（缺省 `qb.ai.model` 是 Opus 5.5）；AI 获客按已设的上限之和 |
  | 提供方管理页面里的月支出上限 | 上面几项之和 × 1.2（我方的上限先到，提供方的上限只作最后一道防线，否则它先停会连带停掉发起方的 AI） | 在提供方的管理页面设：超级管理员（持有提供方账号的人）；数由财务定 | 约 1 200 美元加 AI 获客的上限之和的 1.2 倍 |
  | 提供方的提醒 | 设在上限的 80 %，通知邮件发给财务和超级管理员 | 超级管理员 | 上限的 80 % |
  | 改模型或改 Token 上限后 | 重算上面三行，并改美元阈值 | 改的人（超级管理员），财务复核 | |
  | 每月对照 | 提供方的账单对总部 AI 页各项估算美元之和，差额范围见上（估算不低于账单、不高于 1.15 倍） | 财务，月初，月报之前 | |
  | 到了提供方的上限之后 | 调用被提供方拒绝，发起方的 AI 与帮助的作业按失败结束（帮助的页面提示转人工）；失败的作业不会自动重做，用户重新提交 | | |
  | 恢复步骤 | ①在总部 AI 页看是谁用得多（按月、不看个人）；②确认不是被刷（必要时调低每人每天次数、关开关（受控），或在提供方管理页面吊销密钥，§7.8 的紧急停止）；③财务批准后，超级管理员在提供方管理页面调高上限或等到下月；④通知用户可以重新提交 | 财务批准，超级管理员执行 | |

- **每日核对**：钱包核对（§7.2）多一项 `HELP_USAGE_TOTAL`：每个月全平台一行（`qb_help_usage` 的 `*`）的提问数、输入 Token、输出 Token、估算美元**不小于**各人的行之和。是“不小于”而不是“相等”：删除账号时本人的行被抹除、全平台行保留，对话已被保留期删掉时只加全平台行。**是“需关注”级，不算差异**（`ReconChecks.ATTENTION`，§7.52）：结果仍为 `OK`，不触发 `qb-reconcile-diff`、不拦月度分录导出，也不进财务的待办；每个（月份, 量）给 `qb.admin.help.gaps` 的持有者（内容管理员）建一个待办“核对需关注”，来源键 `recon-attn:HELP_USAGE_TOTAL:<月>:<量>`，待办链接到总部 AI 页（`/qb/ai`，内容管理员打得开；财务的核对页他们打不开）；引用写月份和量，如 `2026-10:costMicros`（核对项只存整数，所以美元按百万分之一美元存）。该月的差异不再出现时待办自动完成；人手工关了而差异还在，次日会再建。
- **总部 AI 页的限制**：翻译核对一列按作业完成时记下的区域（部署的 `jabiz.fiscal-year-zone`）归月，与用量的月份一致；某个月只有翻译核对、没有任何 AI 帮助的提问时，该月不出现在表里（告警与待办仍算它）。审核人账号被抹除时其核对作业的行随之删除，之后本月合计少算，接受。

### 7.54 曝光费（F-M8）

用了**他人共享视频**（卡片的提供方不是发布方）的发布，按计入的曝光向平台付曝光费：提交时先买一个次数、冻结含税的预付，用多少收多少，超出已购的不收，结束后退回未用的（`docs/quizbuks/plans/impl/F-M8.md`）。学者读到的内容、曝光的计数（§7.31，F-S13：视频模式竖横都计、开始答题页计横视频，上线清单 ⑥ 2026-12-23 定为"乙"）不变；用自己的视频、挑战与店面的发布不收，直营发起方照付。

- **不收曝光费的发布**（2026-12-28 更正）：自己的共享视频、只凭扫码或链接的发布，以及**资料里勾了"把这个视频显示在首页"的发布**（卡片放自己的视频，选的共享视频不显示：普通问答，只有配送费）。这类发布提交时不要求买次数、不冻结曝光费预付，资金检查不列曝光费，也没有结算行；更正之前已经买了次数的照已计的结算、其余在结束后退回。
- **价目与范围**：每个运营商一行单价（日元 / 次，`QbExposurePrice`），在总部定的范围（`qb.exposure.unit.min` / `.max`，受控，上线值 1 与 100 日元，2026-12-13 定）之内；运营商负责人在运营商管理系统的"曝光费价目"页、总部在平台管理系统的价目页保存，理由必填。**没有价目的运营商不收费也不限次数**：开关自首发起即开，对外开放前先让各运营商设好价（上线检查清单 3.3）。总部运营商的上线价目 3 円 / 次（2026-12-23 定），由首发配置的 `prices.exposure` 以 `QB_EXPOSURE_PRICE_SET` 写入（理由"首发：上线价目"）。每个运营商的价目只管之后提交的发布：单价在提交时冻结到发布。
- **开关**：`qb.exposure.billing.enabled`（受控；声明值关，首次上线值开，§2.4 的首次上线开关核对）**只在提交时读**，关掉不追溯：已冻结单价的发布照常结算到结束。
- **购买**：发布向导的"资金"一步显示曝光行（购买次数 ≥ `qb.exposure.min-purchase`，受控，上线值 100，否则 422 `QB_EXPOSURE_PURCHASE_REQUIRED`）；预付 = ⌈次数 × 单价⌉ + 税（税向下取整），超过一笔费用的上限即 422 `QB_EXPOSURE_DEPOSIT_RANGE`；资金不足走提交时的资金检查（§7.47）。预付是 F-M5 的预付款，用途 `EXPOSURE`，后付的发起方不冻结，按月记应收。审核中或被驳回、撤回、审核过期，全额退回，已购与单价清空。
- **报价**（`QB_EXPOSURE_TOP_UP_QUOTE`，只读，不取锁，每人每小时 300 次）：追加对话框输入时问它，返回含税的冻结额、可用额与差额；它与追加同一组检查与同一个函数，但追加在锁内重算，过时的报价只会是追加的 422 拒绝。
- **追加购买**（`QB_EXPOSURE_TOP_UP`，发布页的"追加购买"，进行中的发布；审核中的先撤回）：每次至多 `qb.exposure.top-up.max`（受控，上线值 100 万），不设最少；`expectedPurchased` 与当前不符即拒绝（重发同一请求只买一次）；追加的预付按累计计（新总额的预付减此前各次冻结之和），加到**同一笔**预付款上，所以分摊（一笔预付款至多 1000 段）有上限，超过即 `QB_EXPOSURE_PARTS_LIMIT`，请发起方结束后另发新发布。每人每小时至多 30 次（`application.yml` 的限流）。
- **结算**（`QB_EXPOSURE_SETTLE`，逐项任务，每项一个事务，只取发起方的钱包锁）：
  - 月度 `qb.exposure-fee`：每月 2 日 00:47（`jabiz.fiscal-year-zone`，部署设置 `QB_EXPOSURE_MONTHLY_CRON`）。
  - 结束 `qb.exposure-final`：每天 03:12（`QB_EXPOSURE_FINAL_CRON`），在配送费的 03:07 之后、预付款退回的 03:23 之前；结束超过宽限 `qb.exposure.final.end-grace-sec`（受控，缺省 3600 秒）而没有 `final` 行的发布写 `final` 并退回未用。
  - **月份的边界按计入时刻（`counted_at`）**：月度结算数的是"月末之前计入的"，补跑得多晚结果都相同；这与配送费不同（配送费记运行那一刻的计数器）。
  - **已结束的发布只由结束任务结清**：已结束（过了宽限）的发布，月度项（含补跑漏掉的月份）**不写任何行**，由每日的结束任务一次结清：`final` 行取全部成功次数（不超过已购），期间是结束所在的月（或其后第一个没有行的月）。这样既不会写出次数为 0 的 `final` 而把预付全额退回（F-M8c 审查 H1），`final` 的期间也总是结束所在的月（L3）。所以 `final` 行里可能含有更早月份漏结的次数；运营商的分成（F-M12）按费用的期间，这部分在 `final` 行的月份分成，不在次数实际发生的月份（接受，L7）。
  - 每行记累计的次数与金额，本次 = ⌈累计次数 × 单价⌉ − 此前已收，另加税；**计入的次数不超过已购**（成功 3 次、已购 2 次只收 2 次）；0 次不记费。记费是 `QB_FEE_CHARGE` 种类 `EXPOSURE`，归提交时冻结的运营商：预付的先从该发布的预付款扣（赠送先、现金后），不够从平台费账户扣，再不够成未付；后付的记应收。
  - **先后靠数据条件，不靠时刻**：每个任务都先读自己的条件再动（月度与结束两个任务、配送费与曝光费、账单任务），时刻只是把它们排开。后付发起方某月的账单要等该月应结算的曝光结算都有该月或 `final` 的行才开（`qb.fee-invoice` 每天 01:17，每月 1 日除外）；账单开出之后补跑的费用进入记费当月。
  - 一次运行至多 10000 项；余下的由每日核对报出，用 `JOB_RUN_REQUEST` 补跑该计划时刻（同一时刻幂等）。月度补跑：`EXPOSURE_UNSETTLED` 的月份 M 补跑 `qb.exposure-fee` 在 M 次月 2 日 00:47；几个月都缺时从最早的月份起逐月补。
- **释放**：预付款的释放（每天 03:23，§7.47）在曝光费里要等该发布有 `final` 结算行之后才退回（另一个用途的预付款还开着时也不提前释放）；提前结束的各种原因都退回未用，赠送额度退回原笔、已到期的作废。
- **提醒**：任务 `qb.exposure-low`（每 10 分钟，`QB_EXPOSURE_LOW_CRON`，逐项）给剩余 ≤ 已购 × `qb.exposure.low-ratio`（受控外的普通参数，缺省 0.1；0 即不提醒）的进行中发布的发起方发站内信与邮件（模板 `qb.publication.exposure-low`，通知类、可退订；它请收件人追加付款，文字是受保护的：只经受控变更由另一位管理员发布，"邮件文字"页一位管理员不能直接改）；同一个已购数只提醒一次，追加购买后再提醒。
- **核对**（每日对账，级别见 §7.52）：
  - **差异**：`EXPOSURE_DEPOSITS`（2180 用途 `EXPOSURE` 按发布 = 未关闭的预付款剩余；多半是预付款被手工改过或某次冻结 / 追加没有写全）；`EXPOSURE_SETTLED_OVER`（某发布各结算行的次数之和超过已购：看是否有人改了已购或重复结算）；`EXPOSURE_UNSETTLED`（按发起方与月份，月末之后过了 `qb.exposure.unsettled-after-hours` 小时仍没有该月或 `final` 的行）；`EXPOSURE_FINAL_MISSING`（结束超过 `qb.exposure.final-missing-after-hours` 小时没有 `final` 行）；`EXPOSURE_SETTLED_SHORT`（某发布的 `final` 行次数少于它那一刻已计入的次数（不超过已购）：只查写错的结算行，补一次结算前先看该发布的各行；它数每个 `final` 行的发布的计入次数，已结束的发布只增不减，**每日核对明显变慢时**给它加 `final` 行 `settled_at` 的时间窗（最近 N 天，N 作受控参数）并另作一次全量核对）；`EXPOSURE_AMOUNT_MISMATCH`（各结算行的金额之和 ≠ ⌈最大次数 × 单价⌉：有行被手工动过或重复）；`EXPOSURE_UNIT_MISMATCH`（只有已购没有单价，或只有单价没有已购：两者是一起写的，出现即查最近的提交或回到草稿的记录）。前两个多半是任务没有运行或该项失败：看任务的运行与失败的项，修好后补跑。
  - **需关注**：`EXPOSURE_PRICE_RANGE`（运营商价目超出总部现在的范围：总部改了范围之后会出现；由财务（`qb.reconcile`）决定是让运营商重设价，还是放宽范围）。
  - **提示**：`EXPOSURE_UNPURCHASED`（进行中、用他人视频却没有已购的发布：开关打开之前提交的，或运营商没有价目的；供运营商与总部查看，不建待办）。
  - F-S13 的 `qb.exposure-check`（成功 ≤ 已购 + 容差）不变。
- **月报**（`qb.admin.monthly`）：`EXPOSURE_DEPOSIT`（冻结与追加）、`EXPOSURE_RELEASED`、`EXPOSURE_CHARGED` 三个类别，`PREPAYMENT_FROZEN / RELEASED` 不再含这些。
- **争议**：发起方问"为什么收了这么多"——发布页的"共享视频的曝光"写明已购、已用、剩余、单价与历次结算（计入的次数与金额）；计入的次数的争议先看曝光计数页（可疑刷量，§7.31）。已收的曝光费只经贷项凭证或平台费账户的人工调整更正（§7.50），不改结算行。
- **升级**：迁移 V121；部署后运行一次 `QB_SETUP`（新参数、新权限），再按上线检查清单设好运营商价目、范围、最少购买次数与追加上限，最后经受控变更打开 `qb.exposure.billing.enabled`。没有新的环境变量。回滚：恢复备份（§2.3）并启动旧 jar；没有反向迁移。

- **曝光不足的入口**（F-M8e）：首页待办「曝光即将用完的发布」链接到发布列表的「曝光：即将用完」筛选（`?exposureLow=1`，模板 `qb.sponsor.publications` 的参数 `exposureLow`）；条件与待办计数是同一段文字（`ExposureLowTextTest` 守护）。运营商的曝光费结算列表读运营商自己的数据集（按冻结的运营商限定范围，D64），并显示发起方公司名（已转给别的运营商的发起方此处没有公司名，页面显示编号）。

### 7.55 每日核对与月报分类一览（F-M14a）

**核对总表**（`ReconChecks.ALL`，按它的顺序，共 68 项：差异 54、需关注 8、提示 6）。已停用的核对（`ReconChecks.RETIRED`：`DISTRIBUTION_PRICE_OUT_OF_RANGE`、Q125c 的 `LIGHT_GRANTS` / `LIGHT_VOIDS`）不再运行，旧的运行记录中照样读得到。级别的含义与待办见 §7.52；"差异"拦月末分录导出，"需关注"与"提示"不拦。"报开发"＝代码或数据有缺陷，不要手工改表；"补跑"一律经 `JOB_RUN_REQUEST`（任务名、计划时刻与原因）。核对页每组标题下的一句"怎么办"与本表一致。

| 码 | 查什么 | 级别 | 常见原因 | 怎么办 | 谁处理 | 相关项 |
|---|---|---|---|---|---|---|
| `SPONSOR_WALLET` | 发起方钱包缓存 = 2110（按发起方） | 差异 | 缓存被流程以外改动；过账与缓存不在同一事务 | 核对两者的明细，按账本更正缓存（不改账本） | 报开发 | TOTAL_2110 |
| `SPONSOR_PENDING_COUNT` | 待支付笔数缓存 = 答题记录 | 差异 | 同上 | 同上 | 报开发 | SPONSOR_PENDING_AMOUNT |
| `SPONSOR_PENDING_AMOUNT` | 待支付金额缓存 = 待支付答题的奖励 | 差异 | 同上 | 同上 | 报开发 | SPONSOR_PENDING_COUNT |
| `TOTAL_2110` | 2110 合计 = 全部发起方钱包缓存合计 | 差异 | 某个发起方的缓存不对 | 先看 SPONSOR_WALLET 的条目 | 报开发 | SPONSOR_WALLET |
| `LEDGER_ZERO` | 每笔交易借贷之差为 0 | 差异 | 账本被直接写入 | 报开发；不手工改账本 | 报开发 | — |
| `TOPUP_LEDGER` | 已付充值的 2110 贷方 = 金额 | 差异 | 充值入账漏过或重复 | 按充值查 Stripe 与过账 | 财务 / 报开发 | TOPUP_ARRIVALS |
| `TOPUP_ARRIVALS` | 已付充值恰有一笔入账交易 | 差异 | Webhook 重复或漏处理 | 同上（§7.1） | 财务 / 报开发 | TOPUP_LEDGER |
| `TOPUP_REFUNDS` | 充值的 2110 借方 = 记录的退款与争议扣回 | 差异 | 退款或争议事件未处理 | §7.5 | 财务 | — |
| `TOPUP_FEE` | 充值记录的手续费 = 过账的手续费 | 差异 | 手续费回读失败 | 按充值查 Stripe 的余额交易 | 财务 | — |
| `TAKER_WALLET` | 学者钱包缓存 = 2120（连续两次才算） | 差异 | 缓存随事件更新失败 | 等下一次核对；仍在则报开发 | 报开发 | TAKER_WALLET_LAG |
| `TAKER_IN_TRANSFER` | 学者在途缓存 = 2130（连续两次才算） | 差异 | 同上 | 同上 | 报开发 | TRANSFER_IN_TRANSIT |
| `TAKER_WALLET_LAG` | 本次才发现的学者缓存落后 | 提示 | 事件稍后才到 | 不用处理；已请求重算 | — | TAKER_WALLET |
| `TRANSFER_LEDGER` | 转账从 2120 扣出的 = 其状态与金额 | 差异 | 转账状态与过账不一致 | 按转账查 Stripe（§7.4） | 财务 | TRANSFER_IN_TRANSIT |
| `TRANSFER_IN_TRANSIT` | 转账在 2130 的 = 其状态 | 差异 | 同上 | 同上 | 财务 | TRANSFER_LEDGER |
| `CASH_ACCOUNT` | 现金账户缓存 = 2160（按发起方） | 差异 | 缓存被流程以外改动 | 按账本更正缓存 | 报开发 | TOTAL_2160、CASH_LOTS |
| `TOTAL_2160` | 2160 合计 = 全部现金账户缓存合计 | 差异 | 某个发起方的缓存不对 | 先看 CASH_ACCOUNT | 报开发 | CASH_ACCOUNT |
| `FEES_RECEIVABLE` | 1130 = 未付账单 + 未开账单的后付费用 − 未用贷项 | 差异 | 付款、作废或凭证漏过账 | 按发起方对平台费账户（§7.38） | 财务 / 报开发 | FEE_PAYMENTS |
| `ENTRY_FEES_UNSETTLED` | 2170 不为负（按发起方） | 差异 | 报名费结算多结 | §7.20 | 报开发 | — |
| `FEE_CREDIT` | 2190 = 赠送钱包 = 各笔剩余 | 差异 | 赠送笔与过账不一致 | §7.39 | 报开发 | FEE_CREDIT_PROMOTION |
| `CASH_LOTS` | 2160 = 现金笔剩余 | 差异 | 现金笔与过账不一致 | §7.38 | 报开发 | CASH_ACCOUNT |
| `FEE_PAYMENTS` | 付款分录 = 付款的分摊 | 差异 | 付款写了过账没写分摊（或反之） | §7.38 | 报开发 | FEES_RECEIVABLE |
| `FEE_CREDIT_PROMOTION` | 5140（按运营商）= 发放 − 作废（F-M16 起只算不是折扣的赠送：`treatment` 不为 `PLATFORM`） | 差异 | 赠送或作废漏过账 | §7.39 | 报开发 | FEE_CREDIT |
| `FEE_CREDIT_ALLOWANCE` | 2195（按发起方）= 作为折扣的赠送：发放 − 作废 − 已抵扣平台费（带 `gift_tax` 的分摊行，净额） | 差异 | 发放、作废或抵扣漏过账，收入或税会因此不对 | §7.39 | 报开发 | FEE_CREDIT |
| `CERTIFIED_GRANTS` | 企业认证补发与认证或额度不符 | 差异 | 补发条件判断有误 | §7.42 | 报开发 | — |
| `OPERATOR_ACCOUNT` | 2140（按运营商）= 结算 − 提现 − 转出 | 差异 | 结算、提现或转出漏过账 | §7.13、§7.43 | 报开发 | — |
| `PREPAYMENTS` | 2180（按发起方）= 未关闭预付款剩余 | 差异 | 预付款与过账不一致 | §7.47 | 报开发 | PREPAYMENT_PARTS |
| `PREPAYMENT_STALE` | 应退而未退的预付款 | 差异 | 退回任务失败或没跑 | 补跑 qb.prepayment-release | 财务 | PREPAYMENTS |
| `PREPAYMENT_PARTS` | 预付款的分摊之和 = 剩余 | 差异 | 分摊行漏写 | §7.47 | 报开发 | PREPAYMENTS |
| `PREPAYMENT_UNCHARGED` | 已开始的发布没记受众规则费 | 差异 | 进入 LIVE 的路径漏了记费 | 报开发 | 报开发 | AUDIENCE_FEE_NOT_LIVE |
| `DISTRIBUTION_DEPOSITS` | 2180 用途配送费（按发布）= 预付款剩余 | 差异 | 配送费预付款与过账不一致 | §7.48 | 报开发 | DISTRIBUTION_UNSETTLED |
| `DISTRIBUTION_UNSETTLED` | 月结算漏做的月份 | 差异 | 月结算任务失败 | 补跑配送费月结算 | 财务 | DISTRIBUTION_FINAL_MISSING |
| `DISTRIBUTION_FINAL_MISSING` | 结束后的最后一次结算漏做 | 差异 | 最后结算任务失败 | 补跑配送费最后结算 | 财务 | DISTRIBUTION_UNSETTLED |
| `DISTRIBUTION_PRICE_RANGE` | 运营商价目超出总部现在的范围 | 需关注 | 总部收窄了范围 | 请运营商改价目，或总部调整范围（受控） | 财务 | DISTRIBUTION_AT_FLOOR |
| `DISTRIBUTION_AT_FLOOR` | 按下限计费的进行中的发布 | 提示 | 发起方自报的档位金额过低 | 不用处理（给运营商与总部看） | — | DISTRIBUTION_PRICE_RANGE |
| `AUDIENCE_REFUND_MISSING` | 结束后超过小时数仍未判定退回 | 差异 | 退回任务失败或没跑 | 补跑 qb.audience-refund（§7.50） | 财务 | AUDIENCE_REFUND_NO_PERIOD |
| `AUDIENCE_REFUND_NO_PERIOD` | 没有期间可算天数的受众规则费 | 需关注 | 旧数据没有计费期间 | 开凭证，或用 QB_AUDIENCE_REFUND_CLOSE 记下不开（§7.50） | 财务 | AUDIENCE_REFUND_MISSING |
| `AUDIENCE_FEE_NOT_LIVE` | 记了受众规则费而发布从未上架 | 差异 | 上架失败后费用未退 | 报开发 | 报开发 | PREPAYMENT_UNCHARGED |
| `CREDIT_NOTE_USES` | 凭证退回与抵用之和超过凭证合计 | 差异 | 分配规则出错 | 报开发；不手工改表 | 报开发 | CREDIT_NOTE_LIMITS |
| `CREDIT_NOTE_LIMITS` | 一笔费用的凭证超过原额或原税 | 差异 | 上限检查漏过 | 报开发 | 报开发 | CREDIT_NOTE_USES |
| `CREDIT_NOTE_USE_VOID` | 贷项用在已作废的账单上 | 差异 | 作废与抵用并发 | 报开发 | 报开发 | — |
| `CREDIT_UNUSED_WITH_DUE` | 有未用贷项的同时有未付账单 | 需关注 | 抵用尚未发生 | 通常下一次开账单或抵用时自行了结；持续则报开发 | 财务 | FEES_RECEIVABLE |
| `INVOICE_PAID_SUM` | 每张未作废账单：已付金额 = 付款明细之和（`:paid`），抵用额 = 贷项凭证使用之和（`:credit`） | 差异 | 账单的数字被流程以外改动；漏写付款行或使用行 | 打开该账单，对照它的付款与凭证，报开发；不要手工改账单。**已知局限：记了已付金额却没写付款行的账单查不出（只查有付款行的）** | 报开发 | AUTO_PAY_MISSED |
| `AUTO_PAY_MISSED` | 开关为 true，账户有（在账上超过 `qb.fee.auto-pay.missed-after-hours` 小时、未被冻结的）钱，账单开出已超过这些小时仍未付 | 需关注 | 夜间任务 `qb.fee-auto-pay` 没有运行或失败；发起方账单特别多（每次最多 `max-invoices` 张）；预付款释放、争议解除的钱可能多报一晚 | 看任务 `qb.fee-auto-pay` 与该账单；必要时手工付 | `qb.reconcile` | INVOICE_PAID_SUM |
| `HELP_USAGE_TOTAL` | 每个月 AI 帮助的全平台用量（提问数、Token、估算美元）不小于各人之和（F-M10，§7.53） | 需关注 | 全平台行少记（缺陷）；删除账号或保留期只会让全平台行更大 | 内容管理员在总部 AI 页（`/qb/ai`）看该月用量；持续则报开发 | 内容管理员（`qb.admin.help.gaps`） | — |
| `OPERATOR_SETTLEMENT_WAITING` | 运营商最早未结算的月份过了起算点之后 `qb.operator.settlement.waiting-after-hours` 小时（缺省 48）仍没有结算（引用 `<月>:<在等的步骤>`） | 差异 | 在等配送费或曝光费的结算、后付费用的月账单；只有月份时是结算任务失败 | 按引用中的步骤查前一步；只有月份时看任务记录与待办，修好后补跑 `qb.operator-settlement`（§7.60） | 财务 | OPERATOR_SETTLEMENT_COVERAGE |
| `OPERATOR_SETTLEMENT_COVERAGE` | 新做法结算的各列 = 其明细；应已被两次结算算入的费用（`fee:`）与赠送付款（`gift:`）都有明细 | 差异 | 结算写错；连续被行数上限截断 | 不要改结算；被行数上限截断时（有待办）后面的结算会算入其余，否则报开发（§7.60） | 财务 / 报开发 | OPERATOR_SETTLEMENT_WAITING、GIFT_RECOVERY |
| `GIFT_RECOVERY` | 结算的赠送扣回合计 = 来源为结算的 5140 净贷方；每月应扣 = 实扣 + 结转出 − 结转入；结转入 = 上月结转出 | 差异 | 结算或它的过账有误 | 报开发；不手工改分录（§7.60） | 报开发 | FEE_CREDIT_PROMOTION、OPERATOR_GIFT_CARRY_OPEN |
| `OPERATOR_CHARGE_NO_OPERATOR` | 切换点之后记下、没有运营商的费用（没有结算会算入它） | 差异 | 记费时发起方没有运营商 | 财务以四眼的"作废账单"（`QB_FEE_REQUEST`，种类 `VOID`）作废它的账单，作废后不再被问；已开过贷项凭证、不能作废的才报开发；不手工补（§7.60） | 财务 / 报开发 | — |
| `OPERATOR_GIFT_CARRY_OPEN` | 已停用、最新结算仍结转着赠送扣回的运营商 | 提示 | 合同结束时分成不够扣回 | 不自动追缴；由财务与运营商商定（§7.60"合同结束"） | 财务 | GIFT_RECOVERY |
| `EXPOSURE_DEPOSITS` | 2180 用途曝光费（按发布）= 未关闭的预付款剩余 | 差异 | 预付款被手工改过，或某次冻结 / 追加没有写全 | §7.54；报开发 | 财务 | EXPOSURE_UNIT_MISMATCH |
| `EXPOSURE_SETTLED_OVER` | 某发布各结算行的次数之和超过已购 | 差异 | 有人改了已购，或重复结算 | §7.54；报开发 | 财务 | EXPOSURE_AMOUNT_MISMATCH |
| `EXPOSURE_UNSETTLED` | 月末之后过了 `qb.exposure.unsettled-after-hours` 仍没有该月或 `final` 的结算行 | 差异 | 月度任务没有运行或该项失败 | 看任务的运行与失败的项，修好后补跑 `qb.exposure-fee`（最早的月份起逐月，§7.54） | 财务 | EXPOSURE_FINAL_MISSING |
| `EXPOSURE_FINAL_MISSING` | 发布结束超过 `qb.exposure.final-missing-after-hours` 仍没有 `final` 行 | 差异 | 结束任务没有运行或该项失败 | 看任务的运行与失败的项，修好后补跑 `qb.exposure-final` | 财务 | EXPOSURE_UNSETTLED |
| `EXPOSURE_PRICE_RANGE` | 运营商的曝光价目超出总部现在的范围 | 需关注 | 总部改了范围 | 请运营商重设价目，或总部放宽范围（受控） | 财务 | EXPOSURE_UNPURCHASED |
| `EXPOSURE_UNIT_MISMATCH` | 只有已购没有单价，或只有单价没有已购 | 差异 | 两者本应一起写 | 查最近的提交或回到草稿的记录；报开发 | 财务 | EXPOSURE_DEPOSITS |
| `EXPOSURE_UNPURCHASED` | 进行中、用他人视频却没有已购的发布 | 提示 | 开关打开之前提交的，或运营商没有价目 | 不用处理（给运营商与总部看，不建待办） | — | EXPOSURE_PRICE_RANGE |
| `EXPOSURE_SETTLED_SHORT` | `final` 行的次数少于它那一刻已计入的次数（不超过已购） | 差异 | 结算行写错 | 补结算前先看该发布的各行（§7.54）；报开发 | 财务 | EXPOSURE_SETTLED_OVER |
| `EXPOSURE_AMOUNT_MISMATCH` | 各结算行的金额之和 ≠ ⌈最大次数 × 单价⌉ | 差异 | 有行被手工动过或重复 | 报开发 | 财务 | EXPOSURE_SETTLED_OVER |
| `AI_RESERVATION_SHORT` | 收费的 AI 作业结束时，费用超出它的预留（或当时的 AI 额度），超出部分由平台承担（F-M9；引用为作业编号，实际为平台承担的税前日元；在作业结束的当月与下一月、月度记费收进之前列出） | 提示 | 预留的上限（每次尝试的调用次数、页数、输出上限）低于该作业的实际用量，或期间额度被退回 | 发起方无需处理；同类作业经常出现时，按实际用量调高预留的受控参数（§7.56） | 总部（AI 设置） | — |
| `AI_CREDIT` | 发起方的 AI 额度剩余 = 2180 用途 `AI` 的余额（引用 `ledger`，没有未关闭的额度而 2180 有余额也列出）= 额度变动之和（`movements`）；累计购入 = 变动 `BUY` 之和（`bought`）（F-M9a-2b） | 差异 | 过账或变动漏写、额度被流程以外改动 | 对照该发起方的 `qb_ai_credit_movement_version` 与 2180 明细；报开发 | 报开发 | PREPAYMENTS、PREPAYMENT_PARTS |
| `AI_FEE_MONTH` | 每笔 AI 费的金额 = 收进它的作业此刻的 `fee_yen` 之和（引用为费用编号；看最近 40 天记的费用，以及上一次运行报出差异的费用（#702 审查 M4：差异不会因过窗而消失）；#699 审查 L3：按记费后的实际值比，被缩减的作业以缩减后的为准） | 差异 | 作业在记费后被改动，或被两笔费用收进 | 报开发 | 报开发 | AI_FEE_UNBILLED |
| `AI_FEE_UNBILLED` | 收费且有费用的 AI 作业，在它的月份（`fee_period`，财年时区）结束 `qb.ai.fee.unbilled-after-hours`（缺省 48，按 48–720 取）小时后仍未记费（引用为月份，实际为这些作业的费用合计）；已结束、有费用而没有月份的作业立即列出（引用 `none`，#702 审查 L2：没有记费会收进它） | 差异 | 月度任务 `qb.ai-fee-monthly` 没跑或某项失败（缺税率等） | 看该任务的运行与失败的项，修好原因后对那个计划时刻补跑（`JOB_RUN_REQUEST`，§7.56） | 财务 | AI_FEE_MONTH |
| `AI_FEE_RESERVED` | 已结束的收费 AI 作业仍有预留（结局流程会把预留清零） | 差异 | 结局流程以外改了作业 | 报开发 | 报开发 | — |
| `AI_CREDIT_EXPIRED_HELD` | AI 额度中已到期（或在到期前已作废）的赠送额度，在到期 `qb.ai.credit.expired-held-after-hours`（缺省 48，按 48–720 取）小时后仍超出仍占着额度的作业（进行中的预留与已结束未记费的含税费用，#702 审查 L1）所占的部分（占用按税率向上取整，税率未设按 100%，不会误报） | 差异 | 每日任务 `qb.ai-credit-expire` 没跑或某项失败 | 看该任务的运行与失败的项，补跑 | 财务 | FEE_CREDIT_PROMOTION |
| `ERASED_GIFT_LEFT` | 已完成收尾（`CLOSED`）的已注销发起方没有剩余的赠送额度（收尾时未到期的各笔） | 差异 | 收尾的作废漏了某笔 | 报开发（§7.59） | 报开发 | FEE_CREDIT、FEE_CREDIT_PROMOTION |
| `ERASED_CLOSE_OPEN` | 收尾在注销后 `qb.erasure.close.alert-days` 天内完成 | 需关注 | 开关 `qb.erasure.close.enabled` 关着、预付款未释放，或任务失败 | §7.59 | 财务 | ERASED_NO_CLOSURE |
| `ERASED_FEE_OWED` | 已完成收尾的已注销发起方仍欠的平台费（按发起方合计） | 提示 | 账户里的钱不够付 | 财务决定是否免除（§7.59）；不再有逾期提醒 | 财务 | FEES_RECEIVABLE |
| `ERASED_NO_CLOSURE` | 注销超过 `qb.erasure.close.alert-days` 天、有平台费账户的用户都有收尾记录 | 需关注 | 注销的事件与每日登记任务都没有登记 | 补跑 `qb.sponsor-closure-register`；次日仍在则报开发（§7.59） | 财务 | ERASED_CLOSE_OPEN |

**已知局限**
- 关注待办手工关闭而条件仍在，次日会重建；"已持续 n 天"从连续找到同一（核对项, 对象）的那几次运行中的第一次算起（UTC 日数）：某次运行不再找到它即重新数，没有运行的日子不打断；核对页一次至多显示 100 个关注条目的天数。
- 一次运行的条目超过 1,000 条时只保存前 1,000 条（学者钱包、差异、关注、提示的次序），摘要里的计数是全的；此时不自动关闭关注待办。
- 摘要是各码计数的 JSON，写在 2,000 个字符的列里（列已封存，不能加宽）。#702 起只列出计数不为 0 的码，以 `"_format":"nonzero"` 开头；页面与月末导出把未列出的码当作 0（导出看的是运行的状态，不读摘要）。69 项每项 5 位数时约 1,500 个字符，`ReconChecksTest` 在余量不足 150 个字符时失败。
- 仍然写不下时（几乎不会：要很多项同时有百万条以上），摘要按差异、关注、提示的次序保留能写下的码，加 `"_truncated":true`，并在日志中告警（`Reconciliation`："The reconciliation's summary was cut…"）；运行照常写入，总条数仍在运行的条目数里。#702 之前的运行的摘要列出全部的码（含 0）。
- 配送费"月结算漏做"的缺省阈值 30 小时：月初 00:00 起 30 小时是 2 日 06:00，而 2 日的核对在 03:37，所以最早 3 日才报。
- 核对按 UTC 18:37 运行；按 `jabiz.fiscal-year-zone` 排的任务随该设置移动，表中的先后以 `Asia/Tokyo` 为前提。
- `AI_FEE_MONTH` 靠"上一次运行报出的差异"把超过 40 天的费用带进来：核对任务停跑超过 40 天、或上一次运行的条目超过 1,000 条而没保存这一条时，40 天以前的费用在这期间出现的差异看不到；差异一经解决（某次运行不再报出），之后对 40 天以前的费用的改动也看不到。

**月报分类**（`qb.admin.monthly`，按来源单据、是否冲正、所动科目与方向归类，每笔只归一类）：`TOPUP`、`BANK_TOPUP`、`MANUAL_TOPUP`、`GRANT`、`REFUND`、`DISPUTE`、`STRIPE_FEE`、`REWARD`、`TRANSFER_SENT`、`TRANSFER_SETTLED`、`WITHDRAWAL_PAID`、`TRANSFER_FAILED`、`TRANSFER_REVERSED`、`PAYOUT`、`PAYOUT_FAILED`、`OPERATOR_SHARE`、`OPERATOR_PAID`、`REFERRAL_REWARD`、`CASH_TOPUP`、`CASH_BANK_TOPUP`、`CASH_REFUND`、`CASH_DISPUTE`、`KUDOS_BOUGHT`、`KUDOS_SOLD`、`FEE_CHARGED`、`FEE_PAID`、`FEE_VOIDED`、`ENTRY_FEE`、`ENTRY_FEE_SETTLED`、`FEE_CREDIT_GRANTED`、`FEE_CREDIT_VOIDED`、`OPERATOR_TRANSFER_TO_DIRECT`、`PREPAYMENT_FROZEN`、`PREPAYMENT_USED`、`PREPAYMENT_RELEASED`、`DISTRIBUTION_CHARGED`、`DISTRIBUTION_DEPOSIT`、`DISTRIBUTION_RELEASED`、`FEE_CREDIT_NOTE`、`FEE_CREDIT_RECOVERED`、`EXPOSURE_CHARGED`、`EXPOSURE_DEPOSIT`（冻结与追加）、`EXPOSURE_RELEASED`、`AI_CHARGED`、`AI_CREDIT_BOUGHT`、`AI_CREDIT_USED`、`AI_CREDIT_RETURNED`、`AI_CREDIT_VOIDED`、`AUDIENCE_CHARGED`（受众规则费，引用 `fee_audience_`；F-M14b 起从 `FEE_CHARGED` 分出。**财务请注意**：比较 F-M14b 上线前后的月报时，受众规则费从 `FEE_CHARGED` 移到了这一行，两行合计不变；导出的 CSV 多一行）、`OTHER`。规则一句话：**退回与扣回不另立类，按它在账上的方向落进已有的类**——退回到预付款的是 `FEE_PAID` 的负数，预付款退回账户是 `PREPAYMENT_RELEASED`，到期赠送的作废是 `FEE_CREDIT_VOIDED`；运营商结算中对赠送额度的扣回（及其退还）是 `FEE_CREDIT_RECOVERED`（F-M12，按结算记账，不另是退回）；凭证本身是 `FEE_CREDIT_NOTE`；抵用不过账；注销收尾把凭证余额按其费用原来的付款段退回（F-M15c，借 1130 / 贷 2160、2190，来源为凭证）也是 `FEE_PAID` 的负数，退回赠送后当场的再作废照常是 `FEE_CREDIT_VOIDED`。`PREPAYMENT_USED` 不分用途（各费用的记账已按种类分行），只有 AI 费从 AI 额度付的是 `AI_CREDIT_USED`（F-M9，按引用 `fee_ai_` 分开）。AI 额度的到期分两笔：`AI_CREDIT_VOIDED` 是到期的赠送从额度回到 2190，同一时刻的作废（2190 → 5140，来源为原赠送）照常是 `FEE_CREDIT_VOIDED`；退回时原赠送已到期的部分同样落 `FEE_CREDIT_VOIDED`。归不进去的才是 `OTHER`（只应有开发期没有来源的入账）；新增一种过账时，同一个 PR 里加它的类（`backend/quizbuks/CLAUDE.md`）。

### 7.56 AI 费的预留与实测（F-M9）

收费的 AI 请求在发起时按"可能的最大费用"（含税，税向上取整）从 AI 额度中预留；作业结束时按有回答的用量收费，**至多收到预留为止**。超出部分由平台承担（`qb_ai_job.absorbed_yen`），每日核对以提示级 `AI_RESERVATION_SHORT` 列出（引用为作业编号，在作业结束的当月与下一月列出：费用被封到 0 的作业不会被月度记费收进，所以按月份而不按记费结束）。

**AI 收费的开关与每日核对**（F-M9a-2b，#702 审查）：`qb.ai.fee.enabled`（AI 收费）与 `qb.ai.site-profile.enabled`（从官网生成）在首次上线时**都关**（资金开关卡片的"AI 费"一组，`QB_SETUP` 提议为关；正式环境开着时启动检查照其他首发为关的开关警告）。打开的顺序（`launch-checklist.md`）：先在 staging 打开两者、买额度、跑真实网站的官网生成作业取 P95（见下面"定数"）；正式环境先发布三个预留参数并确认加价、汇率、分成，再发布 AI 收费，最后发布官网生成；都是受控变更，由另一位管理员发布。官网生成按 AI 额度收费，所以 AI 收费关着时从官网生成的请求一律被拒（`QB_AI_UNAVAILABLE`）：**staging 上官网生成开而 AI 收费关时，部署后从官网生成全部被拒**，先开 AI 收费或关掉官网生成。启动检查（正式环境与 staging）对"官网生成开而 AI 收费关"给警告；AI 收费开着时（不论官网生成开否），对三个预留参数中没有设置或不可用（不是从 1 起的整数，调用次数至多 4）的给警告（此时预留按作业的最坏情况，请求会比需要的更常被拒）；只是警告，改成拦截是后续项（F-M9.md）。每日核对的 AI 项：`AI_CREDIT`、`AI_FEE_MONTH`、`AI_FEE_UNBILLED`（`qb.ai.fee.unbilled-after-hours`，缺省 48）、`AI_FEE_RESERVED`、`AI_CREDIT_EXPIRED_HELD`（`qb.ai.credit.expired-held-after-hours`，缺省 48），见 §7.55；两个小时数核对按 48 至 720 取（平台的参数没有范围：提案可以超出，核对取到范围内）。`AI_FEE_MONTH` 比较最近 40 天记的 AI 费与上一次运行报出差异的费用，按费用编号找作业（索引 `qb_ai_job_fee_charge_idx`）。

**发起方的 AI 额度页与报价**（F-M9b1）：发起方在"资金 → AI 额度"（`/sponsor/money/ai`）购买（`QB_AI_CREDIT_BUY`）、退回（`QB_AI_CREDIT_RETURN`）并看明细（模板 `qb.sponsor.ai-credit*`）；页上的"可用""可退"取自只读流程 `QB_AI_CREDIT_STANDING`（与请求、退回同一算法 `AiFees.room`，不取锁，每人每小时 300 次；首页只在 AI 收费开着且设了 low-amount 时、进入首页时读一次）。三个 AI 面板在提交前调用对应的报价流程（`QB_AI_QUESTIONS_QUOTE`、`QB_AI_TRANSLATE_QUOTE`、`QB_AI_PUBLICATION_TRANSLATE_QUOTE`、`QB_SITE_PROFILE_QUOTE`，只读（不写业务数据，平台照常记操作记录）、不取锁、每人每小时 300 次），给出"本次最多"（= 请求会预留的金额）与可用额；请求在锁内重算，过时的报价只会表现为请求的 422 `QB_AI_CREDIT_SHORT`。`qb.ai.credit.low-amount`（可选的受控参数，未设即不提示）设了之后，可用低于它、且近 `qb.ai.credit.low-recent-days`（可选受控，未设为 30）天内有过收费的 AI 请求时，发起方首页的"待我处理"与 AI 额度页提示"AI 额度不足"（从不用 AI 的发起方不被提示）。

**AI 额度的退回与到期**（F-M9a-2）：发起方可随时退回 AI 额度（`QB_AI_CREDIT_RETURN`，需已验证的邮箱；先退现金、再退赠送，至多"额度 − 进行中作业的预留与未记费的含税费用 − 已到期或已作废的赠送"）。赠送到期，或在到期前被作废（点亮赠送的节点不再持有时，`LightGrants`），额度里属于它的部分不再能用于新的请求（请求时就扣除，不等每日任务）、也不能退回，由每日任务 `qb.ai-credit-expire`（每天 03:47，财年时区）作废：先记 2180 → 2190（月报 `AI_CREDIT_VOIDED`），同一时刻按原赠送再作废 2190 → 5140（`FEE_CREDIT_VOIDED`）。进行中的作业所占的部分留到月度记费先用掉，之后的一次每日任务再作废。税率未设置而有未记费的费用时，退回以 422 `QB_AI_FEE_TAX_UNSET` 拒绝，到期的项失败（任务告警）。

- **规模**：每个"额度中还有已到期或已作废的赠送"的发起方一项（模板 `qb.system.ai-credit-expire-due`，按发起方去重）；每项在发起方的 AI 锁与钱包锁下读一次额度（按批次而非按部分）并至多过两笔账。发起方的作业占着全部到期部分时，他每天都会被列出、该项什么也不作废，直到月度记费把它用掉（至多一个月）。一次运行至多 10000 项（`maxItems`），其余留到次日。项数超过 `JABIZ_ALERT_QB_AI_EXPIRE_ITEMS_MAX`（缺省 1000）时告警 `qb-ai-expire-items`（§5）：通常是大批赠送同时到期或被作废；用模板 `qb.system.ai-credit-expire-due` 看是哪些发起方，再看他们赠送的来源（`qb_fee_credit_grant.source`），必要时把一批到期日错开。

平台承担的金额不入账：按月看用模板 `qb.admin.ai-fee-monthly`（按作业结束的月份 `fee_period`：收费作业数、向发起方收的费用、平台承担 `absorbed_yen`，都是**含加价的税前日元**）；记费本身在月报的 `AI_CHARGED`、从额度付的在 `AI_CREDIT_USED`。

- **平台承担**（F-M9 b2-1，#717）：平台承担的 AI 费用有两部分，口径不同，**合计只在这里定义一次**：按作业的 `feePeriod`（作业结果被记录的月，财年时区），**平台承担合计 = `absorbedYen`（税前，含加价）＋ ⌈`unrecordedUsd` × 该作业冻结的汇率⌉（没有回答的调用的估算成本，不含加价）**，每个作业先各自取整再相加。`qb.ai-fee-monthly` 月度记费里的 `absorbedYen`（`qb.admin.ai-fee-monthly` 的"平台承担"列）**不含 `unrecordedUsd`**，而这个合计含；财务看数字只看 `qb.admin.ai-fees`（总部"AI"页的 AI 费报表，按月、发起方、运营商，`qb.admin.finance.read`：`absorbedYen`、`unrecordedUsd` 分列，`absorbedTotalYen` 是合计；`month` 必填，多个月用 `month` 加 `toMonth`，至多 12 个月，超出或格式不对没有行；只有给了 `sponsorId` 才显示该发起方现在的 AI 额度；可导出 CSV、XLSX、PDF）。总部页 `qb.admin.ai-jobs` 的内容管理员只看到是否收费与运营商，不含金额。
  - **提醒**：普通参数 `qb.ai.fee.absorbed-alert-yen`（整数日元，缺省 1000，范围 0 至 10 000 000，**0 即不提醒**，不是受控参数，经 `PARAM_SET` 改）。每日任务 `qb.ai-absorbed-check`（每天 04:17，财年时区；cron 可用 `quizbuks.ai-absorbed-check.cron` 覆盖；漏跑用 `JOB_RUN_REQUEST` 补跑）运行 `QB_AI_ABSORBED_CHECK`（`internal()`，取锁 `qb.ai-absorbed`，使两次运行不会各建一个待办），读本月与前两个月（三个月；漏跑一两个月也能补上），合计**大于**提醒值（等于不算）且该月还没有待办时，给持有 `qb.reconcile` 的财务建待办（`task.qb.ai.absorbed-high`，链接 `/qb/ai`）。**每月至多一个**：来源键 `qb.ai-absorbed:<月>`，由人关闭之后也不会再建，更早的月不再看。
  - **财务怎么做**：打开待办的链接 `/qb/ai`，在页上的“AI 费”一节（见下一条；月份选该月，必要时选发起方）看是哪些发起方与运营商、`absorbedYen` 与 `unrecordedUsd` 各占多少；与提供方（Anthropic 控制台）该月的账单对照：`unrecordedUsd` 是估算，迟到的用量只表现为差额；确认后关闭待办并记原因。多出的原因通常是预留不够（`AI_RESERVATION_SHORT`）或提供方没有回答的调用；不要用关收费开关止损。
  - **页面**（F-M9 b2-2）：平台管理系统 `/qb/ai` 的“AI 费”一节（模板 `qb.admin.ai-fees`；只有持 `qb.admin.finance.read` 的人看得到，内容管理员只看到最近请求里每个作业的收费方式与运营商，没有金额）：月份缺省为当月，可再选截止月份（合计不超过 12 个月，反向或更长的选择页面不发出请求、导出也不可用）、发起方与运营商；只选了一位发起方时多一列“当前 AI 额度”；各列照模板，“承担合计”列是模板给出的合计，页面不自己相加；CSV 与 Excel 经平台的导出（`POST /api/queries/qb.admin.ai-fees/export`）。页面上的“当月”取浏览器时钟的日本月份（F-M12 已记的取舍：平台没有给前端服务器日期的接口），月份按财年时区记在作业上，差几个小时的月界以所选月份为准。
  - **运营商看什么**：运营商管理系统“发起方”页上本运营商自己的发起方有“AI…”按钮，打开只读的小窗：该发起方的 AI 额度与本月记在本运营商名下的 AI 费和收费的请求数（模板 `qb.operator.sponsor-ai`，按点数显示，同运营商的其他页）；其他运营商的发起方没有按钮，模板也不给行。AI 费照旧是一种费用（种类 `AI`，字典 `fee-kind` 的标签为“AI 费”），平台管理系统的费用列表与运营商结算的明细按这个标签显示，页面不需要另加种类。
- **出题与翻译**：按预留的输入与输出上限、尝试次数计；可回退的模型再加回退模型全部跑一遍（提供方 `fallbacks: "default"` 只回退到一个推荐模型）；带 PDF 的请求不回退，不加这一遍。
- **官网生成**：网页读取器一次尝试至多 4 次调用（`pause_turn` 续接 3 次），第 k 次的输入为预留输入加此前的输出。三个可选的受控参数把预留压到多数情况够用：
  - `qb.ai.fee.site-profile.calls`：每次尝试计几次调用，1–4；
  - `qb.ai.fee.site-profile.pages`：按几页计输入；
  - `qb.ai.fee.site-profile.output-tokens`：每次调用的输出上限。

  未设置或超出范围时取作业自身的上限（最坏情况）。
- **价格未知**：模型的价格不在价目表中时，作业结束时这部分按 0 收费，由平台承担，只记 warn 日志（不进 `absorbed_yen`，也不出核对项）；请求时价格未知的模型直接被拒（`QB_AI_UNAVAILABLE`）。
- **定数**（打开 `qb.ai.fee.enabled` 之前，由能连库的人执行；`launch-checklist.md` 有对应的一行）：**数据来源是 staging**：在 staging 打开 AI 收费与官网生成，用测试发起方买额度，对若干真实网站跑官网生成；再在 staging 的库上用下面的 SQL 取这些已结束作业每次尝试的调用次数、页数与输出的 P95，作为上面三个参数，在正式环境经受控变更发布（先于 `qb.ai.fee.enabled`）。正式上线后可用正式环境的作业按同一 SQL 复核。

```sql
-- 已结束的官网生成作业：总用量与作业参数
SELECT ai_job_id, attempts, input_tokens, output_tokens, fallback_input_tokens, cost_usd,
       params::jsonb ->> 'reservedInputTokens' AS reserved_in, params::jsonb ->> 'maxPages' AS max_pages
FROM qb_ai_job WHERE kind = 'SITE_PROFILE' AND finished_at IS NOT NULL
ORDER BY requested_at DESC LIMIT 200;

-- 按尝试的用量（平台记录，每次调用的用量累加在其尝试上）
SELECT u.job_id, u.attempt_no, u.metric, u.quantity
FROM sys_external_job_usage u
JOIN qb_ai_job j ON j.external_job_id = u.job_id
WHERE j.kind = 'SITE_PROFILE' AND j.finished_at IS NOT NULL
ORDER BY u.job_id, u.attempt_no, u.metric;

-- 从累加值推出每次调用：webCalls 是该尝试的调用次数（每次调用记 1，a-2 起），输入与输出的累加值除以它即每次调用的平均；
-- 三个参数的 P95：calls 取 webCalls，output-tokens 取每次调用的平均输出，pages 取使 SiteProfileJob.reservedInput(pages)
-- 不低于每次调用的平均输入的最小页数。a-2 之前的尝试没有 webCalls，不计入。
WITH per_attempt AS (
    SELECT u.job_id, u.attempt_no,
           max(u.quantity) FILTER (WHERE u.metric = 'webCalls') AS calls,
           sum(u.quantity) FILTER (WHERE u.metric LIKE '%InputTokens' AND u.metric NOT LIKE 'estimated%') AS input_sum,
           sum(u.quantity) FILTER (WHERE u.metric LIKE '%OutputTokens' AND u.metric NOT LIKE 'estimated%') AS output_sum
    FROM sys_external_job_usage u
    JOIN qb_ai_job j ON j.external_job_id = u.job_id
    WHERE j.kind = 'SITE_PROFILE' AND j.finished_at IS NOT NULL
    GROUP BY u.job_id, u.attempt_no
)
SELECT percentile_cont(0.95) WITHIN GROUP (ORDER BY calls)                AS p95_calls,
       percentile_cont(0.95) WITHIN GROUP (ORDER BY input_sum / calls)    AS p95_input_per_call,
       percentile_cont(0.95) WITHIN GROUP (ORDER BY output_sum / calls)   AS p95_output_per_call,
       count(*)                                                          AS attempts
FROM per_attempt WHERE calls > 0;
```

- **待实测**：服务方文档没有说明一次请求的 `input_tokens` 是否累加服务端内部的多轮采样（动态过滤下的抓取不计入 `max_uses`）。若单次调用的输入超过 `qb.site-profile.max-pages` 对应的预留输入（约 20.5 万），在 `.pages` 的取值中体现。

### 7.57 账单的 PDF：付款来源、税与开具日（F-M13）

账单的 PDF 是**签发那一刻的快照**：发起方第一次点"账单"时才签发（`QB_FEE_INVOICE_DOCUMENT`，任务不能签发），之后永远是同一份存档字节；改开具方名称、发起方公司名、版式都不影响已签发的。重印取存档，不重新排版。

- **开具日**：账单有 `issued_on`（`jabiz.fiscal-year-zone` 的日期，迁移 V125 回填用 `Asia/Tokyo`，上线前只有测试数据）；PDF 写开具日，不再写 UTC 时刻，也不再写"状态"（它会过时）。账单号的年份仍取费用所属月份的年（12 月的月账单在次年 1 月开出，号码是上一年的）。
- **明细**：每行写种类、月份、说明、税率、金额、税、合计；说明：手工费用写理由，受众规则费、配送费、曝光费写发布名（取自费用的来源键 `<种类>:<发布>[:<月份>]`），月费不写。另有"按税率的小计"（`qb.sponsor.fee-invoice-rates`）：每个税率一行，税是各笔税之和，不重算；中途改过税率的月账单会有两行。**不写"适格请求书"字样**：财务或法务书面确认后只改消息文字（`document.qb.fee_invoice.*`）。
- **付款情况**（"截至 <开具日>"）：赠送额度、预付款（其中来自赠送额度）、现金、贷项凭证抵减、仍未付。**定义只有一处**：模板 `qb.sponsor.fee-invoice-sources`，管理员的 `qb.admin.fee-invoice-sources` 是同一段 SQL（改一处必须改两处；`InvoiceSourcesTextTest` 逐字比较两个文件头部以下的正文，`FeeAccountIT` 逐行比较结果）；它一条语句读付款行、贷项抵减与合计，恒等式 赠送额度 + 预付款 + 现金 + 贷项抵减 + 仍未付 = 合计（"其中来自赠送额度"含在预付款里）。归类：行带预付款编号的算预付款；否则子账户为赠送额度的算赠送额度；其余算现金。已作废的账单：付出的已退回，所以各项与仍未付都是 0。**仍未付取账单自己的数**（合计 − 已付额 − 贷项抵减，不低于 0，同 `QbFees.owed`），不是合计减付款行；F-M1 之前付清的旧账单没有付款行，付款行之和与已付额对不上时，赠送额度、预付款、现金三项为空（页面写"付款明细不可用"，PDF 对应行为空），只印账单自己有的数，绝不印错的数（PDF 永久存档）。**它不是运营商结算单上"赠送支付"那一行**（那一行折成税前、按累计取整、含凭证的负行，F-M12）。
- **页面**：发起方的"账单"行与总部的账单行都可展开"付款情况"，读的是**现在**的（同一个模板）；PDF 写的是开具当天的，之后的付款在页面看。发起方问"PDF 上写着未付，其实已付清"——是这个原因，不出新的 PDF（要的话另出一份是另一件事）。
- **权限**：账单 PDF 的版式与它读的全部模板（`fee-invoice-doc`、`-lines`、`-rates`、`-sources`）都只要 `qb.topup`（发起方持有）；页面的"付款情况"读的是同一个 `fee-invoice-sources`，总部读 `qb.admin.fee-invoice-sources`（`qb.admin.finance.read`）。付款明细不可用时，PDF 在"付款情况截至"一行后面写明（三语消息 `document.qb.fee_invoice.sourcesUnavailable`），该三项的数字为空。
- **作废的账单**：已有 PDF 的仍可下载原件（保留期 10 年，做账可能要）；没有 PDF 的，`QB_FEE_INVOICE_DOCUMENT` 422 `QB_FEE_INVOICE_STATE`。页面写"<日期> 已作废"，不写作废的理由（理由只给总部）。
- **升级**：迁移 V125（账单加 `issued_on`）；部署后不需要运行 `QB_SETUP`。

### 7.58 自动付账单（F-M13b）

钱到平台费账户后，发起方未付的账单由平台自己付，不需要本人操作。

- **开关**：受控参数 `qb.fee.auto-pay.enabled`，**首次上线登记为生效行、声明为关**（F-M13c 已合并，作废通知与监控都在）：`QB_SETUP` 提出 `false`（与其他提案一起发布；用首发配置时当场发布），要打开时另提 `true`。每次运行时读，没有值即关；发布为 `true` **就是打开**，所以打开前先通知有未付账单的发起方（`launch-checklist.md`）：打开后的第一个夜里（每日任务），有钱又有未付账单的发起方会被付清，并收到邮件。
- **一次付几张**：`qb.fee.auto-pay.max-invoices`（缺省 20，1–50，不是受控参数；事件链最多付这么多张，每日任务每个发起方每次最多这么多张；取值在读取时夹在 1–50 内，平台没有参数范围规则）。
- **流程**：`QB_FEE_AUTO_PAY`（`internal()`，输入发起方；链上带已付的账单号与付款号）**一次运行付一张账单、一个事务**：先取发起方的钱包锁（与手工付同一把），读未付账单（含已被贷项凭证部分抵减的，欠额 = `QbFees.owed`）与账户，按开具时刻、账单号选最早的欠款账单，调与手工付同一个子流程 `QB_FEE_SETTLE`（赠送额度先，现金后），与手工付共用"记付款"辅助方法；一分钱也付不了的什么都不写；付不完的账单变 `PARTIAL`；不碰贷项凭证，不查封禁。付清一张且还有欠款账单、链内张数未到上限时再发一次事件，下一张在自己的事务里付（只付了一部分说明账户已用完，不再续发，等账户变多后由事件或每日任务再来）。**每日任务也每个发起方一项、走同一条链**：一个发起方最早的那张账单若一直失败，会拖住他后面的账单（失败的运行被看到、被补跑；这是已接受的取舍，换来每次触发只发一封邮件）。
- **触发**：事件 `qb.fee-account.funded`（现金充值入账含银行转账、平台费 Kudos 的赠送、运营商转入）——只为快，学分充值不发；其他让账户变多的途径（预付款退回、账单作废、贷项凭证的现金）与事件丢失，由每日任务 `qb.fee-auto-pay` 补（取项模板 `qb.system.fee-auto-pay-due`：开关为 `true`、有欠款账单且有可用额的发起方，**每项一个发起方，启动一条链**；cron 缺省 `0 27 2 * * *`，在 02:37 的逾期任务之前，部署时用 `QUIZBUKS_FEE_AUTO_PAY_CRON` 改）。
- **邮件**：每付一张账单，付款的同一个事务里发一个事件 `qb.fee.auto-paid`（只带发起方、账单号与付款号，不带金额），所以链走到哪、已付的账单都有事件，链中途失败也不会漏。消费者 `QB_MAIL_FEE_AUTO_PAID` 不发信，只在 `QbMailNotice`（种类 `FEE_AUTO_PAID`）上把该发起方标为"待发"；逐项任务 `qb.mail-fee-paid-due`（流程 `QB_MAIL_FEE_PAID_DUE`，内部）每 10 分钟（`quizbuks.mail.fee-paid-due-cron`，缺省 `0 */10 * * * *`）对待发的发起方各发**一封**，列出上次邮件时刻（不含）到 `现在 − 宽限`（含）之间所有的付款（`quizbuks.mail.fee-paid-window` 缺省 `PT10M`：上封邮件过了这么久才发下一封；`quizbuks.mail.fee-paid-grace` 缺省 `PT2M`：留给还没提交的付款）。区间首尾相接，每笔付款恰好在一封邮件里；链、每日任务与事件链同时跑也不漏不重，同一事件重复投递也只一封。**代价**：邮件最晚晚约 12 分钟（任务每 10 分钟一次，再加窗口与宽限，帮助里写 10–20 分钟）。宽限须长于一笔付款从记账时刻到提交的最长时间（锁等待加语句超时）；超过的付款由下一封邮件补上，不会丢。新的付款事件到来时若上一封之后没有待发的，窗口从这笔付款（减宽限）起算，所以上一封之后发起方手工付的账单不会列进来；邮件按账单重新读出本期所付与仍欠的金额，不信事件；付款行不记"自动还是手工"，所以同一区间里发起方自己手工付的也会列入，文字只写"已支付"（模板名"平台费付款通知"）；收件人被封禁或没有邮箱时不发，窗口照样往前走；部分付款时写"本期已付 / 仍欠"，不写"已全部付清"；超过 10 张账单只列前 10 行。交易类，文字属受保护的，须另一位管理员发布。
- **已注销的发起方**（F-M15 b，`MoneyClose`）：有收尾记录（`qb_sponsor_closure`，等待中或已收尾都一样）的发起方，事件路径的 `QB_FEE_AUTO_PAY` 什么也不付（结果 `NONE`），每日任务的取项模板也不含他们，`AUTO_PAY_MISSED` 也不报他们（他们由 `ERASED_*` 核对项负责）；他们的账户由收尾流程按自己的规则付清、作废赠送额度，收尾之后迟到的钱次日由收尾再付（§7.59）。**登记收尾之前到达的事件照付**，结果与收尾付的相同。
- **作废**：正在申请作废的账单照付，作废批准后按原分摊退回；发起方会先后收到"付款"与"已作废"两封邮件。
- **作废通知**（F-M13c）：作废批准后发事件 `qb.fee.invoice-voided`（载荷只带账单号），消费者 `QB_MAIL_FEE_INVOICE_VOIDED` 发 `qb.fee.invoice-voided`（交易类、受保护的文字）：写账单号与退回账户的金额（读该账单已退回的负数付款行，不信事件），**不写作废的内部理由**；过时的事件（账单不是作废状态）、被封禁与没有邮箱的收件人不发。
- **核对项**（F-M13c，`ReconChecks`）：`INVOICE_PAID_SUM`（差异：未作废账单的已付金额 + 抵用额，与它的付款明细和贷项凭证使用之和不符；F-M1 以前只有已付金额没有明细的账单不查）；`AUTO_PAY_MISSED`（需关注：开关为 `true`，账单开出已超过 `qb.fee.auto-pay.missed-after-hours`（受控，缺省 48，1–720，读取时夹在此范围内；第一次核对读的是现值，所以刚打开开关后的第一个夜里之前可能报出，付清后自行消失），而发起方账户里的钱（赠送额度的 `grantedAt`、现金批次的 `arrivedAt`）也已在账上超过这些小时——无事件到账的钱（预付款释放等）要等夜里的任务，不算漏付；每次运行至多付 `qb.fee.auto-pay.max-invoices` 张，账单特别多的发起方会在第二天继续，报出时先看这个数；现金被争议或冻结占住的部分不算可用；最近 `missed-after-hours` 小时内有付款被退回（作废退回原批次、凭证退现金）的发起方暂不报出；预付款释放、争议解除这类没有事件到账的钱可能被多报一个夜晚（付清后自行消失）；由 `qb.reconcile` 的持有人处理：先看夜间任务 `qb.fee-auto-pay` 是否运行，必要时手工付）。计划里曾定"不加阈值参数、读任务运行记录"，改为参数：应用不读平台的内部运行表（总控 2026-11-14）。

### 7.59 已注销发起方的平台费账户收尾（F-M15 b、c）

注销的发起方有平台费账户（现金或赠送钱包、赠送额度、账单、预付款、后付的费用、审核中的手工加币或平台费申请任一）时，由平台自动收尾，计划见 `docs/quizbuks/plans/impl/F-M15.md` §2、§5。

- **登记**：注销（`jabiz.account.erased`）的消费者 `qb.account-erased-money` 运行 `QB_SPONSOR_CLOSURE_REGISTER`，写一行 `QbSponsorClosure`（`WAITING`）并发 `qb.sponsor.money-close-due`。事件丢失时由每日任务 `qb.sponsor-closure-register`（03:47，`quizbuks.erasure-close.register-cron`，模板 `qb.system.money-close-unregistered`）补登，只看最近 `qb.erasure.close.register-days`（普通参数，缺省 30）天内的注销；更早的仍由核对 `ERASED_NO_CLOSURE` 报出，可调大参数后由任务补登。第 0 步只撤回在注销的个人信息清除（`ERASURE_PURGE`，随注销事件运行一次）完成之前提出的申请：清除会覆盖当时所有指向该发起方的行的理由，审批就落不了；清除完成之后财务提出的照常审批；清除尚未运行时审核中的全部撤回。清除未完成期间，对该发起方提出平台费申请会被拒（422 `QB_FEE_ERASURE_PENDING`；手工加币本来就因入驻已抹除而被拒）：先查明并修好清除（任务与事件 `jabiz.account.erased` 的投递），完成后再提。收尾提前开出的未来月份账单按其账期的年度取号（与普通月账单相同），开具日可能在前一年。
- **收尾** `QB_SPONSOR_MONEY_CLOSE`（事件 `qb.sponsor-money-close` 与每日任务 `qb.sponsor-money-close`，03:53，`quizbuks.erasure-close.cron`，每次至多 `quizbuks.erasure-close.max-items` 项）：撤回审核中的手工加币与平台费申请（`ended_code = ERASED`；手工加币另给财务待办 `qb.erasure-close.withdrawn`，钱怎么处理由财务与发起方另行联系）→ 取消该发起方仍未结束的 AI 作业（F-M15c，见下一条；不看开关）→ 开关 `qb.erasure.close.enabled` 关着即停（`SWITCH_OFF`）→ 仍有一次取消不完的 AI 作业即等（`AI_JOBS_OPEN`）→ 有 AI 额度时先取 `qb.ai:<发起方>`、再取钱包锁（F-M9 的锁序），**AI 额度整笔退回并关闭**（F-M15c，`QB_AI_CREDIT_GIVE_BACK` 种类 `CLOSE`：现金回现金笔、赠送回原笔，原笔已到期或作废的当场作废；预付款 `RELEASED`、原因 `ERASED`，额度变动记一行 `CLOSE`；月报 `AI_CREDIT_RETURNED`，当场作废的 `FEE_CREDIT_VOIDED`。注销时作业行已随抹除删除，没记费的 AI 用量不收，所以不等作业）→ 有未关闭的预付款即等（`DEPOSIT_OPEN`，预付款由结束与释放的任务退回）→ 后付的未开账单按月开出（含当月）→ **贷项凭证的余额先抵未付账单**（F-M15c，按凭证与账单的先后，同 F-M7 的抵用；付清的账单关闭逾期待办）→ 付款：F-M13 的单项 `QB_FEE_AUTO_PAY_ITEM`（经 `QB_FEE_SETTLE`，先赠送后现金），按开具先后、每次至多 `qb.fee.auto-pay.max-invoices` 张；由收尾自己的开关决定，不看 `qb.fee.auto-pay.enabled` → 仍有欠费且还有钱可付（张数超过上限）即等下次（`TO_PAY`，每日任务再取）；否则完成（`CLOSED`，仍欠即原因 `FEE_OWED`；要作废的笔数多于一次能读的即作废读到的、留在 `WAITING` 等次日），作废未到期的赠送额度（借 2190 / 贷 5140，`QB_FEE_CREDIT_VOID_LOT`），**贷项凭证还有余额的按其费用原来的付款段退回**（F-M15c，`QB_FEE_CREDIT_NOTE_GIVE_BACK`，与 F-M7 的退回一致；每张凭证一笔：借 1130 / 贷 2160（现金部分）、2190（赠送部分），来源为凭证，月报 `FEE_PAID` 的负数）：现金部分回到原现金笔（负的分摊行），赠送部分回到原赠送并**当场再作废**（借 2190 / 贷 5140，来源为原赠送，`FEE_CREDIT_VOIDED`）；超出原付款段的部分（如付费之前已开的凭证）记为一笔新的现金（来源 `OTHER`、来源单据为凭证）；一笔费用（连同其账单与其他凭证）的付款段超过 1000 行时退回拒绝（`More payment parts than are read` / `More credit notes on the fee than are read`），与收尾同一事务，整个收尾每天回滚，由 `ERASED_CLOSE_OPEN` 与超期待办发现：此时财务看收尾页与任务日志认出是哪张凭证，报开发；开发核对该费用的付款段后再定办法，不在数据库里改行、不临时调高上限（评审 L-c）；凭证的抵用记一行指向该过账（`back_transaction_id`）而不是账单，凭证列表分列"已用"（抵账单）与"注销时退回"。现金余额不退回，留在账户（法务说明见上线检查清单）。
- **AI 作业**（F-M15c）：注销时 QuizBuks 自己的 AI 作业行随抹除删除，`QB_SPONSOR_ERASED`（注销事件，所有被注销的账户）以 `QB_AI_JOBS_ERASED_CANCEL` 取消平台上该发起方仍未结束的作业（模板 `qb.system.erased-ai-jobs`：题目、封面、翻译、官网草稿四种，按请求人；排除有成功或不可重试失败的、尝试已用完的；不按时间，因为开关 `qb.ai.enabled` 关着时排队的作业可以等任意久），收尾每次运行再做一遍。被取消的作业的结局流程找不到作业行，不记费。一次至多读 1000 个（`ErasedAiJobs.MAX_JOBS`），按平台的作业序号从新到旧；读满时收尾停在 `AI_JOBS_OPEN`、不关闭 AI 额度，把这一批中最小的序号记在收尾记录的 `ai_jobs_before_seq`，下次只读它以下的（游标，所以被取消过、仍被读到的作业不会让收尾一直等）；读不满即记 0，向下的读取结束（`QB_SPONSOR_ERASED` 照旧从最新的读起）。第一次读取时见到的最新作业序号记在 `ai_jobs_seen_seq`（V133）：向下读完之后、收尾 `CLOSED` 之前，每次运行再按从旧到新读它以上的作业（每次至多 1000 个，读到的最新的即新的位置），取消在注销与第一次读取之间开始的作业（评审 L-a）；`CLOSED` 之后不再读。游标之上读到的作业在那一次运行中已全部取消，所以不必从头再查；平台管理系统的外部作业页仍见到该发起方未结束的作业时，以平台的 `EXTERNAL_JOB_CANCEL` 逐个取消，之后收尾照常。**已知的空隙**（评审 L6）：从 `ACCOUNT_ERASE` 提交到异步的 `QB_SPONSOR_ERASED` 运行之间，若 `qb.ai.enabled` 开着，排队中的作业可能以尚未清除的输入调用提供方一次（之后不记费：作业行已删除）；处理器不能读数据库，收紧要平台支持（如抹除时取消请求人的作业）。作业若在清除个人信息之后才运行（输入已被改成 `{"erased": true}`），处理器当即以 `QB_AI_INPUT_ERASED` 失败，不调用提供方。
- **完成后又进账**（迟到的充值、作废账单退回现金）：每日任务把 `CLOSED` + `FEE_OWED` 且现金钱包可用（余额 − 争议冻结）大于 0 的再跑一次，付到欠费上。
- **完成后又记了后付费用**：记到一个还没开账单的月份（自己的月份已开即从当月起、跳过所有已开账单的月份），每日任务把有未开账单的后付费用的 `CLOSED` 收尾再跑一次，开出并付；在此之前 `ERASED_FEE_OWED` 已把它算进欠额。这一支不看开关与未关闭的预付款：开关关着或还有发布的预付款时，该发起方每天被取出、空跑一次（`SWITCH_OFF` / `DEPOSIT_OPEN`），不出错，也不改收尾的状态，属预期。
- **完成后又开了贷项凭证**（F-M15c；如注销时结束的发布，受众规则费的退回在之后判定）：每日任务把有贷项余额的 `CLOSED` 收尾再跑一次，先抵未付账单，余下按原付款段退回（同上）。
- **慢了**：注销后 `qb.erasure.close.alert-days`（普通参数，缺省 3；须是 1～60 的整数，否则当即提醒）天仍未完成，给财务一次待办 `qb.erasure-close.slow`（标题写明原因，完成时关闭）；同时每日核对报 `ERASED_CLOSE_OPEN`。按原因处理：`SWITCH_OFF` 由财务与另一位管理员经受控变更打开开关；`DEPOSIT_OPEN` 看该发起方的预付款为何未释放（§7.47、§7.48、§7.54）；`AI_JOBS_OPEN` 见上面"AI 作业"（AI 额度不会让收尾停下：F-M15c 起它在等预付款之前就被关闭）；没有原因的看任务 `qb.sponsor-money-close` 的失败，修好后用 `JOB_RUN_REQUEST` 补跑。
- **欠费**：已注销发起方的过期账单不再变为 `OVERDUE`、不发提醒、不建逾期待办；财务看核对的提示 `ERASED_FEE_OWED`，决定是否以平台费申请（`QB_FEE_REQUEST`，种类 `CREDIT_NOTE`，四眼）免除。
- **页面**：平台管理系统"QuizBuks 财务 → 注销收尾"（`/qb/finance/money-closures`，模板 `qb.admin.money-closures`，`qb.admin.finance.read`，只读，可导出 CSV / Excel；筛选未完成、已完成但仍欠费、超期、全部）；发起方详情页另有"注销后的收尾"一块（状态、原因与各项金额，模板 `qb.admin.money-closure-amounts`：删除后用赠送与现金付了多少、作废了多少、仍欠多少、留下多少现金，按付款分摊、额度明细与账本汇总）。
- **管理员安排注销前先看钱**：管理员安排的注销不显示注销前的提示；安排之前先在发起方详情看平台费账户、账单、预付款与在途的充值，必要时先联系本人。运营商成员（含负责人）持受保护的权限，平台拒绝其注销：总部先撤掉其角色、换人，之后才能注销；运营商的钱属于运营商，不受影响。
- **封禁时的钱**（不经收尾）：平台费账户的现金冻结（不能充值、提现），不没收；赠送额度不再发放、本人不能使用、照原有效期到期；暂停的发布到结束后照常结算，预付款按原分摊退回；未付的平台费照常计入、账单照常到期，到期提醒不寄给被封禁者；学者的学分保留。帮助"账户被暂停时，我的钱怎么办？"（`help/fee-account.md`）是客服口径。
- **账单 PDF**：注销前开出的账单 PDF 在保留期内保留公司名；注销后才开出的账单没有收件方名称（个人信息已抹除），编号、日期、金额照常存档（上线检查清单有财务与法务的确认项）。
- **与运营商分成（F-M12）的关系**：收尾中用来付欠费的赠送额度照 F-M12 从运营商分成里扣回，作废的部分由平台承担、不扣运营商；赠送额度最后才作废，所以冻结在预付款里的部分退回后也先付欠费，扣回因此多于"先作废"的做法。
- **核对**：`ERASED_GIFT_LEFT`、`ERASED_CLOSE_OPEN`、`ERASED_FEE_OWED`、`ERASED_NO_CLOSURE`（模板 `qb.system.recon-erased`，见 §7.55 的总表）；收尾中的每一笔仍经 `FEE_CREDIT`、`FEE_CREDIT_PROMOTION`、`FEE_PAYMENTS`、`FEES_RECEIVABLE` 核对；F-M15c 的两种不另设核对项：AI 额度的关闭由 `PREPAYMENTS`、`CASH_LOTS`、`FEE_CREDIT` 覆盖（与退回同一段写法），贷项余额的退回由 `CASH_LOTS`（回到的现金笔）、`FEE_CREDIT` 与 `FEE_CREDIT_PROMOTION`（回到并再作废的赠送）、`FEE_PAYMENTS`（凭证的负分摊对上 2160 / 2190 的过账）、`FEES_RECEIVABLE` 与 `CREDIT_NOTE_*`（凭证余额 = 合计 − 退回 − 抵用，退回算作一次抵用）覆盖；任务失败由平台的任务告警覆盖，不加新告警。

### 7.60 运营商结算：不分成与扣回（F-M12）

§7.13 "月结算"的细节。设计见 `plans/impl/F-M12.md`；结算单上每一行的意思见帮助 `help/operator-settlement.md`。

- **切换点**：每个运营商从它最后一张旧做法的结算（部署本项之前签发的）所覆盖的期间之后起按新做法结算，写在新结算的"覆盖起点"（`coveredFrom`）上；之前的月份、旧结算单与旧分录都不动，旧费用上用过的赠送额度不追溯扣回。部署后才建的运营商从第一笔费用算起。
- **每笔费用恰好算一次**：每次结算算入"期间不晚于结算月、还没有被算过"的费用，每笔写一行明细（`CHARGE`）；期间早于结算月的（如次月才记的配送费 `final` 行）照常算入并标"迟到"，按结算月的比例分成。之后才作废的账单在作废后的第一次结算写一行 `VOID`，按原来那次结算的比例扣回。费用上没有运营商的不算入，由核对报出（`OPERATOR_CHARGE_NO_OPERATOR`）。
- **哪些种类分成**：受控参数 `qb.operator.share.kinds`（缺省 `MONTHLY,MANUAL,AUDIENCE,DISTRIBUTION,EXPOSURE`，不含 `AI`）。不在清单里的种类也写明细，但不进分成基数；把一个种类加进清单只影响以后的费用。
- **赠送额度**：用赠送额度付的部分按来源由受控参数 `qb.operator.gift.treatment.<来源>` 决定：`PLATFORM`（平台承担：那部分不分成、不扣回；缺省为手工追加与点亮）或 `OPERATOR`（运营商承担：照常分成，再从分成中扣回含税的赠送额；缺省为入驻赠送与认证补发）。扣回的比例 `qb.operator.credit-recovery.rate`（缺省 1）；不在基数里的费用（如 AI）上用掉的赠送缺省不扣回（`qb.operator.gift.recover-outside-base`）。同一次结算中算入的费用与它的赠送成对相抵；费用先结算、赠送后付（后付账单晚付、贷项凭证退回）的，在付的那个月按原结算的比例带符号扣除或还给运营商。
- **扣回与结转**：先扣固定费、获客费用、贷项凭证、赠送与作废的扣除和上月结转，余下的分成再扣回赠送；不够扣的赠送单独结转到下月（与获客费用的结转分开两列）。赠送退回多于本月用掉的，差额还给运营商。结算从不使应付为负，也不向运营商追现金。
- **合同结束**：停用的运营商仍照常结算（不收固定费）；到最后一次结算仍结转着要扣回的赠送，不追缴：核对给出提示 `OPERATOR_GIFT_CARRY_OPEN`，由财务与运营商商定，系统不再自动扣。
- **就绪与期限**：一个月要等它的前一步都完成才结算：配送费与曝光费已结算该月（或 `final`），后付费用已有月账单。最多等到月末之后 `qb.operator.settlement.readiness-max-days` 天（缺省 5），过了期限照结，没到的费用下次作为"迟到"算入，不丢。上个月没结算的不会越过它先结下一个月。要立即放行，把天数改小（受控变更，另一位管理员发布；0 即当天照结）。
- **补跑**：漏跑或失败的时刻用 `JOB_RUN_REQUEST`（`job.run`，带原因），补跑 `qb.operator-settlement` 当天的计划时刻即可（取的是最早未结算的月份，不论哪天跑）；补跑不绕过就绪条件。不改 cron、不重启。
- **行数上限**：一次结算至多 20 000 行明细（部署设置 `quizbuks.operator-settlement.max-lines`）；放不下的费用留给下一次，按被留下那个月的比例与设置算入，钱只是推迟。连续两个月被截或最旧的未算入费用超过一个月，财务（`qb.reconcile`）收到待办；通常是某个运营商一个月的费用异常多，先查清来源。
- **分录**（每次结算至多两笔，来源都是这张结算）：分成：借 5130 分成 / 贷 2140 扣回赠送之前的应付 / 贷 4110 回收的成本（固定费、获客费用、贷项凭证、赠送与作废的扣除；为负时借 4110，即还给运营商）；扣回：借 2140 / 贷 5140 扣回额（还给运营商时反向，先抵掉的成本结转记贷 4110）。两笔合起来 2140 的净贷方 = 结算单的应付。
- **5130 与 4110 的往返（已知取舍）**：赠送与作废的扣除、贷项凭证的扣减从运营商的分成中扣回，现在记贷 4110（还给运营商时借 4110），所以损益表上 5130 与 4110 各自多出（或少了）同一数额，净额正确。月报在"运营商分成"处注明；要不要拆开由财务以后决定（`launch-checklist.md` 的财务确认）。
- **核对差异的处理**（每日核对，模板 `qb.system.recon-operator-settlement`，只核切换点之后）：
  - `OPERATOR_SETTLEMENT_WAITING`：某运营商最早未结算的月份过了起算点之后 `qb.operator.settlement.waiting-after-hours` 小时（缺省 48）仍没有结算。起算点：在等某一步时为期限（月末 + 等待天数），什么都不等时为月末与就绪时刻中较晚的一个（不晚于期限）。引用 `<月>:<步骤>` 说明它在等什么：`DISTRIBUTION` / `EXPOSURE` 去查该运营商发布的配送费或曝光费结算，`INVOICE` 去查后付费用的月账单任务；没有步骤只有月份时是结算任务本身失败，看任务记录与待办，修好后补跑。这一项会拦住分录导出，到结算完成为止。
  - `OPERATOR_SETTLEMENT_COVERAGE`：`<月>:<列>` 是结算单上的一列与它的明细不符（结算写错，交开发查）；`fee:<期间>` 是应当已被两次结算算入而没有明细的费用；`gift:<月>` 是应当已被两次结算算入而没有明细的赠送付款。后两种先看该运营商的结算是否连续被截（行数上限的待办），否则交开发查。
  - `GIFT_RECOVERY`：`recovered` 是结算上的扣回合计与来源为结算的 5140 净贷方不符（按 5140 核，不按 2140：还给运营商时先抵的成本记 4110）；`<月>` 是该月应扣 ≠ 实扣 + 结转出 − 结转入；`<月>:carried` 是本月结转入 ≠ 上月结转出。都交开发查，不手工改分录。
  - `OPERATOR_CHARGE_NO_OPERATOR`：费用上没有运营商（按发起方、期间），从各运营商最早的切换点起都算，不看发起方现在归哪个运营商（改派不会让它消失）；处理同上"怎么消除"：先由财务作废它的账单（四眼，`QB_FEE_REQUEST` 种类 `VOID`）；已开过贷项凭证、不能作废的才交开发；不手工补。
- **等待中的结算**（平台管理系统「运营商结算」，财务）：每个运营商最早未结算的月份与它在等的步骤，全部列出、不截断。当前月份按服务器的时钟与 `jabiz.fiscal-year-zone` 算（流程 `QB_OPERATOR_SETTLEMENTS_WAITING`，不由浏览器给出）；步骤为空写"等每日结算任务运行"。
- **数据库的 JIT 关闭**（#701 复核 M-1，总控 2026-11-14 的决定）：应用的连接带 `jit=off`（`application.yml` 的 `spring.r2dbc.properties.options`，测试配置相同）。原因：每日核对的运营商结算一项，查询本身约 1.2 s，PostgreSQL 为它的计划做 JIT 编译另花约 10 s（估算成本超过 `jit_inline_above_cost` 与 `jit_optimize_above_cost`），超过 5 s 的查询时限；关掉后分析过的库上 1.2 s。请求路径上的查询都短，JIT 没有好处。Flyway 的 JDBC 连接不在请求路径上，照服务器的设置。
  - **怎样确认生效**：CI 的 `AppConnectionsIT` 在应用的连接上执行 `SHOW jit`，必须为 `off`。部署上，环境变量 `SPRING_R2DBC_PROPERTIES_OPTIONS` 不得覆盖它；数据库开着 `pg_stat_statements` 时，应用的语句 `jit_functions` 为 0。用 `psql` 直接连库看到的 `SHOW jit` 是那个会话自己的设置，不代表应用的连接。
- **升级**：迁移 V129（费用按运营商与月份、赠送额度付款按付款时间的两个索引，`CONCURRENTLY` 建、不挡写入，同 V127；建到一半失败留下的 INVALID 索引按 V129 的注释处理）；部署后不需要运行 `QB_SETUP`。
  - `OPERATOR_GIFT_CARRY_OPEN`（提示）：见上"合同结束"。

### 7.61 学者的头像照片（Q114b）

- **是什么**：学者在"编辑资料 → 更换头像"中可以用自己的照片（`QB_AVATAR_SET`，文件策略 `qb.taker-avatar`：JPEG / PNG ≤ 2 MB，平台重新编码、去掉 EXIF 与 GPS）。只有本人看得到；换下或移除的照片当即删除，删除账号后由平台的文件清扫删除（`docs/quizbuks/plans/impl/Q114.md`）。
- **开关**：受控参数 `qb.avatar.photo.enabled`（缺省与首次上线都是 `false`，`QB_SETUP` 提出，另一位管理员发布）。**提到头像照片的隐私政策新版本（`docs/quizbuks/legal/` 第2条"学者"的个人资料一行）生效之后才打开**：一位管理员以 `CONTROL_CHANGE_PROPOSE` 提出 `true`，另一位发布。关着时"上传照片"不出现，服务器拒绝新选照片（422 `QB_AVATAR_PHOTO_DISABLED`）；已选的照片照常显示、可以移除，关掉不会删除它们。
- **部署**：迁移 `V136` 给 `qb_taker_avatar` 加 `photo` 列并换检查约束；部署后运行一次 `QB_SETUP` 提出开关（另一位管理员发布 `false` 的提案即可）。没有任务、告警或核对项。
- **学者说照片不见了**：多半是换了预设或首字（照片随即删除），或照片读不出来时页面改显示首字；平台管理系统的数据浏览 `QbTakerAvatar` 里看得到种类与文件编号，看不到照片本身。

### 7.62 发起方的多张知识结构图（Q118a1）

`docs/quizbuks/plans/Q118-multiple-trees.md`。

- **上限**：普通参数 `qb.tree.sponsor.max-trees`，缺省 10（以前 1）。`QB_SETUP` 不改已建立的值：已有的安装在平台管理系统的参数中把它改成 10 一次（`PARAM_SET`），对之后的新建立即生效。到上限时新建报 422 `QB_TREE_LIMIT`；调低不影响已有的图。
- **跨图引用**：发起方图的条件只引用本图的节点。保存或提交草稿时，新加的跨图引用报 `QB_TREE_OTHER_GRAPH`（与其他问题一起按节点列出），草稿不能提交；已生效版本中原有的引用（引用学者平台图的节点）照旧有效，沿用到新版本也可以。不迁移、不告警；发起方问起时，说明改成本图的节点（Q118a2 之后可改成"有成就"）。平台模板与运营商副本的引用规则不变。
- **页面**：发起方页面的条件编辑器只列本图的节点；原有的跨图引用照旧显示名称（"…（平台的图 …）"）并可删除。
- **成就目录**（Q118a2-1）：每个发起方的成就在普通表 `qb_achievement`，只经 `QB_ACHIEVEMENT_SAVE` / `QB_ACHIEVEMENT_RETIRE`（发起方本人）写入，数量上限是普通参数 `qb.achievement.sponsor.max`（缺省 100，`QB_SETUP` 新建；已有的安装执行一次 `QB_SETUP` 即补上）。停用的成就不再能被新版本选用，已点亮的照旧有效。发起方图的节点选了成就，证书名称就是成就的名称；只有证书名称、没有成就的旧节点照旧签发证书。客服按发起方查目录读默认数据视图 `QbAchievement`（`qb.admin.trees.read`）。

- **按答题记录得到的成就**（Q118d，`docs/quizbuks/plans/impl/Q118d.md`）：成就可带一条规则（答完、合格、满分、平均得分率（至少 M 次）、学分，可限一张图与一个起始时刻），只经 `QB_ACHIEVEMENT_SAVE` 设定（`QB_ACHIEVEMENT_RULE_INVALID` / `QB_ACHIEVEMENT_RULE_TREE`）。"有成就" = 有一条没有撤销的得到记录（只追加的 `qb_achievement_award_version`，来源 `NODE` 或 `RECORD`；撤销 `qb_achievement_award_revocation_version`）；节点颁发的照旧在点亮时当即写入，按记录的由 `QB_ACHIEVEMENT_EVALUATE`（`internal()`，锁同 `QB_TREE_EVALUATE`）写入：每分钟的逐项任务 `qb.achievement-records`（取前 5 分钟有答题或奖励变化、其主人有规则的人）与每天 04:23 UTC 的 `qb.achievement-records-daily`（全部，补上失败或停机错过的），撤销点亮后经事件 `qb.achievement.recheck` 重算。每次从答题记录重算，累计表 `qb_achievement_tally` 只是页面读进度的缓存，重跑不会重复得到。按记录得到的成就另有证书（`qb_certificate.source = RECORD`，一次得到一张）。每日核对的 `AWARD_MISSING`：颁发成就的点亮没有得到记录（每分钟的任务一直失败）：查 `QB_ACHIEVEMENT_EVALUATE` 的失败记录，修好后等下一次每日任务。任务失败由平台的 `jabiz-job-failed` 覆盖，不另加告警规则。
- **撤销成就与"现在就判断"**（Q118d-2，`docs/quizbuks/plans/impl/Q118d-2.md`）：撤销某人得到的成就只经 `QB_ACHIEVEMENT_REVOKE`（权限同撤销点亮 `qb.tree.lit.revoke`，四眼：审批规则 `qb.achievement.revoke.review`，审批人须是另一位成员），批准后由 `QB_ACHIEVEMENT_REVOKE_APPROVAL_RESULT` 写入 `kind = MANUAL` 的撤销：此人永远不能再得到这个成就（每分钟、每日的判断与点亮都跳过），没有解除的途径；随点亮撤销的记 `kind = LIT`（旧行没有 `kind`，同 `LIT`）。名单见模板 `qb.admin.achievement-awards` / `qb.operator.achievement-awards`。发起方改了规则后可 `QB_ACHIEVEMENT_REAWARD`（"现在就判断"）：登记一次 `qb_achievement_reaward`（`RUNNING`，一个成就同时一次），由每分钟的逐项任务 `qb.achievement-reaward` 逐人判断（只判断申请之前答过题的人，`qb_achievement_reaward_item` 一人一行，重跑不重复），全部判断完时同一任务结束它（`DONE`，判断与得到的人数）并通知发起方。每日核对的 `REAWARD_STUCK`：一次判断开始一天后仍未结束（任务一直失败）：查 `QB_ACHIEVEMENT_REAWARD_ITEM` 的失败记录。

### 7.63 发起方的自定义项目（Q119d）

`docs/quizbuks/plans/impl/Q119d.md`。

- **部署**：迁移 `V140` 建普通表 `qb_sponsor_criterion`（项目）与 `qb_sponsor_criterion_stat`（每日人数），并把 `qb_profile_attribute`、`qb_publication_criterion` 的 `criterion_key` 放宽到 40 字符（只放宽 varchar，不重写表与索引）。部署后执行一次 `QB_SETUP`：新建普通参数 `qb.criterion.custom.max`（每个发起方的项目数，缺省 10）。没有新的环境变量与权限。
- **是什么**：发起方自己写的问题（单选、多选或填一个数），学者在资料里给这个发起方答一次，只用于"谁能看、谁能答"。每个项目有自己的键（`c-` 加 32 位十六进制），学者的回答与发布的条件仍是 `qb_profile_attribute` / `qb_publication_criterion` 的普通行，匹配的定义不变（`AudienceMatch` 与三处模板）。
- **改动的限制**：有人答过的项目只能加选项、改文字，不能删选项（422 `QB_CRITERION_OPTION_IN_USE`）；数字题的上下限在新建时定下。停用（`QB_SPONSOR_CRITERION_DISABLE`）后不能选入新发布、学者不能再答；已提交的发布照冻结的条件判断，学者的答案保留。发起方问"怎么改问题的意思"：新建一个项目。
- **人数**：发起方看不到谁答了什么。分布来自每日任务 `qb.criterion-stats`（UTC 18:41，逐项，每个发起方一项 `QB_CRITERION_STATS_REFRESH`，只取 `qb.criteria:<发起方>` 锁），少于 5 的格子为空；按条件的人数（`QB_AUDIENCE_COUNT` 的 `steps`）与总数一样取整到 10、不足 20 不给数。任务失败由平台的任务告警覆盖；补跑用 `JOB_RUN_REQUEST`。
- **计费**：每个自定义项目一条、各自计费、合计（与性别、年龄等规则一样，Q47c）。平台管理系统「受众规则」中多出一行 `custom`，管所有自定义项目的开放与是否计费；运营商价目表里 `custom` 是"自定义项目（每条）"的日价（没设即 0），一个发布用了 3 个即 3 × 日价 × 天数。发起方问"为什么收了三份"：费用一节与收据逐条列出每个项目。
- **学者的回答**：每人所有发起方合计至多 900 行（`QB_CRITERION_ANSWERS_TOO_MANY`），以保证开始答题时一次读到全部。删除学者账号时随资料删除；删除发起方账号时删除其项目与人数（学者的回答随学者自己的账号）。
- **学者在哪里答**（App）：首页最上面一行"回答<发起方>的 N 个问题"（只在某个进行中的发布只因没答而看不到时出现，`qb.app.feed` 的 `prompts`）、发起方主页"知识问答"标签上的一行、"关于我"下的"给发起方的回答"（模板 `qb.app.criterion-sponsors`）；都去 `/taker/questions/s/<主页名>` 或 `/taker/questions/p/<发布>`（学者看不到发起方的编号）。开始答题时不拦着问。学者问"为什么首页让我答问题"：答案只用来决定能看到它的哪些知识问答，发起方看不到；不想答可以不答。

### 7.64 成为学者、成为发起方（Q123a）

平台图（㊸）上两个节点是"门槛"：点亮「成为学者」才是正式学者，点亮「成为发起方」才能在 App 中申请成为发起方。

- **成为学者的门槛**：受控参数 `qb.tree.gate.scholar-node`（值 `<图编号>/<节点编号>`，同其他门槛参数，§7.27）。**与其他门槛相反，没有这个参数 = 不启用，人人能答**（需求方 2026-12-05，Q123a 决定 Q1）；`QB_SETUP` 不建立它。发布即启用：从此新的开始若是发起方的知识问答、调用者没有点亮该节点（或点亮被撤销）即 422 `QB_NOT_SCHOLAR`；进行中的答题不受影响；门槛所在平台图上的知识问答照常能答（那就是成为学者的路）。参数写错（指不到生效的、点亮者为学者的平台图中的节点）即对所有人关闭：谁也不能开始发起方的知识问答，每日核对报 `GATE_INVALID`——**发布前先在平台管理系统的知识结构图页核对图与节点编号**。要停用就以受控变更删除参数值（发布空值）。
- **成为发起方的门槛**：Q124 起是一份门槛知识问答（受控参数 `qb.become-sponsor.publication`，见 §7.66），不再是平台图的节点。App 的"成为发起方"页（`/become-sponsor`，设置与抽屉里各有一行进入）显示它；合格后在电脑上申请。没有参数时该页只说"申请还没有开放"、不给申请按钮（2026-12-12 检查 B-02）。
- **每条路都要合格**（需求方 2026-12-13）：参数有值之后，注册守卫 `tree.SponsorApplyGuard` 在发起方入口的每条途径上都检查：App 中的加入、`/sponsor/` 的注册、它寄出的加入链接、邮件链接登录与单点登录的开户。已有账号的没合格即 403 `SIGN_UP_REFUSED`（原因 `qb.certification-required`）；**新地址**一律 403（原因 `qb.sponsor-gate-required`：先在 App 注册、挑战「成为发起方」合格，再用同一账号）。已有直营发起方行或入驻已批准的（首发配置的发起方）照旧不受限。参数写错（不是发布编号）或指向别的知识问答即对所有人关闭。没有参数时只有 App 的申请关闭，其他途径照旧（测试与首发之前的系统）。
- **首次上线**：首发配置的 `platformMap` 一节由系统建官方的平台图（点亮者为学者，`created_by` 为 `system`），配置中官方账号（运营商负责人的直营发起方）的知识问答以 `platformNode` 绑在它的节点上、照常审核上架，之后步骤 `qb:gate:scholar` / `qb:gate:referrer`（流程 `QB_FIRST_LAUNCH_GATE`，只接受这两个键与本次首发建的图）以受控变更设两个门槛参数（`qb.tree.gate.scholar-node`、`qb.tree.gate.referrer-node`）。成为发起方不再在平台图上（需求方 2026-12-13），首发不设 `qb.tree.gate.sponsor-apply-node`：「成为发起方」的知识问答写 `sponsorGate: true`（至多一份，不绑节点、没有奖励；Q124，§7.66），保存之后、提交之前由步骤 `qb:gate:sponsor`（同一流程，键 `qb.become-sponsor.publication`，值为发布编号，只接受官方运营商直营发起方的发布）设参数，因此提交时不要求奖励方式。有 `platformMap.achievements` 时，建图之前步骤 `qb:map:official-owner`（同一流程，值为默认运营商的负责人）设 `qb.achievement.official-owner`，再以他的名义逐个建成就（`qb:map:achievement:<key>`，`QB_ACHIEVEMENT_SAVE`）；节点条件中的成就代号换成它们的编号。`conditionOnly` 的成就（等级的辅助）不在 App 与发起方主页的成就列表中、不颁证书、不通知，只供节点条件读取。正式系统的首发配置没有这一节即不能执行（`platformMapMissing`）。图名、节点名、成就名与官方知识问答都要提供平台的三种语言（zh、ja、en）：名称缺一种为 `platformMapLanguages`，知识问答的版本缺一种完整的译文、发布的 `languages` 不含它或发布名没有它的译文为 `platformQuizLanguages`，都是校验失败（学者按界面语言看图与答题，缺了就会看到中文）。官方的知识问答没有奖励：绑在节点上、档位都是 0 的发布不要求奖励方式（`PublicationEditing.paysNothing`）。
- **官方知识问答的期限与重新发布**（需求方 2026-12-13）：官方知识问答是成为学者、推荐朋友、成为发起方等的关，要一直开着，所以首发配置给它们写 `endAt: max`，即开始后平台允许的最长期限（`PublishingLimits.MAX_RUNNING`，366 天；发布不能更长，也没有"不结束"）。**到期之前由官方账号（默认运营商负责人的直营发起方）在发起方页面复制每一份发布，照常审核上架**：新的发布要绑在同一个节点上，档位仍都为 0，可以开始于旧发布结束之前，两份并存不影响点亮。点亮的记录不随发布结束而消失，**已经点亮的人不受影响**；受影响的只是还没答过的人：旧的结束、新的还没上架的那段时间里，他们答不了这一关。
  - **提醒**：系统没有"发布快到期"的提醒，告警规则只看指标，而没有给出发布结束时刻的指标，所以首次上线当天要把"首次上线日 + 336 天"（结束前 30 天）记进运维日历，写明重新发布这 9 份官方知识问答。日期以平台管理系统中这些发布的结束时间为准（首发日志的 `qb:…:publication:…` 步骤也列出了它们）。每次重新发布之后，照新的结束时间再记一次。
- **官方的知识问答**：页面经模板 `qb.app.platform-gates` 找到门槛节点上此刻接受新答题的发布（"开始挑战"去那里）；没有即显示"还没有开放"。这样的发布由运营商的直营发起方绑定到平台图的节点（F-S2b1），没有奖励时页面写"这个知识问答没有奖励。"，作者行写品牌名与"官方 · 平台的技能图"。
- 一人一次照旧（"机会：每人 1 次"）；没合格的重答是另一包 Q123c。
- 答题路径：只在参数有值、新开始、卡片不在门槛的图上时锁外多读一条（节点、图与本人的点亮、撤销）；`AttemptStatementBudgetIT` 不变（它不设参数）。

### 7.65 学者区域：领奖、邀请名单的再发与退信（Q119e）

- **领奖**是一页（`/sponsor/scholars/prizes`）：等发起方处理的到店领取、现金与电子奖品在一列（`qb.sponsor.prize-queue`）。旧地址 `/scholars/prizes/cash`、`/digital` 转到 `?filter=cash|digital`。到店领取过了确认期限由任务 `qb.redemption-lapse` 照旧收走。
- **邀请名单**是学者区域的标签（`/sponsor/scholars/invitations`）。发起方可以对已寄出的一行"再发"（`QB_INVITATION_RESEND`）：距上次寄出满 24 小时、每个地址至多寄 3 次，计入每天的上限 `quizbuks.invitations.sends-per-day`。页面写"今天还能发 N 封"，上限与日期取自 SPA 入口页的值（`invitation-sends-per-day`、`fiscal-zone`，即 `jabiz.fiscal-year-zone`）。
- **退信**（Q119e-2）：发起方的邮件服务器在寄出时当场拒收收件地址（SMTP 5xx）时，平台把这封邮件记为 `REFUSED`、不再重试，并发出事件 `jabiz.mail.refused`（平台决策 D87）。邀请邮件带着邀请行的编号作来源键，订阅 `qb.invitation-bounced` 据此运行内部流程 `QB_INVITATION_BOUNCE`：还是 `SENT` 的行改为 `BOUNCED`，记下时间和平台给的原因码（`MAILBOX_UNKNOWN` / `MAILBOX_UNAVAILABLE` / `DOMAIN_UNKNOWN` / `POLICY` / `OTHER`），页面译成三语（"地址不存在"等）。其他状态的行不变（已删、已开始、已经是退回）。退回的行不能再发（`QB_INVITATION_STATE`），可以删掉；同一地址再加时是新的一行，照常计入上限。被拒收的那封照旧计入当天的上限与寄出次数，不退还；也没有不再寄送的名单（按建议先做，待需求方看过再调）。先接受、事后才寄回的退信不会出现在这里（平台不收邮件）。查原因：`sys_mail_attempt.detail` 有服务器的回答（不含地址），`sys_mail_message.source_key` 是邀请的编号。
- **只给受邀者看的发布也可以发通知**：通知只到达用账号打开过邀请的学者（名单中 `user_id` 不为空的行），人数也只算他们。

### 7.66 扫运营商的码成为发起方（Q124）

需求方 2026-12-13 的六条决定（`docs/quizbuks/plans/Q124-become-sponsor-push.md`）：

- **门槛知识问答**：受控参数 `qb.become-sponsor.publication`（发布编号；`QB_SETUP` 不建立，首发配置设，四眼修改）指的那份知识问答。它不在首页与搜索中，不要求先成为学者，**合格之前可以再挑战**（每次是新的一轮 `round`、题目重新打乱，沿用上一轮的推送码；普通发布照旧一人一次），**第一次合格即定**。第一次合格另记在 `qb_become_sponsor_pass`（每人一行，由事件 `qb.become-sponsor.passed` 的消费者 `QB_BECOME_SPONSOR_PASS_RECORD` 写入）：官方知识问答一年后重新发布、参数改指新的发布时，之前合格的人照旧可以申请，推送码的运营商照旧。
- **推送码**：每个运营商一个使用中的推送码（`qb_operator_push_code`，10 位随机字符），运营商在 O1 页以 `QB_OPERATOR_PUSH_CODE_ISSUE` 生成，也可「停用并重新生成」（旧码留下 `stopped_at`，扫旧码的人看到"链接已失效"，开始被拒 422 `QB_PUSH_CODE_STOPPED`；已经开始的那一轮照常继续）。链接 `/taker/become-sponsor?op=<码>`；二维码用短链 `/r/<码>`（`jabiz.web.redirects` 把 `/r` 转到 `/taker/r`）。扫码打开的访客由公开计数器 `qb.push-code-open` 按日计数（近似）。O1 的数字在模板 `qb.operator.recruit`。
- **归属**：开始门槛知识问答时记下推送码（`qb_attempt.push_code`），合格那一轮的码决定运营商，申请（`QB_SPONSOR_APPLY`）时写分配（`assigned_by = push:<码>`），审核交给该运营商；不是本人选的，也不存在浏览器里。已是发起方的人扫别的码不改运营商。从 App 直接进入（没有码）即新发起方的运营商（`default_for_new`）。合格之后、申请之前该运营商停用或不再接受发起方：改给平台运营商（`assigned_by = auto:push-fallback`），并以站内信通知本人（`OPERATOR_CHANGED`）。
- **赠送**：第一次合格带来平台费 Kudos，金额按合格时刻的参数（`qb.fee-credit.grant.enabled` / `.basic`）冻结，入驻通过后由 `QB_BECOME_SPONSOR_GRANT`（事件 `qb.become-sponsor.grant-due` 的消费者）经 `QB_FEE_CREDIT_GRANT` 记入，来源键与运营商手工确认的入驻赠送相同（`onboarding`，至多一笔），不计学分。事件漏掉的（批准时被封禁、之后解封；投递失败）由每日任务 `qb.become-sponsor-grant-retry`（03:41，`jabiz.fiscal-year-zone`，模板 `qb.system.become-sponsor-grants-due`）补上；任务失败由平台的 `jabiz-job-failed` 告警，错过的运行以 `JOB_RUN_REQUEST` 补跑（同一来源键不会发第二笔）。两端显示的金额都来自 `qb.app.become-sponsor-grant` / `qb.sponsor.become-sponsor-grant`。
- **手机 → 电脑**：合格页的主按钮先加入发起方入口（平台的已登录加入，守卫此时放行），再以 `QB_BECOME_SPONSOR_LINK_SEND`（每人 10 分钟至多 3 次）请求邮件 `qb.become-sponsor.open`：一次性的登录链接，30 分钟有效，指向发起方页面的申请步骤；邮件与页面都写出发起方页面的地址，说明用同一邮箱登录。邮件由消费者 `QB_MAIL_BECOME_SPONSOR` 发出，超过链接有效期的请求不再发。
- **常见问题**：扫码说"链接已失效"——码已停用，向运营商要新的；申请后运营商不是扫的那个——看分配的 `assigned_by`：`auto:push-fallback` 即合格后该运营商停用了，本人已收到站内信。

### 7.67 官方学习问答不合格可再挑战（Q126）

需求方 2026-12-13 的四条决定（`play.Retakes`，迁移 V173）：

- **范围**：发布方是官方发起方（`qb.achievement.official-owner` 指的发起方）、**没有任何奖励**的知识问答：档位最高奖励为 0、奖励方式是平台（或未设）、不收报名费、不带推荐广告、只给学者（不是发起方的挑战）、不是问卷。不按"是不是门槛问答"判断；门槛问答（§7.66）照旧可再挑战。**有奖励的问答每人一次**，官方学习问答不合格可再来。参数改指别的发起方或清空后，已经开始的会话照旧按开始时记下的轮次处理。
- **不合格只说答对几题**：不合格的那一轮不存答案与解析（`qb_attempt.result` 为空），只存答对的题数 `right_count`；结果页（`QB_ATTEMPT_RESULT`）与提交的输出不给题目、正确选项与解析，学者自己的会话数据视图也读不到（服务端不返回，不是页面隐藏）。合格后结果页与答案解析照常完整显示。
- **记录只看合格的那一轮**：不合格的轮次不计入答题记录（已答、活动、发起方记录、常答的发起方）、匹配条件"在我这里"、成就与规则预览；合格即与普通会话一样计入。发布的计数 `completions` / `passes` 照旧每轮都计（统计页的"完成人数"含不合格的轮次），题目统计没有不合格轮次的答案（不存 `result`）。
- **再挑战**：没有冷却，次数不限；在开始锁内删去不合格的那一轮、插入第 `round + 1` 轮（同一条唯一约束兜底），题目与选项按轮次重新打乱。详情页显示「再挑战」（模板 `qb.app.publication` 的 `myRetakeable`），"机会"一行写"没合格可以再挑战，次数不限"（同一模板的 `retakes`，规则即 `Retakes.retakeable`）；结果页照画板 ㉕+f。发布已结束、暂停或因别的原因不再接受新的答题时（结果的 `retakeOpen` 为 false），结果页写"这个知识问答已结束，不能再挑战了。"、只留「重看视频」，不合格的答案照旧不显示。
- **常见问题**：学者说"不合格看不到答案"——这是规则，合格后才显示解析；发起方的统计"完成人数"比答过的人多——每次再挑战都计一次完成；某份官方问答不能再挑战——看它是否有奖励、报名费或推荐广告，或发布方是否就是参数所指的官方发起方。Q126 上线之前已完成而不合格的会话没有轮次，照旧算答过、不能再挑战（上线前已显示过答案，不补；不做数据迁移：staging 在全部功能完成后重置，正式环境上线前没有数据，实际上不会有这种记录）。
- **运维**：不需要新的任务、告警或参数；部署后不需要再执行 `QB_SETUP`。语句数：再挑战的开始多出锁内删去旧一轮的几条（`AttemptStatementBudgetIT.aRetakeOfTheOfficialQuiz`），普通开始不变。

### 7.68 奖励方式与功能的开通申请（Q125）

- **七项**（学分、到店兑换、电子奖品、现金、赞助权益、提供权益、AI 出题）由发起方在「发起方资料 › 奖励方式与功能」申请，发起方所属运营商在运营商管理系统的「审核 › 开通申请」决定（权限 `qb.review.sponsor`，审批规则 `qb.sponsor-feature.review` 由 `QB_SETUP` 建立；部署后执行一次 `QB_SETUP`）。页面照画板 O2：左边排队、右边选中的一条，「开通」（现金连同每次上限）与「不通过…」（必填原因）两个按钮都经平台的 `APPROVAL_DECIDE`。平台总部在平台管理系统的同一标签只读、可按运营商筛选（模板 `qb.admin.feature-applications`，权限 `qb.admin.users.read`）。不通过须写原因，发起方在页面上看到并收到邮件，可以再申请。新发起方缺省只有 `qb.reward.default-methods` 给的（首次上线为电子奖品与到店兑换）。
- **现金的上限**：开通现金时填"每次最多"（按「开通」先存上限 `QB_SPONSOR_FEATURE_LIMIT_SET`、再批准）；没有填时按 `qb.reward.max-per-attempt`。批准绑定上限（Q125b）：存上限即以带上限的内容重新请求审核，发起方申请时的请求被取代；存了不同的上限之后，对之前那个请求的批准被拒（`APPROVAL_NOT_PENDING`），页面照常以存上限答复的请求批准。开通后改上限（Q125b2，画板 S32b / O2b，画布 1797223058-8cad，需求方 2026-12-14 确认）：发起方对已开通的现金按「申请改上限」再申请（不再勾选读过规则，可以填想改成的每次最多 `wantedCashLimit`，只供运营商参考），行仍是已开通、`changeStatus` 为审核中，排进同一队列（标「现金 · 改上限」，右边显示现在的上限与发起方想改成的）；运营商填新的上限（先填好发起方想要的数）按「改上限」（同样先存、再批准；新上限存在 `proposedCashLimit` 并绑定在审批内容中），审核期间照旧用现在的上限，批准后才换；不通过须写原因，现金照旧开着、上限不变，发起方看到原因可再申请。两种结果各有邮件（`qb.sponsor-feature.limit-changed` / `limit-rejected`）。
- **缺省就有的不能申请**（Q125b）：`qb.reward.default-methods` 或管理员的单独设定已给的方式，发起方页面显示「已开通」、没有申请按钮，服务器拒绝申请（`QB_SPONSOR_FEATURE_GRANTED`）。
- **结转**：迁移 V174 把当时已有的发起方记入 `qb_sponsor_feature_carry`（`PENDING`）。任务 `qb.sponsor-feature-carry`（每分钟）逐个运行 `QB_SPONSOR_FEATURE_CARRY`，把此刻实际可用的（缺省与单独设定给的方式、点亮门槛开通的、门槛未设而对所有人开放的学分、现金与 AI、点亮的两种权益）写成 `GRANTED` / 来源 `CARRIED`，该行改为 `DONE` 并记下条数（`carried`）。部署后一分钟内完成；在那之前旧发起方的页面暂时少列。核对：`SELECT status, count(*), sum(carried) FROM qb_sponsor_feature_carry GROUP BY status` 应只剩 `DONE`；结转的条数为 `SELECT feature, count(*) FROM qb_sponsor_feature WHERE source = 'CARRIED' GROUP BY feature`。任务失败由平台的任务告警覆盖。
- **挑战撤下**（Q125c，需求方 2026-12-13）：发起方页面没有「挑战与成就」了（旧地址 `/company/challenges`、`/company/certificates`、`/profile/challenges`、`/profile/certificates` 转到 `/company`）；发起方不再答题点亮节点，`qb.sponsor.challenge` 列入 `QbPermissions.RETIRED`（`QB_SETUP` 收回已有的授予）。发起方说找不到挑战或证书：照此答复，要用的功能在「发起方资料 › 奖励方式与功能」申请。已发的发起方证书照常可核实（核实页不变）。

### 7.69 学者看到的文字只按界面语言（三种语言第 4 包）

- **启动检查** `content.TakerTextCheck`（类别 `QUIZBUKS`，启动与 `platformCheck`）：学者能读的模板（`qb.app.*`、`qb.public.*`、`qb.me.*`）中，取自多语言来源（`I18nText` 字段、`translations` / `*Translations` 字段、有译文的原文字段如卡片的名称、发起方的公司名）的显示列只经 `qb_text(…, :__language, …)`；不读请求自带的语言参数（`:language`、`:lang`、`:languages` 等，只允许 `CAST(:x AS text) IS [NOT] NULL`）。一条问题一行：`QUIZBUKS | <模板> | <列> | <代码>: line N: …`，代码为 `PICK`（在显示列里自己打开多语言的值）、`ORIGINAL`（有译文的原文照原样显示）、`WHOLE`（整份多语言的值作显示列，三语都必填的除外）、`LANGUAGE_PARAM`。**正式模式下应用起不来**；只可能来自新代码（合并前 CI 的 `platformCheck` 就会失败）。处理：照报告把该列改为经 `qb_text`，不要加例外。
- 例外只在 `content.TakerTextExceptions`：`ALLOWED`（法律文本整份交给 App，由 `LEGAL_ORIGINAL` 的规则显示）与 `PENDING_PACKAGE_3`（第 3 包尚未改的模板，只减不增，`TakerTextCheckIT` 检查条目仍对得上、个数不超过上限）。
- 同一条规则的另两处检查不在启动时：Java 的 `TextPickingSourceTest`（业务代码不自己按语言代码取值、不按固定顺序回退，只经 `content.QbTexts`）与两个 SPA 的 `qb/text.rules.test.ts`（页面只经 `qb/text.ts`）。

### 7.70 AI 咨询（画板 SAI、B12；需求方 2026-12-18）

- **是什么**：发起方页面页头的「AI 咨询」（权限 `qb.ai-consult.use`，只给发起方角色，店员没有）。AI 一次问一个问题，问够 `qb.ai.consult.answers`（缺省 5）次后给方案。每次回答是一个 AI 作业（种类 `CONSULT`，作业类型 `qb.ai.consult`，引用 `consult:<咨询>`），**计入发起方现有的 AI 额度与 AI 限额**（与 AI 出题、翻译同一套，`QbAiUsage`、`qb.ai:<发起方>` → `qb.ai:*` 锁）；AI 没能回答（失败、被取消）**不向发起方收费**，用掉的部分记为平台的用量。AI 读帮助资料快照（发起方入口，`QbHelpMaterials`，作业的文件）、对话与发起方自己的汇总（知识问答、发布、技能树、成就，经发起方自己的模板）；不发学者的任何数据，`metadata.user_id` 是 `AiUserKeys`。
- **部署**：迁移 `V182` 建两张普通表 `qb_ai_consult`、`qb_ai_consult_message`，并放宽 `qb_ai_job` 的种类与状态检查（`CONSULT`、`ANSWERED`）。部署后运行一次 `QB_SETUP`：提出受控参数 `qb.ai.consult.enabled`（另一位管理员发布；首发配置按 `FirstLaunchSwitches` 直接生效为开），建普通参数 `qb.ai.consult.answers`（5）与 `qb.ai.consult.retention-days`（365）；给发起方补上 `qb.ai-consult.use`，给内容管理员补上 `qb.ai-consult.read`。
- **开关**：`qb.ai.consult.enabled` 不是 `true` 时请求被拒（`QB_AI_CONSULT_OFF`），平台也不领取排队的作业（`enabledBy`）；`qb.ai.enabled` 关闭时同样不可用（AI 的共同设置）。事故时同 §7.8：吊销密钥 → 四眼关闭开关 → `EXTERNAL_JOB_CANCEL`。
- **保存与删除**：对话保存 `qb.ai.consult.retention-days` 天（自开始起），由任务 `qb.ai-consult-retention`（UTC 19:33，逐项，`QB_AI_CONSULT_RETENTION`）删除；发起方删除账号时随 `PersonalDataEraser` 一并删除。
- **查看**：平台管理系统的「AI 咨询记录」（`qb.ai-consult.read`）：本周的次数与归纳、按时间的列表（模板 `qb.admin.ai-consult-week`、`qb.admin.ai-consults`，不含对话文字）；打开一段对话经 `QB_AI_CONSULT_OPEN`，操作记录即「谁、何时、哪一段」（`op_process`）。
- **招商网站访客**（画板 B11 / Ai，平台 D100 的匿名访客流程）：招商网站每页右下的「AI 咨询」与首页的一节，不登录，一轮 `qb.ai.consult.answers` 次免费回答（AI 的费用由平台负担）。流程 `QB_AI_CONSULT_VISITOR_ASK` / `_READ` 只经 `POST /api/public/processes/{流程}`，须开着 `jabiz.public.enabled` 与 `jabiz.public.visitor-processes.enabled`（QuizBuks 的 `application.yml` 缺省开，可以环境变量 `JABIZ_PUBLIC_VISITOR_PROCESSES_ENABLED=false` 关掉整条访客的路）。
  - **上限**：每个地址每小时 20 次回答、整个实例每小时 2000 次（`application.yml` 的 `jabiz.process.rate-limits`，超过 429 `RATE_LIMITED`）；全体访客一天的回答数是受控参数 `qb.ai.consult.visitor-daily`（缺省 200，按部署时区的一天；满了 422 `QB_AI_CONSULT_VISITORS_BUSY`，页面说「AI 现在有点忙」，不算在 5 次里）。参数缺少或不合格即当作 0（访客全部被拒）。同时提交的几个回答可能让当天的数略超过上限（每个回答都在自己那一轮的锁里数）。访客的作业仍计入全体每月 Token（`qb.ai.monthly-tokens`），到了即标为失败。
  - **运作**：访客的回答记下后发出事件 `qb.ai-consult.visitor-answered`，消费者 `qb.ai-consult-visitor-run` 以系统身份运行 `QB_AI_CONSULT_VISITOR_RUN` 开始作业 `qb.ai.consult-visitor`（与发起方的作业同一个处理器、同一个开关 `qb.ai.consult.enabled`，每类同时至多 20 个未结束）。作业在 `QbAiJob` 中记在 `system` 名下、不计费；平台管理系统「AI 作业」与「AI 咨询记录」照常看得到（访客的一轮没有发起方，标「访客」）。事件投递卡住时访客的回答停在「AI 正在回答」：查 `sys_outbox` 与平台的事件告警；5 分钟后页面允许「再试一次」。
  - **后来成为发起方**：同一浏览器在发起方页面登录后，页面以 `QB_AI_CONSULT_VISITOR_BECAME_SPONSOR` 把该浏览器的几轮标为 ✓（B12）。这只是统计的线索：拿到那个浏览器的随机键的任何发起方都能标。
  - **部署**：没有新迁移；运行一次 `QB_SETUP` 提出 `qb.ai.consult.visitor-daily`（重置时由首发直接发布）。

### 7.71 第一次打开的语言按所在地（需求方 2026-12-13、2026-12-26）

- **规则**：这台设备还没有记住语言（`localStorage` 没有 `jabiz.language`）时，按访客地址的国家定第一种语言；记住之后（所在地的猜测、本人在语言切换里选的、登录后账号保存的）严格按记住的，不再问所在地。国家取自 `GET /api/client/region`（平台 D74，不需登录，结果不保存）。
  - 学者 App 与发起方页面：由平台做（`@jabiz/client`，平台 D99；`main.tsx` 在第一次绘制前 `await languageReady()`，至多等 1.5 秒，等待时什么也不画、不转圈）。中国大陆（`CN`）→ 中文，日本 → 日语，其他与查不到 → 英语。带 `?ui=` 的邮件链接先于所在地。
  - 招商网站 `/biz/`：`quizbuks-web/biz/src/assets/site.js` 的 `languageOfRegion` / `guessByCountry`。只有从站外第一次打开英文页时才问；页面先隐藏（至多 1.5 秒），知道国家后直接到该语言的同一页，不出现先英文再跳转。映射与两个 App 相同。1.5 秒内没有回答即显示英文页，回答晚到（至多 10 秒）时记下来，访客还没碰页面就仍然转过去。
  - 香港、澳门、台湾（`HK`、`MO`、`TW`）→ 英语（需求方 2026-12-26 定；只有中国大陆是中文），三处一致。
  - 查不到国家（`known: false`）时不记住，下次打开再问。
- **招商网站的脚本只用 ES2017 以内的写法**（2026-12-25，太原一台手机的微信内置浏览器第一次打开是英文）：老的内置浏览器遇到一个不认识的写法（`?.`、`??`、对象展开、不带参数的 `catch`、数字分隔符、正则的后行断言）就整个脚本都不执行，所在地的跳转也就没有了，页面停在英文。`quizbuks-web/biz/test/syntax.test.ts` 把构建后的脚本按 ES2017 解析，写了更新的写法即测试失败。
- **排查"第一次打开不是我的语言"**：
  1. 请对方在同一个浏览器里打开 `/api/client/region`：`country` 是不是所在的国家。`known` 为 `false` 即地址查不到（地址库没放或过期见 §7.24；`JABIZ_TRUSTED_PROXIES` 不包括反向代理时所有人都是内网地址）。
  2. 国家是对的而语言不对：这个浏览器多半已经记住了语言（以前打开过、点过语言切换、或在这里登录过别的账号）。在页面的语言切换里选一次即可；要重现第一次打开，用无痕窗口或清掉这个站点的数据。
  3. 国家是对的、无痕窗口里仍是英文，且是较老的手机内置浏览器：看浏览器的内核版本；`/biz/` 的脚本能在 ES2017 的内核上解析，两个 App 的构建面向更新的浏览器，太老的内核打不开 App（不是语言问题）。
  4. 从中国大陆访问慢：回答可能晚于 1.5 秒，招商网站这一次先显示英文、回答到了再转；下一次打开已记住。

### 7.72 曝光视频（视频发布，Q127，需求方 2026-12-26）

一条视频加标题，没有题目也没有奖励（`docs/quizbuks/plans/impl/Q127.md`）；发起方这边叫「曝光视频」，学者这边叫「视频」。收的是曝光费（按看过的人数，每人的金额等于配送费的下限），不收配送费。照任何发布一样审核、暂停、下架；学者看够 `qb.exposure.seconds` 秒记一次「看过」（`qb_video_view`，每人每条一次）。

- **部署**：迁移 `V185` 给发布（只追加表，只加列）与卡片加列、建 `qb_video_view`；`V186` 给预付（普通表）加一列 `released_amount`。部署后运行一次 `QB_SETUP`：建下表的两个参数，`qb.video.views.max` 是受控参数，由另一位管理员发布；发布之前上限按 999,999,999。
- **看满即停**：每分钟的 `qb.video-ends`（第 30 秒）找出看过的人数 ≥ 预定人数的进行中视频发布，每个以 `QB_PUBLICATION_VIEWS_END` 结束（结束原因「预定的人数看满了」`VIEWS`，不是下架）。上报不取发布锁，所以任务运行前多出来的看过照记。任务失败由平台的任务告警覆盖；补跑用 `JOB_RUN_REQUEST`。
- **发起方自己结束**：`QB_PUBLICATION_END` 只用于视频发布（结束原因 `PUBLISHER`），进行中或已暂停时可用，结束后不能恢复。
- **没填结束日期**：上线时写成开始后 366 天；到期由 `qb.publication-tick` 照常结束。
- **参数**：

  | 参数 | 缺省 | 含义 | 改了以后 |
  |---|---|---|---|
  | `qb.video.views.max`（受控） | `1000000` | 一次发布预定人数的上限（1–999,999,999） | 只影响之后保存与提交的草稿 |
  | `qb.exposure.video.free-publishers`（受控，`QB_SETUP` 不建） | 首发：官方账号 | 曝光视频不收曝光费与受众费的发起方（用户编号，逗号分隔；空即没有） | 只影响之后提交的发布 |
  | `qb.video-view.daily-cap-per-user` | `0` | 每位学者每天（日本时间，`jabiz.fiscal-year-zone`）至多计多少条看过；`0` 即不限 | 立即生效；到上限后当天的上报答 `DAILY_CAP`、不记 |

- **曝光费**（费种与问答里的引导曝光视频相同：`EXPOSURE`，同一套预付、结算、核对与月报的类；开关同为 `qb.exposure.billing.enabled`）：提交时按 预定人数 × 运营商配送费价目的下限 + 税 冻结（`EXPOSURE` 预付），单价记在发布的 `exposureUnit`，预定人数同时是 `exposurePurchased`。**不用**运营商的曝光费价目、其范围与最少购买次数（那是引导曝光视频的）。只凭扫码或链接的曝光视频照收。结算由现有的 `qb.exposure-monthly` / `qb.exposure-final` 做：数的是 `qb_video_view` 的行，只算到预定人数，超出的照记不收；结束后的最终结算收完、其余由 `qb.prepayment-release` 退回（结束后一天内）。
  - **运营商没有配送费价目**：提交被拒 `QB_PUBLICATION_VIDEO_PRICE_MISSING`。由财务以 `QB_DISTRIBUTION_PRICE_SET` 给该运营商定价后再提交。
  - **追加人数**：`QB_VIDEO_VIEWS_TOP_UP`（报价 `QB_VIDEO_VIEWS_TOP_UP_QUOTE`），进行中或已暂停时可用；预定人数与已购一起增加，多冻结的是两个总数的差。不收曝光费的发布（提交时开关关着，或在免收名单上）只增加人数。问答的 `QB_EXPOSURE_TOP_UP` 不用于曝光视频。
  - **免收名单**：受控参数 `qb.exposure.video.free-publishers`（发起方的用户编号，逗号分隔；`QB_SETUP` 不建它）。名单上的发起方的曝光视频不冻结、不结算曝光费，按条件计费的受众费也不收；问答发布照收。首发把缺省运营商的负责人（官方账号）写进去并当场生效；以后改它走受控变更（一位提出、另一位发布），只影响之后提交的发布。
  - **快看满的提醒**：现有的 `qb.exposure-low` 也看曝光视频，邮件是 `qb.publication.viewers-low`（说的是人数；发起方可在账号里关掉）。
  - **审核期间的受众费**：按条件计费的受众费在提交时按「提交到结束」的天数冻结；上线时只收「上线到结束」的天数，审核占掉的那几天不收，留在预付里，结束后随 `qb.prepayment-release` 退回（结束后一天内）。**不是上线当场退回**（计划原写当场退回）：预付的应收额与报价明细在冻结时写定、此后不改，退回只有「撤回、未通过、审核超时、结束、账号删除」这几种原因，各带自己的分录与核对；为审核的几天另立一种「部分退回」要新增过账种类、月报的类与核对项，而这笔钱到结束时本来就由现有的释放退回。代价是这部分在发布进行期间不能另作他用。发起方在发布的费用页看到的是：冻结 N、剩余（审核那几天的部分）、已支付（按上线后的天数）；账单与收费记录上的金额同样只是上线后的天数。发起方问「审核那几天是不是也收了」时，对照该页的「已支付」与账单即可，剩余的一笔在结束后显示「已退回（发布已结束）」。
  - **预付退回后的「已支付」**：`qb_prepayment.released_amount`（V186）记下退回时还剩多少；`qb.sponsor.publication-prepayments` 的 `charged` 在退回后 = 冻结 − 退回的，之前 = 冻结 − 剩余。V186 之前已退回的行没有这个数，页面不显示「已支付」（此前页面在退回后把全额显示成已支付，是错的）。
  - **核对**：`qb.system.recon-exposure` 与 `qb.system.exposure-differences` 同样覆盖曝光视频（已结算数少于看过的、金额不符、结束后还有看过的记录）；处理办法同引导曝光视频的各项。
- **学者说看了却没记**：上报的答复说明原因。`TOO_SHORT` 没看够；`NOT_VISIBLE` 不在「谁能看」的范围里（地区、条件、未受邀、本人屏蔽了、境外视频在中国大陆）；`EXCLUDED` 是发布方本人或其店员；`NOT_LIVE` 已暂停或结束；`ALREADY` 以前记过。首页的预览与自动播放不计。
- **限流**：`QB_VIDEO_VIEW_REPORT` 每人每分钟 60 次、`QB_VIDEO_PUBLICATION_SAVE` 每人每分钟 120 次（`jabiz.process.rate-limits`）。
- **首发与重置**：首发配置里默认运营商的 `prices.distribution`（`unitFloor` 即曝光视频每人的金额）由首发照写入的值定价；没写时试运行与正式运行都警告 `videoPriceMissing`（该运营商的发起方定价之前不能提交曝光视频，官方账号不受影响）。免收名单由步骤 `qb:video:free-publishers` 写成默认运营商的负责人（官方账号）并当场生效，`qb.video.views.max` 随其他受控参数一起发布。重置之后官方账号发曝光视频没有人工步骤：不冻结、不收曝光费（`QbFirstLaunchIT`、`VideoExposureFeeIT` 的免收用例）。
- **上线当天的只读核对**（`tools/quizbuks/ops/launch-day-check.sh`）：`2.6 job qb.video-ends`（最近一天有成功的运行；新系统还没跑过时是警告）、`2.6 exposure video price`（默认运营商有配送费价目，没有即失败）、`2.6 exposure video free list`（免收名单为空时警告：官方账号的曝光视频会照收）。
- **告警**：没有新增规则。`qb.video-ends` 与结算、释放的任务失败由平台的任务告警覆盖；曝光费的金额与次数由每日核对（`qb.reconcile` 的曝光费各项）覆盖，差异走现有的 `qb_reconcile_differences` 告警。
- **保留、账号删除与封存**：`qb_video_view` 是普通表，只有编号、时刻与代码（`VideoViewRecordTest` 固定这一点），没有删除它的流程；学者或发起方的账号删除后行照旧保留（曝光费的结算数的是它），不需要抹除声明。收费的依据（`QbExposureSettlement`、`QbPrepayment`、`QbFeeCharge`）照现有的保留期。发布的新列在只追加表上（V185 只加列），随表逐行封存；`qb_prepayment.released_amount` 在普通表上。写入都经平台的写入路径，前后值在审计记录里。
- **帮助**：首发的帮助问答里，发起方的"曝光视频是什么？怎样收费？"与"平台收哪些费用？"、学者的"首页上只有视频、没有题目的帖子是什么？"（`docs/quizbuks/first-launch-sample/help/`）。上线后改单价的来源或"看过"的规则时同时改这三条。

## 8. 升级到线 1.3（S0 的迁移 V29、V30）

S0（`shopify/S0-publisher.md`）给发布、档位、卡片、会话、分析、现金 / 兑换 / 电子奖品与码池、邀请加上 `publisher_kind`（已有的行全部为 `SPONSOR`），并把普通表的 `sponsor_id` 列改名为 `publisher_id`。
五张只追加表（发布、档位、现金、兑换、电子奖品的 `*_version`）由 V29 改名、V30 改回 `sponsor_id`：它们的行已被完整性封存，封存过的列不能改名（设计 21 §2.1，S0 §10）。
迁移只有 DDL、不改写行，但旧 jar 不能在新表上运行、新 jar 不能在旧表上运行（一步到位，同 V10 的锁拆分），所以**停机升级**：

1. 停止应用（`docker compose stop app` 或服务器的 `deploy-app.sh` 之前先停旧容器）。
2. 确认 Outbox 已投递完：`SELECT count(*) FROM sys_outbox WHERE delivered_time IS NULL`（表名以平台 `db/jabiz` 为准）为 0。
   事件 `qb.publication.status` 的载荷从 `sponsorId` 改为 `publisherKind` + `publisherId`：升级前未投递的这类事件，新版本的消费者读不到发布方，**什么也不做**（最坏丢一封发布状态的通知邮件，不影响数据）；钱包事件的载荷不变。
3. 启动新 jar：Flyway 依次执行 V29 与 V30（**一起执行，不要停在 V29**：只停在 V29 时一旦封存运行，V30 之后这些块会报告被改）。V29 做 `ALTER TABLE … RENAME COLUMN`、`ADD COLUMN … DEFAULT 'SPONSOR'` 再 `DROP DEFAULT`、`CHECK`、索引改名、重建视图 `qb_publication_owner`；V30 把五张只追加表的列名改回。`qb_attempt` 很大时 `CHECK` 的校验扫一遍表，秒级。
4. 升级后运行一次 `INTEGRITY_VERIFY`（或等每日的校验）：应当完好，升级前封存的行不报告 `MODIFIED`。
5. 启动检查无新告警；待审核的发布照常（审批绑定的内容不含发布方）；平台管理系统「发布」列表多出"发布方类型"一列。
6. 不需要再执行 `QB_SETUP`（没有新参数、新权限、新科目）。

回滚：恢复升级前的备份（§2.3）并启动旧 jar；没有反向迁移。
