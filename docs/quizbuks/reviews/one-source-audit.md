# 同一样东西只来自一处：审查（2026-12-15）

起因：官方标志由每个页面各自判断"是否官方"再画，迷你网站漏了判断，首页是标志、迷你网站是粉色圆点。
需求方：「如果那两个页面的 logo 不是来自一个地方，说明你的设计有问题」。

规则：**同一样东西只在数据（一个模板列 / 一个 Java 方法）或一个组件 / 一个函数里定一次，各页只显示，不按页面特判。**

范围：`backend/quizbuks`（Java 与 `queries/qb/**`）、`quizbuks-web/app`、`quizbuks-web/sponsor`、运营与后台扩展 `backend/quizbuks/admin-extension`。
基线 `origin/1.3/quizbuks` @ `bf78b091b`（#1104 合并后）。只读审查，没有改代码。

缩写：`Q` = `backend/quizbuks/src/main/resources/queries/qb`，`A` = `quizbuks-web/app/src`，`S` = `quizbuks-web/sponsor/src`，`X` = `backend/quizbuks/admin-extension/src`。
`A/qb` 与 `S/qb` 是逐字相同的两份（CI `diff -r`，`quizbuks-web/CLAUDE.md` §共用代码），下文 `qb/…` 指两份。它们算同源。

判定：
- **同源**：只有一处。
- **抄写一致**：同一条规则写在几处，今天碰巧一致（或靠测试对齐），改一处就会分叉。
- **已不一致**：几处今天已经给出不同的结果。

与正在进行的开发的关系：
- **官方标志改为数据唯一来源**（#1104 后续）：§1.4 只记录、不重复提案。
- **三语第 3 包**（其余模板按界面语言）：§1.1、§2.2、§3.1 的"名字 / 标题 / 奖品名不按界面语言"属于其范围，只记录。
- **三语第 4 包**（语言检查）：可以顺带加 §5 的检查。

---

## 0. 结论

1. **「N 人已答」计的是次数，不是人。**
   - 来源：所有学者看到的已答数都读 `QbPublicationCounter.completions`，`play/AttemptFinishing.java:648` 每次交卷 +1，重答一轮也 +1（`play/CLAUDE.md`）。
   - 结果：staging 上一个账号答 6 次即「6 人已答」。
   - 同一问答的数字在三处不同：发起方的发布行读实时计数，开始页面板读约 5 分钟前的分析快照，预览写死 0。
2. **发起方的名字、字母头像、颜色各页各算**，已不一致。
   - 名字的语言：首页、开始页、迷你网站按界面语言；历史、知识结构图、钱包、通知、对话、领奖、分享页用原文。
   - 字母头像的底色：有三种规则（按名字哈希 / 品牌绿 / 发起方台的固定色）。
   - 颜色按名字文字哈希：同一发起方切换语言后变色，在首页与在历史里也不同色。
3. **剩余时间有六套实现**：首页卡片「还剩 2天5小时」，同一问答的开始页「还剩 2天」。另有两种算天数的方法（满 24 小时 / 跨日历日），以及设备时钟与服务器时钟混用。
4. **奖励的说法不一**：
   - 同一张 `CLAIMED` 的到店领奖单，结果与历史页写「店员确认中」，领奖与通知页写「等发起方交付」。
   - 奖品名有三种取法。
   - 日元有五个格式函数，其中一个带空格「¥ 1,234」。
5. **发布状态的显示名有七套**（「预算不足 / 资金不足 / 余额不足」「待开始 / 等待开始 / 未开始」），发起方台的「已结束仍为 LIVE」行显示「今天结束」。
6. **学者的显示名、字母、颜色没有共用函数**：
   - 字母函数有五个，颜色按 userId / handle / 名字三种键。
   - 侧栏的学分数与成就数不是所链接页面的那个数。

---

## 1. 发起方

### 1.1 显示名（公司名，三语）

| 出现处 | 来源 | 语言 |
|---|---|---|
| 首页 `Q/app/feed.sql:302-304`；开始页 `Q/app/publication.sql:396-398` | `CASE companyUntranslated … qb_text(companyTranslations,'company',:__language,company)` | 界面语言 |
| 迷你网站 `Q/public/sponsor-page.sql:51-53` | 同一表达式，用 `:languages` 的第一个 | 同一行的标语、介绍用 `dl.lang`（`:45`），**一行两种规则** |
| 分享页 `Q/public/publication.sql:77` | `sp.company` 原文 | 无 |
| `Q/app/` 下：`trees.sql:62`、`history.sql:85`、`prizes.sql:74`、`ledger.sql:50,95`、`conversations.sql:41`、`conversation-blocks.sql:20`、`staff-of.sql:21`、`frequent-sponsors.sql:45`、`search-sponsors.sql:42`、`criterion-sponsors.sql:34`、`sponsor-criteria.sql:45`、`blocks.sql:37`、`my-sponsor.sql:20`、`redemptions.sql:42`、`cash-rewards.sql:42`、`referral-links.sql:64`、`inbox.sql:126,221`、`achievements.sql:185,221,243`、`tree.sql:133`；以及 `public/taker-skills.sql:58` | 原文 `company` | 无 |

前端取名的写法：

| 写法 | 位置 |
|---|---|
| `sponsorShown`（`qb/sponsorShown.ts:22`）：平台的给品牌名，否则 `company \|\| contactName` | 只有 `HistoryPage.tsx:155`、`ReviewPage.tsx:70`、`ResultPage.tsx:1006`、`PlayPage.tsx:111` 用它 |
| 手写 `company ?? contactName`（`??` 不跳过空字符串，也不看平台） | `qb/view/FeedCard.tsx:183`、`qb/view/PublicationContent.tsx:160`、`A/pages/PublicationPage.tsx:263`、`A/shorts/ShortsViewer.tsx:93,466`、`ShortsMenu.tsx:55`、`SearchResultRow.tsx:56`、`BlockMenu.tsx:63`、`BlockedNotice.tsx:27`、`ProfilePage.tsx:374` |
| 自己的 `ownerName` | `A/maps/MapsPage.tsx:201`、`ProfilePage.tsx:193` |
| `[company, contactName, card.name].find(nonblank)` | `ShortsViewer.tsx:81` |
| `company ?? contactName ?? handle` | `A/pages/SearchPage.tsx:280` |
| `tQb('brand')`，不是 `brandNameIn` | `A/certificates/PublicCertificates.tsx:521` |

**判定：已不一致**（三语第 3 包的范围）。
- 同一发起方在首页、开始页、迷你网站显示译名，在历史、知识结构图、钱包、通知、对话、领奖、分享页显示原文。
- `feed.sql` 没有 `treeOwnerKind`：平台知识结构图上的问答在首页显示发布者公司名，在开始页、历史中显示品牌名。`sponsorShown.ts:18` 的注释说首页照此规则，实际做不到。

建议的唯一来源：
- SQL：一个函数 `qb_sponsor_name(sponsor, :__language)`，同 `qb_text` 一样建在迁移中，学者端所有模板都用它。
- 前端：只用 `sponsorShown`，删去十处手写。

