# 上线当天的平台步骤（值班的人照做）

上线清单（`launch-checklist.md`）中属于平台的各项，按要做的顺序排成一张单子：每步写明在哪里做、命令、应看到什么。
详细说明仍以 `deploy/quizbuks/DEPLOY.md`、`operations.md` 与平台的 `docs/guide/platform-operations.md` 为准；本页只排顺序、给出可照抄的命令。
做完一步在上线清单对应的项写上确认人、日期与依据（命令的输出或演练记录）。

"本机彩排"一栏：2026-11-08 S1 在本机按本页走过的结果（本机没有 Docker 与 Grafana，标"服务器上做"的只能在服务器或测试环境上做）。

## 0. 前一天：测试环境（staging）

照做的详细步骤（准备、每步应看到什么、不对时怎么办、记录表）：`alert-test-fire.md`。QuizBuks 自己的规则一起试发（`ALERT_FOLDERS="jabiz quizbuks"`、`ALERT_FAKES`，平台 17zz9）。

| # | 做什么 | 命令 / 位置 | 应看到 | 本机彩排 |
|---|---|---|---|---|
| 0.1 | 告警的规则全部能求值 | 在服务器上，staging 的 Grafana：`GRAFANA_URL=http://localhost:3001 GRAFANA_USER=… GRAFANA_PASSWORD=… tools/ops/alert-fire-test.sh rules` | 每条规则 `ok`；QuizBuks 的文件夹 `quizbuks` 也在 | 服务器上做（规则的渲染与格式由 CI 的 `alerts.test.sh` 检查，已通过） |
| 0.2 | 值班的人收到测试告警 | 同上，`… alert-fire-test.sh notify` | 值班邮箱收到 Grafana 的测试邮件 | 服务器上做 |
| 0.3 | 每条规则能进入 pending / firing | 同上，`… alert-fire-test.sh fire` | 列出的每条规则 `pending` 或 `firing`（一小时内自行消失） | 服务器上做 |
| 0.4 | 磁盘告警（F-F13 的验收） | 同上，`… alert-fire-test.sh disk /var/lib/docker` | 磁盘告警进入 pending 后脚本删去临时文件 | 服务器上做 |
| 0.5 | 应用停 5 分钟的告警 | `docker stop quizbuks-staging-app`，等 5 分钟，`docker start quizbuks-staging-app` | 收到 `jabiz-metrics-absent` | 服务器上做 |
| 0.6 | 测试环境的横条 | 打开 staging 的 App、发起方页面与平台管理系统的登录页 | 顶部**有**"测试环境"的横条 | 服务器上做 |

## 1. 正式环境的设置文件

正式系统**用首发配置初始化，不设首个管理员**（`launch-checklist.md` 2.2，`operations.md` §3"首发配置"，一页说明 `first-launch-guide.md`，两个账号的分工 `two-account-setup.md`）。
`JABIZ_FIRST_LAUNCH_CONFIG` 与 `JABIZ_BOOTSTRAP_ADMIN_*` 互斥：两者同时出现，镜像的入口脚本与平台都拒绝启动。首个管理员的做法只用于没有首发配置的系统（以前建好的测试系统），见 `DEPLOY.md`"5. 首次启动之后"的"不用首发配置时"。

