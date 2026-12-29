# 帮助文案：旧功能 → 新做法对照（F-F11）

给发起方看的帮助文案（三语）。帮助中心的内容存在数据库里（FAQ 为 `QbFaqEntry`），**由内容管理员在平台管理系统的"FAQ"中发布**，改了不用重新部署；这里是文案的底稿，功能改了先改这里再请内容管理员照改。
用词照 `docs/quizbuks/glossary.md`；`tools/quizbuks/terms/terms.test.mjs` 扫描本目录。来源：Q90 T1b（样板指南的"旧功能 → 新做法"一节），旧功能的删除清单与替代在 `plans/impl/F-S2.md` §7（D1–D8），节点证书在 `plans/impl/F-S5.md`，规则与运维在 `operations.md` §7.27；新功能本身的帮助在 `knowledge-map.md`。

- **可以发布**：对照里的每个新做法都已上线（F-S2、F-S3、F-S5 已合并）。
- **对象**：发起方，FAQ 的 `audience` = `SPONSOR`，分类 `PUBLISHING`；一条三语的条目，内容就是下面的表。
- **页面名称**：照现在的界面写——发起方页面的"技能 → 技能图"（`/sponsor/skills`，旧地址 `/sponsor/publications/map` 转到这里）与"技能 → 成就"，发布草稿的"合格后得到"一节，学者 App 侧边菜单的"技能"（`/taker/maps`）与"成就"（`/taker/account/certificates`；"我的主页"的标签已经没有了）。日文、英文的叫法见下表。界面改名时同步改这里。
- 参数：一位发起方至多 10 张自己的图（`qb.tree.sponsor.max-trees`）。
- **措辞已对过实现**：每一行都对过 `F-S2.md` §7、`F-S5.md` 与 `operations.md` §7.27；"照旧"一行是没有被删的功能（见 `F-S2.md` §7 之外的 F-C4、F-S3）。
- 截图：不需要；对照表不配图。

## 一、给发起方（FAQ 的 `audience` = `SPONSOR`，分类 `PUBLISHING`）

### 中文 · 以前的认证、轮、前置条件和科技树，现在怎么做？

以前用来决定"谁能答什么、谁能得到什么"的几项功能，现在都由知识结构图承担：一张图把要学的东西排成节点，学者在绑定节点的发布上合格就点亮节点，点亮是永久的。下表按"以前 → 现在 → 在哪里"对照；新功能本身的说明见"什么是知识结构图""怎样建立与发布自己的知识结构图"。

| 以前 | 现在 | 在哪里 |
|---|---|---|
| 发布的"前置条件"（先完成另一个发布，或持有某个认证，才能答这个发布） | 在知识结构图的节点上设条件。节点要求"答题前须点亮"另一个节点时，没有点亮它的学者看不到、也不能开始绑定这个节点的发布 | 发布草稿的"合格后得到"一节；节点的条件在"技能 → 技能图"里编辑 |
| 平台的"认证"与"轮"（人工授予、认领合格、认证概况） | 平台的知识结构图。学者在绑定节点的发布上合格，节点就点亮，不再有人工授予、认领和"轮" | 学者 App 侧边菜单的"技能" |
| 发起方自己的认证与轮（含奖励为 0 的"轮"） | 发起方自己的知识结构图：每位发起方可以有至多 10 张，提交后由你的运营商的另一位成员审核。点亮节点的发布可以不设奖励档位 | "技能 → 技能图"，发布草稿的"合格后得到" |
| "持有认证的人不能再答这一轮" | 去掉了。节点点亮是永久的，学者再答同一节点上的其他知识问答照常得到奖励，只是节点不会再"点亮一次" | — |
| 协议理解答题卡（首页与概况里的"理解条款"卡） | 去掉了。需要类似的答题时，由平台在自己的图上建节点 | — |
| 科技树 | 知识结构图。发起方的图上显示每个节点的点亮人数（人数很少时不显示） | "技能 → 技能图" |
| 申请成为发起方、生成推荐链接、提供或赞助合作权益所需的认证 | 点亮平台指定的节点。哪个节点由平台设定；没有指定时，这些功能不开放，页面会说明要点亮哪个节点 | 学者 App 或发起方页面上相应功能的页面 |
| 证书（按认证签发） | 成就：学者点亮节点（或答题记录够了）就得到成就，成就的凭证就是证书，没有有效期；第一次下载时签发 PDF；持有人可以停用和恢复核实页的分享。以前签发的旧证书照常核实和下载，到有效期为止 | 学者 App 侧边菜单的"成就"；发起方在"技能 → 成就"建成就，在"技能 → 技能图"给节点选点亮后颁发的成就 |
| **照旧**：复制发布、发布设置的导出、版本切换、知识问答文件、资料包（发起方包已撤下） | 同前 | 发起方资料页的"导出 / 导入"，发布详情页 |

### 日本語 · 以前の認証・ラウンド・前提条件・テックツリーは、いまどうなりますか？

以前は「だれが何に回答できるか、だれが何を受け取れるか」を決めていた機能が、いまは知識マップに集約されています。マップは学ぶことをノードとして並べた図で、学者がノードに結び付いた公開に合格するとノードが解放され、解放はずっと有効です。下の表は「以前 → いま → どこで」の対応です。新しい機能そのものの説明は「知識マップとは何ですか？」「自分の知識マップを作って公開するには？」をご覧ください。

