# 帮助文案：发起方的素材库（F-C1）

给发起方看的帮助文案（三语）。帮助中心的内容存在数据库里（FAQ 为 `QbFaqEntry`），**由内容管理员在平台管理系统的"FAQ"中发布**，改了不用重新部署；这里是文案的底稿，功能改了先改这里再请内容管理员照改。
Q109 的使用手册（F-C10）建立时，把下面的"帮助页"一节原样放进发起方的手册（`zh` / `ja` / `en` 各一份）。用词照 `docs/quizbuks/glossary.md`；`tools/quizbuks/terms/terms.test.mjs` 扫描本目录。

- 对象：发起方（FAQ 的 `audience` = `SPONSOR`）
- 分类：`PUBLISHING`
- 页面：发起方页面右上角发起方名字下的"素材库"（`/sponsor/company/library`，画板 S29；视图：全部 / 图片 · 视频 · 文件 / 文章与文字 / 奖品卡片 / 别人共享的视频）。商品是同一菜单中另一页"商品"（`/sponsor/company/products`）。旧地址 `/sponsor/assets…`、`/sponsor/quizzes/library…` 自动转到新页（`quizbuks-web/sponsor/src/shell/legacy-paths.json`）
- 文案中的按钮与标记照页面（`quizbuks-web/sponsor/src/assets/libraryMessages.ts`、`assets/messages.ts` 的 `picker` / `store` / `collectDialog`），页面改了同步改这里
- 参数（写进文案的数字是缺省值，改了参数时同步改这里）：`qb.assets.max-count` = 1000、`qb.assets.max-tags` = 10、`qb.assets.tag-length` = 30；一次收集至多 200 项（`AssetRules.MAX_COLLECT`）

## 帮助页

### 中文 · 素材库

**素材库是什么**：题目之外的东西：你自己的图片、PDF、音频、视频、网页链接、文章、常用文字（知识问答简介、到店兑换说明、电子奖品说明、推荐奖励说明）和奖品卡片，存一次，以后在知识问答和发布里反复用。在右上角你的发起方名字下点"素材库"。页上按种类分为"全部""图片 · 视频 · 文件""文章与文字""奖品卡片"，可以"找素材"（按名称、说明或标签）、按标签筛选；列表按最近修改排。"别人共享的视频"列出其他发起方共享、审核过的视频（见"共享视频"）。

**选了就复制**：在知识问答编辑器（封面、简介、资料、题目与选项的图片）和发布向导（封面、奖品、各说明）里点"从素材库中选"，素材的内容就复制到这一处，保存后生效。图片等文件不会多存一份，只是引用同一个文件。复制以后两边各管各的：改这一处不会改素材，改素材也不会改已经用了它的地方，已经提交的发布更不会变。复制的是素材的基准语言，其他语言的译文在这一处照常另做。

**"旧的 · 去换"**：列表中每个素材标着"用在 N 处"或"还没用"。点开一个素材，右侧列出它被复制到的每一处：素材在复制之后又改过的，那一处标"旧的 · 去换"，否则标"是新的"。这只是提醒：要用新的内容，点"旧的 · 去换"到那一处，重新"从素材库中选"并保存。

**存入素材库**：在上面这些地方也可以点"存入素材库"，把这一处现在的内容存成一个新素材，起个名字即可。

**从已有的内容收进来**：素材库页上的"从已有的内容收进来"会列出你的知识问答和发布里已经有、但还没在素材库里的内容。同一个文件、同样的文字只列一次，已经收进来的不再列出。勾选要保留的，点"收集"。只收你勾选的，以后也不会自动同步；可以随时再收一次（一次至多列出 200 项）。

**删除素材**：删除只是从素材库里拿掉，已经复制到知识问答和发布里的内容不受影响。删除后不能恢复，需要时重新存入。

**商品**：商品不在素材库里，是右上角你的发起方名字下的另一页"商品"，用法没有变；原来的"认证"已经停用。旧的地址会自动转到新的页面。

