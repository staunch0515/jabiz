# 页面跳动审查（2026-12-20）

起因：需求方 2026-12-19 两次因页面跳动很生气，#1165 加了布局稳定的测试，但标准太窄（只比较点名的几个元素），发起方登录 / 注册页的「成为发起方要四步」只在注册时出现，测试却通过了。

**标准**（需求方 2026-12-19、12-20 重申）：页面切换状态时，什么都不移位、不变大小、不出现也不消失。同一页的两个状态看起来是同一页；只有真正变化的那一部分不同，而且只在大小不变的框里变。整块出现或消失算跳动；卡片变高算跳动。

**范围**：学者 App（`quizbuks-web/app`）每一页；发起方页面（`quizbuks-web/sponsor`）全部控制台页面、编辑页、发布、领奖、资金、AI 额度、AI 咨询；招商站 `/biz/`（`quizbuks-web/biz`）每一页的中日英三语；维护页（`quizbuks-web/maintenance`）。
**不含**发起方的入口页（登录、注册、找回密码、邮件链接页）：另一个会话在改，本审查没有碰这些文件。

**方法**
- 检查：`quizbuks-web/e2e/tests/layout.ts` 的 `expectSamePage`，切换前后逐块量整页（不是点名的几个元素）：移位、变大小、出现、消失都算，误差 1 px。真正变化的部分以 `changing` 标出（只比它自己的框），往下长的列表以 `growing` 标出（长度是内容本身），两个状态里由不同元素画的同一处以 `alias` 标出；占位换成内容时，外框保持不变即可。
- 宽度 1440、1024、390；语言：学者 App 在 390 下中日英、其他宽度中文；发起方页面在 1440 下中日英、其他宽度中文；`/biz/` 三种宽度 × 三种语言；维护页 390 与 1280 × 三种语言。
- 切换：每页的加载 → 内容（`expectLoadsInPlace`：首次绘制到内容到齐，接口照常应答）；标签、筛选、期间与范围、开关、展开收起、答题中的选项与下一题（倒计时在走）、编辑页的各节、AI 咨询抽屉、手机菜单、`/biz/` 每个链接与按钮的悬停、`/biz/` 首次绘制 → 脚本填好、维护页的有无预计时间与切换语言。
- 本机：自己的实例（端口 8280，独立数据库），没有碰 8093 / 8094，没有登录 staging。
- **修改前**：原来的代码（`origin/1.3/quizbuks` @ `347765869` 打包的 jar），用本分支最终的检查量（检查在审查中改严过，修改前的数字都按最终的检查重新量过）。**修改后**：本分支各前端的构建，同一份检查。
- 截图：`layout-jump-audit-2026-12-20/<前端>/` 下每个修好的切换一张：上一行是原来的代码（切换前 | 切换后），下一行是修改后（切换前 | 切换后）。每个切换取一种宽度（学者 390，其他 1440，没有则取另一种）。

本审查的检查都已写进 e2e：`layout-taker.spec.ts`、`layout-sponsor.spec.ts`、`layout-biz.spec.ts` 与 `layout-stability.spec.ts` 的维护页。规则写进 `backend/quizbuks/CLAUDE.md` 的「布局稳定」。

## 结果汇总

| 前端 | 量过的切换（页面或切换 × 宽度 × 语言） | 原来的代码就不动 | 修好的 | 只量了修改后 | 留下的 |
|---|---|---|---|---|---|
| 学者 App | 220 | 183 | 37 | 0 | 平台 PageTabs 的数字（见下） |

本审查的修改分三个 PR（学者 App、发起方页面、/biz/ 与维护页），依次合并；发起方页面、招商站 /biz/的逐项结果与截图随其后的 PR 加入本文。

「只量了修改后」：原来的代码在那几项之前已有测试因跳动而失败、没有继续往下量（悬停的测试按语言分开之前一次跑不完），修改后的都通过。

## 修了什么

共同的做法：占位与内容同样大小（占位画成内容的结构：真文字设为不可见、上面叠灰条，所以高度、宽度与换行和内容一样）；会来的一行先留出它的位置；换期间、换筛选时保留上一次的内容直到新的到达（`keepPreviousData`），不再整页变灰又变回；按钮在忙与不忙之间宽度不变（`StableLabel`，取最宽的一个说法）；数字用等宽数字，计数留出两位的位置。

