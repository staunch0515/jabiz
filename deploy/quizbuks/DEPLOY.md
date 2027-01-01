# QuizBuks — 部署到共用的 Docker 服务器（production 与 staging）

> **部署在线 1.3 上（2026-10-28）**：`1.3/quizbuks` → staging，`1.3/quizbuks-release` → production。线 1.2 只作备份，推送不再部署，手动运行须确认（`deploy-1.2`）。
> 1.3 迁移过的数据库不能再运行 1.2（Flyway 只向前），所以回滚只能回到 1.3 的提交；修复只做在 1.3。
> 从 1.2 切到 1.3 的一次性步骤见下文"从 1.2 切到 1.3"。

QuizBuks 是**一个镜像、一个服务**（`<APP_NAME>-app`，容器内端口 8080）：后端与三个前端（App `/`、商家后台 `/sponsor/`、管理后台 `/admin/`）都在一个 jar 中。
同一仓库、同一个镜像部署为两个互不相干的环境，各有自己的服务器目录、`.env`、数据库、数据卷与域名：

| | production | staging |
|---|---|---|
| 分支 | `1.3/quizbuks-release` | `1.3/quizbuks`（工作分支合入的线分支） |
| APP_NAME | `quizbuks` | `quizbuks-staging` |
| 域名 | `quizbuks.com` | `staging.quizbuks.com` |
| 服务器目录 | `/opt/apps/quizbuks/` | `/opt/apps/quizbuks-staging/` |
| 数据库（库与角色） | `quizbuks` | `quizbuks_staging` |
| 容器 | `quizbuks-app` | `quizbuks-staging-app` |
| 数据卷 | `quizbuks_files`、`quizbuks_secrets` | `quizbuks-staging_files`、`quizbuks-staging_secrets` |
| GitHub Environment | `quizbuks-prod` | `staging` |
| 服务器 | 自己的一台（`deploy/quizbuks/infra`，见"正式服务器"） | 共用的测试服务器 |

- 镜像：`ghcr.io/staunch0515/jabiz-quizbuks:<提交 SHA>`（`linux/amd64`），两个环境用同一个镜像，只是部署的提交不同。
- 仓库中的来源：`deploy/quizbuks/server/compose.yaml`（项目名与容器名取自 `.env` 的 `APP_NAME`）、`deploy/quizbuks/server/site.caddy.tpl`
  （占位 `__DOMAIN__`、`__APP_NAME__`、`__APP_DIR__`，由 workflow 按环境渲染）、`deploy/quizbuks/server/maintenance.html`（维护页）、
  告警规则（平台的 `docker/grafana/alerting/`、QuizBuks 的 `deploy/quizbuks/alerting/`，下文"2a"）、`.github/workflows/quizbuks-deploy.yml`。
- 服务器上每个环境的目录中：`compose.yaml`、`site.caddy`、`maintenance/maintenance.html`、`alerting/`（由 workflow 上传）、`.env`（只在服务器上手工维护，workflow 从不改它）；
  维护期间另有手工建立的 `maintenance/maintenance.lock`（见"维护模式"）。
- 网络：`proxy`（Caddy）、`db`（PostgreSQL），都是外部网络；另有本项目自己的 `telemetry`（应用与 LGTM，下文"2a"）。不对外发布端口（LGTM 的 Grafana 只绑定服务器的 `127.0.0.1`）。
- 本机开发用的 `deploy/quizbuks/compose.dev.yaml`（自带数据库）与服务器无关，部署不使用它。

**发布流程**：工作分支照常经 PR 合入 `1.3/quizbuks`，合入即部署到 staging；在 staging 上确认后，以 PR 把 `1.3/quizbuks` 合并进 `1.3/quizbuks-release`
（只合并，不变基、不拣选）。合入不部署：production 只由人启动，GitHub → Actions → **QuizBuks deploy** → Run workflow → 分支选 `1.3/quizbuks-release`、`image-tag` 留空（2026-12-31 起；第一次推送时没有等批准就部署了）。

## 一次性设置（GitHub）

1. **基础域名**：缺省为 `quizbuks.com`（staging 即 `staging.quizbuks.com`）；要用其他域名时在 Settings → Secrets and variables → Actions → Variables
   新建 `QUIZBUKS_BASE_DOMAIN`（小写、不带协议）。**服务器的 secrets**：同一页的 Secrets 中设 `SERVER_HOST`、`SERVER_USER`、`SERVER_SSH_KEY`、`SERVER_KNOWN_HOSTS`
   （staging 用仓库级或 Environment `staging` 的；**production 的四项必须都设在 Environment `quizbuks-prod` 中**），缺少任何一个时部署在第一步停止并列出缺少的名字。
   GitHub 会以仓库级的同名 secret 补上 Environment 缺少的，而仓库级的是测试服务器：所以 production 的部署另外核对——密钥与仓库级的相同、
   `SERVER_KNOWN_HOSTS` 里没有 `SERVER_HOST`，或服务器上有 `/opt/apps/quizbuks-staging`，都直接失败，不改动任何服务器。
   **品牌**：缺省为 QuizBuks；部署另一个品牌时在同一页的 Variables 中新建仓库级的 `QUIZBUKS_BRAND`（`quizbuks-web/brands/` 下的目录名）：
   镜像（消息、前端、管理后台）与上传的维护页都按它构建（Q55b，`docs/quizbuks/plans/Q54-brand-profile.md` §7）。
2. **Environments**：Settings → Environments 中的 `quizbuks-prod`（本仓库是基础库，会有几个产品，所以正式环境以产品命名，2026-12-31）与 `staging`；`quizbuks-prod` 设 Required reviewers
   与 Deployment branches（只允许 `1.3/quizbuks-release`）。`quizbuks-prod` 的 `SERVER_*` 见上一条。以前的 Environment `production` 只有备用的 1.2 线还会用到，1.3 不再使用。
3. **production 分支**：staging 部署正常之后，从 `1.3/quizbuks` 建 `1.3/quizbuks-release` 并推送（`git push origin origin/1.3/quizbuks:refs/heads/1.3/quizbuks-release`）。
   推送即第一次部署 production，所以先完成下面 production 的服务器设置。

## 合并前的门槛（GitHub 分支保护）

部署分支只接受 CI 绿的合并：Settings → Branches → Add branch ruleset（或 classic branch protection），对 `1.3/quizbuks` 与 `1.3/platform` 各建一条：

- **Require a pull request before merging**（直接推送只留给计划文档这类不跑代码的改动时也可不勾，但下面的检查照样要）。
- **Require status checks to pass before merging**，勾上 **Require branches to be up to date**，检查选这些作业（名字取自 workflow）：
  平台 `ci.yml` 的 `scope`、`build-application`、`app-paths`、`migration-order`；QuizBuks `quizbuks.yml` 的 `quizbuks-scope`、`docs`、`web`、`deploy`、`package`、`quizbuks-e2e`、`e2e (first launch)`、`local-demo`（`quizbuks-e2e` 是各分片与首发用例的汇总，分片名带 `(1/6)` 或 `(1/1)`，不用选；不选平台的 `e2e`：它在应用分支上总是跳过，而两个同名的检查会让自动合并不动作）。
- `1.3/quizbuks-release` 只由 `1.3/quizbuks` 合并进来（上文第 3 步），同样勾 Require status checks。

红的不合：CI 失败的 PR 先修到绿再合（修法与本机复现：`README.md` "本机 e2e"）。这些设置改不动 workflow，只在 GitHub 的仓库设置里。

**迁移的顺序**（2026-11-08，一个 PR 的 V80 在另一个 PR 的 V81 之后合入，staging 部署失败并回滚）：Flyway 不执行比已应用的最新版本更旧的迁移。
CI 的 `migration-order`（平台 `ci.yml` 中的作业，脚本 `tools/check-migration-order.sh`，平台 17zz8）检查 PR 新增或改名的 `backend/quizbuks*/…/db/migration/V<n>__*.sql`
（QuizBuks 各模块共用一条序列，写在 `.jabiz-migration-sequences` 中；平台自己的序列同样检查）都大于 `1.3/quizbuks` **当时最新提交**上的最大号、且没有重号，不满足即失败并写明"基线已到 V<m>，请改为 V<m+1>"。
但它只在 CI 跑的那一刻看基线：之后别的 PR 带着更大的号先合入，这个 PR 的检查仍是绿的。所以**合并带迁移的 PR 之前**再看一次基线的最大号：

```sh
git fetch origin 1.3/quizbuks
git ls-tree -r --name-only origin/1.3/quizbuks -- backend | grep -E '^backend/quizbuks[^/]*/src/main/resources/db/migration/V[0-9]+__' \
  | sed -E 's#.*/V([0-9]+)__.*#\1#' | sort -n | tail -1      # 基线的最大号
tools/check-migration-order.sh origin/1.3/quizbuks origin/<PR 的分支> 'backend/quizbuks[^/]*/src/main/resources/db/migration'   # 或直接再跑一次检查
```

PR 的号不大于它，就先让 PR 把 `1.3/quizbuks` 合进来并改号，等 CI 再绿再合。勾了 **Require branches to be up to date** 时 GitHub 会要求先更新分支，
更新即重跑检查，也能防住这一点。平台的迁移（`db/jabiz`）是另一条序列，同一检查各自核对。

## 正式服务器（2026-12-31 起，与测试服务器分开）

production 在自己的一台服务器上（Ubuntu 24.04，4 核 / 8 GB），布局与测试服务器相同：`/opt/infra`（共用服务）、`/opt/apps/<APP_NAME>`、
`/opt/infra/sites/` 每个站一个文件、网络 `proxy` 与 `db`。文件都在 `deploy/quizbuks/infra/`，装好 Docker 与账号 `deploy` 之后以 root 运行：

```sh
bash deploy/quizbuks/infra/install.sh      # 可以重复运行：只更新文件，不动密码、备份设置、数据与应用的站点
```

- **PostgreSQL 17**（与测试站相同的主版本），一开始就是带 pgBackRest 的镜像，`archive_mode=on`；`backup.env` 填好之前 WAL 归档会失败并留在本机，
  填好后 `cd /opt/infra && docker compose up -d postgres`，再照"备份"B.6 建仓库。内存按 8 GB 的服务器分：数据库、应用、监控各 2 GB。
- **Caddy** 在 `proxy` 网络中的地址固定为 `172.30.0.2`：`.env` 写 `JABIZ_TRUSTED_PROXIES=172.30.0.2/32`，重建容器也不变。
- **访客的真实地址**：经 Cloudflare 时连接来自 Cloudflare，Caddy 只相信 Cloudflare 网段给出的 `CF-Connecting-IP`，再以 `X-Forwarded-For` 交给应用（站点模板的 `header_up`）。
  没有它，登录限流与国家判断看到的都是 Cloudflare 的地址。网段写在 `infra/Caddyfile`，来自 https://www.cloudflare.com/ips/ 。
- **证书**：先申请公开的证书；域名还指向别的服务器、申请不到时暂用 Caddy 自己签的，切换 DNS 后续期时自动换成公开的。
  所以切换时 Cloudflare 的 SSL/TLS 模式须为 **Full**；确认已是公开的证书之后才改 Full (strict)。
- `www.quizbuks.com` 转向到 `quizbuks.com`（`infra/sites/quizbuks-www.caddy`）。没有 `/ads.txt`：广告已于 2026-12-19 撤下。
- 测试服务器上的 `quizbuks-com-temp.caddy` 与正式服务器无关，不妨碍部署；切换 DNS 之后再撤（见"上线前 quizbuks.com 与 staging 共用"）。

### 正式站的第一次部署：一条命令备好

