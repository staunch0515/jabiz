# CLAUDE.md — 模块 `publishing`

本目录的规则，自 `backend/quizbuks/CLAUDE.md` §4 原文移来（那里留有"主题 → 文件"的索引）。仓库根目录的 `CLAUDE.md` 与 `backend/quizbuks/CLAUDE.md`（命名、边界、通用约定、测试与命令）照常适用。

- **发布**（`publishing`，`docs/quizbuks/plans/Q4-publishing.md`）：写入只经 `QB_PUBLICATION_*` 流程（默认数据视图 `processOnlyWrites`，商家视图只读，
  写权限同样是不授予任何角色的 `qb.content.view.write`）。**锁的顺序固定**：（`qb.account:<商家>`，封禁、发布的审批结果与管理员恢复取，Q10b 评审 L1）→ `qb.quiz:<quizId>`（只有提交时取，共享）→ 按发布编号升序 [`qb.pub:<publicationId>`（独占）→ `qb.pub-start:<publicationId>`（开始锁，Q10a4）] → 平台审批的 `jabiz.approval:*` → Q5 的 `qb.wallet:<种类>:<所有者>`；
  写一个发布的流程先取发布锁再读取；**改变已上架发布状态的流程**（暂停、恢复、`ADVANCE`、`FUNDED`）在发布锁之后、读取之前再取开始锁（`PublicationEditing.lockStarts` / `lockStatesAndLoad`），其他发布流程不取。**提交即冻结**：只有 `DRAFT` 可改（`QB_PUBLICATION_NOT_DRAFT`），要改就复制。唯一的例外是版本切换（Q51，`publishing.PublicationVersions`，`docs/quizbuks/plans/Q51-publication-versions.md`）：已上架未结束、未被下架的发布经再审核换成同一 Quiz 的满分相同的版本（同一时刻一个待审核，`pending*` 字段），在发布锁、开始锁之后取审批锁，生效时更新卡片与排程行的版本并为换下的版本记 `QbPublicationPastVersion`（移除模版时保留其文件）；会话保持开始时的版本，开始在开始锁内核对卡片的版本（`QB_ATTEMPT_VERSION_CHANGED`）。
  **管理员下架**（Q10b，评审 M2）：`QB_PUBLICATION_ADMIN_PAUSE` / `_RESUME` / `_END`（`publishing.PublicationAdmin`，`qb.admin.content.write`，总是要求二次验证，必填理由 `adminReason`，商家可见）照状态流程取发布锁与开始锁、经缺省数据视图读取；
  暂停记 `pausedBy`（`SPONSOR` / `ADMIN`），管理员暂停的商家不能恢复（`QB_PUBLICATION_ADMIN_PAUSED`）。封禁商家时 `QB_USER_BAN` 在同一事务中按发布编号升序以子流程 `QB_PUBLICATION_BAN_PAUSE`（`subProcessOnly`）逐个暂停其进行中的发布（账户锁在前），
  理由记固定的代码 `QB_ACCOUNT_SUSPENDED`（前端按语言显示；封禁的理由是内部的，评审 L3），其间已结束或回到草稿的什么也不做（评审 L2）；解封不恢复，封禁期间管理员也不能恢复（`QB_PUBLICATION_SPONSOR_BANNED`，评审 L9）。
  发布的审批结果与管理员恢复先在锁外读发布、取商家的账户锁再取发布锁（`PublicationEditing.lockSponsorAccount`），封禁与获批、恢复因此依次进行。**下架之后**（评审 M-d，`PublicationAdmin.takenDown`：管理员结束，或 `pausedBy = ADMIN`，含此后因时间或名额结束的；只有管理员恢复清除它）：
  不能复制（`QB_PUBLICATION_TAKEN_DOWN`）；同一 Quiz 以后的发布一律人工审核（案件事实 `autoApprove = false`、`takenDown = true`，不要求审核或沿用旧批准时拒绝 `QB_PUBLICATION_REVIEW_REQUIRED`），
  管理系统扩展的审核页经 `qb.admin.quiz-takedowns` 显示下架与理由，读好之前不给出决定面板。
  **"接受新的答题"只由 `PublicationRules.acceptsNewAttempts` 判断**（`LIVE` 且 `startAt ≤ now < endAt`），模板写同样的条件；状态只表达人与钱的开关，时间由时间字段表达。
  到期上下架只由逐项任务 `qb.publication-tick` 做（模板 `qb.system.publications-due` 按普通表 `qb_publication_schedule` 的 `next_due_at` 选出全部到期的，可补跑；每项 `QB_PUBLICATION_ADVANCE` 一个事务（平台决策 D42）；各流程在发布锁内随状态维护该行）。系统流程（定时任务、审批结果）声明 `internal()`（平台决策 D41：只允许系统身份运行，其他人一律 403 `PROCESS_INTERNAL`），权限 `qb.publication.system` 照常声明、不授予任何角色；审批结果只认发布自己的请求。时态表上只按不可变字段查找（可变字段的条件用不到索引）。档位、提交检查、审批内容是纯 Java 的 `TierCoverage`、`PublicationReadiness`、`PublicationApprovals`；
  上限在 `PublishingLimits`，错误码在 `PublishingCodes`。**审批规则只经 `QB_SETUP` 以受控变更提出**（`setup.QbApprovalRules`，与 `QbParams` 并列），由另一位管理员发布；
  "无规则即放行"由应用挡住（`QB_REVIEW_NOT_CONFIGURED`）。移除模版时，已提交过的发布所用版本的文件保留（`QuizProcesses.filesStillNeeded`）。
  上架时随计数的两行（完成一侧 `QbPublicationCounter`、开始一侧 `QbPublicationStartCounter`，同一事务）插入**卡片** `QbPublicationCard`（普通表：除状态与版本切换（Q51）外全部在提交时冻结，含档位的 JSON `CardTiers`），`PublicationEditing.write` 在发布锁内随状态同步它；卡片的封面先取发布自己的 `cover`（Q64，草稿中设、随审批冻结），否则版本的（`PublicationEditing.cardCover`，上架与版本切换都经它）；
  答题人的首页、详情、档位与答题流程只读卡片，不读时态的发布与档位。答题只经 `publishing.PublicationMoves` 改变发布（结束、预算不足）。
