# CLAUDE.md — 模块 `play`

本目录的规则，自 `backend/quizbuks/CLAUDE.md` §4 原文移来（那里留有"主题 → 文件"的索引）。仓库根目录的 `CLAUDE.md` 与 `backend/quizbuks/CLAUDE.md`（命名、边界、通用约定、测试与命令）照常适用。

- **答题**（`play`，`docs/quizbuks/plans/Q5-answering.md`）：会话 `QbAttempt`、首次浏览、完成人数都是普通表，只经 `QB_VIEW` / `QB_ATTEMPT_*` /
  `QB_PENDING_*` / `QB_PUBLICATION_STATS_REFRESH` 写入（默认数据视图 `processOnlyWrites`，答题人视图只读、限本人）。会话带奖励与抽成，而数据视图不能去掉字段：`QbAttempt` 的默认数据视图不给任何角色读取（读权限 `qb.play.system`），财务读只读视图 `finance:QbAttempt`，支持人员只经不含金额的 `qb.admin.attempts`（Q9c，C-2）。**一人一次**由 `(user_id, publication_id)` 唯一约束兜底，
  开始在开始锁内再读本人会话。**两把锁**（Q10a4，`docs/quizbuks/plans/Q10-lock-split.md`）：开始只取开始锁 `qb.pub-start:<发布>`、只写计数的开始一侧（`starts`、`reservedTotal`）；
  完成（提交、超时与完成时的移动子流程）只取发布锁 `qb.pub:<发布>`、只写完成一侧（`completions`、`passes`、`winners`、`released`、`spent`），**不取开始锁、不读开始一侧**。
  进行中 = `starts − completions`、预占 = `reservedTotal − released`，凡是读这两个派生量的地方都**在一条语句中读两侧**（开始的锁内重读、四个模板），不要分两条语句读。
  **「N 人合格」只有一个来源**（需求方 2026-12-15，`docs/quizbuks/reviews/one-source-audit.md` §2.1）：计数器的 `passes`（一人一个作答，重答替换不合格的一行，所以就是合格的人数）；凡显示一个发布有多少人的地方都读它（模板的 `passes`，分析概览的实时 `passed`），文字只用前端 `qbview` 的 `passed`。`completions` 是次数，只用于名额、预算与分析，不写成「人」。`PassCountIT` 核对各模板给出同一个数。
  完成移动不取开始锁依赖两点（设计 4.3）：限额的代数（读到较旧的完成一侧只会更严格）与"预算不足是软检查"；改变其中任何一点都要重新论证。
  **锁的顺序**：`qb.pub:<发布>` →（只有状态流程）`qb.pub-start:<发布>` →（只有 `ADVANCE` 撤回过期的审核时）平台审批的 `jabiz.approval:*` → `qb.wallet:<种类>:<所有者>`（如 `qb.wallet:SPONSOR:<用户>`）；
  开始只持开始锁，状态流程在开始锁之后只可能再取审批锁（`ADVANCE` 以 `WithdrawApproval.when` 只在审核过期时取；那时发布还没上架，没有开始在等）；持钱包锁的流程（补发、开发入账）从不再取发布锁或开始锁，
  恢复预算不足的发布（`QB_PUBLICATION_FUNDS_RESTORED`）只取发布锁与开始锁、不取钱包锁。**晚取锁**：版本、参数在锁外读，锁内只重读会话、计数、发布与钱包再写入；继续答题与保存进度不取锁。
  **取锁前排队**（平台决策 D45，Q10a2；Q10a4 两族）：开始以 `.admission(PublicationMoves.START_LOCK_FAMILY, 输入 -> 发布编号)`、提交与超时的逐项任务以 `.admission(PublicationMoves.LOCK_FAMILY, …)` 声明准入，
  族名与键只经 `PublicationMoves`（与 `startLockName` / `lockName` 同一段文字，否则平台告警；新族名不要写成 `qb.pub:…`，平台按 `族名:` 前缀归族）；
  提交的键是输入的 `publicationId`（App 带上），在锁前核对与会话的发布一致（`QB_ATTEMPT_PUBLICATION_MISMATCH`），**必填**（`@NotNull`，缺即 400：没有绕过队列、在连接上等锁的提交）；超时任务的键取自选取模板的发布列。
  队列的参数在 `application.yml` 的 `jabiz.process.admission.families[qb.pub]` 与 `[qb.pub-start]`，开始与提交的限流在 `jabiz.process.rate-limits`（每人每分钟 60 次）。新的取这两把锁的热门流程照此声明；正确性只靠锁。
  **锁内的语句数**（Q10a3，平台决策 D46）：锁内的每次往返约 0.8 ms，热门发布的容量由较长的一段（提交在发布锁内）决定。锁内互不依赖的重读写成一个 `QueryEntities.all`（一条语句：开始为本人会话、卡片与计数的两侧，提交为会话、完成一侧与卡片）；
  开始在锁外与会话、卡片同一条语句读发布（默认数据视图），新会话对发布的引用检查因此复用本事务的读取、不在锁内再查；普通实体的更新照平台按已知版本写出（重读即为此）。
  语句数由 `AttemptStatementBudgetIT` 断言确切值与所取的锁（平台 16p-2 的事务内写缓冲之后：开始共 10、开始锁内 3；付奖的提交共 13、发布锁内 7（F-S2b1：绑定节点的开始锁外多 1，合格的提交不变）；使发布结束的完成共 18、锁内 12；暂停共 10、锁内 7；锁内自事务的第一把锁之后的一条起到 `COMMIT`；应急开关 `jabiz.storage.write-batching.enabled=false` 时为 16p-1 的 12 / 5、20 / 14、29 / 23、12 / 9，挑战 10 / 5、12 / 6，`AttemptStatementBudgetWithoutHeldWritesIT`），改答题流程须同时改预算并在压测报告中说明；不在锁内增加读取。
  **超时自动提交**只由逐项任务 `qb.attempt-expire`（每分钟，模板 `qb.system.attempts-due`）对每个会话运行 `QB_ATTEMPT_EXPIRE`。**逐项取锁或可能逐项失败的批量系统工作写成逐项任务**
  （`JobDefinition.forEach`，平台决策 D42），不写成根流程 + `CallProcess.forEach`（一批一个事务会违反锁序、阻塞热门发布、一项失败拖住整批；不取锁的统计任务除外）；每项流程是 `internal()`，先取锁、再读取、已不到期即什么也不做。
  **看完视频才能开始**（Q75，`docs/quizbuks/plans/Q75-video-playback.md`；**2026-12 取消检查**（Q121b）：开始流程不再核对 `WatchRules`、不再有 422 `QB_ATTEMPT_WATCH_REQUIRED`，`playback` 报告照旧写进会话，只作记录；下文其余照旧）：卡片上线与版本切换都经 `PublicationEditing.cardVideo` 冻结 `video`、`watchRequired`、`videoDurationSec`（商户在资料上填的 `durationSec`；P13（2026-12）起不限于"看完即可"的视频：版本快照为每个带时长的视频写 `durationSec`，卡片取所选视频的（共享视频取其登记的时长），学者页显示它；V165 按版本保存时的资料补齐旧卡片，说不准的（几个视频时长不同、没填）留空，绝不猜；"看完即可"的视频没有它就不能保存版本，`QuizCompleteness`）；开始的输入 `playback` 是 App 从播放器接口读到的报告，规则只在 `play.WatchRules`（App 的 `video/playback.ts` 同一规则、同一组用例），不满足即 422 `QB_ATTEMPT_WATCH_REQUIRED`，`UNKNOWN` 放行；报告写进会话的那条插入（`watchedSec`、`videoEnded`、`playbackStatus`），不读新的行，`AttemptStatementBudgetIT` 不变。发起方页面的资料对话框以播放器预览读时长，因此 `/sponsor` 的内容安全策略同 App（F-S15 起 `frame-src https:`、`media-src 'self' https:`）。**所有网站的视频一视同仁**（Q99b，`docs/quizbuks/plans/Q99-more-video-sites.md` §5）：首页中间的卡片与开始页一样静音自动播放（各网站自己的参数在 `qb/video.ts` 的 `autoplaying`）；唯一的区别是只有能读进度的 YouTube / Vimeo（F-S15：与视频文件，`VideoEmbeds.trackable`）可以设为看完才能答题，并经共用播放器开声音，其他网站（哔哩哔哩、niconico、Dailymotion、优酷、腾讯视频）用卡片与页面自己的播放器。哔哩哔哩的短链接 `b23.tv` 由发起方页面经 `QB_VIDEO_LINK_RESOLVE`（外部服务 `video-short-links`）换成完整地址后保存。新增已知网站时同时改 `VideoEmbeds`、`qb/video.ts`（同一组用例，含 `autoplaying`）与隐私政策（F-S15 起 `frame-src` 是 `https:`，不再逐个列出）。
  **正确答案只在完成后出现**：开始与继续的输出不含选项的正误，详情只取快照的简介与资料，`result` 列在完成时才写；答题人读不到版本（`AnswerSecrecyIT`）。
  **选项按位置编号**（Q10b，评审 M1）：开始、保存、提交、`answers` 与 `result` 中的选项编号都是本次显示的位置 1..k，只有评分经 `optionOrder` 换回版本的编号（`Scoring.scoreShown`、`Answers.inVersion`）；
  `optionOrder` 是敏感字段，任何读接口都不返回。
  **单选与多选**（D-Q5-2，2026-10-29 需求方要求在 App 与发起方页面都说明）：问卷题按自己的 `selection`；计分题由正确选项的个数决定，恰好 1 个即单选、多个即多选，只经 `QuizSnapshot.Question.choice()` 判断。
  开始与继续的输出以 `selection` 给出它（只说"几个"中的单选或多选，不说是哪个），App 对单选题用单选按钮、多选题用复选框，发起方页面的编辑、版本与预览和平台管理系统的版本预览都标出单选或多选（商家端为 `content/api.ts` 的 `choiceOf`）。打乱的种子是服务端密钥下的 HMAC（`OptionShuffle.of(IntegrityKey)`：HMAC(`JABIZ_INTEGRITY_KEY`, `qb.option-shuffle`) 再对用户 | 发布 | 题号，评审 M-a），测试的固定密钥使场景的顺序不变。测试中答案按版本的编号写（巴黎是 1），由 `PlayItSupport.submission` / `shown` 换成本次的位置（`AttemptOptionIdsIT`）。
  **钱包余额只在钱包锁内改**（`wallet.QbWallets.change`），与同一事务中的 `LEDGER_POST` 一起；判断可支付一律经 `QbWallets.pays`（无待支付且可用余额 `QbWallets.available` = 余额 − 争议冻结 `held` 足够；SQL 模板同样用 `balance - held`，核对仍比较 `balance`）：待支付不入账、按提交顺序补发、不插队；
  `qb_wallet.balance >= 0` 由检查约束兜底。评分、档位、抽成、打乱、时限与开始条件是纯 Java 的 `Scoring`、`TierPick`、`RewardSplit`、`OptionShuffle`、`AttemptRules`；
  上限在 `PlayLimits`，错误码在 `PlayCodes`。系统流程的权限 `qb.play.system` 不授予任何角色。**开发入账** `QB_WALLET_DEV_CREDIT` 只在
  `quizbuks.wallet.dev-credit.enabled=true`（`dev` 与测试）时注册，权限 `qb.wallet.dev-credit` 不授予任何角色，生产不开（启动检查 `StripeModeCheck` 拒绝它与正式模式或 Stripe 正式密钥同时出现）。它是开放流程，补发经事件 `qb.sponsor.settle-pending` 由系统运行（`QB_PENDING_SETTLE` 等答题的系统流程都是 `internal()`，D41）。