`install.sh` 与 `setup-backup.sh` 之后，在本机运行 `deploy/quizbuks/infra/setup-app.sh`（写法见脚本开头）：它在正式服务器上建数据库与维护连接、写好 `/opt/apps/quizbuks/.env`、
放好首发配置与 IP 地址库，并做部署前的两项检查；下面第 1–3 节的各步都由它做，不用手工编辑。Anthropic 的密钥、第三方登录与七个管理员邮箱取自测试服务器，邮件设置取自备份的设置；
Stripe 是占位（付款不开）。首发之前可以重复运行，已有的密钥与密码不变；首发之后它拒绝运行；那时只有 7 个管理账号、想从空库重新首发时，用 `setup-app.sh redo`（先确认网址到达本机、没有别的用户，再清空、重新准备、以已部署的版本启动）。`setup-app.sh keys` 给出要存进密码管理器的平台密钥。
Apple 登录以 `setup-app.sh apple <Key ID>` 打开（标准输入接 `.p8` 文件；先向 Apple 核对密钥与 Services ID，再把 `social` 换成 `apple` 并重启，启动不成即换回）。`setup-app.sh facebook off` 藏起 Facebook 登录按钮（Meta 尚未允许发布应用时），`facebook on` 重新显示。
你自己备好的正式设置以 `setup-app.sh compare`（只比较、只列名称）与 `import [payments] [relaunch]` 换上：以你的值为准，数据库、可信代理等这台服务器自己的保留；
收款（Stripe）只在写 `payments` 时换（正式密钥时一并打开正式模式，并在 Stripe 登记两个通知地址）；只换几组时写 `only:google,line`；平台密钥不同时须 `relaunch`（从空库重新首发）。换上之后 `setup` 与 `redo` 不再从测试站取值。

## 首次部署前（在服务器上，每个环境各做一次）

下文以 production 为例；staging 的不同之处见"staging 环境"一节。

### 1. 数据库

```sh
/opt/infra/scripts/create-db.sh quizbuks
```

把输出的连接串拆成下面 `.env` 中的六个数据库变量（应用用 R2DBC 读写，Flyway 用 JDBC 在启动时自动迁移，两者分别配置）。
例如输出 `postgresql://quizbuks:<密码>@postgres:5432/quizbuks` 时：主机 `postgres`、端口 `5432`、库与角色都是 `quizbuks`。

### 1a. 账号删除的维护连接（开启账号删除时）

删除账号后，平台以一个单独的数据库登录清除只追加表中的个人信息（平台 10 §17.2，`ERASURE_PURGE`）。这个登录属于服务器上的角色 `jabiz_maintenance`，
只能读、插入与更新本库的表，不能删除；应用自己的登录（`create-db.sh` 建的）**绝不能**属于这个角色。脚本在仓库中，先复制到服务器：

```sh
# 在本机：scp deploy/quizbuks/server/create-maintenance-login.sh <服务器>:/opt/infra/scripts/
chmod +x /opt/infra/scripts/create-maintenance-login.sh
/opt/infra/scripts/create-maintenance-login.sh quizbuks
```

它输出三行，原样加进下面的 `.env`（再运行一次即给同一登录换新密码）：

```sh
JABIZ_ERASURE_DATASOURCE_URL=r2dbc:postgresql://postgres:5432/quizbuks
JABIZ_ERASURE_DATASOURCE_USERNAME=quizbuks_maint
JABIZ_ERASURE_DATASOURCE_PASSWORD=<输出的密码>
```

URL 是 **R2DBC** 格式（与 `SPRING_R2DBC_URL` 相同），不是 `SPRING_FLYWAY_URL` 的 `jdbc:`：写成 JDBC 时应用拒绝启动（检查报 `ERASURE | jabiz.erasure.datasource.url`），部署回滚。
还没有开启账号删除时可以不设这三行（`docs/quizbuks/operations.md` §1.1）。

设好这三行后，以 `QB_SPONSOR_ACCOUNT_DELETION=true` 开启商家账号的删除（Q72，`docs/quizbuks/plans/Q72-sponsor-erasure.md`）：商家后台的账户页出现"删除账号"，冷静期后执行。商家的冷静期是 30 天（`QB_SPONSOR_ACCOUNT_DELETION_COOLING_OFF`，缺省 `P30D`，至多 365 天；平台决策 D88），答题者用平台的全局值 14 天。没有维护连接时开启，应用拒绝启动。
答题者 App 的删除以 `QB_APP_ACCOUNT_DELETION=true` 开启（Q71，`docs/quizbuks/plans/Q71-taker-erasure.md`）：App 账户页出现"删除账号"，不装 App 的申请页为 `https://<域名>/taker/delete-account`（填写 Google Play 的"删除账号网址"）。**提交 App Store 与 Google Play 审核前必须开启。**

### 2. `/opt/apps/quizbuks/.env`

```sh
mkdir -p /opt/apps/quizbuks && touch /opt/apps/quizbuks/.env && chmod 600 /opt/apps/quizbuks/.env
```

下面是需要的变量与格式（`<…>` 换成实际值；不要提交到仓库）。完整的说明、来源与轮换方法见 `docs/quizbuks/operations.md` §1。
这个文件同时是 compose 的变量文件，值中的 `$` 会被当作变量展开：含 `$` 的密码等值用单引号括起（`SPRING_MAIL_PASSWORD='pa$$word'`）。

```sh
# 环境：compose 的项目名与容器名；workflow 部署前检查这一行与所部署的环境一致（不加引号）
APP_NAME=quizbuks
# 页面上的系统标志（平台 16zd）：只有正式环境写 production；其他值（或不写）都让每一页顶部显示"测试环境"的横条。
# workflow 部署前检查：production 的 .env 必须有这一行，staging 的 .env 不得写 production
JABIZ_WEB_ENVIRONMENT=production

# 数据库（create-db.sh 的输出）
SPRING_R2DBC_URL=r2dbc:postgresql://postgres:5432/quizbuks
SPRING_R2DBC_USERNAME=quizbuks
SPRING_R2DBC_PASSWORD=<数据库密码>
SPRING_FLYWAY_URL=jdbc:postgresql://postgres:5432/quizbuks
SPRING_FLYWAY_USER=quizbuks
SPRING_FLYWAY_PASSWORD=<数据库密码>

# 平台密钥：各自 openssl rand -base64 48 生成；JABIZ_INTEGRITY_KEY、JABIZ_MFA_KEY 与 JABIZ_SEAL_KEY 另存离线副本，丢失不能恢复
JABIZ_JWT_SECRET=<base64>
JABIZ_INTEGRITY_KEY=<base64>
JABIZ_MFA_KEY=<base64>
# 商家邮件服务器密码的密封密钥（Q29）：丢失或更换后商家要重新输入密码
JABIZ_SEAL_KEY=<base64>

# 首次启动：正式系统用首发配置（docs/quizbuks/first-launch-guide.md），不写首个管理员的两行（两者同时出现即拒绝启动）。
# 试运行时另加 JABIZ_FIRST_LAUNCH_DRY_RUN=true；首发完成后删去这一行、加 QB_BOOTSTRAP_ADMIN_DONE=true（见下文"首次启动之后"）
JABIZ_FIRST_LAUNCH_CONFIG=/var/lib/jabiz/first-launch/first-launch.yml
# 不用首发配置的系统（以前建好的测试系统）改写首个管理员的两行，只在第一次启动（空库）时需要：
# JABIZ_BOOTSTRAP_ADMIN_USER=admin
# JABIZ_BOOTSTRAP_ADMIN_PASSWORD=<强密码>

# 反向代理：只信任 Caddy 在 proxy 网络中的地址，使登录限流与登录记录看到真实的客户端地址
#   正式服务器固定为 172.30.0.2/32；测试服务器用下面的命令查
#   docker inspect <Caddy 容器名> -f '{{(index .NetworkSettings.Networks "proxy").IPAddress}}'
JABIZ_TRUSTED_PROXIES=<如 172.18.0.2/32>

# 地址（本环境的域名）
JABIZ_MAIL_BASE_URL=https://quizbuks.com
QB_APP_LINK=https://quizbuks.com/taker/
QB_SPONSOR_LINK=https://quizbuks.com/sponsor/

# 邮件（注册验证、找回密码）
JABIZ_MAIL_ENABLED=true
JABIZ_MAIL_FROM=noreply@<发件域>
SPRING_MAIL_HOST=<SMTP 主机>
SPRING_MAIL_PORT=587
SPRING_MAIL_USERNAME=<SMTP 用户>
SPRING_MAIL_PASSWORD=<SMTP 密码>
# 用 Gmail（quizbuks@gmail.com，Q41）发信时：JABIZ_MAIL_FROM=quizbuks@gmail.com、SPRING_MAIL_HOST=smtp.gmail.com、
# SPRING_MAIL_PORT=587、SPRING_MAIL_USERNAME=quizbuks@gmail.com、SPRING_MAIL_PASSWORD=<该账号的应用专用密码>（须先开启两步验证）。
# 发件人必须就是登录的 Gmail 账号，否则被当作冒充；个人 Gmail 每天约 500 封的上限，注册一多就要换成自有域名的发信服务。
# 587 端口要先 STARTTLS 才能认证（服务商只给 465 时改为 SPRING_MAIL_PORT=465 与 …_SMTP_SSL_ENABLE=true，且不写下面两行 STARTTLS）。
# 用 Cloudflare Email Sending 发信、或服务器在 Hetzner 上：先看下文"2b. 发信的服务器"。部署前的检查拒绝互相矛盾的设置与重复的行。
SPRING_MAIL_PROPERTIES_MAIL_SMTP_AUTH=true
SPRING_MAIL_PROPERTIES_MAIL_SMTP_STARTTLS_ENABLE=true
SPRING_MAIL_PROPERTIES_MAIL_SMTP_STARTTLS_REQUIRED=true

# Stripe（测试模式用 sk_test_ / rk_test_；端点 https://<本环境的域名>/api/inbound/stripe 与 /api/inbound/stripe-connect）
STRIPE_API_KEY=<rk_test_…>
STRIPE_WEBHOOK_SECRET=<whsec_…>
STRIPE_CONNECT_WEBHOOK_SECRET=<whsec_…>

# Claude（AI 出题；开关 qb.ai.enabled 缺省关闭）
ANTHROPIC_API_KEY=<sk-ant-…>

# QuizBuks for Shopify（S1）：只在本环境的 GitHub 变量 QUIZBUKS_SHOPIFY=on 时需要（下文"Shopify 的开关"；2026-12-13 起关闭，
# 不设即可，留着旧的占位也无妨）。开着时是 Shopify 应用的 API 密钥与密钥，密钥至少 32 个字符
# SHOPIFY_API_KEY=<API key>
# SHOPIFY_API_SECRET=<API secret>

# 监控与告警（下文"2a"）：本环境的 LGTM 与应用推送的指标、日志、追踪；告警发给值班的人
COMPOSE_PROFILES=observability
MANAGEMENT_OTLP_METRICS_EXPORT_ENABLED=true
MANAGEMENT_OTLP_METRICS_EXPORT_URL=http://lgtm:4318/v1/metrics
MANAGEMENT_OPENTELEMETRY_LOGGING_EXPORT_OTLP_ENDPOINT=http://lgtm:4318/v1/logs
MANAGEMENT_OPENTELEMETRY_TRACING_EXPORT_OTLP_ENDPOINT=http://lgtm:4318/v1/traces
JABIZ_ALERT_EMAIL=<值班的邮箱；几个以 ; 分隔>
GF_SMTP_ENABLED=true
GF_SMTP_HOST=<SMTP 主机:端口，如 smtp.gmail.com:587>
GF_SMTP_USER=<SMTP 用户>
GF_SMTP_PASSWORD=<SMTP 密码>
GF_SMTP_FROM_ADDRESS=<发件地址>
# staging 与 production 在同一台服务器上：各用一个端口（如 production 3000、staging 3001）
QB_GRAFANA_PORT=3000

# IP 地址库（F-S11，含境外视频的发布不让中国大陆的地址答题）：文件放在卷 geoip 中，见下文"3c"。
# 正式模式（Stripe live）下不设即启动失败；staging 不设只警告，所有地址按中国大陆处理（含境外视频的发布答不了）
JABIZ_GEOIP_DATABASE=/var/lib/jabiz/geoip/dbip-country-lite.csv.gz
```

**部署前的检查**：workflow 在服务器上改动任何东西之前，按所部署提交的 `deploy/quizbuks/server/required-env` 检查 `.env`
（`check-env.sh`，只列出缺少、过短或格式不对的变量名，不显示值）：有问题即停止，镜像不拉取、数据库不迁移。新增必需变量的提交同时把它加进这个清单；
可选的变量以 `?` 标出，给了才查（如 `JABIZ_ERASURE_DATASOURCE_URL` 必须以 `r2dbc:` 开头）；写作 `<profile>:NAME` 的只在 `.env` 的 `SPRING_PROFILES_ACTIVE`
含该 Spring profile 时才要（如 `apple` 的四家提供方：开着 `apple` 而缺 Apple 的变量即停止，而不是迁移后启动失败）。
应用启动时还检查格式的变量，清单中写明同样的格式，检查与应用一致：Apple 的 Team ID 与 Key ID 是 10 个大写字母或数字（`apple-id`），
回调与 Return URL 是有主机名的 `https://` 地址（`url`，留着 `<主机>` 这样的占位即不通过），`.p8` 密钥是 PEM（换行写作 `\n`）或其 Base64 正文（`p8`）。
填占位不能让检查通过：还没有 Apple 的凭据时开 `social`（Google、Facebook、LINE）或 `google`，不开 `apple`。以 Windows 换行保存的 `.env`（值的末尾带回车）同样停止。
镜像自己包含的 profile 由 workflow 作为第三个参数交给检查：镜像带 Shopify 时（下一节）是 `shopify`，`shopify:SHOPIFY_API_KEY` 等行因此只在开着时才要。

