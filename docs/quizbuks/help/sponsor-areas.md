# 帮助文案：发起方页面的菜单（F-F3；Q119a 改为顶部导航）

给发起方看的帮助文案（三语）。帮助中心的内容存在数据库里（FAQ 为 `QbFaqEntry`），**由内容管理员在平台管理系统的"FAQ"中发布**，改了不用重新部署；这里是文案的底稿，功能改了先改这里再请内容管理员照改。
Q109 的使用手册（F-C10）建立时，把下面的"帮助页"一节原样放进发起方的手册（`zh` / `ja` / `en` 各一份）。用词照 `docs/quizbuks/glossary.md`；`tools/quizbuks/terms/terms.test.mjs` 扫描本目录。

- 对象：发起方（FAQ 的 `audience` = `SPONSOR`）
- 分类：`ACCOUNT`
- 页面：发起方页面的菜单（`quizbuks-web/sponsor/src/shell/areas.ts`）
- 参数（写进文案的是缺省值，改了参数时同步改这里）：手机底部菜单 `qb.sponsor.bottom-bar` = 首页、发布、学者、资金

## 帮助页

### 中文 · 菜单在哪里

**菜单**：页面最上面一行是 6 个区域：首页、知识问答（全部知识问答、素材与文字、商品）、发布、技能与成就（技能图）、学者（领奖、对话、通知与公告、邀请名单、自定义项目）、资金（账户、交易、账单）。每个区域里的页面在标题下的一排标签中切换；有的标签下面还有一排小按钮（例如素材与文字的"全部 · 素材 · 文字 · 奖品"）。每个标签和小按钮都有自己的地址，可以加书签。

**右上角你的名字**：点开是你作为发起方的一切：公开主页、发起方资料、店员、挑战与成就、合作权益（只在你有权益角色时出现；没有时，"发起方资料"中的"合作权益"卡片带你去看怎样开通）、邮件服务器；下面"我"一组是账户与安全、语言、外观和退出。旁边的"?"是帮助。

**首页的"待我处理"**：首页的问候下面列出现在要你去做的事，每一条是数目和一句话，点一下就到处理它的页面：待确认的领取（学者 → 领奖 → 到店）、待发送或有争议的电子奖品（学者 → 领奖 → 电子）、有学者新消息的对话（学者 → 对话）、预算不足的发布和审核中的发布（发布）、等待充值的奖励（资金 → 账户 → 学分钱包）、逾期未付的账单和平台费账户不够支付的账单（资金 → 账单）、即将到期的赠送额度（资金 → 账户 → 平台费账户）、审核中的公开主页（你的名字 → 公开主页）、审核中的共享视频和等你确认的我的视频使用台账（知识问答 → 素材与文字 → 素材）、还没填完的资料（你的名字 → 发起方资料）。没有的事不显示；都处理完了会告诉你。"学者"旁边的数字是待确认的领取、待发送或有争议的电子奖品与未读对话之和。通过入驻审核前，首页只有问候和"待我处理"（申请的审核、还没填完的资料）。

**提交后的发布**：发布的详情页有七个标签，每个都有自己的地址，可以加书签：概况、题目与版本、受众、奖励、费用、统计、分享与二维码。草稿仍用向导打开。预览页的学者页面分"说明、奖励、资料、规则"四个标签，与 App 一致。

**手机上**：底部有首页、发布、学者、资金四项；左上角的菜单按钮打开全部区域和你名字下的各项。

**新建**：顶部的"＋ 新建"在任何页面都能用：新建知识问答、新建发布、发通知、导入发布设置、新建素材或文字。