**学者 App**
- `frame/Placeholder.tsx`：占位从一开始就占位置（前 0.3 秒不可见），10 秒后的提示悬在占位下面、不占位置；整页等登录状态时是安静的一页，不是居中转圈。
- 结果页（`pages/ResultPage.tsx`）：第一行（③ ③b）从首次绘制就是它自己的，不先出现框架的页头再换掉（原来整页上移 54 px）。
- 扫一扫的两个标签（`scan/ScanTabs.tsx`）：待领奖的数字悬在标签名右边，数字来时标签不变宽、标签名不移动。
- 设置（`frame/SettingsPage.tsx`）、账户与安全（`pages/account/SecurityPart.tsx`）、喜欢的话题、屏蔽名单（`blocks/BlockList.tsx`）、问答入口（`questions/Entries.tsx`）、帮助（`qb/HelpPage.tsx`、`help/TakerHelpPage.tsx`）：占位按真实行的高度画，读到之前先留出会来的那一行。
- 侧边抽屉（`frame/Drawer.tsx`）：数字以灰条占位；右栏的待领奖品（`frame/AppFrame.tsx`）先画同样大小的占位。
- 收件箱（`inbox/InboxPage.tsx`）：没有筛选的「对话」标签也留出筛选按钮的位置，标签之间切换时前面两个按钮不动；筛选按钮的计数留出两位。
- 学分（`wallet/WalletPage.tsx`、`wallet/KudosMethodPage.tsx`）：换期间保留上一期的数字直到新的到达。

**发起方页面**
- `shell/Placeholder.tsx`：同学者 App，占位从一开始就占位置。
- 今天（`today/TodayPage.tsx`）：标题行的「本周……」在读到之前以不可见的同样文字占位。
- 统计（`stats/StatsPage.tsx`）、分析（`analytics/hooks.ts`）：换期间保留上一期；占位是图表本身的大小。
- 知识问答列表、题目（`content/QuizListPage.tsx`、`content/QuestionsPanel.tsx`）：题目的占位是一行题目的结构（拖动柄、题号、题干、单选多选、解析、按钮）。
- 发布（`publishing/PublicationWizard.tsx`、`publishing/LiveFigures.tsx`、`publishing/StartPagePanel.tsx`、`rows/RowList.tsx`）：进行中的数字与「更新于」以同样宽度的样例占位（等宽数字）；待办的占位是一行（宽屏两行，同真实的）。
- 领奖（`scholars/prizes/CounterAside.tsx`、`PrizeQueue.tsx`、`PrizesDone.tsx`）、邀请名单：店员与库存一行以不可见的「没有」占位，计数以「0」占位。
- 发起方资料（`company/CompanyProfilePage.tsx`、`company/FeaturesSection.tsx`）：各卡片的标签照常显示、只有值是灰条；卡片的按钮先以同样大小的胶囊占位；运营商的联系方式只占一行（放不下时省略，鼠标悬停看全文）。
- 账户（`pages/AccountPage.tsx`）：登录设备的占位是一行加下面按钮的位置。
- 资料问题（`criteria/CustomItemsPage.tsx`）、商品（`products/ProductsPage.tsx`）、成就（`achievements/AchievementsPage.tsx`）、技能（`tree/SkillsPage.tsx`）、公开主页编辑（`page/SponsorPageEditor.tsx`、`page/PagePreview.tsx`）、资金（`money/*`）、AI 额度（`aicredit/AiCreditPage.tsx`、`ai/AiUsageMetric.tsx`）、AI 出题（`ai/AiQuestionsPanel.tsx`）：占位与内容同高；用量卡在读到之前是同样大小的灰色卡片。
- 页头（`shell/AreaPageHeader.tsx`）：标签上的数字悬在标签名右边，出现时不推开别的标签。

**招商站 `/biz/` 与维护页**
- 首页的 AI 咨询卡（画板 B1）：从首次绘制就在（灰色），之后是第一个问题或（关闭时）写信给我们；三种状态画在同一格里，卡片始终是三者中最高的那个高度。
- 案例等页的「问 AI」一行（B10、B13）：开着与关着的两种说法画在同一格里，切换时不变高。
- 条款与隐私政策的页头（B9）：版本行、历史版本按钮、「以日文版为准」一行与目录从首次绘制就在（灰条占位）；手机上版本行固定三行的高度；中文页的说明留两行（中文版缺失时多一句「显示英文版」）。
- 手机菜单作为浮层打开，不推下页面。
- 维护页：语言按钮的宽度取三种语言名字中最宽的，切换语言时不变宽窄。

## 留下的（待决定）

