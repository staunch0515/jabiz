# CLAUDE.md — QuizBuks 管理系统扩展（`backend/quizbuks/admin-extension`）

本目录的规则，自 `backend/quizbuks/CLAUDE.md` §5 原文移来（那里留有"主题 → 文件"的索引）。仓库根目录的 `CLAUDE.md` 与 `backend/quizbuks/CLAUDE.md`（命名、边界、通用约定、测试与命令）照常适用。

- **管理系统扩展**（`backend/quizbuks/admin-extension`，Q9a，平台 12 §9 与决策 D22）：只经 `@jabiz/admin` 引用平台，没有 `package.json`；路由在 `/qb/**`；名字在 `ids.ts`，
  手写类型与读取在 `api.ts`（快照类型 `snapshot.ts` 抄自发起方页面，随 `QuizSnapshots` 一起改）。只读默认数据视图与 `qb.admin.*` 模板，决定只经平台的 `APPROVAL_DECIDE`（`ApprovalPanel`，或画板上画明的专用按钮，如 O2 的「开通」「不通过…」；不另写审批逻辑，需求方 2026-12-14 同意）；
  **公告与通知页**（Q7c，`/qb/broadcasts`，`broadcasts-api.ts`、`broadcasts-messages.ts`）：保存后才可发送且只发送未再修改的已保存草稿；撤回填理由；
  **规约类页**（Q7b，`/qb/legal`，`legal-api.ts`）预览各种法律文本的草稿，以读到的草稿版本运行 `QB_LEGAL_PUBLISH`，并在版本列表（`qb.admin.legal-versions`）中对未生效的预告版本填理由运行 `QB_LEGAL_WITHDRAW`；页面上的状态只是显示，生效与否由服务端判断；
  发布的决定面板只在发布、档位与版本（审批绑定的三者）都为当前 `approvalRequestId` 读好、无错误、不在重读时给出。资金部分只在 `qb.admin.finance.read` 时显示与请求，
  内容管理员读的模板也不带金额（金额在 `qb.admin.publication-funds`、`qb.admin.attempt-rewards` 等财务模板中）；列表按页读取；金额按 JPY（`formatAmount`），用户编号用 `UserName`。
  **财务页**（Q9c，`/qb/finance/**`，菜单"QuizBuks 财务"，`docs/quizbuks/plans/Q9c-admin-finance.md`）：名字与读取在 `finance-api.ts`、非组件的辅助（地址中的筛选、分组、报错）在 `finance.ts`、文案在 `finance-messages.ts`。
  列表的筛选写在地址中（总览与核对页链到筛选后的列表），只认编号、状态与日期；大额转账的决定面板只在转账与收款人的全部读取都为当前 `approvalRequestId` 读好、无错误、不在重读时给出（同发布审核）。
  月报只经平台：模板 `qb.admin.monthly` / `qb.admin.balances`（`from`、`to` 为 UTC 的月初与下月初，`timeSlice` 只映射 `knownAt`）、导出 `POST /api/queries/{id}/export`、签发 `REPORT_ISSUE`（同一期间再签发即取代该期最近的一次）、存档 `GET /api/reports/runs`；月份在地址中（`?month=`）；页面不自己汇总或保存报表。核对差异只读（C-3）。
  核对结果与资金待办只给 `qb.reconcile`（模板 `qb.admin.recon-summary`，另要 `task.read`），不放进只要 `qb.admin.finance.read` 的模板。
  **分录导出页**（Q9d，`/qb/finance/journal`、`/qb/finance/journal/mapping`）：名字与读取在 `journal-api.ts`；页面只显示预览给出的行与问题、从不自己汇总或编号，导出只在预览 `ready` 时给出并先确认；
  下载只经 `GET /api/generated-files/{id}`（有 `file.generated.read` 时给出）；科目映射页只读，修改链到平台的受控变更（提出、发布）。
  **AI 页**（Q8a，`/qb/ai`，`ai-api.ts`、`ai-messages.ts`）：AI 参数的现行值、按商家与月份的用量与估算、最近的请求（不含候选）；开关只经受控变更提出（另一位管理员发布）。
  **曝光视频**（Q127 F，`video-publication-messages.ts`，合同 `docs/quizbuks/plans/impl/Q127.md` §5.3）：视频发布不另建页面，审核队列、审核页（`VideoSettings`）、全部发布与曝光计数页各按 `kind` 加第三种；视频只以新标签页的链接给出（本页不嵌别的网站）；队列里勾选后一次通过只对视频发布、只逐条运行 `APPROVAL_DECIDE`（`api.ts` 的 `approveRequest`），按钮一行始终在；金额（`qb.admin.video-publication-fee`）只在 `qb.admin.finance.read` 时请求。
  **发起方的名字**（Q127 走查，2026-12-28）：审核队列、审核页与全部发布把发起方写成公司名（`qb.admin.publications` 的 `sponsorCompany`，同学者看到的），不写联系人的名字，也不为它读 `QbSponsor` 的数据视图（运营商的成员读不了）；联系人只在专门讲联系人的地方出现。没填结束日期的视频（`openEnded`）不显示服务器存的结束时间。
  检查：平台前端目录下 `JABIZ_ADMIN_EXTENSION=../backend/quizbuks/admin-extension pnpm ext:check`（CI `web`）。
