# CLAUDE.md — 模块 `wallet`

本目录的规则，自 `backend/quizbuks/CLAUDE.md` §4 原文移来（那里留有"主题 → 文件"的索引）。仓库根目录的 `CLAUDE.md` 与 `backend/quizbuks/CLAUDE.md`（命名、边界、通用约定、测试与命令）照常适用。

- **支付**（`wallet`，`docs/quizbuks/plans/Q6-payments.md`）：
  - **全部 Stripe 调用都是异步外部作业**（`wallet.TopUpJobs`，处理器只经外部服务 `stripe` 与 `StripeApi`：自写表单编码与解析，不用 SDK；以 `Stripe-Version` 固定版本），
    不在事务中等外部调用，不放在提交后步骤（其重试不持久化）。作业的完成与失败流程、入站事件的消费流程一律 `internal()`，权限 `qb.wallet.system` 不授予任何角色。
  - **只信服务端记录**：Checkout 的金额、币种、引用与返回地址只由 `CheckoutRequest` 按记录与配置生成；入账的金额、对象与锁名只取自记录，不取自 Stripe 的元数据；
    签名的事件同样逐项核对（`TopUpChecks`、`RefundMath`），不成立的开待办（`TopUpTasks`，给 `qb.reconcile`）、不入账、不让流程失败。浏览器跳回不入账。
  - **只入账一次的四层**：平台按事件号去重；每个（消费者，事件）只处理一次；同一会话的各种报告（通知、核实）走同一套步骤 `TopUpCrediting`，在商家钱包锁内重读，
    只有 `OPENING` / `OPEN` 能变为 `PAID`；数据库兜底（会话、付款、交易号唯一，`PAID` 必有分录）。新的入账来源照此接入，不另写入账步骤。
  - **锁序**：`qb.account:<用户>` → `qb.quiz:<模版>`（共享）→ `qb.pub:<发布>` → `qb.pub-start:<发布>`（Q10a4，只有状态流程）→ `qb.wallet:SPONSOR:<商家>`；`qb.wallet:TAKER:<用户>` 独立（Q88b 的例外：收报名费的开始在开始锁**之前**取它，锁序 `qb.wallet:TAKER:<用户>` → `qb.pub-start:<发布>`，没有流程反过来取；Q6b：其余只由同步与转账持有，
    持有它的流程不取其他锁；重算多人时按用户编号排序依次取）。
    充值、到账、过期、核实、手续费、退款与争议只取商家钱包锁（先在锁外按编号或付款找到充值，锁内重读）；每日核对不取业务锁。
    充值开始（Q10b）单独取 `qb.topup:<商家>`：**新商家上限**（`wallet.NewSponsorLimit`）在首次充值成功前与之后 `qb.topup.new-sponsor.days` 天内，把已付（含退款的）与未结的充值（创建中的直到其作业结束或失败，评审 L4；开立的直到过期）连同本次限制在
    `qb.topup.new-sponsor.max-total` 之内（422 `QB_TOPUP_NEW_SPONSOR_LIMIT`）；商家页经 `qb.sponsor.topup-limit` 提前显示（它与 `qb.app.wallet` 经不允许时间旅行的参数视图 `now:SysParam` 读参数，按服务端时钟，评审 L9）。保留期与上限的三个参数都是受控参数，未发布时转账 `INVALID_PARAMS`、充值 `QB_TOPUP_UNAVAILABLE`。
  - **模式**：`quizbuks.stripe.livemode`（缺省 false）、密钥前缀、开发入账由 `StripeModeCheck` 一起检查；事件模式不同即待办。
    支付页与开通页的地址前缀（`checkout-url-prefix` / `connect-url-prefix`）在正式模式只能是 Stripe 自己的地址；测试模式只经 `wallet.StripeUrls.prefixProblem`：
    以 `/` 结尾的 `https://主机[:端口]/…/`，`http` 只给本机桩（`localhost`、`127.0.0.1`、`[::1]`），不含用户信息、查询与片段（否则 `https://checkout.stripe.com`
    会放过 `https://checkout.stripe.com.evil.example/`）。Stripe 给出的地址不得含空白或控制字符（`StripeUrls.plain`，充值与开通都查）。
    **开发入账** `QB_WALLET_DEV_CREDIT` 只留在 `dev` 与测试中，与正式模式或正式密钥同时开启即启动失败。
  - 入站提供方 `stripe` 的密钥只来自 `STRIPE_WEBHOOK_SECRET`（`platformCheck` 用一次性的值，见 `build.gradle.kts`）；白名单只列各阶段订阅的类型。
  - 核对模板（`qb.system.recon-*`）每项比较是一条语句、只返回差异行；结果 `QbReconRun` / `QbReconItem` 只写一次。
  - **现金账户与学分的两种来源**（Q87a，`wallet.TopUpTargets`、`KudosExchanges`，`docs/quizbuks/plans/Q87-fee-account.md`）：每个商户除学分钱包（`QbWallet` 的 `SPONSOR` 行，科目 2110）外还有现金账户（同一所有者的 `CASH` 行，科目 2160，维度为商户），两者都在 `qb.wallet:SPONSOR:<商户>` 一把锁内改。
    充值（卡与银行转账）的去向 `QbTopUp.target`（`KUDOS` / `CASH`，开始时定、不可变）只由受控参数 `qb.topup.targets`、`qb.topup.default-target` 决定（未发布时同 Q87 之前：只进学分钱包）；入账、退款、争议都按充值的去向取科目与钱包（`TopUpTargets.account` / `walletKind`），进现金的不触发补发待支付奖励；手工加币只进学分。
    现金与学分的兑换只经 `QB_KUDOS_BUY` / `QB_KUDOS_SELL`（一比一，规则只在 `KudosExchanges.problems`：开关 `qb.kudos.buy.enabled` 缺省开、`qb.kudos.sell.enabled` 缺省关，未发布即关；只换可用的、换回不越过待支付的奖励），记录 `QbKudosExchange` 是过账的来源（月报 `KUDOS_BOUGHT` / `KUDOS_SOLD`），先 `SaveChanges.now` 再 `LEDGER_POST`。
    每日核对另比 2160 与现金账户（`CASH_ACCOUNT`、`TOTAL_2160`）；分录导出按商户列 2160 的行；月报加列 `sponsorCash` 与现金的充值、退款、争议各类。转账手续费 = 固定 `qb.transfer.fee` + 比例 `qb.transfer.fee-rate`（受控，缺省 0，向下取整，`TransferRules.fee`）。平台费、预付与后付、账单是 Q87b。
  - **收款与转账（Q6b）**：收款账户 `QbPayoutAccount` 是普通表，`userId` 与 Stripe 账户号都唯一（一个 Stripe 账户永远只属于一个用户），只由开通作业的结果与
    `stripe-connect` 提供方（密钥只来自 `STRIPE_CONNECT_WEBHOOK_SECRET`）的通知写入，在 `qb.account:<用户>` 锁内、只取更新的报告。
    用户钱包缓存（`QbWallet` 的 `TAKER` 行）只经 `TakerWallets`（`QB_TAKER_WALLET_SYNC` 与转账流程）**按账本重算后覆盖**，不做加减；结算奖励不取用户钱包锁。
    转账的一切流程只持 `qb.wallet:TAKER:<用户>`，锁内从账本读余额；金额只取自账本与记录。**只转未保留的部分**（Q10b，评审 M3）：模板 `qb.wallet.taker-transferable` 给出保留中的奖励
    （最近 `qb.transfer.hold-days` 天入账的，与有未结争议的商家在被争议付款之后入账的，奖励即来源为 `QbAttempt` 或（Q70）`QbReferral` 的 2120 贷方行，商家经发布维度与卡片找到；
    只计尚在余额中的部分：转出先取自由的、再取按时间保留的、最后取争议冻结的，只取此前入账的，保留不超过余额；转账退回的钱（冲正、撤回）与该转账的借方相抵；模型 `wallet.RewardHolds`、设计 4.4，评审 M-b），`TransferRules` 按 `余额 − 保留` 判断门槛与金额，
    审核通过后同样再查；App 的 `qb.app.wallet` 按同一规则给出保留中与预计可转时刻（改规则时两处一起改，`TransferHoldIT` 比较两者）。每人至多一笔未结束的转账（部分唯一索引）；
    发出作业先按 `transfer_group` 查询再以转账自己的幂等键创建；**只有 Stripe 拒绝创建（`TransferRules.certainFailure`）才冲正**，其他结果进入 `CHECK`、
    向 Stripe 核实后定论：查询"没有"只有在晚于发送结束（`sendEndedAt`）至少 10 分钟时才是定论。Stripe 把执行过的请求的回答（含错误）保存在幂等键下，
    同一键重试余额不足或 5xx 永远得到同样的回答：这两者立即结束作业（`StripeTransferHandler.kept`），次日的新转账用新键。
    被驳回或被撤回（含部分）的转账使用户暂停，直到财务以 `QB_TRANSFER_HOLD_RELEASE` 放行；审核人的意见不写进用户可读的字段。
    开通收款账户（`QB_PAYOUT_ONBOARD`）只在转账或银行提现至少一个开着时可行（两者都关即首次上线：422 `QB_PAYOUT_NOT_OPEN`，未发布算关；上线检查 E-2），已开通的账户照常读取、照常接收 Stripe 的通知；学者 App 按 `qb.app.wallet` 的 `usable` 同样收起"收款方式"与 `/wallet/payout|bank|transfer`（`wallet/PayoutsGate.tsx`）。
    开通链接只由本人的数据视图读取（默认数据视图的读权限是不授予任何角色的 `qb.payout.system`）。大额审批的准备人是收款人（平台挡住自审）。撤回按累计金额只记一次。新增 Stripe 交互照 `PayoutJobs` / `StripeTransferHandler` 的写法。

另见（规则在别处，同样约束本目录）：

- "报名费"：`backend/quizbuks/src/main/java/com/jabiz/quizbuks/play/CLAUDE.md`
- "分录导出与收据"：`backend/quizbuks/src/main/java/com/jabiz/quizbuks/journal/CLAUDE.md`
- "平台费、预付 / 后付与账单"：`backend/quizbuks/src/main/java/com/jabiz/quizbuks/fee/CLAUDE.md`
- "奖励的支付方式"：`backend/quizbuks/src/main/java/com/jabiz/quizbuks/reward/CLAUDE.md`
