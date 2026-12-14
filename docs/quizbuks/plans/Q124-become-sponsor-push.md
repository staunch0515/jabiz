# Q124 扫运营商的码成为发起方（需求方 2026-12-13）

画板（已确认）：学者原型 v263（1797165151-6f61）第 11 轮 ㉕+ ㉕+a–h、㉖+ 的「成为发起方」一行；
发起方原型定稿 1797166659-0d83（PR #1060）S5g、S5a、S5b、S5c、O1（短链 `quizbuks.com/r/<推送码>`，赠送额度写「金额按平台设定」）。

不在本包：撤下发起方的「挑战与成就」页与发起方平台图；提供 / 赞助权益改为运营商审核开通（O2）；首发官方内容的题目（另一会话，
本包只给接口 `sponsorGate: true`）。

## 0. 六条决定 → 实现

| 决定 | 实现 |
|---|---|
| 1 门槛题不是技能图上的点 | 新受控参数 `qb.become-sponsor.publication`（发布编号）取代 `qb.tree.gate.sponsor-apply-node`；门槛 = 本人有 `QbSponsorGatePass` |
| 2 推送码、永不自选、App 进来归平台 | `QbOperatorPushCode`（随机、停用即换新）；`/r/<码>` → `/taker/become-sponsor?op=<码>`；没有码 = 平台运营（`default_for_new`）；任何接口都不接受运营商编号 |
| 3 归属在服务器、随答题 | 开始答题时把码写进会话 `qb_attempt.push_code`；第一次合格时写 `QbSponsorGatePass`（码、运营商、会话），之后不变；申请时据此写 `QbSponsorOperator`；去掉 `trial/claim.ts` 的 localStorage |
| 4 赠送额度 | 合格时按 `qb.fee-credit.grant.basic` 冻结金额记在通过记录上；审核通过后经 `QB_FEE_CREDIT_GRANT`（来源 `ONBOARDING`、键同运营商确认的那一个，所以至多一次）到账；不进学分记录 |
| 5 手机 → 电脑 | 合格页「发到我的邮箱」：`joinEntry('sponsor')` 后调 `QB_BECOME_SPONSOR_LINK_SEND`，事件消费者以 `MailTemplate.signInLink(30 分钟)`（入口 sponsor）寄出；三语；电脑上 S5a 条款 → S5b 公司资料（运营商卡固定）→ S5c 等待审核；运营商加「介绍」 |
| 6 推送进来的不要求先成为学者 | 门槛题的发布在开始时跳过学者门槛（`ScholarGate`），不出现在首页与搜索 |

## 0. 实现与下文计划的不同（124a，以此为准）

- **合格另记一行 `qb_become_sponsor_pass`**（代码审查后改）：会话记下 `push_code`、`trial_key`、`round`（门槛题的会话一律有 `round`），第一次合格由事件 `qb.become-sponsor.passed` 的消费者另记一行（每人一行），因为官方知识问答重新发布后参数指向新的发布，只按会话找不到之前的合格。写入之前（事件尚未投递）照旧以参数所指发布的合格会话为准。
  "第一次合格即定"由"合格之后不能再开始"与记录"每人一行、只写一次"保证；运营商在申请时按记录（或会话）的码解析（码到运营商的对应不可变），所以不另存运营商与赠送状态。
  记录在 `TakerErasure` 中随账号删除。V171 因此是推送码表、会话的三列与这张记录表；V172 以 `CONCURRENTLY` 建会话推送码的部分索引（O1 的计数）。
- **再挑战**：不是原地重置，而是在开始锁内删去完成而未合格的会话、插入第 `round + 1` 轮（同一条唯一约束兜底，乱序种子为 `发布#轮次`）。普通发布的路径与语句预算不变。
- **赠送**：金额不在合格时写入，而在批准后由 `QB_BECOME_SPONSOR_GRANT` 按合格时刻（`submittedAt`）读参数（开关与金额都按那一刻），等价于冻结；
  两端页面的金额由模板 `qb.app.become-sponsor-grant` / `qb.sponsor.become-sponsor-grant` 以同一时刻读出（协调会话答复第 3 点：显示冻结的实际金额）。
  事件漏掉的由每日任务 `qb.become-sponsor-grant-retry`（模板 `qb.system.become-sponsor-grants-due`）补上。
