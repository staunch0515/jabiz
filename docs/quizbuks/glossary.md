# QuizBuks 三语词表

F-F5（`docs/quizbuks/first-launch-spec.md`）固定的用词。界面、邮件、站内信、推送、帮助、法律文本、商店资料一律用下表的词；新写的文字照此。
停用的词由用词测试 `tools/quizbuks/terms/terms.test.mjs` 检查（CI：`quizbuks.yml` 的 `web` 作业），例外写在测试中并说明原因。
只改显示的文字：代码标识（`taker`、`sponsor`、路由、消息键、权限、流程名）不改。

| 概念 | 中文 | 日文 | 英文 | 停用 |
|---|---|---|---|---|
| 答题的一方 | 学者 | 学者（がくしゃ；需求方 2026-12-19 取代テイカー） | Learner（需求方 2026-12-29 取代 Taker） | 答题者、答题人、回答者；テイカー；Taker、Quiz taker |
| 发布的一方 | 发起方 | 主催者 | Sponsor | 商户、商家；スポンサー、加盟店；merchant |
| 代管发起方的一方 | 运营商 | 運営パートナー | Operator | 運営会社（需求方 2026-11-07：日文统一为運営パートナー；专指法律上的公司时除外） |
| 共享视频的所有者 | 视频提供方（上下文清楚时写"提供方"） | 動画の提供者 | video provider | 视频制作方、制作方 |
| 只有视频、没有题目的发布（发起方、运营商、平台管理一侧与文档） | 曝光视频 | 露出動画 | Exposure video | 纯视频、视频发布（界面上）；代码值 `VIDEO` 不变（Q127，需求方 2026-12-26） |
| 同上，学者一侧 | 视频 | 動画 | Video | 学者看到的地方不写"曝光" |
| 学者看够了一条视频 | 看过 | 視聴済み | Watched | |
| 学者答过与看过的列表页 | 记录 | 履歴 | History | 已答（作页名；需求方 2026-12-26 改名） |
| 奖励的点数 | Kudos（显示为"学分"） | Kudos（显示为"クドス"） | Kudos | 对外不写币种名（`backend/quizbuks/CLAUDE.md` §4） |
| 一套题目 | 知识问答 | Quiz | Quiz | 中文的 Quiz、测验、模版、答卷（需求方 2026-11-29：中文一律叫知识问答；只查中文的行，品牌名 QuizBuks 与代码中的词不算） |
| 计分的 Quiz | 知识问答（与上一行同；要和调查问卷区分时写"计分的知识问答"） | クイズ | Quiz | 测验 |
| 不计分的 Quiz | 调查问卷 | アンケート | Survey | 问卷（单独使用） |
| 奖励 / 奖品 / 奖赏 | 奖励：各种形式的奖赏（学分、现金、到店领取、电子奖品都算）；奖品：专指作为奖励的物品（到店领取的东西、电子奖品）；奖赏：奖励在句中有歧义（如可能被误读为 Kudos / 学分）时改用 | | | |
| 上架的一次活动 | 发布 | 公開 | Publication | |
| 知识的结构 | 知识结构图 | 知識マップ | knowledge map | |
| 发起方的图的两种（S13c，需求方 2026-12-11） | 知识树（学者学到了什么）/ 层级树（学者在发起方这里是哪一层） | 知識ツリー / 階層ツリー | knowledge tree / level tree | 知识图、层级图、レベルマップ（旧的叫法，不再用） |
| 点亮节点或达到答题记录得到的表彰（Q118，需求方 2026-12-02） | 成就（界面统一叫成就） | 実績 | Achievement | |
| 成就的凭证（核实页与下载的文件） | 证书（成就的内容就是证书；点亮即有，不写有效期） | 証明書 | Certificate | |
| 核实证书的页面 | 核实页 | 確認ページ | verify page | |
| 付平台费的账户 | 平台费账户 | プラットフォーム利用料アカウント | Platform fee account | |
| 赠送的平台费额度 | 赠送额度 | 付与クレジット | Granted credit | |
| AI 的额度 | AI 额度 | AI クレジット | AI credit | |
| AI 请求在额度中暂留、结束时结算的部分（F-M9，#707 审查 L3：AI 额度的页面与帮助只用这个词） | 预留 | 予約 | reserved | |
| AI 计算用量的单位 | Token（第一次出现时解释为"AI 计算用量的单位"；不译、不写"令牌"） | トークン | token | 令牌（指 AI 用量时；登录、邮件链接等处的令牌是另一个意思，不受影响） |
| 减少应收的单据（F-M7） | 贷项凭证 | 返還インボイス | Credit note | |
| 账户被删除（本人申请或管理员安排，冷静期后执行；F-M15） | 注销（注销后的收尾） | アカウント削除（削除後の精算） | account deletion (wind-up after deletion) | 账户删除、删除账号（中文） |
| 管理员为发起方记入的、平台外收到的钱（四眼） | 手工加币 | 手動付与 | manual credit | 手工入账、人工加币；手動入金 |

