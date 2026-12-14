# CLAUDE.md — 模块 `reward`

本目录的规则，自 `backend/quizbuks/CLAUDE.md` §4 原文移来（那里留有"主题 → 文件"的索引）。仓库根目录的 `CLAUDE.md` 与 `backend/quizbuks/CLAUDE.md`（命名、边界、通用约定、测试与命令）照常适用。

- **奖励的支付方式**（`publishing.RewardMethod`、`reward`，`docs/quizbuks/plans/Q22-reward-methods.md`）：`PLATFORM`（平台经账本付）、`SPONSOR_CASH`（商家付现金）、
  `OFFLINE_REDEEM`（商家处兑换）。商家允许的方式只经 `QB_SPONSOR_REWARD_METHODS_SET` 写 `QbSponsorRewardMethods`（F-S4b 起与受控参数 `qb.reward.default-methods` 取并集，其声明值为空 = 没有任何方式（参数不存在时按 `PLATFORM`）；每次答题的最高奖励 `qb.reward.max-per-attempt`，0 为不限；`plans/Q28-phase1-defaults.md`。发起方页面经模板 `qb.sponsor.reward-methods` 读当前允许的方式，不自己猜缺省）；发布的 `rewardMethod` 在保存、复制、提交时都经
  `PublicationEditing.methodProblems` 核对，兑换须有 `redeemDescription`。**Q125 起可用的方式 = 缺省参数 ∪ 单独设定 ∪ 运营商开通的**（需求方 2026-12-13，取代 F-S4b 与 Q119v 的点亮门槛）：七项（`PLATFORM`、`OFFLINE_REDEEM`、`DIGITAL_PRIZE`、`SPONSOR_CASH`、`BENEFIT_SPONSOR`、`BENEFIT_PROVIDER`、`AI`）都由发起方在「发起方资料 › 奖励方式与功能」申请（`reward.SponsorFeatureProcesses.APPLY`，须勾选读过规则，`QbSponsorFeature` 一项一行），发起方的运营商审核（`ApprovalSubject` `qb.sponsor-feature`、规则 `qb.sponsor-feature.review`、`ApprovalCase.scope` 为运营商，不自己写审批状态），不通过须写原因，发起方读到原因并收到邮件（`QB_MAIL_SPONSOR_FEATURE`），可再申请；
  开通的只经 `SponsorFeatureGrants` 读（保存、AI 请求、权益都用它，模板 `qb.sponsor.reward-methods` 的 `unlocked` 是开通的方式）。现金在开通前由运营商定每次上限（`QB_SPONSOR_FEATURE_LIMIT_SET`，只在审核中的现金申请上），发布的每次最高奖励取它与 `qb.reward.max-per-attempt` 的较小者（`PublicationEditing.maxRewardPerAttempt`；没有上限时回落到全局值）。
  **结转**（协调方 2026-12-13）：迁移 V174 时已有的发起方由任务 `qb.sponsor-feature-carry`（每分钟，`QB_SPONSOR_FEATURE_CARRY`，每人一次）把当时实际可用的写成 `GRANTED` / `CARRIED`，规则在模板 `qb.system.sponsor-feature-carry-due`，不缩小已有发起方能用的；之后的新发起方只有缺省参数给的。点亮门槛的参数与 `tree.SponsorGates` 只供结转读取，Q125c 删除。
  不是 `PLATFORM` 的结算**不取钱包锁、不读钱包、不过账**（`AttemptFinishing`、`AttemptRules`），只插入 `QbCashReward` / `QbRedemption`
  （都是时态实体，状态在 `QbRewards.TRANSITIONS`，流程在现金记录锁 `qb.cash:<记录>` 内）并记计数；现金的状态只经 `QB_CASH_REWARD_*` 流程改变，逾期禁止开始只在 `CashRewardChecks.refuseOverdue`。**现金争议平台不管**（F-S1）：没有 `qb.cash.resolve` 与平台的处理，学者提出争议只通知发起方；发起方与学者解决后再次标记已支付（`DISPUTED` → `MARKED_PAID`，确认期限重新起算），或学者直接确认。学者收到现金即可确认，不必等发起方标记已支付（`DUE` → `CONFIRMED`，画板 ⑯d v226，2026-12-09）。
  期限 `qb.reward.cash.confirm-days` / `cash.pay-days` / `redeem-days` / `digital.send-days` 是普通参数（`LoadParams` 读，不受控）。
  电子奖品（Q33，`plans/Q33-digital-prize.md`，`reward.QbDigitalPrizes`、`DigitalCodeProcesses`、`DigitalPrizeProcesses`）：第四种方式 `DIGITAL_PRIZE`，发布上 `digitalDelivery`（`POOL`/`SHARED`/`SPONSOR_SENT`）、
  `digitalDescription`、`digitalSendDays`，共用码 `sealedDigitalContent` 经 `SealSecret` 以**商户编号**为上下文密封（码池 `QbDigitalCode.sealedContent`、奖品 `QbDigitalPrize.sealedContent` 同一上下文；码池以装码人为上下文，数字产品是履约方，码行记 `fulfillerId`；这四处在 `publishing.PrizeSealedFields` 中以 `SealedField` 声明，换 `JABIZ_SEAL_KEY` 时由平台的 `jabiz.key-rotation` 重新密封（平台 D78），新增保存密封值的字段同样声明，字段须可变、敏感），
  字段 `sensitive()`（不再加 `processOnly()`：敏感已含）；明文只在 `QB_DIGITAL_PRIZE_OPEN` 的输出 `prizeContent` 中（标 `@Sensitive(returned = true)`：响应中返回，`op_process_result`、事件与摘要中遮蔽），输出 record 的 `toString()` 遮蔽；
  码池只经 `QB_DIGITAL_CODES_LOAD`/`REVOKE` 写、结算在池锁 `qb.digital-pool:<发布>` 内按 `seq` 取码；`POOL` 的提交在 `PublicationLifecycle.submit` 数可用码（`PublicationReadiness.pool`）。
  列表与结果只给 `hint`（末 4 位，共用码没有）。
  发起方发送（Q33b，画板 S15–17b，`DigitalPrizeProcesses.send`）：欠着的奖品（`DUE` / `OVERDUE`：`SPONSOR_SENT`、码池取空或裁定为未送达）只经 `QB_DIGITAL_PRIZE_SEND`（`qb.publication.write`，发起方的数据视图，别人的 404；他方的数字产品 `fulfillerId` 不由发布方发）发送：内容经平台步骤 `SealSecret` 以 `QbRewards.handlerOf` 密封（与 `OpenDigitalPrize` 同一上下文，`PrizeSealedFields` 已声明），记 `hint`、`deliveredBy = SPONSOR`、附注 `sendNote`（≤200，给学者看，不是秘密）、`confirmBy = now + qb.reward.cash.confirm-days`，事件 `qb.digital-prize.sent` → 学者的站内信 `DIGITAL_DELIVERED`。
  输入组件叫 `sentPrizeContent` 并标 `@Sensitive`：**不要**叫 `prizeContent`——平台按名遮蔽，不带 `returned` 的同名组件会使 `QB_DIGITAL_PRIZE_OPEN` 的输出也被遮蔽（严格者优先）。
  到店领取（Q22b，`reward.RedemptionProcesses`）：商家的码只经 `QB_REDEEM_CODE_ISSUE`（商家本人）与 `QB_STAFF_REDEEM_CODE_ISSUE`（店员，只有轮换码，Q39）签发（随机数经平台 `RandomBytesStep`，值只在输出 `redeemKey` 中；实体字段 `tokenValue` 敏感且含 token，
  平台按名遮蔽，输入组件叫 `scannedKey` 并标 `@Sensitive`——不要给输出组件起含 password / secret / token / credential 的名字，否则接口返回被遮蔽）；
  领取只经 `QB_REDEEM_TOKEN_CHECK` / `QB_REDEMPTION_CLAIM`（轮换码即时 `REDEEMED`，经手人 `redeemedBy` 为码的签发人 `issuedBy`；固定码 `CLAIMED` 由 `QB_REDEMPTION_CONFIRM` / `DECLINE`
  或店员的 `QB_STAFF_REDEMPTION_CONFIRM` / `DECLINE` 结束，确认业务规则共用 `RedemptionProcesses.confirm` / `decline`）；码是链接 `/redeem/<key>`，手机相机即可打开，App 另有自己的"扫一扫"（Q52，`/scan`，`app/src/scan/`：只打开本站的发布与领奖链接（`scanTarget`），画面不离开手机，取景用浏览器的 `BarcodeDetector`、没有时按需加载 jsQR；改码的链接格式时同时改 `scanTarget`）。
  店员（Q39，`reward.StaffProcesses`，`docs/quizbuks/plans/Q39-sponsor-staff.md`）：普通表 `qb_sponsor_staff`（一人至多属于一家），只经商家的 `QB_SPONSOR_STAFF_ADD` / `REMOVE` 与店员的
  `QB_STAFF_LEAVE` 写入；店员不另有角色或权限，店员的流程用 `qb.me`、每次经共享锁 `qb.staff:<用户>` 读本人的店员关系（加入与移除取排他锁），商家被封禁即拒绝
  （`QB_STAFF_SPONSOR_BANNED`）；锁的顺序 `qb.sponsor-staff:<商家>` → `qb.staff:<用户>` → `qb.redeem-token:<商家>`。店员只看待处理的申请与本人交付的（`qb.app.staff-redemptions`），不看商家的历史。Q74（`docs/quizbuks/plans/Q74-staff-handled.md`）：店员的"我的交付"（`qb.app.staff-handled` 与 `-totals`）同样只经本人当前的店员关系读取，离开即看不到；商户按经手人看统计（`qb.sponsor.redemption-handlers`，含已移除的店员）与筛选（`qb.sponsor.redemptions` 的 `handledBy`）；期间按部署时区的日界（`qb_stats_run.zone`），"现在"由页面按服务端时钟给出。
