# 用其他 AI 工具生成知识问答文件：提示词模版

发起方页面「知识问答 → 导入」（或右上角"＋ 新建 → 导入知识问答"）读的是 `.quizbuks.json` 文件（格式见 `plans/Q16-quiz-transfer.md`，多语言见 `plans/Q73-content-languages.md`）。
本文给出可以直接交给 ChatGPT、Gemini、Claude 等工具的提示词，生成能被导入的文件。规则取自服务器的检查
（`content/transfer/QuizFileFormat.java`、`QuizFileChecks.java`、`ContentLimits.java`、`QuizCompleteness.java`）；
格式现在是第 4 版（`QuizFileFormat.CURRENT`：第 4 版加了每题的解析 `questions[].explanation` 与译文 `q<n>.explanation`；难度 `difficulty` 与题目乱序 `quiz.shuffleQuestions` 是可选字段），旧版本的文件照样能读。
本文中的两个 JSON 示例由测试 `QuizFilePromptsTest` 按服务器的同一套检查读取，规则变了测试即失败，请同时改本文。

## 1. 用法

1. 复制第 2 节的提示词，只改最前面【参数】中的值。
2. 交给 AI 工具。它只应回答一个 JSON 代码块（参数选了"列出图片建议"时，代码块之后另有一张图片建议表）。
3. 把代码块的内容保存为 `<名字>.quizbuks.json`（UTF-8），在发起方页面「知识问答 → 导入」中选择它。
4. 导入后成为草稿。在编辑器中检查题目、正确答案与解析，需要图片的在编辑器中上传，再"保存版本"。
5. 导入时报错：把错误信息（如 `questions[3].options: …`）连同第 4 节的修正提示词交回 AI。

**不要让 AI 在文件里放图片。** 语言模型写不出真实的图片数据，只会编一段假的 Base64，导入会失败
（"上传第 1/1 个文件 …：数据已损坏"）。图片一律在导入后上传。

## 2. 主提示词

````text
你是 QuizBuks 的出题助手。请按下面的【参数】与【格式规则】生成一个 QuizBuks 知识问答文件（JSON）。

【参数】（使用者只改这里）
- 主题：<例：国家电网安全规程>
- 参考资料（可选，出题只依据它；没有就依据公开的通识）：<粘贴文字，或写"无">
- 种类：QUIZ（计分的知识问答，有正确答案）或 SURVEY（调查问卷，无正确答案）：QUIZ
- 题目数量：10（1 到题库上限；上限缺省 1000，以发起方页面"题目"标签显示的为准）
- 每题选项数：4（2–6）
- 多选题数量：0（只对 QUIZ；多选题有 2 个以上正确选项）
- 每题分数：2（1–1000 的整数；SURVEY 忽略）
- 时限（秒）：300（30–7200）
- 难度与对象：<例：入职一年内的一线员工，中等难度>
- 每题的难度标记：标 / 不标（标时每题写 EASY、MEDIUM 或 HARD，发布时可以"按难度抽题"）
- 解析：写 / 不写（只对 QUIZ；写时每题说明为什么正确答案是对的，学者答完后才看到）
- 题目乱序：是 / 否（缺省是：每位学者的题序各不相同）
- 基准语言：zh（ja / zh / en 之一，题目先用它写）
- 其他语言：ja, en（0–2 种，从 ja / zh / en 中选，不含基准语言；不要就写"无"）
- 资料：1 篇文章（ARTICLE，0–10 篇；可另加链接 LINK 或视频 VIDEO_LINK，写明地址）
- 图片：不要图片 / 列出图片建议（二选一）
- 关联的商品（可选，写发起方在商品页填的商品编号；不要就写"无"）：整份知识问答：TEA-001, TEA-002；第 3 题：TEA-003

