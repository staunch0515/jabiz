# ROADMAP

执行方式见 `CLAUDE.md` 第 7 节：每个阶段先出计划、经确认后实现；一个阶段一个分支（过大时拆成多个 PR）；PR 逐条对照本文件的验收标准。

阶段顺序有依赖关系：**阶段 4（时态模型）改变写入流程的根基，必须在阶段 6（流程引擎）、9（账本）、10（前端）之前完成。**

| 阶段 | 名称 | 预估 | 状态 |
|---|---|---|---|
| 1 | 基线与测试 | 2–3 天 | ☑ 已完成（PR 待合并） |
| 2 | 分层与横切基础 | 3–4 天 | ☑ 已完成（PR 待合并） |
| 3 | 元模型增强 | 4–5 天 | ☑ 已完成（PR 待合并） |
| 4 | 只追加的双时态模型 | 5–7 天 | ☑ 已完成（PR 待合并） |
| 5 | SQL 模板与静态校验 | 3–4 天 | ☑ 已完成（PR 待合并） |
| 6 | 流程引擎 | 4–5 天 | ☑ 已完成（PR 待合并） |
| 7 | 安全 | 3–4 天 | ☑ 已完成（PR 待合并） |
| 8 | 业务参数与场景回放 | 3–4 天 | ☑ 已完成（PR 待合并） |
| 9 | 账本、事件、审计、定时任务 | 4–5 天 | ☑ 已完成（PR 待合并） |
| 10 | 前端 | 7–10 天 | ☑ 已完成（PR 待合并） |
| 11 | 示范业务与收尾 | 4–5 天 | ☑ 已完成（PR 待合并；验收 3 需真人验证） |
| 12 | 对 AI 友好（以后） | — | ☐ 未开始 |
| 13 | 平台与应用分开、文件、公开访问、内容编辑、版本线 | 15–20 天 | ☑ 13a–13e 已完成；13f PR 待合并 |
| 14 | 应用所需的通用业务能力（由 finance 提出，14a–14r） | 45–58 天 | ☑ 已合入（线 1.1） |
| 15 | 后台前端改用 shadcn/ui（线 1.2，不兼容，15a–15d，决策 D34） | 17–24 天 | ☑ 已完成（15a PR #105；15b-1、15b-2、15c-1、15c-2、15d 已完成） |
| 16 | 应用所需的通用能力（由 QuizBuks 提出，16a–16g：事务邮件、登录入口与自助注册、应用前端库与 PWA、入站 Webhook、异步外部作业、OIDC 自动开户、会话列表） | 20–28 天 | ◐ 进行中：16h 已合入；16a 已合入；16i 已完成；16l 已完成；16d 已完成（PR 待创建）；16e-1 已完成（PR #113）；16e-2 已完成（PR #119）；16g 已完成（PR 待创建）；16n 已完成（PR 待建）；决策 D35–D39 已确认 |

**版本线**（决策 D21、17 §1）：平台按不兼容版本分线，线号在 `.jabiz-platform-line`；各阶段在其所在线的平台分支上进行。

| 线 | 平台分支 | 包含的阶段 | 发布标签 | 应用分支 |
|---|---|---|---|---|
| 1.0 | `1.0/platform` | 1–13f | `platform-v1.0.0` | `1.0/culture`、`1.0/finance` |
| 1.1 | `1.1/platform`（从 `1.0/platform` 的 `platform-v1.0.0` 拉出，已开） | 14 | — | `1.1/finance`（14a–14c 合入后升级）；culture 需要时升级；finance 停在本线，需要时再升级 |
| 1.2 | `1.2/platform`（从 `1.1/platform` 拉出，已开） | 15– | — | `1.2/quizbuks`（新应用） |
| 1.3 | `1.3/platform`（从 `1.2/platform` 拉出，2026-10-26 开） | 17–（QuizBuks 的 Shopify 集成所需的通用能力：外部会话令牌换登录、访客身份、入站 webhook 的 HMAC 验签与限时回调、按成本限流的外部服务、宿主 UI 的例外、数据主体遮蔽） | — | `1.3/quizbuks`（从 `1.2/quizbuks` 升级；1.2 冻结） |

---

## 阶段 1：基线与测试

**目标**：在改动任何设计之前，为现有行为建立测试安全网和 CI。

**要求**
1. 补全 `CLAUDE.md` 第 6 节（构建工具、命令、端口）。
2. 单元测试：`FieldValueCoercer`（各语义类型的转换与非法值）、`EntityValidator`（未知字段、必填、规则、系统字段忽略）、
   `EntityBuilder`（各项构建期校验）、`QueryCompiler`（各谓词、IN 空列表、OR 短路、范围条件、默认排序、行数上限）、
   `ResourceId`、`ProcessDefinitionBuilder`。
3. 集成测试（真实 PostgreSQL）：`DatasetEntityManager` 的插入、更新、删除、逻辑删除、乐观锁冲突、不可变字段、状态迁移、
   初始状态、分区范围（读和写）、批量上限、只读视图；`AdvancedQueryExecutor` 执行示例查询；`MetaModelConsistencyChecker` 能报告缺失列。
4. 测试数据库：支持 Testcontainers，以及通过环境变量连接本地 PostgreSQL（见 07 §7）。
5. GitHub Actions：编译、测试；缓存依赖。
6. 本阶段**不修改生产代码行为**；发现的 bug 记录在 PR 中，另开 PR 修复（先写失败测试）。

**验收标准**
- [x] CI 通过。
- [x] `backend/core` 中上述核心类行覆盖率 ≥ 80%。
- [x] 集成测试覆盖要求 3 中每一项。
- [x] PR 中列出发现的问题清单。

---

## 阶段 2：分层与横切基础

**目标**：落实 01 的分层；建立请求上下文、错误多语言、阻塞兜底等横切能力。

**要求**
1. 拆分模块：`jabiz-core`（纯 Java）、`jabiz-runtime`（响应式）、`app`；按 01 §3 移动现有类（行为不变）。
2. ArchUnit 测试：07 §4 中与分层相关的规则。
3. `RequestContext`（01 §5）：Web 过滤器构造并放入 Reactor Context；`ValidationContext` 扩展为包含 `RequestContext`；
   开启 Micrometer 上下文传播，日志 MDC 输出 `requestId`。认证在阶段 7 实现，本阶段操作人可来自开发用请求头（仅开发配置启用）。
4. `ProcessSequence` 改为数据库序列 `op_process_seq` 实现（Flyway 迁移；保留接口）。
5. 错误多语言：`messages_{zh,ja,en}.properties`；`ProblemDetail` 按 `Accept-Language` 返回 `violations[].message`；
   业务规则阶段违规改为累积（02 §3.1）。
6. `reactor.schedulers.defaultBoundedElasticOnVirtualThreads=true`；测试环境启用 BlockHound。
7. 引入 Flyway（JDBC，仅启动时迁移）；现有示例表的建表脚本纳入迁移。

**验收标准**
- [x] ArchUnit、BlockHound 测试通过；阶段 1 的全部测试仍通过。
- [x] 同一校验错误按 `Accept-Language: zh / ja / en` 返回三种文案。
- [x] 日志中每行带 `requestId`。
- [x] 两个实例并发取序列号不重复（集成测试）。

---

## 阶段 3：元模型增强

**目标**：落实 02 与 03 的改动。

**要求**
1. 语义类型：新增 `Text`、`Numeric`、`Bool`、`Reference`、`Custom`；`CustomKindSupport` SPI；
   `PhysicalQuantity`、`SpatialH3` 移到 `backend/ext-geo`（以 SPI 实现，示例保持可用）；各类型声明允许的查询运算符。
2. `TransitionGuard` 取代 `SpatialGuardRule`（02 §4）；空间守卫在 `ext-geo` 中以守卫实现。
3. 字典注册表（02 §5）：`DictionaryProvider` SPI；静态字典、数据库字典表、SQL 字典三种提供者；多语言标签；缓存 + `LISTEN/NOTIFY` 失效。
   （数据库字典表在阶段 4 完成后改为时态实体；本阶段先用普通表。）
4. `eb.unique(...)`（普通实体建唯一索引并自检）。
5. 列表视图元数据 `eb.listView(...)`（02 §7）。
6. 数据视图（03 §2）：多个视图 + 唯一默认视图；动态范围 `fromContext`（取不到值则拒绝）；逻辑删除引用逻辑字段；权限码声明。
7. `QueryPredicate` 新增 `Like`、`IsNull`、`IsNotNull`、`Between`，并按语义类型检查运算符。
8. 元模型导出扩展（02 §8）：列表视图、字典引用、是否时态；新增 JSON Schema 导出接口。
9. 数据视图 API（03 §3）中的读取、查询、提交接口（历史接口在阶段 4）。

**验收标准**
- [x] 每项要求都有单元或集成测试。
- [x] 会员视图（范围 = 当前操作人）无法读取或写入他人数据；范围值缺失时请求被拒绝。
- [x] 对 `Code` 字段使用 `>` 被拒绝；对 `Text` 使用 `LIKE` 可用。
- [x] `ext-geo` 移除后核心模块仍能编译和通过测试。

说明：数据视图权限在本阶段只声明并做启动自检，请求时的检查在阶段 7 接入（见 03 §2.4）。

---

## 阶段 4：只追加的双时态模型

**目标**：完整实现 `docs/design/04-temporal-append-only.md`。

本阶段必须遵守决策 D1–D6（`docs/design/09-decisions.md`）。

**要求**
1. Flyway：`op_process`、`op_process_item`、`op_process_result`、`entity_registry`；
   通用触发器函数 `jabiz_reject_mutation()`，为每张时态表和操作类表创建行级 `BEFORE UPDATE OR DELETE` 与语句级 `BEFORE TRUNCATE` 触发器；
   受控清除模式（`SET LOCAL jabiz.maintenance_mode = 'purge'` + 维护角色）（D5）。
2. 元数据 `eb.temporal(t -> t.allowScheduled(...))`；系统字段的约定与物理列映射；构建期校验。
3. 写入：插入 / 更新 / 删除（墓碑）均为插入版本；`UNIQUE(entity_id, version_no)` 冲突 → 409；统一 `op_time`；
   写 `op_process_item`（含 `base_version_no`、`changed_fields`）；实体首次插入时登记 `entity_registry`。
4. 生效时间：普通 / 预定 / 追溯更正（权限 `temporal.backdate` + 必填原因）。
5. 变基（D1）：无交集自动生成 `REBASE` 版本；有交集拒绝并列出冲突版本；多个版本依次变基；墓碑保持墓碑；追溯更正同样变基。取消预定（04 §4.1）。
6. 查询（D3）：`QueryCompiler` 自动包装当前版本（04 §5.1），支持 `asOf`、`knownAt`；外层顺序固定为墓碑排除 → 范围 → 查询条件；视图策略 `allowTimeTravel`。
7. 历史接口 `GET .../entities/{id}/history`；操作详情查询。
8. 撤销（D2）：字段粒度冲突检测；INSERT/UPDATE/DELETE/REBASE 的恢复方式；`reverts_seq_id`；子操作一并撤销；重做。
9. 时态实体的唯一性（D6）：咨询锁 + 取锁后检查当前版本和预定版本。
9a. 流程输出写入 `op_process_result`，供幂等重放（D4；幂等接口本身在阶段 6 接入）。
10. 启动自检扩展（04 §8 最后一行）。
11. 阶段 3 的数据库字典表改为时态实体。
12. 非时态实体行为不变（阶段 1 测试全部通过）。

**验收标准**（对应 04 §11，每条一个或多个测试）
- [x] 并发：同一版本的两个更新只有一个成功，另一个 409。
- [x] 预定：到期前后（推进可控时钟）查询结果正确，无定时任务参与。
- [x] 变基：预定存在时修改其他字段，到期后两者的修改都保留；修改同一字段被拒绝；多个预定依次变基；墓碑保持墓碑；追溯更正会变基其后的已生效版本。
- [x] 更正：相同生效时间、更晚记录时间的版本胜出；`knownAt` 早于更正时得到更正前的值。
- [x] 撤销：成功时状态恢复；后续修改了相同字段时被拒绝；后续只改无关字段时不阻塞；撤销插入得到墓碑；重做可用；子操作一并撤销。
- [x] 唯一性：并发插入相同值只有一个成功；与预定版本中的值重复被拒绝。
- [x] 范围：实体移出范围后按当前时间不可见，也不会显示旧版本（实体查询、计数、SQL 模板三种途径）。
- [x] 时态表与操作类表上的 UPDATE、DELETE、TRUNCATE 均被触发器拒绝；正常流程的 SQL 日志中没有这些语句；非维护角色在清除模式下仍被拒绝。
- [x] 同一操作写入的所有行 `created_time` 相同，且都能通过 `op_process_item` 找到。

说明：实现细则见决策 D9（其中标注【待确认】的两处为实现中新增）；幂等接口本身在阶段 6 接入（存储与查找已就绪）。

---

## 阶段 5：SQL 模板与静态校验

**目标**：完整实现 `docs/design/05-sql-template.md` 与 07 §1、§2。

**要求**
1. `.sql` 文件加载器（`queries/**/*.sql`）、YAML 头解析、JSON Schema 校验；与 Java DSL 编译为同一定义。
2. `SqlTemplateRenderer` 移入 core；`{{Entity}}` 渲染包含范围与时态包装；保留参数前缀检查。
3. 列表参数使用 `= ANY(:name)` / `<> ALL(:name)` 数组绑定，按语义类型转为数组；`IN (:name)` 由 `platformCheck` 报错（D7）。
4. 外层分页、筛选、排序（白名单 + 运算符检查）与总数查询；移除"末尾追加 LIMIT"的旧做法。
5. 预编译校验（JDBC `getMetaData` / `getParameterMetaData`）：结果列名与类型兼容、参数兼容；兼容表。
6. `platformCheck` 构建任务：运行 07 §1 的全部检查，按 07 §2 的格式输出；加入 CI。
7. 启动自检复用同一套检查。
8. 将 `LogisticsAnalyticsQueries` 改写为 `.sql` 示例。
9. 模板执行 API：`POST /api/queries/{id}`（参数、分页、筛选、排序），检查模板声明的权限。

**验收标准**
- [x] 故意把模板中的一个字段名写错、一个结果列类型不兼容、一个参数未声明：`platformCheck` 分别指出文件和问题，退出码非 0。
- [x] 修改实体的物理列名后，模板无需修改即可正确执行。
- [x] 手写模板无法读到数据视图范围外的数据、已删除的数据、非当前版本（时态实体）。
- [x] 外层筛选使用非白名单字段被拒绝。

说明：模板中的每个实体都经数据视图渲染（新增决策 D10）；结果列名不区分大小写、别名不加引号（05 §2.1）。

---

## 阶段 6：流程引擎

**目标**：完整实现 `docs/design/06-process.md`。

**要求**
1. `ComputeStep`、`BlockingStep`（虚拟线程上的 `boundedElastic`）；`StepHandler` 改为运行时内部接口。
2. 平台 I/O 步骤：`LoadEntity`、`QueryEntities`、`RunTemplate`、`SaveChanges`、`CallProcess`、`PublishEvent`（`PublishEvent` 在阶段 9 接入 Outbox，本阶段可先定义接口）。
3. `ProcessContext` 扩展（06 §3）：`opTime`、`request`、`changes`、`violations`。
4. 事务：整个流程（含子流程）一个事务；开始时写 `op_process`；结束时自动提交 `ChangeSet`；违规累积 → 422。
5. 步骤阶段 `IN_TX` / `AFTER_COMMIT`；`AFTER_COMMIT` 失败的记录与重试策略。
6. 子流程：独立 `process_seq_id`、`parent_seq_id`、相同 `op_time`；调用图无环检查。
7. `ProcessDefinition.single(...)` 简写。
8. API（06 §8）：执行、查询执行详情、撤销；`Idempotency-Key`；流程权限声明与检查。
9. 启动自检（06 §9）。

**验收标准**
- [x] 业务示例模块中没有任何 `reactor` 引用（ArchUnit）。
- [x] 子流程失败时父流程整体回滚，`op_process` 中不留记录。
- [x] `BlockingStep` 在虚拟线程上执行（测试断言线程类型），BlockHound 无报警。
- [x] 同一 `Idempotency-Key` 的重复请求返回相同结果且只执行一次。
- [x] 多个步骤各自添加违规时，响应一次性返回全部违规。

说明：实现细则见新增决策 D11（每次执行都写 `op_process`、权限在入口检查、`AFTER_COMMIT` 进程内重试并记录每次尝试、幂等键的并发与冲突、一个流程一个存储）；
`PublishEvent` 只定义了步骤与 `EventPublisher` 接口，Outbox 在阶段 9 接入。

---

## 阶段 7：安全

**目标**：认证、授权、菜单，默认拒绝。

**要求**
1. Spring Security（响应式）；BCrypt；登录失败计数与锁定；会话方案：后台使用 JWT（短期访问令牌 + 刷新令牌）或 Redis 会话（二选一，在计划中说明理由）。
2. RBAC：用户、角色、权限、菜单——**用平台自身的实体（时态）、数据视图、流程实现**。
3. 实现 `SPONSOR_SIGN_IN` 流程的三个步骤（06 §10），替换现有的"明确失败"占位实现。
4. 数据视图、SQL 模板、流程的权限检查全部接入；未声明权限在非开发环境启动失败。
5. 追溯更正、撤销等敏感操作的专用权限。
6. `RequestContext` 改为来自认证结果；移除开发用的请求头（或仅限开发配置）。
7. 敏感字段遮蔽（日志、`input_summary`）。

**验收标准**
- [x] 未认证访问受保护接口返回 401；无权限返回 403（覆盖数据视图、模板、流程）。
- [x] 连续登录失败达到阈值后账号锁定。
- [x] `/security-review` 审查通过，结论写入 PR。
- [x] 日志和 `op_process.input_summary` 中不出现密码。

说明：设计见新增 `docs/design/10-security.md` 与决策 D12（会话选 JWT：MVP 不引入 Redis；登录的密码校验用阻塞步骤，调整了 06 §10 的写法）。

---

## 阶段 8：业务参数与场景回放

**目标**：落实 04 §9 和 07 §3。

**要求**
1. `sys_param` 时态实体（允许预定）；`ParamService.get(key, asOf)`；参数值按声明的语义类型转换。
2. 参数管理流程：修改、预定、取消预定。
3. 场景回放框架：YAML 格式（07 §3.1）、`MutableClock`、`save` / 变量引用、`expect` / `expectError`。
4. 快照：导出、规范化、差异输出、`-Dscenario.update-snapshots=true` 更新。
5. 示范场景：一个跨月的业务场景（使用示范领域；按决策 D8 不使用 golden 的业务）。

**验收标准**
- [x] 示范场景连续运行 10 次结果一致。
- [x] 预定一个参数变更后回放，到期前后规则计算结果按预期不同。
- [x] 修改一个参数的值后，快照差异准确显示受影响的数据。

说明：实现细则见新增决策 D13（参数类型存在行里并由新增的实体级校验 `eb.check` 在所有写入途径上检查；回放按 D11 直接调用流程执行器，
每次回放新 schema；快照保留来自可控时钟的时间）。示范领域为物流运单的运费计费（燃油附加费率参数、月结），见 `app` 的 `FreightBilling`。

---

## 阶段 9：账本、事件、审计、定时任务

**目标**：通用业务基础模块。

**要求**
1. 复式记账模块：科目、交易、分录（时态实体，只追加）；每笔交易借贷平衡（写入前校验）；余额查询；冲正交易。
2. 实体变更事件：流程提交后发布；Outbox 表 + 投递器（先确认 Spring Modulith 是否支持 R2DBC，不支持则自行实现）；至少一次投递 + 消费端幂等。
3. `PublishEvent` 步骤接入 Outbox。
4. 审计视图：基于 `op_process` / `op_process_item` 的查询接口（按人、按时间、按实体）。
5. 定时任务：`@Scheduled` + ShedLock（R2DBC 提供者）；任务只负责调用流程；执行记录。

**验收标准**
- [x] jqwik 属性测试：任意交易序列后，每笔交易借贷平衡、全部科目余额之和为零。
- [x] 两个实例同时运行时，同一任务只执行一次。
- [x] 事务回滚时不产生事件；投递失败会重试，消费端不会重复处理。

说明：设计见新增 `docs/design/11-ledger-events-jobs.md` 与决策 D14（Spring Modulith 不支持 R2DBC，自行实现 Outbox；消费标记与消费者流程同一事务；
交易与分录只经账本流程写入（新增视图策略 `processOnlyWrites`），更正即冲正；定时任务以 `JobDefinition` 声明，由平台经 Spring 调度注册，
ShedLock 锁 + 按计划时刻的幂等键——调整了要求 5 中"`@Scheduled`"的字面写法）。示范：`FreightBilling` 的月结由任务触发、发布事件，消费者过账到账本。

---

## 阶段 10：前端

**目标**：由元数据驱动的后台前端。

**要求**
1. `frontend/`：pnpm、React 19、TypeScript、Vite、Ant Design 5 + ProComponents、TanStack Query、React Router（或 TanStack Router）。
2. 后端接入 springdoc（WebFlux 版）生成 OpenAPI；前端由此生成 TS 类型和请求函数。
3. 元数据 → ProTable / ProForm 适配层：语义类型 → 输入控件与展示格式；`RuleSpec` → 前端校验；字典 → 下拉选项。
4. 登录、动态菜单、按权限显示操作；多语言（zh / ja / en）。
5. 数据历史时间线：版本列表、按时间点回看、查看操作详情、撤销（有权限时）。
6. 流程表单：按流程输入类型生成表单并调用流程 API。
7. 测试：Vitest（适配层）、Playwright（登录、列表、编辑、历史）。

**验收标准**
- [x] 新增一个实体定义和数据视图后，不写任何前端代码即可得到可用的列表页和表单页。
- [x] 前端校验与后端校验一致（同一非法输入，前端提示与后端 `ruleCode` 一致）。
- [x] 任一时态实体可以查看历史并回看任意时间点。

说明：设计见新增 `docs/design/12-frontend.md` 与决策 D15（可导出规则限定为六种并由 `Rules` 工厂从同一参数生成两端判断，前后端共享校验用例
`spec/validation-cases.json`；元数据目录 `/api/meta/datasets`、`/api/meta/processes` 按权限过滤，流程可标记 `internal()`；访问令牌只在内存、
刷新令牌在 `sessionStorage`；OpenAPI 文档需认证，快照入库并由此生成前端类型）。示范实体为 app 的 `Carrier`（只有声明，前端无专门代码）。
路由用 React Router。

---

## 阶段 11：示范业务与收尾

**目标**：证明平台的效率与质量。

**要求**
1. 示范领域：订单、库存（可结合现有的物流运单与报关示例）。完全使用平台实现，并**记录每个业务对象的开发用时**。
2. 可观测性：指标、链路追踪、结构化日志；本地一体化观测环境（如 Grafana LGTM 镜像）。
3. Docker Compose 一条命令启动（数据库 + 后端 + 前端）。
4. 压测：典型查询与写入流程的吞吐与延迟报告（含数据量说明）。
5. 文档：快速开始、"新增一个业务对象"教程、各设计文档与实现同步。

**验收标准**
- [x] 一条命令启动整套系统并可登录使用（`docker compose up -d --build`；本地实测：compose 启动后 Playwright 端到端 16 个测试通过；CI 作业 `compose`）。
- [x] 有开发用时记录和压测报告（`docs/demo/dev-time-log.md`、`docs/perf/phase-11-load-test.md`）。
- [ ] 按教程，一个未参与开发的人能在一天内新增一个业务对象（教程 `docs/guide/new-business-object.md` 与按它实现的 `Supplier` 已就绪；
  需要真人按教程操作验证，结果记入开发用时记录第 4 节）。

说明：设计见新增 `docs/design/13-observability-ops.md` 与决策 D16（库存与订单只经流程写入、库存行版本冲突防超卖；遥测默认不外发、只经 OTLP、
标签只有名字；compose 首次启动生成本地演示密钥；压测工具为自带的 `:app:loadTest`）。示范业务在 `app` 的 `com.jabiz.app.commerce`（11 §5a），
与物流示例结合：发货可关联运单，销售经 `LEDGER_POST` 过账。开发用时为 AI 会话实测，与人工估计分列。

---

## 阶段 12（以后）：对 AI 友好

- 完善全部声明（实体、数据视图、SQL 模板头、流程输入）的 JSON Schema。
- MCP 服务器：向 AI 工具暴露元模型、字典、SQL 模板目录、流程目录（只读）。
- 目标闭环：自然语言需求 → AI 生成声明 → `platformCheck` + 场景回放自动验证 → 人工审查差异 → 合并。

---

## 阶段 13：平台与应用分开、文件、公开访问、内容编辑

**目标**：让平台能承载"面向公众、以内容为主"的应用（第一个是 culture，见其分支上的 `docs/culture/`），且这些能力对以后的应用通用。
设计见 `docs/design/14-files.md`、`15-public-access.md`、`16-content-authoring.md`、`17-apps-and-branches.md` 与决策 D17–D19（D19、D18、D17 已分别在 13a、13b、13c 计划中确认）。
本阶段在 `platform` 分支上进行，**不包含任何 culture 的代码**；每项能力都在 `app` 示范应用中有示范与测试。

拆分与顺序：13a → 13b → 13c；13d 在 13a 之后可与 13b、13c 并行。

### 13a 平台与应用分开（2–3 天）

**要求**
1. `settings.gradle.kts` 自动包含 `backend/` 下的模块；约定插件 `jabiz.boot-app`，`app` 改用它（行为不变）。
2. `SpaFallbackFilter` 支持多个前缀与按前缀的内容安全策略；后台前端支持 `VITE_BASE` 子路径部署。
3. `tools/check-app-paths.sh` 与 `ci.yml` 中的检查步骤（仅当存在 `.jabiz-app-paths`）。
4. CLAUDE.md 与 01、12 同步（D19）。

**验收标准**
- [x] 现有全部测试、`platformCheck`、前端检查、端到端与 compose 作业照常通过（端到端另加：任何 CSP 违规即失败）。
- [x] 同一 jar 可在 `/` 与 `/admin/` 提供两个 SPA，各自回退、各自带 CSP（集成测试 `MultiSpaIT`）。
- [x] 路径检查脚本对"只改应用目录 / 改了平台目录"两种分支给出通过 / 失败（脚本测试 `tools/test/check-app-paths.test.sh`）。

说明：约定插件在 `backend/build-logic`（包 `com.jabiz.gradle`），每个 SPA 以 `VITE_BASE` 构建到本模块的 `build/spa/<名>`；
SPA 配置由启动检查 `WEB` 报告；未配置 CSP 的 SPA 取后台的缺省策略，因此现有后台从本阶段起带 CSP；路径检查的模式不得覆盖平台文件；
CI 对推送到任何分支运行（应用分支不能改 `ci.yml`）。端到端测试仍只对根路径部署运行，子路径部署由构建检查与 `MultiSpaIT` 覆盖。

### 13b 文件存储（4–5 天）

**要求**
1. `SysFile`、`FilePolicy`、`FileStore`（本地目录）、`ImageProcessor`、`jabiz.file` 类型、上传与读取接口、`FILE_REGISTER` / `FILE_DELETE` / `FILE_SWEEP`
   （任务 `FILE_SWEEP` 调用流程 `FILE_PURGE_ORPHANS`）。
2. 后台上传控件与预览。
3. 示范：`app` 中一个实体带图片字段与 PDF 字段。

**验收标准**
- [x] 带 GPS 的图片上传后，原件与全部变体都不含 EXIF / GPS（`FileUploadIT`，PNG 的文本块同样去掉）。
- [x] 伪装扩展名的 HTML / SVG 被拒绝；超限上传在读完请求体之前被中止（`FileUploadIT`、`FileLimitsIT`）。
- [x] 被引用的文件不能删除；孤儿行与孤儿对象被清扫，被引用的不受影响（`FileDeleteIT`、`FileSweepIT`）。
- [x] 上传与删除都有操作记录，`input_summary` 中没有文件名；BlockHound 通过（`FileDeleteIT`；全部集成测试均在 BlockHound 下运行）。

说明：D18 在计划确认时一并确认，实现细则写入 D18 第 7 条与 14：存储键只由 `fileId`（UUIDv7）推导，孤儿对象的年龄取其时间戳；
文件列不加外键；存储目录无默认值（有策略而未配置即启动失败，检查类别 `FILE`）；`jabiz.file` 的转换在 core，导出中的策略细节由 runtime 补全；
写入检查是平台内部的 `FieldWriteCheck`，覆盖全部写入途径；业务流程删除文件前先 `SaveChanges.now`（示范 `SUPPLIER_CONTRACT_REMOVE`）。
新增错误码 `FILE_*` 与 `RATE_LIMITED`（413 / 429 的问题响应）。示范：`Product.imageFileId`（`commerce.image`）与 `Supplier.contractFileId`
（`commerce.document`）。计划中的场景回放未做：上传经 HTTP 而不是流程，清扫改由 `FileSweepIT` 以可控时钟与 `JobRunner.run` 覆盖。

### 13c 公开只读访问（4–5 天）

状态：☑ 已完成（PR 待合并，分支 `phase-13c-public`）。设计见 15、03 §2.7、05 §2 与决策 D17。

**要求**
1. `publicRead(...)` 公开数据视图（投影渲染）、`access: public` 公开模板与启动检查、`/api/public/queries/{id}`、`/api/public/files/{id}`。
2. 匿名上下文、缓存头与 ETag、限流、总开关；公开模板目录快照。
3. 示范：`app` 中一个公开模板（例如已上架的商品目录）。

**验收标准**
- [x] 范围外的行在模板、外层筛选、计数三种途径下都不出现；白名单外的列即使写物理列名也读不到（`PublicAccessIT`）。
- [x] 文件只在被公开行的白名单字段引用时可匿名获取；下线并失效缓存后 404（`PublicAccessIT`，下线流程 `PRODUCT_WITHDRAW`）。
- [x] 非公开模板 404、写方法 405、过期令牌不影响公开读取、限流 429、开关关闭 404（`PublicAccessIT`、`PublicRateLimitIT`、`PublicSwitchedOffIT`）。
- [x] 启动检查报告公开视图与模板的全部违规（一次性）（`PlatformCheckIT`，类别 `PUBLIC`）。

说明：D17 在计划确认时一并确认，实现细则写入 D17 第 8–10 条与 15：已认证用户经 `/api/queries` 执行公开模板不需要权限；
公开视图的行数上限以 `maxQueryBatchSize ≤ jabiz.public.max-limit` 检查，接口同时截断；公开文件的下载名不用原始文件名；
判定缓存的失效是提交后步骤 `FileAccess.invalidate(...)`，只清本实例（多实例时在判定有效期内失效，已知限制），`FILE_DELETE` 也会失效；
`/api/public/**` 不进入 OpenAPI 文档。示范：公开视图 `urn:jabiz:dataset:public:Product`（`active = true`）、模板 `commerce.public.catalog`、
流程 `PRODUCT_WITHDRAW`（行操作）与场景 `public_catalog`；`app` 以 `JABIZ_PUBLIC_ENABLED=true` 打开公开访问（默认关闭）。
公开前端（culture）不在本阶段。

### 13d 内容编辑能力（4–5 天）

状态：☑ 已完成（PR 待合并，分支 `phase-13d-content`）。设计见 16、02、03、12 与决策 D20。

**要求**
1. `jabiz.i18n-text` 类型、校验与共享用例、后台多语言控件与 Markdown 预览。
2. `eb.display(...)`、`lookup` / `labels` 接口、引用下拉与引用列标签。
3. `pb.actsOn(...)` 与后台行操作；详情中的子实体列表。
4. 字段级 `f.processOnly()`（16 §5）。
5. 示范：`app` 中的多语言字段、只经流程写入的状态字段与行操作（`SupplierCertification`，16 §9）。

**验收标准**
- [x] 新增的两种错误码在前后端一致（共享用例）。
- [x] 不写前端代码，示范实体得到多语言编辑、引用下拉、行操作与子实体列表（Playwright）。
- [x] Markdown 预览不渲染原始 HTML（Vitest）。
- [x] `processOnly` 字段经数据视图 API 与通用实体流程都写不进去，经流程可写（集成测试）。

### 13e 显式初始状态、逐项调用子流程（0.5–1 天）

状态：☑ 已完成（PR 待合并，分支 `phase-13e-initial-state`）。由 culture 的工作流发现（审核退回回到草稿、发布与下线往返；抹除个人数据时删除数量不定的文件）。

**要求**
1. `st.initial(...)` 显式声明状态机的初始状态；声明后以声明为准，未声明时照旧推导（02 §4）。
2. 构建期校验：声明的状态属于状态字典、有出边、不重复。
3. `CallProcess.forEach(...)`：对运行时才知道数量的输入逐个调用子流程（同一事务、依次执行），06 §2。
4. 修正：计算步骤累积违规后遇到 `SaveChanges.now`，同一违规被报告两次（现在每条只报告一次）。

**验收标准**
- [x] 回到起点的状态机（`DRAFT → PUBLISHED → DRAFT`）插入时自动取初始状态、往返迁移合法（`ContentAuthoringIT`）。
- [x] 构建期校验与推导行为不变（`EntityBuilderTest`）。
- [x] 累积的违规在 `SaveChanges.now` 前后只报告一次（`ProcessEngineIT`，先写复现的失败测试）。
- [x] `forEach` 每个输入一个子操作（`parent_seq_id` 指向调用方、顺序与输出一致）；空列表不调用；任一失败全部回滚（`ProcessEngineIT`）。

### 13f 平台版本线（0.5–1 天）

状态：☑ 已完成（PR 待合并，分支 `1.0/phase-13f-version-lines`）。设计见 17 §1、§2 与决策 D21；由 finance 需要阶段 14 的不兼容改动、而 culture 不需要而提出。

**要求**
1. 线号文件 `.jabiz-platform-line`（`1.0`）；分支 `<线>/platform`、`<线>/<应用>`、`<线>/phase-…`、`<线>/<应用>-…`；发布标签 `platform-v<主>.<次>.<修订>`。
2. `tools/check-app-paths.sh` 以 `origin/<线>/platform` 为基准；以线命名的分支必须与线号一致；线号格式不对时无法检查（退出码 2）；
   CI 的 `app-paths` 作业取该线的平台分支，并以 `APP_PATHS_BRANCH` 告知分支名。
3. 决策 D21；17、00、根目录 `CLAUDE.md` 第 7、8 节；操作指南 `docs/guide/version-lines.md`（开新线、应用升级、修复向前合并、发布）。

**验收标准**
- [x] 原有 12 个路径检查用例照常通过；新增用例覆盖：基准取自线号、线的工作分支、应用改线号、未合并新线的平台、升级后按新线检查、
  修复向前合并、新线的平台工作分支未改线号、线号格式不对、新线的平台分支未取得、`APP_PATHS_BRANCH` 与游离的 HEAD、没有线号的旧分支
  （`tools/test/check-app-paths.test.sh`，共 24 个）。
- [x] CI 步骤的命令在本地对 1.0 线上的应用分支（游离 HEAD）运行通过。
- [x] 建立 `1.0/platform`、`1.0/culture`、`1.0/finance`；合入后打标签 `platform-v1.0.0`，开 `1.1/platform`。

---

## 阶段 14：应用所需的通用业务能力（线 1.1）

由 finance 提出（见其分支上的 `docs/finance-work/00-development-plan.md` §3.1），每项能力都是通用的，并在 `app` 中有示范与测试，不含任何财务代码。
14a 应用自有后台页面、语言子集、区域格式、金额小数位；14b 编号、审批、职责分离、任务与通知；14c 账本增强；14d 时点查询、导出、报表存档；
14e 导入框架（已完成）；14f 审计与保留（已完成）；14g 安全增强（已完成）；14h 日期类型（F1 开始时发现，已完成）；14i 时态数据的规模（F1c 压测发现，已完成）；14j 单据（F3 的发票文件，已完成）；14k 纳税人号码遮蔽与生成文件存档（F4 的供应商与付款文件，已完成）；14l 封存校验在表多时不再停住（F10b 发现，已完成）；14o 业务流程的命名锁（F11 的过账与关账串行，已完成）；14p 流程中的读取不截断（F11c 压测发现，已完成）；14q 查询在负载下的行为（F11c 压测发现，已完成）；14m 前端无障碍检查（finance F11，已完成）；14n webhook（finance F11，进行中）。各子阶段开始前出计划。

### 14a 应用自有后台页面、语言子集、区域格式、金额小数位（5–7 天）

设计见 12 §9 与决策 D22（在 14a 计划中确认）。分两个 PR：14a-1（扩展机制与示范）、14a-2（语言子集、区域格式、金额小数位）。

**14a-1 要求**
1. 构建时扩展：`defineExtension({routes, menu, messages, home})`、`virtual:jabiz-extension`、`@jabiz/admin`（`frontend/src/lib/index.ts`）、
   `runQuery` / `runProcess`；扩展的检查（启动时一次报告全部问题）、类型检查纳入 `pnpm build`、`pnpm ext:*` 与扩展的 lint 规则。
2. 约定插件：`spa(path, sourceDir, extension = …)`（`JABIZ_ADMIN_EXTENSION`、扩展目录为构建输入）。
3. 示范：`backend/app/admin-extension/`"库存概览"（模板 `commerce.stock_availability`、流程 `STOCK_RECEIVE`）。
4. 决策 D22；12 §9、17 §3.1、CLAUDE.md、`docs/guide/admin-extension.md`。

**14a-1 验收标准**
- [x] 不指定扩展时产物不含任何扩展代码；指定时扩展页面编入且只有一份 React / antd（构建对比）。
- [x] 扩展的路由问题（占用平台路径、相对路径、重复、index 路由）与菜单问题一次报告全部（`registry.test.ts`）；深层引用被 lint 拒绝（`extension-lint.test.ts`）。
- [x] 扩展的类型错误使 `pnpm build`（因而 jar 构建）失败。
- [x] 示范页面：从菜单进入、读取模板、执行流程；无权限用户看不到菜单项，直接打开时服务端返回 403（Vitest 3 个、Playwright 2 个）。
- [x] 现有全部检查照常通过：前端 lint / typecheck / test，端到端 23 个，`./gradlew check`。

**14a-2 要求**
1. 界面语言子集：`jabizApp { languages(…) }` → jar 中的 `META-INF/jabiz-app.properties` 与前端构建变量；消息目录与文案检查只用所选语言；启动检查 `I18N`；
   前端只列所选语言。
2. 区域：`jabizApp { region = … }`；`formatDateTime`、`formatDate`、`formatAmount`（括号负数），经 `@jabiz/admin` 导出；列表与详情按区域显示。
3. 金额小数位：`Monetary` 的小数位由 `EntityValidator` 与前端同样检查（`MONETARY_SCALE`，共享用例）；字段自己的 `SCALE` 规则优先，且不得比币种宽松。
4. 文档：D22 第 7 条、02 §2、12 §1、§5.1、§8、§10、17 §3.1、CLAUDE.md。

**14a-2 验收标准**
- [x] 只选英语的应用：请求日语、中文时都以英语回答，元数据也是英语；缺日、中文案不报错，缺英文案报错（`LanguageSubsetIT`、`LanguageSubsetTest`）。
- [x] 非平台语言、空列表、缺省语言不在其中：启动检查一次报告全部（`LanguageSubsetTest`）；前端构建对错误的语言或区域失败（`app-settings.test.ts`）。
- [x] `en-US` 下日期为 `MM/DD/YYYY`、金额有千分位与固定小数位、报表负数为 `(2,000.00)`，大金额不丢位数（`format.test.ts`）。
- [x] 金额小数位：共享用例（新增字段 `fee` 的 9 个用例）前后端都通过；自己的 `SCALE` 规则优先；比币种宽松的规则在构建期被拒绝（`KindConstraintValidationTest`）。
- [x] 插件：声明 `languages("en")`、`region = "en-US"` 时生成的属性与前端构建都带上它们，未声明时为全部语言（手工验证，见 PR）。
- [x] 现有全部检查照常通过。

### 14b 编号、审批、职责分离、任务与通知（7–9 天）

设计见 18 与决策 D23（在 14b 计划中确认）。分三个 PR：14b-1 编号；14b-2 审批与职责分离；14b-3 任务与通知。

**14b-1 要求**
1. `NumberSequence`（core：格式 `{n}` / `{n:宽度}` / `{scope}`、按范围计数、起始值）；启动检查 `NUMBERING`。
2. 流程步骤 `AssignNumber.of / when`：在流程事务内取号（`sys_number_counter` 的行锁），回滚归还；`sys_number_assignment` 只追加，平台实体 `NumberAssignment` 只读视图。
3. 示范：`ORDER_PLACE` 不带订单号时取 `SO-{scope}-{n:6}`。
4. 文档：18 §2、06 §2.1、D23、CLAUDE.md。

**14b-1 验收标准**
- [x] 按范围连续编号，格式正确；未按范围的序列从起始值开始（`NumberingIT`、`NumberSequenceTest`）。
- [x] 取号后失败的流程归还号码，下一个成功的流程取到它；条件不成立不取号（`NumberingIT`、`CommerceIT`）。
- [x] 20 个并发流程（其中 4 个取号后失败）：16 个号码，1…16 无缺无重（`NumberingIT`）。
- [x] 号码记录只 INSERT，触发器拒绝 UPDATE / DELETE；每个号码记录取号的操作（`NumberingIT`）。
- [x] 序列名重复、步骤引用未声明的序列或范围用法不对，启动时报告（`NumberingChecksTest`）。
- [x] 现有全部检查照常通过。

**14b-2 要求**
1. core：`ApprovalSubject`（事实与类型）、`ApprovalCondition`（`all`/`any`、比较运算）、`ApprovalLevel`（权限、限额事实）、`ApprovalEvaluation`（按优先级取第一条）、
   `ContentHash`（规范文本的 SHA-256）、`SodRule`。
2. 时态实体 `SysApprovalRule`、`SysApprovalLimit`、`SysSodRule`、`SysControlChange`、`SysApprovalRequest`；只追加 `ApprovalDecision`、`ApprovalEvaluation`（迁移 V13）。
3. 步骤 `RequireApproval`（按业务时间评估、记录规则版本与事实、绑定内容哈希、内容变化即作废）、`WithdrawApproval`；流程 `APPROVAL_DECIDE`
   （层级权限、限额、准备人与重复判断的检查；事件 `jabiz.approval.requested` / `approved` / `rejected`）。
4. 四眼修改：`CONTROL_CHANGE_PROPOSE` / `CONTROL_CHANGE_PUBLISH` / `CONTROL_CHANGE_WITHDRAW`；影响预览 `POST /api/approvals/preview`。
5. 职责分离：`SecUserRole` / `SecRolePermission` 全部写入途径上的写入检查（`SOD_CONFLICT`）；流程 API 入口兜底（`*` 不拦）；冲突报告 `GET /api/sod/conflicts`。
6. 示范：供应商认证提交经 `RequireApproval`，以事件继续；场景步骤可指定操作人。文档：18 §3–§4、06、07、10、D23、CLAUDE.md。

**14b-2 验收标准**
- [x] 规则由一人提出、另一人发布；同一人发布被拒；错误一次报告；可撤回（`ApprovalIT`、场景 `certification_approval`）。
- [x] 不需审批的案件记录所评估的规则版本与事实；按业务时间取规则，预定生效的修改只影响其后的案件（`ApprovalIT`）。
- [x] 批准绑定内容：同内容找到同一请求，内容变化使原请求作废并建新请求；批准后同内容得到 `APPROVED`（`ApprovalIT`、`ContentHashTest`）。
- [x] 准备人不能审批；缺层级权限 403；限额不足（或无限额）被拒；同一人不能判断两个层级；驳回需理由；同一层级的并发判断只有一个成功（`ApprovalIT`）。
- [x] 判断与评估只 INSERT，触发器拒绝 UPDATE / DELETE（`ApprovalIT`）。
- [x] 影响预览列出结论不同的单据与评估总数（`ApprovalIT`）。
- [x] 授予角色或权限造成冲突被拒（两条途径）；`*` 不拦；规则发布前已存在的冲突在流程入口被拒；冲突报告列出用户、规则、角色与 `*` 持有者（`SodIT`）。
- [x] 示范：等待审批时手工审核被拒；批准事件使认证通过（场景 `certification_approval`）。
- [x] 现有全部检查照常通过。

**14b-3 要求**
1. 时态实体 `SysTask`（指派给用户或权限、标题为文案键 + 参数、来源键）；步骤 `CreateTask` / `CloseTasks`；新待办发布 `jabiz.task.created`（迁移 V14）。
2. 审批请求自动建待办，逐层传递，判断完成、作废、撤回时关闭或取消。
3. `GET /api/tasks/mine`；后台页面 `/tasks`、页头待办数；`@jabiz/admin` 导出 `ApprovalPanel`、`useMyTasks`。
4. 邮件：`SecUser.email`；`TASK_NOTIFY` 记录只追加的通知并在提交后发送、失败重试（尝试只追加）；`jabiz.mail.enabled` 缺省关闭；启动检查 `MAIL`；GreenMail 测试。
5. 文档：18 §5、10、12、D23、CLAUDE.md、应用扩展指南。

**14b-3 验收标准**
- [x] 用户看到指派给本人或本人所持权限的开放待办（`*` 看全部按权限指派的），关闭后不再出现；未认证 401（`TaskIT`）。
- [x] 审批请求有当前层级的待办，判断后传给下一层，最后一层后关闭；作废与撤回取消待办（`TaskIT`）。
- [x] 待办与通知只 INSERT（`TaskIT`）。
- [x] 开启邮件：指派用户收到一封，按权限只发给启用且明确持有的有邮箱用户；失败的尝试被记录并重试成功，已发送的不重发（`NotificationIT`）。
- [x] 开启邮件而缺少服务器或发件人，启动时报告（`TaskSpecAndMailChecksTest`）。
- [x] 前端：待办页、审批面板（批准、需理由的驳回、显示服务端的拒绝）、页头待办数（`ApprovalPanel.test`、`TasksPage.test`、e2e `tasks.spec`）。
- [x] 现有全部检查照常通过。

### 14c 账本增强（5–6 天）

设计见 11 §1 与决策 D24（在 14c 计划中确认）。分两个 PR：14c-1 科目层级、行备注、来源单据、分析维度、余额与明细；14c-2 多币种。

**14c-1 要求**
1. 科目 `parentId`、`summary`：汇总科目不能过账；层级写入检查（上级须为汇总、不成环、有分录不能变汇总、有下级须保持汇总）；层级修改与过账以 advisory lock 串行。
2. 分析维度：core `LedgerDimension`（位置 1–4、名称、字典或实体字段来源），分录 `dimension1`–`dimension4`，过账时校验取值；启动检查 `LEDGER`。
3. 分录 `memo`；交易 `sourceEntity` / `sourceId`（过账时校验存在）；冲正照原样复制。
4. 模板：`account_balances` 增加 `from`、`knownAt`、层级汇总；新增 `dimension_balances`、`account_activity`。
5. 示范：`app` 声明仓库与销售渠道两个维度，订单的销售过账带来源；场景 `ledger/dimensions_rollup`。文档：11 §1、D24、CLAUDE.md。

**14c-1 验收标准**
- [x] 汇总科目不能过账；汇总科目余额为其下级之和，可过账科目余额之和为零；上级非汇总、成环、有分录变汇总、有下级变可过账都被拒绝（`LedgerEnhancementsIT`）。
- [x] 未声明的维度、字典或实体中没有的取值一次报告；按维度汇总正确；冲正后各维度余额为零（`LedgerEnhancementsIT`、`LedgerDimensionTest`）。
- [x] 来源单据记在交易上，冲正照复制；不存在的实体或实例被拒绝（`LedgerEnhancementsIT`）。
- [x] 区间与 `knownAt` 的余额、科目明细的期初 / 滚动 / 期末余额正确（`LedgerEnhancementsIT`、场景 `dimensions_rollup`）。
- [x] 维度声明问题在启动时报告（`LedgerChecksTest`）；账本表仍只 INSERT（`LedgerIT`）。
- [x] 现有全部检查照常通过（`order_lifecycle` 的快照多出销售交易的来源与新字段的空值）。

**14c-2 要求**
1. core `ForeignAmount`（币种、交易金额、汇率；换算为本位币按账本小数位四舍五入）；`LedgerPosting` 的外币规则：币种、金额小数位、汇率、换算一致、每个外币各自平衡。
2. 分录 `currency`、`transactionAmount`、`exchangeRate`（迁移 V16，空即本位币）；`LEDGER_POST` 可省略外币行的本位币金额；冲正照原样复制；
   数据库触发器按币种兜底。
3. 模板 `currency_balances`；`account_activity` 增加外币列。
4. 示范：场景 `ledger/multi_currency`（外币开票、按另一汇率收款并记汇兑收益、冲正）。文档：11 §1.8、D24。

**14c-2 验收标准**
- [x] 省略本位币金额时按汇率换算；给出而不一致被拒（附应有金额）；四舍五入远离零（`ForeignCurrencyTest`、`LedgerMultiCurrencyIT`）。
- [x] 本位币平衡而某外币不平衡被拒；差额 0.01 的不平衡显示差额（`ForeignCurrencyTest`、`LedgerMultiCurrencyIT`）。
- [x] 属性测试：随机的外币分录及其冲正通过校验，每个币种与本位币合计为零（`ForeignCurrencyTest`）。
- [x] 绕过流程写入的外币不平衡分录被数据库拒绝（`LedgerMultiCurrencyIT`）。
- [x] 按币种的余额、结算后应收在两种币种上都为零、冲正后归零（`LedgerMultiCurrencyIT`、场景 `multi_currency`）。
- [x] 现有全部检查照常通过。

### 14d 时点查询、导出与报表存档（5–7 天）

设计见 19 与决策 D25（在 14d 计划中确认）。分三个 PR：14d-1 时点运行、模板目录与"报表"页面；14d-2 导出；14d-3 签发存档与重现。

**14d-1 要求**
1. 运行时点：`POST /api/queries/{id}` 的 `asOf` / `knownAt`；头部 `timeSlice` 映射参数；两者冲突、视图禁止时间旅行、公开模板声明时点均被拒；
   `RunTemplate.at`；场景 `query` 期望的 `asOf` / `knownAt`。账本四个模板映射 `knownAt`。
2. 模板版本 `AdvancedQueryDefinition.version()`（文件全文或 DSL 规范描述的 SHA-256）。
3. 头部 `report`（期间、横向）；消息 `query.<id>`、`query.<id>.<列>`，报表缺标题由启动检查 `MESSAGES` 报告。
4. 目录 `GET /api/meta/queries`（有权运行的模板：参数 schema、结果列、筛选排序、版本、时点、报表）。
5. 后台 `/reports` 与 `/reports/run?id=<模板>`；菜单"报表"。示范：账本模板与 `commerce.stock_availability` 声明 `report`。
6. 文档：19、05 §2.1、§3、§5.1、D25、CLAUDE.md。

**14d-1 验收标准**
- [x] 按请求的 `asOf` / `knownAt` 运行时，时态实体（含主数据）取该时点的版本；缺省行为不变（`TemplateTimeSliceIT`）。
- [x] 声明 `timeSlice` 的模板以参数为时点，请求再给时点被拒；禁止时间旅行的视图被拒；公开模板的 `timeSlice` 启动即报错（`TemplateTimeSliceIT`、core 测试）。
- [x] 倒签更正：试算表按两个记录时点运行，只在更正的两个科目上相差，科目名称按当时所知显示（场景 `ledger/as_known_on`）。
- [x] 模板版本随文件任何修改而变，换行风格不影响（core 测试）。
- [x] 目录只列有权运行的模板，内容与执行一致（`QueryCatalogIT`）。
- [x] 后台运行报表：参数表单、时点、结果表格；无权限者看不到（Vitest、Playwright）。
- [x] 现有全部检查照常通过。

**14d-2 要求**
1. core `ReportDocument`、`ReportColumn`、`ReportFormat`（区域格式、括号负数）、`CsvReportWriter`（按列的小数位、防公式注入）。
2. runtime `XlsxReportWriter`（fastexcel，数值与日期单元格）、`PdfReportWriter`（PDFBox，页眉页脚、页码、列宽、确定性输出）、`PdfFonts`
   （Noto Sans 随平台提供，OFL；`jabiz.reports.pdf.fonts` 为后备字体）、`ReportSettings`、`ReportExporter`、`QueryTexts`；启动检查 `REPORTS`（字体文件可读）。
3. `POST /api/queries/{id}/export?format=`；行数上限 `jabiz.reports.export.max-rows`，超过 422 `REPORT_TOO_LARGE`；`AdvancedQueryExecutor.all`；观测 `jabiz.query.export`。
4. 约定插件把 `jabizApp { region }` 写入 `jabiz.region`。
5. 后台报表页"导出"（Excel、PDF、CSV，按当前参数、时点、筛选、排序）。
6. 文档：19 §4、§6、13 §2、D25、CLAUDE.md。

**14d-2 验收标准**
- [x] Excel 中的金额是数值单元格，其和等于报表的合计（`XlsxReportWriterTest`、`ReportExportIT`）。
- [x] CSV 的值精确（按列的小数位，不分组、不舍入），以公式开头的文本不会被当作公式（`CsvReportWriterTest`、`ReportExportIT`）。
- [x] PDF 每页有公司、报表、期间、运行时间、页码（给出生效时点时也写明）；负数带括号；窄列不被长文本挤掉，列再多也不越出页面（`PdfReportWriterTest`）。
- [x] 同一次运行的 PDF 逐字节相同（`PdfReportWriterTest`、`ReportExportIT`）。
- [x] 导出按请求的时点读取，页脚显示记录时点（`ReportExportIT`）。
- [x] 超过上限被拒绝（422 `REPORT_TOO_LARGE`），不截断；权限同运行，未知格式 400（`ReportExportIT`）。
- [x] 后台导出当前的行（Vitest、Playwright 下载）。
- [x] 现有全部检查照常通过。

**14d-3 要求**
1. 迁移 V17：`sys_report_run`、`sys_report_run_supersede`（只追加）。
2. 流程 `REPORT_ISSUE`（`report.issue` 加模板权限）：未给出的时点固定在签发时刻（`At.pinned`）、规范化与内容哈希、可重算标记、取代、事件 `jabiz.report.issued`。
3. `GET /api/reports/runs`、`/{id}`、`/{id}/export`（由存档重现）、`POST /{id}/verify`（`report.archive.read` 加签发时的模板权限与数据范围）。
4. 后台：报表运行页"签发"；`/reports/archive`（保存、核对、已被取代）。
5. 文档：19 §5、§6、12 §6、D25、CLAUDE.md。

**14d-3 验收标准**
- [x] 签发后继续过账，再次重现得到逐字节相同的 PDF 与 CSV，哈希不变，核对为 `identical`；未给出的时点固定在签发时刻，其后生效的排定变更不影响核对（`ReportArchiveIT`）。
- [x] 模板版本改变时核对报告 `template_changed`；读取原地修改数据的报表被标为仅存档，数据改变后核对为 `differs`（`ReportArchiveIT`）。
- [x] 一次运行只能被同一模板的另一次运行取代一次（`ReportArchiveIT`）。
- [x] 读取需要存档权限、模板权限与签发人相同的数据范围，不可读的运行为 404；签发需要模板权限（`ReportArchiveIT`）。
- [x] 存档表上的 UPDATE / DELETE 被数据库拒绝（`ReportArchiveIT`）。
- [x] 存入读回的值与哈希不变（`ArchivedValuesTest`）。
- [x] 后台签发、存档列表、保存与核对（Vitest、Playwright）。
- [x] 现有全部检查照常通过。

### 14e 导入框架（4–5 天）

设计见 20 与决策 D26（在 14e 计划中确认）。分两个 PR：14e-1 文件类型、解析、导入定义、按行保存点的预览、查看与映射；14e-2 提交、去重、导入记录与报告、后台页面。

**14e-1 要求**
1. `MediaTypes` 增加导入专用类型 `TEXT`、`XLSX`（按整个文件判定）、`XML`；只能单独组成策略；原样保存，下载为附件，公开接口不提供。
2. core `imports`：`ImportFormat`（CSV、定宽、XLSX、XML、自定义）、`ImportParser` SPI 与平台解析器（XLSX 与 XML 自己读取，禁止 DTD，按实际字节限制解压）、
   `ParseLimits`、`ImportDefinition`（字段、按行或按组、外部引用、整个文件的检查、控制合计、权限、时区与日期格式）、`ImportValues`、`ImportMapping`、`ImportPreparation`。
3. runtime：`StorageEngine.inSavepoint`、`ExecutionOptions.DRY_RUN`；内部流程 `IMPORT_RUN`（按单元保存点执行子流程，自身再查权限）；
   `GET /api/meta/imports`、`POST /api/imports/{id}/inspect`、`/preview`；映射 `SysImportMapping`（迁移 V18）与 `IMPORT_MAPPING_SAVE` / `REMOVE`；
   启动检查 `IMPORT`；配置 `jabiz.imports.max-rows`；观测 `jabiz.import.run`；错误码与三种语言的消息。
4. 示范：`commerce.stock`（CSV，按行，外部引用跳过）、`commerce.prices`（XLSX）、`commerce.price-list`（XML）、`ledger.opening`（CSV，按组，借贷相等）。
5. 文档：20、14 §3、06 §4、D26、CLAUDE.md。

**14e-1 验收标准**
- [x] 预览执行全部行，报告全部问题（读取、重复、流程拒绝），且不留下业务数据、操作记录（`ImportIT`）。
- [x] 失败的单元只撤销自己，后面的单元照常执行并看到前面单元的写入（`ImportIT`）。
- [x] 按组导入每组一次流程；借贷不平的文件报告文件级问题（`ImportIT`）。
- [x] CSV、定宽、XLSX（日期、公式、15 位精度）、XML 读取正确；XXE、实体膨胀、ZIP 炸弹、超限被拒（core 测试、`ImportIT`）。
- [x] 伪装的 `.xlsm` / `.docx`、HTML/SVG 不被判定为导入类型；导入类型不能与其他类型混用（core 测试）。
- [x] 映射调整版式与列，保存的映射只追加（`ImportIT`）。
- [x] 缺导入权限、缺行流程权限、直接执行内部流程、别的策略的文件均被拒（`ImportIT`）。
- [x] 现有全部检查照常通过。

**14e-2 要求**
1. `IMPORT_RUN` 的提交：有问题整体回滚（422 `IMPORT_REJECTED`）并另行记录被拒的导入；成功则提交数据、导入记录、外部引用与事件 `jabiz.import.committed`。
2. 迁移：`sys_import_run`（只追加；同一导入同一文件只成功一次）、`sys_import_ref`（只追加；外部引用唯一）。
3. 导入记录列表与详情、报告导出（PDF、XLSX、CSV，复用 19 §4 的导出）、数据质量说明。
4. 后台导入向导（上传、映射、参数、预览、提交、报告）与导入历史。
5. 场景步骤 `import`（07 §3.1）与场景 `imports/opening_balances`、e2e、文档（20、07、12、D26）。

**14e-2 验收标准**
- [x] 一行出错时整份文件不写入任何数据，被拒的导入有记录（`ImportIT`、场景 `imports/opening_balances`）。
- [x] 同一文件再次提交 409，外部引用跳过或报错，并发提交同一文件只有一次成功（`ImportIT`）。
- [x] 导入表上没有 UPDATE / DELETE；各行的操作指向导入的操作；被撤销的工作的提交后步骤不执行（`ImportIT`、`ProcessEngineIT`）。
- [x] 导入记录的列表、详情、报告导出（PDF、XLSX、CSV），只对能运行该导入的人可见（`ImportIT`）。
- [x] 后台完成一次导入（Vitest、Playwright）。
- [x] 现有全部检查照常通过。

### 14f 审计、防篡改与保留（6–8 天）

设计见 21 与决策 D27。分三个 PR：14f-1（审计记录）、14f-2（防篡改）、14f-3（保留、保全与导出）。

**14f-1 要求**
1. 迁移 V20：`sys_audit_record`（只追加）；`DatasetEntityManager`（普通实体）与 `VersionAppender`（时态实体）在同一事务内记录每次写入的前后值、操作人、时间、原因。
2. 遮蔽：敏感字段只存 `***`（core `AuditDiff`）；值按规范形式保存与比较。
3. 接口 `GET /api/audit/records`（按实体、操作人、时间、流程、字段；`withApprovals` 一并列出审批）、`/{recordNo}`；`/api/audit/operations` 每项增加 `auditRecords`。
4. 后台 `/audit`、历史页与列表行的入口。
5. 文档：21、D27、11 §3、12 §6、CLAUDE.md。

**14f-1 验收标准**
- [x] 普通与时态实体的插入、更新、删除都有前后值，更新只记变化的字段，原因带出（`AuditRecordsIT`）。
- [x] 敏感字段只以 `***` 出现，数据库中也没有原值（`AuditRecordsIT`、`AuditDiffTest`）。
- [x] 审计表上 UPDATE / DELETE 被拒；接口需要 `audit.read`，非法参数 400（`AuditRecordsIT`）。
- [x] 单据的审计能列出审批人、结论与理由（`ApprovalIT`）。
- [x] 后台看到一次修改的前后值（Vitest、Playwright）。
- [x] 现有全部检查照常通过（场景快照不变）。

**14f-2 要求**
1. core：`MerkleRoot`、`SealedColumns`、`SealBlock`（HMAC 块哈希）、`SealChain`（链的检查）、`IntegrityKey`、`IntegrityProblem`。
2. 迁移 V21：`sys_integrity_seal`、`sys_integrity_item`、`sys_integrity_seal_table`、`sys_integrity_check`（都只追加）。
3. `INTEGRITY_SEAL` / `INTEGRITY_VERIFY` 与定时任务 `jabiz.integrity-seal` / `jabiz.integrity-verify`；只追加表从目录发现；启动检查 `INTEGRITY`（无主键的只追加表）。
4. 密钥 `JABIZ_INTEGRITY_KEY`（非 dev 缺少即启动失败）；`/api/integrity/head|seals|checks`；页面 `/integrity`。
5. 文档：21 §2、D27 第 4 条、CLAUDE.md；部署：CI、docker、快速上手。

**14f-2 验收标准**
- [x] 绕过触发器修改或删除一行、改动封存块或条目、关掉表的只追加保护，校验分别报告被改、缺失、断链与条目被改、未受保护（`IntegrityIT`、`SealChainTest`）。
- [x] 封存时尚未提交的行由下一次封存补上（`IntegrityIT`）；非 dev 缺少密钥启动失败（`IntegrityKeySettingsTest`）。
- [x] 迁移给只追加表加列后已有封存照常通过；改列清单来掩盖修改被发现（`IntegrityIT`）。
- [x] 块哈希是密钥的 HMAC、链到前一块；封存表不能 UPDATE / DELETE；接口与流程需要各自的权限（`IntegrityIT`）。
- [x] 后台查看最新块、运行校验、查看问题（Vitest、Playwright）。
- [x] 现有全部检查照常通过。
- 与计划的差别：不需要宽限期（见 21 §2.2）；"在应用之外插入的可疑行"无法由封存判定，改为报告未封存行数并在 21 §2.3 说明。

**14f-3 要求**
1. core：`RetentionPolicy`（按日期或会计年度末起算）、`LegalHold`、`OpenCsv`。
2. 删除拦截（`DeletionGuard`：普通实体的删除、时态实体的墓碑，422 `RETENTION_ACTIVE` / `LEGAL_HOLD`）；文件清理跳过受保留与保全的文件；启动检查 `RETENTION`。
3. `SysLegalHold`（迁移 V22）与 `LEGAL_HOLD_PLACE` / `LEGAL_HOLD_RELEASE`；到期报告 `GET /api/retention`。
4. `POST /api/exports/data`（CSV、`schema.json`、`manifest.json`、报表 PDF），操作记录 `DATA_EXPORT`。
5. 后台 `/retention`；示范：运费明细保留 7 年；文档 21 §3–§4、D27、14、12、CLAUDE.md。

**14f-3 验收标准**
- [x] 保留期内与受保全的记录（普通与时态实体、文件）删除被拒，解除保全后可删；文件清理跳过并报告（`RetentionIT`、`FileSweepIT`、`RetentionPolicyTest`）。
- [x] 保全只经其流程下达与解除，解除须写原因；到期报告的数量正确（`RetentionIT`）。
- [x] 导出的 ZIP 与清单一致，按权限过滤，敏感字段不导出；用导出的 CSV 重算试算表与系统一致（`DataExportIT`、`OpenCsvTest`）。
- [x] 后台查看到期报告、进入保全、导出（Vitest、Playwright）。
- [x] 现有全部检查照常通过。

### 14g 安全增强（6–7 天）

设计见 10 §9–§13 与决策 D28（在 14g 计划中确认）。分三个 PR：14g-1 二次验证、按操作要求二次验证、闲置锁定；14g-2 OIDC 单点登录；
14g-3 按权限显示明文、数据期限、访问审查。

**14g-1 要求**
1. core：`Totp`（RFC 6238）、`Base32`、`RecoveryCodes`、`MfaSecretCipher`（AES-256-GCM，附加数据为用户主键）、`MfaRequirement`；
   流程 `requiresMfa(…)`、数据视图 `writeRequiresMfa(…)`；`RequestContext.mfaAt`；登录结果 `MFA_REQUIRED` / `MFA_ENROLLMENT_REQUIRED` / `MFA_FAILED`。
2. 迁移 V23：`sec_user_mfa_version`（`SecUserMfa`）、`SecRole.requireMfa`、登录记录的 `factor` / `mfaStep`、刷新令牌的 `mfa_at`。
3. 流程 `SPONSOR_MFA_VERIFY`、`SEC_MFA_ENROLL_BEGIN` / `CONFIRM`、`SEC_MFA_RESET`；接口 `/api/auth/challenge/**`、`/api/auth/mfa/**`、`/api/auth/step-up`；
   密钥 `JABIZ_MFA_KEY`（非 dev 缺少即启动失败）。
4. 入口检查（流程 API、数据视图提交、实体 API、导入、撤销）；平台管理操作为 `ADMINISTRATION` 级（`jabiz.security.mfa.administration`）；示范：`PRICE_ADJUST` 总要求二次验证。
5. 闲置：刷新窗口 = 访问令牌有效期 + 闲置时长，启动检查 `SECURITY`；前端登录第二步、绑定、安全设置页、step-up 对话框、闲置锁定。
6. 文档：10 §9–§11、D28、07、12、13、CLAUDE.md；部署：CI、docker、快速上手。

**14g-1 验收标准**
- [x] 已绑定的用户须以密码与验证码登录；码错误与密码错误计入同一锁定；同一个码不能用两次；恢复码只能用一次；新登录使旧挑战失效（`MfaIT`、`TotpTest`、`LoginAttemptPolicyTest`）。
- [x] 角色要求二次验证时，未绑定的用户先绑定再登录；已有的会话在刷新时失效（`MfaIT`）。
- [x] 要求二次验证的操作在各入口拒绝没有或过旧的二次验证（403 `MFA_REQUIRED`），step-up 后通过；管理级可按配置关闭，`ALWAYS` 不受影响（`MfaIT`、`MfaAdministrationOffIT`）。
- [x] 密钥加密存放，不能挪给别的用户；操作记录中没有验证码与密钥；新表只插入（`MfaIT`、`MfaSecretCipherTest`）。
- [x] 闲置超过时长的会话不能刷新；访问令牌长于闲置时长时启动失败（`MfaIT`、`MfaSettingsTest`）。
- [x] 后台：登录第二步、绑定、安全设置、step-up、闲置锁定（Vitest；Playwright `mfa.spec.ts`）。
- [x] 现有全部检查照常通过。
- 与计划的差别：场景回放不经入口，不检查二次验证（与权限相同），因此场景文件不需要新增 `mfa` 键。

**14g-2 要求**
1. 配置 `jabiz.security.oidc.providers[i]`（`id`、`issuer`、`client-id`、`client-secret`（环境变量）、`redirect-uri`、`scopes`、`labels`、`mfa-amr`）与启动检查 `SECURITY`。
2. 发现文档与 JWKS（缓存、未知 `kid` 时重读）、授权码 + PKCE + nonce、ID 令牌校验（RS256 / ES256、iss、aud、azp、exp、iat、nonce、sub）；
   接口 `GET /api/auth/oidc/providers`、`POST /api/auth/oidc/{id}/start`、`POST /api/auth/oidc/callback`（公开）。
3. 迁移 V24：`sec_user_identity_version`（`SecUserIdentity`，管理员经数据视图关联，权限 `security.user.identity.write`，管理级二次验证）、
   `sec_oidc_state` / `sec_oidc_state_use`（发起时删除过期请求）、`sec_refresh_token.identity_id`。
4. 流程 `SPONSOR_OIDC_SIGN_IN`（登录记录 `factor = OIDC`）；`amr` 按配置视同二次验证，否则沿用 14g-1 的第二步；`SEC_USER_CREATE` 的密码可选。
5. 前端：登录页的提供方按钮、回调页 `/login/oidc`。文档 10 §12、D28、07、12、CLAUDE.md。

**14g-2 验收标准**
- [x] 关联的用户经提供方登录；未关联的主体被拒且不开户；没有密码的用户不能用密码登录，错误的密码也锁不住他（`OidcIT`）。
- [x] 回调必须带发起登录的浏览器的 binder（login CSRF）；解除关联后其会话不能再刷新；提供方的二次验证以 `auth_time` 计时（`OidcIT`）。
- [x] state 只能用一次、10 分钟过期；PKCE verifier 不符时提供方拒绝；nonce、受众、授权方、签发方、时间、主体不符与 HS256、`none`、别的密钥签名都被拒；密钥轮换后只重读一次 JWKS（`OidcIT`）。
- [x] `amr` 符合配置时会话带二次验证；否则已绑定的用户转入验证码，角色要求而未绑定时先绑定；锁定与禁用的用户被拒（`OidcIT`）。
- [x] 关联需要专门的权限并是管理操作（二次验证），一个主体只对应一个用户；除过期的登录请求外只插入，操作记录中没有 state 与授权码（`OidcIT`）。
- [x] 配置问题一次报告全部（`OidcProvidersTest`）；后台：提供方按钮、回调页、回调后的第二步（Vitest）。
- [x] 现有全部检查照常通过。
- 与计划的差别：对提供方的调用改用 JDK 的异步 HTTP 客户端而不是 WebClient（WebClient 在 R2DBC 线程上恢复链路上下文时触发 Micrometer 的断言）；
  回调不在路径中带提供方，由 state 记录的提供方决定；state 表改为可删除过期行（任何人都能发起登录，只追加会无限增长）；
  代码审查后增加 binder、`auth_time`、关联的专门权限与刷新时检查关联。端到端测试不接身份提供方（见计划）。

**14g-3 要求**
1. 遮蔽字段 `f.masked(权限, MaskStyle.LAST4 | ALL)`：读接口、历史、审计、导入报告、`input_summary` 中为遮蔽形式；`POST /api/datasets/{id}/reveal` 逐值显示明文，
   每次写只追加的 `sys_reveal_record`（迁移 V25）；SQL 模板在 `{{Entity}}` 中为无权限者投影遮蔽形式，持有权限者的运行、报表导出与数据导出留记录，签发的报表一律遮蔽；
   写入、筛选、排序需要权限，遮蔽形式不能写回（400 `MASKED_VALUE`）；遮蔽字段不能公开（启动检查）；`GET /api/audit/reveals`。
2. 数据期限：`SecUserRole.dataFrom` / `dataTo`（V25），`DataPeriod.hull`，令牌 `data_from` / `data_to`，`RequestContext.dataPeriod`，`/api/auth/me`；
   数据视图范围 `withinDataPeriod(字段)` 与经引用的 `withinDataPeriod(引用字段, 被引用字段)`（启动检查）；账本交易与分录；审计查询按记录时间截取。
3. 访问审查：报表模板 `jabiz.security.access_review`（`REPORT_ISSUE` 按期末时点签发）、`GET /api/security/access-reviews[/changes|/conflicts]`、
   流程 `ACCESS_REVIEW_SIGN_OFF`（`security.access-review.sign`，总要求二次验证）与只追加表 `sys_access_review`（V25）。
4. 前端：列表中的"显示"、遮蔽字段的筛选排序与表单权限、页头的数据期限、审计页"明文显示"页签、`/access-review`。示范：`Carrier.bankAccount`（app V12）。
5. 文档：10 §13、D28、02、03 §2.2、05、12、19、21、CLAUDE.md。

**14g-3 验收标准**
- [x] 遮蔽字段在读接口、历史、审计、操作记录与通用实体流程的结果中为遮蔽形式；显示明文需要数据视图与字段的权限，每次留记录，范围外 404（`MaskedFieldIT`）。
- [x] 无权限者写入被拒、不能按其筛选排序；遮蔽形式不能写回；持有权限者可以（`MaskedFieldIT`）。
- [x] 模板对无权限者在 SQL 中遮蔽（条件同样只见遮蔽值），持有权限者的运行与导出留记录；签发的报表一律遮蔽；数据导出同理（`MaskedFieldIT`、`AccessControlCompilerTest`）。
- [x] 遮蔽样式、审计形式、声明约束（文本、非敏感、非主键、非显示字段、非默认排序、不能公开）（`MaskedFieldTest`）。
- [x] 期限限定的审计师只看到期间内的交易、分录与报表数字；审计记录按记录时间；期限外写入被拒；期限来自角色分配（外包、不限期即不限、刷新保持）（`DataPeriodIT`、`DataPeriodTest`）。
- [x] 访问审查：按期末签发的报表、期间内的变更与冲突，签核保存引用与哈希；需要权限与二次验证、期间已结束、报表正确；表只插入（`AccessReviewIT`）。
- [x] 后台：显示明文、遮蔽字段的筛选与表单、数据期限标签、明文显示记录、访问审查页（Vitest）。
- [x] 现有全部检查照常通过。
- 与计划的差别：签发的报表一律遮蔽（计划未涉及；存档给别人阅读与核对，核对须得到相同的行）；访问审查不另存报表快照，改为 `REPORT_ISSUE` 签发并在签核中引用（D25、D28 第 9 条）；
  经引用声明期限的数据视图，受限者不能看历史、不能更新（默认拒绝）；写入时经引用的期限在时间所在的实体上检查。

### 14h 日期类型（1 天）

finance F1 开始时发现：过账日、单据日、到期日是日历日期（`LocalDate`），平台只有表示时刻的 `Temporal`。用时刻表示日期会随时区移到前一天或后一天，
用文本表示则失去比较、区间筛选、导出与导入的日期处理。这是通用能力，先在平台补齐（02 §1.1）。

**要求**
1. core：语义类型 `SemanticKind.Date`（`f.asDate()`，`LocalDate`，列 `date`）：值转换只接受 ISO 日期（带时刻的值拒绝）、比较运算符、元数据导出 `{"type":"date"}`、
   JSON Schema `format: date`、模板参数与结果（`CAST(:p AS date)`，类型兼容检查）、业务参数、报表期间参数（`timeSlice` 仍只能是时刻）、
   CSV（ISO）、报表格式（区域格式的日期）、导入（ISO 或导入声明的日期格式）。
2. runtime：XLSX 日期单元格、报表存档与重现、参数页眉、保留期自日期字段起算（启动检查、删除拦截与报告）。
3. 前端：日期控件（所选那天的 `YYYY-MM-DD`，不经 UTC 换算）、显示、列表的日期区间筛选、共享校验。
4. 示范：`app` 运费月结单的到期日 `FreightStatement.dueDate`（V13，月结时算出次月末）与模板 `logistics.freight_statements_due`（日期参数与结果）。
5. 文档：02 §1、12 §4、19 §2.2、21 §3.1、CLAUDE.md。

**验收标准**
- [x] 日期经数据视图写入、读出为 `YYYY-MM-DD`，按天比较、排序、区间筛选；不存在的日期、带时刻或其他格式的值 400（`DateKindIT`、`FieldValueCoercerTest`）。
- [x] 模板以日期为参数与结果，CSV 为 ISO 日期、XLSX 为日期单元格；带时刻的参数被拒（`DateKindIT`、`TemplateChecksTest`、`SqlTypeCompatibilityTest`、`ReportFormatTest`）。
- [x] 前后端共享校验用例（`spec/validation-cases.json` 的 `dueOn`）两边通过；前端控件、显示、筛选（Vitest）。
- [x] 保留期自日期字段起算：到期当天可删、次日的仍拒绝，报告按天计数（`RetentionIT`）。
- [x] 月结算出到期日（场景快照 `freight/monthly_close`）；现有全部检查照常通过。

### 14i 时态数据的规模（3–4 天）

finance F1c 的压测（约 200 万个分录版本，`1.1/finance` 的 `docs/finance/perf.md`）发现：当前版本子查询对整表 `DISTINCT ON`，科目查询 3.9 秒、试算表 28 秒；
唯一性检查同样取整表的当前版本，每次过账约 1 秒。按版本直接读分别为 49 毫秒与 0.1 毫秒。这是所有大时态表的问题，在平台解决（04 §5、决策 D29）。
分两个 PR：14i-a 后端，14i-b 后台与扩展的修正（F1c 发现的两处扩展问题、只写一次的实体在后台不显示修改与删除）。

**要求（14i-a）**
1. 唯一性检查与"之后仍被引用"检查先按值从索引取候选实例，再只看它们的当前与预定版本（04 §7）。
2. 查询条件中只涉及不可变字段的部分下推到当前版本子查询（实体查询、计数、显示字段；范围从不下推）。
3. 只写一次的时态实体 `t.writeOnce()`：读取不用 `DISTINCT ON`；更新、删除、取消、撤销 422 `WRITE_ONCE`；启动检查要求只含主键的唯一索引（错误）；
   唯一约束缺少支撑索引时启动检查告警。账本交易与分录声明为只写一次（V26 建唯一索引，并为审批与职责分离规则的代码建索引）。
4. 示范：入库记录 `StockReceipt`（只写一次，`STOCK_RECEIVE` 写入；V14 同时为价格的 SKU、订单行的单号与行号建索引）。
5. 文档：09 D29、04 §5.1/§5.3/§5.4/§7、02 §5、CLAUDE.md。

**验收标准（14i-a）**
- [x] 下推不改变结果：随机历史（墓碑、预定、补记、按时间点与按所知时间）上 300 次随机查询与手写的参照 SQL 一致；手工把可变字段误标为不可变时测试失败（`TemporalPushdownIT`、`TemporalPushdownCompilerTest`）。
- [x] 在约 20 万个版本上，唯一性检查、引用检查、按不可变字段的查询、只写一次实体的读取，计划中没有任何节点预计读取超过 1000 行；旧的整表读法在同一测试中失败（`TemporalScaleIT`）。
- [x] 只写一次：更新、删除、撤销都 422 `WRITE_ONCE`，历史只有一个版本；缺少主键唯一索引时启动检查报错（`WriteOnceIT`）；账本冲正照常（`LedgerIT`）。
- [x] 现有全部检查照常通过（唯一性、引用、撤销、账本、示范与场景）。
- [ ] finance 合并后在压测数据上：50 行过账 p95 ≤ 1 秒，一个月的科目查询 ≤ 2 秒（在 `1.1/finance` 上验收）。

**要求（14i-b）**
1. `frontend/tsconfig.extension.json` 解析 `react-router` 的类型（它只在 `exports` 中声明，按包目录的映射读不到）；应用扩展的 `tsconfig.json` 不再重复 `paths`。示范扩展用 `react-router` 的 `Link`。
2. 登录后没有要返回的页面时落在扩展的 `home`（与根路径一致），而不是固定的 `/data`。
3. 实体元数据导出 `writeOnce`；生成的列表对只写一次的实体只提供查看（不提供修改、删除），历史页不提供撤销。
4. 文档：12 §9、02 §8。

**验收标准（14i-b）**
- [x] 示范扩展引用 `react-router` 通过 `pnpm ext:check`；去掉映射即报 `TS2307`（手工验证）。扩展的链接指向入库记录的生成页面（Vitest）。
- [x] 声明了 `home` 的应用登录后落在 `home`，有要返回的页面时返回该页（`LoginPage.test.tsx`）。
- [x] `writeOnce` 随元数据导出（`TemporalDefinitionTest`）；入库记录的列表只有查看（e2e `extension.spec.ts`）。
- [x] 前端 lint、typecheck、测试与现有 e2e 照常通过。

### 14j 单据：版式、确定性 PDF、签发存档与发送（4.5–6 天）

finance F3（发票文件 FIN-AR-005、按发票日重印地址 FIN-AR-001 验收 2）提出；以后的付款通知、1099 收件人副本、对账单同样需要。
报表（14d）是一张表、重印时重新排版；邮件（14b-3）只发纯文本给系统用户。设计见 22 与决策 D30（在 14j 计划中确认，全部按推荐方案）。
分两个 PR：14j-1 版式、PDF、签发存档、重印与核对、预览、后台；14j-2 以附件发给外部收件人并记录投递。

**要求（14j-1）**
1. core `com.jabiz.document`：`DocumentLayout`（区块 `party` / `facts` / `table` / `totals` / `text` / `note`、单号、对象、权限、版本与规范描述）、
   `DocumentContent`、`DocumentLayoutProblems`；`TemplateSchemas` 合并多个模板的参数。
2. runtime `com.jabiz.runtime.document`：`DocumentLayoutRegistry`（启动检查 `DOCUMENTS` 与消息）、`Documents`（同一时点读取全部模板、单行检查、标签、内容哈希、排版）、
   `PdfDocumentWriter`（Letter / A4、并排区块、跨页重复表头、折行不截断、页脚与预览标记、确定性）、`DocumentSettings`、流程 `DOCUMENT_ISSUE`、`DocumentRuns`、`DocumentController`。
   错误码 `DOCUMENT_NOT_SINGLE`、`DOCUMENT_TOO_LARGE`；观测 `jabiz.document.render`。
3. 迁移 V27：`sys_document_run`（只追加，存 PDF 原样字节与内容）。
4. 接口：`GET /api/meta/documents`、`POST /api/documents/{layout}/preview`、`GET /api/documents/runs`、`/{id}`、`/{id}/pdf`、`POST /{id}/verify`。
5. 后台 `/documents`（菜单"单据"）；`@jabiz/admin` 导出 `DocumentPanel`。
6. 示范：版式 `commerce.order_confirmation`、模板 `commerce.order_document_header` / `_lines`、流程 `ORDER_CONFIRMATION_ISSUE`（`actsOn(SalesOrder)`，按下单时刻读取）。
7. 文档：22、09 D30、CLAUDE.md。

**验收标准（14j-1）**
- [x] 签发的 PDF 显示各区块（标题与单号、客户、键值、明细、合计、说明）；金额按区域格式、负数带括号；长明细跨页并重复表头，每页有"第 n 页，共 m 页"；长文本折行不截断（`PdfDocumentWriterTest`、`DocumentIssueIT`）。
- [x] 同一内容排版两次逐字节相同；重印返回存档原样字节，哈希与签发时相同（`PdfDocumentWriterTest`、`DocumentIssueIT`）。
- [x] 签发后改商品名与仓库名：重印不变，核对 `identical`；再次签发仍按下单时刻读到当时的名称；预览按现在读取、每页标"预览"、不保存（`DocumentIssueIT`）。
- [x] 版式或模板版本改变时核对报告 `layout_changed` / `template_changed`；存档字节被改动时 `copyIntact=false` 且下载被拒；数据被绕过平台改动时 `differs`（`DocumentIssueIT`）。
- [x] 单行区块的模板没有行时 422 `DOCUMENT_NOT_SINGLE` 且不保存；未知参数 400、未知版式 404、非应用语言 400（`DocumentIssueIT`）。
- [x] 签发需要版式与模板的权限（经业务流程也一样）；读取需要存档权限，缺版式权限的单据为 404 且不列出；预览需要签发权限；目录只列可签发的版式（`DocumentIssueIT`）。
- [x] 存档表上的 UPDATE / DELETE 被数据库拒绝（`DocumentIssueIT`）。
- [x] 启动检查一次报告：重复版式、缺模板、缺列、单行与表格混用、参数不一致、未知对象实体、缺文字、纸张配置错误（`PlatformCheckIT`、`DocumentLayoutProblemsTest`）。
- [x] 版式版本随描述变化（`DocumentLayoutTest`）；core 门禁类行覆盖率 ≥ 80%。
- [x] 前端：单据页（下载、核对、存档被改的提示）、`DocumentPanel`（列出、预览、签发、显示服务端的拒绝）（`DocumentsPage.test.tsx`、`DocumentPanel.test.tsx`）；端到端：订单行操作签发 → 单据页 → 按签发原样下载 → 核对（e2e `documents.spec.ts`，重复 3 次通过）。
- [x] 现有全部检查照常通过。

**要求（14j-2）**
1. core：版式的 `recipients(模板, 列)`（签发时读出地址并随单据存档）、`DocumentRecipients`（拆分、纯地址、大小写）、检查收件地址列为文本。
2. runtime：流程 `DOCUMENT_SEND`（权限 `document.send`；邮件关闭 422 `MAIL_DISABLED`；看不见的单据 404；非纯地址或超过 10 个 400；没有地址 422 `DOCUMENT_NO_RECIPIENT`；
   数据以外的地址需要 `document.send.any`，否则 422 `DOCUMENT_RECIPIENT_NOT_ALLOWED`）；事务内记录投递，提交后逐条发送（附件为存档字节、发送前核对哈希），
   尝试只追加、失败重试、已发送的不重发；`NotificationSender.send(MailMessage)`（带附件），`SmtpNotificationSender` 以 MIME 发送。
3. 迁移 V28：`sys_document_run.recipients`、`sys_document_delivery`、`sys_document_delivery_attempt`（只追加）。投递记在单据自己的表而不是 `sys_notification`（D30 第 6 条的细化，22 §5.2）。
4. 接口：单据详情附投递记录，摘要附缺省地址。
5. 后台：`DocumentPanel` 与单据页的"发送"对话框；单据页每行展开为投递记录。
6. 示范：订单头模板给出联系地址；流程 `ORDER_CONFIRMATION_SEND`（签发并发送）。
7. 文档：22 §5、D30、18 §5.4、CLAUDE.md。

**验收标准（14j-2）**
- [x] 发往单据数据中的地址：每个地址一封，附件的 SHA-256 等于存档的 `pdfHash`，主题含单号，发件人为 `jabiz.mail.from`；投递记录为 `SENT`（`DocumentSendIT`，GreenMail）。
- [x] 再次发送得到新的一封、同样的字节；已发送的不重发（`DocumentSendIT`）。
- [x] 失败的尝试被记录并重试成功；存档字节被改动时不发出、尝试记为失败（`DocumentSendIT`）。
- [x] 数据以外的地址没有 `document.send.any` 时 422 `DOCUMENT_RECIPIENT_NOT_ALLOWED` 且不记录；大小写不同算同一地址；有该权限时发出（`DocumentSendIT`）。
- [x] 含换行、带显示名或格式不对的地址 400；超过 10 个 400；没有 `document.send` 403；看不见的单据 404（`DocumentSendIT`）。
- [x] 邮件关闭时 422 `MAIL_DISABLED` 且不记录（`DocumentIssueIT`）。
- [x] 投递与尝试只 INSERT（`DocumentSendIT`）；待办邮件照旧（`NotificationIT` 不改动仍通过）。
- [x] 收件地址的拆分与校验、版式的收件人声明与检查（`DocumentRecipientsTest`、`DocumentLayoutTest`、`DocumentLayoutProblemsTest`）。
- [x] 前端：发送对话框（缺省地址、服务端的拒绝）、投递记录（Vitest）；e2e：单据页发送对话框给出单据中的地址并显示服务端的拒绝（`documents.spec.ts`，e2e 的应用不开邮件）。
- [x] 现有全部检查照常通过。

### 14k 纳税人号码的遮蔽样式与生成文件存档（1–2 天）

finance F4（应付）需要只让部分人看明文的供应商纳税人号码，以及原样保存交给银行与税务机关的文件（NACHA、正向支付、1099 申报）。
设计见 10 §13.1、14 §10 与决策 D31（在 F4 计划中确认）。

**要求**
1. core：`MaskStyle.TAX_ID`（Java 与 SQL 形式）；遮蔽形式的识别。
2. runtime：迁移 V29 `sys_generated_file`（只追加）、`sys_reveal_record.kind` 增加 `FILE`；子流程 `FILE_ARCHIVE`；`GET /api/generated-files/{id}`；
   权限 `file.generated.read`、`file.generated.archive`（不授予角色）；`jabiz.files.generated.max-bytes`。
3. 示范：app 的 `ORDER_PICK_LIST_ARCHIVE`（订单拣货单 CSV）。
4. 后台：遮蔽样式类型、显示记录种类的文字；OpenAPI 快照。
5. 文档：10 §13.1、14 §10、D31、CLAUDE.md。

**验收标准**
- [x] `TAX_ID` 的 Java 形式、SQL 形式与识别（`MaskedFieldTest`）；所有样式的 SQL 与 Java 形式逐值相同（`MaskedFieldIT`）。
- [x] 保存后原样下载，哈希一致，响应带哈希与 `nosniff`；每次下载记入 `sys_reveal_record`（`kind = FILE`）；`input_summary` 中没有内容（`GeneratedFileIT`）。
- [x] 没有 `file.generated.read` 403；缺任何一项保存时声明的权限、未知或格式不对的 id 404；读者不能直接运行 `FILE_ARCHIVE`（`GeneratedFileIT`）。
- [x] 经业务流程调用时，非文本类型、不合规的文件名、空文件、没有权限或权限为 `*` / 空白、对象过长、缺少输入都是 422，不保存；直接调用时输入先经校验（400）（`GeneratedFileIT`）。
- [x] 存档被改动时不返回、不记录下载；表上的 UPDATE / DELETE 被数据库拒绝（`GeneratedFileIT`）。
- [x] 业务流程（没有 `file.generated.archive` 的操作人）经子流程保存，CSV 防公式注入（`GeneratedFileIT`）。
- [x] 现有全部检查照常通过。

### 14l 封存校验在表多时不再停住（修复，0.5 天）

finance F10b（FIN-SCN-12）中 `INTEGRITY_VERIFY` 一直不返回：它边读"有封存行的表"的列表，边在同一连接上为每张表查询，
列表超过一次预取（32 行）时，列表等表的查询，表的查询等列表读完，事务停在 `idle in transaction`。示范应用的只追加表不到 32 张，没有暴露。

**要求**
1. runtime：`VerifySeals` 先读完表的列表（有封存行的表、只追加表）再逐表查询；`SealRows` 同样先读完只追加表的列表。
2. 测试：80 张只追加表的封存与校验（完好；改一行后只报该行）。

**验收标准**
- [x] 80 张只追加表封存、校验完好，改动的行被报告（`IntegrityIT.manyTablesAreSealedAndVerified`；修复前该测试超时）。
- [x] 现有全部检查照常通过。

### 14o 业务流程的命名锁（0.5 天）

finance F11 需要过账与关账按期间串行：过账读到期间开放后、提交前，关账可能已经提交，使已关期间多出一笔。
平台内部已有事务级咨询锁（账本科目层级、审批、导入），业务流程拿不到（业务不能写 SQL 与 `StepHandler`）。

**要求**
1. runtime：平台步骤 `HoldLock.shared(ctx -> 名称)` / `HoldLock.exclusive(ctx -> 名称)`，持有到根流程事务结束；名称为空不取；名称带前缀（06 §4.1）。
2. 等待有上限 `jabiz.process.lock-timeout`（缺省 30 秒）；超时与死锁（SQLSTATE `55P03`、`40P01`）由存储引擎译为 `ConcurrentUpdateException`（409）。
3. 测试：独占者使同名的共享与独占都等待，提交后依次进行；共享者并行而独占者等待；不同名称与空名称不等待；回滚即释放；子流程的锁持有到根流程提交；
   等待超时为 409。等待以 `pg_locks` 中未授予的咨询锁判断，不靠时间猜测。

**验收标准**
- [x] 以上六种情形（`HoldLockIT`；去掉锁时其中的等待断言失败）。
- [x] 现有全部检查照常通过。

### 14p 流程中的读取不截断（修复，0.5 天）

finance F11c 在 NF-001 的数据量（600 个科目）上关账时，应付账龄检查与控制科目对不上：流程中的 `RunTemplate` 按浏览分页读取，被模板各数据视图的
`maxQueryBatchSize`（账本 500）截断，而不报错地返回前 500 行。同样的截断也在 `QueryEntities`（按数据视图的一页）与 SQL 字典中。决策 D32（取代 D10 第 2 条中行数上限的一句）。

**要求**
1. runtime：`RunTemplate` 读取全部行（`AdvancedQueryExecutor.all`）；`QueryEntities` 返回查询自己的 `limit` 那么多行（`DatasetEntityManager.queryAll`，
   core `QueryCompiler.compile(..., capped)`）；SQL 字典读取全部条目；平台内部按输入取数的读取（业务参数、账本维度值、待办、职责分离规则）也不按一页截断。三者共用 `jabiz.process.max-read-rows`（缺省 100,000），超过即 422 `PROCESS_READ_TOO_LARGE`，
   不取一部分（消息三种语言），按实际行数而不是请求的 `limit` 判断；上限不合理时启动失败。场景回放的模板期望也读全部行。
2. 测试：每页 5 行的数据视图，流程中模板读到 7 行、8 行，实体查询按 `limit` 读到 7 行、8 行；上限 8 时模板 9 行被拒绝，`limit` 1000 而只有 1 行照常、有 9 行被拒绝。

**验收标准**
- [x] 以上情形（`TemplateReadsIT`；改回分页读取后，模板与实体查询的用例都失败）。
- [x] 字典、场景回放照常（`DictionaryRegistryIT`、`ScenarioTest`）；现有全部检查照常通过。（已合入）

### 14q 查询在负载下的行为（修复，0.5 天）

finance F11c 在 1/10 数据量上以 50 个用户压测时，大量请求 500、过账 p95 十几秒：查询超时只在应用一侧生效，超时后数据库中的查询仍跑完、占着 CPU 与连接
（连接带着未完成的查询回到池中，日志中大量 `request queue limit is exceeded`），过载因此越来越重；超时返回不带说明的 500；
模板与数据视图查询每页都另跑一遍 `count(*)`，重报表的成本翻倍。

**要求**
1. runtime：流程事务之外的读取在自己的短事务中以 `SET LOCAL statement_timeout` 执行，由数据库在时限中止；应用一侧的时限晚 1 秒兜底；
   数据库的取消（57014）同为超时。流程事务中的读取不变。
2. 超时返回 503 `QUERY_TIMEOUT`（消息三种语言），不记为错误日志；通用后台不自动重试 503。
3. 一页未取满（且不是越过末尾的空页）时总数即偏移量加本页行数，模板与数据视图查询都不再执行计数查询。
4. 文档：03 §1、§3，05 §5.1。

**验收标准**
- [x] 超过时限的模板查询在时限后不久得到 503 `QUERY_TIMEOUT`，数据库中不再有该语句在运行（`QueryLoadIT`；改回只在应用一侧计时，该用例失败）。
- [x] 模板与数据视图：页未取满时不执行计数语句，满页与越过末尾的空页照常计数，总数都正确（`QueryLoadIT`）。
- [x] 现有全部检查照常通过。
- 已知限制：流程事务中的读取在数据库中仍没有时限；每次事务外读取多三个往返；满页时计数在取页之后进行。

### 14m 前端无障碍检查（0.5 天）

finance F11（FIN-UI-009，WCAG 2.2 AA）需要通用后台的页面通过自动无障碍检查，并让应用的扩展能用同一工具检查自己的页面。

**要求**
1. frontend 开发依赖 `@axe-core/playwright`；e2e `a11y.spec.ts` 以 WCAG 2.2 A/AA 的规则检查主要页面，违规即失败，不设排除项。
2. 修复查出的问题：Ant Design 默认色的对比度（主色、错误色、说明与三级文字、预置标签）、展开行表格的展开按钮没有名称、表单项中 antd 下拉外层的 `aria-required`。
3. 文档：12 §11。

**验收标准**
- [x] 登录页与登录后的 15 个页面（数据目录、列表、新建表单、历史、流程目录、两个流程表单（含必填选择）、待办、报表目录与报表、导入目录、审计、封存、保留、安全设置）
  axe 检查无违规（`e2e/a11y.spec.ts`）；修复前查出对比度、`button-name`、`aria-allowed-attr` 三类问题。
- [x] 现有 Vitest 与全部 e2e（34 个）照常通过。
- [x] 补充（14m-2，finance F11e 的 axe 检查发现）：成功与警告文字（2.3、1.8:1）、表格以文字给出的空状态（1.8:1）的对比度。
- [x] 补充（14m-3）：14m-2 加深成功、警告色后，派生的标签背景随之变深（成功标签文字 2.7:1），背景与边框固定为默认的浅色。
- [x] 补充（14m-4）：警告标签的文字 `#ad6800` 在其浅色背景上只有 4.24:1，警告色再加深一档为 `#874d00`。
- 已知限制：自动检查不能代替审计（键盘顺序、焦点可见、屏幕阅读器朗读等需人工）；只检查了中文界面与浅色主题；表单校验失败后的状态未单独检查；
  `AccessibleSelect` 去掉 `aria-required` 后，必填只由标签的星号（CSS）与校验消息表达，没有程序可读的必填状态。

### 14n Webhook（1 天）

finance F11 的 FIN-DI-007（Should）：把发票过账等事件以 webhook 通知订阅的系统，失败重试。决策 D33，设计 11 §2.4。

**要求**
1. core `WebhookSignature`（HMAC-SHA256，`v1=` + hex，常量时间比较）。
2. runtime：`jabiz.webhooks`（白名单、超时、订阅：名称、事件类型、地址、来自环境变量的密钥）；每个订阅注册为一个 Outbox 消费者，执行内部流程
   `WEBHOOK_DELIVER`（只在平台投递中执行，事件从 Outbox 读；步骤 `SendWebhook`：异步 POST、签名请求头、整次交换的超时、2xx 送达、其他失败由 Outbox 重试，
   不跟随重定向）；Outbox 每个消费者的一轮在第一次失败处结束；观测 `jabiz.webhook.delivery`。
3. 启动检查 `WEBHOOK`：名字、事件类型、密钥长度、https（http 只限本机）、不带用户信息、主机在白名单中。
4. 文档：09 D33、11 §2.4、CLAUDE.md。

**验收标准**
- [x] 订阅的事件以签名的 POST 送达，每个订阅一次；接收方失败时该订阅的尝试被记录、稍后重送，另一个订阅不重复收到（`WebhookIT`）。
- [x] 管理员（全部权限）经接口执行 `WEBHOOK_DELIVER` 得到 403、接收方什么也没收到（`WebhookIT`）。
- [x] 不在白名单的主机、http 外部地址、带用户信息的地址、短密钥、重名都在启动检查中一次报告；密钥不出现在 `toString()`（`WebhookChecksTest`）。
- [x] 签名可由接收方验证，时间戳、正文、密钥任一不同即不符（`WebhookSignatureTest`）。
- [x] 现有全部检查照常通过。
- 已知限制：投递在消费流程的事务中进行（每次最长占用一个连接到超时 5 s）；不检查主机解析到的地址（白名单是唯一的控制）；
  新订阅会收到该类型的历史事件；订阅只能经配置与重启增减；遮蔽字段不会自动从载荷中遮蔽（由发布者负责）。

### 14r 显示用户名（0.5 天）

演示中发现：页头、待办标题、审计与历史显示用户编号。设计 10 §14、18 §5.2。

**要求**
1. `UserNames`（编号 → 显示名；多租户时只含本租户与无租户的用户）；`GET /api/users/names`（只要求已认证，至多 200 个）；`/api/auth/me` 返回本人的显示名（无则用户名）。
2. 审批待办的标题：对象用消息 `approval.subject.<名>`，单据用 `ApprovalCase.reference(…)`（迁移 V30：请求的 `reference` 列），各层级都用。
3. 前端：`UserName` / `useUserName`（合并请求，取不到时显示编号），经 `@jabiz/admin` 提供；页头、审计、访问审查、历史、操作详情、封存校验都用它。
4. 示范：`commerce.certification` 的对象名。

**验收标准**
- [x] 已登录用户按编号取得显示名，不认识的编号与非编号没有条目，没有显示名的用户不给出登录名，超过 200 个的部分忽略，未登录 401；
  `/api/auth/me` 带显示名，没有显示名时为本人用户名（`UserNamesIT`）。
- [x] 审批待办标题为"Approve IT payment PAY-… (level 1)"，第二级仍用同一单据标识；日文标题用对象的日文名（`TaskIT`）。
- [x] 同一页面的多个 `UserName` 只发一次请求、超过 200 个分批，系统操作人与失败时显示编号（`UserName.test.tsx`）；通知邮件的标题同样用对象名（`TaskTitles`）。
- [x] 现有全部检查照常通过。
- 已知限制：导出、PDF 与签发的报表仍是编号；元数据生成的数据页面中的用户编号字段（如审批请求的准备人）仍显示编号；没有显示名的用户对别人显示编号
  （不给出登录名）；改名后旧页面在刷新前显示旧名（名字按会话缓存）。

---

## 阶段 15：后台前端改用 shadcn/ui（线 1.2）

决策 D34。目标：通用后台不再依赖 Ant Design；平台前端拆出 `@jabiz/client`（无界面）与 `@jabiz/ui`（shadcn 组件与组合组件），供后台、扩展与应用自有 SPA 共用。
现状（迁移的范围）：`frontend/src` 中 62 个文件、约 6 700 行引用 antd / ProComponents / icons；`api/*`、`auth/AuthContext`、`useIdleLock`、`oidc`、`i18n/*`、
`lib/*`、`meta/*`（`columns.ts` 除外）已不依赖 antd。

| 子阶段 | 内容 | 预估 |
|---|---|---|
| 15a | 基础：工作区与两个包、Tailwind v4 与主题、shadcn 基础组件、组合组件（数据表格、表单字段、日期、金额、确认、提示）、页面外壳、step-up 对话框、检查脚本 | 5–7 天 |
| 15b | 元数据生成的页面（15b-1 / 15b-2）：登录与二次验证、单点登录回调、数据视图目录与列表、表单抽屉与字段、子实体列表、文件字段、历史、流程目录与表单、行操作 | 7–9 天 |
| 15c | 其余页面：待办、报表与存档、单据、导入、审计、访问审查、防篡改、保留与导出、账户安全；示范扩展 | 5–7 天 |
| 15d | 删除 antd、ProComponents、icons 与 React 19 补丁；e2e 与 a11y 选择器全部改为角色 / 名称；文档（12、`guide/admin-extension.md`、功能清单） | 2–3 天 |

### 15a 基础（5–7 天）

**要求**
1. **工作区**：`frontend/` 成为 pnpm 工作区（`pnpm-workspace.yaml`：`packages/*`），新增 `packages/client`（`@jabiz/client`）与 `packages/ui`（`@jabiz/ui`），
   均以源码导出（`package.json` 的 `exports` 指向 `src/index.ts`），平台前端以 `workspace:` 依赖它们。一个 lockfile 不变。
2. **`@jabiz/client`**：从 `src/` 迁入 `api/client.ts`、`session.ts`、`problem.ts`、`files.ts`、`auth/AuthContext.tsx`、`useIdleLock.ts`、`oidc.ts`、`i18n/*` 的初始化部分、
   `lib/calls.ts`（`runQuery` / `runProcess`）、`meta/format.ts`、`decimal.ts`（格式化）与 `UserName`；金额格式化接受应用给出的显示单位。
   平台前端原位置改为从包中引用；行为不变（现有测试随文件迁移并照常通过）。
3. **`@jabiz/ui`**：
   - Tailwind CSS v4（`@tailwindcss/vite`）；`theme.css` 定义 shadcn 语义 token（亮色与 `.dark`），对比度按 WCAG 2.2 AA 选定（沿用 `ACCESSIBLE_THEME` 的取值依据）；
     `cn()`（`clsx` + `tailwind-merge`）；`components.json`（shadcn CLI 只在此包中运行）。
   - shadcn 基础组件：button、input、textarea、label、checkbox、radio-group、switch、select、dialog、sheet、dropdown-menu、popover、tooltip、tabs、badge、card、alert、
     separator、skeleton、table、pagination、command（组合框）、calendar、form（react-hook-form）、sonner、sidebar、breadcrumb、avatar、scroll-area、chart（Recharts）。
   - 组合组件：`DataTable`（TanStack Table；远程分页 / 排序 / 筛选由调用方控制；可展开行带"展开行 / 收起行"名称的按钮；空状态文字对比度达标）、
     `ConfirmDialog`、`notify`（sonner 封装，取代 `App.useApp().message`）、`DateTimePicker` / `DatePicker`（react-day-picker，按界面语言与区域）、
     `DecimalInput` / `MoneyInput`（字符串十进制，复用 `meta/decimal`）、`ThemeToggle`（亮 / 暗 / 跟随系统，存于 `localStorage`，失败时退回跟随系统）、`PageHeader`、`AppShell` 积木。
   - 文案经 i18next（命名空间 `ui`，三语）。
4. **共存**：迁移期间 antd 页面照常工作。Tailwind 的 preflight 只作用于新组件的作用域（`@layer` 顺序 + 作用域类），15d 删除 antd 后改为全局；
   新组件不依赖 antd 的 `ConfigProvider`，antd 页面不受 Tailwind 影响（以视觉回归截图对比登录页、列表页、表单抽屉确认）。
5. **页面外壳**：`layout/AppLayout.tsx` 由 ProLayout 改为 `@jabiz/ui` 的侧栏外壳（菜单树、任务徽标、数据期限标签、语言与外观切换、账户菜单）；
   `auth/StepUp.tsx` 改为 `Dialog`。`extension/registry.ts` 不再返回 ProComponents 的 `MenuDataItem`，改为平台自己的菜单类型；`ExtensionMenuItem.icon` 改为 lucide 图标组件。
6. **`@jabiz/admin`**（D22）：在两个包之上重新导出；增加 `@jabiz/ui` 的组件（扩展只经 `@jabiz/admin` 引用，规则不变）；扩展 lint 不再允许直接引用 `antd`（15c 前示范扩展豁免）。
7. **应用 SPA 的检查脚本** `pnpm app:check <目录>`：比对应用 `package.json` / lockfile 中 `react`、`react-dom`、`tailwindcss`、`@tanstack/react-query`、`i18next`
   以及 `@jabiz/ui` 运行时依赖的版本与平台一致，不一致即失败；附测试。
8. **构建**：`BootAppPlugin` 的 `spaBuild` 输入加入 `packages/**` 与 `pnpm-workspace.yaml`；CI `frontend` 作业照旧（工作区由 `pnpm install` 一并安装）。

**改动**：`frontend/package.json`、`pnpm-workspace.yaml`、`packages/{client,ui}/**`、`vite.config.ts`（Tailwind 插件、dedupe）、`tsconfig*.json`（包路径）、`src/index.css`、
`src/App.tsx`（外观提供者、`Toaster`）、`src/layout/AppLayout.tsx`、`src/auth/StepUp.tsx`、`src/extension/registry.ts`、`src/lib/index.ts`、`scripts/extension-lint.mjs`、
`scripts/app-check.mjs`、`backend/build-logic/.../BootAppPlugin.kt`、`e2e/support.ts`（外壳的选择器）。无后端改动、无迁移。

**测试**
- `@jabiz/ui`：每个组合组件的 Vitest（渲染、键盘操作、名称与角色）；以 `vitest-axe` 对每个组件在亮、暗两种外观下检查，任何违规即失败。
- `DataTable`：远程分页 / 排序回调、展开行按钮的名称、空状态。`ThemeToggle`：三种取值、`localStorage` 不可用时的退回。
- `@jabiz/client`：迁入的现有测试全部通过（刷新、step-up、闲置锁定、OIDC、格式化）；金额显示单位。
- `app:check`：版本一致通过、任一不一致失败。
- 外壳：菜单树（服务端菜单 + 扩展 + 固定项按权限）、任务徽标、语言与外观切换、闲置锁定（替换 `AppLayout` 的现有测试）。
- e2e：现有全部 Playwright 用例通过；`a11y.spec.ts` 增加暗色外观下的同一组页面。

**风险**：Tailwind preflight 与 antd 样式冲突（以作用域 preflight 与截图对比控制）；共存期间包体积增大（15d 后回落，记录 15a 前后的产物大小）；
shadcn 组件是源码，升级需手工合入（记在 `packages/ui/README.md`）。

**验收标准**
- [x] `frontend/` 为 pnpm 工作区，`@jabiz/client`、`@jabiz/ui` 可被平台前端与示范扩展引用；`pnpm lint`、`typecheck`、`test`、`build`、`check:api`、`ext:check` 全部通过。
- [x] 后台外壳与 step-up 对话框已不依赖 antd；其余页面仍为 antd 且功能不变（现有 e2e 全部通过：35 个用例）。
- [x] 组合组件在亮、暗两种外观下 axe 无违规；后台主要页面在暗色外观下 axe 无违规（a11y.spec.ts 对同一组页面与外壳的菜单在暗色外观下再查一遍，整页无违规）。
- [x] `pnpm app:check` 能发现版本不一致。
- [x] `./gradlew check` 通过（含 `:app:bootJar` 的前端构建）。

**状态**：☑ 已完成（分支 `1.2/phase-15a-ui-foundation`，PR 待建）。

**与计划的出入**
- shadcn 组件没有经 CLI 生成：构建环境访问不到 shadcn 的 registry（ui.shadcn.com，代理拒绝），按其 new-york（Tailwind v4）源码在 `packages/ui` 中手写；
  `components.json` 已备好，今后在该目录用 CLI 合入，对上游的修改列在 `packages/ui/README.md`。另加了 `alert-dialog`（`ConfirmDialog` 的基础）。
- 共存的层顺序：除作用域 preflight 外，antd 的样式经 `StyleProvider layer` 放入 CSS 层 `antd`（`theme, antd, base, components, utilities`），
  否则 antd 的全局 `a { color }` 会盖过侧栏链接的颜色（暗色下对比度 3.1:1）。为此加了依赖 `@ant-design/cssinjs`（antd 已带的同一版本，15d 删除）。
- antd 页面所在的内容区固定为亮色 token（`light`，底色 `muted`，与 ProLayout 的灰底相近），暗色外观只作用于外壳与弹出层；`dark:` 变体与 `color-scheme` 都不作用于 `.light` 之内。
- preflight 的作用域：不是给内容区加 `.jabiz-ui`（那会重置 antd 页面里的普通元素，且 `base` 层排在 `antd` 层之后会盖过 antd 的组件样式），
  而是让 `@jabiz/ui` 组件画出的每个元素都带 `.jabiz-ui`，生成的选择器也匹配带该类的元素本身；扩展自己的普通 HTML 元素需放进 `UI_SCOPE` 容器（见扩展指南）。
- 侧栏收起时移出屏幕并设为 `inert`，不收成图标条（服务端菜单没有图标、分组在图标条中无法展开）。
- `setAmountUnit(币种, 标签)`：只改变该币种金额的显示（如 JPY 显示为 "Kudos"），不影响无币种的数字与其他币种；`app:check` 另查 `react-i18next`，以及使用 `@jabiz/client` 时其运行时依赖（`dayjs`、`openapi-fetch`）。
- `DropdownMenu` 默认非模态：模态菜单把页面其余部分设为 `aria-hidden` 而仍可聚焦，axe 报 `aria-hidden-focus`。
- 迁入 `@jabiz/client` 的模块在原位置保留只做重新导出的文件，原有页面与测试（含 `vi.mock` 的路径）不变；15b–15d 随页面迁移去掉。
- 版本：新依赖固定为发布至少数周的确切版本；`@tanstack/react-table` 用 8.21.3、`react-day-picker` 用 9.14.0（各自的新大版本发布不久，API 有变），
  `recharts` 需要的 `react-is` 固定为 19.3.0（与 React 一致）。
- Vitest 的单个用例时限放宽到 15 秒（页面测试在负载下接近默认的 5 秒）。
- 视觉回归以截图人工对比：登录页逐像素一致；列表页与表单抽屉中 antd 的部分外观不变，外框改为新侧栏（ProLayout 的面包屑随之没有了，见已知问题）。

**产物大小**（`vite build`，未压缩 / gzip）：15a 前 JS 2 651.0 kB / 819.2 kB、CSS 0.3 kB；15a 后 JS 2 735.9 kB / 846.6 kB、CSS 73.5 kB / 12.5 kB（共存期间的增量，15d 删除 antd 后回落）。

**已知问题**
- ProLayout 给 `PageContainer` 的面包屑（数据 / 承运商）在新外壳中不再显示；15b 以 `PageHeader` 的面包屑取代。
- 暗色外观下 antd 页面仍是亮色（内容区固定为亮色 token），15b、15c 迁移后才随外观变化。
- jsdom 不计算样式，组件测试中的 axe 不查颜色对比度；对比度由 `theme.test.ts`（token）与 e2e 的 a11y 检查（浏览器中）覆盖。
- step-up 对话框（Radix `Dialog`，模态）没有 e2e 的 axe 检查（需要开启二次验证的会话）；组件测试中的 axe 无违规。
- 内容区里的 `@jabiz/ui` 组件打开的弹出层（选择框、菜单、日期）渲染在 `body` 下，暗色外观时是暗色，而所在页面是亮色；15b、15c 页面迁移、取消亮色固定后消失。
- antd 组件若放进 `@jabiz/ui` 组件之内（如 `Dialog` 里放 antd 表单），会受 preflight 影响；迁移期间不要这样混用。

### 15b 元数据生成的页面（7–9 天，分 15b-1 / 15b-2 两个 PR）

依据：决策 D34；12 §5、§6、§11、§12；15a 的出入与已知问题。目标：元数据生成的页面不再用 antd、ProComponents 与 icons，行为不变；这些页面在暗色外观下随外观变化（取消对它们的亮色固定）；e2e 与 a11y 中涉及这些页面的 `.ant-*` 选择器改为角色、名称或稳定的 `data-*`。比原估 5–7 天多的部分：给 15c 共用的组合组件、可键入的日期控件、e2e 选择器的迁移。

**现状**（`frontend/src`，22 个文件、约 2 360 行）：`LoginPage`（`LoginForm`、`ProFormText`）、`MfaEnrollment`（15c 的账户安全页也用）、`OidcCallbackPage`、`DatasetCatalogPage` / `ProcessCatalogPage`（本地数据的 `ProTable`）、`DatasetListPage`（`ProTable` 远程分页 / 排序 / 筛选与自动查询表单、回看时间、`Popconfirm`）、`meta/columns.ts`（`ProColumns`；15c 的报表页也用）、`EntityFormDrawer` / `EntityField`（`DrawerForm`、`ProForm*`）、`SchemaInputs`（流程表单；15c 的报表与导入页也用）、`ReferenceSelect`（远程查找 `Select`）、`I18nTextInput`（`Tabs`）、`FileField`（`Upload`）、`FilePreview`（`Image`）、`MaskedValue`、`FieldErrors`（借用 antd 的类名）、`ChildEntityList`、`EntityHistoryPage` / `HistoryTimeline` / `OperationDrawer`、`ProcessFormPage`、`RowActions`。列表页、表单抽屉、子实体列表、流程表单、历史页、操作详情与两个目录页目前**没有**单元测试。e2e 中约 10 个规格用到这些页面的 `.ant-*` 选择器。本阶段所需依赖都已在 15a 的包中，**不加依赖**。

**拆分原则**：同一棵弹出层子树一次迁完——Radix 弹出层 `z-50`，antd 抽屉 / 对话框 `1000`，把新的下拉或确认框放进 antd 抽屉会被盖住。

**共用部分的归属**（15b 与 15c 并行时以此为准）：新的组合组件全部在 15b-1 加入，15c 在其后开工；`MfaEnrollment` 由 15b-1 迁移；新建 `SchemaForm`（15b-1），旧 `SchemaInputs` 由 15c 迁完报表与导入页后删除；`buildColumns` 的无界面部分移到 `meta/cells.ts`、新增 `meta/dataColumns.tsx`（15b-2），旧 `buildColumns` 由 15c 删除；`FilePreview`、`MaskedValue` 由 15b-2 迁移；审批面板、单据面板、`expandIcon`、`AccessibleSelect` 归 15c。

#### 15b-1（3.5–4.5 天）：组合组件、登录、单点登录回调、目录、流程表单、历史

**要求**
1. **`@jabiz/ui` 新组合组件**（通用，不认识元数据；元数据适配留在平台前端，经 `@jabiz/admin` 导出；只用 token；`ui` 命名空间三语；带 `UI_SCOPE`）：
   - `DatePicker` / `DateTimePicker` 可**键入**（本地时间 `YYYY-MM-DD HH:mm:ss` / `YYYY-MM-DD`，失焦或 Enter 解析，无效值不提交并设 `aria-invalid`），`DateTimePicker` 加 `disabledDays` / `toDate`，日历标题可按年月选择；输入框有 `id` / `aria-label`，`getByLabel(...).fill(...)` 照常可用。
   - `Combobox`（Popover + cmdk；静态或远程模式、清除；`role="combobox"`、`aria-expanded` / `required` / `invalid`，选项 `role="option"`）。
   - `FilterBar`（文本、选项、数值区间、时间区间、日期区间；区间为以标签命名的 `group`；"查询""重置"，Enter 提交）。
   - `FileUpload`（真实的 file 输入；上传前检查类型与大小；上传中状态；`role="alert"` 的错误）。
   - `Timeline`、`DescriptionList`、`TagsInput`、`CopyButton`、`PageState`（加载 / 不存在 / 出错 / 警告，取代 `Spin` 与 `Result`）、`Spinner`。
   - `DataTable`：数据行带 `data-slot="data-table-row"`；列可固定在右侧；列的 `className`。
2. **外壳**：路由 `handle: { ui: 'jabiz' }` 标出已迁移的页面，这些页面不再固定为亮色（15d 去掉此开关）；新增 `AdminPage`（`UI_SCOPE` + `PageHeader` + 面包屑），取代 `PageContainer`；面包屑：数据 › 实体（› 历史）、流程 › 流程名（修复 15a 已知问题）。
3. **登录与二次验证**：react-hook-form；占位符、`autoComplete`、三个步骤、闲置锁定提示、预填用户名、`from` 跳转、回调带来的步骤都不变；恢复码用 `CopyButton`；全部测试 id 保留；按钮文字"登录""验证"。
4. **单点登录回调**：`PageState` 加载与警告；授权码只送一次不变。
5. **两个目录**：`DataTable` 本地分页（每页 50，只有一页时不显示分页）；`CopyButton`、`Badge`；测试 id 与空状态文案不变。
6. **流程表单**（`ProcessFormPage` + 新 `SchemaForm`）：各种输入（密码、可键入的时间与日期、十进制 / 整数 / 数字、开关、枚举、标签、对象分组、可增删的列表、JSON）；校验只保留原有的必填与 `pattern`，写成纯函数 `checkInputs`，不引入新校验库；数字输入转为 JSON 数字；预填只读；`Idempotency-Key` 打开时生成、失败不变、成功更换；step-up 重试同键（由 `@jabiz/client` 完成）；违规列表与结果的测试 id、字段标签不变。
7. **历史**：两列布局；`Timeline`（动作标签颜色集中一处，预定与墓碑标记不变）；时间点用两个可清除的 `DateTimePicker` 并写入 URL；结果用 `DescriptionList`，与现在不同时标记；404 视为"那时不存在"；操作详情用 `Sheet`；撤销用 `Dialog`（原因必填）；按钮的出现条件与权限不变。

**15b-1 状态**：☑ 已完成（分支 `1.2/phase-15b1-ui-components`，PR 待建）。

**15b-1 与计划的出入**
- react-hook-form 由 `@jabiz/ui` 再导出（`useForm`、`useFieldArray`、`useWatch`、`Controller`，`src/form-state.ts`）：平台前端与扩展不另加依赖。
- 日期控件改为"文本框 + 打开日历的按钮"：`id` / `aria-*` / `data-testid` 落在文本框上，原来按钮上的名称移到文本框（扩展中用 `getByRole('button', …)` 找日期字段的要改）。
  Enter 读取键入的值且不提交外围的表单（与选择器确认一致），再按一次 Enter 才提交；`FilterBar` 中同样如此。
  日期以应用的区域格式显示与键入（D22 第 7 条；en-US 为 `MM/DD/YYYY, hh:mm:ss AM`，占位符为该格式），ISO 形式在任何区域都可键入且先读：以四位年和连字符开头即为年-月-日；
  区域格式按该区域年月日的顺序读，年须为四位。不是日期（或不允许的日子）的键入文字留在框中、`aria-invalid`、框下说明原因，并经 `onInvalidChange` 告知调用方：
  `FilterBar` 与 `SchemaForm`（`checkInputs` 的 `typedInvalid`）在有这样的字段时不提交；重置（`resetKey`）丢弃这些文字。
  弹出层中的时间框清空或只输入一半时时间不变，只给出时与分时保留秒，禁用的日子不能经时间框选中。
- `TagsInput`：输入法组字时的 Enter 不加标签；全角逗号 `，` 与顿号 `、` 也作分隔。
- 界面设置减少动态效果（`prefers-reduced-motion: reduce`）时，`@jabiz/ui` 的弹出层没有淡入与滑动；`a11y.spec` 在 axe 检查前等有限的动画结束（菜单淡入中的混合颜色曾使暗色检查偶发失败）。
- 流程表单：必填的布尔值默认"否"（原来未拨动的开关报 `REQUIRED`）；预填的行键为只读（`readonly`）而非禁用，`content.spec` 改为断言不可编辑；
  必填的标签输入为空数组时报 `REQUIRED`，不必填的空标签不发送。
- 历史页：两个时间点都清除后不再把当前状态显示为"时间点的状态"（原有的缺陷：查询键与当前状态相同）。
- `FilterBar` 的选项字段用 `Combobox`（可清除、可搜索），不用 `Select`。
- e2e：`a11y.spec` 的登录页检查拆为亮、暗两个用例（共 36 个用例），并加查必填提示、身份提供方的拒绝、历史页的日历 / 操作详情 / 撤销对话框、流程表单展开的选项。
- `SchemaForm` 已就绪；旧 `SchemaInputs` 仍供报表与导入页（15c 删除）。`processForm.toProcessInput` 同时接受 Dayjs（旧表单）与文本（新表单）。

**15b-1 产物大小**（`vite build`，未压缩 / gzip）：之前 JS 2 733.4 kB / 845.4 kB、CSS 74.6 kB / 12.5 kB；之后 JS 3 001.3 kB / 924.8 kB、CSS 79.0 kB / 13.2 kB。
增量主要是此前被摇树去掉、现在用到的 react-day-picker（含 date-fns）、cmdk、react-hook-form 与新组件；超过 3 000 kB 的提示只是警告，15d 删除 antd 后回落。

**15b-1 已知问题**
- 已迁移页面中由 15b-2 / 15c 负责的部分仍是 antd（列表页、表单抽屉、账户安全页内嵌的 `MfaEnrollment` 所在的 antd 页仍固定亮色）。
- jsdom 不计算样式，组件测试的 axe 不查对比度；对比度由 e2e 的 a11y 检查覆盖。

#### 15b-2（3.5–4.5 天）：列表页这棵子树

**要求**
8. **列表**（`DatasetListPage` + `meta/dataColumns.tsx`）：TanStack Query 保留上一页数据；请求体由 `buildFilters`、`buildSorts`、分页、`asOf` / `knownAt` 组成（`buildSorts` 增加 `SortingState` 重载，白名单检查不变）；每页 10 / 20 / 50 / 100；默认排序；查询与重置回到第 1 页；只有白名单内且可比较的列可排序；筛选栏只含白名单字段，不含敏感字段，遮蔽字段只给持有权限者；回看时只读并提示；操作列固定在右侧（编辑 / 查看、行操作、删除确认、历史、审计）；引用显示名、多语言回退、文件缩略图、遮蔽值"显示"仍经 `renderCell`。
9. **表单抽屉**（`EntityFormDrawer`、`EntityField`、`FieldErrors`）：右侧 `Sheet`；react-hook-form 保存值（`toFormValue` 改为返回字符串）；**校验仍只走 `meta/validation.ts`**（输入时查改动的字段；新建查全部、修改查改动的；什么都没改时提示）；服务端 400 / 422 违规回填到字段并带 `aria-describedby` 与规则码，409 提示冲突；各语义类型对应的控件（十进制不传小数位、不截断不取整，金额显示币种）；只读规则（`processOnly`、修改时不可变字段与主键、无权限的遮蔽字段、预填、只读模式）；时态实体的生效时间（不允许预定时不能选未来）与原因；回看时无操作与子实体。
10. **字段组件**：`ReferenceSelect` 用远程 `Combobox`（250 ms 防抖、当前值显示名、按语言回退）；`I18nTextInput` 用 `Tabs`（必填与出错的语言标记、Markdown 预览）；`FileField` 用 `FileUpload`（按策略上传、超限不上传、替换与移除）；`FilePreview` 点击用 `Dialog` 放大，非图片为下载按钮，`blob:` 卸载时释放；`MaskedValue` 每次点击请求服务端、明文只在组件状态。
11. **子实体列表与行操作**：`Card` + `DataTable`（每页 5、按父引用筛选、新建时预填引用、无写权限只读，嵌套 `Sheet`）；`RowActions` 用 `ConfirmDialog`，每次执行新的幂等键。
12. **`@jabiz/admin` 契约**：`EntityFormDrawer` 的 props 不变（现为 Radix 模态 `Sheet`，不再需要 antd 的 `App`）；`ReferenceSelect` 增加 `id` / `aria-*` / `placeholder`；`FieldErrors` 增加可选 `id`；新组合组件随 `@jabiz/ui` 一并导出；变化写入 `docs/guide/admin-extension.md`。
13. 文案：`ui` 命名空间新增筛选、组合框、上传、复制、标签、页面状态、日期的键（三语）；"查询""重置""确定""保存""执行"用词不变。

**改动**：`packages/ui` 新增 9 个组件（各配测试）并修改日期与表格组件；平台前端 22 个文件、新增 `SchemaForm`、`AdminPage`、`meta/cells.ts`、`meta/dataColumns.tsx`，修改 `meta/columns.ts`（只剩给 15c 的旧部分）、`kinds.ts`、`listQuery.ts`、`processForm.ts`、`i18n/resources.ts`、`lib/index.ts`、`App.tsx`、`AppLayout.tsx`；`e2e/support.ts` 新增按角色的辅助函数（对话框、数据行、确认、选项、区间、排序、页面已渲染），相关规格改用它们；文档 12 §5 / §6 / §11 / §12、扩展指南、ROADMAP。无后端改动、无迁移、无新依赖。

**测试**
- `@jabiz/ui`：每个新组件的 Vitest，并在亮、暗两种外观下 axe 检查；日期键入（有效、无效、范围、Enter、本地时间转 UTC、日期不经时区）；`DataTable` 的行标记与固定列。
- 平台前端：已有测试按新结构改写、断言的行为不变；新增两个目录页、`SchemaForm`、`ProcessFormPage`（幂等键、step-up 同键重发、违规、结果）、`EntityHistoryPage` / `OperationDrawer`、`DatasetListPage`（分页、只限白名单的排序与筛选、遮蔽字段筛选只给有权限者、查询回第 1 页、回看只读、删除后刷新、引用显示名、按权限的操作）、`EntityFormDrawer`（新建与修改发送的内容、清空发 `null`、时间按毫秒比较、只读规则、生效时间与原因、违规回填、409、只读与回看模式）、`EntityField`、`ChildEntityList`、`dataColumns` 的测试；`validation.test`、`validation.cases.test`、`entityForm.test`、`masked.test` 原样通过。
- 外壳：已迁移的路由不再固定亮色，其余照旧。
- e2e：现有 35 个用例全部通过；`a11y.spec.ts` 对本阶段的页面（含登录页）在亮、暗两种外观下检查，并在打开删除确认、引用下拉、日期弹出层后各查一次。

**风险**：弹出层层级（按子树拆分；15b-2 合入前 step-up 对话框弹在 antd 抽屉上仍会被盖住，15a 已如此）；修改 15a 的日期控件（区域、夏令时、秒与毫秒）；ProTable 的隐含行为容易漏掉（逐条写进列表页测试）；嵌套 `Sheet` 的焦点与 Escape（e2e 覆盖）；迁移期间两套实现并存（转换只有一份，旧的由 15c 删除，记入已知问题）；15b 与 15c 都改 `@jabiz/ui` 的导出与文案（组合组件先在 15b-1 合入）；产物大小在 15d 前继续增加（记录前后大小）。

**验收标准**
- [x] 22 个文件及新增的 `SchemaForm`、`AdminPage`、`cells`、`dataColumns` 不引用 antd 系包；`meta/columns.ts` 只剩给 15c 的旧部分并注明。
- [x] `@jabiz/ui` 新增 9 个组合组件，日期控件可键入并可限定范围；每个组件有 Vitest，亮、暗 axe 无违规。
- [x] "要保持的行为"逐条有 Vitest 覆盖并通过；`validation.cases.test` 不变且通过；不引入第二套校验库，没有新依赖。
- [x] 已迁移的页面在暗色外观下为暗色，未迁移的页面与扩展页仍为亮色；列表、历史、流程表单有面包屑。
- [x] e2e 35 个用例全部通过；涉及本阶段页面的地方不再使用 `.ant-*`。
- [x] `a11y.spec.ts`：本阶段页面在亮、暗外观下无违规，弹出层也检查过。
- [x] `@jabiz/admin` 导出的 `EntityFormDrawer`、`ReferenceSelect`、`FilePreview`、`FieldErrors` 不再依赖 antd，契约变化已写入扩展指南；`pnpm ext:check` 通过。
- [ ] 前端全部检查与 `./gradlew check` 通过；ROADMAP 记下产物大小与出入；12 已更新。

要保持的行为（逐条测试）：远程分页 / 排序 / 筛选只限白名单；回看写在 URL、回看时只读；遮蔽值每次请求服务端；多语言页签的必填、出错、回退与预览；文件按策略上传、预览释放、下载、移除为 `null`；引用显示名按页批量取；`processOnly` 只读不发送；生效时间与原因；只发送改动的字段；违规回填带规则码；step-up 后同键重试；二次验证绑定与恢复码；单点登录的授权码只送一次。

**15b-2 状态**：☑ 已完成（分支 `1.2/phase-15b2-list-pages`，PR 待建）。验收标准的勾选包括 15b-1 已满足的部分（9 个组合组件、登录与目录等页面）；
`./gradlew check` 未在本地完整运行（只运行了 `:app:bootJar`，含前端构建；本阶段没有后端改动），留给 CI。

**15b-2 与计划的出入**
- `MoneyInput` 的 `scale` 改为可选：表单中的金额"不传小数位、不截断不取整"，多出的小数位由规则报 `MONETARY_SCALE`，而原来的 `scale` 必填且会拒绝多键入的小数位。
- `DataTable` 的表头单元格加 `scope="col"`：没有它时 Playwright 把带排序按钮的 `th` 算作普通单元格，`getByRole('columnheader')` 找不到。
  列需要 `accessorFn` 才能排序（TanStack Table 只排序取值列），`dataColumns` 为每列给出；每列先升序（`sortDescFirst: false`），与原来 ProTable 相同。
- 时间点（`asOf` / `knownAt`）的两个 `DateTimePicker` 放在筛选栏上方（原来在表格工具栏），各有标签；页面标题由 `AdminPage` 的 `<h1 data-testid="page-title">` 给出。
- `FilePreview`：图片本身可点击放大，旁边另有"放大预览"按钮供键盘使用（图片放在按钮里时，按钮的内容不作为图片暴露，e2e 按 `img` 角色找不到）；放大图取最宽的变体，没有足够宽的变体时取（重新编码过的）原件。
- 子实体列表放在表单的 `<form>` 之外（同一个 `Sheet` 内），表单的提交事件另外 `stopPropagation`：React 的事件会穿过门户从子实体的 `Sheet` 冒泡到父表单。
- `MaskedValue` 若在请求明文期间值已改变，回来的明文仍会显示一次（评审第 7 条只处理已显示的明文）。
- 多语言文本的各语言输入框以"字段名（语言）"命名，字段标签命名整个 `group`；页签上出错的语言带 `data-invalid`。
- 路由表以 `appRoutes` 从 `App.tsx` 导出，供 `App.test.tsx` 检查哪些路由标为 `@jabiz/ui` 页面。
- e2e 辅助函数（`support.ts`）新增 `confirm`（确认对话框的"确定"）、`sortBy`（表头的排序按钮）、`entityForm`（`data-testid="entity-form"` 的表单 `Sheet`）；
  15b-1 已有的 `dataRows`、`option`、`rangeEnd`、`dialog`、`pageRendered` 照用。`a11y.spec` 为引用的选择先插入一个供应商（全新数据库中没有可选项）；登录后的两个检查标为 `test.slow()`（约 30 个页面与弹出层，在负载下超过默认的 1 分钟）。

**15b-2 评审后的修正**（各有测试，缺陷先写失败的测试）
1. 表单 `Sheet` 每次打开、或打开时换了另一条数据，都是新的表单（内层组件按"打开次数"取 key）：调用方保持挂载并切换行时，不会把上一条的值或空值当作改动发送；"取消"、Escape、关闭按钮走同一个关闭处理（保存中不关闭）。
2. 新的查询未返回前，`DataTable` 的旧行 `inert` 并 `aria-busy`（新属性 `stale`，列表与子实体列表取 `isPlaceholderData`）；e2e 中查询后先等到唯一的目标行（`searchedRow`）再点击。
3. 整数输入不再是 `type=number`（半截的 `12e` 被当作空、滚轮会改值）：文本框 `inputMode="numeric"`，只能键入数字与前导负号，只有负号时经 `onTypedInvalid` 阻止提交。
4. 嵌套 `Sheet`：Vitest 打开子实体、只关闭子实体（Escape）、焦点回到"编辑 / 查看"按钮、保存只提交子实体一次；e2e（`content.spec`）同样打开、Escape、保存子实体。
   为此列表与子实体列表在关闭表单后仍保持其挂载（关闭时也有滑出动画），表单记下打开它的按钮并在关闭时把焦点还给它。
5. 删除或行操作使触发按钮随行消失时，焦点移到表格（`DataTable` 的 `tableRef`，表格 `tabIndex=-1`）：`ConfirmDialog` 新增 `returnFocus`，确认后等列表重新读取再关闭；组合框与日期框的"清除"按钮消失后焦点留在该字段。
6. 删除了最后一页的最后一行时回到实际存在的最后一页。
7. `MaskedValue` 在数据、字段或遮蔽值改变时丢弃已显示的明文。
8. 文件上传中不能保存（保存按钮禁用并 `aria-busy`）；服务端对文件字段的违规使文件输入 `aria-invalid`（`FileUpload` 新增 `aria-invalid`）。
9. `useDictionaries`、`useReferenceLabels` 的结果在数据不变时是同一个对象（`useQueries` 的 `combine` + `useMemo`）。`DataTable` 把单元格函数当作组件渲染，
   列定义每次渲染都重建时，任何一次渲染都会重新挂载所有单元格（失去焦点、已显示的明文、预览）；列表页去掉了 `eslint-disable`。

**15b-2 产物大小**（`vite build`，未压缩 / gzip）：之前 JS 3 001.6 kB / 924.9 kB、CSS 79.4 kB / 13.3 kB；之后 JS 3 023.4 kB / 930.5 kB、CSS 79.8 kB / 13.4 kB
（antd 与 ProComponents 仍由 15c 的页面使用，摇树去不掉；15d 删除后回落）。

**15b-2 已知问题**
- 旧的 `meta/columns.ts`（ProTable 列）与 `SchemaInputs` 仍供报表与导入页使用，15c 迁完后删除；单元格的转换只有一份（`meta/cells.ts`）。
- 子实体列表的引用列不按显示名显示（与迁移前相同：子列表不取引用的显示名）。
- e2e 中待办、报表、导入、审计、封存、保留、安全设置与单据页仍用 `.ant-*` 选择器（15c / 15d）。

### 15c 其余页面（5–7 天，分 15c-1 / 15c-2 两个 PR）

依据：决策 D22、D34；12 §1、§6、§9、§11、§12；15a、15b-1、15b-2 的出入与已知问题。目标：其余页面与示范扩展不再用 antd、ProComponents 与 icons，行为不变；
这些页面在暗色外观下随外观变化，有 `AdminPage` 的面包屑和唯一的 `<h1>`；e2e 与 a11y 中涉及这些页面的 `.ant-*` 选择器改为角色、名称或稳定的 `data-*`。
**无后端改动，无新表、无迁移，无新依赖**（新的 shadcn 基础组件来自 `@jabiz/ui` 已依赖的 `radix-ui`）。

**计划摘要**（拆分原则沿用 15b：同一棵弹出层子树一次迁完；哪个 PR 迁某页，就由它改掉该页在 e2e 里的 `.ant-*`）：

| PR | 分支 | 内容 | 估时 |
|---|---|---|---|
| 15c-1 | `1.2/phase-15c1-reports-imports` | 报表三页、导入四页（含报告视图）；`SchemaForm` 增加 `id` / `hideSubmit` / `children`；`@jabiz/ui` 新组件（`Steps`、toggle-group 与 `SegmentedControl`、`FileUpload` 拖放区、`PageState` 的 `data-state`、`ConfirmDialog` 的按钮文字、`DescriptionList` 多列与复制）；删除 `SchemaInputs`、`meta/columns.ts` | 3–3.5 天 |
| 15c-2 | `1.2/phase-15c2-admin-pages` | 待办与审批面板、单据与单据面板、审计、访问审查、防篡改、保留与导出、账户安全（由各节组成，两步验证一节抽成 `@jabiz/ui` 的 `MfaSettings`，后台与门户共用；节由数组 `ACCOUNT_SECTIONS` 声明，16g 的 `SessionList` 只需加一项）；删除 `expandIcon`、`AccessibleSelect`；示范扩展迁移并取消 lint 豁免；扩展路由由 registry 统一加 `handle` | 3–3.5 天 |

15c-2 在 15c-1 合入后开工（两者都改 `@jabiz/ui` 的导出与 `i18n/resources.ts`，新组件全部在 15c-1）。`ApprovalPanel`、`DocumentPanel` 是 `@jabiz/admin` 的约定，props 不变。
账户设置中的邮件订阅与语言不放进 15c（只做迁移），由 16g 或单独的小项按 `ACCOUNT_SECTIONS` 加节。

**确认**：2026-10-13，待确认项全部按缺省（两个 PR；`SchemaForm` 增加三个 props 而不另造无界面的 hook；账户设置的邮件订阅与语言不放进 15c；抽出 `MfaSettings`；
15c-2 由 registry 给扩展路由加 `handle`、15d 连同开关去掉；15d 后保留 `UI_SCOPE` 的导出与扩展 lint 的 NO_ANT_DESIGN；15d 的 preflight 改为全局、不留作用域版本；
15d 收紧 e2e 中 `/查\s*询/` 一类名称；`dayjs` 不删，只去掉 `processForm` 中为旧表单保留的 Dayjs 分支）。

**验收标准**（15c，对应 D34 第 6 条）
- [x] 报表、导入、旧适配、待办与单据、治理、账户各组文件以及示范扩展都不再引用 antd 系包；`SchemaInputs`、`meta/columns.ts`、`expandIcon`、`AccessibleSelect` 已删除；antd 只剩 `App.tsx`、`main.tsx`、`index.css` 这些外壳部分。
- [x] 这些页面在暗色外观下为暗色，有 `AdminPage` 的面包屑和唯一的 `<h1>`（示范扩展用 `PageHeader`）。
- [x] 改写前后行为不变，逐条有 Vitest 覆盖；`ApprovalPanel`、`DocumentPanel` 的 props 不变；`pnpm ext:check` 在取消豁免后通过。
- [x] e2e 全部通过，涉及这些页面的地方不再使用 `.ant-*`；`a11y.spec` 对这些页面和弹出层在亮、暗两种外观下无违规。
- [x] 账户安全页由各节组成，`MfaSettings` 由后台与门户共用。

#### 15c-1（3–3.5 天）：报表与导入

**要求**
1. **`@jabiz/ui`**（各配 Vitest，亮、暗两种外观下 axe 无违规；文案 `ui` 命名空间三语）：`Steps`（有序列表，当前步骤 `aria-current="step"`，已完成的步骤有文字标记）；
   shadcn 的 toggle-group 与 `SegmentedControl`（`role="radiogroup"`，以标签命名）；`FileUpload` 的 `variant="dropzone"`（可拖放，仍是真实的 file 输入）；
   `PageState` 的稳定 `data-state`；`ConfirmDialog` 的确认按钮文字；`DescriptionList` 的多列与复制按钮。
2. **`SchemaForm`** 增加 `id`、`hideSubmit`（由外部的 `<Button form={id}>` 提交）、`children`（字段之后、提交按钮之前）。
3. **报表**：目录（`AdminPage` + `Card` 列表，空状态用 `PageState`，testid `report-<id>`）；报表页（参数 `SchemaForm`、时点放在 `children`、结果 `DataTable` + `FilterBar`，
   与列表页共用 `dataColumns` / `buildFilters` / `buildSorts` 和白名单；导出 `DropdownMenu`；签发 `ConfirmDialog`；404 `PageState`；testid `report-as-of` 在日期文本框上）；
   存档（`DataTable`，下载 `DropdownMenu`，核对结果 `Badge` 加 `Tooltip`）。
4. **导入**：目录；向导（`Steps`、上传拖放区、版式用 `Combobox` / `Input` / `Switch` / `DecimalInput`、每个字段一个以"字段名 的来源列"命名的 `Combobox`、
   保存与载入映射、参数 `SchemaForm`（`hideSubmit`）、预览 `DataTable`、提交 `ConfirmDialog`、被拒的提交显示报告）；报告视图（`DescriptionList`、`SegmentedControl`、`DataTable`）；
   记录（`DataTable`，详情 `Sheet`，报告导出 `DropdownMenu`）。
5. 删除 `components/SchemaInputs.tsx`、`meta/columns.ts`（仍有意义的测试移入 `cells.test.ts` / `masked.test.ts` / `listQuery.test.ts`）；`toProcessInput` 只接受文本。
6. 这些路由加 `handle: JABIZ_UI`；e2e `reports.spec`、`imports.spec`、`a11y.spec` 不再用 `.ant-*`，a11y 新增导入向导的映射步骤（展开的组合框）与报表存档。

**15c-1 状态**：☑ 已完成（分支 `1.2/phase-15c1-reports-imports`，PR 待建）。
`pnpm lint`、`typecheck`、`test`（90 个文件、663 个用例）、`build`、`check:api`、`ext:check` 通过；e2e 对打包的应用（同 CI 的 `e2e` 作业）43 个用例全部通过；
`./gradlew :app:check` 通过（含前端构建与 `platformCheck`）。

**15c-1 与计划的出入**
- 路由是 6 条（报表目录、报表、存档、导入目录、向导、记录）：导入的报告视图是向导与记录共用的组件，不是路由。
- `PageState` 已经以 `data-state` 给出 `kind`（`loading`、`notFound`、`error`、`warning`），写法沿用 `kind`（`notFound` 而非计划中的 `not-found`）；
  新增 `kind="empty"`（目录为空），不是 `alert`；e2e 的 `pageRendered` 把空状态当作已渲染。
- shadcn 的 toggle-group 引用 toggle 的样式（`toggleVariants`），一并加入 `ui/toggle.tsx`（同一 `radix-ui` 包，无新依赖）；`Alert` 加上 README 已列出而未实现的 `success` 变体。
- `ConfirmDialog` 的确认按钮文字（`confirmLabel`）已支持且已有测试，未改。
- 两个目录不分页（原来的 antd `List` 也不分页），没有用 `useLocalPage`；导入报告的记录、问题表与导入记录用 `useLocalPage`（每页 50 / 20 / 50，与原来相同）。
- 映射表是普通的 `Table`，不是 `DataTable`：`DataTable` 把单元格当作组件渲染，列定义随键入的值改变时会重新挂载输入框而丢失焦点（15b-2 评审第 9 条）。
- 有参数的导入：确认提交后以 `requestSubmit()` 提交参数表单（与预览同样的检查，参数的问题显示在字段下、不发送），确认框随即关闭（与原来的 `Popconfirm` 相同）。
- 提交只发送预览过的内容（比原来严格）：预览之后改了版式、映射或常量，预览的报告与"导入"按钮随即撤下，须重新预览；改了参数时，提交前比对预览所用的参数，不同则不提交、撤下报告并提示重新预览。
- 版式中的数字（跳过行数、表头行）键入时可以暂时为空，离开字段仍为空时才取缺省值（0 / 1），原来清空即写入缺省值（"1" 改成 "2" 会变成 "12"）。
- 报表结果的请求不重试（`retry: false`，原来的 ProTable 也不重试）；服务端的违规与表单的 JSON 错误合在页面顶部的同一个提示中（testid `report-error` 不变）。
- 存档的内容哈希：原来悬停显示全文，改为 `title` 加复制按钮；"仅存档"的说明用 `Tooltip`，触发器是按钮（键盘可达）。
- 上传：拖放区在上传前按导入的扩展名检查（`FileUpload` 的 `accept`），不符的文件不上传并在框下提示（原来拖放不检查，由服务端拒绝）；上传失败仍以提示条显示。
- 评审后的修正（各有测试）：存档中核对结果经 context 传给单元格，列定义不随结果重建（原来重建时单元格重新挂载，"核对"按钮失去焦点）；
  `theme.test.ts` 加查 `success` 文字在 `card` 上的对比度；换文件时清除"已保存的映射"的选择，以新名称保存后选中新名称；导入报告切换"显示"时回到第 1 页；
  上传后拖放区的名称为"<文件名> — 点击或拖放文件以替换"。
- e2e：`support.ts` 新增 `confirmWith(page, 按钮)`（以自己的按钮确认，如"签发""导入"）；Radix 菜单不随悬停打开，导出改为点击。
  `a11y.spec` 另加报表（有结果表、导出菜单、签发确认）、导入记录、导入向导上传前的页面；报表与导入各页以 testid 判断已渲染。

**15c-1 产物大小**（`vite build`，未压缩 / gzip）：之前 JS 3 056.3 kB / 940.5 kB、CSS 79.9 kB / 13.4 kB；之后 JS 3 029.2 kB / 930.2 kB、CSS 83.8 kB / 13.9 kB
（ProComponents 的表单与表格、antd 的 `Steps`、`Upload`、`Segmented`、`Descriptions` 不再被引用；其余 antd 由 15c-2 的页面使用，15d 删除后回落）。

**15c-1 已知问题**
- 待办、单据、审计、访问审查、防篡改、保留、账户安全与示范扩展仍是 antd（15c-2），e2e 中这些页面仍用 `.ant-*`。（15c-2 已解决）
- 有参数的导入在确认提交时若参数已改为无效，问题显示在字段下，但焦点回到"导入"按钮（确认框关闭时还焦点），不在出错的字段上；
  改了参数而未重新预览时，提交被拒并提示，报告撤下（参数表单不报告每次键入，所以不能像映射那样在改动时立即撤下）。

#### 15c-2（3–3.5 天）：其余页面与示范扩展

**要求**
1. **待办与审批**：`TasksPage` 是 `Card` 列表（空状态 `PageState`）；`ApprovalPanel` 用 `Textarea` 加两个按钮，驳回必须填意见，props 不变。
2. **单据**：`DocumentsPage` 用 `DataTable`，展开行用 `renderExpanded`（按钮名称"展开行 / 收起行"由 `DataTable` 给出）；`DocumentDeliveries` 用 `Table` / `Badge` / `Tooltip`；
   `SendDocumentModal` 用 `Dialog`；`DocumentPanel` 的 props 不变；删除 `expandIcon.tsx`。
3. **治理**：审计（`Tabs`、`FilterBar`、远程分页的 `DataTable` 加展开行，按记录筛选时一并列出审批）；访问审查（两个 `DatePicker`、签发确认、签核 `Dialog`）；
   防篡改（`DescriptionList`，哈希带复制按钮；校验后刷新；详情在 `Sheet` 中，标题含 `#` 编号）；保留与导出（`DataTable`；导出表单 react-hook-form，
   数据视图 `Combobox`、时点 `DateTimePicker`、"附报表 PDF"的 `Checkbox`）；删除 `AccessibleSelect.tsx`。
4. **账户安全**：由 `ACCOUNT_SECTIONS` 声明的各节组成；两步验证一节是 `@jabiz/ui` 的 auth 积木 `MfaSettings`（后台与示范门户共用）；保留 16g 的会话一节。
5. 上述 7 条路由加 `handle: JABIZ_UI`；扩展的路由由 `extension/registry.ts` 统一加上。
6. **示范扩展**改用 `@jabiz/ui`，`extension-lint.mjs` 取消豁免。
7. e2e：`audit`、`documents`、`integrity`、`retention`、`extension` 不再用 `.ant-*`；`a11y.spec` 中待办、审计、安全设置改用 testid，并新增单据（展开的发送记录、发送对话框）、
   访问审查（签发确认、签核对话框）、防篡改的校验详情、导入记录的详情 `Sheet`。

**15c-2 状态**：☑ 已完成（分支 `1.2/phase-15c2-admin-pages`，PR 待建）。
`pnpm lint`、`typecheck`、`test`（94 个文件、690 个用例）、`build`、`check:api`、`ext:check`、`app:check ../backend/app/portal` 通过；
e2e 对打包的应用（同 CI 的 `e2e` 作业）44 个用例全部通过；`./gradlew :app:check` 通过（含前端构建与 `platformCheck`）。

**15c-2 与计划的出入**
- 发送单据的地址用 `TagsInput` 而不是 `Combobox`：原来的 antd `Select mode="tags"` 可以填多个、也可以填单据之外的地址，`Combobox` 只能单选且不能键入新值。
  单据中的地址预填，移除的地址以按钮列出、一键加回；分号与空格分隔的多个地址（原来的 `tokenSeparators`）由页面拆开。
- 保留页的导出：`Combobox` 每选一项即加入下方的已选列表（`Badge`，各带移除按钮），因为要选多个数据视图；至少一个（新文案）。报表的签发日是两个 `DatePicker`，
  两端都可以不填（原来的 `RangePicker` 一旦使用两端必填）。
- 单据页不分页（原来也是 `pagination={false}`，取最近 200 条）：`GET /api/documents/runs` 没有 `offset`，计划中的"远程分页"需要后端改动，不在本阶段。
- 访问审查：期间是"首日 / 末日"两个 `DatePicker`（新文案），首日改到末日之后时末日随之移动，末日不能早于首日；签发前先确认（新文案：时点与"签发后不能撤回"）；
  测试 id `access-review-sign` 现在是打开签核对话框的按钮，提交按钮是 `access-review-sign-submit`；意见必填的提示在提交时显示，并显示已输入的字数（原来的 `showCount`）。
- 审计：筛选是 `FilterBar`（时间区间可只填一端，原来两端必填）；地址中的筛选值作为初值显示在筛选栏中；每页 20 / 50 / 100，缺省 50（与原来相同）。
- `MfaSettings` 不用 TanStack Query（`@jabiz/ui` 不依赖它），与 `SessionList` 一样以 `useState` / `useEffect` 读状态；三个调用（状态、开始、确认）缺省走 `/api/auth/mfa*`，可经属性替换；
  绑定完成后自己再读一次状态并调用 `onEnrolled`。状态文案移到命名空间 `auth`（`mfa.on` / `off` / `recoveryLeft`，三语）；
  后台的 `mfa.enrolled` / `notEnrolled` / `recoveryLeft` 与门户的 `account.mfaOn` / `mfaOff` 删除；门户的节标题随之改用平台的说法（"两步验证"、"2 段階認証"）。
- `ACCOUNT_SECTIONS` 的每项是 `{ name, title(t), Content }`；每节的标题是 `<h2>`，节以它命名（`aria-labelledby`）。
- 扩展路由的标记：`registry.ts` 新增 `extensionRoutes(extension)`，给顶层路由加 `handle.ui`（保留扩展自己的 `handle` 中的其他键；外壳按任一匹配的路由判断，所以子路由不必加）。
  `extension-lint.mjs` 删除 `ANT_DESIGN_EXEMPT`，`extensionRulesFor` 保留（`ext.mjs` 用它），对任何扩展返回同一套规则。
- 示范扩展：入库记录的链接放在页头的操作区（按钮样式）；筛选是 `role="search"` 的表单，加"查询"按钮（Enter 照常提交）；数量在前端检查必填且 ≥ 1（原来 `InputNumber` 的 `min`），
  新增文案 `stock.search` / `required` / `atLeastOne`（三语）；页面根元素带 `UI_SCOPE`（15d 前自己写的元素也要 preflight，见扩展指南）。
- 删除不再使用的文案 `app.expandRow` / `collapseRow`（`DataTable` 的展开按钮用命名空间 `ui` 的同名文案）。
- 防篡改：校验记录与问题表在浏览器中分页（20 / 50 条，与原来相同）；"立即校验"后刷新记录并在 `Sheet` 中打开这次校验（原来是抽屉）。
- e2e：`a11y.spec` 的循环不再检查 `.ant-spin-spinning` 与 `.ant-result-*`（循环中已没有 antd 页面，`pageRendered` 判断 `PageState`）；安全设置另等会话列表出现。
  新增的检查自己准备数据：经 API 下单并签发确认书（单据页），以一个仓库不存在的 CSV 经 `POST /api/imports/commerce.stock/commit` 留下一条被拒的导入记录（详情 `Sheet`）；
  访问审查每次运行会签发一份访问权限报表（测试只增不删数据，可重复运行）。

**15c-2 评审后的修正**（同一分支，各有测试）
- 审计的两个页签切换后保留各自的筛选与页码（Radix 的 `TabsContent` 默认卸载隐藏的页签；页签第一次显示后以 `forceMount` 保留并隐藏，仍是第一次显示时才查询）。
- 门户的"两步验证"一节标题与 `MfaSettings` 的状态句用同一说法（三语，门户文案的测试比对平台的 `auth` 文案）。
- 安全设置页删除无用的 `['auth','mfa']` 失效（没有别处读这个键）。`MfaSettings` 新增 `refreshKey`（改变即重读状态）；在别处（另一个标签页、设备）完成的绑定
  没有通知到达浏览器，页面再次打开或调用方改变 `refreshKey` 时才显示（写在属性说明中）。重读失败时只显示错误，不再显示旧的"未开启"状态和绑定表单。
- 示范扩展：清空筛选框（手动或输入框的清除按钮）即重新查询全部仓库（原来 antd 的 `allowClear`）。
- 发送单据："发送"一并取走已键入、尚未成为标签的地址（一次点击即可发送）；没有任何地址时不再禁用按钮，而是把光标放到地址框。
- 防篡改的问题表以这次校验命名（"校验 #n"），不再以"问题"一列命名。
- `a11y.spec`：单据页等到有数据行（签发确认书移到循环之前）；访问审查与防篡改的表等到不再忙碌；循环中每页都断言没有错误提示（`[data-sonner-toast][data-type="error"]`），
  接口失败时不再被空表当作已渲染。

**15c-2 产物大小**（`vite build`，未压缩 / gzip）：之前 JS 3 047.7 kB / 935.8 kB、CSS 84.0 kB / 13.9 kB；之后 JS 1 572.7 kB / 484.1 kB、CSS 84.1 kB / 13.9 kB。
页面不再引用 ProComponents 与 antd 的组件，只剩外壳中的 `ConfigProvider`、`App` 与语言包，其余都被摇树去掉，已低于 15a 之前（2 651.0 kB / 819.2 kB）；
`chunkSizeWarningLimit: 3000` 留给 15d 与依赖一起处理。

**15c-2 已知问题**
- antd、ProComponents、icons、cssinjs 与 React 19 补丁仍在依赖与外壳中（`App.tsx` 的 provider、`main.tsx`、`index.css` 的层 `antd` 与 `.ant-tag` 规则），由 15d 删除；
  路由的 `handle: JABIZ_UI` 现在标在全部页面上，15d 连同开关一起去掉。（15d 已解决）
- preflight 仍是作用域的（`.jabiz-ui`）：扩展自己写的元素要放进 `UI_SCOPE` 容器才有重置（15d 改为全局）。（15d 已解决）
- 账户设置中的邮件订阅与语言仍未加入（按确认不放进 15c），由单独的小项按 `ACCOUNT_SECTIONS` 加节。
- e2e 中仍有为 antd 两字按钮写的 `/查\s*询/` 一类名称（15d 收紧）。（15d 已解决）

### 15d 删除 antd（2–2.5 天）

依据：决策 D22、D34；12 §1、§9、§11、§12；15c-1、15c-2 的出入与已知问题。目标：平台前端不再依赖 Ant Design；preflight 改为全局；
e2e 与 a11y 不再按 `.ant-*` 找元素，并由 lint 守住；文档改写。**无后端改动，无新表、无迁移，无新依赖**（只删依赖）。

**确认**：2026-10-13，待确认项全部按缺省（15d 后保留 `UI_SCOPE` 的导出与扩展 lint 的 `NO_ANT_DESIGN`，平台前端也用同一条；preflight 改为全局、不给应用 SPA 留作用域版本；
收紧 e2e 中 `/查\s*询/` 一类名称；`dayjs` 不删）。

**要求**
1. 依赖：`frontend/package.json` 与 lockfile 删除 `antd`、`@ant-design/pro-components`、`@ant-design/icons`、`@ant-design/cssinjs`、`@ant-design/v5-patch-for-react-19`；`dayjs` 保留。
2. 外壳：`main.tsx` 删除 React 19 补丁；`App.tsx` 删除 `StyleProvider`、`ConfigProvider`、antd 的 `App` 与语言包、`ACCESSIBLE_THEME`、`JABIZ_UI`（`appRoutes` 仍导出）；
   `AppLayout` 删除 `isJabizPage` 与内容区的亮色固定；`extension/registry.ts` 的 `extensionRoutes` 随标记删除。
3. 样式：`index.css` 的层为 `theme, base, components, utilities`，删除 `.ant-tag` 规则；`theme.css` 全局引入 `tailwindcss/preflight.css`，`dark` 变体与 `color-scheme`
   不再排除 `.light`；删除作用域 preflight 的脚本、生成的 CSS 与测试；`UI_SCOPE` 保留导出，是没有样式的类名。
4. 删除只做重新导出的文件，页面与测试（含 `vi.mock`）改为引用 `@jabiz/client` / `@jabiz/ui`。
5. 防回退：平台前端的 eslint 以与扩展同一条 `NO_ANT_DESIGN` 禁止 antd 与 `@ant-design/*`；e2e 的 eslint 拒绝含 `.ant-` 的字符串与模板；e2e 的按钮名称改为精确的文字。
6. 记录产物大小；文档（12、`guide/admin-extension.md`、功能清单、CLAUDE.md §2、README、00、08、17）。

**15d 状态**：☑ 已完成（分支 `1.2/phase-15d-remove-antd`，PR 待建）。
`pnpm lint`、`typecheck`、`test`（95 个文件、711 个用例，评审修正之后）、`build`、`check:api`、`ext:check`、`app:check ../backend/app/portal` 通过，示范门户自己的 `lint`、`typecheck`、`test` 通过；
e2e 对打包的应用（同 CI 的 `e2e` 作业，新的数据库）44 个用例全部通过，在同一数据库上再运行一次也全部通过；`./gradlew check` 通过（含前端构建与 `platformCheck`）。

**15d 与计划的出入**
- 只做重新导出的文件实为 13 个：计划的 11 个之外还有 `api/client.ts` 与 `meta/decimal.ts`，一并删除。原来分别 mock 几个重新导出模块的测试，
  改为一个 `vi.mock('@jabiz/client', importOriginal)`，保留其余导出、只替换用到的函数。
- `UI_SCOPE` 不只保留导出：组件与页面上近 300 处用法一并去掉（shadcn 组件回到上游的写法），它只剩一个带 `@deprecated` 的常量；`app-shell` 测试中查作用域类的用例删除。
- `theme.css` 在 `base` 层另给 `body` 背景与文字（token），并在 `:root` / `.dark` 上设 `color-scheme`：暗色外观下页面以外的画布（整页截图中侧栏下方、滚动越界处）原来是白的。
  减少动画的规则改为作用于全部元素（原来只作用于 `.jabiz-ui`）。
- `chunkSizeWarningLimit` 没有删除，而是由 3 000 降到 1 500 kB：后台是一个 1 316 kB 的块（不分块），删除后每次构建都会出现 Vite 500 kB 的提示；1 500 kB 在体积重新明显增长时才提示。
- 评审后的修正（同一分支，各有测试）：外壳内容区 `text-sm`（见下）；`MarkdownView` 在全局 preflight 下没有样式，`@jabiz/ui` 新增 `styles/markdown.css`
  （`.markdown-view` 内的标题、列表、链接、代码、引用与表格，层 `components`，只用 token，不加 `@tailwindcss/typography`）；退订页去掉内联样式，改用工具类；
  `theme.test.ts` 另查 `:root` 的 `color-scheme: light` 与 `body` 的背景与文字 token；`AdminPage` 的过时注释与 `className={'…'}` 的残留。
- 测试的 `setup.ts` 删除只为 antd 准备的 `getComputedStyle` 包装（没有它全部测试照常通过，也没有 jsdom 的"未实现"提示）；`matchMedia` 等桩照留。
- `App.test.tsx` 改为检查哪些路由不需要登录（登录与邮件链接），其余页面都在登录后的外壳内；`AppLayout.test.tsx` 改为断言暗色时外壳内没有 `.light`；
  `a11y.spec` 改为断言页面上没有 `.light`。
- 门户与示范扩展的截图对比（删除前后，亮、暗两种外观，Playwright 整页截图，像素比较）：门户的登录、注册、订单、下单、账户页只有数据不同（订单号、时间、用户名）。
  后台：14px 原来来自 antd 的 `App` 包裹层（`.ant-app`），不是 `body`；删除后没有写字号的文字变成浏览器缺省的 16px（报表目录中报表的名称、安全设置中两步验证的状态句与会话列表的设备名）。
  评审后外壳的内容区加上 `text-sm`（平台页面与扩展的路由仍是 14px；登录与邮件链接页、门户与应用 SPA 是 16px），这些页面回到 15c 的字号，只因行高从 antd 的 1.5715 变为
  Tailwind `text-sm` 的 1.43 而矮几个像素（报表目录 9 px、安全设置 3–6 px）；其余页面（列表、流程、待办、库存概览、防篡改）只有 1 px 以内的偏移与数据差异；
  暗色外观下长页面在视口以下的画布由白变暗。
  应用 SPA 合并 15d 后请自查依赖浏览器默认样式的元素（`guide/app-spa.md`）。

**15d 产物大小**（`vite build`，未压缩 / gzip）：之前 JS 1 584.4 kB / 487.1 kB、CSS 84.3 kB / 14.0 kB；之后 JS 1 316.1 kB / 401.4 kB、CSS 83.0 kB / 14.2 kB（评审后加上 Markdown 的样式；之前为 81.2 kB / 13.8 kB）
（15a 之前：JS 2 651.0 kB / 819.2 kB、CSS 0.3 kB）。

**验收标准**（15d）
- [x] `frontend/package.json` 中没有 antd 系依赖，React 19 补丁已删除；lint 禁止今后再引用（平台前端、两个包与扩展同一条规则，有测试）。
- [x] e2e 与 a11y 不再使用 `.ant-*`，并由 lint 守住（有测试）；按钮名称是精确的文字。
- [x] 12、`guide/admin-extension.md`、功能清单改写完毕；CLAUDE.md §2、README、00、08、17 已同步（另有 `guide/app-spa.md`）。
- [x] 前端全部检查与 `./gradlew check` 通过；产物大小已记录，低于 15a 之前。

**15d 已知问题**
- 后台仍是一个 JS 块（1 316 kB），没有按路由分块。
- 账户设置中的邮件订阅与语言仍未加入（15c 起的未完成项）。

## 阶段 16：应用所需的通用能力（由 QuizBuks 提出，线 1.2）

决策 D35–D39；来源：`1.2/quizbuks` 的 `docs/quizbuks/01-requirements-analysis.md` 第 3 节（G1–G12）。

| 子阶段 | 内容 | 决策 | 预估 | 依赖 |
|---|---|---|---|---|
| 16a | 事务邮件（☑ 已完成） | D35 | 3–4 天 | — |
| 16b | 登录入口、自助注册、邮箱验证、找回密码、`SignInGuard`、登录记录带来源（16b-1 ☑ 已完成；16b-2 ☑ 已完成） | D36 | 6–8 天 | 16a |
| 16c | 应用 SPA 的接入：`@jabiz/client` 按入口的会话与页面积木；`jabizApp` 支持多个应用 SPA 与 PWA（manifest、Service Worker、内容安全策略）；邮件链接与 OIDC 回调按入口（分 16c-1 / 16c-2；16c-1 ☑ 已完成（#129）；16c-2 ☑ 已完成，PR 待创建） | D34、D43 | 5.5–6.5 天 | 15a、16b、16m（16c-2） |
| 16m | 本人改密码与按入口的会话设置（QuizBuks Q2 平台缺口 1、2；计划已确认；☑ 已完成，PR 待创建） | D43 | 1–1.5 天 | 16b |
| 16d | 入站 Webhook（先实现 Stripe 签名）（☑ 已完成，PR 待创建） | D37 | 3.5–4 天 | — |
| 16e | 外部服务声明与异步外部作业（分 16e-1 / 16e-2；16e-1 ☑ 已完成；16e-2 ☑ 已完成，PR 待建） | D38 | 4.5–6 天 | — |
| 16f | OIDC 自动开户（Google、Apple）。要求：有了自助关联外部身份后，接管可预占的账号（10 §15.7）也须删除其 `SecUserIdentity` 关联（分 16f-1 / 16f-2；计划已确认；16f-1 ☑ 已完成，PR 待创建；16f-2（Apple）推后） | D39 | 5–6 天（16f-1 3–3.5 天） | 16b、16g |
| 16g | 会话列表与吊销（计划已确认；☑ 已完成，PR 待创建） | D12（实现说明） | 1–2 天（实际 2–2.5 天） | 16b |
| 16k | 定时任务逐项独立事务（`JobDefinition.forEach`、`HoldLock` 的最长等待、`BUSY`）；D42（☑ 已完成，PR 待建） | D42 | 2.5–3 天 | — |
| 16h | 账本维度接受身份与引用字段（QuizBuks 以用户编号为维度）；✅ 已完成 | D24 | 0.5 天 | — |
| 16i | 业务参数的四眼修改：受控的参数只经 `CONTROL_CHANGE_*` 修改；✅ 已完成 | D40 | 1 天 | — |
| 16j | 应用的快照路径设置生效（`jabizApp` 的 `openApiSnapshot` / `publicQueriesSnapshot`）；✅ 已完成 | — | 0.5 天 | — |
| 16l | 内部流程只允许系统身份（D41，0.5 天）：`internal()` / `entryOnly()` / `subProcessOnly()`；✅ 已完成 | D41 | 0.5 天 | — |
| 16n | 内容显示积木进入 @jabiz/ui（QuizBuks 页面阶段 PG-1；2026-10-14 确认）：`MarkdownView`、`FilePreview` 移入 `@jabiz/ui`，`@jabiz/admin` 照旧导出；✅ 已完成（PR 待建） | D20、D22、D34 | 1 天 | 15d |
| 16o | 取锁前在进程内排队（准入）与流程入口限流（QuizBuks Q10a 的 R3；Q5 平台缺口 13、15）：热门命名锁的等待者不占数据库连接，过载时快速失败；2026-10-16 确认（A-1–A-12 全按建议）；✅ 已完成（PR 待建） | D45 | 3.5–4.5 天 | 14o、16k |
| 16p | 降低 `LEDGER_POST` 与每个流程的平台开销（QuizBuks Q10a 的 R2，Q5 平台缺口 14 与"平台通用开销"）：同样的保证、更少的语句（`HoldLock` 一条语句、合并校验读取、时态插入不先读、引用检查复用本事务的读写、一次提交的写入合成一条、按已知版本更新、事务内写缓冲）；分 16p-1 / 16p-2；16p-1 ✅ 已合并（#165），16p-2 ✅ 已实施（待合并，`1.2/phase-16p2-write-buffer`） | D46（已确认 2026-10-16） | 10–12 天（16p-1 6.5–7.5、16p-2 3.5–4.5） | 16o |
| 16q | Q10b 安全审查的平台修正：Spring Boot 4.0.8（reactor-netty 1.3.7，CVE-2026-47874）、登录类接口按地址限流、口令哈希并发上限、`FilePolicy.privateMetadata()`；2026-10-17 确认（S-1、S-2 按建议）；✅ 已实施（分支 `1.2/phase-16q-security`，PR 待建） | D47 | 2.5–3.5 天 | 16o |
| 16r | 受保护授权的四眼（建立期、首个管理员退役）、会计年度的时区 `jabiz.fiscal-year-zone`、`privateMetadata()` 的文件用随机编号；2026-10-17 确认；✅ 已实施（分支 `1.2/phase-16r-controls`，PR 待建） | D48 | 3–4 天 | 16q |
| 16s | 收件偏好按登录入口列出、模板显示名、邮件语言的读取与询问、`MailPreferences` 积木（QuizBuks Q7 平台缺口 P1，Q7-13 选 A；2026-10-18 确认）；✅ 已实施（分支 `1.2/phase-16s-mail-preferences`，PR 待建） | D49 | 1–1.5 天 | 16a、16c |
| 16t | 外部作业的文件与输入上限（QuizBuks Q8 平台缺口 P1–P3，A-13 选 A；2026-10-18 确认）：按类型的输入上限（至多 1 MiB）、文件输入（按请求人的读取权限）、文件输出（经上传流水线以请求人登记）；✅ 已实施（分支 `1.2/phase-16t-external-job-files`，PR 待建） | D50 | 3–4 天 | 16e |
| 16u | 受保护变更的审批权限 `security.protected-change.decide`、按可配置的管理员权限计管理员（QuizBuks Q7a 发现，2026-10-18 确认）；时间参数限于 PostgreSQL 的范围、`Combobox` 加载状态的无障碍；✅ 已实施（分支 `1.2/phase-16u-protected-grant-roles`，PR 待建） | D51 | 1–1.5 天 | 16r |
| 16v | 外部作业的剩余风险写明、取消的结局 `onCancelled` 与平台步骤 `CancelExternalJob`、按入口的退订页（积木 `MailUnsubscribe`）、暗色占位文字的对比度、`@jabiz/ui/testing(/playwright)`、存档 `GeneratedFile` / `DocumentRun` 的保留（16v-1，✅ 已实施，分支 `1.2/phase-16v1-job-outcomes`，PR 待建）；按业务参数暂停作业类型 `enabledBy`（16v-2，✅ 已实施，分支 `1.2/phase-16v2-job-gate`，PR 待建）；流式结果暂不做（V-1）；2026-10-19 确认 | D52 | 4–5.5 天 | 16t、16u |

**其余工作的顺序**（2026-10-13 确认）：
- 前端线：15c-1 → 15c-2 → 15d。
- 安全线：16g → 16f-1（自动开户、Google、本人关联、接管时删除关联）。
- 16f-2（Apple）推后：暂无 Apple 开发者账号，用真实的 Services ID 核对后再做。→ 在 17j 实施（决策 D67）。

**待办**
- [ ] 16f-2（Apple 登录）：取得 Apple 开发者账号后，用真实的 Services ID 核对后实现。→ 改为阶段 17j（决策 D67）。
- [x] 后台账户安全页加 `<LinkedIdentities/>`：15c-2 合入后作为 `ACCOUNT_SECTIONS` 的一节 `identities`（会话之后，只在后台入口提供了身份提供方时显示），在 16f-1 的分支上完成。
- [x] Reactor Netty 1.3.1 受 CVE-2026-47874 影响（HTTP/1.1 管道化导致内存耗尽，1.3.7 修复）；2026-10-13 决定暂不升级，16q 随 Spring Boot 4.0.8 升级。
- [ ] 平台缺口（Q10b，16q 不做）：`sys_generated_file` 与 `sys_document_run` 不能声明 `RetentionPolicy`。二者只追加、本来就不能删，只是不出现在到期报表中（21 §3），不影响上线；以后补上。

### 16a 事务邮件（3–4 天）

现状：邮件只有待办通知（`TASK_NOTIFY`，`AFTER_COMMIT` 进程内重试）与单据发送；`NotificationSender` 只发纯文本；`sys_notification` 必须关联待办；
没有 Markdown 渲染库；`SecUser` 没有语言字段；一次性令牌的工具 `SingleUseSecrets` 是 `security` 包内私有的。

**要求**
1. **模板** `MailTemplate`（core）：`MailTemplate.define(名称, t -> t.category(TRANSACTIONAL | NOTIFICATION).param("…")….token("verify", Duration))`；
   名称规则同事件名。标题与正文在消息 `mail.<名>.subject` / `mail.<名>.body`（应用所选的每种语言）；正文 Markdown，可用占位符：声明的参数、令牌、内置的 `{baseUrl}`、`{unsubscribeUrl}`（仅 NOTIFICATION）。
2. **渲染**（core，`MailRenderer`）：以 commonmark-java 把正文渲染为 HTML（转义原始 HTML、清理链接），参数在渲染后代入——HTML 部分按 HTML 转义，纯文本部分原样；标题为纯文本、去换行、截断 300。
3. **步骤** `SendMail.of(模板, 收件人函数, 参数函数)` / `SendMail.when(…)`（runtime，平台 I/O 步骤，模式同 `PublishEvent` / `CreateTask`）：
   收件人为用户（取其邮箱与语言）或地址加语言；在流程事务内写 `sys_mail_message`（遮蔽 `@Sensitive` 的参数），并 `PublishEvent("jabiz.mail.queued", {messageId})`。
   用户没有邮箱时登记违规 `MAIL_NO_ADDRESS`（流程可用 `when` 跳过）。`problems()` 检查模板存在、参数名与声明一致。
4. **投递**：平台消费者 `jabiz.mail` → 系统流程 `MAIL_SEND`：已有 `SENT` 尝试则跳过；`jabiz.mail.enabled=false` 或收件人已退订（NOTIFICATION）→ 记 `SKIPPED`；
   否则生成令牌（阻塞步骤取随机数，只存 SHA-256，同一消息的旧令牌作废）→ 渲染 → 经 `NotificationSender.send(MailMessage)` 发送（`MailMessage` 增加 `htmlBody`，
   `SmtpNotificationSender` 发送 multipart/alternative）→ 记 `SENT`。发送失败：在**独立事务**中记 `FAILED`（同 `OutboxDeliverer.recordFailure` 的做法）后使流程失败，
   由 Outbox 的退避重试（D14）重发。SMTP 设连接 / 读写超时（缺省 10 秒）。
5. **令牌的使用**：`MailTokens.consume(用途, 令牌)`（平台 I/O 步骤）：按哈希查找、检查用途、未过期、是该消息最新的令牌、未用过（`sys_mail_token_use` 主键保证只用一次），
   返回收件用户与地址；失败统一为 422 `TOKEN_INVALID`。供 D36 的验证邮箱与找回密码使用。
6. **语言**：`SecUser.locale`（可选，平台语言之一，用户可在账户设置中修改）；缺省为平台缺省语言。
7. **退订**：`SecUserMailPreference`（时态，用户 × 模板 → 是否接收）；NOTIFICATION 邮件带签名的退订链接（`JwtService` 新类型 `jabiz-unsub+jwt`，用户 + 模板，无过期）；
   `POST /api/auth/mail/unsubscribe`（匿名，令牌即凭证，幂等）；后台账户设置中可查看与修改订阅（`@jabiz/client` 提供接口，页面在 15c 或 16c 加入）。
8. **查询**：`sys_mail_message` 为平台实体 `MailMessage`（数据视图只读，权限 `mail.read`，`processOnlyWrites()`），附最近一次尝试的结果；场景回放可在快照中看到。
9. **示范**：`backend/app` 的一个流程（订单发货）给客户发 NOTIFICATION 邮件，带消息三语。
10. 不迁移 `TASK_NOTIFY` 与单据发送（行为不变）；以后另议。

**表与迁移**（`db/jabiz/V31__mail.sql`，并加入 `PlatformSchemaMigration.PLATFORM_TABLES`）：
`sec_user_version` 加 `locale varchar(10)`；`sys_mail_message`（只追加；消息号、模板、类别、收件用户、地址、语言、遮蔽后的参数 `jsonb`、`process_seq_id`、时间）；
`sys_mail_attempt`（只追加；主键（消息号, 次序），`SENT` / `FAILED` / `SKIPPED`、错误、时间）；`sys_mail_token`（只追加；主键 `token_hash char(64)`，消息号、用途、用户、地址、签发与过期时间）；
`sys_mail_token_use`（只追加；主键 `token_hash`，使用时间、`process_seq_id`）；`sec_user_mail_preference_version`（时态，唯一（用户, 模板））。全部 `jabiz_protect_append_only`，均有主键（D27 封存）。

**改动**：core `com.jabiz.mail`（`MailTemplate`、`MailCategory`、`MailRenderer`、占位符检查）；runtime `com.jabiz.runtime.mail`（`SendMail`、`MailProcesses`（`MAIL_SEND`、消费者）、
`MailTokens`、`MailChecks`（模板与消息、启用时的发送器，合并现有 `task/MailChecks` 的内容）、`MailEntities`、`MailUnsubscribeController`）；`task/MailMessage` 与 `SmtpNotificationSender`（HTML 部分）；
`security/SingleUseSecrets` 改为公开的工具类（移到 `com.jabiz.runtime.security.secret`）；`SecurityEntities`（`locale`、`SecUserMailPreference`）；`JwtService`（退订令牌类型）；
`runtime/build.gradle.kts`（`org.commonmark:commonmark`）；平台消息三语（`MAIL_NO_ADDRESS`、`TOKEN_INVALID`、实体与字段名）；设计 18 §5.6（新）、10、功能清单 §7。

**测试**
- core：模板声明的校验（名称、重复参数、令牌用途）；渲染（Markdown → HTML、原始 HTML 被转义、`javascript:` 链接被清理、参数在 HTML 中转义、纯文本部分）；占位符与声明的一致性（多余 / 缺少）。
- runtime 单元：`MailChecks`（缺消息的语言、未声明的占位符、启用而无发送器）。
- 集成（GreenMail，`backend/app`）：`MailIT`——流程提交后投递一次、主题与正文按收件人语言、HTML 与纯文本两部分；流程回滚则无消息无邮件；
  邮件关闭时记 `SKIPPED` 且不发送；首次发送失败记 `FAILED`、Outbox 重试后 `SENT`、不重复发送；令牌只存哈希（库中查不到原文）、重发后旧令牌无效、令牌只能用一次、过期无效、用途不符无效；
  退订后 NOTIFICATION 记 `SKIPPED`、TRANSACTIONAL 照发；退订令牌被篡改即拒绝；`sys_mail_*` 表上没有执行过 UPDATE / DELETE。
- 场景回放：示范流程的场景，快照中含邮件消息（`SKIPPED`，测试中邮件关闭）。
- `PlatformSchemaMigrationTest`、启动检查、ArchUnit 照常通过；OpenAPI 快照更新（退订接口）与 `pnpm gen:api`。

**风险**：投递流程在事务中调用 SMTP，慢服务器会占用连接（以超时与 `jabiz.events.delivery.batch-size` 控制，记录在 18 §5.6）；
commonmark 的 HTML 输出在各邮件客户端中的样式（只用基本元素，不做模板样式）。

**验收标准**
- [x] 应用以 `MailTemplate` Bean 与消息声明模板，流程中 `SendMail` 发出；缺消息、占位符不符在启动时报告（`MailChecks`，`MailChecksTest`）。
- [x] 邮件经 Outbox 投递：回滚不发、失败重试、已发送不重发；关闭时 `SKIPPED`（`MailIT`、`MailDisabledIT`、场景 `commerce/order_shipped_mail`）。
- [x] 一次性令牌只在发送时生成，库中只有哈希；只能用一次、过期与重发后失效（`MailIT`）。
- [x] 按收件人语言渲染；NOTIFICATION 可经签名链接退订，TRANSACTIONAL 不可（`MailIT`、`JwtServiceTest`）。
- [x] 示范应用有一个可运行的例子（`ORDER_SHIP` 的发货通知）；`./gradlew check` 通过。

**实现说明与偏离**（设计见 18 §5.6）
- 尝试记在 `sys_mail_attempt`（按本计划），而不是 D35 第 2 条所说的 `sys_notification_attempt`（后者的外键指向待办通知）；状态 `SENT` / `FAILED` / `SKIPPED`，
  `detail` 列放错误或跳过原因（`MAIL_DISABLED`、`UNSUBSCRIBED`）。已有 `SENT` **或 `SKIPPED`** 的消息不再处理。
- 令牌的声明是模板的 `.token(用途, 有效期)`（本计划的写法），即 D35 第 3 条的 `MailParam.oneTimeToken(用途, 有效期)`；占位符名即用途。
- "该消息最新的令牌"扩大为"同一收件人（用户，无用户时为地址）同一用途的最新令牌"（`issue_seq`）：重试与重发（D36 的"重新发送验证邮件"是新消息）都使旧令牌失效。
  失败的尝试中生成的令牌随投递事务回滚、从未入库。
- 消息号与尝试号为 `varchar(36)`（同 `sys_notification`，平台实体的生成键是文本）；参数存为 JSON 文本 `text`（同 `sys_task_version.title_params`），
  而不是 `jsonb`：实体的文本字段不能写入 `jsonb` 列，为此新增语义类型不值得。
- "附最近一次尝试的结果"：实体不能连接其他表，因此尝试是另一个只读平台实体 `MailAttempt`（`attempt_id` 为其键，另有主键（消息, 次序）），按 `messageId` 筛选的最新一行即状态。
- 记录 `FAILED` 用新增的 `StorageEngine.inNewTransaction`（`PROPAGATION_REQUIRES_NEW`）：失败发生在投递流程内部，而 `OutboxDeliverer.recordFailure` 在流程之外。
- commonmark 0.30.0 加在 core（`MailRenderer` 是纯 Java，属于核心层），而不是计划中的 `runtime/build.gradle.kts`；core 仍不依赖 Spring、Reactor、R2DBC。
- 通知（NOTIFICATION）只能发给用户：退订按用户与模板记录，发给裸地址时 `SendMail` 报错（编程错误，500）。参数名与令牌用途不含下划线（`[a-z][A-Za-z0-9]*`）。
- 账户设置的接口：`GET` / `POST /api/auth/mail/preferences`、`POST /api/auth/account/locale`（流程 `SEC_MAIL_PREFERENCE_SET`、`SEC_USER_SET_LOCALE`，
  权限 `auth.mail-preference`、`auth.account` 不授予角色，只能本人运行）；`SEC_USER_CREATE` 可带 `locale`。前端页面与 `@jabiz/client` 的封装留给 15c / 16c，
  本阶段只更新 OpenAPI 快照与生成的类型。
- 示范：新增客户主数据 `Customer`（管理员维护，可选 `userId`；应用迁移 `V15__customers.sql`），`ORDER_SHIP` 给其中有账号且有邮箱的客户发
  `commerce.order-shipped`；收件人不来自下单输入。
- 评审后的修正：参数原样保存并以此渲染（秘密参数在启动检查或以 `MAIL_PARAM_SECRET` 拒绝，超过 16 KiB 以 `MAIL_PARAMS_TOO_LARGE` 拒绝）；令牌在发送前、
  `SENT` 在发送后各自独立提交，之后的失败不会重发；SMTP 超时在发送器 Bean 创建时设置；通用后台增加退订页 `/mail/unsubscribe`（`MailUnsubscribePage`）；
  `MailAttempt` 的数据视图改为只读，投递日志不进审计（21 §1）；主题按码点截断；控制器共用 `ActingUser`。

**已知问题**
- 投递在事务中调用 SMTP：慢服务器会占用连接直到 `jabiz.mail.timeout`（缺省 10 秒）；`OutboxDeliverer` 依次处理各消费者，慢的邮件服务器会推迟其他消费者的投递
  （本阶段不改投递器）。令牌、`SENT`、`FAILED` 的独立事务各需另一个连接（连接池耗尽时会等待）。
- 至少一次：服务器收下了邮件却报告失败时会再发一次，前一封中的令牌已被取代；投递在 `SENT` 之后失败（提交失败）则不会重发。
- 发送失败且重试用尽时，这次未发出的令牌已入库，收件人此前邮件中的同用途令牌因此失效（需重新发送）。
- 退订链接无过期，轮换 `JABIZ_JWT_SECRET` 会使已发出的退订链接失效（用户仍可在账户设置中退订）。
- 退订接口匿名且未单独限流（每次只校验签名并至多写一条偏好）。
- 待办通知（`TASK_NOTIFY`）与单据发送不迁移（本计划第 10 条），仍是纯文本、进程内重试。

### 16b 登录入口、自助注册、邮箱验证、找回密码、`SignInGuard`、登录记录带来源（6–8 天，分 16b-1 / 16b-2 两个 PR）

决策 D36（含 G4）；依赖 16a（D35）。比阶段表中的 5–7 天多约 1 天：下面"实施细则"补了 D36 未写明、但必须做的几处（加入与重置时的账号预占、验证随邮箱改变而失效、不区分大小写的唯一性）。

现状（`1.2/platform`）
- **登录**：`AuthController` 的 `POST /api/auth/login`（`LoginRequest(userName, password)`）执行 `SPONSOR_SIGN_IN`：按 `userName` 查用户 → 读最新登录记录 → `AuthenticationStep`（BCrypt，名字不存在也比对哑哈希）→ `accessSteps`（角色分配、角色、权限，`Rbac.access`，无角色即 `NO_ROLE`）→ 二次验证 → `LoginRecordStep`；除 `SUCCESS` 外一律 401 `LOGIN_FAILED`。`SPONSOR_MFA_VERIFY`、`SPONSOR_OIDC_SIGN_IN` 共用 `accessSteps`，入口过滤与 `SignInGuard` 只需加在一处。
- **令牌**：访问令牌声明 `sub`、`tenant`、`roles`、`perms`、`mfa_at`、`data_from`、`data_to`；按 `typ` 区分访问令牌、挑战令牌（`jabiz-mfa+jwt`）、退订令牌（`jabiz-unsub+jwt`），`verify()` 只接受访问令牌。
- **刷新**：`RefreshTokenStore.rotate` + `RbacService.currentActor` 重读启用、锁定、角色与二次验证要求；`sec_refresh_token` 有 `mfa_at`、`identity_id`；`revokeUser` 已有。
- **身份对象**：`Actor`、`RequestContext` 有 `mfaAt`、`dataPeriod`，没有入口与邮箱验证状态。
- **step-up**：流程 `requiresMfa`、数据视图 `writeRequiresMfa`（只管写），在六个入口调用 `MfaPolicy.require`（`ProcessController`、`DatasetController`、`EntityController`、`ResolveEntityHandler`、`ImportAccess`、`RevertService`），系统身份与场景回放不查。
- **匿名接口**：`SecurityConfig.PUBLIC`；只有 `/api/public/**` 有按地址限流（`TokenBucketLimiter`）；客户端地址取连接地址或 Spring `forward-headers-strategy` 改写后的地址，没有"可信代理"；登录接口无限流。
- **用户**：`SecUser.email` 可选、**不唯一**；`locale`（16a）；没有验证时间；`passwordHash` 可空（只用 OIDC）。时态唯一检查（D6）区分大小写。
- **登录记录**：没有来源信息。**16a 的邮件部件**：`MailTemplate.token`、`SendMail`、`MailTokens.consume`（只认同一收件人同一用途的最新令牌）、`ActingUser`；链接只有全局 `{baseUrl}`。最新平台迁移 V31；示范应用 V15（`Customer.userId`）。
- **前端**：登录不传 `entry`（15a 后在 `packages/client`）。

#### 实施细则（D36 未写明之处的处理；写入 D36 的实现说明）

1. `SignInGuard` 是 core 的同步接口，所需的应用数据由它声明 `loads()`（数据视图 + 存用户编号的字段），平台预读后传入；多个守卫全部放行才放行，守卫抛异常即拒绝（fail closed）。
2. 只在密码正确之后才区分：守卫拒绝答 403 `SIGN_IN_REFUSED`，入口要求已验证而未验证答 403 `EMAIL_NOT_VERIFIED`（请求者已证明持有密码，不泄露账号存在）；入口不接受其角色仍答 401 `LOGIN_FAILED`（记 `NO_ROLE` 与入口）。
3. 刷新时守卫拒绝：不写登录记录（刷新不是流程），记日志与指标 `jabiz.auth.refresh.refused`，吊销该令牌族。
4. 新增 `verifiedEmail` 与 `emailVerifiedAt`（都 `processOnly`，只由验证类流程写）；"已验证" = `lower(verifiedEmail) = lower(email)`，管理员改邮箱即自动失效。
5. 证明邮箱所有权的三处都写验证字段：验证邮箱、找回密码的确认、"你已有账号"邮件的加入链接。
6. **账号预占**：已有账号**未验证**时，加入链接必须同时设置新密码并吊销全部令牌族；已验证的账号只追加角色。注册请求中的密码从不用于已有账号。
7. 不新增"待验证"状态：未验证即待验证，由入口的 `require-verified-email` 决定能否登录。
8. 数据视图的 `requiresVerifiedEmail()` 同二次验证只管写；读取的限制以后另议。
9. 缺省入口 `admin` 总是存在：未配置时接受全部角色，显式配置则以配置为准；请求不带 `entry` 即 `admin`，现有后台前端无需改动。
10. 新建 `ClientAddresses`（登录记录与公开接口限流共用），按 `jabiz.security.trusted-proxies` 取地址；与 `server.forward-headers-strategy` 同时配置时启动检查报错（避免转发头被处理两次而可伪造）；不配置时保持现有行为。
11. 不区分大小写的唯一：core `UniqueConstraint` 增加 `ignoreCase`，时态唯一检查按 `lower` 取锁与查找，索引建在 `lower(email)` 上；迁移遇到已有重复即明确失败，须先由管理员处理。
12. 自助注册的 `userName` 取邮箱小写，已被占用时加 `-` 与 6 位随机字符；按标识登录先精确匹配用户名，再按**已验证**的邮箱（不区分大小写）匹配。
13. 邮件链接为 `{baseUrl}/auth/<页>?entry=<入口>&token=<令牌>`，由通用后台的落地页处理（同 16a 的退订页），完成后跳到入口配置的 `app-path`；应用 SPA 自己的页面在 16c。

#### 16b-1 登录入口、令牌入口、`SignInGuard`、`requiresVerifiedEmail`、登录记录带来源（3–4 天）

改动所有登录的关键路径，单独评审并证明后台行为不变；不需要邮件。

**要求**
1. **入口配置** `jabiz.security.entries.<名>`（名字 `[a-z][a-z0-9-]{0,39}`）：`accepted-roles`（角色码，`*` 为全部）、`self-registration`（缺省否）、`registration-roles`、`require-verified-email`（缺省否）、`app-path`（缺省 `/`）。缺省入口见细则 9。启动检查 `SECURITY` 一次报告全部问题（名字非法、注册角色不在接受的角色中、允许注册却无注册角色、`app-path` 格式）；邮件未启用而允许注册、角色码不存在为告警。
2. **登录带入口**：`LoginRequest.entry`（可选，缺省 `admin`），`userName` 也可填已验证的邮箱；未知入口 401。`accessSteps` 先按入口过滤角色分配与角色再算权限，因此权限、`mfaRequired`、数据期限都只来自该入口接受的角色。
3. **令牌**：访问令牌加 `entry`、`email_verified`（旧令牌无 `entry` 视为 `admin`）；挑战令牌加 `entry`，`SPONSOR_MFA_VERIFY` 的入口取自挑战令牌而非请求；`Actor`、`RequestContext` 加 `entry`、`emailVerified`（保留旧构造器）；`/api/auth/me` 加 `entry`、`email`、`emailVerified`。
4. **刷新**：`sec_refresh_token.entry` 随族沿用；请求的入口与令牌不符即 401 且不消费；`currentActor` 按入口过滤、重读 `emailVerified` 并调用守卫。
5. **`SignInGuard`**（core）：`check(SignInAttempt)` + `loads()`；`SignInAttempt` 含用户、入口、过滤后的角色、`emailVerified`、因素（密码 / OIDC / TOTP / 刷新）、时间、预读数据。平台步骤 `SignInGuardStep` 放在角色检查之后、签发之前（三条登录路径与二次验证步骤都经过），刷新也调用。拒绝：`REFUSED`，写登录记录，不计失败。
6. **`requiresVerifiedEmail()`**：流程与数据视图（只管写）声明；`VerifiedEmailPolicy` 与 `MfaPolicy` 放在同样六个入口，403 `EMAIL_NOT_VERIFIED`；流程目录公开该要求；场景回放、子流程、事件消费者不查。
7. **邮箱**：`SecUser.email` 非空时不区分大小写唯一；新增 `emailVerifiedAt`、`verifiedEmail`（本 PR 尚无写入者）；入口要求已验证时未验证者登录为 `EMAIL_NOT_VERIFIED`（写记录、不计失败、403）；按已验证邮箱登录见细则 12。
8. **`LoginOutcome`** 增加 `REFUSED`、`EMAIL_NOT_VERIFIED`、`PASSWORD_RESET`（后者清零并解锁，供 16b-2）。
9. **登录记录带来源**：`entry`、`clientIp`、`userAgent`（截断 256、去控制字符）；`ClientAddresses` 只在连接来自可信代理时读 `X-Forwarded-For`，从右向左跳过可信地址取第一个不可信地址；格式错误的头忽略；`PublicAccessWebFilter` 改用它。
10. **OIDC**：`start` 可带 `entry`，存入 `sec_oidc_state.entry`，回调用存下的值。
11. 文档：10（令牌声明表、新 §15）、15 §6、07、D36 实现说明、CLAUDE.md 第 4 节。

**表与迁移**（`db/jabiz/V32__sign_in_entries.sql`，只加列与索引，不建新表）：`sec_user_version` 加 `email_verified_at`、`verified_email`，索引 `lower(email)`（非空），遇到已有不区分大小写的重复即 `RAISE EXCEPTION`；`sec_login_record_version` 加 `entry`、`client_ip`、`user_agent`；`sec_refresh_token`、`sec_oidc_state` 加 `entry`（旧行为空，读作 `admin`）。`MetaModelConsistencyChecker` 认可表达式索引。

**改动**：core（`SignInGuard` 等、`LoginOutcome`、`LoginAttemptPolicy`、`UniqueConstraint.ignoreCase`、流程与数据视图的声明、`RequestContext`、错误码与三语消息）；runtime security（`SignInEntries`、`ClientAddresses`、`SignInGuards` / `SignInGuardStep`、`VerifiedEmailPolicy`、`JwtService`、`RefreshTokenStore`、`RbacService`、`Rbac`、`AuthController`、`MfaController`、`OidcController`、`OidcStateStore`、`SecurityEntities`、`SecurityConfig`）；登录流程与 `LoginRecordStep`、`Actor`、认证过滤器、开发用请求头（`admin`）、`TemporalStore.checkUnique`、六个入口、`MetaModelController`、`ProblemStatuses`、`PublicAccessWebFilter`。前端不改代码，只更新 OpenAPI 快照与生成的类型。

**测试**
- 单元：`LoginAttemptPolicyTest`（新结果不计数，`PASSWORD_RESET` 清零解锁）；`SignInEntriesTest`（缺省、覆盖、错误一次报全）；`ClientAddressesTest`（不可信连接伪造 XFF 无效、可信链取最右侧不可信地址、全链可信取最左、格式错误、IPv6、CIDR 边界、与 `forward-headers-strategy` 同配报错）；`JwtServiceTest`（新声明往返、旧令牌为 `admin`、挑战令牌的入口、其他类型冒充访问令牌被拒、篡改入口签名失败）；`RbacTest`（按入口过滤权限、`mfaRequired`、数据期限）；不区分大小写唯一；`VerifiedEmailPolicyTest`。
- 集成（`backend/app`，本地 PostgreSQL；`SignInEntryIT`、`ClientAddressIT`）：
  - 后台不变：不带入口的登录、刷新、MFA、OIDC 与现在相同（`SignInIT`、`MfaIT`、`OidcIT` 原样通过）。
  - 入口隔离：兼有 `ADMIN` 与 `CUSTOMER` 的用户登录 `portal`，令牌只有 `CUSTOMER` 的权限、后台流程 403；只有 `ADMIN` 的用户登录 `portal` 得 401 并记 `NO_ROLE`；刷新保持入口，入口不符 401 且不消费；`portal` 的挑战只换得 `portal` 会话；OIDC 回调用 state 中的入口；`requireMfa` 角色只在接受它的入口要求二次验证。
  - 守卫：拒绝 403 并记 `REFUSED`，反复拒绝不锁定；封禁后下一次刷新 401 并吊销族；守卫异常即拒绝；`loads()` 的数据到达守卫。
  - 验证邮箱：未验证者在流程 API、数据视图写、实体 API、导入四处 403；系统身份与场景回放照常；入口要求已验证时拒绝登录、失败计数不变；`A@x.com` 与 `a@x.com` 冲突，并发只成功一个。
  - 来源：未配置可信代理时伪造 XFF 无效；可信代理链取正确地址；UA 截断；公开接口限流按同一地址。
  - 加列的表上没有 UPDATE / DELETE；OpenAPI 快照更新。
- 前端：`LoginPage.test.tsx`、`e2e/login.spec.ts`、`mfa.spec.ts` 不改即通过。

**风险**：`RequestContext` / `Actor` 构造处多（保留旧构造器）；守卫预读限为按用户编号的等值查询且有上限；已有重复邮箱时迁移中止（升级说明写明）；入口过滤改变 `mfaRequired` 的含义（有意，写入 10 §15）；升级前签发的令牌在有效期内按 `admin` 处理。

**验收标准**
- [x] 不带 `entry` 的登录、刷新、MFA、OIDC 行为不变，后台前端不改即可用。
- [x] 访问令牌带 `entry` 与 `email_verified`，只含该入口接受角色的权限；刷新保持入口，不符即拒且不消费；挑战与 OIDC 的入口不能被请求改写。
- [x] `SignInGuard` 在三条登录路径与刷新时调用；拒绝写记录、不计失败；异常即拒绝。
- [x] `requiresVerifiedEmail` 在各入口返回 403 `EMAIL_NOT_VERIFIED` 并在目录中可见；入口可要求已验证才能登录。
- [x] 邮箱不区分大小写唯一；已有重复时迁移明确失败。
- [x] 登录记录带 `entry`、`clientIp`、`userAgent`；转发头只在来自可信代理时采用。
- [x] 配置问题一次报全；`./gradlew :core:check :runtime:check :app:check` 通过；OpenAPI 快照与生成的类型已更新。

**完成情况（分支 `1.2/phase-16b1-sign-in-entries`）**：迁移 `V32__sign_in_entries.sql`；测试 `SignInEntryIT`（19）、`ClientAddressIT`（3）、`OidcEntryIT`（3），
runtime `SignInEntriesTest`、`ClientAddressesTest`、`SignInGuardsTest`，`JwtServiceTest` / `RbacTest` / core 测试补充；`SignInIT`、`MfaIT`、`OidcIT` 未改动即通过。
与计划的出入（都很小）：
- 数据视图的声明写作 `policy(p -> p.requiresVerifiedEmail())`，目录字段为 `writeRequiresVerifiedEmail`（与 `writeRequiresMfa` 对应）；`VerifiedEmailPolicy` 是无状态的静态检查（只读令牌声明），六个入口无需注入新 Bean。
- 守卫的测试夹具借用 `SecUserIdentity`（伪提供方 `it-blocked` / `it-guard-fails`）作为预读数据，示范应用的 `Customer.blocked` 守卫在 16b-2。
- 不区分大小写的查找新增 core `QueryPredicate.EqIgnoreCase`（`lower(列) = lower(:值)`；模板不支持）。
- OIDC 的入口以 `POST /api/auth/oidc/{id}/start?entry=…` 给出；挑战验证与 OIDC 回调的请求体中的 `entry` 一律忽略。
- Spring Security 防火墙拒绝含控制字符的请求头值：读取 `User-Agent` / `X-Forwarded-For` 时捕获并忽略（登录照常，不记 UA），否则登录会 500。
- 前端只改了一个 Vitest 夹具（`RowActions.test.tsx` 的流程目录项补 `requiresVerifiedEmail`，`Required<…>` 类型要求），业务代码未改。
- 代码评审后的修正（10 §15.5–§15.6）：转发头只解析走到的段、可带端口；不区分大小写的唯一检查由数据库 `lower()` 折叠（锁键与比较一致）；
  step-up 对守卫拒绝与未验证地址答 403（同登录）并记录地址与 UA；空白入口即 `admin`；刷新时已用过的令牌先于过期、闲置与入口判为重用；按名字登录不再查邮箱；
  `MetaModelConsistencyChecker` 精确匹配 `lower(列)`；`RefreshTokenStore.revokeSession` 合并为一个方法。

**已知问题**：升级前签发的访问令牌在有效期内按 `admin`、`email_verified=false` 处理；守卫在刷新时才再次生效（访问令牌到期前仍可用）；
按邮箱登录在名字不匹配时多一次查询（响应时间略有差别）；已有重复邮箱的库升级时迁移中止，须先由管理员处理。

#### 16b-2 自助注册、邮箱验证、找回密码、示范（3–4 天）

新增匿名写入接口，单独做安全审查。

**要求**
1. **平台邮件模板**（`TRANSACTIONAL`，三语）：`jabiz.auth.verify-email`（令牌 `verify`，缺省 24 小时）、`jabiz.auth.account-exists`（令牌 `join`，24 小时）、`jabiz.auth.password-reset`（令牌 `reset`，缺省 1 小时）；链接见细则 13。
2. **注册** `POST /api/auth/register {entry, email, password, displayName?, locale?}` → `SPONSOR_SIGN_UP`：入口不存在或不允许注册 403 `SIGN_UP_DISABLED`；格式与密码长度先校验；按 `lower(email)` 查用户；**两种情况都计算 BCrypt**；未被使用 → 建用户、授予注册角色、发验证邮件；已被使用 → 不建用户、不用提交的密码、给已有用户发"你已有账号"（禁用的不发）。两种情况都答 **202，状态、响应头、正文完全相同**。
3. **加入** `POST /api/auth/join {token, password?}` → `SPONSOR_SIGN_UP_JOIN`：消费 `join` 令牌，地址须等于用户当前邮箱；从该邮件的参数读出入口，追加其注册角色；写验证字段；原先未验证时必须设新密码并吊销全部令牌族（细则 6）。204。
4. **验证邮箱** `POST /api/auth/verify-email {token}`（匿名）→ `SPONSOR_EMAIL_VERIFY`；重发：匿名 `POST /api/auth/verify-email/resend {email, entry}`（只对未验证用户发，始终 202），已登录 `POST /api/auth/account/verify-email`。新邮件使旧令牌作废。
5. **找回密码** `POST /api/auth/password-reset/request {email, entry?}`（始终 202，只对启用的用户发信）；`confirm {token, password}`：消费令牌、地址等于当前邮箱、设密码（只用 OIDC 的用户也可）、写验证字段、吊销全部令牌族、写登录记录 `PASSWORD_RESET`（清零并解锁）。204，不自动登录。
6. **限流**：按 `ClientAddresses` 得出的地址与小写邮箱，超限 429 `RATE_LIMITED` 带 `Retry-After`；缺省每地址每小时 20 次、每邮箱每小时 3 次；对存在与不存在的邮箱一致。
7. 以上接口加入 `SecurityConfig.PUBLIC`（`/api/auth/account/verify-email` 需登录）；`GET /api/auth/entries/{name}`（匿名）返回 `selfRegistration`、`requireVerifiedEmail`、`appPath`。
8. **通用后台页面**：`/auth/verify-email`、`/auth/join`（未验证时要求新密码）、`/auth/password-reset`（申请与确认），登录页加"忘记密码"；三语，Vitest。用 `@jabiz/ui` 组件（15a 已合入时）。注册表单在 16c。
9. **示范**（`backend/app`）：入口 `portal`（接受并授予 `CUSTOMER`，允许注册，要求已验证）；应用迁移 `V16__customer_blocked.sql`；`PortalSignInGuard`（`blocked` 的客户被拒）；流程 `PORTAL_ORDER_PLACE`（`requiresVerifiedEmail()`，客户取自调用者而非输入，子流程调用 `ORDER_PLACE`）。

**改动**：runtime security（`SignUpController`、五个流程与 `AuthMailTemplates`、`SignUpRateLimits`、平台步骤 `LoadUserByEmail` 与 `MailMessageParams`、`RefreshTokenStore` 的吊销原因、错误码 `SIGN_UP_DISABLED`、三语消息）；前端三个页面与登录页链接；app 的入口配置、守卫、流程、消息、V16；文档 10 §15、D36 实现说明、07、功能清单（删去"不做自助注册"）、扩展指南。平台无新迁移。

**测试**（GreenMail，参照 `MailIT`；`SignUpIT`、`PasswordResetIT`、`PortalIT`）
- **不可枚举**：新邮箱与已有邮箱的注册响应逐字节相同，只是邮件不同；重发与找回对未知邮箱同样 202 且不发信；两条注册路径都经过哈希步骤；未验证的邮箱不能用于登录（同未知名字）。
- **令牌**：`verify` 令牌用于 reset / join 得 422 `TOKEN_INVALID`；访问令牌、挑战令牌当作邮件令牌无效；二次使用、过期、重发后的旧令牌、发信后邮箱被改都无效；库中查不到令牌原文。
- **流程**：注册后有注册角色、未验证、`portal` 拒绝登录；验证后可登录、令牌 `email_verified=true`、可运行 `PORTAL_ORDER_PLACE`；已有账号注册不追加角色，点击加入链接后才追加；`admin` 入口注册 403。
- **账号预占**：攻击者先以受害人邮箱注册，受害人注册后加入时须设新密码，完成后攻击者的密码失效、会话被吊销。
- **找回密码**：确认后旧刷新令牌 401、锁定解除、记录 `PASSWORD_RESET`；禁用用户收不到信；只用 OIDC 的用户可设密码。
- **限流**：超限 429，存在与不存在的邮箱一致；伪造 XFF 不能绕过。
- **守卫示范**：被封禁的客户登录 `portal` 得 403；封禁后下一次刷新失败。
- 涉及的表上没有 UPDATE / DELETE；OpenAPI 快照更新；场景 `security/sign_up.yml`、`commerce/portal_order.yml`；前端页面的 Vitest。

**风险**：匿名注册每次计算 BCrypt，可被用来耗 CPU（靠限流与线程池上限；限流按实例，同 15 的已知限制）；邮件关闭时注册的用户无法验证（启动告警）；找回密码的申请两种情况仍有极小的耗时差（多写一条邮件消息），记为已知限制；与 15b 改同一批前端文件，合并顺序需协调。

**验收标准**
- [x] 允许注册的入口可以注册；新旧邮箱响应完全相同；已有账号只有点击邮件链接后才追加角色，未验证的已有账号须同时设新密码。
- [x] 验证令牌只能用一次，过期、被取代、用途不符、邮箱已改都无效；验证后令牌带 `email_verified`。
- [x] 找回密码不泄露邮箱是否存在；确认后吊销全部令牌族、写登录记录、解除锁定。
- [x] 注册、重发、找回按地址与邮箱限流，伪造转发头不能绕过。
- [x] 示范 `portal` 的注册、验证、登录与下单可运行，被封禁的客户被拒。
- [x] 通用后台有验证、加入、找回密码页面与"忘记密码"链接；`./gradlew check` 与前端检查通过；D36、10、07、功能清单已更新。

**完成情况（分支 `1.2/phase-16b2-self-registration`）**：平台迁移 `V33__registered_email.sql`（评审后新增，只加列），示范应用 `V16__customer_blocked.sql`；
测试 `SignUpIT`（17）、`PasswordResetIT`（9）、`PortalIT`（4），runtime `SignUpRateLimitsTest`（4）、`SignUpProcessesTest`（3）、`SignInEntriesTest`、`MailChecksTest`、
`ScenarioParserTest` 补充，core `MailTemplateTest` 补充；场景 `security/sign_up.yml`、`commerce/portal_order.yml`；前端 `AuthPages.test.tsx`（13）、
`LoginPage.test.tsx` 与 `registry.test.ts` 各补一条。`./gradlew check` 与 `pnpm lint typecheck test check:api` 通过。

**评审后的修订**（安全评审 S1–S3、加固与代码评审 R1–R10，10 §15.7 与 D36 实现说明已同步）：
- S1 账号接管：找回密码与"你已有账号"只发给**可信的邮箱**（已验证，或可预占的账号的）；管理员设置或修改的邮箱从不可信（`registeredEmail` 只由注册写入），
  由本人登录后验证。重置不删除、不绕过二次验证（下次登录照常要求）。预占保护只用于**可预占的账号**（自助注册、从未验证、仍在注册邮箱）；加入其他账号只追加角色，密码不变。
  与评审意见的出入：加入其他账号时"你已有账号"本身就只发给可信的邮箱（否则改了别人邮箱的人可借加入链接把邮箱标为已验证、再找回密码）；可预占的账号经重置被接管时仍删除二次验证（同加入，评审 c）。
- S2 验证链接：可预占的账号验证时要当前密码或新密码（新密码即接管，吊销原因 `CLAIM`，新错误码 `PASSWORD_INCORRECT`）；匿名的重发只发给可预占的账号。
  验证页不再打开即提交：点击后先以试运行 `POST /api/auth/verify-email/check` 从令牌问清是否需要密码。
- S3 后台入口：示范配置 `jabiz.security.entries.admin.accepted-roles=${JABIZ_ADMIN_ROLES:ADMIN}`；任何入口允许注册时 `admin` 接受 `*` 或注册角色为启动错误。
  测试配置让后台接受全部角色并关闭门户的注册（各 IT 以自己的角色登录后台），注册相关的 IT 与场景自己打开注册并限定后台角色；CI 的 e2e 以 `JABIZ_ADMIN_ROLES=*`、
  `JABIZ_PORTAL_SELF_REGISTRATION=false` 运行。场景新增 `properties`（回放上下文的配置）。
- 加固：令牌用途改为 `jabiz.verify` / `jabiz.join` / `jabiz.reset`（core 允许令牌用途与占位符带一段命名空间），应用的模板使用 `jabiz.` 前缀为启动错误；
  落地页读出令牌后用 `history.replaceState` 去掉它，打开期间 `<meta name="referrer" content="no-referrer">`。
- R1 OpenAPI 标明 202 / 204；R2 并发注册只吞邮箱的唯一冲突并重试一次（后到者的用户收到"你已有账号"），有并发 IT；R3 `SIGN_UP_DISABLED` 一律 422，被拒的加入不消费令牌（IT）；
  R4 找回密码的二次验证用例；R5 加入与重置先检查链接再计算哈希；R6 加入页只把密码的问题放在密码栏下；R7 验证页失败后可重试；
  R8 客户端地址都取自同一计数器，限流在测试中使用可推进的时间（`FixedTimeLimits`），哈希的断言按提交的密码而非全局计数；R9 `EmailRequest.entry` 的说明；
  R10 `DictionaryRegistryIT` 的缓存竞争以种子港口字典上的通知作栅栏（单独提交）。

与计划的出入（都很小）：
- 流程是七个：找回密码的申请与确认各一个，验证另有试运行的 `check`，匿名与已登录的重发共用 `SPONSOR_EMAIL_VERIFY_SEND`。
- 平台有一个新迁移（V33，只加列），计划为"平台无新迁移"。
- 链接在用户已禁用时也无效（同地址已改）；加入时入口须仍允许注册，注册角色须存在且启用，否则 422 `SIGN_UP_DISABLED`（对任何邮箱相同）。
- 注册、重发、找回先检查请求的全部值再限流与运行流程；202 带 `Content-Length: 0`（openapi-fetch 据此不解析正文）。限流每类请求分开计数，使用链接也按地址限流。
- `HashPasswordStep` 与 `RevokeSessionsStep` 的元数据加可选条件 `when`；新的阻塞步骤 `CurrentPasswordStep`；`TokenBucketLimiter` 与 `SignUpRateLimits` 带时钟的构造器公开（测试）。
- 场景回放：步骤操作人的 `id` 可引用变量，操作人可声明 `mfa: true`，场景可带 `properties`，07 §3.1 已写明。
- `Customer.blocked` 可为空（空即未封禁）；另建 `user_id` 部分索引供守卫预读。
- `SignInEntryIT`、`OidcEntryIT` 用名为 `portal` 的测试入口，补了属性覆盖其注册设置；`PlatformCheckIT` 断言预期的一条警告（`CUSTOMER` 角色在空库中不存在）。示范的 `app-path` 为 `/`。
- 登录页的外框抽到 `components/SignInFrame.tsx`；`/auth`、`/mail` 加入扩展不能占用的平台路径。

**已知问题**：限流在内存中、按实例计数；找回密码与重发的两种情况仍有极小的耗时差（多写一条邮件消息），注册的新邮箱一方多写用户与角色分配；
邮件关闭时注册的用户无法验证（启动告警）；被接管的预占者在此之前签发的访问令牌在有效期内仍可用（同 10 §2）；用户名即小写邮箱，未验证的用户也能以它登录到不要求验证的入口；
**升级**：之前创建的账号（管理员设置的邮箱）在本人登录并验证邮箱之前不能找回密码、匿名重发也不发信，忘记密码时由管理员重设；
示范的 `CUSTOMER` 角色是数据，需由管理员或演示脚本创建（未创建时注册为 422 `SIGN_UP_DISABLED`，启动告警）；`V33` 与其他并行阶段的平台迁移编号须在合并时协调。
安全复审记下、暂不修改的（10 §15.6）：持有 `security.user.write` 的人可把受害人邮箱改成自己的，受害人若随后登录要求验证，攻击者即得到已验证的邮箱并可找回密码（二次验证保留；计划发送前向本人显示目标地址）；管理员改邮箱时 `verifiedEmail` 不清除，改回以前验证过的地址即重新算作已验证；16f 的自助关联外部身份实现时，接管须同时删除 `SecUserIdentity` 关联（已写入 16f）；`CurrentPasswordStep` 的错误密码只按客户端地址限流。

**16b 修复（分支 `1.2/fix-16b-guard-binding`，QuizBuks Q2 平台缺口 15、16）**：守卫的预读把用户编号一律按 UUID 绑定，预读文本字段时读取失败、所有人在所有入口被拒；
数据视图范围值（`fromContext` 的文本）按原样绑定，与 `uuid` 列（引用时态实体）比较时 500，写入时填入的值同样出错。现在两者都经 `QueryCompiler.fieldValue`
（与查询条件相同的转换：语义类型的规范类型，主键与对时态实体的引用为 UUID；`FieldValueCoercer` 的文本也接受 UUID）：预读以文本给出用户编号，
范围值在 SQL（数据视图与模板）中、写入前（`QueryCompiler.scopeValues`）都转换，转换不了为 400 `INVALID_VALUE`。启动检查新增：固定范围值不符合字段类型、
预读字段放不下用户编号（UUID）→ 错误。测试：`ValueBindingIT`（7，修复前 6 个失败）、`PlatformCheckIT` 补一条，runtime `DatasetRegistryTest` 补一条，core `AccessControlCompilerTest`（2）、`FieldValueCoercerTest` 补充。
复审后另修：`admin` 入口自己允许注册为启动错误（`SignInEntriesTest`）。

**测试修复（分支 `1.2/fix-blockhound-otel`，QuizBuks PR #123 平台缺口 17）**：事件循环结束被采样的 span 时，OpenTelemetry `BatchSpanProcessor$Worker.addSpan`
经容量为 1 的队列唤醒导出线程，与之争锁时 `Unsafe#park`，BlockHound 随机使请求 500（只在测试中；生产没有 BlockHound，这是线程交接而非 I/O）。
`JabizBlockHoundIntegration` 容许该处的等待；回归测试 `TracingUnderBlockHoundTest`（runtime，2，修复前 1 个失败）。应用中的同一容许（`QbBlockHoundIntegration`）可随之删去。

**修复（分支 `1.2/fix-message-bundles-preload`，CI 中 `ImportIT` 偶发 500）**：JDK 的 `ResourceBundle` 缓存只以软引用保存，GC 清掉后
`MessageCatalog.find` 与 Hibernate Validator 的消息插值在事件循环上重新读 jar（BlockHound：`RandomAccessFile#readBytes`，400 变 500；生产中是阻塞读）。
现在 `MessageCatalog` 构造时读入全部语言的全部资源并强引用持有；校验消息由 `PreloadedMessageInterpolator`（`ValidationConfig`，平台语言与 JVM 缺省语言预载，
其他语言按语言或缺省回落，从不懒加载）。测试 JVM 加 `-XX:SoftRefLRUPolicyMSPerMB=0`（每次 GC 清软引用），此类问题每次必现。
测试：core `MessageCatalogTest`、runtime `ValidationMessagesTest`（修复前各 1 个失败）。
同一分支另修 `PipelinedReadResumer` 的竞争：排出的部分请求体到达时交换已写完回答但尚未结束，内容被丢弃而无人再读（负载高时 `PipelinedReadResumerTest` 常失败）；
现在对此类交换在其结束后补一次读取（`PipelinedReadResumerTest` 新增 2 个确定性用例，修复前 1 个失败）。

**不在本阶段**：注册表单与应用 SPA 的页面积木（16c）、OIDC 自动开户（16f）、会话列表（16g）、按 IP 的大致位置、图形验证码。

### 16c 应用 SPA 的接入（5.5–6.5 天，分 16c-1 / 16c-2 两个 PR）

依据：
- 决策 D34 第 4、5 条，D19 第 3 条，D15 第 4 条，D36（含实现说明第 13 条），D28 第 4、6 条，D39；
- 设计 12 §4、§12，17 §3.2，10 §2、§11、§12、§15；
- QuizBuks：`docs/quizbuks/02-design.md` §1 与 §7.1、`plans/Q2-accounts.md` 的平台缺口 1、2、6、20 与待确认 Q2-18（来源 G12）。

依赖 15a、16b（都已合入），以及 16m（见本节末尾，建议先做）。

比阶段表的 3–4 天多 2–3 天，多出的部分是：
- 会话按入口隔离，并支持跨标签页刷新；
- 把后台已有的登录、注册、验证页面改成通用积木，并证明后台行为不变；
- 邮件链接与 OIDC 回调按入口；
- PWA 的构建插件与 Service Worker 及其后端配合；
- 带自己 lockfile 的示范 SPA 与 e2e。

需要新增决策 **D43**（见【待确认 16c-1】），补充 D15、D19、D34、D36，不取代任何决策。

**16c 状态**：☑ 计划已确认（2026-10-12）；16c-1 已合入（#129）；16c-2 已实现（分支 `1.2/phase-16c2-app-spa`，PR 待创建）。
16c-2 与计划的出入（详见 D43 的实现说明（16c-2））：预设是纯 JavaScript（`vite.mjs` + `vite.d.mts`），Service Worker 以 Vite 自己的打包器编译（Vite 8 不再带 esbuild）；
`device` 的刷新令牌另存一份到 IndexedDB 并在锁内从那里读（e2e 发现 Chromium 中 `localStorage` 跨标签页同步滞后会导致重用吊销）；Service Worker 守卫是独立的最先执行的过滤器；
示范门户的"我的订单"为新模板 `commerce.portal_orders`（经按调用者限定的数据视图 `urn:jabiz:dataset:commerce:PortalCustomer`）与可订购商品 `commerce.portal_products`；
门户入口 `session.idle-timeout: 0`、`refresh-token-ttl: P30D`；e2e 中门户的客户不能验证邮箱，下单（`requiresVerifiedEmail()`）只检查提示，订单由管理员代下后在"我的订单"中出现。

**现状（`origin/1.2/platform`，`f943118`）**

1. **`@jabiz/client` 的会话只有一份，也不带入口**
   - `packages/client/src/api/session.ts`：刷新令牌在 `sessionStorage` 的固定键 `jabiz.refreshToken` 中，同源的几个 SPA 共用这个键。
   - `api/client.ts` 刷新时只发 `{refreshToken}`，不带 `entry`：令牌属于其他入口时服务端答 401，客户端随即清掉会话（`session.clear()`）。
   - `auth/AuthContext.tsx`：`signIn` 只发 `{userName, password}`；`AuthState` 没有 `entry`、`email`、`emailVerified`（`/api/auth/me` 已经返回这三项，10 §15.2）。
   - `auth/oidc.ts`：`startProviderSignIn` 不带 `?entry=`；`takeReturnPath` 缺省回到后台的 `/data`；键 `jabiz.oidcReturnTo` / `jabiz.oidcBinder` 也是共用的。
   - step-up 的处理函数是全局的（`setStepUpHandler`），这一点可以沿用。
   - 生成的类型中，`LoginRequest`、`RefreshRequest` 已有可选的 `entry`，`EntryInfo` 已有 `selfRegistration` / `requireVerifiedEmail` / `appPath`。
2. **页面在后台工程里，不在包中**
   - 登录与二次验证（`src/pages/LoginPage.tsx`）、`components/MfaEnrollment.tsx`、`auth/StepUp.tsx`、`components/SignInFrame.tsx`、`pages/OidcCallbackPage.tsx`；
   - 三个邮件落地页（`pages/auth/VerifyEmailPage.tsx`、`JoinPage.tsx`、`PasswordResetPage.tsx`、`link.ts`）。
   - 这些页面都已改用 `@jabiz/ui`、不再依赖 antd，但它们依赖 react-router（`useNavigate`、`useSearchParams`、`Link`）、后台的文案（`src/i18n/resources.ts` 的 `login.*` / `auth.*`）和后台扩展（`homePath`）。
   - 二维码库 `qrcode` 只在后台工程的依赖中。
   - 没有注册表单（16b-2 写明"注册表单在 16c"）。
3. **邮件链接固定指向后台**
   - core 消息 `mail.jabiz.auth.{verify-email,account-exists,password-reset}.body`（三语）写死了 `{baseUrl}/auth/<页>?entry={entry}&token=…`。
   - `AuthMailTemplates` 只有参数 `entry`。
   - 后台落地页（`link.ts`）处理完后跳到入口的 `app-path`。
   - 应用模板只有全局的 `{baseUrl}`，参数一律百分号编码（缺口 20）。
   - QuizBuks 为此把 `jabiz.mail.base-url` 设为 `https://<主机>/admin` 绕行（Q2）。
4. **OIDC 每个提供方只有一个 `redirect-uri`**：`OidcProvider.redirectUri` 同时用于授权地址和换取令牌（`OidcClient`），指向后台的 `/login/oidc`。`start?entry=` 已有，入口记在 `sec_oidc_state.entry`。
5. **SPA 的服务端**
   - `JabizWebProperties.Spa(path, index, contentSecurityPolicy)`。缺省策略 `ADMIN_CONTENT_SECURITY_POLICY` 为 `default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'`。
   - `SpaFallbackFilter` 给前缀下 `/api`、`/actuator` 以外的全部响应加该策略，并把不带扩展名的 GET 改写为 index；它不设缓存头，也不认识 Service Worker。
   - `SecurityConfig` 没有定制响应头，所以 Spring Security 的缺省头（含 `Cache-Control: no-cache, no-store…`）很可能作用于全部静态文件。这一点要在实现的第一步核实。
   - `.webmanifest` 的 `Content-Type` 未核实。
   - `MultiSpaIT` 覆盖了两个 SPA 的回退与 CSP。
6. **构建**（`BootAppPlugin` / `JabizAppExtension`）
   - `spa(path, sourceDir, extension?)` 已支持多个 SPA，以 `VITE_BASE`、`VITE_JABIZ_LANGUAGES`、`VITE_JABIZ_REGION` 构建。
   - 构建输入按平台前端的目录结构写（`packages/**`、`openapi/**`、`scripts/**`）。应用 SPA 经 `link:` 引用平台的两个包时：
     - 那两个包的源码不是它的构建输入，可能用到过时的产物；
     - 平台前端须先 `pnpm install`（被 `link:` 的包从自己的 `node_modules` 解析依赖），插件没有安排这一步。
   - `jabiz-app.properties` 只有语言与区域；`jabiz.web.spa` 须在 `application.yml` 中再写一遍（QuizBuks 现在为 `/admin` 手写了一条）。
7. **`app:check`**（`frontend/scripts/app-check.mjs`）比对的是 `SHARED`（react、react-dom、tailwindcss、@tanstack/react-query、i18next、react-i18next）以及两个包的运行时依赖。它不在 Gradle 构建中自动运行。
8. **示范应用与 CI**
   - 入口 `admin`（`JABIZ_ADMIN_ROLES`，缺省 `ADMIN`）与 `portal`（`CUSTOMER`，允许注册，要求已验证，`app-path: /`）。`application.yml` 的注释写着门户页面在 16c。
   - `jabizApp { spa("/", "../../frontend", extension = "admin-extension") }`。
   - CI 的 e2e 以 `JABIZ_ADMIN_ROLES=*`、`JABIZ_PORTAL_SELF_REGISTRATION=false` 运行，所以 e2e 中不能注册。
9. **会话时长**：`RefreshTokenStore` 每次轮换都从当时起算 `expires = now + ttl`（滑动），闲置窗口是全局的；`/me` 的 `idleTimeoutSeconds` 也是全局的。这是缺口 2，见 16m。
10. **其他**
    - 功能清单（`docs/guide/platform-features.md` 第 416、463 行）写着"不做离线"。
    - 最新决策 D42，最新平台迁移 V37。**本阶段没有迁移**。
11. **QuizBuks 需要的形态**（`02-design.md` §1、§7.1、Q12，Q2 D-Q2-1）
    - 一个 jar 提供三个 SPA：`/` 答题人 PWA（入口 `app`，不要求已验证；≤430px）、`/sponsor/`（入口 `sponsor`，要求已验证）、`/admin/`（通用后台）。
    - App 不闲置锁定、刷新令牌 30 天（缺省 Q12）。
    - Service Worker 只缓存应用外壳与静态资源，不离线缓存数据，不做推送。
    - App 支持中、英、日三种语言，商家后台支持中、英；金额显示为 Kudos（已有 `setAmountUnit`）。
    - QuizBuks 的 OpenAPI 快照在应用目录（`backend/quizbuks/src/test/resources/openapi.json`）。
    - 页面 U-01…U-07、U-10…U-53、U-70、U-71、M-01…M-03 在 16c 之后由应用做。
    - App 在 `/`，所以它的 Service Worker 作用域会覆盖 `/admin/` 与 `/sponsor/`。

#### 设计决定（各项的缺省见文末待确认表）

1. **D43**【待确认 16c-1】新增决策"应用 SPA：按入口的会话、邮件链接与 OIDC 回调、PWA"，内容是下面第 3、5、6、8–11 条，以及 16m 的会话设置。

2. **包的边界**【待确认 16c-2】
   - **`@jabiz/client`**（无界面）：
     - `configureClient({ entry })`，缺省取构建变量 `VITE_JABIZ_ENTRY`；`AuthProvider` 按入口工作。
     - `register()`、`requestPasswordReset()`、`confirmPasswordReset()`、`resendVerification()`。
     - `readMailLink()`：读出入口与令牌，用 `replaceState` 去掉令牌，期间不发 referrer（由 `link.ts` 迁入）。
     - `entryInfo()`、`refreshSession({ force: true })`：验证邮箱后重新取令牌，`email_verified` 才会是真；Q2 已核实这一点。
     - `useOnline()`、`registerServiceWorker()`、`isProblem(error, code)`。
     - 新增 `createApiClient<Paths>()`（见第 7 条）。
   - **`@jabiz/ui` 新增 `src/auth/` 积木**（三语，命名空间 `auth`），都在 `UI_SCOPE` 内，亮、暗两种外观都过 axe：
     - `AuthFrame`：品牌与标题由属性给出，带语言与外观切换；
     - `SignInForm`：密码、二次验证码、绑定三步，身份提供方按钮，"忘记密码 / 注册"链接；处理 403 `EMAIL_NOT_VERIFIED`（附重发）与 `SIGN_IN_REFUSED`；
     - `SignUpForm` + `SignUpSent`：邮箱、密码与确认、显示名、语言；应用的附加字段（如条款同意）经插槽给出；
     - `MailLinkPage`：按路径末段分派到 `VerifyEmailPanel`、`JoinPanel`、`PasswordResetConfirm`；另有 `PasswordResetRequest`；
     - `MfaCodeStep`、`MfaEnrollment`、`StepUpProvider`（均从后台迁入；`qrcode` 随之成为 `@jabiz/ui` 的依赖，`app:check` 会自动比对它）；
     - `OidcButtons`、`OidcCallback`；
     - `ChangePasswordForm`（需要 16m）、`VerifyEmailBanner`、`OfflineBanner`、`PwaUpdatePrompt`。
   - 不新建运行时包，仍是 D34 的两个包。
   - 构建预设放在子路径 `@jabiz/client/vite`（只在 Node 中运行，不进浏览器产物）。

3. **积木不依赖路由**【待确认 16c-3】
   - 积木以回调交出结果（`onSignedIn(path)`、`onNavigate(path)`），令牌与入口从 `window.location` 读。
   - 所以应用 SPA 不必与平台用同一版本的 react-router，`app:check` 不必加 react-router。
   - 后台的页面成为积木外的薄包装（React Router 适配），测试 id 与行为不变。

4. **令牌存放**【待确认 16c-4】
   - 访问令牌仍只在内存中。
   - 刷新令牌的键按入口分开：`jabiz.session.<入口>.refresh`。后台第一次启动时读一次旧键 `jabiz.refreshToken` 并迁移。
   - 存在哪里由入口的 `session.persistence`（16m）决定，客户端启动时从 `GET /api/auth/entries/{name}` 读取：
     - `tab`（缺省，同 D15）放 `sessionStorage`；
     - `device` 放 `localStorage`，PWA 关闭后再打开仍保持登录（QuizBuks 缺省 Q12）。`admin` 入口不能设为 `device`（启动错误）。
   - 刷新经 Web Locks（`navigator.locks`，锁名 `jabiz.refresh.<入口>`）串行；取得锁后先重新读存储，令牌已被其他标签页换新时用新的。否则 `device` 模式下两个标签页并发刷新会被当作重用，整个令牌族被吊销。
   - 刷新与 OIDC 的 `start` 都带 `entry`。`/me` 的入口与配置的入口不符时，清掉会话。
   - 外观与界面语言是用户偏好，同源的各 SPA 有意共用。
   - 另一种做法是刷新令牌放 HttpOnly Cookie（需要 SameSite=Strict、自定义头与 Origin 检查，并改变 D12、D15 的"无 Cookie、无 CSRF"），见待确认表。

5. **邮件链接按入口**（缺口 6、20）【待确认 16c-5】
   - 入口的 `app-path` 的含义改为"该入口前端的根路径"。
   - 平台三封邮件改用内置占位符 `{entryUrl}`，即 `{baseUrl}` 加入口的 `app-path`（以 `/` 结尾）；链接为 `{entryUrl}auth/<页>?entry=…&token=…`。
   - 应用模板可以写 `{entryUrl.<入口>}`，原样插入；入口不存在即启动检查 `MAIL` 报错。
   - 后台的 `/auth/*` 落地页保留，并照常接受任何入口，兼容已发出的链接。
   - 启动检查 `SECURITY`：入口的 `app-path` 不属于任何已配置 SPA 的前缀时告警。
   - 升级说明：QuizBuks 把 `jabiz.mail.base-url` 改回 `https://<主机>`。

6. **OIDC 回调按入口**【待确认 16c-6】
   - `jabiz.security.oidc.providers[i].redirect-uris.<入口>`：绝对的 https 地址，开发可用 localhost；指向该入口 SPA 的 `login/oidc`。
   - 原 `redirect-uri` 即 `admin` 的回调。
   - 没有该入口回调的提供方：`GET /api/auth/oidc/providers?entry=` 不列出它，`start` 答 401。
   - 换取令牌时用 state 中入口对应的回调地址，没有新列。
   - 自动开户本身仍在 16f。

7. **API 类型**【待确认 16c-7】
   - `@jabiz/client` 的 `api` 仍以平台快照生成。
   - 应用以 `createApiClient<Paths>()`（与 `api` 共用 `authFetch`：令牌、刷新、step-up）使用自己快照（如 QuizBuks 的快照）生成的类型。
   - 应用 SPA 的 `gen:api` / `check:api` 在指南中给出写法；流程与模板仍经 `runProcess` / `runQuery`。

8. **Service Worker 的实现**【待确认 16c-8】
   - 平台自己写，不引入 Workbox / vite-plugin-pwa。
   - `@jabiz/client/vite` 的插件 `jabizSpa({ pwa })` 在构建时：
     - 从 Vite 产物生成 `manifest.webmanifest`：`id`、`start_url` 与 `scope` 为 `VITE_BASE`，`display: standalone`，名称、颜色、图标由应用给出；缺少 192 / 512 或 maskable 图标即构建失败；
     - 以 esbuild 编译 `packages/client/src/pwa/sw.ts` 为 `<base>sw.js`，注入预缓存清单、缓存名 `jabiz-shell-<SPA名>-<产物哈希>` 与排除的前缀。
   - 路由判断写成纯函数 `swRoute(url, ctx)`（`packages/client/src/pwa/route.ts`），单独测试。

9. **离线策略**【待确认 16c-9】
   - 只预缓存应用外壳：`index.html`、带哈希的 JS / CSS、图标、字体。预缓存的地址按原地址缓存优先。
   - 本作用域内的页面导航网络优先；离线时回退到缓存的 `index.html`。导航的响应从不写入缓存，所以含令牌的邮件链接、OIDC 回调不会被缓存。
   - 一律不拦截（不调用 `respondWith`）：`/api/**`、`/actuator/**`、同一 jar 中其他 SPA 的前缀（插件以 `VITE_JABIZ_SPA_PREFIXES` 传入；App 在 `/` 时排除 `/admin/`、`/sponsor/`）、跨源请求、非 GET。
   - 没有运行时缓存，没有推送，也不缓存任何接口响应，含公开模板（公开模板走 HTTP 缓存，15 §5）。
   - 激活时只删除自己前缀 `jabiz-shell-<SPA名>-` 的旧缓存：Cache Storage 由同源的所有 SPA 共用。
   - 离线时 `OfflineBanner` 提示；接口的网络失败保留会话（现有行为）。

10. **更新流程**【待确认 16c-10】
    - 新版本安装后进入等待，`PwaUpdatePrompt` 提示"有新版本"。
    - 用户点"刷新"才 `postMessage(SKIP_WAITING)`，`controllerchange` 后重新加载。不自动重新加载：答题中途不应被打断。
    - 撤下 PWA 用 `pwa = REMOVE`：发布一个注销自己并清理自己缓存的 `sw.js`。只是去掉 `sw.js` 不行，404 不会注销已安装的 Service Worker。

11. **服务端配合**【待确认 16c-11、16c-12】
    - `jabiz.web.spa[i]` 增加 `entry` 与 `pwa`（`OFF` / `ON` / `REMOVE`）。
    - 插件把 `spa(...)` 的路径、入口、`pwa` 写入 `jabiz-app.properties`，作为最低优先级的缺省；应用配置中的 `jabiz.web.spa` 仍整体覆盖它。启动检查 `WEB` 报告配置与 jar 中声明的 SPA 不一致（缺前缀、`pwa` 或入口不同），并报告入口不存在。
    - `SpaFallbackFilter`：
      - `index.html`、`sw.js`、`manifest.webmanifest` 设 `Cache-Control: no-cache`；`<前缀>/assets/*` 设 `public, max-age=31536000, immutable`（覆盖 Spring Security 的缺省头）；
      - `.webmanifest` 设 `application/manifest+json`；
      - 带 `Service-Worker: script` 请求头的请求，只有声明了 `pwa` 的 SPA 的 `<前缀>/sw.js` 才回答，其余（含 `/api/**`）一律 404。这是第二道防线：同源上被上传或注入的脚本不能被注册为 Service Worker。
      - 平台从不发送 `Service-Worker-Allowed`，所以 Service Worker 的作用域不能大于它所在的目录。
    - 内容安全策略：平台的缺省策略对所有 SPA 收紧为原值加 `base-uri 'self'; object-src 'none'; form-action 'self'; worker-src 'self'; manifest-src 'self'`。
    - `style-src 'unsafe-inline'` 暂时保留：Radix 的滚动锁与 sonner 会插入 `<style>`，要去掉须先在浏览器中核实。
    - 脚本一律不允许内联（Vite 产物与 Service Worker 的注册都在打包后的文件中）。
    - 只支持同源：不开 CORS；令牌只经 `Authorization` 头，不用 Cookie，所以 CSRF 防护照旧关闭（D12、D15）。若 16c-4 选 Cookie，则另需上面所说的防护。

12. **构建**（`jabizApp`）
    - 写法：`spa("/portal", "portal", entry = "portal", pwa = Pwa.ON)`。
    - 构建变量：`VITE_JABIZ_ENTRY`、`VITE_JABIZ_PWA`、`VITE_JABIZ_SPA_PREFIXES`。
    - `sourceDir` 不是平台前端时：
      - 先安装平台前端（`pnpmInstallPlatformFrontend`，共用 `PnpmLock`，已有同名任务即复用）；
      - 把 `frontend/packages/**` 加入构建输入；
      - 注册 `spaCheck<名>`，即在平台前端中运行 `pnpm app:check <目录>`，它是 `spaBuild` 的前置并挂在 `check` 上。
    - `app:check` 的 `SHARED` 加 `vite`（预设是 Vite 插件）。

13. **示范**【待确认 16c-14、16c-15】
    - `backend/app/portal/`：自己的 `package.json` 与 `pnpm-lock.yaml`，经 `link:` 引用两个包，与 QuizBuks 的 `quizbuks-web` 同一形态。
    - 挂在 `/portal/`，入口 `portal`，`app-path: /portal/`，`pwa = ON`，`persistence: device`。
    - 内容是一个小的客户门户：
      - 登录、注册、邮件链接页、找回密码、二次验证与 step-up、改密码（16m）、我的订单；
      - "下单"调用 `PORTAL_ORDER_PLACE`，未验证时显示 `VerifyEmailBanner`；
      - 离线提示与更新提示。
    - 后台仍在 `/`。
    - `application.yml`：`portal.require-verified-email: ${JABIZ_PORTAL_REQUIRE_VERIFIED_EMAIL:true}`。e2e 设为 false（e2e 中邮件关闭，无法验证）。

#### 16c-1 客户端会话与页面积木（2.5–3 天）

只改前端，后台行为不变。

**要求**
1. `@jabiz/client`：
   - 第 4 条：按入口的会话，`tab` / `device`，Web Locks，旧键迁移，刷新与 OIDC 带入口，`AuthState` 加 `entry`、`email`、`emailVerified` 与 `refreshSession({ force })`；
   - 第 2 条中的无界面函数；
   - `createApiClient<Paths>()`；
   - `takeReturnPath(fallback)` 的缺省由调用方给出，不再写死 `/data`。
2. `@jabiz/ui` 的 `src/auth/` 积木（第 2、3 条）；命名空间 `auth` 三语，应用可以用 `addMessages('auth', …)` 覆盖个别键。【待确认 16c-16】
3. 后台：
   - `LoginPage`、`OidcCallbackPage`、三个落地页、`StepUp`、`SignInFrame`、`MfaEnrollment` 改为积木加路由适配，测试 id 与行为不变；
   - 后台的 `login.*` / `auth.*` 文案移入 `auth` 命名空间；
   - `@jabiz/admin` 照常再导出；
   - `ChangePasswordForm` 放在账户安全页（16m 已合入时）。
4. 文档：12 §4（按入口的会话）与 §12（积木），扩展指南。

**改动**
- `packages/client/src/{api/session.ts, api/client.ts, auth/AuthContext.tsx, auth/oidc.ts, auth/account.ts(新), auth/mailLink.ts(新), index.ts}`；
- `packages/ui/src/auth/*`（新，约 12 个组件）、`packages/ui/src/i18n.ts`、`packages/ui/package.json`（`qrcode`）；
- `src/pages/LoginPage.tsx`、`OidcCallbackPage.tsx`、`pages/auth/*`、`auth/StepUp.tsx`、`components/SignInFrame.tsx`、`components/MfaEnrollment.tsx`、`pages/AccountSecurityPage.tsx`、`i18n/resources.ts`、`lib/index.ts`；
- `pnpm-lock.yaml`。

无后端改动，无迁移。

#### 16c-2 多个应用 SPA、PWA、按入口的链接与回调、示范（3–3.5 天）

依赖 16c-1 与 16m。涉及匿名接口与安全响应头，单独做 `/security-review`。

**要求**：设计决定第 5、6、8–13 条。

**改动**
- **build-logic**：`JabizAppExtension`（`entry`、`pwa`、`Pwa` 枚举）、`BootAppPlugin`（构建变量、平台前端的安装与输入、`spaCheck`、写入 `jabiz-app.properties`）。
- **runtime `web`**：`JabizWebProperties`（`entry`、`pwa`、新的缺省策略、读取 jar 中的声明）、`SpaFallbackFilter`（缓存头、Service Worker 守卫、manifest 类型）、`SpaConfigCheck`。
- **runtime `security`**：`SignInEntries`（`app-path` 与 SPA 的告警）、`OidcProvider` / `OidcProviders` / `OidcClient` / `OidcController`（按入口的回调与筛选）。
- **runtime `mail`**：发送时计算 `{entryUrl}` / `{entryUrl.<入口>}`，`MailChecks` 检查它们。
- **core**：`MailTemplate` / `MailRenderer` 认识这两个内置占位符；`jabiz/messages_{zh,ja,en}.properties` 的三封邮件。
- **前端**：`packages/client/src/pwa/{sw.ts, route.ts, register.ts}`、`packages/client/vite.ts`（`exports` 加 `./vite`）、`scripts/app-check.mjs`（加 `vite`）。
- **示范**：`backend/app/build.gradle.kts`、`application.yml`、`portal/**`。
- **CI**：`frontend` 作业加门户的 `pnpm install` / `lint` / `typecheck` / `test` 与 `app:check`；e2e 设 `JABIZ_PORTAL_REQUIRE_VERIFIED_EMAIL=false`。
- **文档**：
  - D43；12 §4、§7、§12；17 §3.1、§3.2 与新的 §4.1（需登录的应用前端与 PWA）；10 §12、§15.1、§15.7（链接）；18 §5.6（内置占位符）；
  - 功能清单：改为"只缓存应用外壳，不做数据离线"；
  - 新指南 `docs/guide/app-spa.md`（目录结构、`link:`、Tailwind 的 `@source`、预设、入口、类型生成、PWA 图标）；
  - CLAUDE.md 第 4、6 节；ROADMAP。

无迁移；OpenAPI 快照更新（`/providers?entry`）后执行 `pnpm gen:api`。

**测试**
- **Vitest（`@jabiz/client`）**：
  - 键按入口分开，`tab` / `device` 两种存放，旧键迁移；
  - 登录、刷新、OIDC `start` 都带入口，入口不符时清掉会话；
  - Web Locks 下两个"标签页"并发刷新只消费一次（模拟的锁）；
  - 强制刷新后 `emailVerified` 变化；`readMailLink` 去掉令牌、不发 referrer；
  - `createApiClient` 共用刷新与 step-up；
  - `swRoute` 的分类表：`/api`、其他前缀、跨源、非 GET、预缓存、导航、带令牌的导航；
  - `registerServiceWorker` 的更新流程（模拟 `navigator.serviceWorker`）；
  - 缓存清理只删自己的前缀。
- **Vitest（`@jabiz/ui` 积木）**：
  - 每个积木：渲染、键盘、名称与角色，亮、暗外观的 axe；
  - 注册的 202 面板与重发；登录时 403 `EMAIL_NOT_VERIFIED` 显示重发，`SIGN_IN_REFUSED` 只给出通用文案；
  - 落地页（迁入的 `AuthPages.test.tsx` 原样通过）；step-up 同键重发。
- **Vitest（后台）**：`LoginPage.test.tsx`、`AuthPages.test.tsx`、`App.test.tsx` 不改断言即通过。
- **预设**：manifest 的内容；缺少图标时构建失败；`sw.js` 中的预缓存清单只含产物，不含 `/api`；`REMOVE` 模式；`VITE_BASE` 与入口的校验。
- **`app:check`**：`vite` 版本不一致即失败；门户通过检查。
- **runtime 单元**：
  - `SpaFallbackFilterTest`：缓存头；`Service-Worker: script` 只认声明的路径（`/api/x`、未声明 PWA 的 SPA、其他文件都 404）；manifest 的类型；新的缺省策略；
  - `SpaConfigCheckTest`：与 jar 声明不一致、入口未知；
  - `SignInEntriesTest`：`app-path` 不属于任何 SPA 时告警；
  - `OidcProvidersTest`：按入口的回调地址格式；
  - `MailChecksTest`：`{entryUrl.x}` 中 x 未知即报错。
- **集成**（`backend/app`，真实 PostgreSQL）：
  - `MultiSpaIT` 加一个 PWA SPA 的资源：manifest、`sw.js`、带哈希的资源，以及上述响应头；`/` 与 `/admin` 原有用例不变。
  - `SignUpIT` / `PasswordResetIT`：`portal` 的邮件链接为 `{baseUrl}/portal/auth/…`，`admin` 的仍为 `{baseUrl}/auth/…`（GreenMail）；旧形式的链接经后台落地页照常可用。
  - `OidcEntryIT`：`portal` 的授权地址与换取令牌用 `portal` 的回调地址；没有回调的入口不列出该提供方、`start` 401；回调中改写入口无效。
  - `BootAppPlugin` 的单元测试（同 `BootAppPluginSnapshotPathsTest` 的写法）：构建变量、输入、`spaCheck` 的依赖关系。
- **e2e（Playwright，打包的 jar）**：
  - `portal.spec.ts`：管理员经 API 建一个 `CUSTOMER` 客户 → 在 `/portal/` 登录 → 刷新页面仍保持登录（`device`） → 新标签页共享会话、两个标签页同时刷新不被吊销 → 后台 `/` 的会话与门户互不影响；
  - `pwa.spec.ts`：Service Worker 只控制 `/portal/`；离线后打开 `/portal/orders` 显示外壳与离线提示；任何 `/api` 响应都不经 Service Worker（`response.fromServiceWorker()` 为假），`caches` 中没有 `/api` 的条目；更新提示（换 `sw.js` 后出现提示，点击后重新加载）；
  - `a11y.spec.ts`：门户的登录、注册、落地页在亮、暗外观下各查一次；
  - 任何 CSP 违规即失败（现有夹具）；现有 36 个用例照常通过。

**风险**
- **`device` 模式**：刷新令牌留在设备上，XSS 能取走长期有效的令牌。缓解：轮换与重用即吊销、不允许内联脚本、`admin` 入口不能用、只按入口开启；写入 D43。
- **多个标签页的刷新**：靠 Web Locks（Safari 15.4 起支持）；没有它时退回为每个标签页各自的内存会话、不持久化。另外，"复制标签页"会复制 `sessionStorage`，这是现有问题，记为已知限制。
- **Service Worker 的缺陷不易收回**：靠网络优先的导航与 `no-cache` 的 `sw.js`，以及 `REMOVE` 模式。
- **共用的 Cache Storage**：清理只认自己的前缀。
- **`style-src 'unsafe-inline'`**：暂留；`connect-src` 由 `default-src` 收住。
- **Spring Security 的缺省头会盖住缓存头**：实现第一步核实。
- **构建**：门户多一次 `pnpm install`，CI 与 `bootJar` 变慢（记录前后耗时）。
- **`link:` 的依赖解析**：靠 `dedupe` 与 `app:check`；预设统一处理，指南写明。
- **升级**：邮件链接的路径变化（QuizBuks 改 `base-url`）；已发出的旧链接经后台落地页照常可用。
- **iOS 的 PWA 存储与 Safari 分开**（已知限制）。

**验收标准**
- [x] 应用 SPA 只要声明入口，就能用 `@jabiz/client` 的会话：登录、刷新、二次验证、step-up、OIDC 都带入口；同源的各 SPA 会话互不影响；`device` 模式关闭后再打开仍登录，多个标签页不触发重用吊销。
- [x] `@jabiz/ui` 提供登录、注册、邮件链接、找回密码、二次验证、step-up、改密码、离线与更新提示的积木（三语，亮、暗外观 axe 无违规）；后台改用它们后行为与测试不变。
- [x] 平台的三封邮件链接到入口自己的 SPA（`{entryUrl}`），应用模板可用 `{entryUrl.<入口>}`；旧链接仍可用。
- [x] OIDC 可按入口回到该入口的 SPA；没有回调的入口不提供该提供方。
- [x] `jabizApp { spa(…, entry, pwa) }` 构建出 manifest 与 Service Worker；Service Worker 只缓存外壳、不拦截 `/api` 与其他 SPA；更新须用户同意；可以撤下。
- [x] 服务端为 PWA 的文件给出正确的缓存头与 manifest 类型，只为声明的 `sw.js` 回答 Service Worker 脚本请求；所有 SPA 的缺省 CSP 已收紧，e2e 无 CSP 违规。
- [x] `spaCheck`（`app:check`）在构建中执行，版本不一致即构建失败。
- [x] 示范门户可运行（`/portal/`），e2e 与 a11y 通过；`./gradlew check` 与前端全部检查通过。
- [x] D43、12、17、10、18、功能清单、`docs/guide/app-spa.md`、CLAUDE.md、ROADMAP 已更新。

**预估**

| 工作 | 天数 |
|---|---|
| 16c-1 `@jabiz/client`：入口、两种存放、Web Locks、无界面函数 | 1 |
| 16c-1 `@jabiz/ui` 积木（迁入与新写）、后台改用、文案 | 1.5–2 |
| 16c-2 插件与 `jabizApp`、`app:check`、服务端（缓存头、Service Worker 守卫、CSP、检查） | 1 |
| 16c-2 Service Worker、预设、更新流程 | 0.75 |
| 16c-2 邮件 `{entryUrl}`、OIDC 按入口 | 0.5 |
| 16c-2 示范门户、e2e、CI、文档 | 0.75–1 |
| **合计** | **5.5–6.5** |

**不在本阶段**：推送通知、后台同步、数据离线；原生应用、跨源 SPA 与 CORS；OIDC 自动开户（16f）；会话列表（16g）；去掉 `style-src 'unsafe-inline'`；应用的页面（QuizBuks Q2 页面、Q5 页面等）。

**待确认**

| 编号 | 问题 | 缺省 |
|---|---|---|
| 16c-1 | 新增决策？ | 新增 D43（补充 D15 第 4 条、D19 第 3 条、D34 第 5 条与 D36 实现说明第 13 条，不取代任何决策），内容为设计决定第 3–6、8–11 条与 16m 的会话设置 |
| 16c-2 | 积木与预设放在哪里？ | 积木在 `@jabiz/ui` 的 `auth/`，无界面部分在 `@jabiz/client`，预设在 `@jabiz/client/vite`；不新建包（另一做法：第三个包 `@jabiz/vite`） |
| 16c-3 | 积木是否依赖 react-router？ | 不依赖，以回调交出导航；后台自己做适配 |
| 16c-4 | App 的长期会话怎样保存刷新令牌？ | 入口的 `persistence: device` 放 `localStorage`（`admin` 禁止），Web Locks 串行刷新；另一做法：HttpOnly Cookie（SameSite=Strict + 自定义头 + Origin 检查，改变"无 Cookie、无 CSRF"，多约 1 天） |
| 16c-5 | 邮件链接如何到达应用 SPA？ | `app-path` 即入口前端的根；内置 `{entryUrl}` 与 `{entryUrl.<入口>}`；后台落地页保留并兼容旧链接 |
| 16c-6 | OIDC 按入口回调放在 16c 还是 16f？ | 16c-2（每个提供方 `redirect-uris.<入口>`，没有即不提供）；自动开户仍在 16f |
| 16c-7 | 应用 SPA 的接口类型 | `createApiClient<Paths>()` 加应用自己快照生成的类型；平台的 `api` 不变 |
| 16c-8 | Service Worker 自写还是用 Workbox？ | 自写（约 150 行，路由判断为可测的纯函数），不加依赖 |
| 16c-9 | 离线策略 | 只预缓存外壳；导航网络优先、离线回退外壳；不拦截 `/api`、`/actuator`、其他 SPA、跨源、非 GET；不缓存任何接口响应；不做推送 |
| 16c-10 | 新版本如何生效？ | 提示后由用户同意，不自动重新加载；`pwa = REMOVE` 撤下 |
| 16c-11 | 缺省 CSP 是否对后台一起收紧？ | 对所有 SPA 加 `base-uri`、`object-src 'none'`、`form-action`、`worker-src`、`manifest-src`；`style-src 'unsafe-inline'` 暂留 |
| 16c-12 | SPA 清单的来源 | `jabizApp` 写入 jar 作为缺省，应用配置可整体覆盖，不一致时启动检查报告；Service Worker 守卫与缓存头由平台统一给出 |
| 16c-13 | `app:check` 的范围 | 加 `vite`；在 Gradle 中以 `spaCheck` 自动运行 |
| 16c-14 | 示范放在哪里、什么形态？ | `backend/app/portal/`，自带 lockfile，经 `link:` 引用两个包，挂 `/portal/`，入口 `portal`，`pwa = ON`，`device`；另一做法：放进 `frontend` 工作区（不能证明 `link:` 与 `app:check`） |
| 16c-15 | e2e 中门户如何登录？ | `JABIZ_PORTAL_REQUIRE_VERIFIED_EMAIL=false`；注册与邮件链接只由 Vitest 与后端 IT（GreenMail）覆盖 |
| 16c-16 | 积木的文案 | `@jabiz/ui` 的命名空间 `auth`（三语）；后台的 `login.*` / `auth.*` 移入；应用可覆盖个别键 |
| 16c-17 | 平台缺口 1、2 放在哪里？ | 另做 16m（下节），在 16c-2 之前合入；16c-1 可以并行 |

**确认**：2026-10-12 用户确认：同意新增决策 D43；16c-1 – 16c-17 全部按缺省。

---

### 16m 本人改密码与按入口的会话设置（1–1.5 天，QuizBuks Q2 平台缺口 1、2）

**建议**：作为独立的小阶段先做，不并进 16c。
- 这是登录与会话的后端关键路径（改 `RefreshTokenStore`、新增已登录的写接口），应单独评审并做 `/security-review`。
- 16c 的客户端存放方式（`persistence`）与 `ChangePasswordForm` 都要读它的接口。
- 它不依赖前端，可以马上开工，与 16c-1 并行。
- Q2-18 要求它在 App 页面之前完成。

另一做法：并入 16c 作为 16c-0，总预估相同，但 16c 的评审面会变大。

**现状**
- 只有管理员的 `SEC_USER_SET_PASSWORD`（吊销全部令牌族，原因 `PASSWORD`）与匿名的找回密码。
- `CurrentPasswordStep` 已有，但只按地址限流。
- 刷新令牌是滑动的 `now + jabiz.security.refresh-token-ttl`（8 小时），闲置窗口为"访问令牌有效期 + `jabiz.security.session.idle-timeout`"，两者都是全局的；`SessionChecks` 检查闲置时长 ≥ 访问令牌有效期。
- `sec_refresh_token` 已存 `expires_at` 与 `entry`，因此**不需要迁移**。

**要求**
1. **按入口的会话**：`jabiz.security.entries.<名>.session.refresh-token-ttl`（缺省为全局值，上限 90 天）、`.idle-timeout`（缺省为全局值；`0` 表示不按闲置结束）、`.persistence`（`tab` 缺省或 `device`；`admin` 用 `device` 即启动错误）。
   - `RefreshTokenStore` 按令牌族的入口取有效期与闲置窗口。
   - `/api/auth/me` 的 `idleTimeoutSeconds` 按入口给出（`0` 表示不锁定，客户端现有逻辑即不锁）。
   - `GET /api/auth/entries/{name}` 加 `sessionPersistence`。
   - `SessionChecks` 按入口检查，一次报全。
2. **本人改密码**：`POST /api/auth/account/password {currentPassword, newPassword, refreshToken?}` → 新流程 `SEC_ACCOUNT_PASSWORD_CHANGE`（`entryOnly()`，权限 `auth.account`，不授予任何角色，只能本人运行）。
   - 步骤：`CurrentPasswordStep`（错误 422 `PASSWORD_INCORRECT`，计入该账号的失败次数与锁定）→ 密码规则 → `HashPasswordStep` → 写入 → 吊销其他令牌族。给出的 `refreshToken` 属于本人时保留其所在的族，否则全部吊销，客户端重新登录。
   - 写登录记录 `PASSWORD_CHANGED`（新的 `LoginOutcome`，不计失败）。
   - 邮件开启时发 `TRANSACTIONAL` 邮件 `jabiz.auth.password-changed`（三语，无令牌）。
   - 按用户与地址限流。
   - 只用 OIDC 的用户（没有密码）答 422，引导走找回密码。
3. 文档：10 §2、§11、§15.1，D43 中的会话设置，CLAUDE.md 第 4 节。OpenAPI 快照与 `pnpm gen:api`。

**测试**
- `SessionPolicyIT`（固定时钟）：
  - 各入口有效期与闲置窗口不同；
  - `idle-timeout: 0` 时只受有效期限制；
  - 不带入口的后台行为不变（`SignInIT`、`MfaIT` 原样通过）。
- `AccountPasswordIT`（GreenMail）：
  - 正确改密后旧密码失效、其他族 401、当前族保留；
  - 错误的当前密码 422 并计入锁定；
  - 登录记录与邮件；
  - 管理员经流程接口调用 403 `PROCESS_INTERNAL`；
  - 没有密码的用户 422。
- `SignInEntriesTest`：`admin` 用 `device`、有效期越界都报错。
- 涉及的表上没有 UPDATE / DELETE。

**待确认**

| 编号 | 问题 | 缺省 |
|---|---|---|
| 16m-1 | 改密码时吊销哪些会话？ | 除请求中给出的当前族外全部吊销 |
| 16m-2 | 改密码是否还要求近期的二次验证？ | 不要求（当前密码已足够）；错误的当前密码计入锁定 |
| 16m-3 | 是否发"密码已修改"邮件？ | 邮件开启时发（`TRANSACTIONAL`） |
| 16m-4 | 长期会话是否设绝对上限？ | 不设（30 天为滑动，与 Q12 一致）；以后可加 `session.max-lifetime` |
| 16m-5 | `device` 的适用范围 | 除 `admin` 外任何入口都可以显式开启；缺省 `tab` |

**确认**（16m）：2026-10-12 用户确认：16m-1 – 16m-5 全部按缺省；16m 先做，与 16c-1 并行，16c-2 在 16m 之后。

### 16g 会话列表与吊销（1–2 天，实际约 2–2.5 天）

分支 `1.2/phase-16g-sessions`，从 `1.2/platform` 拉出。依据：10 §2、§9–§11、§15；决策 D12、D28、D36、D41、D43。详见 10 §15.9。

**定义**：一个会话 = 一个刷新令牌族（一次登录）；有效 = 族未吊销、最新令牌未用过未过期、按入口未闲置；会话编号即 `family_id`（不是凭证）。

**要求**
1. 迁移 `V38__session_list.sql`：`sec_refresh_token` 加 `client_ip`、`user_agent` 与索引 `(user_id, expires_at)`；`sec_refresh_family_revocation` 加 `process_seq_id`。不新建表，仍只追加。
2. core `UserAgentLabels`：UA → 浏览器、系统、设备类型的固定码（不引入库，纳入覆盖率门禁）；接口另返回原样的 UA。不做大致位置。
3. 访问令牌加 `sid`（`Actor.sessionId`）：三条登录路径、刷新、step-up 都带；`/api/auth/me` 返回 `sessionId`。登录、刷新、OIDC、二次验证都把来源（地址、UA）记进令牌行。
4. 本人：`GET /api/auth/account/sessions`（当前入口的有效会话，按最近使用倒序，最多 50 条，`truncated`、`effectiveWithinSeconds`）；
   `POST …/{id}/revoke`（`SEC_ACCOUNT_SESSION_REVOKE`，204；其他一律 404 `SESSION_NOT_FOUND`）；`POST …/revoke-others`（`SEC_ACCOUNT_SESSIONS_REVOKE_OTHERS`；没有 `sid` 时 422 `SESSION_UNKNOWN`）。
   两个流程 `entryOnly()`、权限 `auth.account`；吊销按用户限流。
5. 管理员：`GET /api/security/sessions?userId=`（`security.user.session.read`，全部入口）；流程 `SEC_USER_SESSIONS_REVOKE {userId, sessionId?, reason}`
   （`security.user.session.revoke`，`requiresMfa(ADMINISTRATION)`，`actsOn(SecUser)`，原因必填）。
6. 吊销原因新增 `SELF_REVOKE`、`ADMIN_REVOKE`，流程中的吊销带 `process_seq_id`；`revokeUser` 只吊销仍有效的族。不做访问令牌的拒绝名单。
7. 前端：`@jabiz/client` 的 `listSessions` / `revokeSession` / `revokeOtherSessions`；`@jabiz/ui` 的积木 `SessionList`（三语）；后台账户安全页加一个卡片（页面仍是 antd，15c 迁移）、
   示范门户的账户页；后台管理页 `/security/sessions`（`@jabiz/ui`）。
8. 文档：10 §2、§3、§5、§15.9；D12 的实现说明；CLAUDE.md 第 4 节"安全"；12；`guide/app-spa.md`、`guide/platform-features.md`。OpenAPI 快照与 `pnpm gen:api`。

**待确认**（16g-1 … 16g-10）：本人只限当前入口；不做拒绝名单；可吊销当前会话（即登出）；本人吊销不要求密码或二次验证（按用户限流）；管理员必须填原因、不发邮件；
新增 `security.user.session.read` / `.revoke`；不新增决策（写入 D12 的实现说明）；UA 在服务端 core 解析；列表上限 50 条；本人列表显示完整 IP。

**确认**：2026-10-13，待确认项全部按缺省。

**测试**
- core：`UserAgentLabelsTest`（约 25 个真实 UA、空值与超长值）。runtime：`JwtServiceTest`（`sid` 往返、旧令牌、step-up 后不变）、`ProblemStatusesTest`（`SESSION_NOT_FOUND` 为 404 带规则码）。
- `SessionListIT`：两次登录两个会话（地址、UA、本机标记）；刷新后最近使用与地址更新；过期、闲置、已登出的不列出，`idle-timeout: 0` 只看有效期；别人的、别的入口的看不到；超过 50 条 `truncated`。
- `SessionRevokeIT`：吊销一个后其刷新 401、其他照常；吊销当前会话；`revoke-others` 只留当前、不碰其他入口；没有 `sid` 时 422；别人的、未知的、别的入口的、格式不对的同样 404；
  经流程接口 403 `PROCESS_INTERNAL`；吊销行的原因与 `process_seq_id`；`op_process` 中没有令牌；没有 UPDATE / DELETE；限流 429。
- `AdminSessionIT`：列表与流程的权限、`MFA_REQUIRED`、缺原因与超长原因 400、单个与全部吊销后刷新 401、行操作在目录中；改密码不再给已过期的族补写吊销行。
- 回归：`com.jabiz.app.it.security.*`、`OpenApiSnapshotIT`、`platformCheck`。
- 前端：Vitest `SessionList.test`（渲染、本机标记、确认后吊销、其他全部、`SESSION_UNKNOWN`、吊销本机后清空令牌、三语、axe 亮暗）、`account.test`（三个函数）、`SessionsPage.test`；
  e2e `sessions.spec`（两个浏览器上下文登录同一账号，一处"退出其他全部设备"后另一处的刷新立即 401）；`a11y.spec` 加两个页面与对话框（亮暗）。

**验收标准**
- [x] 本人能看到当前入口的有效会话（设备、地址、创建与最近使用时间、本机标记），看不到别人的和别的入口的（`SessionListIT`）。
- [x] 本人吊销某个会话后，该会话下一次刷新 401；"退出其他全部设备"只保留当前会话；吊销都经 `entryOnly()` 流程，有操作记录（`SessionRevokeIT`）。
- [x] 管理员凭 `security.user.session.read` 列出某用户的全部会话；凭 `security.user.session.revoke` 加近期二次验证、填写原因后吊销单个或全部会话，有行操作（`AdminSessionIT`）。
- [x] 吊销行带原因与 `process_seq_id`；令牌表只追加，没有令牌明文进入日志或 `input_summary`（`SessionRevokeIT`、`AdminSessionIT`）。
- [x] 访问令牌最长有效期内仍可用，写进文档（10 §15.9、D12 实现说明），界面按 `effectiveWithinSeconds` 提示。
- [x] 前端两个页面通过 Vitest、e2e 与 axe（亮暗），新组件与新页面不引用 antd；OpenAPI 快照与生成的类型一致。
- [x] 全部测试与 `platformCheck` 通过。

**与计划的出入**
- 管理页选用户不用引用选择器：`SecUser` 不声明显示字段（10 §14 不让登录名作为显示名外露），`lookup` 用不上；改为按用户名搜索（`SecUser` 默认视图的查询，`userName` 的 `LIKE`，另需 `security.user.read`）。
- 列表查询没有用 `DISTINCT ON`：有效族的最新令牌就是族内唯一未用过的令牌，直接取未用过、未过期、族未吊销的令牌，族的最早签发时间用子查询；闲置在 Java 中按入口过滤。
- 吊销流程用新的步骤 `RevokeSessionStep`；`RevokeSessionsStep`（改密码等）也给吊销行带上 `process_seq_id`。流程中的吊销插入放在保存点内：同一族并发吊销时后来者不再中止所在事务。
- 管理员流程的显示名写在平台消息 `process.SEC_USER_SESSIONS_REVOKE`（三语）。扩展不能占用的平台路径加上 `/security` 与（此前漏掉的）`/access-review`。

**已知问题**
- 每次刷新都记下地址与 UA，令牌表的受控清除尚未实现（10 §2）。
- 吊销与轮换并发时，已签发的新访问令牌可能多活到期满（10 §15.9）。
- 后台账户安全页仍是 antd（15c 迁移），会话卡片里的 `SessionList` 已是 `@jabiz/ui`。（15c-2 已迁移：会话是 `ACCOUNT_SECTIONS` 中的一节）

**评审后的补充（同一分支）**
- step-up 与本人的会话接口先确认令牌的 `sid` 所指的族尚未结束，否则 401 `UNAUTHENTICATED`：被吊销会话的访问令牌不能靠 step-up 续命，也不能吊销别的会话（`MfaIT`、`SessionRevokeIT`）。
- 吊销全部（吊销其他、管理员吊销全部、改密码等）取全部尚未结束的族，含闲置的：入口的闲置时长以后放宽时它们不会复活（`SessionRevokeIT`、`AdminSessionIT`）；吊销单个仍只认有效会话。
- 吊销全部的查询留 5 分钟时钟偏差余量。补测：二次验证、step-up、OIDC 登录后 `/api/auth/me` 的 `sessionId` 即令牌族；流程中同一族的第二次吊销不中止事务。

### 16f OIDC 自动开户、本人关联外部身份（5–6 天，分 16f-1 / 16f-2）

分支 `1.2/phase-16f1-oidc-provisioning`，从 `1.2/platform`（已含 16g）拉出。依据：10 §12、§15.6、§15.7、§15.9；决策 D28 第 6 条、D36、D39、D43。详见 10 §12。

**计划摘要**
1. **开户**（D39 第 1、4 条）：提供方 `auto-provision`、状态记录的入口允许注册、提供方担保的邮箱（`email_verified` 为真，布尔或文本 `"true"`；Google 见第 3 条）、
   该邮箱（不分大小写）没有被任何用户使用，四者同时满足才由 `SPONSOR_OIDC_SIGN_UP` 开户：用户名同注册、邮箱即已验证、不写 `registeredEmail`（永不可预占）、没有密码、
   显示名取 ID 令牌的 `name`（清理、截断 200）、授予入口的注册角色、建关联；随后照常运行 `SPONSOR_OIDC_SIGN_IN`（登录记录、守卫、锁定、二次验证）。
   邮箱已被使用 → 403 `OIDC_ACCOUNT_EXISTS`，不关联；其他不满足 → 401 `LOGIN_FAILED`，不建用户。`admin` 入口不能允许注册，所以后台从不开户。
2. **本人关联**（D39 第 2 条）：`/api/auth/account/identities`（列表、`start`、`callback`、`DELETE /{id}`），限会话的入口；开始前须近期二次验证或当前密码
   （`SEC_IDENTITY_LINK_BEGIN`，错误计入锁定）；`SEC_IDENTITY_LINK_SELF` 拒绝可预占的账号、已关联到别人的外部账号、同一提供方的第二个账号；
   `SEC_IDENTITY_UNLINK_SELF` 拒绝解除最后一种登录方式；状态记录带用途（`SIGN_IN` / `LINK`）与关联的用户，两个回调互不接受。
3. **Google**：`kind: google`（issuer 缺省 `https://accounts.google.com`，标准 OIDC）；只有 `@gmail.com` / `@googlemail.com` 或带 `hd`（Workspace）的邮箱才算担保。
4. **接管**：加入、验证（新密码）、找回密码接管可预占的账号时删除其全部 `SecUserIdentity`（10 §15.6、§15.7）。
5. **限流**：开户按地址（`OIDC_SIGN_UP`，沿用注册的 20 次）；匿名的 `start` 按地址（`jabiz.security.oidc.rate-limit.per-address`，缺省 60）；关联按用户（同改密码的 10 次）。
6. **前端**：`@jabiz/client` 的 `startIdentityLink` / `finishIdentityLink` / `listIdentities` / `unlinkIdentity`；`@jabiz/ui` 的 `OidcCallback` 处理关联与
   `OIDC_ACCOUNT_EXISTS`、`OidcButtons` 按 `kind` 显示 Google 标志、新积木 `LinkedIdentities`；示范门户的账户页；`GET /api/auth/oidc/providers` 每项加 `kind`。
7. **16f-2（推后）**：Apple（`kind: apple`、ES256 客户端密钥、`client_secret_post`、form_post 回调、首次授权的姓名、`sec_oidc_state_profile`）。

**待确认**（Q1–Q8）：邮箱被占用答 403 `OIDC_ACCOUNT_EXISTS`；Google 只信 gmail 或带 `hd` 的；本人关联凭近期二次验证或当前密码；`response-mode` 与客户端认证方式由 `kind` 决定，不单独配置；
本阶段做列表与解除；关联时发邮件、开户时不发；每个用户每个提供方一个外部账号；`SecUserIdentity` 加 `email`（只用于显示）。

**确认**：2026-10-13，待确认项全部按缺省；Apple（16f-2）推后。

**16f-1 的实现**（☑ 已完成，PR 待创建）
- 迁移 `V39__oidc_provisioning.sql`（V38 已被 16g 占用）：`sec_oidc_state.purpose`（`SIGN_IN` / `LINK`，带检查约束）与 `link_user_id`；`sec_user_identity_version.email`；
  索引 `sec_user_identity_version (user_id)`（按不可变字段查询本人的关联、接管时删除全部关联）。
- runtime：`OidcProvider`（`kind`、`autoProvision`，启动检查：未知 `kind`、开户而范围无 `email` 为错误；开户而它服务的入口都不允许注册为警告）、`IdTokenValidator.Identity`
  （`email`、`emailVerified`、`name`、`hostedDomain`、`trustedEmail`）、`OidcStateStore`（用途）、`OidcExchange`（两个回调共用的换令牌与校验）、`OidcController`（开户分支、`start` 限流）、
  `OidcSignUpProcess`（`SPONSOR_OIDC_SIGN_UP`）、`IdentityProcesses`、`IdentityLinkController`、`SignUpProcesses.claim`、`SignUpRateLimits`、`OidcAccountExistsException`、
  邮件 `jabiz.auth.identity-linked`（三语）、错误码 `OIDC_ACCOUNT_EXISTS`、`REAUTHENTICATION_REQUIRED`、`IDENTITY_IN_USE`、`IDENTITY_PROVIDER_LINKED`、
  `IDENTITY_LINK_UNAVAILABLE`、`IDENTITY_LINK_FAILED`、`LAST_SIGN_IN_METHOD`（三语）。

**测试**
- runtime：`IdTokenValidatorTest`（`email_verified` 的布尔、文本与缺失；Google 的 gmail 与 `hd`；姓名的清理与截断；`toString` 遮蔽）、`OidcProvidersTest`（`kind`、开户的检查与警告）、
  `SignUpRateLimitsTest`（新的三种）。
- `OidcProvisionIT`：开户（已验证、无密码、不可预占、注册角色、关联与邮箱、登录记录、审计、再次登录不再开户、刷新）；文本 `"true"`；四个条件缺一不开户（含 `admin` 与不允许注册的入口、
  未验证、无邮箱）；Google 的规则；邮箱被可预占的（换大小写）或已验证的账号占用 → 403 且不关联；角色要求二次验证 → `MFA_ENROLLMENT_REQUIRED`；同一 subject 并发回调只建一个用户；
  开户与 `start` 的限流 429；`providers` 的 `kind`；加入与找回密码接管时删除关联、经它的会话刷新 401；只追加。
- `OidcIdentityLinkIT`：未登录 401；当前密码（缺少 422 `REAUTHENTICATION_REQUIRED`、错误 422 `PASSWORD_INCORRECT` 并写 `BAD_CREDENTIALS`）、近期二次验证；未提供的提供方 404；
  关联、列表、邮件，之后经提供方登录；别人的、另一用途的、另一入口的状态 → 422 `IDENTITY_LINK_FAILED` / 401；`IDENTITY_IN_USE`、`ALREADY_LINKED`、`IDENTITY_PROVIDER_LINKED`；
  可预占的账号 422 `IDENTITY_LINK_UNAVAILABLE`；`LAST_SIGN_IN_METHOD`、解除后经该关联的刷新 401、别人的关联 404；四个流程经流程接口 403 `PROCESS_INTERNAL`。
- 回归：`OidcIT`（`providers` 多了 `kind`）、`OidcEntryIT`、`OpenApiSnapshotIT`、`platformCheck`；场景 `scenarios/security/oidc_provision.yml`（开户、`EXISTS`、`EMAIL_IN_USE`、`DISABLED`、
  本人关联、重复关联、`IDENTITY_IN_USE`、`IDENTITY_PROVIDER_LINKED`、替别人关联 403），快照已提交。
- 前端：Vitest `oidc.test`（`startIdentityLink`、用途）、`account.test`（三个函数）、`blocks.test`（`OidcCallback` 的关联与 `OIDC_ACCOUNT_EXISTS`、`OidcButtons` 的 `kind`，axe 亮暗）、
  `LinkedIdentities.test`（列表、按需问密码、错误密码、解除与最后一种登录方式、三语、axe 亮暗）；门户 `App.test`（关联回来后账户页显示结果）。e2e 不访问真实的提供方，不加。

**验收标准（16f-1）**
- [x] 只有提供方开启、入口允许注册、邮箱已验证（Google 按 Q2）且没有被使用，四者同时满足才开户；开户的用户已验证、无密码、带注册角色和关联，并写登录记录；其他情况不建用户（`OidcProvisionIT`）。
- [x] 邮箱被占用时答 403 `OIDC_ACCOUNT_EXISTS`，绝不自动关联；`admin` 入口从不开户（`OidcProvisionIT`、场景）。
- [x] 本人关联要求已登录，并且有近期二次验证或当前密码；可预占的账号不能关联；外部身份不能关联到两个用户；可以列出和解除，解除后经该关联的会话在下一次刷新时结束（`OidcIdentityLinkIT`）。
- [x] 加入、验证、找回密码接管可预占的账号时，删除其全部 `SecUserIdentity`（`OidcProvisionIT` 测了加入与找回密码；三个流程共用 `claim`）。
- [ ] Apple（16f-2，推后）。Google 按标准 OIDC 走通（夹具，`kind: google`）。
- [x] 限流和启动检查按计划生效；秘密不出现在日志、`input_summary` 与 `toString` 中（`BeginInput`、请求与 `Identity` 遮蔽）。
- [x] `./gradlew check`、`platformCheck`、`pnpm lint`、`typecheck`、`test`、`check:api`、门户的 `app:check` 全部通过，场景快照已提交。

**与计划的出入**
- 迁移号 V39（不是 V38）；没有 `sec_oidc_state_profile`（属于 Apple）；另加 `sec_user_identity_version (user_id)` 索引。
- `SPONSOR_OIDC_SIGN_UP` 放在 runtime 的 `security` 包（`OidcSignUpProcess`），与注册共用用户名与角色的辅助函数，而不是 `process/sponsor`。
- 关联回调的一切失败（状态、换令牌、ID 令牌）答 422 `IDENTITY_LINK_FAILED` 而不是 401：这是已登录的接口，401 会让客户端以为会话结束而登出。
- `SEC_IDENTITY_LINK_BEGIN` 只为错误密码与锁定写登录记录（正确时不写：没有"重新认证"的结果），与本人改密码共用同一把排他锁。
- 关联与解除按用户以排他锁逐个进行（计划未写）：否则并发的两次可关联同一提供方的两个账号，或同时解除最后两个关联。解除与关联共用按用户的限流。
- 同一用户两个 OIDC 登录并发时，后者在登录记录的唯一约束上失败后再登录一次（不猜密码，没有计数的问题）。
- 提供方的 `kind` 是文本、由启动检查核对（`apple` 在 16f-2 之前是未知的种类，报错而不是绑定失败）；关联时提供方未知或不对该入口提供答 404。
- Google 按钮的标志用文字颜色（`currentColor`）画单色"G"：颜色只用主题 token（D34）；是否需要 Google 的彩色标志，按其品牌规范另议。
- 前端记下的用途只读不取（`pendingPurpose`），每次发起都会重写；回调页可能渲染两次。
- 邮件 `jabiz.auth.identity-linked` 除入口外还带参数 `provider`（调用者语言的标签）。
- 场景不含"可预占的账号不能关联"（场景取不到注册得到的用户编号），由 `OidcIdentityLinkIT` 覆盖。
- 列表的 `linkedAt` 取关联第一个版本的生效时间。

**评审后的补充（同一分支）**
- Google 的邮箱规则按 `kind` 或 issuer 适用（issuer 为 Google 而 `kind` 是 `generic` 的旧配置不再信任任何邮箱），这种配置启动检查给警告；10 §12 写明只在 `email_verified` 可靠的通用提供方上开户。
- `LAST_SIGN_IN_METHOD` 只把提供方仍在配置中、且对某个入口提供的关联算作还能登录的方式。
- 没有密码又没有近期二次验证的账号开始关联时答 422 `REAUTHENTICATION_UNAVAILABLE`（不再弹出无法回答的密码框），`LinkedIdentities` 说明可开启两步验证或经找回密码设密码（三语）。
- 回调本身也不在 `admin` 入口开户（`OidcController.opensAccounts`）；解除与关联共用按用户的限流（写入 10 §12）。
- 解除按钮的可访问名称带提供方（"Remove Google"）。
- 合入 15c-2 后：后台安全设置页的 `ACCOUNT_SECTIONS` 加一节 `identities`（`LinkedIdentities`，会话之后；节可声明 `shown`，只在后台入口提供了身份提供方时显示，与登录页同一查询）；
  OIDC 回调页关联完成后经路由状态回到本页并显示结果。Vitest 测显示与隐藏、axe；e2e 的应用没有配置身份提供方，所以 `a11y.spec` 不覆盖这一节。
- 补测：验证邮件（新密码）接管时删除关联；开户后守卫拒绝（403，用户留下）；两个 subject 同时以同一邮箱开户（一个 200、一个 403，只一个用户）；
  经 `SEC_IDENTITY_LINK_BEGIN` 达到锁定后正确的密码也被拒；`ProcessAccessIT` 列入四个新流程。

**已知问题**
- Google 的邮箱规则可能使少数非 gmail、非 Workspace 的 Google 用户不能自动开户（Q2 的取舍）；他们可以先注册，再在账户中关联。
- 自动开户可被用来批量建账号：靠限流与提供方本身的门槛缓解，以后可加 `SignUpGuard`。

### 16d 入站 Webhook（3.5–4 天）

决策 D37；无硬依赖。限流用的客户端地址取自 16b-1 的 `ClientAddresses`（已合入）。

**现状（`1.2/platform`）**
- **Outbox**：`Outbox.append(engine, 类型, entityType, entityId, payloadJson)` 在调用方的事务中写 `sys_outbox_event`（`process_seq_id` 可空）。`OutboxDeliverer` 对每个 `EventSubscription` 以系统身份运行流程，`beforeSteps` 写消费标记，退避重试（D14）。事件名为 `[A-Za-z0-9._:-]{1,100}`。
- **出站 Webhook（D33，11 §2.4）**：
  - `WebhookProperties`：配置、密钥以占位符取自环境变量、`toString` 遮蔽。
  - `WebhookChecks`：类别 `WEBHOOK`，一次报全。
  - core `WebhookSignature`：只有 `sign` / `matches`，没有时间容差和请求头解析。
  - `WebhookIT`：以 JDK `HttpServer` 作本地接收方。
- **匿名入口**：`SecurityConfig.PUBLIC`（登录、刷新、退订、OIDC）和 `PUBLIC_READ`。`PublicAccessWebFilter`（`HIGHEST_PRECEDENCE + 10`）在安全链之前为 `/api/public/**` 做开关、限方法和 `TokenBucketLimiter` 限流。16b-1 新增 `ClientAddresses`（`clientOf(ServerHttpRequest)`，可信代理）和迁移 V32。
- **正文读取**：没有读原始字节的接口；`FileUploadService` 有"按上限读、超限中止"的写法；`PayloadTooLargeException` 映射为 413。
- **平台只追加表的先例（16a）**：`sys_mail_message`（`varchar(36)` 主键，`process_seq_id` 外键指向 `op_process`，`jabiz_protect_append_only`，列入 `PlatformSchemaMigration.PLATFORM_TABLES`）。`MailAttempt` 是平台直接插入、不进审计的日志，以只读数据视图展示。
- **保留**（21 §3）：只能以实体的 `RetentionPolicy` 声明，并出现在到期报告中；只追加表不能删除。
- **功能清单**：`docs/guide/platform-features.md` 第 252、447 行写着"不做入站 Webhook"。

**实施细则（D37 未写明之处，写入 D37 的实现说明）**
1. **接收是平台内部流程** `INBOUND_RECEIVE`（`internal()`，权限 `inbound.receive`，只有系统身份能运行，同 `SendWebhook` 的检查）。控制器在流程之外完成验签与提取，然后以 `RequestContext.system` 执行流程。流程有两个步骤：`RecordInboundEvent`（直接插入，不经 `ChangeSet`，不进审计，同 `MailAttempt`）和 `PublishEvent`。这样操作记录、Outbox 的操作号和观测与其他平台写入一致。输入 record 的 `body` 组件标 `@Sensitive`，不进 `input_summary`。
2. **事件载荷只带引用**：`{inboundEventId, provider, externalEventId, eventType, receivedTime}`，不含正文。消费者流程用平台步骤 `LoadInboundEvent.of(ctx -> 编号, 键)` 读取，并解析为 `Map`（数值用 `BigDecimal`）。理由：正文不复制进 `sys_outbox_event`（那里不受 `inbound.read` 保护，还可能被出站订阅转发）；而 `EventSubscription` 的输入函数不能做 I/O。（待确认 Q1）
3. **事件类型**是 `jabiz.inbound.<提供方>.<外部类型>`。启动检查对白名单中的每个类型拼出全名，检查规则和 100 字符的上限。
4. **提取**：
   - `stripe`：取正文 JSON 顶层的 `id`、`type`，并记下 `livemode`。
   - `hmac-sha256`：取请求头 `X-Jabiz-Event-Id`、`X-Jabiz-Event-Type`，与 D33 的出站格式对称，jabiz 实例之间可以互连。
   - 提取在验签之后进行。事件号最长 255 字符，不合格即拒绝。
5. **签名**：
   - `stripe`：签名内容是 `t + "." + 原样正文`。头中可以有多个 `v1`，其中任一个与任一配置的密钥匹配即通过；`v0` 和未知方案忽略；`t` 缺失、重复或不是数字即拒绝。
   - 容差：`|Clock 时间 − t| ≤ tolerance`（缺省 5 分钟，上限 1 小时，同时拒绝过旧和过于靠后的时间戳，Q6）。
   - 密钥换用：`secrets` 列表（每个至少 32 字符）。
6. **响应**：
   - 签名错、过期、超过大小、不是 UTF-8 或 JSON、缺少事件号：一律 400，用同一个 problem `INBOUND_REJECTED`（Q3）。具体原因只进日志与观测标签 `reason`，不存储。
   - 未知提供方 404；非 POST 405；超限 429，带 `Retry-After`。
   - 接受、重复、白名单外：都在提交后答 200 `{"received":true}`。
7. **大小**：先看 `Content-Length`，超过即 400、不读正文；再以 `DataBufferUtils.join(body, max)` 读取（分块传输超限时中止）。`max-body-size` 缺省且最大为 1 MB，提供方只能调低。正文必须是严格合法的 UTF-8，以 `text` 原样保存，另存 `body_sha256`（Q2）。
8. **去重**：`UNIQUE (provider, external_event_id)`。并发的重复在唯一键上等待，之后以 `UniqueKeyViolationException`（按约束名识别）失败并整体回滚，答 200。白名单外的类型答 200、不存储，观测 `outcome=ignored`。
9. **限流**：`InboundWebhookWebFilter` 与 `PublicAccessWebFilter` 同样的位置和写法，每个提供方一个 `TokenBucketLimiter`，键为 `ClientAddresses.clientOf`。缺省每地址每分钟 120（Q4），不受 `jabiz.public.enabled` 影响。
10. **读取与保留**：平台实体 `InboundEvent` 有只读数据视图 `urn:jabiz:dataset:platform:InboundEvent`（读取权限 `inbound.read`，`processOnlyWrites`），列表不含正文，详情含正文。应用可以声明 `RetentionPolicy.of("InboundEvent")…from("receivedTime")`，进入到期报告；物理删除不在本阶段（Q5）。正文不进日志、操作摘要和观测。

**表与迁移**（`db/jabiz/V34__inbound_webhooks.sql`；与 16e 按合并顺序编号；加入 `PlatformSchemaMigration.PLATFORM_TABLES`）

`sys_inbound_event`，只追加：

| 列 | 定义 |
|---|---|
| `inbound_event_id` | `varchar(36)` 主键 |
| `provider` | `varchar(40)` |
| `external_event_id` | `varchar(255)` |
| `event_type` | `varchar(100)` |
| `livemode` | `boolean`，可空 |
| `signed_time` | `timestamptz` |
| `received_time` | `timestamptz` |
| `content_type` | `varchar(100)` |
| `body` | `text`，非空 |
| `body_sha256` | `char(64)` |
| `process_seq_id` | 外键指向 `op_process` |

- 约束：`UNIQUE (provider, external_event_id)`。
- 索引：`(provider, event_type, received_time)`、`(process_seq_id)`。
- 执行 `SELECT jabiz_protect_append_only('sys_inbound_event')`。
- 被拒的请求不建表，只记日志与指标（D37 第 2 条）。

**改动**
- **core `com.jabiz.inbound`**（纯 Java，没有 JSON 库）：
  - `InboundSignatureScheme`：`verify(请求头, 正文字节, 密钥列表, 时刻, 容差) → InboundVerification`。
  - `InboundVerification`：通过，或原因 `MISSING_HEADER` / `MALFORMED` / `NO_MATCH` / `TOO_OLD` / `TOO_NEW`。
  - `StripeSignature`、`HmacSha256Signature`、`InboundSchemes.of(名)`。
  - `WebhookSignature` 增加 `matchesAny`。
  - `core/build.gradle.kts` 的覆盖率门禁加入 `com.jabiz.inbound.*`。
- **runtime `com.jabiz.runtime.inbound`**：
  - `InboundWebhookProperties`：`@ConfigurationProperties("jabiz.inbound-webhooks")`，`providers.<名>` 下有 `scheme`、`secrets`、`event-types`、`tolerance`、`max-body-size`、`rate-limit.per-minute|max-clients`；`toString` 遮蔽密钥。
  - `InboundWebhookChecks`：类别 `INBOUND`，一次报全。检查名字 `[a-z][a-z0-9-]{0,39}`、未知方案、缺少或过短的密钥、白名单为空、拼出的类型非法、容差和大小越界。
  - `InboundWebhookWebFilter`、`InboundWebhookController`（WebFlux，读原始正文）。
  - `InboundReceiver`：控制器与场景回放共用的接收逻辑。
  - `InboundEventExtractor`（Jackson）、`InboundProcesses`（`INBOUND_RECEIVE` 和 Bean）、`RecordInboundEvent`。
  - `LoadInboundEvent`：公开的平台步骤。
  - `InboundEvents`：事件名、`InboundEventRef` 和 `input(DomainEvent)`。
  - `InboundEntities`、`InboundPermissions`（`inbound.read`、`inbound.write`、`inbound.receive`）、`InboundRejectedException`。
- **runtime 其他**：
  - `SecurityConfig.PUBLIC` 加 `POST /api/inbound/*`，它同时不经认证转换器，带过期令牌也不会得到 401。
  - `PlatformObservations.INBOUND = "jabiz.inbound.receive"`，标签只有 `provider`、`outcome`、`reason`。
  - `PlatformErrorCodes.INBOUND_REJECTED` 与三语消息；`ProblemStatuses` 映射为 400。
  - 平台权限目录（同 `mail.read` 的登记处）。
- **场景回放**：步骤 `inbound: {provider, body, at?}`，用配置的密钥签名后调用 `InboundReceiver`，然后接 `deliverEvents: true`。
- **app**：
  - `application-dev.yml` 与测试配置中的提供方 `demo-pay`（`scheme: stripe`，`secrets: [${JABIZ_DEMO_PAY_WEBHOOK_SECRET:…dev}]`）；`application.yml` 中不放。
  - `commerce.CommercePayments`：订阅 `commerce.payment-received`，事件 `jabiz.inbound.demo-pay.payment_intent.succeeded`。
  - 流程 `ORDER_RECORD_PAYMENT`：`LoadInboundEvent` → 计算出 `data.object.metadata.orderNo`、`amount_received`、`id` → `LoadEntity` 订单 → 写 `paidTime`、`paymentRef`（`processOnly`）。金额不符或找不到订单时，`CreateTask` 交给持有 `commerce.order.write` 的人，而不是拒绝（拒绝会让消费者无限重试）。
  - 应用迁移 `V17__order_payment.sql`（按合并顺序编号），三语消息。
  - 可选的手工演示脚本 `tools/demo/inbound-demo.sh`：用 openssl 签名后 curl。
- **文档**：
  - 11 新增 §2.5 入站 Webhook；10 的匿名接口清单；15 §6 限流同样适用；13 观测；21 §1（入站事件不进审计，同 `MailAttempt`）。
  - 07 场景步骤 `inbound`；D37 的实现说明；`platform-features.md` 删去"不做"并新增一节；CLAUDE.md 第 4 节的引用不变。
  - OpenAPI 快照与 `pnpm gen:api`。

**测试**
- **core 单元**：
  - `StripeSignatureTest`：固定向量，在注释中给出 openssl 计算方式；多个 `v1` 和换密钥；忽略 `v0`；空白与顺序；缺 `t`、重复 `t`、`t` 非数字；容差边界（正好等于、超过 1 秒、未来）；错密钥；改一个字节。
  - `HmacSha256SignatureTest`：与 `WebhookSignature.sign` 往返。
  - jqwik：任意正文和密钥，签名后验证通过；任意单字节变化后验证失败。
- **runtime 单元**：
  - `InboundWebhookChecksTest`：所有问题一次报出。
  - `InboundEventExtractorTest`：缺 `id` 或 `type`、正文不是对象、`id` 过长、通用格式的请求头。
  - `InboundWebhookPropertiesTest`：`toString` 中没有密钥。
- **集成 `InboundWebhookIT`**（`backend/app`，真实 PostgreSQL，`WebTestClient`）：
  - 正确签名 → 200；存档正文的 SHA-256 与发送的字节相同；Outbox 事件类型正确，载荷中没有正文；`deliverPending` 后示范流程只执行一次，订单已付款。
  - 同一事件号再次到达（正文相同或不同）→ 200，仍只有一行、一个事件；4 路并发的重复 → 一行。
  - 签名错、正文被改、密钥错、超出容差（过旧、过新）、缺头、不是 UTF-8、不是 JSON → 400 且响应正文相同；`sys_inbound_event`、Outbox、`op_process` 中都没有新行。
  - 大于 1 MB 的正文，带 `Content-Length` 和分块两种 → 400，不存储。
  - 白名单外的类型 → 200，不存储、无事件。
  - 未知提供方 404；GET 405；带垃圾 `Authorization` 头照常处理（不是 401）。
  - 超限 → 429 带 `Retry-After`；伪造的 XFF 不能绕过（16b-1 合入后）。
  - 第二个密钥（换用中）签名的请求被接受。
  - 消费者第一次失败 → Outbox 退避重试，效果只产生一次。
  - 管理员经 `/api/processes/INBOUND_RECEIVE` 调用被拒。
  - 没有 `inbound.read` 读数据视图 403；列表不含正文，详情含正文。
  - `op_process.input_summary` 中没有正文。
  - 通用 `hmac-sha256` 提供方：平台自己的出站 Webhook 投到本机的入站接口被接受，验证 D33 与 D37 格式对称。
  - `sys_inbound_event` 上没有执行过 UPDATE / DELETE。
- 场景 `commerce/order_payment.yml`。`PlatformSchemaMigrationTest`、启动检查、`ArchitectureTest` 照常通过；BlockHound 开启（HMAC 只占 CPU，在事件循环上执行可以接受）。

**风险**
- 每个请求最多 1 MB 留在内存中，由限流、`Content-Length` 预检和 Netty 的连接数限制。
- Stripe 的投递来自少数地址，按地址限流可能挡住突发；被挡的事件由 Stripe 重试（最长 3 天）。缺省值可按提供方配置。
- 测试与场景使用固定的 `Clock`，签名时间必须取同一个时钟。
- 原样正文含个人信息，按 D5 只追加、不能删除（Q5）。
- 消费者重试用尽后由运维处理，没有重新投递的工具（Q8）。
- 依赖唯一键冲突时约束名能被正确识别。
- 与 16b-1（`ClientAddresses`、V32）的合并顺序。

**验收标准**
- [x] `stripe` 与 `hmac-sha256` 的验签是 core 中的纯函数：多个 `v1`、换密钥、时间容差，常量时间比较（`StripeSignatureTest`、属性测试）。
- [x] 验签失败、超出容差、超过 1 MB 一律 400 且不存储；白名单外 200 不存储；重复（含并发）200 且只有一行（`InboundWebhookIT`）。
- [x] 接受的事件原样存档在只追加的 `sys_inbound_event`，经 Outbox 以 `jabiz.inbound.<提供方>.<类型>` 交给流程，只处理一次、失败重试；请求中不执行业务流程。
- [x] 正文只有持有 `inbound.read` 才能读，不进操作摘要、日志和 Outbox 载荷；应用可声明保留策略。
- [x] `/api/inbound/**` 匿名但按地址限流；配置问题在启动时一次报全（`INBOUND`）。
- [x] 示范 `demo-pay` → `ORDER_RECORD_PAYMENT` 可运行，场景 `commerce/order_payment` 通过；没有任何对 Stripe 的网络调用。
- [x] 11 §2.5、10、15、21、07、D37 实现说明、功能清单已更新；`./gradlew check`、OpenAPI 快照与生成的类型已更新。

**不在本阶段**：Stripe 以外的提供方方案（如 Slack、GitHub 的签名方式，需要时加 core 方案即可）、重新投递的工具、入站事件的物理删除或匿名化、来源 IP 白名单（Q4）。

**确认**（2026-10-11）：计划与其中的待确认点（Q1–Q8）全部按计划中的缺省处理。即：
Q1 事件载荷只带引用，正文以 `LoadInboundEvent` 读取；Q2 正文按严格 UTF-8 存 `text` 并存 SHA-256；Q3 各种 400 用同一个 `INBOUND_REJECTED`，未知提供方 404；
Q4 限流按提供方设置，缺省每地址每分钟 120，不做来源 IP 白名单；Q5 原样正文只追加保存，应用可声明保留策略进入到期报告，物理删除另议；
Q6 时间容差同时拒绝过旧与过于靠后的时间戳；Q7 示范在 `SalesOrder` 上记 `paidTime` / `paymentRef`，提供方配置只在 dev 与测试配置中；Q8 不做重新处理的工具。

**完成情况（分支 `1.2/phase-16d-inbound-webhooks`）**：平台迁移 `V34__inbound_webhooks.sql`，示范应用 `V17__order_payment.sql`；
测试 core `StripeSignatureTest`（9，openssl 计算的固定向量）、`HmacSha256SignatureTest`（5）、属性测试 `InboundSignatureProperties`（2 × 300 次）；
runtime `InboundEventExtractorTest`（6）、`InboundWebhookChecksTest`（4）、`InboundWebhookPropertiesTest`（2）、`InboundReceiverTest`（7）、`InboundSubscriptionChecksTest`（2）、
`LoadInboundEventTest`（2）、`ScenarioParserTest` 补一条；app `CommercePaymentsTest`（5）、`InboundWebhookIT`（18，真实 PostgreSQL，服务监听真实端口）；
场景 `commerce/order_payment.yml`。`./gradlew check` 与 `pnpm lint typecheck test check:api` 通过。
验收标准逐条对应：验签与属性测试见 core；400 / 不存储（含响应正文逐字节相同，`sys_inbound_event`、Outbox、`op_process` 均无新行）、1 MB（带长度与分块）、
白名单外、重复与 4 路并发见 `InboundWebhookIT`；只处理一次与失败重试见其出站→入站用例（消费者第一次失败）；`input_summary` 中正文为 `***`、Outbox 载荷只有引用、
日志中没有正文（`OutputCaptureExtension`）、表上没有 UPDATE / DELETE（SQL 记录与触发器）；`inbound.read` 与保留策略（示范声明 7 年）；限流 429 与伪造的 `X-Forwarded-For`；
启动检查 `INBOUND`；示范与场景不访问网络。

与计划的出入：
- **事件号与类型只取已签名的正文**：`hmac-sha256` 取 D33 正文的 `eventId` / `eventType`，而不是计划中的请求头 `X-Jabiz-Event-Id` / `X-Jabiz-Event-Type`；
  这两个头不在 D33 的签名范围内（只签时间戳与正文），若取自请求头，截获者可在容差内重放同一正文并换掉事件号（绕过去重）或类型（换处理流程）。头仍可出现，但必须与正文一致，否则 400。
- **正文不是 `InboundEvent` 的字段**（评审后另放在 `sys_inbound_event_body`）：数据视图的列表接口返回实体的全部字段（不只列表列），为使"列表不含正文"成立，`InboundEvent` 只有 `bodySha256`，
  正文以新接口 `GET /api/inbound-events/{id}/body`（`inbound.read`，`no-store`）逐个读取。数据视图为只读（`readOnly`，同 `MailAttempt`），不是计划写的 `processOnlyWrites`。
- **流程只有一个步骤**：`RecordInboundEvent` 插入行后直接经 `EventPublisher` 发布，因为 `PublishEvent` 的事件类型在定义时固定，而这里的类型取决于提供方与外部类型。
- 输入组件名为 `rawBody` 而不是 `body`：`@Sensitive` 的组件名在所有 JSON 中遮蔽，`body` 会误伤其他流程与事件中同名的属性。
- `InboundEvents.ref(event)`（计划写作 `input`）返回 `InboundEventRef`；`LoadInboundEvent.of(提供方, 类型, 编号, 键)` 给出 `ReceivedEvent`（`at("a.b.c")` 取路径值）；步骤只允许系统身份或持有 `inbound.read` 的执行者。
- 观测 `jabiz.inbound.receive` 的标签为 `provider`、`result`（`ACCEPTED` / `DUPLICATE` / `IGNORED` / `REJECTED` / `FAILED`）、`reason`，外加所有平台观测共有的
  `outcome` / `status`（`outcome` 已被平台占用，故结果放在 `result`）；另有 `jabiz.inbound.rate_limited`。
- 示范的复核待办交给 `commerce.order.place`（订单数据视图的写权限；示范中没有 `commerce.order.write`）；`ORDER_RECORD_PAYMENT` 声明不授予任何人的 `commerce.order.pay`，只由消费者以系统身份运行。
- 接收前先查已有的行（重复投递不占操作与序号），并发的重复仍以唯一键 `sys_inbound_event_external_key` 识别。`Stripe-Signature` 重复或多于 16 项即拒绝；`livemode` 不是布尔即拒绝；
  JSON 不允许重复键与尾随内容；`Content-Type` 只保留前 100 个可见 ASCII 字符。
- 场景步骤多一个可选的 `outcome`（缺省 `ACCEPTED`，可写 `DUPLICATE` / `IGNORED` / `REJECTED`）。

**评审后的修订**（安全 S1–S4、代码评审 R1–R10，11 §2.5 与 D37 实现说明已同步；每项先写失败的测试）：
- S1 示范消费者不再信任事件内容：`LoadInboundEvent.of(提供方, 类型, …)` 必须声明它处理的提供方与类型，不符即失败；`ORDER_RECORD_PAYMENT` 先拒绝系统以外的执行者
  （`internal()` 只是不进目录），核对模式（`commerce.payments.accept-test-mode`，示范为 true）与币种 `jpy`，不符登记待办；Javadoc 写明 Stripe 金额以最小货币单位表示。
  测试：`CommercePaymentsTest`（5），IT 中管理员经流程接口调用 403、`it-peer` 的消费者读 `demo-pay` 的事件失败。
- S2 正文移到单独的只追加表 `sys_inbound_event_body`（同一事务写入，修改了尚未合并的 V34，加入 `PLATFORM_TABLES`）；`LoadInboundEvent` 与正文接口改为联表读取。
  IT 断言 `sys_inbound_event` 没有 `body` 列，两张表都没有执行过 UPDATE / DELETE。
- S3 数值的十进制指数绝对值超过 1000：接收时 400（原因 `number_out_of_range`），`LoadInboundEvent` 解析时也拒绝（`InboundEventExtractorTest`、`LoadInboundEventTest`）。
- S4 11 §2.5、15 §6 与 D37 写明：在未配置为可信代理的代理之后，所有发送方共用一个限流桶。
- R2 新的启动检查 `InboundSubscriptionChecks`：订阅了已配置提供方未列出的类型为错误，列出却无人订阅为警告（`InboundSubscriptionChecksTest`）。
- R3 `InboundReceiverTest`（Mockito 替身）：唯一键 `EXTERNAL_KEY` → `DUPLICATE`，其他约束名照常抛出；IT 以 `pg_constraint` 断言约束名。
- R4 出站→入站的重试用例先排空（`deliverPending()` 为 0，至多 50 轮）再设失败，`HANDLED` 只看本用例的事件号。
- R5 限流与 1 MB 的用例经真实端口（`WebTestClient.bindToServer`）：伪造的 `X-Forwarded-For` 来自不可信的 127.0.0.1 不能绕过，带长度与分块的超限都 400，正好 1 MB 被接受；
  本类开启 Netty 的 PARANOID 泄漏检测并断言没有服务器端读取的缓冲区泄漏（测试自己的 HTTP 客户端的报告不计）。
- R6 观测 `result` 改为与 `OutboxDeliverer` 一样的大写（`ACCEPTED` / `DUPLICATE` / `IGNORED` / `REJECTED`），意外错误为 `FAILED` 与 `reason=error`；
  以 `TestObservationRegistry` 测试（runtime 新增测试依赖 `micrometer-observation-test`）。
- R7 / R8 复核待办的标题含金额、币种与原因代码，空值显示 `-`、发送方的值只显示可打印的前 40 个字符；找到订单时指向订单；来源键 `payment:<提供方>:<外部事件号>`
  （过长时用其 SHA-256）；付款编号（`[A-Za-z0-9_-]{1,255}`）与订单号（订单号规则）格式不对也登记待办而不是失败。场景快照随之更新。
- R9 补测：`LoadInboundEvent` 的 403 与 404（IT）、小数为 `BigDecimal`（`LoadInboundEventTest`）、`InboundEvent` 出现在到期报告中（IT）、`Content-Type` 的处理（`InboundReceiverTest`）。
- R10 `secrets` / `event-types` 中的空项不再在绑定时抛出 NPE，而由 `INBOUND` 检查报告（空白类型同样）；测试的 `freePort` 绑定失败时重试。

**已知问题**：限流在内存中、按实例计数，所有经 `WebTestClient` 绑定上下文的测试请求共用地址 `unknown`；每个请求最多 1 MB 在内存中，HMAC 在事件循环上计算；
原样正文只追加、不能删除，到期只进报告（物理删除另议）；消费者重试用尽后没有重新投递的工具；通用后台没有显示正文的页面（只有接口）；
既有场景的 `SalesOrder` 快照未重写（新字段为空，比较时不受影响）；`V34` / `V17` 须与并行的 16e（V35 / V18）按合并顺序协调。
**将另行提议（平台全局，需用户决定，本阶段不实现）**：`internal()` 的流程默认拒绝系统身份以外的调用者。目前 `internal()` 只使流程不进目录，权限仍照常检查，
因此每个内部流程（如 `INBOUND_RECEIVE`、`WEBHOOK_DELIVER`、示范的 `ORDER_RECORD_PAYMENT`）都要在自己的步骤中拒绝其他调用者。

### 16e 外部服务声明与异步外部作业（4.5–6 天，分 16e-1 / 16e-2 两个 PR）

决策 D38。比阶段表的 3–4 天多 1.5–2 天：领取、租约、取消的并发正确性，用量记录，以及完成流程的回调都需要单独测试。

**现状（`1.2/platform`）**
- **`BlockingStep`**（core）：由 `ProcessExecutor.dispatch` 在 `boundedElastic`（虚拟线程）上执行，约定不访问数据库；对出站调用没有任何限制或观测。平台唯一的出站 HTTP 是 `SendWebhook`（JDK `HttpClient` 异步、`Redirect.NEVER`，`WebhookChecks.refusal` 只允许 https、http 只限本机、主机须在白名单中）。
- **`AFTER_COMMIT`**：进程内按 `RetryPolicy` 重试，记录在 `op_process_after_commit`，不做持久化重试（06 §4）。
- **定时任务与事件**：`JobDefinition` 只有 cron，`JobRunner` 用 ShedLock；Outbox 消费者在事务中运行流程（D38 已放弃用它做长调用）。
- **可复用的部件**：`FindOrphanFiles` 中的 `FOR UPDATE SKIP LOCKED`、`StorageEngine.inTransaction / inNewTransaction`、`ProcessExecutor.executeChild`、`Outbox.append`、`PlatformObservations`、16a 的 `CheckedStep` 与只读平台实体的写法。
- **`ArchitectureTest`（app）**：只禁止业务代码使用 Reactor 和 `StepHandler`、读系统时钟，对网络没有规则。
- 没有任何用量记录。

#### 16e-1 外部服务声明、阻塞步骤中的调用（1.5–2 天）

**16e-1 状态**：☑ 已完成（分支 `1.2/phase-16e1-external-services`，PR 待建）。完成说明见本节末尾。

**要求**
1. **声明**（core `com.jabiz.external.ExternalService`，Bean）：
   ```java
   ExternalService.define("demo-ai", s -> s.baseUrl("https://ai.example.com/v1").allowedHosts("ai.example.com")
       .secret("apiKey", "JABIZ_DEMO_AI_KEY").connectTimeout(ofSeconds(5)).requestTimeout(ofSeconds(30))
       .idempotencyHeader("Idempotency-Key").maxResponseSize(4 * 1024 * 1024))
   ```
   - 名字 `[a-z][a-z0-9-]{0,39}`；环境变量名 `[A-Z][A-Z0-9_]*`。
   - 配置 `jabiz.external-services.<名>.base-url | allowed-hosts` 可以按环境覆盖，测试和开发指向本地桩服务（Q10）。
2. **调用**（core 接口，runtime 实现）：
   - `ExternalServices#http(服务)` 返回同步的 `ExternalHttp`；`Request` 有方法、相对路径或白名单内的绝对地址、请求头、正文、不超过服务上限的超时、幂等键；`Response` 有状态、请求头、字节或文本。`ExternalServices#secret(服务, 名)` 取密钥。
   - runtime 的 `JdkExternalHttp`：
     - 每个服务一个 JDK `HttpClient`（`Redirect.NEVER`，3xx 原样返回）。
     - 每次请求都检查主机（同 `WebhookChecks.refusal` 的规则，抽出为共用的 `OutboundAddresses`）。
     - 超时、响应大小上限，观测 `jabiz.external.call`（标签只有 `service` 与 `outcome`：2xx/4xx/5xx/timeout/refused）。
     - 在非阻塞线程上调用即抛 `IllegalStateException`（只能在 `BlockingStep` 或作业处理器中调用）。
3. **调用范围**：`ProcessExecutor.dispatch` 在执行 `BlockingStep` 时，在该虚拟线程上设置 `ExternalCallScope`（ThreadLocal，执行完即清除），内容为 `processSeqId`、步骤名、是否试运行。
   - 试运行中缺省拒绝外部调用，服务声明 `.allowInDryRun()`（只读、幂等的调用）才放行（Q15）。
   - `ExternalServices.idempotencyKey(后缀)` 返回 `jabiz-<processSeqId>-<后缀>`：`AFTER_COMMIT` 重试时不变，可交给提供方去重。
4. **密钥**：启动时经 `Environment` 读取，只保存在内存中，不进日志、`toString` 和异常消息。缺失时报错；`dev` 下是告警，调用时才失败。
5. **启动检查 `EXTERNAL`**：名字唯一且合法、白名单非空、基础地址的主机在白名单中且为 https（http 只限本机）、超时为正且有上限、环境变量缺失。一次报全。
6. **ArchUnit**（`app` 的 `ArchitectureTest`）：业务包不得依赖 `java.net.http..`、`java.net.Socket`、`java.net.URLConnection` / `HttpURLConnection`、`URL#openConnection|openStream`、`javax.net..`、`org.springframework.web.reactive.function.client..`、`org.springframework.web.client..`。使用官方 SDK 的方式见 Q9；应用分支怎样得到这条规则见 Q21。
7. 文档：06 新增 §2.x"外部调用"（D38 第 1、2 条，`AFTER_COMMIT` 或幂等键）；CLAUDE.md 第 4 节已写明，不改。

**16e-1 完成说明**
- 实现：core `com.jabiz.external`（`ExternalService`、`ExternalHttp`（`Request` / `Response`）、`ExternalServices`、`ExternalCallException`，覆盖率门禁已加入）；
  runtime `com.jabiz.runtime.external`（`ExternalServiceRegistry`、`ExternalChecks`（类别 `EXTERNAL`）、`JdkExternalHttp`、`ExternalServicesImpl`、`ExternalCallScope`）；
  `web/OutboundAddresses`（`WebhookChecks.refusal` 抽出，两处共用）；`ProcessExecutor.dispatch` 设置 `ExternalCallScope`，试运行经 Reactor 上下文传给子流程的阻塞步骤；
  `PlatformObservations.EXTERNAL_CALL`；共用 ArchUnit 规则 `PlatformArchRules.noDirectNetworkAccess`（runtime 测试夹具，Q21）。06 §2.3、07、11 §2.4、13、D38 实现说明、功能清单与教程已更新。
- 示范：`demo-ai`（`ModerateText.DEMO_AI`，`allowInDryRun`）；新流程 `PRODUCT_RENAME`（`actsOn Product`，权限 `commerce.product.write`）以阻塞步骤 `ModerateText`
  审核新名称，被判为不当即 422 `COMMERCE_TEXT_INAPPROPRIATE`。没有迁移。手工演示的桩服务 `tools/demo/ai-stub/AiStub.java`（Q20，16e-2 再加 `/v1/generate`）。
- 测试：core `ExternalServiceTest`、`ExternalHttpTest`；runtime `OutboundAddressesTest`、`ExternalChecksTest`、`JdkExternalHttpTest`（本地 `HttpServer`）；
  app `ExternalServiceIT`（`StubAiServer`）与 `ArchitectureTest` 的正例与反例（`archfixture.DirectNetworkCalls`）。
- 与计划不同之处：
  - 失败为 core 的 `ExternalCallException`，API 502 `EXTERNAL_CALL_FAILED`（三语；参数为服务名与种类），步骤也可用它报告不可用的回答（`BAD_RESPONSE`）。
  - 在阻塞步骤之外（没有 `ExternalCallScope`）调用同样拒绝，不只是非阻塞线程；`secret` 与 `idempotencyKey` 也只在阻塞步骤中可用。16e-2 的作业处理器将设置自己的范围。
  - D38 第 1 条的"重试策略"不在服务声明中：按 Q22 不自动重试，需要重试的调用放提交后步骤。
  - `platformCheck` 不检查密钥（`PlatformCheckLauncher` 传 `jabiz.external.missing-secrets=ignore`：静态校验没有部署的环境）；`dev` 中为告警。
    因此非 `dev` 启动示范应用还需要 `JABIZ_DEMO_AI_KEY`（任意值）：CI 的 e2e 作业随机生成，`docker/app-entrypoint.sh` 缺省生成占位值，CLAUDE.md 第 6 节与快速上手已注明。
  - 示范流程是新的 `PRODUCT_RENAME`（计划只写了 `ModerateText`；16e-2 的商品文案流程另加）。
- 评审后的修改（代码评审与安全评审）：
  - 请求头：值只允许可见 ASCII、空格与制表符，客户端自己设置的头（`Host`、`Content-Length`、`Transfer-Encoding`、`Proxy-*` 等）不能设置，名字不区分大小写；
    JDK 客户端自己的拒绝变为被拒的调用（502），不带含值的 JDK 消息。绝对地址须与基础地址的协议、端口相同。`Response.text()` 遇非法字符集名按 UTF-8。
    `Request` / `ExternalService` 的 `toString` 不含查询与第一段之后的路径。
  - `ExternalCallScope` 不能伪造：只有 `ProcessExecutor` 能打开（`open` 检查调用方），新的共用规则 `PlatformArchRules.noPlatformInternals` 禁止业务包依赖
    `com.jabiz.runtime.external`；`noDirectNetworkAccess` 增加 Spring 的 `http.client`、Netty / Reactor Netty、`UrlResource`、`URL#getContent`、
    XML 解析器的 `parse(String uri)`（护栏，不是沙箱）。
  - 导入：行的外部调用失败是该行的问题 `EXTERNAL_CALL_FAILED`，预览（试运行）与提交都不再失败为 500。
  - `EXTERNAL` 一次报全：重复的声明报告自己的问题；`jabiz.external-services` 以文本读入，转换失败是 `EXTERNAL` 的问题而不是启动失败；`missing-secrets` 增加 `ignore`，消息改写。
  - 失败种类的文字三语（消息 `EXTERNAL_CALL_FAILED.kind.<种类>`；`MessageCatalog` 的通用规则：参数值有 `<代码>.<参数>.<值>` 的消息即显示其文字。
    评审建议的键名为 `external.kind.*`，改用这一通用规则，以便导入问题的参数仍是原值）。
  - 测试桩：通用的 `StubHttpServer` 移到 runtime 测试夹具（应用分支可复用），`app` 的 `StubAiServer` 只保留审核的缺省应答。
  - Docker Compose 增加服务 `ai-stub`（`eclipse-temurin:21-jdk` 直接运行 `tools/demo/ai-stub`，与 `app` 共用网络，`app` 以 `http://localhost:8091/v1` 调用）；
    入口脚本在提供了真实密钥而地址仍是示例地址时拒绝启动。CLAUDE.md 第 6 节本地开发一行补上 `JABIZ_DEMO_AI_KEY`。
  - 示范的说法改为"只有改名流程审核"：通用表单与数据视图 API 写入的商品名不经审核（未改为 `processOnly()`）。
  - 测试补充：在计算步骤中调用得到的具体 `IllegalStateException`、试运行传到子流程、步骤失败后范围已清除、经整个流程的超时（502）。
- 已知限制：主机白名单按名字比较，不解析 IP（DNS 指向内网地址不在检查之内，同 Webhook）；超时依靠 JDK 客户端取消请求，卡住的连接最迟随客户端关闭释放；
  JDK 客户端沿用 JVM 的代理设置（`https.proxyHost` 等）；官方 SDK 不在本阶段（Q9）。请求头的值只能是 ASCII，非 ASCII 的值须由调用方编码。
  示范门户允许自助注册而邮件未开启，`platformCheck` 有一条 `SECURITY` 告警（开启邮件需要 SMTP 配置，演示与 CI 没有，故保留）。
  本环境没有 Docker 守护进程：Compose 的改动只经 `docker compose config` 校验，`ai-stub` 只在本机以 `java tools/demo/ai-stub/AiStub.java` 验证过；
  CI 的 compose 作业只启动 `app`，不受影响。

#### 16e-2 异步外部作业（3–4 天）

**16e-2 状态**：☑ 已完成（分支 `1.2/phase-16e2-external-jobs`，PR 待建）。完成说明见本节"验收标准"之前。

**要求**
1. **作业类型**（core `ExternalJobType`，Bean）：
   ```java
   ExternalJobType.define("commerce.product-copy", ProductCopyInput.class, ProductCopyResult.class, t -> t
       .handler(ProductCopyHandler.class).services("demo-ai").timeout(ofSeconds(90))
       .retry(3, ofSeconds(10), ofMinutes(10)).maxConcurrency(2)
       .onCompleted("PRODUCT_COPY_APPLY").onFailed("PRODUCT_COPY_FAILED"))
   ```
   - 处理器 `ExternalJobHandler<I, R>`（core，同步）：`ExternalJobResult<R> run(I input, ExternalJobContext ctx)`。
   - `ExternalJobContext`：`jobId`、`attempt`、`idempotencyKey()`（固定为 `jabiz-job-<jobId>`，各次尝试相同）、`deadline`、`http(服务)` 与 `secret(…)`（只限声明的服务）。处理器不访问数据库，与阻塞步骤同样的约束。
   - `ExternalJobResult.of(值).usage("promptTokens", 812)`：用量名为 `[a-zA-Z][A-Za-z0-9._-]{0,63}`，数量为非负整数。
   - `ExternalJobException.permanent(码, 消息)` 不重试；其他异常和超时按可重试处理。
2. **登记**：步骤 `StartExternalJob.of(类型, ctx -> 输入).reference(ctx -> …).outputKey("jobId")` / `.when(…)`（runtime，平台 I/O 步骤）在流程事务内插入 `sys_external_job`（请求人为根操作的操作人，带 `process_seq_id`），作业号写入上下文。
   - 输入含 `@Sensitive` 值 → 违规 `EXTERNAL_JOB_INPUT_SECRET`；JSON 超过 64 KiB → `EXTERNAL_JOB_INPUT_TOO_LARGE`。
   - 回滚或试运行即没有作业。流程带 `Idempotency-Key` 时，重放返回同一个作业号。
3. **执行器** `ExternalJobExecutor`：
   - 配置：`jabiz.external-jobs.executor.enabled`（测试关闭）、`poll-interval` 1 s、每实例的 `max-in-flight` 8。测试调用 `runPending()`。
   - **领取**（短事务）：
     - 对每个类型先 `pg_advisory_xact_lock(hashtext('jabiz.external-job:'||类型))`，统计有效领取数（有领取行、无尝试结果、租约未到期），得到剩余名额（Q11）。
     - 选出到期的作业：没有最终结果、没有取消、没有有效领取、首次执行或上次可重试且已过退避（`initial × 2^(n−1)`，不超过上限，时间取 `Clock`）。`FOR UPDATE OF j SKIP LOCKED LIMIT 名额`。
     - 插入 `sys_external_job_claim (job_id, attempt_no)`，租约到期 = 超时 + 30 秒。真正的保证是主键：竞争失败者在插入时冲突后跳过。
     - 租约过期而没有结果的领取，由下一次领取补记一次尝试 `LEASE_EXPIRED`（可重试）。
   - **执行**：处理器在 `boundedElastic` 上运行，带 `Mono.timeout`（尽力中断），**没有任何数据库事务或连接被占用**。
   - **记录**（独立事务）：
     - 插入 `sys_external_job_attempt`（`SUCCEEDED` / `FAILED` / `TIMED_OUT`、是否可重试、错误码、遮蔽后的说明、耗时）和 `sys_external_job_usage`（失败的尝试也记录已消耗的用量）。
     - 成功、不可重试或重试用尽、或执行中已被取消时，插入 `sys_external_job_outcome`（主键 `job_id`，只有一个最终结果）：状态，结果 JSON 不超过 256 KiB（超过即 `FAILED`，码 `RESULT_TOO_LARGE`），并 `Outbox.append("jabiz.external-job.finished", {jobId, jobType, status})`。
     - 迟到的僵尸实例在主键冲突后丢弃自己的结果。
4. **完成**：平台订阅 `jabiz.external-jobs` 接收 `jabiz.external-job.finished`，运行内部流程 `EXTERNAL_JOB_COMPLETE`（系统身份）。其步骤 `RunExternalJobCallback` 读取作业和结果，以 `executeChild` 调用声明的流程：
   - 成功：输入 `ExternalJobCompletion(jobId, jobType, requestedBy, reference, result（按声明的类型反序列化）, usage, attempts, finishedTime)`。
   - 失败：输入 `ExternalJobFailure(…, errorCode, errorMessage)`。
   - `CANCELLED` 不回调（Q13）。只调用一次、失败重试都沿用 D14。
   - 完成与失败流程必须是 `internal()`（否则任何人都能伪造结果），由它们以 `CreateTask` / `SendMail` 通知请求人。
5. **取消**：`POST /api/external-jobs/{id}/cancel` → `EXTERNAL_JOB_CANCEL`。请求人本人，或持有 `external-job.cancel` 的人；他人 404。先对作业行 `FOR UPDATE`，与领取串行。
   - 插入 `sys_external_job_cancel`；没有有效领取则同时写最终结果 `CANCELLED`。
   - 执行中被取消的，执行器完成后写 `CANCELLED` 并丢弃结果。
   - 已结束的作业 → 422 `EXTERNAL_JOB_FINISHED`。
6. **查看**：`GET /api/external-jobs/{id}`（请求人本人或 `external-job.read`）返回状态（`QUEUED` / `RUNNING` / `WAITING_RETRY` / `SUCCEEDED` / `FAILED` / `CANCELLED`）、尝试次数、时间、用量合计、`reference`，不含输入与结果（Q14）。
   - 只读平台实体 `ExternalJob`、`ExternalJobAttempt`、`ExternalJobUsage` 的数据视图（`external-job.read`）供后台查看。
   - 报表模板 `jabiz.external_job_usage`：按类型、用量名、月份汇总。平台不计费。
7. **观测**：`jabiz.external.job`（标签 `job_type`、`outcome`）；计数器 `jabiz.external.usage`（标签 `job_type`、`metric`），加上数量。
8. **启动检查 `EXTERNAL`（扩充）**：
   - 类型名唯一且合法；处理器恰好一个 Bean；服务已声明。
   - 完成与失败流程存在、是 `internal()`、输入类型正确。
   - 超时、重试、并发为正；输入与结果是 record，输入中没有 `@Sensitive` 组件。
   - `StartExternalJob` 引用的类型已声明（`CheckedStep`）。
9. **场景回放**：
   - `runExternalJobs: true`：执行到没有到期的作业为止。
   - `completeExternalJob: {jobType, reference?, result, usage, status?}`：不调用处理器，经同一记录路径写入结果，使应用的场景不依赖外部服务（Q17）。

**表与迁移**（`db/jabiz/V37__external_jobs.sql`，16k 先合并（V36），按合并顺序编为 V37；全部只追加并执行 `jabiz_protect_append_only`，都有主键（D27 封存），加入 `PLATFORM_TABLES`）

- `sys_external_job`：
  - 列：`job_id uuid` 主键、`job_seq bigint GENERATED ALWAYS AS IDENTITY UNIQUE`、`job_type varchar(100)`、`input text`、`reference varchar(200)`、`requested_by text`、`process_seq_id`（外键指向 `op_process`）、`created_time`。
  - 索引：`(job_type, job_seq)`、`(requested_by, created_time)`、`(reference)`。
- `sys_external_job_claim`：`(job_id, attempt_no)` 主键，`instance_id varchar(100)`、`claimed_time`、`lease_until`。
- `sys_external_job_attempt`：`(job_id, attempt_no)` 主键，外键指向领取表；`outcome`（CHECK：`SUCCEEDED` / `FAILED` / `TIMED_OUT` / `LEASE_EXPIRED`）、`retryable`、`error_code varchar(100)`、`error_detail varchar(2000)`、`duration_ms`、`finished_time`。
- `sys_external_job_usage`：`(job_id, attempt_no, metric)` 主键，`quantity bigint`。
- `sys_external_job_cancel`：`job_id` 主键，`cancelled_by`、`cancelled_time`、`process_seq_id`。
- `sys_external_job_outcome`：`job_id` 主键，`status`（CHECK：`SUCCEEDED` / `FAILED` / `CANCELLED`）、`result text`、`error_code`、`error_detail`、`attempts`、`finished_time`。

`SELECT … FOR UPDATE` 只加行锁，不触发只追加表的 UPDATE 触发器。

**改动**
- **core**：
  - `com.jabiz.external`：`ExternalService`、`ExternalHttp`（`Request` / `Response`）、`ExternalServices`、`ExternalJobType`、`ExternalJobHandler`、`ExternalJobContext`、`ExternalJobResult`、`ExternalJobException`、`ExternalJobCompletion`、`ExternalJobFailure`。
  - 错误码 `EXTERNAL_JOB_INPUT_SECRET`、`EXTERNAL_JOB_INPUT_TOO_LARGE`、`EXTERNAL_JOB_FINISHED` 与三语消息；覆盖率门禁加入 `com.jabiz.external.*`。
- **runtime `com.jabiz.runtime.external`**：
  - `ExternalServiceRegistry`（`PlatformCheck`）、`ExternalServicesImpl`、`JdkExternalHttp`、`ExternalCallScope`、`ExternalChecks`、`ExternalProperties`。
  - `StartExternalJob`、`ExternalJobExecutor`、`ExternalJobRecorder`、`ExternalJobProcesses`（`EXTERNAL_JOB_COMPLETE`、`EXTERNAL_JOB_CANCEL`、订阅）、`RunExternalJobCallback`。
  - `ExternalJobController`、`ExternalJobEntities`、`ExternalJobPermissions`（`external-job.read` / `cancel` / `write` / `complete`）。
- **runtime 其他**：
  - `ProcessExecutor.dispatch` 设置 `ExternalCallScope`。
  - `webhook/WebhookChecks.refusal` 抽出为 `web/OutboundAddresses`，两处共用。
  - `PlatformObservations`（`EXTERNAL_CALL`、`EXTERNAL_JOB`）、`PlatformSchemaMigration`、场景回放的两个新步骤。
- **app**：
  - 服务 `demo-ai`：`application.yml` 中是 https 的示例主机；`application-dev.yml` 与测试配置覆盖为本机桩服务。
  - 阻塞步骤 `ModerateText`：调用 `/v1/moderate`，声明 `allowInDryRun`，被判为不当即违规。
  - 流程：`PRODUCT_COPY_REQUEST`（`actsOn Product`，权限 `commerce.product.write`）、`PRODUCT_COPY_APPLY`（internal，写 `Product.marketingCopy`（`processOnly`）并给请求人 `CreateTask`）、`PRODUCT_COPY_FAILED`（internal，给请求人 `CreateTask`）。
  - `ProductCopyHandler`：POST `/v1/generate`，响应为 `{text, usage:{promptTokens, completionTokens}}`，不绑定任何提供方。
  - 应用迁移 `V18__product_marketing_copy.sql`（按合并顺序编号）；三语消息。
  - 测试夹具 `StubAiServer`（JDK `HttpServer`）：可编排成功、5xx、慢响应、4xx，并记录 `Idempotency-Key`。
  - 手工演示用 `tools/demo/ai-stub`（Q20）。
  - `ArchitectureTest` 的新规则，加一个反例测试。
- **文档**：06 §2.x；11 新增 §4a 异步外部作业；13；07（`runExternalJobs`、`completeExternalJob`）；D38 的实现说明；`platform-features.md`；扩展指南（怎样加外部服务与作业类型）；OpenAPI 快照与 `pnpm gen:api`。

**测试**
- **core 单元**：`ExternalServiceTest`（名字、主机、环境变量名、超时）、`ExternalJobTypeTest`、`ExternalJobResultTest`（用量名、负数）；退避计算的 jqwik 属性测试（单调、不超过上限）。
- **runtime 单元**：
  - `ExternalChecksTest`：一次报全。缺少环境变量（dev 下为告警）、主机不在白名单、http 指向非本机、完成流程不是 internal、输入类型不符、未声明的服务、并发为 0。
  - `JdkExternalHttpTest`（本地 `HttpServer`）：拒绝白名单外的主机和带用户信息的地址；3xx 不跟随；响应超过上限即失败；超时；在非阻塞线程上调用即拒绝；试运行中拒绝（除非 `allowInDryRun`）；密钥不出现在 `toString` 和异常中。
- **集成 `ExternalServiceIT`**：阻塞步骤中的审核调用被不当时，流程 422；调用未声明的主机失败；观测已记录。
- **集成 `ExternalJobIT`**（真实 PostgreSQL 和 `StubAiServer`）：
  - 请求立即返回作业号，桩服务尚未被调用；流程因后续违规回滚时没有作业。
  - `runPending` 后处理器只调用一次，带 `Idempotency-Key: jabiz-job-<id>`；结果为 `SUCCEEDED`，有用量行和事件；`deliverPending` 后完成流程以系统身份运行一次，商品被更新，请求人收到待办；再次执行和再次投递都没有效果。
  - 5xx 两次后成功：退避按时钟生效；三次尝试的幂等键相同；三次尝试的用量都有记录。
  - 处理器抛 `permanent` → 不重试，失败流程收到错误码；重试用尽 → `FAILED`，失败流程只调用一次。
  - 慢响应超过超时 → `TIMED_OUT` 后重试。
  - 两个执行器、`maxConcurrency=1`、5 个作业 → 任何时刻桩服务至多一个并发请求，每个作业只处理一次。
  - 两个执行器争同一作业 → 只有一个领取。
  - 租约过期（模拟崩溃）→ 补记 `LEASE_EXPIRED` 后重新领取。
  - 僵尸实例迟到 → 仍只有一个最终结果，完成流程只调用一次。
  - 取消：排队中的 → `CANCELLED`、不执行、不回调；执行中的 → 结果丢弃、`CANCELLED`；他人取消 404；已结束 422。
  - 状态接口：请求人可见，他人 404，持有 `external-job.read` 的可见。
  - 完成流程不能经 `/api/processes` 调用；输入含 `@Sensitive` 值或过大被拒。
  - 处理器运行期间，应用没有处于 "idle in transaction" 的连接（查 `pg_stat_activity`）。
  - `sys_external_job_*` 上没有执行过 UPDATE / DELETE。
- 场景 `commerce/product_copy.yml`（`completeExternalJob`）。`ArchitectureTest` 的正例与反例；BlockHound 开启；`PlatformSchemaMigrationTest`；OpenAPI 快照。

**风险**
- **超时无法强行停止卡住的处理器或 SDK**：中断只是尽力而为，靠请求超时与租约兜底。
- **至少一次**：执行完成后、记录之前崩溃，会以同一个幂等键再调用一次。不支持幂等键的提供方（如生成类接口）可能计费两次；用量按尝试记录，可以统计。
- **轮询开销**：每个类型每次轮询一次查询（`NOT EXISTS` 加索引）。作业很多时以后可以加水位线。
- **时间**：advisory 锁的哈希冲突只会让两个类型串行领取，无害。退避与租约都取 `Clock`（同 `OutboxDeliverer`，便于测试），多实例的时钟偏差靠租约余量吸收。
- **SDK 的出站不受主机白名单约束**（Q9）；二进制结果不支持（Q16）。
- **完成流程持续 422**：Outbox 重试用尽后由运维处理。
- **合并顺序**：迁移编号与 16b-1、16d 的合并顺序；`ProcessExecutor` 的改动（`ExternalCallScope`）会经过每个阻塞步骤。

**16e-2 完成说明**
- 实现：core `ExternalJobType`、`ExternalJobHandler`、`ExternalJobContext`、`ExternalJobResult`、`ExternalJobException`、`ExternalJobCompletion`、
  `ExternalJobFailure` 与错误码（三语）；core `StepSource`（见下）。runtime `com.jabiz.runtime.external`：`ExternalJobRegistry`、`ExternalJobChecks`（类别 `EXTERNAL`）、
  `ExternalJobRecorder`（全部 SQL）、`ExternalJobExecutor`、`ExternalJobProcesses`（`EXTERNAL_JOB_COMPLETE`、`EXTERNAL_JOB_CANCEL`、消费者 `jabiz.external-jobs`）、
  `RunExternalJobCallback`、`CancelExternalJob`、`ExternalJobController`、`ExternalJobEntities`、`ExternalJobPermissions`；`ExternalCallScope.openJob`（执行器加入允许的调用方）；
  `process.steps.StartExternalJob`；迁移 `V37__external_jobs.sql`（16k 先合并占了 V36，故改为 V37）；报表模板 `jabiz.external_job_usage`；`PlatformObservations.EXTERNAL_JOB` / `EXTERNAL_USAGE` 与 `monoOutcome`；
  场景步骤 `runExternalJobs`、`completeExternalJob`；共用 ArchUnit 规则 `handlersStayOutOfTheDatabase`；`StubHttpServer.maxConcurrent()`。
- 示范：`ProductCopy`（`PRODUCT_COPY_REQUEST` / `APPLY` / `FAILED`、作业类型 `commerce.product-copy`）、`ProductCopyHandler`、`Product.marketingCopy`（`processOnly`，
  应用迁移 `V18__product_marketing_copy.sql`）、三语消息、`StubAiServer` 与 `tools/demo/ai-stub` 的 `/v1/generate`。
- 测试：core `ExternalJobTypeTest`、`ExternalJobResultTest`、`ExternalJobBackoffProperties`（jqwik）；runtime `ExternalJobChecksTest`、`JdkExternalHttpTest`
  （作业范围只限类型的服务）；app `ExternalJobIT`（评审后 41 个，含两个执行器与 `maxConcurrency=1`、争同一作业、租约过期、迟到实例、执行中取消、
  `pg_stat_activity` 无 idle in transaction、只追加）、runtime `ExternalJobExecutorTest`、`StartExternalJobTest`、`ArchitectureTest` 的新规则与两个反例、场景 `commerce/product_copy.yml`；OpenAPI 快照与 `pnpm gen:api`。
- 与计划不同之处：
  - **D41 待定**：`internal()` 只是不进目录。`EXTERNAL_JOB_COMPLETE` 的步骤、示范的 `PRODUCT_COPY_APPLY` / `PRODUCT_COPY_FAILED` 与测试的回调流程都在步骤中拒绝
    系统以外的操作人（403，同 16d 的 `RecordInboundEvent` 与示范消费者）；D41 决定后改为平台统一的做法。指南要求应用的回调流程照做。
  - `StartExternalJob` 在 `com.jabiz.runtime.process.steps` 而不是 `runtime.external`：16e-1 的共用规则禁止业务包依赖 `runtime.external`。
    其流式写法（`.reference(…).outputKey(…)`）需要 core 新增的 `StepSource`：`ProcessDefinitionBuilder.step` / `afterCommit` 接受它，`StepSpec` 实现它，既有声明不变。
  - `job_id` 为 `varchar(36)`（计划为 `uuid`），与其他平台实体的标识一致；尝试与用量表另有唯一的 `attempt_id` / `usage_id` 作实体主键（同 `MailAttempt`）。
    `requested_by` / `cancelled_by` 为 `varchar(100)`（同其他操作人列）。
  - 没有 `ExternalProperties` 类：执行器以 `jabiz.external-jobs.executor.*`（`enabled`、`poll-interval`、`max-in-flight`、`instance-id`）配置。
  - `ExternalJobContext.recordUsage`：处理器边做边记用量，失败的尝试也保留（计划只有结果上的用量）。`HANDLER_ERROR` 只记异常类名（"遮蔽后的说明"）；
    外部调用失败为 `EXTERNAL_CALL_FAILED`，被拒的调用不重试。
  - 状态接口另含 `requestedBy`、首次领取时间与最近的错误码；已取消而尝试仍在执行的作业显示 `CANCELLED`；租约过期待补记的显示 `WAITING_RETRY`。
  - 取消接口回答取消后的状态；`EXTERNAL_JOB_CANCEL` 的权限 `external-job.cancel` 只用于流程 API，入口自己判断请求人。
  - `demo-ai` 的请求超时改为 60 s（给生成文案），审核的请求自己限 10 s。
  - 新增的共用 ArchUnit 规则 `handlersStayOutOfTheDatabase` 同时约束阻塞步骤。
- 评审后的修改（安全评审与代码评审；每个缺陷先写失败的测试）：
  - **开始的限制**（M1）：`ExternalJobType.maxOpenPerRequester(n)`（缺省 10）与 `oneOpenPerReference()`；`StartExternalJob` 在类型 + 请求人、类型 + 引用的
    advisory 锁下数未结束（无最终结果、未取消）的作业，超过即 422 `EXTERNAL_JOB_LIMIT`（三语，`scope` 的文字按 `EXTERNAL_JOB_LIMIT.scope.<值>`）。
    示范每个商品一个（`oneOpenPerReference`）。V35 增加 `(job_type, requested_by)`、`(job_type, reference)` 索引（取代 `(reference)`）。
    测试：请求人上限、四个并发开始同一引用只有一个成功、取消后可再开始、示范的第二次请求 422。
  - **操作记录不含结果**（M2）：`SensitiveDataMasker.summary` 对 `ExternalJobCompletion` 只记 `resultBytes`，对 `ExternalJobFailure` 只记 `errorMessageLength`；
    `ExternalJobFailure.toString` 遮蔽消息；`ExternalJobType.problems()` 也拒绝结果类型中的 `@Sensitive` 组件。测试读取 `op_process.input_summary`。
  - **D41**（M3）：`1.2/phase-16l-internal-processes` 合入之前保留各回调流程的 `requireSystem` 检查；启动检查已要求完成与失败流程为 `internal()`；
    没有 `ProcessController` 特例。16l 先合入时再合并平台。
  - 低严重度：取消先在不加锁的行上授权再锁行；`completeWithoutHandler` 只在 `jabiz.external-jobs.simulated-results=true`（只有测试配置）时可用；
    启动检查要求作业超时长于所用服务的请求超时（测试类型因此调整：用 `demo-ai` 的为 90 s，1 s 的 `it.quick` 不调用服务）；
    遮蔽字段的值不按名字查（理由写在 11 §4a 与 `StartExternalJob`）；21 §3.1 与 11 §4a 写明输入与结果的个人信息与 `RetentionPolicy`。
  - 代码评审：
    1. 处理器返回 null 原先没有任何记录：现在为永久的 `NO_RESULT`（`switchIfEmpty`）。
    2. 执行器是 `SmartLifecycle`：停止时不再领取，等正在执行的尝试记录完，至多 `jabiz.external-jobs.executor.shutdown-grace`（30 s）；
       记录在数据库失败时退避重试 3 次。测试：停止等到尝试记录完且不再领取；超过宽限即返回。
    3. 结果写成 JSON 后再读回结果类型，读不回为永久的 `BAD_RESULT`；完成时保存的结果读不回则以 `RESULT_UNREADABLE` 调用失败流程。
       测试 `RESULT_TOO_LARGE`、`BAD_RESULT`、`RESULT_UNREADABLE`。
    4. 输入中的秘密只按 `@Sensitive` 声明反射查找（含嵌套 record、集合、Map、数组与 `Object` 类型的值），不再按名字片段：`maxTokens` 可以用。
    5. 轮询开销：每个类型的水位线（最小的无最终结果的 `job_seq`），三个查询都以它过滤；每隔 `watermark-refresh`（1 min）一次全量扫描并刷新
       （晚提交而编号较小的作业最多晚一个间隔）；`sys_external_job_claim (lease_until)` 索引（V35 未合入，直接改）。测试：水位线以下的作业不被普通轮询领取、
       由全量扫描领取；`EXPLAIN`（关闭顺序扫描）使用各索引。
    6. 卡住的作业：尝试次数已达类型现在的上限而无最终结果的，领取时记 `FAILED` `ATTEMPTS_EXHAUSTED`（已取消的记 `CANCELLED`）；
       已不再声明的类型的作业在全量扫描时记 `FAILED` `TYPE_REMOVED`，其完成不调用流程也不失败；输入读不出或找不到处理器为永久的 `BAD_INPUT`。
    7. `max-in-flight` 不再让一个类型独占：每次轮询从上次取得名额的类型的下一个开始；实例已满时也对每个类型补记过期租约、结算不能再尝试的作业。
       空位在执行结束、通知调用方之前释放（原先 `doFinally` 晚于完成，紧接着的 `runPending` 看不到空位）。
    8. 退避由 Java 按 `backoffAfter` 算成毫秒数组交给 SQL（`ExternalJobExecutorTest`），属性测试覆盖生产所用的计算。
    9. `StubHttpServer` 在写出响应之前就离开"正在应答"，并发断言不再偶发失败。
    10. 取得类型的锁之后才读时钟；用量计数器在提交之后增加；补充测试：租约过期未补记时取消、`max-in-flight` 限制单个实例；
        "处理器运行时没有空闲事务"在处理器停在闸门上时多次采样。
- 已知限制：超时后仍在运行的旧处理器线程不计入并发（中断尽力而为）；迟到被丢弃的尝试不记用量；晚提交的作业最多晚一个 `watermark-refresh`；
  开始的限制在流程事务结束前一直持有 advisory 锁，同一请求人同一类型的开始因此串行。

**验收标准**
- [x] 外部服务以 `ExternalService` Bean 声明；阻塞步骤只经 `ExternalServices` 发出请求，只发往白名单主机，有超时、观测、试运行保护；业务代码直接使用网络客户端时 ArchUnit 失败；配置问题一次报全（`EXTERNAL`）。（16e-1：`ExternalServiceTest`、`ExternalChecksTest`、`JdkExternalHttpTest`、`ExternalServiceIT`、`ArchitectureTest`）
- [x] `StartExternalJob` 在流程中登记作业并立即返回作业号；回滚则没有作业。（`ExternalJobIT`）
- [x] 作业在事务之外执行，多实例只领取一次，按类型限制并发，超时与退避重试按类型声明，各次尝试的幂等键相同（`ExternalJobIT`）。
- [x] 完成后以系统身份调用完成流程（输入为作业号、结果、用量）只一次；失败用尽后调用失败流程；请求人可以收到通知。（`ExternalJobIT`、场景 `product_copy`）
- [x] 用量按尝试记录，可以汇总；请求人可以取消作业、查看状态。（`ExternalJobIT`、`jabiz.external_job_usage`）
- [x] 示范 `demo-ai`（本地桩服务）的商品文案作业和审核短调用可运行，场景通过；`./gradlew check` 通过；06、11、13、07、D38 实现说明、功能清单已更新。

**不在本阶段**：工作流编排、流式结果、作业之间的依赖（D38 第 6 条）；二进制结果；计费；SDK 的主机强制（Q9）。

**确认**（2026-10-11）：计划与其中的待确认点（Q9–Q22）全部按计划中的缺省处理，分 16e-1 / 16e-2 两个 PR。即：
Q9 只允许经 JDK HTTP 的 `ExternalHttp`（官方 SDK 不在本阶段，主机白名单管住全部出站）；Q10 服务在代码中声明，`jabiz.external-services.<名>.*` 可按环境覆盖地址与主机；
Q11 按作业类型的并发上限为全局（advisory 锁）；Q12 完成与失败流程的输入为平台的 `ExternalJobCompletion` / `ExternalJobFailure`，结果按声明的类型反序列化，流程必须是 `internal()`；
Q13 取消后不调用回调；Q14 状态接口不返回输入与结果；Q15 试运行中缺省拒绝外部调用，`allowInDryRun()` 才放行；Q16 结果只支持不超过 256 KiB 的 JSON（二进制结果如 AI 封面图到 Q8 再定，例如处理器存为文件、结果只放编号）；
Q17 场景用 `completeExternalJob` 模拟结果；Q18 不做 `dedupKey`；Q19 分两个 PR；Q20 手工演示的桩服务放在 `tools/demo/ai-stub`；
Q21 平台提供共用的 ArchUnit 规则，应用的 `ArchitectureTest` 引用它；Q22 `ExternalHttp` 在步骤内不自动重试。

### 16k 定时任务逐项独立事务（2.5–3 天）

由 QuizBuks 提出（Q4 平台缺口 6、7、10；Q5 D-Q5-9，待确认 Q5-2 已按缺省确认）：Q5b 的自动提交任务 `qb.attempt-expire` 依赖本阶段，Q4 的 `qb.publication-tick` 也将迁过来。
补充 D14 第 5、6 条（任务只调用流程、同一计划时刻只执行一次），需新增决策 **D42**（见"待确认 K-1"），不取代任何决策。
分支 `1.2/phase-16k-job-items`，从 `1.2/platform` 拉出。

**16k 状态**：☑ 已完成（分支 `1.2/phase-16k-job-items`，PR 待建）。完成说明见本节末尾。

**现状（`origin/1.2/platform`，`abf6f7e`）**
- **声明**：core `JobDefinition<I>(name, cron, zone, process, input: Instant -> I, lockAtMostFor)`，只有 `cron(…)` 一种工厂；名称同时是 ShedLock 锁名。
- **执行**：`JobRunner.run(job, scheduledTime)`（阻塞）在 ShedLock（`jabiz_shedlock`，`lockAtMostFor` 缺省 10 分钟，`jabiz.jobs.lock-at-least-for` 缺省 30 s，真实时间）下以系统身份
  执行**一个根流程**，幂等键 `job:<名称>:<计划时刻>`；写一行只追加的 `sys_job_run`（`SUCCEEDED` / `REPLAYED` / `FAILED`，`process_seq_id`、`error`）。观测 `jabiz.job.run`（标签 `job`、结果）。
  `JobScheduler` 的线程池缺省 2 个线程。
- **一批多项**只能写成根流程 + `CallProcess.forEach`：子流程与根流程同一事务（06 §5）。于是
  1. 一项失败，整批回滚（Q4 已知问题：持续失败的一项每分钟挡住同批全部发布）；
  2. 锁持有到整批提交：任务持有发布 A 与商家钱包 S 后再取发布 B，而在线提交持有 B 等 S，即死锁（`40P01`），整批回滚（Q5 D-Q5-9）；热门发布上的在线请求要等完整批；
  3. `HoldLock` 只有全局等待 `jabiz.process.lock-timeout`（缺省 30 s）：任务里的一项会为一把被占用的锁等满 30 s。
- **可复用的模式**：`OutboxDeliverer` —— 每项一个流程、一个事务；失败追加到只追加表（`sys_outbox_attempt`），待处理的查询按"失败次数 + 上次失败时刻"做指数退避；
  并发重复由主键挡住。`ProcessExecutor.run` 带幂等键时先重放、并发竞争时再重放（`isIdempotencyRace`）。
- **模板**：`AdvancedQueryExecutor` 的外层包装按 `list.defaultSort` + `list.key` 排序并加 `LIMIT :__limit`（05 §5），模板自己不写外层 `LIMIT` / `ORDER BY`。
- **场景回放**：`runJob: {job, at, outcome}` 直接调 Spring 中的 `JobRunner`；`lock-at-least-for` 30 s 是真实时间，同一任务在一个场景中运行两次，第二次得到 `LOCKED`（缺口 7，Q4 以场景 `properties` 绕行）。
- **`WithdrawApproval`** 只有 `of(subject, entityId)`，没有 `when`（缺口 10，Q4 以不存在的单据标识绕行）。
- **D41**：`internal()` 流程只允许系统身份运行；任务与事件消费者以系统身份运行。
- **迁移**：平台最新 `V34__inbound_webhooks.sql`，16e-2 占 `V35`；示范应用最新 `V17`，16e-2 占 `V18`。

**要求**

1. **声明逐项任务**（core `com.jabiz.job`）：
   ```java
   JobDefinition.forEach("qb.attempt-expire", "0 * * * * *", ZONE,
           JobItems.template("qb.job.expired-attempts",           // 选取模板（须有 list.defaultSort 与 list.key）
               scheduledTime -> Map.of("now", scheduledTime),     // 模板参数（同步、无 I/O）
               "attempt_id"),                                     // 项键所在的结果列
           QB_ATTEMPT_EXPIRE,                                     // 每项流程（internal()）
           (scheduledTime, row) -> new ExpireInput(Rows.uuid(row.get("attempt_id"))))
       .maxItems(2000)                       // 每次至多处理的项数，缺省 500，上限 10 000
       .parallelism(1)                       // 同时执行的项数，缺省 1，上限 8
       .itemLockWait(Duration.ofSeconds(2))  // 每项中 HoldLock 的最长等待，缺省 2 s，上限为全局 lock-timeout
       .itemRetry(Duration.ofMinutes(1), Duration.ofHours(1))  // 连续失败的退避：起点、上限（见要求 5）
       .maxRunTime(Duration.ofMinutes(5))    // 超过即不再开始新项，缺省 lockAtMostFor 的一半
       .lockAtMostFor(Duration.ofMinutes(10));
   ```
   - `JobDefinition` 改为带种类（`SINGLE` / `PER_ITEM`）的不可变类型；`cron(…)` 工厂、现有访问器与语义不变（应用的单流程任务不用改）。
   - 选取只用 SQL 模板（不用"选取流程"）：模板是声明、可启动检查、按系统身份运行时范围不受限，且不产生操作记录；需要业务参数时由每项流程自己读（`LoadParams`）。
   - 每项输入由 `(计划时刻, 行) -> 输入` 构造（同步、无 I/O，与现有 `input` 同样的约束）。
2. **一次运行**（`JobRunner`，仍在 ShedLock 下、仍阻塞调用）：
   1. **选取**：以系统身份、在只读短事务中运行选取模板，`__limit = maxItems + 退避中的项数`（后者上限 1 000，见 5），按模板的 `defaultSort` + `key` 排序；过滤掉退避中的项后取前 `maxItems` 项。
      选取失败（模板错误、超时）→ 运行 `FAILED`，不处理任何项。项键为空或同一次选取中重复 → 该项记为失败（`JOB_ITEM_KEY_INVALID`），其余照常。
   2. **逐项执行**：每项以系统身份作为**根流程**执行每项流程，各自一个事务、各自的 `op_process`；幂等键 `job:<名称>:<计划时刻的 epoch 毫秒>:<项键>`
      （项键 1–36 个字符，`[A-Za-z0-9._:-]`，UUID 即可；名称至多 64，总长 ≤ 119，在 128 之内）。请求标识 `job-<名称>-<毫秒>-<项键>`。并发至多 `parallelism`。
   3. **每项的结果**：

      | 结果 | 条件 | 记录 |
      |---|---|---|
      | `SUCCEEDED` | 提交 | 只计数；该项此前有未恢复的失败时追加一行 `RECOVERED` |
      | `REPLAYED` | 同一计划时刻已处理过（幂等键重放） | 只计数 |
      | `BUSY` | `ConcurrentUpdateException`（锁等待超过 `itemLockWait`（`55P03`）、死锁（`40P01`）、版本冲突） | 只计数，**不算失败、不退避**；仍然到期的项由下一次运行重新选取 |
      | `FAILED` | 其他异常（422、500 等） | 追加 `sys_job_item_failure`（`FAILED`）、warn 日志（连续第 5 次起 error） |
      | `DEFERRED` | 退避中（选取后过滤掉），或超过 `maxRunTime` 未开始 | 只计数 |

      一项的任何结果都不影响其他项；`FAILED` 的项事务已回滚，没有留下任何效果。
   4. **运行记录**：`sys_job_run` 照旧一行，增加各结果的计数与 `items_selected`、`items_more`（选取到的超过 `maxItems`）。逐项任务的运行结果：
      没有 `FAILED` 项 → `SUCCEEDED`；有 → `PARTIAL`；选取失败 → `FAILED`。（`REPLAYED` 只属于单流程任务。）
3. **`HoldLock` 的逐步等待**：
   - `HoldLock.exclusive(ctx -> 名称, Duration 最长等待)` / `HoldLock.shared(…, Duration)`（新增重载；原工厂不变）；
   - `ExecutionOptions.lockWait(Duration)`（平台内部，经 Reactor 上下文传给 `HoldLock`，子流程同样适用）：逐项任务以 `itemLockWait` 设置；
   - 一条取锁语句的 `lock_timeout` = min(步骤声明的等待, 执行选项的等待, `jabiz.process.lock-timeout`)；超时仍是 409（`ConcurrentUpdateException`），请求中即"快速失败"，任务项中即 `BUSY`（跳过到下一次）；
   - 只约束 `HoldLock`：平台自己的锁（审批、账本科目层级、编号等）与行锁照旧用全局时限（写入 06 §4.1）。
4. **"忙"的处理**：任务项遇到锁被占用，等至多 `itemLockWait` 后放弃本项（`BUSY`），不失败、不退避、不中止运行；由于每项一个事务，项只持有自己的锁，任务不会与在线请求形成 Q5 D-Q5-9 那样的环。
   同一次运行中两项争同一把锁时（`parallelism > 1`），后者可能 `BUSY`，下一次运行再处理（写入文档；Q4/Q5 用缺省 `parallelism = 1`）。
5. **失败与重试**（逐项、持久化，同 Outbox 的做法）：
   - 不在一次运行中重试；失败的项若仍被选中，由之后的运行重试。
   - 连续失败次数 = 该（任务, 项键）最近一次 `RECOVERED` 之后的 `FAILED` 行数。第 1 次失败后下一次运行即可重试；第 n 次（n ≥ 2）后等待 `min(起点 × 2^(n−2), 上限)`（缺省 1 min 起、1 h 封顶），期间 `DEFERRED`。
   - 不放弃：用尽也按上限每小时重试一次并写 error 日志（不需要另做"重新启用"的运维接口；见 K-5）。
   - 退避中的项另外放宽选取的 `__limit`，避免"毒项"占满 `maxItems` 使后面的项饿死。
6. **ShedLock 与集群**：
   - 一次运行（选取 + 全部项）在该任务的集群锁下，同一时刻只有一个实例运行该任务；项在该实例内按 `parallelism` 并发，不在实例间分发（见 K-6）。
   - `maxRunTime` 必须小于 `lockAtMostFor`（声明时检查）：到时不再开始新项（计为 `DEFERRED`），进行中的项照常结束，锁不会在运行中过期。即使过期、另一实例开始同一计划时刻，
     每项的幂等键保证同一项在同一计划时刻至多执行一次（并发时一方等待唯一约束后重放）。
   - 运行超过 cron 间隔时，下一时刻得到 `LOCKED`（不补跑）；逐项任务按状态选取，下一次运行自然接上。
   - 计划时刻相同的重跑（锁过期、场景中重复 `at`）：重新选取，已处理且仍被选中的项 `REPLAYED`，失败的项按退避处理。
   - 停机（`@PreDestroy`）：不再开始新项，进行中的项结束或回滚。
7. **D41**：每项流程必须是 `internal()`（启动检查 `JOB` 报错，见 K-4），其输入来自系统的选取，人不应能直接调用；单流程任务不受此限（兼容）。
8. **启动检查 `JOB`**（一次报全）：选取模板存在、不是公开模板、声明了 `list.defaultSort` 与 `list.key`、参数都被提供；项键列是模板的结果列；每项流程已注册且 `internal()`；
   `maxItems`、`parallelism`、`itemLockWait`、`maxRunTime < lockAtMostFor` 在范围内；`parallelism` 不超过 R2DBC 连接池上限的一半（告警）。
9. **观测**（13，D16）：运行照旧 `jabiz.job.run`（标签 `job`、`result`，结果增加 `PARTIAL`）；每项 `jabiz.job.item`（标签只有 `job` 与 `result`：`SUCCEEDED` / `REPLAYED` / `BUSY` / `FAILED`），
   不放项键、主键或输入；每项流程照常有 `jabiz.process` 观测，嵌在项观测之下。选取以 `jabiz.query.template` 记录。
10. **接口**：`GET /api/jobs`（`job.read`）每个任务增加 `kind`；最近 10 次运行带各结果计数；逐项任务另有"连续失败中的项"（项键、连续次数、最近错误（截至 200 字符）、下次可重试时刻，至多 50 条）。
    更新 OpenAPI 快照与 `pnpm gen:api`；通用后台若已有任务页，只在表格中加计数列。
11. **场景回放**（07 §3.1）：
    - `runJob: {job, at, outcome, items}`：逐项任务的 `outcome` 缺省 `SUCCEEDED`（可写 `PARTIAL`）；可选 `items: {succeeded, replayed, busy, failed, deferred}`，只比较写出的键。单流程任务不变。
    - **缺口 7**：`ScenarioContexts` 缺省设置 `jabiz.jobs.lock-at-least-for=0s`（场景的 `properties` 仍可覆盖）；同一任务在一个场景中连续运行不再 `LOCKED`。Q4/Q5 场景中的绕行可随后删除。
12. **`WithdrawApproval.when(条件, 审批对象, ctx -> 单据标识)`**（缺口 10）：条件不成立时不执行（与 `CallProcess.when`、`RequireApproval.when` 同样写法）。
13. **示范**（`app`）：任务 `commerce.unpaid-order-expire`（每天 03:10 东京时间）：选取模板 `commerce.job.unpaid-orders`（`PLACED`、未付款、下单超过 `app.commerce.unpaid-order-ttl`，缺省 14 天），
    每项执行新的内部流程 `ORDER_EXPIRE {orderId}`：取订单锁 `commerce.order:<id>`（`itemLockWait`）、重新读取，仍未付款才以子流程 `ORDER_CANCEL` 取消；否则什么也不做。
    `ORDER_RECORD_PAYMENT`（16d）同样取该订单锁，使"刚付款"与"过期取消"不会交错（见 K-7）。
14. **文档**：09 新增 D42；11 §4 新增 §4.1"逐项任务"与 §6 测试表；06 §2.1 表（`HoldLock` 的等待参数、`WithdrawApproval.when`）、§4.1（逐步等待只约束 `HoldLock`）、§5（`CallProcess.forEach` 同一事务，批量的独立事务用逐项任务）；
    07 §3.1（`runJob` 的 `items`、缺省 `lock-at-least-for=0s`）；13 观测表；CLAUDE.md 第 4 节"账本、事件、定时任务"加一句：
    "需要逐项提交的批量任务用 `JobDefinition.forEach`（每项一个事务、每项流程为 `internal()`），不用 `CallProcess.forEach` 做批量"；ROADMAP 阶段表加 16k 行与本节。

**表与迁移**

平台 `db/jabiz/V36__job_items.sql`（16e-2 占 V35；若 16k 先合并则互换，按合并顺序编号）：
```sql
-- 逐项任务的计数（单流程任务为空）；加列不执行 UPDATE，只追加的保护与封存的列清单（21 §2）照常。
ALTER TABLE sys_job_run ADD COLUMN items_selected  integer;
ALTER TABLE sys_job_run ADD COLUMN items_succeeded integer;
ALTER TABLE sys_job_run ADD COLUMN items_replayed  integer;
ALTER TABLE sys_job_run ADD COLUMN items_busy      integer;
ALTER TABLE sys_job_run ADD COLUMN items_failed    integer;
ALTER TABLE sys_job_run ADD COLUMN items_deferred  integer;
ALTER TABLE sys_job_run ADD COLUMN items_more      boolean;
ALTER TABLE sys_job_run DROP CONSTRAINT sys_job_run_outcome_check;
ALTER TABLE sys_job_run ADD CONSTRAINT sys_job_run_outcome_check
    CHECK (outcome IN ('SUCCEEDED', 'FAILED', 'REPLAYED', 'PARTIAL'));

-- 逐项的失败与恢复：只追加（D5）。没有指向 sys_job_run 的外键：运行行在运行结束时才写，失败行随发生即写。
CREATE TABLE sys_job_item_failure (
    failure_id     uuid         PRIMARY KEY,
    job_name       varchar(80)  NOT NULL,
    item_key       varchar(36)  NOT NULL,
    kind           varchar(10)  NOT NULL CHECK (kind IN ('FAILED', 'RECOVERED')),
    run_id         uuid         NOT NULL,
    scheduled_time timestamptz  NOT NULL,
    attempt        integer      NOT NULL,   -- 连续第几次失败（RECOVERED 行为 0）
    error          text,                    -- 至多 2 000 字符，同 sys_job_run
    process_seq_id bigint       REFERENCES op_process (process_seq_id),  -- RECOVERED 行的成功操作
    recorded_time  timestamptz  NOT NULL    -- 取自 Clock
);
CREATE INDEX sys_job_item_failure_key_idx ON sys_job_item_failure (job_name, item_key, recorded_time DESC);
SELECT jabiz_protect_append_only('sys_job_item_failure');
```
加入 `PlatformSchemaMigration.PLATFORM_TABLES`；有主键，`INTEGRITY` 检查与封存照常（实现时先确认 `sys_job_run` 加列后封存校验通过，21 §2 的列清单处理）。
示范应用 `db/migration/V19__unpaid_order_expiry_idx.sql`（16e-2 占 V18）：若选取需要，按（状态、下单时间）在未付款订单上建部分索引；不需要则不加迁移。

**改动**

| 模块 | 类 | 改动 |
|---|---|---|
| core | `JobDefinition` | 种类 `SINGLE` / `PER_ITEM`；`forEach(…)` 工厂与 `maxItems`、`parallelism`、`itemLockWait`、`itemRetry`、`maxRunTime`；声明时校验范围 |
| core | `JobItems`（新） | 选取：模板 id、参数函数、项键列；`ItemRetry` record |
| core | `JobDefinitionTest` | 新工厂、范围校验、`maxRunTime < lockAtMostFor`、幂等键长度 |
| runtime | `JobRunner` | 分出 `runSingle` / `runItems`；选取（`AdvancedQueryExecutor`，只读事务、系统身份）；逐项执行（`Flux.flatMap(…, parallelism)` 后 `block`）；结果分类、失败与恢复记录、退避过滤、`maxRunTime`、停机；新增 `execute(job, time)` 返回 `JobRun`（结果 + 计数），`run` 仍返回 `Outcome`（增加 `PARTIAL`） |
| runtime | `JobItemFailures`（新） | 查询退避中的项（`DISTINCT ON (item_key)` 最近一行为 `FAILED` 的项及连续次数）、追加失败与恢复 |
| runtime | `JobChecks` | 要求 8 |
| runtime | `JobController` | 要求 10 |
| runtime | `ExecutionOptions`、`ProcessExecutor` | `lockWait` 选项，写入 Reactor 上下文 |
| runtime | `HoldLock` | `Metadata` 增加 `waitAtMost`；取 min 后设置 `lock_timeout` |
| runtime | `WithdrawApproval` | `Metadata` 增加条件，`when(…)` |
| runtime | `PlatformObservations` | `JOB_ITEM = "jabiz.job.item"` |
| runtime 测试夹具 | `Scenario`、`ScenarioRunner`、`ScenarioContexts` | `runJob.items`；缺省 `lock-at-least-for=0s` |
| runtime | `V36__job_items.sql`、`PlatformSchemaMigration` | 见上 |
| app | `commerce`：`OrderExpiry`（任务、`ORDER_EXPIRE`）、`queries/commerce/job_unpaid_orders.sql`、`ORDER_RECORD_PAYMENT` 加订单锁、消息（三语） | 示范 |
| docs | 09、11、06、07、13、CLAUDE.md、ROADMAP | 要求 14 |

**测试**

- core：`JobDefinitionTest`（工厂、范围、幂等键格式与长度）；覆盖率门禁照常。
- runtime：`JobChecksTest`（模板缺失、无 `list.key`、项键列不存在、公开模板、每项流程非 `internal()`、`maxRunTime ≥ lockAtMostFor`，一次报全）；`ScenarioParserTest`（`items`）。
- app 集成（真实 PostgreSQL，测试专用的任务与流程，在 `app` 测试源中）：`JobItemsIT`
  1. **一项失败不影响其他项**：5 项中第 3 项抛 422 → 4 项提交、1 项 `FAILED`，`sys_job_item_failure` 一行，运行 `PARTIAL`，计数正确；失败项没有留下任何写入与 `op_process`。
  2. **重跑幂等**：同一计划时刻再运行 → 已成功且仍被选中的项 `REPLAYED`、效果只有一次；失败项按退避 `DEFERRED`；拨动时钟越过退避后成功 → 追加 `RECOVERED`，连续次数归零。
  3. **退避与不饿死**：一个持续失败的项排在最前且 `maxItems = 2`，其他项仍在后续运行中被处理；退避时刻按 1 min、2 min、4 min… 封顶。
  4. **忙即跳过**：另一事务持有某项的 `HoldLock` 不释放 → 该项在 `itemLockWait` 内放弃（计时断言 < 全局时限），结果 `BUSY`、无失败行、不退避；锁释放后下一次运行处理它。
  5. **避免死锁**（Q5 的形状）：每项按"发布锁 → 钱包锁"取锁；并发的"在线请求"持有发布 B 后等钱包 S，任务第 1 项持 A 与 S、第 2 项要 B。断言：无 `40P01`，在线请求在任务第 1 项提交后即取得 S（不等整批）；
     对照组用 `CallProcess.forEach` 的旧写法复现死锁或整批回滚（作为文档化的反例）。
  6. **并发**：`parallelism = 4`、200 项，全部恰好一次；两个"实例"（各自连接池与锁提供者，同 `JobIT`）同时运行同一时刻 → 一个运行、一个 `LOCKED`；锁过期（`lockAtLeastFor = 0`、手动释放）后另一实例重跑同一时刻 → 全部 `REPLAYED`，无重复效果。
  7. **`maxRunTime`**：慢项使运行到时停止开始新项，余下计为 `DEFERRED`、`items_more` 正确。
  8. **D41**：每项流程以系统身份运行；人直接调用该内部流程 403 `PROCESS_INTERNAL`。
  9. **只追加**：`sys_job_run`、`sys_job_item_failure` 上没有 UPDATE / DELETE（触发器 + 断言）。
- `HoldLockIT`：步骤声明的 `waitAtMost` 与执行选项的等待都生效（取较小），超时 409；之后事务的 `lock_timeout` 恢复。
- `ApprovalIT`（或现有审批测试类）：`WithdrawApproval.when` 条件不成立时请求仍待审批，成立时撤回。
- `JobIT`：单流程任务的行为不变（回归）。
- `OpenApiSnapshotIT` 更新快照；`pnpm check:api`。
- 场景：`scenarios/commerce/unpaid_order_expiry.yml`（下单、付款一单、拨钟、`runJob` 两次（相隔数秒，不写 `properties`，覆盖缺口 7）、断言计数与订单状态）；`freight/monthly_close.yml` 快照不变。
- `./gradlew check`（含 `platformCheck`、ArchUnit、BlockHound）通过；涉及锁与系统身份，完成后 `/code-review` 与 `/security-review`。

**风险**

- **项的语义由应用保证**：平台只保证"同一计划时刻同一项至多一次"；跨计划时刻的重复处理（上一分钟成功、这一分钟仍被选中）要靠每项流程在锁内重新读取、已处理即不动（Q4 的 `QB_PUBLICATION_ADVANCE` 已如此）。写入 11 §4.1 与 Javadoc。
- **`op_process` 的增长**：每项一个根操作（Q5 峰值每分钟数千行），以前是每次运行一行加若干子操作，总行数相近，但幂等键的 `op_process_result` 每项一行。Q10 压测时评估；必要时 K-8 的选项。
- **`BUSY` 掩盖持续冲突**：一项每次都忙（锁长期被占）不会报警。以 `jabiz.job.item{result=BUSY}` 的观测和运行计数可见；不加退避。
- **选取与执行之间状态变化**：选取在只读事务中，执行时项可能已不再到期，每项流程须重新判断（同上）。
- **`parallelism > 1` 与连接池**：每个并发项占一个连接，加上在线请求可能耗尽连接池（Q5 平台缺口 15）。缺省 1，上限 8，启动检查告警。
- **`sys_job_run` 加列与封存**：列清单变化须被 21 §2 的封存校验接受（V17 已有先例）；实现第一步先验证。
- **与 16e-2 的迁移编号**：V35/V36、应用 V18/V19 按合并顺序协调。
- **QuizBuks 衔接**：Q4 的 `qb.publication-tick` 要改写为逐项任务（选取模板 + `QB_PUBLICATION_ADVANCE` 改为 `internal()`），在 Q5b 中做，不在本阶段。

**验收标准**

- [x] `JobDefinition.forEach(…)` 声明的任务每项以系统身份、各自一个事务执行；一项失败只回滚该项，其余提交，运行记为 `PARTIAL` 并有各结果计数。
- [x] 每项幂等键 `job:<名称>:<计划时刻毫秒>:<项键>`：同一计划时刻重跑或两个实例在锁过期后各跑一次，同一项只产生一次效果。
- [x] 失败逐项记入只追加的 `sys_job_item_failure`，按连续次数指数退避，成功后记 `RECOVERED`；持续失败的项不使其他项饿死。
- [x] `HoldLock` 支持逐步的最长等待；任务项在 `itemLockWait` 内取不到锁即 `BUSY`、跳过到下一次运行，不算失败；请求中超时为 409。
- [x] 测试复现 Q5 的锁形状，逐项任务下无死锁、在线请求不等整批。
- [x] `maxItems`、`parallelism`、`maxRunTime < lockAtMostFor` 生效；ShedLock 下同一时刻只有一个实例运行。
- [x] 观测 `jabiz.job.item` 只带 `job` 与 `result`；`GET /api/jobs` 显示计数与连续失败中的项，OpenAPI 快照与生成的类型已核对（响应为映射，快照不变）。
- [x] 场景 `runJob` 可断言 `items`；场景回放缺省 `lock-at-least-for=0s`，同一任务连续运行不再 `LOCKED`。
- [x] `WithdrawApproval.when` 可用并有测试。
- [x] 启动检查 `JOB` 覆盖要求 8；单流程任务（`FreightBilling`）行为与快照不变。
- [x] 示范 `commerce.unpaid-order-expire` 与场景；文档（D42、06、07、11、13、CLAUDE.md、ROADMAP）已更新；`./gradlew check` 通过。

**预估**

| 工作 | 天数 |
|---|---|
| core 声明、启动检查、迁移 | 0.5 |
| `JobRunner` 逐项执行、失败与退避、`maxRunTime`、观测、接口 | 1 |
| `HoldLock` 逐步等待、`WithdrawApproval.when`、场景（`items`、缺口 7） | 0.5 |
| 集成测试（并发、死锁、幂等、退避）与示范、文档 | 0.5–1 |
| **合计** | **2.5–3** |

**不在本阶段**：项在实例间分发（`SKIP LOCKED` 领取）；运行中逐项重试；失败项的人工重试 / 放弃接口；任务的暂停开关；缺口 9（测试基类的时钟）；Q4/Q5 自身的迁移（Q5b）。

**待确认**

| 编号 | 问题 | 缺省 |
|---|---|---|
| K-1 | 新增决策 D42（补充 D14 第 5、6 条：逐项任务每项一个系统身份的根流程与事务，"至多一次"细化到"每计划时刻每项"） | 新增 D42，不取代 D14 |
| K-2 | 选取用什么表达？ | SQL 模板（须有 `list.defaultSort` 与 `list.key`，平台加 `LIMIT`）。另一做法：一个只读的"选取流程"返回输入列表（更灵活，但每次运行多一条操作记录，且要防止它写入） |
| K-3 | "忙"（锁等待超时、死锁、版本冲突）怎么算？ | `BUSY`：跳过到下一次运行，不算失败、不退避、不记失败行，只计数与观测 |
| K-4 | 每项流程必须 `internal()` 吗？ | 必须（启动检查报错）；单流程任务不要求 |
| K-5 | 持续失败的项最终怎样？ | 不放弃：退避封顶 1 h 后每小时重试并写 error 日志；不做人工重试 / 放弃接口 |
| K-6 | 项是否在多个实例间分发？ | 不分发：一次运行在一个实例上（集群锁），实例内 `parallelism`（缺省 1，上限 8）；Q5 估算单实例每分钟 3 000 项以上已够 |
| K-7 | 示范放在哪里？ | `app` 的 `commerce.unpaid-order-expire`（未付款 14 天自动取消，`ORDER_RECORD_PAYMENT` 加订单锁）。另一做法：只在测试源中声明测试任务，不加示范业务 |
| K-8 | 每项流程的输出是否保存（`op_process_result`，为了重放）？ | 保存（与现有幂等键一致，重放需要）。若 Q10 发现增长过快，再加"不保存输出、重放只返回已处理"的选项 |
| K-9 | 逐项任务的缺省值 | `maxItems` 500（上限 10 000）、`parallelism` 1、`itemLockWait` 2 s、退避 1 min 起 1 h 封顶、`maxRunTime` = `lockAtMostFor` / 2 |
| K-10 | 一次运行的结果 | 无失败项 `SUCCEEDED`、有失败项 `PARTIAL`（新增值）、选取失败 `FAILED`；`REPLAYED` 只属于单流程任务 |

**确认**（2026-10-11）：计划与待确认点 K-1 – K-10 全部按缺省处理（新增决策 D42）。

**16k 完成说明**
- 第一步的确认：`sys_job_run` 加列被封存接受——封存按块记下各表的列清单（`sys_integrity_seal_table.columns`）并按它校验，加列后旧块照常通过
  （`IntegrityIT.aColumnAddedLaterLeavesTheSealsIntactButTheirColumnListsCannotBeChanged` 已覆盖；`JobItemsIT.itemRecordsAreAppendOnly` 另以带新列的运行与
  `sys_job_item_failure` 封存并校验）。设计不需改变。
- 实现：core `JobDefinition`（不可变类，种类 `SINGLE` / `PER_ITEM`，`forEach` 与 `maxItems`、`parallelism`、`itemLockWait`、`itemRetry`、`maxRunTime`，声明时检查范围与
  `maxRunTime < lockAtMostFor`；`itemIdempotencyKey`；`ItemRetry.delayAfter`）、`JobItems`；runtime `JobRunner`（`runSingle` / `runItems`，`execute` 返回 `JobRun`（结果与 `ItemCounts`），
  `Outcome.PARTIAL`，`ItemOutcome`，`stop()`）、`JobItemFailures`、`JobChecks`（要求 8）、`JobController`（`kind`、运行的 `items`、`failingItems`）、`JobScheduler.stop` 先停止开始新项；
  `ExecutionOptions.lockWait` / `withLockWait`（经 Reactor 上下文 `ExecutionOptions.LockWait` 传给 `HoldLock`，子流程同样适用）；`HoldLock` 的 `waitAtMost` 重载；
  `WithdrawApproval.when`；`PlatformObservations.JOB_ITEM`；场景 `runJob.items` 与缺省 `lock-at-least-for=0s`（缺口 7）。平台迁移 `V36__job_items.sql`（V35 留给 16e-2）。
- 示范：`app` 的 `OrderExpiry`（任务 `commerce.unpaid-order-expire`、内部流程 `ORDER_EXPIRE`、模板 `commerce.job.unpaid-orders`、`app.commerce.unpaid-order-ttl`）；
  `ORDER_RECORD_PAYMENT` 找到订单后取订单锁并重新读取；消息三语；场景 `commerce/unpaid_order_expiry.yml`。选取不需要新索引（`sales_order_version` 已有 `ordered_time` 索引），没有应用迁移。
- 测试：core `JobDefinitionTest`；runtime `JobChecksTest`、`HoldLockTimeoutTest`、`ScenarioParserTest`；app `JobItemsIT`（12 个：一项失败、重跑与恢复、退避不饿死、退避封顶、`BUSY`、
  Q5 锁形状无死锁与 `CallProcess.forEach` 的死锁对照、`parallelism = 4` 的 200 项与两个实例、运行中锁过期的两个实例并行、`maxRunTime`、选取失败、只追加与封存）、
  `JobIT`（单流程不变、接口的 `kind`、计数与连续失败中的项）、`HoldLockIT`（步骤与执行选项的等待，取较小）、`ApprovalIT`（`WithdrawApproval.when`）；
  `freight/monthly_close`、`commerce/order_payment` 快照不变。OpenAPI 快照不变（`/api/jobs` 的响应是映射），`pnpm gen:api` 不需要；通用后台没有任务页。
- 与计划不同之处：
  - `sys_job_item_failure` 增加 `entry_no`（`GENERATED ALWAYS AS IDENTITY`）定序，索引为 `(job_name, item_key, entry_no DESC)`：`recorded_time` 来自注入的时钟，
    固定时钟下 `FAILED` 与 `RECOVERED` 可能同一时刻。连续次数取该项最近一行的 `attempt`（与"最近 `RECOVERED` 之后的 `FAILED` 行数"相同，不必再数）。
  - 项键无效或重复的项计为 `FAILED`、写 error 日志，但不写失败行（没有可作为键的值）。
  - 选取以遮蔽方式运行模板（`AdvancedQueryExecutor.all(..., masked = true)`）：只读事务中不能写显示记录，选取也不需要明文。
  - `ExecutionOptions` 的方法名为 `withLockWait(Duration)`（访问器 `lockWait()`），与 `withBeforeSteps` 一致。
  - `maxRunTime` 用真实时间（与锁同为基础设施时间）；`JobRunner` 增加带模板注册表与模板执行器的构造器，旧构造器只能运行单流程任务。
  - 并行的重放首次反序列化同一输出类型时会争用 Jackson 的 `DeserializerCache` 锁（`ProcessExecutor.replay` 原有，逐项任务的并行重放首次暴露）；
    评审后改为启动时预建（见下），不再放行。
  - `GET /api/jobs` 的"连续失败中的项"另带 `lastFailureTime`。
- 未完成与已知问题：
  - D41 的执行（人调用 `internal()` 流程即 403 `PROCESS_INTERNAL`）在 16l 中实现；本阶段只有启动检查 `JOB` 要求每项流程声明 `internal()`，
    要求 8 的"人直接调用该内部流程 403"的测试待 16l 合并后补上（16l 的测试覆盖）。
  - 项的观测 `jabiz.job.item` 不嵌在运行的 `jabiz.job.run` 之下（运行是阻塞式观测，项在 Reactor 中执行）；每项流程的 `jabiz.process` 嵌在项之下。
  - 退避的查询对该任务的全部失败行做 `DISTINCT ON`；失败行只追加、长期增长，量大时可加按时间的条件（Q10 压测时评估）。
  - Q4/Q5 场景中缺口 7 的绕行、`qb.publication-tick` 的改写在 Q5b 中做。
- 评审后的修改：
  1. **`BUSY` 只限真正的"忙"**：`ConcurrentUpdateException.busy()`；`R2dbcStorageEngine.translate` 把 `55P03` / `40P01` 译为新的 `LockNotAvailableException`（`sqlState()`、`deadlock()`），
     版本过期用 `ConcurrentUpdateException.stale(…)`（`DatasetEntityManager`、`TemporalWriter`）；"已存在"、撤销与变基、导入等冲突为 `FAILED`。
     `BUSY` 记 info，同一项连续 5 次起 warn（实例内计数）。测试：`anItemChosenAsADeadlockVictimIsBusy`（40P01）、`aStaleVersionIsBusy`、`aRowThatExistsAlreadyIsAFailure`、
     `ProcessLockTimeoutTest`；`CallProcess.forEach` 对照组断言 `LockNotAvailableException.deadlock()`。
  2. **整个流程事务的锁等待有上限**：`ProcessExecutor` 在每个根流程事务开始时 `set_config('lock_timeout', …, true)`：`jabiz.process.lock-timeout`，
     任务项为 `itemLockWait`（较短时）。没有选择只改文档：以前无限的等待改为 30 秒后 409，对在线请求是可取的（不长期占用连接，可重试）；风险写入 06 §4.1。
     测试 `HoldLockIT.everyTransactionBoundsItsLockWaitsAndAStepsWaitIsPutBack`（流程内读 `current_setting('lock_timeout')`：`4s` / `2s`，`HoldLock` 的 300 ms 之后恢复）。
  3. **退避**：每个选中项按自己的失败记录（`failing(keys)`）判断是否仍在退避，不依赖 1 000 的上限（`jabiz.jobs.max-in-backoff`）；`inBackoff` 只读最近"最长退避"时段
     （`recorded_time > :now − 上限`，V36 增加索引 `(job_name, recorded_time)`）；`GET /api/jobs` 的连续失败中的项只列 7 天内失败过的。
     测试 `itemsInBackoffBeyondTheCapAreNotRetriedEarly`（上限降为 3）。
  4. **没有有效项键时的 NPE**（`Map.of().get(null)`）已修复：这些项计为 `FAILED`、运行 `PARTIAL`（`itemsWithoutUsableKeysFail`）。启动检查 `JOB`：项键列来自遮蔽字段为错误，
     模板中出现遮蔽字段为告警（`JobChecksTest.theSelectionReadsMaskedFieldsMasked`）。
  5. **停机**：`jabiz.jobs.scheduler.shutdown-grace`（缺省 30 秒）为等待进行中任务的时限；停机开始后出错的项记为 `DEFERRED`、不写失败行（`stoppingDefersWhatIsLeft`）；注释已更正。
  6. **D41**：`JobChecks` 以 `internal()` 检查——16l 中 `internal()` 即 `ProcessAccess.INTERNAL`（只允许系统），`subProcessOnly()` / `entryOnly()` 的每项流程因此报错；
     16l 合并前 `ORDER_EXPIRE` 以步骤拒绝系统以外的调用者，并在锁内重新检查期限（`expireProcess(ttl)`）。V36 不变（合并顺序 16e-2 → 16k）。
  7. 新测试：`OrderExpiryIT`（付款先排队 → 记录付款、过期不取消；过期先排队 → 取消、付款转为待核对；只有系统能过期、未到期不取消）、上述 NPE、超过上限的退避、逐项的 40P01。
  8. **不稳定**：`expireLock` 改为 `- interval '1 hour'`；`afterMaxRunTimeNoItemStarts` 以闸门把第一项留到 `maxRunTime` 之后（结果确定：1 项成功、5 项推迟）；
     `concurrentInstancesAfterAnExpiredLock…` 以闸门让第二个实例确实在等第一个实例未提交的同一项。各测试只数自己锁名上的等待者（`pg_locks` 为数据库服务器共有，其他 fork 的测试类会干扰）。
  9. **BlockHound 放行已删除**：`ProcessExecutor` 在启动时（`SmartInitializingSingleton`）为每个已注册流程的输出预建 `ObjectReader`，重放用它，不再在事件循环上构建反序列化器。
  10. 11 §4.1：项键必须是代理键（不变、不含个人信息），其余见上。
- 合并 16l（D41）后：`JobDefinition` 带 `alsoRunByHand` / `manualToo()`（只限单流程任务；逐项任务调用即报错）；启动检查 `JOB` 对单流程任务用 16l 的
  `accessProblems`，对逐项任务要求 `ProcessAccess.INTERNAL`（普通流程同样是错误，不是告警）；`ExecutionOptions` 同时有 `entry`（`atEntryOf`）与 `lockWait`；
  `ProcessExecutor` 先 `requireStartable`，再在事务中设置 `lock_timeout`。测试夹具的 `CallProcess.forEach` 对照流程 `IT_JOB_BATCH` 改为 `internal()`（16l 的调用检查要求），
  测试迁移改为 `V1011__it_job_items.sql`（16l 占 V1010）。

### 16h 账本维度接受身份与引用字段（0.5 天）

现状：维度的实体来源只能是文本或代码字段；QuizBuks 以用户编号为维度（`d.entity("SecUser", "userId")`）被启动检查 `LEDGER` 拒绝。

**要求**
1. 实体来源可以是文本、代码、**身份**（只限来源实体的主键）或**引用**字段；分录上照旧存文本。身份与引用来源的编号须为 UUID（时态实体），
   取值必须是现存实例的完整 UUID（去空白、大小写不限，存小写；校验与存储同用 `LedgerDimension.canonicalId`）；不是 UUID 或不存在即 `LEDGER_DIMENSION_INVALID`。
2. 其他规则不变（位置 1–4、字典来源、取值须为当前实例等）；启动检查：身份字段不是主键、编号不是 UUID（非时态实体）即报错；
   时态实体的来源字段可变即告警（任何种类；按不可变字段才能缩小读取的版本，D29）。哪些维度取编号在启动时算一次。
3. 按身份查找走主键（时态实体的当前版本索引），不全表扫描。
4. 示范：`backend/app` 的维度 3 `supplier`（`Supplier.supplierId`）。

**验收标准**
- [x] 时态实体的身份与引用来源通过启动检查，非时态实体的编号、其他种类被拒绝，可变字段告警（`LedgerChecksTest`）；规范形式（`LedgerDimensionTest`）与存储（`CheckPostingTest`）。
- [x] 过账时现存的编号通过（大写也存为小写），不存在、格式不对的被拒绝；维度余额模板按它汇总（`LedgerEnhancementsIT`）。
- [x] 11 §1.5、功能清单 §8 已更新；`./gradlew :core:check :runtime:check :app:check` 通过。

### 16i 业务参数的四眼修改（1 天）

现状：受控变更（D23，18 §3.5）只能改审批规则、限额与职责分离规则；业务参数（`SysParam`，04 §9）任何持有 `platform.param.write` 的人都可以一个人改。
QuizBuks 的创作者分成比例、提现门槛等要求只经受控变更修改（提出人与发布人不同）。

**要求**（决策 D40）
1. 应用以 Bean `ControlledParams.of(键…)`（core）事先声明受控的参数键；是否受控只在代码中，数据里没有可改的标记。
2. 受控键的一切写入（`PARAM_CREATE` / `SET` / `SCHEDULE` / `CANCEL_SCHEDULED`、数据视图、通用实体流程、业务流程的 `ChangeSet`、撤销操作）一律 422 `PARAM_CONTROLLED`（三语），
   只有发布已批准变更时那一次带许可（`ChangeSet` 的 `grant`）的写入能通过（平台在 `VersionAppender` 中检查，覆盖所有时态写入途径；不凭流程名）。
3. `CONTROL_CHANGE_PROPOSE` 可以 `targetEntity: SysParam`：`values` 为 `paramKey`、`value`、可选 `description`（新建时另加 `valueKind`），`effectiveTime` 为预定时间；
   `delete: true` 加 `effectiveTime` 取消该时间的预定值（没有预定值即 422 `NOT_SCHEDULED`）。提出与发布时都按参数的类型检查值，并做写入时同样的字段校验；
   提案记下所基于的参数，发布时已不是它即 422 `CONTROL_TARGET_CHANGED`（新增错误码）；发布人不能是提出人。
   受控变更的目标统一为接口 `ControlTarget`（`ApprovalControlTarget`、`ParamControlTarget`）。
4. 启动检查 `PARAM`：声明的键格式不对即报错（全部一次报告）；尚不存在的键不是问题。
5. 示范：`backend/app` 把 `logistics.fuel-surcharge-rate` 声明为受控；场景 `freight/monthly_close` 改为经受控变更新建与预定，并演示直接 `PARAM_SET` 被拒。

**改动**：core `com.jabiz.param.ControlledParams`、`PlatformErrorCodes.PARAM_CONTROLLED` 与三语消息；runtime `param`（`ControlledParamRegistry`、`ControlledParamGuard`、`ParamChecks`、
受控变更的参数目标 `ParamControlTarget`、写入许可 `ParamWriteGrant`）、`temporal`（`TemporalWriteGuard` 接口，`VersionAppender` 调用）、`approval`（`ControlTarget` 接口、`ApprovalControlTarget`、`ControlChanges`、`LoadControlTarget`）、core `ChangeSet` 的 `grant`；
`app` 的声明与场景；文档 09 D40、04 §9、18 §3.5、功能清单、CLAUDE.md 第 4 节"审批与职责分离"。没有迁移。

**测试**
- core：`ControlledParamsTest`（键格式、合并、问题列表）。
- runtime 单元：`ControlledParamsChecksTest`（格式错误一次全部报告、不存在的键不报；写入守卫只放行 `CONTROL_CHANGE_PUBLISH`）。
- 集成 `ControlledParamIT`（本地库）：直接修改被拒（四个流程、数据视图、通用实体流程）；提出 + 发布立即生效与预定生效（历史、审计照常）；取消预定（无预定时提出即拒、发布时再查）；
  同一人不能发布；提出时值不合类型、说明过长被拒；两个新建提案竞争时后发布者 `CONTROL_TARGET_CHANGED`；以子流程发布的业务流程自己写受控键被拒；
  不能经数据视图删除再新建、改键等方式解除受控；未受控的键不能用受控变更。
- 场景回放：`freight/monthly_close` 与 `ScenarioAcceptanceIT` 的内联场景改用受控变更，快照更新。

**风险**：受控变更的发布要求二次验证（`ADMINISTRATION`），参数修改因此也要求；示范与 QuizBuks 均可接受。

**验收标准**
- [x] 受控键的直接修改在所有写入途径上被拒（422 `PARAM_CONTROLLED`），一个人无法解除受控（`ControlledParamIT`、`ControlledParamsChecksTest`）。
- [x] 经提出与另一人发布修改受控参数，立即与预定生效、可取消预定，值按类型检查，历史与审计照常（`ControlledParamIT`）。
- [x] 声明格式错误在启动时一次报告（`ControlledParamsTest`、`ControlledParamsChecksTest`）；示范场景 `freight/monthly_close` 通过；`./gradlew check` 通过。

### 16j 应用的快照路径设置生效（0.5 天）

现状：约定插件 `jabiz.boot-app` 在应用插件时就读取 `jabizApp` 的 `openApiSnapshot`、`publicQueriesSnapshot`（`backend/build.gradle.kts` 的 `tasks.withType<Test> { }`
使 `test` 任务一创建就配置），这时应用的 `jabizApp { }` 还没有执行，设置被忽略：QuizBuks 以 `-Dopenapi.update-snapshot=true` 运行快照测试时写入的是平台的
`frontend/openapi/openapi.json`，而应用分支不能改平台目录。

**要求**
1. 两个快照路径在 `test` 任务运行时才读取（`jvmArgumentProviders`，路径照旧是任务输入）；缺省仍为 `frontend/openapi/openapi.json` 与 `public-queries.json`。
   插件中其他 `jabizApp` 属性（`mainClass`、`languages`、`region`、`spa`）已是延迟读取或在调用时注册，不变。
2. `backend/build-logic` 有自己的测试（Gradle TestKit，夹具项目像 `backend` 一样预先配置 Test 任务），并随 `./gradlew check` 运行。

**验收标准**
- [x] 应用设置的两个路径到达 `test` 任务，未设置时为平台前端的快照（`BootAppPluginSnapshotPathsTest`；修复前第一条失败）。
- [x] `backend/app` 的 `OpenApiSnapshotIT` 照旧对比 `frontend/openapi/openapi.json`；`./gradlew check` 通过（含 build-logic 的测试）。

### 16l 内部流程只允许系统身份（D41，0.5 天）

现状：`ProcessDefinitionBuilder.internal()` 只把流程从目录中隐去，权限照常检查：持有全部权限的初始管理员仍能经 `/api/processes/{码}` 直接调用
入站事件的消费流程、发信流程等接续点，16b-2、16d、Q4 的评审各自以不授予任何角色的权限或在步骤中拒绝非系统身份补救。
同一个 `internal()` 还被平台自己的入口（登录、通用实体接口、上传、导入、自助注册、账户设置）以真实调用者运行的流程和以子流程调用的 `FILE_ARCHIVE` 使用。

分支 `1.2/phase-16l-internal-processes`，从 `1.2/platform` 拉出。

**要求**（决策 D41，修订后的三种声明）
1. core：`ProcessAccess`（`OPEN` / `INTERNAL` / `ENTRY_ONLY` / `SUB_PROCESS_ONLY`）代替 `ProcessDefinition` 的布尔 `internal`；构建器 `internal()`、`entryOnly()`、`subProcessOnly()`，
   `ProcessDefinition.withAccess` / `asInternal`、`listed()`。三种都不进目录、不作行操作。
2. runtime：执行器在启动根流程（`requireStartable`）与子流程（`requireCallable`）时检查，不符即 403 `PROCESS_INTERNAL`（`ProcessInternalException`，三语，`ProblemStatuses` 中映射）；
   流程接口在转换输入前先查。`ExecutionOptions.entry`（`atEntryOf(流程)`）与 `ProcessExecutor.executeAtEntry` 由平台入口使用。
3. 平台流程按用途改声明：`entryOnly()`——`SPONSOR_SIGN_IN`、`SPONSOR_MFA_VERIFY`、`SPONSOR_OIDC_SIGN_IN`、`ADD/UPDATE/DELETE_ENTITY`、`FILE_REGISTER`、`IMPORT_RUN`、
   `IMPORT_MAPPING_SAVE/REMOVE`、七个自助注册与找回密码流程、`SEC_MFA_ENROLL_BEGIN/CONFIRM`、`SEC_USER_SET_LOCALE`、`SEC_MAIL_PREFERENCE_SET`；
   `subProcessOnly()`——`FILE_ARCHIVE`；`internal()` 不变——`MAIL_SEND`、`INBOUND_RECEIVE`、`WEBHOOK_DELIVER`、`SEC_BOOTSTRAP_ADMIN`、示范 `ORDER_RECORD_PAYMENT`。
   各自的入口（`AuthController`、`MfaController`、`OidcController`、`EntityController`、`FileUploadService`、`ImportService`、`SignUpController`、`AccountController`、`MailUnsubscribeController`）声明自己是入口。
   已有的补救（`RecordInboundEvent`、`CommercePayments` 的系统身份检查、不授予角色的权限）保留。
4. 启动检查 `PROCESS`：不进目录的流程声明 `actsOn` 即报错；`CallProcess` 调用 `entryOnly()` 流程即报错。
5. 场景回放：调用 `internal()` 流程的步骤以 `actor: {id: system}` 运行；`subProcessOnly()` 流程不能作为步骤；`entryOnly()` 流程的 `process` 步骤代表其平台入口，
   `import` 步骤以入口运行文件登记与导入。场景格式不变（07 §3）。

**改动**：core `process`（`ProcessAccess`、`ProcessDefinition`、构建器）、`PlatformErrorCodes.PROCESS_INTERNAL` 与三语消息；runtime `process`（`ProcessExecutor`、`ExecutionOptions`、
`ProcessInternalException`、`ProcessChecks`）、`web`（`ProcessController`、`MetaModelController`、`ProblemStatuses`）与上列入口、testFixtures `ScenarioRunner`；
示范场景 `commerce/order_payment` 加三个步骤；测试夹具的消费与任务流程（`IT_LOG_EVENT`、`IT_TICK`）改为 `internal()`；文档 06 §8–§9、07 §3、11、12、CLAUDE.md 第 3 节、功能清单。
没有迁移，OpenAPI 不变。

**测试**
- core：`ProcessDefinitionBuilderTest`（三种声明与复制后保留）。
- runtime 单元：`ProcessChecksTest`（三种声明带 `actsOn` 报错；调用 `entryOnly()` 报错、调用 `subProcessOnly()` 不报）。
- 集成 `ProcessAccessIT`：持有全部权限的管理员经流程接口调用 `internal()` / `entryOnly()` / `subProcessOnly()` 流程一律 403 `PROCESS_INTERNAL`，它们也不在目录中；
  实体接口以真实调用者运行 `ADD_ENTITY`（`op_process` 与审计）；`entryOnly()` 只认自己的入口选项；非系统根流程调用 `internal()` 子流程 403 且什么都不留，系统身份可以；
  `subProcessOnly()` 系统身份也不能单独运行。`GeneratedFileIT`：`FILE_ARCHIVE` 直接调用 403，在 `ORDER_PICK_LIST` 与测试的中继流程下照常。
  `OutboxIT`、`JobIT`、`InboundWebhookIT`、`MailIT`：消费者与定时任务以系统身份照常运行 `internal()` 流程。
- 场景回放：`commerce/order_payment`（管理员调用 `ORDER_RECORD_PAYMENT` 403、系统身份调用 `FILE_ARCHIVE` 403、系统身份通过检查），其余场景中的 `ADD_ENTITY`、自助注册等步骤照常。

**验收标准**
- [x] 持有全部权限的管理员经流程接口调用 `internal()` 或 `entryOnly()` 流程得到 403 `PROCESS_INTERNAL`（`ProcessAccessIT`）。
- [x] 平台入口以真实的操作人运行 `entryOnly()` 流程，操作记录与审计照常（`ProcessAccessIT`，以及登录、注册、二次验证、上传、导入的已有集成测试）。
- [x] `FILE_ARCHIVE` 作为根流程被拒，在 `ORDER_PICK_LIST` 下照常（`GeneratedFileIT`）；非系统根流程调用 `internal()` 子流程 403（`ProcessAccessIT`）。
- [x] 事件消费者、定时任务、入站接收照常（`OutboxIT`、`JobIT`、`InboundWebhookIT`）；`actsOn` 的启动错误（`ProcessChecksTest`）；场景回放通过；`./gradlew check` 通过。

**完成说明**：真实用户原先调用的 `internal()` 流程即上面改为 `entryOnly()` 的二十一个（全部只经平台入口），以及经 `ORDER_PICK_LIST` 调用的 `FILE_ARCHIVE`；
它们的入口与行为不变。管理员经流程接口直接调用它们的途径（之前仅以权限拦截）现在一律 403。

**评审后的补充（同一分支）**
- 启动检查 `PROCESS`：不是 `internal()` 的流程（普通、`entryOnly()`、`subProcessOnly()`）以 `CallProcess` 调用 `internal()` 流程即错误（静态不知道普通流程的根是否以系统身份运行，只认 `internal()` 的调用方）。
  执行器的子流程检查保留（`ProcessAccessRulesTest`）。
- `EVENT` / `JOB`：消费者与任务的流程为 `entryOnly()` / `subProcessOnly()` 即错误，为普通流程即警告；也要手工运行的以 `EventSubscription…manualToo()` / `JobDefinition…manualToo()` 声明
  （`INTEGRITY_SEAL`、`INTEGRITY_VERIFY`、`FILE_PURGE_ORPHANS` 与示范的 `FREIGHT_MONTH_CLOSE`）。`TASK_NOTIFY`、示范 `CERTIFICATION_APPROVAL_RESULT`、`FREIGHT_POST_REVENUE` 改为 `internal()`。
- `IMPORT`：目标流程为 `internal()` / `entryOnly()` 即错误（20 §6）。
- `PlatformArchRules.noProcessMachinery`：业务包不引用 `ProcessExecutor`、`ExecutionOptions`、`ActingUser`、`RequestContext.system`（示范 `ArchitectureTest` 带反例）。
- 保留的操作人 `system`、`anonymous`：开发请求头（`DevHeaderActorResolver`）与访问令牌（`JwtService`）都拒绝；流程接口对不进目录的流程一律拒绝，不看操作人。
- 流程接口的回答：仍为 403 `PROCESS_INTERNAL`（不改 404：流程存在，目录已隐去它），消息不再说"只由平台执行"，而按种类说明如何运行。
- 补回覆盖：经入口 `PUT /api/imports/nothing.here/mappings/x` 为 404；通用实体流程自己检查数据视图写权限（`ProcessAccessIT`）。
- 文档：09 D41 第 3 条更正事实（执行器不检查权限，自己检查权限的步骤须明确放行系统身份）；09 索引补 D42 行；07 §3、20 §6–§7、11、06 §8–§9、CLAUDE.md 第 3 节、`docs/guide/version-lines.md`。

**升级说明**（应用合并 16l 时）：重新归类应用的 `internal()` 流程——事件消费、定时任务、回调保留 `internal()`；被用户运行的流程以子流程调用的改为 `subProcessOnly()`；
事件与任务的普通流程改为 `internal()` 或声明 `manualToo()`；业务代码去掉对上述流程机制的引用（见 `docs/guide/version-lines.md`）。
已知：`1.2/quizbuks` 的 `QB_QUIZ_RELEASE_FILES`（`internal()`，由用户运行的 `QB_QUIZ_DELETE` 调用）须改为 `subProcessOnly()`，在合并到应用分支时修改。

### 16n 内容显示积木进入 @jabiz/ui（QuizBuks 页面阶段 PG-1；2026-10-14 确认，1 天）

分支 `1.2/phase-16n-ui-content-view`，从 `1.2/platform` 拉出。**状态**：✅ 已完成（PR 待建）。

缘由：QuizBuks 的应用 SPA（详情页的 Markdown 介绍、出题页的资料）要显示 Markdown 与会话保护的文件，但 `MarkdownView`、`FilePreview` 只在后台
`frontend/src/components` 中、经 `@jabiz/admin` 导出，而应用 SPA 不能引用 `@jabiz/admin`（12 §12）。

- `@jabiz/ui` 新增 `MarkdownView`（`text`、`lang`；`skipHtml`、不启用 `rehype-raw`，原始 HTML 一律不渲染，D20）、`FilePreview`（`fileId`、`field`、`width`；
  `field` 只需 `{ image, variants }`，后台的文件字段元数据即是）与 `useFileUrl` / `downloadFile`（只用 `@jabiz/client` 的 `fetchFileContent` / `fetchFileDownload`）；
  文案移到命名空间 `ui` 的 `file.*`（三语），后台不再有 `file.preview`、`file.previewFailed`、`file.enlarge`、`file.download`。
- `react-markdown`（10.1.0，未用 remark / rehype 插件）由后台的依赖改为 `@jabiz/ui` 的运行时依赖；`app:check` 从包的 `package.json` 读运行时依赖，
  因此自动要求使用 `@jabiz/ui` 的 SPA 写同一版本（`app-check.test.ts` 加用例）。
- `@jabiz/admin` 以同名、同属性再导出两者（D22 的约定不变）；后台的 `I18nTextInput`、`FileField`、`meta/cells.ts` 改从 `@jabiz/ui` 引用。
- 示范门户：下单页以 `MarkdownView` 显示文案中的下单说明（三语），`package.json` 与 lockfile 加 `react-markdown`；`App.test.tsx` 加用例。
- 测试随组件移到 `packages/ui`：`markdown-view.test.tsx`（不渲染原始 HTML、去掉 `javascript:` 链接、样式只在视图内、axe 亮暗）、
  `file-preview.test.tsx`（放大与释放对象 URL、axe 亮暗、非图片下载取服务端文件名、加载失败的提示）。
- 文档：12 §12（组件清单、应用 SPA）、`docs/guide/app-spa.md`（可用的积木、版本清单）、`docs/guide/admin-extension.md`、`packages/ui/README.md`。

**验收标准**
- [x] 应用 SPA 只经 `@jabiz/ui` 即可使用 `MarkdownView`、`FilePreview`（示范门户 `pnpm lint / typecheck / test / build` 与 `pnpm app:check ../backend/app/portal` 通过）。
- [x] `@jabiz/admin` 照旧导出两者，`JABIZ_ADMIN_EXTENSION=../backend/app/admin-extension pnpm ext:check` 通过；原始 HTML 仍不渲染（单元测试与 e2e `content.spec.ts`）。
- [x] 平台前端 `pnpm lint / typecheck / test / build / check:api`、`./gradlew :app:check` 与 e2e 通过。

**修复（分支 `1.2/fix-file-preview-variants`，QuizBuks QP3a 的变通）**：`FilePreview` / `useFileUrl` 按策略的宽度（如 `w160`）取图，而图片比该宽度窄时
不生成变体（从不放大），请求 404、界面显示"无法预览"。现在由服务端处理（14 §5）：策略声明的宽度不小于图片宽度时，`/api/files/{id}/content/{变体}`
与 `/api/public/files/{id}/{变体}` 返回处理后的原件（`FileVariants`，两个入口共用）；权限、公开判定与缓存头不变，元数据中的 `variants` 仍只列生成的变体，
策略未声明的宽度仍 404。所有调用方（后台、应用 SPA、公开页面）无需改动，也不多一次请求。测试：`FileContentIT`（新增 1，改 1）、`PublicAccessIT`（改 1），
修复前 3 个失败（原测试断言了 404）。QuizBuks 的 `ContentImage` 先读元数据的变通在同步平台后可去掉。

### 16o 取锁前在进程内排队（准入）与流程入口限流（3.5–4.5 天）

由 QuizBuks 提出：Q10a 压测（`1.2/quizbuks-10a-perf` 的 `docs/quizbuks/perf/Q10a-load-test.md`，PR #161）的退路 R3，即 Q5 平台缺口 13（没有按用户、按流程的入口限流）与 15（命名锁的等待占用数据库连接）。
2026-10-16 需求方决定做 R3（另有 R2 与应用内的锁拆分，各自另写计划，不在本阶段）。
补充 14o（命名锁）与 D42 第 3 条（忙即跳过），需新增决策 **D45**（见"待确认 A-1"，草稿在本节末尾），不取代任何决策。线 1.2 内兼容：只有新增的声明、配置与错误码，不声明的流程行为不变，不开新线、不加迁移。
分支 `1.2/phase-16o-process-admission`，从 `1.2/platform` 拉出。

**16o 状态**：✅ 已完成（PR 待建）。2026-10-16 需求方确认"待确认"表中 A-1–A-12 全部按建议（A-1 新增 D45；A-6 的 `publicationId` 是 QuizBuks 的改动，不在本阶段，平台的键函数已支持；一个 PR）。实施与偏差见本节末尾"实施记录"。

**目标**：本阶段**不提高吞吐**（锁内时间不变）。目标是：
1. 热门命名锁的排队**不再耗尽连接池**：等锁的请求在进程内排队，不借连接、不开事务，首页等无关请求照常；
2. 过载时**快速、可预期地失败**：队列有长度上限、等待有时限，超过即 503 `PROCESS_BUSY`（带 `Retry-After`），不再无限排队、几秒后以 503 `QUERY_TIMEOUT` 零星失败；
3. 流程入口可按流程、按用户、按客户端地址**限流**（配置声明），刷请求的人不能独占锁与连接。

**现状（`origin/1.2/platform`，`832411f`）**
- **命名锁**（06 §4.1，14o、16k）：`HoldLock.exclusive|shared(ctx -> 名称[, 最长等待])` 在流程事务中执行 `pg_advisory_xact_lock[_shared]`（名称加前缀 `jabiz.app-lock:`），
  前后各一条读、设、恢复 `lock_timeout` 的语句（共 4 条）；等待上限 min(步骤, 执行选项 `lockWait`, `jabiz.process.lock-timeout` 30 s)，超时或死锁为 `LockNotAvailableException`（409，`busy()`）。
- **执行**（`ProcessExecutor.run`）：带幂等键时先在事务外查重放（`OperationRecorder.findByIdempotencyKey`，`engine.select`，**没有时限**），
  再 `executeRoot`：`engine.inTransaction(…)`——**事务一开始就从池中借连接**（`R2dbcTransactionManager`），第一条语句设 `lock_timeout`，然后取序号、写 `op_process`、依次执行步骤。
  所以一个请求在 `HoldLock` 处等锁时，已占着一个连接与一个打开的事务；子流程（`CallProcess`）在同一事务中。
- **入口**（`ProcessController.execute`）：权限 → 已验证邮箱 → 职责分离 `SodGuard.check`（`SodService.rules()`：**事务外的数据视图查询**，调用者不持有 `*` 时每次都读）→ `executor.run`。
- **事务外读取的时限**（14q）：`R2dbcStorageEngine.run` 在事务外以 `tx.transactional(SET LOCAL statement_timeout; 查询).timeout(时限 + 1 s)` 执行——客户端时限**包括等池中连接的时间**；
  数据视图缺省时限 5 s（`DatasetDefinition.PolicyBuilder`），即约 6 s 后 503 `QUERY_TIMEOUT`。
- **连接池**：Spring Boot 缺省 `spring.r2dbc.pool.max-size` = 10，`max-acquire-time` 未设（借连接无限等待）。16k 的启动检查 `JOB` 已读 `max-size`（`parallelism` 不超过一半，告警）。
- **限流**：只有 `TokenBucketLimiter`（进程内、按键、LRU 上限 100 000）与它的使用者：`SignUpRateLimits`（匿名账户接口与本人账户操作，种类写死在代码中）、
  `PublicAccessWebFilter`、`InboundWebhookWebFilter`、上传；都按实例计数，超限 `RateLimitedException` → 429 `RATE_LIMITED` + `Retry-After`。客户端地址只经 `ClientAddresses`。
  `/api/processes/**` 没有任何限流。
- **任务与事件**：`JobRunner` 把 `ConcurrentUpdateException.busy()` 记为 `BUSY`（D42）；`OutboxDeliverer` 把任何失败记一行 `sys_outbox_attempt` 并按指数退避重试。
- **QuizBuks 的锁**：`QB_ATTEMPT_START`（输入 `PublicationRef{publicationId}`）只在"新开始"时取 `qb.pub:<发布>`（读过本人会话之后才知道）；
  `QB_ATTEMPT_SUBMIT`（输入 `SubmitInput{attemptId, …}`，**没有发布编号**）读会话后取 `qb.pub:<发布>`，判分后视需要再取钱包锁 `QbWallets.lockName(…)`；
  自动提交 `QB_ATTEMPT_EXPIRE`（逐项任务的项，输入 `{attemptId}`）同样。
- **Q10a 的测量**：池 10 个连接中平均 8.4 个忙、6.9 个在等发布锁；首页 p95 21–30 ms → 0.8–1.2 s（30–60 倍）；池加到 30，等锁的变成 25.8 个，首页 p95 仍 0.6 s。
  每秒到达 50 人时 88 次提交在约 6 秒时 503 `QUERY_TIMEOUT`。

**设计**

1. **准入（admission）的声明**（core `com.jabiz.process`，同步、无 I/O）：
   ```java
   ProcessDefinition.define(QB_ATTEMPT_SUBMIT, 1, SubmitInput.class, …, pb -> pb
       .permissions(QbPermissions.PLAY)
       .admission("qb.pub", input -> input.publicationId())   // 族名（静态）+ 从输入算出的键；null 即不排队
       .step("Lock the publication", HoldLock.exclusive(ctx -> PublicationMoves.lockName(…)))  // 照旧
       …);
   ```
   - 准入键 = `族名 + ":" + 键函数的值`。族名是声明时的常量（`[a-z][a-z0-9._-]{0,47}`，启动检查），也是配置与观测标签用的名字（D16：只放名称，不放主键）；键函数在**事务之前**由输入算出，
     不能读数据（与 `JobDefinition` 的 `input` 同样的约束）。约定：族名与键取得和该流程最外层的 `HoldLock` 名称一致（QuizBuks 的 `qb.pub:<发布>`），由应用用同一个辅助方法生成两者。
   - 每个流程至多一个准入键（只排最外层的那把热门锁，见第 4 点）；同一族名可被多个流程声明（`QB_ATTEMPT_START`、`QB_ATTEMPT_SUBMIT`、`QB_ATTEMPT_EXPIRE`、发布的移动），它们共用同一个队列。
   - 不声明即不排队：现有流程与 `HoldLock` 的使用者不需要改动。

2. **队列本身**（runtime `com.jabiz.runtime.process.admission`）：每个准入键一个**公平的计数闸门**：
   - **并发数** `concurrency`（每键每实例同时"在事务中"的请求数，缺省 2）：持有许可的请求才借连接、开事务。缺省 2 而不是 1：第 2 个请求在持锁者提交前做完锁前的工作（序号、操作记录、锁外的读取）并在咨询锁上等，
     持锁者一提交它就接上，锁不空转；代价是每个热门键每实例最多 1 个连接在等咨询锁（原来是全部等待者）。
   - **公平**：先进先出；释放许可时直接交给队首（不让新来的插队）。
   - **队列长度上限** `max-queue`（缺省 50）：队满即**立即**失败（`QUEUE_FULL`），不借连接。
   - **等待时限** `max-wait`（缺省 2 s，不超过 `jabiz.process.lock-timeout`）：只计在进程内排队的时间，到时从队列中移除并失败（`WAIT_TIMEOUT`）。之后在咨询锁上的等待照旧由 `lock_timeout` 约束，
     并且至多排在 `concurrency − 1` 个请求之后。
   - **许可的持有期**：从借连接之前（`executeRoot` 之前）到根事务提交或回滚完成（`doFinally`：成功、422、409、500、取消都释放）；提交后步骤不持有许可。
     客户端断开（订阅取消）时排队者被移出队列，已持有许可的照常在事务结束时释放。
   - **全局上限** `max-active`（所有准入键合计同时持有的许可数，缺省 `spring.r2dbc.pool.max-size` 的一半，向下取整、至少 1）：许多不同的热门键同时出现时，排队的流程合计也只用一半的池，
     其余连接总是留给读取与不排队的流程（第 5 点）。全局上限也是先进先出，与每键的闸门一起取（先取键的许可，再取全局许可；只有排队者等待，持有者不会再等任何闸门，所以闸门之间不形成环）。
   - **内存有界**：没有持有者与等待者的键即删除；同时存在的键与等待者合计各有上限（`max-keys` 10 000、`max-waiting` 5 000），超过即 `QUEUE_FULL`。
   - **实现**：纯非阻塞（Reactor `Mono.create` 的回调 + `synchronized` 的短临界区，同 `TokenBucketLimiter`；交接许可时在 `Schedulers.parallel()` 上唤醒，避免长链递归）。
     不借连接、不阻塞线程，BlockHound 照常开启。时限用单调时钟（这是节流，不是业务时间；同 `TokenBucketLimiter`）。
   - **顺序**：`ProcessExecutor.run` 中，**幂等重放查询在准入之前**（已完成的请求重放时不排队），准入之后才进入 `executeRoot`；并发重复请求的竞争（`isIdempotencyRace`）后的再次重放不重新排队。

3. **多实例下的正确性**：进程内的队列**只是准入控制，不是互斥**。正确性仍只由咨询锁保证（D45 第 2 条）：
   - N 个实例各有自己的队列：同一键同时在事务中的请求合计至多 N × `concurrency`，在咨询锁上等待的至多 N × `concurrency` − 1（PostgreSQL 按到达顺序授予）；
     每个实例的队列长度与等待各自计算，系统的有效队列为 N × `max-queue`。负载均衡不需要按键粘滞。
   - 实例重启、队列丢失、键函数算错（例如客户端给了错误的发布编号）都只影响**排队的效果**，不影响结果：该请求照旧在咨询锁上等待（即今天的行为），并由流程在锁内的检查拒绝。
   - 不同实例之间不保证先来先得（只在一个实例内公平）；跨实例的顺序本来就不是业务约定。

4. **事先不知道的锁**：只声明**最外层的热门锁**。锁内才知道的锁（读会话后才知道的钱包锁 `qb.wallet:<商家>`、`START` 中"新开始"才取的发布锁）不排队。理由：
   - 内层锁只在外层锁之内取（锁序），所以内层锁的等待者都已持有某个外层键的许可：同一商家钱包的等待者至多为"该商家的热门发布数 × N × `concurrency`"，并且全部受全局上限 `max-active` 约束；
   - 不经外层锁取内层锁的流程（充值的入站事件、补发等）本来就少；需要时它们可以声明自己的准入键（族名 `qb.wallet`）。
   - 只在锁内才知道是否要取锁的流程（`START` 的"继续答题"不取发布锁）照样排队：在热门发布上继续答题的请求要排在开始的队列中（每个约 12 ms，见 A-7）。

5. **连接池的分隔**（作为替代或补充）：
   - **不建第二个连接池**。原因：流程的步骤、提交、审计都经 `storages.getEngine(poolRef)` 的同一个 `TransactionalOperator`，按流程改用另一个池要改执行器、事务管理器与所有平台步骤的引擎选择；
     而且单独的池也只是把"一个热门键耗尽整个池"变成"一个热门键耗尽锁流程的池"（同一应用的其他锁流程照样被拖住），Q10a 已证明加大池不解决问题。
   - **补充**：用上面的全局上限 `max-active`（池的一半）达到同样的效果——排队的流程合计不超过半个池，读取与其他流程至少有一半连接。
   - 文档建议（不改缺省）：运维可设 `spring.r2dbc.pool.max-acquire-time`（借连接的上限），使极端情况下借不到连接的请求失败而不是无限等待（见 A-12）。

6. **过载时的 503 `QUERY_TIMEOUT`**：
   - **原因的推断**（代码阅读，须实测确认）：约 6 秒 = 数据视图缺省时限 5 s + 客户端后备 1 s；事务外的读取连同**等待池中连接**的时间一起计时。
     提交路径上事务外有时限的读取是入口的 `SodGuard.check` → `SodService.rules()`（数据视图查询，玩家不持有 `*`，每次都读）；
     而 Q10a 怀疑的幂等重放查询走 `engine.select`，**没有时限**——它在池耗尽时会一直等，不会 503。所以更可能是职责分离规则的读取等不到连接。
   - **确认的办法**（实施的第一步，写入 03 §1）：① IT：把测试池设为 2，用两个打开的事务占住连接，调用一个声明了权限的流程，断言约 6 s 后 503 `QUERY_TIMEOUT`，并断言异常链来自 `SodService.rules`
     （测试中给 `GlobalExceptionHandler` 的 debug 日志加上首个平台栈帧）；同样占住连接时带 `Idempotency-Key` 的重放查询一直挂起（证明它不是来源）；
     ② QuizBuks 的 `loadTest` 中打开 r2dbc-pool 的 `pending` 指标（`r2dbc.pool.pending`）与 `org.springframework.dao` 的 debug 日志，在每秒 50 人时重测。
   - **防止**：有了准入，等锁的请求不占连接，池不再被耗尽，这些事务外的读取随即拿得到连接（IT 断言：50 个热门键请求在排队时，入口的职责分离读取与首页模板都在 1 s 内完成，没有任何 `QUERY_TIMEOUT`）；
     过载以 503 `PROCESS_BUSY` 在 `max-wait` 内结束。职责分离规则的缓存与幂等重放查询的时限是另外的问题（见 A-12），本阶段只确认与记录。

7. **与平台其他部分的关系**：
   | 情形 | 行为 |
   |---|---|
   | 子流程（`CallProcess`、`CallProcess.forEach`） | **从不排队**：子流程在根流程的事务中，已占着连接；在事务中等闸门会重新造成占连接的等待，还可能与持有该键许可、正在等本事务的咨询锁的请求形成环。子流程声明的准入键被忽略；`subProcessOnly()` 流程声明准入即启动错误 |
   | 咨询锁的重入 | 不变：同一事务中再次取同名咨询锁（子流程、`QB_PUBLICATION_COMPLETION_MOVE`）由 PostgreSQL 计数；闸门只在根流程入口取一次，不需要重入 |
   | 逐项任务（`JobDefinition.forEach`，D42） | 每项是根流程，照样排队；排队时限取 min(族的 `max-wait`, 执行选项 `lockWait` 即 `itemLockWait`)；被拒（`QUEUE_FULL` / `WAIT_TIMEOUT`）记为 `BUSY`（不失败、不退避，下次运行再处理）。`QB_ATTEMPT_EXPIRE` 的选取模板带上发布编号即可声明同一族 |
   | 单流程任务 | 照样排队；被拒即该次运行 `FAILED`（与今天的 409 相同，这类任务通常不声明准入） |
   | 事件消费者（`EventSubscription`） | 照样排队；被拒是一次失败的投递（`sys_outbox_attempt`），按现有退避重试，与今天的 409 相同 |
   | 试运行（`DRY_RUN`，导入预览） | 照样排队（它同样借连接、取咨询锁），回滚后释放 |
   | 导入 | 每行或每组以子流程运行，不排队（导入的根流程不声明准入） |
   | 提交后步骤 | 不持有许可（事务已结束） |
   | 幂等重放 | 在准入之前，不排队；并发的重复请求中后到的一个照常排队，取得许可后在幂等键上等前一个（今天的行为）再重放 |
   | 入口限流（第 8 点） | 在一切数据库访问之前（职责分离的读取之前），被限流的请求不借连接 |
   | 观测 | 见"观测"；标签只有族名、流程名与结果（D16），不放准入键、主键、操作人 |

8. **入口限流**（同一阶段，见 A-8）：runtime `ProcessRateLimits`，只作用于流程接口 `/api/processes/{码}`（行操作也经它），不作用于子流程、任务、事件与平台入口：
   ```yaml
   jabiz:
     process:
       rate-limits:
         QB_ATTEMPT_START:  { per-user: 30, per-address: 300, period: 1m }
         QB_ATTEMPT_SUBMIT: { per-user: 30, per-address: 300, period: 1m }
   ```
   - 三种桶，各自可选：`per-user`（按操作人）、`per-address`（按 `ClientAddresses` 的客户端地址，转发头只在来自可信代理时采用）、`per-instance`（该流程在本实例的总量）；`period` 缺省 1 分钟。
     桶用现有的 `TokenBucketLimiter`（进程内、LRU 上限、单调时钟），超限 `RateLimitedException` → 429 `RATE_LIMITED` + `Retry-After`（已有错误码与三语消息），按实例计数（同 15 §6、10 §15 的已知限制）。
   - 顺序：认证 → 权限 → **限流** → 已验证邮箱 → 职责分离 → 幂等重放 → 准入 → 事务。限流放在权限之后：没有权限的请求本来就 403，不消耗他人的地址桶。
   - 与 `SignUpRateLimits` 的关系：后者限的是平台自己的匿名账户接口（种类写死），本阶段不改；两者共用 `TokenBucketLimiter` 与 `ClientAddresses`。限流不是准入：限流挡住单个用户或地址刷请求，准入挡住所有人一起挤一把锁。
   - 只在配置中声明（运维可调，不需要重新构建）；启动检查：配置的流程必须已注册、不是 `internal()` / `subProcessOnly()`（它们不经流程接口），数值为正。

9. **应用的接口与迁移路径**（线 1.2 内兼容）：
   - 新增 `ProcessDefinitionBuilder.admission(String family, Function<I, Object> key)`；`ProcessDefinition.admission()` 返回 `Optional<Admission<I>>`。不声明的流程不变。
   - **QuizBuks**（在 Q10 的应用分支上做，不在本阶段）：
     - `QB_ATTEMPT_START`：`.admission("qb.pub", PublicationRef::publicationId)`，与 `PublicationEditing.lockName` 同一族名（建议把族名常量化为 `"qb.pub"`，`lockName` 用它拼接）；
     - `QB_ATTEMPT_SUBMIT`：`SubmitInput` 加 `publicationId`（App 本来就知道；旧客户端不带时为 null，即不排队，照旧可用）；`.admission("qb.pub", SubmitInput::publicationId)`；
       流程在读到会话后、取锁之前检查会话的发布与输入一致，否则 422（新码，例如 `QB_ATTEMPT_PUBLICATION_MISMATCH`）——错误的编号只会让请求排错队，不影响正确性（第 3 点）；
     - `QB_ATTEMPT_EXPIRE`：选取模板加发布编号列，`ExpireInput` 加 `publicationId`，同样声明；发布的状态移动流程（`QB_PUBLICATION_*`，输入带发布编号）也可声明；
     - 配置：`jabiz.process.admission.families[qb.pub]` 与 `jabiz.process.rate-limits.QB_ATTEMPT_*`；App 收到 503 `PROCESS_BUSY` 时按 `Retry-After` 显示"人太多，稍后再试"。
   - **其他 `HoldLock` 使用者**（finance 的期间锁、commerce 的订单锁、QuizBuks 的模版与账户锁）：不需要改；只有压测或运行中看到热门锁占满连接时才加准入声明。指南写入 `docs/guide/new-business-object.md` 的"命名锁"一节。

**要求**

1. **core**：`com.jabiz.process.Admission<I>(String family, Function<I, Object> key)`（族名校验、键值转为文本、null 或空白即不排队）；`ProcessDefinitionBuilder.admission(…)`、`ProcessDefinition.admission()`；
   单元测试（族名规则、重复声明报错、键为 null 不排队、键的文本形式）。
2. **runtime 准入**：`ProcessAdmission`（Spring Bean，配置见下）与 `AdmissionGate`（每键闸门，纯 Java + Reactor）；`ProcessExecutor.run` 在重放之后、`executeRoot` 之前取许可，在根事务结束时释放；
   `executeChild` 不取；执行选项 `lockWait` 缩短排队时限；`jabiz.process.admission.enabled=false` 时全部放行（应急开关，缺省开启）。
3. **错误**：新异常 `ProcessBusyException`（runtime，不继承 `ConcurrentUpdateException`）→ **503** `PROCESS_BUSY` + `Retry-After`（`ProblemStatuses` 与 `GlobalExceptionHandler`，同 `RateLimitedException` 的写法），
   `violations[0].params`：`reason`（`QUEUE_FULL` / `WAIT_TIMEOUT`）、`retryAfter`（秒）；不记错误日志（同 `QUERY_TIMEOUT`）；消息三种语言。`JobRunner` 把它记为 `BUSY`。通用后台与 `@jabiz/client` 不自动重试 503（14q 已如此），显示消息。
4. **入口限流**：`ProcessRateLimits`（配置见下），在 `ProcessController.execute` 中按第 8 点的顺序调用。
5. **启动检查 `PROCESS`**（一次报全）：族名规则；`subProcessOnly()` 流程声明准入为错误；`jabiz.process.admission.families` 中未被任何流程声明的族名为告警；数值范围（`concurrency` 1–16，`max-queue` 0–10 000，
   `max-wait` 大于 0 且不超过 `jabiz.process.lock-timeout`，`max-active` 1 到池大小 − 1）为错误；`rate-limits` 中未知的、`internal()` 或 `subProcessOnly()` 的流程为错误。
6. **观测**（13，D16）：见下表；不放准入键、主键、操作人。
7. **示范**（`app`，commerce）：`ORDER_CANCEL` 与 `ORDER_SHIP` 取订单锁 `commerce.order:<id>`（与 `ORDER_EXPIRE`、`ORDER_RECORD_PAYMENT` 同一把）并声明 `.admission("commerce.order", CancelInput::orderId)`；
   `ORDER_EXPIRE` 的子流程 `ORDER_CANCEL` 不排队（示范"子流程从不排队"）；`ORDER_RECORD_PAYMENT`（输入只有入站事件编号，锁名在锁内才知道）不声明（示范"事先不知道的锁靠咨询锁"）。
   `PORTAL_ORDER_PLACE` 配置按用户限流（`per-user: 20 / 1m`）。`app` 的 `loadTest` 增加可选的热门键模式（`LOAD_HOT_ORDER=yes`：许多并发请求挤同一订单，同时读列表），报告写入 `docs/perf/`。
8. **文档**：09 新增 D45；06 §2.1 表（`admission`）、§4.1（准入与咨询锁的分工、子流程不排队）、§8（声明）；03 §1（事务外读取的时限包括等连接，`QUERY_TIMEOUT` 的来源）；
   10 §15（流程入口限流与 `SignUpRateLimits` 的关系）；11 §4.1（任务项被准入拒绝即 `BUSY`）；13 观测表；`docs/guide/new-business-object.md`（何时声明准入）；
   CLAUDE.md 第 3 节第 3 条加一句："热门的命名锁在流程上以 `admission(族, 输入 -> 键)` 声明取锁前的排队（06 §4.1、D45），正确性仍由 `HoldLock` 保证；流程入口的限流只在 `jabiz.process.rate-limits` 配置"；ROADMAP 阶段表与本节。

**配置**

```yaml
jabiz:
  process:
    admission:
      enabled: true            # 应急开关；false 时所有声明都放行
      max-active: 0            # 所有键合计同时持有的许可；0 = spring.r2dbc.pool.max-size / 2（至少 1）
      max-keys: 10000
      max-waiting: 5000        # 所有键合计的排队者
      defaults:                # 未单独配置的族
        concurrency: 2
        max-queue: 50
        max-wait: 2s
        retry-after: 1s        # 被拒时 Retry-After 的下限；实际取 max(下限, 估计)，上限 30 s
      families:
        "[qb.pub]": { concurrency: 2, max-queue: 100, max-wait: 1s }   # 族名带点时用方括号（Spring 的映射键）
    rate-limits:
      PORTAL_ORDER_PLACE: { per-user: 20, period: 1m }
```

`Retry-After` 的估计：该键的排队数 × 最近 50 次许可持有时间的平均 ÷ `concurrency`，向上取整到秒，夹在 [`retry-after`, 30 s] 之间。

**错误码**

| 码 | 状态 | 何时 | 参数 |
|---|---|---|---|
| `PROCESS_BUSY`（新，三语） | 503 + `Retry-After` | 准入的队列已满、等待超时、或全局上限下的排队超时 | `reason`（`QUEUE_FULL` / `WAIT_TIMEOUT`）、`retryAfter` |
| `RATE_LIMITED`（已有） | 429 + `Retry-After` | 流程入口限流 | `retryAfter` |
| `QUERY_TIMEOUT`（已有） | 503 | 不变；有了准入，热门锁的排队不再导致它 | — |

**观测**（13 的表增加三行）

| 观测名 | 位置 | 标签 |
|---|---|---|
| `jabiz.process.admission`（观测，计时为排队时间） | `ProcessAdmission.acquire`（嵌在 `jabiz.process` 之内） | `family` `process` `result`（`ADMITTED` / `QUEUE_FULL` / `WAIT_TIMEOUT` / `CANCELLED`） |
| `jabiz.process.admission.waiting` / `.active`（仪表） | 当前排队数与持有许可数，按族合计 | `family` |
| `jabiz.process.rate_limited`（计数器） | `ProcessRateLimits` 的拒绝 | `process` `scope`（`user` / `address` / `instance`） |

r2dbc-pool 自己的指标（`r2dbc.pool.acquired`、`.pending`）在文档中列为压测时查看的项目，不新增。

**模块与类**

| 模块 | 类 / 文件 | 改动 |
|---|---|---|
| core | `process.Admission`（新）、`ProcessDefinitionBuilder`、`ProcessDefinition` | 声明 |
| core 测试 | `AdmissionTest`、`ProcessDefinitionBuilderTest` | 声明的单元测试 |
| runtime | `process.admission.ProcessAdmission`、`AdmissionGate`、`AdmissionSettings`（`@ConfigurationProperties`）（新） | 闸门与配置 |
| runtime | `ProcessExecutor` | 重放之后、事务之前取许可，`doFinally` 释放；子流程不取 |
| runtime | `ProcessBusyException`（新）、`ProblemStatuses`、`GlobalExceptionHandler`、`PlatformErrorCodes.PROCESS_BUSY`、消息（三语） | 503 + `Retry-After` |
| runtime | `job.JobRunner` | `ProcessBusyException` 记为 `BUSY` |
| runtime | `web.ProcessRateLimits`（新）、`ProcessController` | 入口限流 |
| runtime | `process.ProcessChecks`（或现有的 `PROCESS` 检查类） | 要求 5 |
| runtime | `observability.PlatformObservations` | `PROCESS_ADMISSION`、`PROCESS_RATE_LIMITED`、仪表 |
| app | `commerce.CommerceProcesses`（`ORDER_CANCEL`、`ORDER_SHIP` 取订单锁并声明准入）、`application.yml`（限流示范）、`loadTest` | 示范 |
| docs | 09、06、03、10、11、13、`docs/guide/new-business-object.md`、CLAUDE.md、ROADMAP | 要求 8 |

不改的：`HoldLock`（语句数的减少属于 R2 的"平台通用开销"，另写计划）、`SignUpRateLimits`、表结构（**没有迁移**）、OpenAPI 的路径与模式（错误响应仍是 `ProblemDetail`；若快照中列出了错误状态则补 503，`pnpm gen:api`）。

**测试**

- **core**：`AdmissionTest`（族名规则、键的文本形式、null 与空白不排队）；`ProcessDefinitionBuilderTest`（重复声明报错、`subProcessOnly()` 的声明保留以便启动检查报告）。覆盖率门禁照常。
- **runtime 单元**：`AdmissionGateTest`（`StepVerifier` + 虚拟时间）：先进先出；`concurrency` 个同时持有；队满立即 `QUEUE_FULL`；超时移出队列且不泄漏许可；取消（排队中、已持有）；
  错误与取消时释放；空闲的键被删除；全局上限与 `max-waiting`；`Retry-After` 的估计与夹取。
  `AdmissionGatePropertyTest`（jqwik）：随机的到达、释放、取消、超时序列下，持有数从不超过 `concurrency` 与全局上限、许可不丢失不重复、同一键内按到达顺序取得。
  `ProcessRateLimitsTest`：三种桶、`Retry-After`、未配置的流程不限。
- **集成测试（真实 PostgreSQL，BlockHound 开启）**，`app` 的 `it/process/ProcessAdmissionIT`（测试源中的测试流程：声明准入族 `test.hot`、`HoldLock` 同名、持锁时在一个 `BlockingStep` 中等待测试给的信号；测试池 `max-size` 6）：
  1. **不耗尽连接池**：60 个并发请求挤同一个键，持锁者被挡住期间，`pg_stat_activity` 中等咨询锁的后端 ≤ `concurrency − 1`、本应用占用的连接 ≤ `concurrency`；
     同时 20 次模板读取（`jabiz.query.template`）与另一个不排队的流程都在 1 s 内完成。**对照**：`jabiz.process.admission.enabled=false` 时同样的负载使读取得到 503 `QUERY_TIMEOUT`（证明测试能发现耗尽）。
     等待以 `pg_locks` 中未授予的咨询锁判断，不靠时间猜测（同 `HoldLockIT`）。
  2. **快速失败**：`max-queue: 5` 时第 7 个起立即 503 `PROCESS_BUSY`（`reason = QUEUE_FULL`、带 `Retry-After`，响应 < 200 ms）；`max-wait: 500ms` 时排队者在 0.5–1.5 s 内 503 `WAIT_TIMEOUT`；全程没有 `QUERY_TIMEOUT`。
  3. **公平**：逐个放行持锁者，取得许可的顺序与到达顺序一致。
  4. **两个实例**：两套执行器（各自的连接池与 `ProcessAdmission`，同 `JobItemsIT` 的"两个实例"）对同一键各 100 个"读计数、加一、写回"的请求：结果恰好 200；等咨询锁的后端 ≤ 2 × `concurrency` − 1。
     另一组让实例 B 的键函数故意算错（不排队），结果仍恰好 200（正确性只靠咨询锁）。
  5. **释放**：422、409（`HoldLock` 超时）、500、客户端取消（排队中与持有中）之后，下一个排队者立即取得许可；试运行回滚后释放。
  6. **子流程不排队**：`ORDER_EXPIRE`（任务项）→ 子流程 `ORDER_CANCEL`：即使 `commerce.order:<id>` 的队列已满、许可都被占用，子流程也不等闸门，不死锁（只在咨询锁上等，按 `itemLockWait` 结束为 `BUSY`）。
  7. **幂等**：已完成的请求以同一 `Idempotency-Key` 重放时，即使该键队满也立即返回原结果。
  8. **任务**：逐项任务的项被准入拒绝记为 `BUSY`，无失败行、不退避；事件消费者被拒记一次失败的投递并退避。
  9. **入口限流**：按用户、按地址（经可信代理的转发头与伪造的转发头）、按实例；429 带 `Retry-After`；连接池被占满时被限流的请求仍在 50 ms 内 429（证明限流在数据库访问之前）；配置未知流程时启动失败（`PlatformCheck`）。
  10. **503 的来源**（设计第 6 点的确认）：`QueryTimeoutCauseIT`：池 2、两个事务占住连接，声明权限的流程约 6 s 后 503 `QUERY_TIMEOUT`，来源是 `SodService.rules`；带幂等键的重放查询挂起而不是 503。结果写入 03 §1。
- `ObservabilityIT`：`jabiz.process.admission` 的标签只有 `family`、`process`、`result`；仪表随排队变化后归零。
- `HoldLockIT`、`JobItemsIT`、`JobIT`、场景回放（`ScenarioTest`）照常；`OpenApiSnapshotIT` 若有变化更新快照与 `pnpm gen:api`。
- `./gradlew check`（含 `platformCheck`、ArchUnit、BlockHound）通过；涉及权限入口与限流，完成后 `/code-review` 与 `/security-review`。
- 示范压测（不在 `check` 中）：`app` 的 `loadTest` 热门订单模式，开准入与关准入各一次，报告列表读取的 p95 与 503 的分布。QuizBuks 在 Q10 的应用分支上照 Q10a 重测（每秒 15、18、50 人），验收"首页 p95 ≤ 平时 2 倍"在那里判定。

**风险**

- **吞吐可能略降**：`concurrency = 1` 会让锁空转（锁前的工作不能与持锁者重叠）；缺省 2 应与现状持平，须在 `PlayThroughputIT` / Q10 重测中确认（`concurrency` 可按族调）。
- **键算错**：键函数与 `HoldLock` 名称不一致时排队无效（但正确）。缓解：约定用同一个辅助方法；运行时在 `HoldLock` 取到与准入键同族但不同名的锁时每个流程记一次 warn（只记族名与流程名，见 A-11）。
- **继续答题也排队**：`START` 在键上排队后才知道是不是新开始；热门发布上继续答题的人要排在开始之后（每个约 12 ms，队列 50 时最多约 0.6 s）。见 A-7。
- **多实例的有效队列放大**：N 个实例即 N 倍的队列与在咨询锁上的等待（N × (`concurrency` − 1)）；文档说明按实例数调 `max-queue`。
- **全局上限饿死**：许多不同的热门键时，所有排队流程合计只用半个池，可能比现在慢（现在它们会占满整个池）；这是有意的取舍：读取优先。`max-active` 可调。
- **内存**：每个等待者一个回调与定时器；`max-waiting` 限总量。
- **503 的来源推断有误**：若实测不是职责分离的读取，准入仍防止池被耗尽（来源只是"谁先等不到连接"）；结论写入 03 §1。
- **限流按实例**：多实例时近似（与公开接口、注册相同的已知限制）。

**验收标准**

- [x] 声明准入的流程在取得许可之前不借连接、不开事务；热门键上 60 个并发请求时，等咨询锁的连接 ≤ `concurrency − 1`，无关的读取与流程在 1 s 内完成；关闭准入的对照组出现 503 `QUERY_TIMEOUT`（`ProcessAdmissionIT` 1）。
- [x] 队满立即、等待超时在 `max-wait` 后不久以 503 `PROCESS_BUSY` 失败，带 `Retry-After` 与 `reason`；过载时没有 `QUERY_TIMEOUT`（2）。
- [x] 同一键先进先出；许可在成功、失败、取消、试运行后都释放（3、5；`AdmissionGatePropertyTest`）。
- [x] 两个实例下结果正确，键算错也正确（4）。
- [x] 子流程从不排队、不死锁；幂等重放不排队；任务项被拒为 `BUSY`；事件消费者被拒按退避重试（6、7、8）。
- [x] 流程入口限流按用户、地址、实例生效，429 带 `Retry-After`，在数据库访问之前（9）。
- [x] 503 `QUERY_TIMEOUT` 的来源已用测试确认并写入 03 §1（10）。
- [x] 启动检查覆盖要求 5；观测只带族名、流程名与结果（D16）。
- [x] 示范（commerce 的订单锁与限流）、文档（D45、06、03、10、11、13、指南、CLAUDE.md、ROADMAP）已更新；不声明的流程行为不变；`./gradlew check` 通过。

**预估**

| 部分 | 天 |
|---|---|
| core 声明、启动检查、配置 | 0.5 |
| 闸门（公平、上限、时限、取消、全局上限）、执行器接入、错误与观测 | 1.5 |
| 入口限流 | 0.5 |
| 集成测试（耗尽、快速失败、两个实例、任务、503 的来源） | 1 |
| 示范、压测模式、文档 | 0.5–1 |
| **合计** | **3.5–4.5** |

可拆为两个 PR：16o-1 准入（3–3.5 天）、16o-2 入口限流（0.5–1 天）；建议一个 PR（同一目标、同一组测试）。

**不在本阶段**：降低 `HoldLock` 与 `LEDGER_POST` 的语句数（R2 与平台通用开销，另写计划）；QuizBuks 的锁拆分与它自己的准入声明（Q10 的应用分支）；跨实例的共享队列（需要 Redis 或数据库表，MVP 不引入）；
按键的限流（"每个发布每秒至多 N 次"，准入的 `max-queue` 已给出上限）；职责分离规则的缓存与幂等重放查询的时限（见 A-12）。

**待确认**

| 编号 | 问题 | 缺省（建议） |
|---|---|---|
| A-1 | 新增决策 D45（补充 14o 与 D42 第 3 条，不取代任何决策；草稿见下） | 新增 |
| A-2 | 队满与超时用 503 还是 429？ | **503 `PROCESS_BUSY` + `Retry-After`**：不是这个调用者请求太多，而是共享的资源过载；429 留给按调用者的限流（`RATE_LIMITED`），两者在 App 中的提示也不同。Q10a 报告写的 429 随之改 |
| A-3 | 键怎么声明？ | 族名（常量）+ 从输入算出的键，每个流程至多一个；不支持在事务前读数据算键。另一做法：平台在准入前以一个 SQL 模板查键（多借一次连接、多一次往返），等确有需要再加 |
| A-4 | 每键每实例的并发数缺省 | **2**（让锁不空转）；1 更省连接但可能降吞吐 |
| A-5 | 其他缺省值 | `max-queue` 50、`max-wait` 2 s、`retry-after` 下限 1 s（估计值上限 30 s）、`max-active` = 池的一半 |
| A-6 | `QB_ATTEMPT_SUBMIT` 的键从哪里来？ | **App 在输入中带上发布编号**，流程在锁前核对（不一致 422）；旧客户端不带即不排队。另一做法见 A-3 |
| A-7 | `START` 的"继续答题"也要排队，可以吗？ | 可以（每个约 12 ms）；若不可接受，QuizBuks 把"继续"拆成不声明准入的另一个流程，或 App 已知有进行中的会话时调用 `QB_ATTEMPT_RESUME` |
| A-8 | 入口限流是否同一阶段？ | **是**（0.5 天，同一目标），只在配置中声明，只作用于 `/api/processes`；按用户、地址、实例三种桶 |
| A-9 | 是否另建连接池？ | **不建**；以全局上限 `max-active`（池的一半）达到"读取总有连接" |
| A-10 | 任务与事件是否排队？ | **排队**（它们同样占连接）；任务项被拒即 `BUSY`，事件被拒按退避重试 |
| A-11 | 键与 `HoldLock` 名称不一致时怎么办？ | 只记 warn（每个流程一次，不记键与主键）；不拒绝（正确性不受影响） |
| A-12 | 顺带修正职责分离规则的读取（缓存）、幂等重放查询的时限、`spring.r2dbc.pool.max-acquire-time` 的缺省？ | **本阶段不改**，只确认 503 的来源并写入文档；三者各有语义影响（规则修改后的生效时间、重放的失败方式、借连接失败的错误码），另行决定 |

**D45**（已写入 `docs/design/09-decisions.md`，并加了实施说明；以下为确认时的文字）

> ## D45 热门命名锁的准入与流程入口限流
>
> **背景**：命名锁（14o，`HoldLock`）是流程事务中的咨询锁。等锁的请求已借了连接、开了事务，热门的锁（QuizBuks 单个热门发布的开始与提交）使连接池中大部分连接都在等锁，
> 无关的读取被拖慢 30–60 倍；到达率高于锁的容量时队列无限增长，最后以零星的 503 `QUERY_TIMEOUT` 失败（Q10a）。流程接口也没有按用户的限流（Q5 平台缺口 13、15）。本条补充 14o 与 D42 第 3 条，不取代任何决策。
>
> **决策**
> 1. **准入在事务之前**：流程以 `admission(族名, 输入 -> 键)` 声明它的最外层热门锁；平台在借连接、开事务之前按准入键在进程内排队：先进先出，每键每实例同时至多 `concurrency` 个（缺省 2），
>    队列有长度上限、等待有时限，所有键合计至多半个连接池。队满或超时即 503 `PROCESS_BUSY`（带 `Retry-After`），不借连接。准入只作用于根流程：子流程从不排队。
> 2. **正确性只由咨询锁保证**：准入只是进程内的准入控制，多实例时各自排队；流程照旧以 `HoldLock` 取锁并在锁内检查。键算错、实例重启只影响排队的效果，不影响结果。
> 3. **事先不知道的锁不排队**：只声明最外层的锁；锁内才知道的锁受外层准入与全局上限约束。
> 4. **任务与事件**：逐项任务的项被准入拒绝记为 `BUSY`（同 D42 第 3 条）；事件消费者被拒按投递的退避重试。
> 5. **入口限流只在配置中**：`jabiz.process.rate-limits.<流程>` 的按用户、按客户端地址（`ClientAddresses`）、按实例的令牌桶，只作用于流程接口，超限 429 `RATE_LIMITED`（按实例计数，同 15 §6）。
>
> **理由**：等锁本身不可避免，但等锁不必占连接；把排队移到事务之前，热门锁只影响要这把锁的请求。留着咨询锁作为唯一的互斥，多实例与重启都不需要共享的队列。
>
> **放弃的方案**：①加大连接池（Q10a 实测：池 30 时 25.8 个连接在等锁，首页 p95 仍 0.6 s）；②为锁流程另建连接池（要改执行器与所有平台步骤的引擎选择，且一个热门键仍拖住同池的其他锁流程）；
> ③以数据库表或 Redis 实现跨实例的队列（多一套状态与故障方式，MVP 不引入 Redis）；④在 `HoldLock` 步骤中排队（那时已在事务中、已占连接）；⑤队满用 429（429 表示调用者自己请求过多，与共享资源过载不同）。

**实施记录（16o）**

- **代码**：core `process.Admission`、`ProcessDefinitionBuilder.admission`、`ProcessDefinition.admission()` / `withAdmission`、`PlatformErrorCodes.PROCESS_BUSY`（三语）；
  runtime `process.admission.{AdmissionGate, ProcessAdmission, AdmissionSettings, ProcessAdmissionChecks}`、`ProcessBusyException`（`ProblemStatuses` / `GlobalExceptionHandler`）、
  `ProcessExecutor`（重放之后、`executeRoot` 之前以 `Mono.usingWhen` 取放许可）、`JobRunner`（记 `BUSY`）、`HoldLock`（A-11 的 warn）、`web.ProcessRateLimits` / `ProcessRateLimitProperties`、
  `ProcessController`（权限之后限流）、`PlatformObservations`（`PROCESS_ADMISSION`、仪表、`PROCESS_RATE_LIMITED`，`monoTagged`、带标签的 `event`）；
  app：`ORDER_CANCEL`、`ORDER_SHIP` 先取订单锁 `commerce.order:<id>` 并声明准入（`OrderExpiry.LOCK_FAMILY` / `lockName` / `orderKey`：订单号统一为 UUID 的规范写法），
  `application.yml` 的族配置与 `PORTAL_ORDER_PLACE` 的限流（每人每分钟 20 次），`loadTest` 的 `LOAD_HOT_ORDER=yes`。没有迁移（测试迁移 `V1012__it_admission_counter.sql` 只在测试中），OpenAPI 不变。
- **503 的来源（A-12，已确认）**：`QueryTimeoutCauseIT`（池 2 个连接，全被占用）：声明权限的流程经流程接口约 6 秒后 503 `QUERY_TIMEOUT`，超时的读取是入口的职责分离规则查询
  （观测 `jabiz.dataset.query`，数据视图 `SysSodRule`，status 503），流程本身没有开始；带幂等键的重放查询 8 秒后仍在等连接、放开连接后照常完成。写入 03 §1。
- **测试**：core `AdmissionTest`、`ProcessDefinitionBuilderTest`（+3）；runtime `AdmissionGateTest`（11）、`AdmissionGatePropertyTest`（jqwik，300 次）、`AdmissionGateStressTest`（1）、`ProcessAdmissionTest`（4）、
  `ProcessAdmissionChecksTest`（3）、`ProcessRateLimitsTest`（4）、`ProblemStatusesTest`（+1 段）；app `ProcessAdmissionIT`（9，计划中的 1–5、7–9 与评审 H1）、`ProcessAdmissionControlIT`（关闭准入的对照：503 `QUERY_TIMEOUT`）、
  `QueryTimeoutCauseIT`（2，计划中的 10）、`CommerceAdmissionIT`（2，计划中的 6 与示范的声明）、`ObservabilityIT`（+准入的观测与仪表）。
- **与计划的偏差**：
  1. `ProcessDefinition.admission()` 返回可为 null 的 `Admission`（同 `actsOn`），不是 `Optional`：记录的访问器不能改类型。
  2. 响应的 `violations[]` 不带参数（平台一贯如此），`reason` 与 `retryAfter` 另作 ProblemDetail 的顶层属性；`violations[0].params` 仍有两者（场景回放、消息插值）。
  3. `Retry-After` 的估计按**族**最近 50 次的持有时间（键空闲即删除，按键记不住）。
  4. 族名的校验在启动检查中（一次报全），不在构造时抛出；重复声明 `admission` 在构建时抛出。
  5. 先进先出的 IT 用 `concurrency = 1` 的族（`test.one`）：`concurrency = 2` 时许可按到达顺序发放，但第 2、3 个取得许可的请求谁先到达咨询锁不确定（锁前的语句有快慢），只有许可的顺序是保证的。
  6. "两个实例"的 IT 用第二个 `ProcessExecutor` 与它自己的 `ProcessAdmission`，与第一个共用同一个连接池（正确性只取决于各自排队与咨询锁）；按客户端地址经可信代理的情形在 `ProcessRateLimitsTest` 中验证
     （`WebTestClient` 的模拟请求没有远端地址，IT 中只验证伪造的转发头不起作用）。
  7. 准入的观测断言放在 `ObservabilityIT` 的 `ORDER_SHIP` 用例中；IT 中的时间界限放宽（评审 L3）："立即"的拒绝与被限流的 429 以 1 秒为界，
     "不受热门键影响"的读取以 `max-wait` 的四分之一为界（真正的证据是状态码：池被耗尽时它们是 503）。
  8. 示范的 `ORDER_EXPIRE` 不声明准入（它的子流程 `ORDER_CANCEL` 示范"子流程从不排队"）；QuizBuks 的声明与 `SubmitInput.publicationId` 在 Q10 的应用分支上做。
  9. 已取得许可的根流程与调用方分离（评审 H1，见下），这是计划中没有的语义：客户端断开不再中止它。
- **已知问题**：
  - 多实例时队列与限流都按实例（D45 第 2、5 条的已知限制）；有效队列为实例数 × `max-queue`。
  - 已取得许可的根流程不随客户端断开而中止（H1 的修正）：断开的请求照常运行到结束（可能提交），客户端须以 `Idempotency-Key` 重试来得知结果。未声明准入的流程不变。
  - 首个请求体的 Jackson 反序列化器在锁下构建：冷启动时大量并发的同类请求会在 BlockHound 下报阻塞（测试先预热一次），与本阶段无关，已有的现象。
  - 职责分离规则的缓存、幂等重放查询的时限、`spring.r2dbc.pool.max-acquire-time` 的缺省仍未改（A-12）。
- **评审修正（2026-10-16，同一 PR）**：
  - **H1**（高）：取消已持有许可的运行时，`usingWhen` 立即归还许可，而事务要等在咨询锁上的语句结束（至多 `lock_timeout`）才回滚，其间一直占着连接——断开的客户端能占满连接池。
    修正：取得许可之后，根流程以 `Mono.fromFuture(…, true)` 与调用方分离（调用方的 Reactor 上下文照传），工作真正结束才归还许可。
    新 IT `ProcessAdmissionIT.callersGoingAwayLeaveTheConnectionsBoundedByThePermits`（池 6、`max-active` 3，同一键与许多键各反复取消）：池中借出的连接始终 ≤ `max-active` + 1 次读取，
    在锁上等待的会话 ≤ 1；修正前该测试失败（5 个等锁的连接）。原 IT 中"取消持有者即归还"的断言改为"运行结束才归还"。
  - **M1**：事件消费者被准入拒绝的尝试照常记录、照常退避，但不计入 `max-attempts`（`sys_outbox_attempt.error` 以 `ProcessBusyException` 的类名开头者计数时排除，没有迁移）；
    D45 第 4 条与 11 §2、§4.1 已补写。IT：`max-attempts=2` 时三次"忙"的尝试之后事件仍被投递。
  - **M2**：`AdmissionGateStressTest`（8 个线程、12 000 次取得，真实的 `Schedulers.parallel()`，0–3 ms 的随机等待，随机取消，与生产相同的"分离的工作 + 结束时归还"）：
    每键与全局的同时运行数从不超限，结束后持有、等待、键都归零；jqwik 测试改为手动执行交接，并加入"释放后、交接前取消"的操作。
  - **L1**：超时与取消并发时只有先到的一方结束等待者（共用的 `terminated` 标志），不再对已取消的订阅调用 `error`（`onErrorDropped`）。
  - **L2**：调度器拒绝计时或交接（停机）时，等待者退出队列、许可归还，等待者以该异常失败。
  - **L3**：IT 的时间界限见偏差 7。
  - **L4**：限流先查全部桶再取令牌（`TokenBucketLimiter.peek`），一个桶拒绝时不消耗其他桶；幂等重放照样计数（区分重放要读数据库），已写入 10 §15.10。
  - **L5**：13 写明哪些观测没有 `outcome` / `status`；10 §15.10 把 `jabiz.process.rate_limited` 称为观测。
  - **e2e**：对打包的应用（自己的端口与数据库）44 个用例全部通过（门户每人每分钟 20 次的下单限流不影响）。
  - **压测**：热门订单模式，准入开与关、客户端 2 秒超时，报告 `docs/perf/phase-16o-admission.md`：开时在咨询锁上等待的会话至多 1 个，关时平均 3、至多 7 个（池 10），
    同时的产品列表 p50 为基线的约 1.9 倍（开，主要是同机 CPU）对约 3.5 倍（关）。
- **合并后的修正（2026-10-17，分支 `1.2/fix-admission-gate-order`）**：`AdmissionGatePropertyTest` 以种子 `-4194691657679108731` 失败（每键"收到许可"的顺序为 [0, 1, 4, 3]）。
  缩小后的序列（`concurrency` 2、`max-active` 2）：r0、r1 立即取得；r2、r3 在键上排队；r0、r1 释放，r2、r3 依次取得许可、交付在途；r2 在收到前取消，许可归还时无人排队；
  新来的 r4 立即取得并同步收到，之后 r3 才收到。闸门按到达顺序**发放**了许可（r3 先于 r4），违反的是测试要求的"收到顺序"，它强于 D45 / 06 §4.2 的约定，
  且生产中交接在 `Schedulers.parallel()` 的多个线程上执行，收到的顺序本就不保证。闸门的行为不变：`Permit.sequence()` 记录发放顺序（锁内递增，包内可见）；
  属性测试改为断言每键许可按到达顺序发放，收到顺序只在 `concurrency = 1` 时断言（Javadoc 说明原因）；`AdmissionGateTest` 新增该序列的确定性用例（12 个）。
  06 §4.2 与 D45 第 1 条写明先进先出指发放的顺序。验证：该种子与 6 次 3000 次的新种子运行全部通过（先删 `.jqwik-database`），压力测试连续 5 次通过。
  同一分支另修 `ObservabilityIT` 的偶发失败：许可在根流程真正结束时（结果送出之后，D45 ②）才归还，HTTP 响应可能先到，测试立即读准入仪表会读到 1；
  改为至多等 2 秒仪表归零（生产代码不变；把归还人为推迟 200 ms 时旧断言失败、新断言通过）。`ProcessAdmissionIT`、`CommerceAdmissionIT` 已用轮询等待，无需改动。

### 16p 降低 `LEDGER_POST` 与每个流程的平台开销（10–12 天）

由 QuizBuks 提出：Q10a 压测（`1.2/quizbuks-10a2-admission` 的 `docs/quizbuks/perf/Q10a-load-test.md` §4–§8）的退路 R2（Q5 平台缺口 14）连同同一节列出的"平台通用开销"。
2026-10-16 需求方决定先做 R2（平台），再做 QuizBuks 的锁拆分。补充 D4、D6、D11、D14、D27，需新增决策 **D46**（见"待确认 P-1"，草稿在本节末尾），不取代任何决策。
线 1.2 内兼容：接口、错误码与表结构不变，只加一个平台迁移（`V40`，一个函数），不开新线。
分支 `1.2/phase-16p-ledger-post-cost`，从 `1.2/platform`（`961b4b3`，16o 已合入）拉出。

**16p 状态**：计划已确认（2026-10-16，P-1–P-12 按缺省；P-8 只适用于 16p-2）。**16p-1 ✅ 已合并**（#165，分支 `1.2/phase-16p1-ledger-post-local`）；
QuizBuks 重测后先做了锁拆分（#167），再做 16p-2。**16p-2 ✅ 已实施**（分支 `1.2/phase-16p2-write-buffer`，待合并；2026-10-16 确认 P-2、P-8）。

**16p-2 实施说明**（详见 D46 的"实现说明（16p-2）"与 `docs/perf/phase-16p-statements.md`）：
- 实测（`StatementBudgetIT`，开 / 关）：`LEDGER_POST` 子流程自身 5 → 2（含根流程的事务 7 → 5）、根流程 6 → 5、`LEDGER_REVERSE` 10 → 10、`ORDER_PLACE` 13 → 11、`ORDER_SHIP` 16 → 13（评审前 12，见下）、
  带幂等键的根流程 4 → 3、按已知版本更新 4 → 4、`HoldLock` 3 → 3；开关关时与 16p-1 逐项相同（`StatementBudgetWithoutHeldWritesIT`）。
- 做法：缓冲随事务（`R2dbcStorageEngine` 的最外层事务）；缓冲中只有插入时随没有时限的平台查询以 `WITH … SELECT * FROM (<查询>) jabiz_m WHERE (<各部分计数之和>) >= 0` 发出（通常的计划中是先于查询的一次性的门）；
  缓冲的更新 0 行时在其位置以 `jabiz_stale_<n>` 的转换失败中止语句，回滚后再读给出原来的 404 / 409；子流程的操作号由根流程的插入预取（至多 8 个，按 `CallProcess` 步骤数）。
- 与计划不同之处：①应急开关关时回到 16p-1（验收标准），不是 P-8 所写的逐条执行（逐条执行仍是测试钩子）。②子流程的 `op_process` 能缓冲靠根流程预取操作号（计划未写如何在不发语句时取得号码）；
  未调用的子流程留下空号。③时态实体的时间线读取按声明的表判断（明细总与版本同时写出），不按文本中的 `op_process_item`。④阻塞步骤与 `inNewTransaction` 之前也写出（计划未列）：
  阻塞步骤可能调用外部系统，不应在一个注定失败的写入之后执行。⑤有时限的查询（数据视图）从不携带缓冲，先单独写出（评审 M2）。⑥模板一律先写出（计划只写按表名判断）。
  ⑦启动检查记下 schema 中视图读的表，并把 `op_process`、`op_process_result` 加入查找其他触发器的共享表。⑧`DictionaryRegistry.databaseDictionaries` 改经存储引擎，新增 ArchUnit 规则。
- **独立评审的修正**（中 2、低 7）：M1 一次性的门取决于计划（规划器证明查询为空时丢掉条件），缓冲中有更新时从不携带、单独写出（检查项在选择列表中，总会执行）；
  M2 有时限的读取不携带（时限与 503 只属于读取），`ORDER_SHIP` 因此 12 → 13、`LEDGER_REVERSE` 9 → 10；L1 只认确切的 `jabiz_stale_N` 消息与函数；L2 更正快照与外键检查的说明；
  L3 之后的步骤才冲突的缓冲写入单独报告；L4 `op_process`、`op_process_result` 的触发器只停止缓冲（`holdsShared`），不影响 16p-1 的合并；L5 ArchUnit 规则移到 `PlatformArchRules`，检查全部类与子类型、更多入口；
  L6 驱动的预备语句缓存缺省无上限，现缺省 256（`jabiz.storage.prepared-statement-cache-queries`）；L7 同一事务中再开始的根流程替换剩下的预取号，子流程只取大于父流程的号。
  新增测试见 D46 ⑫；QuizBuks 的预估不变（提交锁内的读取都在缓冲为空时，7 条）。
- 示范压测（同一 jar，开关关 / 开交替各两轮；评审之前测得，`ORDER_SHIP` 当时 12 条）：发货约 67.4 → 71.4 次 / 秒（+6 %）、p50 147 → 139 ms，下单 71.7 → 75.4 次 / 秒（本机 CPU 饱和、发货不在热门锁上）；
  QuizBuks 提交的发布锁内 14 → 7 条（预估），每个热门发布约 50 次 / 秒很可能达到、1.3 倍余量不确定，以 Q10 应用分支上的重测为准（`docs/perf/phase-16p-statements.md`）。
- 测试：`HeldWritesIT`（23，评审后）与开关关时的同一组；`WriteCombiningIT`、`IntegrityIT`、`ForeignTriggersIT`、`DictionaryRegistryIT`、`HoldLockIT`、`ProcessEngineIT`、`ImportIT`、`StatementBudgetIT` 各在开关关时再跑一次
  （`…WithoutHeldWritesIT`）；`ScenarioWithoutHeldWritesTest` 在开关关时回放全部场景并与同一快照比较；runtime 单元测试 `WriteBatchTest`（更新的部分、门、分块）、`R2dbcStorageEngineStatementsTest`、`TransactionStateTest`。

**16p-1 实施说明**（详见 D46 的"实现说明（16p-1）"与 `docs/perf/phase-16p-statements.md`）：
- 实测：`LEDGER_POST` 子流程 27 → 5、根流程 28 → 6、`LEDGER_REVERSE` 30 → 10、`ORDER_SHIP` 47 → 16、`ORDER_PLACE` 29 → 13、按已知版本更新 8 → 4（更新本身 3 → 1）、`HoldLock` 4 → 1、带幂等键的根流程 7 → 4（`StatementBudgetIT`，确切值）；
  示范压测发货约 52 → 77 次 / 秒、p50 205 → 129 ms。
- 与计划不同之处：①T5 的合并读取不经 `to_jsonb` 还原，改为各读取的列按编号连接（`VALUES` 加 `LEFT JOIN`），类型由驱动按原样解码；等价性以对应用每个数据视图的比较测试（`WriteCombiningIT`）代替 jqwik 属性测试。
  ②T4 的合并：每个变更的未知目标一条，一次提交中两个以上未知的（插入的）目标先一起预取。③T7 之外，不在读集中的普通实体更新同样把更新、审计与事件合成一条（3 → 2）。
  ④按已知版本更新的审计与事件以 `jsonb_populate_record` 随更新写出（`String` 参数在 `INSERT … SELECT` 中不能按列推断类型）。⑤`queryMany` 读主引擎，不读副本。
  ⑥`LEDGER_POST` 的"检查维度与来源"与"读科目"两个步骤合成一个（`CheckPosting`）。⑦新增观测 `jabiz.process.statements`。⑧计划中的分支名 `1.2/phase-16p1-statement-cost` 改为 `1.2/phase-16p1-ledger-post-local`。
- 测试：`StatementBudgetIT`（9 个预算）、`WriteCombiningIT`（17：时态插入的重复主键、同一提交的重复、只写一次、声明的唯一约束与重复主键的映射、多行分录的平衡触发器 `JZ002`、合并与逐条写出的审计逐行相同、
  引用的缺失与删除、写集与读集、只从默认视图复用、先读后删再引用、按已知版本更新的 409 / 404 / 违规 / 审计前值 / 失效、每个数据视图的合并读取等价、恒假条件不发语句）、
  `HoldLockIT` 新增 2（短上限之后事务的上限照旧、并发的重复幂等键受同一语句先设的上限约束）、`MetaModelConsistencyCheckerIT` 新增 1（其他触发器 → 告警且不合并）、`ObservabilityIT`（新指标）、
  runtime 单元测试 `WriteBatchTest`、`R2dbcStorageEngineStatementsTest`、`TransactionStateTest`、core `QueryCompilerTest`（恒假条件）；断言语句文本的 IT 改用 `SqlStatementLog.writing / mutatedTables / insertedTables`（识别 `WITH` 中的子语句）。
  封存与校验（`IntegrityIT`）、Outbox、幂等（`ProcessEngineIT`）、唯一性（`TemporalUniqueAndScopeIT`）、导入的保存点（`ImportIT`）与全部场景回放照旧通过（写入现在都经合并），场景快照不变。
- **独立评审的修正**（无严重或高的问题）：M1 审计的 `changes` 恢复以紧凑文本绑定（列是 `text`；曾误存为 `jsonb` 的规范文本），两条路径都断言确切文本；
  L1 字典读取经存储引擎（同一提交中新加的字典项可用），事务中读到的字典项不缓存；L2 一条语句中各表按登记顺序写出（`WITH … RETURNING 1` 由主查询依次读取），
  后面变更以非数据库错误失败时先写出之前的行，最早的冲突优先；L3 有平台之外的触发器（schema、替代表、共享表）时不复用读到的实例，`inNewTransaction` 结束后挂起的事务忘掉全部；
  L4 新事务中不带 `TransactionLockTimeout`；L5 触发器检查覆盖替代表与共享表；L6 新增并发的普通唯一索引与 D6 竞争、合并写入后的封存与篡改发现、按已知版本更新的审计与事件与逐条写出逐字段相同（含敏感与 `auditMasked`）、
  保存点回滚后的引用 `REFERENCE_NOT_FOUND`（引擎层的保存点，导入所用的同一机制）；I1 插入也计入 10 000 的上限；I2、I3 的局限写入 D46；I4 `jabiz_xact_lock` 设 `search_path = pg_catalog`（V40 尚未合并，原地修改）。
  `AdmissionGatePropertyTest` 的偶发失败属 16o，另由 `1.2/fix-admission-gate-order` 修正。
- 已知限制：按已知版本更新以变更中的主键原样查读集（主键以另一种形式给出时照旧先读，只是不省语句）；一个事务至多记 10 000 个读到的实例；合并的读取只在各读取的查询时限相同时合成一条。

**目标**：每次流程执行的**往返语句数**大幅减少，而每一项保证不变。Q10a 测得锁内每条语句约 0.78 ms，其中约 0.70 ms 是客户端往返（数据库执行合计只占锁内时间的约 15 %），
吞吐 ≈ 1 /（锁内语句数 × 往返）。所以本阶段只减少语句，不减少写入的行：同样的版本行、操作明细、审计、事件与幂等结果，在同一事务内写入。

**现状：逐条清单**（在 `961b4b3` 上测得：本机 PostgreSQL 16，专用库开 `log_min_duration_statement = 0`，运行 `LedgerEnhancementsIT`、`CommerceIT`，按事务整理语句日志；与 Q10a 的 27 条一致）

1. **`LEDGER_POST` 作为子流程**（QuizBuks 提交的形态：2 条分录、2 个以实体为来源的维度（用户、发布）、1 个来源单据（会话））：**27 条**。

| # | 语句 | 条数 | 为什么存在 | 类别 |
|---|---|---|---|---|
| 1 | `SELECT nextval('op_process_seq')` | 1 | 子流程的操作号（`ProcessSequence`） | 操作记录 |
| 2 | `INSERT INTO op_process` | 1 | 子流程本身是一次操作（D11 第 1 条） | 操作记录 |
| 3 | `pg_advisory_xact_lock_shared('jabiz.ledger.accounts')` | 1 | 科目层级锁：过账与"科目改为汇总"不互相越过（D24，`LedgerAccountCheck`） | 完整性 |
| 4 | 维度取值核对：每个本次用到、以实体为来源的维度一条（字典维度经 `DictionaryRegistry` 的缓存，0 条） | D（QB 2） | `LEDGER_DIMENSION_INVALID` | 校验 |
| 5 | 来源单据存在：经来源实体默认视图的 `findById` | S（QB 1） | `LEDGER_SOURCE_NOT_FOUND` | 校验 |
| 6 | 读科目：`QueryEntities`，`account_code IN (…)` | 1 | 科目存在、启用、非汇总 | 校验 |
| 7 | 交易：读该实例的全部版本（时间线） | 1 | 新实例"是否已存在"（`TemporalWriter.insert`） | 完整性（写前检查） |
| 8 | 交易：`INSERT INTO entity_registry` | 1 | 时态实例登记，其他表的外键目标（D4） | 完整性 |
| 9 | 交易：`INSERT INTO ledger_transaction_version` | 1 | 数据本身 | — |
| 10 | 交易：`INSERT INTO op_process_item` | 1 | 操作明细（历史、撤销，D4） | 操作记录 |
| 11 | 交易：`INSERT INTO sys_audit_record` | 1 | 审计（D27 第 1 条） | 审计 |
| 12 | 交易：`INSERT INTO sys_outbox_event`（`publishChanges`） | 1 | 实体变更事件（D14 第 4 条） | 事件 |
| 13 | 每条分录：引用 `transactionId` 存在（重读刚插入的交易，经交易视图及其数据期限范围） | N | `REFERENCE_NOT_FOUND` | 校验 |
| 14 | 每条分录：引用 `accountId` 存在（重读第 6 条刚读过的科目） | N | 同上 | 校验 |
| 15 | 每条分录：时间线 | N | 同第 7 条 | 完整性（写前检查） |
| 16 | 每条分录：`entity_registry`、`ledger_entry_version`、`op_process_item`、`sys_audit_record` | 4N | 同第 8–11 条 | 完整性、数据、操作记录、审计 |
| — | 封存（D27 第 4 条） | 0 | 由任务 `INTEGRITY_SEAL` 事后按"有没有条目"封存，不在写入路径上 | 封存 |
| — | 借贷平衡 | 0 | `LedgerPosting.validate` 在内存；数据库的延迟约束触发器在 `COMMIT` 时逐行再查（不是往返） | 完整性 |
| — | 只写一次、只追加触发器 | 0 | 唯一索引与 `BEFORE UPDATE/DELETE` 触发器，插入时不发额外语句 | 完整性 |
| — | 幂等结果 | 0 | 子流程不写（D11 第 1 条） | 幂等 |

   公式：子流程 = 10 + D + S + 7N（QB：10 + 2 + 1 + 14 = 27）；根流程再加设 `lock_timeout` 1 与 `COMMIT` 1 = 12 + D + S + 7N（实测 N=2 时 26，N=2、S=1 时 27，N=4、D=1 时 41）。
   **27 条 = 写入 14 条（`op_process` 1、交易 5、分录 8，每行一个往返）+ 序号 1 + 科目锁 1 + 校验读取 4 + 写前的重复检查与重读 7（第 7、13–15 条）。**

2. **平台提交路径的每一种写入**（`DatasetEntityManager`、`TemporalWriter`、`VersionAppender`、`TemporalStore`、`AuditRecorder`、`Outbox`、`OperationRecorder`）：

| 情形 | 语句 | 各自为什么 |
|---|---|---|
| 根流程开始 | 设 `lock_timeout` 1、`nextval` 1、`INSERT op_process` 1 | 事务内一切锁等待有上限（06 §4.1）；操作号；D11 第 1 条（带幂等键时，并发的重复请求在这里的唯一约束上等待，D11 第 4 条） |
| 子流程开始 | `nextval` 1、`INSERT op_process` 1 | 同上 |
| `HoldLock` | `current_setting` 1、`set_config` 1、取锁 1、恢复 1 | 只对这一条锁语句用步骤或执行选项的等待上限，之后恢复事务的上限（14o、16k） |
| 普通实体插入 | 每个写入的引用字段 1 + `INSERT` 1 + 审计 1 + 事件 0/1 | 引用存在（经目标默认视图的范围）；D27；D14 |
| 普通实体更新 | **先读** 1 + 改动的引用字段各 1 + `UPDATE … WHERE version = :v` 1 + 审计 1 + 事件 0/1 | 先读取得版本、前值（审计）、状态（生命周期与守卫）、范围；CAS 防并发 |
| 普通实体删除 | 先读 1 + 每个指向它的引用 1 + 保留与保全 0–2 + 删除 1 + 审计 1 + 事件 0/1 | `STILL_REFERENCED`、D27 第 5 条 |
| 时态插入 | 引用各 1 + **时间线** 1 + 唯一约束（每组值：大小写折叠 0/1、咨询锁 1、查 1，D6）+ `entity_registry` 1 + 版本行 1 + 明细 1 + 审计 1 + 事件 0/1 | 同上；D6 |
| 时态更新 | 时间线 1 + 改动的引用各 1 + 唯一约束（只在改到约束字段时）+ 版本行 1 + 明细 1 + 审计 1 + 事件 0/1；每个变基副本再加版本行、明细、审计各 1 | D1 的变基需要全部版本 |
| `PublishEvent` | `INSERT sys_outbox_event` 1 | D14 第 2 条：与业务写入同一事务 |
| 幂等结果 | `INSERT op_process_result` 1 | D4 第 3 条（只在带 `Idempotency-Key` 的根流程） |
| 条件为空的查询 | 1（`… AND 1 = 0`） | 无（`QueryEntities` 的 `In` 为空列表时照样发语句） |
| `COMMIT` | 1 | — |

3. **示范 `ORDER_SHIP`**（`app`；取订单锁、读订单、行与库存，两个时态实体的更新，以子流程 `LEDGER_POST` 记销售：2 条分录、来源为订单、无维度）：**47 条**（含 `COMMIT`）：
   根流程开始 3、`HoldLock` 4、读 3、`LEDGER_POST` 25、读客户与客户账户 2（后者条件为空：`1 = 0`）、库存更新（时间线、版本、明细、审计）4、订单更新（同上 + 事件）5、`COMMIT` 1。
4. **QuizBuks 提交**（Q10a §4.2，取得发布锁之后到 `COMMIT`）：**48 条**——恢复超时 1、重读会话、计数、卡片 3、钱包锁 4、读钱包 1、`LEDGER_POST` 27、事件 1、
   写会话、计数、钱包（普通实体：先读、更新、审计）9、幂等结果 1、`COMMIT` 1。开始的锁内 12 条：恢复超时 1、读 3、插入会话（2 个引用检查、插入、审计）4、计数（先读、更新、审计）3、`COMMIT` 1。

**设计**

不变的约束（每一项都有测试，见"测试"）：借贷平衡（写前校验 + 提交时的延迟触发器）、科目与维度与来源的校验及其错误码、科目层级锁的顺序（锁在读科目之前）、只写一次、只追加触发器、
审计记录的内容（同样的行、同样的前后值与遮蔽）、封存与校验（D27）、Outbox 与业务写入同一事务、幂等（D4、D11 第 4 条）、唯一性"取锁之后的新语句再查"（D6）、违规一次报全（D11 第 6 条）。

分两步做，中间实测（见 P-2）：**16p-1** 只改单个步骤或单次提交之内的做法（局部、各自可单独回退）；**16p-2** 让写入在事务内缓冲，跨步骤与提交合并到下一条必须发出的语句上。

**16p-1：局部的减少**

- **T1 `HoldLock` 一条语句**：
  - 等待上限与事务已设的 `lock_timeout` 相同（没有步骤与执行选项的更短上限，最常见）时，只发取锁语句。事务的上限由执行器在开始时设定并放进 Reactor 上下文，`HoldLock` 不再读 `current_setting`。
  - 上限更短时，调用新的平台函数 `jabiz_xact_lock(key text, shared boolean, timeout text)`（迁移 `V40__xact_lock.sql`，plpgsql：读当前值、`set_config(…, true)`、取锁、恢复，一条语句之内按顺序执行）。
    超时照旧是 SQLSTATE 55P03 → 409 `busy()`；超时时事务已中止，恢复与否无关。
  - 省：每个 `HoldLock` 3 条（QB 钱包锁 3 条，发布锁之后的恢复 1 条在锁内）。
  - 风险：低。函数要随平台迁移进入每个 schema（测试的独立 schema 同样由 Flyway 建）。
  - 测试：`HoldLockIT` 原有用例（共享与排他、步骤上限 409、执行选项的上限）+ 新增"短上限的锁之后，事务中的行锁等待仍用事务的上限"（证明恢复了）+ 语句预算。
- **T2 操作记录一条语句**：
  - 根流程：`INSERT INTO op_process (…) SELECT nextval('op_process_seq'), … FROM (SELECT set_config('lock_timeout', :t, true)) s RETURNING process_seq_id`（子查询中的易变函数先于插入执行）；子流程：`nextval` 写进 `INSERT … RETURNING`。
  - 只在使用缺省的 `DatabaseProcessSequence` 时这样做；应用替换了 `ProcessSequence` Bean 时照旧两条。
  - 省：根流程 2 条，子流程 1 条（QB 的 `LEDGER_POST` 在锁内省 1 条）。
  - 风险：并发的重复幂等请求在这条语句的唯一约束上等待，等待须受同一语句先设的 `lock_timeout` 约束。测试：`ProcessEngineIT` 的并发重复请求（第一个提交后第二个重放、第一个回滚后第二个执行）+ 等待上限。
- **T3 时态插入不先读时间线**：
  - 新实例不可能已有版本，除非主键重复：`entity_registry` 的主键（以及只写一次实体的主键唯一索引、`(主键, version_no)` 唯一约束）在数据库中保证这一点。
    插入不再读时间线，`entity_registry_pkey` 的冲突映射为今天同样的 `ConcurrentUpdateException`（"already exists"，409）。只对 `INSERT`；更新、删除、取消预定照旧读时间线（D1 的变基需要全部版本；见 P-4）。
  - 省：每个时态插入 1 条（`LEDGER_POST` 3 条）。
  - 风险：错误来自数据库而不是写前检查；保存点内（导入）同样只回滚到保存点。测试：以已有主键插入 → 同样的 409 与响应体；同一提交中两个相同主键；导入中一行重复只拒该行。
- **T4 引用检查复用本事务的读写**：
  - 不再查：目标是本事务中经平台**插入**的（写集），或本事务中经**目标的默认数据视图、同一范围、同一时间切片**读到的（读集：`LoadEntity`、`QueryEntities`、`DatasetEntityManager` 的读取登记实例的主键）。
    读集只记"存在且在范围内"，任何对该实例的平台写入使之失效。数据期限经引用的范围（`withinDataPeriod("引用字段", …)`）不复用，照查。
  - 其余的：同一次提交中的全部引用检查合成一条语句（每个目标一支 `= ANY(:ids)`，`UNION ALL`），缺少的照旧一次报全。
  - 省：`LEDGER_POST` 4 条（交易是写集、科目是读集）；QB 开始 1–2 条（发布与版本若在本事务中经默认视图读过即 0）。
  - 为什么不弱化：今天的引用检查也不锁目标行（READ COMMITTED），保证的是"目标在本事务的某条语句中存在且在范围内"；本事务中更早的读取同样满足它，之后的并发删除今天同样看不到。
    科目层级的竞态仍由科目锁与 `LedgerAccountCheck` 防住（锁在读科目之前，不变）。
  - 测试：目标不存在、被删除、在调用者范围之外、在数据期限之外 → 照旧 `REFERENCE_NOT_FOUND`；读集来自另一个视图或另一个范围时不复用；本事务先读后删再引用 → 照旧拒绝。
- **T5 校验读取合成一条**：
  - 新增 `DatasetEntityManager.queryMany(List<读取>)`：每个读取照旧由 `QueryCompiler` 编译（范围、数据期限、逻辑删除、时间切片都不变），
    包成 `SELECT :k AS jabiz_q, to_jsonb(r) AS jabiz_row FROM (计划) r`，以 `UNION ALL` 一条语句执行，按 `jabiz_q` 分开后经 `FieldValueCoercer` 还原为实例。
  - `CheckPosting` 与"读科目"合成一个步骤：全部维度的取值、来源单据与科目一条语句（错误码与报告方式不变：每个维度、每条分录各自报告）。
  - 科目锁**仍是单独、在前的一条**：同一语句的快照在语句开始时取得，若在语句中等锁，读到的是等锁之前的科目，会让"科目改为汇总"越过过账。
  - 平台步骤 `QueryEntities.all(…)`（多个读取一个步骤）同样开放给应用（QuizBuks 的锁内重读可以用它，不在本阶段）。
  - 省：D + S 条（QB 3 条）。
  - 风险：经 JSON 还原的类型（`numeric` 的小数位、`timestamptz`、`uuid`、数组、`jsonb` 的多语言文本、敏感与遮蔽字段）。测试：jqwik 对每种语义类型比较"直接读"与"经 `queryMany` 读"得到的实例完全相同；
    `LedgerEnhancementsIT` 的维度与来源用例照旧通过。
- **T6 一次提交的写入合成一条**（`commitBatch` 之内）：
  - 一次 `commitBatch` 的全部读取（时间线、引用、唯一约束的锁与查询、保留检查）照旧先发；全部插入行（`entity_registry`、版本行、普通实体的行、`op_process_item`、`sys_audit_record`、`sys_outbox_event`）
    收集起来，以**一条**语句写出：每张表一个多行 `INSERT … VALUES (…), (…)`（行序即登记顺序，自增的 `record_no` 顺序因此不变），多张表用数据修改的 CTE 连成一条。
    非延迟的外键在语句结束时检查（同一语句中先登记的 `entity_registry` 行可见）；平衡触发器照旧在 `COMMIT` 时逐行执行。
  - 绑定参数超过 30 000 个时分成多条（PostgreSQL 上限 65 535）。
  - 冲突映射：按约束名映射回当初的那一处（声明的唯一约束 → 400 `UNIQUE_VIOLATION`、`entity_registry_pkey` → 409、`(主键, version_no)` → 409 stale），与逐条执行时相同。
  - 启动检查 `METAMODEL` 增加一项：批量写入的表上除平台的触发器（只追加、账本平衡）外若另有触发器，该实体不合并写入（告警），因为别的触发器可能依赖逐条执行的顺序。
  - 省：`LEDGER_POST` 交易 5 → 1、分录 8 → 1（T3、T4 之后），共 11 条；`ORDER_SHIP` 的库存与订单更新（时态）各省 2、3 条（时间线照读，版本、明细、审计与事件合成一条）。
  - 风险：最大的一项局部改动（`TemporalStore.append`、`VersionAppender`、`AuditRecorder`、`Outbox`、`OperationRecorder` 改为"产出行"，由提交写出）。测试见下：审计内容逐行相同、封存与校验、只追加触发器、平衡触发器、冲突映射、场景快照不变。
- **T7 普通实体按已知版本更新（不先读）**：
  - 更新的实例在本事务中经平台读过（读集中有完整状态与版本），且写入视图的范围能在内存中判断（`DatasetEntityManager.withinScope`）时，以读集中的状态为"当前"：
    不再先读；`UPDATE … WHERE pk = :id AND version = :v` 与审计、事件合成一条（`WITH u AS (UPDATE … RETURNING 1), a AS (INSERT INTO sys_audit_record … SELECT … FROM u) …`），**只有更新成功时才写审计与事件**。
  - 为什么等价：每次平台写入都使版本加一，普通表只经 `DatasetEntityManager` 写入（模板只读；启动检查与 ArchUnit 保证没有别的写入途径），所以版本相同即状态相同；
    生命周期、守卫、不可变字段、检查与审计前值都按这个状态计算，与先读的结果相同。
  - 失败路径：CAS 更新 0 行时再读一次，区分今天的 404（已删除或不在范围内）与 409（版本不同），响应与今天相同。
  - 读集的实例在本事务中被平台写过即失效；敏感字段若不在读取结果中，该实例不进读集（照旧先读）。
  - **时态实体不做**：当前版本的版本号不一定是最大的版本号（追溯更正在过去生效、版本号更大），"读到的版本 + 1"可能冲突，变基也需要全部版本（见 P-4）。
  - 省：每次更新 2 条（QB 写会话、计数、钱包 9 → 3）。
  - 测试：并发修改（另一事务在读取与提交之间更新）→ 同样的 409；已删除 → 404；非法迁移、守卫、不可变字段 → 同样的违规；审计前值与逐条执行时相同；读集失效（本事务先写后再更新）。
- **T8 条件恒假的查询不发语句**：`In` 为空列表等在编译时即为假的条件直接返回空结果。省：`ORDER_SHIP` 1 条（QB Q10a §5.2 提到的 `1 = 0`）。测试：`QueryCompiler` 单元测试 + IT。

**16p-2：事务内写缓冲**

- **T9 写缓冲**（`R2dbcStorageEngine`，事务的 Reactor 上下文中）：T6 的"一次提交的行"扩大为"整个事务中尚未写出的行"：
  - **可缓冲**：T6 的各表、子流程的 `op_process`、`PublishEvent` 的事件、幂等结果、T7 的按已知版本更新（连同其审计与事件，写出时逐个核对更新行数）。
  - **不缓冲**：根流程的 `op_process`（并发的重复幂等请求要尽早在唯一约束上等待）、`sys_event_consumption`（D14 第 3 条：重复投递要在主键上等待）、编号（`AssignNumber`、`NumberSequence`）与其他平台记录、
    经 `DatabaseClient` 直接执行的语句（现有：`DictionaryRegistry`、`DatabaseProcessSequence`、启动时的检查；它们执行前先写出缓冲，ArchUnit 规则限定 `DatabaseClient` 的使用者）。
  - **写出规则**：下一条必须发出的语句若读或写缓冲中的表（按编译出的计划与写入的表名判断），先单独写出；否则缓冲的行作为前置 CTE 随这条语句一起发出（取锁语句、读别的表的查询、更新别的表）。
    保存点之前与之内（`inSavepoint`：建立前写出，释放前写出，回滚时丢弃保存点之后缓冲的行）、`COMMIT` 之前一定写出。
  - **错误**：写出时的冲突按 T6 的映射报告同样的错误码；日志写明行来自哪个步骤。
  - **应急开关**：`jabiz.storage.write-batching.enabled=false` 回到逐条执行（同一份代码，只是每次登记行都立即写出），也用于等价性测试。
  - 省（16p-1 之后）：QB 提交 16 → 9、开始 7 → 5–6；`LEDGER_POST` 子流程 5 → 2（取科目锁时带上子流程的 `op_process`，读取 1 条，写入随父流程的下一条语句）。
  - 风险：横切存储层，最难调试。缓解：开关、等价性测试（全部场景回放开与关逐字段相同）、写出规则只按表名判断（保守）、ArchUnit。

**不做的**

| 想法 | 为什么不做 |
|---|---|
| 跨事务缓存科目、维度取值 | 科目可变（启用、汇总、删除），维度取值的实例可删除；多实例下缓存的失效需要 `LISTEN/NOTIFY` 或每次再查一次版本（又是一条语句）。合并后锁内的读取只剩 1 条，缓存最多再省这 1 条。维度定义本来就是 Bean；字典已有缓存与失效规则，不变 |
| 时态更新不读时间线 | 见 T7：版本号与变基需要全部版本；以后可按"只读当前版本与最大版本号"缩小，另行决定（P-4） |
| R2DBC 管线（不等回答就发下一条） | 驱动的行为与错误顺序不受平台控制；T6、T9 已用一条语句拿到同样的效果，且语义清楚 |
| `unnest` 数组代替多行 `VALUES` | `changed_fields` 是每行一个 `text[]`，`unnest` 会把二维数组展平；多行 `VALUES` 与今天的单行插入类型绑定相同。见 P-5 |
| 把科目锁并进读科目的语句 | 快照在语句开始时取得（见 T5），会削弱 D24 的层级保证 |

**预估的收益**（方法同 Q10a §6：锁内每条语句约 0.70 ms 往返 + 数据库执行；数据库执行不变——写入的行一样多）

| 流程 | 现在 | 16p-1 后 | 16p-2 后 |
|---|---|---|---|
| `LEDGER_POST` 子流程（QB 形态） | 27 | 5（`op_process` 1、科目锁 1、合并读 1、交易 1、分录 1） | 2 |
| `LEDGER_POST` 根流程（2 条、1 个维度、来源，含 `COMMIT`） | 28 | 6 | 5 |
| `ORDER_SHIP`（含 `COMMIT`） | 47 | 16 | 12 |
| QB 提交：锁内 | 48 | 16 | 9 |
| QB 开始：锁内 | 12 | 6–7 | 5–6 |

QB 提交锁内 48 → 16（16p-1）的明细：恢复超时 1 → 0（T1）、重读 3 → 3（应用）、钱包锁 4 → 1（T1）、读钱包 1、`LEDGER_POST` 27 → 5（T2–T6）、事件 1、写会话、计数、钱包 9 → 3（T7）、幂等结果 1、`COMMIT` 1。
16p-2 再把事件、三次更新、幂等结果与 `LEDGER_POST` 的写入合成 `COMMIT` 前的一条：3 + 1 + 1 + 2 + 1 + `COMMIT` 1 = 9。

| | 每次完成的锁内时间（开始 + 提交） | 预估吞吐（单个热门发布） |
|---|---|---|
| 现在（R1，实测） | 12.0 + 37.5 = 49.5 ms | 约 20 次 / 秒 |
| 16p-1 | 约 6.5 + 16.5 = 23 ms | **约 38–43 次 / 秒** |
| 16p-2 | 约 5.5 + 12 = 17.5 ms | **约 50–57 次 / 秒**（模型，未实测） |
| 16p-2 + 锁拆分（Q10a §6.5） | max(5.5, 12) ms | 约 80 次 / 秒（理论上限，锁外工作与 CPU 会先成为瓶颈） |

- 每次完成的全部语句（Q10a：约 130 条，含读者与事件消费）同样减少，数据库与应用的 CPU 随之下降；Q10a §8 显示 CPU 饱和时吞吐会减半，所以真实的收益可能大于模型。
- 大语句（一条写十几行）的数据库执行时间比一条单行插入长，模型按"数据库执行不变"估计，偏乐观约 1–2 ms；**以 Q10 的压测为准**。
- 16p-2 若实测达到约 50 次 / 秒，QuizBuks 的锁拆分可能不再需要（P-10）。

**模块与类**

| 模块 | 类 / 文件 | 改动 |
|---|---|---|
| runtime | `process.steps.HoldLock`、`process.ProcessExecutor`、迁移 `db/jabiz/V40__xact_lock.sql` | T1、T2 |
| runtime | `operation.OperationRecorder`、`process.DatabaseProcessSequence` | T2（`INSERT … RETURNING`）、T9（行产出） |
| runtime | `TemporalWriter`、`temporal.TemporalStore`、`temporal.VersionAppender` | T3、T6 |
| runtime | `DatasetEntityManager`（`verifyReferences`、`update`、`queryMany`、读集与写集）、`process.ChangeSetCommitter` | T4、T5、T6、T7 |
| runtime | `audit.AuditRecorder`、`event.Outbox` | 产出行而不是直接执行（T6、T9） |
| runtime | `storage.StorageEngine`、`storage.R2dbcStorageEngine`（新 `WriteBatch`：多行与 CTE 的渲染、绑定分块、约束名映射；T9 的事务缓冲、保存点） | T6、T9 |
| runtime | `query.QueryCompiler`（恒假条件） | T8 |
| runtime | `ledger.CheckPosting`、`ledger.LedgerProcesses`（合并的校验读取步骤） | T5 |
| runtime | `process.steps.QueryEntities`（`all(…)`） | T5（开放给应用） |
| runtime | `entity.MetaModelConsistencyChecker`（批量写入的表上的其他触发器）、ArchUnit（`DatabaseClient` 的使用者） | T6、T9 |
| runtime | `observability.PlatformObservations` | 观测 `jabiz.process` 增加每次的语句数（分布，标签只有流程名，D16） |
| app 测试 | `it.fixture.SqlStatementLog`（按连接与事务分组）、`it.process.StatementBudgetIT`（新） | 语句预算 |
| app | `loadTest`：`LOAD_SHIP=yes`（下单后发货，发货过账） | 示范压测 |
| docs | 09 D46；06 §3.1、§4.1；04 §2（插入靠登记表主键）；03（`queryMany`、读集）；11 §1（`LEDGER_POST` 的语句）；21 §1（审计与数据同一语句写出，仍同一事务）；13；`docs/perf/phase-16p-statements.md`；CLAUDE.md；ROADMAP | — |

**测试**

- **单元（core、runtime）**：`HoldLock.timeout` 与"相同上限不设"；`WriteBatch` 的 SQL 渲染（多行、CTE、显式 NULL 的类型、绑定分块的边界、表与列只来自元数据并经 `SqlIdentifiers.require`）；
  约束名映射（每种约束 → 原来的异常与错误码）；读集（拷贝不可变、失效、范围判断、跨视图不复用）；`queryMany` 的还原（jqwik：每种语义类型、NULL、敏感字段，与直接读取相同）；`QueryCompiler` 恒假条件。
- **保证仍成立的 IT（真实 PostgreSQL，BlockHound 开）**：
  1. 借贷不平：`LEDGER_POST` 422（`LedgerIT` 原有）；测试钩子绕过写前校验写入不平的多行分录 → 提交时 `JZ002`（证明延迟触发器对多行插入照样逐行生效）。
  2. 科目不存在、停用、汇总；维度取值无效（每个维度、每条分录各自报告）；来源不存在——错误码与参数逐项与现在相同（`LedgerEnhancementsIT`、`LedgerMultiCurrencyIT`、`LedgerPropertyIT` 原有用例）。
  3. 科目层级的竞态：过账与"科目改为汇总"并发（原有用例）照旧不互相越过。
  4. 只写一次：更新、删除、撤销 422 `WRITE_ONCE`；重复主键插入 409（经数据库约束）。
  5. 只追加：`AppendOnlyGuardIT` 断言时态表上没有 `UPDATE` / `DELETE`（语句判断改为识别 CTE 中的子语句）。
  6. 审计内容：同一组写入在开关开与关时的 `sys_audit_record` 逐行相同（除 `record_no` 的绝对值；顺序相同），敏感字段只有 `***`。
  7. 封存：批量写入后 `INTEGRITY_SEAL` 与 `INTEGRITY_VERIFY` 通过；改动一行后校验照旧发现。
  8. Outbox：流程失败时没有事件；成功时事件恰好一次投递（`OutboxDelivererIT` 一类原有用例）；16p-2 中事件随缓冲写出、回滚时没有。
  9. 幂等：重放、并发的重复请求（第一个提交后重放、回滚后执行）、结果行存在；16p-2 中结果行随最后一条写出。
  10. 唯一性（D6）：时态实体的并发唯一冲突照旧 400 `UNIQUE_VIOLATION`；普通实体的唯一索引冲突映射不变。
  11. 按已知版本更新：并发修改 409、已删除 404、违规照旧、读集失效。
  12. 保存点（16p-2）：导入中失败的行回滚其缓冲的行，成功的行照常写入（`ImportIT` 原有用例 + 新增"失败行之前已缓冲的审计不留下"）。
  13. 等价性（16p-2）：全部场景回放（`ScenarioTest`）在开关开与关时快照逐字段相同。
- **语句预算（回归）**：`StatementBudgetIT` 用 `SqlStatementLog` 按事务计数，断言**确切的条数**（失败时列出语句，改变须有意识地更新预算）：
  `LEDGER_POST` 根流程（2 条分录、1 个实体维度、1 个字典维度、来源）、`LEDGER_POST` 子流程、`LEDGER_REVERSE`、`ORDER_SHIP`、`ORDER_PLACE`、一个普通实体按已知版本更新的测试流程、
  `HoldLock` 有与没有更短上限、带幂等键的根流程；16p-1 与 16p-2 各一组数字（开关关时为 16p-1 的数字）。
- `HoldLockIT`、`ProcessEngineIT`、`ProcessAdmissionIT`、`JobItemsIT`、`ImportIT`、`ObservabilityIT`、场景回放照常；`./gradlew check`（含 `platformCheck`、ArchUnit、BlockHound、覆盖率）通过；
  涉及 SQL 生成，完成后 `/code-review` 与 `/security-review`。
- **示范压测**（不在 `check` 中）：`app` 的 `loadTest` 增加 `LOAD_SHIP=yes`（下单、发货，发货过账），16p 之前、16p-1、16p-2 各测一次 `ORDER_SHIP` 与 `ORDER_PLACE` 的吞吐与 p95，
  并以语句日志统计每个事务的语句数，报告 `docs/perf/phase-16p-statements.md`。QuizBuks 在 Q10 的应用分支上照 Q10a §8 的方法重测（验收在那里判定）。

**风险**

- **写入路径的改动面大**（T6、T9）：所有时态与普通实体的写入都经过它。缓解：分两步、开关、等价性测试、语句预算、场景快照。
- **错误出现的位置变化**：批量或缓冲写出时，冲突在写出那条语句上出现；错误码与响应不变，日志的"失败步骤"可能是写出的那一步（日志另写行来自哪一步）。
- **读集的正确性**（T4、T7）依赖"普通表只经平台写入、每次写入版本加一"：有别的写入途径（运维脚本在事务中途写同一行）时，CAS 照样拒绝不一致的更新（409），不会写错；引用复用的保证同 T4。
- **`queryMany` 的类型还原**：JSON 中的数字与时间；以逐种语义类型的属性测试覆盖。
- **准备语句缓存**：多行 `VALUES` 的语句文本随行数变化；行数以 `LedgerPosting.MAX_LINES`、`maxWriteBatchSize` 为界，分块后语句种类有限。
- **应用的测试**：断言 SQL 文本的应用测试（使用 `SqlStatementLog` 一类）可能要改；平台自己的已在本阶段改。
- **模型偏乐观**：大语句的执行时间、CPU；以实测为准。

**验收标准**

- [x] 16p-1：`LEDGER_POST` 子流程（2 条分录、2 个实体维度、来源）≤ 5 条语句，根流程（同上，含设超时与 `COMMIT`）≤ 6 条；`ORDER_SHIP` ≤ 16 条；`HoldLock` 1 条；普通实体按已知版本更新 1 条（`StatementBudgetIT`）。
- [ ] 16p-2：同上分别 ≤ 2、≤ 5、≤ 12；开关关时回到 16p-1 的数字（实测 2、5、**13**；关时 5、6、16）。`ORDER_SHIP` 未达到：评审 M2 要求有时限的读取不携带缓冲，读客户之前过账的写入单独一条（需求方决定是否接受）。
- [x] （16p-1 部分：1–11；16p-2：12、13 与开关关时的同一组）"测试"中的 1–13 全部通过：借贷平衡、科目与维度与来源的校验、层级竞态、只写一次、只追加、审计内容逐行相同、封存与校验、Outbox、幂等、唯一性、已知版本更新、保存点、场景等价。
- [x] 错误码、接口、OpenAPI 不变；只有迁移 `V40`；`./gradlew check` 通过（16p-1）。
- [x] （16p-1 前后）示范压测报告 `docs/perf/phase-16p-statements.md`：`ORDER_SHIP` 每个事务的语句数与吞吐的前后对照。
- [x] 文档（D46、06、04、03、11、21、13、CLAUDE.md、ROADMAP）已更新（16p-1）。

**预估**

| 部分 | 天 |
|---|---|
| 16p-1：语句预算的测试工具（按事务计数）与基线 | 0.5 |
| T1 `HoldLock`（含迁移）、T2 操作记录、T8 恒假条件 | 0.75 |
| T3 时态插入不先读（含约束映射） | 0.5 |
| T4 读集与写集、引用检查的复用与合并 | 1 |
| T5 `queryMany`、合并的账本校验读取、`QueryEntities.all` | 1 |
| T6 一次提交的写入合成一条（行产出、渲染、分块、映射、触发器检查） | 1.5–2 |
| T7 按已知版本更新 | 0.75 |
| 保证的 IT、示范压测、文档 | 0.5–1 |
| **16p-1 合计** | **6.5–7.5** |
| 16p-2：T9 缓冲、写出规则、保存点、`DatabaseClient` 使用者与 ArchUnit、按已知版本更新的延迟核对 | 2–2.5 |
| 等价性测试（场景开关对照）、保存点 IT、语句预算、压测、文档 | 1.5–2 |
| **16p-2 合计** | **3.5–4.5** |
| **合计** | **10–12** |

两个 PR：16p-1（`1.2/phase-16p1-statement-cost`）与 16p-2（`1.2/phase-16p2-write-buffer`）；16p-1 合入后先由 QuizBuks 重测（P-2、P-10）。

**不在本阶段**：QuizBuks 自己的改动（锁内的三次重读用 `QueryEntities.all` 合成一条、锁拆分、R4）；时态更新不读全部版本（P-4）；跨事务的缓存（P-3）；职责分离规则的缓存与幂等重放查询的时限（16o 的 A-12）。

**待确认**

| 编号 | 问题 | 缺省（建议） |
|---|---|---|
| P-1 | 新增决策 D46（补充 D4、D6、D11、D14、D27，不取代任何决策；草稿见下）？ | **新增**：写入的时机与语句形态是今后所有写入路径都要遵守的约定（读之前写出、哪些表不缓冲、预算测试），应成文 |
| P-2 | 分两步、中间实测？ | **是**：16p-1 风险局部、可单独回退，预估已到约 40 次 / 秒（Q10a 的 R2 + 通用开销）；16p-2 横切存储层，视 16p-1 的实测与 QuizBuks 的目标再做 |
| P-3 | 跨事务缓存科目与维度取值？ | **不做**：可变、多实例失效要额外的机制或语句；合并后锁内只剩 1 条读取 |
| P-4 | 时态更新也不先读？ | **本阶段不做**：版本号与变基需要全部版本；以后可改为"当前版本 + 最大版本号"一条读取（时间线随版本数增长，大实例上也更快），另写计划 |
| P-5 | 多行 `VALUES` 还是 `unnest`？ | **多行 `VALUES`**，绑定超过 30 000 个分块；`unnest` 不能表达每行一个数组的列 |
| P-6 | `HoldLock` 的短上限用 plpgsql 函数（迁移）还是嵌套子查询？ | **函数**：执行顺序由 plpgsql 保证、可单独测试；嵌套子查询依赖规划器不改写易变函数的顺序 |
| P-7 | 缓冲写出时出错，错误归属于哪一步？ | 错误码与响应不变；日志写明行来自哪个步骤；不为此逐条执行 |
| P-8 | 应急开关的缺省？ | `jabiz.storage.write-batching.enabled=true`；`false` 即逐条执行（16p-1 的局部合并同样受它控制） |
| P-9 | 语句预算断言确切值还是上限？ | **确切值**：减少与增加都要有意识地改预算，失败信息列出语句 |
| P-10 | QuizBuks 的锁拆分何时再定？ | **16p-1 合入并重测后**；16p-2 的模型（约 50 次 / 秒）若被实测证实，锁拆分可不做或推后 |
| P-11 | 读集是否覆盖 `LoadParams` 与模板（`RunTemplate`）的结果？ | **不覆盖**：只登记经数据视图读到的完整实例；模板的列是投影，不是实例的完整状态 |
| P-12 | `QueryEntities.all` 是否本阶段开放给应用？ | **是**（实现 T5 时一起，成本低）；QuizBuks 的锁内重读另行采用 |

**D46 草稿**（确认后写入 `docs/design/09-decisions.md`）

> ## D46 流程事务内的写入合并与按已知版本更新
>
> **背景**：Q10a 测得热门锁内每条语句约 0.78 ms，其中约 0.70 ms 是往返；`LEDGER_POST` 一次 27 条、`HoldLock` 4 条、普通实体的每次更新 3 条，而数据库执行只占锁内时间的约 15 %。
> 写入的行本身都是必要的（数据、操作记录、审计、事件、幂等结果），多余的是逐行一个往返、写前的重复检查与重读。本条补充 D4、D6、D11、D14、D27，不取代任何决策。
>
> **决策**
> 1. **读之前写出**：平台在一个事务中登记的插入行（时态版本、`entity_registry`、`op_process_item`、审计、事件、子流程的操作记录、幂等结果）与按已知版本的更新可以缓冲，
>    以多行插入与数据修改的 CTE 合成一条语句写出；任何读或写缓冲中的表的语句之前、保存点的边界、提交之前必须写出，所以事务中的每一次读取看到的都是逐条执行时会看到的数据。
>    冲突按约束名映射回原来的错误码。根流程的操作记录、事件消费标记与编号不缓冲（它们的唯一约束要尽早等待）。应急开关 `jabiz.storage.write-batching.enabled`。
> 2. **时态插入不先查是否已有**：由 `entity_registry` 的主键与只写一次实体的唯一索引保证，冲突为同样的 409。
> 3. **引用检查复用本事务的读写**：目标是本事务插入的，或本事务经目标的默认数据视图在同一范围与时间切片读到的，不再查；其余合成一条。
> 4. **普通实体按已知版本更新**：本事务中经平台读到完整状态的实例，以该状态为当前、以 `version` 的 CAS 更新兜底，审计与事件只在更新成功时写入；失败时再读以区分 404 与 409。时态实体照旧读全部版本。
> 5. **锁在读之前**：`HoldLock` 与科目锁照旧是单独、在相应读取之前的语句（同一语句的快照早于等锁），可以带上缓冲的写入，但不与读取合并。
> 6. **不跨事务缓存可变的参考数据**（科目、维度取值的实例）。
> 7. **语句预算**：平台的标准写入路径（账本过账与冲正、示范的发货与下单、按已知版本更新、`HoldLock`、带幂等键的根流程）有确切的语句数测试，改变须同时改预算。
>
> **理由**：热门锁的容量由锁内的往返次数决定；同样的行以更少的语句写入、去掉数据库约束已保证的重复检查与本事务已知的重读，吞吐约翻倍而每一项保证不变。
> "读之前写出"使缓冲对一切读取不可见，正确性不依赖于知道哪些读取需要哪些行。
>
> **放弃的方案**：①跨事务缓存科目与维度取值（多实例失效需要额外的机制，且只省一条读取）；②R2DBC 管线（错误的顺序与驱动的行为不受平台控制）；
> ③把锁并进读取的语句（快照早于等锁，削弱 D24 的层级保证与 D6 的"取锁之后的新语句"）；④时态更新只按读到的版本加一（追溯更正使当前版本不一定是最大版本）；
> ⑤由数据库触发器写审计（D27 已否定）。

### 16q Q10b 安全审查的平台修正（2.5–3.5 天）

来源：QuizBuks Q10b 独立安全审查（中危 M4、文件名的跟进、依赖升级）；计划见 `1.2/quizbuks-10b-security` 的 `docs/quizbuks/plans/Q10b-security-fixes.md` §1，
2026-10-17 确认（S-1、S-2 全按建议）。分支 `1.2/phase-16q-security`，从 `1.2/platform`（`7ab5826`，16p-1 已合入）拉出。决策 **D47**。

**16q 状态**：✅ 已实施（PR 待建）。

| # | 内容 | 实施 |
|---|---|---|
| P1 | Spring Boot 4.0.1 → 4.0.8 | `build-logic` 的插件版本（唯一固定处）；随 BOM：reactor-netty 1.3.7（CVE-2026-47874）、netty 4.2.17、Spring Framework 7.0.9、Jackson 3.1.5、logback 1.5.38、PgJDBC 42.7.13、r2dbc-postgresql 1.1.2。springdoc 仍为 3.0.1。行为与快照的差异见下 |
| P2 | `FilePolicy.privateMetadata()` | 14 §5.1：非上传者且不持有 `file.read` 时 `originalName`、`uploadedBy` 为 `null`，`uploadedTime` 截到日，下载名为中性名；公开文件一律中性名（`FileContent.neutralName` 共用）；`FilePolicyExport` 带上 `privateMetadata`，前端 `FileFieldMeta` 加同名可选字段 |
| P3 | 登录类接口限流 | 10 §4.1：`SignInRateLimits`，登录、OIDC 回调、二次验证（登录第二步与 step-up）、刷新四类各自的桶：地址 + 名字（登录与二次验证，每分钟 20、突发 10）、地址（IPv6 按 /64，300、突发 100）、IPv6 /48（1 000、突发 300）、实例（每秒 200）；429 `RATE_LIMITED` + `Retry-After`；按账号的锁定不变 |
| P4 | 口令哈希的并发上限 | 10 §4.2：`PasswordHashingLimit`，含口令步骤的根流程在事务前排队（复用 D45 的 `AdmissionGate`，不占连接、不占线程），计算另经同样大小的信号量；超过 2 秒 503 `AUTH_BUSY` + `Retry-After`（三种语言） |

**验收**
- [x] `./gradlew check` 全部通过（含 `:app:platformCheck`、场景快照、覆盖率门禁）；前端 `pnpm lint`、`typecheck`、`test`、`check:api`；端到端 `pnpm e2e`。
- [x] `SignInRateLimitIT`：同一地址的同一名字超出突发即 429（对的口令同样拒绝、大小写不算另一个名字、不写登录记录）、同一地址的其他人照常、一个地址试许多名字到地址的上限、不同地址独立、IPv6 按 /64、可信代理之后按真实地址、四类请求各自的桶、按账号的锁定不变。
- [x] `PasswordHashingLimitTest`：并发不超过上限、等待超时 503 `AUTH_BUSY`、含口令步骤的流程等到许可才开始事务（不订阅即不借连接）、失败与取消都归还许可；`PasswordHashingLimitIT`：许可全被占用时登录 503、不写记录、不开流程，空出后照常登录。
- [x] `FilePrivateMetadataIT`：上传者、`file.read` 持有者、其他读者三种视角，原件与变体的下载名，未声明的策略照旧，公开文件的中性名。
- [x] D47、10 §4.1–§4.2、14 §5.1、13、CLAUDE.md（文件一条）、ROADMAP 已更新。

**升级（P1）带来的差异**：`./gradlew check`、场景回放与 OpenAPI 快照（`OpenApiSnapshotIT`）、公开模板目录快照在升级后不需要更新，没有行为差异。

**端到端测试的配置**：e2e 的共用管理员从本机登录数十次。修订后的缺省（地址 + 名字突发 10）下仍有 1 个用例在登录时收到 429；CI 的 `e2e` 作业与 CLAUDE.md §6 因此只放宽这一个桶（`JABIZ_SECURITY_SIGN_IN_RATE_LIMIT_PER_USER_ADDRESS=6000`、`JABIZ_SECURITY_SIGN_IN_RATE_LIMIT_USER_BURST=1000`），地址的桶照缺省，44 个用例全部通过。

**独立评审之后的修订**（2026-10-17，M1–M3、L1–L5，见 D47 实现说明⑤）：哈希许可在运行真正结束时才归还；限流改为地址 + 名字与宽松的地址桶，另有 IPv6 /48 与实例上限，表满时新键无突发；只配置 `server.forward-headers-strategy` 即启动失败（`dev` 下警告）；经 `CallProcess` 的口令流程同样在事务前排队；PDF / Office 内部元数据不在 `privateMetadata()` 之列。

**未做（登记为平台缺口）**：`sys_generated_file` / `sys_document_run` 的保留期（见阶段 16 的待办）。

### 16r 受保护授权的四眼、会计年度的时区、随机文件编号（3–4 天）

来源：16q 之后的安全审查跟进（授权本身没有四眼、首个管理员的凭据在部署配置中、保留期按 UTC 划分会计年度、D47 记下的文件编号局限）。2026-10-17 产品负责人确认范围。
分支 `1.2/phase-16r-controls`，从 `1.2/phase-16q-security`（`4618c31`）拉出，#171 合入 `1.2/platform` 后并入。决策 **D48**。

**16r 状态**：✅ 已实施（PR 待建）。

| # | 内容 | 实施 |
|---|---|---|
| R1 | 受保护授权的四眼 | 10 §16：受保护的权限（缺省 `*`、`security.user-role.write`、`security.role.write`、`approval.decide`、`control.publish`、`ledger.post`、`ledger.reverse`、`platform.param.write`）；分配角色、角色增加权限、对持有人重设密码 / 二次验证 / 关联外部账号经 `SEC_USER_ROLE_ASSIGN`、`SEC_ROLE_PERMISSION_ADD`、`SEC_USER_IDENTITY_LINK`、`SEC_USER_SET_PASSWORD`、`SEC_MFA_RESET` 登记为待审批（`SecProtectedChange`，对象 `jabiz.security.protected-change`，层级由平台固定），批准后由 `SEC_PROTECTED_CHANGE_APPLY` 带许可写入；申请人与所针对的用户不能批准，审批要二次验证；其他途径在 `VersionAppender` 中 422 |
| R2 | 建立期与首个管理员 | 首个管理员之外有两位 `*` 管理员之前当即生效，之后永久需要审批（`sec_protected_grants_armed`）；有另一位管理员后首个管理员 403 `BOOTSTRAP_ADMIN_RETIRED`；`jabiz.security.protected-grants.enabled`（缺省开）、`.always` |
| R3 | 会计年度的时区 | 21 §3.1：`jabiz.fiscal-year-zone`（缺省 UTC），保留期的日期、今天与报告边界按它；其他使用处核对过（账本、报表、单据号不涉及会计年度） |
| R4 | 随机文件编号 | 14 §5.1：`privateMetadata()` 的文件为 UUIDv4，存储键 `r/<前两位>/<fileId>/…`，清扫按文件系统时间判断这类无行对象的年龄 |
| R5 | 前端 | 流程表单页与行操作对 `approval: PENDING` 的输出提示"已提交审批"；审批在已有的待办页进行 |

**验收**
- [x] `./gradlew check` 全部通过（含 `:app:platformCheck`、场景快照、覆盖率门禁）；前端 `pnpm lint`、`typecheck`、`test`、`check:api`；端到端 `pnpm e2e`。
- [x] `ProtectedGrantIT`、`ProtectedGrantSetupIT`、`ProtectedGrantsOffIT`（见 10 §16.5）；core `ProtectedPermissionsTest`。
- [x] `RetentionZoneTest`（东京 1 月 1 日 00:00–08:59 的边界、今天、无效时区）、`FiscalYearZoneIT`（删除拦截、到期报告、今天）。
- [x] `FileKeysTest`（随机编号的键）、`FilePrivateMetadataIT`（这类文件为 UUIDv4，其他为 UUIDv7）、`FileSweepIT`（随机编号的孤儿与无行对象）。
- [x] D48、10 §16、18 §3.3–§3.4、21 §3.1、14 §5.1、CLAUDE.md、ROADMAP 已更新。

**兼容（线内）**：现有应用、示范流程、e2e 与演示数据脚本不需要改动：它们只有首个管理员（建立期）或不授予受保护的权限。`SEC_USER_SET_PASSWORD` 与 `SEC_MFA_RESET` 的输出增加字段（`status`、`changeId`、`approval`、`approvalRequestId`）。
已有两位以上 `*` 管理员的部署升级后，下一次写安全实体即结束建立期：之后受保护的授权须审批，首个管理员退出受保护的操作。
应用流程若以 `ChangeSet` 授予受保护的权限（例如注册角色含这类权限），建立期结束后会被拒绝。

**独立安全评审之后的修订**（2026-10-18，H1、H2、M1–M3、L1、L2，见 D48 实现说明⑤）：批准绑定给出的受保护权限与所针对的用户，生效时增长即失败，待审批的变更视同已生效；
审批人须持有给出的全部受保护权限（凭据类改由管理员审批）；`always=true` 的首次启动；判断授权先取职责分离的锁，职责分离也检查撤销与取消预定；
获得者的凭据须是本人设置的，授予生效时结束其会话；管理员按现在或之后计，首个管理员永久退役；审批人取自判断记录，二次验证重置绑定其编号，关闭时留操作记录，注册角色持有受保护权限时警告。

**评审复核之后的修订**（2026-10-18，见 D48 实现说明⑥）：凭据按所有权链判断（管理员以用户身份"本人"改出的密码不算本人的，邮件证明、本人注册才算），事实给出凭据的全部历史；
以恢复码登录不使二次验证变成别人的；生效只认本变更自己的审批请求，审批人在生效时还须持有 `approval.decide` 与层级的权限；`jabiz.*` 事件只由平台的步骤发出；
之后请求的待审批变更不再使之前的变更 `CHANGE_GREW`；`SEC_BOOTSTRAP_ADMIN` 再建的管理员同样是首个管理员，不能再建时记错误日志。

**评审复核三之后的修订**（2026-10-18，见 D48 实现说明⑦）：持有人的邮箱改为受保护的变更并通知旧地址，别人改过的地址在账号不干净时不能申请验证；
事实给出当前地址的来历与可信域标记，历史总是保留建立账号的一行；二次验证按最近的新密钥判断，版本与操作顺序不一致时从严；
覆盖只认仍然有效、期限不窄的批准；驳回按请求记录判断。

**未做**：申请人撤回请求；按细分权限（而不是 `*`）判断管理员（这类部署设 `always=true`）。

### 16s 收件偏好按登录入口、模板显示名与邮件语言（1–1.5 天）

来源：QuizBuks Q7 计划（`1.2/quizbuks-7-plan` 的 `docs/quizbuks/plans/Q7-messages-legal.md`）平台缺口 P1 与 Q7-13（选 A），2026-10-18 确认。
分支 `1.2/phase-16s-mail-preferences`，从 `1.2/platform`（`1d92bbc`，16q 已合入）拉出。决策 **D49**（D48 由进行中的 16r 使用）。没有迁移。

**16s 状态**：✅ 已实施（PR 待建）。

| # | 内容 | 实施 |
|---|---|---|
| P1 | 模板声明适用的入口 | `MailTemplate…entries("app", …)`，缺省全部入口；`GET /api/auth/mail/preferences` 只列令牌入口的 NOTIFICATION 模板；POST 对其他入口的模板与未知名称同样 422 `INVALID_VALUE`；启动检查 `MAIL`：入口须可用 |
| P2 | 显示名 | 消息 `mail.<名>.name`（三语）；偏好每项新增 `displayName`（请求语言 → 缺省语言 → 模板名）；NOTIFICATION 缺显示名时启动检查告警 |
| P3 | 邮件语言 | 新增 `GET /api/auth/account/locale`（`locale`、`effective`、`languages`）；`@jabiz/client` 的 `getMailPreferences` / `setMailPreference` / `getMailLanguage` / `setMailLanguage` / `mailLanguageOffer`；切换界面语言只**询问**（`@jabiz/ui` 的 `offerMailLanguage`，带按钮的提示，接受才修改），通用后台顶栏已调用 |
| P4 | 积木 | `@jabiz/ui` 的 `MailPreferences`（每个通知一个开关、邮件语言选择、即时保存，主题 token，亮暗两种外观过 axe）；通用后台安全设置页的"邮件"一节，示范门户账户页；`notify` 增加可选的 `action` |
| P5 | 文档与接口 | D49、18 §5.6、12 §6 / §10 / §12、CLAUDE.md（待办与通知一条）；OpenAPI 快照与 `pnpm gen:api` |

**验收**
- [x] `./gradlew check` 全部通过（含 `:app:platformCheck`、场景快照、覆盖率门禁）；前端 `pnpm lint`、`typecheck`、`test`、`check:api`；示范门户 `app:check`、`lint`、`typecheck`、`test`；端到端 `pnpm e2e`。
- [x] `MailPreferencesIT`：后台入口只看到全部入口的模板、门户看到自己的与全部入口的；显示名按请求语言，未知语言取缺省；其他入口的模板与未知名称、TRANSACTIONAL 同样拒绝且不写记录；请求体中的 `userId` 不被读取，只改本人的；退订链接不看入口；读写本人的邮件语言，空为缺省，非平台语言 400，非用户 403、匿名 401。`MailIT` 的退订流程不变（偏好多一个字段）。
- [x] `MailChecksTest`：缺显示名的告警（只对 NOTIFICATION）、不可用的入口报错；`MailTemplateTest`：入口的声明与校验、`appliesTo`、原四参构造。
- [x] 前端：`mail.test`（client 的五个函数与询问的判断）、`MailPreferences.test`（开关与保存、失败保持原值、语言选择、无通知、换界面语言重读、axe；`offerMailLanguage` 接受才修改）、`AccountSecurityPage.test`（"邮件"一节）、`AppLayout.test`（切换语言后询问）、门户 `App.test`。

**兼容**（线 1.2 内）：接口只新增字段（`TemplatePreference.displayName`）与 `GET /api/auth/account/locale`；未声明入口的模板照旧对所有入口列出；`MailTemplate` 保留原四参构造；`TemplatePreference` 保留原两参构造。
唯一的行为变化：示范的 `commerce.order-shipped` 只在门户的偏好中列出。

**独立评审之后的修订**（2026-10-18）：
1. 其他入口的模板不再在控制器中预先拒绝，改由流程 `SEC_MAIL_PREFERENCE_SET` 以请求的入口判断，与未知名称同一路径（`MailPreferencesIT` 以流程的拒绝计数断言）。
2. 询问被接受后，打开着的 `MailPreferences` 立即显示新的语言（`@jabiz/client` 的 `onMailLanguageChange`）；e2e 不再重新加载页面。
3. 用户关闭过的其他入口的模板列在"您关闭的其他邮件"中（`otherEntry`），可重新开启；D49 与 18 §5.6 说明了原先退订会"看不见"的问题。
4. 询问一直显示到回答（"用于邮件" / "暂不"），并说明以后在哪里修改。
5. 邮件语言可选"默认"（`locale: null`，接口新增 `defaultLocale`）；选择框总有一项选中（不在界面语言中的选择显示为默认）；读取失败时有"重试"。
6. `.entries(...)` 写在 TRANSACTIONAL 模板上时启动检查告警；D49 记下 record 组件数的变化。
7. `MailIT`：已在门户关闭的门户模板不再发送（`SKIPPED` / `UNSUBSCRIBED`，收件箱中没有）。

**未做**：退订页（`MailUnsubscribePage`）仍只在通用后台（Q7 计划 P2，不做）；`AuthFrame` 的语言切换（登录前的页面）不询问邮件语言（无会话）。

### 16t 外部作业的文件与输入上限（3–4 天）

来源：QuizBuks Q8 计划（`1.2/quizbuks-7-plan` 的 `docs/quizbuks/plans/Q8-ai.md`）平台缺口 P1–P3（P4 只写明），A-13 选 A，2026-10-18 确认。
分支 `1.2/phase-16t-external-job-files`，从 `1.2/platform`（`bc029b6`，16r、16s 已合入）拉出。决策 **D50**。迁移 `V42__external_job_files.sql`。

**16t 状态**：✅ 已实施（PR 待建）。

| # | 内容 | 实施 |
|---|---|---|
| P1 | 按类型的输入上限 | `ExternalJobType…maxInputSize(字节)`：缺省 64 KiB（不变），1 KiB – 1 MiB（启动检查 `EXTERNAL`）；`EXTERNAL_JOB_INPUT_TOO_LARGE` 的 `max` 为类型的上限 |
| P2 | 文件输入 | `inputFiles(个数, 大小, 策略…)`、`StartExternalJob…files(ctx -> 编号)`：登记时按请求人的读取权限（`file.read` 或策略的读取权限）、策略与大小检查，不符同一个 422 `EXTERNAL_JOB_INPUT_FILE`（个数、大小 `EXTERNAL_JOB_INPUT_FILE_LIMIT`）；执行器在尝试前把这些文件从 `FileStore` 复制到上传区，处理器经 `ExternalJobContext.files()` 同步读取，尝试结束即删除副本 |
| P3 | 文件输出 | `outputFiles(策略, 个数, 大小)`、`ExternalJobResult…file(键, 名称, 字节)`：开始须持有输出策略的上传权限；`FileUploadService.storeGenerated` 走上传的流水线（按内容判定、重新编码、策略的上限、随机编号），以请求人运行 `FILE_REGISTER`（带 `jobId`）；`ExternalJobCompletion.files()` / `file(键)`；超限、被拒为永久失败 |
| P4 | 输入永久保存 | 只写明（D50 第 5 条、21 §3.1、11 §4a） |
| 记录 | 哪个作业读取、产生了哪个文件 | 只追加的 `sys_external_job_file`（`INPUT` / `OUTPUT`），只读实体 `ExternalJobFile`；输出文件不论尝试结局都记下，未被引用的由 `FILE_SWEEP` 清扫 |
| 示范 | `commerce.product-image` | `PRODUCT_IMAGE_REQUEST`（`actsOn Product`）把商品照片交给 `demo-ai-images`（与 `demo-ai` 同一地址与密钥、响应上限 16 MiB）的 `POST /v1/images`，回答的图片以请求人的 `commerce.image` 上传登记，`PRODUCT_IMAGE_APPLY` 换上新照片；`tools/demo/ai-stub` 增加 `/v1/images` |

**验收**
- [x] `./gradlew check` 全部通过（含 `:app:platformCheck`、场景快照、覆盖率门禁）；前端 `pnpm lint`、`typecheck`、`test`、`check:api`（接口不变）；端到端 `pnpm e2e`。
- [x] `ExternalJobFilesIT`：按类型的输入上限（100 KiB 通过、超过 200 KiB 与缺省 64 KiB 被拒）；可读者能给出文件、无权 / 不存在 / 其他策略同一个拒绝、`file.read` 可以、个数与大小上限；
  处理器读到的内容与 `sys_file` 的摘要相同，要别的文件即失败，尝试后副本已删、留下的对象不能再读；开始后删除的文件使作业永久失败；
  输出经流水线（类型、重新编码后无 EXIF/GPS、变体、请求人为上传者与操作人、`input_summary` 带作业号、审计记录、`sys_external_job_file`）；`privateMetadata()` 的策略为 UUIDv4 且对他人隐藏原名；
  无上传权限 403；SVG、HTML、PDF（不在策略中）、坏图片、超过个数与大小、类型不声明输出时永久失败且什么也没存下；JPEG 与 HTML 的多语种文件只以重新编码的 JPEG 存下；
  失败前存下的文件 24 小时后被清扫、来历记录仍在；运行中取消不存储；示范的照片作业（服务收到完整照片、商品换上请求人的新照片、回答 SVG 时不换）。
- [x] core `ExternalJobFilesTest`（声明与边界、旧构造器、结果的文件、完成的 `file(键)`、上下文只给自己的文件）；runtime `ExternalJobChecksTest`（策略存在、输出上限不超过策略）、
  `ExternalJobExecutorTest`（存储前的拒绝、租约、存储失败带回已存的文件）；`ArchitectureTest.handlersReadFilesOnlyThroughTheirContext`（读存储、自行存储的处理器被规则抓住）。
- [x] BlockHound（测试始终开启）：复制、存储、重新编码都不在事件循环上；业务代码不见响应式类型（`businessModuleDoesNotUseReactor`、`coreAndBusinessMethodsNeverReturnReactiveTypes`）。
- [x] D50、11 §4a、14 §1 / §11、06 §2.3、21 §3.1、CLAUDE.md、ROADMAP 已更新。

**兼容**（线 1.2 内）：只新增。已有作业类型的上限与行为不变；`ExternalJobType`、`ExternalJobResult`、`ExternalJobCompletion`、`StartExternalJob.Metadata`、`FileProcesses.RegisterInput`
新增 record 组件，原构造器保留（D50 第 6 条）。上传接口、OpenAPI 不变。`demo-ai` 不变（图片用另一个服务 `demo-ai-images`）。

**未做**：场景回放的 `completeExternalJob` 不带文件（有文件的作业以集成测试覆盖，没有新场景）；权限只在开始时判断；未被完成流程及时引用的输出文件可能在 `jabiz.files.orphan-after` 之后被清扫（Outbox 长时间失败时）；
开放中的作业所读的文件不阻止清扫（开始后被删除即作业失败）。

**安全自查**（2026-10-18）：
1. 借作业读别人的文件：登记时的判断与 `/api/files/{id}/content` 相同（`file.read` 或策略的读取权限，且须属于类型声明的策略），不存在、无权与其他策略同一个回答；处理器只拿到这些文件的副本，没有存储的句柄，尝试后副本删除、对象失效。
   剩余：以系统身份运行的流程（事件消费者、定时任务）可以给任何属于类型策略的文件——这类流程若把用户提供的编号交给作业，须自己判断（与系统身份写数据相同）。
2. 经输出夹带不安全的文件：类型按内容判定、SVG / HTML / 脚本永不允许、图片解码后重新编码（JPEG + HTML 的多语种文件只剩重新编码的 JPEG，测试覆盖）、PDF 等照旧以附件 + `sandbox` 提供；处理器给的名称只经清洗作下载名，从不决定类型或路径。
3. 大小与拒绝服务：输入 JSON ≤ 1 MiB；输入文件每个作业 ≤ 20 个、每个 ≤ 100 MiB（磁盘上的副本，不在内存），输出每次尝试 ≤ 20 个、每个 ≤ 50 MiB 且不超过策略的上限（处理器在内存中持有）；
   图片照旧受 `maxPixels` 与解码并发上限约束；复制与存储的时限随声明的大小增长；每次尝试的输出合计受 `maxTotalBytes` 与实例的输出预算约束（修订后）；作业数量受 `maxOpenPerRequester`、并发与入口限流约束。最坏情况的输入磁盘约 16 GB（每实例 8 个尝试都用满上限），应用应按实际需要声明小得多的上限（示范为 1 个、10 MB）。

**独立评审之后的修订**（2026-10-18，见 D50 的修订说明）：
1. M1：每次尝试的输出合计 `maxTotalBytes`（缺省 ≤ 16 MiB，至多 200 MiB，`OUTPUT_FILES_TOO_LARGE`）；每实例的输出预算 `jabiz.external-jobs.files.output-budget`（缺省 256 MB），领取时预留；`GeneratedFile` 不再复制字节。
2. M2：复制与存储的时限按声明的大小（`work-minimum`、`work-per-mib`）；存储失败在尝试内以同样的字节重试（`store-retries`），之后的新尝试会再次调用提供方（已写明，不做跨尝试暂存）。
3. L1：`ExternalJobFile` 的文件编号与摘要为遮蔽字段（`file.read`，`reveal`），`privateMetadata()` 的记录用随机编号、时间到日；`requestedBy` 不遮蔽的理由见 D50。
4. L2：示范图片走 `demo-ai-images`（16 MiB），`demo-ai` 恢复 64 KiB。L3：副本写入前登记，取消也删除；可用空间检查 `INPUT_FILE_NO_SPACE`。
5. L4：示范只在照片未被他人更换时换上新照片（`task.commerce.product-image.stale`）；本地桩输出 ≤ 2048 像素的 JPEG。L5：规则传递地检查应用自己的类，处理器不是沙箱（D50、14 §11）。
6. L6 与信息项：见 D50 的修订说明中的测试；`deadline()` 从复制之后算起；副本重算摘要；`StartExternalJob` 保留三参构造。

### 16u 受保护变更的审批权限与细分权限的管理员（1–1.5 天）

来源：QuizBuks Q7a 的工作（产品负责人 2026-10-18 确认修正），另含 QuizBuks 评审中的两项平台小问题。
分支 `1.2/phase-16u-protected-grant-roles`，从 `1.2/platform`（`bc029b6`，16q、16r、16s 已合入）拉出。决策 **D51**（修改 D48 第 1 条的管理员、审批人与缺省清单及实现说明⑥）。没有迁移；OpenAPI 不变。

**16u 状态**：✅ 已实施（PR 待建）。

| # | 内容 | 实施 |
|---|---|---|
| 1 | 谁算管理员 | `jabiz.security.protected-grants.administrator-permissions`（缺省 `security.user-role.write`、`security.role.write`；`*` 总是算）；建立期的计数、首个管理员的退役与审批人的覆盖都用它（`ProtectedGrants.admins`、`ProtectedChangeDecisionCheck`）；格式错误为启动错误、不受保护时警告 |
| 2 | 专门的审批权限 | `security.protected-change.decide` 代替 `approval.decide` 决定受保护的变更（审批时与生效时 `mayDecide`）；`APPROVAL_DECIDE` 入口接受两者之一（core 新增流程的备选权限 `orPermissions` / `permissionsFor`），取得请求后按对象要求其一（`ApprovalDecisionCheck.decidePermission`），所以它不能决定业务审批、`approval.decide` 也不再能决定受保护的变更；覆盖、申请人与目标的限制、二次验证照旧；它本身加入缺省清单并总是受保护 |
| 3 | 时间参数的范围 | `FieldValueCoercer` 只接受 `timestamptz` / `date` 能保存的值（模板参数、筛选、实体属性），请求的 `asOf` / `knownAt` 同样（`TimeTravel`）；超出即 400 `INVALID_VALUE`，不再是 500 `22008` |
| 4 | `Combobox` 加载状态 | 列表带 `aria-busy`，加载中保留已有选项，转圈移到 `role=listbox` 之外（axe `aria-required-children`） |
| 5 | 文档 | D51、10 §5 / §16、18 §3.4、05 §4、`guide/platform-features.md` |

**验收**
- [x] `./gradlew check` 全部通过（含 `:app:platformCheck`、场景快照、覆盖率门禁）；前端 `pnpm lint`、`typecheck`、`test`、`check:api`；端到端 `pnpm e2e`；演示数据 `tools/demo/seed.sh`。
- [x] `ProtectedGrantFineAdminsIT`：细分权限的安全管理员使首个管理员退役、两位之后结束建立期；以 `security.protected-change.decide` 审批另一位申请的授权并生效；申请人、目标、只有 `approval.decide`、
  没有近期二次验证的都不能；覆盖照旧（审批时按令牌、生效时按库中实际持有）；给出 `security.protected-change.decide`（分配只含它的角色、给有用户的角色加上它）本身要审批。
- [x] `ProtectedGrantIT`：`approval.decide` 单独不能审批（批准与驳回都 403）；生效前失去新权限时 `APPROVER_NOT_ALLOWED`；其余审批改用新权限。`ApprovalIT`：新权限不能决定业务审批（403）。
- [x] 单元测试：`ApproverCoverageTest`（可配置的管理员权限、`mayDecide` 不认 `approval.decide`、配置检查）、`ProtectedPermissionsTest`（新权限总是受保护）、`ProcessDefinitionBuilderTest`（备选权限）、
  `FieldValueCoercerTest`（范围与边界）；`AdvancedQueryExecutorIT` 与 `ValueBindingIT`（超出范围为 400，边界值在真实数据库上可查询）；`combobox.test.tsx`（加载中 `aria-busy`、保留选项、转圈在列表外，亮暗两种外观过 axe）。

**升级说明**（线 1.2 内）：
- 以 `*` 管理与审批的部署（含示范应用、端到端测试、演示数据与快速开始）不受影响。
- **用细分权限管理的部署行为改变**：首个管理员之外出现一位持有管理员权限（缺省 `security.user-role.write` / `security.role.write`）的用户，首个管理员即退役；出现两位，建立期即结束（下一次写安全实体或检查受保护变更时记录，永不回退）。
  此后受保护的变更要由另一位持有 `security.protected-change.decide` 与管理员权限并覆盖所给权限的用户审批。**升级前**先把 `security.protected-change.decide` 加入安全管理员的角色
  （在 16r 上它还不受保护，直接写入）；否则升级后给出它本身需要审批，可能无人能批（出路：以 `jabiz.security.protected-grants.enabled=false` 启动一次，给好后改回）。
  若应用以自己的权限码管理安全，配置 `administrator-permissions`。把安全管理与 `approval.decide` 分开的职责分离规则不必修改。
- 以非 `*` 的 `approval.decide` 审批受保护变更的部署：审批人改持 `security.protected-change.decide`；升级前这样批准而尚未生效的变更生效时为 `APPROVER_NOT_ALLOWED`，重新申请即可。
- `ProcessDefinition` 增加 record 组件（16 → 17）：经 `ProcessDefinition.define` 声明的应用不受影响，原 16 参构造保留。
- 时间超出 PostgreSQL 范围的请求由 500 变为 400。

**安全评审之后的修订**（2026-10-18）：
1. H1：职责分离规则禁止审批人持有的受保护权限不要求覆盖（`*` 除外；审批时与生效时各按当时已发布的规则；事实 `sodExempt`）——QuizBuks 的安全管理员因此能任命内容与财务管理员（`ProtectedGrantSodIT`、`ApproverCoverageTest`）。
2. M2：写入的 `effectiveTime`（数据视图提交、`SEC_USER_ROLE_ASSIGN`、`SEC_ROLE_PERMISSION_ADD`）与导出的 `asOf` / `knownAt` / `reportsFrom` / `reportsTo` 超出范围为 400（`TimeRangeIT`）。
3. M3：`APPROVAL_DECIDE` 的职责分离按实际使用的权限（对象的审批权限与层级的权限）在流程中检查，入口不再按启动时的那一组检查（`ProtectedGrantSodIT`：层级权限上的规则拦下决定；`approval.decide` 上的规则不再误拒受保护的变更）。
4. L4：下限改为 ISO 年 -4712-01-01（-4713 年的值被驱动绑定为 `-infinity`），并有写入后读回的测试。
5. L5：不受保护的管理员权限为启动错误；不含两项改权限的权限时警告。L6：行操作按对象隐藏不做（记入 D51）；`approval.read` 能读事实（记入 D51）。L7：`Combobox` 常驻提示区、加载中旧选项不能选。
6. 应用流程声明 `orPermissions` 时启动警告；Javadoc 的条目号。

**QuizBuks 需要的修改**（不在本分支；把本阶段合入 `1.2/quizbuks` 时一起做）：
- `QbRoles`：`QB_ADMIN_SUPER` 增加 `security.protected-change.decide`（审批任命）与 `approval.read`（读审批的事实与受保护变更的列表；不在 `qb.sod.security-administration` 中）。
- `QB_SETUP` 的顺序：给角色加这两项权限必须在建立期结束之前（或在 16r 的版本上）完成——已有两位 `QB_ADMIN_SUPER` 之后再加，`security.protected-change.decide` 本身要审批而无人能批；
  已上线的部署先以旧版本运行一次新的 `QB_SETUP`，再升级平台。
- IT：合入后 `:quizbuks:test` 575 个中 7 个失败（`BanIT` 2、`BanAdminRolesIT` 1、`TakedownIT` 4），都是测试直接写入 `QB_ADMIN_SUPER` 的分配时得到 422 `PROTECTED_CHANGE_REQUIRES_APPROVAL`：
  两位超级管理员出现后建立期按 D51 结束。测试支持（`AccountItSupport.userWithRole` / `assignRole`）应在第二位超级管理员之后改用 `SEC_USER_ROLE_ASSIGN` + 另一位超级管理员以 `APPROVAL_DECIDE` 批准，
  或这些测试类以 `jabiz.security.protected-grants.enabled=false` 运行（它们不是在测四眼）；任命内容与财务管理员的批准由职责分离的豁免支持（`ProtectedGrantSodIT` 按 QuizBuks 的规则复现）。

### 16v 外部作业的结局与暂停、按入口的退订页、无障碍辅助函数、存档的保留（4–5.5 天，分 16v-1 / 16v-2 两个 PR）

来源：QuizBuks 的 AI 出题（Q8）与上线检查提出的平台缺口，16v 计划（产品负责人 2026-10-19 确认）。决策 **D52**（第 1–4 条；第 6–8 项是实现说明）。
没有迁移；OpenAPI 不变。

**确认的问题与回答**（V-1 至 V-10，全部已确认）：

| # | 问题 | 回答 |
|---|---|---|
| V-1 | 是否做流式结果推送（第 2 项） | **暂不做**。记为"未做；QuizBuks 20 题试运行中超过约 5% 的 AI 尝试超时时再考虑" |
| V-2 | 类型暂停时排队的作业怎样 | 等待（不用掉尝试、不失败） |
| V-3 | 暂停时 `StartExternalJob` 是否照常登记 | 照常登记 |
| V-4 | 参数缺失或不是布尔值 | 按暂停处理 |
| V-5 | 取消步骤的授权 | 流程自己的权限，加上步骤声明的作业类型（其他类型与不存在同一个 404）；**独立评审后细化**（M1）：缺省只取消请求人（流程的操作人）自己的作业，别人的同样 404；`.requestedBy(…)` 指明所有人，`anyRequester()` 必须显式 |
| V-6 | 退订页的形式 | `@jabiz/ui` 的积木，配置 `jabiz.mail.unsubscribe-paths.<入口>` |
| V-7 | 暗色占位文字对比度的修法 | 调亮 token，并调浅控件背景 |
| V-8 | 是否做存档的保留（第 8 项） | 做；`audit.read` 可读，不含内容、文件名与标题 |
| V-9 | 分几个 PR | 两个（16v-1、16v-2） |
| V-10 | 决策 | 一条新决策 D52，含第 1、3、4、5 项（不含流式）；第 6–8 项为实现说明 |

#### 16v-1 外部作业的取消结局、按入口的退订页、对比度、axe 辅助函数、存档的保留（3–4 天）

分支 `1.2/phase-16v1-job-outcomes`，从 `1.2/platform`（`651a44e`，16u 已合入）拉出。

**16v-1 状态**：✅ 已实施（PR 待建）。

| # | 内容 | 实施 |
|---|---|---|
| 1 | D38 的剩余风险写明 | D52 第 1 条、D38 的"剩余风险"、11 §4a、06 §2.3：不流式的请求最长 2 分钟、慢回答被放弃而可能照样计费；处理器看不到业务开关（16v-2 的 `enabledBy`）；提供方不按幂等键去重时可能重复计费（`recordUsage`、按估计计费、提供方的支出上限） |
| 4 | 取消的结局与从流程中取消 | core `ExternalJobType…onCancelled(流程)`（`internal()`）、`ExternalJobCancellation`（含全部尝试的用量、取消人与时间、是否有尝试运行过）；取消的作业结束时 `EXTERNAL_JOB_COMPLETE` 以子流程调用它一次，接口的取消也一样；不声明即照旧不调用。平台步骤 `CancelExternalJob.of(类型, ctx -> 作业号)[.ifOpen()]`：流程自己的权限，缺省只取消该类型、由操作人开始的作业（其他类型、别人的与不存在同一个 404；`.requestedBy(…)` 指明所有人，`.anyRequester()` 须显式，评审 M1），已结束 422 `EXTERNAL_JOB_FINISHED`（`.ifOpen()` 不报错），取消人为流程的操作人，与流程同一事务。原 `runtime.external.CancelExternalJob` 改名为包内的 `CancelRequestedJob`，两者共用 `ExternalJobRecorder.cancel`。启动检查 `EXTERNAL` 检查 `onCancelled` |
| 5 | 按入口的退订页 | `@jabiz/ui` 的积木 `MailUnsubscribe`（`api`、主题 token、三语，只 POST 一次，`working` / `done` / `invalid` / `failed`），通用后台的 `MailUnsubscribePage` 只是包装；`jabiz.mail.unsubscribe-paths.<入口>`（相对 `app-path`）：声明了 `.entries(...)` 的模板链接到其中第一个配置了路径的入口的页，其他照旧用 `jabiz.mail.unsubscribe-path`；令牌与接口不变。启动检查 `MAIL`（错误）：相对路径、入口可用、位于某个 SPA 之下。示范门户在 `/portal/mail/unsubscribe` 挂载它，`commerce.order-shipped` 的链接指向门户 |
| 6 | 暗色占位文字的对比度 | 暗色 `--muted-foreground` `#a1a1aa` → `#a8a8b0`；输入框、文本框、选择框（与标签输入）的暗色背景 `dark:bg-input/30` → `/20`，选择框悬停 `/50` → `/30`；`theme.test.ts` 按组件源码中的透明度计算混合后的背景（background、card、popover），静止与悬停都 ≥ 4.5:1，原来的值不通过（12 §11） |
| 7 | axe 辅助函数的导出 | `@jabiz/ui/testing`（Vitest 的 `expectAccessible(root?)`，亮暗两种外观）与 `@jabiz/ui/testing/playwright`（`expectAccessible(page, 名称, { expect })`、`accessibilityViolations(page)`、`animationsSettled(page)`、`setAppearance(page, 外观)`（修订后））；`vitest`、`vitest-axe`、`@playwright/test`、`@axe-core/playwright` 为可选 peer，`app:check` 在 SPA 有它们时要求平台的版本；平台的测试改用这两个出口（12 §11 / §12、`guide/app-spa.md`） |
| 8 | 存档的保留 | 只读平台实体 `GeneratedFile`（`sys_generated_file`，自 `createdTime`）与 `DocumentRun`（`sys_document_run`，自 `issuedTime`）：只有编号、类型或版式、大小、摘要、对象、创建人或签发人、时间与 `processSeqId`；数据视图只读、需要 `audit.read`。应用可声明 `RetentionPolicy.of("GeneratedFile" | "DocumentRun")`，进入到期报告，可按编号或对象放置法律保全（21 §3.1、14 §10、22 §4.2） |
| 文档 | | D52、D38 的剩余风险、11 §4a、06 §2.3、18 §5.6、12 §11 / §12、21 §3.1、14 §10、22 §4.2、`guide/app-spa.md`、CLAUDE.md |

**验收**
- [x] `./gradlew check` 全部通过（含 `:app:platformCheck`、场景快照、覆盖率门禁）；前端 `pnpm lint`、`typecheck`、`test`、`check:api`（接口不变）；示范门户 `app:check`、`lint`、`typecheck`、`test`；
  `JABIZ_ADMIN_EXTENSION=../backend/app/admin-extension pnpm ext:check`；端到端 `pnpm e2e`。
  （2026-10-19，评审修订后：core 865、ext-geo 5、runtime 520、app 1204 个测试；前端 Vitest 754 个；门户 10 个；扩展 7 个；e2e 46 个，全部通过。）
- [x] `ExternalJobCancelIT`：排队中的作业经流程取消即不执行、取消流程只运行一次（系统身份、取消人、没有尝试与用量）；执行中的作业经流程取消，尝试结束后取消流程得到它记下的全部用量；
  操作员与请求人经接口取消同样调用取消流程并带上取消人；没有 `onCancelled` 的类型照旧不调用；步骤对其他类型的作业与不存在的作业回答相同的 404（`.ifOpen()` 也一样）；
  已结束的作业 422、`.ifOpen()` 为不报错且不再记录；流程回滚后作业仍开放并照常完成；取消流程不能经 `/api/processes` 调用（`*` 也 403 `PROCESS_INTERNAL`）。`ExternalJobIT` 的取消测试不变。
- [x] 单元测试：core `ExternalJobTypeTest`（`onCancelled` 与原构造器）、`ExternalJobCancellationTest`；runtime `ExternalJobChecksTest`（取消流程须存在、`internal()`、输入类型）、`CancelExternalJobTest`
  （只认声明的类型、操作人与时间、`ifOpen`、未声明的类型）。
- [x] 邮件：`MailIT`（只声明门户的模板链接到门户的页、全部入口的模板仍用全局路径、旧链接照常退订）；`MailChecksTest`（不在 SPA 之下、未知入口、非相对路径都是错误；相对路径的判断）。
- [x] 前端：`MailUnsubscribe.test`（四种状态、只 POST 一次、读地址栏、亮暗两种外观过 axe）、后台 `MailUnsubscribePage.test`（不变，仍通过）、门户 `App.test`（退订页无需登录、只 POST 一次）；
  `theme.test.ts`（混合背景的对比度、原来的值不通过、各组件的类名）；`testing.test.tsx`（违规即失败并说出规则、检查两种外观、失败后不留暗色、可限定根元素）；`app-check.test.ts`（测试工具的版本）；
  `a11y.spec.ts` 改用 `@jabiz/ui/testing/playwright` 并加上门户的退订页。
- [x] `RetentionIT`：两种存档可声明保留期并进入到期报告；按对象与按编号的法律保全计为保全；数据视图只读、需要 `audit.read`、不含内容、文件名与标题。`RetentionChecksTest`：两种实体从时间字段起算可通过。

**兼容**（线 1.2 内）：只新增。`ExternalJobType` 增加 record 组件 `onCancelled`（17 → 18），原 14 参与 17 参构造保留；`MailTemplates`、`MailChecks` 原构造保留。
没有 `onCancelled` 的类型、没有配置 `unsubscribe-paths` 的部署行为不变；`StatementBudgetIT` 的预算不变。有意的可见变化：暗色的次要文字稍亮、暗色控件背景稍亮；示范门户的退订链接指向门户。

**独立评审之后的修订**（2026-10-19）：
1. M1 缺省拒绝：`CancelExternalJob` 缺省只取消该类型、由流程的操作人开始的作业，别人的与不存在同一个 404；`.requestedBy(ctx -> 用户)` 代表已知所有人，`.anyRequester()` 须显式（D52 第 2 条、11 §4a、CLAUDE.md）。
2. M2 从应用 SPA 证明测试辅助函数：`@jabiz/client/vite` 在 Vitest 中把 `vitest`、`vitest-axe` 指向 SPA 自己的副本（`TEST_PACKAGES`）；Playwright 的辅助函数只用 `@playwright/test` 的类型，
   由调用方交出 `expect`（`expectAccessible(page, 名称, { expect })`，另有 `accessibilityViolations(page)`）；`useAppearance` 改名 `setAppearance`，去掉 e2e 的 `rules-of-hooks` 例外；
   示范门户新增 Vitest 测试 `src/a11y.test.tsx` 与以 `tsconfig.e2e.json` 做类型检查的 Playwright 示例 `e2e/a11y.spec.ts`（门户没有自己的 Playwright 配置：它的页面在平台的 e2e 中检查），
   devDependencies 增加 `vitest-axe`、`@playwright/test`、`@axe-core/playwright`（平台的版本，`app:check` 检查）。
3. Low：执行器补记过期租约时以 `SKIP LOCKED` 取作业行（业务流程在长事务中取消不会使领取等待）；取消时先补记该作业的过期租约；`MailUnsubscribe` 读出令牌后即从地址栏去掉，
   状态在一个常驻的 live region 中变化；`theme.test.ts` 比较原始比值并检查 `Combobox` 的触发按钮；`WCAG_TAGS` 冻结且只定义一处；`validRelativePath` 去掉多余的判断；
   11 §4a 写明被取消的尝试的输出文件成为孤儿被清扫；D52 的兼容说明写明 17 参构造保留。
4. 新增测试：`ExternalJobCancelIT`（别人的作业 404 且与不存在相同、`requestedBy` 与 `anyRequester`、结果记录后再取消为 422、取消前租约已过与取消后租约才过时 `onCancelled` 都只一次、
   多次尝试的用量合计、取消后执行中的尝试永久失败仍为 `CANCELLED`、另一事务持有作业行时领取不等待）、`CancelExternalJobTest`、`MailTemplatesTest`（第一个入口没有路径、无效路径在运行时回落）、
   `MailUnsubscribe.test`（`StrictMode` 中只 POST 一次、地址栏去掉令牌）、`vite.test.ts`（测试工具的别名）、门户 `a11y.test.tsx`。
5. CLAUDE.md §6 的 e2e 环境变量加上 `JABIZ_SECURITY_SIGN_IN_RATE_LIMIT_PER_USER_ADDRESS` 与 `..._USER_BURST`（与 CI 相同）。

**未做**：流式结果推送（V-1）；暂停中断正在执行的尝试；长时间暂停后自动失败；`GET /api/external-jobs/{id}` 显示"已暂停"；提供方侧的幂等；RFC 8058 一键退订；到期存档的物理删除；官方 SDK 客户端。

#### 16v-2 按业务参数暂停作业类型（1–1.5 天）

分支 `1.2/phase-16v2-job-gate`，16v-1 合入后从 `1.2/platform` 拉出。实施 D52 第 4 条。

**16v-2 状态**：✅ 已实施（PR 待建）。

| # | 内容 | 实施 |
|---|---|---|
| 3 | 按业务参数暂停作业类型 | core `ExternalJobType…enabledBy(参数键)`（record 组件 18 → 19；键格式错误由 `problems()` 报告）。runtime `ExternalJobGate`：每次轮询（与 `runPending()`）在任何领取事务之前，对声明了 `enabledBy` 的每个键以系统身份经 `ParamService` 读一次此刻（`Clock`）生效的值；不是布尔 `true`（缺失、`false`、其他类型、读不出来）即暂停。暂停的类型的领取事务名额为 0：照常补记过期租约、给出已取消与次数用尽的结局，不插入领取——排队与等待重试的作业等待、不用掉尝试；执行中的尝试照常结束。`StartExternalJob` 与取消照常（V-3）。暂停、恢复与原因的变化记 INFO，量规 `jabiz.external.job.held`（只有 `job_type`）。`completeWithoutHandler` 暂停时为 `ExternalJobTypeHeldException`，`ScenarioRunner` 报告为该步骤的失败并说明原因。启动检查 `EXTERNAL`：键不在任何 `ControlledParams` 中为警告 |
| 文档 | | D52 第 4 条与 16v-2 的实现说明、11 §4a（"按业务参数暂停"、观测、启动检查、场景回放）、06 §2.3（"暂停作业类型"）、07 §3.1、13（仪表）、CLAUDE.md、`guide/platform-features.md` |

示范应用不声明 `enabledBy`：受控参数要先存在（新建也经受控变更或迁移），否则示范的作业、场景与 e2e 全部暂停；没有自然的用法，不为示范而加迁移（D52 实现说明）。

**验收**
- [x] `./gradlew check` 全部通过（含 `:app:platformCheck`、场景快照、覆盖率门禁）；前端 `pnpm check:api` 不变（接口不变，前端未改动）。
  （2026-10-19，评审修订后：core 867、ext-geo 5、runtime 530、app 1218 个测试，全部通过；`pnpm check:api` 一致。）
- [x] `ExternalJobGateIT`：参数为 `false` 时排队的作业等待、不插入领取、不用掉尝试，开始照常登记，暂停只记一次日志；等待重试的作业同样等待，打开后以第 2 次尝试成功；
  执行中的尝试在参数关闭后照常成功，而下一个作业不被领取；打开后下一次轮询即恢复（暂停与恢复各一条 INFO）；参数缺失或为文本 `"true"` 即暂停；
  预定的修改（`PARAM_SCHEDULE`）到时生效，打开与关闭都一样；暂停中的作业经接口取消，`onCancelled` 得到没有尝试的结局；其他类型不受影响；
  暂停时过期租约照常补记为 `LEASE_EXPIRED`、最后一次的过期使作业 `FAILED`，而不再领取；暂停中的 `completeWithoutHandler` 以 `ExternalJobTypeHeldException` 说明原因；
  场景中 `runExternalJobs` 不领取、`completeExternalJob` 是第 3 步的失败并说明参数为 `false`；
  （独立评审之后）参数读不出来即暂停、只记一条 WARN，恢复后照常；只有一个空位的实例中暂停的类型不占空位；暂停时最后一次租约过期调用失败流程；
  暂停时次数用尽的作业照常 `FAILED` `ATTEMPTS_EXHAUSTED`；各测试只看自己的作业，不看全局的执行数。
- [x] 单元测试：core `ExternalJobTypeTest`（`enabledBy` 的声明与格式、18 参构造器不暂停）；runtime `ExternalJobGateTest`（只有布尔 `true` 放行、每个键只读一次且以系统身份、
  没有参数的类型不读、读不出来即暂停、量规只带类型名、缺失与读不出来记 WARN 而 `false` 记 INFO、读错误不在每次轮询记）、`ExternalJobChecksTest`（键格式错误为错误、不受控为警告、受控的通过、
  启动时没有生效的值或读不出来为警告）。

**独立评审之后的修订**（2026-10-19）：M1 路线图中 16v 一节重复（旧的一份与错放的 16u 的 QuizBuks 块）已删去，QuizBuks 的后续修改写明先建 `qb.ai.enabled`；
L1 缺失或读不出来的参数记 WARN，启动检查对没有生效的值警告；L2 读错误只在变化时记；L3 11 §4a 写明暂停在约一个轮询间隔内生效、正在进行的领取仍可能照常；
L4 共享仪表的注释；L5 13 写明每个键每次轮询多一个查询观测与一条 SELECT；不受控键的警告写明四眼的取舍。

**兼容**（线 1.2 内）：只新增。`ExternalJobType` 增加 record 组件 `enabledBy`（18 → 19），原 14 参、17 参与 18 参构造器保留，都不暂停；`ExternalJobChecks` 原四参与五参构造保留。
不声明 `enabledBy` 的类型行为不变，也不读参数；没有迁移，OpenAPI 不变，`StatementBudgetIT` 的预算不变。

**未做**：暂停中断正在执行的尝试；长时间暂停后自动失败；`GET /api/external-jobs/{id}` 显示"已暂停"（D52 的"未做"）。

**QuizBuks 需要的修改**（不在平台分支；每个平台 PR 合入后在 `1.2/quizbuks` 以同步 PR 做）：
- 16v-1 之后：`qb.ai.questions` 与 `qb.ai.cover` 声明 `.onCancelled(QB_AI_JOB_CANCELLED)` 按实际用量结算，删去 `QB_AI_JOB_STOPPED` 及其 `jabiz.external-job.finished` 订阅；
  `QB_AI_CANCEL` 改用步骤 `CancelExternalJob`；配置 `jabiz.mail.unsubscribe-paths.sponsor` 与 `.app` 并在两个 SPA 中挂载 `<MailUnsubscribe/>`，从运维 §1.2 与上线检查表中去掉"能打开 `/admin/`"的要求；
  改用 `@jabiz/ui/testing(/playwright)` 并删去复制的辅助函数；可选为日记导出声明 `RetentionPolicy.of("GeneratedFile")`。
- 16v-2 之后：两个 AI 类型声明 `.enabledBy("qb.ai.enabled")`，并把 `qb.ai.enabled` 列入 `ControlledParams`；删去 `quizbuks.ai.halted` / `QB_AI_HALTED`，相应修改测试。
  **先建 `qb.ai.enabled`**（布尔，经受控变更或应用自己的迁移写入 `true`），再部署声明了 `enabledBy` 的版本：参数缺失即暂停，否则部署后**所有 AI 作业都暂停**（启动检查对此警告）。

### 16w 外部作业的采用缺口：几种类型的取消、没有用量的尝试、扩展的测试出口（16w-1：1.5–2 天；16w-2 流式推后）

来源：QuizBuks 采用 16v 之后发现的平台缺口，16w 计划（产品负责人 2026-10-19 确认，W-1 至 W-11 全部按建议）。决策 **D52** 的补充（第 2 条可声明几种类型、第 5 条没有用量的尝试、
第 1 条报告没有用量的尝试数）、D38 实现说明第 5 条的修改；12 §9 / §11 的 `@jabiz/admin/testing` 是 D22、D34 的实现说明。没有迁移；OpenAPI 不变；`StatementBudgetIT` 不变。

**确认的问题与回答**（W-1 至 W-11，全部已确认）：

| # | 问题 | 回答 |
|---|---|---|
| W-1 | 是否做流式结果（16w-2） | **推后**：QuizBuks 20 题试运行中超过约 5% 的 AI 尝试超时时才做；做时另立决策 D53 |
| W-2 | 几种类型怎样给出 | `CancelExternalJob.of(List<String>, …)`，不用可变参数 |
| W-3 | 没有用量的尝试给到什么程度 | 只给个数 `unrecordedAttempts`，不给逐次的清单 |
| W-4 | 什么算没有用量的尝试 | 结局为 `LEASE_EXPIRED` 或 `TIMED_OUT` 且没有用量行；`FAILED` 不算（处理器自己的结局，它有机会先记下用量：没有回答的调用先 `recordUsage(估计)` 再重新抛出，评审 M1） |
| W-5 | 迟到实例的用量 | 照记到那次 `LEASE_EXPIRED` 的尝试上（只一次）；结果、输出文件与结局仍不变 |
| W-6 | QuizBuks 怎样为没有用量的尝试计费 | 每次按预留的输入加 `maxTokens` 的输出，与 `ClaudeApi.unanswered` 同一依据（在 QuizBuks 的同步 PR 中） |
| W-7 | 扩展的 lint 是否收紧 | 拒绝 `@jabiz/ui(/*)`、`@jabiz/client(/*)`（提示经 `@jabiz/admin`）与 `@jabiz/ui/testing`（提示 `@jabiz/admin/testing`），`@jabiz/admin/testing` 只在测试中 |
| W-8 | 决策的形式 | 现在只补充 D52 与 D38 的实现说明；D53 只在做 16w-2 时才立 |
| W-9 | 流式请求的上限（只用于 16w-2） | 最长 15 分钟，闲置缺省 30 秒 |
| W-10 | 示范（只用于 16w-2） | 示范应用改用流式 |
| W-11 | PR | 16w-1 一个 PR |

#### 16w-1 几种类型的取消、没有用量的尝试与迟到的用量、扩展的测试出口

分支 `1.2/phase-16w1-adoption-gaps`，从 `1.2/platform`（`1d347de`，16v-2 已合入）拉出。

**16w-1 状态**：✅ 已实施（PR 待建）。

| # | 内容 | 实施 |
|---|---|---|
| 1 | 一个取消步骤可声明几种类型 | runtime `CancelExternalJob.of(List<String>, ctx -> 作业号)`（列表不得为空或重复，保持顺序）；`Metadata` 增加 `jobTypes`（6 → 7，原六参构造保留，`jobType` 为第一个）；判断为 `jobTypes.contains(…)`，缺省拒绝、`.requestedBy` / `.anyRequester()`、同一个 404、`.ifOpen()` 与 422 都不变；`execute` 与 `problems()` 一次报告全部未声明的类型 |
| 2 | 扩展的测试出口 | `frontend/src/lib/testing.ts` 即 `@jabiz/admin/testing`（转出 `@jabiz/ui/testing` 的 `expectAccessible`、`WCAG_TAGS`；只有 Vitest 的，不做 Playwright 版本）；`tsconfig.extension.json` 的 `paths` 与 `vite.config.ts` 的别名（在 `@jabiz/admin` 之前）；扩展的 lint（W-7）分页面与测试两份配置；`src/lib/testing.test.ts` 保证 `@jabiz/admin` 与生产源码不引用测试出口（生产包没有 Vitest 与 vitest-axe）；示范扩展的页面测试以它在亮暗两种外观下过 axe |
| 3a | 没有用量的尝试数 | core `ExternalJobCancellation`（10 → 11）、`ExternalJobFailure`（9 → 10）、`ExternalJobCompletion`（9 → 10）在最后增加 `unrecordedAttempts` 与 `hasUnrecordedAttempts()`，原构造保留（为 0）；runtime `ExternalJobRecorder.attemptUsage` 一条语句（尝试 `LEFT JOIN` 用量）读出合计与个数，代替 `RunExternalJobCallback` 中的 `usage()`，语句数不变；操作记录的摘要带上个数 |
| 3b | 迟到实例的用量 | `ExternalJobExecutor.recordAttempt` 插入尝试冲突时，已记的尝试为 `LEASE_EXPIRED` 且没有用量行即在同一事务（持有作业行锁）中补记用量（`ExternalJobRecorder.insertLateUsage`，`ON CONFLICT (job_id, attempt_no, metric) DO NOTHING`）；结果、输出文件与结局不变（`DISCARDED`）；提交后计入 `jabiz.external.usage` 并记 WARN；结局流程之前到的使那次尝试不再算没有用量，之后到的只改变用量报表、不再调用流程（11 §4a） |
| 文档 | | D52（第 1 条的一点、第 2 条的补充、第 5 条、理由、放弃的方案、16w-1 实现说明）、D38 实现说明第 5 条、11 §4a、06 §2.3、12 §8 / §9 / §11、CLAUDE.md §4、`guide/admin-extension.md`、`guide/platform-features.md`、用量报表模板的说明 |

**验收**
- [x] `./gradlew check` 全部通过（含 `:app:platformCheck`、场景快照、覆盖率门禁）；前端 `pnpm lint`、`typecheck`、`test`、`check:api`（接口不变）；
  `JABIZ_ADMIN_EXTENSION=../backend/app/admin-extension pnpm ext:check`；示范门户 `app:check`；端到端 `pnpm e2e`。
  （2026-10-19，评审修订后：core 873、ext-geo 5、runtime 540、app 1235 个测试；前端 Vitest 769 个；扩展 8 个与 bundle 步骤；e2e 46 个（修订前；修订不改界面），全部通过。）
- [x] `CancelExternalJobTest`：列出的任何类型都取消（操作人、时间、操作）、列表外的类型与不存在相同、空与重复的列表被拒、全部未声明的类型一次报告、单一类型的形式不变、
  `requestedBy` 与 `anyRequester` 对几种类型同样适用。
- [x] `ExternalJobCancelIT`：两种类型的步骤各取消一个；第三种类型的作业与不存在同一个 404（`ifOpen` 也一样）；别人的作业仍 404。
- [x] `ExternalJobUnrecordedIT`（新）：失败计入租约过期的尝试；完成计入之前过期的尝试；取消计入实例死掉的执行中尝试；排队中取消的为 0；超时而没有用量的计入、有用量的不计；
  `FAILED` 而没有用量的不计；结局流程之前到的迟到用量照记并使个数为 0（计数器增加）；之后到的只进报表、不再调用流程；重复的迟到记录只写一次；迟到的结果与文件仍不交出；
  各测试之后断言 `sys_external_job*` 上没有 UPDATE / DELETE / TRUNCATE。`ExternalJobIT.aLateInstanceDropsItsResultAndTheCompletionRunsOnce` 另断言迟到的用量照记、完成流程得到合计且个数为 0。
- [x] 单元测试：core `ExternalJobCancellationTest`、`ExternalJobOutcomesTest`（新：原构造器、`hasUnrecordedAttempts`、`toString` 不含结果与消息）；runtime `ExternalJobAttemptUsageTest`（新：只有过期与超时而没有用量的计入）。
- [x] 前端：`extension-lint.test.ts`（`@jabiz/admin/testing` 在测试中允许、在页面中拒绝；`@jabiz/ui`、`@jabiz/client`、`@jabiz/ui/testing` 被拒并提示替代；测试中其他规则照旧）、
  `src/lib/testing.test.ts`（即 `@jabiz/ui/testing` 的辅助函数；`@jabiz/admin` 与生产源码不引用它）、示范扩展 `StockOverviewPage.test.tsx` 的 axe 测试。

**兼容**（线 1.2 内）：只新增。四个 record 增加组件（`CancelExternalJob.Metadata` 6 → 7、`ExternalJobCancellation` 10 → 11、`ExternalJobFailure` 9 → 10、`ExternalJobCompletion` 9 → 10），原构造器全部保留；
只有 record 解构与按组件的反射需要改写，字面量 `CancelExternalJob.of(null, …)` 有了歧义；把这三种输入写成 JSON 交给流程接口的测试（伪造的完成，期望 403）要带上
`unrecordedAttempts`，否则在权限检查之前即因缺少原始类型的值而 400（示范场景 `product_copy.yml` 相应加上）。不用 `unrecordedAttempts` 的应用没有变化。
有意的可见变化：迟到实例的用量出现在 `sys_external_job_usage`、报表 `jabiz.external_job_usage` 与计数器中。扩展的 lint 只拒绝 D22 本来就不允许的引用
（示范扩展与 QuizBuks 的扩展都只引用 `@jabiz/admin`，不受影响）。

**未做**：尝试中报告的用量立即写入；平台自己估计没有用量的尝试的用量；逐次的清单；`@jabiz/admin/testing` 的 Playwright 版本；报表中没有用量的尝试一列；流式结果（16w-2）；
迟到的用量与结局流程的事务恰好同时提交的并发测试（一条语句一个快照，由设计保证；结局流程的步骤中不能阻塞地等待）。

**独立评审之后的修订**（2026-10-19，没有 High）：
1. M1：`FAILED` / `EXTERNAL_CALL_FAILED` 而没有用量的尝试照 W-4 不计入个数；D52 第 5 条、11 §4a 与 CLAUDE.md 写明调用计费的提供方的处理器捕获 `ExternalCallException`、
   先 `recordUsage(估计)` 再重新抛出，去掉"处理器回答了"的错误说法；测试 `aFailedAttemptWhoseCallGotNoAnswerIsNotUnrecorded`。
2. M2：扩展的 lint 以 `no-restricted-syntax` 拒绝 `import()` / `require()` 引用 `@jabiz/ui*`、`@jabiz/client*` 与（非测试中）`@jabiz/admin/testing`，`files` 扩大到全部 JS / TS 扩展名；
   测试的范围加上 `test/` 目录（共用辅助文件放在那里，`guide/admin-extension.md`）；构建后的检查：Vite 插件 `noTestCodeInBundle` 在通用后台的每次构建中、`ext:check` 的 `bundle` 步骤
   在带扩展构建后读回 `assets/*.js`，有 Vitest、`@vitest/*`、vitest-axe 或 axe-core 即失败（以页面中引用 `@jabiz/admin/testing` 手工验证过会失败）；`testing.test.ts` 的模式认出副作用
   import、`import()`、`require()` 与 `export … from`。
3. M3：上面 W 表的 W-8 至 W-11 改正（原表把不做 Playwright 版本当作 W-8，移到第 2 项）。
4. Low：`CancelExternalJob.Metadata` 只要求 `jobType` 是 `jobTypes` 之一、没有 null（L1）；11 §4a 写明超时尝试的部分用量可能偏少（L2）与迟到的用量可能改变已结束的月份（L5）；
   重复的记录（已记的尝试不是 `LEASE_EXPIRED`）回答作业的结局而不是 `DISCARDED`、不记迟到的 WARN（L3，`ExternalJobIT.aRecordRepeatedAfterItsCommitReportsTheJobsOutcome`）；
   `guide/admin-extension.md` 改正 `@jabiz/admin` 导出的内容、12 §11 加上"经 `@jabiz/admin`"（L4）；用量合计溢出时停在 `Long.MAX_VALUE` 并记 WARN。
5. 新增测试：租约先被记为 `LEASE_EXPIRED` 的超时尝试（有用量与没有用量）、取消时补记过期租约之后迟到的用量（`ExternalJobUnrecordedIT`）。
   `unrecordedAttempts` 在 JSON 中保持严格（缺少即转换失败，拒绝而不是放行）。

**QuizBuks 需要的修改**（不在平台分支；合入后在 `1.2/quizbuks` 以同步 PR 做）：
- 取消：`QB_AI_CANCEL` 用一个步骤 `CancelExternalJob.of(List.of(AiQuestionsJob.TYPE, AiCoverJob.TYPE), ctx -> externalJobId).ifOpen()`；删去 `QB_AI_CANCEL_QUESTIONS_JOB`、
  `QB_AI_CANCEL_COVER_JOB`、`cancelPlatformJob`、两处 `CallProcess.when` 及其消息、`MessagesTest` 与 `ProcessAccessIT` 中的条目，并修改文档。
- axe：`admin-extension/src/ai.test.tsx` 改用 `@jabiz/admin/testing` 的 `expectAccessible()`，删去复制的辅助函数。
- 计费（W-6）：`QB_AI_JOB_CANCELLED`、`QB_AI_JOB_FAILED`、`QB_AI_JOB_COMPLETED` 对每次没有用量的尝试计 `reservedInputTokens` 的输入加 `maxTokens` 的输出
  （题目 `ClaudeApi.maxTokens(count)`，封面 `AiCoverJob.MAX_TOKENS`；取自作业保存的参数，费用经 `AiCost`），测试 `anAttemptWhoseInstanceDiedIsChargedItsEstimate`
  （失败、取消、完成各一）与 `aLateAttemptsRecordedUsageIsChargedNotTheEstimate`；运维 §7.8 删去"实例崩溃的尝试计零"。

#### 16w-2 流式结果（推后）

**16w-2 状态**：⏸ 计划中、推后（W-1）。只在 QuizBuks 20 题试运行中超过约 5% 的 AI 尝试超时时才做；做时另立决策 **D53**（W-8），W-9（最长 15 分钟、闲置缺省 30 秒）、W-10（示范改用流式）只适用于那时。

### 16y 手工处理待办（0.5 天）

来源：QuizBuks 的核对待办（Stripe 答复不符等）没有流程会关闭，后台也没有关闭的操作（需求方 2026-10-22 同意）。分支 `1.2/phase-16y-task-resolve`，从 `1.2/platform`（`4b54187`）拉出。

- 流程 `TASK_RESOLVE`（权限 `task.resolve`，平台不授予任何角色）：本人看得到的开放待办以 `DONE` / `CANCELLED` 关闭，说明必填，记关闭人与 `closeNote`（迁移 V43）；
  审批待办拒绝（`TASK_CLOSED_BY_ITS_PROCESS`），已关闭的拒绝（`TASK_NOT_OPEN`），看不到的 404。设计 18 §5.3a。
- 通用后台 `/tasks` 的"处理"（持有 `task.resolve` 时，非审批待办）。
- 测试：app `TaskIT`（看得到才能处理、说明必填、只处理一次、审批待办拒绝、记入审计）、前端 `TasksPage.test.tsx`。

**16y 状态**：✅ 已实施（PR 待建）。

### 16z 登录页显示构建的提交（0.2 天）

来源：需求方 2026-10-22，为确认部署的是最新版本。分支 `1.2/phase-16z-build-commit`。约定插件把 `JABIZ_BUILD_COMMIT` 作为 `VITE_JABIZ_BUILD_COMMIT` 传给 SPA 的构建，
通用后台的登录页在表单下显示前 12 位；`SignInForm` / `AuthFrame` 加可选的 `footer`；平台 `Dockerfile` 收 `--build-arg JABIZ_BUILD_COMMIT`。设计 17 §3.1。
测试：`LoginPage.test.tsx`（有与没有提交）。

**16z 状态**：✅ 已实施（PR 待建）。

### 16za 验证邮箱的较早链接仍有效（0.3 天）

来源：需求方 2026-10-23（QuizBuks：注册后两封验证邮件，第一封的链接无效）。分支 `1.2/phase-16za-verify-links`。决策 D53：验证邮箱的较早、未过期的链接仍有效，
先用的生效（`MailTokens.consumeAnyUnused`）；注册完成页的重新发送放在"没有收到邮件？"之后，链接无效页加一句提示。设计 18 §5.6。测试：`SignUpIT`、`blocks.test.tsx`。

**16za 状态**：✅ 已实施（PR 待建）。

### 16zb 以邮件中的链接登录（2 天）

来源：需求方 2026-10-23（QuizBuks：分享一个发布的链接，只输入邮箱即可开始答题）。分支 `1.2/phase-16zb-email-link`。决策 D54：入口开启 `email-link` 后，
`POST /api/auth/email-link` 寄出一次性登录链接（任何地址同样答复），打开链接登录、接管可预占的账号或为无人使用的地址开户，第二因素照旧；
`@jabiz/client` 的 `requestEmailLink` / `signInWithEmailLink`，`@jabiz/ui` 的 `EmailLinkForm` 与 `MailLinkPage` 的 `email-link` 页。设计 10 §15.11。
测试：`EmailLinkIT`、`SignInEntriesTest`、`EmailLink.test.tsx`、`AuthContext.test.tsx`、`account.test.tsx`。

**16zb 状态**：✅ 已实施（PR 待建）。

### 16zc 可以尚未设置的业务参数（0.5 天）

来源：需求方 2026-10-23（QuizBuks：银行转账充值尚未配置时，商家看到的是一串"业务参数 … 没有生效的值"）。分支 `1.2/phase-16zc-optional-params`。
平台步骤 `LoadParams.optional(ctx -> 业务时间, 结果键, key…)`：没有生效值的键在 `ParamValues` 中缺席而不报 `PARAM_NOT_FOUND`；
`ParamValues.find(key, 类型)`（`Optional`）与 `has(key)`；`ParamService.loadAvailable`（平台代码）。兼容的新增，`LoadParams.of` 不变。设计 04 §9、06 §2.1。
测试：`ParamValuesTest`、`ParamServiceIT.optionalParametersWithoutAValueAreAbsent`。

**16zc 状态**：✅ 已实施（PR 待建）。

### 16zd 每一页都标明测试系统（0.5 天）

来源：需求方 2026-10-24（QuizBuks：测试环境与正式环境运行同一镜像，页面要非常明显地区分）。分支 `1.2/phase-16zd-environment-badge`。
运行时设置 `jabiz.web.environment`（环境变量 `JABIZ_WEB_ENVIRONMENT`）：`production` 为正式系统，其他名字（缺省 `test`）为测试系统——没有声明自己是正式的系统永远不会看起来像正式的。
`GET /api/auth/entries/{name}` 多返回 `environment`，前端登录前就读到；`@jabiz/client` 的 `useEnvironment()`，`@jabiz/ui` 的 `EnvironmentBanner`（警示色的通栏横条：
环境名大写 + "测试环境，不是正式版"，三种语言，并在文档标题前加 `[TEST]`；正式系统与尚未读到时什么也不显示），`AppShell` 与 `AuthFrame` 自己渲染它，
通用后台与建在它们上的控制台因此每一页（含登录页）都有；自带外框的前端把它放在外框顶部。名字只允许字母、数字、空格、连字符（至多 32 字符），
`SpaConfigCheck` 检查。设计 17 §3.2、10 §15.1。
测试：`SpaConfigCheckTest`、`SignUpIT`（`environment: test`）、`environment.test.tsx`、`environment-banner.test.tsx`、`app-shell.test.tsx`、`LoginPage.test.tsx`、e2e `login.spec.ts`。

**16zd 状态**：✅ 已实施（PR 待建）。

### 16ze 应用邮件中的登录链接与按地址退订（1 天）

来源：需求方 2026-10-24（QuizBuks：只开放给指定邮箱的发布，给清单中的每个地址寄一封邮件，点链接直接进入答题页；选了一封邮件、一次点击的方案）。
分支 `1.2/phase-16ze-mail-invite`。决策 D55：`MailTemplate.signInLink(有效期)`（应用模板能取的唯一平台令牌 `jabiz.signIn`，随之声明 `entry` 与 `to`；
有效期 ≤ `jabiz.security.email-link.max-ttl`，缺省 30 天，启动检查）；`SendMail` 发送时检查入口与返回路径（422 `MAIL_SIGN_IN_LINK`）；打开链接即 D54 的流程。
通知可发给没有账号的地址：退订令牌代表地址，`SEC_MAIL_ADDRESS_OPT_OUT`（`internal()`，由退订接口以系统身份运行）写 `sys_mail_address_optout`（迁移 `db/jabiz/V44`，
平台实体 `MailAddressOptOut`），投递对该地址的该模板记 `SKIPPED`。设计 18 §5.6、10 §15.11。
测试：`MailTemplateTest`、`MailChecksTest`、`JwtServiceTest`、`MailIT`（应用邮件的链接开户与登录、入口与路径的拒绝、地址退订与大小写）、`ProcessAccessIT`。

**16ze 状态**：✅ 已实施（PR 待建）。

### 16zf-a 裸域名转向到一个路径（0.2 天）

来源：需求方 2026-10-25（QuizBuks：答题人前端移到 `/taker/`、招商网站在 `/biz/`，裸域名 `https://{host}` 缺省转到 `/biz/`）。分支 `1.2/phase-16zf-a-root-redirect`。
`jabiz.web.root-redirect`（环境变量 `JABIZ_WEB_ROOT_REDIRECT`）：对恰好 `/` 的 `GET` / `HEAD` 在查找 SPA 之前 302 到该路径；只能是本主机的绝对路径（`SpaConfigCheck`）。
`jabiz.web.redirects[i].from` / `.to`：搬走的前缀，其下路径 301 到新前缀下的同一路径（此前印出、寄出的链接仍有效）。两者都保留查询串。不设时与从前相同。设计 17 §3.2。
测试：`SpaFallbackFilterTest`、`SpaConfigCheckTest`。

**16zf-a 状态**：✅ 已实施（PR 待建）。

### 16zf-b 静态站点的多页（0.2 天）

来源：需求方 2026-10-25（QuizBuks 招商网站 `/biz/`：每种语言一组页面，地址如 `/biz/zh/pricing/`）。分支 `1.2/phase-16zf-b-static-pages`。
`StaticPages`：没有入口的 SPA 的每个目录可以有自己的 `index.html`，启动时扫描一次，`SpaFallbackFilter` 对命中目录的路由交出该页；其他路由仍回退到首页。设计 17 §3.2。
只算该站点自己拥有的目录（`/` 上的站点看得到所有 SPA 的文件，别的 SPA 的页面归它们）；目录名带点的不是客户端路由，不算。`HEAD` 与从前一样不回退（只有 `GET` 的路由回退）。
测试：`SpaFallbackFilterTest`、`StaticPagesTest`（含 jar、嵌套 jar 与展开目录的地址）。

**16zf-b 状态**：✅ 已实施（PR 待建）。

### 16zg 经应用自己的邮件服务器发信（1 天）

来源：需求方 2026-10-25（QuizBuks Q29：商家用自己的 SMTP 服务器发邀请，平台的服务器只发平台自己的邮件）。分支 `1.2/phase-16zg-mail-sender`。决策 D56。
核心 `MailSenderSettings`（主机、端口、TLS、用户名、密封的密码、发件地址与名称，`problems()` 给出平台拒绝的理由）与 `MailSenderSource`（应用声明的实体与键字段，同步地把一行换成设置）；
核心 `SealedSecrets`（AES-GCM，`JABIZ_SEAL_KEY`），运行时 `SecretSealer` 与步骤 `SealSecret`；`SendMail.via(ctx -> 键)`，`sys_mail_message.sender_key`（V45）；投递经 `MailSenders` 为每次发送建发送器（超时、认证、TLS、证书校验），
失败记服务器的理由、绝不回退到平台的服务器；启动检查 `MAIL`（一个来源、实体与字段存在、有密封密钥；测试开关在非 dev 告警，且只对本机的服务器生效）。设计 18 §5.6、10 §6。
测试：`MailSenderSettingsTest`、`MailSenderSourceTest`、`SealedSecretsTest`、`MailChecksTest`（来源的检查）；`MailIT` 以第二个本地 SMTPS 服务器（要登录）：以商家名义到达、
密码错 / 键不存在 / 未验证 / 只有明文的服务器都 `FAILED` 且平台的服务器收不到，改正后重试经商家的服务器发出。
独立评审之后：测试开关只放宽本机的服务器（误开在生产不削弱商家服务器的校验）；两个来源经 `SendMail.problems` 不再抛异常而由 `MailChecks` 一次报告；D56 的剩余风险写明可达性探测、`sensitive()` 由应用声明、`SealSecret` 的密钥检查只覆盖邮件来源。

**16zg 状态**：✅ 已实施（PR 待建）。

### 16zi 菜单分节（0.5 天）

来源：需求方 2026-10-26（QuizBuks Q34b：商户后台的左边菜单按业务分组、组间加分割线）。分支 `1.2/phase-16zi-nav-groups`。兼容的新增，向前合并到 1.3。
`@jabiz/ui` 的 `ShellNav` 新属性 `groups`（`ShellMenuGroup`：`key`、可选的 `label`、`items`），代替 `items` 使用：每节一个 `SidebarGroup`，
有标题的节以 `role="group"` 与标题命名，第二节起前面一条 `SidebarSeparator`，空节不显示；`items` 的用法不变。设计 12 §12。
测试：`app-shell.test.tsx` 的分节（空节不显示、两条分割线、带标题的节是有名称的组且包含其项、没有标题的节不是组、当前页标记、axe）。

**16zi 状态**：✅ 已实施（线 1.2，PR #244），向前合并到 1.3。

### 16zj 提示安装到主屏幕（1 天）

来源：需求方 2026-10-27（QuizBuks Q38：引导答题者把 App 添加到手机桌面）。分支 `1.2/phase-16zj-pwa-install`。兼容的新增，向前合并到 1.3。
浏览器不允许网页自动添加到主屏幕：`@jabiz/client` 的 `useInstallPrompt()`（纯函数 `installSituation`：`prompt` / `ios` / `menu` / `in-app` / `installed` / `none`；
`registerServiceWorker` 一开始就接住 `beforeinstallprompt`）与 `@jabiz/ui` 的 `PwaInstallBanner`、`PwaInstallGuide`（iOS 的分步指引、主屏幕 App 须再登录；
关掉后 30 天不再出现、3 次后不再出现，`localStorage`；`dismissible={false}` 作为固定入口）。示范门户在登录后的外框中显示。设计 12 §PWA。
测试：`install.test.ts`（各浏览器与 App 内置浏览器的 UA、iPad 自称 Mac、已安装、事件只用一次、拒绝后再提供、`appinstalled`、关闭的记忆与存储不可用）、
`install.test.tsx`（各情况的文字与按钮、iOS 指引、关闭规则、固定入口、亮暗 axe）。

**16zj 状态**：✅ 已实施（线 1.2，PR #258），向前合并到 1.3。

### 16zk Facebook 与 LINE 登录（2 天）

来源：需求方 2026-10-27（QuizBuks Q40：答题者与商户可用 Facebook、LINE 注册与登录，登录页参考淘宝，邮箱按方案 A）。分支 `1.2/phase-16zk-social-oidc`。兼容的新增，向前合并到 1.3。决策 D61。
提供方的 `kind` 增加 `facebook` / `line`（缺省 issuer、`client_secret_post`、Facebook 的发现文档地址与令牌端点）；`IdTokenValidator` 只对 `line` 接受 HS256（client secret）；
提供方设置 `sign-up-unverified-email`：不担保的邮箱照样开户（未验证、可预占、寄出验证邮件）；`SPONSOR_EMAIL_VERIFY` 在本账号的会话中（已登录的 `/api/auth/account/verify-email/check|confirm`）代替当前密码，`@jabiz/client` 的 `checkVerificationLink` / `confirmVerificationLink` 有会话时先在会话中问；
`@jabiz/ui` 的 `FacebookMark`、`LineMark` 与 `OidcButtons` 的 `layout="icons"`（`SignInForm` 的 `oidcLayout`）。设计 10 §12、§15.7、12 §auth。
测试：`IdTokenValidatorTest`（HS256 正确与错误的密钥、`line` 以外拒绝 HS256、`none`、以 RSA 公钥作 HMAC 密钥）、`OidcProvidersTest`（新种类的缺省与启动检查）、
`OidcClientTest`（`client_secret_post`、Facebook 的发现文档与缺省令牌端点）、`OidcUnverifiedSignUpIT`（LINE 的 HS256 与 `client_secret_post`、未担保的邮箱开户为可预占、寄出验证、已被使用即 403、没有邮箱不开户、本人会话中验证保留关联、他人以链接接管删除关联）、
前端 `blocks.test.tsx`（`OidcButtons` 的图标排列与标志、会话中验证、会话不被接受时改为匿名并提示，亮暗 axe）。

**16zk 状态**：✅ 已实施（线 1.2，PR #266；决策改号 D61，PR #275），向前合并到 1.3。

---

## 阶段 17：线 1.3 的通用能力（外部商店平台的接入）

线 1.3 的阶段（版本线表）：应用要作为第三方商店平台（Shopify 一类）的应用上架时，平台需要的通用能力。各阶段先出计划、经确认再实施。

### 17a 入站 Webhook：只签正文的 HMAC 方案、不签名的事件号与重放、验签失败的状态码（已确认 2026-10-26，已实施，决策 D57）

**缘由**：D37 的两种签名方案（`stripe`、`hmac-sha256`）都签了时间戳与事件号，所以"时间容差 + 按事件号去重"能挡住重放。
Shopify 一类的发送方只对**原样正文**签名（`X-Shopify-Hmac-SHA256` = Base64(HMAC-SHA256(密钥, 正文))），时间（`X-Shopify-Triggered-At`）、
主题（`X-Shopify-Topic`）、事件号（`X-Shopify-Event-Id`，同一事件的各次投递相同；`X-Shopify-Webhook-Id` 是投递号）与账户（`X-Shopify-Shop-Domain`）都在**不签名的请求头**里；
正文本身多数不含事件号与主题。它的应用审核还要求验签失败答 **401**（D37 第 6 条是 400）。这三点都要改 D37，所以新增决策。

**实施结果**（分支 `1.3/phase-17a-inbound-shopify`）：按下表实施，写成决策 D57（补充 D37），设计见 11 §2.5.1。与计划不同的两处（D57"实施中的细化"）：
- 17a-4 的正文护栏与事件号唯一键都**按类型**：`(provider, event_type, external_event_id)` 与 `(provider, event_type, body_sha256) WHERE replay_guard`。
  Shopify 的一次动作给几个主题同一个事件号，`orders/create` 与 `orders/updated` 的正文可以相同，跨类型的键会吞掉合法事件；因此不建 `sys_inbound_ignored`，白名单外的类型照旧不存储。
  代价：截获者能以另一个已列出的主题再送一次同一正文，主题不可信（消费者以正文判断含义）。
- 17a-5 的元数据不加到平台实体 `InboundEvent`（没有 JSON 字段类型），只经事件载荷与 `LoadInboundEvent` 给出。
- 另：外部类型的 `/` 在 Outbox 事件类型中换成 `.`（`orders/paid` → `jabiz.inbound.<提供方>.orders.paid`，平台事件类型不允许 `/`）；拒绝状态码由 `InboundRejectedException` 带出，控制器不变。

**决定（已确认，写成决策 D57，补充 D37，不取代）**

| # | 决定 |
|---|---|
| 17a-1 | **新签名方案 `body-hmac-sha256`**（core `com.jabiz.inbound`，同步纯函数）：签名头名、编码（`base64` / `hex`）与"事件号头""类型头""账户头"都写在提供方配置的 `signed-body` 下（缺省即 Shopify 的四个头名与 Base64），方案名不叫 `shopify`（平台不绑一家）。常量时间比较，多个密钥任一匹配即通过（换密钥）。签名头缺失或重复、不是合法 Base64 / hex 即 `MALFORMED` |
| 17a-2 | **没有签名的时间**：`InboundVerification` 的 `signedTime` 对这种方案为空，`sys_inbound_event.signed_time` 改为可空（迁移）；配置 `tolerance` 对它是启动错误（不能给出它做不到的保证）。消费者见到的时间只有接收时间 |
| 17a-3 | **事件号、类型取自不签名的请求头**（`signed-body` 方案专有）：格式照旧（事件号 1–255 个可见 ASCII，类型过白名单）；缺失即 400。文档与 `LoadInboundEvent` 的说明写明：**这两项不可信，只用来去重与路由**，消费者必须从已签名的正文核对内容（同 D37 第 2 条"签名不等于内容可信"）|
| 17a-4 | **重放护栏**：因为事件号不签名，截获一次请求的人可以换个事件号再送同一正文。对这种方案另加唯一键 `(provider, body_sha256)`：同一提供方的同一正文只存一次，第二次答 200 并记 `DUPLICATE`（发送方的重试本就是同一正文，行为不变）。白名单外的类型也只记哈希（不存正文），使"以别的主题重放"同样落空 |
| 17a-5 | **账户等元数据头**：提供方可列出 `metadata-headers`（至多 8 个，每个值至多 255 个可见 ASCII），按原样存进新列 `sys_inbound_event.metadata`（jsonb），事件载荷与 `LoadInboundEvent` 给出；同样标明**不签名**。不在列表中的头一概不存 |
| 17a-6 | **拒绝的状态码按提供方配置**：`reject-status`（`400` 缺省、可选 `401`）只用于签名失败（`MISSING_HEADER`、`MALFORMED`、`NO_MATCH`）；其他拒绝（大小、编码、JSON）仍是 400。正文与原因照旧不回给发送方 |
| 17a-7 | **示范与工具**：`app` 的 `application-dev.yml` 加一个 `demo-shop` 提供方（`body-hmac-sha256`、`reject-status: 401`、元数据头 `X-Shopify-Shop-Domain`），`tools/demo/inbound-demo.sh` 能为它签名；场景回放步骤 `inbound` 支持给出请求头（`headers:`）|

**不在 17a（建议移到"宿主入口"阶段，17b）**：ROADMAP 版本线表与需求的 17a 写了"公开接口的限流"。现有公开接口只读，已按客户端地址限流（15 §5、D47）。
商店前台对应用的匿名请求经商店平台的**应用代理**（App Proxy）到达：来源地址都是平台的代理，按地址的桶会把所有商店的访客挤进同一个桶；
真正的客户端地址在不签名的 `X-Forwarded-For` 中，代理请求由查询参数 `signature`（hex HMAC，签全部查询参数）认证。
所以前台的限流只能在"验签过的代理请求"这一入口上按（商店、访客键、转发的地址）做，与入口本身一起设计才有意义。

**要改的模块与类**
- core `com.jabiz.inbound`：新 `BodyHmacSignature`（实现 `InboundSignatureScheme`；`sign` 供测试与回放）、`InboundSchemes` 登记；`InboundVerification` 允许接受而无签名时间（构造检查随之放宽）。
- runtime `com.jabiz.runtime.inbound`：`InboundWebhookProperties`（`signed-body`、`metadata-headers`、`reject-status` 与校验）、`InboundWebhookChecks`（新组合的启动检查：`tolerance` 与 `signed-body` 同时出现、头名重复或非法、元数据头过多）、
  `InboundEventExtractor`（按方案从头或正文取事件号与类型）、`InboundReceiver`（`body_sha256` 去重、元数据）、`RecordInboundEvent` / `InboundEvents` / `LoadInboundEvent`（元数据，空的签名时间）、`InboundWebhookController`（按提供方的拒绝状态码）、`InboundEntities`（实体 `InboundEvent` 加 `metadata`）。
- 迁移 `db/jabiz/V46__inbound_body_hmac.sql`：`signed_time` 去掉 NOT NULL；加 `metadata jsonb`；部分唯一索引 `(provider, body_sha256) WHERE replay_guard`（`replay_guard boolean NOT NULL DEFAULT false`，只有新方案的行为真）；白名单外的哈希另存 `sys_inbound_ignored`（`provider`、`body_sha256` 唯一、`received_time`，保留策略同 `InboundEvent`）。全部只追加（`jabiz_protect_append_only`），封存照常。
- 文档：`11-ledger-events-jobs.md` §2.5、`09-decisions.md` D57、`07-quality.md`（回放步骤的 `headers`）、根 `CLAUDE.md` 入站 Webhook 一句（不新增规则，只补"不签名的头只用于去重与路由"）。

**测试清单**
- core：`BodyHmacSignatureTest`（Base64 与 hex、多密钥、篡改一字节、头缺失 / 重复 / 非法编码、常量时间比较的路径）、jqwik 性质测试（签名后必通过、任一字节变化必失败）。
- runtime 单元：`InboundWebhookPropertiesTest` / `InboundWebhookChecksTest`（新配置的每个错误）、`InboundEventExtractorTest`（从头取事件号与类型、缺失、非法）、`InboundReceiverTest`（拒绝状态码按提供方）。
- app 集成 `InboundWebhookIT` 新用例：`demo-shop` 的正确请求 → 存档、发布事件、元数据可读；签名错 → 401，大小超限 → 400；同一正文换事件号再送 → `DUPLICATE`、不再发布；白名单外的类型 → 200 且只记哈希，再以白名单内的类型送同一正文 → `DUPLICATE`；`signed_time` 为空；只追加表上没有 UPDATE / DELETE。原有 `stripe` 与 `hmac-sha256` 的用例不变。
- 场景回放：一个 `demo-shop` 场景（带 `headers:`）与快照；已有场景快照不变。
- `./gradlew check`（含 `platformCheck`、覆盖率门禁）、`StatementBudgetIT` 不变（入站不在其路径上）。

**风险**
- 不签名的事件号与账户头：靠"只用于去重与路由、内容以签名正文为准"的约定与 17a-4 的正文哈希护栏；截获请求需要攻破 TLS 或泄露日志，平台不记录正文与签名。
- 正文哈希去重会把两个字节完全相同的不同事件当成一个：只对新方案启用；同一正文的重复事件对消费者本应是幂等的（在 D57 中写明）。
- 迁移改的是 1.3 的平台表（1.3 是最新线，可以加迁移）。

**工作量**：2 天（core 0.5、runtime 与迁移 0.75、测试与示范 0.5、文档 0.25）。

**待确认的问题**
1. 方案名用中性的 `body-hmac-sha256`（缺省按 Shopify 的头名），还是直接叫 `shopify`？建议中性名。
2. 17a-4 的正文哈希护栏是否要（建议要：代价是一列与一个部分索引）。
3. "公开接口的限流"移到 17b（应用代理入口）一起做，是否同意？

### 17c 封存过的列不再存在时报告（已确认 2026-10-26，已实施，决策 D58）

**缘由**：封存为每个块记下各表封存时的列，校验按这些列重算（21 §2.1）；封存过的列被改名、删除或改类型，此前封存的每一行都会在每日校验时报告为 `MODIFIED`。
QuizBuks 的 S0 迁移正是如此（五张只追加表的 `sponsor_id` 被改名），CI 全部通过，要到部署后才会发现（应用以 S0b 的 V30 改回）。平台自己的迁移与其他应用同样没有保护。

**决定（已确认：警告、夹具放在 runtime `testFixtures`、QuizBuks 同步后改用夹具）**

| # | 决定 | 实施 |
|---|---|---|
| 17c-1 | 测试夹具 `SealedColumnsHistory` | runtime `testFixtures`：`platform(db)` / `application(db, 位置)` 逐版本执行迁移（Flyway `afterEachMigrate` 回调，一次执行），记下只追加表（判定同封存，封存自己的表除外）的列名与类型（含长度与小数位）；`check()` 给出不见了的列与表；`neverReleased(版本, 理由)` 只排除从未单独发布的版本，理由必填 |
| 17c-2 | 平台自己的测试 | `app` 的 `SealedColumnsHistoryIT`：平台 `db/jabiz` 与示范应用的迁移都没有违规（风险中担心的历史违规不存在）；另以 `it/sealed-history/*` 的迁移演示改名、删列、改小数位、删表都报告，加列与普通表的改动不报告 |
| 17c-3 | 启动检查 | `IntegrityChecks`（类别 `INTEGRITY`）比较 `IntegrityStore.sealedColumns`（各块记下的列与最早的块）与 `currentColumns`，封存过的列或表不在了即警告，写明列、块与修法 |
| 17c-4 | 警告，不阻止启动 | 迁移已在检查之前执行，拒绝启动只会停机 |
| 17c-5 | 读取成本 | 迁移 `V47__integrity_seal_columns_index.sql`：索引 `(table_name, columns, seal_no)`，跳跃查询只读不同的清单；100 万行约 2 毫秒（全表扫描约 240 毫秒），写入 21 §2.3 |
| 17c-6 | 文档 | 21 §2.1、§2.3，D58，指南 `new-business-object.md`，根 `CLAUDE.md` 审计一条 |

**测试**：`SealedColumnsHistoryIT`（6 例）、`SealedColumnsCheckIT`（改名、删列、删表的警告与改回后消失；跳跃查询与全表 `DISTINCT` 结果一致、经索引）、`IntegrityIT` 不变。

**之后**：同步到 `1.3/quizbuks` 后，QuizBuks 的 `SealedColumnsMigrationIT` 改用夹具（保留 V29 的 `neverReleased`）。

### 17b 凭外部平台签发的令牌登录、按入口放行内嵌（已确认 2026-10-27，已完成 #257，决策 D59；审查修正见 17e）

**缘由**：商店平台（Shopify）的内嵌后台由平台后台以 iframe 打开，页面经平台的脚本取得**会话令牌**（HS256 的 JWT，以应用密钥签名，约 1 分钟有效，
`iss` = `https://<店铺>/admin`、`dest` = `https://<店铺>`、`aud` = 应用的 API key、`sub` = 店员编号）。平台现在只有密码、邮件链接与 OIDC 三种登录，
SPA 的 CSP 固定为 `frame-ancestors 'none'`，外部服务只按精确主机放行；这三点都挡住内嵌应用。原定 17b 的"应用代理与店面限流"顺延为 17d（需求方 2026-10-27 同意）。

**决定（需求方 2026-10-27 确认）**

| # | 决定 |
|---|---|
| 17b-1 | 新的登录方式**外部签名令牌**：入口 `jabiz.security.entries.<名>.external-token`（提供方名），提供方 `jabiz.security.external-tokens.<名>`：签名密钥（只取自环境变量，至少 32 字节）、`audience`、签发方形式（`https://{tenant}/admin`，`tenant` 须匹配提供方的 `tenant-pattern`，如 `[a-z0-9][a-z0-9-]*\.myshopify\.com`）、`dest` 形式、时钟容差（缺省 10 秒，至多 60 秒）。接口 `POST /api/auth/external-token`：HS256 验签（常量时间）、`exp` / `nbf`、`aud`、`iss` 与 `dest` 指向同一个租户、`jti` 只用一次；通过后签发平台自己的令牌。写登录记录的流程、`SignInGuard`、D47 的限流照常 |
| 17b-2 | **身份 = 租户中的一个人**：外部主体 `(提供方, 租户, sub)` 经 `SecUserIdentity` 关联一个平台用户；入口允许注册时首次登录自动开户（无邮箱、无密码，角色只取入口接受的缺省角色）。同一个人在两个租户是两个用户。登录记录不另加租户列（实施时改：会话记下所用的身份，身份的主体即租户与人，D59 第 3 条） |
| 17b-3 | 平台步骤 **`VerifyExternalToken.of(提供方, ctx -> 令牌, 键)`**：应用的流程以它核对店员递来的会话令牌（同样的验签与声明，并要求令牌的主体就是操作人），结果（租户、sub）放进上下文；不消耗 `jti`（同一令牌可在登录后再用于一次业务调用）。规则在 core（`ExternalTokenRules`：HS256 与声明，纯计算），JSON 由 runtime 解析 |
| 17b-4 | 外部服务的 **`allowed-host-patterns`**：只允许"一个标签 + 固定后缀"（`*.myshopify.com`），照旧拒绝内网地址（实施时改：模式写在 `allowed-hosts` 中；平台原本就不按解析出的地址拒绝内网，D59 第 5 条） |
| 17b-5 | SPA 的 **`embedding`**（实施为 `embedding: <提供方名>`）：`frame-ancestors-from-tenant`（提供方名）时，页面响应按请求的租户参数（`shop`，同样的形式）写 `frame-ancestors https://{tenant} <提供方的后台地址>`；参数不合格时仍是 `'none'`。不开 CORS、不用 Cookie |
| 17b-6 | 示范与文档：`app` 的示范入口与 SPA 路径（不提具体应用）、决策 D59、设计 10 与 17、ROADMAP |

**不做**：登录时交换外部平台的访问令牌（需求方：必须时才交换，由应用的流程以外部服务调用）；店员的角色细分（应用的成员关系决定）。

### 17d 应用代理入口与店面限流（已确认 2026-10-27，已实施，决策 D60）

**缘由**：商店应用的店面组件（QuizBuks S2）跑在商户的店铺页面上，顾客匿名；店面的请求经商店平台转发（`/apps/...`）并在查询中签名。平台没有"验签之后同步运行流程"的入口。
原在 17a、17b 的"公开接口的限流"一并在此（需求方 2026-10-27 确认计划，按默认建议）。

| # | 内容 |
|---|---|
| 17d-1 | 配置 `jabiz.app-proxies.<名>`：密钥（只取自环境变量，可写两个，同 17e 的占位符检查）、租户参数与形式、顾客与访客键参数、时间窗口（缺省 90 秒，与 Shopify 自己的库相同，至多 10 分钟）；启动时一次报告全部问题 |
| 17d-2 | 接口 `GET|POST /api/proxy/{名}/{流程}`：入口过滤器挡掉未知代理（404）与其他方法（405）；验签（核心 `AppProxySignature`，以 Shopify 的库 @shopify/shopify-api 15.0.1 的算法交叉核对）、时间、租户与顾客，一切不符 401 `APP_PROXY_REFUSED`，不说明原因；以 `AppProxyCaller` 运行，答复即输出，不缓存 |
| 17d-3 | 流程用途 `appProxy(名)`（`ProcessAccess.APP_PROXY`）：只经该代理，不经流程接口与子流程；权限 `app-proxy.<名>` 由声明带上；不能要求二次验证、已验证邮箱或替代权限 |
| 17d-4 | 限流 `per-tenant`、`per-visitor`（`jabiz.process.rate-limits`），只用于代理流程；超限 429 |
| 17d-5 | 观测 `jabiz.app_proxy.refused`（标签代理名与原因）；操作记录的操作人为代理身份 |
| 17d-6 | 测试与文档：核心 `AppProxySignatureTest`（与 Shopify 的库同值、篡改、过期、格式）；`AppProxiesTest`（启动检查与绑定）；`ProcessAdmissionChecksTest`（代理的限流）；集成测试 `AppProxyIT`（签名的请求以代理调用者运行、旧密钥、`+` 与 `%2F` 的解码、带来的凭据不影响；各种不符一律 401 且流程未运行；别的代理、开放流程、未知流程、版本路径 404，PUT 405，流程接口 403；按访客与租户限流）；`ProcessAccessRulesTest`、`ProcessChecksTest`、`ProcessRateLimitsTest` 的代理分支；场景回放把代理流程的步骤当作入口；D60、10 §15.13、06 §8、07 §3 |

**不做**：示范应用中的代理流程（只在测试中声明，示范没有店面）；按地址限流时识别商店平台转发的真实顾客地址（未在开发店铺上核实是否转发，见 10 §15.13）。

### 17e 外部签名令牌的审查修正（已确认 2026-10-27，已实施，决策 D59）

**缘由**：17b 合并后的代码审查发现三处安全问题与两处行为问题，核实属实（需求方 2026-10-27 同意按建议修正）。17c 已用于 D58，17d 留给应用代理与店面限流。

| # | 问题 | 修正 |
|---|---|---|
| 17e-1 | 核对在令牌最后时刻（`exp` + 容差）之前、登记在之后时，登记前的清理会删掉第一次使用的记录，同一 `jti` 被接受两次 | `ExternalTokens.useOnce` 在最后时刻及之后即拒绝（`EXPIRED`）；清理只删过了最后时刻再加 60 秒（容差上限）的记录，各实例的时钟相差不超过它时都删不到仍可能被重放的记录 |
| 17e-2 | `VerifyExternalToken` 的 403 说出了原因（签名、过期、不属于操作人），违反 10 §15.12 | 403 一律为 "External token refused"，原因只记日志 |
| 17e-3 | 没有缺省值的占位符在环境变量缺失时原样留下，超过 32 个字符即被当作密钥 | 启动检查拒绝含 `${` 的密钥与 `audience`（"is its environment variable set?"）；文档与示范的示例改为带空缺省值 |
| 17e-4 | 登录接口把服务器故障（数据库、繁忙）也答成 401 `LOGIN_FAILED` | 只有令牌与身份的拒绝是 401，服务器故障照常 5xx（客户端以新令牌重试）；守卫的拒绝与未验证的地址仍是 403。`OidcController` 有同样的写法，不在本阶段 |
| 17e-5 | `destination-format` 带路径（如 `https://{tenant}/`）时内嵌静默失效 | 启动检查要求它是 https 源（`https://{tenant}`） |

**测试**：`ExternalTokenProvidersTest`（占位符密钥经环境绑定后被拒、目的地须为源）；`ExternalTokenIT`（最后时刻前核对、之后登记的重放被拒且只留一条记录；
各种拒绝的 403 说明相同；服务器故障为 5xx；守卫的拒绝仍是 403 `SIGN_IN_REFUSED`）。先写的测试在修正前全部失败。

### 17f 单页应用公开路由的服务器端标题与预览信息、按公开模板生成 sitemap（2026-10-27 记录，**待开发**，未确认）

**缘由**：需求方 2026-10-27 要做 QuizBuks 的公开问卷页面（`docs/quizbuks/plans/Q44-public-quiz-pages.md`，在 `1.3/quizbuks`）：
不登录也能浏览正在进行的问卷，搜索引擎与社交网络能收录、能显示预览。单页应用的 `index.html` 是静态的（`SpaFallbackFilter` 对前缀下没有扩展名的路径都返回同一份），
社交网络的预览抓取不执行脚本，看到的只有应用的固定标题；平台没有为单页应用的某条路由按数据给出 `<title>` 与 Open Graph 信息的办法，也不能按数据生成 `sitemap.xml`。
需求方决定这件事整体放在线 1.3，先记录，以后开发（当时急着做上线演练）。开工前先写本阶段的计划与决策（新决策号接 1.3 当时的最后一个）、经确认后实施。

**设想**（细节在计划中确定）：
- 单页应用（`jabiz.web.spa[i]`）声明**公开路由**：路径模式（如 `/taker/p/{publicationId}`、`/taker/explore`）→ 一个**公开模板**（设计 15，`access: public`）与参数的对应 →
  结果的列到 `<title>`、`<meta name="description">`、`og:title`、`og:description`、`og:image`、`og:url`、`<link rel="canonical">` 的映射；固定文案的路由可以不用模板、按请求语言给出。
- 返回该路由的 `index.html` 时，服务器把这些值写进 `<head>` 的固定位置（HTML 转义、按长度截断），其余原样；模板没有结果（数据已不公开、不存在）或参数不合格时返回原样的 `index.html`
  并加 `<meta name="robots" content="noindex">`；只写 `<head>`，不渲染页面内容，不引入模板引擎。
- 同一机制按公开模板生成 `sitemap.xml`（列出公开路由的全部 URL，有条数上限、超过时分页成 sitemap 索引），可与静态站点（如 QuizBuks 的 `/biz/`）已有的 sitemap 合并或互相引用；可选的根 `robots.txt`。
- 缓存随公开模板的 `cacheSeconds`；出错（模板超时等）时退回原样的 `index.html`，从不让页面打不开；观测标签只有路由名与结果（13、D16）。
- 启动检查（`PlatformCheck`）：公开路由引用的模板必须是公开模板，参数与映射的列必须存在于其参数与结果中，路径模式不与其他单页应用或接口冲突。

**测试**：插入位置、转义与截断、没有结果时 `noindex`、参数不合格、缓存、出错时退回原样、未声明的路由不变、sitemap 的上限与分页、启动检查；示范应用 `app` 中一条公开路由。

**使用者**：QuizBuks Q44b（`/taker/p/<id>` 与 `/taker/explore` 的预览信息与 sitemap）。

**17f 状态**：📝 待开发（2026-10-27 记录，计划未写、未确认）。

### 17g 单页应用入口页的部署值（已确认 2026-10-27）

**缘由**：被 Shopify 一类平台内嵌的前端要在入口页里给出它在那个平台上的应用 key（如 `<meta name="shopify-api-key">`，平台的脚本读它），只能在构建时写入。
测试环境与正式环境是那个平台上的两个应用、两个 key，而部署只构建一个镜像、几处共用，正式就会拿到测试环境的 key。平台没有让入口页随部署取值的办法。

| # | 内容 |
|---|---|
| 17g-1 | 配置 `jabiz.web.spa[i].index-values.<名>`（名为小写字母开头、至多 40 字符；值非空单行、至多 2000 字符），由 `JabizWebProperties` 与启动检查校验 |
| 17g-2 | `SpaIndexes`：启动时从静态位置读入口页，把每个 `="{{jabiz:名}}"`（标签中双引号属性的完整值，不在 `script` / `style` 的内容中）换成 HTML 转义的值；其他写法、没有值的占位与读不出的入口页是启动错误（`WEB`，只报告不抛出），没用到的值、jar 中没有入口页是告警（照原样提供） |
| 17g-3 | `SpaFallbackFilter`：有部署值的 SPA，客户端路由与直接请求入口页（Service Worker 预存它）都回渲染好的页面（与其他入口页相同的页面策略、`no-cache`；强 ETag，重新验证回 304）；文件与没有部署值的 SPA 不变 |
| 17g-4 | 测试与文档：`SpaIndexesTest`（替换与转义、各种不允许的写法含脚本与样式、未闭合、值像占位、没有值与没用到、写法错的不再报没用到、读不出、jar 中没有、从第一个有它的静态位置读、配置校验、过滤器回页面、直接请求入口页、304 与 HEAD、文件照旧）；集成测试 `MultiSpaIT`（PWA 入口页带部署值，经完整的过滤链）；设计 17 §3.2、指南 `app-spa.md`、根 `CLAUDE.md` |

**使用者**：被外部平台内嵌、入口页要给出应用 key 的应用前端。

**17g 状态**：✅ 已实施。

### 17h 文档发布到 GitHub Wiki（已确认 2026-10-28）

**缘由**：需求方 2026-10-28 要求把文档自动同步到仓库的 GitHub Wiki（公开仓库，Wikis 已开启、首页已建）。文档分布在各线的平台与应用分支上，
Wiki 只有一份；平台与应用各发布自己的一节，只发布最新的线。不改陈旧的 `main`，workflow 放在各自的线分支上（合并方向不变）。

| # | 内容 |
|---|---|
| 17h-1 | `tools/wiki/sync.mjs`：按节写页面（节名 + 路径为页面名、重名即失败）、改写相对链接（文档 → Wiki 页面，其他文件 → GitHub，代码与占位不动）、每页注明来源、超过约 400 KB 的文档在标题前分页、节的目录页、`Home` 与 `_Sidebar` 中只替换本节的块 |
| 17h-2 | `tools/wiki/publish.sh`：只有最新的线发布；克隆、同步、提交、推送，推送失败在新的 Wiki 上重做三次；Wiki 未开启或令牌无权时给出明确的错误 |
| 17h-3 | `.github/workflows/wiki.yml`：推送到 `<线>/platform` 且改了 `docs/design`、`docs/guide`、`docs/perf`、`docs/ROADMAP.md` 或脚本时，或手动运行；`GITHUB_TOKEN`，可改用 secret `WIKI_TOKEN` |
| 17h-4 | 测试 `tools/wiki/sync.test.mjs`（命名与重名、链接、代码与占位、标题、块、整节替换与删除、分页）与 `tools/test/wiki-publish.test.sh`（旧线不发布、工作分支拒绝、发布、没有变化不提交、推送被拒后重做），在 CI 的 `app-paths` 作业中运行；指南 `docs/guide/wiki.md`（含应用一节的写法） |

**使用者**：平台文档；QuizBuks 在 `1.3/quizbuks` 上以自己的 workflow 发布 `docs/quizbuks/`（同步本阶段后另一个 PR）。

**17h 状态**：✅ 已实施。

### 17m 登录页先给邮件链接、国产浏览器与内置浏览器的安装指引（已确认 2026-10-28）

**缘由**：需求方 2026-10-28：有的地区打不开 Google、Facebook、LINE（应用只能经网页与"添加到主屏幕"的 PWA 到达那里的用户），登录页要让邮箱最显眼；
那里的手机多用华为、小米、QQ、UC 的浏览器，它们不给出 `beforeinstallprompt`，16zj 因此什么都不提示；微信、QQ 的内置浏览器提示叫人用 Safari 或 Chrome 打开，
而"在浏览器打开"其实在右上角的"···"里。17i–17l 已为另一组工作预留，本阶段用 17m。不改变约束，不新增决策。

| # | 内容 |
|---|---|
| 17m-1 | `SignInForm` 的 `emailLink`：入口开启了 `email-link`（`GET /api/auth/entries/{name}` 的 `emailLink`）时，`EmailLinkForm` 在最上面（链接回到 `returnTo`），密码在"或用密码登录"之下；身份提供方照旧在最后。未开启或未要求即不显示 |
| 17m-2 | `SignInForm` 的 `userNameLabel="email"`：名字一栏写作"邮箱"（`inputmode=email`，空时"请输入电子邮箱"）；服务端照旧接受用户名或邮箱，`autocomplete=username` 不变 |
| 17m-3 | `installBrowser`（`@jabiz/client`，纯函数）与 `InstallPrompt.browser`：`wechat`、`qq-app`、`huawei`、`xiaomi`、`qq`、`uc`、`firefox`、`other`。没有事件的 Android 浏览器一律 `menu`（只有 Chrome 本身与 Samsung 仍等事件、为 `none`）；HarmonyOS（`OpenHarmony`）按 Android |
| 17m-4 | 内置浏览器加入 QQ（` QQ/`，与 QQ 浏览器的 `MQQBrowser` 区分）、微博、钉钉、支付宝与 Android WebView（`; wv)`） |
| 17m-5 | `PwaInstallGuide` 的 `situation="menu"`、`browser`：菜单按钮、"添加到桌面"（华为的"添加至"、小米 / QQ / UC 的"工具箱"）、确认三步，三语；除 Firefox 外提示开启浏览器的"桌面快捷方式"权限。横幅的 `menu` 有"查看步骤" |
| 17m-6 | 内置浏览器的横幅为警示样式；微信、QQ 写明"点右上角的'···'，再选'在浏览器打开'"；中文的通用文案不再写 Safari / Chrome |
| 17m-7 | 示范：门户入口开启 `email-link`（`JABIZ_PORTAL_EMAIL_LINK`，缺省开）、处理 `auth/email-link`，登录页用 `emailLink` 与 `userNameLabel="email"` |
| 17m-8 | 测试：`install.test.ts`（一组真实 UA：华为含 HarmonyOS NEXT、小米、QQ 浏览器、UC、vivo、Edge、Samsung、平板 Chrome、微信 X5 与 iOS、QQ、支付宝、WebView）；`install.test.tsx`（各浏览器的步骤与权限提示、微信与 QQ 的文案与警示样式、三语，axe）；`blocks.test.tsx`（邮件链接在密码之上、`to`、"邮箱"标签、入口未开启时不显示，axe）；e2e `pwa.spec.ts`（华为浏览器的菜单指引、微信的"在浏览器打开"，axe）、`portal.spec.ts` |
| 17m-9 | 文档：12"登录与账户的积木"与"安装到主屏幕"、10 §15.11、指南 `app-spa.md` |

**不做**：按语言或地区自动改变登录方式的顺序（由应用按自己的界面语言传 `emailLink`）；国产浏览器的菜单文字随版本而变，步骤写的是常见的写法，须在真机上确认（应用的上线检查）。

**17m 状态**：✅ 已实施。

### 17i 账号删除与个人信息抹除（已确认 2026-10-28，决策 D62）

**缘由**：上架 Google Play 与 App Store 要求 App 内能删除账号，并有不装 App 也能申请删除的网页（需求方 2026-10-28，QuizBuks Q49）。平台没有删除用户的途径
（登录记录等引用用户，墓碑即 `STILL_REFERENCED`），个人信息还以副本留在审计、操作摘要、登录记录、邮件等只追加表中；D5 预留的受控清除从未实施。
需求方 2026-10-28 全部按建议确认：冷静期 14 天、期间账号照常可用、保留期内的单据保留原样、另一个数据库登录作维护连接、执行后不再寄信。分两个 PR：

| # | 内容 | 阶段 |
|---|---|---|
| 17i-1 | 决策 D62；设计 10 §17、21 §2.5、04 §10；根 `CLAUDE.md` 一条 | 17i-a |
| 17i-2 | 迁移 `V49__account_erasure.sql`：`sys_erasure`、`sys_erasure_purge`、`sys_erasure_item`（只追加）、`sec_user_version.erased_at`、`sys_integrity_check.erased_count` | 17i-a |
| 17i-3 | `ACCOUNT_ERASE`（`internal()`）：停用、`erasedAt`、清空、墓碑关联 / 二次验证 / 角色 / 收件偏好、结束会话、运行应用的抹除声明、保全与保留时拒绝；事件 `jabiz.account.erased` | 17i-a |
| 17i-4 | 维护连接 `MaintenanceStorage`（`jabiz.erasure.datasource.*`）与 `ERASURE_PURGE`（事件的消费者）：在独立事务中按 10 §17.2 的范围覆盖，逐行写清除条目并以封存密钥签名，取封存锁；没有维护连接时 422 `ERASURE_PURGE_UNAVAILABLE`；每天的定时任务 `jabiz.erasure-purge` 对未清除的抹除再运行 | 17i-a |
| 17i-5 | 校验的 `ERASED`：从封存的摘要沿签名成立的清除的条目连到当前摘要的行只计数，连不上的、伪造的条目照旧 `MODIFIED` | 17i-a |
| 17i-6 | core `PersonalDataEraser`（`ErasedEntity`、`ErasureLoad`、`ErasureNotice`、`ErasureSubject`）与启动检查 `ERASURE`；示范 `CustomerPersonalData`（客户保留、名字覆盖） | 17i-a |
| 17i-7 | 测试：`ErasureIT`（全表搜索找不到个人信息、校验 `ERASED` 与篡改、伪造的条目、重复、他人后来使用的地址、退订与定时任务的再清除、法律保全、启动检查）、`ErasureWithoutMaintenanceIT`、core `ErasedEntityTest`、`ErasureEvidenceTest` | 17i-a |
| 17i-8 | 申请：入口 `account-deletion`、本人在 App 中（近期身份确认）与凭邮件确认的网页申请、冷静期 `jabiz.security.account-deletion.cooling-off`（14 天）、撤回、申请邮件、到期申请的逐项定时任务、管理员代为安排、受保护权限的持有人不能自助、申请前的提示（`notices`） | 17i-b |
| 17i-9 | 前端：`@jabiz/ui` 的账户页删除积木与网页申请页、邮件链接页；示范门户；三语；axe | 17i-b |

**已知与未做**：保留期内保留原样的单据，到期后的清除不在本阶段（到期报告列出它们）；第三方处的副本不在平台范围内；
没有维护连接的环境，抹除照常完成，清除等到配置维护连接后由每天的定时任务完成。

**17i 状态**：17i-a 已实施（#304）；17i-b 已实施：入口 `account-deletion`（`admin` 与接受 `*` 的入口不能开启），本人申请（近期二次验证或当前密码，
`Reauthentication` 与关联外部账号共用）与撤回，凭邮件链接申请（只寄往已验证的地址），管理员安排与撤回，冷静期与逐项定时任务 `jabiz.account-deletion`，
提示的确认，受保护权限的持有人被拒，没有维护连接时启动失败；清除与退订只按已验证的地址（安全复查的遗留项）。未做：申请邮件中的撤回链接（本人登录后撤回）、
Playwright 端到端（需维护连接与数据库角色，以 Vitest 与 `AccountDeletionIT` 覆盖）。

### 17n CI 不重复检查已检查过的代码（已确认 2026-10-28）

**缘由**：需求方 2026-10-28：PR 合并前已检查过，合并后却又有一批工作流与测试。应用分支的一次合并会再运行平台的全部 CI（`./gradlew check` 含应用模块约 39 分钟、
平台的前端、端到端与 compose），与应用自己的工作流、部署工作流的测试同时排队（作业等待运行器 25–37 分钟）。不改变约束，不新增决策。

| # | 内容 |
|---|---|
| 17n-1 | `ci.yml` 的推送只对 `<线>/platform` 运行；应用分支的推送不再运行（合并进来的改动已在 PR 中检查） |
| 17n-2 | 作业 `scope`：有 `.jabiz-app-paths` 的应用分支上只运行 `build-application`（应用模块的 `check`，按 settings 的自动包含求出）与 `app-paths`；平台的 `build`、`frontend`、`e2e`、`compose` 只在平台分支及其 PR 上运行（平台代码在应用分支上不可改，`app-paths` 保证） |
| 17n-3 | 平台的 `build` 只含平台模块，时限回到 30 分钟 |
| 17n-4 | 文档：17 §2、§3.3 |

**已知**：PR 检查的是 PR 与当时目标分支的合并结果；目标分支其后又合并了别的 PR 时，合并后的组合不再单独检查（分支保护可要求合并前与目标分支同步）。

**17n 状态**：✅ 已实施。

### 17o 管理员建号的邀请邮件（已确认 2026-10-29，决策 D63）

**缘由**：需求方 2026-10-29：QuizBuks 的财务负责人由管理员建号、分配角色后，在后台用"忘记密码"收不到邮件。管理员填写的邮箱不可信（D36），找回密码不寄；
没有密码又不能登录去验证邮箱，账号交不到本人手里。需求方确认：邀请链接有效期 72 小时，权限沿用建号的 `security.user.create`，给持有受保护权限的人发邀请不需要审批
（代码审查与安全复查发现这会绕过 D48 的第二位管理员，改为：建立期内照常寄出，建立期结束后对持有人拒绝、接受时再查一次，先收回权限再邀请，见 D63 第 5 条；
替换已有的密码另需 `security.user.password`）。

| # | 内容 |
|---|---|
| 17o-1 | 决策 D63；设计 10 §15.14（新）、§15.7、§16.2；根 `CLAUDE.md` 一句 |
| 17o-2 | 流程 `SEC_USER_INVITE`（`actsOn(SecUser)`）与 `SEC_USER_CREATE` 的 `invite`；邮件模板 `jabiz.auth.invitation`（令牌 `jabiz.invite`，`jabiz.security.invitation.ttl` 缺省 72 小时，三语） |
| 17o-3 | 只寄给启用、有邮箱、邮箱未验证、地址自建号后无人改过的用户（`AddressVerifiable.unchanged`，所有权链的 `addressAsCreated`）；邮件未开启即 `MAIL_DISABLED`；建立期结束后不邀请受保护权限的持有人；错误码 `INVITATION_NOT_NEEDED`、`INVITATION_ADDRESS_CHANGED`、`INVITATION_USER_DISABLED` |
| 17o-4 | 接受：`POST /api/auth/invitation/confirm`（`SPONSOR_INVITATION_ACCEPT`），与找回密码相同的设定密码、证明邮箱、结束会话、登录记录；所有权链把它算作邮件证明 |
| 17o-5 | 前端：`@jabiz/client` `acceptInvitation`，`@jabiz/ui` `MailLinkPage` 的 `invitation` 页（`InvitationPanel`），后台路由 `/auth/invitation`，示范门户与指南 `app-spa.md` 的邮件链接页；OpenAPI 快照与生成的类型 |
| 17o-6 | 测试：`InvitationIT`、`InvitationWithoutMailIT`、`CredentialChainTest`、`AuthPages.test.tsx`、`blocks.test.tsx`（axe） |

**不做**：批量邀请；邀请的撤回（新的邀请、停用账号或改地址都令旧链接失效）。

**17o 状态**：✅ 已实施。

### 17p 密码栏可显示输入的字符（需求 2026-10-29）

**缘由**：需求方 2026-10-29：平台后台与所有使用平台登录积木的应用前端，登录、注册等页面上的每个密码栏都要有按钮，以明文显示输入的密码并可再次隐藏。
只改 `@jabiz/ui` 的积木，不改变约束，不新增决策。

| # | 内容 |
|---|---|
| 17p-1 | `@jabiz/ui` 导出 `PasswordInput`（`src/auth/PasswordInput.tsx`）：输入框右端的图标按钮（`Eye` / `EyeOff`，`ghost`，只用 token）在 `password` 与 `text` 之间切换；`type="button"`、`aria-pressed`、`aria-controls`，名称在各状态相同（切换按钮的约定），可用键盘到达，有焦点环；输入框 `pr-10`；表单提交时（捕获阶段）恢复为隐藏，密码管理器看到的仍是密码栏；`autoComplete` 照旧 |
| 17p-2 | `AuthField` 的 `type="password"` 一律使用它：`SignInForm`、`SignUpForm` 与邮件链接页的 `NewPasswordFields`（新密码与确认各自一个按钮）、验证邮箱的 `PasswordStep`、邀请与找回密码、`ChangePasswordForm`；`AccountDeletion` 与 `LinkedIdentities` 对话框中的当前密码改用 `PasswordInput` |
| 17p-3 | 名称（命名空间 `auth` 的 `common.showTyped`）："Show typed characters" / "显示输入的字符" / "入力した文字を表示"，不含"密码"一词：按名称定位密码栏（Playwright 的 `getByLabel('Password')` 是子串匹配）不会同时命中按钮 |
| 17p-4 | 测试：`PasswordInput.test.tsx`（切换类型与按下状态、键盘、禁用、三语名称、登录提交后恢复隐藏、注册两栏各自切换、改密码三栏，axe 亮暗）；`AccountDeletion.test.tsx`、`LinkedIdentities.test.tsx`（对话框中可显示）；文档：12"登录与账户的积木"一句 |

**不做**：后台流程表单（`SchemaForm`）中 `format: password` 的字段不在登录、注册页上，保持原样。

**17p 状态**：✅ 已实施。

### 17q 维护连接的 URL 格式错误时给出一行启动错误（已确认 2026-10-29）

**缘由**：需求方 2026-10-29：QuizBuks staging 的 `JABIZ_ERASURE_DATASOURCE_URL` 写成了 Flyway 用的 JDBC 格式，新版本启动时在建立维护连接处抛出一大段堆栈、部署回滚。
需求方确认：平台给出一行明确的启动错误，应用的运维文档补上这三个变量。

| # | 内容 |
|---|---|
| 17q-1 | `MaintenanceStorage.urlProblem`：只接受 `r2dbc:` 开头的 URL，指出给的是 JDBC 还是别的（只说格式，不重复 URL，可能带凭据） |
| 17q-2 | 格式不对时 `erasureMaintenanceStorage` 不建立连接（清除照旧 422 `ERASURE_PURGE_UNAVAILABLE`），启动检查 `AccountDeletionChecks` 报 `ERASURE \| jabiz.erasure.datasource.url`，与其他问题一次报告；设计 10 §17.2 一句 |
| 17q-3 | 测试：`MaintenanceStorageTest`、`AccountDeletionIT` 的启动检查用例 |

**17q 状态**：✅ 已实施。

### 17r 只寄给地址的通知不在用户的邮件偏好中（已确认 2026-10-29）

**缘由**：QuizBuks 的 Q48 获客邮件（`qb.prospect`、`qb.prospect.follow-up`）寄给还不是用户的商户地址，为了让退订链接指向商家后台的退订页而声明了 `entries("sponsor")`，
结果出现在每个已注册商家的邮件偏好中（e2e `topup.spec.ts` 因此失败）。需求方确认：从偏好中去掉。平台此前没有"只寄给地址"的声明。

| # | 内容 |
|---|---|
| 17r-1 | `MailTemplate.Builder.addressesOnly()`（记录字段 `addressesOnly`，只能用于 NOTIFICATION）与 `listedAmongPreferences()`；旧的构造器照旧 |
| 17r-2 | 偏好接口不列出它；`MAIL_PREFERENCE_SET` 在会话中拒绝它（`INVALID_VALUE`，同不是通知的名字）；退订链接照旧按地址退订；`SendMail` 把它寄给用户即流程失败；启动检查不要求它的显示名 |
| 17r-3 | 设计 18 §5.6 一条、根 `CLAUDE.md` 一句；测试：`MailTemplateTest`、`MailPreferencesIT`（不列出、不能设置）、`MailIT`（按地址退订、寄给用户即失败），测试夹具 `it.prospect` |

**17r 状态**：✅ 已合并（#329）。

### 17s 列表的行操作收进一个菜单（需求 2026-10-30）

**缘由**：需求方 2026-10-30：用户（`SecUser`）列表上以用户为对象的流程有十几个（关联登录账号、分配角色、发送邀请、封禁、改邮箱……），
连同编辑、删除、历史、审计记录在操作列中排成一长串链接。需求方要求合并成一个下拉菜单。

| # | 内容 |
|---|---|
| 17s-1 | `RowActions` 改为一个菜单（`@jabiz/ui` 的 `DropdownMenu`，非模态）：流程（显示条件照旧，16 §8）、分隔、历史与审计记录（链接）、分隔、删除（`destructive`，最后）；触发按钮是"…"图标（名称"更多操作"，三语），详情中写"操作"；没有任何项时不显示 |
| 17s-2 | 确认对话框在菜单之外、由菜单项打开（只有主键的流程、删除），取消后焦点回到菜单按钮，行已不在时回到表格（照旧）；回看时点时菜单中没有流程 |
| 17s-3 | 列表上只直接显示"编辑 / 查看"；`DatasetListPage` 把历史、审计、删除交给菜单；`ChildEntityList` 与详情的流程同样在菜单中 |
| 17s-4 | 测试：`RowActions.test.tsx`（菜单、无项不显示、两种流程）、`DatasetListPage.test.tsx`（菜单的项与顺序、axe、取消后的焦点）、`EntityFormDrawer.test.tsx`；e2e 以 `support.ts` 的 `rowMenu` 打开菜单（`a11y.spec.ts` 另检查打开的菜单）；设计 12 §6 一条 |

**17s 状态**：✅ 已合并（#333）。

### 17t 列表的每行可复制主键（需求 2026-10-30）

**缘由**：需求方 2026-10-30：数据下的所有列表加一列，内容是复制的小图标，单击即把这条数据的 ID 复制到剪贴板；鼠标悬停时提示出这个 ID。

| # | 内容 |
|---|---|
| 17t-1 | `meta/idColumn.tsx`：列表的第一列"ID"（三语 `list.id`），每行 `CopyButton`（名称 `list.copyId`："Copy ID" / "复制 ID" / "ID をコピー"），值为该行的主键；不排序；`DatasetListPage` 与 `ChildEntityList` 都用它 |
| 17t-2 | `@jabiz/ui` 的 `CopyButton` 增加可选的 `tooltip`（悬停提示，缺省为名称）：提示是主键本身，读屏软件读出的名称仍是"复制 ID"，不念出一长串编号 |
| 17t-3 | 测试：`display.test.tsx`（提示与名称分开）、`DatasetListPage.test.tsx`（首列、提示、复制、不可排序）、e2e `list.spec.ts`；设计 12 §6 一条 |

**17t 状态**：✅ 已合并（随 17s，#333）。

### 17u 注册卡片中的其他注册方式（需求 2026-10-29）

**缘由**：需求方 2026-10-29（手机截图）：登录页的 Google / Facebook / LINE 在卡片里，注册页的却在卡片之外、页面最下方（应用自己把按钮放在 `SignUpForm` 之后），条款的说明也在最下方，而且写的是"其他方式登录"。

| # | 内容 |
|---|---|
| 17u-1 | `SignUpForm` 新增 `oidc`（`returnTo`、`layout`、`providers`、`start`）：身份提供方的按钮放在注册卡片里，"已有账号？登录"之下，同登录卡片；开始失败时在卡片中报错（`sign-up-error`）。不给即没有（照旧） |
| 17u-2 | `OidcButtons` 新增 `purpose`（`signIn` 缺省 / `signUp`）：注册时写"其他方式注册" / "或通过以下方式注册"（三语 `signUp.otherWays`、`signUp.orWith`）；提供方第一次登录即开户（入口允许注册时，D39），所以按钮本身不变 |
| 17u-3 | `SignUpForm` 新增 `note`：卡片底部的小字（如注册所同意的条款） |
| 17u-4 | 测试：`blocks.test.tsx`（按钮与小字在卡片中、注册的字样、开始、失败、axe；不给即没有）；设计 12 一句 |

**17u 状态**：✅ 已合并（#336）。

### 17v 通用后台用应用的名称与标志（需求 2026-10-29）

**缘由**：需求方 2026-10-29：应用的标识要集中在一处，换一份就像另一个系统（每个品牌单独部署，QuizBuks Q52）。管理后台与运营商后台是平台的通用后台，名称（`app.title`，"jabiz"）、浏览器标签与图标都是平台的，扩展无法替换。

| # | 内容 |
|---|---|
| 17v-1 | `AdminExtension.brand`（`AdminBrand`：`name` 一个或按语言、`logo`、`favicon`）：登录卡片、邮件链接页、退订页、外框左上角显示标志与名称；没有时照旧 `app.title` |
| 17v-2 | 启动时与切换语言时把名称写进浏览器标签、图标换成 `favicon`（`applyBrandHead`） |
| 17v-3 | `checkedExtension`：给了 `brand` 却没有名称即报告；`@jabiz/admin` 导出 `AdminBrand` |
| 17v-4 | 测试：`brand.test.ts`（名称按语言、标签与图标）、`registry.test.ts`、`AppLayout.test.tsx`（外框的标志与名称）、`LoginPage.test.tsx`；设计 12 §9、指南 `admin-extension.md` |

**17v 状态**：✅ 已合并（#338）。

### 17w 后台的列表可搜索、可排序（需求 2026-10-29）

**缘由**：需求方 2026-10-29：后台的列表都不能排序；系统管理中的数据与流程连查询都没有；有些列表的查询条件太少。

| # | 内容 |
|---|---|
| 17w-1 | `useLocalList`（浏览器中的整份列表：搜索、按列排序、分页；文字按语言的排序规则，数字按大小，空值总在最后，新的搜索或排序回到第一页）与 `ListSearch`（搜索框，显示"共 N 项中的 M 项"，三语） |
| 17w-2 | 数据目录（名称、ID）、流程目录（名称、ID、版本；说明也可搜索）可搜索与排序；导入目录、报表目录可搜索；导入记录、报表存档、单据可搜索与排序（缺省最新的在前） |
| 17w-3 | 系统实体的列表视图：用户的显示名与邮箱可筛选、排序；用户角色、二次验证有排序与缺省排序；待办、受保护的变更、审批限额、受控变更（生效时间）、审批请求（加上单据标识与时间列）有缺省排序；科目名称、参数的值与说明可筛选 |
| 17w-4 | 测试：`useLocalList.test.ts`、`CatalogPages.test.tsx`（搜索、排序、没有匹配、axe）；设计 12 §6 一行 |

未包括：审计（服务端分页）、会话、封存、访问审查、保留与待办页仍无排序，留待后续。

**17w 状态**：✅ 已合并（#339）。

### 17x 服务维护或重启时，页面整页说一次（需求 2026-10-30）

**缘由**：需求方 2026-10-30：QuizBuks staging 维护时，已打开的 App 钱包页每个区块各显示一次"出错了，请重试"，维护结束也不会自己恢复。
维护时反向代理（Caddy）以维护页回答一切请求（503、HTML、`Retry-After`），前端把它当作普通错误。

| # | 内容 |
|---|---|
| 17x-1 | `@jabiz/client`：`observedFetch` 记下每个请求有没有得到服务的回答：502 / 503 / 504 而非 JSON（代理自己的页面），或在线时连接失败（取消的请求与离线不算）即"服务不可用"（`serviceUnavailable`、`useServiceUnavailable`、`onServiceRestored`）；应用自己的 503（`PROCESS_BUSY`、`QUERY_TIMEOUT`）是 JSON，不算。`api` 与 `sessionFetch` 都经过它 |
| 17x-2 | 探测：按 `Retry-After`（限制在 10–300 秒；连接失败为 10 秒）以 `GET /api/auth/entries/<入口>` 探测，并发共用一次；任一请求或探测得到回答即恢复，`useServiceUnavailable` 让外围的 QueryClient 重新读取 |
| 17x-3 | `@jabiz/ui`：`ServiceUnavailableNotice`：不可关闭的警示对话框（"系统维护中"，下次检查的倒计时不是实时区域，"立即重试"），三语；`OfflineBanner` 在线时显示它（应用的 SPA 不用改），通用后台的外壳另放一个 |
| 17x-4 | 测试：`availability.test.tsx`（判定、间隔的上下限、连接失败、恢复与处理器、`api` 与 `sessionFetch`、`PROCESS_BUSY` 不算、恢复后重新读取）、`banners.test.tsx`（对话框、不可关闭、立即重试、三语、离线时让给离线提示）、e2e `maintenance.spec.ts`（打开的列表遇到维护页：整页一次、axe；恢复后立即重试即关闭、重新读取）；前端测试的公共初始化每个测试后清除该状态；设计 12 一条 |

**17x 状态**：✅ 已合并（#353）。

### 17y 入口的范围：运营商只看到自己的商户（需求 2026-10-30，决策 D64）

**缘由**：需求方 2026-10-30：QuizBuks 按语言建三个运营商，"运营商只看到自己的商户"（Q59c-2，即 Q48e）。同一入口的不同会话要看到不同的行，
审批与待办要只给所属的运营商；此前平台没有这种约束（10 §13.4）。

| # | 内容 |
|---|---|
| 17y-1 | core：`EntryScope`、`EntryScopeResolver`（`entry`、`scope`、`loads`、`resolve`）、`RequestContext.entryScope`；`SignInGuards` 在守卫之后算出值（空即拒绝），登录与刷新的会话带上它；令牌的 `scope` 声明，声明了范围的入口缺少即 401；启动检查（入口存在、至多一个、名字） |
| 17y-2 | 数据视图：`DatasetScope.withinEntryScope`（直接、经对照实体）与 `withinEntryScopeTag`；查询编译、模板、写入（经对照或标记的拒绝）、启动检查（字段、对照实体为普通表） |
| 17y-3 | 审批与待办：迁移 V51 给审批请求、决定、评估、待办与通知加 `scope_name` / `scope_value`；`ApprovalCase.scope`、`TaskSpec.scope`（缺省为创建的会话的范围）；平台的数据视图以标记约束；`/api/tasks/mine`、规则预览、决定与撤回对范围外为 404；有范围的待办只通知看得到的人 |
| 17y-4 | 流程步骤 `RequireScope.of(名, ctx -> 值[, ctx -> 名称])` |
| 17y-5 | 示范应用：入口 `warehouse`（角色 `WAREHOUSE`）、`WarehouseStaff`（迁移 V19）与 `WarehouseScope`；库存数据视图以范围约束（模板 `commerce.stock_availability` 随之），`STOCK_RECEIVE` 以 `RequireScope` 核对仓库 |
| 17y-6 | 测试：`EntryScopeCompilerTest`（三种约束的解析与 SQL、名字与值）、`SignInGuardsTest`（解析在守卫之后、空与失败即拒绝、其他入口、启动检查）、`EntryScopeIT`（登录带值、调动在刷新时生效、移出即 401、没有仓库即 403、缺少范围的令牌 401、库存的数据视图与模板、`RequireScope`、经对照的读与拒绝写、审批与待办的标记、决定 404、总部看到全部）；设计 03、10 §13.4、决策 D64；`/security-review` |

| # | 补充（需求 2026-10-30，QuizBuks Q59c-2） |
|---|---|
| 17y-7 | 经对照约束、只由流程写入（`processOnlyWrites`）的数据视图：对照只约束读取，有范围的会话的流程照常写入（流程经同一范围读到对象并以 `RequireScope` 核对）；QuizBuks 的发布、奖励等缺省数据视图因此可以按运营商约束读取，运营商的下架、作废等流程照常写入。写入路径与时态写入器核对所改版本时都不以对照拒绝。测试：`EntryScopeIT`（测试夹具 `ItEntryScopeFixtures`：普通表与只追加表各一个，插入与修改、`RequireScope` 拒绝别的仓库的、读取受限） |

**17y 状态**：✅ 17y-1 至 17y-6 完成（#359）；17y-7 ✅ 已合并（#360）。

### 17z 公开计数器：匿名访客的浏览与点击（需求 2026-10-31，决策 D65）

**缘由**：QuizBuks 的商户主页与分享页是公开页面，访客大多没有登录；需求方要按日统计主页浏览与商品链接点击（Q60c），并选择连匿名访客一起计（2026-10-31）。
D17 下匿名不能写任何东西（15 §10）。

| # | 内容 |
|---|---|
| 17z-1 | core：`PublicCounter`（名字、`keys(公开视图, 字段)`、`zone`）；启动检查 `PublicCounterCheck`（名字、重复、视图公开、字段在白名单且类型合适） |
| 17z-2 | runtime：`POST /api/public/counters/{计数器}/{键}`（`PublicAccessWebFilter` 只为它放行 `POST`）；键按公开视图判定并记住；每访客每天一次（地址与 `User-Agent` 的摘要，只在内存中）；内存累加、定时与停止时写入 `sys_public_counter_day`（迁移 V52）；平台实体与数据视图 `PublicCounterDay`（`public-counter.read`）；观测 `jabiz.public.counter` |
| 17z-3 | 前端：`@jabiz/client` 的 `countPublic`（`sendBeacon`，退而 `fetch` + `keepalive`，失败忽略） |
| 17z-4 | 示范与测试：`app` 的 `commerce.product-view`；`PublicCounterTest`、`PublicCountersTest`、`PublicCounterIT`、`PlatformCheckIT`、`countPublic` 的单元测试；15 §10、决策 D65；`/security-review` |

| 17z-5 | 所有人：`PublicCounter.owner(字段)`（白名单内的文本、代码或标识字段），计数时与可见性一同读出并存入 `owner_key`（迁移 V53）；平台实体的 `ownerKey`；应用以 `fromContext("ownerKey", …)` 的数据视图给每个所有人自己的计数（D65 第 7 条）。测试：`PublicCounterTest`、`PublicCountersTest`、`PublicCounterIT`（每个所有人只读到自己的键） |

| 17z-6 | 随账号删除：`PublicCounter.ownerIsUser()`（须有 `owner`）；`ACCOUNT_ERASE` 在同一事务中删除这些计数器里所有人是该用户的行，`PublicCounters.forgetOwner` 丢弃内存中未写入的（D65 第 8 条）。测试：`PublicCounterTest`、`PublicCountersTest`、`ErasureIT`（该用户的计数删除，别的所有人与不随账号删除的计数器保留） |

**17z 状态**：✅ 17z-1 至 17z-5 完成（#377、#379）；17z-6 ✅ 已合并（#388）。

### 17za 注册前的应用检查与登录后加入另一个入口（需求 2026-10-31，决策 D66）

**缘由**：已有账号、已登录且邮箱已验证的用户，要得到另一个入口的注册角色只能再注册一次并点开"您已有账号"邮件的链接；应用也无法在给出注册角色之前拒绝
（被封禁客户的账号经邮件链接仍能重新得到门户的角色），更不能只对某一条途径另有要求（10 §15.15）。

| # | 内容 |
|---|---|
| 17za-1 | core：`SignUpGuard`（`loads`、`check`）、`SignUpAttempt`（入口、`Path`、用户编号、邮箱、`emailVerified`、时间、预读）、`SignUpDecision`（`ALLOW`、`refuse(原因码)`）；错误码 `SIGN_UP_REFUSED`（403）与三种语言的消息 |
| 17za-2 | runtime：`SignUpGuards`（预读同 `SignInGuards`，新账号不读；失败即拒绝；缺少文字的原因改用 `refused`；启动检查）、平台步骤 `SignUpGuardStep`、`SignUpRefusedException`（问题带 `reason`）；注册（查地址之前、没有用户）、邮件加入、邮件登录链接开户、提供方开户、外部令牌开户都在写入之前问守卫；OIDC 与外部令牌的登录接口保留 403 |
| 17za-3 | 登录后加入：`POST /api/auth/account/entries/{entry}/join`（流程 `SEC_ACCOUNT_ENTRY_JOIN`，已验证的邮箱，不存在与不开放注册同为 404，按用户限流），与邮件加入共用 `addRoles`；受保护的注册角色照旧 422 |
| 17za-4 | 前端：`@jabiz/client` 的 `joinEntry`；OpenAPI 快照与生成的类型 |
| 17za-5 | 示范与测试：`app` 的 `PortalSignUpGuard`（被封禁客户的账号不能加入门户，原因 `commerce.customer-blocked`）；`SignUpGuardTypesTest`、`SignUpGuardsTest`、`SignUpGuardIT`、`PortalIT`、`account.test.tsx`；10 §15.15、决策 D66 |

**17za 状态**：✅ 完成（#389）。

### 17zb 一个实体按几个用户字段抹除（需求 2026-11-01，决策 D62 第 8 条）

**缘由**：QuizBuks 抹除答题者时，邀请表与店员表中他的行由另一个字段指向他（邀请的认领人、店员本人），而商户的抹除已按发出人、商户声明了这两张表；平台只许一个实体声明一次，清除也只认最后一条声明的行，前一条的审计记录不被遮蔽。

| # | 内容 |
|---|---|
| 17zb | 同一实体可按不同的用户字段声明几次（启动检查改为同一实体、同一用户字段只一次）；`ACCOUNT_ERASE` 同一行只写一次（有 `delete` 即删除，否则清空各条的字段）；`ERASURE_PURGE` 对一张表一条语句（每列只在声明它的声明找到该行时覆盖），审计与单据按找到该行的声明处理，清除条目的签名顺序与数据库的返回顺序无关。测试：`AccountErasureTest`、`ErasureEvidenceTest`、`ErasureIT`（两个用户字段与两者都找到的行：个人信息与审计都不留，另一声明的字段保留，封存仍可校验；同一用户字段两次是启动错误） |
| 17zb-2 | 抹除删除的普通表行在清除时已不在表中：按审计记录中声明的用户字段曾是该用户编号（插入、删除或改动该字段的记录）找到，其审计照样遮蔽（17i 起的缺口，测试 QuizBuks Q71 时发现；Q70 商户删除的普通表也受益）。测试：`ErasureIT`（抹除时删除的行，其审计中的个人值不留；没有修复时失败） |

**17zb 状态**：✅ 17zb 完成（#392）；17zb-2 ✅ 已合并（#394）。

### 17zc 列表的卡片模式：手机上的 `DataTable`（需求 2026-11-02，QuizBuks 第三项）

**缘由**：需求方 2026-11-02（QuizBuks，`docs/quizbuks/05-console-requests.md` 第三项）："商户的所有列表页面增加 Card 模式，这样在手机显示比较友好。"
`@jabiz/ui` 的 `DataTable`（TanStack Table，服务端分页、排序、筛选）没有响应式行为：手机上横向滚动，列多的列表（交易、发布、审计）难用。
界面组件只在平台一处（决策 D34），所以先在平台给 `DataTable` 加卡片模式，应用（QuizBuks 的 11 个列表页、门户）只给列加标注。

| # | 内容 |
|---|---|
| 17zc-1 | **列的卡片标注** `ColumnMeta.card`：`'title'`（卡片标题，一列）、`'subtitle'`、`'badge'`（标题旁的徽章行）、`'actions'`（卡片底部的按钮；缺省取 `pinned: 'right'` 的列）、`'hidden'`（卡片不显示，如编号）；其余列按"标签：值"排成 `DescriptionList`（标签即列头的文字，`header` 是函数时取其渲染结果；`layout="horizontal"`）。没有任何列标注即照旧只有表格。`renderCard?: (row) => ReactNode` 可整张自定义。卡片是 `<ul>` / `<li data-slot="data-table-card">`，`rowProps` 的属性（`data-testid`、`data-state`、`className`）照样加到卡片上（类型放宽为 `HTMLAttributes<HTMLElement>`）；`renderExpanded` 在卡片上是"展开 / 收起"按钮与其下的内容；加载为三张骨架卡，空与 `stale`（`inert`、变淡）同表格 |
| 17zc-2 | **显示方式**：有卡片标注时在表格右上角给 `SegmentedControl`"表格 / 卡片"（图标 + 文字，`aria-label`"显示方式"）；缺省 `'auto'`：窄于 `md`（768px，新钩子 `useMediaQuery`，SSR 与测试安全）为卡片、否则表格；用户的选择按 `storageKey` 记在 `localStorage`（`jabiz.data-table.view.<storageKey>`，没有 `storageKey` 即不记）；也可受控（`view` / `onViewChange`）。切换不重新读取数据 |
| 17zc-3 | **卡片模式下的排序与筛选**：有 `onSortingChange` 时卡片列表上方给一个 `Select`"排序"（可排序的列 × 升 / 降，"名称 ↑"），同一个 `sorting` 状态；列头里的筛选控件（`column.setFilterValue`）只在表格里有，筛选照既有做法放 `FilterBar`（设计 12 §6 写明）；分页器两种方式共用 |
| 17zc-4 | 文案三语（`dataTable.view*`、`sortBy`、`sortAscending` 等已有的复用）；`index.ts` 导出类型；设计 12 §6（卡片模式与标注）、§11（卡片列表的角色与名称）各一段；`docs/guide/app-spa.md` 一行（应用的列表怎样给标注） |
| 17zc-5 | **平台自己的列表**：`DatasetListPage`（元数据生成的列表）给标注——实体的显示字段（`eb.display`，没有即第一列）为标题，编号列 `hidden`，操作列 `actions`，`storageKey` 为数据视图编号：所有元数据列表在手机上自动成卡片；审计、单据等以展开行为主的页面暂不标注（照旧表格）。示范门户（`backend/app/portal` 的 `OrdersPage`）给标注作为应用的示例 |
| 17zc-6 | 测试：`data-table.test.tsx`（切换与记忆、按宽度的缺省（`matchMedia` 桩）、卡片的标题 / 徽章 / 标签值 / 隐藏 / 操作、`rowProps` 到卡片、排序下拉调用 `onSortingChange`、卡片上的展开、加载 / 空 / `stale`、两种方式都过 axe）；`DatasetListPage` 的卡片测试；门户 `OrdersPage` 的测试；e2e：后台 `a11y.spec.ts` 以手机视口打开一个列表（卡片）过 axe |

未包括：虚拟滚动、卡片的多选、拖拽排序。**估计 2 天**（17zc-1–3 一天，17zc-4–6 一天）。
**风险**：按 `role="row"` 计数的既有测试在桌面不受影响（缺省表格）；QuizBuks e2e 的 `dataRows` 辅助在桌面视口照旧；窄屏自动成卡片后，手机上既有的 e2e（App 为手机视口，但 App 不用 `DataTable`）不受影响。

**需要确认**：（1）缺省按宽度自动（窄于 `md` 为卡片），切换按钮在所有宽度都显示；（2）卡片模式的排序用下拉，筛选只经 `FilterBar`；（3）元数据列表的标题取显示字段；（4）编号 17zc，分支 `1.3/phase-17zc-data-table-cards`。合入后 QuizBuks 一侧为 Q80（11 个列表页给标注，1.5 天）。

**17zc 状态**：需求方 2026-11-02 确认；✅ 已合并（#418）。实施：`data-table.tsx`（`meta.card`、`cards` / `view` / `onViewChange` / `storageKey` / `renderCard`、卡片模式的排序下拉、两种方式共用的 `Pager`，`useIsMobile` 给按宽度的缺省）、文案三语、`DatasetListPage` 与门户 `OrdersPage` 的标注、`data-table.test.tsx` 的卡片测试、`DatasetListPage` 与门户的测试、`a11y.spec.ts` 的手机视口、设计 12 §6 / §11、`app-spa.md`。

### 17zd 保留期按字段的值：单据按版式（需求 2026-11-02，QuizBuks Q77；决策 D70）

**缘由**：保留期按实体、一个实体一个策略；QuizBuks 为收据把 `DocumentRun` 保留 10 年，答题者的证书因而在删除账号后仍保留在单据存档中（Q77 计划 §10 第 10 条）。

| # | 内容 |
|---|---|
| 17zd | core `RetentionPolicy.only(字段, 值…)`、`covers`；`RetentionPolicies.covering` 按记录的值选用策略，删除拦截（与账号抹除对单据的清除）随之；启动检查：同一实体的几个策略须都以 `only` 覆盖同一字段、值不重叠，字段须已声明且不可变；到期报告每个策略一行并给出范围（OpenAPI 加 `onlyField` / `onlyValues`），通用后台的保留期页显示范围。测试：`RetentionPolicyTest`、`RetentionChecksTest`、`RetentionIT`（`app` 的夹具按版式声明：发票 10 年、通知 1 年、其他版式不保留，删除拦截与到期报告各自计算）、`RetentionPage.test.tsx` |

**17zd 状态**：✅ 已合并（#422）。

### 17ze 应用按地址改变页面所示的环境（需求 2026-11-02，QuizBuks）

**缘由**：QuizBuks 上线前，正式域名暂时由 staging 的应用回答（为通过 Google AdSense 的审核），页面上的测试系统横条（16zd）与 `[STAGING]` 标题前缀会让审核判为未完成的网站。
横条由服务器的 `jabiz.web.environment` 决定，`AppShell`、`AuthFrame` 自己读它，应用改不了。

| # | 内容 |
|---|---|
| 17ze | `@jabiz/client` 的 `configureClient({ environment })`（类型 `EnvironmentOverride`：服务器的环境与页面的主机 → 要显示的环境或空）：`useEnvironment()` 给出改写后的值，横条、标题前缀、`AppShell` 与 `AuthFrame` 都随之；返回空或抛出即照服务器所说；随时设置或撤去即时生效、不再问服务器。服务器与通用后台不变。示范：门户 `src/environment.ts`（构建变量 `VITE_PORTAL_PUBLIC_HOST`，示范中不设）。测试：`environment.test.tsx`（改写、返回空、抛出、即时生效、`setEnvironment` 也经改写）、`app-shell.test.tsx`、`environment-banner.test.tsx`（标题随之）、门户 `environment.test.ts` |

**17ze 状态**：✅ 已合并（#425）。

### 17k 推送通知（需求 2026-10-28，QuizBuks Q49；确认 2026-11-01，决策 D69）

**缘由**：答题者 App 要以推送告诉用户新问卷、中奖与审核结果；App Store 不收"只是网站外壳"的 App（审核指南 4.2）。需求方确认：Android 与浏览器用 Web Push，偏好按模板。分 17k-a（Web Push）与 17k-b（APNs）。

| # | 内容 | PR |
|---|---|---|
| 17k-1 | core `PushTemplate`；runtime `SendPush`（事件 `jabiz.push.queued`）、消费者 `PUSH_DELIVER`、`DeliverPush`（偏好、入口、会话、语言、链接）；`PushTemplates`、启动检查 `PUSH`；错误码 `PUSH_DISABLED`、`PUSH_SUBSCRIPTION_INVALID`、`PUSH_PARAM_SECRET` | 17k-a |
| 17k-2 | `WebPushCrypto`（RFC 8291 `aes128gcm`，以 RFC 的例子测试）、`WebPushSender`（VAPID、只限允许的推送服务、5 秒、404 / 410 即删除设备）、`PushProperties`（`jabiz.push.*`） | 17k-a |
| 17k-3 | 设备与偏好：迁移 `V56__push.sql`（`sec_user_device`、`sec_user_push_preference_version`）、实体 `SecUserDevice` / `SecUserPushPreference`、流程 `SEC_DEVICE_REGISTER` / `SEC_DEVICE_REMOVE` / `SEC_PUSH_PREFERENCE_SET`、接口 `/api/auth/account/push/**`；设备随会话；`ACCOUNT_ERASE` 删除设备与偏好 | 17k-a |
| 17k-4 | 前端：Service Worker 显示通知与点按打开页面（只开本站）；`@jabiz/client` 的 `enablePush` / `disablePush` / `pushEnabledHere` / `pushSettings` / `setPushPreference`；`@jabiz/ui` 的 `PushPreferences`；OpenAPI 快照与类型 | 17k-a |
| 17k-5 | 示范：发货时推送 `commerce.order-shipped`（门户的用户，链接到订单）；测试 `WebPushCryptoTest`、`PushPropertiesTest`、`PushIT`（测试推送服务：加密、签名、语言、链接、偏好、入口、回滚、410、退出、抹除、不允许的端点与坏的密钥、换账号）、`worker.test.ts`、`push.test.ts`、`PushPreferences.test.tsx`；测试夹具 `TestPushService` | 17k-a |
| 17k-6 | 文档：决策 D69、18 §5.7、根 `CLAUDE.md` | 17k-a |
| 17k-7 | `PushProperties.Apns`（`jabiz.push.apns.*`：团队、密钥、bundle ID、环境；启动检查）、`ApnsSender`（ES256 的提供方令牌共用、每 40 分钟换一次、被拒满 20 分钟才重签；HTTP/2；只有 410 删除设备，`BadDeviceToken` 记警告；`apns-collapse-id`）、`DeliverPush` 的 Apple 提醒负载（至多 4096 字节）；登记 `kind: apns`（十六进制令牌）；设置的 `apns` | 17k-b |
| 17k-8 | 前端：`configureClient({ nativePush })`（iOS 外壳交出设备令牌），`enablePush` / `disablePush` / `pushEnabledHere` / `PushPreferences` 经它工作；OpenAPI 快照与类型；指南 `app-spa.md` 6a | 17k-b |
| 17k-9 | 测试：测试夹具 `TestApnsService`（本地的 APNs：验证提供方令牌、按令牌回答）、`ApnsSenderTest`、`PushPropertiesTest`、`DeliverPushTest`、`PushIT`（iPhone 的令牌收到 Apple 的提醒、不是令牌的拒绝、410 即删除）、`push.test.ts`、`PushPreferences.test.tsx`；文档 D69 第 6 条、18 §5.7、根 `CLAUDE.md` | 17k-b |

**17k 状态**：17k-a ✅ 已合并（#408）；17k-b ✅ 已合并（#413）。

### 17j Sign in with Apple（需求 2026-10-28，QuizBuks Q49；确认 2026-11-01，决策 D67；即推后的 16f-2）

**缘由**：App Store 要求提供第三方登录的 App 也提供 Apple 登录（审核指南 4.8），App 内删除的账号要撤销 Apple 的授权（5.1.1(v)）。需求方确认：App 与商户后台两个入口都提供，撤销在本阶段。
分两个 PR：17j-a 登录，17j-b 撤销。

| # | 内容 | PR |
|---|---|---|
| 17j-1 | `kind: apple`：缺省 issuer 与范围、`apple.team-id` / `key-id` / `private-key` / `form-post-uri` 与启动检查（不用 `client-secret`）；`AppleClientSecret`（ES256、1 小时、缓存）、`client_secret_post`、不带 PKCE | 17j-a |
| 17j-2 | `POST /api/auth/oidc/{id}/form-post`：按 state 找到该提供方尚未使用的一轮（不消费），303 转到该轮入口的回调（`state`、`code` 或 `error`），限流 `OIDC_FORM_POST`；迁移 `V54__oidc_provided_name.sql`（`sec_oidc_state_name`，用完即删），首次授权的姓名作开户的显示名 | 17j-a |
| 17j-3 | 前端：`OidcButtons` 的 Apple 标志与 Apple 规定的标题（三语）；OpenAPI 快照与生成的类型 | 17j-a |
| 17j-4 | 测试：`OidcProvidersTest`（检查）、`OidcClientTest`（签出的密钥、表单、无 PKCE、刷新令牌）、`AppleClientSecretTest`（签名、重签、私钥的写法、姓名的组成）、集成测试 `OidcAppleIT`（隐藏邮箱开户并以首次的姓名为显示名、再次登录、取消、未知或别的提供方的 state、非 Apple 提供方 404）、`blocks.test.tsx`（Apple 按钮，axe）；测试夹具 `TestOidcProvider.asApple` | 17j-a |
| 17j-5 | 文档：决策 D67、10 §12、根 `CLAUDE.md` 单点登录一条 | 17j-a |
| 17j-6 | 刷新令牌密封保存（`SEC_IDENTITY_TOKEN_KEEP`、实体 `SecIdentityToken`、迁移 `V55__identity_token.sql`、没有密封密钥即启动报错）；定时任务 `jabiz.identity-token-revocation` 找出关联已不在的令牌，`SEC_IDENTITY_TOKEN_REVOKE` 经提供方客户端调用 `revocation_endpoint`（重试的间隔倍增、至多 12 次）；同一 Apple 账号的新关联取代旧令牌；放弃后给管理员登记待办；测试 `IdentityTokensTest`、`OidcClientTest`、`OidcAppleIT`（密封保存、审计与操作记录中没有、关联在时不撤销、抹除后撤销并删除、本人解除后撤销、拒绝后按间隔重试、再次登录换令牌、新关联取代旧令牌不撤销、12 次后登记待办并不再尝试）；10 §12 | 17j-b |

**17j 状态**：✅ 完成（17j-a #401，17j-b #402）。

### 17l 原生 App 的接入（需求 2026-10-28，QuizBuks Q49；确认 2026-11-01，决策 D68）

**缘由**：答题者 App 以原生外壳上架（Q49b TWA、Q49c Capacitor）。Google 拒绝在嵌入的网页视图中登录，第三方登录要在系统浏览器中进行再回到 App；邮件中的链接要直接打开 App，
需要域名根上的关联文件（此前由 QuizBuks 以 Caddy 与脚本提供）；外壳中的网页不是 standalone，安装提示会请已经装了 App 的人"添加到主屏幕"。

| # | 内容 |
|---|---|
| 17l-1 | `@jabiz/client`：`configureClient({ openAuthorization })`（缺省页面自己跳转），`startProviderSignIn` 与 `startIdentityLink` 经它打开提供方的页面，回调照旧是入口的 `login/oidc`（binder 不变） |
| 17l-2 | `configureClient({ nativeShell })` 与 `nativeShell()`：外壳中安装的判断视同已安装，安装提示与指引不出现 |
| 17l-3 | `jabiz.web.native-apps[i]`（`path`、`ios`、`android[j].package-name` / `.fingerprints`）：`NativeAppAssociations` 提供 `/.well-known/apple-app-site-association`（只开该 SPA 的路径）与 `/.well-known/assetlinks.json`；公开（凭据不看）、JSON、一小时缓存、`GET` 与 `HEAD`；过滤器而不是接口（不在 OpenAPI 中），没有 App 时请求往下走（静态文件或 404）；SPA 的路由不应答它们；`SpaConfigCheck` 检查；外壳打不开页面时忘掉这一轮的 binder |
| 17l-4 | 测试：`NativeAppAssociationsTest`（两个文件、404、不归 SPA、全部格式问题）、`MultiSpaIT`（经完整的过滤链：公开、JSON、缓存、无页面策略、带过期令牌也 200）、`oidc.test.ts`（外壳打开页面、关联同样、外壳失败即失败）、`install.test.ts`（外壳中视同已安装） |
| 17l-5 | 文档：决策 D68、12 §4、17 §3.2、指南 `app-spa.md` 6a、根 `CLAUDE.md` |

**17l 状态**：✅ 已合并（#405）。

### 17zf 通行密钥（Passkey / WebAuthn）：快捷登录与二次验证（需求 2026-11-03，确认 2026-11-03，决策 D71）

**缘由**：需求方 2026-11-03：中国大陆等地打不开 Google，短信与微信登录要资质；账号的底座只能是邮箱（D54 邮件链接、密码、TOTP）。通行密钥免资质、零成本、防钓鱼，
适合作**已有账号的快捷登录与二次验证**；微信等内置浏览器与无谷歌服务的安卓机支持不全，所以只作附加凭据。需求方确认：通行密钥登录算作两个因素、后台也可以用、
没有密码的用户先经邮件确认再绑定。17zf-a 后端，17zf-b 前端与示范。

| # | 内容 | PR |
|---|---|---|
| 17zf-1 | 配置 `jabiz.security.passkeys.*`（`rp-id`、`rp-name`、`origins`、`challenge-ttl`、`max-per-user`）与入口的 `passkeys`；启动检查 `SECURITY`（入口开启而未配置、来源不是 https（`localhost` 除外）、RP ID 不是来源的主机或其上级域名） | 17zf-a |
| 17zf-2 | 迁移 `V57__passkeys.sql`：`sec_user_passkey`（普通表，只经流程写入）、`sec_passkey_challenge`（一次性，用完即删，开始新的一轮时删去过期的）；实体 `SecUserPasskey`（公钥敏感）；`PasskeyVerifier`（webauthn4j，attestation 不验证，ES256 / RS256 / EdDSA，要求用户验证） | 17zf-a |
| 17zf-3 | 登录：`POST /api/auth/passkey/options`、`POST /api/auth/passkey`，流程 `SPONSOR_PASSKEY_SIGN_IN`（因素 `PASSKEY`，算作两个因素：访问令牌带 `mfa_at`）；限流 `PASSKEY`；无效的断言不写登录记录、不计失败 | 17zf-a |
| 17zf-4 | 第二步与 step-up：`MFA_REQUIRED` 的挑战下以通行密钥完成（`/api/auth/challenge/passkey/**`），`MFA_ENROLLMENT_REQUIRED` 下可绑定通行密钥代替 TOTP；`/api/auth/step-up/passkey/**`；有通行密钥即算"已设置二次验证" | 17zf-a |
| 17zf-5 | 本人管理：`/api/auth/account/passkeys/**`（列出、绑定须近期二次验证或当前密码或邮件确认、改名、删除），流程 `SEC_PASSKEY_REGISTER` / `_RENAME` / `_REMOVE`、邮件 `jabiz.auth.passkey-confirm`（确认链接）与 `jabiz.auth.passkey-added`（已添加的通知）；管理员 `SEC_PASSKEY_REMOVE_ADMIN`（`security.user.mfa-reset`，管理级二次验证）；`ACCOUNT_ERASE` 删除通行密钥 | 17zf-a |
| 17zf-6 | 测试：`PasskeyPropertiesTest`、`PasskeyVerifierTest`、`PasskeyIT`（测试夹具 `TestAuthenticator` 经真实接口）、`ErasureIT`、OpenAPI 快照 | 17zf-a |
| 17zf-7 | 文档：决策 D71、10 §15.16、根 `CLAUDE.md` | 17zf-a |
| 17zf-8 | `@jabiz/client`（`passkeySupport`、`signInWithPasskey`、`addPasskey` 等）、`@jabiz/ui`（`SignInForm` 的 `passkey`、积木 `Passkeys`、第二步与 step-up 的通行密钥）、通用后台账户页、`MailLinkPage` 的 `passkey-confirm`、Apple 关联文件的 `webcredentials`（配置了通行密钥时自动列出 iOS App）、示范门户（`JABIZ_PORTAL_PASSKEYS`，`JABIZ_PASSKEYS_RP_ID` / `_ORIGINS`）、e2e `passkey.spec.ts`（Chromium 虚拟认证器） | 17zf-b |

**不做**：只凭通行密钥开户；验证厂商证明（attestation）；Capacitor 的 Android 原生外壳（TWA 即 Chrome，照常可用）。

**17zf 状态**：17zf-a ✅ 已合并（#441）；17zf-b ✅ 已合并（#448）。

### 17zg 只改文档或前端内容的拉取请求不跑后端检查（需求 2026-11-04，QuizBuks Q95）

**缘由**：需求方 2026-11-04：只改招商网站的 PR 也要等四五十分钟的 `build-application`。

| # | 内容 |
|---|---|
| 17zg-1 | `tools/ci-backend-scope.sh`：读改动的路径，全部在 `docs/**` 下或匹配 `.jabiz-ci-no-backend`（写法同 `.jabiz-app-paths`）时输出 `false`；空列表与其他一律 `true` |
| 17zg-2 | `ci.yml`：`scope` 作业输出 `backend`（拉取请求按合并提交的两个父提交比较；推送与手动运行总是 `true`），`build` 与 `build-application` 以它为条件；测试 `tools/test/ci-backend-scope.test.sh` 在 `app-paths` 作业中运行 |
| 17zg-3 | 文档：17 §2、根 `CLAUDE.md` §8 |

**17zg 状态**：✅ 已合并（#451）。

### 17zh 邮件文字与信纸的在线定制（需求 2026-11-05，QuizBuks 首次上线 P2 / Q107、规格 F-C8 与 F-C9；决策 D72）

**缘由**：需求方 2026-11-05：系统发出的所有邮件都要能在后台修改文字（按模版与语言）并共用一张信纸，不改程序、不重新部署；验证邮箱、找回密码、链接登录与安全通知改了须另一位管理员批准，
普通通知改了即时生效。三个拉取请求：a 文字与规则，b 信纸，c 通用后台的页面。

| # | 内容 | PR |
|---|---|---|
| 17zh-1 | core `MailTextRules`（一次报告全部问题，错误码 `MAIL_TEXT_*` 三语）：声明过的占位符、必须保留的参数 / 令牌 / 退订链接、令牌与登录链接与退订链接只在以 `{baseUrl}` / `{entryUrl…}` 开头的链接目标中、链接只许 http(s) / mailto / 相对且绝对链接只到本站或 `jabiz.mail.texts.allowed-link-hosts`、无图片、无原始 HTML、标题一行、长度按 `jabiz.mail.texts.max-subject-length`（300，取代 `MailRenderer.MAX_SUBJECT`）与 `max-body-length`（20000）；启动检查对缺省文字用同一套规则；`MailTemplate.sample(…)`、`.protectedText()` | 17zh-a |
| 17zh-2 | 迁移 `V60__mail_texts.sql`：时态实体 `MailText`（`sys_mail_text_version`），`sys_mail_attempt` / `sys_notification` / `sys_document_delivery` 加列 `text_version_no`，`sys_mail_message` 加列 `rendered_*`（测试信） | 17zh-a |
| 17zh-3 | 流程 `MAIL_TEXT_SAVE`（普通类即时生效，安全类 422 `MAIL_TEXT_NEEDS_APPROVAL`）、`MAIL_TEXT_RESET`、`MAIL_TEXT_TEST_SEND`（只寄给本人、`[TEST]`、不生成令牌、缺省每人每小时 10 次）；命名锁与 `baseVersionNo`（409）；权限 `mail.text.read` / `mail.text.write`；受控变更目标 `MailText`（`MailTextControlTarget`，提出与发布要求二次验证）；守卫 `MailTextGuard`；`GET /api/mail/texts`、`POST /api/mail/texts/preview`（不写记录） | 17zh-a |
| 17zh-4 | 发信时取生效的文字（`MailTexts`），失效的覆盖退回缺省并告警（观测 `jabiz.mail.text.fallback`，启动检查 `MAIL` 告警）；待办通知（`jabiz.task-notification`）与单据邮件（`jabiz.document-mail`）经同一处取文字 | 17zh-a |
| 17zh-5 | 测试：`MailTextRulesTest`、`MailChecksTest`、`MailTextIT`；OpenAPI 快照；文档 D72、18 §5.6、22 §5、根 `CLAUDE.md`；示范 `commerce.order-shipped` 的示例值 | 17zh-a |
| 17zh-6 | 信纸：core `MailLayout`、`MailLayoutRules`（显示名与替代文字一行、标志只用本站图片、页脚只用 `{baseUrl}` / `{entryUrl.<入口>}` 且照文字的链接规则；错误码 `MAIL_LAYOUT_*`）、`MailRenderer.wrap` / `plain`；迁移 `V61__mail_layouts.sql`（时态实体 `MailLayout`，三张投递表加列 `layout_version_no`，两张表的唯一索引挡住并发的首次写入）；缺省值 `jabiz.mail.layout.<语言>.*`（示范 `app` 三语）；修改只经受控变更 `MailLayout`（`MailLayoutControlTarget`、守卫 `MailLayoutGuard`），`MAIL_LAYOUT_RESET`、`MAIL_LAYOUT_TEST_SEND`（缺省每人每小时 10 次）；`GET /api/mail/layouts`、`POST /api/mail/layouts/preview`；模版邮件、待办通知、单据邮件、预览与测试信都放在信纸上并记版本；启动检查（缺省值不合格即错误，存的不合格告警）；17zh-a 安全审查的跟进 F5（按写入的流程判定是否经审批）与 F6b（只有平台的测试信按已渲染内容发出）；测试 `MailLayoutRulesTest`、`MailRendererTest`、`MailLayoutIT`、`MailTextIT`；文档 D72 第 6、7 条、18 §5.6、根 `CLAUDE.md` | 17zh-b |
| 17zh-7 | 通用后台的"邮件模版"（`/mail/texts`：每个模版一行，类别、是否须审批、各语言状态含"待审批"，窄屏卡片）与编辑器（`/mail/texts/edit`：按语言的页签、占位符点选插入、必须保留的项缺了标红、防抖预览于无脚本的沙箱 `iframe`、测试发送、恢复默认（页内确认）、普通类保存（`baseVersionNo`，409 提示重新读取，400 的问题按字段显示）、安全类提出修改（受控变更 `MailText`，step-up）、待审批的变更与提出人、链到受控变更列表、本人撤回、历史与逐行对比、以此版为草稿），"邮件信纸"（`/mail/layout`：显示名、标志、页脚，预览、测试发送、恢复默认，只能提出修改，待审批、历史与对比）；菜单按 `mail.text.read`，写入控件按 `mail.text.write`；三语；Vitest 与亮暗 axe（`@jabiz/ui/testing` 的 `expectAccessible` 不再进入框架内部，框架元素本身照查）；文档 12 §6、18 §5.6 | 17zh-c |

**17zh 状态**：17zh-a ✅ 已合并（#470）；17zh-b ✅ 已合并（#473）；17zh-c ✅ 已合并（#476）。

### 17zm 平台 CI 的 Playwright 作业固定 Ubuntu 24.04（2026-11-07，QuizBuks 首次上线 P8）

**缘由**：`ubuntu-latest` 已是 Ubuntu 26.04，Playwright 1.56 在其上装不了 Chromium（"does not support chromium on ubuntu26.04-x64"），平台的 `e2e` 作业在跑测试之前即失败。

| # | 内容 |
|---|---|
| 17zm | `ci.yml` 的 `e2e` 作业 `runs-on: ubuntu-24.04`（只有它装 Playwright）；升级到支持 26.04 的 Playwright 后改回 `ubuntu-latest` |

**17zm 状态**：✅ 已合并（#460）。

### 17zi 刷新令牌的重用宽限（2026-11-07，QuizBuks 首次上线 P1；决策 D73）

**缘由**：页面在续期的答复到达前被刷新、复制标签页、答复丢在途中，客户端会再次送出刚被轮换的刷新令牌，按 D12 第 1 条整个会话被吊销，用户被登出（QuizBuks T13，e2e 偶发失败）。

| # | 内容 |
|---|---|
| 17zi-1 | 迁移 V58：`sec_refresh_token.parent_hash`（换出它的令牌，部分索引）、只追加表 `sec_refresh_token_regrant`（主键为被换下的令牌的哈希，至多一次） |
| 17zi-2 | `RefreshTokenStore`：读令牌时一并读出使用时刻；已用过的令牌在宽限内、同一入口、后继未用、未补发过时在同一事务中补发同族的兄弟令牌，否则照旧吊销；使用表主键冲突（两个请求同时首次使用）重试一次；`Rotated.regranted`、`InvalidRefreshTokenException.reused()` |
| 17zi-3 | 配置 `jabiz.security.refresh.reuse-grace`（缺省 30 秒）与启动检查 `RefreshReuseGraceCheck`（0–120 秒，`SECURITY`）；指标 `jabiz.auth.refresh.reuse`（`result` = `granted` / `revoked`），补发 INFO、吊销 WARN |
| 17zi-4 | `@jabiz/client`：`session.store` / `storeShared` 先写入刷新令牌，再交出访问令牌并通知 |
| 17zi-5 | 测试：`RefreshReuseGraceIT`（宽限内补发、第二次吊销、后继已用、超时、不同入口、复制标签页两边续期、同时刷新、无宽限、只插入）、`RefreshReuseGraceCheckTest`、`SignInIT`（重用检查改为后继已用之后）、`refresh.test.ts`（先存后用）、e2e `sessions.spec.ts`（丢失答复后刷新页面仍在登录中）；设计 10 §3、决策 D73、根 `CLAUDE.md` |

**17zi 状态**：✅ 已合并（#463）。

### 17zn 受控变更的列表显示并可按参数名筛选（2026-11-07，QuizBuks 首次上线 P7）

**缘由**：受控参数的四眼发布（D40）中，通用后台 `SysControlChange` 的列表只显示对象的实体，看不出是哪一个参数；参数名只在 `changeValues` 的 JSON 中，不能筛选。

| # | 内容 |
|---|---|
| 17zn-1 | 迁移 V59：`sys_control_change_version.target_key`（只加列，带索引）；字段 `targetKey`（不可变），列表视图的列、筛选与排序 |
| 17zn-2 | `ControlTarget.Proposal` 增加 `key`：参数为 `paramKey`，审批规则与职责分离规则为 `ruleCode`，限额为 `subject`；`CONTROL_CHANGE_PROPOSE` 记入。之前的变更没有（表只追加，仍在 `changeValues` 中） |
| 17zn-3 | 测试：`ControlledParamIT`（按 `targetKey` 筛选得到该参数的全部变更）、`ApprovalControlTargetKeyTest`；场景快照 `monthly_close` 随之更新。列表页由元数据生成（`DatasetListPage` 的测试与 axe 照旧覆盖） |

**17zn 状态**：✅ 已合并（#466）。

### 17zl 按客户端地址的国家 `ClientCountry`（2026-11-07，QuizBuks 首次上线 P5；决策 D74）

**缘由**：QuizBuks 含境外视频的发布不给中国大陆的请求看、不让答（Q106、F-S11）；平台没有按地址判断国家的能力。

| # | 内容 |
|---|---|
| 17zl-1 | core `ClientCountry`（两位代码或未知、`mainlandChina()`）；runtime `IpCountryDatabase`（CSV 地址段 `first,last,country`、可为 `.gz`、IPv4 / IPv6、二分查找、只认地址字面量）、`ClientCountries`（`jabiz.geoip.database` / `required` / `max-age`，文件更新后在工作线程中重新读入；启动检查 `GEOIP`） |
| 17zl-2 | 流程接口把客户端地址放进 Reactor 上下文（`ClientAddressContext`）；平台步骤 `LoadClientCountry.into(键)`（0 条语句，结果不保存、不进 `input_summary`） |
| 17zl-3 | `GET /api/client/region`（匿名、`no-store`、`Vary: *`）；`@jabiz/client` 的 `clientRegion()`；OpenAPI 快照与生成的类型 |
| 17zl-4 | 测试：`ClientCountryTest`、`IpCountryDatabaseTest`、`ClientCountriesTest`、`ClientCountryIT`（测试地址库以文档地址段给出 CN / JP / HK / US）、`region.test.ts`；设计 10 §18、决策 D74、根 `CLAUDE.md`、`platform-features.md` |

**17zl 状态**：✅ 已合并（#468）。

### 17zj 应用框架组件与三种页面模板（2026-11-07，QuizBuks 首次上线 P3；Q108）

**缘由**：QuizBuks 的发起方后台与学者 App 共用的框架（Q108 §3、§4、§6.1 第 5 条）：菜单越来越多、主按钮在宽屏上离标题太远、页面布局不统一。平台先行（根 `CLAUDE.md` §8）。

| # | 内容 |
|---|---|
| 17zj-1 | `AppShell`：`collapsible="icon"`（图标窄条，名称为提示，分组点击先展开）、`create`、`bottomBar`（只在窄屏，`--bottom-bar-offset`）、`routeKey`（路由改变时焦点到标题）；`ShellNav` 的提示 |
| 17zj-2 | `PageHeader` 的 `icon`、`primaryAction`（标题旁 / 手机上的 `Fab`）、`tabs`；`PageTabs`（链接、`aria-current`、横向滚动、方向键）；`GlobalCreate`；`BottomBar`（项数由应用给出、`raised`、徽标、"更多"抽屉） |
| 17zj-3 | 主题 token `--content-max`、`--content-form-max`、`--bottom-bar-height`；`PageContent`、`ListPage`、`DetailPage`、`FormPage`（保存条、未保存的提示、`useUnsavedChanges`）；文案 `create.*`、`templates.*` 三语 |
| 17zj-4 | 示范：门户改用 `AppShell`（图标窄条、新建、底部菜单）与三种模板（订单列表、下单、账户）；通用后台"我的待办"用 `ListPage`；e2e `portal.spec.ts` 按导航定位链接、以 `form-page-save` 下单 |
| 17zj-5 | 测试：`app-frame.test.tsx`、`theme.test.ts`、门户 `App.test.tsx`、`TasksPage.test.tsx`（均含 axe 亮暗）；设计 12 §13、`app-spa.md` |

**17zj 状态**：✅ 已合并（#467）。

### 17zo 审批请求与待办移到另一个入口范围（2026-11-07，QuizBuks 首次上线 S2 的平台缺口；决策 D76）

**缘由**：审批请求与待办记着所属的入口范围且不可变（D64）。QuizBuks 的商户改派给另一个运营商时，其待审批的请求与开放的待办留在原运营商的范围：新运营商看不到，原运营商仍看得到；应用只能在审核未结时拒绝改派（422 `QB_SPONSOR_REVIEW_PENDING`）。

| # | 内容 |
|---|---|
| 17zo-1 | 子流程 `APPROVAL_SCOPE_MOVE`（版本 1，`subProcessOnly()`，`ApprovalScopeMove` / `MoveApprovalScope`）：输入 `{scopeName, toValue, requests: [{subject, entityId}], taskSourceKeys?, reason}`，输出 `{requestIds, taskIds, skipped}`；案件按序取锁、整体读出未结的请求（待审批，或已批准而未被取代），按读到的版本只改 `scopeValue`（并发决定即 409），请求的开放审批待办与所列来源键的开放待办随之移动；范围名不同即 422 `APPROVAL_SCOPE_MISMATCH`（三语）；有范围的会话 422 `OUT_OF_SCOPE`；`taskSourceKeys` 不能列审批待办（422 `INVALID_VALUE`）；先查权限再查输入；一个来源键的开放待办达上限即失败（与 `TaskWriter.close` 共用 `TaskWriter.openTasks`） |
| 17zo-2 | 权限 `approval.scope.move`（由步骤检查调用者；不是受保护的权限） |
| 17zo-3 | `SysApprovalRequest` / `SysTask` 的 `scopeName` / `scopeValue` 不再不可变；守卫 `ApprovalScopeGuard`（`TemporalWriteGuard`）只放行带该子流程的许可 `ApprovalScopeGrant`（同一实例、操作、新值，名不变、请求待审批 / 待办开放）的改变，其余 422 `IMMUTABLE_FIELD`；决定与评估不动 |
| 17zo-4 | 测试：`ApprovalScopeMoveIT`（移动与可见性、下一层级的待办在新范围、已批准的请求随之移动后新范围能取代而原范围不能、审批待办的来源键被拒、无未结与已在新值不移动、范围名不同或没有范围 422、无权限 403（输入无效时同样先 403）、直接调用 `PROCESS_INTERNAL`、有范围的会话 `OUT_OF_SCOPE`、其他流程与数据视图 API 改不了范围、审计记录、两表只追加）、`ApprovalScopeGuardTest`；设计 18 §3.8、10 §13.4、决策 D76、根 `CLAUDE.md` |

**17zo 状态**：✅ 已合并（#475）。

### 17zp 场景回放中把用户的邮箱标为已验证（2026-11-07，QuizBuks 首次上线 S2 F-S1a 的平台需要）

**缘由**：场景回放（07 §3）中 `SEC_USER_CREATE` 建的用户邮箱未验证，验证只能经寄出的链接，回放跟不了；回放只把操作人本身视为已验证。QuizBuks 要求运营商的负责人有已验证的邮箱，10 个场景因此建不出缺省的运营商。

| # | 内容 |
|---|---|
| 17zp-1 | 场景步骤 `verifyEmail: 用户编号`（只在 testFixtures 中：`Scenario.VerifyEmail`、`ScenarioRunner`）；用户编号照例写作保存的变量（`"${hana}"`）；值不是文本即解析错误 |
| 17zp-2 | testFixtures 中不登记、不是 Bean 的流程 `SCENARIO_EMAIL_VERIFY`（`ScenarioEmailVerification`，`internal()`，以系统身份运行）：写入平台验证所写的 `verifiedEmail` 与 `emailVerifiedAt`（注入时钟的操作时刻），经流程变更集与平台写入路径追加用户版本，审计记录照常；用户不存在或没有邮箱即该步骤失败。主代码不变 |
| 17zp-3 | 测试：`ScenarioParserTest`（有效与无效的写法）；示范场景 `app` 的 `scenarios/security/verify_email.yml`（门户要求已验证的邮箱：验证前登录 `EMAIL_NOT_VERIFIED`，验证后 `SUCCESS`）及其快照；`ScenarioVerifyEmailIT` 断言审计记录（`system`、版本 2、`verifiedEmail` 前后值）；设计 07 §3.1 |

**17zp 状态**：✅ 已合并（#477）。

### 17zk 入口页模板（2026-11-07，QuizBuks 首次上线 P4 / F-F2；需求方选方案 A）

**缘由**：各前端的登录、注册、第二步、找回密码、第三方回调与邮件链接页是宽屏上居中的一张窄卡片，回调页没有品牌与语言，429 没有倒计时，第三方登录后的第二步丢掉返回地址，
学者端没有"我是发起方"、帮助与条款（QuizBuks F-F2，原型 p4-prototype 的 132 条清单、11 个缺口与建议①–⑥）。需求方选方案 A：统一的入口页模板。
**规则：不删、不简化任何现有行为**——模板只管排列，认证流程与接口一处不改；清单逐条有位置。

| # | 内容 |
|---|---|
| 17zk-1 | `@jabiz/ui` 的 `EntryLayout`（`AuthFrame` 即它，原属性不变）与 `EntryLayoutProvider`：提示区（环境横条在最上；`EntryNotice`，手机上只展开一条，其余收成一行；`useEntryNotices`）、顶栏（品牌 `h1`、右上角语言选择，建议⑤）、宽屏左栏（`intro`：一句话、要点、示意图，手机上一行，建议②）、表单卡片（标题 `h2` 或标签、`below`）、`otherEntry`（建议①、缺口 7）、页脚（`links` 帮助 / 条款 / 隐私（缺口 8）、亮暗、构建号）；`EntryTabs`、`EntryLink`、`useIsWide`；三语文案 `entry.*`、`common.retryIn` |
| 17zk-2 | `SignInForm`：`order`（按入口与界面语言；`emailLink` / `emailLinkButton` / `passkey` / `providers` / `password`，没列的照以前的顺序接上，一个不丢；缺口 1、建议③）、`tabs` 与 `signInPath`（建议④，查询参数随标签）、`below`、`oidcLayout="responsive"`、`resumeStep`；`SignUpForm` 的 `tabs` / `signUpPath`；`SignUpSent` 带标签 |
| 17zk-3 | 429（缺口 5）：`ApiError.retryAfter`、`retryAfterSeconds`（`@jabiz/client`）、`useRetryWait`；登录、注册、邮件链接、找回密码的按钮与第三方按钮按 `Retry-After` 停用并倒计时 |
| 17zk-4 | 第二步的返回地址（缺口 2）：`keepSignInStep` / `pendingSignInStep` / `forgetSignInStep`（本标签页、按入口、至多 5 分钟）；`OidcCallback` 先保存，内存中的交接照旧优先；`SignInForm` 的 `resumeStep`（缺省关、闲置退出后不接）刷新后接着并去记下的地址，过期的挑战丢掉后回到密码 |
| 17zk-5 | `OidcCallback` 在模板中（`brand`、`appearance`；缺口 4）；`MAIL_LINK_PAGES`（缺口 3）；"确认通行密钥"未登录时的登录链接（缺口 10）；`PwaInstallBanner` 的内置浏览器提示分开计数（`.in-app`，缺口 11）；`MailUnsubscribe` 取提供者的品牌 |
| 17zk-6 | 示范：通用后台（单栏、无亮暗、构建号，回调页带品牌）；门户用 `EntryLayoutProvider`（三语左栏、`useEntryNotices`）、登录与注册两个标签、注册页的第三方与条款说明、已登录时 `/signup` 与 `/password-reset` 转走（缺口 9）、第二步照旧在内存中交接并开启 `resumeStep` |
| 17zk-7 | 测试：`entry.test.tsx`（21 例，均含 axe 亮暗）、`problem.test.ts`、`signInStep.test.ts`、门户 `App.test.tsx`（模板与标签、已登录转走）、后台 `OidcCallbackPage.test.tsx`（标题移到卡片）与 `AuthPages.test.tsx`（登录链接）；原有单元测试与平台 e2e 照旧通过；设计 12 §14、10 §15、根 `CLAUDE.md` |
| 17zk-8 | 修正（17zk-b，QuizBuks 接入时的评审发现）：注册页的标签与登录页一样只在入口接受自助注册时显示，否则照旧显示"已有账号？登录"的链接（`SignUpForm` 以 `useEntryOffers` 读入口信息）；`entry.test.tsx` 加一例 |

**验收（原型清单 132 条，逐组）**：A 公共外框（27）：品牌、环境横条、语言（移到右上角）、亮暗（页脚，后台照旧无）、构建号、提示区（离线、服务不可用的对话框、新版本、内置浏览器提示）
与字段、密码、按钮、结果的写法全部保留；B 登录（39）：字段、通行密钥按钮与名字栏的自动提示、内置浏览器的说明、邮件链接、第三方（图标 / 按钮、按入口取、Apple 的标题、品牌色、启动失败）、
忘记密码、注册（链接或标签）、各种错误、闲置退出、返回地址、会话选项都不变，429 新增倒计时；C 第二步（8）：验证码、通行密钥、开启二次验证与加强验证不变，第三方后的返回地址补上；
D 回调（7）：处理中、错误、Apple 取消、`OIDC_ACCOUNT_EXISTS`、关联用途不变，进入模板；E 注册（12）：表单、错误、"请查收邮件"、第三方注册、条款说明、试用来源（`?src=` 随标签）、已登录转走不变，门户补上；
F 找回密码（2）、G 邮件链接页（23）、H 登录前的公开框架（12）、I 退出（2）：全部不变（G 的页面进入模板，确认通行密钥补上登录链接；H、I 属应用，不在本阶段改动）。
不能放进模板而被删去的：无。QuizBuks 自己的部分（缺口 6 发起方公开框架的环境横条、学者与发起方的左栏文案与示意图、`otherEntry`、页脚链接、各入口的 `order`）在其应用分支上采用。

**17zk 状态**：17zk ✅ 已合并（#478）；17zk-b ✅ 已合并（#483）。

### 17zq sys_file 按上传者的索引（2026-11-07，QuizBuks 首次上线 S3 F-C2 的平台需要）

**缘由**：QuizBuks 按上传者统计存储用量（F-C2：`SELECT count(*), sum(size_bytes) FROM sys_file WHERE uploaded_by = …`），`sys_file` 却只有主键与清扫用的 `(uploaded_time)` 索引，按上传者的查询（包括 `SysFile` 默认列表按 `uploadedBy` 筛选）在数据多时读全表。

| # | 内容 |
|---|---|
| 17zq-1 | 迁移 `V62__sys_file_uploader_index.sql`：`sys_file_uploaded_by_idx (uploaded_by, uploaded_time)`。同一索引满足按上传者的计数与求和、按上传者筛选并按时间排序（任一方向）或取时间范围；清扫按 `(uploaded_time, file_id)` 分页、不带上传者，照旧用原索引；平台没有其他按上传者的查询，不另建索引 |
| 17zq-2 | 测试：`FileUploadIT` 断言索引存在（`pg_indexes`）、按上传者的计数与求和正确，关闭顺序扫描时用量查询与"按上传者、按时间倒序"的列表查询的计划都用该索引（后者不排序）；设计 14 §2 |

**17zq 状态**：✅ 已合并（#488）。

### 17zr 服务器下载链接中的图片（2026-11-07，QuizBuks 首次上线 P6 / F-C6；决策 D75）

**缘由**：商家导入内容时给出插图的链接，确认页逐张列出能否使用，能用的由服务器取来、成为商家上传的文件；批量生成内容的外部作业也要按链接取图。业务代码不能自己联网（D38），
`ExternalService` 只通向声明的白名单主机，而按用户给出的地址由服务器发请求是 SSRF 的典型入口（本机、内网、云的元数据服务）。评审否决了在业务流程事务中下载的第一版（占连接池与锁）。

| # | 内容 |
|---|---|
| 17zr-1 | core：`PublicAddresses.isPublic(InetAddress)`（纯计算：IPv4 排除 IANA 特殊用途段，IPv6 只承认 2000::/3 并排除 2001::/23、2001:db8::/32、3fff::/20，映射 / 兼容 / 6to4 / NAT64 按所含 IPv4 判断）；`RemoteImageLink`（只有 https、无用户信息、允许的端口、常规写法的主机，国际化域名转 ASCII，`shown()` 去掉查询）；`RemoteImages`（作业处理器的同步下载接口与 `Refused`）；注解 `@MaskedLink`；错误码 `FILE_FETCH_NOT_HTTPS` / `_LINK_INVALID` / `_ADDRESS_NOT_PUBLIC` / `_TOO_MANY_REDIRECTS` / `_TOO_LARGE` / `_NOT_IMAGE` / `_TIMEOUT` / `_FAILED`（`reason`），三语 |
| 17zr-2 | runtime：`POST /api/files/fetch?policy=…`（`FileController`，正文 `{url}`，201 `FileInfo`）与 `RemoteImageService`：上传权限、策略接受图片、链接、限流、每人与本实例的同时下载名额，在事务之外下载（`RemoteImageFetcher`：每跳解析一次、全部地址须公网、连接已解析的地址并以主机名做 SNI 与证书校验、客户端解析器只接受已检查的地址、手动跟随至多 `max-redirects` 次重定向并逐跳重新检查与计入其主机的限流、固定请求头、不复用不重试不经代理、响应头上限、超时与整体时限、边收边计数、被包装的网络错误也只给 `reason`），再经 `FileUploadService.storeFetched`（只收图片）与上传的同一登记 `FILE_REGISTER` |
| 17zr-3 | 外部作业：`ExternalJobContext.remoteImages().fetch(url, maxBytes)`（执行器的虚拟线程上阻塞、不占连接，按请求人限流，等名额至时限；在非阻塞线程上即拒绝），处理器以输出文件返回，D50 的流水线登记 |
| 17zr-4 | 配置 `jabiz.files.fetch.max-redirects`（3）/ `connect-timeout`（5 s）/ `read-timeout`（20 s）/ `deadline`（60 s）/ `allowed-ports`（443）/ `max-concurrent`（16，超过 503 `PROCESS_BUSY`）/ `max-concurrent-per-user`（2，超过 429），启动检查 `RemoteFetchChecks`（`FILE`）；测试接缝 `RemoteFetchNetwork`（只由测试配置以 `@Primary` 替换） |
| 17zr-5 | 限流：`jabiz.process.rate-limits.FILE_FETCH`（限流键，不是流程）新增 `per-host`（只用于它），`ProcessRateLimits.checkFetch` / `checkFetchHost` 按人、主机（每一跳）、实例计数，平台缺省 30 / 60 / 300 每分钟；`ProcessAdmissionChecks` 相应检查 |
| 17zr-6 | 记录与观测：链接不进 `FILE_REGISTER` 的记录；`SensitiveDataMasker` 按 `@MaskedLink` 的名字把流程输入中的链接写成 `https://主机/路径?…`；观测 `jabiz.file.fetch` 只带 `outcome` |
| 17zr-7 | 前端：OpenAPI 快照与生成的类型；`@jabiz/client` 的 `fetchFileFromLink(policy, url)`（与 `uploadFile` 同处）及其测试。示范：没有专门的示范流程，`RemoteImageFetchIT` 以商品图（取得文件再经数据视图写进 `imageFileId`）与测试中的外部作业示范两个入口 |
| 17zr-8 | 测试：core `PublicAddressesTest`、`RemoteImageLinkTest`；runtime `RemoteImageFetcherTest`、`RemoteFetchChecksTest`、`ProcessRateLimitsTest`、`ProcessAdmissionChecksTest`、`SensitiveDataMaskerTest`；app `RemoteImageFetchIT`（测试夹具 `HttpsStubServer`：本机 HTTPS 桩服务，`keytool` 现场生成证书；成功路径与 EXIF/GPS 去除、http 与端口、私网 / 元数据 / 各种写法的地址、重定向到私网 / http / 其他端口 / 过多、重定向计入其主机的限流、DNS 重绑定（第二次解析到私网时未连接私网桩）、证书主机名、非图片、超大（有无长度、分块、到连接关闭）、超时与整体时限、请求头、权限、按主机限流、每人 429 与本实例 503、下载期间连接池没有多借连接、观测标签、记录中没有链接、外部作业的下载与登记、示范的商品图）；前端 `files.test.ts`；设计 14 §12、06 §2.3、10 §15.10、13、决策 D75、根 `CLAUDE.md` |

**17zr 状态**：✅ 已合并（#490）。

### 17zs 管理员手动补跑定时任务（2026-11-07，QuizBuks 首次上线；决策 D77）

**缘由**：定时任务只在 cron 的时刻运行（D14）：停机期间错过的时刻不补跑，单流程任务失败的时刻就此错过，逐项任务失败的项要等下一次运行（D42）。QuizBuks 首次上线时运维要在修好数据或外部服务恢复后让某个过去的计划时刻再跑一次，只能改 cron 或重启。

| # | 内容 |
|---|---|
| 17zs-1 | 接口 `POST /api/jobs/{job}/runs`（正文 `{scheduledTime, reason}`，可带 `Idempotency-Key`）答复 202 `JobRunAccepted {requestSeqId, job, scheduledTime, replayed}`；平台流程 `JOB_RUN_REQUEST`（版本 1，`entryOnly()`，权限 `job.run`，`requiresMfa(ADMINISTRATION)`，原因必填至多 2 000 字符）：时刻须是该任务 cron（调度所用的同一 `CronExpression` 与时区）的真实时刻（422 `JOB_RUN_NOT_SCHEDULED`）、不晚于当前时钟（422 `JOB_RUN_NOT_DUE`）、不早于 `jabiz.jobs.manual-run.max-age`（缺省 `P90D`，422 `JOB_RUN_TOO_OLD`）；未知任务 404；错误码三语（`JobRunProcesses`、`JobRunRequests`、`JobPermissions`） |
| 17zs-2 | 执行：入口按流程接口的顺序检查权限、输入、二次验证、职责分离，再取该任务的 ShedLock 集群锁（被持有即 409 `JOB_BUSY`，`JobBusyException`），然后运行 `JOB_RUN_REQUEST`；提交后在虚拟线程上以 `JobRunner.executeRequested` 在该锁下运行、结束即释放（`tryLock` 不保留 `lock-at-least-for`）；时刻在取锁之前先检查；锁之后的失败与客户端断开释放锁；同一调用者与 `Idempotency-Key` 已有的请求不取锁即重放，不再开始运行。幂等键与计划运行相同：已提交的单流程任务 `REPLAYED`，逐项任务已成功的项 `REPLAYED`、其余照常执行，补跑不按退避滤掉；每项仍以系统身份运行 |
| 17zs-3 | 迁移 `V63__job_manual_runs.sql`：`sys_job_run` 只加列 `requested_by`、`request_seq_id`（指向 `op_process`），计划运行为空（D58） |
| 17zs-4 | `GET /api/jobs` 改为有类型的答复（`JobView` / `JobRunView` / `ItemCountsView` / `FailingItemView`，原有字段不变）：运行加 `requestedBy`、`requestSeqId`，任务加 `running`（锁被持有）与 `rerunTimes`（最近 20 个计划时刻与最近运行的时刻，限于最长期限） |
| 17zs-5 | `job.run` 加入受保护权限的缺省清单（`ProtectedPermissions.DEFAULT`，D48）：授予须另一位管理员审批 |
| 17zs-6 | 通用管理系统的"定时任务"页 `/jobs`（菜单需 `job.read`）：任务、种类、计划与下次时刻、最近运行（结果、项数、发起人）、运行记录与连续失败的项（侧栏）；持有 `job.run` 时"补跑"对话框（从 `rerunTimes` 选时刻，先选最近一次未全部成功的，填写原因），按请求轮询（`GET /api/jobs/{job}/runs?requestSeqId=`），结束后提示结果，超过 5 分钟停止并提示稍后查看；错误照常提示（二次验证由客户端加强验证）；三语，`@jabiz/ui` 组件 |
| 17zs-7 | 测试：`JobRunRequestIT`（7 例：按请求找到较早时刻的补跑、逐项任务只重跑未成功的项且不受退避限制、单流程任务重放与补跑错过的时刻、同一请求键不再运行、422 三种、404 / 400 / 403 / `MFA_REQUIRED` / 401、409 `JOB_BUSY`、操作记录与原因、`requested_by`、不对只追加表 UPDATE / DELETE）、`ProtectedGrantIT`（`job.run` 待审批后生效）、`JobRunProcessesTest`（2 例：可补跑的时刻与提供的时刻）、`JobsPage.test.tsx`（6 例，含等待超时，含 axe 亮暗）；OpenAPI 快照与生成的类型；设计 11 §4.2、10 §5 与 §16.1、决策 D77、根 `CLAUDE.md`、`docs/guide/platform-features.md` |

**验收**：管理员选一个过去的计划时刻并填写原因即可补跑，已成功的部分不重复，只运行未成功的部分；不是计划时刻、未到、过旧、任务忙、无权限或无近期二次验证一律拒绝且不运行；
请求是带原因的操作，执行记录写明请求人；授予 `job.run` 须另一位管理员审批；页面三语、亮暗通过 axe。

**17zs 状态**：✅ 已合并（#491）。

### 17zt 平台小修：连接、受控变更的值上限、限流的原子性（2026-11-07，QuizBuks 首次上线）

**缘由**：17zr 的 `RemoteImageFetchIT` 在任何下载开始前就看到连接池中有一个连接被借出，测试只好与基线比较；D72 的剩余风险写着接近正文上限、大量需要转义的邮件正文可能提不上受控变更；
`ProcessRateLimits` 先看全部桶再逐个取令牌，两步之间没有原子性。

| # | 内容 |
|---|---|
| 17zt-1 | 查明被借出的连接：是 `DictionaryChangeListener` 为 `LISTEN jabiz_dict_changed` 一直占用的连接（02 §5，设计如此），不是泄漏：`pg_stat_activity` 中该会话最后的语句即 `LISTEN`，关掉监听（`jabiz.dictionary.listen.enabled=false`）后借出数为 0。`RemoteImageFetchIT` 改为断言恰好这一个（监听在运行、借出数 = 1），下载期间不变 |
| 17zt-2 | 受控变更的值：上限的标题（300）与正文（20 000）全用控制字符时，写成 JSON（每个转义为 6 个字符）约 12 万字符，原先 400 `TOO_LONG`（列 `varchar(30000)`）。迁移 `V64__control_change_values_text.sql` 把 `change_values` 改为 `text`（文本改长度不改变封存的摘要，D58；不重写行），字段不限长；各目标以 `ControlTarget.maxValuesLength()` 给出值的上限（缺省 30 000，超过即 422 `TOO_LONG`），`MailText` 取配置的标题与正文上限之和的 6 倍另加 1 000：凡 `MAIL_TEXT_SAVE` 接受的文字都能提出。D72 的剩余风险与 18 §3.5、§5.6 随之更新 |
| 17zt-3 | 限流的原子性：一个请求的全部桶（按人、地址、实例、租户、访客、主机）在该流程（或 `FILE_FETCH`）的一把锁下先看后取，全取或全不取；`Retry-After` 仍取第一个拒绝的桶，观测在锁外记录。此前并发时被拒的请求会已取走前面桶的令牌（单个桶本身不会超限）。10 §15 随之更新。登录类接口的 `SignInRateLimits`（D47）有同样的空隙（被拒的登录耗掉其他桶的令牌，使正当用户多被拒绝）：改为每种请求一把锁下先看后取，`Retry-After` 仍取拒绝的桶中最长的，口令哈希的并发上限不变；10 §4.1 随之更新 |
| 17zt-4 | 测试：`RemoteImageFetchIT`（断言已知的唯一持有者）；`MailTextIT.theLongestTextsTheRulesAcceptCanBeProposed`（上限的控制字符标题与正文可以提出，记下的值超过 12 万字符；多一个字符是规则的 `MAIL_TEXT_TOO_LONG`；同样长度的文字经 `MAIL_TEXT_SAVE` 存入；修改前 400 `TOO_LONG`）、`MailTextControlTargetTest`（2 例：缺省与放大的上限都容得下最坏的 JSON；其他字符转义后不超过 6 个）；`ProcessRateLimitsTest.requestsAtOnceTakeAllTheirBucketsOrNone`（4 000 个操作人、16 个线程、每人 1、每实例 1 000：恰好放行 1 000，被拒者再请求时由实例而不是本人的桶拒绝；修改前 4 次运行 4 次失败）；`SignInRateLimitsTest.requestsAtOnceTakeAllTheirBucketsOrNone`（同一地址与名字 4 000 个并发的登录、名字的突发 1 000、地址的突发 4 000：恰好放行 1 000，地址余下的 3 000 个令牌另一名字全部可用；修改前 4 次运行 4 次失败） |

**验收**：空闲时被借出的连接有明确的持有者且测试断言之；任何经 `MAIL_TEXT_SAVE` 能存的文字都能作为受控变更提出；并发的请求（流程接口与登录类接口）不会让被拒的请求消耗其他桶的令牌，放行数不超过限额。

**17zt 状态**：✅ 已合并（#494）。

### 17zu 告警规则与试发（2026-11-07，QuizBuks 首次上线的上线准备 A）

**缘由**：首次上线清单要求监控与告警已配置并试发，其中平台的新告警：刷新补发次数异常（D73）、磁盘用量、地址库缺失或过旧（D74）。
此前只有仪表盘，没有任何告警规则；地址库只在启动时检查，运行中变旧看不到；磁盘没有指标。

| # | 内容 |
|---|---|
| 17zu-1 | 地址库的仪表 `jabiz.geoip.ranges` / `jabiz.geoip.stale`（与启动检查 `GEOIP` 同一判断，运行中也更新；没有配置地址库不登记）；磁盘指标 `disk.free` / `disk.total` 的缺省测量范围加上上传文件的目录（`JabizDefaultProperties`）。13 §2 随之更新 |
| 17zu-2 | `docker/grafana/alerting/jabiz-alerts.yaml`：16 条平台规则（健康、启动检查、流程错误、准入、事件、任务、入站、外部调用与作业、刷新补发与吊销、地址库、磁盘）、联系点 `jabiz-oncall`（邮件）与路由；部署相关的值为占位符，由 `render.sh` 在容器启动时以环境变量填入（Grafana 不展开规则查询中的变量），缺失或含非法字符即启动失败。`docker-compose.yml` 的 `lgtm` 给出缺省值；13 §7 |
| 17zu-3 | 试发 `tools/ops/alert-fire-test.sh`：`rules`（全部求值无误）、`notify`（经联系点投递，未送达即失败）、`fire`（推送满足各条规则的假数据并等到 pending/firing）、`disk <目录>`（真的把文件系统填到阈值以上，告警后删除） |
| 17zu-4 | 测试：`ClientCountriesTest.gaugesShowTheRangesAndWhetherTheDatabaseIsStale`、`ObservabilityIT.diskSpaceIsMeasuredForTheWorkingDirectoryAndTheUploadedFiles`、`tools/test/alert-render.test.sh`（CI，9 项）。对真实的 `grafana/otel-lgtm:0.34.0` 与打包的应用核对：指标名与标签一致；16 条规则全部求值无误；`fire` 使可伪造的 15 条全部进入 pending/firing；`notify` 的邮件送到本地的 SMTP 接收器；`disk` 把 200 MB 的文件系统填到 96 % 后告警、删除临时文件。核对中发现并改正：`min(...) == 0` 的值本身是 0，阈值表达式永不成立（改为 `count(... == 0)`） |

**验收**：上线清单中平台的告警都有规则与处理说明；每条规则都可以在测试环境试发（`jabiz-metrics-absent` 以停掉应用试）；值的修改只在部署配置中。

**17zu 状态**：✅ 已合并（#497）。

### 17zv 恢复核对与演练（2026-11-07，QuizBuks 首次上线的上线准备 B）

**缘由**：上线清单要求恢复演练做过一次并记录 RTO 与 RPO；`operations.md` §2.4 的核对全是手工的（登录、二次验证、`INTEGRITY_VERIFY`、抽查文件），
不同的人做出不同的结果，也查不出"文件卷与库不是同一时刻"或"带去的 MFA 密钥不对"这类只在真正恢复时才发现的问题。备份工具尚未选定，恢复本身由工具完成。

| # | 内容 |
|---|---|
| 17zv-1 | 核对模式 `jabiz.ops.verify-restore.enabled`：`RestoreVerificationProperties` 以最高优先级关掉邮件、推送、定时任务、事件投递与外部作业，只在回环地址的空闲端口上服务；`RestoreVerifier` 核对最后的操作与目标时刻（恢复点）、`INTEGRITY_VERIFY`、全部 TOTP 密钥能否以配置的密钥解开、文件存储与 `sys_file` 一致，以及应用声明的模板（返回 0 行即通过）；`RestoreVerificationRunner` 写日志与 JSON 报告后以退出码停止。13 §8 |
| 17zv-2 | 演练脚本 `tools/ops/restore-drill.sh`：可选地执行并计时备份工具的恢复命令，以镜像或 jar 在核对模式下启动一次，写出演练记录（T、RTO、恢复点、各项结果） |
| 17zv-3 | 测试：`RestoreVerificationIT`（3 例）、`RestoreVerificationPropertiesTest`（2 例）。对真实的库演练：源应用开二次验证并上传文件，以 `pg_dump` 复制为"恢复"，演练通过；换一把 MFA 密钥则失败。演练中发现并改正：核对自己的 `INTEGRITY_VERIFY` 记下的操作晚于 T，使恢复被判为越过 T（改为最先核对并排除核对自己的操作；修改前新测试失败） |

**验收**：一条命令完成恢复后的全部平台核对并写出带 RTO 与恢复点的记录；带错密钥、文件不全、恢复越过 T 都被报告；核对期间不发邮件、不跑任务、不投递事件。
密钥轮换的演练在 C（D78）合并后加入同一脚本。

**17zv 状态**：✅ 已合并（#498）。

### 17zy `APPROVAL_SCOPE_MOVE` 的单次上限改为配置（2026-11-07，QuizBuks 首次上线 S2 的改派）

**缘由**：单次上限是包内常量 `MAX_ITEMS = 500`，应用的改派流程分批时只能自己再写一遍 500。

| # | 内容 |
|---|---|
| 17zy-1 | 配置 `jabiz.approval.scope-move.max-items`（缺省 500，1–10 000）；公开的 Bean `ApprovalScopeMoveSettings`（`maxItems()`，启动检查 `APPROVAL`）；常量 `ApprovalScopeMove.DEFAULT_MAX_ITEMS`、`MAX_LIMIT`；输入的 `@Size` 声明硬上限，步骤按配置检查，超过即与 `@Size` 同样的 400 违规（字段 `requests` / `taskSourceKeys`），在读取之前。D76 修订、18 §3.8 |
| 17zy-2 | 测试：`ApprovalScopeMoveSettingsTest`（缺省、范围、越界的启动检查）、`ApprovalScopeMoveLimitIT`（上限 2：3 个案件与 3 个来源键各被 400 拒绝，2 个照常通过）；`ApprovalScopeMoveIT` 照旧通过 |

**验收**：应用引用 `ApprovalScopeMoveSettings.maxItems()` 而不写 500；上限可配置且越界即启动失败。

**17zy 状态**：✅ 已合并（#502）。

### 17zw 密钥轮换（D78，2026-11-07，QuizBuks 首次上线的上线准备 C）

**缘由**：四把密钥都只接受一把，换 MFA、SEAL 密钥就会丢失（解不开）数据，换 JWT 密钥全员登出、旧邮件的退订链接失效，换封存密钥旧块报 `OTHER_KEY`。
需求方决定上线前就要能轮换（正式使用后不能出事时手忙脚乱）。

| # | 内容 |
|---|---|
| 17zw-1 | 旧密钥并存：`JABIZ_JWT_SECRET_PREVIOUS`、`JABIZ_MFA_KEY_PREVIOUS`、`JABIZ_SEAL_KEY_PREVIOUS`、`JABIZ_INTEGRITY_KEY_PREVIOUS`（`PreviousKeys`）；`JwtService` 依次验签；`MfaSecretCipher`、`SealedSecrets` 按存储值的密钥标识选密钥（`keyIdOf`、`storedPrefix`）；`IntegrityKeys` 与 `SealChain.check` 按块的 `key_id` 选密钥，抹除的证据同样 |
| 17zw-2 | 重新加密：`KEY_ROTATION_REKEY`（`internal()`）与任务 `jabiz.key-rotation`（每 10 分钟，可补跑）：按前缀找出旧密钥下的 TOTP 密钥与声明的密封值，经普通写入路径以当前密钥重新存储，解不开的原样保留并计数 |
| 17zw-3 | 应用的声明 `SealedFields` / `SealedField`（core）；平台声明 `SecIdentityToken.sealedToken`；启动检查 `KEYS`（声明有误为错误，轮换进行中为警告）；示范应用补上 `JABIZ_SEAL_KEY` 的映射 |
| 17zw-4 | 恢复核对加 `sealed-secrets` 与 `jabiz.ops.verify-restore.rekey`；`restore-drill.sh` 的 `DRILL_ROTATE=true`（新密钥 + 旧密钥重新加密到底，再以新密钥单独核对）；手册 `docs/guide/key-rotation.md`（定期轮换、泄露时、应用要做的事）；D78；13 §8、CLAUDE.md |
| 17zw-6 | 全员重新绑定二次验证（需求方选定的 A）：`SEC_MFA_REENROLL_ALL_REQUEST` / `_APPROVE`（另一位管理员，24 小时内），任务收回批准之前确认的二次验证（`reenroll_required`）并结束会话，各登录途径共用的第二步要求重新设定；旧 JWT 密钥保留期 `jabiz.security.jwt.previous-retention`（缺省 365 天，`sec_key_first_seen`）；迁移 `V65`；B（改写历史密文）记入 D78 的"不做" |
| 17zw-5 | 测试：`SealedSecretsTest` / `MfaSecretCipherTest`（旧密钥下的值能解开、新值用当前密钥、撤下后解不开、上下文仍绑定）、`SealChainTest`（旧密钥签的块以它校验，不让未签的块通过；密钥环）、`JwtServiceTest`（旧密钥签的访问令牌与退订链接在保留期间有效）、`KeyRotationIT`（旧密钥下的二次验证照常登录；重新加密 1 个 TOTP 密钥与 1 个密封值、上下文不符的 1 个原样保留；之后照常登录、再次运行什么也不剩；经写入路径产生新版本）、`RestoreVerificationIT`（`sealed-secrets`）、`MfaReenrollmentIT`（申请人不能批准、只批准一次、过期；收回后会话结束、旧代码不能登录、登录要求重新设定、新设定的不再收回）、`JwtServiceTest`（过了保留期即拒绝）。真实演练见 PR |

**验收**：四把密钥都能在不停机、不丢数据的情况下更换；重新加密完成后撤下 MFA、SEAL 的旧密钥，一切照常；演练脚本在恢复出的副本上演练过一次轮换。

**17zw 状态**：✅ 已合并（#500）。

### 17zx 平台运维要点与上线前的设置检查（2026-11-07，QuizBuks 首次上线的上线准备 D/E）

**缘由**：今天加入的功能（D72–D78）各有设置、指标与处理办法，散在设计文档中；上线清单"安全"一节的各项（测试开关、密钥、代理、环境横条）全靠人眼核对。

| # | 内容 |
|---|---|
| 17zx-1 | `docs/guide/platform-operations.md`：上线前检查、告警与试发、恢复演练、密钥轮换的入口，以及刷新补发、地址库、链接图片、手动补跑、限流、受控变更的值、邮件文字与信纸、恢复核对、密钥轮换各自的设置、观测与处理 |
| 17zx-2 | `tools/ops/env-check.sh`：只读检查正式环境的设置文件（密钥齐全、互不相同、不是测试密钥；不含 dev；首个管理员的变量已删；二次验证没关；可信代理与环境标志；告警的收件人与 SMTP），只打印变量名；应用以规则文件加自己的检查 |
| 17zx-3 | 测试：`tools/test/env-check.test.sh`（CI，12 项：正确的设置通过；同一密钥用两次、测试密钥、过短、dev、首个管理员、关掉二次验证、测试横条、占位的收件人各被拒；轮换中只是警告；应用规则；任何输出中都没有值） |

**验收**：运维只看一页就知道平台各功能怎么设、看什么、出了事怎么办；上线前一条命令核对设置，不泄露值。

**17zx 状态**：✅ 已合并（#501）。

### 17zz 准入门：交出许可时恰逢取消，许可丢失（2026-11-07，#500 CI 中 `AdmissionGateStressTest` 的一次失败）

**缘由**：#500 的 CI 中 `AdmissionGateStressTest` 失败一次（结束后仍有 1 个许可未归还），本地 15 次未复现。查明是代码的竞态，不是测试的问题：
在调度器上交出许可（`sink.success`）的同时调用方取消时，Reactor 的 `MonoCreate` 若在自己的两次检查之间遇到取消（先读到"未取消"，再读到取消已把状态置为终止），
把值交给 `onNextDropped`（缺省只记调试日志）而不是 `onDiscard`；门依赖的 `doOnDiscard(Permit::release)` 不会执行，取消一侧又因"已交出"而不归还，许可就此丢失。
上线后的后果：热门锁的一个键（或全门）少一个并发名额，直到重启；多次后该键永远排队超时（503 `PROCESS_BUSY`）。

| # | 内容 |
|---|---|
| 17zz-1 | `AdmissionGate`：许可到达订阅者时（`doOnNext`）记为已收到；交出的一侧在 `success` 返回后、取消的一侧在 `onCancel` 中，各在等待者自己的锁下记下自己一侧并查看另一侧，后到的一方见到"已交出、已取消、未收到"即归还（`Permit.release` 幂等，两边都归还也只算一次）。保留 `doOnDiscard`（值暂存在 sink 中、尚无请求时被取消） |
| 17zz-2 | 测试：`AdmissionHandOverRaceTest`（并发上限 1，持有者归还与等待者取消在屏障后同时发生，2 万轮，每轮断言全部许可归还）；修改前在第 125、581 轮失败，修改后 2 万轮全部通过（重复 4 次）。`AdmissionGateTest`、`AdmissionGatePropertyTest`、`AdmissionGateStressTest`、`ProcessAdmissionIT`、`ProcessAdmissionControlIT`、`CommerceAdmissionIT`、`PasswordHashingLimitIT` 照旧通过 |

**验收**：交出与取消同时发生时许可不丢失（复现测试修改前失败、修改后通过）。

**17zz 状态**：✅ 已合并（#506）。

### 17zz2 公开计数器：以引用为主键的普通表，键按 uuid 绑定（2026-11-07，S3 报告）

**缘由**：计数器的键是普通表的主键、而该主键是对只追加实体的引用时（QuizBuks 的 `QbPublicationCard.publicationId`，列 `uuid`），`QueryCompiler` 对主键只按本实体规整（普通表的标识是文本），键以文本绑定到 `uuid` 列：`POST /api/public/counters/…` 答 500（`operator does not exist: uuid = character varying`）。

| # | 内容 |
|---|---|
| 17zz2-1 | `QueryCompiler.coerce`：主键同时是引用时，再按被引用实体规整（只追加实体即 `UUID`），与其他引用字段一致；非法的值照旧是 `INVALID_VALUE`（计数器把它当作不可见的键）。同样修正了数据视图按这类主键筛选、读取时的绑定 |
| 17zz2-2 | 测试：`PublicCounterReferenceKeyIT`（测试迁移 `V1016__it_product_card.sql`：以商品编号为主键的普通表与公开视图、计数器；修改前 500，修改后两次浏览计 2、不存在的键不计）；`TemporalQueryCompilerTest` 新例（按 `UUID` 绑定、非法值拒绝、不认识被引用实体时照旧）。`PublicCounterIT`、`PublicAccessIT`、`DatasetEntityManagerIT`、`EntryScopeIT` 与 core 全部照旧通过 |

**验收**：以引用为主键的普通表上的计数器正常计数（复现测试修改前失败、修改后通过）。

**17zz2 状态**：✅ 已合并（#510）。

### 17zzz 未声明的密封字段：轮换中按密文前缀找出（D78 第 8 条，2026-11-07，总控提出）

**缘由**：重新加密只处理 `SealedFields` 声明的字段；应用经 `SealSecret` 写进、却没有声明的字段，撤下旧 `JABIZ_SEAL_KEY` 后就解不开，而 `KEYS` 只检查已有的声明，不会发现。

| # | 内容 |
|---|---|
| 17zzz-1 | `RetiredSealScan`：配置着旧密封密钥时，对每个有数据视图的实体一条语句（经存储引擎，参数绑定，表名列名取自元数据），按 `count(*) FILTER (WHERE 列 LIKE ANY(:旧密钥前缀))` 统计每个文本字段（列确实是文本类型：`MetaModelConsistencyChecker.textColumns`，按表缓存；声明的字段除外）；不受数据视图范围限制，时态实体只看各实例当前的版本；只返回计数。仪表 `jabiz.keys.undeclared-sealed` |
| 17zzz-2 | 启动检查 `KEYS`：每个这样的字段一条——`platformCheck` 中为错误，应用启动时为警告（轮换中途重启不停服）；告警 `jabiz-keys-undeclared-sealed`（`severity: page`，13 §7） |
| 17zzz-3 | 任务 `jabiz.key-rotation`：新的最后一步 `CheckUndeclaredSealed`。本次没有可重新加密或收回的东西而仍有这样的值时运行失败（422 `KEY_ROTATION_UNDECLARED_SEALED`，三种语言），有工作时照常提交；输出新增 `undeclaredSealed` 与 `retiredKeysRemovable`（旧 MFA 与密封密钥下什么都不剩时为真，日志写明可以撤下）。恢复演练的 `key-rotation` 项同样以此为不通过 |
| 17zzz-4 | 文档：D78 第 8 条（第 4 条改为"任务报告可以撤下之后"）、`docs/guide/key-rotation.md`、13 §7 与仪表表、CLAUDE.md |
| 17zzz-5 | 测试：`KeyRotationUndeclaredIT`（未声明的仓库名中有一个旧密钥密文、另一个以 `s1:` 开头的普通文本不算：扫描找到 1 个、仪表为 1、`KEYS` 启动时为警告而严格时为错误、任务失败并给出错误码；值换掉后任务报告可以撤下、仪表为 0；一开始什么都没有时也报告可以撤下）；`KeyRotationIT` 补断言（打不开的值仍在时不报告可以撤下） |

**验收**：未声明字段里有旧密钥下的密封值时，`platformCheck` 报错、启动时警告并告警、任务不报告可以撤下（没有其他工作时失败）；清零后任务报告可以撤下。

**17zzz 状态**：✅ 已合并（#509）。

### 17zz3 备份工具的平台部分：pgBackRest 恢复演练与只检查规则的设置文件（2026-11-07，QuizBuks 备份）

**缘由**：需求方定了 pgBackRest + Cloudflare R2 的备份（应用分支 `deploy/quizbuks/backup`）。平台的演练脚本只接受手写的恢复命令；在测试环境演练时发现，恢复出的副本继承了 `archive_mode=on`，会把自己的 WAL 推进生产的仓库（演练中只因数据目录不同而失败；容器中目录相同，就会推进去）。备份的设置文件不是应用的设置，`env-check` 却总套平台的规则。

| # | 内容 |
|---|---|
| 17zz3-1 | `tools/ops/restore-drill.sh`：`DRILL_PGBACKREST`（运行方式）、`DRILL_PGBACKREST_PG_PATH`（新的空数据目录）、`_STANZA`（缺省 `main`）、`_REPO`（缺省 1），脚本组成 `restore --type=time --target=T --target-action=promote --archive-mode=off` 并计时；手写的 pgBackRest 恢复命令缺 `--archive-mode=off` 即拒绝；`DRILL_RESTORE_ONLY=true` 只恢复并写记录。13 §8 |
| 17zz3-2 | `tools/ops/env-check.sh --app-only <文件> <规则>`：只按规则文件检查；新规则 `warn-unset`、`min-length`、`different`。`docs/guide/platform-operations.md` §1 |
| 17zz3-3 | 测试：`tools/test/restore-drill.test.sh`（以替身记下参数：时间目标、提升、不归档、仓库与 stanza；拒绝的设置），`tools/test/env-check.test.sh` 新例；CI 的 `app-paths` 作业运行前者。以真实的 pgBackRest 2.50 对 S3 替身（moto）演练：全量、差异、两个仓库的 WAL、恢复到 T（数据正确，副本不归档），`restore-drill.sh` 的只恢复模式实测 |

**验收**：演练脚本以 pgBackRest 恢复到 T 且副本绝不归档；备份的设置文件可以只按应用的规则检查。

**17zz3 状态**：✅ 已合并（#512）。

### 17zz4 密钥轮换任务按数据视图的提交上限分批（D78 第 9 条，2026-11-07，S3 报告）

**缘由**：任务一次最多处理 `jabiz.key-rotation.batch-size`（缺省 500）个值，而同一实体的改动一起提交，超过其数据视图的 `maxWriteBatchSize`（缺省 100）即整次运行失败（`BATCH_TOO_LARGE`："Batch size [101] exceeds dataset limit [100]"），轮换永远完不成；启动检查没有发现。

| # | 内容 |
|---|---|
| 17zz4-1 | `FindRetiredValues.writeLimit(实体)` = `min(batch-size, maxWriteBatchSize)`；每次运行按实体记剩余额度（`TakeBackSecondFactors` 与重新加密共用 `SecUserMfa` 的额度），装满即 `more=true`。`KEYS`：声明的密封字段所在数据视图的上限小于 10 时警告 |
| 17zz4-1b | 一行一条更新（S3 报告）：`StoreUnderCurrentKey` 把同一行的各个密封字段合成一条按版本的更新；此前每个字段各一条、都用读到的版本，同一行两个密封字段时第二条 409（"expected version [1], stored version [2]"），整批回滚，恢复演练的 `DRILL_ROTATE` 同样失败。收回二次验证与重新加密同一行时只写收回那一条（原已如此） |
| 17zz4-2 | 测试：`KeyRotationBatchIT`（另加一例：测试迁移 `V1017__it_sealed_pair.sql`，一行两个密封字段，修改前 409，修改后一次运行两者都重新密封、行版本只加 1）（101 个旧密钥下的仓库名：修改前整次运行失败；修改后第一次存 100 个、`more=true`，第二次存最后 1 个，第三次报告可以撤下；上限为 2 的数据视图得到警告，100 的不报）。`KeyRotationIT`、`KeyRotationUndeclaredIT`、`MfaReenrollmentIT`、`RestoreVerificationIT` 照旧通过 |

**验收**：数据视图的提交上限小于任务批量时，轮换照常分几次完成（复现测试修改前失败、修改后通过）。

**17zz4 状态**：✅ 已合并（#514）。

### 17zz6 依赖的已知漏洞：Spring Boot 4.0.9、SCRAM 3.4、前端工具链（2026-11-07，QuizBuks 首次上线 checklist"安全"）

**缘由**：上线清单要求评估依赖与镜像的已知漏洞。以 GitHub Advisory Database（已审核的条目）对照 `:app` 的运行时依赖，以 `pnpm audit` 对照前端与示范门户：
- 后端：Jackson 2.21.5 / 3.1.5 有解析请求正文时的拒绝服务与类型校验绕过（GHSA-7hhh-6rmp-j9qf、GHSA-p6pp-m3f8-5c89、GHSA-cxp5-3px4-pw24、GHSA-q4xh-88c3-wmh7、GHSA-wv8q-qhhj-9h54 等，高）；
  两个 PostgreSQL 驱动仍用 SCRAM 3.2（GHSA-p9jg-fcr6-3mhf，通道绑定被静默降级，高）。
- 前端：都在构建与测试工具中（Vite 开发服务器、Vitest、jsdom 带的 undici、eslint 插件带的 zod、Tailwind 带的 source-map-js），不进打包结果。

| # | 内容 |
|---|---|
| 17zz6-1 | Spring Boot 4.0.8 → 4.0.9（`build-logic` 的插件版本，唯一固定处）：随 BOM Jackson 3.1.7 / 2.21.7、PgJDBC 42.7.14、r2dbc-postgresql 1.1.3 |
| 17zz6-2 | `runtime` 以依赖约束把 `com.ongres.scram:scram-client` / `scram-common` 定为 3.4（驱动仍要 3.2；BOM 的驱动要 3.3 及以上时删去） |
| 17zz6-2b | Reactor Netty 1.3.7 → 1.3.8（随 BOM）自己在排空流水线请求后继续读连接：`PipelinedReadResumerTest` 中两个"没有它就停读"的探针因此失败（16c-2 设的触发条件）。两例改为断言 Reactor Netty 自己继续读；`PipelinedReadResumer` 暂留（读两次即一次，现在不改变行为），是否删去待确认 |
| 17zz6-3 | 前端与示范门户：Vite 8.3.5、Vitest 5.0.5、jsdom 30.1.3（undici 8.12.3），锁文件中 zod 4.6.7、source-map-js 1.2.2；只选发布满两周的版本（`--config.minimum-release-age=20160`）；门户的版本与平台一致（`app:check`） |

**不处理（说明）**：
- OpenTelemetry API 1.55.0（GHSA-ccrj-gw8r-854m、GHSA-rcgg-9c38-7xpx，中）：解析请求头 `tracestate` / `baggage` 的耗费随头的长度增长，请求头总长受 `server.max-http-request-header-size`（缺省 8 KB）限制；随 Spring Boot 的 BOM 升级，不单独越过 BOM。
- eslint 带的 minimatch 10（GHSA-g3hv-75wg-m249，中）：只在 lint 时匹配仓库内的路径模式，eslint 自己的版本范围不允许 11。

**验收**：`./gradlew check` 与前端 `pnpm lint && pnpm typecheck && pnpm test && pnpm build`、`app:check`、`ext:check` 通过；对照结果中高与严重的条目为零。

**17zz6 状态**：✅ 已合并（#523）。

### 17zz7 删去 `PipelinedReadResumer`（2026-11-08，总控决定）

**缘由**：Reactor Netty 1.3.8（17zz6 随 Spring Boot 4.0.9）在排空流水线请求后自己继续读连接，16c-2 为 1.3.1–1.3.7 加的绕过不再需要（17zz6 中探针已改为断言这一点）。
它是平台内部的绕过、不是用户可感知的功能，由总控决定删去（2026-11-08）。

| # | 内容 |
|---|---|
| 17zz7-1 | 删去 `PipelinedReadResumer`（`NettyServerCustomizer`）及其单元测试（装入管线、交换结束后补读） |
| 17zz7-2 | 回归测试 `PipelinedReadingTest`：对不加任何处理器的 Reactor Netty 服务器，流水线请求立即答复后（含只带部分正文的 `POST`），同一连接上的下一个请求照常得到答复（各 20 个连接）；应用层的 `PipelinedRequestsIT`（Service Worker 守卫的 404 排在健康检查之后）照旧 |

**验收**：`./gradlew check` 通过；以上两个回归测试通过。

**17zz7 状态**：✅ 已合并（#524）。

### 17zz8 迁移的顺序检查（2026-11-08，总控排入）

**缘由**：`1.3/quizbuks` 上一个 PR 的 V80 在另一个 PR 的 V81 之后合入，Flyway 拒绝更旧的待应用版本，staging 部署两次失败并回滚。平台分支的序列（`db/jabiz`、示范应用）同样可能并行撞号或乱序。

| # | 内容 |
|---|---|
| 17zz8-1 | `tools/check-migration-order.sh <base> <head> [<序列>…]`：PR 新增或改名的 `V<n>__*.sql`（`git diff base...head`）必须大于 `<base>` 最新提交上同一序列的最大号，同一序列不重号；失败时写明"基线已到 V<m>，请改为 V<m+1>"。序列是目录的正则；缺省为平台的三条（`db/jabiz`、示范应用的 `db/migration` 与测试迁移 `db/testmigration`） |
| 17zz8-2 | `ci.yml` 作业 `migration-order`（PR 时，草稿也跑）：平台序列加应用分支 `.jabiz-migration-sequences` 中的序列 |
| 17zz8-3 | 离线测试 `tools/test/check-migration-order.test.sh`（14 例：落后、在后、三条序列各自独立、改名、重号、目标分支在 PR 之后前进、序列外的测试夹具、应用序列中基线 V81 而 PR 为 V80）；`docs/guide/version-lines.md`"迁移的顺序"（合并带迁移的 PR 之前再看一次基线） |

**验收**：重放 `1.3/quizbuks` 的 #505（以合入时的基线）报"基线已到 V81，请改为 V82"；重放平台的 #491（V63，基线 V62）通过；当前 `1.3/platform` 通过。

**17zz8 状态**：✅ 已合并（#530）。

### 17zz9 试发应用自己的告警规则（2026-11-08，总控排入）

**缘由**：告警的试发只经 `tools/ops/alert-fire-test.sh`（13 §7），但它只认平台的文件夹 `jabiz` 与平台规则的假数据，应用自己的规则（QuizBuks 的每日核对差异、Stripe、AI 暂停等）无法试发；
另外 17zzz 加的 `jabiz-keys-undeclared-sealed` 没有假数据，不带参数的 `fire` 在它那里中止。

| # | 内容 |
|---|---|
| 17zz9-1 | `ALERT_FOLDERS`（空格分隔，缺省 `jabiz`）：`rules` 与 `fire` 覆盖的文件夹（应用的文件以文件名为文件夹）；`ALERT_FAKES`：应用的假数据文件，每行 `<uid> timer <指标> <次数> [键=值…]`、`<uid> gauge <指标> <单位或 -> <值> [键=值…]`、`<uid> log <消息…>` 或 `<uid> skip <原因…>`（不能伪造，打印原因）；同一规则可有几行 |
| 17zz9-2 | `jabiz-keys-undeclared-sealed` 的假数据（仪表 `jabiz.keys.undeclared-sealed` = 1） |
| 17zz9-3 | 离线测试 `tools/test/alert-fire.test.sh`（CI，15 项，假的 `curl`）：缺省与 `ALERT_FOLDERS` 的文件夹；不带参数的 `fire` 对平台的每条规则都有假数据（`jabiz-metrics-absent` 除外，规则清单取自 `jabiz-alerts.yaml`，以后新加规则而忘了假数据即失败）；应用规则的四种行、一条规则多行、跳过、缺文件、未知的规则与种类、不反应的规则 |

**验收**：CI 绿；`13-observability-ops.md` §7"试发"写明应用规则的做法。

**17zz9 状态**：✅ 已合并（#534）。

### 17zz10 构建镜像时 Gradle 发行包的下载（2026-11-08，总控排入）

**缘由**：QuizBuks 的 CI 构建镜像时，wrapper 下载 `gradle-9.1.0-bin.zip` 连续两次在 10 秒处 SSL 读取超时（#539 的 run 42464310109），一次服务器变慢就让 CI 失败。
两个 Dockerfile 的 BuildKit 缓存挂载（`/root/.gradle`）在 CI 的一次性构建器之间不保留，每次构建都重新下载发行包；层缓存（`cache-from: type=gha`）则会保留。

| # | 内容 |
|---|---|
| 17zz10-1 | `gradle-wrapper.properties` 的 `networkTimeout` 10 s → 60 s |
| 17zz10-2 | 平台的 `Dockerfile`：`GRADLE_USER_HOME=/opt/gradle-home`；先只复制 `gradlew` 与 `gradle/wrapper`，在单独的一层中 `./gradlew --version` 下载发行包（失败后等 15、30、60、120 秒再试，共 5 次，约 4 分钟：services.gradle.org 转到 GitHub 的发行下载，后者曾连续几分钟答 504），这一层只随 wrapper 的文件失效，有层缓存的构建不再下载；缓存挂载只留依赖（`/opt/gradle-home/caches`）。应用的 Dockerfile 照此（QuizBuks 在同步时改） |

**验收**：CI 绿；镜像照常构建（compose 作业）。

**17zz10 状态**：✅ 已合并（#542）。

### 17zz12 应用的整套后端测试的时限（2026-11-08，总控排入）

**缘由**：`ci.yml` 的 `build-application`（应用分支的整套后端测试，QuizBuks 约 300 个测试类，多数是连接 PostgreSQL 的集成测试）时限 45 分钟；
QuizBuks 的 #545、#546、#547 用了 43.5–45 分钟，#545 到点被取消。

| # | 内容 |
|---|---|
| 17zz12-1 | `build-application` 的 `timeout-minutes` 45 → 75，先止血；把测试分片并行、压到 30 分钟内另作评估（结论报总控，先不做） |

**验收**：CI 绿；同步到 `1.3/quizbuks` 后 QuizBuks 的拉取请求不再到点取消。

**17zz12 状态**：✅ 已合并（#548）。

### 17zz11 登录与注册守卫读业务参数（2026-11-08，总控排入；决策 D79）

**缘由**：QuizBuks 的守卫（F-S2c2）要读受控的业务参数（如 `qb.tree.gate.sponsor-apply-node`），而守卫的数据此前只经 `loads()`（按用户编号读的行，D36、D66）。
需求方 2026-11-08 确认 D79（补充 D36 实现说明第 1 条与 D66 第 1 条，不取代）。设计 10 §15.17。

| # | 内容 |
|---|---|
| 17zz11-1 | core：`GuardParam.required/optional(键)`；`SignInGuard` / `SignUpGuard` 的缺省方法 `params()`；`SignInAttempt` / `SignUpAttempt` 加 `params()`（`ParamValues`），保留原有的构造器 |
| 17zz11-2 | runtime：`GuardParams` 按尝试的时间以系统身份一次读出全部守卫的参数（键取并集，必须有值优先），在预读之后读（同一事务、不并发）；必须有值的键没有值或读取失败即拒绝、不问守卫；不声明即不读 |
| 17zz11-3 | 启动检查（`SECURITY`）：键的格式（错误）、同一个键必须有值与可以未设置并存（警告）、`params()` 抛异常（错误） |
| 17zz11-4 | 示范：`app` 的 `PortalSignUpSwitch`（参数 `commerce.portal.sign-up-closed`，bool、可以未设置；原因 `commerce.sign-up-closed`，三语） |
| 17zz11-5 | 测试：`GuardParamTest`、`GuardParamsTest`、`SignUpGuardIT` 的示范开关（排定的关闭到时生效；匿名注册、登录后加入门户都被拒；其他入口不受影响） |

**验收**：CI 绿；同步到 `1.3/quizbuks` 后 S2 的守卫可用 `params()`。

**17zz11 状态**：✅ 已合并（#549）。

### 17zz15 守卫的预读：按参数值的条件与不按用户的读取（2026-11-08，总控排入；决策 D80）

**缘由**：QuizBuks 申请成为发起方的门槛（F-S2c2）要读参数所指的节点行（与用户无关）与本人在该节点上的点亮、撤销记录；预读此前只能读本人的全部行（至多 100 行）。
需求方 2026-11-08 确认 D80（补充 D36 实现说明第 1 条与 D66 第 1 条并扩展 D79，不取代）。设计 10 §15.18。

| # | 内容 |
|---|---|
| 17zz15-1 | core：`SignInLoad` 加条件（`whereParam(字段, 参数键[, 取值函数])`）、`SignInLoad.global(名, 数据视图)`、`paramKeys()`；三个参数的构造器与 `of` 不变 |
| 17zz15-2 | runtime：`SignInGuards` / `SignUpGuards` 先读参数再预读；条件值来自参数（经取值函数），缺值或为 null 即该项预读为空、不查库；函数抛异常即拒绝；global 预读在注册时也读 |
| 17zz15-3 | 启动检查（`SECURITY`）：条件字段不存在、参数键未在本守卫的 `params()` 中声明、global 没有条件（错误）；同名预读按形状比较（不比较取值函数）；`GuardLoadIndexCheck`：比较的列都不是索引首列（警告） |
| 17zz15-4 | 示范：`PortalSignUpSwitch` 的参数 `commerce.portal.launch-product`（SKU）与 global 预读 `launchProduct`，商品不存在或停售即 `commerce.launch-over`（三语） |
| 17zz15-5 | 测试：`SignInLoadTest`、`GuardParamsTest`、`GuardLoadChecksIT`、`SignUpGuardIT`、`PlatformCheckIT`（测试夹具的预读补上索引，`V1019`） |

**验收**：CI 绿；同步到 `1.3/quizbuks` 后 S2 的 F-S2c2（c2b）可按参数所指的节点预读。

**17zz15 状态**：✅ 已合并（#555）。

### 17zz13 应用的后端测试分片并行（2026-11-08，总控排入，采纳 17zz12 评估的方案 A）

**缘由**：QuizBuks 的整套后端测试在一台机器上 43–45 分钟（17zz12）。本地实测：297 个测试类，190 个 IT 类各起新的 Spring 上下文与 schema，测试一个接一个跑，
没有单个大类拖慢；分到几台机器上几乎按比例见效。

| # | 内容 |
|---|---|
| 17zz13-1 | `backend/build-logic` 的 `TestShards`：`-Pjabiz.test.shard=<i>/<n>` 只跑第 i 片的测试类（嵌套类随外层类）；按模块根目录的 `test-timings.txt`（`<类> <秒>`）由长到短分给当前最轻的一片（耗时超过 1 秒的类另加 5 秒，算上类之外的上下文启动），没列出的类按类名哈希；各片算出同一个分配。`backend/build.gradle.kts` 对所有测试任务生效 |
| 17zz13-2 | `tools/ci/test-timings.py`：由一次运行的 JUnit 结果写出 `test-timings.txt`（jqwik 容器的时长跨整个运行，改计其测试之和）；离线测试 `tools/test/test-timings.test.sh`（`app-paths` 作业） |
| 17zz13-3 | `ci.yml`：`build-application-shard` 三片（matrix，`fail-fast: false`）；第 1 片跑应用模块的 `check`（含 `platformCheck`、`spaCheck`），其余跑 `test`；报告的 artifact 按片命名；汇总作业 `build-application` 在全部分片成功时成功、分片被跳过时跳过，分支保护的必需检查名不变 |
| 17zz13-4 | 时限：各片暂留 75 分钟；分片稳定后改为 40 分钟（另一个 PR） |
| 17zz13-5 | （2026-12-07 补）`ci.yml`：每片无论成败都上传各类的 JUnit 结果（`test-results-shard-<i>`，只含 `TEST-*.xml`，留 7 天）：`test-timings.txt` 由一次绿的运行的三个 artifact 重新生成。缘由：QuizBuks 的时间表停在 11 月 12 日（387 / 537 个类），其余按类名分配，分片漂到 24–37 分钟并数次撞上 40 分钟时限；本机的用时是 CI 的 0.6–5.8 倍，不能用来分片，而 CI 此前只在失败时留下结果 |

**验收**：平台分支上 `build-application` 不运行，分片在应用分支上验证：QuizBuks 的同步 PR（带 `backend/quizbuks/test-timings.txt`）三片都绿、各约 15–20 分钟，汇总检查名为 `build-application`；
`TestShardsTest`（解析、读表、分配、每个类恰在一片、嵌套类）；本地 `:core:test` 分三片跑出的类与不分片完全相同。

**17zz13 状态**：✅ 已合并（#550）。

### 17zz14 大批写入的参数绑定（2026-11-08，F-S6 中发现）

**缘由**：
- QuizBuks 导入 100 题、三语的 Quiz 要 30 秒，不带翻译时 50 题 2 秒、100 题 8.5 秒、300 题 32 秒，接近平方增长；千题题库（F-S6）因此不可用。
- 原因：流程把插入缓存起来，以多行语句写出（每条至多 `WriteBatch.MAX_BINDS` = 30 000 个值）。`R2dbcStorageEngine` 把这些值逐个交给 `DatabaseClient` 的 `bind`；Spring 的执行规格每次 bind 都复制此前绑定的全部值，一条语句的绑定就是平方。
- 所有在一个事务里写很多行的流程都受影响，比如导入、复制、密钥轮换的大批。

| # | 内容 |
|---|---|
| 17zz14-1 | `R2dbcStorageEngine`：缓存的插入（`execute`）与带缓存写入的查询（`send`）把全部值放进一个 Map，以一次 `bindValues` 绑定；类型化的空值用 `Parameters.in(类型)`，即 `bindNull` 所用的同一个值。语句与语句数不变 |
| 17zz14-2 | 测试：`R2dbcStorageEngineStatementsTest`（按名称、按顺序一次绑定 5 000 个值）；`BulkWriteIT`（测试表 `it_bulk_row`，一个流程一次提交 3 000 行：修复后约 1.5 秒，修复前约 15 秒，断言 8 秒内） |

**验收**：CI 绿；`StatementBudgetIT` 不变；同步到 `1.3/quizbuks` 后，QuizBuks 导入 100 题三语约 1 秒，此前 30 秒（本地实测）。

**17zz14 状态**：✅ 已合并（#553）。

### 17zz16 应用测试分片的时限改为 40 分钟（2026-11-08，17zz13-4 的后续）

**缘由**：17zz13 的分片暂留 75 分钟，约定分片稳定后改为 40 分钟。QuizBuks 分片后的运行：#551 与 #557 三片各 13–18 分钟。

| # | 内容 |
|---|---|
| 17zz16-1 | `ci.yml` 的 `build-application-shard`：`timeout-minutes` 75 → 40（注释写明依据） |

**验收**：CI 绿（平台分支上分片不运行；下一个应用同步 PR 中三片在 40 分钟内完成）。

**17zz16 状态**：✅ 已合并（#560）。

### 17zz17 关闭时定时任务调度器不再报 TaskRejectedException（2026-11-09，S2 报告）

**缘由**：`:quizbuks:platformCheck` 结束（及任何上下文关闭）时，`JobScheduler.scheduleNext` 抛出两次 `TaskRejectedException`（"ExecutorService in shutdown state"），由 Spring 的 `TaskUtils$LoggingErrorHandler` 记为 ERROR。一个正在运行（或恰好触发）的任务结束后为自己安排下一次，而执行器已在 `stop()` 中关闭。结果不受影响，只有误导的错误日志。

| # | 内容 |
|---|---|
| 17zz17-1 | `JobScheduler`：`stop()` 一开始即置 `stopping`，`scheduleNext` 此后不再提交；与关闭竞争而被拒绝的提交在 `stopping` 时视为预期，正常运行中的拒绝照旧抛出。宽限期与 `runner.stop()` 的顺序不变 |
| 17zz17-2 | 测试：`JobSchedulerShutdownTest`（任务运行中关闭，断言无 ERROR 日志；修复前失败） |

**验收**：`:runtime:check`、`:app:test --tests '*Job*'` 绿；`:app:platformCheck` 输出无 `TaskRejectedException`。

**17zz17 状态**：✅ 已合并（#586）。

### 17zz18 账本：科目 + 第一维度的索引（2026-11-12，QuizBuks F-M5）

**缘由**：应用要在钱包锁内加总某科目对某个 `dimension_1` 取值的全部历史（经 SQL 模板，`WHERE accountId = ? AND dimension1 = ? GROUP BY direction`）。现有的两个单列索引各读整个科目或整个取值的分录。

| # | 内容 |
|---|---|
| 17zz18-1 | 迁移 `V66`：同名索引存在且 INVALID 时先在 `DO` 块中删去（普通 `DROP INDEX`；有效的从不删。锁表只有在没有会话还在建时才短暂：别的客户端会话（`backend_type = 'client backend'`；看不到类型的交给等锁时限）持有该表的 SHARE UPDATE EXCLUSIVE 锁即 `RAISE` 不排队，删除等锁至多占位符 `drop_lock_timeout`，缺省 `3s`，`PlatformScriptPlaceholders`），再 `CREATE INDEX ${concurrently} IF NOT EXISTS ledger_entry_version_account_dimension_1_idx ON ledger_entry_version (account_id, dimension_1) WHERE dimension_1 IS NOT NULL`（不带 `INCLUDE`：模板的时态外壳另按 `is_deleted`、`effect_start_time` 过滤，总要读表）。平台迁移中第一个并发建索引（决策 D81）：`V66__….sql.conf` 设 `executeInTransaction=false`；占位符 `concurrently` 由 `PlatformSchemaMigration` 缺省设为 `CONCURRENTLY`，并行迁移多个 schema 的测试设为空；平台脚本的 Flyway 用会话级咨询锁（`PlatformScriptPlaceholders.NON_TRANSACTIONAL_LOCK`，只作用于平台那一次运行，应用不需设置）。实测：默认的事务级锁在另一条连接上开着事务，建索引等它的 virtualxid、Flyway 等建索引，永远等下去。不加列、不改名，封存与只追加触发器不受影响 |
| 17zz18-2 | 平台迁移的锁等待时限 `jabiz.schema.migration.lock-timeout`（缺省 `0s` 不限；设了即以 Flyway 的 `initSql` 对平台迁移的连接 `SET lock_timeout`，接在应用的 `initSql` 之后） |
| 17zz18-3 | 启动检查 `SCHEMA`（`SchemaIndexChecks`）：默认连接池当前 schema 的 INVALID 索引一律为警告（从不阻止启动），按"可能正在建"（`pg_stat_progress_create_index` 或另一会话持有该表的 SHARE UPDATE EXCLUSIVE 锁）、`REINDEX CONCURRENTLY` 的临时索引、失败留下的三种说法；仪表 `jabiz.schema.invalid-indexes`（不计可能正在建的）与告警 `jabiz-schema-invalid-indexes`（`for: 15m`；13 §7，`alert-fire-test.sh` 的假数据） |
| 17zz18-4 | 已合并的迁移不改：撤回对已合并的 `V62` 的注释修改（其校验和不变），`tools/check-migration-order.sh` 拒绝修改、删除、改名基线已有的迁移与增改删其 `.sql.conf`（PR 自己的迁移照旧可改）；例外文件 `.jabiz-migration-exceptions` / `.jabiz-app-migration-exceptions`（每行 `<路径> <YYYY-MM-DD> <原因>`）只允许原样改名尚未上线的已合并迁移（`version-lines.md`） |
| 17zz18-5 | 测试：`LedgerAccountDimensionIndexIT`（索引有效、不带 INCLUDE；以平台发出的模板语句与其绑定值 EXPLAIN，计划读该索引）、`ConcurrentIndexMigrationTest`（同名 INVALID 索引被重建、有效的保留；别的会话仍在建时立即报错、repair 后完成；删除等锁超过 `drop_lock_timeout` 即失败；锁等待超时使 V66 记为失败 → 下次启动停在校验 → repair → 完成；`initSql` 的拼接）、`SchemaIndexChecksIT`（失败的并发建唯一索引 → 警告与仪表 1；持有表锁时为"可能正在建"、仪表 0；删去后为 0；应用自己的 Flyway 仍用事务级锁）、`check-migration-order.test.sh`、`alert-fire.test.sh` |
| 17zz18-6 | 文档：设计 11 §1.5、13 §2 与 §7、决策 D81（已确认，需求方 2026-11-12）、运维要点 §6（直连数据库、长事务、锁等待时限、大表时放宽启动探针或先单独迁移、repair）、`CLAUDE.md` 第 4 节 |

**验收**：`:runtime:check`、`:app:platformCheck` 绿；封存、`SealedColumnsHistory`、`StatementBudgetIT`、账本测试不变。

**17zz18 状态**：✅ 已合并（#631）。

### 17zz19 对话框缺省的高度上限（2026-11-12，QuizBuks e2e 中发现）

**缘由**：`@jabiz/ui` 的 `DialogContent` 没有高度上限，也不滚动：内容比屏幕高时，对话框（固定定位，背后的页面不滚动）末尾的确认按钮被挤出屏幕、无法到达。QuizBuks 的 e2e 中实际发生过，应用当时在 4 个对话框上临时加了类。

| # | 内容 |
|---|---|
| 17zz19-1 | `DialogContent` 与 `AlertDialogContent` 的缺省类加上 `max-h-[calc(100dvh-2rem)] overflow-y-auto`（`cn` 即 tailwind-merge：调用者的 `max-h-*`、`overflow-*` 替换缺省，`CommandDialog` 的 `overflow-hidden` 照旧）；Javadoc 写明固定页脚的做法 |
| 17zz19-2 | 核对现有对话框：平台前端与 `@jabiz/ui` 中没有自定义 `max-h` 或固定页脚的对话框（`FilePreview` 的图片 `max-h-[75vh]` 在框内，不冲突），示范应用（门户、扩展）不用 `Dialog` |
| 17zz19-3 | 测试：Vitest `dialog.test.tsx`（缺省类、调用者替换、警示对话框，`expectAccessible` 亮暗两种）；Playwright `e2e/dialog-height.spec.ts`（320×420 窗口，会话页"结束会话"对话框填 30 行原因：确认与取消按钮都能滚动到并完整在视口内，框不超出视口，axe 亮暗两种）。去掉修改时该测试失败（确认按钮不在视口内），恢复后通过 |
| 17zz19-4 | 文档：设计 12 §12 |

**验收**：前端 lint、typecheck、全部 Vitest 绿；e2e 全绿。

**17zz19 状态**：✅ 已合并（#639）。

### 17zz20 合并读取的代价从乘积改为和（2026-11-12，QuizBuks 替换题库时发现）

**缘由**：`QueryEntities.all`（几个互不依赖的查询一条语句，16p T5）生成 `FROM (VALUES (0), (1), …) k LEFT JOIN b0 ON k.jabiz_q = 0 LEFT JOIN b1 ON k.jabiz_q = 1 …`。条件只涉及外侧的编号，PostgreSQL 只能以嵌套循环逐对检验：结果是各查询之和，处理的却是乘积。QuizBuks 的题目、选项、译文三个查询合起来约 7,900 万行对、8.9 秒，超过 5 秒的查询时限。

| # | 内容 |
|---|---|
| 17zz20-1 | `R2dbcStorageEngine.executeQueries`：`LEFT JOIN LATERAL (… WHERE k.jabiz_q = i) bi ON true`，编号成为各读取内的一次性条件（One-Time Filter），每个读取只在自己那一行执行。列、类型、行号、排序与拆分不变，仍是一条语句（`StatementBudgetIT` 不变）。比较过的写法：`UNION ALL` 加标记不可行（其他读取的列只能是无类型的 NULL，多路合并时先解析为 text，遇 uuid 等报 "UNION types text and uuid cannot be matched"）；`FULL JOIN … ON false` 同样线性，但依赖优化器对常量假条件的特例 |
| 17zz20-2 | 测试 `CombinedReadCostIT`（先写，旧写法上失败）：300、1,200、3,000 行的三个读取合成一条，每个读取的行与单独读取相同；实际执行的语句以绑定的值 `EXPLAIN (ANALYZE)`，Memoize 开与关两种计划中，任何一步处理的行（返回的行 × 循环次数，加过滤掉的行）不超过读取行数之和的 20 倍。实测：旧写法 4,504,500，新写法 4,500 |
| 17zz20-3 | 文档：决策 D46 第 7 项后加一行带日期的说明（原文不改，规则不变）、设计 03 §3.1 |

**验收**：`:runtime:check`、`WriteCombiningIT`、`StatementBudgetIT`、`CombinedReadCostIT` 绿。

**17zz20 状态**：✅ 已合并（#648）。

### 17zz21 时态实体的连续删除先预读（2026-11-12，QuizBuks 替换题库时发现）

**缘由**：删除时态实体时，平台每行读一次它的版本、每种指向它的引用读两次（当前与以后生效的版本）、读一次法律保全，墓碑在下一行读同一张表之前逐行写出。没有引用的实体每行 3 条语句，1.9 万行约 39 秒（S3 实测）。

| # | 内容 |
|---|---|
| 17zz21-1 | `DatasetEntityManager` 把一次提交中连续删除同一时态实体的变更分为一段，第一个删除之前预读（`DeletePrefetch`，只在这一段的 Reactor 上下文中）：`TemporalStore.loadAll`（这些实例的版本，`= ANY`）、每种引用一条"当前"（逐行检查所用的计划，以 `unnest(:targets) JOIN LATERAL (… LIMIT 1)` 逐个目标探测，找到第一个引用者即止；引用者视图的当前切片不能带入条件时，一次读切片、只取被引用的目标）与一条"以后生效"（`TemporalStore.referrersLater`，同样逐个目标、带上限）、`DeletionGuard.holdsInForce`（法律保全，一次）。自引用要知道引用者是谁，每个目标至多读 `jabiz.storage.delete-prefetch.max-referrers`（缺省 100）个，超出即该行照旧查库。按 `jabiz.storage.delete-prefetch.chunk-size`（缺省 1000，上限 30000）分块。只读或只写一次的实体、没有数据视图或字段不能这样问的引用不预读 |
| 17zz21-2 | `TemporalWriter.delete` 先取预读的版本（每个实例取一次，同一实例再删一次时照旧查库）；引用检查与保全检查先问预读：自引用的引用者在同一段中先被删除时，该行照旧查库，所以结果与逐行时相同。删除照旧逐行经 `VersionAppender` 规划、检查、追加墓碑与审计 |
| 17zz21-3 | 应急开关 `jabiz.storage.write-batching.enabled=false`（以及 `WriteBatching.statementByStatement`）时不预读，与原来逐行相同 |
| 17zz21-4 | 语句数（`StatementBudgetIT`）：一次删 5 个没有引用的实例 7 条（开关关闭时 19 条）；被自身、另两个时态实体与一个普通实体引用的（`ItPrice`）14 条（54 条），在分块之内与行数无关。预读出错（如引用者的查询超时）会先于这一段中前面各行自己的错误报出，只在异常情况下可见 |
| 17zz21-5 | 测试 `TemporalDeleteBatchIT`（块大小 3、自引用上限 2；`TemporalDeleteBatchWithoutHeldWritesIT` 在开关关闭时再跑一遍）与测试夹具 `ItDeleteFixtures`（`ItTag`：时态、可预定、发布变更事件；`ItPriceMark`：普通实体；测试迁移 V1020）：版本按块读、墓碑一条语句写出、表上没有 UPDATE / DELETE；`ItNote`、`ItPrice`、`ItTag` 与逐行删除的版本（含生效时间）、操作项、审计（含前值）、事件逐项相同，事件确有，墓碑只有一个操作号且与操作项一致；拒绝与逐行时相同（同一行、同一违规、整批不写入）：被时态实体引用、被普通实体引用、自身与另一实体以后生效的版本中的引用、自引用（两种顺序，以及超过上限的引用者）、法律保全、同一实例在一段中出现两次、一段中间版本过期（409）、经带范围的视图越界（404）；一个目标被 50,000 行引用时 422 照旧，语句数有界，引用探测的执行计划中任何一步处理的行少于 100；同一提交中先插入、先更新再删除；封存与校验完好。去掉预读时语句数的断言失败 |
| 17zz21-6 | 实测（`TemporalDeleteTimingIT`，按需运行：`JABIZ_TEST_DELETE_TIMING=19000`；本机 PostgreSQL 16，190 次提交、每次 100 行）：19,000 行的删除，预读前 43.3 秒，预读后 7.4 秒 |
| 17zz21-7 | 文档：决策 D46 后加一行带日期的说明（不改变 D46 的规则）、设计 06 §3.1、`CLAUDE.md` 第 4 节"语句数" |

**验收**：`:runtime:check`、`TemporalDeleteBatchIT`、`StatementBudgetIT`、`WriteCombiningIT` 绿。

**17zz21 状态**：✅ 已合并（#650）。

### 17zz22 注销提示的预读：个数、合计与固定条件（2026-11-13，QuizBuks 发现）

**缘由**：应用以 `PersonalDataEraser.loads()` 为"申请注销前的提示"读数据，原来只能读"用户字段 = 本人"的整行，至多 100 行、超出即整个申请失败（`ErasureNotices`）。QuizBuks 的学者兑换券、发起方的发布与现金奖励都可能超过 100 行，这些人因此申请不了注销；而提示只需要个数（按状态）或合计。

| # | 内容 |
|---|---|
| 17zz22-1 | core `ErasureLoad`：读法 `ROWS`（`of`，照旧）、`COUNT`（`count`）、`SUM`（`sum(…, 字段)`）；`.where(字段, 值…)` 加固定条件（一个值为等于，几个为 `IN`，几个条件都要成立；值是代码中的常量）。原来的三参数构造与 `of` 不变 |
| 17zz22-2 | core `ErasureSubject`：加 `counts`、`sums`，以 `count(名)`（long）、`sum(名)`（BigDecimal）取用；名字没有声明或读法不对时抛错，不给 0；以 `rows(名)` 读个数或合计的预读也抛错（改成 `count` 后残留的 `rows` 不会让提示悄悄消失）。原来的两参数构造保留 |
| 17zz22-3 | runtime：`ErasureNotices` 按读法读：整行照旧至多 100 行（多取一行发现超限）、个数用 `DatasetEntityManager.count`、合计用新的 `DatasetEntityManager.sum` → `StorageEngine.sum`（`SELECT coalesce(sum(列), 0) …`，列名来自元数据并经 `SqlIdentifiers.require`，值都参数绑定）；都在数据视图的范围内、时态实体读当前版本；`sum` 自己也拒绝敏感、遮蔽与非数值的字段（纵深防御） |
| 17zz22-4 | 启动检查（`AccountDeletionChecks`，类别 `ERASURE`）：条件或合计的字段不存在、是敏感或遮蔽的字段、条件要用的运算（一个值为等于、几个为 `IN`）字段不允许、条件的值字段保存不了（字典外的码、不是 UUID 的引用或主键：以查询编译器的转换检查，与读取时相同）、合计的字段不是数值或金额、同名的预读读法或条件不同 → 错误 |
| 17zz22-5 | 语句数：每个预读一条语句（与原来相同），个数与合计只返回一行、与行数无关；示范应用 `CustomerPersonalData` 改用 `count` |
| 17zz22-6 | 测试：core `ErasureLoadTest`；`ErasureLoadTotalsIT`（测试夹具 `ItErasureFixtures`、测试迁移 V1021：一人 150 行，个数、按状态的个数、合计、两个条件、没有行的合计为 0，五个预读五条语句；数据视图的固定范围照旧；读整行 150 行照旧报错，加条件后读得到 30 行；时态实体的个数；启动检查的十二种错误（含不能做等于比较的用户字段、不是 UUID 的引用）；同名的预读条件顺序不同或 `10` 与 `10L` 视为相同；时态实体两个版本加一个墓碑时个数为 1、合计取当前版本）；`AccountDeletionIT`、`ErasureIT` 照旧 |
| 17zz22-7 | 文档：设计 10 §17.3（示例、预读、启动检查、测试）、21 §2.5、决策 D62 后加一行带日期的说明（不改变 D62 的规则）、`CLAUDE.md` 第 4 节"账号删除" |

不做：`SignInLoad`（登录与注册守卫的预读）的 100 行上限与按参数的条件不变；几个预读不合成一条语句。

**验收**：`:core:test`、`:runtime:check`、`ErasureLoadTotalsIT`、`AccountDeletionIT`、`ErasureIT` 绿；`/code-review` 与 `/security-review` 的结果写在 PR 中。

**17zz22 状态**：进行中。

### 17zz23 首发配置：一个配置文件，启动即完成首发初始化（2026-11-18，QuizBuks F-LAUNCH）

**缘由**：全新系统的初始化原来要两位管理员按步骤操作，需求方要求"不要页面，必须更简单"。计划与审查见 QuizBuks 应用分支的 `docs/quizbuks/plans/impl/F-LAUNCH.md`（需求方已确认）。设计 23。分三个 PR：17zz23a（运行器）、17zz23b（内容阶段的三项能力与 D82）、17zz23c（账号与等人阶段）。

| # | 内容 |
|---|---|
| 17zz23a-1 | core `com.jabiz.firstlaunch`：`FirstLaunchHandler`（应用的扩展点）、`FirstLaunchConfig`、`FirstLaunchAccount`、`FirstLaunchStep`、`FirstLaunchResults`、`FirstLaunchProblem` |
| 17zz23a-2 | runtime `FirstLaunchConfigReader`：主文件（YAML）、配置哈希（目录中每个文件）、平台的段与问题（版本、域名白名单、账号、秘密形状的键、符号链接与大小）；`FirstLaunchConfig.Files` 只读目录之内 |
| 17zz23a-3 | runtime `FirstLaunchRunner`：启动时的判断（没有配置、核对模式、试运行、已有用户、运行中、失败、内容完成、已结束）、整份校验即启动失败（含与引导管理员、`.always` 互斥）、应用就绪后在后台执行内容阶段、失败即记录并退出、另一实例运行时等待与过时判断 |
| 17zz23a-4 | 流程 `FIRST_LAUNCH_START`、`FIRST_LAUNCH_RECORD`（`internal()`）、`FIRST_LAUNCH_STEP`（`entryOnly()`，步骤以子流程运行，请求编号 `first-launch-<运行>-<步骤键>`）；迁移 V67：`sys_first_launch_run`（单例）、`sys_first_launch_event`（状态机） |
| 17zz23a-5 | 就绪门 `FirstLaunchGate` / `FirstLaunchGateWebFilter`：内容阶段中 503 `FIRST_LAUNCH_IN_PROGRESS` + `Retry-After`；错误码与三种语言的日志文字 |
| 17zz23a-6 | 平台各部分的扩展点 `FirstLaunchPlatformSteps`（17zz23c 的账号接在这里）、`FirstLaunchRuns` |
| 17zz23a-7 | 测试：core `FirstLaunchTypesTest`；runtime `FirstLaunchConfigReaderTest`；`FirstLaunchIT`（503、等待的步骤、步骤间的输出、至多一次运行、内容阶段结束后不再有步骤与失败、只追加）、`FirstLaunchFailureIT`（失败的记录、退出码、之后的启动失败）、`FirstLaunchStartupIT`（已有用户不执行、全部问题一次报告、试运行不写、核对模式） |
| 17zz23a-8 | 文档：设计 23、指南 `first-launch.md`、`CLAUDE.md` |
| 17zz23b-1 | 决策 D82：首发配置的内容阶段对 D23、D40 的窄例外（参数初值发布、首发审批、首发代行），`CONTENT_DONE` 后永久关闭 |
| 17zz23b-2 | runtime `FirstLaunchPowers`（是本运行的步骤、仍在内容阶段、对象是本运行做的、从未有过凭据的账号）、步骤 `FirstLaunchCheck`；core `FirstLaunchHandler.publishableControlKeys()`（原 `settableParams`）、`actingProcesses()` |
| 17zz23b-3 | `CONTROL_CHANGE_FIRST_LAUNCH_PUBLISH`（`subProcessOnly()`，发布人 `first-launch`）、`APPROVAL_FIRST_LAUNCH_DECIDE`（`subProcessOnly()`，每级一条决定 `first-launch:<级>`，理由为配置哈希，带限额的级拒绝，照常发 `jabiz.approval.approved`）；运行器与 `FIRST_LAUNCH_STEP` 的代行（`asAccount`） |
| 17zz23b-4 | 测试 `FirstLaunchPowersIT`：内容阶段中发布审批规则与参数、以本运行建的账号送审、两级审批由首发批准并发出事件；未列出的目标键、非本运行的请求与提议、非步骤的请求编号、陌生的用户、未列出的代行流程都被拒；内容阶段后三项能力都被拒 |
| 17zz23b-5 | 文档：决策 D82、设计 23 §6、04 §9.1、10、18 §3.5、`CLAUDE.md` 第 4 节"审批与职责分离" |
| 17zz23b-6 | 审查修正：三项能力按 `op_process` 血缘判断（顶层是本运行的 `FIRST_LAUNCH_STEP`），不再看请求编号；`RequestContextWebFilter` 替换客户端给出的 `first-launch…` 请求编号；参数初值发布只限受控参数与审批规则、提议人须是系统；"从未有过凭据"含会话与成功的登录；启动检查 `FIRST_LAUNCH`；`FirstLaunchActing` 与架构测试；过时的运行由另一实例先记失败时照样启动失败 |
| 17zz23b-7 | 测试：`FirstLaunchPowersIT` 的探查改为真实的步骤（伪造的请求编号、账号调用发布、带限额的级、本人有了密码后不再代行）；`FirstLaunchFailureIT`（失败后不再有步骤）；`FirstLaunchStartupIT`（与 `.always` 互斥）；`FirstLaunchStaleIT`（超时的运行由下一次启动记为失败，运行中的实例随之退出）；`RequestContextWebFilterTest` |
| 17zz23c-1 | 账号：平台步骤 `FirstLaunchAccountSteps`（`waiting-role`、`account:#n`，代号不进 `op_process`）、待命角色 `FIRST_LAUNCH_PENDING` 与 `WaitingRoleWriteCheck`（`FIRST_LAUNCH_ROLE_RESERVED`）、V68 `sys_first_launch_account`；校验入口接受待命角色、邮件开启 |
| 17zz23c-2 | 等人阶段：任务 `jabiz.first-launch`（`FIRST_LAUNCH_ADVANCE`：邀请与再邀请、授予、管理员最后且须指纹确认、撤下待命角色、`DONE` / `EXPIRED`、报告 `FIRST_LAUNCH_REPORT`） |
| 17zz23c-3 | 改邮箱的补救（D83）：`FIRST_LAUNCH_EMAIL_REVISE`、`CredentialChain` 的窄例外、`ConfigShape`、`FirstLaunchRevisions`、`REVISED` |
| 17zz23c-4 | 测试：`GrantPlanTest`、`EmailRevisionTest`、`ConfigShapeTest`、`CredentialChainTest`、`FirstLaunchAccountsIT`、`FirstLaunchWaitingIT`、`FirstLaunchExpiryIT`；文档：设计 23 §8、D83、10 §15.14、指南、`CLAUDE.md` |
| 17zz23c-5 | 抹除：`ErasurePurger` 也清除用户邮件（如邀请）的审计记录中的地址与参数（原来遗漏，与首发无关的已有缺口，由首发账号的全库搜索发现） |
| 17zz23d-1 | 文件步骤：core `FirstLaunchStep.file`、`FileSource`（策略、相对路径、取出字节、名称），`FirstLaunchHandler.filePolicies()`；文件步骤必须代行；runtime `FirstLaunchFiles`（声明的策略，经 `FileUploadService.storeGenerated` 存储后在 `FIRST_LAUNCH_STEP` 之下以子流程 `FIRST_LAUNCH_FILE_REGISTER` 登记为该账号的上传：行锁、内容阶段、代行条件，登记失败删除对象；输出文件编号），配置目录的文件按启动时的摘要读取（新增、改写即拒绝），运行器先于代行流程的检查处理文件步骤，启动校验与试运行一次报全文件步骤的问题；启动检查 `FIRST_LAUNCH` 要求策略存在、不空白；架构测试 |
| 17zz23d-2 | 测试 `FirstLaunchFilesIT`：从包中取出的图片以代行存储（上传者为该账号、重新编码、文件名不进记录）；带 EXIF/GPS 的 JPEG 存储后不含 GPS；`privateMetadata()` 策略得随机编号；试运行输出含文件步骤；登记的父流程是 `FIRST_LAUNCH_STEP`；出目录的路径、绝对路径、中途的符号链接、启动后新增或改写的文件、不是图片的内容、超出策略大小、未声明的策略、取出为空、系统身份、非本运行的账号、有会话的账号都被拒且不留下行；内容阶段后被拒。`FirstLaunchConfigReaderTest`（摘要）。`FirstLaunchChecksTest`（不存在的策略）。文档：设计 23 §6、D82 补充、`CLAUDE.md` 文件 |
| 17zz23c2-1 | 账号就绪后的应用步骤：`FirstLaunchHandler.whenAccountReady`、`accountReadyProcesses()` 与启动检查、选项 `r…`、`FIRST_LAUNCH_ACCOUNT_READY`、V69 `sys_first_launch_ready`（每步一次）、失败不影响他人并列入报告；测试 `FirstLaunchReadyChecksTest`、`FirstLaunchReadyIT`；设计 23 §9 |
| 17zz23e | #740 复核的后续：文件步骤的问题与排除的设置一次报全，文件步骤的账号须是配置中的、且其建号步骤在前；启动检查拒绝以 `FIRST_LAUNCH_*` 作代行流程；架构测试只允许 `runtime.file` / `external` / `firstlaunch` 依赖 `FileUploadService`；`FirstLaunchFilesIT` 断言被拒的步骤不留下行与存储的对象；文档：设计 14 §13、`CLAUDE.md` 的 `sys_file` 写入途径、`FirstLaunchFiles` 类注释 |

### 17zz24 子流程只读已存储的状态：写明并留痕（2026-11-18，QuizBuks S6 报告）

**缘由**：流程先 `ctx.changes().update` 用户的邮箱、再以 `CallProcess` 调用 `SEC_USER_INVITE`，邀请检查并寄到**旧地址**。查明不是 D46"读之前写出"的漏洞：`AddressVerifiable`（`ProtectedGrants.credentials`）与收件人解析都经 `StorageEngine.select`，引擎的缓冲写入在读其表之前一律先写出；原因是 `ctx.changes()` 登记的变更要到流程结束或 `SaveChanges` 才提交，`CallProcess` 不替父流程提交，子流程读到的是已存储的状态。总控决定不改行为（改了会动 D11 的语义与所有子流程调用点的语句数），写明并留痕。

| # | 内容 |
|---|---|
| 17zz24-1 | 测试 `CallProcessSeesOnlyCommittedChangesIT`（真实 PostgreSQL）：父流程先 `SaveChanges` 再调 `SEC_USER_INVITE`，子流程看得到新地址（邀请被拒 `INVITATION_ADDRESS_CHANGED`）；不 `SaveChanges`，邀请寄给旧地址、新地址在父流程结束时才存储 |
| 17zz24-2 | `CallProcess`：带着未提交变更调用子流程时记 DEBUG 日志（不刷 WARN）；Javadoc 写明 |
| 17zz24-3 | 文档：设计 06 §2.1（`SaveChanges` 一行）与 §5（父流程登记、尚未提交的变更对子流程不可见） |

**验收**：`CallProcessSeesOnlyCommittedChangesIT` 绿；`StatementBudgetIT` 不受影响（只加日志）。

**17zz24 状态**：草稿 PR 待合并。

### 17zz26 Gradle 拉依赖遇到 429 时多等一会儿再试（2026-11-18，QuizBuks 的 e2e 冷启动失败）

**缘由**：QuizBuks 的 e2e 与 package 作业在冷启动的运行器上解析 `spring-boot-gradle-plugin:4.0.9` 的依赖（`spring-boot-buildpack-platform`、`spring-boot-loader-tools`、`spring-core`）时，Maven Central 对共享出口返回 429（`Could not GET … Received status code 429`）或 `Could not find`（#737、#739）。Gradle 9.1 已把 408、429 与 5xx 当作暂时的网络问题并指数退避，但只试 3 次、首次间隔 1 秒，不够。与 17zz25（`pluginManagement` 列出仓库，#745）配合：那一项让根工程直接问 Central，这一项让它在被限流时多等。

| # | 内容 |
|---|---|
| 17zz26-1 | `backend/gradle.properties`（新）：`systemProp.org.gradle.internal.network.retry.max.attempts=6`、`…network.retry.initial.backOff=2000`（传输层，每次下载）；`…repository.max.tentatives=5`、`…repository.initial.backoff=1000`（仓库访问层，模块元数据） |
| 17zz26-2 | 核对属性名与默认值取自 Gradle 9.1 的类（`NetworkOperationBackOffAndRetry`：3 次、1000 毫秒；`NetworkingIssueVerifier` 对 408、429 与服务器错误重试；`ErrorHandlingModuleComponentRepository`：`max.tentatives`、`initial.backoff`）；本地以 `-Dorg.gradle.internal.repository.max.tentatives=0` 验证构建读取该属性（解析报 "Unexpected state"，不设时正常） |

**验收**：本地联网 `./gradlew :core:compileJava` 通过；CI 绿。429 本身无法在本地复现，效果以之后冷启动的运行为准。

**17zz26 状态**：草稿 PR 待合并。

### 17zz27 测试系统的标志改为不占版面的角标（2026-11-21，需求方）

**缘由**：16zd 的 `EnvironmentBanner` 是占着页面最上方一行的通栏横条，影响测试页面的版面（需求方："取消网站试测试的标志，换个提示方式，目前这个提示放在页面最上方，占位置，影响测试页面"）。改成固定在页面一角的小角标，仍让人一眼知道不是正式系统。

| # | 内容 |
|---|---|
| 17zz27-1 | 设计：17 §3.2（测试系统的标志）、12 §（入口页的提示区）、指南 `app-spa.md` |
| 17zz27-2 | `@jabiz/ui` 的 `EnvironmentBadge`：固定在左下角（让出安全区，不遮右下角）、略透明（90%）的小胶囊（警示图标 + 大写环境名，悬停与读屏给出"测试环境，不是正式版"），"收起"变小圆点、再点展开，收起状态只按标签页记在 `sessionStorage`（`try/catch`）；仍是 `role="note"` 带无障碍名称、文档标题前缀 `[名字]` 不变；正式系统与尚未读到时什么也不显示。`EnvironmentBanner` 保留为别名；`AppShell` 与 `AuthFrame`/`EntryLayout` 不再给它留版面 |
| 17zz27-3 | 三语消息（收起、展开）；Vitest（`environment-badge.test.tsx`、`app-shell`、`entry`、`LoginPage` 受影响的断言）与 Playwright（`login.spec.ts`），亮暗两种外观过 axe |

**验收**：前端 lint、typecheck、全部 Vitest 绿；`pnpm check:api` 不变；e2e 的登录页断言绿。QuizBuks 侧受影响的断言等同步后在 `1.3/quizbuks` 另提。

**17zz27 状态**：✅ 已合并（#749）。后续修正（#755，不另立阶段号）：QuizBuks 的 e2e（axe 的 `target-size`）指出角标的收起键只有 20 px，改为 24 px（`size-6`），与收起后的小圆点一致。又一处修正（不另立阶段号）：QuizBuks 的 e2e 发现角标挡住了「我的」页的退出键。胶囊本体改为 `pointer-events-none`，只有收起键与小圆点接收点击，除此之外角标不截任何点击；展开 6 秒（`autoCollapseMs`，0 为不自动收起）后自动收成小圆点（照旧只按标签页记住），收起时读屏仍读到环境名与说明。测试：Vitest（`environment-badge.test.tsx`）与 Playwright（`login.spec.ts`，角标所在处取元素不是角标）。

### 17zz28 CI 的 Gradle 依赖只下载一次（2026-11-21，#745 之后仍 429）

**缘由**：每个作业的 `gradle/actions/setup-gradle` 缓存按作业名分键、拉取请求上只读，作业之间不共用；1.3/quizbuks 的推送上没有任何作业写缓存（`ci.yml` 只在 `*/platform` 的推送上跑，`quizbuks.yml` 只在拉取请求上跑），所以 QuizBuks 的拉取请求只取到旧条目（#751 的 e2e (1/3)：缓存恢复了，但没有 `spring-core:7.0.10`，向 Central 取即 429），几个拉取请求同时跑时一起冷下载。

| # | 内容 |
|---|---|
| 17zz28-1 | 组合动作 `.github/actions/gradle-deps`：以 `backend/**/*.gradle.kts`、`gradle.properties`、包装器属性的哈希为键（`gradle-deps-v1-<OS>-<哈希>`，退回同前缀的最新条目），`actions/cache/restore` 取 `~/.gradle/caches/modules-2` 与 `~/.gradle/wrapper/dists`，`setup-gradle` 只校验包装器（`cache-disabled`）；`save: 'true'` 时停守护进程、去掉锁文件后 `actions/cache/save` |
| 17zz28-2 | `ci.yml`：`build`、`build-application-shard`、`e2e` 都用它；`*/platform` 的推送在 `build` 通过后保存，拉取请求只读（不写进别人读的缓存） |
| 17zz28-3 | 应用分支照用：1.3/quizbuks 另提，`quizbuks.yml` 在线分支的推送上加一个保存缓存的作业，其余作业只恢复 |

**验收**：`*/platform` 推送后的运行里出现 `gradle-deps-v1-Linux-…` 的保存；之后拉取请求的 Gradle 作业恢复到它，构建日志里不再向 Central 下载已有的依赖。

**17zz28 状态**：草稿 PR 待合并。

### 17zz29 首发报告按说明列出就绪账号未运行的步骤（2026-11-21，QuizBuks #747）

**缘由**：首发报告"就绪账号的应用步骤没有运行"一行列出的是步骤的键（`FirstLaunchStep.key`）。键是处理器自己的标识，随运行记录、不能含账号代号（QuizBuks 的成员步骤为 `::`），读报告的人看不懂。

| # | 内容 |
|---|---|
| 17zz29-1 | `ReadySteps.notRunDescribed`：与 `notRun` 同一判断，按步骤的说明（`describedAs`，没有说明时即键）列出；报告（`FirstLaunchWaiting.remaining`）改用它。等待的判断（`waitingFor`）与运行记录仍用键 |
| 17zz29-2 | `ReadyStepsTest.theReportNamesAStepByItsDescription`；`FirstLaunchReadyIT` 的步骤带说明，断言报告列出说明 |

**验收**：`:runtime:test --tests '*ReadyStepsTest'`、`:app:test --tests '*FirstLaunchReady*' --tests '*FirstLaunchWaitingIT'` 绿。不需要迁移。

**17zz29 状态**：草稿 PR 待合并。

### 17zz30 时间线式的外观：只有图标的底部菜单、文字宽的标签指示条、开放式入口页（2026-11-24，QuizBuks Q113）

**缘由**：QuizBuks 的学者 App 照 X 的布局与操作改版（QuizBuks `docs/quizbuks/plans/Q113-taker-ui-tone.md`、`impl/Q113.md` 的阶段 P）。底部菜单只有图标且随滚动变淡、标签的指示条与文字同宽、
登录页不画卡片而用胶囊按钮与框内标签的输入框，这些平台组件现在表达不了；应用不得自写组件（12 §11、D34），所以先在平台补为可选的外观。缺省不变。

| # | 内容 |
|---|---|
| 17zz30-1 | 设计：12 §13.1 |
| 17zz30-2 | `BottomBar`：`variant="icons"`、`activeIcon`、`dim`；token `--bottom-bar-icons-height` |
| 17zz30-3 | `PageTabs`：`indicator="label"`、`fill` |
| 17zz30-4 | `FloatingInput`；`EntryLayoutSettings.look` 与 `mark`；`SignInForm`、`SignUpForm`、邮件链接与找回密码的表单在 `look="open"` 时用胶囊按钮与 `FloatingInput` |
| 17zz30-5 | Vitest 与 axe（亮暗）；示范门户的 `?look=open` |

**验收**：前端 lint、typecheck、全部 Vitest 绿；缺省外观的现有测试一条不改；`pnpm check:api` 不变。

**17zz30 状态**：✅ 已完成（PR #760，2026-11-25 合并；QuizBuks Q113f 首先使用开放式入口页）。

### 17zz31 时间线式的悬浮按钮：距边 20px、随滚动变淡，`AppShell` 按菜单的高度留位（2026-11-25，QuizBuks Q113）

**缘由**：QuizBuks Q113 §9 的悬浮按钮"扫一扫"距右边与底部栏各 20px、随滚动与底部栏一起变淡到 0.3（§9.1a）。17zz30 的底部菜单已能变淡，`Fab` 还不能，
且距离固定为 16px；`AppShell` 给底部菜单留的高度固定为标签版的 64px，只有图标的菜单只有 53px。应用不得自写组件（12 §11、D34），所以在平台补上。缺省不变。

| # | 内容 |
|---|---|
| 17zz31-1 | 设计：12 §13.1 |
| 17zz31-2 | `Fab`：`variant="timeline"`（变量 `--fab-inset`，20px）、`dim`（0.17 秒线性） |
| 17zz31-3 | `AppShell`：`--bottom-bar-offset` 取自菜单（`variant="icons"` 为 53px 加上边线，并给悬浮按钮 20px）；页面末尾的留白用它 |
| 17zz31-4 | Vitest（`page-action.test.tsx`、`app-frame.test.tsx`）与 axe；门户 e2e 在 `?look=open` 的手机上量菜单、按钮与留白 |

**验收**：前端 lint、typecheck、全部 Vitest 绿；缺省外观的现有测试只改断言的写法（偏移由内联样式改为类）；门户 e2e 绿；`pnpm check:api` 不变。

**17zz31 状态**：PR 待合并。

### 17zz32 统一的"继续"：登录与注册同一个入口（2026-11-26，QuizBuks Q113 §9.4）

**缘由**：需求方 2026-11-24 决定 QuizBuks 的登录与注册统一（一个"继续"，第二步对所有邮箱相同，新用户点链接后"完成注册"，不透露邮箱是否注册过）。
平台的口令注册与邮件链接开户（立即开户、没有名字）都不够；应用不得自写认证流程（D36、D54），所以在平台补上。缺省不变。决策 D84。

| # | 内容 |
|---|---|
| 17zz32-1 | 设计：10 §15.19、12"登录与账户的积木"、决策 D84 |
| 17zz32-2 | 入口的 `unified-sign-in`（配置、启动检查、`GET /api/auth/entries/{name}`）；注册接口对它 422 |
| 17zz32-3 | 邮件链接：加入链接（守卫、`addRoles`）；`POST /api/auth/email-link/check`；开户先完成注册（显示名、语言） |
| 17zz32-4 | `@jabiz/client`：`checkEmailLink`、`signInWithEmailLink` 的显示名；`@jabiz/ui`：`SignInForm` 的 `flow="continue"`、`CompleteSignUp`；示范门户 |
| 17zz32-5 | `EmailLinkIT`、`SignUpGuardIT`、`SignInEntriesTest`、Vitest 与 axe（亮暗）；OpenAPI 快照；`/security-review` |

**验收**：`./gradlew check` 与前端全部检查绿；未开启的入口的现有测试不改；`/security-review` 没有未处理的问题。

**17zz32 状态**：设计已确认（2026-11-26）；PR 待合并。

### 17zz33 开放式入口页显示登录第一步的标题（2026-11-29，QuizBuks Q113 §9.4）

**缘由**：需求方 2026-11-29 指出，统一的"继续"页上看不出是登录还是注册：`look="open"` 时第一步的标题"登录或注册"只给读屏，屏幕上只有品牌与按钮。
缺省不变（标题仍只给读屏），`SignInForm` 加可选的 `showTitle`；`flow="continue"` 时同时显示已有消息 `continue.hint` 的说明。不涉及接口与决策。

| # | 内容 |
|---|---|
| 17zz33-1 | 设计：12"入口页的 `look="open"`" |
| 17zz33-2 | `@jabiz/ui`：`SignInForm` 的 `showTitle`（`AuthFrame` 的 `quietTitle` 按它取消、`continue` 时的说明）；示范门户开启 |
| 17zz33-3 | `entry-open.test.tsx`：缺省只给读屏、`showTitle` 时可见、`continue` 时的说明、有标签时不起作用；亮暗两种外观过 axe |

**验收**：前端全部检查绿；未设 `showTitle` 的现有测试不改。

**17zz33 状态**：需求方 2026-11-29 确认；PR 待合并。

### 17zz34 后台转到 OneDesk：jabiz 给出生成后台所需的元数据（2026-11-30，需求方定下最终方向）

**缘由**：需求方 2026-11-30 定：jabiz 的网页后台逐步转到 OneDesk 的网页版（OneDesk 总设计第十四章），现在的后台照常运行、逐项搬迁；
OneDesk 以通用的 jabiz 连接器按元数据画出页面；个人信息不留在 OneDesk。需求方 2026-11-30 确认计划：分 17zz34a（显示名与个人信息）、17zz34b（页面描述）与应用的描述三步。决策 D85。

| # | 内容 |
|---|---|
| 17zz34a-1 | 设计：12 §2、02 §8、05 §2.1 与 §6、06 §9、19 §3.2；决策 D85 |
| 17zz34a-2 | 流程的说明与输入的显示名：消息 `process.<流程>.description` / `.input.<路径>` / `.hint.<路径>`、共用的 `process.input.<名>`（`ProcessInputLabels`）；`GET /api/meta/processes` 按语言给出 |
| 17zz34a-3 | 启动检查 `PROCESS`：目录中的流程缺少任何一种语言的文字即警告；平台与示范应用的流程补齐三种语言 |
| 17zz34a-4 | 个人信息：实体导出的 `personal`（`PersonalFields`：平台的个人字段与抹除共用一处、`PersonalDataEraser`、敏感与遮蔽字段）；模板头部 `personal:`、模板目录的列与模板上的 `personal`；启动检查 `SQL_TEMPLATE`（`PersonalColumnChecks`） |
| 17zz34a-5 | 后台：`SchemaForm` 的流程表单显示输入的名字与说明（报表与导入参数不变） |
| 17zz34a-6 | `ProcessInputLabelsTest`、`ProcessChecksTest`、`SqlTemplateFileTest`、`PersonalFieldsTest`、`MetaCatalogIT`；Vitest 与 axe；OpenAPI 快照 |
| 17zz34b-1 | 设计：12 §15、D85 第 6 条；交接 OneDesk `docs/handoff/jabiz-console-api.md`，其答复（2026-11-30）已采纳：每页的 `legacy`、`formerIds`、三个目录的 `ETag` |
| 17zz34b-2 | core `com.jabiz.console`：`ConsoleView`（`list` / `detail` / `controlled`）、`ConsoleSource`、`ConsoleAction`（`input` / `prefill` / `when`）；"直接设置"即带 `prefill` 的列表 |
| 17zz34b-3 | `GET /api/meta/console`（按模板与流程权限过滤、按语言命名、`format`）；启动检查 `CONSOLE`（`ConsoleChecks`：引用、输入、列、参数、`personal:`、消息） |
| 17zz34b-4 | 示范 `CommerceConsole`（三个新模板）；`ConsoleViewTest`、`ConsoleChecksTest`、`ConsoleIT`、`CommerceIT` 按描述运行；OpenAPI 快照 |

**验收**：`./gradlew check` 与前端全部检查绿；`platformCheck` 在示范应用上没有新的警告；现有后台除流程表单的名字与说明外不变，不删除功能。

**17zz34 状态**：17zz34a 已合并（#812）；17zz34b 格式已定稿，PR 待合并。

### 17zz35 "继续"的寄出页、密码一步、加入与通行密钥的邮件页按学者画板；中文用"你"（2026-12-03，QuizBuks Q120e）

**缘由**：需求方 2026-12-03 确认了学者 App 的登录画板（原型 `1JTTSLyfTm81D6mgTVG5V1` v197：㉟ MailSent、㉞c PasswordStep、㉞d PasswordWrong、㉟i JoinEntry、㉟j PasskeyAdd；
差异见 QuizBuks 分支 `docs/quizbuks/plans/impl/QP2-board-gaps.md` G4 的 P1、P5 与第 0 节）。文字由应用以 `addMessages(AUTH_NAMESPACE, …)` 覆盖；平台只补应用覆盖不了的结构：
寄出页的正文结构、"打开邮箱"、重寄的倒数、垃圾邮件提示，密码一步的地址行、框外标签、本步专用的说明、密码错误的位置，加入链接显示地址与"用别的邮箱"，通行密钥邮件页多出的两行。
另把平台 `auth/messages.ts` 的中文从"您"改为"你"（49 行）。
**不在本阶段**（等需求方定）：打开邮件链接自动登录（㉟e）、设好新密码即登录（㉟m）、本人换邮箱（㉟g ㉟h）、找回密码的预填与重设页（㉞e ㉞f ㉟m，第 2 批）。

**逐个画板怎么做**

1. **㉟ 寄出页**（`SignInForm` `flow="continue"` 的 `sent` 一步）
   - 正文改为三段：`continue.sentLead`（"我们发了一封邮件到"一类，缺省仍是不透露的说法："如果这个邮箱可以在这里登录或注册，我们已寄出链接到"）、粗体的地址独占一行、
     `continue.sentNext`（"点邮件里的链接回到这里"一类；有效期的分钟数由应用写进文字，平台不读服务器的 `ttl`）。去掉现在的绿色 `Outcome` 框；旧键 `continue.sent` 删除。
   - 按钮依次（都占满一行）："打开邮箱"（主按钮，有网址时才有）→"改用密码登录"（`continue.usePassword`）→"重新发送"（倒数中为 `continue.sendAgainIn` "重新发送（{{seconds}} 秒后）"，禁用）
     →"换一个邮箱"（`continue.otherAddress`）。现在后两个是文字链接，改成描边按钮。
   - **打开邮箱**：新导出 `mailboxUrl(email)`（`@jabiz/ui`，同步、无网络）：按地址的域名给出常见网页邮箱的收件箱地址（gmail/googlemail、outlook/hotmail/live/msn、yahoo、icloud/me/mac、
     qq/foxmail、163/126/yeah、sina、sohu、aliyun、naver、yahoo.co.jp），不认识的域名不显示按钮。`SignInForm` 新属性 `mailbox?: false | ((email) => string | null)`：
     缺省用 `mailboxUrl`，`false` 关掉，函数由应用自己给（如在原生外壳中打开邮件 App）。新标签页打开，`rel="noopener noreferrer"`，地址只在本机拼出、不发给服务器。
   - **重寄倒数**：新属性 `resendAfter?: number`（秒，缺省 60；0 为现在的行为）：每次寄出后本机计时，与 429 的 `Retry-After` 取较长者（`useRetryWait` 加一个本地起点）。
     不改服务器的限流（按邮箱每小时 3 次，D47）。
   - **没收到？**：`continue.checkSpam` 一行，在本步最下方（次要色）；应用把它覆盖为空字符串即不显示。
2. **㉞c 密码一步**
   - 地址行：地址与"换一个邮箱"（`continue.otherAddress`，文字按钮）放在一个细边框的行里，位于标题下、密码框上；去掉现在页底的"使用其他邮箱"。
   - **框外标签**：`EntryLayoutSettings` 新增 `fieldLabels?: 'inside' | 'above'`（只对 `look="open"`，缺省 `inside` 即 17zz30 的框内标签）：`above` 时 `AuthField` 在框上方画 `<label>`、
     框高 48px、不用占位字。设在 `EntryLayoutProvider` 上，所有入口页的字段（登录、注册、找回、设新密码、完成注册）一起变，与 ㉞ ㉟m 的画板一致。
   - "忘记密码"在 `continue` 中改为占满一行的描边按钮，位于"登录"与"改用邮件链接登录"之间（顺序同画板，现在是居中的文字链接）。
   - **本步专用的说明**：`below` 可以是函数 `(step: 'start' | 'sent' | 'password') => ReactNode`（仍可给节点，各步都显示，同现在）；应用在 `password` 一步给"还没有账号的，用邮件链接登录……"，
     在第一步给条款句，`sent` 一步不给。
3. **㉞d 密码不对**：`continue` 的密码一步收到 401 `LOGIN_FAILED` 时，不再在上方弹红框，而是作为密码框的错误显示在框下、"登录"按钮上方（`aria-invalid`、红框），
   文字为新键 `continue.passwordWrong`（中文缺省"邮箱或密码不对。"）。不存在的地址、没有密码与密码错误仍是同一句（D84 第 1 条）。其他失败（429、`SIGN_IN_REFUSED`、邮箱未验证）照旧在上方。
   普通登录表单不变（仍显示服务器的 `LOGIN_FAILED`）。
4. **㉟i 加入**（统一入口上，加入链接打开的是 `email-link` 页，D84 第 3 条）
   - **服务器**：`POST /api/auth/email-link/check` 的答复由 `{signUp}` 扩为 `{signUp, join, email?}`：`join` 为真表示这是加入链接（已有账号、还没有该入口的注册角色）；
     `email` **只在 `join` 时**给出（令牌对应的地址，持有令牌即能读该邮箱的人，邮件本身就写着它）。仍是试运行、不消费令牌、限流计 `LINK`。
     `EmailLinkProcesses.OpenOutput` 增加 `joining`；地址经 `@Sensitive(returned = true)` 只给调用者，不进 `op_process` 的记录（试运行本也不写）。`@jabiz/client` 的 `checkEmailLink` 随之返回三项。
   - **页面**：`EmailLinkPanel` 在 `join` 时：标题 `emailLink.joinTitle`、正文 `emailLink.joinHint`（以 `<b>{{email}}</b>` 加粗地址，`Trans`）、次要的 `emailLink.joinNote`、
     主按钮"继续"（`account.continue`，即现在的登录点击）、描边按钮"用别的邮箱"（`emailLink.joinOtherAddress`，到 `signInPath`，没有则到入口的 `app-path`）。
     登录链接与开户链接的页面不变。
   - 非统一入口的 `/auth/join`（`JoinPanel`）只加"用别的邮箱"按钮；它的令牌没有试运行，显示地址要新接口，不在本阶段。
5. **㉟j 通行密钥邮件页**（`PasskeyConfirmPanel` 的可添加状态）：说明下加次要色的第二段 `passkeys.confirmPageDetail`；按钮下加一整行可点的
   "以后在……里管理"（`passkeys.manageRow` 与小字 `passkeys.manageRowHint`，右侧 ›），到 `MailLinkPageBase` 新属性 `passkeysPath`（不给即不显示这一行）；
   页底 `passkeys.confirmPageNotYou`（"不是你要加的？不用理会这封邮件……"）。
6. **"你"**：`auth/messages.ts` 的中文 49 行全部改为"你"（含 banner、install、sessions、unsubscribe、account deletion 等），其余语言不变。

**对其他应用与示范的影响**

- 所有用 `@jabiz/ui` 登录积木的前端（通用后台、示范门户、QuizBuks 学者与发起方 App、其他应用分支）的中文从"您"变"你"。通用后台自己的文字（`frontend/src/i18n/resources.ts`）、
  示范门户的文字、服务器的消息（`core/.../messages_zh.properties` 46 行，如 `LOGIN_FAILED`）与平台邮件模板仍用"您"：同一页上会两种并存。建议另起一个平台小阶段统一，本阶段不改（见下"请确认"）。
- 只影响开启了 `unified-sign-in` 的入口（示范门户 `JABIZ_PORTAL_UNIFIED_SIGN_IN`、QuizBuks 学者入口）：寄出页的结构、按钮样式、60 秒重寄倒数、"打开邮箱"、密码错误的位置。普通登录表单不变。
- `fieldLabels` 缺省不变；`below` 给节点时不变；`mailbox` 与 `resendAfter` 有缺省值。删除的键：`continue.sent`（覆盖过它的应用要改用新键；QuizBuks 当前只覆盖了 `entry.emailLink`）。
- `check` 的答复只增加字段，旧客户端不受影响；OpenAPI 快照与 `pnpm gen:api` 一起提交。
- 示范门户：开启 `fieldLabels: 'above'` 不做（保持框内），只在测试中覆盖；门户的统一入口自动得到新结构。

| # | 内容 |
|---|---|
| 17zz35-1 | 设计：10 §15.19（`check` 答 `join` 与 `email`）、12"登录与账户的积木"（寄出页、密码一步、`fieldLabels`、`below` 的函数、`mailbox`、`resendAfter`、`passkeysPath`）；D84 第 4 条补一句"细化：`check` 也答是否加入及加入时的地址" |
| 17zz35-2 | runtime：`EmailLinkProcesses.OpenOutput.joining`、`EmailLinkController.EmailLinkCheck(signUp, join, email)`；`EmailLinkIT` 三种链接的 `check` 答复（加入时有地址，登录与开户时没有，`check` 后令牌仍可用） |
| 17zz35-3 | `@jabiz/client`：`checkEmailLink` 的类型；`@jabiz/ui`：`SignInForm`（寄出页、密码一步、`passwordWrong`、`mailbox`、`resendAfter`、`below` 的函数）、`mailboxUrl`、`AuthField` 与 `EntryLayout` 的 `fieldLabels`、`EmailLinkPanel` 的加入、`JoinPanel` 的"用别的邮箱"、`PasskeyConfirmPanel` 的两行与 `passkeysPath` |
| 17zz35-4 | `auth/messages.ts`：新键三种语言；中文"您"→"你"；`AuthPages.test.tsx` 随之改 |
| 17zz35-5 | 测试（Vitest，每例亮暗两种外观过 axe）：`Continue.test.tsx`（寄出页的三段与按钮顺序、打开邮箱有无、倒数与 429 取长者、垃圾邮件提示可关、地址行与"换一个邮箱"、"忘记密码"按钮、`LOGIN_FAILED` 在密码框下而其他失败在上方、`below` 按步）；`mailboxUrl` 单元测试；`entry-open.test.tsx`（`fieldLabels: 'above'`）；`EmailLink.test.tsx`（加入页的地址与"用别的邮箱"，登录与开户不变）；`Passkeys.test.tsx`（两行、无 `passkeysPath` 时没有管理行）；一条测试断言中文消息里没有"您" |
| 17zz35-6 | OpenAPI 快照与 `pnpm gen:api`；`frontend/` 的 `pnpm lint && pnpm typecheck && pnpm test`、`pnpm check:api`；`./gradlew :runtime:test --tests '*EmailLinkIT'` 与 `:app:test --tests '*OpenApiSnapshotIT'` |

**风险**：`check` 给出地址是新的暴露面（只给加入链接的持有人；链接被转发时对方能看到地址，与邮件本身相同）；`fieldLabels: 'above'` 只在开放式外观中实现，卡片外观忽略；
"打开邮箱"的网址表要维护，不认识的域名不显示；改中文语气后，同一页上平台积木与应用、服务器文字的语气可能暂时不一致。

**请确认**（主会话转需求方或代批）：
1. "打开邮箱"按域名给出网页邮箱的地址，不认识的不显示按钮——可以吗？（另一种是始终显示、用 `mailto:`，但那会打开写信而不是收件箱。）
2. 重寄倒数缺省 60 秒（画板为"42 秒后"，是倒数中的样子）。
3. ㉞c 的框外标签作为入口页的外观选项（`fieldLabels: 'above'`），影响该应用所有入口页的字段，与 17zz30 的框内标签并存。
4. 加入链接的 `check` 答复给出地址（只在加入时）：需要一句对 D84 第 4 条的细化。
5. "你"只改 `auth/messages.ts`；服务器消息、平台邮件与通用后台的"您"另起阶段，还是本阶段一并改？
6. 阶段号用 17zz35（与 Q120 其他工作包若也开平台阶段请主会话协调编号）。

**确认**（2026-12-03，主会话代需求方）：第 1、2、3、5、6 条照建议；第 4 条（`check` 给出加入链接的地址）是对 D84 的细化，需求方 2026-12-03 同意（"Yes, show it"）：
地址（runtime、09 D84 第 4 条与 10 §15.19 的细化、页面上的地址）在单独的提交中，保留。服务器消息、平台邮件与通用后台的"您"另起阶段。

**17zz35 状态**：已合并（#830，2026-12-03）。

### 17zz36 找回密码、设新密码、邮件链接与外部账号的页面按学者画板（2026-12-03，QuizBuks Q121g）

**缘由**：需求方 2026-12-03 "开始第 2 批"：原型 `1JTTSLyfTm81D6mgTVG5V1` v209 的 ㉞e 找回密码、㉞f 已寄出、㉟m 设新密码、㉟e 正在登录、㉟f 链接用不了、
㉟k 已有账号、㉟l 没能登录，以及 ㉙b 所需的数据（差异见 QuizBuks 分支 `docs/quizbuks/plans/impl/QP2-board-gaps.md` G4 的 P2–P4）。
遵守 QP2 第 12 条（打开邮件链接不自动登录，保留再点一下）；第 14 条（设好即登录）与第 15 条（本人换邮箱）以后再做。新决策 D86。

| # | 内容 |
|---|---|
| 17zz36-1 | 设计：D86（取代 D84 第 4 条 17zz35 细化中的"登录与开户链接不答地址"与 D67 的取消静默回登录页）；10 §12、§15、§15.19；12"找回与链接的页面" |
| 17zz36-2 | runtime：`SPONSOR_PASSWORD_RESET_CHECK` 与 `POST /api/auth/password-reset/check`；`email-link/check` 三种链接都答地址，认得而用不了的登录链接 422 带 `email`（`MailTokens.addressOf`、`LinkInvalidException`）；`OIDC_ACCOUNT_EXISTS` 带 `email`（`ReturnedEmail`，`GlobalExceptionHandler`）；入口信息加 `emailLinkTtlSeconds`、`passwordResetTtlSeconds`、`passwordMinLength`；`Me.passwordSet` |
| 17zz36-3 | `@jabiz/client`：`checkPasswordReset`、`keepResetAddress` / `takeResetAddress`、`problemEmail`、`pendingProvider`、`passwordSet`；`@jabiz/ui`：`PasswordResetRequest`、`PasswordResetConfirm`、`EmailLinkPanel`、`OidcCallback`、`ChangePasswordForm`、`MailSent`、`AuthField` 的 `hint`、`SignInForm` 的 `above` 与 `fieldHint`（主会话 2026-12-03 追加，供 Q122b 的 ㉞ ㉞b；示范门户用 `fieldHint`）；新键三种语言（中文用"你"） |
| 17zz36-4 | 测试：`PasswordResetIT`（check 答地址且不用掉、记录中没有、`passwordSet`）、`UnifiedSignInIT`（三种链接答地址、用不了的登录链接带地址而不认得的不带、记录中没有、入口的三个值）、`OidcProvisionIT`（problem 带地址、`detail` 不带）、`OpenApiSnapshotIT`；Vitest（各画板的文字与按钮、交接读一次、`initialEmail` 优先、预填、提供方名与再试一次、取消不再静默、"还没设过"，新页面亮暗两种过 axe） |

**与计划的不同**：邮件链接的 `check` 仍只在统一入口上问（未改为各入口都问），地址因此只在统一入口的"正在登录"页显示；QuizBuks 的学者入口是统一入口。

**17zz36 状态**：已合并（#843，2026-12-04）；应用接上（㉙b 等）由 QuizBuks Q121f 做。

### 17zz37 学者设置页在平台积木中的遗留：删除日期、凭邮件申请删除的文字、推送不可用、服务器中文用"你"（2026-12-05，QuizBuks Q123p）

**缘由**：QuizBuks 设置页（Q121f，#849、#861）的原型核对发现几处只能在平台改的：㉖c 删除日期带着今年的年份；㉖d 凭邮件申请删除的页面不能用画板的文字
（`accountDeletion.requestTitle` 同时是确认页的标题），末尾是零散的文字链接"返回登录"；㉚ 推送不可用时的"此处不提供通知。"生硬，应用也无从得知该不该显示整节；
服务器的中文消息（错误与平台邮件的缺省文字）仍用"您"（登录页面在 17zz35 已改"你"）。线内兼容：只加可选属性，没有迁移，不新增决策。

| # | 内容 |
|---|---|
| 17zz37-1 | `formatDueDate`：与今天同一年时不写年（`AccountDeletion` 的状态与 `AccountDeletionConfirm` 的"已申请"）。10 §17 |
| 17zz37-2 | `AccountDeletionRequest` 的 `title`、`hint`、`submitLabel`、`below`、`back`（缺省为整行的描边按钮，`false` 不显示；原为文字链接），`MailLinkPage.accountDeletionRequest` 原样转交（类型 `AccountDeletionRequestWords`）。10 §17 |
| 17zz37-3 | `PushPreferences` 的 `whenUnavailable="hide"`，`pushAvailability`、`usePushAvailability`；`pushPreferences.disabled` / `unsupported` 三种语言的新文字（中文"这个 App 暂时不发通知。"）。18 §5.7 |
| 17zz37-4 | `jabiz/messages_zh.properties`（错误码与平台邮件的缺省文字）、示范应用的中文消息与门户的文字、通用后台的一处："您"→"你"。已经在线上改过的邮件文字（`MailText`）不受影响 |
| 17zz37-5 | 测试：`AccountDeletion.test.tsx`（同年无年份、跨年带年份三种语言；应用的文字、页下说明、没有返回按钮、确认页标题不变；缺省的返回是按钮；axe）、`PushPreferences.test.tsx`（新文字、`hide` 不画、`pushAvailability` 与 `usePushAvailability`）、`MessageCatalogTest.platformChineseSaysNi`、`MailIT` |

**17zz37 状态**：已合并（#863，2026-12-04）；应用接上（㉖d、㉚ 与测试的新文字）由同步 PR 做。

### 17zz38 合并读取不超过选择列表的上限（2026-12-05，QuizBuks Q118d-2 报告）

**缘由**：QuizBuks 的统计任务（`QB_PUBLICATION_STATS_CHUNK`）一次插入 24 行，每行引用一个 76 列的 `QbPublication`；插入的引用检查把 24 个目标合成一条读取，
选择列表 1 + 24 × 76 = 1824 项，超过 PostgreSQL 的上限 1664（"target lists can have at most 1664 entries"），整块失败。`R2dbcStorageEngine.executeQueries` 合并读取时不看列数。
线内兼容：没有迁移（只有测试迁移），不新增决策（D46 后加带日期的说明）。

| # | 内容 |
|---|---|
| 17zz38-1 | `executeQueries` 按读取的顺序分组，每组的选择列表（每个读取：列数 + 行号一项；语句另加两项）不超过 `MAX_SELECT_LIST` = 1664，每组一条语句、依次发出，结果按读取的顺序。一个读取至多 1600 列，总能单独成组；常见的读取仍是一条语句（`StatementBudgetIT` 不变）。03 §3.1、D46 |
| 17zz38-2 | 测试：`CombinedReadWidthIT`（测试迁移 `V1022__it_wide_row.sql`、`ItWideFixtures`：402 列的实体；6 个读取修改前 1664 的错误，修改后两条语句、每个读取的行都在；4 个读取正好一条语句）；`CombinedReadCostIT`、`StatementBudgetIT`、`WriteCombiningIT` 照旧通过 |

**17zz38 状态**：已合并（#881，2026-12-05）；QuizBuks 经同步 PR #890 接上。

### 17zz39 入口页的品牌栏样式（2026-12-05，QuizBuks Q119h）

**缘由**：QuizBuks 发起方页面的入口页画板 S1（登录、注册）与 S2（邮件链接页）是左边整高的品牌栏（品牌、作为页面标题的一句话、要点、应用自己的一块如"成为发起方要四步"、
底部"我是学者 · 打开 App"），右边右上是并排的语言、中间一张卡、卡下是页脚链接。`look` 的 `card` 与 `open` 都排不出来（品牌在顶栏、左栏不是整高、另一方入口在卡下、
语言是下拉框、没有放应用那一块的位置）。线内兼容：只加可选属性，没有迁移，不新增决策。

| # | 内容 |
|---|---|
| 17zz39-1 | `EntryLook` 加 `panel`：宽屏左边整高的品牌栏（颜色取 `--entry-panel` / `--entry-panel-foreground`，未设时为主色），有 `intro` 时那句话是页面的 `h1`、品牌是栏顶的一行；右边是提示区、语言、卡片（标签、表单、`below` 为卡内的浅底说明）、页脚。手机上品牌栏只剩品牌与那句话，表单仍在第一屏，另一方入口在卡下。表单的字段与按钮同 `card`（标签在框上），整行按钮与标签为胶囊。12 §14.1 |
| 17zz39-2 | `EntryIntro.aside`：要点之下应用自己的一块（只在宽屏）；`card` 与 `panel` 都画。12 §14 |
| 17zz39-3 | `EntryLayoutSettings.languageChoice`：`select`（缺省）或 `links`（各语言并排，当前的加粗、`aria-pressed`）。12 §14.1 |
| 17zz39-4 | 示范：门户 `?look=panel` 显示品牌栏样式与并排的语言。测试：`entry-panel.test.tsx`（栏内的品牌、标题、要点、应用的一块、另一方入口；卡内的标签与说明；并排的语言与切换；没有 `intro` 时品牌为标题；登录表单同 `card`；亮暗 axe）；`entry.test.tsx`、`entry-open.test.tsx` 照旧通过 |
| 17zz39-5 | 各块的可选项（S1b、S2 的画板；缺省全部关闭，原有的块照旧）：`EntryLayoutSettings.titleIcons` 与各状态的 `titleIcon`（`ok` ✓、`mail` ✉、`alert` !，标题上方的圆；有标签时不画），`Outcome` 在开启时为平文的一段。12 §14.2 |
| 17zz39-6 | `SignUpForm`：`lead`（引导句）、`providersFirst`（第三方在前，之后"或者用邮箱"）、`nameFirst`、`confirmPassword={false}`、`mailLanguage={false}`（邮件语言即页面语言，不问）、`emailHint`、`passwordRule`（入口策略的最短长度）、`sentActions="buttons"`（已寄出的一张卡：图标、"再寄一次"与"换个邮箱"两个按钮）。12 §14.2 |
| 17zz39-7 | `SignInForm.passkeyHint`：通行密钥按钮下一行说明（`aria-describedby`）。`MailLinkPage`：`confirmPassword={false}`（设新密码只输一次，地址写在说明里 `reset.forBefore` / `forAfter`）、`otherAddress={false}`（加入时不显示"用别的邮箱"）、`invalidLink="signIn"`（不能用的链接只说明并回到登录，不放重寄表单）、`notMe`（邮件登录页的"不是我"）；验证成功的标题与下一步按钮为 `account.verifiedTitle` / `verifiedNext`。测试：`entry-options.test.tsx`（各选项、axe、缺省不变） |

**17zz39 状态**：已合并（#882，2026-12-05；编号原为 17zz38，与 #881 重复，改为 17zz39）；QuizBuks 经同步 PR #890 接上。

### 17zz40 发送时被拒收的邮件与请求链接的浏览器（2026-12-06，QuizBuks Q119 §3.3、§6 第 4 条；画板 S19b、S2⑤）

**缘由**：邀请寄往不存在的地址时发起方要看到"退回"，平台只记失败并重试；邮件链接页要显示是哪个浏览器请求的。线内兼容：只加列、事件与可选属性。决策 D87，迁移 `db/jabiz/V70`。

| # | 内容 |
|---|---|
| 17zz40-1 | `DeliverMail`：发送时收件人被 5xx 拒绝（`MailRefusals`）→ `REFUSED` 尝试与事件 `jabiz.mail.refused`（模板、来源键、原因，不含地址），同一事务、不重试；计数器 `jabiz.mail.refused`（模板、原因）。18 §5.6 |
| 17zz40-2 | `SendMail.source(ctx -> 键)`：来源键记在 `sys_mail_message.source_key`，超过 100 字符 422 `MAIL_SOURCE_INVALID`。18 §5.6 |
| 17zz40-3 | 登录链接的邮件记下请求的浏览器与系统的代码（`ClientAgentContext`、`UserAgentLabels`）；`POST /api/auth/email-link/check` 答 `requestedAt`、`requestedBrowser`、`requestedOs`；`ErasurePurger` 清空。10 §15.11、§17 |
| 17zz40-4 | `EmailLinkPanel`：地址下一行「12:58 从 Chrome 请求的」（`requestedLine`，缺省显示）；`checkEmailLink` 带回 `requested`。12 |
| 17zz40-5 | 测试：`MailRefusalsTest`、`MailRefusedIT`、`EmailLinkIT`、`ErasureIT`、`StatementBudgetIT`；OpenAPI 快照；Vitest `EmailLink.test.tsx`、`account.test.tsx` |

**17zz40 状态**：开发中（`1.3/phase-17zz40-mail-refused`）。

### 17zz41 账号删除的冷静期按登录入口设定（2026-12-06，QuizBuks：发起方 30 天、学者 14 天；画板 S38）

**缘由**：只有一个全局冷静期，发起方要等更久；页面说不出天数。线内兼容：只加可选配置与回答的字段。决策 D88（修订 D62 第 2 条），无迁移。

| # | 内容 |
|---|---|
| 17zz41-1 | `jabiz.security.entries.<名>.account-deletion-cooling-off`，缺省为全局 `jabiz.security.account-deletion.cooling-off`；启动检查：大于 0、至多 365 天，只在开启 `account-deletion` 的入口上（全局值同样检查）。`SignInEntries.accountDeletionCoolingOff(入口)` / `accountDeletionCoolingOffFor(角色)`。10 §17.5 |
| 17zz41-2 | 到期时间：本人登录用会话的入口，邮件链接用寄出时的入口，管理员安排用全局值与接受该用户角色、开启删除的入口中最长的。10 §17.5 |
| 17zz41-3 | `DeletionStatus.coolingOffSeconds`、`EntryInfo.accountDeletionCoolingOffSeconds`；OpenAPI 快照与 `pnpm gen:api` |
| 17zz41-4 | `AccountDeletion`、`AccountDeletionRequest`、确认页：整天数时写「N 天后删除」（三种语言），否则照旧 |
| 17zz41-5 | 测试：`SignInEntriesTest`、`AccountDeletionCoolingOffIT`（两个入口 30 / 14 天：本人、邮件链接、管理员、状态与入口）、`AccountDeletionIT`；Vitest `AccountDeletion.test.tsx` |

**17zz41 状态**：开发中（`1.3/phase-17zz41-deletion-cooling-off`）。

| # | 内容 |
|---|---|
| 17zz41b-1 | 在没有开启 `account-deletion` 的入口上设冷静期由启动错误改为警告（QuizBuks 的发起方入口缺省关闭删除、按部署开启，冷静期 P30D 写在应用配置中）；时长的范围仍是错误。D88 第 2 条、10 §17.5；测试 `SignInEntriesTest` |

**17zz41b 状态**：开发中（`1.3/phase-17zz41b-cooling-off-warning`）。

### 17zz42 入口页各块的呈现选项（2026-12-07，QuizBuks Q119n 走查：画板 S1a、S1b、S2）

**缘由**：发起方的登录、注册与邮件链接页与已确认的画板只差在平台的块里（主按钮是哪种方式、「忘了密码」的位置、密码字段的名字、邮件链接页的规则行、字号与按钮排列），应用改不了。
线内兼容：只加可选项，缺省不变；不改约定，无新决策、无迁移、无接口变化。

| # | 内容 |
|---|---|
| 17zz42-1 | `SignInForm`：`primary="passkey"`（通行密钥为主按钮，"登录"近黑）、`forgotPassword="field"`（在密码的标签行末或框下）；`AuthField` 的 `labelEnd`，`AuthSubmit` 的 `tone`。12 §14.3 |
| 17zz42-2 | `fieldLabels="above"` 在 `panel` 样式中生效（标签在框上、44px）。12 §14.1 |
| 17zz42-3 | `SignUpForm passwordLabel="password"`；`NewPasswordFields` 的 `label`。12 §14.3 |
| 17zz42-4 | `MailLinkPage`：`passwordRule={false}`、`text="even"`、`actions="inline"`，经 `MailLinkCardLookProvider` 交给各页（`card.tsx`）。12 §14.3 |
| 17zz42-5 | 测试：Vitest `entry-form-options.test.tsx`（每项与缺省、亮暗 axe）；已有的入口与块的测试不变 |

未包括：S1a ③ 手机上品牌栏不显示要点（`panel` 样式手机条的既定排列，17zz39）；QuizBuks 使用这些选项（同步后应用另做）。

**17zz42 状态**：完成（#906）。

### 17zz43 入口页的警示色与手机上的要点（2026-12-07，QuizBuks Q119t：画板 S2-6、S1a ③）

**缘由**：17zz42 之后发起方入口页与画板只差两处，都在平台的模板里：链接不能用时标题上的「!」画板为暖橙（`#fbe9d6` 底、`#8a3b00`），平台固定为红色；
画板 S1a 在 390 宽时品牌栏叠在卡片上方并列出三条 ✓ 要点，`panel` 样式的手机条不显示要点（17zz39）。线内兼容：只加可选项，缺省不变；不改约定，无新决策、无迁移、无接口变化。

| # | 内容 |
|---|---|
| 17zz43-1 | `EntryLayoutProvider alertTone: 'destructive' \| 'warning'`：`warning` 时 `alert` 标题图标取品牌变量 `--entry-warn` / `--entry-warn-foreground`（亮暗各一），未设时为主题的 `--warning`（底为其 12% 的色调）。12 §14.1、§14.3 |
| 17zz43-2 | `EntryLayoutProvider phonePoints`：`panel` 样式在手机上也在品牌条中列出 `intro.points`（15px），卡片在其下；应用的一块与插图仍只在宽屏。12 §14.1、§14.3 |
| 17zz43-3 | 测试：Vitest `entry-tone-points.test.tsx`（每项与缺省、页面自己的值优先、其他图标与样式不变；亮暗两种外观、有无品牌色的 axe） |

未包括：QuizBuks 开启这两项（同步后的合并 PR 中做）。

**17zz43 状态**：开发中（`1.3/phase-17zz43-entry-warn`）。

### 17zz44 邮件验证链接在新标签页中取得注册人标签页的会话（2026-12-07，QuizBuks S-1：画板 S2 ② ⑥）

**缘由**：真实系统的走查中，新注册的发起方点验证邮件（新标签页）要输入密码、读到"已有人用此邮箱注册了账号"，验证后仍未登录，「继续申请」回到登录页。
原因：注册不建立会话；发起方入口的会话只在标签页中（`persistence: tab`）；D61 第 4 条在会话之外要密码。用过的链接要先点确认才说不能用。决策 D89（保留 D61、D43，不取代任何决策）；线内兼容；无迁移。

| # | 内容 |
|---|---|
| 17zz44-1 | `VerifyCheck` 另答 `ownSession`（会话中且为链接的用户时为真；匿名与别人的会话为假）；会话中的 `POST /api/auth/account/verify-email/own` 以绑定在请求者公钥上的令牌散列的证明（HMAC-SHA256）回答 `ownSession`（`MailTokens.heldBy`，只读）。`SignUpIT` 加两例（别的用户、换了公钥的证明、不是散列做密钥、未登录 401、用过后为假）。OpenAPI 快照与 `schema.d.ts`。10 §15.7 |
| 17zz44-2 | `@jabiz/client`：`requestVerificationHandoff` / `listenForSessionHandoff`（`auth/handoff.ts`：同源按入口的 `BroadcastChannel`，ask（公钥与证明，不含验证令牌）→ offer → take → give/fail/cancel，ECDH + AES-GCM 加密的刷新令牌，落地页取得会话后自己用掉链接，时限、只取第一个应答、每分钟至多 5 个请求，`admin` 与设备上的会话不参与）；`AuthProvider` 安装应答；`session.adopt`、`refreshSettled`。D89 |
| 17zz44-3 | `@jabiz/ui`：验证页打开即 `check`（不能用的链接当即说明），没有会话时向标签页要会话，取得即"已验证"、已登录；`SignUpForm signInAfter`。12 §14.2 |
| 17zz44-4 | 测试：Vitest `handoff.test.ts`（频道上没有验证令牌及其散列、证明与服务器的算法一致、偷听的证明换了公钥不成立、本人的标签页移交、别的用户的标签页不应答、两个标签页只有一个交出、没有标签页、密文、超时保留、`cancel`、重复与格式不对的消息、每分钟上限、`admin` 与设备不参与）；`blocks.test.tsx`（真实频道上的移交、用过的链接、`signInAfter` 三例）；`entry-options.test.tsx` 改为打开即检查 |

未包括：QuizBuks 开启 `signInAfter` 与真实流程的 e2e（同步后的合并 PR 中做）；平台的 e2e 没有会话在标签页中的示范入口（示范门户为 `device`），真实浏览器中的验证由 QuizBuks 的 `sponsor-verify.spec.ts` 覆盖。

**17zz44 状态**：开发中（`1.3/phase-17zz44-signup-session-handoff`）。

### 17zz45 缺省不寄的通知（2026-12-07，QuizBuks 画板 ㉚：学者的"答过的发起方"与"平台消息"缺省为关）

**缘由**：通知的偏好只记"关闭"，没有办法声明一种只寄给自己开启了的人的通知。决策 D90（不取代任何决策）；线内兼容；无迁移。

| # | 内容 |
|---|---|
| 17zz45-1 | core：`MailTemplate.Builder.offByDefault()`（只限列在偏好中的 NOTIFICATION）、`PushTemplate.Builder.offByDefault()`，`subscribedByDefault()`；旧的构造函数照旧为缺省开启。`MailTemplateTest`、`PushTemplateTest` |
| 17zz45-2 | runtime：偏好的读出（邮件与推送）没有选择时给出模板的缺省、删除的行视为没有选择；`SEC_MAIL_PREFERENCE_SET` / `SEC_PUSH_PREFERENCE_SET` 只写与缺省不同的选择；`DeliverMail`、`DeliverPush` 按"选择，否则缺省"跳过。18 §5.6、§5.7 |
| 17zz45-3 | 示范：`commerce.offers`（邮件与推送，门户，缺省为关；三语消息）。测试：`MailIT`（没有选择即跳过、开启后寄出、退订链接再关）、`PushIT`（列为关、开启后推送、再关）、`MailPreferencesIT` 的列出 |

未包括：QuizBuks 的"答过的发起方"与"平台消息"（同步后的 QuizBuks PR 中做）。

**17zz45 状态**：开发中（`1.3/phase-17zz45-off-by-default`）。

### 17zz46 应用自己画"完成注册"（2026-12-08，QuizBuks 画板 ㉟b：名字只问一次）

**缘由**：开户链接先经平台的"完成注册"问名字，学者 App 的欢迎页 ㉟b 又问一次。决策 D91（细化 D84 第 4 条）；线内兼容；无迁移，服务端不变。

| # | 内容 |
|---|---|
| 17zz46-1 | `@jabiz/ui`：`MailLinkPage` / `EmailLinkPanel` 的 `signUpForm(step)` 与 `signUpTitle`；`SignUpStep`（`email`、`error`、`complete(displayName, afterSignIn?)`），`afterSignIn` 在离开之前运行（第二步之后亦然），失败不拦页面。10 §15.19 |
| 17zz46-2 | 测试：`Continue.test.tsx`（应用的一步代替 `CompleteSignUp`、标题、地址、拒绝由应用显示且不运行 `afterSignIn`、开户后先运行再离开、它失败照常离开） |

未包括：QuizBuks 以 ㉟b 作这一步（同步后的 QuizBuks PR 中做，含真实流程的 e2e）。

**17zz46 状态**：开发中（`1.3/phase-17zz46-sign-up-form`）。

### 17zz47 退订后的撤销（2026-12-08，QuizBuks 画板 ㉚b：说出哪一类、哪个地址，"点错了，继续寄"）

**缘由**：退订链接只答 204，页面说不出退订了什么，误点无法撤销。决策 D92（细化 D35 第 4 条、D52 第 3 条、D55）；线内兼容（退订的答复由 204 改为 200 带正文）；迁移 `db/jabiz/V71`。

| # | 内容 |
|---|---|
| 17zz47-1 | `sys_mail_unsubscribe_link`（`MailUnsubscribeLink`，按令牌的 SHA-256）；`SEC_MAIL_PREFERENCE_SET` / `SEC_MAIL_ADDRESS_OPT_OUT` 的 `@Sensitive linkHash`：退订时记下，撤销时核对用户、模板与 `jabiz.mail.unsubscribe.undo-window`（缺省与上限 7 天）；同一用户与模板以命名锁排队；`ACCOUNT_ERASE` 删除用户的记录。18 §5.6 |
| 17zz47-2 | `POST /api/auth/mail/resubscribe`；两个接口答 200 `{displayName, address}`（地址遮蔽），按客户端地址限流（`jabiz.mail.unsubscribe.rate-limit.per-address`，60/小时） |
| 17zz47-3 | `@jabiz/ui` 的 `MailUnsubscribe`：名称与遮蔽的地址、`undo`、`children`、`render`；三种语言的消息。12 §12 |
| 17zz47-4 | 测试：`MailUnsubscribeUndoIT`（重复使用、期限、别的模板、别人的令牌、地址令牌、遮蔽、删除的账号）、`MailUnsubscribeLinkTest`、`SignUpRateLimitsTest`、`MailUnsubscribe.test.tsx`；既有退订的 IT 改为 200 |

**17zz47 状态**：开发中（`1.3/phase-17zz47-unsubscribe-undo`）。

### 17zz48 删除账号邮件的第一句（2026-12-08，QuizBuks 画板 ㉖d ㉖e ㉖f）

**缘由**：模板 `jabiz.auth.account-deletion` 的正文开头说"我们收到了删除此邮箱账号的申请"，而寄出链接时什么也没有申请：在链接的页面确认后才申请（10 §17.5、D62）。只改三种语言的缺省文字，占位符、链接与令牌不变；线内兼容（应用以 `MailText` 覆盖过的文字不受影响）。

| # | 内容 |
|---|---|
| 17zz48-1 | `mail.jabiz.auth.account-deletion.body` 的第一句（zh / en / ja）：有人要删除用这个邮箱登录的账号，点下面的链接，确认后才会申请删除 |

**17zz48 状态**：完成（#958）。

### 17zz49 分段控件的圆角与入口页的描边按钮（2026-12-09，QuizBuks 画板 ⑰c ⑯ ㉞ ㉟）

**缘由**：应用的主题把各级圆角都设为 0（QuizBuks Q34）时，`SegmentedControl` 也成了方角，画板画的是 12px 圆角的轨道、9px 的选项；`look="open"` 的入口页在暗色外观中把描边按钮（"用通行密钥登录""改用密码登录""重新发送""换一个邮箱"）填成灰色（主题描边按钮的 `dark:bg-input/30`），画板是不填充的描边；㉟ 的"改用密码登录"带锁的图标，画板只有文字。线内兼容：缺省与以前相同（后台的分段控件、卡片样式的入口页不变）。

| # | 内容 |
|---|---|
| 17zz49-1 | `@jabiz/ui` 的 `SegmentedControl`：轨道与选项的圆角取变量 `--segmented-radius` / `--segmented-item-radius`，缺省为主题的 `lg` / `md` 两级（与以前相同）。12 §12 |
| 17zz49-2 | `Button` 标出 `data-variant`；`look="open"` 的入口页中描边按钮不悬停时不填充（亮暗相同）；"继续"寄出一步的"改用密码登录"去掉图标。12 §13.1 |
| 17zz49-3 | 测试：`segmented-control.test.tsx`（缺省与变量的类、选项不再单侧方角）、`entry-open.test.tsx`（寄出一步的描边按钮、无图标、axe） |

**17zz49 状态**：开发中（`1.3/phase-17zz49-segmented-entry-outline`）。

### 17zz50 邮件链接页与登录回来的页面照画板（2026-12-09，QuizBuks 画板 ㉟e ㉟g ㉟h ㉟j ㉟k ㉟l ㉟m，v197；㉟e ㉟m 为 v249）

**缘由**：在真的 jar 上逐页对照 QuizBuks 学者画板（P7，`docs/quizbuks/plans/P7-maillink-legal.md`）：验证邮箱的页面没有地址、按钮是绿色、确认后是提示框且回到首页；
按"登录"之后只是按钮变灰；第三方回来时两条灰条；句子里把按钮上的"用 Google 继续"当作提供方的名字；通行密钥确认页的按钮带图标；重设链接用不了时是零散的文字链接。
线内兼容：新参数缺省关闭，接口只加字段。

| # | 内容 |
|---|---|
| 17zz50-1 | 验证邮箱的 `check`（匿名与已登录）答 `email`（`@Sensitive(returned = true)`，决策 D93）；`@jabiz/client` 的 `checkVerificationLink` 给出 `email`。10 §15.7 |
| 17zz50-2 | `VerifyEmailPanel`：`verifiedSign` 时的地址（检查前灰条；缺省不显示，发起方 S2 ② 的文字不变）、主按钮、页底 `account.verifyNotYou`；`verifiedPath`、`verifiedSign`；`ContinueTo` 的 `main`；`look="open"` 也画标题的图标。12 §14.2 |
| 17zz50-3 | `EmailLinkPanel` 按下后"正在登录…"、地址与三条灰条；`OidcCallback` 三条灰条、提供方名按 `kind`（`oidcProviderName`）；通行密钥确认按钮去掉图标；重设链接失效时"发送链接"为整行按钮 |
| 17zz50-5 | ㉟e ㉟m 照 v249（保留 D54、D36 第 5 条）：链接登录页的当天文字与 `{{device}}`、按钮下的 `emailLink.clickNote`；重设密码的 `resetSignIn`（✓、地址、其他设备已退出、"去登录"）与 `handSignInAddress` / `takeSignInAddress`，`SignInForm` 以交来的地址打开密码一步。12 §14.2 |
| 17zz50-4 | 测试：`SignUpIT`（两个 `check` 答地址、操作记录中没有）、`maillink-boards.test.tsx`、`EmailLink.test.tsx`、`blocks.test.tsx`（OidcCallback）、`Passkeys.test.tsx`、`Continue.test.tsx`（交来的地址） |

**17zz50 状态**：已合并（#968）。

### 17zz51 登录页与"去邮箱点链接"的余下差异（2026-12-09，QuizBuks 画板 ㉞ v144、㉟ v197）

**缘由**：在真的 jar 上逐页对照 QuizBuks 学者画板（P12）：㉞ 的通行密钥在"继续"下面、与邮箱之间没有"或"；㉟ 没有"打开邮箱"（地址的域名不是已知的网页邮箱时不显示）、多了一行标志与名字、标题行没有 ✉。
深色下描边按钮是灰底、㉟"改用密码登录"带锁与底色已由 17zz49 修好，本阶段只核对；"用其他账号登录"的关联按钮写成"关联 用 Google 继续"。线内兼容：新参数缺省关闭，原有呈现不变。

| # | 内容 |
|---|---|
| 17zz51-1 | `SignInForm` 的 `orDivider="form"`："或"在地址（或密码）表单与它前后的登录方式之间，通行密钥也算，只此一条（提供方不再画自己的"或用以下方式"），相邻的提供方与通行密钥是一组等距的按钮（`sign-in-pills`）（缺省照旧只在密码前、前面有通行密钥以外的方式时）；`passkeyIcon="person"`：通行密钥按钮的图标为带钥匙的人（缺省指纹）。12 §14.2 |
| 17zz51-2 | `SignInForm` 的 `sentStep`（`brand: false` 手机与平板（`lg` 以下）不画标志与名字的一行，名字仍是读屏的 h1；`sign` 标题行画 ✉；`mailboxIcon: false` "打开邮箱"只有文字；`spamAtFoot` "没收到？"一行在手机的页底（画板核对 2026-12-09））；`EntryLayout` 的 `brandOnPhone`；`titleIconInline` 也用于 `mail`；`MailSent` 的 `mailboxIcon`。12 §14.2 |
| 17zz51-3 | `mailAppUrl` / `mailboxOrMailApp`：不认识的域名在 iPhone、iPad 上开"邮件"（`message://`，iPad 以触屏识别）、在 Android 上开缺省的邮件 App（`APP_EMAIL` 的 intent），电脑上没有；网页邮箱照旧在新标签页、App 在本页打开。12 §14.2 |
| 17zz51-4 | `LinkedIdentities` 的句子与按钮用品牌名（"关联 Google"，`oidcProviderName`，提供方的 `label` 是登录按钮上的"用 Google 继续"），轮廓按钮（关联、解除）暗色下不填底色（画板核对 2026-12-09）；`oidcProviderName` 导出、也接受关联的账号。12 §14.2 |
| 17zz51-5 | 测试：`entry-leftovers.test.tsx`（两种顺序的"或"只有一条、按钮一组、只有通行密钥、缺省不变、图标、发出页的三项与缺省、手机的邮件 App、`mailAppUrl`）、`LinkedIdentities.test.tsx`（品牌名、暗色不填底色）、页底的"没收到？"；示范门户用 `orDivider="form"` 与 `mailboxOrMailApp` |

**17zz51 状态**：开发中（`1.3/phase-17zz51-entry-leftovers`）。

### 17zz52 7 位账号的遮蔽显示末 3 位（2026-12-09，QuizBuks 画板 ⑰b、⑯）

**缘由**：`MaskStyle.LAST4` 对短于 8 个字符的值整体为 `****`，日本的 7 位银行账号在学者的收款方式 ⑰b 显示「普通 ****」，画板是「普通 ****567」；钱包 ⑯ 的「尾号」同样。线内兼容：8 个字符及以上的输出不变。

| # | 内容 |
|---|---|
| 17zz52-1 | `LAST4` 对正好 7 个字符的值显示末 3 个字符（Java 与 SQL 两种形式，始终至少 4 个字符不显示）。10 §13.1、决策 D94 |
| 17zz52-2 | 测试：`MaskedFieldTest`（长度 4–12 的读取与审计形式、SQL 形式）、`MaskedFieldIT`（数据库与 Java 逐值比对含长度 4–12 与非 ASCII；7 位账号的读取、历史、审计、模板与数据导出） |

**17zz52 状态**：开发中（`1.3/phase-17zz52-short-account-mask`）。

### 17zz53 只开邮件链接的入口也显示请求链接的时刻与浏览器（2026-12-09，QuizBuks 发起方画板 S2 ⑤）

**缘由**：S2 ⑤ 写「这个链接是 12:58 从 Chrome 请求的」；`EmailLinkPanel` 只在开启 `unified-sign-in` 的入口上调用 `email-link/check`，发起方入口只开 `email-link`。不为发起方开"继续"（会改变注册）。线内兼容：不改接口。

| # | 内容 |
|---|---|
| 17zz53-1 | `EmailLinkPanel` 在开启 `email-link` 的每个入口上载入时调用 `check`（试运行）；没有"继续"的入口只显示请求的时刻与浏览器，其余照旧，登录仍在按钮之后；用不了的链接载入时即说。10 §15.11、决策 D95 |
| 17zz53-2 | 测试：`EmailLinkIT`（只开 `email-link` 的入口：有效、用过、过期的链接，`check` 不使用令牌、不开户）、`EmailLink.test.tsx`、`Continue.test.tsx` |

**17zz53 状态**：开发中（`1.3/phase-17zz53-email-link-origin`）。

### 17zz54 入口表单的余下差异、入口自己的登录链接有效期、上次改密码的时刻（2026-12-10，QuizBuks 发起方画板 S1b ③、S2 ③ ⑥、S38 ①）

**缘由**：发起方走查 B-3、B-5（P26）中只有平台能改的几处：注册页空着提交时说"请输入**新**密码"、名字不检查（S1b ③）；重设密码的链接无效时仍是表单而不是"这个链接不能用了"的卡片（S2 ③）；
发起方的登录链接 30 分钟、学者的 15 分钟（S2 ⑥，全局一个值做不到）；账户页的"10月3日改过"（S38 ①，平台不记时刻）。线内兼容：只加可选配置、可选属性与答复字段。

| # | 内容 |
|---|---|
| 17zz54-1 | `jabiz.security.entries.<入口>.email-link-ttl`（缺省全局 `jabiz.security.email-link.ttl`；正、至多 24 小时）；平台登录链接的令牌按入口的值到期，`/api/auth/entries/{名}` 的 `emailLinkTtlSeconds` 为入口的值。10 §15.11、决策 D96 |
| 17zz54-2 | `SignUpForm`：`passwordLabel="password"` 时空密码说 `login.passwordRequired`（`NewPasswordFields` 的 `requiredMessage`）；`nameRequired` 时名字必填（`signUp.displayNameRequired`）。12 §14.3 |
| 17zz54-3 | `PasswordResetConfirm` 照 `invalidLink="signIn"`：用不了的链接只给"回到登录"（标题 `account.invalidTitle`，同其他邮件链接页）。12 §14.3 |
| 17zz54-4 | `SecUser.passwordChangedAt`（迁移 V72），设定密码的流程写入、接管与删除账号时清除；`GET /api/auth/me` 与 `@jabiz/client` 的会话给出它。10 §15.20、决策 D97 |
| 17zz54-5 | 测试：`SignInEntriesTest`、`EmailLinkIT`（两个入口各自的有效期、入口信息）、`AccountPasswordIT`、`PasswordResetIT`、`entry-forms-17zz54.test.tsx` |

**17zz54 状态**：开发中（`1.3/phase-17zz54-entry-forms`）。

### 17zz55 首发不再要运维以指纹确认管理员的角色（2026-12-12，需求方在 staging 实测后决定）

**缘由**：首发的等人阶段，使人成为管理员的角色要运维从日志取 12 位指纹、写进 `JABIZ_FIRST_LAUNCH_CONFIRM_ADMINS` 再重启才授予。需求方认为只多手续，决定去掉（决策 D98）。线内兼容：只删去一个设置，旧部署留着它照常启动。

| # | 内容 |
|---|---|
| 17zz55-1 | `GrantPlan`：去掉 `AwaitConfirmation` 与 `fingerprint`；管理员的角色同样在接受邀请并绑定二次验证后授予，仍排在一轮的最后、在自己的事务中（`x` 选项）。23 §8、决策 D98 |
| 17zz55-2 | `WaitingSettings`：删去 `jabiz.first-launch.confirm-admins`；仍设着时启动警告一次"已不再使用"。`FirstLaunchWaiting` 不再写"待确认"的日志 |
| 17zz55-3 | 文档：09 D98（D83 剩余风险注明）、23 §8、`docs/guide/first-launch.md`、`CLAUDE.md`「首发配置」 |
| 17zz55-4 | 测试：`GrantPlanTest`、`WaitingSettingsTest`、`FirstLaunchWaitingIT`（管理员的角色在接受并绑定后的下一轮即授予；留着旧设置照常启动）、`FirstLaunchHandoverIT` |

**17zz55 状态**：开发中（`1.3/phase-17zz55-first-launch-no-fingerprint`）。

### 17zz56 应用测试分四片、时间表取几次运行的平均（2026-12-12，QuizBuks 的 PR 一再撞上 40 分钟时限）

**缘由**：QuizBuks 的 PR #1035、#1039、#1040、#1042 各有一片在 40 分钟时被取消，重跑即通过。查 #1042（run 48964234197）的三片结果：没有挂住的测试，
各片测试 28–35 分钟（类的时间 1 049–1 430 秒，另有每个 IT 类约 4.7 秒在类之外），合计约 96 分钟（562 个类），11 月初分片时是 43–45 分钟；
同一片在另一台机器上慢到 1.35 倍（第 3 片取消时已跑 37 分钟，重跑 28 分钟；各片实测与时间表之比 0.85–1.18）。12 月 11 日刚重生成过时间表，
三片按表已均衡，余量却只剩几分钟，机器稍慢即超时。

| # | 内容 |
|---|---|
| 17zz56-1 | `ci.yml` 的 `build-application-shard`：三片 → 四片（`-Pjabiz.test.shard=<i>/4`），时限仍为 40 分钟（每片约 24 分钟的测试，慢 1.35 倍也在时限内）；汇总的必需检查 `build-application` 不变 |
| 17zz56-2 | `tools/ci/test-timings.py` 接受几个运行的结果目录（每个目录是一次运行各片的 `TEST-*.xml`），一个类取它出现的各次的平均；`tools/test/test-timings.test.sh` 加用例 |
| 17zz56-3 | 文档：`CLAUDE.md` 第 6 节、17 §2 |

**验收**：`tools/test/test-timings.test.sh` 通过；同步到 `1.3/quizbuks` 的 PR（带以几次运行的平均重生成的 `test-timings.txt`）四片都绿、各在 30 分钟左右以内。

**17zz56 状态**：开发中（`1.3/phase-17zz56-four-test-shards`）。

### 17zz57 界面语言跟着人的选择走，界面与邮件语言合为一个设定（决策 D99）

需求方 2026-12-13 在 staging 实测：选了日语、收到日语邮件，在手机上打开邮件中的登录链接却是英文界面。原因：界面语言只在各浏览器的 `localStorage`、登录后从不应用账号的语言、链接不带语言、首次只看浏览器语言；邮件链接开户取打开链接的浏览器的语言。
需求方决定：首次按国家（中国中文、日本日语、其他英语），选过之后各处严格按选择；界面语言与邮件语言合为一个设定（取代 D49 第 3、6 条）。

| # | 内容 |
|---|---|
| 17zz57-1 | `@jabiz/client`：语言带来源（`guess` / `choice` / `saved`，`i18n/choice.ts`）；首次以 `GET /api/client/region` 猜、`languageReady()`；URL 的 `ui` 算选择并从地址中去掉；`changeLanguage` 登录中即保存到账号；`syncAccountLanguage()` 由 `AuthProvider` 在会话认出用户后调用（未登录时的选择优先并保存，否则显示账号的）；`setMailLanguage` 也改界面语言；`mailLanguageOffer` 废弃 |
| 17zz57-2 | `@jabiz/ui`：`MailPreferences` 撤下邮件语言的选择，改为说明邮件随界面语言；`offerMailLanguage` 废弃；通用后台顶栏不再询问；通用后台与示范门户的 `main.tsx` 渲染前等 `languageReady()` |
| 17zz57-3 | 服务端：`MailRenderer` 给进入入口前端的链接（`{entryUrl…}`）加 `ui=<邮件的语言>`（含改过的文字与预览）；`MailMessageParams` 给出邮件的语言；`EMAIL_LINK_OPEN` 开户取它（所有入口） |
| 17zz57-4 | 测试：`choice.test.ts`、`account.test.ts`、`AuthContext.test.tsx`、`MailPreferences.test.tsx`、`AccountSecurityPage.test.tsx`、`MailRendererTest`、`EmailLinkIT`；e2e 以浏览器的选择为中文运行（`e2e/language.ts`），`mail-preferences.spec.ts` 改为切换即改账号语言 |
| 17zz57-5 | 文档：决策 D99（D49 第 3、6 条注明被取代）、12 §10 / §12、18 §5.6、10 §1 / §15.11、`docs/guide/app-spa.md`、`CLAUDE.md` |

**验收**：首次访问按国家显示；登录后显示账号的语言，未登录时选的语言在登录时存入账号；登录中切换即改邮件语言；邮件中进入前端的链接带 `ui`，在另一个浏览器打开即是邮件的语言；邮件链接开的账号取请求时的语言。

**17zz57 状态**：开发中（`1.3/phase-17zz57-lang-follows-choice`）。

### 17zz58 第三方登录按钮的文字跟着界面语言变（决策 D99 的补漏）；入口页的手机窄边距

需求方 2026-12-14 在 QuizBuks 的学者登录页发现：界面是 English，「Googleで続ける」等三个第三方登录按钮却是日语，只有通行密钥是英文。原因：按钮文字由服务端按请求的 Accept-Language 给出（`OidcController.providers`），Accept-Language 随界面语言（17zz57），但 `useOidcProviders` 只在挂载时取一次，在页面上换语言之后不再重取。

| # | 内容 |
|---|---|
| 17zz58-1 | `@jabiz/ui`：`useOidcProviders` 以当前界面语言为依赖，换语言即重取；重取期间仍显示原来的列表，旧语言的迟到应答丢弃。登录、注册、`LinkedIdentities`、`OidcCallback` 都用它 |
| 17zz58-2 | 测试：`oidc-language.test.tsx`（换语言后按钮文字改变、旧语言的迟到应答不覆盖新的、`LinkedIdentities` 的关联按钮随之改变） |
| 17zz58-3 | `EntryLayout` 的 `open` 样式加选项 `compactPhone`（缺省关闭，与之前相同）：手机上表单栏左右各 24px、标志与名称一行靠左（QuizBuks 画板 ㉞；原为 38px、居中，原型核对 #1063 时指出的偏离）；12 §14.5；测试 `entry-compact-phone.test.tsx` |

**验收**：在登录页把界面从日语换成英语，第三方登录按钮随即变成英文；关联账号页同样。开启 `compactPhone` 的入口页在 360、390 宽下表单栏距两边 24px、品牌行靠左；不开启的页面不变。

**17zz58 状态**：已合并（#1066）。

### 17zz59 入口页的手机页脚改为整行

QuizBuks 原型核对 #1069 时指出：开启 `compactPhone` 的入口页，页底的「帮助 用户条款 隐私政策」仍是一排小字链接，而画板 ㉞g（v267，需求方 2026-12-14 确认）与 ㉖+、②c 一样，每个链接各占一整行。

| # | 内容 |
|---|---|
| 17zz59-1 | `EntryLayout` 的 `open` 样式在 `compactPhone` 时，手机上（窄于 `lg`）页脚的链接各占一整行：高 44px、左右 24px、14px、行间细线，上面 8px 的底色带；外观按钮（圆形、带细边）单独一行靠右，在最后。宽屏与不开启 `compactPhone` 的页面不变；12 §14.5 |
| 17zz59-2 | 测试 `entry-footer-rows.test.tsx`（不开启时仍是一行；开启时链接成行、外观一行靠右且在最后；axe） |

**验收**：开启 `compactPhone` 的入口页在 360、390 宽下，页脚三个链接各一整行、外观按钮在下面靠右；宽屏与其他入口页不变。

**17zz59 状态**：已合并（#1071）。

### 17zz60 二维码积木

QuizBuks 的运营商页（画板 O1）要在后台扩展中显示推送码的二维码并下载 PNG 去印刷；扩展只能引用 `@jabiz/admin`，平台没有二维码组件（只有二次验证页内部用 `qrcode` 画的 canvas）。各应用不应各写一份。

| # | 内容 |
|---|---|
| 17zz60-1 | `@jabiz/ui` 的 `QrCode`（`@jabiz/admin` 照旧整体再导出）：只在浏览器中由值画出（不向服务器发任何东西），SVG 图片、四个模块的静区、亮暗两种外观都是白底黑码加细边；`label` 是图片的可读名称；画出之前是同样大小的灰色占位，值不能做成二维码时在原处说明；给出 `download`（文件名）即在下面加"下载二维码图片"按钮，存为 1024px、最高纠错级别的 PNG；另导出 `qrCodeImageUrl`、`qrCodePng`、`qrCodeFileName`。文案在命名空间 `ui`，三种语言；12 §12 |
| 17zz60-2 | 示范：`app` 的后台扩展"库存概览"按仓库筛选时显示货架标签（扫码打开该仓库的库存，`?warehouse=`），可下载 PNG |
| 17zz60-3 | 测试 `qr-code.test.tsx`（图片与名称、占位、值改变时不显示旧码、下载的文件名与 PNG 大小、语言、不能生成与保存失败、axe 亮暗）；扩展的 `StockOverviewPage.test.tsx`（标签与地址、从地址打开即筛选、axe） |

**验收**：扩展只引用 `@jabiz/admin` 就能显示二维码并下载 PNG；亮暗两种外观都过 axe；Web 接口不变（不需要更新 OpenAPI 快照）。

**17zz60 状态**：开发中（`1.3/phase-17zz60-admin-qr-code`）。

### 17zz61 模板中调用者的语言

QuizBuks 的学者在英文界面下看到中文的发布名（发起方主页的往来）：模板读原文，取哪种语言由各页面自己传 `:languages` / `:language`，规则各不相同，约 50 个模板根本不带语言。请求已带 `Accept-Language`（`@jabiz/client` 按界面语言发送，D99），平台也已解析，但模板读不到。

| # | 内容 |
|---|---|
| 17zz61-1 | 保留参数 `:__language`：模板不声明即可使用（`TemplateChecks.LANGUAGE_PARAMETER`），`AdvancedQueryExecutor` 用到它时绑定为请求的语言（支持的语言，否则缺省语言）；调用者传入即 400 `UNKNOWN_FIELD`；经模板 API、公开模板、`RunTemplate`、导出与签发都一样（同一执行器）；05 §4 |
| 17zz61-2 | 测试：`TemplateChecksTest`（不声明可用、声明仍是保留名）；`QueryTemplateApiIT`（ja、zh-CN、en-GB 与不支持的 fr，调用者不能给出） |

**验收**：模板以 `:__language` 读到观看者的语言而不必声明参数、页面不必传；Web 接口不变（不需要更新 OpenAPI 快照）。

**17zz61 状态**：开发中（`1.3/phase-17zz61-template-language`）。

### 17zz62 匿名访客流程

QuizBuks 的公开页（B11）要让未登录的访客向 AI 顾问问几个问题。公开访问只读（D17），匿名写入只有公开计数器，应用不能自写匿名接口。决策 D100。

| # | 内容 |
|---|---|
| 17zz62-1 | core：用途 `ProcessAccess.PUBLIC_VISITOR` 与 `pb.publicVisitor()`（权限 `public-process.<流程>` 由声明加上）、`PublicVisitorCaller`（操作人 `public-visitor`）、错误码 `IDEMPOTENCY_KEY_NOT_ACCEPTED`、`PUBLIC_BODY_TOO_LARGE`（三语） |
| 17zz62-2 | runtime：`POST /api/public/processes/{流程}`（`PublicVisitorProcessController`：只找最新的 `publicVisitor()` 流程否则 404、拒收幂等键、按流程限流、正文上限 413、`no-store`、观测 `jabiz.public_visitor.process`）；`PublicAccessWebFilter` 放行 POST（另需 `jabiz.public.visitor-processes.enabled`，缺省关，其他方法 405）；执行器、`ProcessChecks`、`JobChecks`、`ImportChecks` 与 `appProxy()` 并列拒绝 |
| 17zz62-3 | 启动检查：限流须有 `per-address` 与 `per-instance`、不能有 `per-user` / `per-tenant` / `per-visitor`（`ProcessAdmissionChecks`）；权限恰是自己的、不声明替代权限 / 二次验证 / 已验证邮箱 / `actsOn`，启动外部作业给出警告（`PublicVisitorProcesses`，类别 `PUBLIC_VISITOR`） |
| 17zz62-4 | `@jabiz/client` 的 `runPublicProcess`（不带凭据、带界面语言）；示范 `DEMO_PUBLIC_SHIPPING_QUOTE`（只计算，`application.yml` 中两种限流并开启） |
| 17zz62-5 | 测试：`PublicVisitorProcessIT`（运行与操作人、令牌不改变调用者、无 Cookie 与 CORS、校验、幂等键、413、405 与 404、流程接口 403、按地址 429）、`PublicVisitorProcessOffIT`、`PublicVisitorProcessesTest`、`ProcessAdmissionChecksTest`、`ProcessAccessRulesTest`、`publicProcess.test.ts` |
| 17zz62-6 | 文档：09 D100、06 §8–§9、10 §15.10 与 §15.21、15 §5 与 §11、根 CLAUDE.md |

**验收**：只开公开读取的应用没有新入口；声明了 `publicVisitor()` 而缺少两种限流的应用启动失败；访客经 `runPublicProcess` 运行流程、操作记录的操作人为 `public-visitor`；流程接口与子流程都不能运行它。
`/api/public/**` 不在 springdoc 的文档中（与公开计数器相同），OpenAPI 快照不变。

**17zz62 状态**：开发中（`1.3/phase-17zz62-public-visitor-process`）。

### 17zz63 入口页内容变化时不跳动

需求方 2026-12-19：登录与注册切换时页面抖动很大，内容一变元素就跳动、容器变大小。入口页的卡片与表单栏在宽屏上垂直居中，内容变高即上下跳；`panel` 的品牌栏被高的卡片撑高，那句话跟着移动；`brandOnPhone={false}` 的一步去掉了品牌行，表单栏上移；字段的错误行出现时把下面的字段与按钮推下去。

| # | 内容 |
|---|---|
| 17zz63-1 | `EntryLayout`：宽屏的卡片（`panel`）与表单栏（`open`）从固定位置开始，不垂直居中；`open` 的 `mark` 仍在页面中居中；`panel` 的品牌栏一屏高、`sticky`；12 §14.6 |
| 17zz63-2 | `brandOnPhone={false}` 的行在窄屏上占位而不可见，名称另以只给读屏的 `h1` 给出 |
| 17zz63-3 | `fieldMessages="reserved"`（缺省 `shown`）：`AuthField`（字段名在上方）每个字段下预留一行错误 |
| 17zz63-4 | 测试 `entry-steady.test.tsx`；`entry-leftovers.test.tsx` 改为占位的品牌行 |

**验收**：同一入口的各步、标签与错误出现时，表单的卡片或栏的上沿不动；预留错误行时错误出现不移动下面的字段与按钮；缺省的 `fieldMessages` 与之前相同；Web 接口不变（不需要更新 OpenAPI 快照）。

**17zz63 状态**：开发中（`1.3/phase-17zz63-entry-no-jump`）。

### 17zz64 "账号已存在"页的登录链接带入口前缀

来源：需求方 2026-12-19（QuizBuks 学者端 `/taker/`，日文）：用 Google 登录而邮箱已是以前用邮件登录的账号（`OIDC_ACCOUNT_EXISTS`，㉟k），点"给 地址 发登录链接"后显示"项目「to」的值不正确"，链接没有寄出。
`OidcCallback` 把路由的返回路径（`/p/7`）原样作为 `to`，服务器（D54）只收入口 `app-path` 之内的路径（`/taker/p/7`）；示范的 `admin` 入口在 `/`，所以没有测出来。兼容的修复。

| # | 内容 |
|---|---|
| 17zz64-1 | `@jabiz/ui` 的 `OidcCallback` 新增 `hrefOf`（同 `SignInForm`）：寄出登录链接的 `to`（及替换的 `requestLink` 收到的地址）为 `hrefOf(返回路径)`；记下的返回路径只取一次，重寄与"再试一次"沿用它（原先第二次落到 `fallbackPath`）；`start` 照旧收路由的路径 |
| 17zz64-2 | 通用后台 `OidcCallbackPage`（`VITE_BASE=/admin/` 时）与示范门户（`/portal/`）传 `hrefOf` |
| 17zz64-3 | 测试：`blocks.test.tsx`（`/portal/` 下寄出的 `to` 带前缀、被拒后重寄仍是同一路径）、`OidcCallbackPage.test.tsx`（`/admin` 基路径）；服务器一侧 `EmailLinkIT` 已断言门户入口拒收 `/p/1`、接受 `/portal/p/123`，不另加 |
| 17zz64-4 | 查过的其他调用：`SignInForm`（邮件链接与 `EmailLinkForm` 已用 `hrefOf`）、`EmailLinkPanel`（`to` 取自链接、已在 `app-path` 之内）、`OidcButtons` / `LinkedIdentities` 的 `start`（返回路径只记在本标签页，不发给服务器）、`MailLinkPage` 与加入入口（不发送路径）；`to` 是接口中唯一由前端给出的返回路径（`EmailLinkRequest`） |
| 17zz64-5 | 文档：12 §14、`docs/guide/app-spa.md` |

**17zz64 状态**：开发中（`1.3/phase-17zz64-oidc-link-to`）。

### 17zz65 页内标签的数字出现时标签不移动

需求方 2026-12-19、12-20（QuizBuks 布局跳动审查）：页面切换状态时什么都不许移动、变大小。`PageTabs` 的数字（徽标）在标签的文字流里：数字读到时标签变宽、文字（`label` 时与指示条）移开、后面的标签右移；数字从 9 变 10 时也一样。把数字悬在标签外不够：`99+` 加间距约 39px，大于标签左右的 16px（`fill` 时 8px），会盖住下一个标签的文字。兼容的修复。

| # | 内容 |
|---|---|
| 17zz65-1 | `PageTab.badge` 可为 `null`（有数字、还没读到）；有数字的标签（`badge` 不是 `undefined`）总是留出数字的位置，宽同 `99+`，数字为 0、`null` 或读到之后标签的大小与文字的位置都不变；没有数字的标签不留；12 §13 |
| 17zz65-2 | `indicator="label"`：指示条只在文字下面（原来连同数字） |
| 17zz65-3 | 测试 `page-tabs.test.tsx`（两种外观：`null`、0、5、120 时除数字外 DOM 相同；没有数字的不留位置；axe） |

**验收**：带数字的标签在数字读到、变化与归零时宽度与文字位置不变；不带数字的标签与以前相同；Web 接口不变。

**17zz65 状态**：已合并（#1187）。

**17zz65b**（2026-12-20，修复）：留位置的 `99+` 原是一段隐藏的文字，虽不显示、不进可访问的名字，却在链接的 `textContent` 里（「待确认」读成「待确认99+2」，应用按文字核对标签的测试因此失败）。改为生成内容（`after:content-['99+']`，`aria-hidden`）：宽度不变，标签的文字只有名字与数字；`page-tabs.test.tsx` 核对 `textContent`。分支 `1.3/phase-17zz65b-badge-sizer-text`。

### 17zz66 邮件链接开户的最后一步设密码

需求方 2026-12-22「确认，开始开发」（QuizBuks 学者画板 ㉟b2）：经邮件链接注册的新用户在"完成注册"一步同时设密码，否则下次停在从未设过的密码上；经 OIDC 注册的不问。决策 D101（细化 D84 第 4 条、D91 第 2 条）。兼容的新增，缺省关闭。

| # | 内容 |
|---|---|
| 17zz66-1 | 入口配置 `sign-up-password`（缺省 false，须开启 `unified-sign-in`，启动检查 `SECURITY`）；`GET /api/auth/entries/{name}` 答 `signUpPassword`；10 §15.19 |
| 17zz66-2 | `POST /api/auth/email-link/confirm` 增加 `@Sensitive` 的 `password`：开户链接在入口要求时必填，规则同重设密码，缺少或不合格 400（令牌不消费）；BCrypt 在 `HashPasswordStep` 中、与开户同一事务；登录与加入链接忽略 |
| 17zz66-3 | `@jabiz/client`：`EmailLinkSignUp.password`、`EntryInfo.signUpPassword`；`@jabiz/ui`：`SignUpStep.password` / `complete(…, 密码)`、`CompleteSignUp` 的新密码栏；12 §14 |
| 17zz66-4 | 测试：`UnifiedSignInIT`（设上密码并能以密码登录、太短或缺少 400 且链接仍可用、名字仍先于密码、不进记录、登录链接忽略、未开启的入口不变）、`OidcProvisionIT`（OIDC 开户不设密码）、`SignInEntriesTest`、`Continue.test.tsx`；OpenAPI 快照 |

**验收**：开启的入口上新地址开户后即能以邮箱和密码登录；未开启的入口与 OIDC 开户与以前相同；密码不进记录。

**17zz66 状态**：开发中（`1.3/phase-17zz66-sign-up-password`）。

### 17zz67 手机上的入口页一屏放下

需求方 2026-12-22「确认，开始开发」（QuizBuks 学者画板 ㉞2，v298）：手机上的登录页一屏放下，外观与语言放在标志那一行的右边，页脚的链接一行；语言的按钮在三种语言中一样大（需求方不接受随语言变宽的按钮）。
兼容的新增，缺省关闭（语言按钮的固定大小除外，见 17zz67-3）；12 §14.5。

| # | 内容 |
|---|---|
| 17zz67-1 | `EntryLayoutProvider`（或页面）`phoneControls="brandRow"`（缺省 `apart`）：只对 `open` + `compactPhone`、窄于宽屏布局时，外观（34px 圆形描边按钮）与语言放在标志与名称一行的右边（一行 44px，间距 8px，标志 28px，名称 17px 一行），不再有上面单独的一行与页脚的外观一行；宽屏不变 |
| 17zz67-2 | `phoneFooter="row"`（缺省 `rows`）：只对 `compactPhone`、窄屏，页脚的链接一行，在表单栏的左右边距之内，每格按字宽（左右各 8px），两端对齐边距、格间距相等，52px 高、上面一条细线、12px；文字只在自己的换行处（`\n`）分行 |
| 17zz67-3 | 模板的语言按钮（`select`）在所有样式中固定 96×34：名字在箭头左边的格子里居中，13px / 600，箭头 14px，圆角为胶囊；换语言时箭头与边缘都不动 |
| 17zz67-5 | 统一"继续"的表单：入口页 `fieldMessages="reserved"`、字段名在上方时，地址下面那句话（`fieldHint`）放进该字段的那一格（`data-slot="entry-field-slot"`，`data-testid="continue-field-hint"`），出错时错误在同一格代替它，下面什么都不动；不是邮箱地址的样子（无 @、无带点的域名、含空格）即在字段下说「请输入正确的邮箱地址」（`account.emailInvalid`），不寄链接 |
| 17zz67-4 | 示范门户 `?look=fit`（`open` + `compactPhone` + 两个新选项）；测试 `entry-phone-fit.test.tsx`（缺省、开启、宽屏、`brandOnPhone={false}`、页脚一行、语言按钮、axe）、门户 `App.test.tsx`；`Continue.test.tsx`（同一格、不寄出） |

**验收**：缺省时与以前相同（语言按钮除外：大小固定）；开启时窄屏上外观与语言在标志一行的右边、页脚一行；宽屏不变。

**17zz67 状态**：开发中（`1.3/phase-17zz67-entry-fit`）。

### 17zz68 首发发布职责分离规则（D102）

需求方 2026-12-24「甲，改成自动打开」（QuizBuks 改为按职责分开的账号）：首发可以发布应用列出的职责分离规则，审批人限额照旧不行。兼容的放宽：应用不列出职责分离规则时与以前相同。

| # | 内容 |
|---|---|
| 17zz68-1 | 决策 D102（修订 D82 的"参数初值发布另限"）；`FirstLaunchCheck.PUBLISHABLE_ENTITIES` 加 `SysSodRule`，拒绝的说明改为"只限参数、审批规则与职责分离规则"；`FirstLaunchHandler.publishableControlKeys` 的说明 |
| 17zz68-2 | 测试 `FirstLaunchPowersIT`：本次运行由系统提议、应用列出的职责分离规则被发布；未列出的被拒；审批人限额照旧被拒 |
| 17zz68-3 | 设计 23 §（首发的三项能力）与运维指南 `docs/guide/first-launch.md` |

**验收**：首发能发布应用列出的职责分离规则；未列出的规则与审批人限额被拒；其他应用不受影响。

**17zz68 状态**：开发中（`1.3/phase-17zz68-first-launch-sod`）。

### 17zz69 第二步的挑战过期时如实说明（D103）

staging 2026-12-23：设置两步验证的页面放了约 33 分钟后输入正确的码，`POST /api/auth/challenge/enroll/confirm` 因挑战过期答 401 `LOGIN_FAILED`，
页面在旧的二维码下显示"用户名或密码错误"。兼容的修复：新增错误码，其他拒绝不变。

| # | 内容 |
|---|---|
| 17zz69-1 | 决策 D103；runtime `JwtService.InvalidTokenException.expired()`（签名、类型、签发者都对、只是过期）；`MfaController`、`PasskeyController` 的挑战答 401 `CHALLENGE_EXPIRED`；core `PlatformErrorCodes.CHALLENGE_EXPIRED` 与三种语言的消息 |
| 17zz69-2 | `@jabiz/client` 的 `SignInStep` 带 `expiresAt`（`challengeExpiresAt`）与 `receivedAt`，`keepSignInStep` 一并保存；`@jabiz/ui` 的 `SignInForm`（属性 `now`）在到期时或收到 `CHALLENGE_EXPIRED` 时把第二步与绑定换成"这一步已超过 N 分钟，请重新登录"与"重新登录"（保留用户名）；`EmailLink` 的第二步收到它时说明并给出重新发送链接 |
| 17zz69-3 | 测试 `JwtServiceTest`（只有真的令牌才算过期）、`MfaIT`（验证、绑定确认与通行密钥的过期挑战答 `CHALLENGE_EXPIRED`，改过的令牌照旧 `LOGIN_FAILED`）、`challenge-expiry.test.tsx`（到期、页面回到前台、每秒检查、服务器的答复、未知时长、续上的步骤、设备时钟不准、中日文、axe）、e2e `mfa.spec.ts`（绑定页放置过久） |

**验收**：在绑定或验证码一步超过挑战时长后，页面显示超时与"重新登录"，绝不显示密码错误；其他拒绝照旧。

**17zz69 状态**：开发中（`1.3/phase-17zz69-mfa-challenge-expiry`）。

### 17zz70 在入口的登录中直接加入（D104）

staging 2026-12-23：只持有运营商角色的 `official` 在 `/sponsor/` 登录四次，记录都是 `NO_ROLE`，页面只说"用户名或密码错误"；能走通的只有注册页寄出的加入邮件。
需求方 2026-12-23 定"改成直接加入"。兼容的新增：新错误码与新接口，其他拒绝不变。

| # | 内容 |
|---|---|
| 17zz70-1 | 决策 D104；core `LoginOutcome.JOIN_OFFERED`、`SignUpAttempt.Path.SIGN_IN_JOIN`、`PlatformErrorCodes.JOIN_AVAILABLE` 与三种语言的消息 |
| 17zz70-2 | runtime `SponsorSignInProcess.joinOfferSteps`（密码登录、第二步、通行密钥登录）、`SignUpGuardStep` 可把拒绝交给流程、`SponsorSignInJoinProcess`（`JoinCheckStep`、`JoinLoginRecordStep`）、`POST /api/auth/challenge/join`、`JwtService.Purpose.JOIN`、401 `JOIN_AVAILABLE` 带挑战 |
| 17zz70-3 | `@jabiz/client` 的 `joinOffer`、`AuthState.joinAndSignIn`；`@jabiz/ui` 的 `SignInForm` 加入一步（属性 `joinOffer`）；OpenAPI 快照 |
| 17zz70-4 | 测试 `SignInJoinIT`、`SignUpGuardIT`（登录处提出加入）、`join-offer.test.tsx` |
| 17zz70b | 决策 D105：加入的一步有自己的标题（`SignInForm` 的 `joinTitle`，缺省 `login.joinTitle`），不再沿用"两步验证"等被换下的标题 |

**验收**：没有入口角色、可以加入的账号在该入口输入密码（与验证码）后看到"加入并登录"，按下即在该入口登录；守卫拒绝、密码错误等照旧 `LOGIN_FAILED`。

**17zz70 状态**：完成（#1236、#1238）。

### 17zz71 签发的报表与单据存档提交点（D106）

需求方 2026-12-23「同意并开始实现」：有人正在记账时签发的报表，事后核对报告 `differs`。修复：存档签发时哪些操作已经提交，核对时照此重读。

| # | 内容 |
|---|---|
| 17zz71-1 | 决策 D106；迁移 V73（`op_process.tx_id`，两个存档表各加 `known_snapshot`、`known_floor`）、V74（`op_process (op_time)` 索引，不阻塞写入） |
| 17zz71-2 | core `CommitPoint`、`QueryCompiler`；runtime `CommitPoints`，`REPORT_ISSUE` / `DOCUMENT_ISSUE` 与核对 |
| 17zz71-3 | 核对的答复加 `settled`；后台在旧的存档 `differs` 时说明 |

**验收**：记账未提交时签发，提交后核对为 `identical`，下一份含该笔；持续记账时签发的全部 `identical`；恢复到新实例的库签发的报表不缺旧数据；旧的存档照常核对。

**17zz71 状态**：开发中（`1.3/phase-17zz69a-report-commit-point`）。

### 线 1.3 的候选（未排期，2026-11-08 总控：首次上线前不做）

| 候选 | 缘由 | 粗估 |
|---|---|---|
| 补投放弃的事件 | 事件消费者用满 `jabiz.events.delivery.max-attempts`（缺省 10）后只记 error 日志，11 §2 写"由运维处理"却没有工具（2026-11-08 staging 的邮件因出站 465 被封全部放弃）。做法：受保护的权限、必填原因、按消费者与时间范围补投；邮件另有年龄限制（发信时才生成令牌的旧消息记为 `SKIPPED`，不在几小时后寄出登录链接）；`DeliverMail` 已跳过 `SENT` 的消息，不会重复 | 约 2 天 |
| 经 HTTPS 发信 API 发信（如 Cloudflare Email Sending） | 服务器的出站 SMTP 端口被托管商封锁时不依赖端口。`NotificationSender` 的第二个实现，`jabiz.mail.transport` 选择；令牌只取自环境变量、出站主机白名单、4xx 不重试；附件视 API 而定（不支持则 `DOCUMENT_SEND` 明确拒绝）；应用登记的发信服务器（D56）仍走 SMTP。设计 18 §5.6 增节，可能需要新决策 | 约 1.5–2 天 |
| 升级 Playwright 前：axe 与沙箱 frame | 2026-11-12 查明：Playwright 1.56.1 配 Chromium 153（build 1243，非配套）时，`sandbox=""` 的邮件预览 frame 中注入的定时器永不触发，`AxeBuilder.analyze()` 挂到超时（QuizBuks `mail-layout.spec.ts` 本机复现，CI 用配套的 build 1194 通过）。升级到自带 Chromium ≥ 153 的 Playwright 时 CI 也会挂。做法：升级时先把管理系统的 `/mail/layout` 与 `/mail/texts/edit` 加进平台的 `e2e/a11y.spec.ts`（亮暗两种），让平台 CI 先发现；遇到沙箱 frame 用哪种办法（等 Playwright / axe 修复，或 `accessibilityViolations` 不进入不允许脚本的 frame，与 Vitest 版的 `iframes: false` 一致，属于改变 axe 的检查范围），到那时再决定。本机规避见 `docs/guide/app-spa.md` §4 "浏览器的版本" | 约 0.5 天（不含所选办法） |
| 合并读取关掉 JIT | 17zz38 中实测（本机 PostgreSQL 16，`jit` 缺省开）：合并许多窄读取的语句估计代价过了 `jit_above_cost` 后，JIT 编译本身要几秒——165 个 7 列的读取执行 2.5 秒，`SET LOCAL jit = off` 时 0.17 秒；150 个时 0.12 秒。流程中一次读上百个目标（批量插入引用上百个不同的目标）会碰到查询时限。做法：合并读取的语句前 `SET LOCAL jit = off`（多一条语句，`StatementBudgetIT` 要改），或限制一条语句的读取个数，或部署关掉 `jit`；先在 `CombinedReadCostIT` 加 150–200 个读取的用例量一下 | 约 0.5 天 |
| 审批人的应用层检查接入点 | 被封禁的用户在访问令牌到期之前（缺省 15 分钟）仍能用平台的 `APPROVAL_DECIDE` 审批：应用的封禁（如 QuizBuks）写在 `SignInGuard` 中，只在登录与刷新时检查；审批决定上平台只有自用的 `ApprovalDecisionCheck`（runtime、返回 `Mono`），应用插不进自己的检查（2026-11-13 总控）。做法：core 加同步、声明式的 `ApprovalGuard`（同 `SignInGuard`：`loads()` 以 `SignInLoad` 预读、`check` 返回拒绝或放行，可按审批对象限定），平台以一个 `ApprovalDecisionCheck` 在记录决定之前对审批人（与可选的对象）逐个运行，拒绝为 403、写入审计；启动检查同 `SignInGuard` 的预读；示范应用的封禁客户不能审批；文档 18 §3.4、10 §15.3、决策 D23 后加带日期的说明。在此之前的应急办法：封禁时同时吊销其会话（`SEC_USER_SESSIONS_REVOKE`），刷新令牌立即失效，剩余的访问令牌至多 15 分钟 | 约 1–1.5 天 |
