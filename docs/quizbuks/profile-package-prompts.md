# 用其他 AI 工具从企业官网生成资料包：提示词模版

发起方页面「公开主页」（`/sponsor/company/page`）与「发起方资料」（`/sponsor/company`，都在右上角发起方名字的菜单里）中"发起方资料包"一行的「导入」读的是 `.quizbuks-profile.json` 文件（格式见 `plans/Q100-profile-package.md`，设计见 `plans/Q104-site-to-profile.md` §3.1）。
本文给出可以直接交给 ChatGPT、Gemini、Claude 等能读网页的工具的提示词，从一个企业官网（或使用者自己写的几句介绍）生成能被导入的资料包。规则取自服务器的检查
（`page/ProfilePackage.java`、`page/QbSponsorPages.java`、`page/QbSponsorProducts.java`、`identity/AccountLimits.java`）；
本文中的两个 JSON 示例由测试 `ProfilePackagePromptsTest` 按服务器的同一套检查读取，文中的长度与格式也由它与代码核对，规则变了测试即失败，请同时改本文。

## 1. 用法

1. 在发起方页面「公开主页」或「发起方资料」的"发起方资料包"一行点「给 AI 的提示词」，填好联系人姓名和官网地址（没有官网就自己写几句介绍），一键复制（页面上的提示词就是第 2 节中界面语言的那一种，参数已替你填好；`aiPrompt.test.ts` 核对两者相同）。也可以手动复制第 2 节的提示词，只改最前面【参数】中的值。
2. 交给 AI 工具。它必须能打开网页；只会凭记忆回答的工具会编造内容，请换一个能读网页的。它只应回答一个 JSON 代码块，之后另有一张"官网上没找到的项目"清单。
3. 把代码块的内容保存为 `<名字>.quizbuks-profile.json`（UTF-8），在同一行点「导入」选择它。
4. 导入的确认页会列出新增、修改与删除的内容。**逐项校对**：价格、商品说明、公司名都要与官网对照；确认无误再导入。导入只写草稿，主页照常提交审核。
5. 导入时报错：确认页的问题列表下有「复制问题」与「复制问题和修正提示词」两个按钮；把复制的内容连同文件交回 AI（逐行，含 `products[3].price: …` 这样的位置，修正提示词见第 4 节）。

**不要让 AI 在文件里放图片数据。** 语言模型写不出真实的图片，只会编一段假的 Base64，导入会失败。图片一律写成链接 `{"url": "https://…"}`
（导入时由服务器把链接里的图片下载一次，只收 https 的公网图片；下载不了的，确认页会逐张说明原因，可以重试、换成你自己上传的图片，或保持现状），或不写，导入后在发起方页面上传。

## 2. 主提示词

三种语言内容相同；页面按界面语言给出其中一种。AI 写资料包用哪种语言，由参数中的基准语言与其他语言决定。

### 2.1 中文

````text
你是 QuizBuks 的资料整理助手。请阅读下面【参数】中的官网和使用者自己写的介绍，按【格式规则】生成一个 QuizBuks 发起方资料包（JSON）。

【参数】（使用者只改这里）
- 官网地址：<例：https://www.aini-helmet.com/；没有就写"无">
- 联系人姓名（由使用者填写；你只照抄，不要从网站上找）：<例：山田 花子>
- 基准语言：zh（ja / zh / en 之一；缺省取网站的语言，先用它写）
- 其他语言：ja, en（0–2 种，从 ja / zh / en 中选，不含基准语言；不要就写"无"，译文由你翻译）
- 要不要商品：要（要 / 不要）
- 商品个数上限：12（按当前设置，缺省 12；超过时只取网站上靠前的）
- 自己写的介绍：<几句话：你是谁、做什么、想让人记住什么；有官网时可以写"无">