### 登录说明视频（v285，可选）

学者登录页（㉞ ㉞b ㉞g ㉟）的「看视频：怎么注册和登录」只在当前界面语言有视频时显示。视频拍好后：

1. 把中、日、英三个文件传到视频主机（如 `https://videos.quizbuks.com/signin-zh.mp4`；字幕烧进画面，竖屏，含把网页放到手机桌面的一段）。也可以用 YouTube 或 Vimeo 的地址（播放器打开字幕）。
2. 在该环境的 `.env` 中写 `QB_SIGNIN_VIDEO_ZH=…`、`QB_SIGNIN_VIDEO_JA=…`、`QB_SIGNIN_VIDEO_EN=…`；长度不是 1 分 45 秒时另写 `QB_SIGNIN_VIDEO_SECONDS=<秒>`。
3. 重新部署或重启应用：入口行随即出现（已安装的 PWA 在下一次更新外壳后）。只设了一种语言时，只有该语言的登录页有入口行。

### Shopify 的开关

QuizBuks for Shopify 不在首次上线中（需求方 2026-12-13），**缺省关闭**：镜像里没有 `/shopify/` 与 `/shopify-app/` 两个前端（404），
不读 `application-shopify.yml`（入口 `shopify`、会话令牌登录与开户、`/api/inbound/shopify`、`/api/proxy/shopify` 都不存在），服务器不需要 `SHOPIFY_API_KEY` / `SHOPIFY_API_SECRET`。
开关只有一个：GitHub 的变量 `QUIZBUKS_SHOPIFY`（Settings → Secrets and variables → Actions → Variables；Environment `staging` / `quizbuks-prod` 上的同名变量优先，两个环境可以各开各的），
值为 `on` 时 workflow 以构建参数 `QB_SHOPIFY=on` 构建镜像，并让部署前的检查要求 Shopify 的两个变量。打开：先在该环境的 `.env` 写好真实的 `SHOPIFY_API_KEY` / `SHOPIFY_API_SECRET`，
再设变量、重新运行部署（推送或手动运行 workflow）；关上：删掉变量（或设为 `off`）再部署，`.env` 里的值可以留着。已有的店铺数据都在库里，开关不动数据。
本机：`QB_SHOPIFY=on ./gradlew :quizbuks:bootJar`，或 `QB_SHOPIFY=on docker compose -f deploy/quizbuks/compose.dev.yaml up -d --build`。详见 `docs/quizbuks/shopify/00-overview.md`"开关"。

`QB_LOCAL_SECRETS=false`、`QB_STRIPE_PLACEHOLDERS=false` 已写在 compose 中：缺少任何密钥时应用拒绝启动，不会自己生成。
**关于可信代理**：`proxy` 网络上还有其他应用（包括另一个环境）的容器，它们能直接访问本环境的容器。只信任 Caddy 的地址，它们就不能伪造客户端地址；
若信任整个网段（`docker network inspect proxy -f '{{(index .IPAM.Config 0).Subnet}}'`），同一网络上的任何容器都能冒充任意地址，绕过登录限流。
Caddy 重建后地址可能改变：改后应用只会把所有请求看成来自 Caddy（限流变严），不会放松安全，按新地址更新 `.env` 并重新部署即可。
邮件服务器不在健康检查中（服务器外的故障不使部署回滚），发信失败只出现在日志里：首次部署后注册一个测试账号，确认收到验证邮件。

**不要**设 `SPRING_PROFILES_ACTIVE=dev`、`JABIZ_SECURITY_MFA_ADMINISTRATION=false`、`QB_DIRECT_EXPOSURE=true` 或 `server.forward-headers-strategy`
（客户端地址只认 `JABIZ_TRUSTED_PROXIES` 中的代理）。

### 2a. 监控与告警（LGTM）

每个环境有自己的 LGTM 容器（`<APP_NAME>-lgtm`，镜像 `grafana/otel-lgtm`，与平台的 `docker-compose.yml` 相同：Grafana、Prometheus、Loki、Tempo 与 OpenTelemetry 收集器），
在 compose 的 profile `observability` 中：`.env` 写 `COMPOSE_PROFILES=observability` 才启动（compose 从项目目录的 `.env` 读它），没有它的环境照旧只有应用。
production 与 staging 各跑一个（各限 2g 内存，总控 2026-11-07 定）；共用服务器的内存不够时，staging 的 `.env` 不写这一行（staging 就没有监控与告警，production 不受影响）。

- **规则**：平台的 `docker/grafana/alerting/jabiz-alerts.yaml` 与 `render.sh`、QuizBuks 的 `deploy/quizbuks/alerting/quizbuks-alerts.yaml`，由 workflow 的"Upload deploy files"
  一起上传到服务器的 `/opt/apps/<APP_NAME>/alerting/`（与 compose.yaml 同一目录，compose 以 `./alerting` 只读挂载到 `/otel-lgtm/jabiz/alerting`）；文件变了而容器在运行时，workflow 重启它。
  容器以 `render.sh` 启动：把 `$JABIZ_ALERT_*` 换成容器的环境变量（compose 给出缺省，`.env` 可覆盖）后载入；值未设或含字母、数字与 `@._+,;-` 以外的字符时容器不启动。
  联系点 `jabiz-oncall` 与路由是平台文件中的，QuizBuks 的文件只有规则（`docs/quizbuks/operations.md` §5）。
- **第一次**：先部署一次（让 workflow 上传 `alerting/`），再在 `.env` 加上上面"监控与告警"的几行并重新部署；部署脚本只起部分服务时，在 `/opt/apps/<APP_NAME>/` 下
  `docker compose up -d lgtm`。应用经本项目自己的网络 `telemetry` 推送到 `http://lgtm:4318`；数据在卷 `<APP_NAME>_lgtm`。
- **访问 Grafana**：端口只绑定服务器的 `127.0.0.1:${QB_GRAFANA_PORT}`，不经 Caddy 公开；在本机 `ssh -L 3000:127.0.0.1:<QB_GRAFANA_PORT> <服务器>` 后打开 `http://localhost:3000`
  （镜像缺省的账号 `admin` / `admin`，第一次登录后改密码；能登录服务器的人才到得了这里）。
- **试发**：对 staging 运行 `tools/ops/alert-fire-test.sh`（经上面的隧道，`GRAFANA_URL=http://localhost:3000`、`GRAFANA_USER`、`GRAFANA_PASSWORD`；`fire` 与 `disk` 另需
  `OTLP_URL` 与在服务器上执行，见脚本头部），`JABIZ_ALERT_SERVICE=quizbuks`。
- **上线前的设置检查**（`docs/quizbuks/launch-checklist.md`"安全"）：把 `tools/ops/env-check.sh` 与 `deploy/quizbuks/server/env-check.rules` 复制到服务器
  （`.env` 不离开服务器），`bash env-check.sh /opt/apps/quizbuks/.env env-check.rules`，只输出变量名。
- 数据库主机（WAL 归档、备份、数据库所在磁盘）的告警由数据库托管方或主机监控提供，不在这里。

### 2b. 发信的服务器（2026-11-08 staging 的邮件故障之后）

**两种端口，设置不同**（写错时连不上或认证失败，邮件一直不到，见 `docs/quizbuks/troubleshooting.md` T15）：

| 端口 | 加密 | `.env` |
|---|---|---|
| 587 | 先明文连接再 STARTTLS | `SPRING_MAIL_PROPERTIES_MAIL_SMTP_STARTTLS_ENABLE=true`、`…_STARTTLS_REQUIRED=true`，**不写** `…_SSL_ENABLE` |
| 465 | 一连上就是 TLS | `SPRING_MAIL_PROPERTIES_MAIL_SMTP_SSL_ENABLE=true`，**不写** STARTTLS 的两行 |

部署前的检查（`server/check-env.sh`）拒绝：465 而没有开 SSL 或要求 STARTTLS、587 而开了 SSL、同一个变量写了两行（compose 取最后一行，改的往往不是生效的那一行）。

**服务器在 Hetzner Cloud 上**：Hetzner 缺省封锁出站的 25 与 465 端口（587 可用）。先在服务器上测一下能不能连上（只测连接，不发信）：

```bash
timeout 10 bash -c '</dev/tcp/smtp.mx.cloudflare.net/465' && echo 465 可以连接 || echo 465 连不上
timeout 10 bash -c '</dev/tcp/<发信服务商的主机>/587' && echo 587 可以连接 || echo 587 连不上
```

465 连不上时：在 Hetzner Console 提交解封出站 465 的申请（新项目通常要先付过一次账单），或改用支持 587 的发信服务。

**用 Cloudflare Email Sending 发信**（beta，文档 https://developers.cloudflare.com/email-service/api/send-emails/smtp/ ）：

1. Cloudflare 控制台 → Email Sending：登记发信的域名（如 `mail-staging.quizbuks.com`；production 另登记自己的），按提示设好 SPF、DKIM、DMARC。
2. 建一个 API 令牌，权限 **Email Sending: Edit**（只给这一项）。
3. 在服务器上测 465（上面的命令），Hetzner 上先解封。
4. `.env` 中邮件的几行（删掉旧的同名行，每个变量只留一行）：

   ```bash
   JABIZ_MAIL_ENABLED=true
   JABIZ_MAIL_FROM=noreply@mail-staging.quizbuks.com     # 必须是第 1 步登记的域名；不能是 gmail.com
   SPRING_MAIL_HOST=smtp.mx.cloudflare.net
   SPRING_MAIL_PORT=465                                  # 只有 465（隐式 TLS），没有 587
   SPRING_MAIL_USERNAME=api_token                        # 就是这几个字，不是账号名
   SPRING_MAIL_PASSWORD='<第 2 步的 API 令牌>'
   SPRING_MAIL_PROPERTIES_MAIL_SMTP_AUTH=true
   SPRING_MAIL_PROPERTIES_MAIL_SMTP_SSL_ENABLE=true
   # 不写 SPRING_MAIL_PROPERTIES_MAIL_SMTP_STARTTLS_ENABLE / _REQUIRED
   ```

5. 让应用读到新的 `.env`（**不要**用 `docker restart` 或 `docker compose restart`：它们不重新读 `.env`）。compose 要求 `IMAGE_TAG`（部署时由 `deploy-app.sh` 给出），手动重建时用正在运行的那个标签：

   ```bash
   APP=quizbuks-staging          # production 为 quizbuks
   cd /opt/apps/$APP
   IMAGE_TAG=$(docker inspect --format '{{.Config.Image}}' $APP-app | cut -d: -f2) docker compose up -d app
   ```

   或者用部署脚本重新部署当前的版本：`/opt/infra/scripts/deploy-app.sh $APP <当前的 40 位 SHA>`（同上一条命令中 `cut` 得到的值；它等待健康、失败时回滚），也可以在 GitHub 上重新运行部署。
6. 核对：平台管理系统中对自己的邮箱发一封测试邮件（"邮件模版"页的测试发送），或注册一个测试账号看验证邮件；没有收到时看 T15 的查询。
7. Grafana 的告警邮件（"2a"）也可以经同一个服务：`GF_SMTP_HOST=smtp.mx.cloudflare.net:465`、`GF_SMTP_USER=api_token`、`GF_SMTP_PASSWORD=<令牌>`、`GF_SMTP_FROM_ADDRESS=<登记域名的地址>`。
   但告警邮件与应用的邮件走同一条路时，这条路断了告警也发不出去：上线后 Grafana 最好用另一个服务（或另一个端口），并以 `alert-fire-test.sh notify` 试过。

### 3. DNS

给域名添加 A 记录，指向服务器的公网 IPv4（有 IPv6 时另加 AAAA）。记录生效后 Caddy 才能申请证书。

### 3a. Cloudflare（记录经 Cloudflare 代理时，即橙色云朵）

