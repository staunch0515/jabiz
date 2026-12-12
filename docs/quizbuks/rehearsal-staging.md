# staging 重新初始化与彩排步骤

给需求方在测试系统（`staging.quizbuks.com`）彩排用：把 staging 清回空库，再从头走一遍首次上线要做的事。**只整理文档里已有的步骤**，每步写明依据（章节）；
文档里没有写清楚的标「**待确认**」，不猜。命令和细节以依据的文档为准，这里只给顺序和要看的结果。

依据文档（下文简称）：

- **DEPLOY** = `deploy/quizbuks/DEPLOY.md`；**运维** = `docs/quizbuks/operations.md`；**清单** = `docs/quizbuks/launch-checklist.md`；
  **手册** = `backend/quizbuks/src/main/resources/quizbuks/help/manual-app.zh.md`（学者使用 App）；**词表** = `docs/quizbuks/glossary.md`（界面里的叫法：学者、发起方、运营商、平台管理系统等）。

**正式环境用首发配置、不用首个管理员**（2026-12-12 注）：第 1–9 节按首个管理员与多人的做法写，是 2026-11 这一轮 staging 彩排的取法；要照正式那天的样子彩排，用 DEPLOY"重置 staging"的第 5' 步与 `first-launch-sample/`（两个账号，`two-account-setup.md`），顺序照 `launch-day-platform-steps.md` 第 1、2 节。

**这一轮彩排的取法**（总控 2026-11-10 答复；是 staging 的取法，不是正式环境的）：

- 奖励只有**到店兑换**与**电子奖品**（首次上线的范围；F-S4 还没做）。**学分（Kudos）与现金不在这一轮**，Stripe 测试模式的完整闭环（学分奖励、转账、打款）不做；首次上线用到的现金充值、退款、争议与核对按 `stripe-test-mode.md` 开头"首次上线与这份手册"另做（上线清单 1.3）。
- **收据与分录导出**（科目映射）这一轮不做，列为「以后」。**法律文本**用 `QB_SETUP` 建的占位草稿（`legal/README.md`），不贴正式文本。

## 0. 开始之前

- 只动 staging：名字都是 `quizbuks-staging`、`quizbuks_staging`、`quizbuks-staging_files`，生产的 `quizbuks`、`quizbuks_files` 一律不碰（DEPLOY「重置 staging」开头）。
- 要有：服务器的登录、staging 的 `.env`（`/opt/apps/quizbuks-staging/.env`）、能收信的几个邮箱（staging 发**真实邮件**，没有 Mailpit；Gmail 别名 `you+qb-sponsor-1@gmail.com` 这样的写法可以共用一个信箱）、
  每位管理员的验证器（TOTP）。
- 邮件必须是开着的：建管理员账号用邀请，要求 `JABIZ_MAIL_ENABLED=true`，否则 422 `MAIL_DISABLED`（运维 §3 第 4 步）。staging 现在**不确定**能否发信（DEPLOY「2. `.env`」「2b. 发信的服务器」、2026-11-08 的邮件故障），
  所以**首个管理员之后的第一步就是试一封邮件**（第 2 步第 3 点）；收不到就停下，把现象告诉总控。
- 需要的人（每人一个邮箱，一人一号，不共用账号）：首个管理员 `admin`（不用邮箱，由 `.env` 的变量创建）、财务管理员 1 位、内容管理员 1 位、超级管理员 2 位、运营商负责人 1 位（加第二位能审核的成员，见第 6 步）、发起方 1 位、学者 1 位。

## 1. 清空数据库并重新部署（DEPLOY「重置 staging（演练前）」第 0–6 步）

在服务器上，按顺序：

