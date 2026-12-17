# 三种语言 · 补漏：学者看到的其余文字（2026-12-16）

需求方 2026-12-16：学者页面上的一切文字按学者的界面语言显示，没有该语言即作者的原文；发起方相应的编辑处能写三种语言。
规则与出口同 `LANG-1-one-rule.md`、`LANG-3-templates.md`：SQL `qb_text`、Java `QbTexts.in(值, 读者语言, 作者语言)`、前端 `pickText(值, 界面语言, original)`（必须给出作者的原文语言）。

## 补上的地方

| # | 位置 | 之后 | 测试 |
|---|---|---|---|
| 1 | 结果页的到店、电子奖品说明与公司（`play.AttemptResults`） | 说明 `QbTexts.in(descriptionTranslations, null, 读者, description)`；公司 `CompanyNames.shown`（名字不翻译即原文） | `TakerTextLanguagesIT` |
| 2 | 推荐页的问答名、奖品说明、公司（`ReferralProcesses` 的查看） | 名称 `PublicationLanguages.shownText`，其余同 1 | 同上 |
| 3 | `qb.app.referral-links` | 新列 `referralDescription`（`qb_text(translations,'referralDescription',…)`），App `referral/api.ts` 优先用它 | 同上；`referral/api.test.ts` |
| 4–6 | 领奖码核对、店员核对通行证、打开电子奖品 | 同 1、2 | `TakerTextLanguagesIT` |
| 7 | 站内信（奖品说明、推荐奖励）、推送（公司）、邀请邮件（公司） | 站内信按收件人语言逐语言取；推送读收件人账号的 `locale`；邀请邮件随发布的主要语言（与邮件中的发布名同一语言） | `TakerTextLanguagesIT`、`BroadcastNotifyIT`、`InvitationIT` |
| 8 | 证书与成就的颁发者 | 签发时冻结三语的名字到新列 `qb_certificate.issuer_names`（V179，只加列）；显示按读者语言，旧证书照旧显示 `issuer_name` | `CertificateIssuerLanguagesIT` |
| 9 | 系列名 | `series` 加进 `PublicationLanguages.FIELDS`（发布的译文页可写、AI 可译、提交时同其他字段检查缺译）；学者端 `publication.sql`、`tree-upcoming.sql` 按读者语言 | `TakerTextLanguagesIT` |
| 10 | 前端没给原文的 `pickText` | 收件箱：模板 `qb.app.inbox` 新列 `original`（系统消息与平台公告 `zh`，发起方通知为其语言），页面以它为原文，搜索也按它；主题词以平台原文 `zh`。其余调用处的模板已按读者语言取好（LANG-3），不需改 | `inbox/original.test.ts`、`topics.test.ts`、`InboxIT` |
| 11 | 只适合中文的 `'、'` | `qb/lists.ts` 的 `joinList`：中文照旧 `、`，其他语言 `Intl.ListFormat` | `qb/lists.test.ts` |

## 不改

- 发起方付现金、发电子奖品时手写的备注（自由文字，原样）。
- 平台的内容以 `zh` 为原文（`QbTexts.PLATFORM_ORIGINAL`，前端 `PLATFORM_ORIGINAL`）。
- 邀请邮件的收件人是一个地址（可能还没有账号），没有界面语言：随发布的主要语言。
