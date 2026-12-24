# 12 前端

由元数据驱动的后台前端（ROADMAP 阶段 10）。原则：**业务对象不写前端代码**——新增实体定义与数据视图后，列表页、表单页、历史页
都由元数据生成；前端只是元数据的解释器，不是权限的守门人（隐藏 ≠ 授权，接口照常检查）。约束性细则见【决策 D15】。

## 1. 技术与结构

| 项 | 选择 |
|---|---|
| 工具链 | pnpm、Vite、TypeScript |
| 界面 | React 19；shadcn/ui（Radix + Tailwind CSS v4，组件在 `@jabiz/ui`；第 12 节、决策 D34）。外壳、全部页面与示范扩展都以 `@jabiz/ui` 构建；Ant Design 已在 15d 删除，lint 禁止再引用 |
| 数据 | TanStack Query（缓存键含界面语言）；请求经 `openapi-fetch`，类型由 OpenAPI 生成 |
| 路由、多语言 | React Router；i18next（zh / ja / en，应用可只选其中几种），日期控件的语言随之切换；可按区域（如 `en-US`）显示日期、数字与金额（第 10 节） |
| 测试 | Vitest + Testing Library（适配层、组件）；Playwright（端到端） |

```
frontend/                   pnpm 工作区（pnpm-workspace.yaml：packages/*），一个 lockfile
  openapi/openapi.json      后端 OpenAPI 快照（由后端测试写出并比对，见第 3 节）
  packages/client/          `@jabiz/client`（无界面，第 12 节）：api/schema.d.ts（生成）、client.ts（令牌、语言、401 时刷新一次）、
                            session.ts、problem.ts、files.ts、auth/、lib/calls.ts、i18n/、meta/format.ts、meta/decimal.ts、UserName
  packages/ui/              `@jabiz/ui`（第 12 节）：shadcn 组件、组合组件、theme.css；README.md 记录对上游的修改与升级方法
  src/meta/                 适配层：kinds、listQuery、cells、dataColumns、entityForm、validation、processForm、history（页面与测试直接引用 `@jabiz/client` / `@jabiz/ui`，测试 mock `@jabiz/client`）
  src/components/ pages/    通用页面：目录、列表、表单（右侧的 Sheet）、历史、流程
  src/extension/            应用扩展的约定与加载（第 9 节）
  src/lib/index.ts          `@jabiz/admin`：扩展可用的全部内容（第 9 节）
  scripts/                  扩展的解析与检查（ext.mjs、extension.ts、extension-lint.mjs）；应用 SPA 的版本检查（app-check.mjs）
  e2e/                      Playwright
../spec/validation-cases.json  前后端共享的校验用例（第 5 节）
```

## 2. 元数据接口（前端的全部输入）

| 接口 | 内容 | 权限 |
|---|---|---|
| `GET /api/meta/entities/{name}` | 实体导出（02 §8）+ 按请求语言的 `label`（实体与字段）与 `messages`（本实体前端可能报出的错误码 → 文案模板） | 已认证 |
| `GET /api/meta/datasets` | 调用方**可读**的数据视图：`id`、`entity`、`label`、`isDefault`、`temporal`、`allowScheduled`、`readOnly`、`processOnlyWrites`、`allowTimeTravel`、`softDelete`、`listView`、`maxQueryBatchSize`、`canWrite` | 已认证，按视图读权限过滤 |
| `GET /api/meta/processes` | 调用方**可执行**、且不是 `internal()` / `entryOnly()` / `subProcessOnly()` 的流程：`name`、`version`、`latest`、`deprecated`、`label`、`description`（按请求语言）、`input`（输入的 JSON Schema，属性带按请求语言的 `title` / `description`【D85】）、`actsOn`（`{entity, input, when?}`，16 §3） | 已认证，按流程权限过滤 |
| `GET /api/meta/imports` | 调用方可运行的导入（20 §6）：字段、版式、参数 Schema、控制合计、能否保存映射 | 已认证，按导入、行流程、文件策略的权限过滤 |
| `GET /api/auth/menus`、`/api/auth/me` | 动态菜单、当前操作人（10 §3） | 已认证 |
| `GET /api/dictionaries/{urn}` | 字典项（按语言） | 已认证 |

- 标签：消息资源键 `entity.<实体>`、`entity.<实体>.<字段>`、`dataset.<视图 id>`、`process.<流程名>`，缺失时回退为名字；
  系统字段（`effectStartTime` 等）由前端自己的文案命名。
- 流程的说明与输入（D85）：`process.<流程>.description`（缺失时用定义中的英文）、输入的显示名 `process.<流程>.input.<路径>`（路径为组件名以点相连，
  record 列表的元素不加一段；缺失时用共用的 `process.input.<组件名>`）、可选的说明 `process.<流程>.hint.<路径>`。目录中的流程缺少任何一种语言的这些文字，
  启动检查 `PROCESS` 警告。`SchemaForm` 只对流程表单（`inputNodes(schema, { labelled: true })`）显示 `title` 与 `description`（说明以 `aria-describedby` 关联）；
  报表与导入参数的 `description` 是开发者的注释，照旧不显示。
- 个人信息的标明（D85）：实体导出的字段、模板目录的列与模板上的 `personal`。这是事实，客户端怎样对待（保存与否）由客户端自己决定，接口不作规定。
- `canWrite` = 具备写权限 ∧ 非只读 ∧ 非 `processOnlyWrites` ∧ 实体可写（有版本字段）。未声明的权限只在 `dev` 下算数（默认拒绝，10 §5）。
- `internal()`（只由系统身份运行，如 `SEC_BOOTSTRAP_ADMIN`）、`entryOnly()`（只经平台自己的入口，如 `SPONSOR_SIGN_IN`、`ADD/UPDATE/DELETE_ENTITY`）、
  `subProcessOnly()`（只作子流程，如 `FILE_ARCHIVE`）的流程不进目录、不作行操作，经流程接口调用即 403 `PROCESS_INTERNAL`（06 §8，D41）；权限照常检查。
- 流程输入 Schema（runtime `ProcessInputSchemas`，反射 record）：`String`/`UUID`/`Instant`/`LocalDate`/`BigDecimal`（`format: decimal`，以文本发送）/
  整数/布尔/枚举/列表/嵌套 record/`Map`/`Object`；Bean Validation 的 `@NotNull`/`@NotBlank`/`@NotEmpty` → `required`，`@Size`/`@Min`/`@Max`/
  `@Positive(OrZero)`/`@Email`/`@Pattern`（只收可移植的正则）→ 对应关键字；`@Sensitive` → `writeOnly` + `format: password`。
  描述不了的类型退化为任意 JSON，并由 `ProcessChecks` 给出 `PROCESS` 警告。

## 3. OpenAPI 与生成的类型

- runtime 引入 `springdoc-openapi-starter-webflux-api`（不带 UI）。平台默认属性（`JabizDefaultProperties`，最低优先级）：
  文档路径 `/api/meta/openapi`（位于 `/api/**` 下，**需要认证**；springdoc 默认的 `/v3/api-docs` 不开放）、启动时生成
  （生成过程扫描类路径，不能发生在事件循环上）、响应类型 `application/json`、按键排序。
- `OpenApiSnapshotIT`（app）取出文档、去掉 `servers`，与仓库中的 `frontend/openapi/openapi.json` 比较；不一致即失败。
  更新：`./gradlew :app:test --tests '*OpenApiSnapshotIT' -Dopenapi.update-snapshot=true`，再在 `frontend/` 下 `pnpm gen:api`，两者一起提交。
  `CI` 环境下快照缺失即失败。前端 CI 的 `pnpm check:api` 确认 `packages/client/src/api/schema.d.ts` 与快照一致。
- 以 `Map` 返回的接口（实体导出、历史、操作详情）在 OpenAPI 中是自由对象，前端在 `src/meta/types.ts` 中声明其形状。

## 4. 登录与令牌

- 登录 `POST /api/auth/login`；登出调用 `/api/auth/logout` 并清除本地会话。
- **会话按入口**（D43 第 1、2 条，16c-1）：每个前端有一个登录入口（`configureClient({ entry })`，缺省取构建变量 `VITE_JABIZ_ENTRY`，再缺省 `admin`），
  登录、刷新与 OIDC 的 `start` 都带 `entry`；`/api/auth/me` 的入口与配置的入口不符时清掉会话。同源的几个 SPA 因此各有各的会话。
- **访问令牌只在内存中**；**刷新令牌的键按入口分开**（`jabiz.session.<入口>.refresh`），存在哪里由入口的 `session.persistence` 决定
  （客户端启动时读 `GET /api/auth/entries/{name}` 的 `sessionPersistence`，没有该项即 `tab`；`admin` 不读，固定 `tab`）：
  `tab` 在 `sessionStorage`（刷新页面保持登录，关闭标签页即结束）；`device` 在 `localStorage`（关闭后再打开仍登录）。
  `admin` 入口、以及没有 Web Locks 的浏览器一律按 `tab`；启动时在 `localStorage` 中找到的令牌先照用，读到设置后再按设置搬到对应的存储。
  后台第一次启动时把旧键 `jabiz.refreshToken` 迁移为 `jabiz.session.admin.refresh`（一次）。
  收到 401 时用刷新令牌刷新一次（同一标签页的并发请求共享同一次刷新：刷新令牌只能用一次），成功后重发原请求；刷新被服务端拒绝时清除会话回到登录页，网络失败时保留会话以便重试。
  `device` 下多个标签页以 Web Locks（锁名 `jabiz.refresh.<入口>`）轮流刷新，取得锁之后才读存储中的令牌，所以别的标签页刚换新的令牌不会被再用一次（否则服务端视为重用而吊销整个令牌族）；
  `device` 的令牌另写一份到 IndexedDB（库 `jabiz-session`），刷新时在锁内从那里读、写完（事务提交）才释放锁（16c-2）：各标签页读 IndexedDB 的结果一致，
  而一个标签页看到的 `localStorage` 是浏览器稍后才从其他标签页同步过来的副本（Chromium 如此），刚轮到它时仍可能读到旧令牌；`localStorage` 中的副本只供同步的判断（有没有会话）。
  会话结束时 IndexedDB 中留下空值（墓碑），不会再退回到旧的 `localStorage` 副本；写入 IndexedDB 失败时删除该记录，读取退回 `localStorage`；
  没有 IndexedDB 的浏览器只用 `localStorage`；本人改密码随请求送出的刷新令牌也在锁内这样读；
  登出与在两种存储之间搬移令牌也在锁内；`tab` 的令牌是本标签页自己的，不取锁；浏览器拒绝锁（沙箱、不透明源）时不加锁执行。
  刷新限时 15 秒；只有服务端拒绝（400 / 401 / 403 / 422）才清除会话，5xx、429 与网络失败保留会话。清除会话时两种存储中该入口的键都删除。
  `device` 下一个标签页登出时其他标签页随之登出。`refreshSession({ force: true })` 不搭已在进行的刷新、另取新令牌（验证邮箱后令牌的 `email_verified` 才为真）。
  外观与界面语言是用户偏好，同源的各 SPA 有意共用。已知限制："复制标签页"会复制 `sessionStorage`，两个标签页之后各自刷新会触发重用吊销（`tab` 下原有问题）。
- 当前操作人与权限来自 `GET /api/auth/me`，不在前端解码令牌；`useAuth()` 另给出 `entry`、`email`、`emailVerified`。
- 二次验证（10 §9，D28）：登录响应为 `MFA_REQUIRED` 时，登录页转入输入验证码（或恢复码）的一步（`/api/auth/challenge/verify`）；
  为 `MFA_ENROLLMENT_REQUIRED` 时先绑定（二维码与密钥、确认码、只显示一次的恢复码），然后重新登录。挑战令牌只在页面状态中，不存储。
- 按操作要求二次验证（10 §10）：任何请求收到 403 且违规为 `MFA_REQUIRED` 时，API 客户端请外框弹出输入框（`StepUpProvider`，并发请求共用一次），
  `POST /api/auth/step-up` 成功后以新的访问令牌重发原请求；取消则把原 403 交给调用方。未绑定时提示先到"安全设置"绑定。
- 单点登录（10 §12）：登录页列出 `/api/auth/oidc/providers?entry=<入口>` 的提供方按钮（只有该入口有回调的，16c-2）；点击后以本前端的入口取得授权地址并整页跳转（登录后要回到的页面与绑定值记在
  `sessionStorage` 的 `jabiz.session.<入口>.oidcReturnTo` / `.oidcBinder`，只接受本站的路径，缺省由调用方给出：`takeReturnPath(fallback)`）；身份提供方回到 `/login/oidc`，该页把 state 与授权码交给服务端一次，结果与密码登录相同（需要第二步时回到登录页的验证码或绑定步骤）。
- 闲置锁定（10 §11）：外框按键盘、指针、滚动与触摸活动计时（`idleTimeoutSeconds` 来自 `/api/auth/me`），到时登出并回到登录页，提示原因、填好用户名（`sessionStorage`，只是便利）。
- 数据期限（10 §13.2）：`/api/auth/me` 的 `dataFrom` / `dataTo` 不为空时，页头显示期限标签（列表与报表只含该期间，由服务端过滤）。
- 所有请求带 `Accept-Language`（界面语言），服务端据此返回错误文案、标签与字典。


**原生外壳中的登录与安装提示**（17l，决策 D68）：`configureClient({ openAuthorization })` 把提供方的页面交给外壳在系统浏览器中打开（缺省由页面自己跳转），回调照旧是入口的
`login/oidc`（外壳以关联链接在同一个网页视图中打开，binder 不变）；`configureClient({ nativeShell })` 声明外壳，安装提示视同已安装、不出现（指南 `app-spa.md` 6a）。

## 5. 适配层

| 语义类型 | 输入控件 | 展示 | 列表筛选 |
|---|---|---|---|
| `text` | 文本框（`multiline` → 多行） | 原样 | 允许 `LIKE` → 包含；否则等于 |
| `monetary` / `numeric` | 数字框（文本模式，不取整，金额带币种后缀） | 按币种与小数位 / 精确小数 | 区间（`between` / `gte` / `lte`） |
| `temporal` | 日期时间（按应用区域的格式键入，ISO `YYYY-MM-DD HH:mm:ss` 也可；或从日历选择；无效的键入不提交） | 本地时间 | 时间区间 |
| `date` | 日期（按所选的那一天发送 `YYYY-MM-DD`，不经时区换算） | 日期（区域格式） | 日期区间（含两端） |
| `code` | 下拉（字典的启用项按顺序，否则固定值） | 字典标签 | 等于 |
| `bool` | 开关（新建时默认"否"） | 是 / 否 | 等于 |
| `version` | 整数 | 原样 | 区间 |
| `semanticIdentity` | 文本框 | 原样 | 等于 |
| `reference` | 可搜索下拉（目标实体声明了 `display` 且默认视图可读时，`lookup`；否则文本框） | 标签（`labels`，按页批量；取不到时主键） | 等于 |
| `custom`：`jabiz.file` | 上传按钮（`accept` 与大小提示来自导出的策略）+ 预览；移除即清空 | 图片缩略图（策略中最窄的合适变体；图片比它窄时服务端返回原件，14 §5）/ 下载按钮 | 不提供 |
| `jabiz.i18n-text` | 每种语言一个标签页（必填语言带标记，`requiredLanguages`）；`markdown` 附预览 | 按语言回退选择，回退时带 `lang` 属性；Markdown 不渲染原始 HTML | —（只有 `isNull`） |
| 其他 `custom` / `none` | JSON 文本 | JSON | 等于 |

- 列：列表视图的 `columns`（没有列表视图时取前 8 个非系统字段）；筛选、排序只对白名单字段开放，默认排序取 `defaultSort`。
  敏感字段从不出现在列、表单与回看中。
