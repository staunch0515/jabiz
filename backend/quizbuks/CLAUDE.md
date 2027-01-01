# CLAUDE.md — QuizBuks 应用规则

应用 QuizBuks（商家出资发布 Quiz、用户答题得 Kudos 奖励）的后端（模块 `backend/quizbuks`）。根目录 `CLAUDE.md` 的全部规则照常适用；本文件只写本应用额外的约定。
需求分析：`docs/quizbuks/01-requirements-analysis.md`；设计：`docs/quizbuks/02-design.md`；计划：`docs/quizbuks/03-plan.md`；各阶段的实施计划：`docs/quizbuks/plans/`；产品方向与未来规划（2026-11-01 的讨论，候选阶段待确认）：`docs/quizbuks/04-product-direction.md`。2026-11-02 的八项需求（发起方页面的整理、抽题、通信、付费视频等，候选 Q78–Q84 待确认）：`docs/quizbuks/05-console-requests.md`。

## 1. 需求副本只读

- `docs/quizbuks-requirements/` 是需求方文档的原样副本，**永远不修改**。需求有问题时记在 `docs/quizbuks/`（分析或设计的待确认问题），由需求方改版后整体重新复制。

## 2. 边界

- 分支按平台版本线（平台决策 D21、`docs/guide/version-lines.md`）：`<线>/quizbuks`，工作分支 `<线>/quizbuks-<N>-<名>`（Shopify 集成的阶段为 `<线>/quizbuks-S<N>-<名>`）。现在是线 1.3（`1.3/quizbuks`，Shopify 集成，`docs/quizbuks/shopify/00-overview.md`）；`1.2/quizbuks` 只作备份（2026-10-28）：不再部署（手动运行须确认）、不再向前合并，修复只做在 1.3；1.3 迁移过的数据库不能再运行 1.2。
- 本分支只改 `.jabiz-app-paths` 中的路径（`tools/check-app-paths.sh`，基准为本线的平台分支），不改 `.jabiz-platform-line`。平台缺能力时，
  先在 `1.3/platform` 的工作分支上补（带平台自己的测试与 `app` 中的示范，不提 QuizBuks），合入后再合并到 `1.3/quizbuks`。计划中的平台阶段见 `docs/quizbuks/03-plan.md` 第 1 节与 `docs/quizbuks/shopify/00-overview.md` §4。

## 3. 命名

| 对象 | 约定 | 例 |
|---|---|---|
| 包 | `com.jabiz.quizbuks.<模块>`（`identity`、`content`、`publishing`、`play`、`wallet`、`journal`、`messaging`、`stats`；公用的在 `setup`、`country`） | `com.jabiz.quizbuks.wallet` |
| 启动类 | `QuizbuksApp` | |
| 表 | 前缀 `qb_`，时态表 `qb_<名>_version` | `qb_country_version` |
| 实体 | 前缀 `Qb` | `QbCountry` |
| 权限 | `qb.<模块>.<动作>`，常量在 `QbPermissions`；只经 `setup.QbRoles` 授予（`QB_SETUP`） | `qb.content.write` |
| 流程 | `QB_*` | `QB_SETUP` |
| 错误 / 规则代码 | `QB_*`，三语文案 | `QB_COUNTRY_CODE_FORMAT` |
| 业务参数 | `qb.<模块>.<名>`，缺省值在 `setup.QbParams`，由 `QB_SETUP` 建立 | `qb.transfer.threshold` |
| 迁移 | `db/migration/V<n>__quizbuks_<名>.sql`，自 V1 起（应用迁移有自己的历史表，与平台的 `db/jabiz` 互不冲突） | `V1__quizbuks_countries.sql` |
| SQL 模板 | `queries/qb/**`，id 前缀 `qb.` | `qb.app.feed` |
| 字典 | `urn:jabiz:dict:quizbuks:<名>` | `urn:jabiz:dict:quizbuks:region` |

## 4. 应用约定

本节按"改哪里就读哪里"拆开：**跨模块都要守的规则留在这里**（下面的条目），各模块的规则原文移到该模块目录的 `CLAUDE.md`（见本节末尾的索引），一条不少。
子目录的 `CLAUDE.md` 只在读、写、改**该目录里**的文件时才加载。所以改某个模块的**测试**（`src/test/java/com/jabiz/quizbuks/<模块>/`、`src/test/resources/scenarios/**`）、**SQL 模板**（`src/main/resources/queries/qb/**`）、**迁移**、**消息资源**，或在别的模块里调用它的流程之前，**先读索引中该主题所在的文件**；一个主题涉及几个模块时，规则只在一个文件里，其余模块的文件末尾有"另见"。
新规则写进它所约束的目录的 `CLAUDE.md`，并在索引中登记主题；跨模块的、拿不准归哪里的写在这里。

- **金额**：账本与接口一律 JPY、小数位 0（`jabiz.ledger.currency: JPY`、`scale: 0`；字段 `asMonetary("JPY", 0)`）。三个应用前端把金额显示为点数（`1,234 Kudos`，中文"学分"、日文"クドス"，Q61，一处格式化函数）；
  平台管理系统的通用页面对管理员仍显示 JPY。不写点数以外的对外币种名；例外只有商户商品的标价（Q60b：商店自己的价格，平台不经手，按其币种显示，`qb/products.ts` 的 `formatPrice`）与发起方的充值窗口（写明美元卡扣美元的估算与按日元显示，`quizbuks-web/CLAUDE.md`）。站内信的金额经 `MessageTexts.kudos`（消息 `qb.kudos.unit`），邮件的金额参数只是数字（`MailValues.amount`）、单位写在各语言的模板中。
