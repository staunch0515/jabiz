# CLAUDE.md — 模块 `videoview`

本目录的规则。仓库根目录的 `CLAUDE.md` 与 `backend/quizbuks/CLAUDE.md`（命名、边界、通用约定、测试与命令）照常适用。

- **视频发布**（Q127，`docs/quizbuks/plans/impl/Q127.md`，需求方 2026-12-26）：发布的 `form`（`QUIZ` 缺省 / `VIDEO`，不可变，`publishing.PublicationForm`）区分两种。视频发布是一条来自资源库的视频链接加至多三种语言的标题与一行说明，**没有版本、档位、报名费，奖励方式 `NONE`**；仍是一个发布：审核、暂停、管理员下架、受众、邀请、放在哪里、预付都走发布现有的流程与锁。
  - 草稿只经 `QB_VIDEO_PUBLICATION_SAVE`（`publishing.VideoPublications`，每次给出整个草稿）：最先写的语言是基准语言，其标题即 `name`，只要它还有标题就不变；其他语言的标题与说明存在 `translations`（键 `name`、`lead`）。视频从所选素材复制（链接、时长；Shorts 链接即竖屏），用处记 `QbAssetUse`（`PUBLICATION_VIDEO`，只收 `VIDEO_LINK`，别人的素材 404）。提交检查是纯 Java 的 `VideoReadiness`，保存的输出与提交用同一张清单。
  - **只给问答的流程用在视频发布上一律拒绝**（`PublicationForm.refuseVideo` → 422 `QB_PUBLICATION_IS_VIDEO`：`QB_PUBLICATION_SAVE`、版本切换、共享视频、主题词），只给视频的用在问答上是 `QB_PUBLICATION_NOT_VIDEO`；`QB_ATTEMPT_START` 对视频发布是 422 `QB_ATTEMPT_VIDEO_ONLY`（在读版本之前）。`_CHECK`、`_COPY`、`_DELETE`、`_SUBMIT`、暂停、恢复两种都用。新加一个按版本、档位或奖励工作的发布流程时，先决定它对视频发布做什么，并在 `VideoPublicationIT` 里覆盖。
  - **上线时写时间**（`PublicationEditing.goingOn`）：开始 = 上线的时刻，结束 = 草稿给的，否则 366 天后（`VideoReadiness.endOf`）；排程行按同一次写入的时间。卡片由 `VideoPublications.card` 写：`kind = VIDEO`、没有版本、分数与题数为 0、`viewsPlanned`；标题同时是卡片的 `name` 与 `quizTitle`、说明是 `introLead`，所以显示问答标题与导语的模板不必知道它是哪一种。
  - **结束**：到期（`qb.publication-tick`）、发起方 `QB_PUBLICATION_END`（只限视频，`PUBLISHER`）、看满（每分钟的 `qb.video-ends` → `QB_PUBLICATION_VIEWS_END`，`internal()`，在发布锁与开始锁内以模板 `qb.system.video-ends` 再数一次，`VIEWS`）。
- **看过的记录**（`QbVideoView`，普通表，（发布，学者）唯一；只存编号，账号删除后保留）：只经 `QB_VIDEO_VIEW_REPORT`（`play.VideoViews`，在 `play` 包里以便用开始答题的读取步骤）写入，**只取学者本人的锁 `qb.video-view:<用户>`，不取发布、开始或钱包的锁**；所以看满由任务结束，其间多出来的照记（曝光费只算到预定人数，B 包）。
  - 计不计由纯 Java 的 `VideoViewRules.decide` 决定，前端 `videoview/rules.ts` 照抄，同一组用例 `quizbuks-web/app/src/videoview/video-view-cases.json`（改规则先改用例）。地点只有 `MODE`（全屏视频模式）与 `PAGE`（视频自己的页面），首页的预览不计；时长用 `qb.exposure.seconds`，更短的视频看完；发布方本人与其店员不计；每日上限 `qb.video-view.daily-cap-per-user`，0 即不限。
  - **「谁能看」用开始答题的同一套定义再判断一次**（`VideoViews.visible`）：受邀或地区相符且条件相符（`AudienceRows.matches`）、没有屏蔽（`BlockStart.blocked`）、不是中国大陆的境外视频（`RegionStart.keptOut`）。给开始答题加一种"谁能答"的办法时，同时加到这里与 `VideoPublicationIT.whoMaySeeItIsDecidedAsAStartDecidesIt`。成为学者的门槛与知识结构图的"答前须点亮"不适用于视频发布（没有题目）。
  - **学者的模板**（C 包）：列出发布的模板（`qb.app.feed`、`qb.app.publication`、`qb.app.history`、`qb.app.sponsor-past-publications`、`qb.app.criterion-sponsors`、`qb.public.publication`、`qb.public.sponsor-page-publications`）把视频发布当作一张卡片，用首页与发布页原有的条件，不另写一份「谁能看」；数或指「答了什么」的模板（搜索里的进行中个数、贡献榜、层级与图上的下一个、平台门槛、证书页）保持 `kind <> 'VIDEO'`，清单在 `PlacementListsTest.ANSWERED_ONLY`，新模板要归入其中一类。看过的视频不在首页（`includeAnswered` 时列出、带 `viewedAt`）；发布页的 `canView` 与看过的上报对同一个人、同一条发布须一致，`VideoAudienceIT`（派生条件在 `VideoAudienceDerivedIT`）逐项断言首页、发布页、上报三处，给「谁能看」加一种办法时加一例。首页自己的筛选（只凭链接、界面语言、严格主题模式、不列自己的）不是「谁能看」：凭链接仍能看、照记。受邀者的发布页要先由 `QB_VIEW` 认领邀请（App 的发布页先调它）。
  - 受邀的人看过后邀请行变为 `VIEWED`。