| 以前 | いま | どこで |
|---|---|---|
| 公開の「前提条件」（別の公開を先に終える、または認証を持っていないと回答できない） | 知識マップのノードに条件を設定します。ノードが別のノードの「回答前に解放」を求めるとき、それを解放していない学者には、そのノードに結び付いた公開は表示されず、始めることもできません | 公開の下書きの「合格で得られるもの」の節。ノードの条件は「スキル → スキルマップ」で編集します |
| プラットフォームの「認証」と「ラウンド」（手動の付与、合格の申請、認証の概況） | プラットフォームの知識マップ。学者がノードに結び付いた公開に合格するとノードが解放されます。手動の付与、申請、「ラウンド」はなくなりました | 学者のアプリのサイドメニューの「スキル」 |
| 主催者自身の認証とラウンド（報酬が 0 の「ラウンド」を含む） | 主催者自身の知識マップ。主催者ごとに 10 枚まで持て、提出すると運営パートナーの別のメンバーが審査します。ノードを解放する公開は報酬の段階を設けなくてもかまいません | 「スキル → スキルマップ」、公開の下書きの「合格で得られるもの」 |
| 「認証を持つ人は、そのラウンドにもう回答できない」 | なくなりました。ノードの解放はずっと有効で、同じノードのほかのクイズに回答しても報酬はいつもどおりです。ノードがもう一度「解放」されることはありません | — |
| 規約理解クイズのカード（ホームや概況の「規約を理解する」カード） | なくなりました。同様のクイズが必要なときは、プラットフォームが自分のマップにノードを作ります | — |
| テックツリー | 知識マップ。主催者のマップには、ノードごとの解放人数が表示されます（人数が少ないときは表示されません） | 「スキル → スキルマップ」 |
| 主催者への申請、紹介リンクの作成、提携特典の提供・協賛に必要だった認証 | プラットフォームが指定したノードを解放すること。どのノードかはプラットフォームが設定します。指定がないときはこれらの機能は使えず、その画面にどのノードを解放すればよいかが表示されます | 学者のアプリまたは主催者ページの、該当する機能の画面 |
| 証明書（認証に基づく発行） | 実績：学者がノードを解放する（または回答の記録が足りる）と実績を獲得します。実績の証明書には有効期限がなく、PDF は最初にダウンロードしたときに発行されます。持ち主は確認ページの共有を止めたり再開したりできます。以前に発行された証明書は、有効期限までこれまでどおり確認・ダウンロードできます | 学者のアプリのサイドメニューの「実績」。主催者は「スキル → 実績」で実績を作り、「スキル → スキルマップ」でノードに解放時に付与する実績を選びます |
| **これまでどおり**：公開のコピー、公開設定のエクスポート、版の切り替え、Quiz ファイル、資料パッケージ（主催者パッケージは廃止） | 変わりません | 主催者資料ページの「書き出す / 読み込む」、公開の詳細ページ |

### English · How do the old certifications, rounds, prerequisites and tech tree work now?

The features that used to decide who may answer what, and who gets what, are now carried by knowledge maps. A map lays out what there is to learn as nodes; a Learner lights a node by passing a publication bound to it, and a lit node stays lit. The table below goes "before → now → where". For the new feature itself, see "What is a knowledge map?" and "How do I make and publish my own knowledge map?".

| Before | Now | Where |
|---|---|---|
| A publication's "prerequisites" (finish another publication, or hold a certification, before answering this one) | Set a condition on a node of the knowledge map. When a node asks for another node to be lit before answering, Learners who have not lit it neither see nor start a publication bound to this node | The "What passing lights" section of the publication's draft; the node's conditions are edited in "Skills → Skill maps" |
| The platform's "certifications" and "rounds" (granting by hand, claiming a pass, the overview) | The platform's knowledge maps. A Learner who passes a publication bound to a node lights it; there is no granting by hand, no claiming and no "round" | "Skills" in the side menu of the Learner App |
| A Sponsor's own certifications and rounds (including "rounds" with a reward of 0) | A Sponsor's own knowledge maps: each Sponsor may have up to 10, and another member of your operator reviews each once submitted. A publication that lights a node may have no reward tiers | "Skills → Skill maps"; "What passing lights" in the publication's draft |
| "Whoever holds the certification can no longer answer that round" | Gone. A lit node stays lit, and answering other quizzes of the same node still gives their rewards as usual; the node is just not "lit again" | — |
| The agreement-understanding quiz card (the "understand the terms" card on the home and overview) | Gone. When a similar quiz is needed, the platform makes a node on its own map | — |
| The tech tree | The knowledge map. A Sponsor's map shows, for each node, how many Learners lit it (not shown when the number is small) | "Skills → Skill maps" |
| The certification needed to apply as a Sponsor, make a referral link, or provide or sponsor partner benefits | Lighting the node the platform names. The platform sets which node; when none is set, these features are not open, and their page says which node to light | The page of the feature in the Learner App or the Sponsor app |
| Certificates (issued by certification) | Achievements: a Learner who lights a node (or whose answer record qualifies) earns an achievement, and its certificate has no validity period; the PDF is issued the first time it is downloaded; the holder may stop and resume sharing its verify page. Certificates issued before can still be verified and downloaded until their validity ends | "Achievements" in the side menu of the Learner App; a Sponsor makes achievements in "Skills → Achievements" and chooses the one lighting a node grants in "Skills → Skill maps" |
| **Unchanged**: copying a publication, exporting publication settings, switching versions, Quiz files, profile packages (Sponsor packages were withdrawn) | As before | "Export / Import" on the Sponsor profile page; a publication's detail page |
