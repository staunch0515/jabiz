# QB 题库页与题目分组（实施计划）

依据：发起方画布 https://claude.ai/artifact/MoDRsYwnA5qxfJyUvs13TC **版本 1797821444-da09**，最下一行（y≈24778）的画板
QB0、QB1、QB2、QB3、QB4、QB4b、QB5、QB6（需求方 2026-12-21「要分组，上限先1000」，改过两次后「确认，开始开发」）。
只按这个版本做；登记以 `docs/quizbuks/prototypes.md` 为准（由原型会话登记）。一个 PR，基于 `1.3/quizbuks`。

删除的功能：无。编辑器「题目」一节里的逐题列表、AI 出题、导入、加一题移到题库页（QB1：移动位置、行为不变，不算删除）。
只做电脑宽度（需求方 2026-12-21：发起方页面没有手机版，手机上只看发布的答题情况与暂停）。

## 0. 现状

- 题目是时态实体 `QbQuestion`（`qb_question_version`），子项 `QbOption`；版本是 `QbQuizVersion` 的规范 JSON 快照（`QuizSnapshots`）。
- 编辑器的题目一节（`sponsor/src/content/QuestionsPanel.tsx`）按页读 `qb.sponsor.quiz-questions`（50 题一页，搜索、题号、难度），批量删除、改分、改难度（`QB_QUESTION_DELETE_MANY` / `_POINTS_SET` / `_DIFFICULTY_SET`，每次至多 200 题），AI 出题（`ai/AiQuestionsPanel.tsx`，候选逐题「我已校对」才经 `QB_AI_ACCEPT` 入库）、导入（`BankImport.tsx`）。
- 抽题：发布的 `pickCount`，或 F-S7 的 `pickByDifficulty`（`play.QuestionPick.set`，`PublicationReadiness.difficultyProblems`，版本切换 `SWITCH_PICK`）。

## 1. 规则（QB0，8 条）与落点

| # | 规则 | 实现 |
|---|---|---|
| 1 | 一题至多一组，或未分组 | `QbQuestion.groupId`（可空，文本 36）；移组只经 `QB_QUESTION_GROUP_SET`，组必须是本 Quiz 的（`QB_QUESTION_GROUP_UNKNOWN`） |
| 2 | 组跟着版本；发布换版本组对不上要重填 | 组列表存在 Quiz 行 `QbQuiz.questionGroups`（JSON `[{"id","name"}]`，按顺序）；快照只在有组时写顶层 `groups` 与题目的 `group`（旧快照文字与哈希不变）；发布草稿换版本后，`pickByGroup` 中版本里没有的组报 `QB_PUBLICATION_PICK_GROUP_UNKNOWN`（字段 `pickByGroup.<组>`，页面标「要重新填」）；已上架的版本切换照 F-S7 以 `QB_PUBLICATION_SWITCH_PICK` 拒绝 |
| 3 | 组名一个、不翻译，学者看不到 | 组名只在发起方模板与快照中；学者端模板、`QuestionView` 不输出组；组名不进 `QbContentTranslation`、不算缺译 |
| 4 | 至多 50 组 | 业务参数 `qb.content.max-groups`（缺省 50，普通参数，`QbParams.ALL`），技术上限 `ContentLimits.MAX_GROUPS_TECH`（100，定列宽）；超出 `QB_QUESTION_GROUP_TOO_MANY`；页面上限读 `qb.sponsor.quiz-limits` 的 `groups` |
| 5 | 删组，题目移到未分组 | `QB_QUESTION_GROUP_DELETE` 在同一事务中把该组的题 `groupId` 清空 |
| 6 | 按分组与按难度只选一种 | `PublicationReadiness.groupProblems`：两者都给即 `QB_PUBLICATION_PICK_GROUP_AND_DIFFICULTY` |
| 7 | 每人 1–100 题；每组不超过该组题数；每题同分 | 合计 = `pickCount`，照旧经 `pickProblems`（`PICK_RANGE` / `PICK_TOO_MANY` / `PICK_UNEQUAL_POINTS`，上限 `qb.play.max-questions-per-attempt`）；每组 `QB_PUBLICATION_PICK_GROUP_SHORT`；负数、键不对 `QB_PUBLICATION_PICK_GROUP_INVALID` |
| 8 | AI 出的未确认不能存进版本 | `QbQuestion.aiUnconfirmed`（`processOnly`）：`QB_AI_ACCEPT` 中没勾「我已校对」的候选以未确认写入（勾了的照旧是已确认）；`QB_QUESTION_SAVE` 改过即确认，`QB_QUESTION_CONFIRM`（批量）确认；`QB_QUIZ_PUBLISH_VERSION` 遇未确认的题即 `QB_QUESTION_AI_UNCONFIRMED`（`QuizCompleteness`） |