- **计费**（Q127 B 包，需求方 2026-12-26：发起方这边叫「曝光视频」，收的是**曝光费**，按看过的人数，每人的金额等于配送费的下限；性质不同于配送费）：用的是现有的曝光费费种（`EXPOSURE` 预付、`QB_EXPOSURE_SETTLE`、核对、月报的类都不另立），不收配送费（`PublicationPrepayments.distribution` 对它没有报价）。
  - **报价只在 `PublicationPrepayments.videoExposure`**：开关 `qb.exposure.billing.enabled` 开、有运营商、不在免收名单上才收（`videoExposurePriced`；与放在哪里无关，只凭链接的照收）；单价 = 运营商配送费价目的 `unitFloor`（随价目的同一条语句读），数量 = `viewsPlanned`；**不看**曝光费价目、其范围与最少购买次数（`exposurePriced` 对视频恒为否）。运营商没有价目即 422 `QB_PUBLICATION_VIDEO_PRICE_MISSING`，不放行。
  - **预定人数就是已购次数**：`QB_EXPOSURE_PURCHASED_SET` 对视频同时写 `viewsPlanned` 与 `exposurePurchased`（发布与卡片），`VideoPublications.card` 把 `exposurePurchased` 带到卡片。追加只经 `QB_VIDEO_VIEWS_TOP_UP` / `_QUOTE`（`PublicationExposureTopUp.videoTopUp`，与问答的追加共用锁、资金检查与预付；不收费的发布只加人数）；问答的 `QB_EXPOSURE_TOP_UP` 对视频是 `QB_PUBLICATION_IS_VIDEO`。
  - **数的是 `QbVideoView`**：`qb.system.exposure-count`、`exposure-low-due`、`exposure-differences`、`recon-exposure` 与发起方的 `publications` / `todo` / `publication-exposure` 把看过的行与曝光的行相加（一个发布只有其中一种）。给曝光费加一个按次数读的模板时两种都要数。看满由 `qb.video-ends` 结束（`VIEWS`），`qb.system.exposure-ends` 不管视频。
  - **免收名单**：受控参数 `qb.exposure.video.free-publishers`（不在 `QbParams.ALL`，照 `qb.achievement.official-owner` 由受控变更建立；首发的步骤 `qb:video:free-publishers` 把缺省运营商的负责人写进去并发布）。只在视频发布上读（`freeVideo`）：不收曝光费，也不收按条件计费的受众费；问答照收。
  - **按条件计费的受众费**照旧在提交时按「提交到结束」冻结（没填结束日期而有按天的费用即 422 `QB_PUBLICATION_END_REQUIRED`）；上线时只收「上线到结束」的天数（`Prepayments.ChargeInput.startedAt`、`AudienceRefunds.startedAt` / `whole`），其余留在预付里随结束后的释放退回（不当场退回：预付的应收额与明细不改，释放的原因是受约束的集合）；预付退回时记下退回的金额（`releasedAmount`，V186），发起方页面的「已支付」只读模板 `qb.sponsor.publication-prepayments` 的 `charged`，不用「冻结 − 剩余」自己算（退回后剩余为 0）；提前结束的退费同样从上线那一刻数已用的天数（`AudienceRefundJob.decide`）。问答发布不这样（照给定的开始时间）。

另见（规则在别处，同样约束本目录）：

- "发布"：`backend/quizbuks/src/main/java/com/jabiz/quizbuks/publishing/CLAUDE.md`
- "推送与曝光的计数"：`backend/quizbuks/src/main/java/com/jabiz/quizbuks/exposure/CLAUDE.md`
