# CLAUDE.md — 模块 `prospect`

本目录的规则，自 `backend/quizbuks/CLAUDE.md` §4 原文移来（那里留有"主题 → 文件"的索引）。仓库根目录的 `CLAUDE.md` 与 `backend/quizbuks/CLAUDE.md`（命名、边界、通用约定、测试与命令）照常适用。

- **AI 获客**（包 `prospect`，`docs/quizbuks/plans/Q48-operators.md` §3 与 §7 Q48c）：所有者 `owner` 是运营商编号（F-S1：总部不获客，平台运营商的成员获客），只由 `ProspectProcesses.owner` 决定（调用者的当前成员关系，否则拒绝；`qb.admin.prospect` 只读全部），不取自输入；五张普通表（设置、方向、候选、不发名单、月用量）只经 `QB_PROSPECT_*` 写入（默认数据视图 `processOnlyWrites`，读权限 `qb.admin.prospect`；运营商只经 `qb.operator.prospect*` 模板读自己的）。
  Claude 的调用只在两种外部作业（`ClaudeWebResearch`：网页搜索与读取，不用结构化输出、以末尾的 JSON 对象作答并由 `ProspectAnswers` 逐项核对，`pause_turn` 续发），处理器不访问数据库，作业类型 `enabledBy(qb.prospect.enabled)`；用量（tokens 与搜索次数）只由作业的结局流程在所有者锁内计入 `QbProspectUsage`（没有回答与没有记下用量的尝试按预留计入），当月达到上限即不开新的找与研究。
  **候选从不自动发送**：研究只写草稿（`DRAFTED`），人经 `QB_PROSPECT_APPROVE`（改过的邮件与问卷照 Claude 的同样核对：纯文本、无链接，5 题 4 选 1）批准，逐项任务 `qb.prospect-send` 在工作时间内、每日上限之内经 `SendMail.via("prospect:<所有者>")` 从所有者验证过的服务器发出（`QB_PROSPECT_MAIL_SERVER_SET`，与商户邮件服务器同表），绝不经平台的服务器；邮件带发件人名称、住所与联系方式（《特定電子メール法》）与平台的地址退订链接。
  **不发名单**（地址或域名，全平台生效）在找、研究与发送前都查；退订、拒收声明与"屏蔽"的丢弃都记进去。锁序 `qb.prospect-owner:<所有者>` → `qb.prospect:<候选>` →（只有用量）`qb.prospect-usage:<所有者>`；体验问卷不是发布，只经公开模板 `qb.public.prospect-trial`（只给已发出的，按随机键 `trialKey`，不叫 token）在 `/sponsor/try/<键>` 显示。
  Q48d：注册归属只经 `QB_PROSPECT_CLAIM`（发起方页面记住 `?src=` 的键、申请之后调用一次；只为没有归属、邮件发出后才通过审核的商户写 `QbSponsorOperator`），跟进只经 `qb.prospect-follow-up`（7 天后一次，与首封共用检查与每日上限），自动发送只按所有者的 `autoApproveScore`；运营商的月度上限另受受控参数 `qb.prospect.operator-monthly-cap-usd` 约束，结算按 `qb.prospect.usd-jpy` 扣除当月费用（被扣回的计入 4110，扣不完的结转）。