### 1.2 头像、字母头像、底色

数据同源：都读 `QbSponsor.avatar`。`trees.sql:64` 另要求 `reviewStatus='APPROVED'`，其他模板不要求；这一点要核对是否有意。

共用组件 `qb/view/SponsorPicture.tsx:14`：官方给品牌标志，否则头像，否则 `initialOf` + `sponsorBackground(name)`。用它的有 MapsPage、Inbox、InboxItem、PassShow、Profile、KudosMethod、Wallet、StaffDesk、StaffAccount、SearchResultRow、Redeem、Player、FeedCard、PublicationContent、SponsorRow，以及 `ConversationPages.tsx:75,123`。对话页把 avatar 写死为 `null`，虽然 `conversations.sql:42` 返回了 `sponsorAvatar`，所以对话里永远是字母。

自己画字母或头像的：

| 位置 | 底色 | 首字 |
|---|---|---|
| 迷你网站 `A/share/SponsorPage.tsx:106-110`（粉点即此处） | `sponsorBackground(p.company)` | `Array.from(company)[0]` |
| 分享页 `A/share/SharePage.tsx:130-132`（本地另有一个也叫 `SponsorRow` 的组件） | 哈希 | 不 trim |
| `A/shorts/ShortsViewer.tsx:78-85` | 哈希 | `initialOf` |
| `A/pages/ReviewPage.tsx:175-182` | 哈希 | `charAt(0)` |
| `A/pages/ResultPage.tsx:787-795` `LeadAvatar` | 哈希 | `charAt(0)` |
| `A/certificates/CertificateDetailPage.tsx:124` | 哈希 | `Array.from` |
| `A/blocks/BlockList.tsx:58` | 哈希 | `Array.from` |
| `A/certificates/PublicCertificates.tsx:321-325` `BadgeIssuer` | **`bg-primary`** | `Array.from` |
| `A/questions/QuestionsPage.tsx:84` | **`bg-primary`** | `charAt` |
| `A/conversation/ThreadPage.tsx:196` | **`bg-primary`** | `charAt` |
| `A/inbox/InboxPage.tsx:138-141`（平台的行） | 绿底字母。同一条进入详情 `InboxItemPage.tsx:81` 是 `BrandMark` | — |
| 发起方台自己的头像：`S/shell/SponsorMenu.tsx:24,61`、`S/today/TodayPage.tsx:172`、`S/apply/ApplyPage.tsx:119,644`、`S/page/PagePreview.tsx:41,78` | **`bg-qb-desk-avatar`** | 另三个 `initialOf`，空时给 `'?'` / `'·'` / `''` |

**判定：已不一致。**
- 底色有三种规则，首字函数至少五个。
- 颜色按名字文字取：与 §1.1 叠加后，同一发起方在首页（译名）与历史（原文）中颜色不同，切换界面语言也会变色。
- 迷你网站的预览 `PagePreview`（圆角方块、台色）与真正的迷你网站（圆形、哈希色）不一样。

建议的唯一来源：只用 `SponsorPicture`（带 `official`）；颜色键改为 `sponsorId`（不随语言变）；首字函数只留 `initialOf` 一个。

### 1.3 封面（迷你网站）

数据同源：`QbSponsorPage.cover`，见 `public/sponsor-page.sql:48`、`admin/sponsor-pages.sql:62`。没有封面时的占位不同：真页面用 `CoverPlaceholder seed={handle}`（`SponsorPage.tsx:118`），预览 `S/page/PagePreview.tsx:77` 是灰块。**判定：占位不一致。**

### 1.4 官方与否（进行中的包的范围，只记录）

- **SQL**：
  - 判断各自重写：`feed.sql:127-131,306-309`、`publication.sql:144-148,571-574`、`trees.sql:68-71`、`sponsor/condition-achievements.sql:34-42`、`sponsor/platform-achievements.sql:19-28`、`system/audience-count.sql:48,89`。
  - 大小写处理不同：`feed.sql:308` 用 `lower()`，`:165` 与 `audience-count.sql:89` 不用。
  - 不返回官方列的模板：`sponsor-page`、`search-sponsors`、`frequent-sponsors`、`inbox`、`conversations`、`history`、`ledger`、`prizes`、`staff-of`、`criterion-sponsors`、`my-sponsor`、`achievements`。
- **Java**：
  - 比较方式不同：`AchievementProcesses.java:239-244` 与 `TreeProcesses.java:621-626` 只 trim、区分大小写；`NodeCertificates.java:370-374` 与 `AchievementRecords.java:200` 精确比较；`AchievementRevocations.java:157` 区分大小写；`Retakes.java:68` 用 `equalsIgnoreCase`。
- **前端**：
  - 有两个概念：平台自己的（`treeOwnerKind/ownerKind==='PLATFORM'`）与官方发起方（`officialPublisher/officialOwner`）。各页自己组合：`MapsPage.tsx:197`、`ReviewPage.tsx:69-74`、`PlayPage.tsx:112-114`、`ResultPage.tsx:1013`（只看 PLATFORM）与 `:1047`（只看 officialPublisher）、`PublicationPage.tsx:238`、`PublicationContent.tsx:178-190`、`ShortsViewer.tsx:79`、`FeedCard.tsx:224`、`SearchPage.tsx:281`。
  - 不传 `official` 的页面：迷你网站、分享页、`SponsorRow`、通知列表与详情、Profile、钱包、对话、店员、证书详情、屏蔽列表。
  - 同一组件 `SearchSponsorRow` 由 feed 数据驱动时显示标志（`:281`），由 `search-sponsors` 驱动时显示字母（`:156`）。
- **成就与证书的颁发者**：
  - 官方发起方的成就，Java 冻结为品牌名（`NodeCertificates.java:370`）；其知识结构图证书却冻结公司名（`:349-364` 只看 `ownerKind`）。
  - `app/achievements.sql:221,243` 对未获得的成就返回公司名。结果是同一成就获得前写公司名、获得后写品牌名。

建议：交给进行中的包。验收时应覆盖上面列出的全部"不传 official"的页面与 Java 的大小写规则，而不只是迷你网站。

### 1.5 认证标记

- 数据同源：`QbSponsorVerification.domain`。
- 组件不同源：共用组件 `qb/VerifiedMark.tsx:7` **没有调用者**。学者端只在 `A/share/site/AboutTab.tsx:103-110` 自己画一个盾牌与文字；运营端用自己的字符串（`X/FeatureApplicationPage.tsx:218`）。首页、开始页、搜索里名字旁都没有认证标记。

**判定：组件不同源。** 需要请需求方定：名字旁是否显示认证标记。显示就全用 `VerifiedMark`，不显示就删掉这个组件。

### 1.6 认证与证书的名字、颁发者

- `certificationName`（`qb/certifications.ts:39`）对 `sp:` 键读行里的 `certificationNames`。运营端自有一份 `X/certificate-state.ts:16-25`，只查 `certification.names.<键>`，而 `Q/admin/certificates.sql` 不返回 `certificationNames`，所以运营看到的是原始的 `sp:<id>`。
- 颁发者名：`public/certificate.sql:49` 用 `coalesce(冻结的 issuerName, 现在的 company)`，`public/taker-page.sql:75` 只用现在的 `company`。