0. **确认对象是 staging**：运行 DEPLOY 第 0 步的检查，输出 `OK: quizbuks-staging / quizbuks_staging / quizbuks-staging_files`；不是就停下。
1. （可选）`pg_dump` 备份旧数据（第 1 步）。
2. **记下当前镜像并停掉应用**（第 2 步）：记下 `$SHA`，`docker stop quizbuks-staging-app`。
3. **删库重建**（第 3 步）：`DROP DATABASE … WITH (FORCE)`，再 `CREATE DATABASE … OWNER …`；角色与密码不变，`.env` 的数据库变量不改。
4. **清空上传的文件**（第 4 步）：清 `quizbuks-staging_files` 卷；`quizbuks-staging_secrets` 不动。
5. **让首个管理员重新创建**（第 5 步）：在 `.env` 写回 `JABIZ_BOOTSTRAP_ADMIN_USER` 与**新的** `JABIZ_BOOTSTRAP_ADMIN_PASSWORD`，删去 `QB_BOOTSTRAP_ADMIN_DONE=true`。
   平台密钥可以不变，也可以重新生成（顺便演练换密钥，「`.env`」一节）；换 `JABIZ_SEAL_KEY` 之前先看清单「测试环境（staging）」两条（旧的 Shopify 令牌与数字产品码在换密钥时读不出）——**库已经清空时不受影响**。
6. **重新部署同一个版本**（第 6 步）：`/opt/infra/scripts/deploy-app.sh quizbuks-staging "$SHA"`（或 GitHub Actions 的 QuizBuks deploy，分支 `1.3/quizbuks`，`image-tag` 填 `$SHA`）；`docker logs -f quizbuks-staging-app` 直到健康，且**没有** `Platform check failed`（DEPLOY「4. 第一次部署」、运维 §3 第 1 步）。
   第一次启动在空库上迁移，要一两分钟。
7. **外部的旧测试数据**（第 7 步；这一轮不用 Stripe，曾经用过时才需要）：Stripe（测试模式）里旧的顾客与 Connect 账户可在 Developers 中「删除所有测试数据」（端点与签名密钥不受影响）；浏览器里清掉 `staging.quizbuks.com` 的站点数据，已安装的 App 的会话已失效。

**看到什么**：应用健康；用首个管理员能登录 `https://staging.quizbuks.com/admin/`。

## 2. 首个管理员（DEPLOY「5. 首次启动之后」第 1、3 步；运维 §3 第 2 步）

1. 以 `admin` 登录 `https://staging.quizbuks.com/admin/`（密码是上一步 `.env` 里新写的），右上角用户名 →「安全设置」**开启两步验证**，保存恢复码，**记下绑定时显示的密钥**（以后重新绑定或用脚本登录时要用）。
2. 这时先不删 `.env` 里的首个管理员变量：后面要用首个管理员建人。**建好第二位超级管理员之后**再删（第 4 步末尾）。
3. **试一封邮件（先做这一步，再往下）**：在 `https://staging.quizbuks.com/sponsor/` 的登录页，用一个能收信的测试邮箱注册（会寄验证邮件），再点「忘记密码 / 找回密码」，确认**收到重置邮件**。
   收到：继续（这个账号之后可作彩排的发起方，第 6 步）。收不到：**停下**，写下现象（哪个邮箱、什么时间、页面提示、`docker logs quizbuks-staging-app` 里与邮件有关的行），告诉总控；排查见 DEPLOY「2b. 发信的服务器」。

## 3. QB_SETUP 与两位日常管理员（运维 §3 第 3–5 步前半）

按这个顺序（顺序有讲究，见运维 §3 第 5 步）：

1. **执行 `QB_SETUP`**（平台管理系统的「流程」页，要求二次验证）：建角色、账本科目、国家、业务参数；受控参数与审批规则作为**提案**提出（运维 §3 第 3 步）。
   以后每次部署新版本都要再执行一次（运维 §3 第 8 步）；彩排只做一次。
2. **建财务管理员**（`QB_ADMIN_FINANCE`，持有 `control.publish`）与**内容管理员**（`QB_ADMIN_CONTENT`）：首个管理员用 `SEC_USER_CREATE` 填用户名与**本人的邮箱**、**勾选 `invite`、不填密码**，再用 `SEC_USER_ROLE_ASSIGN` 分配角色；
   本人按邀请邮件里的链接（72 小时内有效）设密码，用邮箱登录，**绑定二次验证**。邮件没收到：在用户列表对该行执行「发送邀请」（`SEC_USER_INVITE`）。