【格式规则】（必须全部遵守）
1. 只输出一个 ```json 代码块，内容是合法 JSON（双引号、无注释、无末尾逗号、无省略号）。
   代码块之后再给一张"官网上没找到"清单：列出留空的项目，以及每个主要内容取自哪一页的地址。
2. 顶层固定为：
   {"format": "quizbuks-profile", "schema": 1, "languages": [基准语言, 其他语言…],
    "basics": {...}, "page": {...}, "products": [...]}
   不写 "files"、"mailServer"（资料包从不带邮件服务器的密码，也不由你生成）。
3. 所有文字写成按语言的对象 {"zh": "…", "ja": "…", "en": "…"}，键只能是 "languages" 中列出的语言；
   基准语言必填。只有基准语言时，也可以直接写成字符串。其他语言是你对基准文字的翻译，语义不变，不添加原文没有的内容。
4. basics：
   - "contactName"：照抄参数中的联系人姓名，≤ 100 字；**不要从网站取任何人的姓名**；
   - "company"：公司的正式名称（取自页眉、页脚、"公司概要 / 会社概要 / About"），≤ 100 字，必填；
   - "intro"：简介，2–5 句，取自"关于我们"或首页的介绍，不照搬整页，≤ 5000 字，可用 Markdown，不写 HTML；
   - "avatar"：网站的 logo 图片地址 {"url": "https://…"}，找不到就不写这个键。
5. page：
   - "handle"：主页的地址名，由官网的域名得出（www.aini-helmet.com → aini-helmet），只用小写字母、数字与连字符，
     3–30 个字符，不以连字符开头或结尾；
   - "headline"：一句话标语，取自首页的主标题或网站的说明文字，每种语言 ≤ 120 字，必填；
   - "website"：官网的地址，以 https:// 开头，不含空格，≤ 300 字；
   - "cover"：首页主视觉图片地址 {"url": "https://…"}，找不到就不写这个键。
6. products（参数为"不要商品"时写 []）：
   - 取自"产品与服务"页或在线商店的商品页，按网站上的顺序，个数不超过参数的上限；
   - 每项：
     "name"：商品名，每种语言 ≤ 100 字，必填；
     "description"：说明，2–3 句，每种语言 ≤ 500 字；
     "price"：价格，数字，必填；日元（JPY）不带小数，其他币种至多 2 位小数；**网站上没有明码标价的商品不要放进来，不要猜价格**；
     "currency"：币种，只能是 USD、EUR、GBP、JPY、CNY、INR 之一，必填；
     "shopUrl"：购买链接，以 https:// 开头，不含空格，≤ 300 字，必填（没有购买链接的商品不放进来）；
     "code"：商品的货号，有才写，只用字母、数字与 . _ -，以字母或数字开头，≤ 40 字；
     "image"：商品图片地址 {"url": "https://…"}，找不到就不写这个键。
7. 图片只能写成 {"url": "https://…"}（https 开头的真实地址，取自网页）；不要写 Base64 或任何图片数据；不要编造地址。
   只用 JPEG 或 PNG 图片（不要 SVG、WebP、GIF），logo 不超过 2 MB，其他图片不超过 5 MB；没有合适的就不写这个键。
8. 内容要求：
   - **不编造**：只用官网上有的内容；没有的项目（简介、标语、封面、商品说明……）留空或不写这个键，并列入"官网上没找到"清单；
   - **不取个人信息**：不取网站上任何个人的姓名、邮箱、电话、社交账号；"联系方式"只取公司公开的地址或公开表单的链接，放进 "intro" 中；
   - 公司名与商品名保持原文，不翻译成不存在的名称；价格与币种必须与网页一致；
   - 不确定的内容宁可留空，也不要编造。
9. 使用者自己写的介绍与官网同样是资料来源；两者不一致时以介绍为准。官网地址为"无"时只用介绍，上面说"取自官网"的都改为取自介绍：
   - "company" 用介绍里的名称；没有写名称时用联系人姓名；
   - "handle" 由这个名称得出（中文写成拼音，日文写成罗马字）；
   - 不写 "website"、"avatar"、"cover"；
   - 商品只放介绍里写明了名称、价格、币种和购买链接的，没有就写 []；
   - "官网上没找到"清单改为列出介绍里没有写的项目。

请先在心里核对第 1–9 条，再输出。
````

### 2.2 日本語

````text
あなたは QuizBuks の資料整理アシスタントです。下の【パラメーター】にある公式サイトと、利用者が書いた紹介を読み、【形式のルール】に従って QuizBuks の主催者情報パッケージ（JSON）を 1 つ作ってください。

【パラメーター】（利用者が変えるのはここだけ）
- 公式サイトの URL：<例：https://www.aini-helmet.com/。ないときは「なし」>
- 担当者名（利用者が入力します。そのまま写し、サイトから探さないでください）：<例：山田 花子>
- 基準言語：ja（ja / zh / en のいずれか。まずこの言語で書く）
- ほかの言語：zh, en（ja / zh / en から 0〜2 つ、基準言語を除く。不要なら「なし」。訳文はあなたが書く）
- 商品を入れるか：はい（はい / いいえ）
- 商品の上限：12（超えるときはサイトで先に出てくるものだけ）
- 自分で書いた紹介：<数行で：何をしている人・会社か、覚えてほしいこと。公式サイトがあれば「なし」でもよい>

【形式のルール】（すべて必ず守る）
1. ```json のコードブロックを 1 つだけ出力する。中身は正しい JSON（二重引用符、コメントなし、末尾のカンマなし、省略記号なし）。
   コードブロックのあとに「サイトで見つからなかったもの」の一覧を付ける：空にした項目と、主な内容をどのページ（URL）から取ったか。