- **题目乱序与难度**（F-S7，`play.QuestionOrder`、`QuestionPick.set`、`content.QuestionDifficulty`，`docs/quizbuks/plans/impl/F-S7.md`）：Quiz 的 `shuffleQuestions` 缺省开（A2-14，已有的也开），问卷不乱序；
  快照只在固定顺序时写 `"questionOrder":"fixed"`、只在设了时写题目的 `difficulty`，**没有这一项的快照按乱序处理**，已有版本的哈希不变（新的快照键一律"只写非缺省值"）。
  开始时只经 `QuestionPick.set`：先抽（`pickByDifficulty` 每档在该档中抽，否则 `pickCount`），再以 HMAC 种子（`qb.question-order`）排列；乱序即写 `questionSet`（顺序即答题顺序），不乱序且不抽题时为空。
  难度只有三档（改档位改枚举，名称在消息 `qb.difficulty.<档位>`）；按难度抽题时卡片的 `pickCount` 仍是总数 k（首页与公开页照旧"从 n 题中随机 k 题"），规则 `QB_PUBLICATION_PICK_DIFFICULTY_*`。
  测试与场景中新建的 Quiz 显式 `shuffleQuestions: false`（只在专门的测试中乱序），以免题序随种子变化。题目统计的 `observedDifficulty` 是按正确率算的，`difficulty` 是设定的。