## 各部分的名字（F-F5b，需求方 2026-11-07）

人读到的文字中不用"后台"（日文不用"管理画面""コンソール"，英文不用 "console" / "Administration" / "back office"）指产品的任何部分。

| 部分 | | 中文 | 日文 | 英文 | 停用 |
|---|---|---|---|---|---|
| 发起方一侧（`/sponsor/`） | 作名称（标题、按钮"打开…"） | 好好学习吧发起方 | クイズdeおトク 主催者 | QuizBuks for Sponsors | 发起方后台、商家后台；主催者管理画面、主催者コンソール；Sponsor console |
| | 在句子中 | 发起方页面 | 主催者ページ | the Sponsor app | |
| 运营商一侧（`/operator/`） | | 运营商管理系统 | 運営パートナー管理システム | Operator Management System | 运营商后台；自社の管理画面；運営会社管理システム；back office |
| 平台管理（`/admin/`） | | 好好学习吧平台管理系统 | クイズdeおトク 管理システム | QuizBuks Management System | 管理后台；管理画面；Administration |

- 名称中的产品名不写死（Q61）：SPA 用 `BRAND.names.<语言>`（如 `${BRAND.names.zh}发起方`、`${BRAND.names.en} for Sponsors`），服务端消息用 `@QB_BRAND_NAME@`，招商网站用 `src/brand.mjs`。中文用中文名"好好学习吧"，不用 QuizBuks。
- 文档中可省去品牌名，写"平台管理系统"。
- 其他公司产品自己的叫法照旧："Shopify 后台""Shopify 管理画面"、Google Play Console、Anthropic Console、 Stripe Dashboard 。
- 用词测试 `terms.test.mjs` 的 `RETIRED_NAMES` 检查这些叫法。

## 学者 App 的区域与条目（F-F4，总控 2026-11-09）

界面上的名字；路由与消息键不改（`docs/quizbuks/plans/impl/F-F4.md` §5.5）。

| 位置 | 中文 | 日文 | 英文 | 停用 |
|---|---|---|---|---|
| 底部菜单（宽屏为左列；Q113a-2 起只有图标，名称给读屏） | 首页 / 搜索 / 已答 / 通知 | ホーム / 検索 / 回答済み / お知らせ | Home / Search / Answered / Notifications | 记录、我的学分、账户（作底部菜单项）；右上角菜单；"消息"（Q113a-2 改为"通知"）；扫一扫与我的作底部菜单项（Q113a-2） |
| 悬浮按钮（宽屏为左列的主按钮） | 扫一扫 | スキャン | Scan | |
| 侧边抽屉（左上头像打开；宽屏左列另有"我的主页""设置"） | 我的主页 / 学分 / 奖品 / 证书 / 知识结构图 / 推荐朋友 / 设置；分隔线下：发起方账号 / 店员柜台 / 帮助 / 退出登录 | マイページ / クドス / 賞品 / 証明書 / 知識マップ / 友だちを紹介 / 設定；主催者アカウント / スタッフカウンター / ヘルプ / ログアウト | My page / Kudos / Prizes / Certificates / Knowledge maps / Refer a friend / Settings; Sponsor account / Staff counter / Help / Sign out | 知识地图（原型的叫法，用"知识结构图"） |
| 已答的标签 | 已答 / 待领奖 | 回答済み / 受け取り待ち | Answered / To collect | |
| 扫一扫的标签 | 扫码 / 出示领奖码 | スキャン / 引き換えパスを表示 | Scan / Show my pass | |
| 学者在柜台出示的码（Q89c） | 领奖码 | 引き換えパス | pass | 通行码 |
| 通知的标签 | 收件箱 / 对话 | 受信箱 / 会話 | Inbox / Conversations | |
| 我的：顶部三个数字 | 学分 / 待领奖品 / 证书 | クドス / 受け取り待ちの賞品 / 証明書 | Kudos / Prizes to collect / Certificates | |
| 学分还不能使用时的标注 | 即将开放 | 近日公開 | Coming soon | |
| 我的：两组 | 我拥有的 / 设置 | 持っているもの / 設定 | What I have / Settings | |
| 设置中的新条目 | 屏蔽与主题 / 店员柜台 | ブロックとトピック / スタッフカウンター | Blocks and topics / Staff counter | |

