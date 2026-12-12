# 帮助文案：知识结构图（F-S2）

给学者与发起方看的帮助文案（三语）。帮助中心的内容存在数据库里（FAQ 为 `QbFaqEntry`），**由内容管理员在平台管理系统的"FAQ"中发布**，改了不用重新部署；这里是文案的底稿，功能改了先改这里再请内容管理员照改。
用词照 `docs/quizbuks/glossary.md`；`tools/quizbuks/terms/terms.test.mjs` 扫描本目录。规则与运维见 `docs/quizbuks/plans/impl/F-S2.md`、`operations.md` §7.27。

- **可以发布**（F-S3e）：看图与编辑的页面都已上线。学者的页面：App 侧边菜单的"技能"（`/taker/maps`）、"成就"（`/taker/account/certificates`）与发起方页面上的图；发起方的页面："技能"区域的"技能图"（`/sponsor/skills`，编辑器与版本）与"成就"（`/sponsor/skills/achievements`）两个标签（旧地址 `/sponsor/publications/map` 转到 `/sponsor/skills`），发布草稿的"合格后得到"一节（选点亮的技能点），发起方名菜单的"挑战与成就"（`/sponsor/company/challenges`，挑战与发起方的证书；旧的"证书"地址转到这里）。
- **截图**：由 e2e `quizbuks-web/e2e/tests/tree-graph.spec.ts` 截取（亮色、英文界面），在 CI 的 e2e 报告（`quizbuks-e2e-report-*`）中该用例的附件：`knowledge-map-sponsor-editor.png`（编辑器）、`knowledge-map-sponsor-map.png`（生效的图与点亮人数）、`knowledge-map-taker-locked.png`（学者的图：前置未点亮的节点）、`knowledge-map-taker-lit.png`（合格后节点点亮）。页面改了，下一轮 CI 的截图随之更新；内容管理员发布条目时取最新一轮的。
- 参数（写进文案的是缺省值，改了参数时同步改这里）：一张图至多 200 个节点（`qb.tree.max-nodes`），一位发起方至多 10 张自己的图（`qb.tree.sponsor.max-trees`，"＋ 再建一张图"另建一张）。
- 技能图的编辑页没有"证书名称"一栏：发起方的图上，学者点亮节点得到的是该节点颁发的成就（成就的凭证就是证书，见 glossary）；旧版本里节点已有的证书名称随版本原样保留。图之间不互相引用节点，要用别处的进展就以成就作条件。

## 一、给学者（FAQ 的 `audience` = `TAKER`，分类 `ANSWERING`）

### 中文 · 什么是知识结构图？

知识结构图把一个领域要学的东西排成一张图：每个节点是一项知识或能力，节点之间的线表示"先学什么、再学什么"。平台有自己的图，发起方也可以有自己的图。
每个节点写明怎样点亮：通常是在绑定这个节点的知识问答上合格，有的节点还要先点亮别的节点（"答题前须点亮"的节点没有点亮时，这个节点的知识问答不能开始）。有的节点不用答题，点亮了它需要的节点就会自动点亮。

### 中文 · 怎样点亮节点？

找到绑定这个节点的知识问答并合格，节点就会点亮（合格后几秒到几分钟内）；依赖它的节点满足条件时也会接着点亮。点亮是永久的：以后再答同一节点的其他知识问答照常得奖励，但节点不会再"点亮一次"。
只有你此刻能开始的知识问答才算"可答"：受众、邀请、地区、视频等条件不符合，或你已答过，都不算。
如果点亮有误（例如答案外流），运营商或平台可以经另一位成员审核后撤销，你会收到站内信说明原因。撤销后，原来那次合格不再算；以后在这个节点的知识问答上再次合格，会重新点亮。

### 中文 · 点亮节点能开放什么？

平台图上的一些节点点亮后会开放平台的功能，例如推荐朋友、在 App 中申请成为发起方；发起方点亮相应的节点后可以提供或赞助权益。功能没有开放时，相应的页面会说明要点亮哪个节点。撤销点亮后功能随之关闭。

成为学者、成为发起方都要先答官方的知识问答，点亮平台图上的「成为学者」「成为发起方」。成为发起方的每条路都一样：在 App 中申请、在发起方页面注册或用加入链接加入，都要已点亮「成为发起方」；还没有账号的，先在 App 注册、答题点亮，再用同一账号申请。

### 中文 · 为什么我看不到某个知识问答？