- **会计年度**为日历年（`jabiz.fiscal-year-end: 12`）。
- **语言**：消息资源 `messages_{en,zh,ja}.properties` 三语齐全（`jabizApp { languages("en", "zh", "ja") }`，启动检查）；实体与字段 `entity.<实体>[.<字段>]`、流程 `process.<名>`、参数 `param.<键>`。
  产品显示名只写在 `app.name`（按语言：品牌档案的 `names`，Q61）。
  **学者看到的内容文字一条规则**（需求方 2026-12-13/14）：按学者的界面语言，没有该语言的译文即退回作者的原文（不按固定的语言顺序）；模板以平台参数 `:__language` 读请求的语言（17zz61），不再由页面各自传 `:languages` / `:language`（只作筛选或兼容旧客户端）；取文字只经 `qb_text`（V176）/ `content.QbTexts` / 前端 `qb/text.ts`（规则写在内容模块的 `CLAUDE.md`）。
- **初始数据只经 `QB_SETUP`**：角色、账本科目、国家、业务参数由它建立；它可重复执行，只补**从未存在过**的（`QbSetupRecord` 记下它建过或见过的每一项），不改已有的，也不加回管理员删除的角色、收回的权限。新阶段的新权限、科目、参数加到
  `QbRoles` / `QbLedger` / `QbParams`，部署后再执行一次 `QB_SETUP`。从代码中去掉的授权不会被收回：由管理员在已有安装中收回一次。
- **受控参数**（平台决策 D40）：金额与免审核开关列在 `QbParams.CONTROLLED`（`ControlledParams` Bean），只经受控变更修改；`QB_SETUP` 提出它们的首个值，由另一位管理员发布。
  不把 `platform.param.write` 授予任何角色。Q9d 的科目映射 `qb.journal.account.<科目>` 与收据开具方 `qb.issuer.*` 同样受控（首个值为空）：应用不能自定义受控变更的目标
  （`ControlTarget` 是平台的响应式接口），所以"只经受控变更修改的数据"一律写成受控参数，不另建实体。
- **账本**只经流程的子流程 `LEDGER_POST` / `LEDGER_REVERSE` 写入；`ledger.post`、`ledger.reverse`、`ledger.account.write` 不授予任何角色。
  月报 `qb.admin.monthly`（Q9c）只在来源单据（`sourceEntity`）、是否冲正、所动科目的集合与各科目的方向全都符合时才归入一类（退款与争议扣回所动科目相同，按引用的 Stripe 对象区分：`ch_` / `py_` 与 `dp_` / `du_`，`StripeIds`），其余一律 `OTHER`：新增一种过账时同步改它的分类与 `AdminFinanceIT` 的逐行期望。
  **新增一种钱的过账**（F-M14，`docs/quizbuks/plans/impl/F-M14.md` §3.5）：同一个 PR 里必须同时有（1）月报的类与 `AdminFinanceIT` 的一行（退回与扣回不另立类，按方向落进已有的类）；（2）一个核对项，或写明由哪个核对项覆盖；（3）新核对码不超过 30 个字符，声明级别（`ReconChecks.NOTES` / `ATTENTION`，其余为差异：只有"已结束月份的账会因此错或不全"才是差异）与负责权限（`ReconChecks.OWNERS`，缺省 `qb.reconcile`），在核对项字典里三语、在 `operations.md` 的核对总表与核对页的说明（`finance.recon.help.<码>`）里各有一行，`ReconChecksTest` 检查；（4）它的任务失败由平台的任务告警覆盖（不需要新规则则写明）。**决定核对报不报的阈值受控（四眼），只决定何时提醒的不受控。**
- **发布方**（S0，`publishing.PublisherKind`，`docs/quizbuks/shopify/S0-publisher.md`）：引擎里"谁发布的"是一对不可变、必填的字段 `publisherKind`（`SPONSOR` / `SHOPIFY_SHOP`，字典 `urn:jabiz:dict:quizbuks:publisher-kind`）+ `publisherId`（`SPONSOR` 的编号就是商家的用户编号），
  以 `PublisherKind.declare(eb, processOnly)` 声明；S0 之前就有行被封存的五张只追加表（发布、档位、现金、兑换、电子奖品的 `*_version`）用 `declareSealed`：列仍叫 `sponsor_id`（V30，被完整性封存的列只能增加、不能改名，平台 21 §2.1，`SealedColumnsMigrationIT`）；其他表，包括以后新建的只追加表，用 `declare`，列是 `publisher_id`。**一条规则定范围**：凡是"发布的所有者的副本"（发布、档位、卡片、`QbPublicationOwner`、会话、分析的三张表、现金 / 兑换 / 电子奖品与码池、邀请）带这一对；
  商家账户自己的记录（充值、收据、邮件服务器、邀请配额、领奖码、AI 作业与用量、`QbSponsorRewardMethods.userId`、钱包、账本维度）保持 `sponsorId` / `userId`。新写入处必须显式给出类型（表上没有缺省，发起方页面的流程写 `PublisherKind.SPONSOR` + 操作人）；
  商家的数据视图一律 `fromContext("publisherId", actorId)` **且** `fixed("publisherKind", SPONSOR)`（`RewardConfig.ownDataset` 按字段名自动加）；答题人的首页、详情与公开卡片视图只看 `SPONSOR` 的发布（店面流量在 S2 走 Shopify 模块自己的模板）。
  审批事实是 `publisherKind` + `publisherId`；事件 `qb.publication.status` 的载荷同样是这一对，消费者 `QB_MAIL_PUBLICATION` 只对 `SPONSOR` 发邮件、对没有发布方的事件什么也不做；钱包事件（`qb.sponsor.*`）的 `sponsorId` 不变。
  内容的 `ownerId` 与 AI 的 `sponsorId` 记的是**操作人**，不是发布方，S0 不改（店铺怎样成为操作人由 S1 决定）。界面文字仍叫"商家"，管理系统扩展以 `PublisherLink` 按类型显示（`SPONSOR` 链到用户页，其他显示编号）；地址参数仍是 `?sponsor=`。
