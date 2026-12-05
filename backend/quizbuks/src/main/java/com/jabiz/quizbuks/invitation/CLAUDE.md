# CLAUDE.md — 模块 `invitation`

本目录的规则，自 `backend/quizbuks/CLAUDE.md` §4 原文移来（那里留有"主题 → 文件"的索引）。仓库根目录的 `CLAUDE.md` 与 `backend/quizbuks/CLAUDE.md`（命名、边界、通用约定、测试与命令）照常适用。

- **指定邮箱回答的发布**（`publishing.Audience`、包 `invitation`，`docs/quizbuks/plans/Q25-invitations.md`）：受众是发布的字段 `audience`（`PUBLIC` / `INVITED`，上架时冻结到卡片），
  `INVITED` 的发布不要求地区（`PublicationReadiness`）、不进首页与公开模板、`qb.app.publication` 只对有邀请行的账号返回。清单 `QbInvitation` 只经 `QB_INVITATION_ADD` / `REMOVE` / `SEND`
  （都先 `CallerChecks::refuseBanned`，都在列表锁 `qb.invitation-list:<发布>` 内，发送再取配额锁 `qb.invitation-quota:<商家>`；上限与每日配额在配置 `quizbuks.invitations.*`，不是业务参数；寄送只在 `LIVE` 时）与内部 `QB_INVITATION_MAIL`（任务 `qb.invitation-mail`）写入；邀请邮件是模板
  `qb.invitation`（`signInLink`，平台决策 D55；收件人 `MailRecipient.address`）。答题流程读调用者的邀请只经 `Invitations.loadForTaker` / `mine`（公开的卡片一条语句也不读，预算不变）：
  `QB_VIEW` 认领、开始写 `STARTED` 与 `attemptId`、完成写 `ANSWERED` 与分数、奖励；不另写认领接口或事件消费者。读卡片地区的其他地方（通告、档位模板）要先排除 `INVITED`（其卡片的地区是占位的 `GLOBAL`）；管理员只看人数，地址只给商家。