绑定知识结构图节点的知识问答，要先点亮这个节点要求"答题前点亮"的节点才能看到：在那之前，首页不列出它，打开链接也显示找不到，收件箱里关于它的通知也不显示。点亮要求的节点后它就会出现，页面上写着它的节点"合格即点亮"；合格后写"已点亮"。已经答过的知识问答，随时都能看自己的结果。

### 日本語 · 知識マップとは何ですか？

知識マップは、ある分野で学ぶことを一枚の図にまとめたものです。ノードはひとつの知識や力を表し、ノードをつなぐ線は「何を先に、何を後に学ぶか」を表します。プラットフォームのマップのほか、主催者が自分のマップを持つこともあります。
ノードごとに点灯のしかたが書かれています。多くはそのノードに結び付いたクイズに合格することで、ほかのノードを先に点灯する必要があるものもあります（「回答前に点灯が必要」なノードが点灯していないと、そのノードのクイズは始められません）。回答の要らないノードは、必要なノードが点灯すると自動で点灯します。

### 日本語 · ノードを点灯するには？

そのノードに結び付いたクイズに合格すると、ノードが点灯します（合格から数秒〜数分）。それを必要とするノードも、条件を満たせば続けて点灯します。点灯はずっと続きます。同じノードのほかのクイズに回答しても報酬はいつもどおりですが、もう一度「点灯」することはありません。
「回答できる」のは、いま始められるクイズだけです。対象、招待、地域、動画などの条件が合わないもの、すでに回答したものは含まれません。
点灯に誤りがあった場合（答えの流出など）、運営パートナーまたはプラットフォームが、別のメンバーの審査を経て取り消すことがあります。その場合は理由をメッセージでお知らせします。取り消し後は元の合格は数えられません。そのノードのクイズにあらためて合格すると、もう一度点灯します。

### 日本語 · ノードを点灯すると何が使えるようになりますか？

プラットフォームのマップには、点灯すると機能が使えるようになるノードがあります。たとえば友だち紹介や、アプリからの主催者への申請です。主催者は該当するノードを点灯すると、特典の提供や協賛ができるようになります。使えないときは、その画面にどのノードを点灯すればよいかが表示されます。点灯が取り消されると、その機能も使えなくなります。

テイカーになるにも主催者になるにも、先に公式のクイズに答えて、プラットフォームのマップの「テイカーになる」「主催者になる」を点灯します。主催者になる方法はどれも同じで、アプリからの申請、主催者ページでの登録、参加リンクからの参加のいずれも「主催者になる」の点灯が必要です。まだアカウントがない場合は、先にアプリで登録してクイズに答えて点灯し、同じアカウントで申請してください。

### 日本語 · 見えないクイズがあるのはなぜですか？

知識マップのノードに結び付いたクイズは、そのノードが「回答前に点灯が必要」とするノードを先に点灯すると見えるようになります。それまではホームに出ず、リンクを開いても見つからないと表示され、そのクイズについての受信箱のお知らせも表示されません。必要なノードを点灯すると現れ、ページにはそのノードが「合格で点灯」と書かれます。合格すると「点灯済み」になります。回答したクイズは、いつでも自分の結果を見られます。

### English · What is a knowledge map?

A knowledge map lays out what there is to learn in a field as one picture: each node is a piece of knowledge or a skill, and the lines between nodes show what to learn first and what comes next. The platform has its own maps, and a Sponsor may have one too.
Each node says how it is lit: usually by passing a quiz bound to it, sometimes only after other nodes are lit (while a node marked "to be lit before answering" is not lit, the quiz of this node cannot be started). A node that asks for no quiz lights by itself once the nodes it needs are lit.

### English · How do I light a node?

Pass a quiz bound to the node and it lights (within seconds to minutes of passing); the nodes that depend on it light in turn when their conditions are met. A node stays lit: answering other quizzes of the same node gives their rewards as usual, but the node is not "lit again".
Only the quizzes you can start right now count as open to you: not those whose audience, invitation, region or video rules leave you out, and not those you have answered.
If a lighting was wrong (for example, answers were shared), the operator or the platform may revoke it after another member reviews the request; you will get a message with the reason. After that, the pass it rested on no longer counts; passing a quiz of the node again lights it anew.

### English · What does lighting a node unlock?

Some nodes of the platform's maps unlock a feature once lit, such as referring friends or applying in the App to become a Sponsor; a Sponsor who lights the matching node may provide or sponsor benefits. While a feature is not open, its page says which node to light. If a lighting is revoked, the feature closes again.