- **地址**（`docs/quizbuks/plans/Q30-paths.md`）：App 在 `/taker/`（入口 `app` 的 `app-path`）、发起方页面 `/sponsor/`、平台管理系统 `/admin/`、招商站 `/biz/`（`quizbuks-web/biz`，Q31：`scripts/build.mjs` 从 `src/templates` 与 `src/content/{en,zh,ja}.mjs` 渲染的静态页面，三语结构相同由测试保证，页面照 /biz/ 原型 B0–B10；只有 `src/assets/site.js` 一个脚本：语言转向、注册按钮与法律页（读公开模板 `qb.public.legal*`，Markdown 只以文本节点渲染，链接只留 https 与站内地址））；裸域名由 `jabiz.web.root-redirect` 转到 `/biz/`，App 搬走前的根下路径由 `jabiz.web.redirects` 301 到 `/taker/`（清单在 `application.yml`，招商站新页面不得与之重名）。发起方页面生成的 App 链接只经 `publishing/paths.ts` 的 `APP_BASE`；登录链接的返回路径是站点路径（App 用 `hrefOf`，邀请邮件用入口的 `app-path`），不写死 `/taker`。
- **`operations.md` 的小节号**：第 7 节的新小节取**当前最大号 + 1**，写在 `## 8.` 之前；每个号只用一次、不跳号、按文件顺序。多个分支并行写运维文档时，合并前把自己的号改成当时的下一个空号，并同步改引用它的地方（`operations.md §7.NN`、告警的 `runbook`、CLAUDE.md、计划、代码注释）。检查是 `tools/quizbuks/ops-sections/ops-sections.test.mjs`（CI 的 `web` 作业）：号重复、有缺号、不在本章，或某处引用了不存在的号即失败。
- **称呼：答题的一方叫"学者"**（需求方 2026-11-07）：中文"学者"（取代界面中的"答题者""答题人"），日文同样是"学者"（取代"回答者"；需求方 2026-12-19 起也取代 F-F5 的"テイカー"），英文 "Learner"（需求方 2026-12-29 取代 "Taker"；代码中仍叫 taker）。学者答题、发起方出题，两者位置平等。界面文案、邮件、帮助、法律文本、商店资料已在 F-F5 统一改（与 Q91"商户"→"发起方"同一批）。发布的一方：中文"发起方"、日文"主催者"、英文 "Sponsor"。英文两个称呼首字母大写（"the Sponsor"、"a Learner"）。三语词表见 `docs/quizbuks/glossary.md`；用词测试 `tools/quizbuks/terms/terms.test.mjs`（CI）扫描人读到的文字，停用词（商户、商家、答题者、答题人、回答者、テイカー、スポンサー、加盟店、merchant、quiz taker、Taker）出现即失败；新写的文字照词表，例外写进测试并说明原因。各部分的名字（需求方 2026-11-07，F-F5b）：人读到的文字中不用"后台"（日文"管理画面"、英文 "console" / "Administration"）；发起方一侧作名称为 `<品牌>发起方` / `<ブランド> 主催者` / `<brand> for Sponsors`，句子中为"发起方页面 / 主催者ページ / the Sponsor app"；运营商一侧为"运营商管理系统 / 運営パートナー管理システム / Operator Management System"；平台管理为 `<品牌>平台管理系统` / `<ブランド> 管理システム` / `<brand> Management System`（品牌名照 Q61，见词表）；Shopify 等其他公司产品的叫法照旧。
- **首次上线以规格为准**（需求方 2026-11-07）：首次上线要做的全部内容在 `docs/quizbuks/first-launch-spec.md`（54 项，每项含规则、参数、运营闭合、依赖、验收）；开发只依照它，Q94 与各计划只作存档。需求变化时先改规格再改代码；规格中的"待需求方决定"未定的项不开工。规格写清楚的项目已一次授权：实施计划写在 `docs/quizbuks/plans/impl/<项目>.md` 与 PR 描述中，写好即开工（会话分工与规则见 `docs/quizbuks/first-launch-dev-plan.md`）。
- **功能做到闭合、完整，正式使用后少维护**（需求方 2026-11-07）：范围靠砍整块（商店 App、Shopify 等）来压缩，**不砍规则与运作**。每个功能交付时同时具备：用户自己能完成的路径（含出错、撤回、更正）、管理与运营商的处理页面与权限、定时任务与自动的收尾（过期、退回、通知）、每日核对或告警、帮助文案与 `operations.md` 的处理步骤、审计与统计；不留"上线后由管理员手工处理"的缺口。计划中为省工夫而推迟运营工具的简化，按此重新判断。
- **不随意减少已经做好的功能**（需求方 2026-11-07，立即生效）：去掉任何已有功能（页面、流程、选项、提示、测试覆盖的行为）都要有需求方明确的指示；规格或计划中写了"去掉""迁出""取消"的，动手前仍要先把要删的逐项列给需求方、确认后才删（多一次确认）。改名、移动位置、换写法而行为不变的不算删除；拿不准的按删除处理、先问。每个 PR 的描述写明"删除的功能：无"或逐项列出并注明需求方的确认。
- **需求中的具体数字不写死**（需求方 2026-11-05）：讨论中定下的金额、比例、天数、倍数、汇率、名额等一律是业务参数（钱与免审的列入 `QbParams.CONTROLLED`，四眼修改），代码只有规则；缺省值写在 `QbParams`，由 `QB_SETUP` 提出。
- **业务参数的存在**由启动检查 `setup.SetupParamsCheck` 保证（Q26）：新增参数只加进 `QbParams.ALL`（受控的还加进 `CONTROLLED`），部署后执行 `QB_SETUP`；缺少即启动警告，不在流程里自己给缺省值。
- **首次上线的资金开关**（F-F10，`setup.FirstLaunchSwitches`，`docs/quizbuks/plans/impl/F-F10.md`）：**登记表是唯一的清单，F-M 各项新增开关必须同时登记**——新增控制收费或资金流动的布尔开关（`*.enabled`）时，在同一个 PR 里给 `FirstLaunchSwitches.ALL` 加一行（键、组、首次上线的值与理由；键尚未存在的收费组登记为 `WAITING(F-Mx)`，键加进 `QbParams.ALL` 时改为 `ACTIVE`）；不涉及资金的开关写进 `FirstLaunchSwitchesTest` 的 `NOT_IN_THE_REGISTRY` 并写明理由，否则该测试失败。`QB_SETUP` 只在 `jabiz.web.environment` 为 `production` / `staging` 时提出登记的值（其余环境提出声明值，保持测试的行为），启动检查的"应为关"清单（`MUST_BE_OFF`）由登记中状态为 `ACTIVE`、首次上线的值为 false 的行推出，不另写一份。**学分奖励**由受控参数 `qb.reward.kudos.enabled` 一处关闭（`RewardMethod.withKudosSwitch`，被拒时 422 `QB_REWARD_KUDOS_DISABLED`，只在方式为 `PLATFORM` 且开关关闭时；其他不允许的方式仍是 `QB_REWARD_METHOD_NOT_ALLOWED`）；在 `production` / `staging` 上该键从未发布也算关，`qb.reward.default-methods` 不存在时也不回落到 `PLATFORM`（默认拒绝）；已提交、审核中、已上线的 `PLATFORM` 发布不受影响。模板 `qb.sponsor.reward-methods` 的参数 `firstLaunch` 由发起方页面按环境给出（只影响页面列出什么，流程自己按服务器的环境判断）。
  **首发配置**（F-LAUNCH，`docs/quizbuks/plans/impl/F-LAUNCH.md`）：登记表的行以 `prerequisite` 标出要等系统外的决定才能生效的值（AI 问题解答；配送费与曝光费自 2026-12-13 起、AI 自 2026-12-16 起首发即生效），首发只提议、不生效（`Row.takesEffectAtLaunch`）；首发打开（生效为 true）的开关须在 `FirstLaunchSwitches.REQUIRES` 列出其功能读取的参数（金额、范围、小时数），首发按 `QB_SETUP` 提议的值一起发布（范围值即上线值；2026-12-14 staging 重置后，赠送的开关开了而金额留在提议、谁也没拿到赠送），未列出或会没有生效值即试运行报错（`QbFirstLaunchChecks.switchParams`）；**重置时一律直接发布**（需求方 2026-12-15，`plans/impl/F-LAUNCH.md` 附）：`QB_SETUP` 提出的全部受控参数与审批规则由首发当场生效（金额类按提议的值，`QbFirstLaunch.asDeclared`；等前提的开关以"关"生效，`Row.valueAtLaunch`），三条职责分离规则 `qb.sod.*` 在没有账号同时持有规则两边的权限时同样由首发发布（需求方 2026-12-24，按职责分开的账号，`QbFirstLaunch.publishesSod`、`QbFirstLaunchChecks.sodConflicts`，不设开关），有冲突的（两账号的做法）留作提案、试运行警告 `sodConflict`；**AI 首发即开**（需求方 2026-12-16）：首发以配置的 `aiNotice` 发布 AI 使用说明（`QB_FIRST_LAUNCH_LEGAL` 写草稿、`QB_LEGAL_PUBLISH` 发布；正式环境必须写，其他环境发布占位并警告），发起方仍经申请与运营商批准（Q125）；**法律文本由首发发布**（需求方 2026-12-23）：配置的 `legalTexts`（`termsApp`、`termsSponsor`、`privacy`、`commerceNotice`、`contestRules`，`QbFirstLaunchConfig.LEGAL_TEXT_KEYS`）照 `aiNotice` 发布，定稿在 `docs/quizbuks/first-launch-sample/legal/`（`docs/quizbuks/legal/README.md`）；正式环境必须写条款与隐私政策，任何一份留着【…】的待填事实即报错（`legalTextUnfilled`）；会留下参数提议（`proposalLeft`）或流程以 `LoadParams.of`（必须有值）读取而首发后没有值的 `qb.` 参数（`requiredParam`，从流程定义推出）即试运行报错；首发配置能设的参数只在 `setup.FirstLaunchParams`（`SETTABLE` 白名单，含收据开具方、全部科目映射、法律文本的预告天数与 `qb.reward.default-methods`；值的限制只在 `VALUE_RULES`（奖励方式只能为空或 `DIGITAL_PRIZE` / `OFFLINE_REDEEM` 中的几种，首次上线的值是这两种，需求方 2026-12-13，`setup.RewardDefaults`）；资金开关与 `FIXED_VALUES`（`qb.review.publication.auto` = false：发布一律审核）固定为首发值，金额类一律拒绝，`verdict`），加键前先确认它不动钱、错了能照常改回。管理系统入口的 `QB_ADMIN_ROLES` 缺省与各处覆盖都含待命角色 `FIRST_LAUNCH_PENDING`（`FirstLaunchRoles.PENDING`，`FirstLaunchAdminRolesTest` 检查）。
