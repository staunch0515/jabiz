# App Store 的年龄分级与审核说明（Q49d-2）

由需求方在 App Store Connect 中填写。本页给出每项的答案与理由；表单的措辞以 App Store Connect 显示的为准，意思不同时按理由作答。

## 1. 提交审核的前提（Apple 审核指南）

| 要求 | 条款 | 由谁 | 状态 |
|---|---|---|---|
| App 内删除账号 | 5.1.1(v) | 平台 17i + Q71 | 已完成（设置 → 删除账号）；Apple 登录的账号删除时撤销授权（平台 17j-b） |
| 有第三方登录就要有 Sign in with Apple；第三方登录不在 App 内的网页中进行 | 4.8；Google 的政策 | 平台 17j、17l + Q49c-2 | 已实现（Q49c-2：`ASWebAuthenticationSession`，服务器 profile `apple`）；等真机核对 |
| 不只是网站的外壳：原生的推送、Universal Links、系统浏览器登录 | 4.2 | 平台 17k、17l + Q49c-2 | 已实现（Universal Links Q49c-1；推送与系统浏览器登录 Q49c-2，服务器 profile `push,apns`）；等真机核对 |
| 有奖活动的正式规则，写明 Apple 不是赞助方 | 5.3.3 | Q49a（规则页 `/legal/contest-rules`）；商店说明末尾已写 | 已完成 |
| 用户生成内容：发布前审核、举报、联系方式 | 1.2 | 发布前审核已有（D-Q49d-7）；举报入口 Q49a、Q121b | 已完成 |

**以上都完成之前只做 TestFlight 的内部测试**，不提交审核（被拒的记录会留在 App 的审核历史中）。

**提交前另要核对的两条风险**（Q49c-2，2026-12-30，这次不为它们扩大范围）：

- [ ] **Apple 登录的形式**：App 中的 Apple 登录是网页流程（系统浏览器中的 Apple 页面，按钮的标题与标志按 Apple 的规定，D67 第 6 条），不是原生的 `ASAuthorizationAppleIDButton` 表单。审核员若要求原生表单，需要平台接受 App 给出的 Apple 身份令牌（平台改动，另开计划）。
- [ ] **推送的种类**：目前只有中奖通知一种（`qb.prize-won`）。若审核以 4.2（最低功能）认为原生功能不够，可加"新问卷"等推送（应用的 `PushTemplate`，并在画板 ㉚ 加一行，须先确认画板）。

## 2. 年龄分级

App Store Connect →（本 App）→ App 信息 → 年龄分级。所有内容类问题都答**无**：

| 问题 | 答 | 理由 |
|---|---|---|
| 暴力、恐怖、成人内容、粗俗或低俗幽默、医疗信息 | 无 | 问卷由发起方撰写，发布前一律审核（`operations.md`"阶段一"） |
| 酒精、烟草或药物的使用或提及 | 无 | 不允许这类问卷（D-Q49d-7） |
| 赌博、模拟赌博 | 无 | 答题不付费，奖励按分数给出，不是抽签或押注 |
| 竞赛（若表单问到） | 有 | 按分数给奖品的问卷（规则见 Q49a 的规则页） |
| 不受限制的网页访问 | 否 | 外壳只停在 `/taker/`，其他地址交给 Safari（Q49c） |
| 用户生成内容 | 是 | 发起方撰写的问卷；学者之间不能交流 |
| 消息与聊天 | 否 | 收件箱只有运营方与发起方的通知，不能回复 |
| 广告 | 否 | |

按内容算出的级别多半是 4+ 或 9+。**目标是 18 岁以上**（D-Q49d-1）：在年龄分级页选"覆盖为更高的年龄分级"并选 **18+**，与 Google Play 的目标年龄一致。

## 3. App 审核信息（每个版本）

- **登录信息**：审核专用的学者账号（需求方在 production 注册，邮箱已验证、资料已填）。**只填在 App Store Connect 中，不进仓库。** 审核期间至少有一份这个账号还没答过的问卷（`play-review.md` §1）。
- **备注**（照下面粘贴；Q49c-2 之后按实际补全）：

```
QuizBuks is for people who answer quizzes published by shops and win a prize at the shop's counter.
Sign in with the account above, answer a quiz from Home, see the result and the prize, and the past quizzes in History.

Native features: Universal Links open the app from our emails; sign-in with Google, Apple, Facebook and LINE runs in
the system browser (ASWebAuthenticationSession) and returns to the app; push notifications (Apple Push Notification
service) tell Learners when they have won a prize, and can be turned on or off in Settings → Notifications. Only the
Learners' pages open inside the app; every other page opens in Safari.

Shops publish quizzes on a separate website. Nothing can be bought in the app. Every quiz is reviewed before it is
published; users can report a quiz from its page. Apple is not a Sponsor of the prizes; the official rules are
linked from every quiz. Accounts can be deleted from Settings → Delete account.
```

- **联系信息**：需求方的姓名、电话与邮箱（Apple 只用于审核联系）。

## 4. 其他设置

| 项目 | 选 | 理由 |
|---|---|---|
| 价格 | 免费 | |
| 销售范围 | 全部国家或地区，**去掉中国大陆** | 需求方 2026-10-28（D-Q49c-5） |
| 出口合规 | 只用标准加密（HTTPS），已在 Info.plist 中声明 `ITSAppUsesNonExemptEncryption = false`，上传时不再询问 | Q49c-1 |
| 内容版权 | 不含第三方内容的权利问题：问卷由发起方提供并按发起方条款负责 | 发起方条款 |
| 类别 | 主要：购物；次要：可不选 | D-Q49d-3 |
| 主要语言 | 英文（English (U.S.)）；本地化：日文、简体中文 | 主要市场是美国（需求方 2026-12-30，D-Q49c-6） |
| 截图 | 6.9 英寸 iPhone（1320 × 2868），每种语言 6 张：workflow `QuizBuks store` 的产物 `<语言>/iphone/` | |

## 5. 提交前的核对

- [ ] §1 的前提都已完成并部署到 production
- [ ] App 隐私按 `appstore-privacy.md` 填完
- [ ] 年龄分级按 §2 填完（覆盖为 18+）
- [ ] 三种语言的商店信息照 `appstore-listing.*.md` 粘贴，截图来自最新的 `QuizBuks store`
- [ ] `apple-app-site-association` 在 production 上可以取到（`deploy/quizbuks/DEPLOY.md`），TestFlight 版中邮件链接打开 App
- [ ] 审核账号可以登录，并有可答的问卷