Becoming a Taker and becoming a Sponsor both start with the official quiz: answer it to light "Become a Taker" or "Become a Sponsor" on the platform's map. Every way to become a Sponsor needs "Become a Sponsor" lit: applying in the App, registering in the Sponsor app, or joining from a join link. Without an account yet, register in the App first, light the node, then apply with the same account.

### English · Why can't I see a quiz?

A quiz bound to a knowledge map node shows once you have lit the nodes it needs lit before answering: until then it is not on your home, its link says it cannot be found, and inbox notices about it do not show. Once those nodes are lit it appears, and its page says passing lights its node; after you pass, the node shows as lit. A quiz you have answered always shows your own result.

## 二、给发起方（FAQ 的 `audience` = `SPONSOR`，分类 `PUBLISHING`）

### 中文 · 怎样建立与发布自己的知识结构图？

每位发起方可以有至多 10 张自己的图（点亮的是学者），都在"技能 → 技能图"（`/sponsor/skills`）：上面一排是你的图，"＋ 建一张图"画第一张，"＋ 再建一张图"另建一张，再点一次选中的图可以改图的名称和说明。点一个点即在右边编辑名称、说明和点亮条件，"＋ 加一个点"在图上加一个点。每次修改在停下 1 秒后自动存为草稿；草稿中会列出全部问题（例如条件绕成一个圈、引用了不存在的点），有问题照样能保存，但提交审核前要改好。"提交审核"交给你所属运营商的另一位成员审核，审核中可以"撤回"，批准后生效；被退回的版本显示理由，改好后再提交。
点亮条件只能是"以下全部""以下任一"或"至少 N 条"，每条是本图的另一个点、"有成就「…」"，或合格一个绑定本点的发布。"答前须满足"打开时，条件满足之前学者看不到绑定本点的发布；它只能用在最外层的"以下全部"中。金色的下拉选择点亮后颁发的成就。图之间不互相引用节点：要用别处的进展，就以成就作条件（成就可以当任何一张图的条件）。
有进行中的发布绑定的点不能删除；停用整张图时，绑定它的进行中发布会结束，你会收到通知。

### 中文 · 怎样让发布点亮节点？

在发布草稿的"合格后得到"一节选你的图中要点亮的技能点（也可以不点亮技能点，只有奖励）。点亮技能点的发布可以不设奖励档位。学者在这个发布上合格即点亮该点；点的条件打开了"答前须满足"时，没有满足的学者看不到、也不能开始这个发布。

### 中文 · 什么是成就？

成就是学者一路上得到的表彰，列在"技能 → 成就"（`/sponsor/skills/achievements`）：怎么得到、得到的人数、是哪些点的条件；"新建成就"新建一个。成就可以在点亮某个点时颁发（在"技能图"里给点选这个成就），也可以按答题记录颁发：答完、合格、满分的次数，平均得分率，得到的学分，全部够了就颁发（只算你自己的发布，不算调查问卷）。得到以后就一直保留，学者可以在 App 的"成就"中下载它的证书。成就可以当任何一张图的条件（"有成就「…」"）。规则改了只对以后生效，"按新规则补发给已经够了的人"补发一次。"停用"后不再颁发，已经得到的人照旧保留。

### 日本語 · 自分の知識マップを作って公開するには？

主催者はそれぞれ自分のマップを 10 枚まで持てます（点灯するのはテイカーです）。どれも「スキル → スキルマップ」（`/sponsor/skills`）にあります。上の列があなたのマップで、「＋ マップを作る」で最初の一枚を、「＋ マップをもう一つ」でもう一枚を作ります。選んでいるマップをもう一度押すと、名前と説明を変えられます。ノードを押すと右側で名前・説明・点灯の条件を編集し、「＋ ノードを追加」でノードを加えます。変更は手を止めて 1 秒後に下書きとして保存されます。下書きには問題点（条件が輪になっている、存在しないノードを参照しているなど）がすべて表示されます。問題があっても保存はできますが、審査に出す前に直してください。「審査に提出」で、あなたの運営パートナーの別のメンバーが審査し、承認されると有効になります。審査中は「取り下げる」ことができます。差し戻された版には理由が表示されます。直してから再提出してください。
点灯の条件は「以下すべて」「以下いずれか」「少なくとも N 件」だけで、各項目はこのマップの別のノード、「実績「…」を持つ」、またはこのノードに結びつけた公開の合格です。「回答前に必要」をオンにすると、満たすまでそのノードの公開はテイカーに表示されません。これはいちばん外側の「以下すべて」の中でだけ使えます。金色のメニューで、点灯時に付与する実績を選びます。マップどうしでノードを参照することはできません。ほかでの進み具合を使うときは実績を条件にします（実績はどのマップの条件にもできます）。
実施中の公開が結びついているノードは削除できません。マップ全体の使用を停止すると、結びついた実施中の公開は終了し、お知らせが届きます。

