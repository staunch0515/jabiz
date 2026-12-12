# 帮助文案：共享视频（F-S12、F-C3）

给发起方看的帮助文案（三语）。帮助中心的内容存在数据库里（FAQ 为 `QbFaqEntry`），**由内容管理员在平台管理系统的"FAQ"中发布**，改了不用重新部署；这里是文案的底稿，功能改了先改这里再请内容管理员照改。
用词照 `docs/quizbuks/glossary.md`；`tools/quizbuks/terms/terms.test.mjs` 扫描本目录。规则与运维见 `docs/quizbuks/plans/impl/F-S12.md`、`docs/quizbuks/plans/impl/F-C3.md`、`operations.md` §7.28。
页面：共享在素材库（右上角发起方名字下，`/sponsor/company/library`）点开一个视频后右侧的"共享给其他发起方"；别人共享的视频在素材库的"别人共享的视频"与发布向导的"共享视频"。按钮与状态的文字照 `quizbuks-web/sponsor/src/assets/libraryMessages.ts`、`sharedvideos/messages.ts`。

## 给发起方（FAQ 的 `audience` = `SPONSOR`，分类 `PUBLISHING`）

### 中文 · 怎样把视频共享给其他发起方？

在素材库（右上角你的发起方名字下）中点开一个视频，在右侧"共享给其他发起方"中点"共享"。填写三种语言的标题、至少一个主题词，并说明是竖屏还是横屏（YouTube Shorts 的链接本身就是竖屏），然后点"共享并提交审核"。链接与时长取自素材库中的视频，所以请先在素材库中填好时长。
共享的视频由你的运营商审核一次（须是合适的娱乐内容）；通过后出现在共享目录中，其他发起方使用时不再审核视频本身。点开视频后，"共享给其他发起方"中显示它现在的情况：还没共享，或待审核、已共享（以及有几个别人的发布在用）；被驳回或被下架时那里写着理由，你也会在"消息中心"中收到一条站内信（带理由）。被驳回的修改后可以重新共享。
共享的内容不能修改：要修改，请撤回后重新共享。撤回在同一处的"看台账"中。撤回后，新的发布不能再选它；已提交的、用到它的发布照常用到结束。

### 日本語 · 動画をほかの主催者と共有するには？

素材ライブラリ（右上の主催者名の下）で動画を開き、右側の「ほかの主催者と共有」で「共有する」を押します。3 つの言語のタイトルとトピックを 1 つ以上入力し、縦型か横型かを選んで申請します（YouTube Shorts のリンクはもともと縦型です）。リンクと長さは素材ライブラリの動画から取るので、先に素材ライブラリで長さを入力してください。
共有した動画は運営パートナーが一度だけ審査します（娯楽として適切な内容であること）。承認されると共有動画カタログに載り、ほかの主催者が使うときに動画そのものを改めて審査することはありません。動画を開くと、「ほかの主催者と共有」に今の状態が表示されます：共有していません、または審査待ち・共有済み（ほかの主催者の公開で何件使われているかも）。差し戻しや公開停止のときはそこに理由が表示され、「メッセージ」にもお知らせ（理由つき）が届きます。差し戻された動画は直してから共有し直せます。
共有した内容は変更できません。変更するには取り下げてから共有し直してください。取り下げは同じ場所の「台帳を見る」から行います。取り下げると新しい公開では選べなくなります。すでに提出された、この動画を使う公開は終了まで使い続けます。

### English · How do I share a video with other Sponsors?

Open a video in your asset library (under your Sponsor name at the top right) and, under "Share with other Sponsors" beside it, press "Share". Give its title in the three languages, at least one topic, and whether it is vertical or horizontal (a YouTube Shorts link is vertical anyway), then submit it for review. The link and the duration come from the video in your asset library, so give its duration there first.
Your operator reviews a shared video once (it must be suitable entertainment); once approved it is in the catalog of shared videos, and nobody reviews the video again when other Sponsors use it. When you open the video, "Share with other Sponsors" shows how it stands: not shared, or in review or shared (with how many publications of others use it). When it is sent back or taken down, the reason is shown there and you also get a notice with the reason in "Messages"; one sent back can be shared again after fixing it.
What you share does not change: to change it, withdraw it and share it again. You withdraw it from "See the ledger" in the same place. Once withdrawn, new publications can no longer choose it; the publications already submitted with it keep it until they end.

### 中文 · 怎样在发布中使用别人共享的视频？

