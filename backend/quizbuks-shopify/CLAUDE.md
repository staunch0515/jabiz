# CLAUDE.md — QuizBuks for Shopify（`backend/quizbuks-shopify`）

本目录的规则，自 `backend/quizbuks/CLAUDE.md` §4 原文移来（那里留有"主题 → 文件"的索引）。仓库根目录的 `CLAUDE.md` 与 `backend/quizbuks/CLAUDE.md` 的规则（命名、边界、通用约定、测试与命令）照常适用：后者不会随本目录自动加载，开工前先读。

- **QuizBuks for Shopify**（S1，模块 `backend/quizbuks-shopify`，包 `com.jabiz.quizbuks.shopify`，`docs/quizbuks/shopify/S1-install.md`）：Java 库，打进同一个 jar，**只依赖平台**与渠道合约 `backend/quizbuks-channel`（不引用引擎的类，S2 起以合约的记录调用引擎的 `QB_CHANNEL_*` 子流程；不碰钱包与普通商户表）；表 `qbs_*`、实体 `Qbs*`、流程 `QBS_*`、权限 `qbs.*`，迁移在本模块的 `db/migration` 中、与引擎共用版本序列（V31 起），文案是自己的消息包 `jabiz/quizbuks/shopify/messages_*`（`jabiz.i18n.bundles`）。
  登录只经入口 `shopify` 与平台的外部令牌（D59：提供方 `shopify`，`SHOPIFY_API_KEY` / `SHOPIFY_API_SECRET` 只取自环境变量），身份是店铺中的一个店员，角色 `QBS_SHOP` 由 `QB_SETUP` 建立；
  店铺与成员只经 `QBS_SHOP_JOIN`（每次打开内嵌页，第一位成员是主管理员，重装时恢复店铺；它的输出就是页面所示的概况，没有给店员的模板）与 `QBS_SHOP_ADMIN_TRANSFER` 写入；Shopify 的访问令牌按需交换（`QBS_SHOP_CONNECT`，`expiring=1`）、密封保存，只在锁 `qbs.shop-token:<店铺>` 内刷新（`QBS_SHOP_CHECK`），锁序 `qbs.shop:<店铺>` → `qbs.shop-token:<店铺>`；
  流程中核对会话令牌只用平台步骤 `VerifyExternalToken`。Webhook 只经入站提供方 `shopify`（`app/uninstalled`、三个合规主题与 S3 的 `app_subscriptions/update`），消费者以签名的正文核对不签名的 `X-Shopify-Shop-Domain`（`app_subscriptions/update` 的正文没有店铺地址：只取请求头的店铺、只向 Shopify 重读它的订阅，不写入正文中的任何内容）；卸载保留数据（会话在下次刷新时由 `ShopSignInGuard` 结束），`shop/redact` 才删除（已重装的不删）。
  对 Shopify 的调用只经 `ShopifyApi`（外部服务 `shopify`，主机 `*.myshopify.com`）。内嵌页是第三个 SPA `quizbuks-web/shopify`（`/shopify/`，`embedding: shopify`，App Bridge 取自 Shopify 的 CDN）。
  店面（S2，`docs/quizbuks/shopify/S2-storefront.md`、`S2b-ui.md`）：活动、码池与店面流程（`QBS_SF_*`，只经应用代理 `shopify`，平台 D60）在本模块；引擎只判分（奖励方式 `CHANNEL`）。顾客编号与访客键不进引擎（`QbsStorefront.customerTaker` / `visitorTaker`）。
  上架（S4，`docs/quizbuks/shopify/S4-launch.md`）：公开页面（落地页、隐私政策、支持）是静态站点 `quizbuks-web/shopify-site`（`/shopify-app/`，与 `biz` 分开）；隐私政策按代码实际保存的数据写，改了数据的保存或删除就同步改它。内嵌页的 Client ID 与支持邮箱在启动时写入（平台 17g 的 `index-values`），不在构建时写入。
  收费（S3，`docs/quizbuks/shopify/S3-billing.md`）：套餐由 Shopify App Pricing 出售，本模块**只读**订阅（`ShopifyApi.activeSubscriptions`，不调 `appSubscriptionCreate`），存于 `QbsShopPlan`；店面完成的答题只在 `QBS_SF_SUBMIT` 中、锁 `qbs.shop-usage:<店铺>` 内计入 `QbsUsage`，到套餐上限（受控参数 `qbs.plan.<套餐>.monthly-attempts`）即不能开始新的答题。
  店面组件是 `quizbuks-web/storefront`：原生 Web Component，**不用 React 与 `@jabiz/ui`**（只限这个组件：它跑在商户的主题里），打包成两个脚本放进 `tools/quizbuks/shopify/extensions/quizbuks-quiz/assets/`：区块的 `quiz.js` 只显示按钮，原始大小 ≤ 10 000 字节（Shopify 的上限），点开时才加载 `quiz-player.js`（S4c）；构建的最后一步 `scripts/extension.mjs` 按 Shopify 的规则检查扩展（`assets/` 的文件类型、区块脚本大小、`locales/*.schema.json` 的翻译）。产物不提交，`deploy-extension.sh` 先构建再 `shopify app deploy`；无障碍测试照样用 `@jabiz/ui/testing`。
- **开关**（需求方 2026-12-13：不在首次上线，隐藏、不删除；`docs/quizbuks/shopify/00-overview.md`"开关"）：唯一的开关是构建时的 `QB_SHOPIFY=on`（部署取 GitHub 变量 `QUIZBUKS_SHOPIFY`），它把 `/shopify/`、`/shopify-app/` 打进 jar，并让 `application.yml` 包含 profile `shopify`。
  使本模块能被外部到达的配置（入口、外部令牌、入站 Webhook、应用代理、店面限流、两个前端的 `jabiz.web.spa`）**只写在 `application-shopify.yml`**，不写进 `application.yml`；`jabiz.web.spa` 两份清单只差这两项（`ShopifySwitchTest`）。
  依赖这些配置或密钥的 Bean（店面流程、外部服务 `shopify`、逐店调用 Shopify 的定时任务）以 `@ConditionalOnProperty(name = Shopify.ENABLED, havingValue = "true")` 声明；新增这类 Bean 照做，并让 `ShopifyOffIT`（关着启动、启动检查无错误）继续通过。
  测试一律以开着运行（测试配置包含 profile `shopify`，测试用的 Shopify 设置在 `src/test/resources/config/application-shopify.properties`）。