### 日本語 · 公開でノードを点灯させるには？

公開の下書きの「合格で得られるもの」の節で、ご自身のマップの点灯させるノードを選んでください（ノードを点灯させず、報酬だけにすることもできます）。ノードを点灯させる公開は報酬の段階を設けなくてもかまいません。テイカーがその公開に合格するとノードが点灯します。ノードの条件で「回答前に必要」がオンのときは、条件を満たしていないテイカーにはその公開が表示されず、始めることもできません。

### 日本語 · 実績とは何ですか？

実績は、テイカーが道の途中で得る表彰です。「スキル → 実績」（`/sponsor/skills/achievements`）に、得かた、得た人数、条件にしているノードとともに並びます。「実績を作る」で追加します。実績は、ノードが点灯したとき（「スキルマップ」でノードにこの実績を選ぶ）、または回答の記録で付与します：回答・合格・満点の回数、平均得点率、得たクドスのすべてを満たしたとき（自分の公開だけを数え、アンケートは数えません）。一度得たらずっと残り、テイカーはアプリの「実績」で証明書をダウンロードできます。実績はどのマップの条件にもできます（「実績「…」を持つ」）。ルールの変更はこれからの分にだけ効き、「新しいルールで、すでに足りている人に付与する」で一度付与します。「停止」した実績は今後付与されず、得た人はそのまま持ちます。

### English · How do I make and publish my own knowledge map?

Each Sponsor may have up to 10 maps of their own (lit by Takers), all in "Skills → Skill maps" (`/sponsor/skills`): the row at the top has your maps; "+ Create a map" draws the first and "+ Another map" adds one; choose the chosen map again to change its name and description. Choose a node to edit its name, description and condition on the right; "+ Add a node" adds one. Every change is saved as the draft a second after you stop; the draft lists every problem (a condition going round in a circle, a node that does not exist, and so on). A draft with problems is still saved, but fix them before submitting it. "Submit for review" sends it to another member of your operator; while in review you can take it back, and once approved it is in effect. A version sent back shows the reason: fix it and submit it again.
A node's condition is "All of these", "Any one of these" or "At least N of these"; each item is another node of this map, "has the achievement …" or passing a publication bound to the node. With "Before answering" on, Takers do not see the node's publications until it is met; it can only be used in the outermost "All of these". The gold menu chooses the achievement lighting the node grants. Maps do not name each other's nodes: to build on progress elsewhere, make an achievement the condition (any map can ask for one).
A node with running publications bound cannot be deleted; retiring the whole map ends the running publications bound to it, and you are told.

### English · How does a publication light a node?

In the "What passing lights" section of the publication's draft, pick the node of your map it lights (or light none and give only the reward). A publication that lights a node may have no reward tiers. A Taker who passes it lights the node; when the node's condition has "Before answering" on, Takers who have not met it neither see nor start the publication.

### English · What is an achievement?

An achievement is an honour Takers earn on the way. "Skills → Achievements" (`/sponsor/skills/achievements`) lists yours: how each is earned, how many earned it and which nodes ask for it; "New achievement" adds one. An achievement is granted when a node is lit (choose it on the node in "Skill maps"), or by the answer record: times finished, passed or perfect, the average score and Kudos earned, all of them met (only your own publications count, not surveys). Once earned it is kept, and the Taker can download its certificate under "Achievements" in the App. Any map can ask for an achievement ("has the achievement …"). A changed rule applies from then on; "Award it under the new rule to those who already qualify" awards it once. A retired achievement is not awarded again; those who have it keep it.

### 中文 · 什么是挑战？合格后得到什么？

挑战是你所属运营商在平台图副本的节点上出的知识问答，只给发起方答，在发起方名菜单的"挑战与成就"里（`/sponsor/company/challenges`）。点节点可看它的状态、点亮后开放的功能（如电子奖品、到店领取的奖品）与赠送额度，以及可以开始的挑战。挑战没有奖励，每个只能答一次。合格后节点点亮：开放的奖励方式即可在发布中使用，赠送额度进入平台费账户（每个节点只赠送一次，有到期日）。不合格时请等运营商的下一场挑战。入驻申请通过后才能答。