3. **财务管理员发布 `QB_SETUP` 的提案**（运维 §3 第 5 步）：平台管理系统「数据 → SysControlChange」里状态为 `PROPOSED` 的行，行操作 `CONTROL_CHANGE_PUBLISH`（提出人不能发布自己提出的）。**包括两条职责分离规则**，且必须在第二位超级管理员出现之前发布。
   发布之前，发起方入驻和提交发布一律被拒。
   - 如果发布前财务管理员看不到这个视图：运维 §3 第 5 步说明了原因（`approval.read`）和补法。

**看到什么**：参数和审批规则生效；启动日志里没有 `QB_SETUP has not run yet` 一类的警告（运维 §3 第 8 步）。

## 4. 两位超级管理员（运维 §3 第 5 步后半、「受保护的授权」）

> 需求方说的「第二位管理员」在文档里是**两位超级管理员**（`QB_ADMIN_SUPER`），日常的财务与内容管理员是上一步。

1. **首个管理员建第一位超级管理员**（同样用邀请，本人设密码并绑定二次验证）。此后首个管理员退役，不能再做受保护的变更（403 `BOOTSTRAP_ADMIN_RETIRED`）。
2. **第一位超级管理员建第二位**（仍在建立期，当即生效）。第二位出现后**建立期结束**（永不回退）：此后受保护的变更要一位申请、另一位审批。
3. 试一次「一位申请、另一位审批」的角色分配（清单「至少两位超级管理员」一项的要求）。
4. 现在才把首个管理员的变量从 `.env` 删去：删 `JABIZ_BOOTSTRAP_ADMIN_USER` 与 `JABIZ_BOOTSTRAP_ADMIN_PASSWORD`，加 `QB_BOOTSTRAP_ADMIN_DONE=true`，
   再以 `deploy-app.sh quizbuks-staging <当前 SHA>` 重新部署（DEPLOY「5. 首次启动之后」第 3 步；这一步本身也是演练的一部分，DEPLOY「重置 staging」末段）。
   - 当前 SHA 用 `docker inspect quizbuks-staging-app -f '{{.Config.Image}}'` 冒号后的部分。

**注意**：给管理员账号的受保护权限，其密码必须由**本人**设定（用邀请），管理员知道过的密码不行（运维 §3 第 4 步，`TARGET_CREDENTIALS_NOT_OWN`）。

## 5. 参数与运营商（运维 §3 第 5 步末、第 6 步、§7.13）

1. **默认运营商**（必做，否则发起方入驻被拒 `QB_OPERATOR_DEFAULT_MISSING`，平台管理系统首页有红色提示）：超级管理员先为负责人建账户（`invite`），确认邮箱已验证，
   再在「运营商」新建运营商（名称、联系人、联系邮箱、负责人），第一个自动成为默认运营商；负责人的账号同时成为该运营商的**直营发起方**（运维 §7.13「第一个运营商」）。
2. **第二位能审核的成员**：直营发起方的发布由同一运营商的**另一位**成员审核（准备人不能审批）；只有负责人一人时每日核对报 `FEW_REVIEWERS`。
   做法在运维 §7.13「签下一个运营商」第 2–5 步：建账户、在运营商页面添加成员、给成员分配角色 `QB_OPERATOR`（**受保护的授权，要另一位超级管理员审批**）、成员登录 `/operator/` 并绑定二次验证。
3. **阶段一（推广期）的设置**（运维 §3「阶段一」清单，由超级管理员提出、财务管理员发布，都是受控参数）：
   - `qb.reward.default-methods`：F-S4b 起**空 = 没有任何方式**（`QB_SETUP` 提出的首个值即为空）；**首次上线由首发配置设为 `DIGITAL_PRIZE,OFFLINE_REDEEM`**（需求方 2026-12-13）。不经首发配置的彩排要用到奖励时二选一：明确发布 `OFFLINE_REDEEM,DIGITAL_PRIZE`（逗号分隔，所有发起方都可用；方式码取自代码 `RewardMethod`），或只对彩排的发起方单独开通（平台管理系统「发起方审核」页，`QB_SPONSOR_REWARD_METHODS_SET`，单个管理员，与缺省取并集）。也可以让发起方答平台图上的考试点亮门槛节点开通（可选，运维 §7.41）。
   - `qb.reward.max-per-attempt` = **`0`（不限）**——这是 staging 的取法；**正式环境须等法务给值**（运维 §3 阶段一第二条）。
   - `qb.review.sponsor.auto` = `true`、`qb.review.publication.auto` = `false`（发布一律在上架前审核）；
   - `qb.transfer.enabled` 保持 `false`，`qb.ai.enabled` 保持 `false`（清单「AI」一节）。