- **首发**：参数在门槛题**保存之后、提交之前**设（不是上架之后），提交时因此按门槛题看待（不要求奖励方式，`PublicationEditing.gatePublication`）。
  零奖励的草稿保存时不再因奖励方式被拒（提交时照旧要求，绑定节点或门槛题除外）。
- **邮件**：消费者在超过链接有效期（30 分钟）后不再寄；`to` 是发起方入口的 `app-path` + `apply`。平台的邮件链接只让持有入口角色的账号登录，
  所以合格页先 `joinEntry('sponsor')` 再请求邮件（流程本身不查角色，页面负责顺序，`SponsorSignUpGateIT` 覆盖）。
- **获客试答**：`qb.public.prospect-trial` 返回运营商当前的推送码，试答页的注册链接用它；`ApplyInput.trialKey` 在 124c 去掉前仍接受（旧页面）。

## 1. 后端（PR 1：`1.3/quizbuks-124a-become-sponsor`）

### 1.1 迁移 V171（一个脚本）
- `qb_operator_push_code`（普通表，只经流程写）：`code_id uuid` 主键、`code text UNIQUE`（10 位 Crockford base32，`SecureRandom`）、`operator_id` → `qb_operator`、
  `created_at/by`、`stopped_at/by`；部分唯一索引：每个运营商至多一个未停用的码。
- `qb_attempt`：加 `push_code text`（流程写、不可由数据视图写）与 `round int NOT NULL DEFAULT 1`（见 1.3）。
- `qb_sponsor_gate_pass`（普通表）：`user_id` 主键（一人一行 = 第一次合格）、`publication_id`、`attempt_id`、`round`、`push_code`（可空）、
  `operator_id`（可空 = 没有码，申请时归 `default_for_new`）、`trial_key`（可空，见 1.6）、`passed_at`、`grant_amount numeric`（冻结）、
  `grant_status`（`PENDING`/`GRANTED`/`NONE`）、`granted_at`。索引 `(operator_id, passed_at DESC)`。
- `qb_operator`：加 `intro jsonb`（`I18nText`，可空）。
- 个人信息：`qb_sponsor_gate_pass` 登记到 `PersonalDataEraser`（删除账号时删行）。

### 1.2 推送码（`operator` 模块，新类 `PushCodes`）
- `QB_OPERATOR_PUSH_CODE_ISSUE`（输入 `replace: boolean`）：运营商成员在自己的范围内（`RequireScope.of("operator", …)`），没有码时生成，`replace` 时停用旧码并生成新码；
  锁 `qb.operator.push-code:<运营商>`；权限新 `qb.operator.recruit`（授 `QB_OPERATOR` 与总部管理员）。
- 运营商停用（SUSPENDED）时码照旧存在，但解析为"已停用"。
- 公开读取：数据视图 `public:QbOperatorPushCode`（`code`、`operatorId`、`stoppedAt`）+ 公开模板 `qb.public.push-code`
  （按码返回运营商名、介绍与 `active`；不存在与已停用同一个回答 → ㉕+c）。
- 公开计数器 `qb.push-code-open`（键 = 码，`PublicCounter`）记「扫码打开」，按日聚合；O1 的数字由模板相加。
- 短链：`jabiz.web.redirects` 加 `{ from: /r, to: /taker/r }`，App 路由 `/r/:code` → `/become-sponsor?op=<码>`（不在服务器加接口）。

### 1.3 答题
- `QB_ATTEMPT_START` 的输入 `PublicationRef` 加可选 `pushCode`（格式校验）；只在发布是门槛题时接受，写进会话的那条插入（不加语句）。
  码已停用 → 422 `QB_PUSH_CODE_STOPPED`；已是发起方（有 `QbSponsorOperator`）不拦答题，但页面显示 ㉕+g 而不开始。
- **再挑战**（㉕+f「次数不限、重新乱序」）：现在一人一发布一次（唯一约束）。只对门槛题：已完成且没合格的会话由开始流程重置为新一轮
  （`round + 1`，清答案、结果、时限重算、计数的开始一侧再加一），乱序种子在 `round > 1` 时带上轮次（其余发布与已有快照的顺序不变）。
  合格的不能再答。普通发布的开始路径与语句数不变；门槛题路径的预算在 `AttemptStatementBudgetIT` 新增一例。
- `QB_ATTEMPT_SUBMIT` / `EXPIRE`：门槛题合格且本人没有 `QbSponsorGatePass` → 插入一行（码、码的运营商、会话、冻结金额）。
  码在合格时已停用或运营商停用：照样记码，`operator_id` 留空（申请时归平台，见 1.5）。读本人通过记录随提交锁外的第一条读取（门槛题才有）。