**上限**：每个发起方至多 1000 个素材；每个素材至多 10 个标签，每个标签至多 30 个字。名称、说明、文字的长度和它们要复制到的地方相同（例如到店兑换说明的长度上限就是发布里那一栏的上限）。到了上限，先删除不用的素材再新建。

### 日本語 · 素材ライブラリ

**素材ライブラリとは**：問題以外のもの、つまり自分の画像、PDF、音声、動画、Web リンク、記事、よく使うテキスト（クイズの紹介、店頭引き換えの説明、デジタル賞品の説明、紹介特典の説明）、賞品カードを一度保存し、クイズや公開で何度でも使えます。右上の主催者名の下にある「素材ライブラリ」から開きます。種類ごとに「すべて」「画像・動画・ファイル」「記事とテキスト」「賞品カード」に分かれ、「素材を探す」（名前、説明、タグ）やタグでの絞り込みができます。一覧は最近変更した順です。「ほかの主催者が共有する動画」には、ほかの主催者が共有し、審査を通った動画が並びます（「共有動画」を参照）。

**選ぶとコピーされます**：クイズの編集画面（カバー、紹介、資料、問題と選択肢の画像）や公開の作成画面（カバー、賞品、各説明）で「素材ライブラリから選ぶ」を押すと、素材の内容がその場所にコピーされ、保存すると反映されます。画像などのファイルは複製されず、同じファイルを参照します。コピーした後は別々に管理されます。その場所を変えても素材は変わらず、素材を変えても使っている場所は変わりません。申請済みの公開も変わりません。コピーされるのは素材の基本の言語の内容で、ほかの言語の翻訳はその場所で通常どおり作成します。

**「古い · 差し替える」**：一覧の素材にはそれぞれ「N か所で使用」か「まだ使っていません」と表示されます。素材を開くと、右側にコピー先が並びます。コピーした後に素材を変更した場所には「古い · 差し替える」、そうでない場所には「最新」と表示されます。お知らせだけなので、新しい内容にしたいときは「古い · 差し替える」からその場所へ移り、もう一度「素材ライブラリから選ぶ」で選んで保存してください。

**素材ライブラリに保存**：同じ場所で「素材ライブラリに保存」を押すと、その場所の今の内容を新しい素材として保存できます。名前を付けるだけです。

**既存の内容から取り込む**：素材ライブラリの「既存の内容から取り込む」は、クイズや公開にすでにあって、まだライブラリにない内容を一覧にします。同じファイル、同じテキストは一度だけ表示され、ライブラリに入れたものは表示されません。残したいものにチェックを入れて「集める」を押してください。チェックしたものだけが入り、自動で同期されることはありません。何度でも取り込み直せます（一度に表示されるのは 200 件まで）。

**素材の削除**：削除はライブラリから外すだけで、クイズや公開にコピー済みの内容には影響しません。削除した素材は元に戻せないので、必要なときはもう一度保存してください。

**商品**：商品は素材ライブラリにはなく、右上の主催者名の下にある別のページ「商品」です。使い方は変わりません。以前の「認定」は廃止されました。以前のアドレスは新しいページに自動で移動します。

**上限**：素材は 1 人の主催者につき 1000 件まで、タグは 1 件につき 10 個まで、タグ 1 つは 30 文字までです。名前、説明、テキストの長さの上限は、コピー先の欄と同じです（たとえば店頭引き換えの説明は、公開のその欄と同じ上限）。上限に達したら、使わない素材を削除してから作成してください。

### English · Asset library