- **资金页的「学分钱包可能不够」**（画板 S25）：提示在读到余额与进行中的发布之后才知道要不要显示，它在卡片上方，出现时下面的卡片下移。要么把它挪到卡片下方或卡片里固定的一行，要么在画板上给它一个常在的位置——这是画板上的位置，须需求方定。测试中以 `left` 标出（出现的提示与它下面的都不比较），其余部分照常检查。
- **AI 额度页的「已关闭 / 余额不多 / 未设置税率」提示**：同上，在数字上方，读到之后才出现。
- **平台的 `PageTabs`（`indicator="label"`）**：标签上的数字是文字流里的一个元素，出现时标签变宽、后面的标签右移（`frontend/packages/ui/src/components/page-tabs.tsx` 画标签与数字的两处，数字不是悬在标签外）。这是平台的组件，应用分支不改平台目录，已报告主会话；学者 App 的区域标签受影响，测试暂时不比较 `[data-slot=page-tabs] > ul > *`。
- 两个没有用到的共用组件 `qb/AccountSections.tsx`、`qb/CertificateList.tsx` 里还有转圈的加载；页面不用它们，以后用到时改成灰色占位。

## 影响的画板

除了"不再跳动"之外，看得出的变化：
- 学者 App：收件箱「对话」标签上方留出一个空的筛选按钮位置（36 px）；筛选按钮的计数总是留两位宽；扫一扫的标签上的数字悬在标签名右边，标签名不再因数字而移开。
- 发起方页面：忙与不忙的按钮（AI 出题、商品、页头的按钮）取较宽的说法的宽度（`StableLabel`）；发起方资料中运营商的联系方式只占一行（S31，放不下时以 … 省略）；占位的样子（灰条的形状）变了，内容的样子没变。
- `/biz/`：首页 AI 卡（B1）读到之前是灰色的卡片，关闭时是写信给我们的卡片，大小同问题卡；「问 AI」一行（B10、B13）关闭时的说法；条款页头（B9）从一开始就有灰色的版本行与目录；中文条款页的说明总是两行高。
- 维护页（㊴）：语言按钮略宽（取最宽的语言名）。

## 学者 App：逐项