- **投资人指标**（`queries/qb/admin/investor-metrics.sql`、`investor-sponsors.sql`，`docs/quizbuks/plans/Q27-investor-metrics.md`）：只是两个带 `report: period` 的财务模板（UTC 月，各数字按发生时间归月，读时态实体的当前版本）与管理系统扩展的页面 `InvestorMetricsPage`（导出 / 签发 / 存档复用 `ReportsPage` 的 `ReportActions` / `Issued`）；不存数字、不建表、不建任务。新加一列先改模板与 `InvestorMetricsIT`，再改页面与三语消息。
- **App 中的商户**（Q68，`docs/quizbuks/plans/Q68-sponsor-in-app.md`）：App 的登录只接受 `QB_TAKER`，不加商户角色；同时是商户的人在 App 中只经权限 `qb.sponsor.app`（答题人与商户都持有）读本人的商户数据（`qb.app.my-sponsor`、`qb.app.sponsor-publications`、Q127 的 `qb.app.sponsor-video-views-daily`（视频发布每天看过的人数，只有人数；`VideoPublicationListsIT`）、共用的 `qb.sponsor.dashboard` / `qb.sponsor.analytics.trend`），隔离只靠商户数据视图的范围，唯一的写入是 `QB_PUBLICATION_PAUSE` / `_RESUME`。动 Kudos 的（充值、提交发布、现金与兑换的处理）不开放给 App；给这个权限加东西前先确认它不动 Kudos、可撤回，并在 `SponsorInAppIT` 中覆盖。
- **外部密钥**（`STRIPE_*`、`ANTHROPIC_API_KEY`）只来自环境变量（`deploy/quizbuks/README.md`）；测试与 `dev` 用固定的假值，仓库中没有真实密钥。
- **部署的安全设置**（Q10b，`deploy/quizbuks/README.md`"密钥与部署"）：镜像入口脚本在平台密钥或首个管理员密码缺少时拒绝启动（只有 `QB_LOCAL_SECRETS=true` 的本机才生成，compose 缺省 `false`，正式模式一律不生成，管理员密码不打印；生成时导出 `QB_SECRETS_GENERATED=true`，评审 L5）；
  启动检查 `wallet.DeploySafetyCheck`（类别 `QUIZBUKS`）：可信代理为空时正式模式报错（除非 `quizbuks.deploy.direct-exposure=true`）、过宽的网段一律报错（IPv4 短于 /8、IPv6 短于 /32、整个 IPv4 的映射，前缀照平台读法，评审 L6），正式模式下关闭管理二次验证或 `QB_SECRETS_GENERATED=true` 报错，`dev` 只在回环地址与本机邮件地址下启动；
  数据库密码没有缺省值。职责分离规则由 `QB_SETUP` 提出（`setup.QbSodRules`），`QbRoles` 的角色不得违反它们（`QbRolesTest`）；超级管理员不做业务审批（不持有 `approval.decide`）。
  **受保护的授权**（平台 16u，D51）：管理员按 `security.user-role.write` / `security.role.write` 计，即超级管理员；两位之后建立期结束，受保护的变更由一位超级管理员申请、另一位以 `security.protected-change.decide` 审批（`docs/quizbuks/operations.md` §3）。
  `QB_SETUP` 直接写入角色的权限，建立期结束后给已有持有人的角色加受保护的权限会被拒（先经 `SEC_ROLE_PERMISSION_ADD` 审批）；测试以 `AccountItSupport.assignRole` 照此分配（第二位超级管理员之后由另一位批准）。