未分组在抽题配额中的键是 `UNGROUPED`（`QuestionGroups.UNGROUPED`；组的编号是 UUIDv7，不会重名）。

## 2. 后端（`backend/quizbuks`）

### 2.1 迁移 `V184__quizbuks_question_groups.sql`（只加列，D58）

- `qb_quiz_version.question_groups text`（组列表 JSON；没有组为空）；
- `qb_question_version.group_id varchar(36)`、`ai_unconfirmed boolean NOT NULL DEFAULT false`；
- `qb_publication_version.pick_by_group text`、`qb_publication_card.pick_by_group text`。

时态表照旧只 INSERT；不建新表（组存在 Quiz 行里，随 Quiz 的锁与 revision）。

### 2.2 内容（`content`）

- `QuestionGroups`（纯 Java）：组列表的解析与格式、名称规则（去空白、1–`ContentLimits.GROUP_NAME_LENGTH`（40）字、同名 `QB_QUESTION_GROUP_NAME_TAKEN`）、`UNGROUPED`、配额的解析与格式（同 `QuestionDifficulty.parseQuotas`）。
- `QuestionGroupProcesses`（每个都取 Quiz 锁、带 `baseRevision`、`revision + 1`，同其他内容流程）：
  - `QB_QUESTION_GROUP_CREATE`（名称；返回新组编号 `itemId`）、`QB_QUESTION_GROUP_RENAME`、`QB_QUESTION_GROUP_REORDER`（完整的组编号顺序，不符 `QB_ORDER_MISMATCH`）、`QB_QUESTION_GROUP_DELETE`（题目移到未分组）；
  - `QB_QUESTION_GROUP_SET`（批量移组，`groupId` 空即未分组）；
  - `QB_QUESTION_CONFIRM`（批量确认 AI 的题）。
- 批量的上限 `QuestionBatchProcesses.MAX_BATCH` 由 200 改为技术上限 `ContentLimits.MAX_QUESTIONS_TECH`（「选中全部筛出的」可达 1,000 题，一次提交、一次撤销）。
- `QB_QUESTION_SAVE` 加 `groupId`（不给即不动，空串即未分组）；保存即清除 `aiUnconfirmed`。
- 快照：`QuizSnapshot` 加 `groups`（`Group(id, name)`），`Question` 加 `group`；`QuizEditing.snapshot` 只写还存在的组；`in` / `subset` / 复制保留；复制 Quiz 时组与归属一起复制（组编号沿用：属于新 Quiz，不与别的 Quiz 冲突）。
- `QB_QUIZ_CLEAR_CONTENT` / 删除：清空 `questionGroups`。Quiz 文件（导出导入）不含组（第一期）；从 Excel/CSV 导入可指定放进哪个组（`QB_QUIZ_IMPORT_QUESTIONS` 加 `groupId`）。
- AI：`QB_AI_ACCEPT` 加 `groupId`（放进哪个组）；`reviewed = false` 的候选写成未确认。

