# 帮助文案：题序与按难度抽题（F-S7）

给发起方与学者看的帮助文案（三语）。帮助中心的内容存在数据库里（FAQ 为 `QbFaqEntry`），**由内容管理员在平台管理系统的"FAQ"中发布**，改了不用重新部署；这里是文案的底稿，功能改了先改这里再请内容管理员照改。
用词照 `docs/quizbuks/glossary.md`；`tools/quizbuks/terms/terms.test.mjs` 扫描本目录。规则见 `docs/quizbuks/first-launch-spec.md` F-S7（"文档：帮助说明'为什么学者的题序不同'"）与 `docs/quizbuks/plans/impl/F-S7.md`；抽题的上限见 `large-banks.md`。

- 页面：知识问答编辑页的"题目乱序"开关与每道题的"难度"（`/sponsor/quizzes/<知识问答>`）；发布草稿"知识问答"一节的"每人抽题数"与"按难度抽题"。
- 实现（写文案时的依据）：题序与抽题在开始答题时定下一次并随答题保存（`play/QuestionOrder.java`、`play/QuestionPick.java`），以学者与发布为种子、用服务器的密钥（学者无法推算别人的题序）；选项的顺序一向对每位学者打乱（`play/OptionShuffle.java`）；"题目乱序"缺省打开，调查问卷不打乱题序（`content/QbContent.java`）。难度三档：易 / 中 / 难（`EASY` / `MEDIUM` / `HARD`）。

## 一、给发起方（FAQ 的 `audience` = `SPONSOR`，分类 `PUBLISHING`）

### 中文 · 为什么学者看到的题目顺序不一样？

知识问答编辑页的"题目乱序"缺省是打开的：每位学者开始答题时，题目按他自己的顺序排列，同一个人再次打开时顺序不变；每道题的选项顺序也各不相同。这样学者之间不容易照抄答案。题目、分数和合格分对每个人都一样。
关掉"题目乱序"后，题目按题目列表的顺序出现（选项照样打乱）。改动要保存新版本、在发布中用上新版本后才生效；已经开始的答题保持原来的顺序。调查问卷的题目总按列表的顺序。
发布抽题时（"每人抽题数"），每位学者抽到的题本来就不同，抽到的题再按上面的规则排序。学者的结果页按他自己看到的顺序给题号。

### 中文 · 怎样按难度抽题？

先在知识问答编辑页给每道题设难度（易、中、难）：题目列表可以按难度筛选，勾选几道题后可以一次设定。然后在发布草稿的"知识问答"一节打开"按难度抽题"，为每一档填每人抽几道，合计就是每人的题数（不超过每次答题的上限）。
- 版本的每道题都要设好难度；还有没设的，页面会写明有几道，请先回编辑页设定。
- 每一档填的数不能超过这一档的题数；不想要某一档就填 0。
- 每位学者从每一档中随机抽到这么多题，所以人人题数相同、难度分布相同，具体的题各不相同。满分 = 题数 × 每题分数，抽题的版本每道题分数要相同。
- 发布提交后，发布页写着"按难度抽题"和各档的题数。

## 二、给学者（FAQ 的 `audience` = `TAKER`，分类 `ANSWERING`）

### 中文 · 为什么我和朋友的题目顺序（或题目）不一样？

很多知识问答会给每个人排自己的题目顺序，选项的顺序也各不相同；题目多的知识问答还会给每个人抽一组题。所以你和朋友看到的顺序、甚至题目可能不同，但题数、难度的搭配和合格分对每个人都一样。你的顺序在开始时定下，中途离开再回来也不会变。

## 一、主催者向け（`SPONSOR`、`PUBLISHING`）

### 日本語 · 学者によって問題の順番が違うのはなぜですか？