| # | 做什么 | 命令 / 位置 | 应看到 | 本机彩排 |
|---|---|---|---|---|
| 1.1 | 按 `DEPLOY.md`"2. `.env`"写好 `/opt/apps/quizbuks/.env`（**不写** `JABIZ_BOOTSTRAP_ADMIN_USER` / `_PASSWORD`，邮件 `JABIZ_MAIL_ENABLED=true` 必须开着：没有邮件寄不出邀请）；四把平台密钥各自 `openssl rand -base64 48`，`JABIZ_INTEGRITY_KEY`、`JABIZ_MFA_KEY`、`JABIZ_SEAL_KEY` 另存离线副本 | 服务器 | — | 按模板写出的文件通过 1.2 |
| 1.2 | 部署工作流的检查（缺少、过短、格式） | `sh deploy/quizbuks/server/check-env.sh /opt/apps/quizbuks/.env deploy/quizbuks/server/required-env` | 无输出、退出码 0 | 通过 |
| 1.3 | 首发配置放到服务器：把需求方改好的配置目录（`first-launch.yml` 与 `sponsors/`，从 `docs/quizbuks/first-launch-sample/` 复制后改，真实邮箱只在服务器上这一份）放到 `/opt/apps/quizbuks/first-launch/`（`compose.yaml` 只读挂到容器的 `/var/lib/jabiz/first-launch`）；`.env` 加 `JABIZ_FIRST_LAUNCH_CONFIG=/var/lib/jabiz/first-launch/first-launch.yml` | 服务器 | — | 服务器上做 |
| 1.4 | 平台的设置检查 | `tools/ops/env-check.sh /opt/apps/quizbuks/.env deploy/quizbuks/server/env-check.rules` | `0 error(s)`；`JABIZ_FILES_LOCAL_ROOT` 的警告（镜像中已设）看过即可 | 首个管理员的做法彩排过（2026-11-08，`0 error(s), 1 warning(s)`）；首发配置的做法在测试系统上演练（清单 2.2 第一项） |

## 2. 第一次部署与首发

| # | 做什么 | 命令 / 位置 | 应看到 | 本机彩排 |
|---|---|---|---|---|
| 2.1 | 先把 quizbuks.com 从 staging 移交出来（否则 Caddy 拒绝整个配置） | `DEPLOY.md`"4. 第一次部署" | — | 服务器上做 |
| 2.2 | **试运行**：`.env` 再加 `JABIZ_FIRST_LAUNCH_DRY_RUN=true`，部署 | 推送 `1.3/quizbuks-release`，或 Actions → **QuizBuks deploy**；`docker logs quizbuks-app` | 有问题：启动失败，日志逐条"位置 \| 问题 \| 怎么改"，改配置再试；没有问题：日志列出全部步骤后退出（容器被重启会反复列出，看完即 `docker stop quizbuks-app`）。逐个核对日志中的邮箱 | 测试系统上演练（`operations.md` §3"首发配置"第 2 步） |
| 2.3 | **正式运行**：删去 `JABIZ_FIRST_LAUNCH_DRY_RUN`，在空库、空的文件卷上重新部署当前的 SHA | `DEPLOY.md`"5. 首次启动之后"第 2 步 | 工作流绿；日志"首发：内容已就位，开始对外服务"，没有 `Platform check failed`；内容就位之前对外 503 `FIRST_LAUNCH_IN_PROGRESS` | — |
| 2.4 | 内容阶段出错 | 日志写出失败的步骤与原因后退出 | 按日志改配置 → 停应用、删库重建、清空文件卷 → 从 2.2 重来（首发不续做） | — |
| 2.5 | **等人阶段**：账号 A、B 收到邀请，本人设密码、在 `/admin/` 登录并绑定二次验证，一分钟内得到配置的角色（账号 A 的超级管理员最后授予，`two-account-setup.md`） | 邀请邮件；`/admin/` | 角色到位；运营商的成员在得到角色后加入运营商 | — |
| 2.6 | **超级管理员的指纹确认**（**平台 PR #1036 已在 `1.3/platform` 去掉这一步，同步到 `1.3/quizbuks` 之后删去本行**）：日志 WARN 给出账号 A 的 12 位指纹与绑定时刻，与本人核对后写进 `JABIZ_FIRST_LAUNCH_CONFIRM_ADMINS`，重新部署当前的 SHA | `.env`；`DEPLOY.md`"5. 首次启动之后" | 一分钟内账号 A 得到 `QB_ADMIN_SUPER` | — |
| 2.7 | 首发结束（`DONE`，或 14 天后 `EXPIRED`）：报告邮件寄给 `report: true` 的账号，列出剩下的人工事项（清单 2.2"正式系统的首发"） | 报告邮件 | 每项人工事项有人负责 | — |
| 2.8 | **撤下首发配置**：从 `.env` 删去 `JABIZ_FIRST_LAUNCH_CONFIG`，加 `QB_BOOTSTRAP_ADMIN_DONE=true`，清空 `/opt/apps/quizbuks/first-launch/`，重新部署当前 SHA | `DEPLOY.md`"5. 首次启动之后"第 4 步 | 健康 | 首个管理员的做法中同一步（删两个变量、加这一行）彩排过 |
| 2.9 | 平台的设置检查，这次必须 0 错误 | 同 1.4 | `0 error(s)`，`.env` 中没有 `JABIZ_FIRST_LAUNCH_*` 与 `JABIZ_BOOTSTRAP_ADMIN_*` | 通过（`0 error(s), 1 warning(s)`，首个管理员的做法） |
| 2.10 | 正式环境没有横条 | 打开 App、发起方页面与平台管理系统的登录页 | 顶部**没有**"测试环境"的横条、标题没有 `[TEST]` | 服务器上做 |