### 2.3 模板

- `qb.sponsor.quiz-questions` 加参数 `groupId`（`UNGROUPED` 为未分组）、`selection`（`SINGLE` / `MULTIPLE`，按正确选项数）、`points`、`unexplained`、`unmarked`、`untranslated`（语言）、`aiUnconfirmed`，排序 `questionNo` / `stem` / `selection` / `difficulty` / `points` / `groupName` / `explained`；输出加 `groupId`、`groupName`、`aiUnconfirmed`。分页照旧（每页 50）。
- `qb.sponsor.quiz-question-groups`（新）：一个 Quiz 的组（按顺序）与各组题数，另一行 `UNGROUPED`；QB1 摘要与 QB2 左栏都读它。
- `qb.sponsor.quiz-question-summary` 加 `groupCount`、`ungroupedCount`、`aiUnconfirmedCount`。
- `qb.sponsor.quiz-limits` 加 `groups`。
- 发布：`qb.sponsor.publication-version-groups`（新）：一个版本快照中的组与各组题数（QB5「这组有 N 题」），只读本人的版本。
- `qb.sponsor.quiz-group-draws`（新）：本 Quiz 未结束、按分组抽题的发布与各组的配额（QB4b「每人从这组抽 5 题，仍然够」）。

### 2.4 发布与答题

- `QbPublication.pickByGroup` / 卡片 `pickByGroup`（冻结）；`SaveInput.pickByGroup`；保存时 `pickCount` = 合计；复制、审批内容（只在设了时）、`draftOf` 带上。
- `PublicationReadiness.groupProblems`（§1 的 6、7 与 2）；版本切换同 F-S7。
- `QuestionPick.set`：卡片有 `pickByGroup` 即 `pickByGroup`（每组在本组中抽，种子同抽题，组按快照中的顺序、未分组最后），再照旧排列。

### 2.5 消息与错误码

新码在 `ContentCodes` / `PublishingCodes`，三语写在 `messages_{zh,ja,en}.properties`（`problem.<码>`），流程说明与输入名写在 `process.<流程>.*`；参数 `param.qb.content.max-groups`。

## 3. 前端（`quizbuks-web/sponsor`）