**判定：已不一致。**

### 1.7 品牌名、品牌标志

- 品牌名有几处来源：`brandNameIn`（`sponsorShown.ts:13`）、`tQb('brand')`（`PublicCertificates.tsx:113,521`）、`brandName(...)`（`ResultPage.tsx:1021`、`BecomeSponsorPage.tsx:299`），以及 Java 冻结的英文 `PLATFORM_ISSUER_KEY`（`NodeCertificates.java:361`）。
- 约 20 个页面直接放 `BrandMark`，不经 `SponsorPicture official`。

**判定：抄写一致。**

---

## 2. 问答 / 发布

### 2.1 已答数（「N 人已答」）——最严重

| 出现处 | 文字 | 来源 | 人还是次 |
|---|---|---|---|
| 首页卡片 `qb/view/FeedCard.tsx:317-319` | 👥 N（读屏「N 人答过」） | `app/feed.sql:299` `n.completions` | **次** |
| 开始页 `qb/view/PublicationContent.tsx:230`（`start.answered`） | N 人已答 | `app/publication.sql:413` `n.completions` | **次** |
| 官方问答 `A/pages/PublicationPage.tsx:243` → `A/become/messages.ts:193` | 长期开放 · N 人已答 | 同上 | **次（staging 的「6 人已答」）** |
| 发起方预览（卡片与开始页）`S/preview/model.ts:106` | 0 / 0 人已答 | **写死 0**，已上线的发布也是 0 | 错 |
| 发起方开始页面板 `S/publishing/StartPagePanel.tsx:92,134` | N 人已答 | `sponsor/analytics-overview.sql:78,106` 分析快照（约 5 分钟一次） | 次，**滞后** |
| 发起方实时数字 `S/publishing/LiveFigures.tsx:145` | 人答了 | 同一快照 | 次，滞后 |
| 发起方发布行 `S/rows/PublicationRow.tsx:143` | N 人答 | `sponsor/publications.sql:87` 实时计数 | 次 |
| 发起方知识问答行 `S/content/library.ts:109` | 312 人答过 | `sponsor/quizzes.sql:89` 各期 `sum(completions)` | 次，且跨期相加 |
| 发起方分析 `S/analytics/PublicationAnalyticsPage.tsx:93,249` | 完成人数 | 快照；`sponsor/analytics-languages.sql:54` `count(*)` | 次 |
| 学者「我的发起方」`A/mysponsor/MySponsorPage.tsx:212` | 已答 N | `app/sponsor-publications.sql:44` | 次 |
| 学者主页 `A/profile/ProfilePage.tsx:326` | 答过 N 次 | `app/frequent-sponsors.sql:36` `count(*)`，**去掉**暂定不合格 | 次（说法正确） |
| 迷你网站贡献 `A/share/site/ContribTab.tsx:82,178` | N 人次 | `app/sponsor-contrib.sql:67` `count(*)`，**不去掉**暂定不合格 | 次（说法正确，筛选与上一行不同） |
| 运营发布列表 `X/PublicationsPage.tsx:132` | Completed | `admin/publications.sql:73` | 次 |
| 投资人指标 `admin/investor-metrics.sql:95`、`investor-sponsors.sql:41` | — | 人用 `count(DISTINCT userId)`，次用 `count(*)` | 正确区分 |
| 发起方成就 `sponsor/achievements.sql:90`；`QbTreeNodeCount.answeredUnlit`；`sponsor/money-ledger.sql:151` | — | `count(DISTINCT …)` | 人 |

**判定：已不一致。**
- 没有任何列存"答过的人数"。凡是写「人已答 / 人答」的都是次数计数。
- 发起方对同一发布看到三个不同的数：实时、滞后的快照、0。
- `completions` 同时用于名额与预算的判断（`AttemptRules`、`feed.sql:393` 的 `maxWinners`），不能简单改它的含义。

建议的唯一来源（需求方定说法后二选一）：

- **A（推荐）**：在计数旁另记人数 `takers`。交卷时若该学者在该发布上还没有完成过就 +1，在已有的 `qb.pub:<发布>` 锁下进行，不增加语句。
  - 学者与发起方所有写「人」的地方只读这一列。
  - 次数保留给分析，并写成「人次」或「次」。
  - 预览读真实的列（草稿仍为 0）。
- **B**：保持次数，把所有「人已答」改为「人次」或「次」。

**已处理（2026-12-15，需求方定为「N 人合格」）**：不需要新列。发布计数器的 `passes` 只在合格的作答 +1，而作答表 `UNIQUE(user_id, publication_id)`（重答替换不合格的一行）使它就是合格的学者人数，这就是唯一来源。
首页（与搜索、视频流、技能图的卡片）、开始页、官方问答、发起方的发布行、知识问答行（各期之和）、预览（读发布行的 `passes`，草稿为 0）、开始页面板、实况与分析的「合格」（`qb.sponsor.analytics.overview` 的 `passed` 读实时计数，快照照旧给比率）、学者「我的发起方」与运营发布列表都读它；
文字只有 `qbview` 的 `passed`（`{{count, number}} 人合格` / `{{count, number}}人が合格` / `{{count, number}} passed`）。首页的「最多人合格」排序与「合格人数至少」筛选也改按它。一致性测试 `PassCountIT`。
仍按次数显示、未改的：实况的「N 人答了」（快照的 `completions`，S12 画板）与分析页的完成数（漏斗、趋势），交原型会话决定说法。

### 2.2 标题及其语言（三语第 3 包的范围）

| 规则 | 位置 |
|---|---|
| `translations -> dl.lang ->> 'name'`，`dl.lang` = 卡片提供的界面语言，否则卡片的主语言；不跳过空译文 | `app/feed.sql:212`、`app/publication.sql:317`（答题中用答题的语言，`:600-610`）、`app/history.sql:75` |
| `qb_text(…, :__language, …)`：跳过空译文，**不看**卡片是否提供该语言 | `app/sponsor-past-publications.sql:49`、`app/sponsor-events.sql:65` |
| 只有原文 `c.name` | `public/publication.sql:54`、`public/sponsor-page-publications.sql:43`、`public/certificate-earned.sql:66`、`app/referral-links.sql:39`、`app/sponsor-contrib.sql:58`、`app/prizes.sql:73`、`app/sponsor-publications.sql`、`app/achievements.sql:202` |
| 发起方预览 `S/preview/model.ts:139` | 预览别的语言时也是原文 `p.name` |
| 发起方开始页面板 `S/publishing/StartPagePanel.tsx:83` | 自己查 `p.translations[lang].name` |

**判定：已不一致。** 共有三种 SQL 规则，外加"无规则"。V176 注释说 `qb_text` 的规则写在三处（Java `QbTexts`、`qb/text.ts`、SQL），要一起改，而 feed、publication、history 三个模板不用它。

### 2.3 封面

