# 三种语言 · 第 3 包：其余模板（2026-12-15）

规则与出口见 `LANG-1-one-rule.md`：学者看到的一切按界面语言，没有该语言的译文即退回作者的原文，绝不按固定的语言顺序。
本包把其余给学者（与发起方的学者预览）显示问答、发起方、奖品、技能树、成就文字的地方都改为经同一出口。

## 出口的补充

| 补充 | 内容 |
|---|---|
| V178 | `qb_text(translations, NULL, 读者, 原文)`：字段为 NULL 即平铺的 `{语言: 文本}` 译文，原文另存（运营商名称 `nameTranslations`、奖品说明 `descriptionTranslations`）；`QbTexts.in(…, null, …)` 同 |
| 作者的语言 | 发起方的 I18nText（技能树、节点、成就、自定义项目）= `coalesce(QbSponsor.language, QbSponsorPage.language)`；平台与运营商的 = `'zh'`（`QbTexts.PLATFORM_ORIGINAL`）。LANG-1 的"已知限制"（作者语言不明退回按代码排序的第一个）就此去掉 |
| 公开页 | 读者语言只是请求的 `:__language`：`qb/legal.ts` 的 `publicQuery` 送界面语言（不再是浏览器自己的 Accept-Language；公开缓存按 `Vary: Accept-Language`）；模板参数 `language` / `languages` 只为旧客户端保留、不读取，分享链接的 `?lang=` 不再决定显示的语言（第 4 包的 `LANGUAGE_PARAM`）。公开视图为此加了卡片的 `translations`、发起方的 `language`、运营商的 `nameTranslations`；帮助中心 `qb.public.faq` 以 `qb_text(…, 'zh')` 给出一种语言 |
| 流程的输出 | 流程中的模板没有请求的语言：点亮结果 `LightingView` 带 `original`（树主人的语言），前端以 `pickText(值, 界面语言, original)` 取 |
| 前端 | 模板已按读者取好的文字以普通字符串给出（`pickText` / `i18nTextOf` 把字符串当作各语言同一文字）；`customItems.ts`、`tree/states.ts`、`tree/api.ts` 接受字符串 |

## 非模板的取文字（随第 4 包的清单一起改）

| 位置 | 之前 | 之后 |
|---|---|---|
| `app/feed.sql`、`history.sql`、`publication.sql` | `translations -> dl.lang ->> 'x'` 手写取值（结果相同） | `qb_text(translations, 'x', dl.lang, 原文)`，经同一出口 |
| `CertificateProcesses`（证书 PDF 的名称） | `nameIn`：按固定的语言顺序 | `QbTexts.in(名称, 单据语言, 作者语言)`；作者语言由新模板 `qb.system.certificate-author` 取（树主人或成就主人的发起方语言，平台的为 `PLATFORM_ORIGINAL`），首次签发多一条语句（`CertificateStatementBudgetIT` 10 → 11） |
| `MessageProcesses`（成就名、分享视频标题的站内信） | 没有该语言即退回 `en` | `QbTexts.in(…, 收件人语言, 作者语言)`；作者 = 成就的所有者或视频的提供方，其发起方语言，否则 `PLATFORM_ORIGINAL` |
| `HelpMaterialsText`（AI 帮助的材料） | `FALLBACK` 固定顺序 | 手册与 FAQ 以 `PLATFORM_ORIGINAL`、法律文本以 `QbTexts.LEGAL_ORIGINAL`（`'en'`，与前端同值）为原文，`QbTexts.in` 取 |
| 发起方 SPA `sharedvideos/api.ts` 的 `titleIn` | 自己的取法 | 删去；`AssetsPage`、`Sharing`、`SharedVideoField`、`VideoUseSection`、`VideoUsesProvided` 改用 `qb/text.ts` 的 `textIn` |

第 4 包的"待修"清单（`TakerTextExceptions.PENDING_PACKAGE_3`、`TextPickingSourceTest`、两个 `text.rules.test.ts`）就此清空，只剩法律文本的永久例外。

## 例外（照旧）

- 法律文本（画板 ㊺，`LEGAL_ORIGINAL = 'en'`）。
- 结果页的逐题回顾保留作答的语言。

## 测试

- `ViewerLanguageIT`：往来、学分明细、分享页（`Accept-Language`；`?lang=` 不再改变）的问答名与公司名在英、日、中界面下各自正确；只有中文与日文的成就在英文界面下是作者的中文，日文界面是日文；V178 的平铺形状。旧模板上失败 3 项（已验证），新模板通过。
- `QbTextsTest`：平铺形状。
- `PublicHelpIT`：帮助中心的问答在英文界面是英文，在日文界面（没有日文）是平台的中文原文，不是按代码排序的英文。`CoverLanguagesIT`、`SiteLanguagesIT`、`CertificateEarnedIT` 改以 Accept-Language 读。
- Vitest：`publicQuery` 送界面语言（`qb/legal.test.ts`）；发起方公开页只以界面语言读、不再传 `p.languages`（`share/sponsorPage.test.tsx`）。
- Vitest：结果页的点亮在日文界面下以树主人的原文显示（不再是按代码排序的英文）；技能树接受模板给的字符串。改前失败（已验证）。

## 未在本包

- 证书冻结的颁发者名不翻译（冻结即原样）。
- 发起方自己的后台（`qb/sponsor/**`）显示平台文字的地方不属学者所见，不在本包。