- **竖屏短视频**（F-S10，`docs/quizbuks/plans/impl/F-S10.md`）：竖屏只由卡片视频（`PublicationEditing.cardVideo` 选出的那一个）判断：YouTube 的 Shorts 链接（`VideoEmbeds.shorts`）或资料的勾选 `QbMaterial.vertical`（只限基准语言的视频链接，没勾即空，快照只写真值），上线与版本切换经 `CardVideo.writeTo` 冻结到卡片 `videoVertical`；**视频文件以它自己的画面为准**（需求方 2026-12-24：「让所有的视频播放的地方都读取视频的方向」；服务器不探测视频，见内容模块的“没有服务器端探测”）：发起方页面的资料预览读到文件的宽高即勾上或去掉 `vertical`（`VideoDurationProbe` 的 `onShape`），Quiz 文件第 5 版的基准视频可写 `vertical: true`（首发的官方视频即如此）；学者 App 与发起方的预览以两个 SPA 共用的 `qb/videoShape.ts` 读文件的元数据（页面首次绘制前的隐藏 `<video preload="metadata">`，或已加载该文件的任何 `<video>`，存在本机）：`isVertical` 取文件已知的形状，否则卡片的旗标；页面等形状读到（至多 2.5 秒，`useShapesReady`）再画，画过的框不再变（`useFirstVertical`，不跳动），只有全屏的视频模式与登录视频随舞台说出的形状改变；竖屏视频在视频模式之外照首页：9:16、宽至多 287px、靠左（成为学者、成为发起方、资料中的其他视频）；开始答题页保持已确认的画板（Q114 D1、M14：9:16、高至多屏幕的 70%、居中）；前端 `qb/video.ts`（`isShorts`）与管理系统扩展的 `video.ts`（`cardVideoVertical`）照抄，同一组用例。竖屏模式中竖屏视频铺满整屏（宽屏为中间一列 9:16，`coverBox` / `object-cover`），顶部一行与底部信息叠在视频上：全屏模式放在 `body` 下，黑底 `z-40`、舞台 `SHORT_STAGE_Z`（45）、屏幕 `z-50`，播放那屏的视频区域不接点按（落到播放器）；不经点按的开声音被浏览器拒绝时改回静音续播（`playMuted`，F-S10 §8）。首页的竖屏视频 9:16、宽至多 287px、靠左，封面与播放器同一个框；带视频的帖子不显示发起方的封面与播放标记，而显示视频自己的画面（`VideoPoster`：YouTube 的图片；视频文件与其他网站用发起方的封面，不放不播放的 `<video>`），首页播放中的视频铺满视频框（`fit`）、圆角与封面相同（`cornerOf`），舞台从一个视频文件到下一个沿用同一个 `<video>`（声音随点按过的元素，流转模式换视频不再要求再开声音），播放器出第一帧后在其上淡入，首页与流转模式都不出现黑屏（2026-11-28）；点首页的视频即最大化（进入流转模式，同一个播放器）；流转模式中屏幕接住对视频的点按（`togglePlay`：暂停 / 继续），不把点按交给播放器，所以不出现播放器的控制状态（Q113 §9.3、F-S10 §8）。
  首页**没有**"短视频"一排（需求方 2026-11-28，照 X：删除，F-S10 §8 第九轮）：全屏模式只从首页帖子的视频进入（`/?video=<发布>`，首页有视频的帖子、首页的顺序），旧地址 `/?shorts=<发布>` 转到同一发布的 `?video=`。`qb.app.feed` 的参数 `shorts` 与不受控参数 `qb.feed.shorts.positions` / `.per-shelf`（随行返回）服务器上暂留、App 不再读取（平台没有撤下参数的途径）。全屏模式只有当前屏一个播放器（YouTube / Vimeo 与视频文件用舞台的模式 `short`，计入看完才能答；其他网站用自己的播放器，点一下开声音）；打开数是公开计数器 `qb.shorts-open`（按发布，竖屏视频的帖子打开全屏模式时计）。答题路径不变。