Cloudflare 的浏览器检查（Browser Integrity Check）与 Bot Fight Mode 把不是浏览器的请求以 **403 `error code: 1010`** 拒绝，请求到不了 Caddy 与应用。
这挡住的是**外部服务的回调**：Stripe 的 Webhook（`/api/inbound/stripe`、`/api/inbound/stripe-connect`）一个也到不了，充值付款成功却一直是 `OPEN`。

- Security → **WAF → Custom rules** → 新建：条件 **URI Path starts with `/api/inbound/`**，动作 **Skip**，勾选可跳过的全部检查（含 Browser Integrity Check）。
  应用对每个回调自己验签（`STRIPE_WEBHOOK_SECRET` 等），跳过 Cloudflare 的检查不降低安全。
- Security → **Bots**：免费套餐的 **Bot Fight Mode** 不能按路径跳过，开着时关掉。
- 检查（在服务器上，请求经 Cloudflare 回到服务器）：

  ```sh
  curl -s -o /dev/null -w '%{http_code}\n' -X POST https://staging.quizbuks.com/api/inbound/stripe \
    -A 'Stripe/1.0 (+https://stripe.com/docs/webhooks)' -H 'Content-Type: application/json' -H 'Stripe-Signature: t=1,v1=x' -d '{}'
  docker logs --since 2m quizbuks-staging-app 2>&1 | grep /api/inbound
  ```

  400 且应用日志中有 `POST /api/inbound/stripe -> 400`（签名不符）：请求到了应用，放行生效。403 且日志中没有：仍被 Cloudflare 拦下。
- 服务器上的脚本（如发布提案）不必经 Cloudflare：直接用容器的地址
  `http://$(docker inspect <APP_NAME>-app -f '{{(index .NetworkSettings.Networks "proxy").IPAddress}}'):8080`。

### 3b. 文件的对象存储：Cloudflare R2 的桶与密钥（2026-11-06 决定，平台功能上线后启用）

上传的文件（头像、题目图片、资料、封面）将存进对象存储，几台服务器共用，换服务器、升级系统都不用搬文件。
平台的 S3 兼容存储（`FileStore` 的新实现）**还在计划中**：在它合并之前，下面的桶可以先建好，但应用照旧用本机目录（`JABIZ_FILES_LOCAL_ROOT`），
不要在 `.env` 中写下面的 `JABIZ_FILES_S3_*`。变量名以平台阶段合并时的说明为准，届时同步本节与 `docs/quizbuks/operations.md` 的密钥清单。

**每个环境一个桶，各用各的密钥**（staging 的密钥泄露也碰不到正式数据）：

| 环境 | 桶名 | 密钥放在 |
|---|---|---|
| staging | `quizbuks-staging` | staging 服务器的 `/opt/apps/quizbuks-staging/.env` |
| production | `quizbuks-production` | production 服务器的 `/opt/apps/quizbuks/.env` |

1. **建桶**（Cloudflare 控制台 → R2 Object Storage → Create bucket，两个环境各一次）：
   - Bucket name：上表的桶名（只能小写字母、数字与连字符）。
   - Location：选 **Provide a location hint → Asia-Pacific (APAC)**（读写文件的是日本的服务器；海外用户的速度靠 CDN，与桶的位置无关）。
   - Jurisdiction：保持缺省（不选 EU）；Default storage class：**Standard**。
   - 建好后在桶的 Settings 中确认：**Public access 关闭**（不开 `r2.dev` 的公开地址、不绑自定义域名）；CORS 不设置（浏览器不直接访问桶，文件一律经应用发出，权限检查与读取记录照旧）。
   - 不设"对象生命周期"删除规则：文件的删除由平台按引用与清扫决定（`FILE_SWEEP`、`FILE_DELETE`），自动过期会删掉仍在使用的文件。
2. **建密钥**（R2 → Manage R2 API Tokens → Create API token，两个环境各一个）：
   - Token name：`quizbuks-staging-app` / `quizbuks-production-app`。
   - Permissions：**Object Read & Write**（不要选 Admin）。
   - Specify bucket(s)：**Apply to specific buckets only**，只选对应的那一个桶。
   - TTL：Forever（轮换时新建一个、换进 `.env` 并重启后，再删掉旧的）。
   - 创建后页面**只显示一次** Access Key ID 与 Secret Access Key：立即存进密码管理器；同一页上的 S3 地址
     `https://<账户 ID>.r2.cloudflarestorage.com` 也记下。不要发到聊天、邮件或问题记录里。
3. **写进服务器的 `.env`**（平台功能合并之后，名称以届时的说明为准；当前的预定名称）：

   ```sh
   # 文件的对象存储（Cloudflare R2，DEPLOY.md 3b）
   JABIZ_FILES_STORE=s3
   JABIZ_FILES_S3_ENDPOINT=https://<账户 ID>.r2.cloudflarestorage.com
   JABIZ_FILES_S3_REGION=auto
   JABIZ_FILES_S3_BUCKET=quizbuks-staging
   JABIZ_FILES_S3_ACCESS_KEY_ID=<Access Key ID>
   JABIZ_FILES_S3_SECRET_ACCESS_KEY=<Secret Access Key>
   ```

4. **把已有的文件搬进桶**（每个环境一次，用平台随功能提供的迁移工具；按 `sys_file` 记下的 SHA-256 逐个核对）：开维护模式 → 迁移与核对 →
   改 `.env` → 重新部署 → 关维护模式。本机目录中的旧文件保留到确认无误（建议一个月）再删。

**要知道的**：

- 换服务器、升级系统时桶不动，新服务器配置同样的桶名与密钥即可；**数据库照旧要迁移**（每个文件在 `sys_file` 中有一行，两者一起才有用）。
- 从备份把数据库恢复到较早的时刻时：此后被删除的文件在桶中已经没有（打开为 404，它们本来就是要删的）；此后新上传的文件成为没有记录的孤儿，由清扫任务删除。恢复演练按此核对。
- 不把 production 桶中的文件复制到 staging（其中有用户头像等个人信息）。
- 以后若换存储商（如阿里云 OSS），用同一个迁移工具搬一次；只要还在 R2 就不用动。
- 费用：R2 每月有免费额度（存储、读写次数），**下载流量不收费**；准确价格以 Cloudflare 的价格页为准。

### 3c. IP 地址库（F-S11，每个环境各做一次，之后每月更新）

1. 从 DB-IP 下载 "IP to Country Lite" 的 CSV（`dbip-country-lite-YYYY-MM.csv.gz`，CC BY 4.0，须署名：隐私政策中已写），不用解压。
2. 放进本环境的卷 `geoip`：`docker run --rm -v <APP_NAME>_geoip:/g -v "$PWD":/src alpine cp /src/dbip-country-lite-YYYY-MM.csv.gz /g/dbip-country-lite.csv.gz`
   （卷名以 `docker volume ls` 为准；同一路径覆盖即可，应用一分钟内读入新文件，无需重启，新文件读不懂即继续用旧的）。
3. `.env` 写 `JABIZ_GEOIP_DATABASE=/var/lib/jabiz/geoip/dbip-country-lite.csv.gz`，部署后从中国大陆与日本的网络各打开一次 `/api/client/region` 核对。
4. 每月初换新文件（排进值班表）；文件旧于 45 天时启动检查与每日检查告警（`operations.md` §7.24）。

### 4. 第一次部署

**production 与 staging 在同一台服务器上时**（2026-12-31 起不是：见"正式服务器"，那时切换的是 DNS），**production 的第一次部署之前，先把 quizbuks.com 从 staging 移交出来**：上线前 quizbuks.com 暂时与 staging 共用（见"Google AdSense（已撤下）"中的"上线前 quizbuks.com 与 staging 共用"；原因已不存在，已撤销的就不必再移交），
不先移交，部署写入的 production 站点与临时站点都定义 quizbuks.com，Caddy 拒绝整个配置，服务器上所有网站都无法重新加载。

staging：推送 `1.3/quizbuks`。production（以及不推送而部署 staging）：GitHub → Actions → **QuizBuks deploy** →
Run workflow，分支选该环境的分支，`image-tag` 留空。第一次启动在空库上迁移并运行全部启动检查，需要一两分钟（健康检查的 `start_period` 为 180 秒）。
日志：`docker logs -f quizbuks-app`（staging：`quizbuks-staging-app`）。

### 5. 首次启动之后

**正式系统用首发配置**（`docs/quizbuks/operations.md` §3"首发配置"、给需求方的一页说明 `docs/quizbuks/first-launch-guide.md`、两个账号 `docs/quizbuks/two-account-setup.md`；值班的人照做的顺序在 `docs/quizbuks/launch-day-platform-steps.md` 第 1、2 节）：

1. **放好配置并试运行**：把需求方改好的配置目录（`first-launch.yml`、`sponsors/` 与 `legal/`，以 `docs/quizbuks/first-launch-sample/` 为底改出，真实邮箱只写在服务器上这一份）放到 `/opt/apps/<APP_NAME>/first-launch/`
   （`compose.yaml` 以只读挂到容器的 `/var/lib/jabiz/first-launch`）。`.env` 有 `JABIZ_FIRST_LAUNCH_CONFIG=/var/lib/jabiz/first-launch/first-launch.yml`、没有 `JABIZ_BOOTSTRAP_ADMIN_*`、邮件已开启（`JABIZ_MAIL_ENABLED=true`），
   再加 `JABIZ_FIRST_LAUNCH_DRY_RUN=true` 做第 4 节的部署：日志列出问题（逐条"位置 | 问题 | 怎么改"）或全部步骤后退出（容器会被重启而反复列出，看完即 `docker stop <APP_NAME>-app`）。核对日志中的每个邮箱。
2. **正式运行**：删去 `JABIZ_FIRST_LAUNCH_DRY_RUN`，在空库、空的文件卷上以下文"回滚"的方式重新部署当前的 SHA（Run workflow，`image-tag` 填当前的 SHA）。
   完成时日志"首发：内容已就位，开始对外服务"；在那之前对外 503。内容阶段出错即退出，之后每次启动同样失败：按日志改配置，照"重置 staging"第 2–4 步的做法（换成本环境的名字）停应用、删库重建、清空文件卷，再从第 1 步重来。
3. **等人阶段**：每个账号收到邀请，本人设密码、在 `/admin/` 登录并绑定二次验证，一分钟内得到配置的角色（超级管理员也一样）。
   旧变量 `JABIZ_FIRST_LAUNCH_CONFIRM_ADMINS` 已不需要（平台 D98）：`.env` 里有的可以删，留着只会在日志中警告、不起作用。
4. **撤下配置**：首发完成（`DONE` 或 `EXPIRED`，报告邮件寄给 `report: true` 的账号）后，从 `.env` 删去 `JABIZ_FIRST_LAUNCH_CONFIG`、加 `QB_BOOTSTRAP_ADMIN_DONE=true`
   （入口脚本在没有首个管理员的密码时要它），清空 `first-launch/`，再以"回滚"的方式重新部署当前的 SHA；上线前的设置检查 `env-check.sh` 应为 `0 error(s)`。
   报告中剩下的人工事项（正式法律文本、负责人在发起方页面"加入"、等前提的开关、金额类提议等）照 `docs/quizbuks/launch-checklist.md` 2.2 以后各节做；两账号的做法下三条职责分离规则保持待发布。

**不用首发配置时**（以前建好的测试系统；正式系统不用）：

1. 以 `admin` 登录 `https://<本环境的域名>/admin/`，在右上角用户名 →"安全设置"中开启两步验证。
2. 在"流程"中执行 `QB_SETUP`，再按 `docs/quizbuks/operations.md` §3 建财务管理员并由其发布 `QB_SETUP` 的提案（发布之前充值、入驻与提交发布一律被拒）；两个账号的做法照 `docs/quizbuks/two-account-setup.md`。
3. 从 `.env` 删去 `JABIZ_BOOTSTRAP_ADMIN_USER` 与 `JABIZ_BOOTSTRAP_ADMIN_PASSWORD`，加上 `QB_BOOTSTRAP_ADMIN_DONE=true`（入口脚本在密码与这一行都没有时拒绝启动；
   上线前的设置检查 `env-check.sh` 对留下的任何一个都报错），
   再以下文"回滚"的方式重新部署当前的 SHA（Run workflow，`image-tag` 填当前的 SHA，即 `docker inspect <APP_NAME>-app -f '{{.Config.Image}}'` 中冒号后的部分），
   经 `deploy-app.sh` 等待健康并在失败时回滚。