- 按语言取封面 `coalesce(coverJa/Zh/En, cover)` 的：`feed.sql:220`、`publication.sql:322`、`history.sql:80`、`referral-links.sql:62`、三个 `public/*` 模板。
- 只用原封面的：`sponsor-past-publications.sql:51`、`sponsor-contrib.sql:59`、`sponsor-publications.sql`。
- 预览 `S/preview/model.ts:142` 与面板 `StartPagePanel.tsx:85` 不看 `p.covers`。
- 没有封面时：FeedCard 不显示，面板用 `CoverPlaceholder`，`qb/tree/NodeDetail.tsx:66` 自己画一块。

**判定：已不一致。** 发起方预览别的语言时看到的封面，不是学者看到的那张。

### 2.4 状态（开放、结束、即将开始）

| 位置 | 判断 | 时钟 |
|---|---|---|
| 首页 `feed.sql:372,384` | `status='LIVE' AND startAt <= :at < endAt` | `:at` 取自 `A/pages/FeedPage.tsx:493` 的 `new Date()`（**设备**） |
| 开始页 `publication.sql:419` | 同一表达式，抄写 | `:at` |
| 迷你网站的往期 `app/sponsor-past-publications.sql:82` | `ENDED OR (LIVE AND endAt <= :at)` | `:at` |
| 通知 `inbox.sql:157`、`inbox-unread.sql:71`；我的发起方 `app/sponsor-publications.sql:57` | 只看状态 | — |
| 发起方发布行 `S/rows/when.ts:22-43` | **只看状态**：LIVE 但已过 `endAt` 时 `days<=0`，显示「今天结束」 | 设备 |
| 发起方实时数字 `S/publishing/LiveFigures.tsx:50` | 状态 + `endAt` | 设备 |

发布状态的显示名有七套，已不一致：

| 文件 | SCHEDULED | PENDING_REVIEW | FUNDS_SHORT | LIVE（日 / 英） |
|---|---|---|---|---|
| `A/messages.ts:1301` | 待开始 | – | 余额不足 | 公開中 / Live |
| `S/publishing/messages.ts:888` | 待开始 | 待审核 | 预算不足 | 公開中 / Live |
| `S/rows/messages.ts:231-236` | 等待开始 | 审核中 | 资金不足 | – |
| `S/tree/skillMessages.ts:92` | 未开始 | – | 预算不足 | 公開中 / running |
| `S/scholars/invitations/messages.ts:76` | 待开始 | 审核中 | 余额不足 | – / Running |
| `S/criteria/messages.ts:83` | 待开始 | 审核中 | 资金不足 | 実施中 / running |
| `S/assets/libraryMessages.ts:155` | 待开始 | 审核中 | 预算不足 | – |

发起方钱包页用服务器字典的显示名（`S/wallet/WalletPage.tsx:75`），运营端颜色在 `X/status.ts`。

**判定：已不一致。**

建议的唯一来源：
- 一个"显示状态"：SQL 函数 `qb_publication_shown_status(status, startAt, endAt, :at)`，或者在卡片上算出 `shownStatus` 列，学者端与发起方行都读它。`:at` 来自服务器时间 `minuteNow()`。
- 一套显示名：放在服务器字典，或 `qb/` 中一份消息。

### 2.5 剩余时间、截止时间

| 函数 | 用处 | 规则 |
|---|---|---|
| `qb/view/timeLeft.ts:16` `timeLeft` | 首页卡片 `FeedCard.tsx:119`、搜索、迷你网站 `share/site/PublicationsTab.tsx:87` | 「2天5小时」；不足 1 天为 soon |
| `qb/view/startPage.ts:19` **同名** `timeLeft` | 开始页 `PublicationContent.tsx:453`、`S/publishing/StartPagePanel.tsx:91`、`S/page/PagePreview.tsx:61` | **只有天**「2天」 |
| `A/shorts/remaining.ts:16` | 视频流 | 只有天（抄的 startPage） |
| `qb/tree/NodeDetail.tsx:22` | 知识结构图卡片 | 只有天，没有 soon |
| `S/publishing/LiveFigures.tsx:50` | 发起方实时数字 | 只有天，且看状态 |
| `S/rows/when.ts` | 发起方行 | **按日历日**：跨午夜还剩 23 小时为「1 天」，不是 soon；学者同时看到的是警示色「23小时」 |

另有：`A/frame/days.ts:21` `daysLeft`（日历日，最少 0；通知详情用）、其抄本 `S/today/todo.ts:173`、`A/pages/result/model.ts:42` `daysLeft`（日历日，最少 1，过期为 null）、`A/pass/left.ts`（分钟**向上**取整）。

时钟也混用：首页 `at`、`PublicationContent`、面板、发起方行用设备时钟；视频流 `ShortsViewer.tsx:68` 用 `serverNow`。平台 `frontend` 的约定是 `minuteNow()`。

**判定：已不一致。** 同一问答在首页与开始页上的说法不同，soon 的门槛也不同。

建议的唯一来源：`qb/` 中只留一个 `timeLeft`（首页的形式），配一个 `TimeLeftText` 组件，所有显示截止的地方都用它。"还剩几天"的日历日版本只用于真正按日期截止的东西（领奖期限），只留一份。时钟一律 `minuteNow()`。

### 2.6 合格线与题数

- 学者端同源：`p.pickCount / questionCount / passScore`（`publication.sql:252-256,374-378`）。
- **发起方预览 `S/preview/model.ts:154-155`**：`questionCount = 快照题数`、`pickCount: null`。抽题的发布在预览里写「N 题」，学者看到的是「从 N 题抽 K」。
- 分享页 `A/share/SharePage.tsx:93-96` 用另一套消息键。

**判定：预览不一致。**

### 2.7 卡片上的奖励摘要

| 位置 | 函数 | 现金奖励 | 调查问卷 | 参加费 |
|---|---|---|---|---|
| 首页、视频流 `FeedCard.tsx:36` `rewardParts` | 共用 | ✓ | ✓ | ✓ |
| 搜索 `A/pages/SearchResultRow.tsx:32` `rewardLine` | **抄本** | ✗（现金写成「最高 N 学分」） | ✓ | ✓ |
| 迷你网站 `A/share/site/PublicationsTab.tsx:52` `rewardText` | **抄本** | ✗ | ✗ | ✗ |
| 知识结构图 `qb/tree/skill.ts:370` `rewardPiece` | **抄本** | ✗ | ✓ | ✗ |
| 开始页 `PublicationContent.tsx:480-489` | 自写 | ✓ | — | — |
| 发起方面板 `StartPagePanel.tsx:95-100` | 自写 | ✓ | — | — |

**判定：已不一致。** 现金奖励的问答在首页、搜索、知识结构图上的说法各不相同。

建议：只用 `rewardParts`，其余全部改用它。

### 2.8 发起方预览是不是学者的卡片

组件是同一个：`S/preview/PreviewPage.tsx:491` 用 `FeedCardView`，`:497` 用 `PublicationContent`。数据却由 `S/preview/model.ts` 另行拼出，不读 `qb.app.feed` / `qb.app.publication`。与学者看到的相比：
- 已答数为 0；
- 标题、封面用原文；
- 去掉了 `pickCount`；
- 不传 `at`，所以没有剩余时间；
- 没有 `introLead`。