- 遮蔽字段（`masked`，10 §13.1）：列表、历史、审计中显示服务端给出的遮蔽形式；持有其权限者在列表单元格中有"显示"按钮
  （`POST /api/datasets/{id}/reveal`，服务端每次留记录），明文只留在该单元格的状态中，按时间点回看时不提供；
  筛选与排序只对持有权限者开放；表单中没有权限时只读（遮蔽形式因"只发送改变的字段"而不会被写回）。
- 表单：不提供系统维护、生成与敏感字段；不可变字段编辑时只读。新建发送全部填写的值，修改**只发送改变的字段**；清空的输入发送 `null`。
  日期时间控件只到毫秒，因此判断"是否改变"时时间按毫秒比较（未改动的微秒时间不会被截断后发送）。
- 文件（14 §5）：访问令牌只在内存中，`<img>` 不能带令牌，因此预览与下载都以带会话的 `fetch` 取得内容，经 `URL.createObjectURL`
  显示并在卸载时释放（后台 CSP 的 `img-src` 已允许 `blob:`）；上传以 `FormData` 发送。选择文件时的类型过滤与大小检查只省一次往返，
  以服务端按内容的判定为准。
  时态实体另有"生效时间"（允许预定或具备 `temporal.backdate` 时）与"原因"。
- 提交：`POST /api/datasets/{id}/commit`。后端返回的 400/422 违规回填到对应字段，与前端校验的错误显示在同一处（带 `data-rule-code`）；409 提示重新加载。

### 5.1 前后端校验一致【D15】

- 可导出的规则只有六种（`RANGE` `SCALE` `LENGTH` `PATTERN` `NOT_FUTURE` `REQUIRED`，core `RuleKinds`），导出其他种类即构建失败。
  推荐用 core `Rules` 工厂声明：同一组参数同时生成导出的 `RuleSpec` 与服务端判断，两者不会漂移。`PATTERN` 只允许 Java 与 JavaScript
  读法相同的写法（白名单：转义限于 `\d \w \b` 及其反义、`\n` 等控制字符、四位 `\u` 转义、转义的语法字符、字符类内的 `\-`、
  `\p{..}` 的 Unicode 一般类别；分组限于 `(?:` `(?=` `(?!`；拒绝占有量词、字符类交集与嵌套字符类。`\s` 不可移植：JavaScript 把所有 Unicode 空白都算在内）。
  前端遇到仍无法编译的正则时不报错，交由服务端判断。
- 前端 `validation.ts` 逐步复刻服务端的唯一校验路径（`FieldValueCoercer` → `EntityValidator`）：转换失败 `INVALID_VALUE` → 必填 `REQUIRED`
  （新建，或显式清空）→ 语义类型约束（`TOO_LONG` / `NUMERIC_PRECISION` / `MONETARY_SCALE` / `NOT_IN_DICTIONARY`，只报第一个）→ 各导出规则（声明顺序）。
  小数用 BigInt 精确计算（与 `BigDecimal` 的比较、`stripTrailingZeros`、精度同口径），时间按 ISO-8601（须带偏移）解析到纳秒。
- 文案：导出中的 `messages` 模板与服务端同源，前端填入同名占位参数（`{field}` 为字段标签）。
- **共享用例** `spec/validation-cases.json`：字段元数据 + 输入值 + 期望的错误码。core `ValidationCasesTest` 断言①文件中的字段元数据
  与 `MetaModelExporter` 的导出**完全一致**（`-Dvalidation-cases.update=true` 重写）②服务端得到期望的错误码；
  前端 `validation.cases.test.ts` 读同一文件断言得到**相同**的错误码。新增规则种类或语义约束时先加用例。
- `jabiz.i18n-text` 的转换与语义约束（`INVALID_VALUE`、`TOO_LONG`（带 `lang`）、`TRANSLATION_REQUIRED`）在前端复刻，并在共享用例中（16 §1.2）。
- 仅服务端的规则、其他 `Custom` 类型（其规范类型由服务端 SPI 决定，前端只检查必填）、实体级校验、状态机、唯一性等需要服务端状态的检查不在前端重复，服务端的回答照常显示。
  `NOT_FUTURE` 在前端按浏览器时钟判断，仅作提示。

## 6. 页面

| 路径 | 页面 |
|---|---|
| `/login` | 登录（可切换语言） |
| `/data` | 数据视图目录（`/api/meta/datasets`）：不配菜单也能进入任何可读视图 |
| `/data/:datasetId` | 通用列表：远程分页、筛选、排序；时态实体可选"时间点"（`asOf`）与"按当时所知"（`knownAt`），此时只读 |
| `/data/:datasetId/:id/history` | 历史：版本时间线（动作、生效 / 记录时间、操作人、操作、原因、改动字段的前后值、预定标记）；任意时间点回看并与当前对比；操作详情（`operation.read`）；撤销（`temporal.revert`，填原因） |
| `/tasks` | 我的待办（18 §5.3）：`Card` 列表，审批待办就地批准或驳回（`ApprovalPanel`：意见框加两个按钮，驳回必须填意见），其他待办链接到其页面；没有待办时为 `PageState` 的空状态；页头显示开放待办数 |
| `/reports`、`/reports/run?id=<模板>` | 报表（19 §3.3）：目录中声明了 `report` 的模板；参数表单、生效 / 记录时点、结果表格（分页、白名单内筛选与排序）、导出 Excel / PDF / CSV（19 §4） |
| `/reports/archive[?template=]` | 已签发的报表（19 §5.4）：按签发原样保存（PDF / Excel / CSV）、核对 |
| `/documents[?layout=&subject=]` | 已签发的单据（22 §6）：`DataTable`，下载存档的原件、核对（存档字节与数据）、发送（`Dialog`，地址用 `TagsInput`，单据中的地址预填，移除的可以一键加回）；展开行（`DataTable` 的展开按钮）列出发送记录（结果的 `Badge`，失败原因在 `Tooltip` 中）；有 `document.archive.read` 时在菜单中 |
| `/imports`、`/imports/run?id=<导入>` | 导入（20 §6）：上传文件 → 映射（CSV / Excel 版式调整、字段取自哪一列或常量、保存与载入映射、前 20 行）→ 参数（表单由参数 Schema 生成）→ 预览（全部行执行并回滚：数字、控制合计、全部问题、逐行状态）→ 说明与提交（有任何问题即不能提交；预览之后改了版式、映射或参数须重新预览，提交只发送预览过的内容；被拒的提交显示其报告） |
| `/imports/runs[?import=]` | 导入记录（20 §5）：结果、行数、重复、问题、说明；问题明细；报告保存为 PDF / Excel / CSV |
| `/audit[?entityType=&entityId=]` | 审计记录（21 §1.4，`audit.read`）：`Tabs` 两个页签，各是 `FilterBar` 加远程分页的 `DataTable`（每页缺省 50）；按实体、操作人、时间、流程、字段筛选，地址中的 `entityType` / `entityId` 等是筛选的初值；展开行看每个字段的前后值（敏感值为 `***`，遮蔽字段为其遮蔽形式）；按记录筛选时一并列出其审批。历史页与列表行有入口。"明文显示"页签列出 `sys_reveal_record`（10 §13.1） |
| `/access-review` | 访问审查（10 §13.3，`security.access-review.read`）：选期间（首日与末日两个 `DatePicker`，整日，结束为次日 0 时）、签发访问权限报表（`report.issue`，先经 `ConfirmDialog`，进入报表存档）、期间内的安全变更、职责分离冲突、签核（`security.access-review.sign`，在 `Dialog` 中填写意见（必填），二次验证由 step-up 处理）、已签核列表（三个表都是 `DataTable`） |
| `/security/sessions` | 会话（10 §15.9，`security.user.session.read`）：按用户名搜索用户（`SecUser` 默认视图的查询，需要 `security.user.read`），列出其在全部入口的有效会话（设备、入口、地址、最近使用、登录与到期时间）；持有 `security.user.session.revoke` 时可结束单个或全部会话，须填写原因，二次验证由 step-up 处理。用户列表上另有生成的行操作"结束会话"（`SEC_USER_SESSIONS_REVOKE`） |
| `/integrity` | 防篡改封存（21 §2.4，`integrity.read`）：最新块（`DescriptionList`，哈希带复制按钮，供系统外留存；密钥不同时提示）、立即校验（`integrity.verify`，即流程 `INTEGRITY_VERIFY`，之后刷新记录并打开其详情）、校验记录（`DataTable`）及其问题（详情在 `Sheet` 中，标题含 `#` 编号） |
| `/jobs` | 定时任务（11 §4、§4.2，`job.read`，D77）：任务、种类、计划与下次时刻、最近运行（结果、项数，运行中带标记）（`DataTable`）；运行记录与连续失败的项在 `Sheet` 中（发起人以 `UserName` 显示，计划运行显示"按计划"）；持有 `job.run` 时"补跑"对话框（`Select` 从 `rerunTimes` 选时刻，先选最近一次未全部成功的；原因必填），提交 `POST /api/jobs/{job}/runs` 后按请求轮询（`GET /api/jobs/{job}/runs?requestSeqId=`）直到其运行出现并提示结果，超过 5 分钟停止并提示稍后查看 |
| `/retention` | 保留与归档（21 §3–§4）：保留期报告（`retention.read`）、法律保全入口（生成的列表与 `LEGAL_HOLD_PLACE` / `RELEASE` 表单）、开放格式导出（`data.export`，react-hook-form：以 `Combobox` 逐个加入数据视图（至少一个）、时点 `DateTimePicker`、是否附报表 PDF（`Checkbox`，及签发日的起止），下载 ZIP） |
| `/mail/texts` | 邮件模版（18 §5.6，决策 D72，17zh-c；`mail.text.read`，菜单"邮件模版"）：`GET /api/mail/texts` 的每个模版一行（`DataTable`，窄屏为卡片）：显示名、类别、修改是否须审批，各语言状态的 `Badge`（缺省 / 已定制 / 待审批 / 已失效（按缺省发出）/ 未经审批（按缺省发出）/ 缺省已更新；"待审批"即有该（模版，语言）的提出中的受控变更，`targetKey` 为 `<模版> [<语言>]`，需 `approval.read`） |
| `/mail/texts/edit?template=&locale=` | 模版编辑器：按语言的 `Tabs`（各语言的草稿在页内保留，标"已修改"）；标题与正文、可用占位符（点一下插入到光标处）与必须保留的项（缺了标红并写"缺少"，只是提示，以服务端规则为准）、只能放在本站链接中的项；预览（`POST /api/mail/texts/preview`，停止输入 400 毫秒后，HTML 在 `sandbox=""` 的 `iframe` 的 `srcdoc` 中，另有纯文本与问题列表）；有 `mail.text.write` 时："发一封测试信给我"（`MAIL_TEXT_TEST_SEND`，草稿）、"恢复默认"（`ConfirmDialog`，`MAIL_TEXT_RESET`）、普通模版"保存"（`MAIL_TEXT_SAVE` 带 `baseVersionNo`；409 时说明有人改过并给"重新读取"；400 的 `violations` 显示在各字段下）、须审批的模版"提出修改"（`CONTROL_CHANGE_PROPOSE`，目标 `MailText`，原因必填，二次验证由 step-up 处理，另需 `control.propose`）；待审批的变更（提出人以 `UserName` 显示、原因、与当前生效内容的逐行对比、链到受控变更列表 `SysControlChange` 由另一位发布、本人可撤回）；历史（`MailText` 时态数据视图的版本：时间、修改人、类型与方式；打开一版与当前生效内容逐行对比，"以此版为草稿"） |
| `/mail/layout[?locale=]` | 邮件信纸（D72 第 6 条）：按语言的显示名、标志地址与替代文字、页脚（Markdown）；示例邮件的预览（`POST /api/mail/layouts/preview`，同样防抖、沙箱）、测试发送（`MAIL_LAYOUT_TEST_SEND`）、恢复默认（`ConfirmDialog`，`MAIL_LAYOUT_RESET`）；**只能"提出修改"**（受控变更 `MailLayout`），待审批的变更与历史、对比同模版编辑器 |
| `/login/oidc` | 身份提供方的回调（10 §12）：不需要已登录；显示身份提供方或服务端的拒绝 |
| `/auth/verify-email?entry=&token=` | 验证邮件的链接（10 §15.7）：不需要已登录；点击后才先问 `check`、再提交（可预占的账号要当前密码或新密码），成功后"继续"到入口的 `app-path`；链接无效时可输入邮箱重发（对任何邮箱同样回答），其他失败可重试 |
| `/auth/join?entry=&token=` | "你已有账号"邮件的链接（10 §15.7）：点击"继续"才提交（邮件扫描器打开链接不改变任何东西）；账号的邮箱从未验证时要求设置新密码 |
| `/auth/password-reset[?entry=&token=]` | 找回密码（10 §15.7）：无令牌时输入邮箱申请（对任何邮箱同样回答）；有令牌时设置新密码，完成后到入口的 `app-path` 登录。登录页有"忘记密码"链接。三个 `/auth/*` 页读出令牌后即从地址栏去掉它，打开期间不发送 referrer |
| `/account/security` | 安全设置：由各节组成，节的顺序由页面中的数组 `ACCOUNT_SECTIONS` 声明（每节一个 `<section aria-labelledby>` 加 `Card`，测试 id `account-section-<名>`）：两步验证（`@jabiz/ui` 的 `MfaSettings`，10 §9：状态、剩余恢复码数、未绑定时绑定，二维码用 `qrcode` 绘制在 canvas 上，另显示密钥；示范门户的账户页也用它）、改密码（`ChangePasswordForm`，10 §15.8）、本人当前入口的会话（`SessionList`，10 §15.9）、关联的外部账号（`LinkedIdentities`，10 §12，16f-1；只在后台入口提供了身份提供方时显示——与登录页同一个 `/api/auth/oidc/providers` 查询——节可声明 `shown`；关联完成后 OIDC 回调页经路由状态把结果带回本页）、邮件（`MailPreferences`，18 §5.6，16s：后台入口的可退订通知；邮件用界面语言，D99）；新的一节只需往数组里加一项；从页头用户菜单进入 |
| `/processes`、`/processes/:name/:version` | 流程目录与由输入 Schema 生成的表单（嵌套 record → 分组，record 列表 → 可增减的行）；每次打开表单生成一个 `Idempotency-Key`，成功后更换 |
| 浏览器中的整份列表（17w） | 数据目录、流程目录、导入目录、报表目录与最近的运行（导入记录、报表存档、单据）在浏览器中搜索（`ListSearch`：每个词都要出现，不分大小写与重音）与按列排序（`useLocalList`，按语言的排序规则、数字按大小，空值总在最后），再分页；服务端分页的列表（数据视图、报表）照旧由列表视图的 `sorts` / `filters` 决定 |

