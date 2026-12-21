# CLAUDE.md — 模块 `content`

本目录的规则，自 `backend/quizbuks/CLAUDE.md` §4 原文移来（那里留有"主题 → 文件"的索引）。仓库根目录的 `CLAUDE.md` 与 `backend/quizbuks/CLAUDE.md`（命名、边界、通用约定、测试与命令）照常适用。

- **内容（模版、题目、资料、版本）**（`content`，`docs/quizbuks/plans/Q3-content.md`）：写入只经 `QB_QUIZ_*` / `QB_QUESTION_*` / `QB_MATERIAL_*` 流程
  （默认数据视图 `processOnlyWrites`，商家视图只读）。写一个模版的流程先取锁 `HoldLock.exclusive("qb.quiz:" + quizId)` 再读取，经商家视图 `LoadEntity`（不是自己的或已移除即 404），
  子项经默认视图整体读取；每次内容改动给模版 `revision + 1`。上限与长度只写在 `content.ContentLimits`；错误码在 `content.ContentCodes`。
  版本由"保存版本"显式生成，快照是 `QuizSnapshots` 的规范 JSON（哈希用平台 `ContentHash`），快照引用的文件另登记 `QbVersionFile`。业务流程不调用 `FILE_DELETE`：不再引用的文件由平台清扫。
  新放入内容的文件必须由模版所有者上传（`QuizEditing.requireOwnFile`，经平台文件数据视图读 `uploadedBy`）。子项列表（选项、图片）给出即完整列表，不给（null）即不动。
  版本与版本文件没有商家数据视图（版本含正确答案）：商家只经连接本人未移除模版的模板读取。商家视图的写权限 `qb.content.view.write` 不授予任何角色。