## staging 环境

与 production 相同，只有以下不同（两个环境不共用任何数据库、密钥或数据卷）：

1. **数据库**：

   ```sh
   /opt/infra/scripts/create-db.sh quizbuks_staging
   ```

   `.env` 中的库与角色都是 `quizbuks_staging`：`SPRING_R2DBC_URL=r2dbc:postgresql://postgres:5432/quizbuks_staging`、
   `SPRING_FLYWAY_URL=jdbc:postgresql://postgres:5432/quizbuks_staging`、`SPRING_R2DBC_USERNAME` 与 `SPRING_FLYWAY_USER` 为 `quizbuks_staging`，密码为输出中的密码。
   维护连接（"1a"）同样另建：`/opt/infra/scripts/create-maintenance-login.sh quizbuks_staging`（登录 `quizbuks_staging_maint`，URL `r2dbc:postgresql://postgres:5432/quizbuks_staging`）。
2. **`/opt/apps/quizbuks-staging/.env`**：

   ```sh
   mkdir -p /opt/apps/quizbuks-staging && touch /opt/apps/quizbuks-staging/.env && chmod 600 /opt/apps/quizbuks-staging/.env
   ```

   变量同上，另外：

   ```sh
   APP_NAME=quizbuks-staging
   JABIZ_WEB_ENVIRONMENT=staging
   SPRING_PROFILES_ACTIVE=staging
   JABIZ_MAIL_BASE_URL=https://staging.quizbuks.com
   QB_APP_LINK=https://staging.quizbuks.com/taker/
   QB_SPONSOR_LINK=https://staging.quizbuks.com/sponsor/
   ```

   - **`APP_NAME` 必须是 `quizbuks-staging`**：它决定 compose 的项目名与容器名。从 production 复制 `.env` 而忘了改它时，compose 会替换 production 的容器；
     workflow 在部署前检查这一行，不一致即停止。
   - 平台密钥（`JABIZ_JWT_SECRET`、`JABIZ_INTEGRITY_KEY`、`JABIZ_MFA_KEY`、`JABIZ_SEAL_KEY`）与首个管理员的密码（用首个管理员时）都**另外生成**，不与 production 共用。
   - Stripe 只用测试模式的密钥（`sk_test_` / `rk_test_`）。在 Stripe 后台（测试模式）建两个端点 `https://staging.quizbuks.com/api/inbound/stripe` 与
     `/api/inbound/stripe-connect`（订阅的事件见 `docs/quizbuks/stripe-test-mode.md` §4.2），`STRIPE_WEBHOOK_SECRET` / `STRIPE_CONNECT_WEBHOOK_SECRET` 是
     **这两个端点各自的签名密钥**（`whsec_…`，由 Stripe 给出，不能自己生成：签名对不上时每个事件都被拒绝，充值停在 `OPEN`）。经 Cloudflare 时先做"3a. Cloudflare"。
   - `SPRING_PROFILES_ACTIVE=staging` 只标出环境，应用中没有按环境写死的配置：环境的差异全部在这个 `.env` 中。同时开 Google 登录时写 `staging,google`（再加 Facebook、LINE 时写 `staging,social`，Q40；四家再加 Apple 时写 `staging,apple`，平台 17j；只写其中一个），并设 Google 客户端与两个回调地址（`QB_OIDC_REDIRECT_APP`、`QB_OIDC_REDIRECT_SPONSOR`，见 README"前端"）。
   - iOS App 的推送（平台 17k-b）：再加 `apns`，并设 Apple 的 APNs 密钥（`JABIZ_APNS_TEAM_ID`、`JABIZ_APNS_KEY_ID`、`JABIZ_APNS_PRIVATE_KEY`，见 README"iOS App 的推送"）；格式不对时部署前的检查停止部署。
   - 推送通知（平台 17k）：在 `SPRING_PROFILES_ACTIVE` 中再加 `push`（如 `staging,google,push`），并设 VAPID 密钥对与联系方式（`JABIZ_PUSH_PUBLIC_KEY`、`JABIZ_PUSH_PRIVATE_KEY`、`JABIZ_PUSH_SUBJECT`，生成方法见 README"推送通知"）；缺少时部署前的检查停止部署。
   - `JABIZ_WEB_ENVIRONMENT=staging`（平台 16zd）让三个前端的每一页顶部都显示 "STAGING · 测试环境，不是正式版" 的横条，标题前加 `[STAGING]`；
     不写也一样（缺省 `test`）。**绝不能写 `production`**：workflow 部署前检查，staging 的 `.env` 写了 production 即停止。
3. **DNS**：给 `staging.<基础域名>` 添加 A 记录（及 AAAA），指向同一台服务器。
4. 第一次部署与首次启动之后的步骤同上（`https://staging.<基础域名>/admin/`）。

## 重置 staging（演练前）

上线演练要从"第一次部署"与"首次启动之后"走起时，先把 staging 清回空库。**只对 staging**：下面每一步都只用 `quizbuks-staging`、`quizbuks_staging`、
`quizbuks-staging_files` 这几个名字，生产的 `quizbuks`、`quizbuks_files` 一律不碰。第 0 步的检查不通过就停下。

0. **确认对象是 staging**（在服务器上；后面的命令都用这几个变量）：

   ```sh
   APP=quizbuks-staging; DB=quizbuks_staging; FILES=quizbuks-staging_files
   grep -qx "APP_NAME=$APP" /opt/apps/$APP/.env && ! grep -q '^JABIZ_WEB_ENVIRONMENT=production' /opt/apps/$APP/.env \
     && docker volume inspect "$FILES" >/dev/null && echo "OK: $APP / $DB / $FILES" || echo "停止：不是 staging 或名字不对"
   ```

1. **（可选）备份旧数据**：`docker exec postgres pg_dump -U postgres -Fc "$DB" > /root/$DB-$(date +%F).dump`
   （`postgres` 是共用 PostgreSQL 的容器名与超级用户；不同时换成实际的名字。）
2. **记下当前的镜像并停掉应用**：

   ```sh
   SHA=$(docker inspect "$APP-app" -f '{{.Config.Image}}' | cut -d: -f2); echo "$SHA"
   docker stop "$APP-app"
   ```

3. **删库重建**（同一个角色、密码不变，`.env` 的数据库变量不用改；迁移不需要扩展与超级用户，下次启动在空库上建全部的表）：

   ```sh
   docker exec postgres psql -U postgres -v ON_ERROR_STOP=1 \
     -c "DROP DATABASE \"$DB\" WITH (FORCE);" -c "CREATE DATABASE \"$DB\" OWNER \"$DB\";"
   ```

3a. **重新授权账号删除的维护连接**（§1a；账号删除在 staging 与正式环境都开启，需求方 2026-12-23）：登录与角色 `jabiz_maintenance` 在服务器上，删库后它们还在，但对这个库的授权随库消失。重新运行
   `/opt/infra/scripts/create-maintenance-login.sh "$DB"`（会换新密码），把输出的三行写回 `/opt/apps/$APP/.env`，并确认其中有 `QB_APP_ACCOUNT_DELETION=true` 与 `QB_SPONSOR_ACCOUNT_DELETION=true`
   （没有维护连接而开启删除时，应用拒绝启动）。
4. **清空上传的文件**（它们的记录已随库删除）：`docker run --rm -v "$FILES":/f alpine sh -c 'rm -rf /f/* /f/.[!.]*'`。
   `quizbuks-staging_secrets` 不用动（服务器上不在其中生成密钥）。
5. **让首个管理员重新创建**（不用首发配置时；用首发配置演练正式上线的，照下面的 5'）：在 `/opt/apps/quizbuks-staging/.env` 中写回 `JABIZ_BOOTSTRAP_ADMIN_USER` 与**新的** `JABIZ_BOOTSTRAP_ADMIN_PASSWORD`，
   删去 `QB_BOOTSTRAP_ADMIN_DONE=true`。平台密钥可以不变（空库用原来的密钥没有问题），也可以按"`.env`"一节重新生成，顺便演练换密钥。
6. **重新部署同一个版本**：`/opt/infra/scripts/deploy-app.sh "$APP" "$SHA"`（或 Run workflow，分支 `1.3/quizbuks`，`image-tag` 填 `$SHA`），
   再 `docker logs -f "$APP-app"` 直到健康、没有 `Platform check failed`。
7. **外部的旧测试数据**：Stripe（测试模式）中旧的顾客与 Connect 账户还在，可在 Developers 中"删除所有测试数据"（端点与签名密钥不受影响）；
   登录过 staging 的浏览器与已安装的 App 的会话都已失效，清掉 `staging.<基础域名>` 的站点数据再开始。

**以首发配置演练正式上线、或恢复样板**（`operations.md` §3"首发配置"、§7.49，Q119m）：第 5 步改为下面的做法，第 6 步照旧。
样板的配置 `docs/quizbuks/first-launch-samples/` **还不在仓库**（等需求方的 5 个包文件，`operations.md` §7.49）：在那之前样板只能手工重建，首发的演练用示例 `docs/quizbuks/first-launch-sample/`（两个账号，同正式系统的做法）。

5'. **首发配置代替首个管理员**：把配置目录（演练正式上线用 `docs/quizbuks/first-launch-sample/`，样板入库后用 `docs/quizbuks/first-launch-samples/`；都是 `first-launch.yml` 与 `sponsors/`）复制到服务器的
   `/opt/apps/quizbuks-staging/first-launch/`（`compose.yaml` 以只读挂到容器的 `/var/lib/jabiz/first-launch`），按测试系统改其中账号的邮箱（须能收信、在 `allowedEmailDomains` 中）。
   在 `.env` 中**删去** `JABIZ_BOOTSTRAP_ADMIN_USER` 与 `JABIZ_BOOTSTRAP_ADMIN_PASSWORD`、删去 `QB_BOOTSTRAP_ADMIN_DONE=true`，加
   `JABIZ_FIRST_LAUNCH_CONFIG=/var/lib/jabiz/first-launch/first-launch.yml`，先再加 `JABIZ_FIRST_LAUNCH_DRY_RUN=true` 部署一次（试运行：日志列出问题或步骤后退出；容器会被重启而反复列出，看完即 `docker stop`），
   核对后删去 `JABIZ_FIRST_LAUNCH_DRY_RUN` 再部署（第 6 步）。
   **staging 的首发配置（2026-12-14 重置后的教训）**：
   - **以仓库样例为准**，只替换三处：账号（`accounts` 的键与姓名）、它们的邮箱、`allowedEmailDomains`。其他（运营商、发起方、发布、`platformMap`、`params`）照样例原样，不为 staging 另改。
   - **视频站点保持 `videos.quizbuks.com`**：`params.qb.video.mainland-accessible-sites` 照样例写 `bilibili,youku,tencent,videos.quizbuks.com`。staging 与正式共用这一个视频主机（官方包与发起方的视频都在那里），不写 `videos.staging.quizbuks.com`：
     写了不存在视频的主机，官方问答的卡片会冻结为"含境外视频"，中国大陆的学者答不了「怎样成为学者」等，上架后改参数也不会改变已上架的卡片。
   - **试运行的报错与警告都处理完再正式运行**：日志中的 `First launch: warning:` 与列出的问题逐条看完、改好，再试运行一次直到没有，才删去 `JABIZ_FIRST_LAUNCH_DRY_RUN`。
     官方问答、门槛问答的视频在中国大陆被判为境外即报错；其他发布的境外视频、站点参数中一个视频都对不上的主机给警告。邮件须已开启（`JABIZ_MAIL_ENABLED=true`）。首发完成（`DONE` 或 `EXPIRED`）后删去 `JABIZ_FIRST_LAUNCH_CONFIG`、
   加 `QB_BOOTSTRAP_ADMIN_DONE=true`、清空 `first-launch/`，再部署。内容阶段出错即从第 2 步（停应用、删库、清文件）重来。

然后从"5. 首次启动之后"（`operations.md` §3）开始演练：用首发配置的照其第 1–4 步（与正式那天相同）；用首个管理员的，首个管理员开启两步验证、`QB_SETUP` 的提案发布之后，照"不用首发配置时"第 3 步改回 `.env`
（删 `JABIZ_BOOTSTRAP_ADMIN_PASSWORD`、加 `QB_BOOTSTRAP_ADMIN_DONE=true`）并重新部署，这一步本身也是演练的一部分。