- `ScholarGate`：门槛题的发布跳过学者门槛（决定 6）。首页、搜索、视频流的模板排除门槛题的发布。
- 合格页的数据：`qb.app.become-sponsor`（本人）：参数是否设置、门槛题发布、本人通过记录、将归属的运营商（名字）、冻结金额、本人是否已是发起方及其运营商、
  打码后的邮箱。

### 1.4 门槛（取代 sponsor-apply-node）
- `SponsorApplyGuard`（`SignUpGuard`）：参数设置时，加入 / 注册发起方入口需要本人有 `QbSponsorGatePass`（直营发起方、已通过的照旧放行）；参数缺省 = 不设门槛（同今天）。
  新地址经 sponsor 入口注册照旧被拒（`qb.sponsor-node-required` 改名 `qb.sponsor-gate-required`，文字改为"先在手机上答「成为发起方」的题"）。
- `QB_SPONSOR_APPLY` 的检查 `QB_SPONSOR_APPLY_GATE` 改为同一条件；`apply-gate.sql` 返回通过记录与将审核的运营商（名字、介绍、联系方式、是否平台运营、原因）。
- `qb.app.platform-gates` 去掉 `sponsor-apply` 一行；`TreeGates`、`TREE_GATE_SPONSOR_APPLY` 及每日检查中对它的部分删除（参数行保留在历史中，不再读）。
- 首发：`QbFirstLaunchConfig.PublicationSpec.sponsorGate`（至多一个、不能同时有 `platformNode` 或奖励），上线后以 `QB_FIRST_LAUNCH_GATE` 同样的步骤设参数；
  `GATE_SPONSOR_APPLY` 从「平台图必须给出的门」中删除。

### 1.5 申请时的归属
- `SponsorProcesses.operatorOf()`：已有分配 → 通过记录的运营商（仍在运营且接受 SPONSOR）→ 平台运营（`default_for_new`）。不再读 `trialKey` 决定运营商。
- 通过记录指向的运营商已停用或码已停用而被归平台：写分配时 `assignedBy = auto:push-fallback`，并给本人一条通知（inbox `OPERATOR_CHANGED` 同类，文字："推荐你的运营商已停用，由平台运营负责"）。
- 分配写入 `assignedBy = push:<码>`（没有码为 `auto:default`）。已是发起方的扫别家码不改（只在第一次写分配）。

### 1.6 获客体验（Q48 试答页）
- 试答页的注册链接改为该运营商的当前推送短链，带 `src=<trialKey>`；`src` 随开始答题写进会话（同 `pushCode`，只接受门槛题、格式校验），合格时进通过记录；
  申请时经现有的认领逻辑（`assignToProspecting` 的转化部分）登记转化，只是运营商已由码决定。删除 `trial/claim.ts` 与 `?src=` 的 localStorage。

### 1.7 赠送额度
- 合格时冻结 `qb.fee-credit.grant.basic`（开关 `qb.fee-credit.grant.enabled` 关着即 `NONE`、金额 0）。
- `QB_SPONSOR_APPROVAL_RESULT` 批准时发布事件 `qb.become-sponsor.grant-due`；消费者 `QB_BECOME_SPONSOR_GRANT`（`internal()`，钱包锁）以 `CallProcess.of("QB_FEE_CREDIT_GRANT", …)`
  来源 `ONBOARDING`、键 `FeeCreditRules.ONBOARDING_KEY`（与运营商确认的同一个，至多一次；已经确认过即记 `GRANTED` 不再发），再写 `GRANTED`；
  每日的逐项任务 `qb.become-sponsor-grant-retry` 补漏（同 `LightGrants`）。不新增来源，不改月报与核对。

### 1.8 邮件
- `MailTemplate` `qb.become-sponsor.open`（`.signInLink(PT30M)`，入口 `sponsor`，`to` = `/sponsor/`），消息 `mail.qb.become-sponsor.open.subject|body` 三语（照 ㉕+h：
  将成为谁的发起方、按钮「打开发起方」、30 分钟一次、过期后打开 quizbuks.com/sponsor 用同一邮箱登录）。