| 画板 | 组件 / 文件 | testid |
|---|---|---|
| QB1 | `content/QuestionsPanel.tsx` 改为摘要 `QuestionsSummary`（`content/bank/BankSummary.tsx`）：四个数字、各组题数一行、存版本前的提示、通栏「管理题目」 | `bank-summary`、`bank-summary-figure-<count\|groups\|unmarked\|unexplained>`、`bank-summary-groups`、`bank-summary-blocking`、`bank-manage` |
| QB2 | 路由 `/quizzes/<id>/questions`（`shell/routes.tsx` 一行，`content/paths.ts` 的 `bankPathOf`），页面 `content/bank/BankPage.tsx`：标题行（`BankHeader`：「回到知识问答」、「<名称> · 题目」、草稿状态，翻译 / 导出 / 导入 / AI 出题 / ＋ 加一题）；筛选行（`BankFilters`：搜索与七个筛选）；数量行 / 批量条同一格（`BankCountBar`）；分组栏（`GroupsPanel`，拖动排序、··· 菜单：改名、上移、下移、删除分组）；列表（`BankList`，可排序、滚动接着读、灰色占位） | `bank-page`、`bank-back`、`bank-title`、`bank-draft-state`、`bank-translate`、`bank-export`、`bank-import`、`bank-ai`、`bank-add`、`bank-search`、`bank-filter-<selection\|difficulty\|points\|unexplained\|unmarked\|untranslated\|ai>`、`bank-count`、`bank-clear-filters`、`bank-groups`、`bank-groups-heading`、`bank-group-new`、`bank-group-<all\|UNGROUPED\|id>`、`bank-group-menu-<id>`、`bank-list`、`bank-sort-<列>`、`bank-row-<题号>`、`bank-row-placeholder` |
| QB3 | `content/bank/QuestionPanel.tsx`：右边 560 宽、盖在列表上；离开即保存（`QB_QUESTION_SAVE`），「已保存 · 时间」定宽；上一题 / 下一题 / 关闭（Esc）；删除这一题（确认同 QB4b）；只编辑主语言 | `bank-panel`、`bank-panel-saved`、`bank-panel-prev`、`bank-panel-next`、`bank-panel-close`、`bank-panel-delete`、`bank-panel-confirm-ai` |
| QB4 | `BankCountBar` 的批量条：已选 N 题、选中全部筛出的 M 题 / 只选这一页勾的、移到分组、改难度、改分值、删除、取消选择；撤销 10 秒（移组、改难度） | `bank-batch`、`bank-batch-all`、`bank-batch-move`、`bank-batch-difficulty`、`bank-batch-points`、`bank-batch-delete`、`bank-batch-clear`、`bank-batch-undo`、`bank-check-<题号>`、`bank-check-page` |
| QB4b | `content/bank/DeleteDialog.tsx`：删 N 题？草稿、已存版本与发布不受影响、按分组抽题的发布是否还够（读 `qb.sponsor.quiz-group-draws`） | `bank-delete-dialog`、`bank-delete-confirm` |
| QB5 | `publishing/QuestionDraw.tsx`（取代 `DifficultyDraw`）：四个选项（全部都考 / 从全部里随机抽 / 按难度抽 / 按分组抽），按分组时每组一行与合计行 | `publication-draw-<all\|random\|difficulty\|group>`、`publication-group-quota-<组>`、`publication-group-total` |
| QB6 | `content/bank/BankEmpty.tsx`：还没有题目（加一题、导入、AI 出题）；筛选没有结果（写明筛空的条件，「清除筛选」），按 S8e 不放插画 | `bank-empty`、`bank-no-match` |

规则：颜色只用 `desk.css` 的 token；三语；数量行、面板开合、批量条、已保存的字样都不跳动（`layout-sponsor.spec.ts` 加切换）；写入带 `baseRevision`，`QB_QUIZ_CHANGED` 提示重新加载；发布页只显示保存输出的 `problems`。

## 4. 测试

- 后端：`QuestionGroupsTest`（解析、名称、配额）、`QuizSnapshotsTest`（旧快照哈希不变、组只在有时写）、`QuestionPickTest`（按组抽）、`PublicationReadinessTest`（按组的规则码）、`QuestionGroupsIT`（流程：建、改名、排序、删除移到未分组、上限参数、批量移组、`baseRevision`、未确认不能存版本、版本冻结组）、`QuestionPickIT`（按组抽题的发布、学者作答、切版本 `SWITCH_PICK`、草稿换版本报 `PICK_GROUP_UNKNOWN`）、`QuizQuestionsTemplateIT`（新筛选与排序）、场景 `qb/play-groups.yml` 与快照；`SetupIT` 的参数。
- 前端：`bank.board.test.tsx`（QB1–QB6 的文字、顺序与状态）、`questionDraw.board.test.tsx`（QB5）、消息三语。
- e2e：`content-bank-groups.spec.ts`（建组、移组、筛选、编辑面板、批量与撤销、删除确认、空的样子）、`publishing-draw-groups.spec.ts`（按分组抽题的发布、学者作答）；`layout-sponsor.spec.ts` 加题库页的切换；本机另跑 `publishing`、`content-bank`。

## 5. 风险

- 快照多了两个键：只在有组时写，旧版本哈希不变（测试覆盖）。
- 批量上限放宽到技术上限：每题一条更新，1,000 题在一个事务中（同删除 Quiz 的量级）。
- 打开面板即确认（QB2 说明「打开看过……后去掉」）：面板打开时对未确认的题发 `QB_QUESTION_CONFIRM`。