- 布局（`@jabiz/ui` 的侧栏外壳，15a）：服务端菜单（`SecMenu`，已按权限过滤、按语言命名）在前，其后是应用扩展的菜单项（第 9 节），再后是两个目录与"报表"（有报表时）；语言切换记在 `localStorage`（仅本机偏好）。
- 全部页面以 `@jabiz/ui` 构建（15b–15c），用 `AdminPage`（页头、唯一的 `<h1>`、面包屑：数据 › 实体（› 历史）、流程 › 流程名、报表 › 报表名、导入 › 导入名），
  随外观变化（15d 起不再有固定为亮色的区域，路由也不再带标记）。
  列表（`DatasetListPage`）：`DataTable` 远程分页（每页 10 / 20 / 50 / 100，缺省 20）、排序（列表视图的默认排序；只有白名单内、且遮蔽字段只对持有权限者可排序；
  每列先升序、再降序、再取消）与 `FilterBar`（白名单字段，按语义类型给文本、选项、数值 / 时间 / 日期区间；不含敏感字段，遮蔽字段只给持有权限者），
  新的查询或排序回到第 1 页；请求由 TanStack Query 发出，翻页时保留上一页；操作列固定在右侧。列与筛选由 `meta/dataColumns.tsx` 生成，单元格（`meta/cells.ts`
  的 `renderCell`：引用显示名、多语言回退、文件缩略图、遮蔽值"显示"）只有这一份。
  **卡片模式**（17zc）：`DataTable` 的列以 `meta.card` 标注在卡片上的位置（`title`、`subtitle`、`badge`、`actions`（缺省取 `pinned: 'right'` 的列）、`hidden`），其余列按"标签：值"排成 `DescriptionList`；
  有标注的表格给用户"表格 / 卡片"的切换（`SegmentedControl`），缺省窄于 `md` 为卡片、否则表格，选择按 `storageKey` 记在 `localStorage`（`jabiz.data-table.view.<键>`），也可受控（`view` / `onViewChange`）；
  卡片模式的排序是一个下拉（可排序的列 × 升 / 降，同一个 `sorting`），列头里的筛选控件只在表格里有，筛选照旧放 `FilterBar`；展开行、分页、加载、空与 `stale` 两种方式相同；`rowProps` 的属性同样加到卡片（`<li data-slot="data-table-card">`）上。
  `DatasetListPage` 给标注：显示字段（没有即第一列）为标题，编号列隐藏，操作列在卡片底部，`storageKey` 为数据视图编号。没有标注的表格照旧只有表格。
  报表（`ReportPage`）：参数由 `SchemaForm` 生成，模板接受请求时点时两个 `DateTimePicker` 放在表单的 `children` 中；结果与列表页同样是 `DataTable`（每页缺省 50）
  加 `FilterBar`，列与筛选同样由 `dataColumns` / `filterFields` 生成、请求同样由 `buildFilters` / `buildSorts` 按模板的白名单组成（金额右对齐、负数加括号）；
  导出是 `DropdownMenu`，签发先经 `ConfirmDialog`。导入向导（`ImportPage`）：`Steps` 标出当前步骤；上传是 `FileUpload` 的拖放区；版式用 `Combobox` / `DecimalInput` / `Switch`；
  每个字段的来源列是一个以"字段名 的来源列"命名的 `Combobox`；参数是隐藏了自身按钮的 `SchemaForm`（`id` + `hideSubmit`，由"预览"按钮或确认后的提交来提交）；
  预览与提交的报告用 `DescriptionList`（多列）、`SegmentedControl` 与 `DataTable`；提交先经 `ConfirmDialog`。导入记录的详情在 `Sheet` 中。
  表单（`EntityFormDrawer`）是右侧的模态 `Sheet`，值由 react-hook-form 保存（`toFormValue` 给出文本：时间为存储的 ISO 时刻、日期为 `YYYY-MM-DD`），
  校验仍只走 `meta/validation.ts`；字段的问题以 `aria-describedby` 关联到输入框。子实体在父实体的 `Sheet` 之上再开一个 `Sheet`。流程表单由 `SchemaForm`（react-hook-form）生成：
  前端只检查必填与 `pattern`（纯函数 `checkInputs`），数字输入以 JSON 数字发送，必填的布尔值默认"否"；历史页的时间点（`asOf` / `knownAt`）写在地址中。
- 实体上的操作（16 §3）：流程目录中 `actsOn` 指向该实体的流程，在列表行与详情中显示为按钮（`when` 只是显示提示）；打开的流程表单中主键已填且只读，
  输入只有主键时确认后直接执行。
- 详情（表单 `Sheet`）中的子实体列表（16 §4，每页 5 条）：由 `Reference` 与子实体默认视图的列表视图 `filters` 推导，新建时引用字段预填。
- `processOnly` 字段在表单中只读，新建与修改都不发送（16 §5）。
- 没有写权限时，行上的"查看"以只读方式打开详情（显示实体上的操作与子实体列表）。
- 按权限显示操作：新建 / 编辑 / 删除看 `canWrite`，历史看 `temporal && allowTimeTravel`，操作详情与撤销看当前操作人的权限。
- 行上只直接显示"编辑"（或"查看"）；其余（以该实体为对象的流程、历史、审计记录，最后是红色的删除）收在一个"更多操作"菜单中（`RowActions`，17s），
  一行的流程再多也只占一行；没有可做的就没有菜单。确认在菜单之外的对话框中，取消后焦点回到该行的菜单按钮（行已不在时回到表格）。详情中同一菜单的按钮写"操作"。
- 列表（数据视图的列表与详情中的子实体列表）的第一列是"ID"：每行一个复制按钮（`@jabiz/ui` 的 `CopyButton`，名称"复制 ID"），单击把该行的主键复制到剪贴板，
  悬停显示主键本身（`tooltip`）；不排序（17t）。

## 7. 构建与运行

- 开发：`frontend/` 下 `pnpm install && pnpm dev`（5173，`/api` 代理到 8080）。
- 打包：`./gradlew :app:bootJar` 经 node-gradle（pnpm）构建前端并打入 jar，后端同一端口提供页面与接口（`SpaFallbackFilter`）。
  构建由约定插件 `jabiz.boot-app` 完成（`jabizApp { spa("/", "../../frontend") }`，17 §3.1）；服务端给页面加内容安全策略（17 §3.2），
  端到端测试在任何 CSP 违规时失败。
- 子路径：`VITE_BASE=/admin/`（`src/base.ts` 校验并换算 React Router 的 `basename`，16 §6）；CI 检查以 `/admin/` 构建后的资源路径。
- 检查：`pnpm lint`、`pnpm typecheck`、`pnpm check:api`、`pnpm test`、`pnpm build`；端到端 `pnpm e2e`（见第 8 节）。
- 应用扩展（第 9 节）：`JABIZ_ADMIN_EXTENSION=<目录> pnpm build` 把它编入；`pnpm ext:check` 检查它（类型、lint、测试）。
- 应用自有的 SPA 与 PWA（第 12 节，17 §3.1、§4.1）：应用目录中的 pnpm 工程，用预设 `@jabiz/client/vite`；`jabizApp { spa(…, entry, pwa) }` 构建并打包，
  `pnpm app:check <目录>` 检查版本（Gradle 的 `spaCheck<名>`）。示范门户 `backend/app/portal/`。

## 8. 测试

- Vitest：适配层每个模块（`decimal`、`validation`、`kinds`、`listQuery`、`dataColumns`、`entityForm`、`processForm`、`history`、`problem`、`i18nText`）、
  共享校验用例、历史时间线组件；多语言控件、Markdown 预览（不渲染原始 HTML）、引用下拉、行操作按钮的显示条件（16 §8）。
- Playwright（`e2e/`，对运行中的 jar，`E2E_BASE_URL` 默认 `http://localhost:8080`，管理员 `E2E_ADMIN_USER` / `E2E_ADMIN_PASSWORD`，
  可用 `E2E_CHROMIUM` 指定已安装的 Chromium）：登录与失败、动态菜单与三种语言、只读用户看不到写操作；`Carrier` 列表（筛选、排序、区间）；
  表单新建 / 编辑 / 删除；六种非法输入的前端错误码与直接调用接口的错误码相同；历史时间线、回看、预定、操作详情、撤销；
  列表按时间点读取；另一个时态实体 `Price` 的历史；流程表单。每个测试使用自己的数据（表只增不删）。
- 示范实体 `Carrier`（app，时态，`V7__carrier.sql`）只有声明，前端没有它的专门代码；`CarrierIT` 断言经数据视图接口的写入只有 INSERT。
- 二次验证（阶段 14g-1）：`packages/client/src/api/stepUp.test.ts`（403 `MFA_REQUIRED` 时询问并以新令牌重发、其他 403 与取消原样返回）、`src/auth/StepUp.test.tsx`、
  `packages/client/src/auth/useIdleLock.test.tsx`、`packages/ui/src/auth/MfaEnrollment.test.tsx`、`src/pages/LoginPage.test.tsx`（含提供方按钮与单点登录后的第二步）、
  `src/pages/OidcCallbackPage.test.tsx`、`packages/client/src/auth/oidc.test.ts`（阶段 14g-2）；端到端 `e2e/mfa.spec.ts`
  （安全设置中绑定、改价时按要求输入验证码、用恢复码登录；CI 以 `JABIZ_SECURITY_MFA_ADMINISTRATION=false` 运行，共用的管理员没有二次验证；并以 `JABIZ_ADMIN_ROLES=*`、`JABIZ_PORTAL_SELF_REGISTRATION=false` 运行，测试以自己的角色登录后台）。
- 按权限显示明文、数据期限、访问审查（阶段 14g-3）：`src/meta/masked.test.ts`、`src/meta/dataColumns.test.ts`（遮蔽字段的筛选与排序只对持有权限者开放、"显示"按钮）、
  `src/meta/entityForm.test.ts`（没有权限时只读）、`src/components/MaskedValue.test.tsx`、`src/pages/AccessReviewPage.test.tsx`、`src/pages/AuditPage.test.tsx`（明文显示页签）。
- 语言与区域（第 10 节）：`packages/client/src/i18n/languages.test.ts`、`packages/client/src/meta/format.test.ts`、`scripts/app-settings.test.ts`；后端 `LanguageSubsetTest`、`LanguageSubsetIT`。
- 应用扩展（第 9 节）：`src/extension/registry.test.ts`（问题一次报告全部、平台路径、相对路径、菜单按权限过滤与空组、首页）；
  `scripts/extension-lint.test.ts`（深层引用、antd、`@jabiz/ui` / `@jabiz/client` 被拒绝，`@jabiz/admin/testing` 只在测试中；平台前端拒绝 antd，e2e 拒绝 `.ant-*` 选择器）；
  `src/lib/testing.test.ts`（`@jabiz/admin/testing` 即 `@jabiz/ui/testing` 的辅助函数，生产源码不以任何形式引用它）；`scripts/bundle-check.test.ts`（生产包中测试代码的标记）；示范扩展的页面测试（`backend/app/admin-extension/src/*.test.tsx`，含亮暗两种外观的 axe，经 `pnpm ext:test`）；
  端到端 `e2e/extension.spec.ts`（从菜单进入、读模板、执行流程；无权限用户看不到菜单项，直接打开时服务端返回 403）。

## 9. 应用扩展：应用自己的后台页面【D22】

应用有元数据表达不了的工作流时（例如多行分录的录入网格、对账），在自己的目录里写一个**扩展**，构建通用后台时编入。

```
<应用目录>/admin-extension/            （例：backend/app/admin-extension/、finance-web/）
  tsconfig.json                        {"extends": "<相对路径>/frontend/tsconfig.extension.json", "include": ["src"]}
  src/index.tsx                        export default defineExtension({ routes, menu, messages, home, brand })
  src/…Page.tsx、src/…test.tsx          页面与测试；只 import '@jabiz/admin'（测试另可 '@jabiz/admin/testing'）与平台前端已有的第三方包
```

| 项 | 规定 |
|---|---|
| 编入 | `jabizApp { spa("/", "../../frontend", extension = "admin-extension") }`：插件以 `JABIZ_ADMIN_EXTENSION` 构建；`vite.config.ts` 把 `virtual:jabiz-extension` 指向其 `src/index.tsx`（未指定时为空扩展 `src/extension/none.ts`），并以 `resolve.dedupe` 让扩展的第三方引用解析到平台前端的 `node_modules`（一份 React、一份 `@jabiz/ui`） |
| `routes` | 挂在已登录的外框（`@jabiz/ui` 的 `AppShell`）内，随外观变化；绝对路径、不重复，不能占用 `/`、`/login`、`/data…`、`/processes…`、`/tasks…`、`/access-review…`、`/security…`、`/auth…`、`/mail…` 等平台路径（`PLATFORM_PATHS`）；不能是 index 路由（用 `home`） |
| `menu` | 排在服务端菜单之后；`label` 是扩展文案的键；`permission` 只决定是否显示；子项全部不可见的分组不显示 |
| `messages` | 每种界面语言一份，放在 i18next 命名空间 `app`（`useTranslation(EXTENSION_NAMESPACE)`），不覆盖平台文案 |
| `home` | 登录后（没有要返回的页面时）、根路径与未知路径的落点；缺省 `/data` |
| `brand` | 应用的名称与标志（17v）：`name`（一个，或按语言；缺的语言用给出的第一个）、`logo`、`favicon`（扩展 import 的图片）。登录卡片、外框左上角、浏览器标签的标题与图标都用它；配色由扩展 import 的样式表覆盖主题 token（D34）。没有时为平台的名称 |
| 可用的平台内容 | 只有 `@jabiz/admin`（`frontend/src/lib/index.ts`）：`api` / `unwrap` / `ApiError`、`runQuery`（SQL 模板）、`runProcess`（流程，自动带幂等键）、`useAuth`、元数据 hooks、`EntityFormDrawer` 等通用组件、`UserName`（用户编号显示为名字，10 §14）、格式化函数；测试另有 `@jabiz/admin/testing`（`frontend/src/lib/testing.ts`，16w-1）：`expectAccessible(root?)` 与 `WCAG_TAGS`，即 `@jabiz/ui/testing` 的，亮暗两种外观过 axe（§11）。它同属 D22 的契约，只用于测试：带入 Vitest 与 vitest-axe，`@jabiz/admin` 与平台前端的生产源码都不引用它（`src/lib/testing.test.ts`），生产包里没有 |
| 检查 | 启动时 `checkedExtension` 一次报告全部问题并停止；`pnpm build` 先对扩展做类型检查；`pnpm ext:typecheck / ext:lint / ext:test / ext:check`（lint 另加规则：拒绝引用 `frontend/` 下的路径、`virtual:jabiz-extension` 与 antd / `@ant-design/*`（平台前端自己的 lint 用同一条，15d）；16w-1 起（W-7）拒绝 `@jabiz/ui`、`@jabiz/ui/*`、`@jabiz/client`、`@jabiz/client/*`（提示经 `@jabiz/admin`）与 `@jabiz/ui/testing`（提示 `@jabiz/admin/testing`），`@jabiz/admin/testing` 只许在测试（`*.test.*`、`*.spec.*` 与 `test/` 目录下的辅助文件）中——只拒绝 D22 本来就不允许的；规则对 `import()`、`require()`、`export … from` 与 `.js` / `.jsx` / `.mjs` / `.cjs` 文件同样适用。`ext:check` 另有 `bundle` 步骤：带扩展构建到临时目录，读回 `assets/*.js`，有 Vitest、`@vitest/*`、vitest-axe 或 axe-core 即失败；通用后台的每次构建由 Vite 插件 `noTestCodeInBundle`（`scripts/bundle-check.mjs`）同样检查）。菜单项的 `icon` 是 lucide 图标组件（`icon: Boxes`），菜单类型是平台的 `ShellMenuItem` |

- 扩展页面调用的仍是 `/api/**`：权限、数据视图范围与校验都在服务端，页面上的隐藏只是导航。
- 扩展不能自带依赖（没有自己的 `package.json`）；需要新的通用依赖时先加到平台前端。平台前端的依赖（含只在 `exports` 中声明类型的 `react-router`）
  由 `tsconfig.extension.json` 的 `paths` 解析，扩展的 `tsconfig.json` 只需 `extends` 与 `include`。`@jabiz/admin/testing` 也在其中（另有 `@jabiz/ui/testing`，
  只为它的传递引用）；`vite.config.ts` 的别名把 `@jabiz/admin/testing` 排在 `@jabiz/admin` 之前，Vitest 已由 `resolve.dedupe` 保证一份。
- 示范：`backend/app/admin-extension/`（"库存概览"：模板 `commerce.stock_availability` 与流程 `STOCK_RECEIVE`，菜单项需 `commerce.stock.read`；以 `react-router` 的 `Link` 链到入库记录的生成页面；
  15c-2 起全用 `@jabiz/ui`：`PageHeader`、入库表单为 react-hook-form 加 `Input` / `DecimalInput`（整数）、提示用 `notify`、表格为 `DataTable`）。
  操作步骤见 `docs/guide/admin-extension.md`。

## 10. 界面语言与区域【D22 第 7 条】

应用在 `jabizApp` 中声明，前后端取自同一处：

