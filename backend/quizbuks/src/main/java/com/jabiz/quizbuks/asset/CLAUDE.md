# CLAUDE.md — 模块 `asset`

本目录的规则，自 `backend/quizbuks/CLAUDE.md` §4 原文移来（那里留有"主题 → 文件"的索引）。仓库根目录的 `CLAUDE.md` 与 `backend/quizbuks/CLAUDE.md`（命名、边界、通用约定、测试与命令）照常适用。

- **资源库**（F-C1，包 `asset`，`docs/quizbuks/plans/impl/F-C1.md`）：发起方自己的资源 `QbAsset`（种类 `AssetKind`，不可变）与"用在哪里" `QbAssetUse`（使用处的种类与编号唯一，记复制时资源的 `revision`）两张普通表，只经 `QB_ASSET_SAVE` / `QB_ASSET_DELETE` / `QB_ASSET_COLLECT` 写入（默认数据视图 `processOnlyWrites`，客服读、登记 `OperatorScopes`；`me:` 视图只读本人）。所有人就是发起方本人的 `sponsorId`（不用发布方那一对，也不用 `direct`）。
  规则只在 `AssetRules`（纯 Java：每种只有自己的内容字段、长度沿用目标字段的上限、标签、视频网站与时长、奖品组合、译文、内容哈希与 SQL 的 `encode(sha256(convert_to(…,'UTF8')),'hex')` 相同）；三个流程都取锁 `QbAssets.lockName`（`qb.assets:<发起方>`）并在锁内读本人全部资源，数量上限 `qb.assets.max-count` 与去重都在锁内；带 `baseRevision`（不是当前的即 422 `QB_ASSET_CHANGED`），别人的资源 404，新放入的文件须本人上传（`QB_ASSET_FILE_NOT_OWN`）。文件按种类分三列（`image` / `pdf` / `audio`，各自 `FileKind`，平台清扫才不会删）。
  **选了就复制**：资源只是目录，使用处复制内容、引用同一文件编号，之后各管各的，资源改过只提示"旧内容"；删除资源不影响使用处。收集的候选只经模板 `qb.sponsor.asset-candidates`（本人点了才读，文件按编号、文字按哈希去掉已有的），一次至多 `AssetRules.MAX_COLLECT` 项。删除账号时两张表随 `SponsorErasure` 删除。答题路径不读资源。
  客服与运营商只读：平台管理系统扩展的发起方详情页有"资源库"一栏（`SponsorAssets.tsx`，默认数据视图，没有写入的操作）；帮助页与 FAQ 的三语底稿在 `docs/quizbuks/help/asset-library.md`（内容管理员发布，用词测试扫描该目录），运维步骤在 `operations.md` §7.21。
- **视频链接的方向**（Q127 走查 6，2026-12-28）：`QbAsset.vertical`（V190，可空）是视频文件自己的方向：发起方页面在保存链接之前从文件的元数据读出（`assets/api.ts` 的 `saveAsset` 经 `qb/videoShape.ts` 的 `probeVideoShape`，同上传的做法），随 `QB_ASSET_SAVE` 的 `vertical` 存下；没给时链接不变即保留、链接变了即清空；别的种类一律为空。它不是内容（不进内容哈希、没有规则）。别的网站的播放器读不到方向：仍按地址（只有 YouTube Shorts 算竖）。视频发布复制时取它（`VideoPublications`：`vertical` 为真或 Shorts 即竖）。素材库与视频发布都没有手动改方向的控件（只有知识问答的资料有「竖视频」的勾选）。