| Switch | Width | Verdict | Before | After |
|---|---|---|---|---|
| answered tab 0 | 1440 | pass | 0 | 0 |
| answered tab 0 | 1024 | pass | 0 | 0 |
| answered tab 0 | 390 | pass | 0 | 0 |
| answered tab 1 | 1440 | pass | 0 | 0 |
| answered tab 1 | 1024 | pass | 0 | 0 |
| answered tab 1 | 390 | pass | 0 | 0 |
| answered tab 2 | 1440 | pass | 0 | 0 |
| answered tab 2 | 1024 | pass | 0 | 0 |
| answered tab 2 | 390 | pass | 0 | 0 |
| answered tab 3 | 1440 | pass | 0 | 0 |
| answered tab 3 | 1024 | pass | 0 | 0 |
| answered tab 3 | 390 | pass | 0 | 0 |
| notifications tab 0 | 1440 | fixed | **2**: `div:0/[inbox-tools]` moved -36,0 0×0; `[inbox-tools]/[inbox-third]` appeared | 0 |
| notifications tab 0 | 1024 | fixed | **2**: `div:0/[inbox-tools]` moved -36,0 0×0; `[inbox-tools]/[inbox-third]` appeared | 0 |
| notifications tab 0 | 390 | fixed | **2**: `div:0/[inbox-tools]` moved -36,0 0×0; `[inbox-tools]/[inbox-third]` appeared | 0 |
| notifications tab 1 | 1440 | pass | 0 | 0 |
| notifications tab 1 | 1024 | pass | 0 | 0 |
| notifications tab 1 | 390 | pass | 0 | 0 |
| notifications tab 2 | 1440 | fixed | **2**: `div:0/[inbox-tools]` moved 36,0 0×0; `[inbox-tools]/[inbox-third]` disappeared | 0 |
| notifications tab 2 | 1024 | fixed | **2**: `div:0/[inbox-tools]` moved 36,0 0×0; `[inbox-tools]/[inbox-third]` disappeared | 0 |
| notifications tab 2 | 390 | fixed | **2**: `div:0/[inbox-tools]` moved 36,0 0×0; `[inbox-tools]/[inbox-third]` disappeared | 0 |
| play choose an option | 1440 | pass | 0 | 0 |
| play choose an option | 1024 | pass | 0 | 0 |
| play choose an option | 390 | pass | 0 | 0 |
| play next question | 1440 | pass | 0 | 0 |
| play next question | 1024 | pass | 0 | 0 |
| play next question | 390 | pass | 0 | 0 |
| prizes switch 1 | 1440 | pass | 0 | 0 |
| prizes switch 1 | 1024 | pass | 0 | 0 |
| prizes switch 1 | 390 | pass | 0 | 0 |
| prizes switch 2 | 1440 | pass | 0 | 0 |
| prizes switch 2 | 1024 | pass | 0 | 0 |
| prizes switch 2 | 390 | pass | 0 | 0 |
| search tab quizzes | 1440 | pass | 0 | 0 |
| search tab quizzes | 1024 | pass | 0 | 0 |
| search tab quizzes | 390 | pass | 0 | 0 |
| search tab sponsors | 1440 | pass | 0 | 0 |
| search tab sponsors | 1024 | pass | 0 | 0 |
| search tab sponsors | 390 | pass | 0 | 0 |
| taker en about loading → loaded | 390 | pass | 0 | 0 |
| taker en account blocks loading → loaded | 390 | fixed | **4**: `[liked-topics]/[strict-topics]` moved 0,-45 0×0; `[account-blocks-page]/div:0` moved 0,-45 0×0; `[account-blocks-page]/[account-blocks]` moved 0,-45 0×0 | 0 |
| taker en account certificates loading → loaded | 390 | pass | 0 | 0 |
| taker en account delete loading → loaded | 390 | pass | 0 | 0 |
| taker en account language loading → loaded | 390 | pass | 0 | 0 |
| taker en account mail loading → loaded | 390 | pass | 0 | 0 |
| taker en account preferences loading → loaded | 390 | pass | 0 | 0 |
| taker en account profile loading → loaded | 390 | fixed | **2**: `[answered-sponsors]/div{page-state}` disappeared; `[answered-sponsors]/[answered-sponsors-empty]` appeared | 0 |
| taker en account security loading → loaded | 390 | fixed | **1**: `[account-security-page]/[security-all-sign-ins]` moved 0,-6 0×0 | 0 |
| taker en answered finished loading → loaded | 390 | pass | 0 | 0 |
| taker en answered loading → loaded | 390 | pass | 0 | 0 |
| taker en answered prizes loading → loaded | 390 | pass | 0 | 0 |
| taker en answered unfinished loading → loaded | 390 | pass | 0 | 0 |
| taker en become sponsor loading → loaded | 390 | pass | 0 | 0 |
| taker en conversations loading → loaded | 390 | pass | 0 | 0 |
| taker en help loading → loaded | 390 | fixed | **1**: `[help]/div:2` appeared | 0 |
| taker en home loading → loaded | 390 | pass | 0 | 0 |
| taker en licences loading → loaded | 390 | pass | 0 | 0 |
| taker en maps loading → loaded | 390 | pass | 0 | 0 |
| taker en notifications loading → loaded | 390 | pass | 0 | 0 |
| taker en passes loading → loaded | 390 | pass | 0 | 0 |
| taker en profile loading → loaded | 390 | pass | 0 | 0 |
| taker en quiz start loading → loaded | 390 | pass | 0 | 0 |
| taker en referrals loading → loaded | 390 | pass | 0 | 0 |
| taker en result loading → loaded | 390 | fixed | **1**: `[x-column]/main:0` moved 0,-54 0×0 | 0 |
| taker en review loading → loaded | 390 | pass | 0 | 0 |
| taker en search loading → loaded | 390 | pass | 0 | 0 |
| taker en search results loading → loaded | 390 | pass | 0 | 0 |
| taker en settings loading → loaded | 390 | fixed | **4**: `[settings-part-more]/[sign-out]` moved 0,52 0×0; `div:4/div{settings-band}` moved 0,52 0×0; `div:4/[settings-part-legal]` moved 0,52 0×0 | 0 |
| taker en terms loading → loaded | 390 | pass | 0 | 0 |
| taker en wallet loading → loaded | 390 | pass | 0 | 0 |
| taker en wallet platform loading → loaded | 390 | fixed | **2**: `[kudos-method]/[kudos-method-note]` moved 0,15.5 0×0; `[kudos-method]/section:0` moved 0,15.5 0×0 | 0 |
| taker ja about loading → loaded | 390 | pass | 0 | 0 |
| taker ja account blocks loading → loaded | 390 | fixed | **4**: `[liked-topics]/[strict-topics]` moved 0,-45 0×0; `[account-blocks-page]/div:0` moved 0,-45 0×0; `[account-blocks-page]/[account-blocks]` moved 0,-45 0×0 | 0 |
| taker ja account certificates loading → loaded | 390 | pass | 0 | 0 |
| taker ja account delete loading → loaded | 390 | pass | 0 | 0 |
| taker ja account language loading → loaded | 390 | pass | 0 | 0 |
| taker ja account mail loading → loaded | 390 | pass | 0 | 0 |
| taker ja account preferences loading → loaded | 390 | pass | 0 | 0 |
| taker ja account profile loading → loaded | 390 | fixed | **2**: `[answered-sponsors]/div{page-state}` disappeared; `[answered-sponsors]/[answered-sponsors-empty]` appeared | 0 |
| taker ja account security loading → loaded | 390 | fixed | **1**: `[account-security-page]/[security-all-sign-ins]` moved 0,-6 0×0 | 0 |
| taker ja answered finished loading → loaded | 390 | pass | 0 | 0 |
| taker ja answered loading → loaded | 390 | pass | 0 | 0 |
| taker ja answered prizes loading → loaded | 390 | pass | 0 | 0 |
| taker ja answered unfinished loading → loaded | 390 | pass | 0 | 0 |
| taker ja become sponsor loading → loaded | 390 | pass | 0 | 0 |
| taker ja conversations loading → loaded | 390 | pass | 0 | 0 |
| taker ja help loading → loaded | 390 | fixed | **1**: `[help]/div:2` appeared | 0 |
| taker ja home loading → loaded | 390 | pass | 0 | 0 |
| taker ja licences loading → loaded | 390 | pass | 0 | 0 |
| taker ja maps loading → loaded | 390 | pass | 0 | 0 |
| taker ja notifications loading → loaded | 390 | pass | 0 | 0 |
| taker ja passes loading → loaded | 390 | pass | 0 | 0 |
| taker ja profile loading → loaded | 390 | pass | 0 | 0 |
| taker ja quiz start loading → loaded | 390 | pass | 0 | 0 |
| taker ja referrals loading → loaded | 390 | pass | 0 | 0 |
| taker ja result loading → loaded | 390 | fixed | **1**: `[x-column]/main:0` moved 0,-54 0×0 | 0 |
| taker ja review loading → loaded | 390 | pass | 0 | 0 |
| taker ja search loading → loaded | 390 | pass | 0 | 0 |
| taker ja search results loading → loaded | 390 | pass | 0 | 0 |
| taker ja settings loading → loaded | 390 | fixed | **4**: `[settings-part-more]/[sign-out]` moved 0,52 0×0; `div:4/div{settings-band}` moved 0,52 0×0; `div:4/[settings-part-legal]` moved 0,52 0×0 | 0 |
| taker ja terms loading → loaded | 390 | pass | 0 | 0 |
| taker ja wallet loading → loaded | 390 | pass | 0 | 0 |
| taker ja wallet platform loading → loaded | 390 | fixed | **2**: `[kudos-method]/[kudos-method-note]` moved 0,15.5 0×0; `[kudos-method]/section:0` moved 0,15.5 0×0 | 0 |
| taker signed out about loading → loaded | 1440 | pass | 0 | 0 |
| taker signed out about loading → loaded | 1024 | pass | 0 | 0 |
| taker signed out about loading → loaded | 390 | pass | 0 | 0 |
| taker signed out help loading → loaded | 1440 | pass | 0 | 0 |
| taker signed out help loading → loaded | 1024 | pass | 0 | 0 |
| taker signed out help loading → loaded | 390 | pass | 0 | 0 |
| taker signed out privacy loading → loaded | 1440 | pass | 0 | 0 |
| taker signed out privacy loading → loaded | 1024 | pass | 0 | 0 |
| taker signed out privacy loading → loaded | 390 | pass | 0 | 0 |
| taker signed out share loading → loaded | 1440 | pass | 0 | 0 |
| taker signed out share loading → loaded | 1024 | pass | 0 | 0 |
| taker signed out share loading → loaded | 390 | pass | 0 | 0 |
| taker signed out terms loading → loaded | 1440 | pass | 0 | 0 |
| taker signed out terms loading → loaded | 1024 | pass | 0 | 0 |
| taker signed out terms loading → loaded | 390 | pass | 0 | 0 |
| taker zh about loading → loaded | 1440 | pass | 0 | 0 |
| taker zh about loading → loaded | 1024 | pass | 0 | 0 |
| taker zh about loading → loaded | 390 | pass | 0 | 0 |
| taker zh account blocks loading → loaded | 1440 | fixed | **3**: `[liked-topics]/[strict-topics]` moved 0,-45 0×0; `[account-blocks-page]/div:0` moved 0,-45 0×0; `[account-blocks-page]/[account-blocks]` moved 0,-45 0×0 | 0 |
| taker zh account blocks loading → loaded | 1024 | fixed | **4**: `[liked-topics]/[strict-topics]` moved 0,-45 0×0; `[account-blocks-page]/div:0` moved 0,-45 0×0; `[account-blocks-page]/[account-blocks]` moved 0,-45 0×0 | 0 |
| taker zh account blocks loading → loaded | 390 | fixed | **4**: `[liked-topics]/[strict-topics]` moved 0,-45 0×0; `[account-blocks-page]/div:0` moved 0,-45 0×0; `[account-blocks-page]/[account-blocks]` moved 0,-45 0×0 | 0 |
| taker zh account certificates loading → loaded | 1440 | pass | 0 | 0 |
| taker zh account certificates loading → loaded | 1024 | pass | 0 | 0 |
| taker zh account certificates loading → loaded | 390 | pass | 0 | 0 |
| taker zh account delete loading → loaded | 1440 | pass | 0 | 0 |
| taker zh account delete loading → loaded | 1024 | pass | 0 | 0 |
| taker zh account delete loading → loaded | 390 | pass | 0 | 0 |
| taker zh account language loading → loaded | 1440 | pass | 0 | 0 |
| taker zh account language loading → loaded | 1024 | pass | 0 | 0 |
| taker zh account language loading → loaded | 390 | pass | 0 | 0 |
| taker zh account mail loading → loaded | 1440 | pass | 0 | 0 |
| taker zh account mail loading → loaded | 1024 | pass | 0 | 0 |
| taker zh account mail loading → loaded | 390 | pass | 0 | 0 |
| taker zh account preferences loading → loaded | 1440 | pass | 0 | 0 |
| taker zh account preferences loading → loaded | 1024 | pass | 0 | 0 |
| taker zh account preferences loading → loaded | 390 | pass | 0 | 0 |
| taker zh account profile loading → loaded | 1440 | pass | 0 | 0 |
| taker zh account profile loading → loaded | 1024 | fixed | **2**: `[answered-sponsors]/div{page-state}` disappeared; `[answered-sponsors]/[answered-sponsors-empty]` appeared | 0 |
| taker zh account profile loading → loaded | 390 | fixed | **2**: `[answered-sponsors]/div{page-state}` disappeared; `[answered-sponsors]/[answered-sponsors-empty]` appeared | 0 |
| taker zh account security loading → loaded | 1440 | pass | 0 | 0 |
| taker zh account security loading → loaded | 1024 | fixed | **1**: `[account-security-page]/[security-all-sign-ins]` moved 0,-6 0×0 | 0 |
| taker zh account security loading → loaded | 390 | fixed | **1**: `[account-security-page]/[security-all-sign-ins]` moved 0,-6 0×0 | 0 |
| taker zh answered finished loading → loaded | 1440 | pass | 0 | 0 |
| taker zh answered finished loading → loaded | 1024 | pass | 0 | 0 |
| taker zh answered finished loading → loaded | 390 | pass | 0 | 0 |
| taker zh answered loading → loaded | 1440 | pass | 0 | 0 |
| taker zh answered loading → loaded | 1024 | pass | 0 | 0 |
| taker zh answered loading → loaded | 390 | pass | 0 | 0 |
| taker zh answered prizes loading → loaded | 1440 | pass | 0 | 0 |
| taker zh answered prizes loading → loaded | 1024 | pass | 0 | 0 |
| taker zh answered prizes loading → loaded | 390 | pass | 0 | 0 |
| taker zh answered unfinished loading → loaded | 1440 | pass | 0 | 0 |
| taker zh answered unfinished loading → loaded | 1024 | pass | 0 | 0 |
| taker zh answered unfinished loading → loaded | 390 | pass | 0 | 0 |
| taker zh become sponsor loading → loaded | 1440 | pass | 0 | 0 |
| taker zh become sponsor loading → loaded | 1024 | pass | 0 | 0 |
| taker zh become sponsor loading → loaded | 390 | pass | 0 | 0 |
| taker zh conversations loading → loaded | 1440 | pass | 0 | 0 |
| taker zh conversations loading → loaded | 1024 | pass | 0 | 0 |
| taker zh conversations loading → loaded | 390 | pass | 0 | 0 |
| taker zh help loading → loaded | 1440 | pass | 0 | 0 |
| taker zh help loading → loaded | 1024 | fixed | **1**: `[help]/div:2` appeared | 0 |
| taker zh help loading → loaded | 390 | fixed | **1**: `[help]/div:2` appeared | 0 |
| taker zh home loading → loaded | 1440 | pass | 0 | 0 |
| taker zh home loading → loaded | 1024 | pass | 0 | 0 |
| taker zh home loading → loaded | 390 | pass | 0 | 0 |
| taker zh licences loading → loaded | 1440 | pass | 0 | 0 |
| taker zh licences loading → loaded | 1024 | pass | 0 | 0 |
| taker zh licences loading → loaded | 390 | pass | 0 | 0 |
| taker zh maps loading → loaded | 1440 | pass | 0 | 0 |
| taker zh maps loading → loaded | 1024 | pass | 0 | 0 |
| taker zh maps loading → loaded | 390 | pass | 0 | 0 |
| taker zh notifications loading → loaded | 1440 | pass | 0 | 0 |
| taker zh notifications loading → loaded | 1024 | pass | 0 | 0 |
| taker zh notifications loading → loaded | 390 | pass | 0 | 0 |
| taker zh passes loading → loaded | 1440 | pass | 0 | 0 |
| taker zh passes loading → loaded | 1024 | pass | 0 | 0 |
| taker zh passes loading → loaded | 390 | pass | 0 | 0 |
| taker zh profile loading → loaded | 1440 | pass | 0 | 0 |
| taker zh profile loading → loaded | 1024 | pass | 0 | 0 |
| taker zh profile loading → loaded | 390 | pass | 0 | 0 |
| taker zh quiz start loading → loaded | 1440 | pass | 0 | 0 |
| taker zh quiz start loading → loaded | 1024 | pass | 0 | 0 |
| taker zh quiz start loading → loaded | 390 | pass | 0 | 0 |
| taker zh referrals loading → loaded | 1440 | pass | 0 | 0 |
| taker zh referrals loading → loaded | 1024 | pass | 0 | 0 |
| taker zh referrals loading → loaded | 390 | pass | 0 | 0 |
| taker zh result loading → loaded | 1440 | fixed | **1**: `[x-column]/main:0` moved 0,-54 0×0 | 0 |
| taker zh result loading → loaded | 1024 | fixed | **1**: `[x-column]/main:0` moved 0,-54 0×0 | 0 |
| taker zh result loading → loaded | 390 | fixed | **1**: `[x-column]/main:0` moved 0,-54 0×0 | 0 |
| taker zh review loading → loaded | 1440 | pass | 0 | 0 |
| taker zh review loading → loaded | 1024 | pass | 0 | 0 |
| taker zh review loading → loaded | 390 | pass | 0 | 0 |
| taker zh search loading → loaded | 1440 | pass | 0 | 0 |
| taker zh search loading → loaded | 1024 | pass | 0 | 0 |
| taker zh search loading → loaded | 390 | pass | 0 | 0 |
| taker zh search results loading → loaded | 1440 | pass | 0 | 0 |
| taker zh search results loading → loaded | 1024 | pass | 0 | 0 |
| taker zh search results loading → loaded | 390 | pass | 0 | 0 |
| taker zh settings loading → loaded | 1440 | pass | 0 | 0 |
| taker zh settings loading → loaded | 1024 | fixed | **4**: `[settings-part-more]/[sign-out]` moved 0,52 0×0; `div:4/div{settings-band}` moved 0,52 0×0; `div:4/[settings-part-legal]` moved 0,52 0×0 | 0 |
| taker zh settings loading → loaded | 390 | fixed | **4**: `[settings-part-more]/[sign-out]` moved 0,52 0×0; `div:4/div{settings-band}` moved 0,52 0×0; `div:4/[settings-part-legal]` moved 0,52 0×0 | 0 |
| taker zh terms loading → loaded | 1440 | pass | 0 | 0 |
| taker zh terms loading → loaded | 1024 | pass | 0 | 0 |
| taker zh terms loading → loaded | 390 | pass | 0 | 0 |
| taker zh wallet loading → loaded | 1440 | pass | 0 | 0 |
| taker zh wallet loading → loaded | 1024 | pass | 0 | 0 |
| taker zh wallet loading → loaded | 390 | pass | 0 | 0 |
| taker zh wallet platform loading → loaded | 1440 | fixed | **2**: `[kudos-method]/[kudos-method-note]` moved 0,15.5 0×0; `[kudos-method]/section:0` moved 0,15.5 0×0 | 0 |
| taker zh wallet platform loading → loaded | 1024 | fixed | **2**: `[kudos-method]/[kudos-method-note]` moved 0,15.5 0×0; `[kudos-method]/section:0` moved 0,15.5 0×0 | 0 |
| taker zh wallet platform loading → loaded | 390 | fixed | **2**: `[kudos-method]/[kudos-method-note]` moved 0,15.5 0×0; `[kudos-method]/section:0` moved 0,15.5 0×0 | 0 |
| wallet period 1 | 1440 | pass | 0 | 0 |
| wallet period 1 | 1024 | pass | 0 | 0 |
| wallet period 1 | 390 | pass | 0 | 0 |
| wallet period 2 | 1440 | pass | 0 | 0 |
| wallet period 2 | 1024 | pass | 0 | 0 |
| wallet period 2 | 390 | pass | 0 | 0 |