- **内容的多语言**（Q73，`content.ContentLanguages`、`QuizLanguages`、`TranslationProcesses`，`docs/quizbuks/plans/Q73-content-languages.md`）：
  - Quiz 的 `language` 是**基准语言**，`translationLanguages` 是其他语言（至多两种，只经 `QB_QUIZ_LANGUAGES_SET`；有其他语言时不能改基准，`QB_QUIZ_BASE_HAS_TRANSLATIONS`）。
  - **结构只有基准一套**：题目、选项、正确答案、分数都只在基准里。其他语言只有：
    - 译文 `QbContentTranslation`（标题、简介、题干、选项文字，与按语言替换的题目或选项图片），只经 `QB_TRANSLATION_SAVE`，每段记所译基准文字的 `sourceHash`；
    - 资料的语言版本：`QbMaterial` 的 `variantOf` + `language`，种类同基准，没有"看完再答"，不占位置、不计入 `materialCount`。
  - 读资料的地方一律先用 `QuizLanguages.bases(...)` 排除语言版本（快照、计数、排序、AI 的输入）。删除元素、资料、语言或模版时连带删除其译文与资料版本，复制时一起复制。
  - 版本只收**完整的语言**：译全且没有过时的；资料可以回落到基准，不影响完整（D-Q73-5、D-Q73-7）。有翻译的快照 `schema = 2`（`translations`），没有的与以前逐字相同。
  - **发布的语言**（Q73b，`publishing.PublicationLanguages`）：发布的 `languages` 是版本语言的一部分（第一个是首选，空即只有基准），名称与说明的译文在 `translations`（带所译原文的哈希，过时即提交被拒）；卡片冻结 `languages` 与只含文字的 `translations`。
    首页、收件箱只列出提供学者界面语言的问答（需求方 2026-12-15；只决定列出哪些）；**显示一律按学者的界面语言**（2026-12-14，一条规则）：模板以 `:__language`（平台 17zz61，请求的语言）取，卡片提供该语言即以它显示，否则以卡片自己的语言（版本的、作者的原文）；没有译文的文字退回原文，绝不按固定的语言顺序。取文字只经一个出口：SQL `qb_text`（V176）、Java `content.QbTexts`、前端 `qb/text.ts` 的 `pickText`，三处同改；作者的语言：发起方的 I18nText 为 `coalesce(QbSponsor.language, QbSponsorPage.language)`，平台与运营商的为 `QbTexts.PLATFORM_ORIGINAL`；平铺的 `{语言: 文本}` 译文（原文另存）以字段 NULL 取（V178）；公开页同样只读 `:__language`（`publicQuery` 送界面语言；旧客户端还会传的 `language` / `languages` 只作兼容、不读取，分享链接的 `?lang=` 不再决定显示的语言）；流程的输出没有请求的语言，带上作者的语言由前端取（`LightingView.original`），见 `docs/quizbuks/plans/impl/LANG-3-templates.md`；答题语言开始时定下（`QbAttempt.language`），之后一律经 `PlaySteps.inLanguage` 读快照、经 `PublicationLanguages.cardText` 取发布文字。
    **检查**（三种语言第 4 包，`operations.md` §7.69）：模板由启动检查 `TakerTextCheck`（`TakerTextRules`：`PICK` / `ORIGINAL` / `WHOLE` / `LANGUAGE_PARAM`），Java 由 `TextPickingSourceTest`，两个 SPA 由 `qb/text.rules.test.ts` 检查；例外只在 `TakerTextExceptions` 与两个测试的清单中，每条写明理由（永久的只有法律文本的 `LEGAL_ORIGINAL` 与城市、国家目录、学分单位这类不是内容的三语数据；结果页题目回看按答题语言不经模板列，不在清单中），"待修"清单只减不增：改好一处即删掉它的条目（条目对不上即测试失败）；第 3 包之后三处清单都已清空、上限为 0，新的发现一律改好，确是例外的经需求方确认后写进永久例外。新增多语言字段按命名（`translations`、`xTranslations` 与其原文 `x`）或 `I18nText` 自动纳入；卡片等实体以 `translations` 翻译的原文字段在 `TakerTextRules.TRANSLATED`。
  - **AI 翻译**（Q73d-1，`content.ai.AiTranslateJob`、`AiTranslations`）：只发文字（正误、分数、图片、文件、元素键都不发），候选只在作业中保存，写入只经 `QB_AI_TRANSLATION_ACCEPT`（每段 `reviewed`，规则即 `TranslationProcesses.apply`），哈希取 AI 拿到的原文的；计入商家现有的 AI 限额。
    发布文字的翻译（`PUBLICATION_TEXTS`）只给候选，由向导填入、随 `QB_PUBLICATION_SAVE` 保存；审核人的对照检查（`QB_AI_TRANSLATION_CHECK_REQUEST`）只作参考、计在审核人名下，决定不等待它。
  - **官网草稿**（F-C7a，`content.ai.SiteProfileJob` / `SiteProfileProcesses` / `SiteProfileAnswer`，作业类型 `qb.ai.site-profile`，种类 `SITE_PROFILE`，`quiz_id` 可为空）：只读发起方自己申报的 https 公开网站（不带账号、端口、IP、内网域名；抓取工具的 `allowed_domains` 限于该站），只发网址与已有资料，不发发起方身份；候选只在作业中保存，写入只经确认流程；处理器不下载图片（图片在确认时按 D75 取）；联系方式（邮箱、电话、社交账号）只在 `PersonalDetails` 中剔除（`SiteProfileAnswer` 调用它，被改的字段列入 `dropped`；不另写正则）；开关 `qb.ai.site-profile.enabled`（受控参数，缺省关）、月额 `qb.ai.site-profile.monthly` 受控，其余数字为普通参数；权利声明必须勾选（`SITE_RIGHTS_REQUIRED`）；请求组件 `siteAddress` 标 `@Sensitive`，`input_summary` 里被遮蔽、`toString` 只含规范化后的主机；地址规则（公共后缀清单 `quizbuks/ai/public-suffixes.txt`、保留路径、Unicode 转 punycode）只在 `SiteProfileProcesses.siteUrl`；这种作业遇调用超时不重试（`QB_AI_SITE_TIMEOUT`）。计入商家现有的 AI 限额，预留 F-M9 预付额度的挂钩点。「认识我们」的 Quiz 只经 `QB_SITE_PROFILE_QUIZ`（`SiteQuizProcesses`）：文章经现有 `QB_QUIZ_IMPORT` 建成 Quiz 草稿，题目存成该 Quiz 的 `READY` 的 `QUESTIONS` 作业（状态机初始状态因此放宽到 `QUEUED` / `READY`，只有这个流程以 `READY` 开始），只能经 `QB_AI_ACCEPT` 逐题“我已校对”后入库；一份草稿一个 Quiz（`acceptedCount`）。从官网生成是线下服务、系统不提供（2026-12-13 定）：`qb.ai.site-profile.enabled` 保持关，没有页面与帮助（底稿与 `SiteProfileHelpTest` 已删），后端留着，运维见 `operations.md` §7.46；个人信息剔除的已知限制写在帮助与 `plans/impl/F-C7.md`，改 `PersonalDetails` 时同步。
  - **商家的短文字**（Q73c，`content.TextTranslations`）：主页标语、入驻简介、商品的名称与说明的译文都带所译原文的哈希，过时的保存被拒，除非经 `confirmed` 确认；主页提供的语言（第一个为主要语言）中，其他语言的标语必填，简介与商品可选。公开页按学者的界面语言（`:__language`）显示，主页不提供该语言即以主要语言。
  - 按语言读快照只经 `QuizSnapshots.in`；前端照抄的是发起方页面的 `content/languages.ts`、`preview/model.ts` 和管理系统扩展的 `snapshot.ts`，改规则时几处一起改。
