# 三种语言 · 第 3 包：其余模板（2026-12-15）

规则与出口见 `LANG-1-one-rule.md`：学者看到的一切按界面语言，没有该语言的译文即退回作者的原文，绝不按固定的语言顺序。
本包把其余给学者（与发起方的学者预览）显示问答、发起方、奖品、技能树、成就文字的地方都改为经同一出口。

## 出口的补充

| 补充 | 内容 |
|---|---|
| V178 | `qb_text(translations, NULL, 读者, 原文)`：字段为 NULL 即平铺的 `{语言: 文本}` 译文，原文另存（运营商名称 `nameTranslations`、奖品说明 `descriptionTranslations`）；`QbTexts.in(…, null, …)` 同 |
| 作者的语言 | 发起方的 I18nText（技能树、节点、成就、自定义项目）= `coalesce(QbSponsor.language, QbSponsorPage.language)`；平台与运营商的 = `'zh'`（`QbTexts.PLATFORM_ORIGINAL`）。LANG-1 的"已知限制"（作者语言不明退回按代码排序的第一个）就此去掉 |
| 公开页 | 读者语言 = 模板参数 `language`（或 `languages` 的第一个；学者 App 的分享页传界面语言，商家网站等传其页面的语言，即分享链接的 `?lang=`），没有即请求的 `:__language`；公开视图为此加了卡片的 `translations`、发起方的 `language`、运营商的 `nameTranslations` |
| 流程的输出 | 流程中的模板没有请求的语言：点亮结果 `LightingView` 带 `original`（树主人的语言），前端以 `pickText(值, 界面语言, original)` 取 |
| 前端 | 模板已按读者取好的文字以普通字符串给出（`pickText` / `i18nTextOf` 把字符串当作各语言同一文字）；`customItems.ts`、`tree/states.ts`、`tree/api.ts` 接受字符串 |

## 例外（照旧）

- 法律文本（画板 ㊺，`LEGAL_ORIGINAL = 'en'`）。
- 结果页的逐题回顾保留作答的语言。

## 测试

- `ViewerLanguageIT`：往来、学分明细、分享页（`Accept-Language` 与 `?lang=`）的问答名与公司名在英、日、中界面下各自正确；只有中文与日文的成就在英文界面下是作者的中文，日文界面是日文；V178 的平铺形状。旧模板上失败 3 项（已验证），新模板通过。
- `QbTextsTest`：平铺形状。
- Vitest：结果页的点亮在日文界面下以树主人的原文显示（不再是按代码排序的英文）；技能树接受模板给的字符串。改前失败（已验证）。

## 未在本包

- 证书 PDF 的名称（`CertificateProcesses.nameIn`）与 `QB_MY_CERTIFICATIONS` 的名称仍按旧顺序取（流程中没有作者语言），另开。
- 证书冻结的颁发者名不翻译（冻结即原样）。
- 发起方自己的后台（`qb/sponsor/**`）显示平台文字的地方不属学者所见，不在本包。