截图（`docs/quizbuks/reviews/layout-jump-audit-2026-12-20/taker/`）：

- [notifications-tab-0 @390](layout-jump-audit-2026-12-20/taker/notifications-tab-0-390.jpg)
- [notifications-tab-2 @390](layout-jump-audit-2026-12-20/taker/notifications-tab-2-390.jpg)
- [taker-en-account-blocks-loading-loaded @390](layout-jump-audit-2026-12-20/taker/taker-en-account-blocks-loading-loaded-390.jpg)
- [taker-en-account-profile-loading-loaded @390](layout-jump-audit-2026-12-20/taker/taker-en-account-profile-loading-loaded-390.jpg)
- [taker-en-account-security-loading-loaded @390](layout-jump-audit-2026-12-20/taker/taker-en-account-security-loading-loaded-390.jpg)
- [taker-en-help-loading-loaded @390](layout-jump-audit-2026-12-20/taker/taker-en-help-loading-loaded-390.jpg)
- [taker-en-result-loading-loaded @390](layout-jump-audit-2026-12-20/taker/taker-en-result-loading-loaded-390.jpg)
- [taker-en-settings-loading-loaded @390](layout-jump-audit-2026-12-20/taker/taker-en-settings-loading-loaded-390.jpg)
- [taker-en-wallet-platform-loading-loaded @390](layout-jump-audit-2026-12-20/taker/taker-en-wallet-platform-loading-loaded-390.jpg)
- [taker-ja-account-blocks-loading-loaded @390](layout-jump-audit-2026-12-20/taker/taker-ja-account-blocks-loading-loaded-390.jpg)
- [taker-ja-account-profile-loading-loaded @390](layout-jump-audit-2026-12-20/taker/taker-ja-account-profile-loading-loaded-390.jpg)
- [taker-ja-account-security-loading-loaded @390](layout-jump-audit-2026-12-20/taker/taker-ja-account-security-loading-loaded-390.jpg)
- [taker-ja-help-loading-loaded @390](layout-jump-audit-2026-12-20/taker/taker-ja-help-loading-loaded-390.jpg)
- [taker-ja-result-loading-loaded @390](layout-jump-audit-2026-12-20/taker/taker-ja-result-loading-loaded-390.jpg)
- [taker-ja-settings-loading-loaded @390](layout-jump-audit-2026-12-20/taker/taker-ja-settings-loading-loaded-390.jpg)
- [taker-ja-wallet-platform-loading-loaded @390](layout-jump-audit-2026-12-20/taker/taker-ja-wallet-platform-loading-loaded-390.jpg)
- [taker-zh-account-blocks-loading-loaded @390](layout-jump-audit-2026-12-20/taker/taker-zh-account-blocks-loading-loaded-390.jpg)
- [taker-zh-account-profile-loading-loaded @390](layout-jump-audit-2026-12-20/taker/taker-zh-account-profile-loading-loaded-390.jpg)
- [taker-zh-account-security-loading-loaded @390](layout-jump-audit-2026-12-20/taker/taker-zh-account-security-loading-loaded-390.jpg)
- [taker-zh-help-loading-loaded @390](layout-jump-audit-2026-12-20/taker/taker-zh-help-loading-loaded-390.jpg)
- [taker-zh-result-loading-loaded @390](layout-jump-audit-2026-12-20/taker/taker-zh-result-loading-loaded-390.jpg)
- [taker-zh-settings-loading-loaded @390](layout-jump-audit-2026-12-20/taker/taker-zh-settings-loading-loaded-390.jpg)
- [taker-zh-wallet-platform-loading-loaded @390](layout-jump-audit-2026-12-20/taker/taker-zh-wallet-platform-loading-loaded-390.jpg)