## 从 1.2 切到 1.3（一次性，2026-10-28）

1.3 第一次部署到某个环境时，Flyway 在那个库上执行 1.3 的迁移；之后那个库只能运行 1.3。按下面的顺序做，staging 先、production 后：

1. **1.2 停止自动部署**：合并 1.2 上的部署 PR（推送 `1.2/quizbuks` 不再部署，手动运行须填 `deploy-1.2`）。先做这一步，以免之后 1.2 的一次推送把 1.2 部署到已迁移的库上。
2. **补齐 `.env`**：1.3 比 1.2 多出的必需变量只有 `SHOPIFY_API_KEY` 与 `SHOPIFY_API_SECRET`（缺少即启动失败；还没有 Shopify 应用时填占位，密钥至少 32 个字符）。
   （2026-12-13 起 Shopify 缺省关闭，这两个变量只在"Shopify 的开关"打开时才需要。）
   部署前的检查会拦下缺少它们的部署；在这个检查之前（2026-10-28 staging 的第一次 1.3 部署），缺少它们时新镜像已迁移了库才启动失败，回滚到 1.2 也起不来：补上变量后重新运行部署即可。
   其余 Shopify 变量（`QB_SHOPIFY_*`）都有缺省值，见 `README.md` 的环境变量表与 `operations.md` §1。
3. **GitHub 的 Environments**：`staging`、`quizbuks-prod` 若设了 Deployment branches，改为允许 `1.3/quizbuks`、`1.3/quizbuks-release`（原来的 1.2 分支可以删掉）。
4. **重置 staging**：照上一节第 0–5 步（确认对象、可选备份、停应用、删库重建、清文件、首个管理员）。不做第 6 步：下一步的部署就是第一次部署 1.3。
5. **部署 1.3 到 staging**：合并把部署改为 1.3 的 PR（推送 `1.3/quizbuks` 即部署）。`docker logs -f quizbuks-staging-app` 直到健康、没有 `Platform check failed`，
   再照"首次启动之后"（`operations.md` §3）走一遍。
6. **production**：staging 确认之后，在 production 的 `.env` 补上第 2 步的变量，从 `1.3/quizbuks` 建 `1.3/quizbuks-release` 并推送（"一次性设置"第 3 步），再手动运行一次部署（上文"发布流程"）。

## 之后的部署

- **自动**：每次推送 `1.3/quizbuks`（staging）；production 由人手动运行（上文"发布流程"）。两者都是：构建并推送镜像（标签为提交 SHA）→ 按分支渲染站点、上传 compose 与站点 → `deploy-app.sh <APP_NAME> <SHA>`。部署失败时 `deploy-app.sh` 自动回到上一个标签。
  两个分支各自排队，互不等待。推送不再测试：合并进这两个分支的改动已在 PR 中检查（平台的 `ci.yml` 与 `quizbuks.yml`，两者都只对 PR 运行），
  启动检查与 `deploy-app.sh` 的健康检查拦住起不来的版本。合并前 PR 落后于目标分支时，先把目标分支合并进 PR、等检查通过再合并。
- **手动**：GitHub → Actions → **QuizBuks deploy** → Run workflow，分支选环境的分支，`image-tag` 留空即构建并部署该分支的最新提交。从其他分支运行时不构建、不部署。
- **回滚**：
  - Run workflow（分支选环境的分支）时在 `image-tag` 填旧的**完整** 40 位提交 SHA：跳过构建，以该提交自己的 compose 与站点模板部署这个已有的镜像。
    早于两个环境的提交（compose 中写死了 `quizbuks`、没有站点模板）一律拒绝，以免把 production 的容器当作 staging 替换；或者
  - 在服务器上 `/opt/infra/scripts/deploy-app.sh <APP_NAME> <旧 SHA>`（用的是服务器上现有的 compose 与站点）。镜像包是私有的时先登录 GHCR（有 `read:packages` 的个人令牌）：
    workflow 的登录只在它自己的临时 Docker 配置中，部署后即删除，不影响服务器上其他应用的登录。
  - **数据库迁移不随回滚撤销**：Flyway 只向前。回滚到更早的版本前确认其间没有新迁移（`backend/quizbuks/src/main/resources/db/migration` 与平台的 `db/jabiz`）：
    旧版本不认识新迁移改过的表结构，有新迁移时应修复后向前部署，而不是回滚。

## 旧镜像的清理

（F-F13，T8：以前每次部署都拉一个新镜像而从不删除，2026-11-05 staging 的磁盘因此用满，健康检查和回滚都失败了。）

- **自动**：部署成功后，工作流在同一个 SSH 会话中运行 `deploy/quizbuks/server/prune-images.sh`（随检查 `.env` 那一步上传到 `/opt/apps/<APP_NAME>/deploy-check/`）：
  1. 把部署的标签追加到 `/opt/apps/<APP_NAME>/deployed-images`（本环境的部署历史，只留最后 200 行）；
  2. 保留：`/opt/apps` 下每个有部署历史的环境最近部署过的 N 个不同标签，N 是该环境 `.env` 中的 `QB_DEPLOY_KEEP_IMAGES`（缺省 3，至少 2：正在运行的与一个可回滚的）；
     以及任何容器（运行中或已停止）正在用的镜像。staging 与 production 在同一台服务器、同一个镜像仓库，各自保留，互不删除；
  3. 删除本仓库（`ghcr.io/<仓库>-quizbuks`）的其余镜像，不强制（容器在用的 Docker 本身就拒绝删除）。其他仓库的镜像（数据库镜像、服务器上的其他应用）从不碰。
- **改保留数**：在环境的 `.env` 中设 `QB_DEPLOY_KEEP_IMAGES=<数>`，下次部署生效。值不是不小于 2 的整数时，部署前的检查（`required-env`）即拒绝，不会部署。
- **被删的镜像仍在仓库中**：回滚到它时（Run workflow 填 `image-tag`，或服务器上的 `deploy-app.sh`）会重新拉取，只是多花拉取的时间。
- **失败不影响部署**：部署已经成功，清理失败（Docker 不可用、历史文件不可写等）只在部署日志中写一行 `prune-images: … nothing deleted`，作业仍然成功；
  日志中每次都有 `prune-images: deleted <n> image(s) …; kept tags: …`。早于本功能的提交（回滚到它）不清理。
- **第一次清理**：功能上线后的第一次部署时，另一个环境还没有部署历史，它不在运行的旧镜像会被删掉（运行中的保留，回滚时重新拉取）。
- **核对**（部署之后）：在服务器上 `docker image ls ghcr.io/<仓库>-quizbuks`，每个环境不超过 N 个，加上容器在用的；`df -h /` 与 `docker system df` 看占用。
- **磁盘告警**：见 `operations.md` §5"应用的磁盘"。只有本环境的 LGTM 在运行时才有（正式环境必须开，staging 可选）。

## 维护模式

手工开关：本环境目录中存在 `maintenance/maintenance.lock` 时，Caddy 对**所有**请求直接返回维护页（`maintenance.html`），
状态码 503、`Retry-After: 300`、`Cache-Control: no-store`，请求不到达应用；删掉这个文件即恢复正常代理。Caddy 每个请求都检查这个文件，开关不需要重新加载 Caddy，
也不经过 workflow。

```bash
APP=quizbuks-staging          # production 为 quizbuks
# 开启
touch /opt/apps/$APP/maintenance/maintenance.lock
# 或者开启并写上预计恢复的时刻（ISO 8601，带时区；维护页显示"预计 今天 10:30 恢复"，按访问者的时区）
echo 2026-12-04T01:30:00Z > /opt/apps/$APP/maintenance/maintenance.lock
# 关闭
rm /opt/apps/$APP/maintenance/maintenance.lock
```

- **应用不在时自动显示**：没有锁文件、但 Caddy 连不上应用（`docker stop "$APP-app"`、重启、部署中的替换、尚未开始监听、崩溃）时，
  同样返回维护页（503、`Retry-After: 60`、`Cache-Control: no-store`）。只有 Caddy 连不上应用才算（它自己的 502）；应用自己回答的 503
  （`PROCESS_BUSY`、`QUERY_TIMEOUT` 等）照原样转发。计划内的维护仍先建锁文件：锁文件期间应用健康也不接请求，且 `Retry-After` 更长。
- **预计恢复的时刻**（Q122b，画板 ㊴）：锁文件存在时，Caddy 把它的内容以 `/.maintenance/until`（纯文本、不缓存）交给维护页；内容是一个将来的 ISO 8601 时刻时，
  维护页写"预计 今天 10:30 恢复"（明天、其他日子同理），空文件、看不懂的内容或已过的时刻什么也不写。**锁文件的内容任何人都读得到**：只写时刻。
- **维护页**（Q55，`docs/quizbuks/plans/Q55-maintenance-page.md`；Q122b 照画板 ㊴：标志、"正在维护"、预计恢复、"你的答题进度和奖品都不会丢。"、"再试一次"）：由 `node quizbuks-web/maintenance/build.mjs` 按品牌档案生成（名称、标志、配色，全部内联），
  只显示一种语言（链接的 `?lang=`，否则此浏览器在 App 中选过的语言，否则按时区：日本→日语，中国大陆、港澳台→中文，否则浏览器语言，否则英语），
  并每 10 秒请求一次访问者原来打开的地址（页面上不显示倒数），不再是 503 即自动回到那个页面。改了品牌档案或维护页后重新生成并提交（CI 检查）。
- 两个环境各有自己的开关，互不影响；同一服务器上的其他应用不受影响。
- 维护页由每次部署上传（`maintenance/maintenance.html`），锁文件 workflow 从不创建或删除：维护期间照常部署（例如修复后重新部署），维护页一直显示到手工关闭，
  可以先在服务器上确认应用健康（`docker logs "$APP-app"`）再关闭。
- 维护期间 Stripe 等的 Webhook（`/api/inbound/**`）也得到 503；Stripe 会自动重试（正式模式下至多 3 天，测试模式下只有几次），维护不长时关闭后照常送达。
  App 与商家后台的接口请求同样得到 503，页面显示请求失败，关闭后刷新即可。
- **第一次使用前给 Caddy 挂载这两个目录**。Caddy 读的是它自己容器内的路径，站点按 `/opt/apps/<APP_NAME>/maintenance` 与
  `/opt/apps/<APP_NAME>/well-known` 渲染；Caddy 容器看不到它们时，锁文件不起作用（网站照常代理），应用停掉时也只有空白的 502
  （经 Cloudflare 时是它的 "Bad gateway" 页）。只挂这两个子目录、只读，**不要挂整个 `/opt/apps`**：那里有各应用的 `.env`（密钥），
  整个挂进去，Caddy 一旦被攻破就能读到服务器上所有应用的密钥。

  ```bash
  # 1. Caddy 的容器名与 compose 文件
  docker ps --format '{{.Names}} {{.Image}}' | grep -i caddy
  docker inspect <Caddy 容器名> -f '{{index .Config.Labels "com.docker.compose.project.config_files"}}'
  # 2. 现有的挂载（只有 Caddyfile、站点目录与数据卷时，就要加下面的挂载）
  docker inspect <Caddy 容器名> -f '{{range .Mounts}}{{.Source}} -> {{.Destination}}{{"\n"}}{{end}}'
  ```

  在该 compose 文件中 Caddy 服务的 `volumes:` 下加上（容器内与服务器上同一路径，站点不必改；production 还没有时也可以先加，
  目录不存在时 Docker 建空目录）：

  ```yaml
      - /opt/apps/quizbuks-staging/maintenance:/opt/apps/quizbuks-staging/maintenance:ro
      - /opt/apps/quizbuks-staging/well-known:/opt/apps/quizbuks-staging/well-known:ro
      - /opt/apps/quizbuks/maintenance:/opt/apps/quizbuks/maintenance:ro
      - /opt/apps/quizbuks/well-known:/opt/apps/quizbuks/well-known:ro
  ```

  然后重建 Caddy（服务器上所有网站断开几秒）并确认：

  ```bash
  mkdir -p /opt/apps/quizbuks-staging/well-known /opt/apps/quizbuks/maintenance /opt/apps/quizbuks/well-known
  cd <compose 文件所在目录> && docker compose up -d <Caddy 服务名>
  docker exec <Caddy 容器名> ls /opt/apps/$APP/maintenance/maintenance.html
  ```

  挂的是目录，锁文件的建立与删除在容器中立即可见。Caddy 的 compose 已把服务器的 `/opt/apps` 挂在容器中另一个路径时，
  也可以不加挂载，把容器内对应 `/opt/apps` 的路径写入仓库变量 `QUIZBUKS_CADDY_APPS_DIR`（Settings → Secrets and variables → Actions →
  Variables）并重新部署。
