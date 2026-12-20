# PUB-LINK-ONLY：只凭扫码或链接的发布

依据：发起方页面画布 `MoDRsYwnA5qxfJyUvs13TC` 版本 `1797783422-64ef` 最下一排的画板 S11q、S10q、S10qr、S10qp、S10qt（需求方确认，经主会话转达；登记在 `docs/quizbuks/prototypes-sponsor.md`）。

## 1. 规则

- 发布多一个设定"在哪里出现"（`placement`）：`FEED`（首页、搜索和地图，缺省）或 `LINK_ONLY`（只凭扫码或链接）。草稿中以 `QB_PUBLICATION_SAVE` 保存，提交即冻结，复制时随发布，审批内容在 `LINK_ONLY` 时写明它，上线时冻结到卡片。
- `LINK_ONLY` 的发布不出现在任何"列出发布"的地方：学者首页与搜索（`qb.app.feed`）、技能图与知识树上的列表（`tree-upcoming`、`platform-gates`、`sponsor-tier-locked`）、发起方主页（`sponsor-past-publications`、`qb.public.sponsor-page-publications`、`sponsor-contrib`）、搜索发起方的"进行中 N 个"（`search-sponsors`）、条件的发起方（`criterion-sponsors`）、证书页（`certificate-earned`）。
- 链接与二维码照旧打开开始答题页：`qb.app.publication`、`publication-tiers`、`qb.public.publication` 与开始答题不看它；受众条件照样适用（不满足的打开后不能挑战，和其他按条件的发布相同）；结束后按已结束显示（同现在的分享链接）。学者自己的列表（已答、奖品、通知）照旧列出，学者一侧不写"仅扫码/链接"。
- 曝光费（F-M8）：`LINK_ONLY` 不推送给其他学者，用了别人共享的视频也不买曝光次数、不预付、不结算（`PublicationPrepayments.exposurePriced`）；配送费不变。
- 没有新的参数：这是发起方对一个发布的选择，不是平台的数字。

## 2. 后端

| 项 | 文件 |
|---|---|
| 字典 `urn:jabiz:dict:quizbuks:publication-placement` | `publishing/Placement.java`、`PublishingConfig` |
| 字段（发布：可空、旧行读作 `FEED`；卡片：必填） | `QbPublications`、迁移 `V183__quizbuks_publication_placement.sql`（只加列） |
| 保存、校验（`QB_PUBLICATION_PLACEMENT_INVALID`）、复制 | `PublicationProcesses` |
| 提交检查、审批内容、卡片 | `PublicationReadiness.Draft`、`PublicationApprovals`、`PublicationEditing` |
| 曝光费 | `PublicationPrepayments.exposurePriced` |
| 列表模板：`AND c.placement = 'FEED'` | 见第 1 节；`PlacementListsTest` 扫描 `queries/qb/{app,public}`：凡是只列 `audience = 'PUBLIC'` 的模板都要同时有它（例外：站内信 `inbox*`，发起方发给学者的消息是有意送达的） |

## 3. 发起方页面

| 画板 | 组件 / 文件 | testid |
|---|---|---|
| S11q 在哪里出现 | `publishing/PlacementField.tsx` 的 `PlacementField`（`PublicationWizard` 的 `audience` 一节最上面），`PlacementCountLine`（绿框第一块：两种文字同在一格，不显示的只隐藏，所以同高），`LinkOnlyFeeRows`（费用一节）；只凭扫码或链接时不统计人数，分享一节不填曝光次数；摘要行前加「只凭扫码或链接」（`draftSummaries.ts`） | `publication-placement`、`publication-placement-{FEED,LINK_ONLY}`、`placement-count`、`audience-link-only`、`publication-link-only-fees`、`link-only-fee-{distribution,exposure}`、`publication-exposure-link-only` |
| S10q 列表 | `rows/PublicationRow.tsx`（标签与每行都留的 96px 一列 `qr`）、`publishing/PublicationRowMenu.tsx`（`PublicationQrButton`、「···」的「二维码」）、`PublicationActions.tsx`（S12 顶上的按钮改叫「二维码」、打开 S10qr） | `publication-link-only`、`publication-qr-column`、`publication-qr`、`publication-menu-qr` |
| S10qr 二维码 | `publishing/LinkQrDialog.tsx` 的 `LinkQrDialog`；码在浏览器中由分享链接生成（`qr.ts`）；「下载（PNG）」只有码（`qrPng`，高清、留白边） | `link-qr-dialog`、`link-qr-image`、`link-qr-name`、`link-qr-sponsor`、`link-qr-link`、`link-qr-copy`、`link-qr-paper`、`link-qr-language`、`link-qr-png`、`link-qr-print`、`link-qr-close` |
| S10qp 海报 | `LinkQrDialog.tsx` 的 `LinkPoster` 与 `PrintPoster`：海报放在 `<body>` 下，打印时只印它（`index.css` 的 `qb-print-only` / `qb-printing`），纸张为所选的 A4 / A5（A5 等比缩小），亮色外观；名称与发起方名用所选语言的写法，没有即原文 | `link-poster`、`link-poster-{sponsor,name,line,hint,brand}` |
| S10qt 学者 | 不改 | — |

原来的分享二维码（Q21，`PublicationQrDialog`：PNG / SVG / 海报，分享一节的面板）照旧用于首页、搜索和地图的发布；只凭扫码或链接的发布在列表、「···」与 S12 顶上打开 S10qr。删除的功能：无。

## 4. 测试

- `it/LinkOnlyIT`：只凭扫码或链接的发布不在首页、搜索、发起方主页（公开与 App）、搜索发起方的"进行中"、发起方的贡献与过往发布中；开始答题页可开始、公开页可读，结束后与同样结束的首页发布显示相同；不认识的值被拒、复制保留、可改回。
- `ExposureFeeIT.aLinkOnlyPublicationBuysNoExposuresWhoeverVideoItUses`、`PlacementListsTest`；场景快照多一列 `placement`。
- 发起方页面：`publishing/linkOnly.board.test.tsx`（画板的文字、顺序、状态与三语）。
- e2e：`link-only.spec.ts`（设定、列表的标签与二维码、学者首页搜不到但能从链接开始），`layout-sponsor.spec.ts` 加「在哪里出现」切换的 `expectSamePage`。
