# AI 咨询 · 实施计划（发起方与管理员；B 部分：招商网站访客）

需求方 2026-12-18 提出，主会话 2026-12-18 批准 A 部分（发起方抽屉、权限、计费、B12、表与保存、法律草稿、作业与系统提示），
B 部分（招商网站访客）等平台决策 D100「匿名访客流程」确认并在 `1.3/platform` 上实现后另开 PR。

依据的原型（冻结的版本）：

- 发起方画布 `a86aa56a-3cbb-4cf3-8ce3-e617c6f00537` 版本 1797605132-d119：SAI（`SponsorAi`）、SAI-s（`SponsorAiStates`）、SAI-m（`SponsorAiPhone`）。
- /biz/ 画布 `34afa87b-022e-432c-8981-8a0db716170b` 版本 1797605129-c752：B12（`AiAdmin`）；B11 一族（访客）等 D100。

## 1. 已定的规则（主会话 2026-12-18）

- 一轮 5 次回答后给方案（`qb.ai.consult.answers`，普通参数，缺省 5）；访客另按地址每小时 20 次、平台每日总数兜底（访客那一路做）。
- 对话保存 1 年（`qb.ai.consult.retention-days`，缺省 365，任务 `qb.ai-consult-retention` 每日删除到期的），删除账号时一并删除（`PersonalDataEraser`）。
- 开关 `qb.ai.consult.enabled`（受控，缺省关，首发登记为开，`FirstLaunchSwitches`），作业类型以它 `enabledBy`。
- 访客编号只用于区分同一人的几轮与「后来成为了发起方」的 ✓，不进 `input_summary` 与观测标签（访客那一路做）。
- 方案之后可以接着问（SAI-s ③ 的「接着问」），每次照常计费；一轮太长（`ConsultJob.MAX_TURNS`）时页面给「开始新的对话」。
- 发起方失败与取消的回答不收费（SAI-s ⑤），用量记为平台的。

## 2. 画板 → 实现

| 画板 | 组件 / 文件 | testid |
|---|---|---|
| SAI 页头入口 | `sponsor/src/consult/ConsultDrawer.tsx` 的 `ConsultEntry`（`App.tsx` 的 `tools`，「＋ 新建」与「？」之间；店员没有 `qb.ai-consult.use`，不显示） | `consult-open` |
| SAI 抽屉 | `ConsultBody`（右侧 420px 的 `Sheet`；额度一行与「买额度」到 `/money/ai`） | `consult-drawer`、`consult-credit` |
| SAI-s ① 开场 | 平台自己的问题与六个选项（`OPENING_OPTIONS`，与 `ConsultMessages.SPONSOR_OPENING` 由测试核对） | `consult-opening` |
| SAI-s ② 等待 | 回答气泡与灰色占位（不用转圈），每 2.5 秒问一次 | `consult-loading` |
| SAI-s ③ 方案 | `PlanCard`：推荐的案例、具体做法与「去做」（发布 / 知识问答 / 技能与成就）、费用怎么算（页面的文字，AI 不报金额）、本次用量 | `consult-plan`、`consult-cases`、`consult-step-<区>`、`consult-go-<区>`、`consult-fees`、`consult-used` |
| SAI-s ④ 额度不够 | 服务端 `QB_AI_CREDIT_SHORT` 的文字与「买额度」，对话保留 | `consult-short` |
| SAI-s ⑤ 失败 | 「AI 忙」与「再试一次」（`retry`，不收费） | `consult-failed`、`consult-retry` |
| SAI-m | 同一组件，手机全屏 | — |
| 同意 | 首次使用先同意 AI 使用说明（`AiNoticeSection`，与出题同一份） | `ai-notice`、`ai-notice-agree` |
| B12 | 管理系统扩展 `AiConsultsPage.tsx`（`/qb/ai-consults`，菜单「AI 咨询」，`qb.ai-consult.read`）：本周四个数字、按渠道筛选、列表（不含对话文字）、打开一段（`QB_AI_CONSULT_OPEN`，每次打开都有操作记录）、规则说明 | `consult-week`、`consult-row`、`consult-open`、`consult-conversation` |

## 3. 后端

- 包 `com.jabiz.quizbuks.consult`：`QbAiConsult` / `QbAiConsultMessage`（V182，普通表），数据视图（发起方的只看本人的、管理员的只供模板）、模板、保存任务、`QB_AI_CONSULT_OPEN`、`PersonalDataEraser`。
- `content.ai`：外部作业 `qb.ai.consult`（`ConsultJob`、`ConsultHandler`、`ConsultPrompt`、`ConsultReply`），请求 `QB_AI_CONSULT_ASK`（`ConsultProcesses`），结局（`ConsultOutcomes`，接在 AI 作业现有的完成、失败、取消流程上）。
  计费种类 `CONSULT` 加入 `AiFees.CHARGED_KINDS`，限额、额度与开通与出题相同。
- 发给 AI 的：系统提示（规则、AI 帮助的说明书快照、案例清单 `quizbuks/consult/cases.<语言>.json`（招商网站案例页的 10 类 56 个案例，由 `quizbuks-web/biz/scripts/consult-cases.mjs` 从同一份文字导出，`test/consult-cases.test.ts` 保证与页面一致））、本轮对话、发起方自己的汇总（每类至多 20 行），不发学者的个人数据与公司名。
- 回答以 `@Sensitive` 遮蔽在操作记录中（对话只经保存一年的表与记录在案的打开读取）。
- 本地桩 `tools/quizbuks/claude-stub` 回答 `<consult_answer>`：问题带三个选项，`must_plan: true` 时给方案。