### 索引：主题 → 文件

文档中对"`backend/quizbuks/CLAUDE.md` §4 / 第 4 节"某主题的引用，按主题名在此找到所在文件。

| 文件 | 主题 |
|---|---|
| `backend/quizbuks/src/main/java/com/jabiz/quizbuks/country/CLAUDE.md` | 国家数据；地区 |
| `backend/quizbuks/src/main/java/com/jabiz/quizbuks/content/CLAUDE.md` | 内容（模版、题目、资料、版本）；内容的多语言；任意网址的视频；题目解析 |
| `backend/quizbuks-shopify/CLAUDE.md` | QuizBuks for Shopify |
| `backend/quizbuks/src/main/java/com/jabiz/quizbuks/publishing/CLAUDE.md` | 发布；竖屏短视频；前置条件；抽题 |
| `backend/quizbuks/src/main/java/com/jabiz/quizbuks/play/CLAUDE.md` | 答题；题目乱序与难度；报名费 |
| `backend/quizbuks/src/main/java/com/jabiz/quizbuks/region/CLAUDE.md` | 境外视频与中国大陆；限定地区同时看 IP |
| `backend/quizbuks/src/main/java/com/jabiz/quizbuks/topic/CLAUDE.md` | 主题词 |
| `backend/quizbuks/src/main/java/com/jabiz/quizbuks/sharedvideo/CLAUDE.md` | 共享视频 |
| `backend/quizbuks/src/main/java/com/jabiz/quizbuks/block/CLAUDE.md` | 屏蔽 |
| `backend/quizbuks/src/main/java/com/jabiz/quizbuks/exposure/CLAUDE.md` | 推送与曝光的计数 |
| `backend/quizbuks/src/main/java/com/jabiz/quizbuks/videouse/CLAUDE.md` | 共享视频的使用台账 |
| `backend/quizbuks/src/main/java/com/jabiz/quizbuks/videoview/CLAUDE.md` | 视频发布；看过的记录 |
| `backend/quizbuks/src/main/java/com/jabiz/quizbuks/help/CLAUDE.md` | AI 问题解答 |
| `backend/quizbuks/src/main/java/com/jabiz/quizbuks/invitation/CLAUDE.md` | 指定邮箱回答的发布 |
| `backend/quizbuks/src/main/java/com/jabiz/quizbuks/audience/CLAUDE.md` | 客户匹配 |
| `quizbuks-web/CLAUDE.md` | 编辑页与统一的语言切换 |
| `backend/quizbuks/src/main/java/com/jabiz/quizbuks/mailserver/CLAUDE.md` | 商家自己的邮件服务器 |
| `backend/quizbuks/src/main/java/com/jabiz/quizbuks/operator/CLAUDE.md` | 运营商；运营商结算 |
| `backend/quizbuks/src/main/java/com/jabiz/quizbuks/prospect/CLAUDE.md` | AI 获客 |
| `backend/quizbuks/src/main/java/com/jabiz/quizbuks/asset/CLAUDE.md` | 资源库 |
| `backend/quizbuks/src/main/java/com/jabiz/quizbuks/usage/CLAUDE.md` | 用量 |
| `backend/quizbuks/src/main/java/com/jabiz/quizbuks/reward/CLAUDE.md` | 奖励的支付方式 |
| `backend/quizbuks/src/main/java/com/jabiz/quizbuks/identity/CLAUDE.md` | 账户 |
| `backend/quizbuks/src/main/java/com/jabiz/quizbuks/wallet/CLAUDE.md` | 支付 |
| `backend/quizbuks/src/main/java/com/jabiz/quizbuks/fee/CLAUDE.md` | 平台费、预付 / 后付与账单 |
| `backend/quizbuks/src/main/java/com/jabiz/quizbuks/journal/CLAUDE.md` | 分录导出与收据 |
| `backend/quizbuks/src/main/java/com/jabiz/quizbuks/stats/CLAUDE.md` | 商家分析 |
| `backend/quizbuks/src/main/java/com/jabiz/quizbuks/certification/CLAUDE.md` | 资格 |
| `backend/quizbuks/src/main/java/com/jabiz/quizbuks/referral/CLAUDE.md` | 推荐广告 |
| `backend/quizbuks/src/main/java/com/jabiz/quizbuks/conversation/CLAUDE.md` | 对话 |
| `backend/quizbuks/src/main/java/com/jabiz/quizbuks/benefit/CLAUDE.md` | 赞助权益 |
| `backend/quizbuks/src/main/java/com/jabiz/quizbuks/tree/CLAUDE.md` | 知识结构图；科技树 |
| `backend/quizbuks/src/main/java/com/jabiz/quizbuks/messaging/CLAUDE.md` | 条款、隐私与帮助；有奖活动规则与举报；站内信与公告 |
| `backend/quizbuks/src/main/java/com/jabiz/quizbuks/content/ai/CLAUDE.md` | AI 出题 |