- **报名费**（Q88b，`play.EntryFees`、`wallet.EntryFeeSettlements`，`docs/quizbuks/plans/Q88-sponsor-certifications-entry-fee.md` §11）：发布的 `entryFee`（0 = 不收，只有测验，随卡片冻结），受控开关 `qb.play.entry-fee.enabled` 只在保存草稿时读（`PublicationEditing.entryFeeEnabled`），不在答题路径上。
  开始时（`starting` 且卡片收费）在开始锁之前取用户钱包锁、一条语句读钱包行与持有期参数、`RunTemplate.when` 读可转出额（`qb.wallet.taker-transferable`），`EntryFees.shortfall` 不够即 422 `QB_ENTRY_FEE_SHORT`；写入时会话记 `entryFee`、钱包缓存按读到的版本减、`SaveChanges.when` 后 `LEDGER_POST` 2120 → 2170（来源 `QbAttempt`）；普通开始的语句数与锁不变（`AttemptStatementBudgetIT.aStartWithAnEntryFee`）。
  入账只由逐项任务 `qb.entry-fee-settle`（`QB_ENTRY_FEE_SETTLE`，`internal()`，商户钱包锁内 2170 → 2160，来源是现金钱包行）；不退。月报 `ENTRY_FEE` / `ENTRY_FEE_SETTLED`，核对 `ENTRY_FEES_UNSETTLED`。