开始页面板 `S/publishing/StartPagePanel.tsx` 是另写的小页面，不是 `PublicationContent`。

**判定：组件同源，数据不同源。**

建议：已上线（或排期）的发布，预览读 `qb.app.publication` 与 `qb.app.feed` 的同一行（发起方身份可读本人的发布）。草稿才由 `model.ts` 拼。面板改为 `PublicationContent` 的缩小版。

---

## 3. 奖励

### 3.1 奖品名

规范函数：`qb/view/prize.ts:24,36` 的 `prizeNamed/prizeOf`（奖品名，否则简介第一句，截到 24 字）。History、Prizes、Result、KudosMethod、RecordTab、FeedCard、PublicationContent、SearchResultRow、SponsorMore、skill.ts、InboxItemPage、PublicationsTab 都用它。

| 不同的取法 | 位置 |
|---|---|
| `prizeName ?? description`：**整段多行简介**，不截 | `A/pass/PassShowPage.tsx:177`、`MyPassesPage.tsx:33`、`PassCounter.tsx:77`、`A/pages/RedeemPage.tsx:64-86`、`A/staff/StaffDeskPage.tsx:166,218`、`StaffHandledPage.tsx:57` |
| `prizeName(description)`（`timeLeft.ts:36`），**不看** `prizeName` | `A/referral/ReferralsPage.tsx:67,241,283` |
| SQL `COALESCE(NULLIF(prizeName,''), description)` 再取第一行 | `S/scholars/prizes/format.ts:26`、`PrizeQueue.tsx:171`（`sponsor/prize-queue.sql:69,120`、`prizes-done.sql:58,104`） |
| `prizeName`，否则统称「奖品」 | `S/publishing/shared.tsx:319`、`viewSummaries.ts:76` |
| 只有 `description` | `X/RedemptionsPage.tsx:72,143`、`X/DigitalPrizesPage.tsx:78,173` |
| 不按语言（三语第 3 包的范围） | `app/prizes.sql:82`、`redemptions.sql:46`、`staff-redemptions.sql:44`、`staff-handled.sql:55`（`history.sql:126`、`feed.sql:291`、`publication.sql:384` 按语言） |

**判定：已不一致。**

建议：SQL 中一个 `qb_prize_name(prizeName, prizeTranslations, description, :__language)` 返回已截好的名字，前端只显示。或者至少前端只用 `prizeNamed`。

### 3.2 「值 N 学分」与学分格式

- 金额来自各自写入时复制的列：`QbAttempt.reward`、`QbPublicationCard.maxReward`、`QbRedemption.amount`、`referral-links.sql:55` 的 SUM。只有发起方摘要 `S/publishing/shared.tsx:320-323` 在 TS 中自己算（`maxReward ??` 各档最大值）。**判定：抄写一致。**
- 「值 / 价值」的消息键约有 10 个（`referral.reward.worth`、`redeem.title`、`digital.title`、`redeemPage.worth`、`result.*Line`、`history.row.worth`、`prizes.row.worth`、`pass.*.worth`、`frame.aside.worth`、`qb/view` 的 `prize` / `prizeWorth` / `prizeValue`，发起方 `publishing.prizeWorth`、`today.method`）。中文混用「值」与「价值」。
- 学分数字的格式化：
  - 规范是 `formatKudos`（`qb/kudos.ts:34`）。
  - 不经它的：
    - 侧栏 `A/frame/Drawer.tsx:55` 用 `toLocaleString()`（浏览器的区域）；
    - 钱包 `WalletPage.tsx:61` 与 `KudosMethodPage.tsx:77` 用本地 `number`；
    - `wallet/pageMessages.ts:86`、`share/site/messages.ts:284` 把单位写死在消息里；
    - 发起方 `S/money/AccountsPage.tsx:112-243` 用 `toLocaleString()`，不带区域；
    - `S/publishing/PublicationWizard.tsx:866`。
  - 没有找到 ×10 或「元」的残留换算（12/8 的 1 学分 = ¥1 已贯彻）。
- 日元（现金）有五个格式函数，**已不一致**：

| 函数 | 输出 |
|---|---|
| `qb/products.ts:33` `formatPrice(…,'JPY')` | ¥500（Intl） |
| `A/wallet/api.ts:300` `yen()` | `¥` + en-US，**不取整** |
| `A/become/BecomeSponsorPage.tsx:34` `formatYen` | `¥` + 取整 en-US |
| `S/money/format.ts:5` `formatYen` | **`¥ 1,234`（带空格）** |
| `S/scholars/prizes/format.ts:25` | `¥` + 取整，按语言 |

运营端 `X/hooks.ts:22` `money()` 用 JPY，`usePoints()` 用 Kudos：同一笔奖励在 CashRewards、DigitalPrizes、Redemptions、UserSummary、Attempts 页显示为日元，在 Operator* 页显示为学分。这可能是有意的，要确认。

建议：`qb/` 中一个 `formatYen` 与 `formatKudos`，各页与发起方台都只用它们。

### 3.3 领取状态

同一张 `CLAIMED` 的到店领奖单：

| 消息 | 使用处 | 中文 / 英文 |
|---|---|---|
| `result.redeemState`（`A/messages.ts:703,1657`） | ResultPage:631、HistoryPage:214、ReferralsPage:279 | **店员确认中** / Being confirmed |
| `prizes.row.status.REDEEM`（`A/frame/messages.ts:66,169`） | PrizesPage:43、InboxPage:107 | **等发起方交付** / With the Sponsor |

日文同样是「確認中」与「引き渡し待ち」。**判定：已不一致。** 运营端读服务器字典，同源。

建议：把领奖状态的显示名放进 `qb/` 中一份（或服务器字典），删掉 `result.redeemState`。

### 3.4 四种奖励的名称

- 奖励方式的列表只定义一次：`A/wallet/kudos.ts:12` `METHODS`。
- 显示名却分散多处：
  - 学者端：`A/messages.ts:263,387`、`qb/view/messages.ts:82,126,234,278`、`A/wallet/pageMessages.ts:19-24`、`A/wallet/messages.ts:118-119`。最后一处似乎没有用到，且与 `pageMessages` 矛盾。
  - 发起方：`S/publishing/messages.ts:10,64,886,938`。
  - OFFLINE_REDEEM 的中文有四种说法：到店领取的奖品 / 发起方线下兑付 / 到店兑换奖品 / 到店兑换。
- `OFFLINE_REDEEM || DIGITAL_PRIZE` 的判断在 `qb/view/prize.ts:15`、`S/publishing/settings.ts:118`、`shared.tsx:442` 各写一遍。

**判定：已不一致（用词）。**

---

## 4. 知识结构图与成就