**原来的页面在哪里**：
- 资源库 → 知识问答 → 素材与文字（商品 → 知识问答 → 商品）
- 知识结构图 → 技能与成就 → 技能图
- 奖品与兑换（到店兑换、现金奖励、电子奖品）→ 学者 → 领奖
- 客户与消息（对话、通知与公告）→ 学者（对话、通知与公告；平台的公告也在发起方名菜单的“平台的消息”）
- 奖品与兑换（到店、现金、电子）→ 学者 → 领奖（一页，按“等你处理 · 现金待付 · 电子待发 · 有争议”筛选）
- 发布页里的邀请名单 → 学者 → 邀请名单（发布页留一行链接）
- 学分钱包、平台费账户、AI 额度 → 资金 → 账户
- 发起方中心 → 右上角你的名字（概况与企业认证在"发起方资料"，基本信息与统计在"公开主页"，证书在"挑战与成就"）
- 头像菜单 → 右上角你的名字下的"我"；帮助 → "?"

原来的地址和书签照常可用，会自动转到新的位置。

### 日本語 · メニューの場所

**メニュー**：ページのいちばん上の行に 6 つのエリアがあります：ホーム、クイズ（すべてのクイズ、素材とテキスト、商品）、公開、スキルと実績（スキルマップ）、テイカー（景品の受け取り、やり取り、お知らせ）、資金（アカウント、取引、請求書）。各エリアのページは、タイトルの下に並ぶタブで切り替えます。タブによっては、その下に小さなボタンが並びます（たとえば素材とテキストの「すべて・素材・テキスト・賞品」）。タブと小さなボタンにはそれぞれのアドレスがあり、ブックマークできます。

**右上のあなたの名前**：主催者としてのあなたのすべてが開きます：公開ページ、主催者情報、スタッフ、チャレンジと実績、協賛特典（特典の権限があるときだけ表示。ないときは「主催者情報」の「協賛特典」カードから開きかたを確認できます）、メールサーバー。その下の「わたし」には、アカウントとセキュリティ、言語、表示、ログアウトがあります。となりの「?」はヘルプです。

**ホームの「対応が必要なこと」**：ホームのあいさつの下に、今あなたが対応することが並びます。一つひとつが件数と一文で、押すとそれを処理するページにそのまま移動します。確認待ちの受け取り（テイカー → 景品の受け取り → 店頭）、送付待ちまたは異議ありのデジタル賞品（テイカー → 景品の受け取り → デジタル）、テイカーから新しいメッセージが届いたやり取り（テイカー → やり取り）、予算が足りない公開と審査中の公開（公開）、チャージ待ちの報酬（資金 → アカウント → クドスウォレット）、支払期限を過ぎた請求書とプラットフォーム利用料アカウントでは支払えない請求書（資金 → 請求書）、まもなく期限が切れる付与クレジット（資金 → アカウント → プラットフォーム利用料アカウント）、審査中の公開ページ（あなたの名前 → 公開ページ）、審査中の共有動画と確認待ちの自分の共有動画の利用台帳（クイズ → 素材とテキスト → 素材）、未入力の項目（あなたの名前 → 主催者情報）。対応することがないものは表示されず、すべて済んだときはそう表示されます。「テイカー」の横の数字は、確認待ちの受け取り、送付待ちまたは異議ありのデジタル賞品、未読のやり取りの合計です。申請が承認されるまで、ホームにはあいさつと「対応が必要なこと」（申請の審査、未入力の項目）だけが表示されます。

**提出後の公開**：公開の詳細ページには 7 つのタブがあり、それぞれ専用のアドレスがあるのでブックマークできます：概要、クイズとバージョン、対象、報酬、費用、統計、共有とQRコード。下書きはこれまでどおりウィザードで開きます。プレビューのテイカー向けページも、アプリと同じ「説明・報酬・資料・ルール」の 4 つのタブに分かれます。

**スマートフォンでは**：下部にホーム、公開、テイカー、資金の 4 つがあります。左上のメニューボタンで、すべてのエリアとあなたの名前の下の項目を開きます。

**新規作成**：上部の「＋ 新規作成」はどのページからでも使えます：新しいクイズ、新しい公開、お知らせを送る、公開の設定を読み込む、素材やテキストの新規作成。

