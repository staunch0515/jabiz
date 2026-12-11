# Q120 学者页面照原型开发：工作包与协调（主会话维护）

依据：已确认的画板（`docs/quizbuks/prototypes.md`）与差异调查 `QP2-board-gaps.md`。规则：`backend/quizbuks/CLAUDE.md` §5 第一条（原型就是约定）。

## 协调方式（需求方 2026-12-03）

- 需求方只在主会话交流。开发会话与原型会话都只向主会话汇报、提问（SendMessage）；不直接问需求方。
- 每个工作包一个会话、一个工作树、一条分支 `1.3/quizbuks-120<x>-<名>`（平台的包为 `1.3/phase-…`，从 `1.3/platform` 拉出）。
- 先写实施计划 `docs/quizbuks/plans/impl/Q120<x>.md`（原型版本、画板 → 组件 / 文件 / testid、测试清单、风险），发给主会话；**只实现已确认画板的计划由主会话批准**，涉及未确认画板、冻结画板的改动、偏离设计文档或决策的，由主会话转需求方。
- 只改本包列出的文件；要碰别的包的文件时先问主会话。`qb/` 两份必须相同。
- PR 描述放逐画板的 390px 截图表（画板 → 截图 → 一致 / 不同与理由），合并前由原型会话核对。需求方自己合并。

## 第 1 批（没有待决定的事，可以同时做）

| 包 | 画板 | 主要文件 | 不碰 |
|---|---|---|---|
| Q120a 框架 | 一级页首页式页头（⑥⑨⑪ 等）、子页的第一行（没有返回栏；内容里也不放 ‹，返回靠手势）、灰色占位（`@jabiz/ui` 的 `Skeleton` 包成应用内组件，0.3 秒不闪、10 秒提示）、居中的空状态（最多一个整行按钮）、往下滑自动加载的列表组件 | `frame/*`（不含 `Drawer.tsx`、`SettingsPage.tsx`）、`App.tsx` 的页头分支、新的共用组件 | 各页的内容 |
| Q120b 答题 | ⑧ ⑧b ⑧c | `qb/answer/Player.tsx`、`qb/answer/messages.ts`、`pages/PlayPage.tsx`、`Play.test.tsx`（发起方 `ChallengePlayPage` 回归） | `QuestionReview.tsx` |
| Q120c 答案解析 | ③c ③d ③e（新页，解析字段已有） | 新的解析页、`qb/answer/QuestionReview.tsx`、`App.tsx` 加一条路由、`frame/areas.ts` 加地址 | `ResultPage.tsx`（第 2 批） |
| Q120d 视频流 | ⑤ ⑤b ⑤c，连同删除"须先看完视频"在视频流中的部分 | `shorts/*`、`video/stage.tsx` | `PublicationPage.tsx` |
| Q120e 平台：继续与邮件链接页 | ㉞c ㉞d ㉟ 的版式与文字、㉟i ㉟j；"你"（平台中文） | `frontend/packages/ui/src/auth/*`（1.3/platform） | 自动登录、设好即登录、本人换邮箱（待决定） |

## 第 1 批：已合并（2026-12-03）

#830（平台，17zz35）、#831 #837（框架）、#832（答题）、#833 #836（答案解析）、#834（视频流）。

## 第 2 批（需求方 2026-12-03"开始第 2 批"）

画板以 `prototypes.md` 登记的版本为准（原型 artifact `1JTTSLyfTm81D6mgTVG5V1`，当前 v209）。第 1 批做好的框架（`frame/PageLead`、`Placeholder`、`EmptyState`、`LoadMore`、`TopPill`）一律复用，不另写。
要补后端数据的照 CLAUDE.md 做（模板、流程、迁移、OpenAPI 快照与 `pnpm gen:api`），后端改动写进本包的实施计划。