## 5. 前端（`quizbuks-web/`，`docs/quizbuks/plans/QP-pages.md`）

本节原文整节移出（一条不少）：前端的规则在 `quizbuks-web/CLAUDE.md`（改 `quizbuks-web/` 下的文件时加载；后端会话要改页面所依赖的约定时先读它），其中管理系统扩展与商店 App 外壳的在各自目录。文档中对"`backend/quizbuks/CLAUDE.md` §5"的引用按主题名在此找到所在文件。

| 文件 | 主题 |
|---|---|
| `quizbuks-web/CLAUDE.md` | 已确认的原型是约定；两个 SPA，各是独立的 pnpm 工程；品牌档案；品牌与插画；共用代码只在 `src/qb/`；商户资料包；发起方包（页面已删，只有首发配置读包）；发起方页面的区域；学者 App 的框架；内容工坊；发起方页面的列表；发布页；答题页；支付页；收据；分析页；交易页；条款、帮助与关于；收件箱与消息中心；AI 出题页；认证与账户只用平台的积木；金额只经 `qb/kudos.ts` 的 `formatKudos`；文案；界面；检查；端到端；没有广告（原 Google AdSense） |
| `backend/quizbuks/admin-extension/CLAUDE.md` | 管理系统扩展 |
| `quizbuks-mobile/CLAUDE.md` | 商店 App 的外壳 |

