# 帮助文案：发起方页面的菜单（F-F3；Q119a 改为顶部导航）

给发起方看的帮助文案（三语）。帮助中心的内容存在数据库里（FAQ 为 `QbFaqEntry`），**由内容管理员在平台管理系统的"FAQ"中发布**，改了不用重新部署；这里是文案的底稿，功能改了先改这里再请内容管理员照改。
Q109 的使用手册（F-C10）建立时，把下面的"帮助页"一节原样放进发起方的手册（`zh` / `ja` / `en` 各一份）。用词照 `docs/quizbuks/glossary.md`；`tools/quizbuks/terms/terms.test.mjs` 扫描本目录。

- 对象：发起方（FAQ 的 `audience` = `SPONSOR`）
- 分类：`ACCOUNT`
- 页面：发起方页面的菜单（`quizbuks-web/sponsor/src/shell/areas.ts`；名称在 `shell/messages.ts`，旧地址在 `shell/legacy-paths.json`）
- 参数（写进文案的是缺省值，改了参数时同步改这里）：手机底部菜单 `qb.sponsor.bottom-bar` = 今天、发布、学者、资金

## 帮助页

### 中文 · 菜单在哪里

**菜单**：页面最上面一行是 6 个区域：今天、知识问答（全部知识问答）、发布（全部发布）、学者（领奖、对话、通知与公告、邀请名单、自定义项目）、技能（技能图、成就）、资金（账户、交易、账单）。每个区域里的页面在标题下的一排标签中切换。每个标签都有自己的地址，可以加书签。

**右上角你的发起方名**：点开是你自己的页面：平台的消息（带未读数）、公开主页、商品、素材库、店员、挑战与成就、发起方资料、邮件服务器、合作权益（只在你有合作权益时出现）；下面是账户与安全、语言与外观和退出登录。旁边的"?"是帮助。

**今天的"要你处理的"**："今天"按先后列出需要你做的事：在店里等你确认领奖的学者、学者发来的消息、要发出的电子奖品、平台要你处理的消息、快不够的学分钱包、账单等。点一行直接去处理它的页面；没有的项目不显示，全部处理完时写明。下面是进行中的发布与"钱"（学分钱包、平台费账户与 AI 额度还剩多少）。

**提交后的发布**：发布是一页，各节只读：上线后最上面是实况，其后是概况、知识问答、奖励、谁能看与谁能答、分享与二维码、费用；原来各标签的地址打开对应的一节，统计仍在"统计"页。草稿也是一页，分节填写。

**手机上**：底部有今天、发布、学者、资金四项；左上角的菜单按钮打开全部区域和你名字下的各项。

**新建**：顶部的"＋ 新建"在任何页面都能用：新建知识问答、发布、通知、技能图或成就。

**原来的页面在哪里**：
- 资源库、知识问答 → 素材与文字 → 你的发起方名 → 素材库（商品 → 你的发起方名 → 商品）
- 知识结构图（发布 → 知识结构图）、技能与成就 → 技能 → 技能图
- 奖品与兑换（到店、现金、电子）→ 学者 → 领奖（一页，按"等你处理 · 现金待付 · 电子待发 · 有争议"筛选）
- 客户与消息（对话、通知与公告）→ 学者（对话、通知与公告；平台的公告在发起方名菜单的"平台的消息"）
- 发布页里的邀请名单 → 学者 → 邀请名单（发布页留一行链接）
- 学分钱包、平台费账户、AI 额度 → 资金 → 账户
- 首页 → 今天
- 发起方中心 → 右上角你的发起方名（概况、企业认证与你的运营商在"发起方资料"，基本信息与统计在"公开主页"，证书在"挑战与成就"）
- 头像菜单 → 右上角你的发起方名；帮助 → "?"

原来的地址和书签照常可用，会自动转到新的位置。

### 日本語 · メニューの場所

**メニュー**：ページのいちばん上の行に 6 つのエリアがあります：今日、クイズ（すべてのクイズ）、公開（すべての公開）、テイカー（賞品の受け取り、やり取り、お知らせ、招待リスト、カスタム項目）、スキル（スキルマップ、実績）、資金（アカウント、取引、請求書）。各エリアのページは、タイトルの下に並ぶタブで切り替えます。タブにはそれぞれのアドレスがあり、ブックマークできます。

**右上の主催者名**：あなた自身のページが開きます：プラットフォームからのメッセージ（未読数つき）、公開ページ、商品、素材ライブラリ、スタッフ、チャレンジと実績、主催者情報、メールサーバー、協賛特典（協賛特典があるときだけ表示）。その下にアカウントとセキュリティ、言語と表示、ログアウトがあります。となりの「?」はヘルプです。