- **任意网址的视频**（F-S15，`docs/quizbuks/plans/impl/F-S15.md`）：视频资料可以是任何 https 地址，`content.VideoEmbeds` 分三类（前端 `qb/video.ts` 与管理系统扩展的 `video.ts` 照抄，同一组用例）：七个已知网站（`sitePlayer`，照旧）；**视频文件**（任何主机上路径以 `.mp4` / `.webm` / `.mov` 结尾，查询串与片段不算；`filePlayer`）用 `<video>`，能读进度，可以是"看完才能答"；**其他网页**（`pagePlayer`）放进 iframe，不能是看完才能答。不是 https、带用户名或端口、点段、已知网站主机上不是单个视频的地址都不是视频；按文字判断，不经 URL 解析器。卡片的视频（`PublicationEditing.cardVideo`）：看完才能答的；否则第一个已知网站或视频文件；最后才是其他网页（列宽 2000）。渠道（Shopify 店面）仍只收 YouTube / Vimeo（`sitePlayer`）。
  **安全的理由（取代 Q19、Q99"只嵌入白名单播放器"的约定）**：学者 App 与发起方页面的内容安全策略 `frame-src https:`、`media-src 'self' https:`（平台 17 §3.2 允许各 SPA 配置自己的策略；D43 第 7 条的缺省项、`script-src`、`connect-src`、`frame-ancestors` 不变）。其他网页的 iframe 一律 `sandbox="allow-scripts allow-same-origin allow-presentation"`（不给顶层跳转、弹窗、表单；`allow-same-origin` 保留的是对方自己的源，读不到 App）、`referrerpolicy="no-referrer"`、`allow="autoplay; fullscreen; picture-in-picture"`（`qb/video.ts` 的 `PAGE_SANDBOX` / `PAGE_ALLOW`，只在 `VideoPlayer` 一处用）；App 的令牌不在 Cookie 中，iframe 不能代学者发请求。内容由发布的审核把关：审核页标出"非已知网站的嵌入页"（`embeddedPages`），上线后照旧举报、下架。
  **没有服务器端探测**（总控 2026-11-08）：发往任意主机须改平台决策 D38，第一期不做；视频文件出错时 App 自动改为封面与链接（`qb/videoFailures.ts`），发起方页面的资料对话框当场预览（读到时长才能把视频文件设为看完才能答，打不开即提示），其他网页被拒绝嵌入页面读不到，只在预览旁提示、写进帮助与 `troubleshooting.md`。