| 包 | 画板 | 主要文件 | 不碰 |
|---|---|---|---|
| Q121a 首页 | ① ①b ①c ①d（决定 1、4） | `pages/FeedPage.tsx`、`qb/view/FeedCard.tsx`（两份 `qb/`）、`qb/view/messages.ts` 的首页段、`feed.sql` | `HomeNotice` 之外的首页提示（㊹d 以后随成为学者做） |
| Q121b 开始答题页 | ② ②b（决定 3；删去"选答题语言"与"须先看完视频"） | `pages/PublicationPage.tsx`、`qb/view/PublicationContent.tsx` `Materials.tsx` `ProductCards.tsx`、`referral/ReferralPanel.tsx`、`publication.sql`、`App.tsx` 的 `/p` 页头分支 | ④（决定 17，网页照旧） |
| Q121c 答完页 | ③ ③b | `pages/ResultPage.tsx`、`App.tsx` 的 `/result` 页头分支、答完的后端输出（答完时刻、用时、答对几题、点亮的技能点） | 解析页（已合并） |
| Q121d 已答、奖品、通知 | ⑥ ⑥b ⑥c ⑥d、⑨ ⑨b、⑪ ⑪b–⑪g（决定 2、10） | `pages/HistoryPage.tsx`、`pages/PrizesPage.tsx`、`frame/prizes.ts`、`inbox/*`、对应模板 | 出示领奖码（调用 Q121f 的入口） |
| Q121e 领奖码与柜台 | ⑩ ⑬ ㊵ ㊶ ㊱ ㊱b ㊼ ㊼b ㊼c ㉝（决定 5、6、7；㊷ 不单独做） | `pass/*`、`staff/*`、`scan/*`、`pages/RedeemPage.tsx`、对应模板与流程 | — |
| Q121f 设置一组 | ㉖ ㉖b ㉖c ㉖d ㉗ ㉗b ㉙ ㉙b（等平台包） ㉚ ㉚b ㉛ ㉜ ㉟b ㉟c ㉟d（决定 10、13） | `frame/SettingsPage.tsx`、`pages/AccountPage.tsx` 及拆出的各部分、`ProfileForm.tsx` `ProfileDetails.tsx` `WelcomePage.tsx` `LikedTopics.tsx` `QuizLanguages.tsx`、`qb/AccountSections.tsx`、`accountPaths.ts` | `staff/StaffAccount.tsx`（㉝ 归 Q121e） |
| Q121g 平台：找回密码、邮件链接、第三方登录回来、有没有密码 | ㉞e ㉞f ㉟m ㉟e ㉟f ㉟k ㉟l，㉙b 所需的"是否设过密码"（决定 12、14） | `frontend/packages/ui/src/auth/*`、client、runtime（1.3/platform；由 Q120e 的会话接着做） | 自动登录、设好即登录、本人换邮箱 |

## 第 3 波（需求方 2026-12-03"开始下一波"，与第 2 批同时进行）

| 包 | 画板 | 主要文件 | 不碰 |
|---|---|---|---|
| Q122a 搜索与抽屉 | ⑫ ⑭（决定 10：保留抽屉的"店员柜台"） | `pages/SearchPage.tsx`、新的结果行组件、`frame/Drawer.tsx`、`frame/areas.ts` 的 `DRAWER_*` 段、`frame/xspec.ts`、按名字搜发起方的模板 | 首页卡片 `FeedCard`（Q121a，只复用） |
| Q122b 登录页（应用）、"你"、帮助与关于、维护页 | ㉞ ㉞b 的应用部分、应用文字的"你"、㊲ ㊳ ㊴（决定 11、16） | `App.tsx` 的 `/login` 分支、`signin.ts`、新的 `authTexts.ts`、`qb/HelpPage.tsx`、`help/*`、`pages/AboutPage.tsx`、`deploy/quizbuks/server/maintenance.html`、`wallet/messages.ts` 与 `qb/messages.ts` 中的"您" | 平台文件（Q121g）、设置页（Q121f） |
| Q122c 条款与证书核实 | ㊺ ㊺b ㊺c ㊺d（v208）、㊻ ㊻b ㊻c ㊻d | `qb/LegalPage.tsx` `ConsentGate.tsx` `TermsAgreement.tsx` `LegalLinks.tsx`、`qb/legal.ts`、证书核实页 `/verify/:key` 与所需公开模板 | 设置页、证书列表 ⑲ |
| Q122d 技能图 | ⑱ ⑱b ⑱c ⑱c2 ⑱c3 ⑱d ⑱d2 ⑱e ⑱f ⑱g ⑱h（决定 9） | `maps/**`、`qb/tree/*` 的新组件（保留发起方在用的 `KnowledgeMap`）、`qb/tree/messages.ts`、所需模板 | `share/SponsorMap.tsx` 之外的发起方页面 |

之后：㉕ ㊸ ㊹ 成为学者 / 发起方（在 ① ② ③ 合并之后）；⑲ ⑳ 成就与推荐（在 Q121b 合并之后，⑲ 依赖成就颁发 Q118d）；㉚ 通知表格与退订页（平台包 + 应用包）；"奖品名"字段；连锁点亮的个数。
等需求方决定的：⑮ 一族（D-Q77-5）、⑯ ⑰（汇率与上限）、㉑ 的贡献数字、㉒ ㉓（D-Q82-3）、㉔ 暂停。①+ ㉑+（向发起方提问）另定。

共用文件：`App.tsx`、`messages.ts`、`frame/messages.ts`、`frame/areas.ts`、`qb/play.ts` 各包只加自己的键、路由与字段，不改别人的；推送前合并最新的 `origin/1.3/quizbuks`（不变基），`qb/` 两份保持相同。

## 需求方的决定（2026-12-03，"照建议"）