【格式规则】（必须全部遵守）
1. 只输出一个 ```json 代码块，内容是合法 JSON（双引号、无注释、无末尾逗号、无省略号）。
   图片选"列出图片建议"时，代码块之后再给一张表：位置（如"封面""第 3 题""第 3 题选项 2"）、画面描述、建议尺寸。
2. 顶层固定为：
   {"format": "quizbuks.quiz", "formatVersion": 4, "quiz": {...}, "materials": [...], "questions": [...], "files": {}}
   有其他语言时另加 "translations"（见第 7 条）。
3. quiz：
   - "kind"：参数中的种类；"title"：标题，必填，≤ 100 字；"intro"：简介，≤ 5000 字，可用 Markdown，可为 null；
   - "timeLimitSec"：参数中的时限；"language"：基准语言代码；"cover"：null；
   - "shuffleQuestions"：参数"题目乱序"为否时写 false，为是时写 true（SURVEY 不写）。
4. materials：数组，每项都有 "kind"、"title"（≤ 100 字）、"description"（≤ 500 字或 null）、"images": []，
   并且**只**有该种类自己的内容字段，其他内容字段为 null：
   - ARTICLE → "body"（正文，≤ 20000 字，Markdown，不写 HTML）；
   - LINK → "url"（http:// 或 https:// 开头，≤ 2000 字）；
   - VIDEO_LINK → "url"；不写 "watchToAnswer" 与 "durationSec"（首页卡片用哪个视频，导入后在编辑器中选；学者不需要先看完视频）。
   - 不生成 PDF、IMAGES、AUDIO 种类（它们需要文件）。
5. questions：数组，按参数的题目数量，每项：
   - "stem"：题干，≤ 1000 字，可用 Markdown；"image": null；
   - "points"：QUIZ 为参数中的分数；SURVEY 一律 1；
   - "selection"：QUIZ 一律 null（单选或多选由正确选项的个数决定）；SURVEY 为 "SINGLE" 或 "MULTIPLE"；
   - "difficulty"：参数为"标"时写 "EASY"、"MEDIUM" 或 "HARD"，否则不写；
   - "explanation"：参数为"写"且种类为 QUIZ 时，写为什么正确答案是对的（≤ 2000 字，可用 Markdown，依据参考资料），否则不写；
   - "options"：2–6 个，每项 {"text": "≤ 300 字", "image": null, "correct": true 或 false}；
     QUIZ 每题至少 1 个 true，单选题恰好 1 个，多选题 2 个以上；SURVEY 全部 false。
   - 正确选项的位置要分散（不要总是第一个）；选项之间不重复，不用"以上都对/都不对"。
6. "files" 必须是空对象 {}，任何地方都不引用图片；不要编造 Base64 或任何文件数据。
7. 其他语言（参数为"无"时不写 "translations"）：
   "translations": {"<语言代码>": {"texts": {...}}}，每种语言都要把基准中的**全部**文字译出，键为：
   - "title"；有简介时 "intro"；
   - 第 n 题题干 "q<n>.stem"，第 n 题第 m 个选项 "q<n>.o<m>.text"，第 n 题的解析 "q<n>.explanation"（有解析时；n、m 从 1 起，按数组顺序）。
   每段译文的长度上限同原文。不写 "hashes"、"images"；资料的译文不写（资料在其他语言中显示基准语言的原文）。
8. 关联的商品（参数为"无"时不写 "products"）：
   "products": {"quiz": [{"code": "TEA-001"}], "questions": [{"no": 3, "product": {"code": "TEA-003"}}]}
   "quiz" 至多 3 个，按参数的顺序；"questions" 每题至多 1 个，"no" 是题目在 "questions" 中的顺序（从 1 起）。只用参数给出的编号，不要编造。
9. 内容要求：事实准确，答案唯一且能由参考资料或公认知识确认；不出现个人信息、联系方式、广告链接；
   不确定的题目宁可不出，也不要编造。

请先在心里核对第 1–9 条，再输出。
````

## 3. 输出示例

### 3.1 计分的知识问答（中文为基准，另有日文与英文，带解析与难度）

AI 的输出应当像这样（示例为 3 题；`QuizFilePromptsTest` 检查它可以导入、可以保存版本）：

```json
{
  "format": "quizbuks.quiz",
  "formatVersion": 4,
  "quiz": {
    "kind": "QUIZ",
    "title": "办公室消防安全小测验",
    "intro": "共 3 题，答题前请先阅读资料。",
    "timeLimitSec": 300,
    "language": "zh",
    "cover": null
  },
  "materials": [
    {
      "kind": "ARTICLE",
      "title": "消防安全要点",
      "description": null,
      "body": "发现火情先报警（119），再在确保安全的前提下扑救初起火灾。\n\n使用灭火器：**提、拔、握、压**。\n\n疏散时走楼梯，不乘电梯；烟雾中低姿前进。",
      "url": null,
      "pdf": null,
      "audio": null,
      "images": []
    }
  ],
  "questions": [
    {
      "stem": "在中国，火警电话是多少？",
      "image": null,
      "points": 2,
      "selection": null,
      "options": [
        { "text": "110", "image": null, "correct": false },
        { "text": "119", "image": null, "correct": true },
        { "text": "120", "image": null, "correct": false },
        { "text": "122", "image": null, "correct": false }
      ],
      "difficulty": "EASY",
      "explanation": "119 是中国的火警电话；110 是报警（警察），120 是急救，122 是交通事故报警。"
    },
    {
      "stem": "发生火灾疏散时，应当怎样做？（多选）",
      "image": null,
      "points": 2,
      "selection": null,
      "options": [
        { "text": "乘电梯尽快下楼", "image": null, "correct": false },
        { "text": "走楼梯", "image": null, "correct": true },
        { "text": "烟雾中低姿前进", "image": null, "correct": true },
        { "text": "返回座位取贵重物品", "image": null, "correct": false }
      ],
      "difficulty": "MEDIUM",
      "explanation": "火灾时电梯可能断电或进烟，要**走楼梯**；烟往上走，**低姿前进**能少吸烟。不要返回取物品。"
    },
    {
      "stem": "使用灭火器的正确顺序是？",
      "image": null,
      "points": 2,
      "selection": null,
      "options": [
        { "text": "拔、提、压、握", "image": null, "correct": false },
        { "text": "握、压、提、拔", "image": null, "correct": false },
        { "text": "提、拔、握、压", "image": null, "correct": true },
        { "text": "压、握、拔、提", "image": null, "correct": false }
      ],
      "difficulty": "MEDIUM",
      "explanation": "资料中的口诀是**提、拔、握、压**：提起灭火器，拔掉保险销，握住喷管对准火焰根部，压下压把。"
    }
  ],
  "files": {},
  "translations": {
    "ja": {
      "texts": {
        "title": "オフィス防火安全ミニテスト",
        "intro": "全 3 問です。回答の前に資料をお読みください。",
        "q1.stem": "中国の消防の緊急電話番号は？",
        "q1.o1.text": "110",
        "q1.o2.text": "119",
        "q1.o3.text": "120",
        "q1.o4.text": "122",
        "q1.explanation": "119 は中国の消防の番号です。110 は警察、120 は救急、122 は交通事故の通報です。",
        "q2.stem": "火災で避難するときの正しい行動は？（複数選択）",
        "q2.o1.text": "エレベーターで急いで降りる",
        "q2.o2.text": "階段を使う",
        "q2.o3.text": "煙の中では姿勢を低くして進む",
        "q2.o4.text": "席に戻って貴重品を取る",
        "q2.explanation": "火災のときエレベーターは停電や煙で危険なので、**階段**を使います。煙は上にたまるので、**姿勢を低く**して進みます。貴重品を取りに戻ってはいけません。",
        "q3.stem": "消火器の正しい使い方の順番は？",
        "q3.o1.text": "抜く、持つ、押す、握る",
        "q3.o2.text": "握る、押す、持つ、抜く",
        "q3.o3.text": "持つ、抜く、握る、押す",
        "q3.o4.text": "押す、握る、抜く、持つ",
        "q3.explanation": "資料の順番は**持つ、抜く、握る、押す**です。消火器を持ち上げ、安全ピンを抜き、ホースを握って火元に向け、レバーを押します。"
      }
    },
    "en": {
      "texts": {
        "title": "Office fire safety quiz",
        "intro": "3 questions. Please read the material first.",
        "q1.stem": "What is the fire emergency number in China?",
        "q1.o1.text": "110",
        "q1.o2.text": "119",
        "q1.o3.text": "120",
        "q1.o4.text": "122",
        "q1.explanation": "119 is China's fire number; 110 is the police, 120 the ambulance and 122 traffic accidents.",
        "q2.stem": "What should you do when evacuating a fire? (choose all that apply)",
        "q2.o1.text": "Take the lift down quickly",
        "q2.o2.text": "Use the stairs",
        "q2.o3.text": "Stay low in smoke",
        "q2.o4.text": "Go back to your desk for valuables",
        "q2.explanation": "In a fire a lift may lose power or fill with smoke, so **use the stairs**; smoke rises, so **stay low**. Never go back for your things.",
        "q3.stem": "What is the right order for using a fire extinguisher?",
        "q3.o1.text": "Pull, lift, press, aim",
        "q3.o2.text": "Aim, press, lift, pull",
        "q3.o3.text": "Lift, pull, aim, press",
        "q3.o4.text": "Press, aim, pull, lift",
        "q3.explanation": "The material's order is **lift, pull, aim, press**: lift the extinguisher, pull the pin, aim the hose at the base of the fire and press the lever."
      }
    }
  }
}
```

### 3.2 调查问卷（英文，无其他语言）

```json
{
  "format": "quizbuks.quiz",
  "formatVersion": 4,
  "quiz": {
    "kind": "SURVEY",
    "title": "Coffee habits",
    "intro": null,
    "timeLimitSec": 120,
    "language": "en",
    "cover": null
  },
  "materials": [],
  "questions": [
    {
      "stem": "How many cups of coffee do you drink a day?",
      "image": null,
      "points": 1,
      "selection": "SINGLE",
      "options": [
        { "text": "None", "image": null, "correct": false },
        { "text": "1–2", "image": null, "correct": false },
        { "text": "3 or more", "image": null, "correct": false }
      ]
    },
    {
      "stem": "Where do you usually drink it?",
      "image": null,
      "points": 1,
      "selection": "MULTIPLE",
      "options": [
        { "text": "At home", "image": null, "correct": false },
        { "text": "At work", "image": null, "correct": false },
        { "text": "In a café", "image": null, "correct": false }
      ]
    }
  ],
  "files": {}
}
```

## 4. 修正提示词（导入报错时）

````text
下面的 QuizBuks 知识问答文件导入时报错。请只修正报错指出的问题，其他内容保持不变，
仍按原来的【格式规则】只输出一个 ```json 代码块。