## 6. 测试与命令（在 `backend/` 下）

- `./gradlew :quizbuks:check`（测试 + `platformCheck`）；单个类：`./gradlew :quizbuks:test --tests '*SetupIT'`。
- 集成测试连接真实 PostgreSQL（同平台：Testcontainers 或 `JABIZ_TEST_DB_*`），测试类放在 `com.jabiz.quizbuks.*` 下。
- 场景回放：`src/test/resources/scenarios/qb/**.yml`，`./gradlew :quizbuks:test --tests '*ScenarioTest'`；确认变化正确后加 `-Dscenario.update-snapshots=true`。
- **端到端在本机跑**（仓库根目录）：`tools/quizbuks/e2e.sh run -- tests/<文件>.spec.ts`（全部：`run`；`deploy/quizbuks/README.md` "本机 e2e"）。它以 CI 同一个 `quizbuks-web/e2e/app.env` 启动 jar、数据库、两个 Mailpit 与两个桩。
  **改了页面、流程的输入输出或 e2e 本身的 PR，先在本机跑相关的用例再提**，"本地只做了类型检查、由 CI 运行"不算完成；CI 红的不合（`DEPLOY.md` "合并前的门槛"）。
  应用在 e2e 中的环境变量只改 `app.env`（两边同源），不在 workflow 里另写。
- **布局稳定**（需求方 2026-12-19："内容一变，元素就跳动、变大小"）：学者页面、发起方页面与维护页上，状态切换（标签、步骤、提示与错误的出现与消失、倒计时有无、加载占位换成内容、按钮"加载中"、切换语言）不让已在屏上的元素移位或变大小。
  预留空间（容器 `min-height` 取各状态里最大的、提示行始终占位：入口页以 `fieldMessages="reserved"`）、内容高度会变的卡片顶部对齐而不垂直居中、缺席的一行保留同样高度（`visibility: hidden`）、占位与内容同一个外框（⑦d）、数字用 `tabular-nums`。
  **标准**（需求方 2026-12-19、12-20 重申）：同一页的两个状态看起来是同一页；只有真正变化的那一部分不同，而且只在大小不变的框里变。整块出现或消失算跳动，卡片变高算跳动（入口页的「成为发起方要四步」只在注册时出现即属此类）。
  加载占位画成内容的样子：行数、按钮、第二行、标签文字照真的画（文字不知道时以 `invisible` 的同样措辞占住宽高，上面盖灰条），数字的位置先留好；列表只往下长（`growing`），长度是内容本身的除外。
  **新的状态切换必须带检查**：e2e 用 `quizbuks-web/e2e/tests/layout.ts` 的 `expectSamePage`（切换前后逐块比较整页：移位、变大小、出现、消失都算，误差 1px；`changing` 标出真正变化的部分，`growing` 标出往下长的列表，`alias` 标出两个状态里由不同元素画的同一处），加进 `layout-taker.spec.ts` / `layout-sponsor.spec.ts` / `layout-biz.spec.ts` 或该页自己的 spec，在 1440、1024、390 三种宽度下各跑一次；`LAYOUT_REPORT=1` 打印每次切换的差异，`LAYOUT_SHOTS=<目录>` 保存失败切换的前后截图。逐页的清单与结论在 `docs/quizbuks/reviews/layout-jump-audit-2026-12-20.md`；旧的 `expectNoLayoutShift` 只比较点名的元素，不再用于新的检查。
- 性能（不在 `check` 中）：进程内基线 `./gradlew :quizbuks:perfTest`（`PlayThroughputIT`；分析任务 `--tests '*AnalyticsPerfIT'`，`docs/quizbuks/perf/Q9e-analytics.md`）；对运行中的 jar 压测单个热门发布 `./gradlew :quizbuks:loadTest`（参数 `LOAD_*`，含客户端时限 `LOAD_TIMEOUT` 与照 App 重试忙的 `LOAD_RETRY_BUSY`；方法与结果见 `docs/quizbuks/perf/Q10a-load-test.md`，准入之后的重测在其 §8、16p-1 之后 §9、锁拆分之后 §10、16p-2 之后 §11）。答题锁内的时间取决于语句条数（每条约 0.8 ms），改答题流程时不要在开始锁或发布锁内增加读取；语句数的确切值在 `AttemptStatementBudgetIT`。
  `LOAD_METRICS=yes` 时从只绑定回环地址的独立管理端口读取指标（jar 以 `-Dmanagement.server.address=127.0.0.1 -Dmanagement.server.port=8081 -Dmanagement.endpoints.web.exposure.include=health,info,metrics` 启动，工具读 `LOAD_METRICS_URL`，缺省 `http://127.0.0.1:8081`，不是回环地址即拒绝，`LOAD_ALLOW_REMOTE` 也不放行；指标绝不在应用端口上暴露：那里不要认证，根 CLAUDE.md 与设计 13 不允许匿名的指标端点；也不写进仓库的配置），报告每次完成的许可持有时间与每次运行的语句数（`jabiz.process.statements`），并报告压测期间本机的 CPU；16p-1 之后的重测在报告 §9。