```kotlin
jabizApp {
    languages("en")      // 界面语言：平台语言 zh / ja / en 的子集，缺省全部
    region = "en-US"     // 日期、数字、金额按此区域显示；缺省为平台的中性格式
}
```

| 方面 | 做法 |
|---|---|
| 服务端 | 插件把语言写入 jar 中的 `META-INF/jabiz-app.properties`（`jabiz.i18n.languages`）；消息目录只含这些语言，文案完整性检查只要求这些语言；请求其他语言时以缺省语言回答。启动检查（类别 `I18N`）报告不是平台语言的代码、空列表、不在其中的 `jabiz.i18n.default-locale` |
| 前端 | 以 `VITE_JABIZ_LANGUAGES` / `VITE_JABIZ_REGION` 构建（构建时校验，`scripts/app-settings.ts`）；语言切换只列所选语言，只有一种时不显示；首次的语言、选择与账号的语言见下行（D99） |
| 区域 | `@jabiz/client` 的 `meta/format.ts`：时间 `formatDateTime`（`en-US`：`01/31/2026, 02:05:09 PM`；无区域：`2026-01-31 14:05:09`）、日期 `formatDate`、金额 `formatAmount(value, {scale, currency?, negative: 'minus' | 'parentheses'})`（精确的十进制文本、千分位、固定小数位；财务报表用括号表示负数）；列表与详情中的金额按区域格式化 |
| 内容语言 | 不变：多语言文本字段仍按平台的三种语言编辑（D20 第 3 条），字段声明自己的必填语言 |
| 选哪种语言 | D99：①URL 的 `ui`（邮件中进入前端的链接都带邮件的语言，18 §5.6；读后即从地址中去掉；应用的 `lang` 是内容语言，平台不读）算本人的选择；②否则这台浏览器记住的（`localStorage` 的 `jabiz.language`，来源 `jabiz.language.source`：`guess` / `choice` / `saved`）；③否则首次按 `GET /api/client/region` 的国家：中国 `zh`、日本 `ja`、其他与查不到 `en`（查到的记为 `guess`，查不到不记）。`languageReady()` 在问到时（至多 1.5 秒）完成，平台与应用的 `main.tsx` 在第一次渲染前等它 |
| 界面语言与邮件语言 | 同一个设定：账号的 `SecUser.locale`（18 §5.6，D99 取代 D49 第 3 条）。`changeLanguage` 在登录时即保存到账号；未登录时记为 `choice`，下一次登录或注册时保存（优先于账号已有的）；否则登录与恢复会话后显示账号的语言（`AuthProvider` 调用 `syncAccountLanguage()`），账号没有语言时保存当前显示的。`setMailLanguage` 设下的也成为界面语言。不再询问：`offerMailLanguage` / `mailLanguageOffer` 是线 1.3 内保留的空函数 |

扩展经 `@jabiz/admin` 使用 `formatAmount`、`formatDate`、`formatDateTime`、`enabledLanguages`。

## 11. 无障碍（WCAG 2.2 AA，阶段 14m）

通用后台以 WCAG 2.2 A / AA 为目标。自动检查找得到的部分由 e2e 守住，审计由使用方组织（自动检查约能发现审计问题的三分之一）。

| 方面 | 做法 |
|---|---|
| 自动检查 | `e2e/a11y.spec.ts`：`@axe-core/playwright` 以 `wcag2a`、`wcag2aa`、`wcag21a`、`wcag21aa`、`wcag22aa` 规则检查登录页（含必填提示与身份提供方的拒绝）、数据目录、列表（含删除确认与时间点的日历）、新建表单（含字典的选项、生效时间的日历）、引用的选择（展开的选项）、历史（含日历、操作详情、撤销对话框）、流程目录、流程表单（含必填的选择及其展开的选项）、待办、报表目录、报表（含导出菜单与签发确认）、报表存档、导入目录、导入向导（含映射步骤与展开的来源列选项）、导入记录（含详情 `Sheet`）、待办、审计、单据（含展开的发送记录与发送对话框）、访问审查（含签发确认与签核对话框）、封存（含校验详情的 `Sheet`）、保留、安全设置、会话；每页先等到其内容出现（不是加载或错误状态）再检查；任何违规即失败（列出规则与元素），不设排除项 |
| 对比度 | `@jabiz/ui` 的 `theme.css` 的语义 token：文字 token 在其所用的背景上 ≥ 4.5:1，输入框边框与焦点环 ≥ 3:1，亮、暗两种外观都如此（主色 `#0958d9` / `#69a7ff`、错误色 `#cf1322` / `#ff7875`、成功色 `#237804` / `#95de64`、警告色 `#874d00` / `#ffc53d`）；`theme.test.ts` 逐对检查。暗色控件的背景是半透明的输入色（输入框、文本框、选择框、标签输入为 `dark:bg-input/20`，选择框悬停 `/30`）：占位文字（暗色 `--muted-foreground` `#a8a8b0`，16v-1 由 `#a1a1aa` 调亮）在它混合到 background、card、popover 之上的颜色上，静止与悬停都 ≥ 4.5:1，`theme.test.ts` 按组件源码中的透明度计算（原来的 `#a1a1aa` 与 `/30`、`/50` 不通过） |
| 卡片列表（17zc） | `DataTable` 的卡片模式是以 `aria-label` 命名的 `<ul>`，每张卡一个 `<li>`；标签与值是 `<dl>`；展开按钮带名称与 `aria-expanded`；"表格 / 卡片"的切换是 `role="radiogroup"`（图标加文字，窄屏只读给屏幕阅读器）；排序下拉的每项说出列名与方向；`a11y.spec.ts` 以手机视口检查一个列表的卡片 |
| 名称与属性 | 有展开行的表格（审计、单据）用 `DataTable` 的 `renderExpanded`：展开按钮带"展开行 / 收起行"的名称与 `aria-expanded`；选择用 `Combobox`（`role="combobox"`，以 `<Label htmlFor>` 或 `aria-label` 命名，`aria-required` / `aria-invalid` 在触发按钮上）。e2e 按角色、名称或 `data-*` 找元素（`e2e/support.ts` 的 `dialog`、`dataRows`、`option`、`confirm`），按钮名称写精确的文字 |
| 扩展与应用 | 扩展的页面用 `@jabiz/ui`（经 `@jabiz/admin`），主题 token、外观与全局的 preflight 自动适用；扩展的测试经 `@jabiz/admin/testing` 用同一个 `expectAccessible`（16w-1，§9；不另做 Playwright 的版本）。检查的辅助函数由 `@jabiz/ui` 导出（16v-1）：组件与页面测试用 `@jabiz/ui/testing` 的 `expectAccessible(root?)`（Vitest，亮暗两种外观，jsdom 不算样式所以不查颜色对比度；不进入 `iframe` 的内容（axe 在 jsdom 中够不到框架，框架里显示的如邮件预览也不属于页面），框架元素本身（标题）照查，17zh-c），e2e 用 `@jabiz/ui/testing/playwright` 的 `expectAccessible(page, 名称, { expect })`（含颜色对比度，等动画结束后检查；`expect` 是调用方自己的，辅助函数不加载 `@playwright/test`）、`accessibilityViolations(page)`、`animationsSettled(page)` 与 `setAppearance(page, 外观)`；规则集（`WCAG_TAGS`）与上表相同，平台自己的测试也用它们；`@jabiz/client/vite` 的预设在 Vitest 中让 `vitest`、`vitest-axe` 都是 SPA 自己的副本 |

新增或修改页面时：在 `a11y.spec.ts` 中加上该页面；颜色用主题 token，不写死色值。

## 12. 前端包、外观与迁移【D34，阶段 15】

- **两个包**（源码形式，`exports` 指向 `src/index.ts`，不发布）：`@jabiz/client`（登录与令牌刷新、闲置锁定、step-up、API 客户端、
  `runQuery` / `runProcess`、i18n 初始化（各部分以 `addMessages(命名空间, …)` 加入文案）、金额 / 日期 / 数字格式化（`setAmountUnit(币种, 标签)` 让应用的账本币种显示为标签，如 JPY 显示为 "Kudos"；无币种的数字与其他币种不变）、`UserName`）；
  `@jabiz/ui`（shadcn 组件与组合组件 `DataTable`、`ConfirmDialog`、`notify`、`DatePicker` / `DateTimePicker`、`DecimalInput` / `MoneyInput`、
  `ThemeToggle`、`PageHeader`、`AppShell` / `ShellNav`（16zi 起 `ShellNav` 另可按 `groups` 分节：每节可有标题（带标题的节是有名称的 `group`），节与节之间一条分割线，空节不显示），15b-1 起另有 `Combobox`、`FilterBar`、`FileUpload`、`Timeline`、`DescriptionList`、`TagsInput`、
  `CopyButton`、`PageState`、`Spinner`，日期控件可键入并可限定范围；15c-1 起另有 `Steps`、`SegmentedControl`（shadcn 的 toggle-group 之上的单选组；圆角缺省为主题的 `lg`（轨道）与 `md`（选项）两级，应用可以变量 `--segmented-radius` / `--segmented-item-radius` 另给，主题把各级圆角都设为 0 的应用也能让它是圆的，17zz49）、
  17zz60 起另有 `QrCode`（只在浏览器中由值画出，白底黑码，亮暗相同；给出 `download` 文件名时可下载 1024px 的 PNG）、`FileUpload` 的拖放区（`variant="dropzone"`）、`PageState` 的空状态（`kind` 即 `data-state`）、`DescriptionList` 的多列与复制按钮；16n 起另有内容显示的 `MarkdownView`（`react-markdown`，`skipHtml`、不启用 `rehype-raw`：原始 HTML 一律不渲染，D20；样式为 `markdown.css`）与 `FilePreview`（以会话取文件内容（`@jabiz/client` 的 `fetchFileContent` / `fetchFileDownload`）：图片为缩略图、点击在 `Dialog` 中放大，其余为下载按钮，`blob:` 卸载时释放；`field` 只需 `image` 与 `variants`），以及其下的 `useFileUrl` / `downloadFile`，原在后台 `src/components`，`@jabiz/admin` 照旧以同名、同属性再导出；表单状态 react-hook-form 由该包再导出；文案命名空间 `ui`）。`@jabiz/admin` 在两者之上导出（第 9 节）。平台前端、两个包与扩展的 lint 都不允许 antd 与 `@ant-design/*`
  （同一条规则 `NO_ANT_DESIGN`）。shadcn 组件只在 `packages/ui` 中生成或修改。
- **外观**：`theme.css` 的语义 token（亮色在 `:root`，暗色在 `.dark`，挂在 `<html>`），对比度由 `theme.test.ts` 按 WCAG 2.2 AA 检查；
  亮 / 暗 / 跟随系统存于 `localStorage`（`jabiz.appearance`，不可用时跟随系统）。组件只用工具类与 token。
- **preflight 与外框**：`theme.css` 把 Tailwind 的 preflight 全局引入层 `base`（层顺序 `theme, base, components, utilities`，`src/index.css`），
  `body` 的背景与文字取 token，原生控件与滚动条随 `.dark` 变暗；应用自有 SPA 经同一 `theme.css` 也是全局 preflight。后台外壳的内容区是 `text-sm`（14px，
  与 antd 时期相同；登录、邮件链接页、门户与应用 SPA 仍是浏览器缺省的 16px）。渲染出的 Markdown（`.markdown-view`）的标题、列表、链接、代码与引用
  由 `@jabiz/ui` 的 `markdown.css`（层 `components`，只用 token）给出样式，不用 `@tailwindcss/typography`。侧栏收起时整体移出屏幕并设为 `inert`
  （缺省不收成图标条：服务端菜单没有图标；条目都有图标的应用可选 `collapsible="icon"`，§13）；窄屏上侧栏是抽屉，点链接后关闭。
- **迁移的历史**（15a–15d）：迁移期间 antd 页面与新组件共存，preflight 只作用于 `.jabiz-ui`（`UI_SCOPE`）之内，antd 的样式在 CSS 层 `antd` 中，
  antd 页面所在的内容区固定为亮色。15d 删除 antd、ProComponents、icons 与 React 19 补丁，preflight 改为全局，去掉层 `antd`、亮色固定与路由标记；
  `UI_SCOPE` 仍导出（D22 的约定），只是一个没有样式的类名，不再需要。
- **登录与账户的积木**（D43，16c-1）：`@jabiz/ui` 的 `src/auth/`，文案在命名空间 `auth`（三语，应用可用 `addMessages('auth', …)` 覆盖个别键），
  亮、暗两种外观都过 axe。积木中的每个密码栏右端有显示输入字符的切换按钮（`PasswordInput`，`AuthField` 的 `type="password"` 即用它；`aria-pressed`，
  名称"显示输入的字符"不含"密码"，按名称定位密码栏时不会同时命中；表单提交时恢复隐藏；17p）。`AuthFrame`（品牌与标题由属性给出，带语言与外观切换）、`SignInForm`（密码、二次验证码、
  绑定三步，身份提供方按钮，"忘记密码 / 注册"链接；403 `EMAIL_NOT_VERIFIED` 提示并可重发验证邮件，`SIGN_IN_REFUSED` 只给通用文案；
  17m：`emailLink` 在入口开启了 `email-link` 时把"以邮件链接登录"（`EmailLinkForm`，链接回到 `returnTo`）放在最上面、密码在"或用密码登录"之下，
  `userNameLabel="email"` 把名字一栏写作"邮箱"（服务端照旧接受用户名或邮箱）；17zf-b：`passkey` 在入口收通行密钥（`passkeys`）且浏览器能用时，
  在密码之上给"用通行密钥登录"，名字一栏 `autocomplete="username webauthn"` 并以浏览器的建议（conditional mediation）等待通行密钥（按钮或提交密码先停下它），
  二次验证码一步与绑定一步各有"改用通行密钥"；在微信、QQ 与安卓网页视图中只说"在浏览器打开"；`auth` 属性的 `signInWithPasskey` / `verifyWithPasskey` 可选；身份提供方始终在最后；17zz32：`flow="continue"` 在入口 `unifiedSignIn` 时只有邮箱与"继续"（寄链接后"请查收邮件"，同一步"改用密码"；本机上次用密码时直接到密码一步、可"改为寄链接"），见 10 §15.19）、
  `SignUpForm` + `SignUpSent`（邮箱、两次密码、显示名、邮件语言，应用的附加字段经 `extra` 插槽；202 后一律提示查收邮件并可重发）、
  `CompleteSignUp`（邮件链接开户前的"完成注册"：显示名、`note` 为条款说明、`extra` 插槽；`MailLinkPage` 的 `email-link` 页在 `check` 答 `signUp` 时显示，17zz32；应用要在这一步问自己的资料时以 `signUpForm(step)` / `signUpTitle` 代替它，名字只问一次，17zz46、决策 D91；入口开启 `sign-up-password` 时 `CompleteSignUp` 多一个新密码栏，`step.password` 为 `{ minLength }`、`step.complete(显示名, afterSignIn?, 密码)`，17zz66、决策 D101）、
  `MailLinkPage`（按路径末段分派到 `VerifyEmailPanel`、`JoinPanel`、`PasswordResetConfirm`，无令牌的 `password-reset` 为 `PasswordResetRequest`）、
  `MfaCodeStep`、`MfaEnrollment`、`MfaSettings`（本人的两步验证：状态与剩余恢复码数，未绑定时绑定；默认调用 `/api/auth/mfa*`，可经属性替换；`refreshKey` 改变即重读；15c-2，后台安全设置与示范门户共用）、`StepUpProvider`、
  `OidcButtons`（按提供方的 `kind` 画标志，Google 为品牌指南的四色"G"（D44），16f-1；Facebook 与 LINE 的标志与 `layout="icons"`（"其他方式登录"下的一排圆形图标按钮，`SignInForm` 的 `oidcLayout`）见 D61 第 5 条，16zk；`purpose="signUp"` 时写作"其他方式注册"，`SignUpForm` 的 `oidc` 把它放进注册卡片，`note` 是卡片底部的小字，17u）、`OidcCallback`（登录与本人关联共用：按
  `startIdentityLink` 记下的用途完成关联后调用 `onLinked`；403 `OIDC_ACCOUNT_EXISTS` 时说明用原方式登录后关联）、`LinkedIdentities`（本人的外部账号：列表、关联（需要时先问当前密码）、
  确认后解除；10 §12，16f-1）、`Passkeys`（本人的通行密钥：列表（添加与最近使用时间、"已同步"）、改名、确认后删除、添加（需要时先问当前密码，
  没有密码的用户改为寄确认邮件，链接打开 `MailLinkPage` 的 `passkey-confirm`）；入口不收通行密钥时不显示；`useEntryPasskeys()` 读入口是否收；`passkeyDeviceName()` 为新通行密钥取名；
  10 §15.16，17zf-b）、`StepUpProvider` 的对话框在用户有通行密钥时另给"使用通行密钥"、`ChangePasswordForm`（`POST /api/auth/account/password`，16m）、
  `SessionList`（本人当前入口的有效会话：设备、地址、最近使用与登录时间，本机标记；确认后结束单个会话（本机即退出登录）或"退出其他全部设备"，
  提示按 `effectiveWithinSeconds` 给出生效时间；16g，10 §15.9；另导出 `SessionDeviceIcon`、`sessionDeviceName`、`effectiveMinutes` 供应用自绘列表）、
  `MailPreferences`（本人的邮件：当前入口的每个可退订通知一个开关（`Switch` 加 `Label`，名称为服务端给出的显示名），其后"您关闭的其他邮件"（其他入口、用户关闭过的，可重新开启），一句"邮件使用你在这里使用的语言：…"（D99 起没有自己的语言选择，`loadLanguage` / `saveLanguage` 不再使用）；每次改动即时保存并以状态提示说明，失败时保持原值；读取失败时有"重试"；界面语言变化时重读显示名；默认调用下面的函数，可经属性替换；18 §5.6，16s，D49、D99）、
  `offerMailLanguage(lang)`（D99 起不做事，线 1.3 内保留；`notify` 的可选 `action` 与 `cancel` 按钮照旧）、
  `MailUnsubscribe`（退订链接的落地页：读出令牌，只 POST 一次 `/api/auth/mail/unsubscribe`，状态 `working` / `done` / `invalid` / `failed`（`data-testid="unsubscribe-state"` 的 `data-state`），说出哪一类、寄到哪个遮蔽的地址；`undo`（缺省开）以同一令牌 POST `/api/auth/mail/resubscribe`，状态 `restoring` / `restored` / `restoreExpired` / `restoreFailed`；`children` 加应用自己的内容，`render(result)` 由应用画整页（D92）；`brand`、`appearance`、`search` 同其他落地页；通用后台的 `/mail/unsubscribe` 与示范门户的 `/portal/mail/unsubscribe` 都是它；18 §5.6，16v-1，D52 第 3 条）、
  `VerifyEmailBanner`、`OfflineBanner`（离线时的提示；在线而服务不响应时整页显示一次"系统维护中"：`ServiceUnavailableNotice`，见下）。积木**不依赖路由**：导航经属性 `onNavigate(path)` / `hrefOf(path)` 与回调（`onSignedIn(path)` 等）交出，
  没有时为普通链接与整页跳转；邮件链接的入口与令牌从 `window.location` 读（有路由时传 `search`）。后台的登录页、OIDC 回调页、三个落地页与 step-up
  是这些积木外的 React Router 适配（`src/auth/routerNavigation.ts`），测试 id 与行为不变，后台不显示外观切换。