### 日本語 · チャレンジとは？ 合格すると何が得られますか？

チャレンジは、所属する運営パートナーがプラットフォームマップのコピーのノードに出すクイズで、主催者だけが回答します。主催者名のメニューの「チャレンジと実績」（`/sponsor/company/challenges`）にあります。ノードを押すと、状態、点灯で使えるようになる機能（デジタル賞品、店頭で受け取る賞品など）と付与クレジット、始められるチャレンジがわかります。チャレンジに報酬はなく、各チャレンジに回答できるのは 1 回だけです。合格するとノードが点灯し、使えるようになった報酬の方法を公開で選べるようになります。付与クレジットはプラットフォーム利用料アカウントに入ります（ノードごとに 1 回だけ、有効期限あり）。不合格のときは次のチャレンジをお待ちください。主催者の申し込みが承認されると回答できます。

### English · What is a challenge, and what does passing it give?

A challenge is a quiz your operator sets on a node of its copy of a platform map, answered only by Sponsors, under "Challenges & achievements" in the menu of your Sponsor name (`/sponsor/company/challenges`). Choose a node to see its state, what lighting it opens (such as digital prizes or prizes collected in person) and its granted credit, and the challenges you can start. A challenge has no reward, and each is answered once. Passing lights the node: the reward methods it opens can be chosen for your publications, and the granted credit goes to your platform fee account (once per node; it expires). If you did not pass, wait for your operator's next challenge. You can answer once your Sponsor application is approved.

## 三、怎样核实证书（F-S5）

节点证书：节点写明了证书名称，点亮它的那一刻就得到证书（不写有效期；点亮之前才加到节点上的证书不补发）。核实页（`/taker/verify/<证书编号>`，无需登录）显示证书名称、颁发方、证书上的名字、点亮日期与状态，不显示分数、住址或邮箱。核实页有最长 60 秒的缓存：撤销点亮或停用链接后，核实页最多晚一分钟（60 秒）才更新。截图由 e2e `quizbuks-web/e2e/tests/certificates.spec.ts` 覆盖的页面对应。

### 中文 · 怎样核实证书？怎样分享、停用我的证书？（学者）

别人只要拿到证书的核实链接（在侧边菜单的"成就"中点开一个成就，"核实链接"开关打开时可以复制、分享），就能在核实页看到：证书名称、颁发方、证书上的名字、点亮日期和状态。节点证书没有有效期，所以页面不写有效期：状态是"有效"，被撤销的点亮会显示"已收回"（原来那次合格不再算），已删除账号的证书显示"没有这张证书"。核实页不显示你的分数、住址或邮箱。
链接默认可用，链接本身是一串无法猜出的编号。你可以随时关掉成就上的"核实链接"：之后打开链接或扫 PDF 上二维码的人只会看到"链接已关闭"，看不到证书的任何内容；再打开开关即恢复，链接不变。"成就"页最上面的"公开成就"开关（默认关闭）打开后，拿到你的公开地址的人能看到你的名字和成就，看不到分数和邮箱。
停用或被撤销后，核实页最多晚一分钟才更新：页面缓存了这么久。
下载 PDF：第一次点"下载证书（PDF）"时才签发，之后下载的都是同一份；PDF 上写点亮日期、颁发方和核实地址，没有有效期。

### 日本語 · 証明書はどうやって確認してもらいますか？ 共有を止めるには？（テイカー）

証明書の確認リンクを知っている人なら、確認ページで証明書の名前、発行者、証明書上の名前、点灯日、状態を見られます（サイドメニューの「実績」で実績を開き、「確認リンク」のスイッチがオンのときにリンクをコピー・共有できます）。ノードの証明書に有効期限はないため、ページにも期限は載りません。状態は「有効」で、点灯が取り消されると「取り消し」と表示されます（そのときの合格は無効になります）。アカウントを削除した人の証明書は「この証明書は見つかりません」になります。確認ページにスコア・住所・メールアドレスは表示されません。
リンクは初期状態で有効で、推測できない番号です。実績の「確認リンク」はいつでもオフにでき、オフにするとリンクを開いた人や PDF の QR コードを読んだ人には「リンクは閉じられています」とだけ表示され、証明書の内容は何も見えません。スイッチを戻せば再び有効になり、リンクは変わりません。「実績」のページのいちばん上の「実績を公開」のスイッチ（初期はオフ）をオンにすると、公開アドレスを知っている人があなたの名前と実績を見られます（点数とメールアドレスは見えません）。
共有を止めた後や取り消された後、確認ページに反映されるまで最大 1 分かかります（その間ページはキャッシュされるためです）。
PDF は「証明書をダウンロード（PDF）」を初めて押したときに発行され、以降は同じものがダウンロードされます。PDF には点灯日、発行者、確認用アドレスが載り、有効期限はありません。

