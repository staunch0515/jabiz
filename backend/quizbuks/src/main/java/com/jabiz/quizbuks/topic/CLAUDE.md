# CLAUDE.md — 模块 `topic`

本目录的规则，自 `backend/quizbuks/CLAUDE.md` §4 原文移来（那里留有"主题 → 文件"的索引）。仓库根目录的 `CLAUDE.md` 与 `backend/quizbuks/CLAUDE.md`（命名、边界、通用约定、测试与命令）照常适用。

- **主题词**（F-S9，包 `topic`，`docs/quizbuks/plans/impl/F-S9.md`）：平台词表 `QbTopic`（普通表，代码为主键、三语名称必填，只经总部的 `QB_TOPIC_ADD` / `_RENAME` / `_DEACTIVATE` / `_REACTIVATE` / `_MERGE`，`qb.admin.topic.write`，平台审计；不删除：停用的已选照常显示、不能再选，合并的在比较与统计中算作目标词，合并总是一步）；缺少某种语言名称的词是启动检查的错误（`TopicCheck`，JDBC 读库，同 `CertificationLegalCheck`）。
  Quiz 的 `topics`（代码，逗号分隔）与 `customTopics`（JSON 数组）只经 `QB_QUIZ_TOPICS_SET`，保存版本时复制到版本（版本的列，不在快照中，内容哈希不变；只改主题词也是新版本）；发布只存对版本的增删 `topicChanges`（`TopicRules.Changes`，只经 `QB_PUBLICATION_TOPICS_SET`，草稿时，向导在保存草稿后最后保存），上线与版本切换经 `PublicationTopics.writeTo` 冻结到卡片 `topics` / `customTopics`（`TopicRules.effective`）。上限是不受控参数 `qb.topic.max-per-quiz` / `.custom-max-length`（`TopicRules` 的硬上限 30 / 60）。规则只在 `topic.TopicRules`（前端 `qb/topics.ts` 与发起方页面的 `effectiveTopics` 照抄）。
  **只看喜欢的主题**：学者的 `QbUserSettings.likedTopics` / `strictTopics`（`QB_SETTINGS_SAVE`；打开需要至少一个喜欢的主题，关掉随时可以；删除账号时随设置删除并遮蔽审计），`qb.app.feed`（含短视频一排）在模板中读本人的设置，只列卡片的词表中的词（按合并后的词）与喜欢的主题有交集的发布，自定义词与没有词的发布不列（`TopicRules.strictAllows` 是唯一定义，`TopicIT` 比较两者）；推送（F-S13）套用同一条件；自定义词只用于搜索（F-S6 合入后接上，卡片已存）。统计 `qb.admin.topics`：发布数照给，人数按最小分组。答题路径不读主题词，`AttemptStatementBudgetIT` 不变。