| 概念 | 来源 | 判定 |
|---|---|---|
| 已点亮 | "有点亮记录且没有撤销"在约 32 个模板中各写一遍（如 `app/tree.sql:68-73`、`achievements.sql:79-81`、`trees.sql:56-58`、`admin/tree-health.sql`），没有共用的视图或函数 | 抄写一致 |
| 已获得成就 | 同样的写法加上 `QbAchievementAwardRevocation`（`tree.sql:76-80`、`achievements.sql:68-72`、`sponsor-achievements.sql:53-58` 等） | 抄写一致 |
| 节点状态（5 种） | Java `tree/TreeNodeStates.java` 与 TS `qb/tree/states.ts:52` 由 `tree-state-cases.json` 对齐。运营端 `X/TreeSupportPage.tsx:120-124` 是另一套 3 种状态 LIT / OPEN / UNMET | 运营的用词不同 |
| 点亮后"打开"了哪些节点 | `A/pages/result/model.ts:70-86` `litOpenedBy` 调 `holds(condition, now, true)`，**不传已获得的成就**；`stateOf` 传了 | **已不一致**：条件中含已获得成就的节点，结果页永远不算"打开" |
| 阶梯与层级 | `A/share/site/SystemTab.tsx:112` 按数组顺序判断 blocked / current / next，不用 `stateOf`；`A/become/ScholarIntro.tsx:137-153` 写死字形状态 | 页内规则 |
| 已点亮数「18/32」 | 结果页在前端自己数（`result/model.ts:97`）；知识结构图页与运营端读 `tree-lit-counts.sql` | 两个来源 |
| 层次 | `qb/tree/layout.ts:49-66`、运营端 `X/tree-draft.ts:238` `levelsOf`、服务器 `system/attempt-chain.sql` 的 depth（`LitGains.tsx:124`） | 三种算法 |
| 条件的文字 | 「以下至少 N 项」（`qb/tree/messages.ts:230`、`S/tree/messages.ts:178`）、「至少 N 条」（`S/tree/skillMessages.ts:62`）、「至少满足 N 项」（`X/trees-messages.ts:240`）、「点亮…中至少 N 个」（`A/share/site/messages.ts:254`）、`A/become/model.ts:22` 的「3 条满足 2 条」 | **已不一致**（项 / 条 / 个） |
| 条件编辑的模型 | `S/tree/draft.ts` 与 `X/tree-draft.ts` 是手抄（`X:13` 注明"一起改"），已经分叉：运营端缺 `achievementId`、`kind`、`UNSET_CONDITION`，发起方缺 `grantAmount`、`levelsOf`。运营端 `saveInputOf`（约 :207-218）不发送 `achievementId` | **已分叉**；运营端保存时可能丢掉节点的成就（未核实服务器是否保留） |
| 节点名 | `pickText`（`qb/legal`）基本同源；证书另用 `text/TEXT`（`CertificatesPart.tsx:252`、`PublicCertificates.tsx:256`） | 基本同源 |

建议：
- SQL 建两个函数 `qb_lit(user, tree, node, at)` 与 `qb_holds_achievement(user, achievement, at)`，模板只调用它们。
- `litOpenedBy` 传入已获得的成就（这是 bug，应先写失败测试）。
- 条件文字只留 `qb/tree/messages.ts` 一份，发起方、运营与迷你网站都用它。
- 条件编辑模型移入 `qb/tree/`（运营扩展不能引用 `qb/` 时，用 JSON 用例对齐两份）。

---

## 5. 学者

### 5.1 显示名、字母、颜色

| 位置 | 名字为空时 | 字母 | 颜色键 |
|---|---|---|---|
| 侧栏、设置 `A/frame/Drawer.tsx:120`、`SettingsPage.tsx:59` | email → '' | — | — |
| 本人头像 `A/avatar/Avatar.tsx:20` | email → '?' | `charAt(0)` | **userId** |
| 主页 `A/profile/ProfilePage.tsx:449` | 认证名 → ''（不用 email） | — | — |
| 公开主页 `A/certificates/PublicCertificates.tsx:436,469` | 无 | 本地 `initialOf`（'?'） | **handle** |
| 证书徽章 `PublicCertificates.tsx:276` | — | — | **持有人名字** |
| 店员 `A/staff/StaffDeskPage.tsx:169`、`pass/PassCounter.tsx:99` | 首字 + `**`。SQL `staff-redemptions.sql:41`、`staff-handled.sql:52` 与 Java `PassProcesses.java:304` 各写一遍 | '?' | — |
| 发起方对话 `S/scholars/conversations/ThreadList.tsx:76,92` | 学者 | `SponsorMenu.tsx:23` 的 `initialOf` | **名字** |
| 发起方领奖 `S/scholars/prizes/PrizeQueue.tsx:182,216` | **一位学者** | 同上 | **名字** |
| 发起方交易 `S/money/TransactionsPage.tsx:378` | 学者 | — | — |
| 发起方首页 `S/today/TodayPage.tsx:229` | 一位学者 | — | — |
| 运营 `X/OperatorPage.tsx:213` 等 | userName → `<UserName>` | — | — |
| 运营 `X/DigitalPrizesPage.tsx:61`、`RedemptionsPage.tsx:71` | '?' | — | — |
| 运营 `X/pickers.tsx:88`、`OperatorHomePage.tsx:63` | 各不相同 | — | — |

**判定：已不一致。** `qb/avatarColour.ts:1-6` 说学者的颜色键是 id，只有本人头像照做。

建议：
- `qb/` 中一个 `takerShown(row)`（名字为空时的说法统一）与一个 `TakerPicture`（键为 userId）。
- 遮蔽只在 SQL 做一处，Java 读模板，或者反过来。

### 5.2 学分余额、成就数（侧栏）

- 侧栏的学分数 `Drawer.tsx:52-55` 读 `qb.app.wallet.available`，用浏览器区域格式化。它链接到的钱包页 `WalletPage.tsx:316-340` 显示的是 `qb.app.kudos` 的本期 earned / settled / balance。**判定：侧栏的数在它链接的页面上找不到。**
- 成就数：侧栏 `Drawer.tsx:108,124` 读 `QB_MY_CERTIFICATIONS` 中没有撤销的个数，主页 `ProfilePage.tsx:439,481` 读 `readHeldAchievements`（成就模板，上限 200）。两处链接到同一页 `/account/certificates`。**判定：同名不同源。**

### 5.3 通知、待办的数字与红点

| 徽标 | 数字的来源 | 列表的来源 | 判定 |
|---|---|---|---|
| 学者「通知」 | `app/inbox-unread.sql` + `conversations-unread.sql` | `inbox.sql`、`conversations.sql` | 抄写，由 `InboxMatchIT` 对齐。已知的差别：后来才可见、时间较早的公告在列表中算未读，徽标不算（见 `inbox-unread.sql` 头部）。`readUnread` 不传 `lang`，`readInbox` 传 |
| 学者「待领奖」（标签、两个徽标、侧栏） | `frame/prizes.ts` `useOpenPrizes`，即 `qb.app.prizes` | 同 | **同源**（好的范例） |
| 发起方「学者」区域 | `prize-queue-counts.waiting`（到店 + 现金 + 电子 + 争议）+ 已提供的权益申请 + 未读对话 | `prize-queue.sql` | 抄写，由 `PrizeQueueIT` 对齐 |
| 发起方首页「待我处理」`Q/sponsor/todo.sql` | `claimsToConfirm` + `digitalToSend` + … | — | **与上一行不同源**：没有现金奖励行与权益申请，所以「学者 N」可能大于待办清单。`claimsToConfirm` 另加了 `fulfillerId IS NULL`、`confirmBy > :at` 的条件，与领奖队列的条件是否相同要核对。`quizbuks-web/CLAUDE.md` 说待办"只经这一份清单"（文档写的目录是 `home/`，实际在 `today/`） |