4. **条款**（运维 §3 第 9 步）：`QB_SETUP` 建的四种法律文本是 `[TEST PLACEHOLDER]` 草稿（`legal/README.md`）；这一轮**不贴正式文本**，保持占位，页面上看到占位字样是预期的。
5. **以后再做（这一轮不做）**：收据开具方（`qb.issuer.*`）与科目映射（`qb.journal.account.*`，运维 §3 第 6 步）、分录导出；正式的法律文本；Stripe 测试模式全流程。

**看到什么**：平台管理系统首页没有「请先建默认运营商」的提示；运营商页面显示两位可审核的成员。

## 6. 发起方入驻

1. 发起方在 `https://staging.quizbuks.com/sponsor/` 用邮箱注册，点邮件里的链接验证邮箱（也可用 Google 等登录，视 `.env` 的 `SPRING_PROFILES_ACTIVE`，DEPLOY「staging 环境」第 2 条）。
2. 在发起方页面「发起方资料」填基本信息，申请入驻并同意发起方条款（依据：运维 §3 第 9 步、§7.13「新发起方归谁」；发起方一侧的叫法见词表）。
3. 审核：阶段一设置了 `qb.review.sponsor.auto=true`（第 5 步第 3 点），入驻不逐个人工审核；否则由其运营商的成员在 `/operator/` 的审核队列里决定。
   - 以运维 §7.13 为准：审核即终审，由运营商的成员在运营商管理系统做。（`deploy/quizbuks/README.md` 里「内容管理员在 `/tasks` 审核」是 F-S1 之前的旧写法，已在本 PR 中改为指向 §7.13。）

**看到什么**：发起方页面的状态显示入驻已通过（`APPROVED`）；发起方页面「概况」的「你的运营商」卡片显示默认运营商的名称与联系方式（`help/your-operator.md`）。

## 7. 出题、发布、审核

1. 发起方在发起方页面建 Quiz（题目、选项、正确答案、时限），保存版本；需要的话也可以导入 `.quizbuks.json` 文件（`quiz-file-prompts.md`）或用内容包工具（`tools/quizbuks/content/README.md`，`apply` 可以反复运行）。
2. **奖励方式**：到店兑换（`OFFLINE_REDEEM`）或电子奖品（`DIGITAL_PRIZE`），按第 5 步第 3 点开通；发起方页面此时不显示钱包与充值（运维 §3 阶段一第一条）。
   - 电子奖品要发起方先装入码（流程 `QB_DIGITAL_CODES_LOAD`：粘贴码、一行一个；代码里的说明，设计见 `plans/Q33-digital-prize.md`）。**待确认**：发起方页面上的具体入口和操作文档里没有逐屏写。
3. 发起方走「发布」向导（共三步，保存时一次报告全部问题），选版本、时间、地区、及格线与奖励档，**提交**；提交后内容冻结（`plans/Q4-publishing.md` D-Q4-2、D-Q4-6）。
4. **审核**：发布一律在上架前审核（第 5 步第 3 点）。由该发起方所属运营商的成员在 `/operator/` 审核（运维 §7.13）；直营发起方的发布要由**另一位**成员审核。通过后上架；审核员拒绝以酒类、烟草或毒品为题材或奖品的问卷（运维 §3 阶段一第三条）。

**看到什么**：发布在发起方页面显示已上架；学者的 App 首页能看到它。

## 8. 学者答题领奖（手册 `manual-app.zh.md`，逐节照着走）

学者一侧不另写步骤，照手册的相应小节：

