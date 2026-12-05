# CLAUDE.md — 模块 `block`

本目录的规则，自 `backend/quizbuks/CLAUDE.md` §4 原文移来（那里留有"主题 → 文件"的索引）。仓库根目录的 `CLAUDE.md` 与 `backend/quizbuks/CLAUDE.md`（命名、边界、通用约定、测试与命令）照常适用。

- **屏蔽**（F-S8，包 `block`，`docs/quizbuks/plans/impl/F-S8.md`）：**硬屏蔽是平台原则：付多少钱（奖励、推广、受众规则、以后的付费曝光）都越不过学者的屏蔽**。学者从卡片屏蔽四种对象之一（`QB_BLOCK_ADD {publicationId, kind}`，对象由服务器从卡片取：发布、卡片冻结的 `quizId`（V95 起，屏蔽 Quiz 即含以后的发布）、`publisherId`、共享视频的 `videoProviderId`），`QB_BLOCK_REMOVE` 解除；`QbBlock` 是普通表、本人一行一个对象，只经这两个流程（本人的锁 `qb.block:<用户>`，上限是不受控参数 `qb.block.max-per-user`），不能屏蔽自己的。
  是否被屏蔽只在 `block.BlockRules.blocks` 定义；`qb.app.feed`（首页、短视频一排、竖屏模式、搜索 `q`）、`qb.app.publication`（`blocks` / `blocked`，`canStart` 为假）、`qb.app.inbox` 与 `qb.app.inbox-unread`（发起方的通知与带发布的推广）写同一段 SQL（经 `me:QbBlock`），开始答题经 `BlockStart` 422 `QB_PUBLICATION_BLOCKED`（只拒绝新的开始），`BlockIT` 的比较测试保证一致：**新的列表、搜索（F-S6）与推送（F-S13）必须照抄这段条件并加进比较测试**。开始答题的语句数：没有屏蔽时不变（"有没有屏蔽"随第一条读取），有屏蔽时锁外多 1 条（`AttemptStatementBudgetIT.aStartWithBlocks`）。
  屏蔽只属于本人：默认数据视图没有角色能读；发起方只经 `qb.sponsor.blockers` 看到取整的人数（少于 `qb.block.count-min-group` 只说"少于 N"，否则向下取整到 10 且不小于 N，`BlockRules.shownCount`），总部只经 `qb.admin.blocks` / `qb.admin.blocked-sponsors`（`qb.admin.block.read`）看汇总；发送时的触达人数不减去屏蔽的人（否则能推算屏蔽人数）。删除账号时屏蔽随之删除（`TakerErasure`）。