2. 最上位は次の形に固定する：
   {"format": "quizbuks-profile", "schema": 1, "languages": [基準言語, ほかの言語…],
    "basics": {...}, "page": {...}, "products": [...]}
   "files" と "mailServer" は書かない（メールサーバーのパスワードはパッケージに入らず、あなたが作るものでもない）。
3. 文章はすべて言語ごとのオブジェクト {"ja": "…", "zh": "…", "en": "…"} で書く。キーは "languages" に挙げた言語だけ。
   基準言語は必須。基準言語だけのときは文字列をそのまま書いてもよい。ほかの言語は基準の文章の翻訳とし、意味を変えず、元にない内容を足さない。
4. basics：
   - "contactName"：パラメーターの担当者名をそのまま写す。100 文字以内。**サイトから人の名前を取らない**；
   - "company"：会社の正式名称（ヘッダー、フッター、「会社概要」から取る）。100 文字以内、必須；
   - "intro"：紹介文。2〜5 文。「会社概要」やトップページの紹介から取り、ページを丸ごと写さない。5000 文字以内。Markdown 可、HTML は不可；
   - "avatar"：サイトのロゴ画像の URL {"url": "https://…"}。見つからなければこのキーを書かない。
5. page：
   - "handle"：ページのアドレス名。公式サイトのドメインから作る（www.aini-helmet.com → aini-helmet）。英小文字・数字・ハイフンだけ、
     3〜30 字、先頭と末尾はハイフン以外；
   - "headline"：ひとことのキャッチコピー。トップページの大見出しかサイトの説明文から取る。各言語 120 文字以内、必須；
   - "website"：公式サイトの URL。https:// で始まり、空白なし、300 文字以内；
   - "cover"：トップページのメイン画像の URL {"url": "https://…"}。見つからなければこのキーを書かない。
6. products（パラメーターが「いいえ」のときは [] と書く）：
   - 「商品・サービス」ページかオンラインストアの商品ページから、サイトの並び順で取る。個数はパラメーターの上限まで；
   - それぞれ：
     "name"：商品名。各言語 100 文字以内、必須；
     "description"：説明。2〜3 文。各言語 500 文字以内；
     "price"：価格。数値、必須。日本円（JPY）は小数なし、ほかの通貨は小数 2 桁まで。**サイトに価格が書かれていない商品は入れず、価格を推測しない**；
     "currency"：通貨。USD、EUR、GBP、JPY、CNY、INR のいずれか、必須；
     "shopUrl"：購入ページの URL。https:// で始まり、空白なし、300 文字以内、必須（購入ページのない商品は入れない）；
     "code"：商品の品番。あるときだけ書く。英数字と . _ - だけ、先頭は英数字、40 文字以内；
     "image"：商品画像の URL {"url": "https://…"}。見つからなければこのキーを書かない。
7. 画像は必ず {"url": "https://…"} と書く（ページから取った、https で始まる実在の URL）。Base64 などの画像データは書かない。URL を作り出さない。
   JPEG か PNG の画像だけを使う（SVG、WebP、GIF は不可）。ロゴは 2 MB まで、ほかの画像は 5 MB まで。合うものがなければこのキーを書かない。