1. **开始使用**：用邮箱注册并打开我们发的链接（答题前须验证邮箱）；在 `/taker/welcome` 填名字和所在国家或地区（Quiz 按国家和地区提供）。
2. **找 Quiz**（首页 `/taker/`）：找到上架的那个发布（可搜索、筛选；已回答的默认不显示）。
3. **答题**（`/taker/p/…`）：看题目数、时间限制、最高奖励，点「开始答题」开始计时（每人一次机会），答完提交；结果页显示得分、是否通过和奖励。
4. **奖励**（手册「奖励」一节），按这个发布的奖励方式：
   - **到店领取的奖品**：在发起方的店里，打开右上角的菜单，点「扫码」（`/taker/scan`），扫描对方屏幕或海报上的码，再点要领取的奖品，在期限内领取。
   - **电子奖品**：码、券或链接出现在 App 中，点「查看奖品」，确认可以使用，或反馈问题。
   - 「历史」（`/taker/history`）列出回答过的每个 Quiz 及其结果和奖励。

**待确认**：发起方一侧的兑换处理（到店兑换、电子奖品的争议）在运营商管理系统里怎么操作，文档里只有运维 §7.13 一句概述，没有逐屏的步骤。

## 9. 彩排之后

- 把发现的问题写下来（现象、页面、时间、发起方或学者的账号、浏览器）；已知的常见问题先查 `docs/quizbuks/troubleshooting.md`。
- 要再来一遍：回到第 1 步（DEPLOY「重置 staging」）。
- 清单里「测试环境（staging）」两条在换 `JABIZ_SEAL_KEY` 之前要看（第 1 步第 5 点）。

## 10. 清空后恢复五个样板（F-F11c 演练；Q119m 起经首发配置；运维 §7.49）

这一节把运维 §7.49 的恢复排成演练的步骤，并给出记录表：每一步做什么、在哪里、由谁做、记哪个时间。命令与细节以依据为准（DEPLOY"重置 staging（演练前）"的第 5' 步）。
**部署**：每次合并到 `1.3/quizbuks` 都会自动部署到 staging（`.github/workflows/quizbuks-deploy.yml`）；演练用合并后自动部署的版本。样板配置与 5 个包将放在仓库 `docs/quizbuks/first-launch-samples/`，重置前不需要导出什么。

> **样板配置还没有进仓库**（Q119m 的后续 PR，等需求方的 5 个包文件）：在此之前不能照本节演练首发恢复，重置后按运维 §7.49 开头的提示手工重建样板。样板配置进仓库时删去这段提示。

### 10.1 步骤

0. **备份（必做）**：在服务器上做 DEPLOY"重置 staging（演练前）"第 0 步（确认对象是 staging），再做第 1 步 `pg_dump`。记下备份文件的名字与大小（`ls -l /root/quizbuks_staging-*.dump`），写进记录表；不贴文件内容。
1. **重置**：照 DEPLOY"重置 staging（演练前）"第 0–4 步（停应用、删库重建、清文件），只用 `quizbuks-staging`、`quizbuks_staging`、`quizbuks-staging_files` 这几个名字。
2. **放好样板配置并试运行**（DEPLOY 第 5' 步）：复制 `first-launch-samples/` 到 `/opt/apps/quizbuks-staging/first-launch/`，改账号的邮箱为演练的人能收信的地址；`.env` 去掉首个管理员、加 `JABIZ_FIRST_LAUNCH_CONFIG` 与 `JABIZ_FIRST_LAUNCH_DRY_RUN=true`，部署。日志列出步骤后应用退出（被重启也只是再列一遍），核对每个邮箱后 `docker stop quizbuks-staging-app`。
3. **正式运行**：去掉 `JABIZ_FIRST_LAUNCH_DRY_RUN`，重新部署同一个版本（DEPLOY 第 6 步），`docker logs -f quizbuks-staging-app` 看到"首发：内容已就位，开始对外服务"。记下开始部署与这一行的时刻。出错即从第 1 步重来。
4. **接受邀请**：每个账号的本人收邀请、设密码、在 `/admin/` 登录并绑定二次验证；一分钟内得到配置的角色（管理员也一样，运维 §3"首发配置"第 5 步）。
5. **加入发起方入口**：样板运营商的负责人与 5 位样板发起方在 `/sponsor/` 登录并"加入"（同意条款）。
6. **核对**：`/sponsor/` 中每位样板发起方看到自己的 Quiz、图与发布（30 个发布全部上线或待开始）；App 首页有样板的帖子；含电子奖品的发布答对后能领到 `SAMPLE-…` 的码（码池与共用码各试一个）。
7. **按需的人工事项**（运维 §7.49"首发不做的事"）：入驻赠送、邮件服务器的密码、中国大陆例外（运营商负责人在 `/operator/qb/operator/sponsors` 对含 YouTube 视频的样板发起方那一行点"设中国大陆例外"，原因写"样板：测试中国大陆访问"）、共享视频。
8. **收尾**：首发 `DONE` 后照 DEPLOY 第 5' 步删去 `JABIZ_FIRST_LAUNCH_CONFIG`、加 `QB_BOOTSTRAP_ADMIN_DONE=true`、清空 `first-launch/`，再部署。
9. **观察项：千题库的两个操作**（上线清单"性能"的观察项，目标每项 10 秒以内）：先把 1000 题的样板 Quiz 另存一份（`/sponsor/quizzes` 中导出 Quiz 文件，再以新 Quiz 导入）。一位发起方对这个副本做两件事并计时：以一个 200 题三语的 Quiz 文件导入并替换它的内容；然后删除它。
10. **中国手机核对**（`china-access-check.md`）：设了例外的 YouTube 发布能答；没设的显示"该内容在你所在的地区不可用"；`/api/client/region` 显示 `CN`（staging 已放地址库时）。

