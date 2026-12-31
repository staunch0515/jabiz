# CLAUDE.md — 模块 `messaging`

本目录的规则，自 `backend/quizbuks/CLAUDE.md` §4 原文移来（那里留有"主题 → 文件"的索引）。仓库根目录的 `CLAUDE.md` 与 `backend/quizbuks/CLAUDE.md`（命名、边界、通用约定、测试与命令）照常适用。

- **条款、隐私与帮助**（`messaging`，`docs/quizbuks/plans/Q7-messages-legal.md` Q7b）：法律文本的草稿 `QbLegalDoc`（每种一份，`QB_SETUP` 建立明确标注 `[TEST PLACEHOLDER]` 的占位，不发布；首发以配置的 `aiNotice` / `legalTexts` 写入定稿并发布第一版，定稿在 `docs/quizbuks/first-launch-sample/legal/`）与 FAQ `QbFaqEntry` 由内容管理员在管理系统的通用页面直接编辑；
  **法律文本只经 `QB_LEGAL_PUBLISH` 发布**（每次二次验证，版本 `QbLegalVersion` 只写一次；必须带页面读到的草稿版本 `baseRevision`；生效时间至多 `qb.legal.max-announce-days`（受控参数，未发布时 180）天后），
  **预告错了只经 `QB_LEGAL_WITHDRAW` 撤回**（生效前、带理由，`QbLegalWithdrawal` 只写一次；撤回的版本永不生效、不要求同意，版本号不再使用）；两者先读草稿或版本（种类不可变）再取命名锁 `qb.legal:<种类>`。
- 经营者资料（名称、代表者、住所、电话、登记号）只在 `QbSiteOwner`（一条，`SiteOwner`）：已发布的文本保留【運営者名】等占位，读取时填入（页面 `qb_legal_text`，AI 问题解答 `SiteOwner.fill`，两者一起改）；没填的行不显示，绝不因此拒绝首发或启动。
  规则只写在纯 Java 的 `LegalRules`（当前版本 = 生效时间已到、未撤回的最大版本号，没有状态与任务；须同意版本 = 其中须同意的最大版本号，第一版总是），
  模板 `qb.system.consent-state`、`qb.me.consents` 与公开的 `qb.public.legal*` 写同样的规则（改规则时一起改）。**同意按版本记录**（`QbConsent`，只插入，`ConsentChecks.record`）：欢迎页（`QB_PROFILE_SAVE` 第一次完成资料）、入驻申请（`QB_SPONSOR_APPLY`，审批内容含 `termsVersionNo`）
  与登录后的重新同意（`QB_CONSENT_ACCEPT`，只接受本入口的种类与当前版本）。**资金与合约类写入**（充值、提交发布、开通收款；以后新增的同类流程照此）以 `.steps(ConsentChecks.sponsor())` / `.steps(ConsentChecks.taker())` 在锁外再查（422 `QB_CONSENT_REQUIRED`），开始答题不查（Q7-2）。
  没有已生效版本时不要求同意（开发、测试与新装）。FAQ 的对象还有 `OPERATOR`（运营商帮助，只给登录后的运营商成员，读 `qb.operator.faq`；`qb.public.faq` 不给出它，ALL 也不含它）；匿名读取只经公开模板 `qb.public.*`（公开视图：法律文本的已发布版本、已发布的 FAQ；草稿没有公开视图，公开视图不放发布人与哈希），`JABIZ_PUBLIC_ENABLED` 缺省开。
  场景的主键按实体分计数（平台 07 §3.2）：`QB_SETUP` 多建一个参数、规则或角色不再移动用户、发布与尝试的键，答题场景的答案（按显示位置写）因此不随之改写；只有同一实体在场景更早处多插一行时才要重排。
- **有奖活动规则与举报**（Q49a，`docs/quizbuks/plans/Q49a-contest-report.md`）：有奖活动规则是法律文本的种类 `CONTEST_RULES`（不在 `APP_KINDS`：不要求同意），有奖励档位的测验页面与 App 账户页链接 `/legal/contest-rules`；正文写明 Apple / Google 不是主办方。
  举报的对象（Q121b，列 `subject`）：`PUBLICATION`（缺省）或 `SPONSOR`（开始页与视频流的"···"菜单，仍从一个发布提出，未结的按（举报人，发起方）各一个，原因含 `IMPERSONATION`）。
  举报只经 `QB_REPORT_SUBMIT`（答题者）与 `QB_REPORT_RESOLVE` / `QB_OPERATOR_REPORT_RESOLVE`（总部与运营商，二次验证，按测验一次关闭全部待处理的举报并关闭待办）；`QbReport` 是普通表，数据视图经 `OperatorScopes` 限定；举报人只给审核者看，不给商家。下架测验仍用已有的管理员与运营商流程。