## 7. 运行

- 本地：`QB_LOCAL_SECRETS=true docker compose -f deploy/quizbuks/compose.dev.yaml up -d --build`（compose 缺省不生成密钥，Q10b L5；数据库端口 5440、应用 8080：App 在 `/taker/`、发起方页面在 `/sponsor/`、平台管理系统在 `/admin/`、招商站在 `/biz/`，裸域名转到 `/biz/`）；
  或只起数据库（`… up -d db`）后在 `backend/` 下 `./gradlew :quizbuks:bootRun --args='--spring.profiles.active=dev'`，前端开发时在 `quizbuks-web/app` 或 `sponsor` 下 `pnpm dev`
  （端口 5175 / 5176，`/api` 代理到 8080）。
  compose 没有 `.env` 时 Stripe 未配置：镜像的入口脚本 `deploy/quizbuks/entrypoint.sh`（再交给平台的 `docker/app-entrypoint.sh`，不改平台脚本）只在测试模式、
  `QB_STRIPE_PLACEHOLDERS=true`（compose 缺省）时为未设置的 Stripe 密钥填占位并告警；改它时同步改 `tools/quizbuks/test/entrypoint.test.sh`（CI `deploy`）。
- 首次启动后，管理员登录 `/admin/` 执行一次 `QB_SETUP`（流程页面）。
- **服务器部署**（共用的 Docker 服务器，Caddy 为唯一入口，共用的 PostgreSQL）：`deploy/quizbuks/DEPLOY.md`。两个环境：推送 `1.3/quizbuks` 部署 **staging**（`APP_NAME=quizbuks-staging`、`staging.<基础域名>`、库 `quizbuks_staging`），
  推送 `1.3/quizbuks-release`（只由 `1.3/quizbuks` 合并进来）部署 **production**（`APP_NAME=quizbuks`、基础域名 `vars.QUIZBUKS_BASE_DOMAIN`、库 `quizbuks`）；`.github/workflows/quizbuks-deploy.yml` 构建镜像 `ghcr.io/<仓库>-quizbuks`（不再测试：合并前 PR 已检查，`quizbuks.yml` 与平台的 `ci.yml` 只对 PR 运行）、按分支（GitHub Environment `production` / `staging`）渲染站点并以服务器的 `deploy-app.sh <APP_NAME> <SHA>` 部署。
  服务器用的只有 `deploy/quizbuks/server/compose.yaml`（项目名与容器名只取 `.env` 的 `${APP_NAME}`，不写死；无端口、无数据库、外部网络 `proxy` 与 `db`）、模板 `site.caddy.tpl`（`__DOMAIN__`、`__APP_NAME__`、`__APP_DIR__`）与维护页 `maintenance.html`（维护模式只以服务器上的锁文件开关，DEPLOY.md）；环境的差异只在服务器上各自的 `.env` 中，应用配置中不写按环境的域名或密钥；`compose.dev.yaml` 只在本机。客户端地址照旧只经 `JABIZ_TRUSTED_PROXIES`（Caddy 在 `proxy` 网络中的地址，不是整个网段：网络上还有其他应用），不用 `server.forward-headers-strategy`。健康检查不含邮件服务器（`management.health.mail.enabled: false`）。
- 本机试用：`tools/quizbuks/local-demo.sh start --seed`（构建、启动、首次设置与演示数据，只用于本机；`deploy/quizbuks/README.md` "本机演示"）。改了设置流程、入口或演示所用的流程输入时同步改它（CI `local-demo`）。
- **使用中的问题**：使用者遇到的每个问题（现象、原因、使用者的解决办法、状态）先记进 `docs/quizbuks/troubleshooting.md`（编号 `T<n>`），给使用者看的写成三语的帮助页文案（FAQ 的 `audience` / `category`），由内容管理员发布为 FAQ（App 与发起方页面的 `/help`）；修复后改状态、不删条目。修复问题或改变行为时同步改相应条目。
- **生产运维**：`docs/quizbuks/operations.md`（密钥清单、备份与恢复演练、首次启动、切换正式模式、监控、容量、常见故障）与上线检查清单 `docs/quizbuks/launch-checklist.md`；
  新增环境变量、启动检查、任务或告警时同步改 `operations.md` 的对应表格。
- **Stripe 测试模式全流程**：`tools/quizbuks/stripe-test-mode/run.sh`（手册 `docs/quizbuks/stripe-test-mode.md`）用真实测试密钥驱动并核对整条资金流程；只接受 `sk_test_`、缺省只驱动本机、`production-hosts` 中的主机永远拒绝，从不打印密钥。
  改了它所用的流程输入、数据视图、分录的描述或科目时同步改 `stm.py`，并以 `serve --stub` + `run --stub` 干跑；它的离线测试是 `tools/quizbuks/test/stripe-test-mode.test.sh`（CI 作业 `stripe-test-mode` 只在手动触发且有 secret 时运行）。