### 10.2 记录表

每一步写开始与结束的时刻（`HH:MM:SS`）与操作次数（点击"确定"、做出一项决定、上传一个文件，各算一次）。出错或卡住时写现象、页面上的错误码或提示原文（首发的日志写"位置 | 问题 | 怎么改"或失败的步骤与原因），另存截图，不写密码、令牌、验证码或兑换码。参加的人只写角色与名字，不写账号编号或邮箱。

- 演练日期：
- 备份文件的名字与大小（第 0 步）：
- 部署的版本（`docker inspect quizbuks-staging-app -f '{{.Config.Image}}'` 冒号后的部分）：
- staging 是否已放 IP 地址库（§7.24）：是 ／ 否

| 步 | 谁 | 开始 | 结束 | 用时 | 操作次数 | 出错或卡住 |
|---|---|---|---|---|---|---|
| 0 备份 | 有服务器权限的人 | | | | | |
| 1 重置 | 有服务器权限的人 | | | | | |
| 2 放好配置并试运行 | 有服务器权限的人 | | | | | |
| 3 正式运行（内容阶段） | 有服务器权限的人 | | | | | |
| 4 接受邀请 | 每个账号的本人 | | | | | |
| 5 加入发起方入口 | 负责人 + 5 位样板发起方 | | | | | |
| 6 核对 | 需求方 | | | | | |
| 7 按需的人工事项 | 各负责人 | | | | | |
| 8 收尾 | 有服务器权限的人 | | | | | |
| 9 千题库：替换、删除 | 一位发起方 | | | | | |
| 10 中国手机核对 | 在中国的测试人 | | | | | |

千题库的两个操作（第 9 步；本地实测：替换 8–11 秒，删除约 7 秒）：

| 操作 | 点确定的时刻 | 页面显示完成的时刻 | 用时 |
|---|---|---|---|
| 以 200 题三语的文件替换 | | | |
| 删除 | | | |

结论：
- 第 3 步（内容阶段）的用时，与 `SampleFirstLaunchIT` 的本机实测相比：
- 千题库的两个操作是否都在 10 秒以内：是 ／ 否。超过时按 `plans/impl/F-F11.md` §10"超过 10 秒时的分步办法"处理。
- 发现的问题（高 ／ 中 ／ 低）与去向：

演练后，把实测写回运维 §7.49 的"实测"与上线清单。

## 11. 运营商的月结算（F-M12；月初在真实时钟下人工核对一次）

端到端测试做不出这一步（它每次用新库，运营商当天才建，没有已结束的月份可结），自动化的覆盖是 `OperatorSettlement*IT` 与场景回放 `scenarios/qb/operator-settlement-gift.yml`（固定时钟）。所以在 staging 上，**有费用的那个月结束之后**（每月 2 日 02:13 起，日本时间；该月的配送费、曝光费与后付账单都齐了才结，最多等到月末之后 `qb.operator.settlement.readiness-max-days` 天）人工看一次。规则见运维 §7.60，结算单各行见帮助 `help/operator-settlement.md`。