- **服务不响应时（17x）**：维护或重启期间，反向代理以自己的页面回答一切请求（502 / 503 / 504，非 JSON，带 `Retry-After`），在线时连不上同样算。
  `@jabiz/client` 的请求（`api`、`sessionFetch`）把这类回答记为"服务不可用"（`observedFetch`、`useServiceUnavailable`）；应用自己的 503（`PROCESS_BUSY`、
  `QUERY_TIMEOUT`，JSON）照常是错误。`ServiceUnavailableNotice`（`OfflineBanner` 在线时即显示它，通用后台的外壳另放一个）以不可关闭的警示对话框整页说一次，
  不在每个区块各报一次错；按 `Retry-After`（10–300 秒）以入口的说明（`/api/auth/entries/<入口>`）探测，也可"立即重试"；任一请求或探测得到回答即恢复，
  并让外围的 QueryClient 重新读取（`invalidateQueries`）。不自动刷新整页：正在填写的内容不丢。
- **`@jabiz/client` 的无界面函数**（D43，16c-1）：`configureClient({ entry })`、`entryInfo()`、`register()`、`requestPasswordReset()`、
  `confirmPasswordReset()`、`resendVerification()`、`changePassword()`、`listSessions()`、`revokeSession(id, current)`（结束本机会话时清空本地令牌）、`revokeOtherSessions()`、`startIdentityLink(provider, {currentPassword?}, returnTo)`、`finishIdentityLink()`、`listIdentities()`、`unlinkIdentity(id)`（16f-1）、`getMailPreferences()` / `setMailPreference(template, subscribed)`、`getMailLanguage()` / `setMailLanguage(locale | null)`、`onMailLanguageChange(listener)`、`mailLanguageOffer(lang)`（16s，D49）、`readMailLink()` / `useMailLink()`（读出入口与令牌，以 `replaceState` 去掉令牌，
  页面打开期间 `<meta name="referrer" content="no-referrer">`）、`isProblem(error, code)`、`useOnline()`；`createApiClient<Paths>()` 以应用自己快照生成的类型
  调用应用的接口，与 `api` 共用令牌、刷新与 step-up（流程与模板仍经 `runProcess` / `runQuery`）。
- **应用自有 SPA**（D34 第 5 条，D43）：以 `link:` 引用两个包，样式表 `@import '@jabiz/ui/theme.css'`（它 `@source` 了该包的源码）；
  `pnpm app:check <目录>` 比对 `react`、`react-dom`、`tailwindcss`、`@tanstack/react-query`、`i18next`、`react-i18next`、`vite`（以及使用两个包时其运行时依赖，
  逐项读自包的 `package.json`，16n 起含 `react-markdown`）的版本与平台前端一致，不一致即失败；16v-1 起 SPA 有 `@jabiz/ui` 的可选 peer `vitest`、`vitest-axe`、`@playwright/test`、`@axe-core/playwright`（测试辅助函数 `@jabiz/ui/testing`、`@jabiz/ui/testing/playwright` 所用）之一时，也须是平台的版本。应用 SPA 不引用 `@jabiz/admin`，后台与 SPA 共用的显示积木都在 `@jabiz/ui`。写法见指南 `docs/guide/app-spa.md`。
- **构建预设 `@jabiz/client/vite`**（16c-2，只在 Node 中运行，纯 JavaScript `vite.mjs` 加类型 `vite.d.mts`，任何 Node 版本都能从应用的 `vite.config.ts` 加载）：
  `jabizSpa({ pwa })` 取并校验构建变量（`VITE_BASE`、`VITE_JABIZ_ENTRY`、`VITE_JABIZ_PWA`、`VITE_JABIZ_SPA_PREFIXES`），设 `base`，以 `resolve.dedupe`
  统一 React、i18next、TanStack Query 的副本（Vitest 中另把平台前端的依赖交给 Vite、取其 ES 模块版本并指向 SPA 自己的副本：否则经 `link:` 的包会带来第二个 React）；
  `pwa = ON` 时生成 `manifest.webmanifest`（`id`、`start_url`、`scope` 为前缀，`display: standalone`；图标必须是 `public/` 中尺寸相符的 PNG，且有 192×192、512×512
  与 maskable 的，否则构建失败）、在页面中链接它，并以 Vite 自己的打包器（Vite 8 不再带 esbuild）把 `packages/client/src/pwa/sw.ts` 编译为经典脚本 `sw.js`，
  注入预缓存清单、缓存名与要放过的前缀；`REMOVE` 只生成注销自己的 `sw.js`。路由判断是纯函数 `swRoute`（`src/pwa/route.ts`），Service Worker 的逻辑在
  `src/pwa/worker.ts`，都有单元测试。
- **PWA 的注册与更新**：`registerServiceWorker()`（`@jabiz/client`，按构建的 `VITE_JABIZ_PWA`；以前缀为作用域、`updateViaCache: 'none'`）；新版本安装后等待，
  `useServiceWorkerUpdate()` 给出应用它的函数，`@jabiz/ui` 的 `PwaUpdatePrompt` 据此提示"有新版本"与"刷新"按钮：用户同意后才 `SKIP_WAITING`，
  控制者切换后重新加载，从不自动重新加载；首次安装不提示。`REMOVE` 时页面一侧也注销本 SPA 的注册并删除自己的缓存。
- **安装到主屏幕**（16zj）：浏览器不允许网页自己把图标放到主屏幕，只能由用户添加。`@jabiz/client` 的 `useInstallPrompt()` 给出这个浏览器的安装方式
  （纯函数 `installSituation`）：`prompt`（Chrome、Edge、Samsung 的 `beforeinstallprompt`：`registerServiceWorker` 一开始就以 `captureInstallPrompt()`
  接住并 `preventDefault`，不显示浏览器自己的横条；`install()` 弹出浏览器的确认框，只能用一次）、`ios`（iPhone、iPad 的 Safari 及 iOS 上的其他浏览器：
  只能从"分享"菜单手动添加；iPadOS 自称 Mac，以触屏区分）、`menu`（没有 `beforeinstallprompt` 的 Android 浏览器：浏览器菜单）、`in-app`（LINE、微信、QQ、微博、钉钉、支付宝、
  Instagram、Facebook 等 App 内置浏览器与 Android 的 WebView（`; wv)`）：不能安装，请在浏览器中打开）、`installed`（`display-mode: standalone` 或 Safari 的
  `navigator.standalone`）、`none`（电脑，或 Chrome、Samsung 这类会给出 `beforeinstallprompt` 的浏览器还没有给出）。HarmonyOS（`OpenHarmony`，不再自称 Android）按 Android 处理。
  **按浏览器的步骤**（17m）：`installBrowser`（纯函数）另给出 `InstallPrompt.browser`：`wechat`、`qq-app`（内置浏览器的"在浏览器打开"在右上角"···"里）、
  `huawei`、`xiaomi`、`qq`（QQ 浏览器）、`uc`、`firefox`（各自菜单中的"添加到桌面"），其余为 `other`（通用步骤）。国产手机多数默认不允许浏览器在桌面建快捷方式，
  所以除 Firefox 外的菜单步骤都提示在系统设置中开启浏览器的"桌面快捷方式"权限。
  `@jabiz/ui` 的 `PwaInstallBanner`（`appName`）据此显示不打断操作的提示与分步指引 `PwaInstallGuide`：iOS（`situation="ios"`，缺省："分享"按钮在新版 Safari 中可能在"…"里；
  主屏幕上的 App 与 Safari 的存储分开，须再登录一次）与 Android 浏览器的菜单（`situation="menu"`、`browser`，17m）；内置浏览器的提示以警示样式显示（那里别的都做不了）；用户关掉后 30 天内不再出现、关掉 3 次后不再出现（`snoozeDays`、`maxDismissals`，记在本浏览器的
  `localStorage`，按 SPA 前缀分开，存储不可用时下次照常出现）；`dismissible={false}` 用于作为安装入口的页面（账户页）：没有关闭按钮，已安装时说明已安装。
  何时显示由应用决定（不要放在首次访问或登录页：多半被直接关掉）。
- 对话框的高度（17zz19）：`DialogContent` 与 `AlertDialogContent` 缺省至多为视口高度减 2rem（`max-h-[calc(100dvh-2rem)]`），更长的内容在框内滚动（`overflow-y-auto`），按钮不会被挤出小屏幕（对话框是固定定位的，背后的页面不滚动）。要固定页脚的对话框传 `flex flex-col overflow-hidden`、把页头与页脚之间的部分设为 `min-h-0 overflow-y-auto`；调用者的 `max-h-*` 或 `overflow-*` 替换缺省值。应用不在各自的对话框上另加高度上限。端到端测试 `e2e/dialog-height.spec.ts` 在 320×420 的窗口中以两种外观检查长对话框的按钮能滚动到。

## 13. 应用框架与页面模板（阶段 17zj，QuizBuks 首次上线 P3）

`@jabiz/ui` 的可选能力，供应用自有 SPA 与通用后台使用；不设置即与以前完全相同（通用后台的整体布局不变）。依据 QuizBuks Q108 §3、§4、§6.1 第 5 条。

- **外壳 `AppShell`**：`collapsible="icon"` 时侧栏在宽屏上收成图标窄条（条目须有图标，名称为提示；带子项的分组在窄条中点击先展开侧栏），收起状态照旧记在本机
  （`localStorage` 的 `jabiz.sidebar`，不可用时照常工作）；缺省仍是 `offcanvas`（服务端菜单没有图标）。`create` 放在侧栏最上方，通常是 `GlobalCreate`
  （"＋ 新建"：应用给出条目（只给用户可新建的），链接或回调；没有条目即不显示；窄条中只剩加号）。`bottomBar` 只在窄屏（`< md`）显示，通常是 `BottomBar`；
  外壳为它在页面底部留出空间，并设 `--bottom-bar-offset` 让浮动按钮与表单页的保存条留在它之上。`routeKey`（路由的路径）改变时焦点移到新页面的标题
  （`PageHeader` 的 `<h1 tabIndex=-1>`，`data-slot="page-title"`），读屏软件随之读出新页；首次渲染不移动。
- **底部菜单 `BottomBar`**：应用给出项数（惯例 4 项 +"更多"，或 5 项、正中一项 `raised` 凸起），当前项 `aria-current="page"` 并加粗（不只靠颜色），可带徽标；
  `more` 给出完整菜单（通常与侧栏同一个 `ShellNav`），在自下而上的抽屉中打开，点其中的链接即关闭。它是有名称的 `navigation`，名称须与侧栏的不同（axe `landmark-unique`）。
- **页头 `PageHeader`**：新增 `icon`（区域的图标，装饰性，与菜单的图标相同）、`primaryAction`（主操作：宽屏上**紧跟在标题之后**，任何宽度下都在标题旁；
  窄屏上成为底部菜单之上的浮动按钮 `Fab`，只显示图标、以文字命名）、`tabs`（标题与说明之下，通常是 `PageTabs`）。`actions` 照旧在行的另一端；老写法不变。
  `PageAction` 是按钮（`onClick`）或链接（`href`，有路由时 `renderLink`）。
- **页内标签 `PageTabs`**：一个区域里的各页并排；每个标签是一个路由（链接，可直接打开、可加书签），当前项 `aria-current="page"`；放不下时横向滚动；
  方向键、Home、End 在标签之间移动；可带数字（徽标）：有数字的标签总是留出数字的位置（宽同 `99+`，以生成内容留出、不是标签的文字；`badge: null` 表示还没读到），数字出现、变化或归零时标签不变大小（17zz65）。以后的新功能加为区域里的标签，而不是新的菜单项（应用的规则）。
- **内容宽度**：主题 token `--content-max`（85rem，约 1360px：列表与详情）与 `--content-form-max`（60rem，约 960px：表单），居中；`--bottom-bar-height`（4rem）。
  应用可在自己的样式表中覆盖。`PageContent` 单独提供这种居中限宽。
