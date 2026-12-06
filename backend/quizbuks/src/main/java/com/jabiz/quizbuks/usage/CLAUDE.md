# CLAUDE.md — 模块 `usage`

本目录的规则，自 `backend/quizbuks/CLAUDE.md` §4 原文移来（那里留有"主题 → 文件"的索引）。仓库根目录的 `CLAUDE.md` 与 `backend/quizbuks/CLAUDE.md`（命名、边界、通用约定、测试与命令）照常适用。

- **用量**（F-C2，包 `usage`，`docs/quizbuks/plans/impl/F-C2.md`）：计量项只在 `UsageMeters` 一处列出（快照模板 `qb.system.usage-measure` 与它不一致即启动失败，`UsageMetersCheck`；新加一项两处一起改，字典 `usage-meter` 由它生成）。每日快照只由逐项任务 `qb.usage-snapshot`（每个发起方一项 `QB_USAGE_SNAPSHOT_ITEM`，`internal()`，权限 `qb.usage.system` 不授予任何角色，**不取业务锁**）写进普通表 `QbUsageDay`（**每个发起方每天一行**，全部计量项在 `meters` 的 JSON 对象中、键恰好是 `UsageMeters`，不按计量项分列或分行：审计 D27 不能关，一行一天即每人每天一条；当天已有的行覆盖、数值没变不写，超过 `qb.usage.retention-days` 的删掉，删除账号随 `SponsorErasure`；默认数据视图 `processOnlyWrites`、客服读、登记 `OperatorScopes`；`me:` 只读本人）。
  快照时刻是**部署配置** `quizbuks.usage.snapshot-time`（`QB_USAGE_SNAPSHOT_TIME`，`HH:mm`，按 `jabiz.fiscal-year-zone`，改后重启；需求方 2026-11-07），不是业务参数，也不写成 UTC 的日本时间。文件按上传者（`sys_file.uploadedBy`）与原文件大小计（不含变体），一个文件只算一次；`ai.tokens` 只读 `QbAiUsage`（AI 问题解答的用量不进它）。
  **首次上线只计量、显示与提示，从不拒绝上传**：免费额度 `qb.usage.storage.free-bytes` 是受控参数，只用于资源库顶部的用量卡、横幅与第一次越过时的一条站内信（事件 `qb.usage.free-exceeded` → `QB_MESSAGE_FROM_EVENT`，种类 `USAGE_OVER_FREE`，`sourceKey` 每次越过一个）。管理系统的用量页 `qb.admin.usage`（`UsagePage`，可导出）；帮助底稿 `docs/quizbuks/help/storage-usage.md`，运维与补跑在 `operations.md` §7.22。答题、发布与上传的路径不读也不写用量。