- **题目解析**（Q119b，`docs/quizbuks/plans/impl/Q119b.md` §2）：计分的题可写解析（`QbQuestion.explanation`，Markdown，上限只在 `ContentLimits.EXPLANATION_LENGTH`，选填，存版本不要求），经 `QB_QUESTION_SAVE`（不给即不动、空即清除）；版本快照、导入哈希与 Quiz 文件只在有解析时写入，已有的哈希不变。译文键 `question:<id>.explanation` / `q<n>.explanation`，与题干同一套"原文改了要重译"；没写解析的题不算缺译。
  **解析只在作答结束之后给**：只经 `QB_ATTEMPT_RESULT`（及发起方挑战的结果）结果行的 `explanation`，绝不放进开始 / 继续 / 保存 / 提交的输出与 `QuestionView`（`QuestionExplanationIT`、`AnswerSecrecyIT`）；学者端在 `qb/answer/QuestionReview.tsx` 以 `MarkdownView` 显示（两个 SPA 一致）。

- **题目分组**（QB0，画板 QB0–QB6 @ 1797821444-da09，`docs/quizbuks/plans/impl/QB-QUESTION-BANK.md`）：组只是 Quiz 上的一个 JSON 列表 `QbQuiz.questionGroups`（`content.QuestionGroups`：编号与名称，编号由 Quiz、修订号与位置派生，场景的快照因此稳定），题目记 `groupId`（一题至多一组，没有或组已不在即"未分组" `UNGROUPED`）；写入只经 `QB_QUESTION_GROUP_CREATE` / `_RENAME` / `_REORDER` / `_DELETE`（删组即其题目回到未分组）与批量 `QB_QUESTION_GROUP_SET`，都带 `baseRevision`；组数上限是普通参数 `qb.content.max-groups`（缺省 50，技术上限 `ContentLimits.MAX_GROUPS_TECH`），一个名字、不翻译、学者看不到。
  版本快照带组（只在有组时写 `groups` 与题的 `group`，旧版本的哈希不变）；发布按组抽题（`pickByGroup`，见发布模块的"抽题"）。
  AI 出的、加入时没勾"看过了"的题记 `aiUnconfirmed`（`QB_AI_ACCEPT` 的 `reviewed = false`），打开看过、改过（`QB_QUESTION_SAVE`）或确认（`QB_QUESTION_CONFIRM`）之前不能存成版本（`QB_QUESTION_AI_UNCONFIRMED`）；复制草稿与 Quiz 文件都保留这个标记（`QuizProcesses.UNCONFIRMED`），不能借此绕过确认。导入与 AI 出题可指定组（`groupId`）。Quiz 文件第 5 版带组（`groups`）、题的组（`questions[].group`）与未确认的标记（`questions[].aiUnconfirmed`，只在导出草稿时写），组的检查同组的流程（UUID、不重复、`QuestionGroups.nameProblems`、至多技术上限）。
  题库页的读取只经 `qb.sponsor.quiz-questions`（筛选、排序、分页）、`qb.sponsor.quiz-question-groups`、`qb.sponsor.quiz-question-summary`、`qb.sponsor.quiz-group-draws`；页面不自己数。

另见（规则在别处，同样约束本目录）：

- "题目乱序与难度"：`backend/quizbuks/src/main/java/com/jabiz/quizbuks/play/CLAUDE.md`
- "主题词"：`backend/quizbuks/src/main/java/com/jabiz/quizbuks/topic/CLAUDE.md`
- "AI 出题"：`backend/quizbuks/src/main/java/com/jabiz/quizbuks/content/ai/CLAUDE.md`
- "竖屏短视频"：`backend/quizbuks/src/main/java/com/jabiz/quizbuks/publishing/CLAUDE.md`
- "境外视频与中国大陆"：`backend/quizbuks/src/main/java/com/jabiz/quizbuks/region/CLAUDE.md`