### English · How do I let others verify my certificate, and turn sharing off?（Taker）

Anyone with a certificate's check link (open an achievement under "Achievements" in the side menu; while its "Check link" switch is on, the link can be copied or shared) sees on the verify page the certificate's name, who issued it, the name on it, the day it was lit and its state. A node's certificate has no end date, so the page shows none: it is "Valid"; a revoked lighting shows "Revoked" (the pass it came from no longer counts), and the certificate of a deleted account shows "No such certificate". The page never shows your scores, address or e-mail.
The link works by default, and it is a number nobody can guess. You can turn an achievement's "Check link" off at any time: whoever opens the link, or scans the QR code on the PDF, is then told only "Link closed", and sees nothing of the certificate. Turn it on again and the same link works. With the "Public achievements" switch at the top of "Achievements" on (it is off until you turn it on), anyone with your public address sees your name and achievements, never your scores or email.
After you turn sharing off, or a lighting is revoked, the verify page can take up to a minute (60 seconds) to show it: the page is cached for that long.
The PDF is issued the first time you choose "Download the certificate (PDF)"; every later download is that same file. It shows the day it was lit, the issuer and the verify address, and no end date.

### 中文 · 发起方的证书怎样核实与分享？

发起方点亮节点（例如运营商出的挑战）得到的证书在发起方名菜单的"挑战与成就"里：可以下载 PDF（第一次下载时签发）、复制核实链接、停用与恢复分享。核实页与学者的证书相同：显示证书名称、颁发方（图的主人：平台、运营商或设置了证书的发起方）、证书上的公司名、点亮日期与状态，没有有效期；点亮被撤销显示"已收回"，账号删除后显示"没有这张证书"。发起方的证书不出现在任何公开页上，只有拿到链接的人才能看到。停用与撤销最多晚一分钟（60 秒）才在核实页上更新。
你自己的图（技能 → 技能图）上，给节点选点亮后颁发的成就：点亮这个节点的学者得到这个成就，可以下载它的证书，颁发方是你的公司；这随版本一起由运营商审核。运营商的副本沿用平台模板的证书，不能改。

### 日本語 · 主催者の証明書はどう確認してもらいますか？

主催者がノード（運営パートナーのチャレンジなど）を点灯して得た証明書は、主催者名のメニューの「チャレンジと実績」にあります。PDF のダウンロード（初回に発行）、確認用リンクのコピー、共有の停止と再開ができます。確認ページはテイカーの証明書と同じで、証明書の名前、発行者（マップの持ち主：プラットフォーム、運営パートナー、または証明書を設定した主催者）、証明書上の会社名、点灯日、状態を表示し、有効期限はありません。点灯が取り消されると「取り消し」、アカウントを削除すると「この証明書は見つかりません」になります。主催者の証明書はどの公開ページにも載らず、リンクを知っている人だけが見られます。共有の停止や取り消しが確認ページに反映されるまで最大 1 分（60 秒）かかります。
自分のマップ（スキル → スキルマップ）では、ノードに点灯時に付与する実績を選べます。そのノードを点灯したテイカーはこの実績を得て、貴社名義の証明書をダウンロードできます。版と一緒に運営パートナーが審査します。運営パートナーのコピーはプラットフォームのテンプレートの証明書をそのまま使い、変更できません。

### English · How can others verify a Sponsor's certificate?

The certificates a Sponsor gets by lighting a node (such as an operator's challenge) are under "Challenges & achievements" in the menu of your Sponsor name: download the PDF (issued the first time), copy the verify link, turn sharing off and on. The verify page is the same as for a Taker's certificate: its name, who issued it (the owner of the map: the platform, an operator, or a Sponsor who named a certificate), the company name on it, the day it was lit and its state, with no end date; a revoked lighting shows "Revoked", and once the account is deleted it shows "No such certificate". A Sponsor's certificate is on no public page: only someone with the link sees it. Turning sharing off, or a revocation, can take up to a minute (60 seconds) to show on the verify page.
In your own map (Skills → Skill maps) you choose the achievement lighting a node grants: a Taker who lights it earns that achievement and can download its certificate, issued by your company; your operator reviews it with the rest of the version. An operator's copy keeps the platform template's certificate and cannot change it.