- **站内信与公告**（`messaging`，`docs/quizbuks/plans/Q7-messages-legal.md` Q7c）：**个人消息 `QbMessage` 只由事件的消费者写**（`QB_MESSAGE_FROM_EVENT`，`internal()`；收款提醒为逐项任务 `qb.payout-reminder`），
  从不在答题、支付的锁内写（`AttemptStatementBudgetIT` 不变）；消费者重读记录、仍成立才写，`sourceKey` 唯一使同一事件只成一条，7 天以前的事件跳过（重放不补发）；
  标题与正文创建时按 `qb.msg.<种类>.title|body` 以三种语言渲染（`MessageTexts`，Q7-15），不含他人的数据。新的消息种类：加事件订阅、种类常量、三语文案与 `InboxIT` 的用例。
  公告与商家通知**不按人复制**：发送时写一行冻结的 `QbBroadcastFeed`，收件箱读时匹配。匹配的条件写在 `qb.app.inbox`、`qb.app.inbox-unread` 与 `qb.system.broadcast-audience` 三处（改一处即改三处，`InboxMatchIT` 的真值表检查三者）。
  **收件箱只读 `live` 的行**（评审 H1）：过期的与发布已结束的通知由每分钟的逐项任务 `qb.broadcast-expire`（`QB_BROADCAST_EXPIRE`）关掉，部分索引 `(audience, expires_at) WHERE live` 因此只有当前的行；模板不收页面的时间（评审 L1，`at` 不是参数）。
  未读徽标从读者的 `QbInboxState.readThrough` 之后数起（`QB_MESSAGE_MARK` 在写入已读之后以 `qb.app.inbox-unread` 的 `oldestUnread` 推进它，至多落后 10 分钟，从不后退；它不是阅读，列表与统计不用它）。
  个人消息一律是纯文本（评审 H2：参数中有商家写的发布名）；只有平台的公告按 Markdown 显示。商家通知在其发布暂停或预算不足时隐藏（卡片 `SCHEDULED` / `LIVE` 才显示，评审 M1）。
  商家的统计只读每日快照 `QbBroadcastStats`（任务 `qb.broadcast-stats`，评审 M2）：到达人数向下取整（不足 10 不显示），阅读不足 5 不显示，到达不足 `qb.broadcast.stats.min-audience`（50）时不显示点击与开始答题；平台管理系统中为确切的实时人数。
  链接检查（`BroadcastRules.hasAddress`，评审 M3）先做 NFKC、去掉不可见字符、把 `[.]`、` dot `、`。` 等写法还原为点，再按形式（任意 `label.label` 加两个以上字母的顶级域、IDN、IPv4、`LINE ID`、`@handle`、十位以上的数字）判断，不靠域名清单。
  撤回记录只记谁撤回的种类（`SENDER` / `ADMIN` / `SYSTEM`，评审 L3），是哪位管理员看审计；撤回法律文本的预告版本时同时撤回它的公告（`sourceKey` = `legal:<版本>`，评审 L2，锁序 `qb.legal` → `qb.broadcast`）。
  规则只写在纯 Java 的 `BroadcastRules`（上限、长度、链接、时刻），保存即给出发送会遇到的全部问题；商家通知只给本人进行中的发布、纯文本无链接、条数与间隔是普通参数；不预审，管理员撤回（理由商家可见），封禁商家时 `QB_USER_BAN` 以子流程 `QB_BROADCAST_BAN_WITHDRAW` 撤回。
  锁的顺序：`qb.account:<商家>` → `qb.broadcast:<编号>`；已读另取 `qb.inbox:<用户>`。任何统计都不给出是谁。推广只能退订（`QbInboxState.promoOff`，Q7-11）。
  **通告的推送与邮件**（画板 ㉚，T2，取代 Q7-12 的"公告只在站内"）：只经逐项任务 `qb.broadcast-notify`（模板 `qb.system.broadcast-notify-due`，每人每条一个 `internal()` 的 `QB_BROADCAST_NOTIFY`，`messaging.BroadcastNotify`）：发起方通告给收件箱匹配到、且提交过该发起方任一发布的学者（`qb.sponsor-news`），平台的 `NOTICE` / `PROMO` 给其对象（`qb.platform-news`，推广照 `promoOff`，从不发 `SYSTEM`）；`qb_broadcast_notified`（唯一（通告，用户））保证一次；画板画成关的五格 `offByDefault()`（平台 D90：回复的邮件、答过的发起方的邮件、邀请的推送、平台消息的推送与邮件；答过的发起方的推送缺省开），流程不读偏好；文字不含通告的原文。改收件箱的匹配时同时看这个模板（它比收件箱严：节点有前置条件即要求答过该发布）。