- `QB_BECOME_SPONSOR_LINK_SEND`（app 入口，`qb.play`，需要已验证邮箱、本人有通过记录或已是发起方、本人持有 QB_SPONSOR）发布事件；消费者 `internal()` 寄信。
  限流 `jabiz.process.rate-limits`：每人 10 分钟 3 次。

### 1.9 运营商（O1，后台扩展 `/operator/`）
- 模板 `qb.operator.recruit`：当前码、生成时间、四个数字（扫码打开、答合格、已申请、已通过；不给期间即全部）。
- 名单（124d，协调会话 2026-12-14 转达：画板 O1 与本节是需求方确认过的，124a 的"只给计数"是实现时自加的限制）：只读流程 `QB_OPERATOR_RECRUITS`（成员；窗口为参数 `qb.operator.recruit-days`，缺省 30，以服务器时钟算起）
  运行模板 `qb.operator.recruits`（`personal: [name, company]`，权限 `qb.play.system`：运营商不能自己给窗口；合格记录经运营商范围的数据视图 `urn:jabiz:dataset:operator:QbBecomeSponsorPass`，`withinEntryScope` 经推送码表）。
  只列扫本运营商的码合格的人；未申请的只有资料中的名字与合格时刻，不给邮箱、头像、用户编号；向本运营商申请之后照 `qb.operator.sponsors` 给公司、申请时刻、审核状态与发起方编号（「去审核」到审核页）。
- 页面 `OperatorRecruitPage`（菜单「招募发起方」）：二维码（服务端不生成；前端用平台已有的二维码组件，下载 PNG）、复制短链、停用并重新生成（确认框照 O1 文案）、四个数字、名单与「去审核」。
- 总部的运营商编辑页加「介绍」三语字段。

## 2. 学者端（PR 2：`124b`，`quizbuks-web/app`）
- `/become-sponsor`（不再在 `SignedIn` 内；没登录显示 ㉕+b）：`?op=` → ㉕+（顶部「由 X 推荐」）/ 停用 ㉕+c；没有码 ㉕+a；已是发起方 ㉕+g；合格 ㉕+d → 寄出 ㉕+e；没合格 ㉕+f（再挑战、重看视频）。
  码随登录往返保留在地址里（不存 localStorage）。开始与提交走现有答题页，结果页对门槛题换成 ㉕+d / ㉕+f。
- `/r/:code` 跳转；㉖+ 的「成为发起方」行进 `/become-sponsor`（已是发起方时为「发起方账户」）。删除 ㉕ ㉕b ㉕c ㉕d ㉕e 的旧页面与平台图上的门。
- 文字三语；「挑战」；不叫顾客；赠送额度按冻结的数字显示（学者画板 ¥1,000 = 参数值）。
- 实施（124b）：页面 `become/BecomeSponsorPage.tsx`（各状态只读 `qb.app.become-sponsor`，赠送额度读 `qb.app.become-sponsor-grant`
  在合格时刻（否则现在）的值，为 0 时不显示）；没登录的 `/become-sponsor` 与 `/r/<码>` 在 `become/SignedOut.tsx`（停用的码不登录即显示 ㉕+c，
  读公开模板 `qb.public.push-code`；其余转到登录页并带 `next`，登录页上方是 ㉕+b 的卡片）；欢迎步骤只在本标签页（`sessionStorage`）记下带码的去处，
  与分享链接相同。开始带 `pushCode`（`startAttempt` 的第 5 个参数，`qb/` 两个 SPA 相同）；再挑战不带码（服务端沿用上一轮的）。
  门槛题的结果页（`/result/<会话>`，会话即模板的 `attemptId`）转到 `/become-sponsor`。㉖+ 的一行已是这样（`SettingsPage`），不改。
  e2e `become-sponsor-push.spec.ts` 用自己的知识问答代替门槛题、只覆盖模板中门槛那几列（参数是全局受控的，设了会让其他测试的发起方注册先要合格），码、
  公开模板、答题、结果与邮件都是服务端的。

## 3. 发起方端（PR 3：`124c`，`quizbuks-web/sponsor` + 后台扩展 O1）
- S5g：没有通过记录的人打开 `/sponsor/`（登录页的"不能加入"与已登录未通过两种）显示门槛页：二维码 = 平台的推荐页 `quizbuks.com/taker/become-sponsor`、三步说明、「用答题的账号登录」。
- `/apply` 改为四步：① 手机答题（已合格）② 条款（S5a，本人勾选，记版本与时间，用现有的条款同意）③ 公司资料（S5b，「你的运营商」卡只读：名字、介绍、联系、原因）④ 等待审核（S5c：审核方、赠送额度「金额按平台设定」/ 冻结值、先写知识问答、改申请、提交的内容）。
  去掉"验证邮箱""点亮门槛"两步（邮件链接登录即已验证）。