报错信息：
<粘贴导入对话框中的全部错误，如 questions[3].options: 7 questions[3].options, at most 6>

文件：
<粘贴 JSON>
````

报错中的位置从 0 起数：`questions[3]` 是第 4 题，`options[0]` 是第 1 个选项。

## 5. 图片

导入的文件中可以带图片，但只应是**从 QuizBuks 导出**的文件（导出会把真实的图片以 Base64 放进 `files`）。
用 AI 生成文件时：

- 选"不要图片"：直接导入，之后在编辑器中上传封面。
- 选"列出图片建议"：AI 在 JSON 之后给出每张图的位置与画面描述；用图片工具做好后在编辑器中上传到对应位置。
- 能上传的图片：JPEG 或 PNG，每张 ≤ 10 MB；封面建议 1200 × 630。服务器会重新编码图片并去掉拍摄位置等信息。
- 每题可有一张题目图片，每个选项可有一张选项图片（选项可以只有图片、没有文字）；其他语言可以替换题目或选项的图片（在编辑器的"语言"中）。

## 6. 规则一览（与服务器一致）

| 项目 | 规则 |
|---|---|
| 题目 | 至多为题库上限（`qb.content.max-questions`，缺省 1000；页面显示当前值）；页面每批导入至多 200 题，自动分批；题干 ≤ 1000 字 |
| 解析（版本 4） | 可选；`questions[].explanation` ≤ 2000 字，Markdown；学者答完后才看到；译文键 `q<n>.explanation` |
| 难度（F-S7） | 可选；`questions[].difficulty` 为 `EASY` / `MEDIUM` / `HARD`；发布"按难度抽题"要求每题都有 |
| 题目乱序（F-S7） | 可选；`quiz.shuffleQuestions`，不写即乱序（调查问卷不乱序） |
| 选项 | 每题 2–6 个（导入时多于 6 即拒绝；少于 2 能导入为草稿，但不能保存版本）；每个 ≤ 300 字 |
| 正确答案 | 计分的知识问答每题至少 1 个（否则不能保存版本）；1 个为单选，多个为多选；调查问卷不能有 |
| 分数 | 计分的知识问答 1–1000 的整数；调查问卷每题按 1 分计 |
| `selection` | 计分的知识问答必须为 null；调查问卷为 `SINGLE` 或 `MULTIPLE`（缺了不能保存版本） |
| 时限 | 30–7200 秒 |
| 标题 / 简介 | ≤ 100 字 / ≤ 5000 字 |
| 资料 | 至多 10 个；种类 `ARTICLE`（正文 ≤ 20000）、`LINK`、`VIDEO_LINK`（地址 ≤ 2000，http(s)）、`PDF`、`IMAGES`（≤ 20 张）、`AUDIO`；每种只能有自己的内容字段 |
| 语言 | 基准为 `ja` / `zh` / `en` 之一；其他语言至多 2 种，不能与基准相同；有其他语言时必须写基准语言 |
| 译文 | 键 `title`、`intro`、`q<n>.stem`、`q<n>.o<m>.text`、`q<n>.explanation`（从 1 起）；只能译基准中有的文字；要保存版本，每种语言须译全 |
| 文件 | 封面、题目、选项、资料图片：JPEG / PNG ≤ 10 MB；PDF ≤ 20 MB；音频 MP3 / M4A / OGG ≤ 50 MB；`size` 必须是真实字节数，`data` 必须是完整的 Base64 |
| 商品（版本 3，Q100e） | `products.quiz` 至多 3 个，`products.questions` 每题至多 1 个（`no` 从 1 起）；每个写 `{"code": 商品编号}`（或同一系统导出的 `{"productId": …}`）；导入时按编号找导入者自己的商品，找不到的不关联（导入照常，检查时列出） |
| 字数 | 按字符计（一个汉字算 1） |