- 开启后在浏览器（或 `curl -sI https://<本环境的域名>/`）确认返回 503 与维护页，再开始维护。

## Android App 的 assetlinks（Q49b）

Android App（`quizbuks-mobile/android`，`docs/quizbuks/plans/Q49b-android.md`）以 `https://<域名>/.well-known/assetlinks.json` 证明它属于这个域名：
没有它（或指纹不对）时 App 照常可用，只是顶部显示浏览器的地址栏，邮件链接不直接打开 App。由 Caddy 站点提供（维护模式中也能取到，所以不改用平台 17l 的 `jabiz.web.native-apps`）：

1. Settings → Environments → `quizbuks-prod` → Variables 中设两个变量（是公开的值，不是 secret）：
   - `QUIZBUKS_ANDROID_PACKAGE`：`com.quizbuks.app`（`twa-manifest.json` 的 `packageId`）；
   - `QUIZBUKS_ANDROID_CERT_SHA256`：Play Console →（本 App）→ 测试和发布 → 应用完整性 → 应用签名 中**应用签名密钥证书**与**上传密钥证书**的 SHA-256 指纹，以逗号分隔。
2. 部署一次（推送或手动运行部署 workflow）：workflow 以 `deploy/quizbuks/assetlinks.sh` 生成并检查 JSON，上传到服务器的 `/opt/apps/<APP_NAME>/well-known/assetlinks.json`；
   两个变量都没有时删除这个文件，只设了一个时部署失败。staging 缺省不设（App 只打开 production）。