- **三种页面模板**：
  - `ListPage`：页头 → 工具栏（`search`：搜索框（`type="search"`，有名称）；`chips`：状态的小标签（`SegmentedControl` 的单选组）；`toolbar`：其余放在末端）→ 列表
    （通常是 `DataTable`，其自身的"表格 / 卡片"切换见 §6 与 17zc）。模板只告诉应用选了什么，数据由应用读取。
  - `DetailPage`：页头 → 内容与"状态与下一步"栏（`aside`，有名称的 `complementary`）；宽屏上该栏固定在右侧（内容滚动时不动），窄屏上排在内容之前
    （在文档中也排在前面，读屏软件先读到它）。
  - `FormPage`：页头 → 单栏、限宽的表单（整页是一个 `<form>`，回车即保存）→ 底部固定的条：一句状态（`role="status"`："有未保存的修改" / "没有未保存的修改"）、
    "放弃"与"保存"（没有修改、正在保存或 `canSave` 为假时等待）。有未保存的修改时关闭、刷新或离开本站都先询问（`beforeunload`，`useUnsavedChanges`）；
    应用内的路由跳转由应用以其路由的拦截器配合 `dirty` 询问。
- **约束**：组件只用主题 token；亮暗两种外观都过 axe；标签、底部菜单、浮动按钮、新建菜单都能只用键盘操作；不做动画之外的动态效果（抽屉与菜单的动画随系统的"减少动态效果"）。
  菜单项照旧由应用按权限给出（界面隐藏，权限只由服务端判断）。
- **示范**：示范门户（`backend/app/portal`）用了全部：图标窄条的侧栏、"＋ 新建"（下单）、手机上的底部菜单与浮动按钮、`ListPage`（我的订单：搜索订单号、按状态筛选，
  "下单"在标题旁）、`FormPage`（下单）、`DetailPage`（账户：右侧是账户与邮箱的验证状态）。通用后台的"我的待办"改用 `ListPage`（搜索标题、审批 / 其他待办）。
- **测试**：`app-frame.test.tsx`（主按钮在标题旁、手机上的浮动按钮、链接形式、老写法不变、标签的键盘操作与徽标、新建菜单、图标窄条与记忆、底部菜单只在手机上、
  "更多"抽屉、路由改变时的焦点、三种模板），每例 `expectAccessible`（亮暗两种外观）；`theme.test.ts` 的布局 token；门户 `App.test.tsx`（列表模板的搜索与筛选、
  手机上的底部菜单、浮动按钮、账户的详情模板与焦点）；后台 `TasksPage.test.tsx`。

### 13.1 时间线式的外观（17zz30，QuizBuks Q113）

应用选用的外观，不设置即与以前完全相同（通用后台与示范门户不变）。依据 QuizBuks Q113（照 X 的布局与操作，数值为其在 x.com 实测的规格）。

- **底部菜单 `BottomBar` 的 `variant="icons"`**：只显示图标（26px），名称只给读屏（每项链接以名称命名，徽标的数也在名称中由应用给出）；条高 53px
  （token `--bottom-bar-icons-height`，3.3125rem）加安全区；当前项用 `activeIcon`（应用给出实心的图标）或加粗的笔画，`aria-current="page"` 照旧。
  `dim`（0–1，缺省 1）：整条（含背景）的不透明度，0.17 秒线性过渡；应用随滚动传入（Q113 §9.1a），条仍可点按。`raised` 与"更多"照常可用。缺省 `variant="labels"` 即以前的样子。
- **悬浮按钮 `Fab` 的 `variant="timeline"` 与 `dim`**（17zz31）：直径 56px 照旧，距屏幕右边与底部菜单各 20px（缺省 16px，变量 `--fab-inset`）；
  `dim` 与底部菜单的相同（整个按钮的不透明度，0.17 秒线性），应用随滚动与底部菜单一起传入，按钮仍可点按。`AppShell` 留给底部菜单的高度（`--bottom-bar-offset`：
  页面末尾的留白、悬浮按钮与表单页底部的操作栏都据此避开菜单）取自菜单本身：`variant="icons"` 的菜单是 53px 加 1px 上边线，其悬浮按钮同时取 20px；
  其他菜单仍是 `--bottom-bar-height`。不用 `AppShell` 的应用（自己的框架）给 `Fab` 传 `variant="timeline"`，并自己设置 `--bottom-bar-offset`。
- **页内标签 `PageTabs` 的 `indicator="label"`**：标签高 53px、文字 15px（当前项 700，其余 500 次要色）、当前项下方 4px 全圆角的指示条，宽度等于文字宽（至少 56px），
  强调色；`fill` 时各标签等分整行（标签少时），否则按内容宽度（左右 16px）横向滚动且不显示滚动条。缺省 `indicator="border"` 即以前的样子。
- **入口页的 `look="open"`**（`EntryLayoutSettings`，`EntryLayoutProvider` 给出）：不画卡片。手机：顶部是标志（`mark`）与标题居中，语言选择在右上；
  表单一列左右约 38px。宽屏（`lg`）：左侧一列（宽 384px，距左 36px）是 64px（字重 600）的品牌标题与表单，右侧是放大的 `mark`；页脚一行 11px 的链接居中。
  其中的按钮为胶囊（主按钮近黑实心 46px，第三方与其他方式描边 46px、不填充，亮暗两种外观都透出页面底色、悬停才着色（17zz49；`Button` 以 `data-variant` 标出样式）），分隔为细线中的"或"，输入框为 `FloatingInput`（高 62px、圆角 6px，标签在框内：
  空时 17px，聚焦或有值时 12px 移到上方；聚焦时 2px 强调色边框；可带右侧按钮，如显示密码）。提示区、另一方入口、页脚链接、亮暗、429 的等待、第二步的返回地址等
  全部照旧（模板只管排列的原则不变）。缺省 `look="card"` 即以前的样子。
  登录第一步的标题缺省只给读屏（品牌标题已经说明是哪里）；`SignInForm` 的 `showTitle` 让它显示出来（31px、字重 800，在品牌标题之下），
  `flow="continue"` 时标题为"登录或注册"，下面再加一行说明（"输入邮箱以登录，或创建账号"，次要色），让人看得出这一页既是登录也是注册（17zz33）。
  有页内标签（`tabs`）时标签已经说明，`showTitle` 不起作用。
  `fieldLabels: 'above'`（`EntryLayoutSettings`，只对 `look="open"`；缺省 `inside`）：入口页的字段（`AuthField`）把标签画在框上方（14px、字重 700），框高 48px，不用框内标签（17zz35）。
- **"继续"的第二步**（`SignInForm` 的 `flow="continue"`，17zz35）：
  寄出一步是 `continue.sentLead`、粗体的地址独占一行、`continue.sentNext` 三段，按钮依次（都占满一行）"打开邮箱"（`mailbox`：缺省 `mailboxUrl` 按域名给出常见网页邮箱的收件箱，
  不认识的域名不显示；`false` 关掉；函数由应用给出；新标签页打开，地址只在本机拼出）、"改用密码登录"（只有文字，不带图标，17zz49）、"重新发送"（每次寄出后本机倒数 `resendAfter` 秒，缺省 60，0 即不倒数；
  与 429 的 `Retry-After` 取较长者）、"换一个邮箱"，最下方一行 `continue.checkSpam`（覆盖为空即不显示）。
  密码一步：地址与"换一个邮箱"在一个细边框的行里（标题下、密码框上）；"登录"、"忘记密码"、"改用邮件链接登录"都占满一行；401 `LOGIN_FAILED` 作为密码框的错误显示在框下、
  "登录"上方（`continue.passwordWrong`，各种原因同一句），其他失败照旧在上方。
  `below` 可以是函数 `(step: 'start' | 'sent' | 'password') => ReactNode`，按步给出不同的说明（给节点时各步相同）。
- **邮件链接页**（17zz35）：统一入口的加入链接（`check` 答 `join`）在 `email-link` 页显示 `emailLink.joinTitle`、`emailLink.joinHint`、`emailLink.joinNote`、"继续"与"用别的邮箱"
  （到 `signInPath`，没有则到入口的 `app-path`）；`JoinPanel` 同样有"用别的邮箱"。`PasskeyConfirmPanel` 在可添加时另有次要的第二段 `passkeys.confirmPageDetail`、
  一整行"以后在……里管理"（`MailLinkPageBase.passkeysPath`，不给即没有）与页底 `passkeys.confirmPageNotYou`。
- **只开邮件链接的入口**（17zz53，决策 D95）：`email-link` 页在开启 `email-link` 的每个入口上载入时调用 `check`；没有"继续"的入口只显示请求的时刻与浏览器
  （`emailLink.requestedFrom` / `requestedAt`，在 `emailLink.signInHint` 之上），不显示地址、不问显示名；用不了的链接载入时即显示"不能用了"。
- **`FloatingInput`**（`@jabiz/ui`）：上述的框内标签输入框；`<label>` 包住输入框，名称即标签文字，错误时 `aria-invalid` 与说明照旧。
- **测试**：`bottom-bar.test.tsx`（只有图标、名称、实心当前项、`dim` 的不透明度与仍可点按、"更多"）、`page-action.test.tsx`（`Fab` 的 20px、`dim`、缺省不变）、
  `app-frame.test.tsx`（`AppShell` 按菜单的版式设置留给它的高度）、门户 e2e（`?look=open` 的手机：菜单 53px、按钮距右边与菜单各 20px、页面末尾的留白）、`page-tabs.test.tsx`（指示条与文字同宽、至少 56px、等分、键盘）、
  `entry-open.test.tsx`（`look="open"`：无卡片、品牌标题与标志、登录第一步的标题只给读屏、`showTitle` 时显示标题（`continue` 时另有说明）、胶囊按钮与框内标签、所有槽位仍在；`FloatingInput` 的聚焦与错误）；每例亮暗两种外观过 axe。
- **示范**：示范门户的一个开关（`?look=open`）显示开放式入口页、只有图标的底部菜单与 20px 的悬浮按钮；通用后台不变。

## 14. 入口页模板（17zk，QuizBuks 首次上线 P4）

登录、注册、第二步（验证码、通行密钥、开启二次验证）、注册后的"请查收邮件"、找回密码、第三方登录的回调页、全部邮件链接页（`MailLinkPage` 的各种、链接登录、删除账号、
确认通行密钥）与退订页用同一个模板 `EntryLayout`（`@jabiz/ui`）。`AuthFrame` 就是它，原有的属性（`brand`、`title`、`testId`、`appearance`、`footer`、`className`）含义不变。
**原则：模板只管排列，不删、不简化任何现有行为**；认证流程与接口一处不改（需求方选方案 A，原型的 132 条清单逐条有位置）。

- **槽位**（自上而下）：
  - **提示区**（与顶栏同在页面的 `banner` 地标中）：测试系统的标志不在这里：它是页面一角的角标（`EnvironmentBadge`，17zz27，17 §3.2），不占提示区；应用给出的 `notices`（`EntryNotice`：`key`、`content`、一行的 `summary`、`active`）。手机上（`< md`）
    只展开第一条 `active` 的，其余 `active` 的收成一行（`<details>`，点开即看全文）；宽屏全部展开；没有一条 `active` 时不占位置。`useEntryNotices()` 给出平台的两条：离线（服务不答是页面上的对话框，不占位置）
    与新版本（PWA）。内置浏览器提示等由应用加入。
  - **顶栏**：左边品牌（`brand`，页面的 `h1`，长名字换行），右边语言选择（多于一种语言时；从原来卡片下方移来，建议⑤）。
  - **左栏**（`intro`：一句话 `sentence`、要点 `points`、应用自己的一块 `aside`（17zz39）、示意图 `illustration`，文字由应用以自己的三语消息给出；建议②）：宽屏（`lg`）在表单左侧；
    手机上只剩一行（那句话，截断），表单仍在第一屏。没有 `intro` 时卡片单独居中（通用后台照旧）。
  - **表单卡片**：标题（`h2`）或标签（内容自带标题时 `ownHeading`）；内容；`below`（表单下的说明，如发起方的"已经在答题？"）。`className` 照旧加在 `<main>` 上。
  - **另一方入口**（`otherEntry`：`text`、`href`、`link`，文字来自应用的消息，不写死"后台"之类；建议①、缺口 7）：只在登录与注册表单下显示（`showOtherEntry`），整页载入。
  - **页脚**：`links`（帮助、条款、隐私，`EntryLink`；缺口 8）、亮暗切换（`appearance=false` 时不显示：通用后台）、`footer`（构建号，`data-testid="auth-footer"`）。
- **`EntryLayoutProvider`**：一个前端的入口页共用的设置（品牌、左栏、提示、页脚链接、另一方入口、页脚小字、亮暗）只设一次；平台的积木都从这里取，页面自己的属性优先。
- **登录与注册同一页**（建议④）：`SignInForm` / `SignUpForm` 的 `tabs`（另给 `signUpPath` / `signInPath`）把"注册账号""已有账号？登录"换成两个标签。
  标签是各自路径的链接（`aria-current="page"`），旧的 `/signup` 地址照常有效，切换时带上查询参数（`?next=`、`?src=`、`?ref=`）。入口不允许自助注册时（通用后台）没有标签。
- **登录方式的顺序**（建议③）：`SignInForm` 的 `order`（数组，或按界面语言给出的函数）：`emailLink`（邮件链接的表单）、`emailLinkButton`（同一表单收在按钮后，
  放进"其他方式"）、`passkey`、`providers`、`password`。没列的方式按以前的顺序（邮件链接、通行密钥、密码、第三方）接在后面：入口提供的方式一个不丢，密码总在。
  不给即以前的顺序。"或用密码登录"出现在密码之前有通行密钥以外的方式时；第三方排在最前时不加分隔线（成为有名称的组）。
  `oidcLayout="responsive"`：手机上一排圆图标，宽屏整行按钮。示例：学者中文 `['emailLink','providers','passkey','password']`、日英
  `['providers','emailLinkButton','passkey','password']`（缺口 1：日英也能用邮件链接）；发起方 `['passkey','providers','password']`；通用后台通行密钥与密码（缺省顺序）。
- **请求太多（429）**（缺口 5）：`ApiError.retryAfter`（`Retry-After` 只认非负整数秒或 IMF-fixdate，至多 1 小时，其余不算，`@jabiz/client`）；`useRetryWait()` 倒计时。登录（密码与通行密钥按钮）、注册、
  邮件链接、找回密码的按钮在等待期间停用并显示"N 秒后可以再试"（`common.retryIn`）；提示是服务器的原文，答复没有说明时是各表单原来的通用失败文字（不显示 "HTTP 429"），
  等待结束即与按钮一起撤下；第三方按钮同样停用（`oidc-wait`）。
- **第二步的挑战过期**（D103，17zz69）：`SignInStep` 带挑战的到期时间（`expiresAt`，即 `challengeExpiresAt`）与收到的时刻（`receivedAt`）；`SignInForm` 以属性 `now`
  （缺省 `Date.now`）每秒、页面回到前台时与提交前检查，到期或服务器答 401 `CHALLENGE_EXPIRED` 时把验证码或绑定一步（连同二维码）换成一句说明（`login.expiredMinutes`，
  时长未知时 `login.expired`）与主按钮"重新登录"（`challenge-sign-in-again`，回到密码一步，用户名保留、密码清空），标题不变。收到时已过期（设备时钟快）即只按服务器的答复。
- **登录中直接加入**（D104，17zz70）：登录或第二步答 401 `JOIN_AVAILABLE` 时（`joinOffer(错误)` 取出挑战），`SignInForm` 在同一个框架中、以自己的标题（属性 `joinTitle`，缺省 `login.joinTitle`，D105）把表单换成一句话
  （属性 `joinOffer`，缺省 `login.joinOffer`）、主按钮"加入并登录"（`login.joinSubmit`，调用 `AuthState.joinAndSignIn`）与"返回登录"（`join-back`，回到密码一步，用户名保留、密码清空）；
  加入的答复要求绑定第二因素时接着绑定；挑战到期同上一条。会话没有 `joinAndSignIn`（自带 `auth` 的调用者）时照旧显示拒绝。