8. 内容について：
   - **作り話をしない**：公式サイトにある内容だけを使う。ない項目（紹介文、キャッチコピー、カバー、商品の説明など）は空にするかキーを書かず、「サイトで見つからなかったもの」に挙げる；
   - **個人情報を取らない**：サイトにある個人の名前、メールアドレス、電話番号、SNS アカウントは取らない。「連絡先」は会社が公開している住所か公開フォームのリンクだけを "intro" に入れる；
   - 会社名と商品名は原文のまま。存在しない名前に訳さない。価格と通貨はページと必ず一致させる；
   - 確かでない内容は、作らずに空のままにする。
9. 利用者が書いた紹介も、公式サイトと同じく資料として使う。両者が食い違うときは紹介を優先する。公式サイトの URL が「なし」のときは紹介だけを使い、上で「サイトから取る」とある項目はすべて紹介から取る：
   - "company" は紹介にある名前。名前が書かれていなければ担当者名；
   - "handle" はその名前から作る（日本語はローマ字、中国語はピンイン）；
   - "website"、"avatar"、"cover" は書かない；
   - 商品は、名前・価格・通貨・購入ページの URL が紹介に書かれているものだけ。なければ []；
   - 「サイトで見つからなかったもの」には、紹介に書かれていない項目を挙げる。

まず 1〜9 を頭の中で確かめてから出力してください。
````

### 2.3 English

````text
You prepare company profiles for QuizBuks. Read the website in [Parameters] below and the introduction the user wrote, and write one QuizBuks Sponsor profile package (JSON) that follows [Format rules].

[Parameters] (the user changes only these)
- Website: <e.g. https://www.aini-helmet.com/; "none" without one>
- Contact name (typed by the user; copy it as it is, never look for it on the website): <e.g. Hanako Yamada>
- Base language: en (one of ja / zh / en; write in it first)
- Other languages: ja, zh (none to two of ja / zh / en, without the base language; "none" if not needed; you translate)
- Include products: yes (yes / no)
- Most products: 12 (if there are more, take those that come first on the website)
- Your own introduction: <a few sentences: who you are, what you do, what people should remember; "none" is fine with a website>