「99+」的格式化写了三次：`A/inbox/api.ts:120`、`S/shell/SponsorMenu.tsx:27`，以及 `A/pages/SearchPage.tsx:178` 内联。

### 5.4 用词

- 「开始挑战」按钮的日文：「挑戦を始める」与「挑戦をはじめる」两种写法；发起方台模仿这个按钮的有四处，各用自己的键（`S/preview/PreviewPage.tsx:501`、`S/publishing/StartPagePanel.tsx:150`、`S/publishing/MailServerPage.tsx:336`、`S/content/EditorPhone.tsx:106`）。
- 开始页的名字：「开始答题页」（`S/messages.ts:323`、`publishing.startPanel.label`）与「开始挑战页」（`S/preview/previewMessages.ts:136`、`S/content/editorMessages.ts:246`）。
- 带「我的」的名字：`account.titles.certificates` = 我的认证（`A/messages.ts:1027`，只有 `frame/areas.ts:200` `ME_OWNED` 用到）、`mySponsor.nav` = 我的发起方（`A/messages.ts:1276`）、`S/products/messages.ts:68` 我的商品、`S/benefits/messages.ts:190` 我的权益、`A/frame/messages.ts:209` 我的内容。需求方的规则是"我的下面不加我的"，要逐个核对是否属于该规则。
- 词表 `docs/quizbuks/glossary.md:57` 列的侧栏项（我的主页 / … / 证书 / 知识结构图 / 推荐朋友）与代码（`A/frame/messages.ts:139`：主页 / … / 技能 / 成就 / 分享）不一致，**词表已过时**。
- 「可挑战」只定义一次（`qb/tree/messages.ts:202`）。没有发现「顾客」。

### 5.5 其他

| 概念 | 来源 | 判定 |
|---|---|---|
| 国家名 | 服务器字典 `QbCountry.name`（`A/pages/location/CountrySheet.tsx:16`）与浏览器 `Intl.DisplayNames`（`A/profile/ProfilePage.tsx:71`、`S/publishing/AudienceConditions.tsx:468`） | 可能不一致（港、台） |
| 国家列表 | `qb/api.ts:290` `readCountries` 与 `qb/legal.ts:182` `readPublicCountries` | 抄写（同一张表） |
| 是否为已通过的发起方 | `reviewStatus === 'APPROVED'` 在两个 SPA 中约 12 处 | 抄写一致 |
| 入会日期 | `Drawer.tsx:61`、`ProfilePage.tsx:59`、`PublicCertificates.tsx:474` 三个函数 | 抄写一致 |
| 日期与时刻 | 学者端约 18 个手写函数：`qb/when.ts:8` 按 `appRegion` 而不是界面语言；`staff/format.ts` 用部署时区，其余用设备时区；`say.ts:8` 用长月名，其余用短的。发起方 `rows/RowList.tsx` 用 `hour12:false`，学者端用 `hourCycle:'h23'`，可能出现「24:05」。`todayInJapan` 有三份 | 抄写，部分已不一致 |

---

## 6. 实地核对（staging）

- 已有的观察：官方问答在首页是标志、在迷你网站是粉点；一个账号答 6 次后官方问答显示「6 人已答」（需求方与主会话的走查）。代码确认了原因：§1.2、§1.4、§2.1。
- 本次只读、没有登录。学者端未登录即转到登录页，迷你网站 `/taker/s/official` 在 staging 上不存在（handle 不同），公开模板对 `handle=official` 拒绝。因此本次没有在 staging 上新增截图。表中标"已不一致"的，都是由代码的不同分支直接推出的。
- 修复包开始前，建议用一个学者账号与发起方台按 §2.1、§2.5、§3.3、§1.2 的位置各截一组图，作为"修复前"的证据。

---

## 7. 问题清单（按严重程度）

**高**：学者直接看到的错误，或同一对象在相邻两页说法相反。

| # | 问题 | 节 |
|---|---|---|
| H1 | 「N 人已答」是次数；发起方同一发布看到三个不同的数（实时、快照、预览 0） | 2.1 |
| H2 | 官方标志各页各判，多页漏判；Java 与 SQL 的大小写规则不同；颁发者在获得前后不同（进行中的包） | 1.4 |
| H3 | 同一张领奖单在结果与历史页是「店员确认中」，在领奖与通知页是「等发起方交付」 | 3.3 |
| H4 | 剩余时间在首页是「2天5小时」，在开始页是「2天」；发起方行用日历日；时钟混用 | 2.5 |
| H5 | 现金奖励的问答在首页、搜索、知识结构图上的奖励说法不同（搜索写成「最高 N 学分」） | 2.7 |
| H6 | 结果页 `litOpenedBy` 不传已获得的成就，"打开了哪些节点"会漏算 | 4 |
| H7 | 发起方预览的数据另行拼出：已答 0、原文标题与封面、抽题写成全部题数、没有剩余时间 | 2.8, 2.6 |

**中**：同一对象在不同页面上看起来不一样，或者靠抄写维持、迟早会分叉。

| # | 问题 | 节 |
|---|---|---|
| M1 | 发起方名字的语言各页不同；首页对平台问答写公司名（三语第 3 包的范围） | 1.1 |
| M2 | 发起方字母头像有三种底色规则、五个首字函数，颜色按名字文字取，切换语言即变色 | 1.2 |
| M3 | 奖品名有三种取法，部分模板不按语言 | 3.1 |
| M4 | 发布状态的显示名有七套；发起方行的「已结束仍为 LIVE」显示「今天结束」 | 2.4 |
| M5 | 日元有五个格式函数（带空格、不取整），学分有四处不经 `formatKudos` | 3.2 |
| M6 | 学者的名字、字母、颜色没有共用函数，名字为空时的说法各页不同 | 5.1 |
| M7 | 侧栏的学分数与成就数不是所链接页面的那个数 | 5.2 |
| M8 | 发起方「学者 N」与首页「待我处理」不同源（缺现金奖励与权益申请） | 5.3 |
| M9 | 运营端与发起方的条件编辑模型已分叉，运营端保存可能丢掉节点的成就 | 4 |
| M10 | 条件文字用项、条、个三种量词；运营端节点状态是 3 种而不是 5 种 | 4 |

**低**：措辞或内部重复，暂时没有可见的差别。