画板之间的冲突（由原型会话把落选的一方改成与决定一致，经需求方重新确认；开发照决定做）：
1. 首页卡片照 ①：写剩余时间与"N 人答过"（⑦ 的这一句作废）。
2. 已答列表照 ⑥：封面在左、标题加粗（⑦ 的这一句作废）。
3. 按钮一律"开始挑战"（② 的"开始答题"改）。
4. 列表到底写"没有更多了"（⑦d"这一行不出现"作废）。
5. 领奖码自动换新码，不要"换一个新码"按钮（㊶ 的过期状态作废）。
6. ㊷ 在 ㊱ 中做成第四个标签。
7. ⑩ 与 ㊱ 一律"已交给学者"。
8. ㊹c 主按钮用"挑战"的说法；㊹f 删去"先看完视频再答"的解析句。
9. ⑱ 的方向切换用图标按钮（照 ⑱f），记号用奖章（照 ⑱e，不用六边形）。

代码有、画板没画的：
10. 保留 ⑪ 筛选、⑬"关闭"、⑭"店员柜台"、㉖ 的发起方行 /"成为发起方"/ 退出登录、㉞ 的发起方入口。

与已有决策或安全相关的：
11. 中文下登录照旧邮箱在前（Q50）。
12. 打开邮件链接不自动登录，保留再点一下。
13. 出生年份照旧填具体年份。
14. 设好新密码即登录：以后再说。
15. 本人换邮箱（㉟g ㉟h）：以后，先做平台设计。
16. 维护页"计时会补回来"：后端真做到才写，否则删去。
17. ~~④ 外部链接的底栏只在原生外壳里做，网页照旧新开标签页。~~（由需求方 2026-12-11 的决定取代，见下一行）
    需求方 2026-12-11：学者页的外部链接在网页、PWA 与外壳中都在应用内打开，底部 × 返回（P34，`quizbuks-web/app/src/links/InAppBrowser.tsx`）。

另：加入链接的确认页显示地址（D84 的细化，17zz35）——同意。

画板全部画完后的检查（2026-12-03，"确认，照建议"）：㊹b ㉕b 改"开始挑战"；⑯e 改"店员交给你就算领了"；㊺d 去掉 ×（往下划关掉）；㊷ 注明已并入 ㊱b、不单独做；㉟b 改"就可以开始挑战了"；从没设过密码的学者在 ㉙ 看到"设密码"（平台改动，第 2 批另立平台包）。以上即 v208，需求方确认。

另（2026-12-03，"确认，照建议"）：③c ③d ③e ㊹f ㉕f 第一行的 ‹ 去掉（原型改 v209；Q120a 的 PageLead 不带 ‹，Q120c 的解析页去掉 ‹）；往下滑加载更多失败时照 ⑦d 第 9 条写出原因（Q120a）。

还没定（没有建议）：公开主页 / 技能 / 成就（改 D-Q77-5）；对话按发起方一条（改 D-Q82-3）；转出汇率与每次上限；㉔ 去掉暂停 / 恢复；公开发起方 ㉑ 的贡献数字。

## 第 2 批中需求方的决定（2026-12-03）

- Q121g ㉟f：认得但用不了的登录链接也答地址（不答原因），任何设备都预填（新决策 D86）；㉟l：Google 与 Apple 取消都显示 ㉟l（有"再试一次"），取代 D67 的静默回登录页。
- 奖品名暂取 `redeemDescription` 第一句、省略号截断；短的"奖品名"字段以后另做一包。
- "点亮 N 个技能点"（① ② ③ 统一）：只算合格后直接点亮的绑定节点（未点亮为 1，已点亮不显示），成就取该节点的；连锁点亮以后随 ⑱ 一族。
- ⑨ 现金奖品写"现金奖励 · 值 N 学分"，不写 ¥（等转出汇率的决定）。
- ⑪ "回复了你"与"发布了新的知识问答"照现有内容（站内信不含他人数据）；其余照画板句式。
- 标签上的数量暂用平台 PageTabs 的药丸，以后平台另改。
- ② 系列行暂显示发起方口号（没有就只显示名字）；系列与期数以后另做。
- ② 与视频流的"···"照 ㉓：不想看、屏蔽发起方、举报；屏蔽与举报以发起方为对象（原"还没定"的一条由此定下，Q121b 补后端）。去掉服务端"须先看完视频"的检查。
- ⑬ 先不放"输入码"；柜台有短数字时（要先改 ㊱ 原型）再加。
- ③ 不再有逐题下的商品卡（Q60b 在答完页的一处），以后先出原型再加到解析页；"地址"按钮先不画，门店地址以后随 ㉑f。
- ㉖b 删除账号保留 D62 的必须勾选。
- ㉚ 通知表格与 ㉚b 退订页的其余部分以后另立平台包与应用包。