- **成为发起方的门槛知识问答**（Q124，`play.SponsorGate`、`BecomeSponsorPass`，`operations.md` §7.66）：受控参数 `qb.become-sponsor.publication` 指的发布是"一人一次"的例外（另一个是 Q126 的官方学习问答，见下条）：完成而未合格的会话在开始锁内删去、插入第 `round + 1` 轮（同一条唯一约束兜底，打乱的种子加上轮次，没带推送码时沿用上一轮的），合格的那一轮是终局；第一次合格由事件 `qb.become-sponsor.passed` 的消费者 `QB_BECOME_SPONSOR_PASS_RECORD` 另记在 `QbBecomeSponsorPass`（每人一行，`BecomeSponsorPasses`），参数改指重新发布的问答后照旧有效：判断"已合格"一律经 `BecomeSponsorPass.passed`（记录，否则参数所指发布的合格会话），模板与守卫照同一规则；开始的输入可带推送码 `pushCode`（新开始时停用的即 422 `QB_PUSH_CODE_STOPPED`，继续进行中的不受影响；记在会话上，决定运营商），也不要求先成为学者（`ScholarGate` 跳过它）。普通发布的语句数与锁不变（`AttemptStatementBudgetIT`）。新的"再挑战"不要照此为别的发布开：需求方只确认过这一份与 Q126 的范围。
- **官方学习问答不合格可再挑战**（Q126，`play.Retakes`，`operations.md` §7.67，需求方 2026-12-13）：可再挑战的只有门槛问答与 `Retakes.retakeable`：发布方是 `qb.achievement.official-owner` 的发起方、**没有任何奖励**（档位最高 0、方式平台或未设、无报名费、无推荐广告、`QUIZ`、不给发起方），不按"是不是门槛"判断；有奖励的照旧一人一次。
  可再挑战的会话都带 `round`（门槛问答不再以 `round IS NOT NULL` 认出：一律比较发布与参数，`BecomeSponsorPasses.announces`、`BecomeSponsorPass`、模板 `become-sponsor-grants-due`）；再挑战沿用 Q124 的机制（开始锁内删去不合格的一轮、插入 `round + 1`，种子 `发布#轮次`），参数在开始的第一条语句中读（`ScholarGate.param`），普通开始的语句数不变，再挑战的开始见 `AttemptStatementBudgetIT.aRetakeOfTheOfficialQuiz`。
  **不合格的一轮是"暂定"**（`Retakes.provisionalFail`：有 `round`、已完成、未合格）：不写 `result`（学者自己的会话数据视图因此读不到答案），只写答对的题数 `rightCount`（`right_count`，V173；字段名不含 "correct"，`AnswerSecrecyIT` 按字符串检查）；提交与 `QB_ATTEMPT_RESULT` 的输出不给题目与解析、带 `retakeable` 与 `retakeOpen`（此刻能否开始下一轮，`Retakes.open`：卡片接受新的答题；页面只在它为真时给「再挑战」）；`qb.app.publication` 的 `retakes` 以 SQL 写同一条 `Retakes.retakeable`（改一处即改两处，`OfficialRetakeIT` 核对）。**读会话的记录只看合格的那一轮**：模板加 `(round IS NULL OR passed IS TRUE)`（进行中的照旧算），`AchievementRecords`、`AudienceRows` 与"在我这里"三个模板同；计数 `completions` / `passes` 照旧每轮都计。新写读 `QbAttempt` 的模板时照此判断该不该排除暂定的不合格。

另见（规则在别处，同样约束本目录）：

- "抽题"：`backend/quizbuks/src/main/java/com/jabiz/quizbuks/publishing/CLAUDE.md`