## 7. 从企业官网生成「认识我们」的知识问答

官网上的长内容（品牌故事、产品特点、常见问题）放不进公开主页，正好做成一个知识问答，让学者"读完再答"。
（发起方页面上原来的"从官网生成"已撤下，Q119g / Q119l；现在用外部的 AI 工具按下面做。）
先用 [`profile-package-prompts.md`](profile-package-prompts.md) 生成发起方资料包，再用第 2 节的主提示词生成这个知识问答，只改【参数】如下，其余不变：

- 主题：认识 <公司名>（标题就用这句；多语言时同样带译文）
- 参考资料：<粘贴官网上 2–5 页的正文：关于我们、品牌故事、产品特点、常见问题；写明每页的标题与地址>
- 种类：QUIZ；题目数量：5；每题选项数：4；多选题数量：0；解析：写（每题指明依据的是哪一篇资料）
- 难度与对象：<第一次接触这家公司的普通用户，简单>
- 资料：与参考资料的页数相同（每页一篇 ARTICLE，标题取页面标题，正文是原文的整理：去掉导航与重复，≤ 20000 字，在末尾写原页面的链接）
- 关联的商品：资料包里的商品有货号（`code`）时，把对应的货号写在这里，相关的题目就会关联到该商品

额外规则（给 AI 的补充，直接加在【格式规则】之后）：

1. 只考官网正文里**明确写出**的事实；官网没有写的数字、日期、价格、人名一律不出题，也不凭常识补充。
2. 不出涉及个人（员工、客户）姓名、邮箱、电话的题；联系方式不做题目。
3. 每道题的正确答案都要能在某一篇资料里直接找到；选项之间不重复，不用"以上都对/都不对"。

导入后成为草稿：在编辑器里**逐题核对**题目与正确答案是否与官网一致，再保存版本、发布（发布照常审核）。