[Format rules] (follow every one)
1. Output exactly one ```json code block holding valid JSON (double quotes, no comments, no trailing commas, no ellipses).
   After the code block, add a list "Not found on the website": the items you left empty, and the page address each main item was taken from.
2. The top level is always:
   {"format": "quizbuks-profile", "schema": 1, "languages": [base language, other languages…],
    "basics": {...}, "page": {...}, "products": [...]}
   Do not write "files" or "mailServer" (a package never holds the mail server's password, and it is not yours to write).
3. Write every text as an object by language {"en": "…", "ja": "…", "zh": "…"}, with only the languages listed in "languages" as keys.
   The base language is required. With the base language alone, a plain string is fine too. The other languages are your translations of the base text: same meaning, nothing added.
4. basics:
   - "contactName": copy the contact name from the parameters, at most 100 characters; **never take a person's name from the website**;
   - "company": the company's official name (from the header, the footer or the "About" page), at most 100 characters, required;
   - "intro": an introduction of 2 to 5 sentences from "About us" or the home page, not a copy of the whole page, at most 5000 characters; Markdown is allowed, HTML is not;
   - "avatar": the address of the website's logo {"url": "https://…"}; leave this key out if you cannot find one.
5. page:
   - "handle": the page's address name, made from the website's domain (www.aini-helmet.com → aini-helmet); only lowercase letters, digits and hyphens,
     3 to 30 long, not starting or ending with a hyphen;
   - "headline": a one-sentence tagline from the home page's main heading or the website's description, at most 120 characters in each language, required;
   - "website": the website's address, starting with https://, no spaces, at most 300 characters;
   - "cover": the address of the home page's main picture {"url": "https://…"}; leave this key out if you cannot find one.
6. products (write [] when the parameter is "no"):
   - take them from the "Products" page or the online shop, in the website's order, no more than the parameter's limit;
   - each one:
     "name": the product's name, at most 100 characters in each language, required;
     "description": 2 to 3 sentences, at most 500 characters in each language;
     "price": a number, required; Japanese yen (JPY) without decimals, other currencies with at most 2 decimals; **leave out a product whose price the website does not show, and never guess a price**;
     "currency": one of USD, EUR, GBP, JPY, CNY, INR, required;
     "shopUrl": the address where it is bought, starting with https://, no spaces, at most 300 characters, required (leave out a product without one);
     "code": the product's own code, only if it has one; letters, digits and . _ - only, starting with a letter or digit, at most 40 characters;
     "image": the address of the product's picture {"url": "https://…"}; leave this key out if you cannot find one.
7. Write a picture only as {"url": "https://…"} (a real address from the page, starting with https); never write Base64 or any image data, and never make up an address.
   Use only JPEG or PNG pictures (no SVG, WebP or GIF), the logo up to 2 MB and the others up to 5 MB; leave the key out if none fits.
8. Content:
   - **Make nothing up**: use only what the website says; leave what it lacks (introduction, tagline, cover, product description…) empty or out, and name it in "Not found on the website";
   - **Take no personal data**: no person's name, mail address, phone number or social account from the website; as contact details, only the company's public address or a link to its public form, inside "intro";
   - keep the company's and the products' names as they are, never translated into names that do not exist; prices and currencies must match the page;
   - when you are not sure, leave it empty rather than make it up.
9. The introduction the user wrote is a source like the website; where the two differ, the introduction counts. When the website is "none", use the introduction alone, and take from it whatever the rules above take from the website:
   - "company" is the name in the introduction, or the contact name when it gives none;
   - "handle" is made from that name (Chinese in pinyin, Japanese in romaji);
   - leave out "website", "avatar" and "cover";
   - include only products whose name, price, currency and shop address are in the introduction; otherwise write [];
   - in "Not found on the website", list what the introduction does not say.

Check rules 1 to 9 yourself first, then answer.
````

## 3. 输出示例

### 3.1 只有基准语言（日文），没有商品

```json
{
  "format": "quizbuks-profile",
  "schema": 1,
  "languages": ["ja"],
  "basics": {
    "contactName": "山田 花子",
    "company": "株式会社みどり茶房",
    "intro": "京都で創業した日本茶の専門店です。農家から直接仕入れた茶葉を、店内で焙煎して販売しています。"
  },
  "page": {
    "handle": "midori-saboh",
    "headline": "農家から届く、焙煎したての日本茶",
    "website": "https://www.midori-saboh.example/"
  },
  "products": []
}
```

### 3.2 没有官网，只有自己写的介绍

```json
{
  "format": "quizbuks-profile",
  "schema": 1,
  "languages": ["zh"],
  "basics": {
    "contactName": "林小雨",
    "company": "林小雨",
    "intro": "我是林小雨，在东京教中文。每周出一套短小的知识问答，帮大家记住日常用语。"
  },
  "page": {
    "handle": "lin-xiaoyu",
    "headline": "每周五分钟，记住一句中文"
  },
  "products": []
}
```

### 3.3 三語、商品つき（中文为基准）

```json
{
  "format": "quizbuks-profile",
  "schema": 1,
  "languages": ["zh", "ja", "en"],
  "basics": {
    "contactName": "山田 花子",
    "company": "艾尼头盔",
    "intro": {
      "zh": "艾尼头盔专注摩托车与自行车头盔，所有产品通过安全认证。官网提供在线商店与门店查询。",
      "ja": "アイニヘルメットはバイクと自転車用ヘルメットの専門ブランドです。全製品が安全認証を取得しています。公式サイトにオンラインストアと店舗検索があります。",
      "en": "Aini Helmet specializes in motorcycle and bicycle helmets, and every product is safety certified. The website offers an online store and a store locator."
    },
    "avatar": {"url": "https://www.aini-helmet.example/images/logo.png"}
  },
  "page": {
    "handle": "aini-helmet",
    "headline": {
      "zh": "每一次出行，都戴得安心",
      "ja": "毎日の移動を、安心して",
      "en": "Ride with confidence, every time"
    },
    "website": "https://www.aini-helmet.example/",
    "cover": {"url": "https://www.aini-helmet.example/images/hero.jpg"}
  },
  "products": [
    {
      "code": "AH-100",
      "name": {"zh": "城市通勤头盔", "ja": "シティコミューターヘルメット", "en": "City Commuter Helmet"},
      "description": {
        "zh": "轻量化设计，内置可拆洗衬垫，适合每天通勤。",
        "ja": "軽量設計で、洗えるインナーパッド付き。毎日の通勤に向いています。",
        "en": "Lightweight with a washable inner pad, made for the daily commute."
      },
      "price": 12800,
      "currency": "JPY",
      "shopUrl": "https://www.aini-helmet.example/shop/ah-100",
      "image": {"url": "https://www.aini-helmet.example/images/ah-100.jpg"}
    },
    {
      "name": {"zh": "儿童骑行头盔", "ja": "キッズサイクルヘルメット", "en": "Kids Cycling Helmet"},
      "price": 49.9,
      "currency": "USD",
      "shopUrl": "https://www.aini-helmet.example/shop/kids"
    }
  ]
}
```

## 4. 修正提示词（导入报错时）

### 4.1 中文

````text
下面的 QuizBuks 发起方资料包导入时报错。请只修正报错指出的问题，其他内容保持不变，
仍按原来的【格式规则】只输出一个 ```json 代码块。不要为了通过检查而编造内容：
报错的项目在官网上确实没有时，删掉这一项（或留空），并在清单里说明。