## 4. 测试

- `AiConsultIT`（全流程、忙、5 次给方案、本人与他人、店员与学者 403、管理员打开留记录、失败不计不收费并可重试、开关、保存 1 年、操作记录中没有回答）、`ConsultTest`（校验、提示、schema、解析）、`SetupIT`、场景快照。
- 发起方页面 `consult/consult.test.tsx`（店员不显示、①–⑤、同意、三语、开场选项与服务端一致、axe）；管理系统扩展 `consult.test.tsx`。
- e2e `ai-consult.spec.ts`（亮暗：同意、五次回答到方案、「去做」、管理员列表与打开）。

## B. 招商网站访客（B11 一族，平台 D100 合入之后）

主会话 2026-12-19 交代：平台的 D100（#1163）合入后接上访客。依据 /biz/ 画布 `34afa87b-022e-432c-8981-8a0db716170b` 登记的版本 1797605129-c752（画板 B11 / Ai / AiStates / AiPhone；当前服务的版本是 1797658911-d639，B11 一族与登记的相同）。

### B.1 规则

- 一轮 `qb.ai.consult.answers`（5）次免费回答，平台付费；没有接着问（方案之后「免费的 5 次回答已用完」，到发起方页面继续）。
- 上限：每地址每小时 20 次回答、实例每小时 2000 次（平台限流，`application.yml`）；全体访客一天 `qb.ai.consult.visitor-daily`（受控，缺省 200）。失败的回答不算在 5 次里，可再试一次。
- 不登录：浏览器自己的随机访客键（`localStorage` `qb.consult.visitor`）与每轮一次给出的钥匙（只存哈希）；没有钥匙读不到对话（404）。
- 「后来成为发起方 ✓」：同一浏览器在发起方页面登录后以 `QB_AI_CONSULT_VISITOR_BECAME_SPONSOR` 标记（同源的 `localStorage`）。
- 只在 `qb.ai.consult.enabled` 为 true 时显示（`READ` 的 `open`），否则招商网站上什么都不出现。

### B.2 服务端

- `ConsultVisitorProcesses`：`ASK` / `READ`（`publicVisitor()`）、`RUN`（`internal()`，事件 `qb.ai-consult.visitor-answered` 的消费者，系统身份开始作业 `qb.ai.consult-visitor`，帮助资料文件按发起方入口与轮的语言）、`BECAME_SPONSOR`（`qb.ai-consult.use`）。
- 模板 `qb.system.ai-consult-visitor-today`（当天访客的回答数）；参数 `qb.ai.consult.visitor-daily`（`QbParams`，受控）；错误 `QB_AI_CONSULT_USED_UP`、`QB_AI_CONSULT_VISITORS_BUSY`。
- `jabiz.public.visitor-processes.enabled: true`（QuizBuks 的配置）。

### B.3 页面（`quizbuks-web/biz`）

| 画板 | 实现 | 选择器 |
|---|---|---|
| Ai 首页一节 | `pages.mjs` 首页的 `data-ai-home`，卡片由 `site.js` 填（开场问题、六个选项、输入框、「还可以回答 5 次 · 免费」「不用注册。」、说明） | `[data-ai-home]`、`[data-ai-card]` |
| B11 右下按钮与抽屉 | `page.mjs` 的 `data-ai-slot`（文字为 JSON 数据），`site.js` 的 `initConsult`：电脑 420px 抽屉、手机全屏 | `[data-ai-launch]`、`[data-ai-drawer]` |
| AiStates ① 问候 | 抽屉第一条 | `.ai-msg` |
| ② 提问中 | 计数随回答减少，答过的保留 | `[data-ai-chip]` |
| ③ 等待 | 选中的行浅绿、灰色占位，每 2.5 秒读一次 | `.ai-wait` |
| ④ 最后一次 | 计数橙色与「这是最后一次免费回答…」 | `.ai-chip.last`、`.ai-last` |
| ⑤ 方案 | 推荐的案例（案例页的学什么 / 答对得到，链到 `/cases/#组`）、具体做法、费用怎么算（页面的文字）、下一步「成为发起方」；底部的说明与赠送 | `[data-ai-plan]` |
| ⑥ 没有这个功能 | 「目前没有这个功能：」「回到刚才的问题：」 | `.ai-na` |
| ⑦ 忙 | 「AI 现在有点忙…这次不算在 5 个问题里。」「再试一次」 | `.ai-fail` |
| 案例页「问 AI」 | 已有的 `data-ai-cases` / `data-ai-open`，开放时显示 | `[data-ai-open]` |

### B.4 测试

- `AiConsultVisitorIT`：五次回答到方案与用完、钥匙错与别的轮 404、记录不含钥匙与回答、作业记在系统名下、失败不计与再试、当天的上限、开关关时不显示。
- `ProcessAccessIT`：两个访客流程与一个内部流程。
- 招商网站 `consult.test.ts`（解析、视图、计数、访客键）、`content.test.ts`（三语的文字与挂载点）；e2e `biz-ai-consult.spec.ts`（1280 与 390，亮暗 axe）。