| # | 问题 | 节 |
|---|---|---|
| L1 | `VerifiedMark` 没有调用者，认证标记各处自画 | 1.5 |
| L2 | 运营端看到的认证名是原始的 `sp:<id>`；颁发者名在公开证书页与学者主页取法不同 | 1.6 |
| L3 | 品牌名有四个来源，约 20 页直接放 `BrandMark` | 1.7 |
| L4 | 「开始挑战」的日文有两种写法；开始页叫「开始答题页 / 开始挑战页」；带「我的」的名字；词表的侧栏项已过时 | 5.4 |
| L5 | 「已点亮 / 已获得」在约 32 个模板中手写 | 4 |
| L6 | 「99+」写了三次；日期函数约 30 个，时区与 12/24 小时制不同；国家名有服务器与浏览器两个来源 | 5.3, 5.5 |
| L7 | 迷你网站预览与真页面的封面占位、头像形状不同 | 1.2, 1.3 |

---

## 8. 建议的修复包

各包互不依赖，可以并行，但 P-A 先做（它是需求方已经看到的错误）。每个包都按"先写一致性测试（失败）→ 收拢到唯一来源 → 测试通过"的顺序进行。一致性测试的共同思路：**把同一对象喂给所有显示它的页面或模板，断言输出相同；再用静态检查禁止回到旧写法。**

### P-A：已答人数（H1、H7 中的已答数）

- 先请需求方定说法：A（记人数，推荐）或 B（改为「人次」）。
- A 的做法：
  - 在 `QbPublicationCounter` 加 `takers`；交卷时，该学者在该发布上第一次完成才 +1，在同一把锁下进行。迁移从 `QbAttempt` 回填。`StatementBudgetIT` 的预算若有变化要一起改。
  - feed、publication、官方问答行、发起方的行、面板、分析、预览、运营端都读它。
  - 分析中的次数改称「人次」。
- 一致性测试：
  - 场景回放中让同一学者答 3 次、另一学者答 1 次，断言首页卡片、开始页、官方行、发起方行、面板、运营列表都是 2。
  - 静态检查：消息中含「人已答 / 人答 / 人が回答 / people answered」的键，只允许接 `takers`。

### P-B：发布的显示（H4、H5、H7、M4）

内容：
- 一个 `timeLeft` 与 `TimeLeftText`，统一用服务器时钟 `minuteNow()`。
- 一个 `rewardParts`。
- 一个"显示状态"（SQL 函数或列）与一套状态显示名。
- 预览读真实的行（草稿除外），开始页面板改用 `PublicationContent`。

一致性测试：
- `qb/view/display-cases.json`：几组截止时间、奖励方式、状态，与期望的文字。首页卡片、开始页、视频流、知识结构图卡片、迷你网站、搜索、发起方行都要通过同一份用例（同 `spec/validation-cases.json` 的做法）。
- 静态检查：`qb/` 以外不得定义 `timeLeft`、`rewardLine`、`rewardText`、`rewardPiece`，不得自写状态的显示名。
- e2e：同一发布在首页与开始页的剩余时间文字相同；发起方预览与学者开始页的标题、封面、题数相同。

### P-C：发起方的身份（M1、M2、L1、L2、L3、L7；与进行中的官方包合并或紧随其后）

内容：
- SQL 一个 `qb_sponsor_name(…)`，学者端模板一律用它，并给 `feed.sql` 加平台归属。
- 前端只用 `sponsorShown` 与 `SponsorPicture`，颜色键改为 sponsorId。
- 认证标记照需求方的决定处理（全用 `VerifiedMark`，或删掉）。
- 运营端用 `certificationName`。

一致性测试：
- 静态检查：`qb/view/SponsorPicture.tsx` 以外不得调用 `sponsorBackground`、不得定义 `initialOf`；不得出现 `company ?? contactName` 或 `company || contactName`。
- 场景：一个有中日英名字的发起方，以日文界面读学者端全部返回发起方的模板，断言名字列都是日文名；返回发起方的模板都带官方列（由一个列出这些模板的测试逐个检查）。

### P-D：奖励（H3、M3、M5）

内容：
- 一个领奖状态的显示名表（`qb/` 或服务器字典），删去 `result.redeemState`。
- 一个奖品名（SQL 函数，按语言、已截断），前端只显示。
- `formatYen` 与 `formatKudos` 各一个，发起方台、侧栏、钱包都用它们。

一致性测试：
- 同一张领奖单（DUE、CLAIMED、REDEEMED 各一）在结果、历史、领奖、通知、凭证页的状态文字相同（Vitest 用同一份数据渲染各页的行）。
- 静态检查：`qb/` 以外不得 `toLocaleString` 学分或日元，不得写 `'¥'` 字面量。

### P-E：知识结构图（H6、M9、M10、L5）

内容：
- 修 `litOpenedBy`：先写失败测试，条件含已获得成就的节点。
- SQL 函数 `qb_lit` / `qb_holds_achievement`，各模板改用。
- 条件文字只留一份。
- 条件编辑模型合为一份，或由 JSON 用例对齐两份（含 `achievementId`），并核实运营端保存是否丢失成就。

一致性测试：
- `tree-state-cases.json` 加"打开了哪些节点"的用例，`stateOf` 与 `litOpenedBy` 都要通过。
- 静态检查：模板中不得直接写 `QbTreeLitRevocation` 或 `QbAchievementAwardRevocation`，只能调用函数。

### P-F：学者与徽标（M6、M7、M8、L4、L6）

内容：
- `takerShown`、`TakerPicture`（颜色键为 userId）。
- 侧栏的学分数与成就数改为所链接页面的同一个 query。
- 「学者 N」与「待我处理」由同一模板（`prize-queue-counts`）给出，补上现金奖励与权益申请。
- 「99+」只留一个函数。
- 用词：统一开始按钮与开始页的名字，处理带「我的」的名字，更新词表。

一致性测试：
- `SponsorTodoIT` 断言「待我处理」中领奖相关各行之和等于 `prize-queue-counts.waiting`。
- Vitest：侧栏数字与钱包页、成就页读同一个 query key。
- 用词测试 `tools/quizbuks/terms` 加入「开始答题页」「挑戦をはじめる」等停用词。

### 不另开包、交给进行中的开发

- 官方标志（H2）：进行中的包。请其验收覆盖 §1.4 列出的全部页面、Java 的大小写规则，以及成就颁发者在获得前后的一致。
- 名字、标题、封面、奖品名按界面语言（M1 的语言部分、§2.2、§2.3 的学者端、M3 的语言部分）：三语第 3 包。
- 三语第 4 包：可以顺带加"返回发起方、标题、奖品名的学者端模板必须按 `:__language` 取值"的检查。

### 长期的守则（建议写进 `backend/quizbuks/CLAUDE.md` 与 `quizbuks-web/CLAUDE.md`）

- 学者看到的派生值（显示名、官方、显示状态、奖品名、已答人数），在 SQL 中只经一个函数或列得出，模板不自己写表达式。
- 前端的显示（名字、头像、剩余时间、奖励摘要、状态名、金额）只经 `qb/` 中的一个函数或组件；`qb/` 以外的同名或同类函数由 lint 拒绝。
- 发起方的预览读与学者相同的模板（草稿除外）。