**今日の「対応が必要なこと」**：「今日」には、あなたを待っていることが急ぐ順に並びます：店頭で賞品の確認を待っているテイカー、テイカーからのメッセージ、送るデジタル賞品、対応を求めるプラットフォームからのメッセージ、残りが少ないクドスウォレット、請求書など。行を押すと対応するページが開きます。ないものは表示されず、すべて済んだときはそう表示されます。その下に実施中の公開と「お金」（クドスウォレット、プラットフォーム利用料アカウント、AI クレジットの残り）が並びます。

**提出後の公開**：公開は 1 ページで、各節は読み取り専用です。実施が始まるといちばん上に実況、続いて概要、クイズ、報酬、見られる人と答えられる人、共有と QR コード、費用が並びます。以前の各タブのアドレスは対応する節を開き、統計はこれまでどおり「統計」ページにあります。下書きも 1 ページで、節ごとに入力します。

**スマートフォンでは**：下部に今日、公開、テイカー、資金の 4 つがあります。左上のメニューボタンで、すべてのエリアと主催者名の下の項目を開きます。

**新規作成**：上部の「＋ 新規作成」はどのページからでも使えます：新しいクイズ、公開、お知らせ、スキルマップ、実績。

**以前のページの場所**：
- リソースライブラリ、クイズ → 素材とテキスト → 主催者名 → 素材ライブラリ（商品 → 主催者名 → 商品）
- 知識マップ（公開 → 知識マップ）、スキルと実績 → スキル → スキルマップ
- 景品と引き換え（店頭、現金、デジタル）→ テイカー → 賞品の受け取り
- お客様とメッセージ（やり取り、お知らせ）→ テイカー（プラットフォームのお知らせは主催者名のメニューの「プラットフォームからのメッセージ」）
- 公開ページの招待リスト → テイカー → 招待リスト（公開ページにリンクが残ります）
- クドスウォレット、プラットフォーム利用料アカウント、AI クレジット → 資金 → アカウント
- ホーム → 今日
- 主催者センター → 右上の主催者名（概要、企業認証、運営パートナーは「主催者情報」、基本情報と統計は「公開ページ」、証明書は「チャレンジと実績」）
- アバターのメニュー → 右上の主催者名。ヘルプ → 「?」

以前のアドレスやブックマークもそのまま使えます。新しい場所に自動で移動します。

### English · Where things are

**The menu**: the top row holds six areas: Today, Quizzes (All quizzes), Publications (All publications), Takers (Prize claims, Conversations, Notices & announcements, Invitation lists, Custom items), Skills (Skill maps, Achievements) and Money (Accounts, Transactions, Invoices). The pages of an area are the tabs under its title. Every tab has an address of its own, so you can bookmark it.

**Your Sponsor name at the top right**: it opens your own pages: Platform messages (with the unread count), Public page, Products, Asset library, Staff, Challenges & achievements, Sponsor profile, Mail server and Sponsored benefits (only when you have them); then Account & security, Language & appearance and Sign out. The "?" beside it is the help.

**"Needs you" on Today**: "Today" lists what waits for you, most urgent first: Takers waiting in store for you to confirm a prize, messages from Takers, digital prizes to send, platform messages that ask for something, a Kudos wallet running low, invoices and so on. A row leads straight to the page that handles it; rows with nothing are left out, and the block says when all is done. Below are the running publications and "Money" (what is left in the Kudos wallet, the platform fee account and the AI credit).

**A submitted publication**: a publication is one page of read-only sections: once it runs, the live figures come first, then Overview, Quiz, Rewards, Who can see and answer, Share & QR code, and Fees; the addresses of the old tabs open the matching section, and the statistics are still on the "Statistics" page. A draft is one page too, filled in section by section.

**On a phone**: the bottom menu has Today, Publications, Takers and Money; the menu button at the top left opens every area and the items under your name.

**New**: "+ New" at the top works from any page: a new quiz, publication, notice, skill map or achievement.

**Where the pages you knew went**:
- Resource library, and Quizzes → Media & texts → your Sponsor name → Asset library (Products → your Sponsor name → Products)
- Knowledge maps (Publications → Knowledge maps), and Skills & achievements → Skills → Skill maps
- Prizes (in store, cash, digital) → Takers → Prize claims
- Customers & messages (Conversations, Notices & announcements) → Takers (the platform's announcements are under "Platform messages" in the menu of your Sponsor name)
- The invitation list on a publication's page → Takers → Invitation lists (the publication's page keeps a link)
- Kudos wallet, Platform fee account, AI credit → Money → Accounts
- Home → Today
- Sponsor hub → your Sponsor name at the top right (Overview, company verification and your operator on "Sponsor profile", Basics and Statistics on "Public page", Certificates on "Challenges & achievements")
- The avatar menu → your Sponsor name at the top right; Help → "?"

Your old addresses and bookmarks keep working: they take you to the new place.