3. 确认：`curl -s https://<域名>/.well-known/assetlinks.json` 返回这份 JSON（维护模式中也返回）；再以 Google 的
   [Statement List Tester](https://developers.google.com/digital-asset-links/tools/generator) 对包名与指纹测试一次。

Caddy 容器须能看到 `/opt/apps/<APP_NAME>/well-known/`，与维护页同一前提（见上节"第一次使用前给 Caddy 挂载这两个目录"）。

## Android App 的构建与上传（Q49b）

workflow `QuizBuks mobile`（`.github/workflows/quizbuks-mobile.yml`）：PR 与推送时检查并构建未签名的包；在 `1.3/quizbuks` 上手动运行（Actions → QuizBuks mobile → Run workflow）时
以上传密钥签名，`track` 为 `none` 时只把签名的 `.aab` 存为运行的产物（第一次上传要在 Play Console 手动做），为 `internal` / `alpha`（封闭测试）时上传到 Google Play。
版本号（versionCode）是运行编号加 100，每次运行都更大。

Settings → Environments → 新建 `play`（建议设 Required reviewers 与 Deployment branches 只允许 `1.3/quizbuks`），其 Secrets：

| Secret | 内容 |
|---|---|
| `ANDROID_UPLOAD_KEYSTORE_B64` | 上传密钥库的 Base64（`base64 -w0 upload.keystore`） |
| `ANDROID_UPLOAD_KEYSTORE_PASSWORD` / `ANDROID_UPLOAD_KEY_ALIAS` / `ANDROID_UPLOAD_KEY_PASSWORD` | 密钥库的密码、密钥别名与密钥密码 |
| `PLAY_SERVICE_ACCOUNT_JSON` | Google Cloud 服务账号的 JSON 密钥（在 Play Console 的"用户和权限"中只授予本 App 的发布权限） |

上传密钥丢失时不影响已上架的 App（用户安装的是 Google 以应用签名密钥签的包）：在 Play Console 申请重置上传密钥，并更新上面的 secrets 与 `QUIZBUKS_ANDROID_CERT_SHA256`。

## iOS App 的 apple-app-site-association（Q49c）

iOS App（`quizbuks-mobile/ios`，`docs/quizbuks/plans/Q49c-ios.md`）的 Universal Links 要域名上的 `https://<域名>/.well-known/apple-app-site-association`：没有它时邮件链接在 Safari 打开。
由 Caddy 站点提供，同 `assetlinks.json`：

1. Settings → Environments → `quizbuks-prod` → Variables：`QUIZBUKS_IOS_APP_ID` = `<Team ID>.com.quizbuks.app`（Team ID 在 Apple Developer 的 Membership 页）。
2. 部署一次：workflow 以 `deploy/quizbuks/apple-app-site-association.sh` 生成（`applinks` 只认 `/taker/*`；`webcredentials` 列出同一个 App，Q49c-2：没有它 iOS 不把系统浏览器登录的回调交回 App，App 中的第三方登录失败）并上传到 `/opt/apps/<APP_NAME>/well-known/apple-app-site-association`；变量没有时删除这个文件。
3. 确认：`curl -sI https://<域名>/.well-known/apple-app-site-association` 为 200、`Content-Type: application/json`、没有转向；Apple 的 CDN 缓存它，改了之后新装的 App 才看到（`https://app-site-association.cdn-apple.com/a/v1/<域名>` 可查 CDN 上的版本）。

## iOS App 的构建与上传（Q49c）

workflow `QuizBuks iOS`（`.github/workflows/quizbuks-ios.yml`，macOS 运行器）：PR 与推送时检查并构建不签名的包；在 `1.3/quizbuks` 上手动运行（Actions → QuizBuks iOS → Run workflow）时
以 App Store Connect API 密钥自动签名并上传，App Store Connect 处理完后出现在 TestFlight。构建号是运行编号加 100。

Settings → Environments → 新建 `appstore`（建议 Required reviewers 与 Deployment branches 只允许 `1.3/quizbuks`）：

| 名称 | 种类 | 内容 |
|---|---|---|
| `APP_STORE_CONNECT_KEY_ID` | secret | App Store Connect API 密钥的 Key ID |
| `APP_STORE_CONNECT_ISSUER_ID` | secret | 同一页的 Issuer ID |
| `APP_STORE_CONNECT_KEY_P8` | secret | 下载的 `AuthKey_<Key ID>.p8` 的全文（只能下载一次，自己另存一份） |
| `APPLE_TEAM_ID` | 变量 | Membership 页的 Team ID（10 位） |

密钥泄露或丢失时在 App Store Connect 吊销并新建，更新上面的 secrets；已上架的 App 不受影响。

## Google AdSense（已撤下）

**2026-12-19 起没有广告**：需求方原话"Google Adsense 广告全部删除了。不要了。"（理由之一：招商页面卖的是"没有浪费的广告费"，页面上出现传统展示广告正面矛盾）。
2026-11-02 加上的全部撤下：答题 App、发起方页面与招商网站 `/biz/` 的加载脚本（`qb/ads.ts`、`site.js` 的 `loadAds`）与头部的 `google-adsense-account` 标记、
三个前端 CSP 中 Google 的广告域名（`application.yml`，`QuizbuksAppIT` 检查不再有广告主机；`/biz/` 回到平台的缺省 CSP）、Caddy 站点的 `/ads.txt`（`server/site.caddy.tpl`）、
隐私政策草稿中关于 AdSense 与第三方 Cookie 的段落。e2e `no-ads.spec.ts` 检查三处页面不向 Google 的广告主机发请求。

- **隐私政策**：草稿（三语）已改回"不用 Cookie、没有广告"，须在管理后台以 `QB_LEGAL_PUBLISH` 发布新版本才对外生效（staging 与 production 各一次）。
- **AdSense 账户**（需求方操作，可选）：在"网站"中移除 quizbuks.com、关闭自动广告；不再需要审核。

### 上线前 quizbuks.com 与 staging 共用（2026-11-02 起，临时；**原因已不存在，可以撤销**）

这个安排是为了让 AdSense 先验证网站（AdSense 只接受 production 的域名 quizbuks.com，而 production 尚未部署）。2026-12-19 撤下广告之后**原因已不存在，可以撤销**；
是否、何时撤销由负责服务器的人决定（本仓库的改动不动服务器）。撤销之前，下面的说明照旧有效。

quizbuks.com 暂时由 staging 的应用回答：服务器上另有一个站点文件 `/opt/infra/sites/quizbuks-com-temp.caddy`（不由 workflow 管理，部署不会改它），
内容是 quizbuks.com（与 www）的 `ads.txt` 与反向代理到 `quizbuks-staging-app:8080`。证书用 Caddy 自己的（`tls internal`），
所以 Cloudflare 的 SSL/TLS 模式须为 **Full**（不是 Full (strict)；staging 用的是真证书，Full 下同样可用）：

```caddy
quizbuks.com, www.quizbuks.com {
	tls internal
	encode zstd gzip

	handle /ads.txt {
		header Content-Type "text/plain; charset=utf-8"
		header Cache-Control "public, max-age=3600"
		respond "google.com, pub-8399814237019515, DIRECT, f08c47fec0942fa0" 200
	}

	handle {
		reverse_proxy quizbuks-staging-app:8080
	}
}
```

- 共用期间，quizbuks.com 上的页面就是 staging 的应用；品牌自己的地址上页面不显示测试系统的横条（`qb/environment.ts` 的 `siteEnvironment()`），邮件中的链接是 `staging.quizbuks.com`。
- **撤销**（随时可做，或最迟在 production 第一次部署之前）：删除临时文件并重新加载 Caddy（命令见下一条）。之后到 production 部署之前，Caddy 没有 quizbuks.com 的站点，
  经 Cloudflare 访问是 **525**（握手失败）；裸域名的访问者看不到页面，staging.quizbuks.com 不受影响。撤销时可顺便删掉文件中的 `ads.txt`，或整个文件一起删。
- production 的站点用 Caddy 自动申请的证书；移交之后 Cloudflare 可以改回 Full (strict)。
- **移交（production 第一次部署之前，见上文"首次部署前"第 4 步）**：production 的部署会把 `site.caddy.tpl` 渲染成 quizbuks.com 的站点并指向 `quizbuks-app`。
  临时文件仍在时，Caddy 看到两个 quizbuks.com 的站点，拒绝整个配置（同一台服务器上的其他网站也无法重新加载）。所以在推送 `1.3/quizbuks-release` 之前：

  ```sh
  rm /opt/infra/sites/quizbuks-com-temp.caddy
  docker exec caddy caddy validate --adapter caddyfile --config /etc/caddy/Caddyfile \
    && docker exec caddy caddy reload --adapter caddyfile --config /etc/caddy/Caddyfile
  ```

  从这一刻到 production 启动完成，quizbuks.com 无法访问（几分钟）；staging.quizbuks.com 不受影响。

## 备份

production 的数据库 `quizbuks` 按服务器的方案备份；另外备份数据卷 `quizbuks_files`（上传的文件不在数据库中），并离线保存 `JABIZ_INTEGRITY_KEY`、`JABIZ_MFA_KEY` 与 `JABIZ_SEAL_KEY`。
staging 是否备份按需要决定（`quizbuks_staging`、`quizbuks-staging_files`）。恢复演练见 `docs/quizbuks/operations.md` §2。

### 备份的做法：pgBackRest + Cloudflare R2（需求方 2026-11-07 决定）

- **数据库**：pgBackRest 对整个共用 PostgreSQL 集群做 WAL 归档（RPO 约 1 分钟）和定期基础备份，存进 R2 的专用桶 `quizbuks-backup`，备份离开服务器之前由 pgBackRest 加密。
  集群中的每个库（`quizbuks`、`quizbuks_staging` 与同一实例上的其他库）都在里面。
  - `pgbackrest-pitr/`（repo1）：周日全量、其余每天差异，保证至少 14 天的时间点恢复；
  - `pgbackrest-monthly/`（repo2）：每月最后一天的全量，保留 120 个（10 年，凭证与分录，L-4）。
- **上传文件**：restic 每小时备份 production 的卷 `quizbuks_files`，存进同一个桶的 `restic-files/`，保留 48 个每小时、14 个每天、120 个每月的快照（staging 的文件不备份）。
- **谁会知道出了问题**（需求方 2026-11-07 选定）：**主渠道是外部的死人开关服务**（healthchecks.io 之类，`BACKUP_PING_URL_*`）：每次运行开始、成功、失败都去 ping，
  失败或"该来的 ping 没来"（任务没跑、整台服务器停了）由那个服务通知值班。**邮件是后备**：每个任务失败都另发邮件给值班（`BACKUP_MAIL_*`）。生产中两者都必须设置（`backup.env.rules`）。
  每小时的检查任务另外核对：最近的基础备份不超过 26 小时，WAL 归档没有失败。
- 文件都在 `deploy/quizbuks/backup/`：`Dockerfile.postgres`（带 pgBackRest 的 PostgreSQL 镜像）、`pgbackrest.conf`、`compose.postgres.example.yaml`（共用 postgres 要改的几行）、
  `backup.env.example` 与 `backup.env.rules`（设置与检查规则）、`backup.sh`（各个任务）、`systemd/`（定时器）。
- 以后文件改存进 R2（本文 3b）时，restic 这一部分改为桶对桶的复制，届时另行说明。

#### A. 在 Cloudflare 上（需求方做，一次）

1. **建桶**：Cloudflare 控制台 → R2 Object Storage → Create bucket。
   - Bucket name：`quizbuks-backup`（只放备份，不与文件的桶 `quizbuks-production` 合用）。
   - Location：Automatic；Default storage class：Standard。
   - 建好后，在桶的 Settings 中确认 **Public access 是关闭的**（不设 r2.dev 地址，不绑定自定义域名）。
   - 不设"对象生命周期"删除规则，也不设桶锁（Bucket lock）。保留与过期由 pgBackRest 和 restic 自己做：它们要改写自己的目录文件，锁住会让备份失败。
2. **建只给备份用的密钥**：R2 → Manage R2 API Tokens → Create API token。
   - Token name：`quizbuks-backup`。
   - Permissions：**Object Read & Write**（不要选 Admin）。
   - Specify bucket(s)：**Apply to specific buckets only**，只选 `quizbuks-backup`。
   - TTL：Forever（轮换时新建一个，换进 `backup.env`，确认下一次备份成功后再删旧的）。
   - 创建后页面**只显示一次** Access Key ID 与 Secret Access Key：立即存进密码管理器。同一页上的 S3 地址 `https://<账户 ID>.r2.cloudflarestorage.com` 也记下。
     不要发到聊天、邮件或问题记录里。
   - 这个密钥与应用存文件用的密钥（3b）**分开**：应用的密钥泄露时，拿不到备份；反之亦然。
3. **死人开关**（必做；以 healthchecks.io 为例，同类服务做法相同）：
   - **开账号**：https://healthchecks.io → Sign Up，用值班共用的邮箱注册（免费方案够用：20 个检查）。登录后在 Settings 中开启两步验证。
   - **建项目**：Projects → Create a project，名称 `QuizBuks backups`。
   - **建 4 个检查**（Add Check，每个填 Name、Schedule 选 Simple，Period 与 Grace 如下）：

     | Name | Period | Grace | 对应的任务 |
     |---|---|---|---|
     | `quizbuks-backup-pitr` | 1 day | 2 hours | 每天 03:10 UTC 的基础备份 |
     | `quizbuks-backup-monthly` | 1 day | 1 hour | 每天 23:40 UTC 的月末检查（非月末也会 ping 成功） |
     | `quizbuks-backup-files` | 1 hour | 30 minutes | 每小时的文件备份 |
     | `quizbuks-backup-check` | 1 hour | 30 minutes | 每小时的核对 |

   - **通知方式**：Integrations 中添加值班的邮箱（必要时再加短信、Telegram、Slack 等）；在每个检查的 Notification methods 中勾选。
   - **记下 ping 地址**：每个检查页面上的 `https://hc-ping.com/<一串 UUID>`。它就是这个检查的钥匙（谁有它谁就能报"成功"），按密钥对待：
     存进密码管理器，只写进服务器的 `backup.env`（下面 B.2），不要发到聊天或问题记录里。
   - 第一次 ping 到来之前，检查的状态是 New（不报警）；B.6 第一次备份后应变为 Up。

#### B. 在服务器上（值班的人照做）

**正式服务器**（用 `infra/install.sh` 装的）不用照 1–7 手工做，在自己的电脑上依次运行 `deploy/quizbuks/infra/setup-backup.sh`：`ssh -t <服务器> bash …/setup-backup.sh`
（逐项询问，密钥不回显；生成三个口令、检查、发一封测试邮件）→ `ssh <服务器> bash …/setup-backup.sh passphrases | pbcopy`（口令存进密码管理器）→
`ssh -t <服务器> bash …/setup-backup.sh start`（第一次备份，打开 pitr 与 monthly 的定时器）。files 与 check 的定时器在首发之后打开（第 6、7 步的命令）。可以重复运行，已有的口令绝不更换。

1. **放文件**：`/opt/infra/backup/` 下放 `deploy/quizbuks/backup/` 中的 `Dockerfile.postgres`、`pgbackrest.conf`、`backup.sh`；
   `systemd/` 中的 5 个文件复制到 `/etc/systemd/system/`。
2. **写设置**：复制 `backup.env.example` 为 `/opt/infra/backup/backup.env`，`chmod 600`，只有 root 可读。
   - 填入：R2 地址（不带 `https://`，用于 `PGBACKREST_REPO*_S3_ENDPOINT`；`RESTIC_REPOSITORY` 中带 `https://`）、桶名、上面的 Access Key ID 与 Secret（两处都填同一个）；
   - 三个口令各生成一个：`openssl rand -base64 48`，分别填进 `PGBACKREST_REPO1_CIPHER_PASS`、`PGBACKREST_REPO2_CIPHER_PASS`、`RESTIC_PASSWORD`；
   - **三个口令另存离线副本**（密码管理器 + 纸面或离线介质），与 `JABIZ_*` 密钥分开保管：没有口令，备份就打不开。
   - 死人开关：A.3 的 4 个 ping 地址填进 `BACKUP_PING_URL_PITR` / `_MONTHLY` / `_FILES` / `_CHECK`（必填）。
   - 邮件（后备）：`BACKUP_MAIL_SMTP_URL`（如 `smtps://smtp.example.com:465`）、`BACKUP_MAIL_USER` / `_PASSWORD`、`_FROM`、`_TO`（值班的邮箱）（必填）。
   - 检查：`tools/ops/env-check.sh --app-only /opt/infra/backup/backup.env deploy/quizbuks/backup/backup.env.rules`，没有 ERROR 才继续。
3. **做镜像**：`cd /opt/infra/backup && docker build -t postgres-pgbackrest:17 -f Dockerfile.postgres .`
4. **改共用 postgres 的 compose**（`/opt/infra` 中，先备份原文件）：照 `compose.postgres.example.yaml` 改 5 处——`image` 改为 `postgres-pgbackrest:17`；加 `init: true`（没有它，WAL 上传一出错数据库就会重启所有连接）；加
   `env_file: /opt/infra/backup/backup.env`；`command` 加 `wal_level=replica`、`archive_mode=on`、`archive_command=pgbackrest --stanza=main archive-push %p`、
   `archive_timeout=60`；加两个卷（`pgbackrest-spool`、`pgbackrest-log`）。服务名、数据卷、网络与密码都不动。
   确认数据目录：`docker exec postgres psql -U postgres -Atc 'show data_directory'` 应为 `/var/lib/postgresql/data`（`pgbackrest.conf` 的 `pg1-path`）；不同时两处改成一样再做镜像。
5. **重启一次**（几十秒，期间两个环境的应用都连不上库，会自己重连）：`docker compose up -d postgres`，确认
   `docker exec postgres psql -U postgres -Atc 'show archive_mode'` 输出 `on`。
6. **建仓库并做第一次备份**：
   ```sh
   /opt/infra/backup/backup.sh stanza                 # 在两个仓库建 stanza，并确认 WAL 能归档
   FORCE_FULL=true /opt/infra/backup/backup.sh pitr   # 第一次全量
   FORCE=true /opt/infra/backup/backup.sh monthly     # repo2 的第一个全量
   /opt/infra/backup/backup.sh files                  # 文件的第一次快照（建 restic 仓库）
   /opt/infra/backup/backup.sh check                  # 应输出 "newest backup in repo1 is 0 h old" 与 restic "no errors were found"
   docker exec -u postgres postgres pgbackrest info   # 两个仓库各有备份
   ```
7. **开定时器**：`systemctl daemon-reload && systemctl enable --now quizbuks-backup-{pitr,monthly,files,check}.timer`，
   `systemctl list-timers 'quizbuks-backup*'` 能看到下一次运行。healthchecks.io 上 4 个检查在各自第一次运行后变为 Up。
8. **试一次通知**：在 `backup.env` 的副本中把 `PGBACKREST_REPO1_CIPHER_PASS` 改错，`BACKUP_ENV=<副本> /opt/infra/backup/backup.sh pitr`：
   应失败，healthchecks.io 上 `quizbuks-backup-pitr` 变为 Down 并通知值班，同时收到后备的邮件。随后正常跑一次 `/opt/infra/backup/backup.sh pitr`，检查回到 Up。
   **最后删掉副本。**
9. **一周内做一次恢复演练**（下面 C），记入演练记录。

**回退**（不再用 pgBackRest 时）：compose 中的 `image` 改回原来的、去掉 `env_file` 与那 4 个 `-c` 参数（或改 `archive_mode=off`），`docker compose up -d postgres`，
`systemctl disable --now quizbuks-backup-*.timer`。桶中已有的备份保留，按保留期由人删除；在回退期间要另有备份方案（如每天 `pg_dump`）。

#### C. 恢复演练（每季度；上线前一次）

在隔离的环境中做，规则照 `docs/quizbuks/operations.md` §2.4（不能连正式的 Stripe、不能发邮件）。平台的脚本 `tools/ops/restore-drill.sh` 负责恢复、计时与核对：

```sh
# 1) 恢复到 T：新的空卷，副本绝不归档（脚本总是加 --archive-mode=off）
docker volume create drill-pgdata
DRILL_TARGET_TIME=2026-12-01T12:00:00Z DRILL_RESTORE_ONLY=true \
DRILL_PGBACKREST="docker run --rm -u postgres --env-file /opt/infra/backup/backup.env \
  -v drill-pgdata:/var/lib/postgresql/data postgres-pgbackrest:17 pgbackrest" \
DRILL_PGBACKREST_PG_PATH=/var/lib/postgresql/data tools/ops/restore-drill.sh

# 2) 启动恢复出的库：在只通向它的内部网络上；也要有 backup.env（取回 WAL 要用加密口令）
docker network create --internal drill-net
docker run -d --name drill-db --network drill-net --env-file /opt/infra/backup/backup.env \
  -v drill-pgdata:/var/lib/postgresql/data postgres-pgbackrest:17
docker exec drill-db psql -U postgres -Atc 'show archive_mode'   # 必须是 off

# 3) 文件：恢复到 T 之前最近的快照
docker volume create drill-files
docker run --rm --env-file /opt/infra/backup/backup.env -v drill-files:/restore restic/restic:0.17.3 \
  restore latest --host quizbuks-files --target /restore

# 4) 以核对模式启动应用并写演练记录（operations.md §2.4 的设置；DRILL_ENV_FILE 指向 drill-db 与 drill-files）：
#    QuizBuks 的三个核对模板；上线前的那一次与每次换密钥之前加 DRILL_ROTATE=true（上线清单"运维"要求）
DRILL_TARGET_TIME=2026-12-01T12:00:00Z DRILL_IMAGE=ghcr.io/staunch0515/jabiz-quizbuks:<生产的版本> \
DRILL_ENV_FILE=drill.env DRILL_DOCKER_ARGS="--network drill-net -v drill-files:/var/lib/jabiz/files" \
DRILL_TEMPLATES=qb.admin.verify-unbalanced-periods,qb.admin.verify-overdrawn-wallets,qb.system.recon-totals \
DRILL_ROTATE=true tools/ops/restore-drill.sh

# 5) 收拾
docker rm -f drill-db && docker volume rm drill-pgdata drill-files && docker network rm drill-net
```

要知道的：

- 第 1 步与第 4 步各写一份记录：第 1 步的记录有恢复用时，第 4 步的有核对用时（它写"Restore: not timed here"），RTO 是两者之和；**两份都**附在上线清单的"备份已测试"一项。
- 恢复出的库是**整个集群**（staging 等其他库也在里面），只用其中的 `quizbuks`。
- 从 repo2（月末全量）恢复用 `DRILL_PGBACKREST_REPO=2`，T 取该月末之后不久的时刻。
- 2026-11-07 在测试环境以 S3 替身演练：全量 171 MB 用 34 秒，恢复并启动到可用约 16 秒（数据量小）；生产的数字以首次演练为准。