- **实现（124c，以此为准）**：
  - S5g 是 `sponsor/src/apply/GatePage.tsx` 的 `SponsorGatePage`（入口页模板，左栏为三步）：已登录、有门槛题、未合格且尚无入驻行的人在 `/apply` 看到它（「用答题的账号登录」先退出再到登录页）；未登录可经公开地址 `/sponsor/become-sponsor` 打开（获客体验无推送码时链到这里）。二维码只在浏览器中由地址画出（`qrImageUrl`），带上体验的 `?src=`。
  - 四步在 `apply/ApplyPage.tsx`：`applyStage(条款已同意, 审核状态, 改申请中)`；② 以 `QB_CONSENT_ACCEPT` 同意发起方条款与隐私政策的现行版本（`acceptConsents`），没有现行版本即视为已同意；③ 提交照旧带 `acceptTerms` 与版本号（`QB_TERMS_OUTDATED` 即回到 ②），同意的版本与时间取自 `me:QbConsent`；④ 的赠送额度读 `qb.sponsor.become-sponsor-grant`（参数为合格时刻，冻结值），为 0（未开启）即不显示该格；「改申请」回到 ③ 重新提交。没有门槛题（开发环境）时不显示 ①，其余依次编号。
  - 未验证邮箱的人（不经邮件链接登录的旧路径）照旧看到"先验证邮箱"的卡片（不再是一步），在验证之前不显示条款与表单：不删除该功能。
  - 删除 `trial/claim.ts`（`?src=` 的 localStorage 与申请后的 `QB_PROSPECT_CLAIM`，§1.6）：试答页的注册按钮链到运营商当前推送码的短链 `/r/<码>?src=<体验>`（模板 `qb.public.prospect-trial` 的 `pushCode`），没有码即 S5g；App 把 `src` 与推送码一起带进门槛题的会话（`trialKeyOf`、`QB_ATTEMPT_START` 的 `trialKey`），申请时由后端认领。
  - O1 未在本 PR：后台扩展只能引用 `@jabiz/admin`，没有二维码组件，须先在 `1.3/platform` 导出（另立平台阶段与 124d）；「最近答合格的人」与 `operator/CLAUDE.md` 的"只读计数"不一致，待协调会话决定。

## 4. 测试
- IT：`PushCodeIT`（生成、替换、范围隔离、公开解析、停用后 ㉕+c）、`SponsorGatePassIT`（码进会话、第一次合格定归属、再挑战重置与乱序、之后的码不改、已是发起方不改、
  停用回落平台并通知、没有码归平台、学者门槛不拦门槛题、门槛题不在首页 / 搜索）、`SponsorSignUpGateIT` / `SponsorApplyGateIT` 改为通过记录、
  `BecomeSponsorGrantIT`（审核通过到账、至多一次、与运营商确认不重复、开关关）、`BecomeSponsorMailIT`（链接入口 sponsor、30 分钟、限流、没合格 403）、
  `AttemptStatementBudgetIT` 新增门槛题开始 / 再挑战 / 合格提交、`ErasureIT` 覆盖新表、`QbFirstLaunchIT`（`sponsorGate`）、`ProcessAccessIT`、OpenAPI 与公开模板快照。
- 场景：`qb/become-sponsor-push.yml`（扫码 → 答 → 合格 → 申请 → 审核 → 到账）。
- 前端 Vitest：学者 ㉕+ 各状态、发起方 S5g/S5a–c、扩展 O1；e2e：`become-sponsor-push.spec.ts`（一条：扫码到等待审核，逐画板截图），本机只跑它。

## 5. 风险
- 再挑战改变了"一人一次"的约定：只限门槛题、无奖励，计数照加；需要在 `play/CLAUDE.md` 写明，并改语句预算。
- `SignUpGuard` 改条件：已点亮旧门槛但没答新题的人（首发前没有真实用户，影响仅测试与样板）。
- 停用 / 回落平台的边界与通知文案需要协调会话确认（画板只写了学者侧）。
- 公开解析码可被枚举：码 50 位随机、公开读取有平台限流，不返回运营商联系方式以外的东西（联系方式只在 S5b 登录后显示）。