- **第二步保留返回地址**（缺口 2）：`OidcCallback` 在转到登录页之前以 `keepSignInStep(步骤, 返回地址)` 把两者记在本标签页（`sessionStorage`，按入口，至多 5 分钟，
  即服务器 `jabiz.security.mfa.challenge-ttl` 的缺省值）；照旧交给登录页的 `initialStep`（内存中）优先，存储只是刷新后的后备。`SignInForm` 的 `resumeStep`（缺省关，前端自己开启：
  示范门户开，通用后台不开）在没有 `initialStep`、也不是闲置退出后的页面时接着这一步，登录后去记下的地址；登录成功或返回密码步骤即忘掉（`forgetSignInStep`）；
  接着的挑战服务器已不接受（401，过期）时丢掉它，回到密码步骤并显示服务器的原文。
- **回调页**（缺口 4）：`OidcCallback` 在模板中（品牌、语言、环境横条），新增 `brand`、`appearance`；关联账号的失败照旧是带警告图标的 `PageState`，其标题是卡片唯一的 `h2`；
  处理中的标题为"正在登录…"（17zz36，此前为"登录"），关联账号时为中性的"加载中"；登录的失败见下"找回与链接的页面"。
- **找回与链接的页面（17zz36，D86；QuizBuks ㉞e ㉞f ㉟m ㉟e ㉟f ㉟k ㉟l ㉙b）**：
  - `PasswordResetRequest`：标题"找回密码"，按钮"寄重设链接"与描边的"想起来了，回去登录"；`initialEmail`（本人设第一个密码时给自己的地址）；没给时取登录页"忘记密码"
    以 `keepResetAddress` 交来的地址（本标签页 `sessionStorage`、按入口、`takeResetAddress` 读一次即删，不进地址栏）；`below` 是页底的说明（缺省"用邮件链接……设第一个密码"，`null` 不显示）。
    寄出后：标题"去邮箱点重设链接"，"如果 **地址** 有账号……"（地址在两段消息之间加粗，消息里不放标记）、有效期（入口的 `passwordResetTtlSeconds`）、"打开邮箱"、"回到登录"、垃圾邮件提示。
  - `MailSent`（内部）：寄出页的共同部分（状态、"打开邮箱"、其他按钮、垃圾邮件提示），"继续"的寄出步、重设链接寄出、`EmailLinkPanel` 的重寄与 `OidcCallback` 的寄出共用。
  - `PasswordResetConfirm`：打开即以 `checkPasswordReset` 问链接的地址（不用掉），标题"设新密码"、地址、"新密码"下有提示"至少 N 个字"（`AuthField` 的 `hint`，入口的 `passwordMinLength`）、
    "再输一次"，页底"设好后，这个账号在其他设备上的登录都会退出"；链接无效时立即显示，不等提交。设好后照旧去登录（不自动登录）。
  - `EmailLinkPanel`：询问期间是灰色占位（不显示"加载中"）；就绪时显示链接的地址与"登录"（仍要点一下）；失效时标题"这个链接用不了了"、有效期、已预填地址（`problemEmail`）的
    `EmailLinkForm`（"重新发送登录链接"，寄出后是 `MailSent`）、"用别的方式登录"与页底"在另一台设备上已经点过的……"。
  - `OidcCallback`：等待时标题"正在登录…"与灰色占位，不转圈；`OIDC_ACCOUNT_EXISTS` 是单独一页（"这个邮箱已经有账号"、地址、"给 地址 发登录链接"、"回到登录"）；
    其他失败与在提供方那边的取消是"没能用 {提供方} 登录"（固定原因、"再试一次"、"用邮箱登录"），提供方名由 `pendingProvider()` 与入口的提供方列表得出；关联账号的失败照旧。
    新属性 `pendingProvider`、`providers`、`start`、`requestLink`、`mailbox`（测试与应用替换用）。
    寄出的登录链接的 `to` 是 `hrefOf(记下的返回路径)`（入口的 `app-path` 之内，服务器只收这样的路径；17zz64），记下的返回路径只取一次、重寄与"再试一次"沿用它；
    `start` 照旧收路由的路径（只记在本标签页，`onSignedIn` 按它导航）。
  - `SignInForm` 的 `above`（第一步表单上方、标题之下的应用内容：口号、从别处带来的卡片）与 `fieldHint`（`continue` 中地址框与"继续"之间的说明句）；缺省都没有（QuizBuks ㉞ ㉞b）。
  - `ChangePasswordForm`：会话的 `passwordSet` 为假时（`useAuth().passwordSet`，或属性 `passwordSet`）不问当前密码，改为一行"还没设过 · 设一个密码"：有 `setPasswordPath` 时带上本人地址去那一页，否则就地寄链接。
    `layout="row"` 时是账户列表中普通的一行（左"密码"、右"还没设过 · 设一个密码"与 ›，无框、无说明，QuizBuks ㉙b）；应用也可以只读 `useAuth().passwordSet` 自己画行，链接到自己的找回页前以 `keepResetAddress(本人地址)` 交出地址。
  - `EmailLinkPanel` 就绪时显示了地址，就不再显示"以此邮箱所有者的身份继续登录"（没有地址时照旧）。
- **邮件链接页**：`MAIL_LINK_PAGES` 列出 `MailLinkPage` 的全部页面供前端挂载（缺口 3）；"确认通行密钥"未登录时给出登录链接（`signInPath`，否则入口的前端；缺口 10）。
- **内置浏览器提示**（缺口 11）：`PwaInstallBanner` 在其他 App 的浏览器中（`in-app`）的关闭另记在 `rememberAs` + `.in-app`，不用掉安装提示的次数；
  新键还没有记录时从原来合记的记录照搬一次（`keepInstallDismissals`），已永久关掉的提示不再出现。
- **示范**：通用后台（单栏、无亮暗、构建号、回调页带品牌）；示范门户用 `EntryLayoutProvider`（三语的左栏、`useEntryNotices`）、登录与注册两个标签、注册页的第三方与条款说明、
  已登录时 `/signup` 与 `/password-reset` 转到订单（缺口 9）、第二步照旧在内存中交给登录页并开启 `resumeStep`。
- **QuizBuks 的应用**（在自己的分支上）：以 `EntryLayoutProvider` 给出品牌、左栏三语文案与示意图、提示（含内置浏览器提示）、页脚的帮助 / 条款 / 隐私、
  `otherEntry`（学者 ↔ 发起方）；`SignInForm` 的 `order`、`tabs`、`below`（发起方的说明）、`oidcLayout="responsive"`；`/signup` 路由到注册标签并保留 `?src=` / `?ref=`；
  需要刷新后接着第二步时开启 `resumeStep`；挂上缺少的邮件链接页（发起方开启删除账号前须挂 `account-deletion`）；发起方的公开框架补上环境横条（缺口 6，与模板无关）。
- **测试**：`entry.test.tsx`（槽位、手机与宽屏的类、提示的收起、提供者的设置、标签与查询参数、按语言的顺序、方式不丢、429 的倒计时与停用（登录、注册、邮件链接、
  找回密码、第三方）、第二步的返回地址与刷新、回调页在模板中、确认通行密钥的登录链接、内置浏览器提示分开计数），每例 `expectAccessible`（亮暗）；
  `problem.test.ts`（`Retry-After`）、`signInStep.test.ts`；原有的 `blocks.test.tsx` 等照旧通过；门户 `App.test.tsx`（模板、标签、条款说明、已登录转走）；后台的回调页与确认通行密钥。

### 14.1 品牌栏样式 `look="panel"`（17zz39，QuizBuks Q119h）

- **排列**：宽屏左边一栏整高（`flex 1 1 520px`），自上而下是品牌（一行）、`intro.sentence`（页面的 `h1`，40px）、`points`、`intro.aside`（应用自己的一块，如"成为发起方要四步"）、
  `illustration`，栏底是另一方入口（`showOtherEntry` 时）；右边一栏是提示区、右上的语言、居中的卡片（至多 420px，圆角 16px：`tabs` 或标题、表单、`below` 为卡内浅底的说明）、
  卡下居中的页脚（`links`、亮暗切换（`appearance=false` 时没有）、`footer`）。没有 `intro` 时品牌就是 `h1`。
- **手机**：品牌栏缩为顶部一条（品牌与那句话），要点与应用的一块不显示，表单仍在第一屏；另一方入口移到卡下。`phonePoints`（17zz43）时条中也列出要点（15px），应用的一块与插图仍不显示。
- **颜色**：品牌栏取 `--entry-panel` 与 `--entry-panel-foreground`（应用的主题给出，亮暗各一），未设时为 `--primary` / `--primary-foreground`。`alertTone="warning"`（17zz43）时 `alert` 标题图标取 `--entry-warn` / `--entry-warn-foreground`（同样亮暗各一），未设时底为 `--warning` 的 12% 色调、字为 `--warning`。
- **表单**：字段与 `card` 相同（图标与框内的提示文字，不用 `FloatingInput`）；`fieldLabels="above"`（17zz42）时标签写在框上方、框高 44px、圆角 10px、不带图标；卡内整行的按钮至少 44px、胶囊；登录与注册的标签为胶囊，当前项加粗。
- **语言**：`languageChoice: 'links'`（各样式都可用）把语言并排写出（`role="group"`，每种语言一个按钮、`lang`、当前的 `aria-pressed`），缺省 `select` 照旧。
- 槽位、行为与 `card` 相同（模板只管排列的原则不变）；缺省仍是 `card`。

### 14.2 各块的可选项（17zz39，QuizBuks Q119h S1b、S2）

都缺省关闭，只改排列与文字，不改行为（校验、令牌、限流照旧在服务端）：

- **标题的图标**：`EntryLayoutProvider titleIcons` 时，各卡以 `titleIcon`（`ok` / `mail` / `alert`）在标题上方画一个圆；有标签的卡不画。开启时成功的结果（`Outcome`）是平文的一段，不是提示框。
- **注册**（`SignUpForm`）：`lead` 引导句；`providersFirst` 第三方在前、其后一行"或者用邮箱"；`nameFirst` 名字在邮箱前；`confirmPassword={false}` 只输一次密码；
  `mailLanguage={false}` 不问邮件语言（即页面语言）；`emailHint` 邮箱下的提示；`passwordRule` 写出入口策略的最短长度；`sentActions="buttons"` 寄出后是一张卡，带"再寄一次"（同一地址）与"换个邮箱"（回到表单）。
  `signInAfter`（17zz44，D89）：注册被接受后以刚输入的地址与密码登录，卡片照旧；任何拒绝（地址已被使用、第二步、守卫、限流）都不说、照旧未登录。
  这一项改变行为（建立会话），只给会话在标签页中、允许未验证用户登录的入口：注册的标签页由此能把会话交给邮件链接打开的新标签页（10 §15.7）。
- **登录**（`SignInForm`）：`passkeyHint` 通行密钥按钮下的一行说明。
- **邮件链接页**（`MailLinkPage`）：`confirmPassword={false}`（设新密码与接受邀请只输一次；重设时地址写在说明句中）；`otherAddress={false}`（加入时没有"用别的邮箱"）；
  `invalidLink="signIn"`（不能用的链接只说明原因并给"回到登录"，不放重寄表单）；`notMe`（邮件登录页"不是我"，回到登录）。验证成功的标题与按钮为 `account.verifiedTitle` / `verifiedNext`，应用可以覆盖。
  17zz50（QuizBuks 画板 ㉟e ㉟g ㉟h ㉟j ㉟k ㉟l ㉟m）：验证邮箱的页面在 `verifiedSign` 时加粗显示链接的地址（D93；检查前为灰条；缺省不显示，确认后照旧是 `account.verified`，如发起方 S2 ②），按钮为主按钮，`account.verifyNotYou`（缺省空）不为空时写在页底；
  `verifiedPath` 是确认后按钮的去处（缺省入口的 `app-path`），`verifiedSign` 让确认后的一页在标题上方画 ✓、平文一句（`account.verifiedAsBefore` 地址 `verifiedAsAfter`）、主按钮，缺省照旧是提示框；
  `titleIcons` 在 `look="open"` 中也画（以前只在卡片样式中）。链接登录按下后整块换成"正在登录…"、地址与三条灰条；第三方登录的回调同为三条灰条；
  链接登录页的"何时从哪里请求的"一行另有当天的文字（`emailLink.requestedFromToday` / `requestedAtToday`，缺省与非当天相同）与参数 `{{device}}`（"iOS 上的 Safari"，同会话列表的设备名），按钮下可有一句 `emailLink.clickNote`（缺省空，不显示）；
  重设密码的 `resetSignIn` 让设好后的一页在标题上方画 ✓、"用 地址 和新密码登录"、其他设备已退出与主按钮"去登录"（`signInPath`），按下时以 `handSignInAddress` 把地址交给本标签页的登录页（`sessionStorage`，读一次即删，不进地址栏，同 17zz36 的 `keepResetAddress` 反方向），
  登录页（`SignInForm`）据此直接到"继续"的密码一步（没有"继续"的入口填好用户名）；重设照旧不开会话（D36 第 5 条），缺省照旧是提示框；
  句子中的提供方名按 `kind` 取品牌名（Google / Apple / Facebook / LINE，`oidcProviderName`），其他取 `label`（按钮上的"用 Google 继续"不进句子）；
  通行密钥确认页的按钮只有文字；重设链接用不了时"发送链接"是整行的描边按钮。
  17zz51（QuizBuks 画板 ㉞ ㉟ ㉙）：登录的 `orDivider="form"` 把"或"画在地址（或密码）表单与它前后的方式之间，通行密钥也算，只此一条（提供方不画自己的分隔），相邻的提供方与通行密钥是一组等距的按钮（缺省照旧）；`passkeyIcon="person"` 通行密钥按钮为带钥匙的人；
  "继续"之后的发出页 `sentStep`：`brand: false` 手机与平板（`lg` 以下）不画标志与名字一行（`EntryLayout` 的 `brandOnPhone`，名字仍是读屏的 h1，宽屏照旧），`sign` 在标题行画 ✉（`titleIconInline` 也用于 `mail`），`mailboxIcon: false` "打开邮箱"只有文字，`spamAtFoot` 把"没收到？看看垃圾邮件"放在页底（`MailSent` 的 `spamAtFoot`：该行带 `data-slot="entry-foot"`，开放外观的那一栏在 `lg` 以下随之填满页面）；
  `LinkedIdentities` 的句子与按钮用 `oidcProviderName`（"关联 Google"，不用登录按钮的 `label`），它的轮廓按钮在暗色下同入口页一样不填底色（17zz49）；
  `mailboxOrMailApp` 作为 `mailbox`：已知的网页邮箱照旧，否则手机上开邮件 App（iPhone `message://`，Android `APP_EMAIL` 的 intent，`mailAppUrl`），电脑上不显示；App 的链接在本页打开。
  验证页打开即检查链接（不用掉），不能用的当即说明；没有会话时向本浏览器的标签页要会话、取得后在其中自己用掉链接（D89：验证令牌不离开本页，只发绑定公钥的证明；不是选项，`admin` 与会话在设备上的入口不参与）。

### 14.3 更多的呈现选项（17zz42，QuizBuks 画板 S1a、S1b、S2）

同 §14.2：都缺省关闭，缺省时与之前完全相同（后台、示范门户与其他应用不变）；只改排列、样式与所用的已有文字，不删任何行为。颜色只用主题 token。