1. **运营商看自己的结算**：运营商负责人在运营商管理系统「结算」（`/operator/qb/operator/settlements`）找到上个月那一行：平台费（税前）、其中成本部分、其中赠送额度支付、分成、赠送额度扣回、扣回结转到下月各列有数；没有"抽成"列。点开这个月看明细：每笔费用、作废、赠送额度支付各一行，按发起方、种类，迟到的有标记；导出一次。下载结算单 PDF，各行与列表一致。
2. **账户**：「账户」的余额 = 以前的余额 + 这张结算的应付金额；扣回没扣完时，页面提示下月继续扣。
3. **平台管理系统**：财务在「运营商结算」看到同一行与同样的明细；"等待中的结算"里没有这个运营商（结算了就不在了）。
4. **每日核对**：结算后的第二天，每日核对里没有 `OPERATOR_SETTLEMENT_*`、`GIFT_RECOVERY`、`OPERATOR_CHARGE_NO_OPERATOR` 的差异。有的照运维 §7.60 处理并记下。
5. **记录**：月份、运营商、应付金额、明细行数、核对结果、截图（列表、明细、PDF、账户）。

## 待确认的汇总

已由总控答复（2026-11-10）并写进上文：邮件（先试一封）、收据与分录导出（以后）、法律文本（占位）、`qb.reward.max-per-attempt`（staging 填 `0`）、入驻由运营商成员审核、奖励方式（到店兑换与电子奖品）、学者一侧（照手册）。

仍要在彩排中确认的：

1. staging 的邮件能不能发（第 2 步第 3 点的结果）。
2. ~~`qb.reward.default-methods` 写两种是否被接受~~：已确定（F-S4b）——写两种即两种都开通；空即没有任何方式。（第 5 步第 3 点）
3. 电子奖品：发起方装码的页面入口与操作；到店兑换、电子奖品争议在运营商管理系统里的处理步骤——文档里没有逐屏写。（第 7、8 步）

## 12. 每日核对在大账本上的耗时（F-M14b；`plans/impl/F-M14.md` §7"核对耗时"）

目的：账本长大之后，每日核对 `qb.reconcile` 的各个模板仍在数据视图的查询时限（5 秒，`DatasetDefinition` 的缺省）以内，整个任务在下一次运行之前结束。本地机器没有代表性，所以在 staging 上做，跟在一次压测之后（压测留下大量充值、答题、奖励与费用的过账）。

1. staging 的数据库已开 `pg_stat_statements`（运维 §2.2）。
2. 从另一台主机对 staging 跑压测：`LOAD_ALLOW_REMOTE=yes`，`LOAD_DB_URL` 等指向 staging 的库，其余 `LOAD_*` 参数照运维 §6。压测开始时会重置 `pg_stat_statements`，所以第 3 步的数字只含这次压测之后的语句。
3. 压测结束后，用 `JOB_RUN_REQUEST`（`POST /api/jobs/qb.reconcile/runs`，带计划时刻与原因）补跑一次 `qb.reconcile`，补跑 2～3 次更好。核对页上该次运行的状态应为 `OK`；有差异先按 §7.55 处理，耗时照记。
4. 在 staging 的库里记下各核对模板的耗时：

   ```sql
   SELECT left(query, 80) AS statement, calls, round(mean_exec_time) AS mean_ms, round(max_exec_time) AS max_ms, rows
   FROM pg_stat_statements
   WHERE query NOT LIKE '%pg_stat_statements%'
   ORDER BY max_exec_time DESC LIMIT 30;
   ```

   核对任务的语句一般排在最前；对照模板（`qb.system.recon-*`，每个一条语句）的正文认出各行。整个任务的耗时看 Grafana 的 `jabiz_job_run_milliseconds{job="qb.reconcile"}`，或核对页上该次运行的计划时刻与检查时刻之差。
5. **判断**：每个模板的 `max_ms` 低于 5,000（建议留一半余量，即 2,500 以下）；整个任务在 1 分钟以内。超过的模板记下来交开发（加索引或按领域再拆），不改时限。
6. 结果写进 `perf/`（日期、账本的行数 `SELECT count(*) FROM ledger_entry_version`、各模板的 mean / max、任务耗时），并在 `launch-checklist.md`「性能」的对应一行签字。
