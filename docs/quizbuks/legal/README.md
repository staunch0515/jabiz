# QuizBuks — 法律文本

需求方 2026-12-23 决定：正式的法律文本由我们起草并定稿，不再等律师。定稿放在首发配置的示例目录 `docs/quizbuks/first-launch-sample/legal/`，**由首发发布**（重置时系统自己发布一切，不留人工粘贴的步骤；`first-launch-guide.md` §4）。英文为准据文本，中文、日文同内容（需求方 2026-12-30：主要市场是美国，取代日文为准）；特定商取引法标示不写以哪种语言为准，页面上也不注明。

| 文件 | 种类（`QbLegal`） | 首发配置的键 | 页面 |
|---|---|---|---|
| `terms-app.{ja,zh,en}.md` | `TERMS_APP` 学者的用户条款 | `legalTexts.termsApp` | `/taker/legal/terms`、`/biz/<语言>/legal/terms/` |
| `terms-sponsor.{ja,zh,en}.md` | `TERMS_SPONSOR` 发起方条款 | `legalTexts.termsSponsor` | `/sponsor/legal/sponsor-terms`、`/biz/<语言>/legal/sponsor-terms/` |
| `privacy.{ja,zh,en}.md` | `PRIVACY` 隐私政策 | `legalTexts.privacy` | `/taker/legal/privacy`、`/biz/<语言>/legal/privacy/` |
| `commerce-notice.{ja,zh,en}.md` | `COMMERCE_NOTICE` 特定商取引法标示 | `legalTexts.commerceNotice` | `/taker/legal/commerce`、`/biz/<语言>/legal/commerce/` |
| `ai-notice.{ja,zh,en}.md` | `AI_NOTICE` AI 使用说明 | `aiNotice` | `/taker/legal/ai`、`/biz/<语言>/legal/ai/` |
| `contest-rules.{ja,zh,en}.md` | `CONTEST_RULES` 有奖活动规则 | `legalTexts.contestRules` | `/taker/legal/contest-rules`、`/biz/<语言>/legal/contest-rules/` |

首发逐个以 `QB_FIRST_LAUNCH_LEGAL`（写草稿）与 `QB_LEGAL_PUBLISH`（第一版，要求同意）发布。`/biz/` 与两个 SPA 的法律页都读公开模板 `qb.public.legal*`，不内嵌文字。QuizBuks for Shopify 有自己的隐私政策页（`quizbuks-web/shopify-site/src/content/`），不经首发；两份政策描述的数据有改动时各自同步。

## 待填的事实

文本中以【】标出、不能编造的事实。**正式环境的首发在任何一份文本（含 AI 使用说明）还有【…】时试运行报错**（`legalTextUnfilled`）；测试环境照原样发布并警告。拿到后在三种语言的文件中逐个替换（中文、英文文件中的占位也是同样的日文写法，一次替换即可）。

| 占位 | 内容 | 出现在 |
|---|---|---|
| 【運営者名】 | 运营者的正式名称（公司名或个人名） | 全部六种 |
| 【住所】 | 运营者的住所 | 隐私政策第1条、特商法标示 |
| 【代表者名】 | 代表者（特商法的运营统括责任者） | 隐私政策第1条、特商法标示 |
| 【電話番号】 | 电话号码 | 特商法标示 |
| 【適格請求書発行事業者登録番号】 | 适格请求书发行事业者登记号（T + 13 位） | 特商法标示 |
| 【メール送信事業者（所在国）】 | 邮件发送事业者与所在国（`.env` 的 `SPRING_MAIL_HOST` 所属，例如 Gmail 为 Google LLC（米国）） | 隐私政策第5条 |
| 【サーバー事業者（所在国）】、【サーバー事業者の所在国】 | 服务器事业者与所在国 | 隐私政策第5条、第6条 |

制定日写的是上线日 2027年1月7日；上线日改了即同时改六种文本的最后一行。

## 首次上线时文本依据的状态

文本按 2026-12-23 的代码与首发的开关写成（`setup.FirstLaunchSwitches`）：

- 学者免费；发起方付配送费、受众规则费、曝光费三种平台费，单价见各运营商的价目表；月费与 AI 费不收（条款写"现在不请求，开始前事先通知"）。
- 赠送额度：成为发起方 1,000 日元、企业认证后合计 6,000 日元（`qb.fee-credit.grant.basic` / `.certified`），有效期 90 日（`.valid-days`）。改参数时改发起方条款第9条。
- 自动付款 `qb.fee.auto-pay.enabled` 首发是关；发起方条款第10条第6项写"自动支付有效期间"，打开开关时不用改条款。
- 奖励方式只有到店领取与电子奖品；学分奖励、学分的交换、转让与提现都不开放（用户条款第2条第3项）；开放时改用户条款、有奖活动规则与隐私政策（银行账户、Stripe Connect）。
- 登录方式：Google、Apple、Facebook、LINE、通行密钥、邮件链接、密码（需求方 2026-12-29：学者与发起方都加 Apple 登录，隐私政策第2条第2项、第5条、第10条写入 Apple；部署用 `apple` profile）；iOS App、Shopify 首发不开放，文本不提。
- AI 问题解答 `qb.help.enabled` 首发是关，文本写"提供している場合に限ります"；AI 获客 `qb.prospect.enabled` 是关，文本不提（打开之前在隐私政策中加回取得事业者公开信息的一项）。
- 注销的冷静期：学者 14 日、发起方 30 日（`application.yml` 的 `QB_SPONSOR_ACCOUNT_DELETION_COOLING_OFF`）。发布前先在生产开启 `QB_APP_ACCOUNT_DELETION` 与 `QB_SPONSOR_ACCOUNT_DELETION`（`deploy/quizbuks/DEPLOY.md` §1a）。

Meta（Facebook 登录）与 LINE 控制台的"隐私政策 URL"填 `https://<域名>/taker/legal/privacy`；Meta 的"数据删除说明 URL"同样填它（第10条写明了删除的方式）。

## 以后改文本

照常在平台管理系统中以 `QB_LEGAL_PUBLISH` 发布新版本（`operations.md`），并同步改本目录对应的文件（下一次重置以它们为准）。以下改动要同时改政策或条款并发布新版本（"须重新同意"视变更是否重要而定）：

- 收集新的个人信息，增加外部服务（支付、邮件、登录方式、分析、嵌入）或改变送出的内容
- 发起方能看到的学者信息、分析的最小人数（`qb.stats.min-group`）
- 保存期间（`RetentionPolicy`、各保留天数的参数）、本人能操作的功能
- 收费的种类、计价方式、赠送额度、付款方式，打开上面列出的首发关着的开关

政策改了，商店的数据申报（`docs/quizbuks/store/play-data-safety.md`，以后的 Apple 隐私标签）一起核对。