## 发起方页面的区域（F-F3；Q119a 改为顶部导航，需求方 2026-12-02；S1 按画板 D0 改名与排序）

发起方页面顶部一行是 6 个区域，右上是发起方名菜单（`quizbuks-web/sponsor/src/shell/areas.ts`，文字在 `shell/messages.ts`）。下表是现在的叫法，需求方可以改（改时同时改 `shell/messages.ts` 与帮助）。

| 区域 | 中文 | 日文 | 英文 |
|---|---|---|---|
| `home` | 首页（画板 S6a，需求方 2026-12-14；原为"今天"） | ホーム | Home |
| `quizzes` | 知识问答 | クイズ | Quizzes |
| `publications` | 发布 | 公開 | Publications |
| `skills` | 技能与成就（画板 S6a；手机底部菜单仍为"技能"） | スキルと実績（下部メニューは「スキル」） | Skills & achievements (the bottom bar: Skills) |
| `scholars` | 学者 | 学者 | Learners |
| `money` | 资金 | 資金 | Money |
| `company`（发起方名菜单） | 发起方自己的名字 | 主催者の名前 | the Sponsor's name |

各区域的标签：

| 区域 | 中文 | 日文 | 英文 |
|---|---|---|---|
| 知识问答 | 全部知识问答 | すべてのクイズ | All quizzes |
| 发布 | 全部发布 | すべての公開 | All publications |
| 技能 | 技能图 | スキルマップ | Skill maps |
| 学者 | 领奖 / 对话 / 通知与公告 / 邀请名单 / 自定义项目 | 賞品の受け取り / やり取り / お知らせ / 招待リスト / カスタム項目 | Prize claims / Conversations / Notices & announcements / Invitation lists / Custom items |
| 资金 | 账户 / 交易 / 账单 | アカウント / 取引 / 請求書 | Accounts / Transactions / Invoices |
| 发起方名菜单 | 公开主页 / 商品 / 素材库 / 发起方资料 / 店员 / 合作权益 / 邮件服务器 | 公開ページ / 商品 / 素材ライブラリ / 主催者情報 / スタッフ / 協賛特典 / メールサーバー | Public page / Products / Asset library / Sponsor profile / Staff / Sponsored benefits / Mail server |

"平台的消息"（プラットフォームからのメッセージ / Platform messages）不在菜单中（画板 S6a，需求方 2026-12-14），页面 `/company/inbox` 由首页的待办打开；同样的公告在学者 › 通知与公告 › 平台公告。

发起方名菜单的下半部分：账户与安全 / 语言与外观 / 退出登录（语言与外观是账户页的一节）。

资金的"账户"下的视图：学分钱包 / 平台费账户 / AI 额度（クドスウォレット / プラットフォーム利用料アカウント / AI クレジット；Kudos wallet / Platform fee account / AI credit）。
学者的"领奖"下的视图：到店 / 现金 / 电子（店頭 / 現金 / デジタル；In store / Cash / Digital）。

## 写法

- **英文**：两个称呼当作专有的称呼，首字母大写，写成不随称呼变形的样子："the Sponsor"、"a Learner"、"Sponsors' pages"。动词 sponsor（赞助）照常小写。需求方 2026-12-29：英文的学者叫 Learner，不再用 Taker（与 2026-12-19 日文改用"学者"同类，只改显示的文字）。
- **日文**：不加"様"；"主催者"与"学者"直接放进句子（"主催者のウォレット"、"学者に表示"、"学者向け"）；敬语的句子里可写"学者の方"。"学者"是汉字名词，与其他汉字相连时注意读法（"活動テイカー"改为"アクティブな学者"，不写"活動学者"）。需求方 2026-12-19：日文也用"学者"，不再用"テイカー"（取代 F-F5 的日文称呼）。
- **中文**："发起方""学者"直接替换旧词；"学者人数"之类的组合照常用。
- 应用代表商店（Apple、Google）声明"不是活动的主办方 / 主催者 / sponsor"的那句话里，"主催者""sponsor"是法律上的意思，不是本表的称呼（`tools/quizbuks/store/listing.test.mjs` 只允许这一处）。

## 不在本次范围

- QuizBuks for Shopify（`backend/quizbuks-shopify`、`quizbuks-web/shopify*`、`storefront`）：不在首次上线；那里的"商户"指 Shopify 店铺，不是发起方。
- 发起方自定义称呼（Q91 §0-11 起的付费产品）。
- 已经由 `QB_SETUP` 建好的角色名（`QbSetupRecord` 只补从未有过的项）：已有安装中的角色名由管理员在平台管理系统中改一次（正式系统从空开始，不受影响）。