- ~~**前置条件**（Q76 与 Q86 的"持有认证"前置：`QbPrerequisites`、`PublicationPrerequisites`、`PrerequisiteRules`、`PrerequisiteCheck`、`PrerequisiteRows`，表 `QbPublicationPrerequisite`，`QB_PUBLICATION_PREREQUISITES_SAVE`，`QB_PREREQUISITE_*`）~~已由 F-S2c2 删去（D4）：
  开始答题、`qb.app.feed`、`qb.app.publication`、`qb.system.audience-count` 与 `qb.public.sponsor-page-publications` 都不再读前置；"先答哪些"改为知识结构图节点的"答前须点亮"（F-S2b1，`play.TreeGate`）。
  App 商户主页的分层（`share/levels.ts`）已由 F-S3c 删去，商户主页改为显示该发起方的知识结构图；表在删表迁移中删除。
- **抽题**（Q81，`publishing.PublicationReadiness.pickProblems` / `fullScore`、`play.QuestionPick`、`QuizSnapshot.subset`，`docs/quizbuks/plans/Q81-question-pick.md`）：发布的 `pickCount` 让每个答题者只答版本的 k 题（1 ≤ k < n，空 = 全考；只允许每题同分的版本，满分 = k × 每题分，问卷不抽；复制随发布、审批内容含它、卡片冻结它）。
  开始时 `QuestionPick.pick`（HMAC 种子同选项打乱，`qb.question-pick`）取 k 题、保留题序，记在会话 `questionSet`（敏感）；**会话的快照只经 `PlaySteps.forAttempt` / `subset`**（先 `QuizSnapshots.in` 再 `subset`：译文键是版本题号），开始、继续、提交、超时、结果都用它，不自己按 `questionSet` 过滤。
  **答题人看到的题号是位置 1..k**（`QuestionView.no`、提交与结果输出的 `no`；App 发回的 `questionNo` 就是位置），存储的 `result` 行记版本题号（统计的键）。题目统计每题按被抽到的完成数计，`AnalyticsJob.showQuestions` 逐题以最小分组发表。版本切换的新版本须能承接 k（`QB_PUBLICATION_SWITCH_PICK`）。店面的活动没有这个设置，卡片 `pickCount` 为空即全考。语句数不变。
- **按分组抽题**（QB5，`PublicationReadiness.groupProblems`、`QuestionPick.pickByGroup`）：发布的 `pickByGroup`（`{组编号或 UNGROUPED: 题数}`）与按难度抽**只能选一种**（`QB_PUBLICATION_PICK_GROUP_AND_DIFFICULTY`），`pickCount` 为合计（1..每次至多的题数，每题同分）；每组在版本中本组的题里抽（组按快照的顺序、未分组最后，种子同抽题），再照旧排列；组不在所选版本中（`_UNKNOWN`，版本换了要重填）或不够（`_SHORT`）即不能提交；复制、审批内容（只在设了时）、卡片冻结同按难度抽；版本切换的新版本须能承接每组的数（`SWITCH_PICK`）。

- **只凭扫码或链接**（PUB-LINK-ONLY，`publishing.Placement`，`docs/quizbuks/plans/impl/PUB-LINK-ONLY.md`）：发布的 `placement`（`FEED` 缺省 / `LINK_ONLY`）随草稿保存、提交冻结、复制保留，上线冻结到卡片。**凡是列出发布的模板**（`queries/qb/app`、`queries/qb/public` 中按 `audience = 'PUBLIC'` 列出的）同时写 `c.placement = 'FEED'`（`PlacementListsTest` 扫描；站内信除外）；开始答题页、档位与公开的单个发布不看它。`LINK_ONLY` 不买曝光次数（`PublicationPrepayments.exposurePriced`），配送费不变。

另见（规则在别处，同样约束本目录）：

- "共享视频"：`backend/quizbuks/src/main/java/com/jabiz/quizbuks/sharedvideo/CLAUDE.md`
- "推送与曝光的计数"：`backend/quizbuks/src/main/java/com/jabiz/quizbuks/exposure/CLAUDE.md`
- "指定邮箱回答的发布"：`backend/quizbuks/src/main/java/com/jabiz/quizbuks/invitation/CLAUDE.md`
- "客户匹配"：`backend/quizbuks/src/main/java/com/jabiz/quizbuks/audience/CLAUDE.md`
- "奖励的支付方式"：`backend/quizbuks/src/main/java/com/jabiz/quizbuks/reward/CLAUDE.md`
- "报名费"：`backend/quizbuks/src/main/java/com/jabiz/quizbuks/play/CLAUDE.md`
- "发布方"：`backend/quizbuks/CLAUDE.md` §4

- "视频发布"：`backend/quizbuks/src/main/java/com/jabiz/quizbuks/videoview/CLAUDE.md`