在发布向导的第一步，"共享视频"一栏有"从共享目录选择"。可以按标题或发起方搜索，按主题词与竖屏、横屏筛选；选中后保存草稿即可（也可以先在素材库的"别人共享的视频"中浏览）。目录中没有你自己共享的视频：自己的视频请直接在知识问答的资料中使用。这个视频成为发布卡片上的视频（知识问答的编辑中已选了首页卡片的视频时，卡片仍用那个视频）。视频已经审核过一次，你的发布照常审核，视频本身不再审核。
提交之后视频就固定在发布中，提供方撤回也不受影响。所选的视频在提交前被撤回或下架时，向导会提示，请另选一个或不用共享视频。
在中国大陆不能播放的视频（如 YouTube）同样会让中国大陆的学者看不到这个发布（见"中国大陆看不到"）。

### 日本語 · ほかの主催者が共有した動画を公開で使うには？

公開の作成画面の最初のステップにある「共有動画」で「カタログから選ぶ」を押します。タイトルや主催者で検索し、トピックや縦型・横型で絞り込めます。選んだら下書きを保存してください（素材ライブラリの「ほかの主催者が共有する動画」で先に見ておくこともできます）。ご自分が共有した動画はカタログに表示されません。ご自分の動画はクイズの資料で直接使ってください。この動画が公開カードの動画になります（クイズの編集でホームのカードの動画をすでに選んでいるときは、カードはその動画のままです）。動画は一度審査済みで、公開は通常どおり審査されますが、動画そのものは改めて審査されません。
提出すると動画は公開に固定され、提供元が取り下げても影響しません。提出前に選んだ動画が取り下げられたり公開停止されたりしたときは画面に表示されるので、ほかの動画を選ぶか、使わないでください。
中国本土で再生できない動画（YouTube など）を使うと、中国本土のテイカーはこの公開を見られません（「中国本土では表示されません」を参照）。

### English · How do I use a video another Sponsor shares in my publication?

In the first step of the publication wizard, the "Shared video" section has "Choose from the catalog". Search by title or Sponsor, filter by topic and by vertical or horizontal, choose one and save the draft (you can also look through them first in your asset library's "Videos others share"). Your own shared videos are not in the catalog: use your own videos in your quiz's materials directly. The video becomes the video of the publication's card (when your quiz's editor already has a video chosen for the home card, the card keeps that one). The video was reviewed once: your publication is reviewed as usual, but not the video itself.
Once submitted, the video is fixed in the publication: the provider withdrawing it does not affect it. If the video you chose is withdrawn or taken down before you submit, the wizard says so: choose another one, or none.
A video mainland China cannot play (such as YouTube) also keeps Takers in mainland China from seeing the publication (see "mainland China cannot see this").

### 中文 · 共享视频被下架了，我的发布会怎样？

视频违法或侵权时，提供方的运营商或平台会把它下架。用到它的发布随之结束（一分钟之内），已经开始的答题照常完成并支付奖励。你会收到邮件；**这不算你的违约**，以后照常发布（可以复制这个发布，换一个视频再发布）。
提供方会收到带下架理由的邮件和站内信，在素材库中点开这个视频也能看到。下架不能撤销。

### 日本語 · 共有動画が公開停止されたら、自分の公開はどうなりますか？

違法または権利侵害の動画は、動画の提供者の運営パートナーまたはプラットフォームが公開停止します。その動画を使う公開は（1 分以内に）終了し、開始済みの回答は通常どおり完了して報酬も支払われます。メールでお知らせします。**あなたの違反にはなりません**。これまでどおり公開できます（この公開を複製し、別の動画にして公開し直せます）。
動画の提供者には公開停止の理由を添えたメールとお知らせが届き、素材ライブラリでその動画を開いても確認できます。公開停止は元に戻せません。

### English · What happens to my publication when a shared video is taken down?

The video provider's operator or the platform takes down a video that is illegal or infringing. The publications using it end (within a minute); attempts already started complete and are paid as usual. You are told by mail; **this is not a breach on your part**, and you publish as before (you can copy the publication and publish it again with another video).
The video provider gets a mail and a notice with the reason, also shown when they open the video in their asset library. A takedown cannot be undone.

### 中文 · 账号被封禁时，我共享的视频会怎样？

账号被封禁时，你审核中与已共享的视频会自动撤回：新的发布不能再选它们，已提交的、用到它们的发布照常用到结束。解除封禁后不会自动恢复，需要时请重新共享（会重新审核）。

### 日本語 · アカウントが停止されたら、共有した動画はどうなりますか？

アカウントが停止されると、審査待ちと共有中の動画は自動的に取り下げられます。新しい公開では選べなくなりますが、すでに提出された、その動画を使う公開は終了まで使い続けます。停止が解除されても元には戻りません。必要なときは共有し直してください（改めて審査されます）。

### English · What happens to the videos I share if my account is banned?

When an account is banned, its videos in review or shared are withdrawn: new publications can no longer choose them, and the publications already submitted with them keep them until they end. Lifting the ban does not bring them back: share them again when needed (they are reviewed again).