## 3. 备份与恢复演练（加密钥轮换）

前提：`DEPLOY.md`"备份的做法"A、B 已由需求方与值班的人做完（WAL 归档与每日全量在跑，`pgbackrest info` 有全量备份）。

| # | 做什么 | 命令 / 位置 | 应看到 | 本机彩排 |
|---|---|---|---|---|
| 3.1 | 选 T（如一小时前），恢复到新的空卷（只恢复） | `DEPLOY.md`"C. 恢复演练"第 1 步（`DRILL_RESTORE_ONLY=true`） | `restored in …s`；写出第一份记录（恢复用时） | 本机 pgBackRest（加密仓库）：1 秒 |
| 3.2 | 启动恢复出的库，确认不归档 | 同上第 2 步；`show archive_mode` | `off` | `off`；恢复点之后的那次登录不在副本中（4 条操作而不是 5 条） |
| 3.3 | 文件恢复到 T 之前最近的快照 | 同上第 3 步 | — | 服务器上做（本机没有文件） |
| 3.4 | 核对与密钥轮换 | 同上第 4 步（三个模板与 `DRILL_ROTATE=true`） | 记录的 `Result: PASSED`；三段（生产密钥、新密钥加旧密钥重新加密到底、只用新密钥）每项 `passed` | **PASSED**，三段各 16–17 秒：1 个二次验证重新加密、三个模板都没有行 |
| 3.5 | 收拾 | 同上第 5 步 | — | — |
| 3.6 | 两份记录都附在上线清单"运维"的"备份已测试"一项；RTO = 3.1 的恢复用时 + 3.4 的核对用时 | — | — | — |

## 4. 安全的最后几项

| # | 做什么 | 命令 / 位置 | 应看到 |
|---|---|---|---|
| 4.1 | 全部管理员有二次验证、管理员角色"要求二次验证"；两账号的做法下只有一位超级管理员、建立期不结束（清单末"带着未完成项上线的决定"），以后有了第二个人再结束建立期 | 平台管理系统的用户与角色页；`operations.md` §3；`two-account-setup.md` | — |
| 4.2 | 依赖与镜像的已知漏洞 | `security/dependency-review.md`；部署的镜像来自已合入平台 17zz6 的提交 | QuizBuks CI 的"Image vulnerability report"中 `app.jar` 没有高、严重条目 |
| 4.3 | 数据库与管理端口不对公网开放、只经 HTTPS | `ss -ltnp` 只在内部地址；`curl -I http://quizbuks.com` 转到 https | — |

## 5. 上线之后的第一周

- 每天看一次 Grafana 的告警列表与 `jabiz.keys.*`、`jabiz.auth.refresh.reuse` 等仪表（`platform-operations.md` §5）。
- 第一次真实的每日核对（`qb.system.recon-totals`）结果为没有行。
- 恢复演练改为每季度一次（`DEPLOY.md`"C."），换密钥之前再做一次带 `DRILL_ROTATE=true` 的。
