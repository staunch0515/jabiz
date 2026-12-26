# CLAUDE.md — 模块 `exposure`

本目录的规则，自 `backend/quizbuks/CLAUDE.md` §4 原文移来（那里留有"主题 → 文件"的索引）。仓库根目录的 `CLAUDE.md` 与 `backend/quizbuks/CLAUDE.md`（命名、边界、通用约定、测试与命令）照常适用。

- **推送与曝光的计数**（F-S13，包 `exposure`、`publishing.PublicationExposure`，`docs/quizbuks/plans/impl/F-S13.md`；**推送自 2026-11-28 停用**：它只在首页"短视频"一排打开的竖屏模式中，那一排删除时需求方选定一起停用，App 不再读 `push`、不再放推送，服务器的 `push` 参数暂留，曝光的计数照旧）：只有卡片冻结了**他人**共享视频（`videoProviderId` 不是发布方）的发布计曝光、推送；规则只在 `exposure.ExposureRules`（App 的 `exposure/rules.ts` 照抄，同一组用例 `quizbuks-web/app/src/exposure/exposure-cases.json`，照 `WatchRules`）：全屏的视频模式竖横都计（需求方 2026-12-13；报告的 `surface` 仍写 `VERTICAL`，是列的旧值）、开始页只计横视频，连续 ≥ `qb.exposure.seconds`（更短的视频看完），能读进度的播放器按播放器的时间、其他按画面上且前台的时间；每人每发布一次（`qb_exposure` 以（发布、用户）唯一）、每日上限 `qb.exposure.daily-cap-per-user`（日界按 `jabiz.fiscal-year-zone`，每日核对同；命中记在行上）；数字一律是参数（核对的容差与宽限、上报的批量、间隔与一次的上限）；发布方、提供方与两边的店员不计。
  App 攒批经一个流程 `QB_EXPOSURE_REPORT`（限流在 `jabiz.process.rate-limits`，`requiresVerifiedEmail`）上报，只取本人的锁 `qb.exposure:<用户>`，**不取发布锁、开始锁或钱包锁**，答题路径不读不写曝光（`AttemptStatementBudgetIT` 不变）。推送**只经** `qb.app.feed` 的参数 `push`（竖屏 + 他人视频 + 本人没打开过；屏蔽、严格模式等条件因此同一段 SQL，`BlockIT` 与 `ExposureIT` 比较），App 的 `exposure/pushes.ts` 从打开的那一屏起每 `qb.exposure.push.every` 屏放一个，按服务器给的 `pushTurn` / `pushRank` 轮流（SQL 中按发起方编号，编号不发给 App），竖屏模式中这类发布只在推送位置出现（首页一排照旧）。
  **已购次数**（总控决定 A）：发布与卡片的 `exposurePurchased`（空即不限），只经子流程 `QB_EXPOSURE_PURCHASED_SET`（`subProcessOnly`，F-M8 调用，不给任何页面）；用完由分钟级逐项任务 `qb.exposure-ends` 以 `QB_PUBLICATION_EXPOSURE_END`（锁序同状态流程）结束（原因 `EXPOSURE`，"发布已结束"邮件）；超出照记、计费 = min（成功，已购）；每日核对 `qb.exposure-check`；运营商的可疑刷量页 `qb.admin.exposure-suspicious`（`qb.admin.exposure.read`，按发起方的入口范围）。

- "曝光视频的曝光费"（Q127：同一个费种，数的是 `QbVideoView`）：`backend/quizbuks/src/main/java/com/jabiz/quizbuks/videoview/CLAUDE.md`
