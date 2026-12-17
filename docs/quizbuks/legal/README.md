# QuizBuks — 法律文本的草稿

这里是隐私政策的正式草稿（日文 `privacy-policy.ja.md` 为准据文本，中文、英文供参考），按代码中实际收集与使用的数据写成（2026-10-27 盘点；1.3 另加店员 Q39 与"关于我"Q47，2026-10-28；运营商与 AI 获客 Q48，2026-10-29：第2条第4项、第3条第8–9项、第5条两行、第8条一行；App 内扫码 Q52，2026-10-30：第2条第3项末尾一句；按 IP 判断地区 F-S11，2026-11-07：第2条第3项末尾一句，替换原来的"不根据 IP 地址推断所在地"；任意网址的视频 F-S15，2026-11-08：第5条视频网站之后一行（视频文件与嵌入的其他网站的网页：IP 地址与对方的 Cookie）；AI 问题解答 F-C10，2026-11-09：第5条 Anthropic 的第二行、第8条一行；学者的头像照片 Q114b，2026-11-27：第2条"学者"的个人资料一行，新版本生效之后再以受控变更打开 `qb.avatar.photo.enabled`；须由需求方或律师确认）。
适用于答题 App、发起方页面与招商网站；QuizBuks for Shopify 有自己的隐私政策页：`/shopify-app/privacy/`，正文在 `quizbuks-web/shopify-site/src/content/`（S4a，`shopify/S4-launch.md` §1），随应用构建，不经 `QB_LEGAL_PUBLISH`；两份政策描述的数据有改动时各自同步。
它们不进入代码：`QB_SETUP` 只建测试占位的草稿（`LegalDrafts`），正式文本由内容管理员在平台管理系统中粘贴、发布（`operations.md`，`QB_LEGAL_PUBLISH`）。

## 发布前

1. 填写【】中的占位：运营者名称、住所、代表者、邮件发送事业者（`.env` 的 `SPRING_MAIL_HOST` 所属，用 Gmail 时为 Google LLC）、服务器事业者与所在国、运营商的名称与所在国（Q48：签约后填写；没有对外运营商时删去该行）、制定日。
2. 在平台管理系统的"法律文本（草稿）"中打开 `PRIVACY`：标题填 `プライバシーポリシー` / `隐私政策` / `Privacy policy`，正文按语言粘贴对应文件（不含本页）；
   在 `/qb/legal` 发布（需要二次验证）。
3. 发布后的地址：`https://<域名>/taker/legal/privacy`。Meta（Facebook 登录）与 LINE 控制台的"隐私政策 URL"填它；Meta 的"用户数据删除"选"数据删除说明 URL"，同样填它（第10条写明了删除的请求方式）。

4. 第10条的"删除账号"写明了 App 与发起方页面的入口：发布含这一节的版本之前，先在生产开启 `QB_APP_ACCOUNT_DELETION` 与 `QB_SPONSOR_ACCOUNT_DELETION`（`deploy/quizbuks/DEPLOY.md` §1a，需要维护连接）。

## AI 使用说明（2026-12-16）

`first-launch-sample/legal/ai-notice.{ja,zh,en}.md` 是 AI 使用说明（法律文本种类 `AI_NOTICE`，页面 `/legal/ai`）的草稿，日文为准据文本，按现在的实现写成（发送的内容、不发送的内容、校对与责任、保存期）。需求方 2026-12-16 定重置时打开 AI：首发以配置的 `aiNotice` 发布它（`first-launch-guide.md` §4），不必再在平台管理系统中粘贴。上正式环境之前须由需求方或律师确认（Anthropic 商业条款中的训练与保留、处理地域，`launch-checklist.md` 1.2）；改了文本以 `QB_LEGAL_PUBLISH` 发布新版本。

## 有奖活动规则（Q49a）

`contest-rules.{ja,zh,en}.md` 是有奖活动规则（法律文本种类 `CONTEST_RULES`，页面 `/taker/legal/contest-rules`）的草稿，日文为准据文本：Apple 规则 5.3 与 Google Play 的竞赛政策要求写明 Apple / Google 不是主办方。须由需求方或律师确认（景品表示法上的上限等），填写【】后在平台管理系统的"法律文本（草稿）"中打开 `CONTEST_RULES` 粘贴、发布；标题：`懸賞キャンペーンの規約` / `有奖活动规则` / `Official rules of reward campaigns`。发布前 App 中的链接打开"尚未发布"。

## 代码改动时

政策描述的是当前的实现。以下改动要同时修改政策并发布新版本（`requires re-consent` 视变更是否重要而定）：

- 收集新的个人信息（例如资料增加生年、性别：1.3 的 Q47，已写入）
- 增加外部服务（支付、邮件、登录方式、分析、嵌入）或改变送出的内容
- 发起方能看到的学者信息、分析的最小人数（`qb.stats.min-group`）
- 保存期间（`RetentionPolicy`）、本人能操作的功能（例如将来的导出；删除账号见第10条，Q72 / Q71，2026-11-01）

政策改了，商店的数据申报（Google Play 数据安全表 `docs/quizbuks/store/play-data-safety.md`，以后的 Apple 隐私标签）一起核对并在 Console 中更新（Q49d）。