クイズの編集画面の「問題の順番をシャッフルする」は既定でオンです。学者が回答を始めると、問題はその人だけの順番に並び、同じ人が開き直しても順番は変わりません。各問題の選択肢の順番も学者ごとに異なります。学者どうしで答えを写しにくくするためです。問題、配点、合格点は全員同じです。
オフにすると、問題は問題一覧の順番で出題されます（選択肢はシャッフルされます）。変更は新しいバージョンを保存し、公開でそのバージョンを使うと反映されます。すでに始まっている回答の順番は変わりません。アンケートの問題はいつも一覧の順番です。
公開で出題数を決めている（「一人あたりの出題数」）ときは、出題される問題そのものが学者ごとに異なり、その問題が上の規則で並びます。結果ページの問題番号は、その学者が見た順番です。

### 日本語 · 難易度別に出題するには？

まずクイズの編集画面で各問題に難易度（やさしい・ふつう・むずかしい）を設定します。問題一覧は難易度で絞り込め、いくつか選んでまとめて設定できます。次に公開の下書きの「クイズ」の節で「難易度別に出題」をオンにし、難易度ごとに一人あたりの出題数を入れます。その合計が一人あたりの出題数です（1 回の回答の上限以下）。
- バージョンのすべての問題に難易度が必要です。未設定の問題があると、ページに何問あるか表示されます。先に編集画面で設定してください。
- 各難易度の数は、その難易度の問題数を超えられません。使わない難易度は 0 にします。
- 学者ごとに各難易度から無作為にその数だけ出題されるので、問題数と難易度の組み合わせは全員同じで、出題される問題は人によって異なります。満点は出題数 × 1 問の配点なので、すべての問題の配点が同じである必要があります。
- 申請した公開のページには「難易度別に出題」と各難易度の数が表示されます。

## 二、学者向け（`TAKER`、`ANSWERING`）

### 日本語 · 友だちと問題の順番（や問題）が違うのはなぜですか？

多くのクイズは、一人ひとりに問題の順番を決め、選択肢の順番も人によって変えています。問題の多いクイズでは、一人ひとりに一組の問題を選んで出題することもあります。そのため、友だちと順番や問題が違うことがありますが、問題数、難易度の組み合わせ、合格点は全員同じです。順番は始めたときに決まり、途中で離れて戻っても変わりません。

## 1. For Sponsors (`SPONSOR`, `PUBLISHING`)

### English · Why do Learners get the questions in different orders?

"Shuffle the questions" in the quiz editor is on by default: when a Learner starts, the questions come in an order of their own, the same one if they open it again, and each question's options are in an order of their own too. This makes copying answers from one another harder. The questions, points and pass mark are the same for everyone.
Turned off, the questions come in the order of the question list (the options are still shuffled). A change applies once you save a new version and the publication uses it; attempts already started keep their order. A survey's questions always come in the list's order.
When a publication draws questions ("Questions per Learner"), each Learner already gets different questions, put in order by the rule above. A Learner's result page numbers the questions in the order that Learner saw them.

### English · How do I draw questions by difficulty?

First give each question a difficulty (Easy, Medium, Hard) in the quiz editor: the question list filters by difficulty, and you can tick several questions to set it at once. Then, in the "Quiz" section of the publication draft, turn on "Draw by difficulty" and enter how many of each level each Learner gets; they add up to each Learner's number of questions (at most one attempt's limit).
- Every question of the version needs a difficulty; when some have none, the page says how many: set them in the quiz editor first.
- A level cannot draw more questions than it has; enter 0 for a level you do not want.
- Each Learner gets that many questions drawn at random from each level, so everyone has the same number and mix of difficulties, with different questions. The full score is the number of questions times the points of one, so every question of the version has the same points.
- Once submitted, the publication's page shows "Drawn by difficulty" with each level's number.

## 2. For Learners (`TAKER`, `ANSWERING`)

### English · Why are my friend's questions in another order (or different)?

Many quizzes give each person an order of their own, with the options in an order of their own as well; quizzes with many questions may also draw a set of questions for each person. So you and your friend may see another order, or other questions, but the number of questions, the mix of difficulties and the pass mark are the same for everyone. Your order is set when you start and does not change if you leave and come back.
