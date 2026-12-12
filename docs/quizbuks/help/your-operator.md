# 帮助文案：你的运营商（F-S1b）

给发起方看的帮助文案（三语）。帮助中心的内容存在数据库里（FAQ 为 `QbFaqEntry`），**由内容管理员在平台管理系统的"FAQ"中发布**，改了不用重新部署；这里是文案的底稿，功能改了先改这里再请内容管理员照改。用词照 `docs/quizbuks/glossary.md`；`tools/quizbuks/terms/terms.test.mjs` 扫描本目录。

- 对象：发起方（FAQ 的 `audience` = `SPONSOR`）
- 分类：`ACCOUNT`
- 页面：发起方名菜单的"发起方资料"（`/sponsor/company`）中的"运营商"卡片（标签"负责你的账号"，"写信给运营商"按钮；模板 `qb.sponsor.operator`）
- 规则：`docs/quizbuks/first-launch-spec.md` F-S1；运维步骤：`docs/quizbuks/operations.md` 的运营商一节

## 帮助页

### 中文 · 你的运营商

**运营商是什么**：每个发起方都由一个运营商负责。运营商审核你的入驻申请、发布、公开主页与商品，处理学者对你的知识问答的举报与电子奖品的争议，并回答你的问题。平台本身不做这些审核。

**我的运营商是谁**：在发起方名菜单的"发起方资料"中，"运营商"卡片上可以看到它的名称、联系邮箱与负责的起始日期。有问题时点"写信给运营商"，或直接写信给这个邮箱。

**运营商是怎样定的**：自己注册的发起方归平台指定的默认运营商；通过某个运营商发来的链接注册的，归那个运营商。提交入驻申请时即已确定，之前卡片上显示"还没有运营商负责你的账号"。

**运营商会变吗**：平台可以把你改派给另一个运营商（例如原来的运营商停止服务）。改派后，你还在审核中的发布与申请会一起交给新的运营商，不用重新提交；你会收到一条站内信，卡片上的运营商随之改变。

**"这是你自己的运营商"**：运营商的负责人本人也是一个发起方（直营发起方）。直营发起方不会被改派；他的发布由同一运营商的另一位成员审核，自己不能审核自己的发布。

### 日本語 · あなたの運営パートナー

**運営パートナーとは**：すべての主催者は、いずれかの運営パートナーが担当します。運営パートナーは、主催者の申し込み、公開、公開ページと商品を審査し、あなたのクイズへのテイカーからの通報とデジタル賞品のトラブルに対応し、質問に答えます。プラットフォーム自体はこれらの審査を行いません。

**担当はどこか**：主催者名のメニューの「主催者情報」にある「運営パートナー」カードに、名前・連絡先のメールアドレス・担当開始日が表示されます。質問は「運営パートナーにメール」を押すか、このアドレスに直接お送りください。

**担当の決まり方**：ご自身で登録した主催者は、プラットフォームが指定した既定の運営パートナーの担当になります。運営パートナーから届いたリンクで登録した場合は、その運営パートナーの担当です。申し込みを送った時点で決まり、それまではカードに「まだ担当の運営パートナーはいません」と表示されます。

**担当は変わるか**：プラットフォームが別の運営パートナーに担当を移すことがあります（元の運営パートナーがサービスをやめた場合など）。移ったあと、審査中の公開と申し込みは新しい運営パートナーに引き継がれ、出し直す必要はありません。お知らせが届き、カードの表示も変わります。

**「あなた自身の運営パートナーです」**：運営パートナーの責任者自身も主催者（直営の主催者）です。直営の主催者の担当は移りません。その公開は同じ運営パートナーの別のメンバーが審査し、自分の公開を自分で審査することはできません。

### English · Your operator

**What an operator is**: every Sponsor is looked after by an operator. The operator reviews your application, your publications, your public page and your products, handles Takers' reports about your quizzes and disputes over digital prizes, and answers your questions. The platform itself does not do these reviews.

**Who mine is**: the "Operator" card on "Sponsor profile" (in the menu of your Sponsor name) shows its name, contact email address and since when it looks after you. Choose "Write to the operator", or write to that address, with any question.

**How it is decided**: a Sponsor who signs up on their own is looked after by the platform's default operator; one who signs up through an operator's link is looked after by that operator. It is decided when you send your application; until then the card says no operator looks after your account yet.

**Can it change**: the platform may move you to another operator (for instance when yours stops its service). Your publications and application under review go to the new operator with you, and you need not submit them again; you get a message, and the card shows the new operator.

**"This is your own operator"**: an operator's lead is a Sponsor too (the operator's own Sponsor). The operator's own Sponsor is never moved; their publications are reviewed by another member of the same operator, never by themself.
