# 三种语言 · 第 1 包：一条规则、一个出口（2026-12-14）

需求方同意的分包（经主会话）：第 1 包定规则与出口并以一个模板示范；第 2 包新的翻译位置、第 3 包其余模板、第 4 包检查，另开。

## 规则

学者看到的一切按其**界面语言**；没有该语言的译文即退回**作者的原文**（基础列 / 作者的语言），不按固定的 en→ja→zh 顺序。
首页只列出提供学者界面语言的问答（需求方 2026-12-15，原话「保持不显示」）：只有中文的问答在英文或日文界面下不显示。
筛选与显示用同一个语言（`:__language`）；`shownLanguages` / 内容语言开关既不决定显示语言，也不再决定筛选（App 仍传 `languages` 表示要筛选，其值不读）。收件箱的通知同样按界面语言筛选；设置中的「Quiz 的语言」开关、`QB_SETTINGS_SAVE` 的 `contentLanguages`、帮助手册中的说明一并去掉（已保存的值保留、不读）。见 `Q59-languages.md` §1 的更新。

例外（照已确认的画板保留）：法律文本缺少界面语言时显示英文并注明、可切换到日文（画板 ㊺），`LEGAL_ORIGINAL = 'en'`。

## 出口

| 处 | 出口 |
|---|---|
| 请求的语言 | 平台 17zz61：模板中的 `:__language`（不需声明，由平台按 `Accept-Language` 绑定，调用者不能传），PR #1091 |
| SQL | `qb_text(translations jsonb, 字段, 读者, 原文)`（卡片的平铺译文、发布的带哈希译文）与 `qb_text(texts jsonb, 读者, 作者语言)`（I18nText、介绍译文），迁移 V176 |
| Java | `content.QbTexts.in(…)`，同两种形状；`PublicationLanguages.cardText` / `textIn` 改为经它 |
| 前端 | `src/qb/text.ts`：`pickText` / `textIn` / `i18nTextOf`（两个 SPA 相同）；取代 legal 的 `pickText`、`play.ts` 与 `profile`/`publishing` 的 `i18nOf`、`LitGains` 的 `i18nOf`、`RecordTab` 的 `nameIn`、`topics.ts`、`CountrySheet`、品牌名的查表 |

界面语言改变时，两个 SPA 的查询客户端使全部查询失效（回答随请求的语言而变）。

## 本包改的模板

- `qb.app.sponsor-events`（示范，截图那条）：发布名、奖品、成就都经 `qb_text` 与 `:__language`。
- `qb.app.feed`、`qb.app.publication`、`qb.app.referral-links`：显示语言 = 卡片提供界面语言即用它，否则卡片的主语言（发起方列在首位、学者能作答的语言；进行中的作答用作答的语言）；没有译文的文字是卡片的原文（基础列）；首页给了 `:languages` 即只列提供界面语言的（值不读），在其余两处只为旧客户端接受、不读。
- `qb.app.sponsor-past-publications`：`:language` 不再读，文字经 `qb_text`。
- `qb.app.inbox`：搜索按读者看到的文字（`qb_text`）与英文（照旧），`:lang` 不再读。

`public/` 下的模板（分享链接以 `?lang=` 定语言）与其余模板见第 3 包 `LANG-3-templates.md`。

## 测试

- `ViewerLanguageIT`：英文界面下往来的发布名为英文，只有中文的退回中文；日文界面两者都是中文原文；SQL 函数的各种形状。先在旧模板上失败（已验证），再在新模板上通过。
- `QbTextsTest`、`text.test.ts`（两个 SPA）：四种存储形状与退回。
- `PublicationLanguagesTest`：英文原文的卡片对英文读者显示原文，不再显示主语言的译文。

## 已知限制

- ~~作者语言不明的 I18nText 退回按代码排序的第一个~~：第 3 包已逐处给出作者的语言（`LANG-3-templates.md`）。