| 块 | 选项 | 缺省 | 开启时 |
|---|---|---|---|
| `SignInForm` | `primary: 'password' \| 'passkey'` | `password` | `passkey`：通行密钥按钮为实心的主按钮（`data-primary`），密码表单的"登录"改为近黑（`bg-foreground`）。通行密钥按钮不显示时（入口未开启、浏览器不支持）照 `password` |
| `SignInForm` | `forgotPassword: 'below' \| 'field'` | `below` | `field`：「忘了密码」在密码字段的标签行末（`fieldLabels="above"` 时），否则紧贴在密码框下右对齐；同一个链接与 `forgot-password` 测试编号。只用于普通表单（"继续"的密码一步照旧） |
| `EntryLayoutProvider` | `fieldLabels` 在 `panel` 样式中 | `inside` | `above`：见 §14.1 |
| `SignUpForm` | `passwordLabel: 'new' \| 'password'` | `new` | `password`：密码字段名为 `login.password`（"密码"）而不是 `account.newPassword`；空着提交时说 `login.passwordRequired`（17zz54） |
| `SignUpForm` | `nameRequired: boolean` | `false` | 名字必填，空着（或只有空格）提交时说 `signUp.displayNameRequired`（17zz54，QuizBuks 画板 S1b ③） |
| `PasswordResetConfirm`（`MailLinkPage` 的 `password-reset`） | `invalidLink: 'resend' \| 'signIn'` | `resend` | `signIn`：用不了的链接只给"回到登录"，标题 `account.invalidTitle`，同其他邮件链接页（17zz54，画板 S2 ③） |
| `MailLinkPage` | `passwordRule` | `true` | `false`：新密码下不写入口的最短长度；服务端拒绝时的消息照旧写在字段下 |
| `MailLinkPage` | `text: 'auto' \| 'even'` | `auto` | `even`：各页卡片中的句子一律 15px、宽松行距 |
| `MailLinkPage` | `actions: 'stacked' \| 'inline'` | `stacked` | `inline`：卡片的按钮（继续、登录 / 不是我、回到登录、提交等）并排、按文字宽度，窄时换行（`data-slot="entry-actions"`） |

`MailLinkPage` 的三项经上下文交给它显示的每一页（验证、加入、重设、邮件登录、邀请、通行密钥确认、删除确认），不在各页上另设参数。
测试：Vitest `entry-form-options.test.tsx`（每项及其缺省，亮暗两种外观的 axe）。

### 14.4 警示色与手机上的要点（17zz43，QuizBuks 画板 S2-6、S1a）

同 §14.3：缺省关闭，缺省时与之前完全相同。

| 块 | 选项 | 缺省 | 开启时 |
|---|---|---|---|
| `EntryLayoutProvider`（或页面） | `alertTone: 'destructive' \| 'warning'` | `destructive` | `warning`：`alert` 标题图标（链接不能用、失败、被拒）用警示色：`--entry-warn` / `--entry-warn-foreground`，未设时为主题的 `--warning`（`data-tone`）；`ok`、`mail` 不变 |
| `EntryLayoutProvider`（或页面） | `phonePoints` | `false` | 只对 `panel` 样式：手机上品牌条在那句话下列出 `intro.points`，卡片在其下（画板 S1a 390 宽）；宽屏不变 |

测试：Vitest `entry-tone-points.test.tsx`（每项及其缺省；亮暗两种外观、有无品牌色的 axe）。

### 14.5 手机上的窄边距（17zz58，QuizBuks 画板 ㉞）

同 §14.3：缺省关闭，缺省时与之前完全相同。

| 块 | 选项 | 缺省 | 开启时 |
|---|---|---|---|
| `EntryLayoutProvider`（或页面） | `compactPhone` | `false` | 只对 `open` 样式：窄于宽屏布局（`lg`）时表单栏左右各 24px（内容至多 24rem 宽），标志与名称一行靠左（`data-compact`），页脚的链接各占一整行（44px、行间细线、上面 8px 的底色带）、外观按钮单独一行靠右（17zz59，`data-rows`）；缺省为 38px、居中、页脚一行；宽屏不变 |

| `EntryLayoutProvider`（或页面） | `phoneControls` | `apart` | `brandRow`：只对 `open` + `compactPhone`、窄于宽屏布局时，外观（34px 圆形描边按钮）与语言放在标志与名称一行的右边（一行 44px、间距 8px、标志 28px、名称 17px 一行，`data-controls`，`data-slot="entry-controls"`），不再有表单栏上面单独的一行（`entry-top`）与页脚的外观一行；`brandOnPhone={false}` 时只有标志与名称不可见、两个控件照常（17zz67，QuizBuks 画板 ㉞2）；宽屏不变 |
| `EntryLayoutProvider`（或页面） | `phoneFooter` | `rows` | `row`：只对 `compactPhone`、窄屏，页脚的链接一行（`data-row`）：在表单栏的左右边距之内（同表单栏，24px、至多 27rem），每格按字宽、左右各 8px，第一格与最后一格靠两边、格间距相等，52px 高、上面一条细线、12px（行高 16px）；文字只在自己的换行（`\n`）处分行，长的名字因此分在固定的地方（17zz67） |

统一"继续"的表单（`flow="continue"`）在预留字段消息（`fieldMessages="reserved"`）、字段名在上方、样式为 `open` 或 `panel` 时，把地址下面的那句话（`fieldHint`）作为该字段的说明放进它的那一格：出错时错误在同一格代替它（§14.6），不再另起一行。地址不像邮箱（无 @、域名无点、含空格）时在字段下说 `account.emailInvalid`，不寄链接（17zz67）。

模板的语言按钮（`languageChoice="select"`，所有样式）固定 96×34：名字在箭头左边的格子里居中（13px / 600），箭头 14px，胶囊形；换语言时箭头与按钮的边缘都不动（17zz67，需求方不接受随语言变宽的按钮）。

测试：Vitest `entry-compact-phone.test.tsx`（开启与缺省；亮暗两种外观的 axe）；`entry-phone-fit.test.tsx`（17zz67：两个选项的缺省与开启、宽屏、隐藏的品牌行、语言按钮的大小、axe）。

### 14.6 内容变化时不跳动（17zz63）

入口页的内容随状态变化（登录与注册的标签、出错、下一步、换语言）时，已在屏上的元素不移位、不变大小：

- 宽屏上表单的卡片（`panel`）与表单栏（`open`）**从固定的位置开始，不垂直居中**：`panel` 为 `max(0px, 50vh − 24rem)`，`open` 为 `max(2rem, 50vh − 18.75rem)`（约为原先居中时登录第一步所在的位置）。内容变高只向下长。`open` 的放大 `mark` 仍在页面中垂直居中（与表单栏无关）。
- `panel` 的品牌栏在宽屏上至少一屏高、随页面停在视野中（`sticky`）：卡片高过一屏时不再把它撑高（`self-start`），那句话不随卡片移动；窗口低于栏中内容时栏随内容变高、随页面滚动，栏自己从不出现滚动条（17zz64）。栏里那句话与要点**从固定的位置开始**（`max(0px, 50vh − 13.5rem)`），不垂直居中：注册在要点下加的一块不移动那句话；去另一个入口的一行在栏底（`mt-auto`），同样不动。
- `panel` 的右栏在宽屏上至少一屏高（`min-height: 100vh`），页脚（帮助、条款……）在卡片之后、`margin-top: auto`：卡片矮于一屏时页脚在屏幕底部，卡片在一屏之内变高不推动任何东西，也不必为它留白；卡片高过一屏时页脚在它下面，从不盖住卡片。
- `panel` 在窄屏上把语言切换放进深色条的顶行、名称的右边（宽屏仍在右栏右上角；条里的语言链接小一号、间距更紧，名称保持一行），卡片与深色条之间留 16px：点的那个控件不随语言移动（并排的语言链接每个都按粗体的宽度占位，当前语言变粗不改变宽度）；换语言后其余文字重新排列，是这个操作本身的结果。
- `brandOnPhone={false}` 的标志与名称行在窄屏上**仍占位置**（不可见，`invisible`），名称另以只给读屏的 `h1` 给出：从有这一行的一步到没有的一步，表单栏不跳。
- 字段的错误行可以**预留**：`EntryLayoutProvider`（或页面）的 `fieldMessages="reserved"`（缺省 `shown` 照旧）。只对字段名在上方（`fieldLabels="above"`）的 `AuthField`：每个字段下始终有一格（`data-slot="entry-field-slot"`，至少一行 `min-h-5`），放说明（`hint`）或在它的位置放错误（`data-slot="entry-field-message"`，二者叠在同一格，格高取二者中较高的；有错误时说明不可见），不上下叠加；没有错误时字段只以说明为描述。没有说明的字段，这空的一行算在到下一个字段的间距之内（字段的下外边距 −12px），看上去与不预留时相近，而不是多出一行。错误出现或消失都不移动下面的东西。

测试：Vitest `entry-steady.test.tsx`（位置、品牌栏与右栏、窄屏的语言、错误行的缺省与预留、说明与错误同格、axe）；`entry-leftovers.test.tsx`（隐藏的品牌行占位、读屏的标题）。

## 15. 后台描述：供外部客户端生成后台（17zz34b，D85 第 6 条）

> 格式经 OneDesk 一方审阅（OneDesk 仓库 `docs/handoff/jabiz-console-api.md` §5，2026-11-30，需求方同意）后定稿。

后台逐步转到 OneDesk（D85）。OneDesk 的通用连接器按 jabiz 的描述画出页面，不为应用手写插件。描述只说**有哪些页面、每页由哪些模板与流程组成**；
模板的列、筛选、排序、个人信息与显示名照旧来自模板目录（`GET /api/meta/queries`，19 §3.2），流程的表单来自流程目录（`GET /api/meta/processes`，§2）。
同一内容不在两处描述。现在的后台不读描述（应用的手写页照旧）。

### 15.1 声明

应用以 `ConsoleView` Bean 声明页面（core `com.jabiz.console`，纯 Java、同步）。三种页面：

| 种类 | 是什么 | 声明 |
|---|---|---|
| `list` 列表 | 一张表，每行可有操作 | 数据来源 `source`（一个 SQL 模板，可带固定参数）；或几个并列的标签页 `tab`（各有来源）；点一行打开的详情页 `opens(页, 列)`；行操作 `rowAction`；页面操作 `pageAction` |
| `detail` 详情 | 一个对象：摘要、几节表格、对象上的操作、审批 | 对象编号的参数名 `key`；摘要模板 `summary`（一行）；各节 `section(名, 模板)`（都以 `key` 为参数）；操作 `action`（输入取自摘要的列）；待审批请求的列 `approval(列)`；留在旧后台的一节 `legacySection(名, 路径)` |
| `controlled` 受控设置 | 一组受控的业务参数（D40），经 `CONTROL_CHANGE_PROPOSE` / `PUBLISH` 修改（四眼） | 参数键 `params(…)`（须在某个 `ControlledParams` 中） |

- 原计划的"直接设置"（一张表 + 一个保存的流程）就是 `list`：行操作的输入以 `prefill(输入, 列)` 预填、可修改；`input(输入, 列)` 是取自该行、不可修改的输入（如编号、版本）。
- 操作的显示条件 `when(列, 值…)` 只是提示（同 `actsOn` 的 `when`，16 §3），流程照样检查。
- 每个页面属于一个组 `group(名)`，组内按 `order` 排列；组与页的顺序只是建议（OneDesk 把组画成连接下的文件夹，用户可以自己调）。
- **每一页都写旧后台的同一页** `legacy(路径)`（详情页的路径以 `{key}` 代对象编号）：客户端画不出某页（不认识的 `format`）时打开它；缺少即启动警告。
- **页面名稳定**：客户端会保存页面名（标签页、引用）。真要改名，新页以 `formerIds(旧名…)` 写下旧名，旧引用仍能找到；旧名不能是别的页面的名字，也不能被两页同时声明。
- 显示名只在消息资源：`console.<页>`、`console.<页>.<标签页或节>`、`console.group.<组>`、`console.<页>.action.<流程>`（缺省为流程的显示名）；三种语言（应用只选部分语言时只写所选的）。

### 15.2 接口 `GET /api/meta/console`

已认证。按调用者的权限与入口过滤、按请求语言命名；只读。

```json
{
  "format": 1,
  "groups": [{ "id": "content", "label": "内容", "pages": ["qb.topics", "qb.topic"] }],
  "pages": [
    { "id": "qb.topics", "kind": "list", "label": "主题词", "group": "content", "order": 10,
      "legacy": "/topics", "formerIds": [],
      "source": { "template": "qb.admin.topics", "params": {} },
      "tabs": [],
      "opens": { "page": "qb.topic", "column": "topicId" },
      "rowActions": [
        { "process": "QB_TOPIC_RENAME", "version": 1, "label": "改名",
          "inputs": { "topicId": { "column": "topicId", "fixed": true }, "name": { "column": "name", "fixed": false } },
          "when": { "column": "status", "values": ["ACTIVE"] }, "requiresMfa": false } ],
      "pageActions": [{ "process": "QB_TOPIC_CREATE", "version": 1, "label": "新建主题词", "inputs": {},
                        "when": null, "requiresMfa": false }] },
    { "id": "qb.topic", "kind": "detail", "label": "主题词", "group": "content", "order": 20,
      "legacy": "/topics/{topicId}", "formerIds": [], "key": "topicId",
      "summary": { "template": "qb.admin.topic_summary" },
      "sections": [{ "id": "versions", "label": "版本", "template": "qb.admin.topic_versions" },
                   { "id": "preview", "label": "预览", "legacy": "/topics/{topicId}/preview" }],
      "actions": [], "approval": { "column": "approvalRequestId" } },
    { "id": "qb.fees", "kind": "controlled", "label": "平台费", "group": "finance", "order": 10,
      "legacy": "/settings/fees", "formerIds": [], "params": ["qb.fee.rate"] }
  ]
}
```

- `format`：描述格式的版本；不兼容的变化才加一。新增字段、新的页面种类 `kind` 不算不兼容：客户端跳过不认识的字段与项；
  不认识的 `format` 时客户端不画，改为打开各页的 `legacy`（OneDesk 一方的处理）。
- 每页按其种类只填相应的字段，其余为 null 或空表。
- **版本标记**：`/api/meta/console`、`/api/meta/queries`、`/api/meta/processes` 带 `ETag`（答复内容的哈希，按调用者与语言而不同，
  `Cache-Control: private, no-cache`、`Vary: Authorization, Accept-Language`，`CatalogVersions`）；带 `If-None-Match` 再取，内容未变即 304。
- **过滤**（缺省拒绝）：列表页的来源模板（各标签页各自）、详情页的摘要模板，调用者都须能运行（模板目录的权限）；没有一个可见的来源即不列出该页；
  调用者无权的节、操作（流程权限，`internal()` 等不进目录的流程从不出现）不列出；`opens` 指向不可见的详情页即为 null。受控设置页须持有 `CONTROL_CHANGE_PROPOSE` 或 `PUBLISH` 的权限。
  组只列有可见页的。描述只是怎么画：模板、流程与范围（D64）照样在服务端检查。
- 详情页的模板以 `key` 为参数名运行（`POST /api/queries/{id}`，参数 `{key: 值}`）；`approval` 的列给出待审批请求的编号（为空即无），客户端以审批接口显示与决定（18 §3）。
- `legacy` 的节由客户端在旧后台打开（`{参数}` 以对象编号替换）。
- **列名不区分大小写**：描述与模板目录照模板头部写列名（`orderId`），模板接口返回的行以数据库折叠后的小写为键（`orderid`，05 §2.1）；客户端按不区分大小写对照。
  （OneDesk 一方建议行也用头部的写法；现有后台与应用页按小写读取，改了会坏，故不改。）
- 待办与审批不在描述中：客户端用已有的待办接口（18 §5）。
- 示范：`app` 的 `CommerceConsole`（销售订单的三个标签页、订单详情与其明细、运费设置），`CommerceIT` 按描述读取、打开详情并执行行操作。

### 15.3 启动检查（`CONSOLE`，`ConsoleChecks`）

一次报告全部问题：页面名唯一、组名合法；旧名不与别的页面重名、不被两页声明；`legacy` 中只有详情页的 `{key}`（缺少 `legacy` 为警告）；模板存在且不是公开模板；**用到的模板都写了 `personal:`**（05 §2.1，缺省拒绝）；流程存在、进目录且为最新版本；
`input` / `prefill` 的输入是流程输入的顶层组件，列是来源（行操作）或摘要（详情操作）模板的结果列，`when` 的列存在；`opens` 指向详情页，其列存在于来源模板；
详情页的 `key` 是摘要与各节模板的参数，`approval` 的列在摘要中；受控设置的键已在 `ControlledParams` 中；显示名的消息在每种语言中都有。