**What it is**: what is not a question: your own images, PDFs, audio, videos, web links, articles, texts you use again and again (a quiz's introduction, the in-store, digital and referral prize descriptions) and prize cards, kept once and used in your quizzes and publications as often as you like. Open "Asset library" under your Sponsor name at the top right. The page lists them by kind ("All", "Images · videos · files", "Articles and texts", "Prize cards"); "Find an asset" searches names, descriptions and tags, and you can filter by tag. The list shows the latest changed first. "Videos others share" lists the videos other Sponsors share after a review (see "Shared videos").

**Choosing copies**: in the quiz editor (cover, introduction, materials, question and option images) and the publication wizard (cover, prize, descriptions), "Choose from the asset library" copies the asset's content into that place; saving keeps it. Files such as images are not stored twice: the place refers to the same file. From then on each is on its own: changing the place does not change the asset, changing the asset does not change the places that use it, and a submitted publication never changes. What is copied is the asset's base language; translations are made in the place as usual.

**"Older · replace"**: each asset in the list is marked "Used in N places" or "Not used yet". Open an asset and the places it was copied to are listed beside it: a place copied before the asset last changed is marked "Older · replace", the others "Up to date". It is only a reminder: to use the new content, follow "Older · replace" to that place, choose the asset again and save.

**Save to the asset library**: in the same places, "Save to the asset library" keeps what the place has now as a new asset; just give it a name.

**Collect from your content**: on the library page, "Collect from your content" lists what your quizzes and publications already have that is not in the library yet. Each file and each text is listed once, and what is in the library already is left out. Tick what to keep and press "Collect". Only what you tick is taken, and nothing is kept in sync by itself; you can collect again at any time (up to 200 are listed at once).

**Deleting an asset**: deleting only takes it out of the library; what was copied into your quizzes and publications stays as it is. A deleted asset cannot be brought back: save it again if you need it.

**Products**: products are not in the asset library; they are a page of their own, "Products", under your Sponsor name at the top right, and work as before. The former "Certifications" were retired. The old addresses lead to the new pages.

**Limits**: up to 1,000 assets per Sponsor; up to 10 tags per asset, each up to 30 characters. Names, descriptions and texts may be as long as the field they are copied into (an in-store prize description, for example, as long as the publication's field). At the limit, delete assets you no longer use before adding new ones.

## FAQ（一条）

- 中文 · 问：素材库里的素材改了或删了，已经用了它的知识问答和发布会变吗？
  答：不会。"从素材库中选"是把内容复制过去，之后两边各管各的，已经提交的发布更不会变。素材改过以后，点开这个素材，之前复制的地方会标"旧的 · 去换"；要用新的内容，就到那一处重新"从素材库中选"并保存。删除素材只是从素材库中拿掉，已复制的内容照旧。素材库在右上角你的发起方名字下，每个发起方至多 1000 个素材；"从已有的内容收进来"可以把已有的内容一次收进来（同样的只收一次）。
- 日本語 · 問：素材ライブラリの素材を変更・削除すると、それを使ったクイズや公開も変わりますか？
  答：変わりません。「素材ライブラリから選ぶ」は内容をコピーするので、その後は別々に管理されます。申請済みの公開も変わりません。素材を変更すると、その素材を開いたときに、以前コピーした場所に「古い · 差し替える」と表示されます。新しい内容にしたいときは、その場所でもう一度「素材ライブラリから選ぶ」で選んで保存してください。素材を削除してもライブラリから外れるだけで、コピー済みの内容はそのままです。素材ライブラリは右上の主催者名の下にあり、主催者 1 人につき 1000 件まで保存できます。「既存の内容から取り込む」で、既存の内容をまとめて取り込めます（同じものは一度だけ）。
- English · Q: If I change or delete an asset in my library, do the quizzes and publications that used it change?
  A: No. "Choose from the asset library" copies the content, and from then on each is on its own; a submitted publication never changes. Once you change an asset, opening it marks the places copied before as "Older · replace"; to use the new content, choose the asset again in that place and save. Deleting an asset only takes it out of the library; the copies stay as they are. The asset library is under your Sponsor name at the top right and holds up to 1,000 assets per Sponsor; "Collect from your content" brings in what you already have in one go (each file and text once).