报错信息（确认页列出的问题，原样粘贴）：
<例：products[3].price: A price>

文件：
<粘贴 JSON>
````

### 4.2 日本語

````text
下の QuizBuks 主催者情報パッケージを読み込むとエラーになりました。指摘された問題だけを直し、ほかの内容は変えず、
元の【形式のルール】どおり ```json のコードブロックを 1 つだけ出力してください。チェックを通すために内容を作り出さないでください：
指摘された項目が公式サイトに本当にないときは、その項目を消す（または空にする）ようにし、一覧で説明してください。

エラー（確認画面に出た問題をそのまま貼り付け）：
<例：products[3].price: A price>

ファイル：
<JSON を貼り付け>
````

### 4.3 English

````text
Importing the QuizBuks Sponsor profile package below was refused. Fix only the problems listed, leave everything else as it is,
and output exactly one ```json code block under the same [Format rules]. Do not make anything up to pass the check:
if the website really lacks a reported item, remove it (or leave it empty) and say so in the list.

Problems (as the confirmation screen lists them):
<e.g. products[3].price: A price>

File:
<paste the JSON>
````

报错中的位置从 0 起数：`products[3]` 是第 4 个商品。

## 5. 规则一览（与服务器一致）

| 项目 | 规则 |
|---|---|
| 格式 | `format` 为 `quizbuks-profile`，`schema` 为 1；`languages` 非空，基准在前，只能是 `ja` / `zh` / `en`，不重复 |
| 文字 | 按语言的对象，键须在 `languages` 中；字符串视为基准语言；必填的文字须有基准语言 |
| `basics.contactName` | 必填，≤ 100 字；**由使用者在参数中给出，不从官网取** |
| `basics.company` | 必填，≤ 100 字 |
| `basics.intro` | ≤ 5000 字，Markdown，可不写 |
| `page.handle` | 必填，`[a-z0-9][a-z0-9-]{1,28}[a-z0-9]`（3–30 个字符）；被别人占用时确认页提示另选 |
| `page.headline` | 必填，每种语言 ≤ 120 字 |
| `page.website` | 可不写；`https://` 开头，不含空白，≤ 300 字 |
| 商品个数 | 至多 `qb.products.max` 个（缺省 12），超过则整包拒绝；按数组顺序 |
| `products[].name` | 必填，每种语言 ≤ 100 字 |
| `products[].description` | 每种语言 ≤ 500 字 |
| `products[].price` / `currency` | 都必填；币种为 `USD` `EUR` `GBP` `JPY` `CNY` `INR`；日元不带小数，其他至多 2 位小数 |
| `products[].shopUrl` | 必填；`https://` 开头，不含空白，≤ 300 字 |
| `products[].code` | 可不写；字母、数字与 `. _ -`，以字母或数字开头，≤ 40 字；再次导入时按它找到原来的商品 |
| 图片 | `{"url": "https://…"}`、`null`（去掉现有的）或不写这个键（保留现有的）；不能放 Base64。链接图片由服务器在导入时下载一次（只收 https 的公网地址，JPEG 或 PNG；封面与商品图 ≤ 5 MB，头像 ≤ 2 MB），下载不了的逐张说明原因 |
| 邮件服务器 | 资料包不由 AI 生成；`mailServer` 里写了 `password` 即整包拒绝 |
