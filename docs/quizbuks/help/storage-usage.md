# 帮助文案：存储用量与免费额度（F-C2）

给发起方看的帮助文案（三语）。帮助中心的内容存在数据库里（FAQ 为 `QbFaqEntry`），**由内容管理员在平台管理系统的"FAQ"中发布**，改了不用重新部署；这里是文案的底稿，功能改了先改这里再请内容管理员照改。
Q109 的使用手册（F-C10）建立时，把下面的"帮助页"一节原样放进发起方的手册（`zh` / `ja` / `en` 各一份）。用词照 `docs/quizbuks/glossary.md`；`tools/quizbuks/terms/terms.test.mjs` 扫描本目录。

- 对象：发起方（FAQ 的 `audience` = `SPONSOR`）
- 分类：`PUBLISHING`
- 页面：发起方页面右上角发起方名字下的"素材库"（`/sponsor/company/library`）。超过免费额度时，页顶只有一行提示（`assets.library.overFree`）；没超过时页面不显示用量。列表只按最近修改排，每行标"用在 N 处"或"还没用"
- 参数（写进文案的数字是缺省值，改了参数时同步改这里）：`qb.usage.storage.free-bytes` = 524288000（500 MB，受控参数）；快照每天一次（部署配置 `quizbuks.usage.snapshot-time`，缺省东京时间 03:17）

## 帮助页

### 中文 · 存储用量与免费额度

**怎样计**：按你上传的原文件计，不含缩略图等变体。同一个文件不论用在几处（素材、知识问答的封面与资料、发布）只算一次，算在上传它的账号上。YouTube 等外部视频链接不占存储。用量每天统计一次，今天新上传的文件明天才计入。

**免费额度**：每个发起方有 500 MB 的免费存储。**首次上线不收费**：超过免费额度只会提示，上传和已有的内容照常可用，不会被拒绝。

**超过以后**：素材库（右上角你的发起方名字下）页顶会显示一行"文件已用 X，超过了免费的 Y。照样可以上传；还没用的素材可以删掉。"第一次超过时你还会在站内信中收到一条通知（同一次超过只通知一次；降到额度以下后再次超过会再通知）。

**怎样腾出空间**：素材库的列表中每个素材都标着"用在 N 处"或"还没用"。找出标"还没用"的素材，点开后删掉不需要的。删除素材不影响已经复制到知识问答和发布中的内容；文件不再被任何地方使用时由系统清理，次日的用量随之变小。

### 日本語 · ストレージの使用量と無料枠

**数え方**：アップロードした元のファイルで数え、サムネイルなどの派生ファイルは含みません。同じファイルは何か所で使っても（素材、クイズのカバーや資料、公開）1 回だけ数え、アップロードしたアカウントの分になります。YouTube などの外部の動画リンクはストレージを使いません。使用量は 1 日 1 回集計され、今日アップロードしたファイルは翌日から反映されます。

**無料枠**：主催者ごとに 500 MB の無料ストレージがあります。**初回リリースでは料金はかかりません**。無料枠を超えてもお知らせが表示されるだけで、アップロードや既存の内容はこれまでどおり使え、拒否されることはありません。

**超えたとき**：素材ライブラリ（右上の主催者名の下）の上部に「ファイルの使用量 X が無料の Y を超えています。アップロードは続けられます。まだ使っていない素材は削除できます。」と 1 行表示されます。初めて超えたときは、メッセージでもお知らせが届きます（同じ超過では 1 回だけ。無料枠を下回ってから再び超えたときは、もう一度届きます）。

**容量を空けるには**：素材ライブラリの一覧では、素材ごとに「N か所で使用」か「まだ使っていません」と表示されます。「まだ使っていません」の素材を開き、不要なものを削除してください。素材を削除しても、クイズや公開にコピー済みの内容はそのままです。どこからも使われなくなったファイルはシステムが整理し、翌日の使用量に反映されます。

### English · Storage usage and the free amount

**How it is counted**: files count as you uploaded them, without thumbnails or other variants. A file counts once however many places use it (assets, quiz covers and materials, publications), for the account that uploaded it. Links to outside videos such as YouTube take no storage. Usage is counted once a day; a file uploaded today counts from tomorrow.

**The free amount**: each Sponsor has 500 MB of storage free of charge. **Nothing is charged in the first launch**: above the free amount you only see a notice; uploads and your content keep working and nothing is refused.

**When you are above it**: the top of the asset library (under your Sponsor name, top right) shows one line: "Your files use X, above the free Y. Uploads keep working; assets not used yet can be deleted." The first time you go above it you also get a message in your inbox (once for the same crossing; going below and above again sends another).

**Freeing space**: in the asset library's list each asset is marked "Used in N places" or "Not used yet". Open the assets marked "Not used yet" and delete the ones you no longer need. Deleting an asset leaves what was copied into your quizzes and publications as it is; a file nothing uses any more is cleaned up by the system, and the next day's usage goes down.

## FAQ（一条）

- 中文 · 问：超过了 500 MB 的免费存储会怎样？要付费吗？
  答：首次上线不收费。超过免费额度只会在素材库页顶显示一行提示，第一次超过时另有一条站内信；上传和已有的内容照常可用。用量按上传的原文件计（不含缩略图等变体），同一个文件不论用在几处只算一次，外部视频链接不占存储，每天统计一次。要腾出空间，在素材库中找出标"还没用"的素材，删掉不需要的。
- 日本語 · 問：500 MB の無料ストレージを超えるとどうなりますか？料金はかかりますか？
  答：初回リリースでは料金はかかりません。無料枠を超えると素材ライブラリの上部にお知らせが 1 行表示され、初めて超えたときはメッセージも届きますが、アップロードや既存の内容はこれまでどおり使えます。使用量はアップロードした元のファイルで数え（サムネイルなどの派生ファイルは含みません）、同じファイルは何か所で使っても 1 回だけ、外部の動画リンクはストレージを使いません。集計は 1 日 1 回です。容量を空けるには、素材ライブラリで「まだ使っていません」と表示された素材を探し、不要なものを削除してください。
- English · Q: What happens above the 500 MB of free storage? Do I have to pay?
  A: Nothing is charged in the first launch. Above the free amount the asset library shows a one-line notice at the top, and the first time you also get a message in your inbox; uploads and your content keep working. Usage counts the files as uploaded (without thumbnails or other variants), each file once however many places use it, and links to outside videos take no storage; it is counted once a day. To free space, look in the asset library for the assets marked "Not used yet" and delete what you no longer need.