**以前のページの場所**：
- リソースライブラリ → クイズ → 素材とテキスト（商品 → クイズ → 商品）
- 知識マップ → スキルと実績 → スキルマップ
- 景品と引き換え（店頭での引き換え、現金報酬、デジタル賞品）→ テイカー → 景品の受け取り
- お客様とメッセージ（やり取り、お知らせ）→ テイカー
- クドスウォレット、プラットフォーム利用料アカウント、AI クレジット → 資金 → アカウント
- 主催者センター → 右上のあなたの名前（概要と企業認証は「主催者情報」、基本情報と統計は「公開ページ」、証明書は「チャレンジと実績」）
- アバターのメニュー → 右上のあなたの名前の下の「わたし」。ヘルプ → 「?」

以前のアドレスやブックマークもそのまま使えます。新しい場所に自動で移動します。

### English · Where things are

**The menu**: the top row holds six areas: Home, Quizzes (All quizzes, Media & texts, Products), Publications, Skills & achievements (Skill maps), Takers (Prize claims, Conversations, Notices & announcements) and Money (Accounts, Transactions, Invoices). The pages of an area are the tabs under its title; some tabs have a row of small buttons under them (Media & texts: "All · Media · Texts · Prizes"). Every tab and small button has an address of its own, so you can bookmark it.

**Your name at the top right**: everything about you as a Sponsor: Public page, Sponsor profile, Staff, Challenges & achievements, Sponsored benefits (only when you hold a benefit role; until then, the "Sponsored benefits" card on "Sponsor profile" shows how to open them) and Mail server; under "Me", account & security, language, appearance and signing out. The "?" beside it is the help.

**"To do" on the Home page**: under the greeting, the Home page lists what needs you now, each as a number and a line that takes you straight to the page that handles it: prize claims to confirm (Takers → Prize claims → In store), digital prizes to send or in dispute (Takers → Prize claims → Digital), conversations with a new message from a Taker (Takers → Conversations), publications short of budget and publications in review (Publications), rewards waiting for a top-up (Money → Accounts → Kudos wallet), overdue invoices and open invoices the platform fee account cannot cover (Money → Invoices), granted credit about to expire (Money → Accounts → Platform fee account), your public page in review (your name → Public page), shared videos in review and uses of your shared videos waiting for your confirmation (Quizzes → Media & texts → Media), and what is still to fill in (your name → Sponsor profile). What has nothing to do is not shown; when everything is done, it says so. The number beside "Takers" is the prize claims to confirm, the digital prizes to send or in dispute and the unread conversations together. Before your application is approved, the Home page has only the greeting and the "To do" list (the review of your application and the parts still to fill in).

**A submitted publication**: its page has seven tabs, each with an address of its own that you can bookmark: Overview, Quiz & version, Audience, Rewards, Fees, Statistics, and Share & QR code. A draft still opens in the wizard. The Taker's page in the preview is split into the App's four tabs: About, Reward, Materials and Rules.

**On a phone**: the bottom menu has Home, Publications, Takers and Money; the menu button at the top left opens every area and the items under your name.

**New**: "+ New" at the top works from any page: a new quiz, a new publication, sending a notice, importing publication settings, a new media item or text.

**Where the pages you knew went**:
- Asset library → Quizzes → Media & texts (Products → Quizzes → Products)
- Knowledge maps → Skills & achievements → Skill maps
- Prizes (In-store prizes, Cash rewards, Digital prizes) → Takers → Prize claims
- Customers & messages (Conversations, Notices & announcements) → Takers
- Kudos wallet, Platform fee account, AI credit → Money → Accounts
- Sponsor hub → your name at the top right (Overview and company verification on "Sponsor profile", Basics and Statistics on "Public page", Certificates on "Challenges & achievements")
- The avatar menu → "Me" under your name at the top right; Help → "?"

Your old addresses and bookmarks keep working: they take you to the new place.
