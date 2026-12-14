# 图标与标志的源文件（2026-12-14 换为渐变的对号标志套件）

来源：需求方 2026-12-14 给出的标志套件 `quizbuks-logo`（原话：「logo全部更新成这一套。这套的颜色和现在页面的样式是一致的。」），
取代同日的三色对号套件（#1078）与更早的单色套件，以及 2026-11-24 的「强调色上的白色大对号」（Q113 §9.5）。
套件原样放在 `quizbuks-logo/`：`svg/` 全部、`README.md`、社交分享图 `png/social-preview-1200x630.png` 与
`favicon/` 的 `favicon.ico`、`favicon.svg`、`apple-touch-icon.png`；其余 PNG 都由下面的 SVG 渲染，所以不收录。

套件的规定（`quizbuks-logo/README.md`）：
- 方块是渐变，左下深绿 `#2F7355`，右上浅绿 `#7BDCA9`；对号以下的一半叠一层 38% 的 `#123F2C`；中间是白色对号，从一边贯穿到另一边。
- 不改色、不拉伸、不旋转、不加效果；最小 16 px。
- 深色背景上，套件的横排、竖排组合（`lockup-*-white`）保留彩色方块、只把字改成白色，所以页面与后台的深色外观也用彩色方块。

这些颜色只用于标志。应用的主题色（`--primary` `#047857`、`brand.json` 的 `themeColor`）与按钮颜色不变：需求方说过，这套的颜色与现在的页面一致。

- `build.py` 由套件生成下面三份文件与 `../mark.svg`。它只复制套件的路径、不重画；要改图形，先换套件再运行它。
  - `icon-master.svg` ← `logo-primary.svg`（512 网格上的圆角方块）。由它渲染：
    - `public/icon-512.png`、`icon-192.png`；
    - Android 的 `ic_launcher`（Android 8 以下；8 起用自适应图标，即 `ic_maskable`）与启动画面；
    - iOS 的启动画面。
  - `icon-maskable.svg` ← `app-icon-maskable.svg`（铺满，对号在安全区内）。由它渲染 `public/icon-maskable-512.png` 与 Android 的 `ic_maskable`。
  - `icon-store.svg` ← `app-icon.svg`（铺满、不透明，圆角由系统加）。由它渲染 iOS 的 `AppIcon`，也用于商店上架。
  - `../mark.svg` ← `logo-tight.svg`（不留边），每种颜色换成一个 token：
    - `--qb-mark-from`、`--qb-mark-to`：渐变的两端；
    - `--qb-mark-shade`：下半部的阴影；
    - `--qb-mark-check`：对号。

    `brand.css`（亮、暗两套，值相同）与 `site.css` 给出套件的颜色。渐变的 id `qb-mark-gradient` 在页面上每一份都会改成各自的
    （SPA 的 `BrandMark`、静态站的 `brandMark` 经 `brands/brand.mjs` 的 `uniqueIds`）：
    同一页上有几份标志，有的在某个宽度下隐藏；如果 id 相同，隐藏的那份的渐变会让其他几份变成空白。
- `render.mjs` 由 SVG 按目标尺寸渲染全部 PNG，不缩放现有的 PNG；它用 `quizbuks-web/e2e` 的 Playwright。渲染的文件有：
  - `public/` 的三个；
  - Android 各密度的 `ic_launcher`、`ic_maskable`、`splash`；
  - iOS 的 `AppIcon` 与启动画面。启动画面与 iOS 图标不带透明通道。
- 套件自己的文件原样复制到 `../public/`：
  - `favicon.ico`（16、32 px）、`favicon.svg`、`apple-touch-icon.png`：页面的标签页与主屏图标（`brands/brand.mjs` 的 `iconLinks`）；
  - `social-preview-1200x630.png`：官网的 `og:image`（`socialImage`）。
- 改了 `mark.svg` 或 `public/` 的图标之后，运行：
  - `node quizbuks-web/brands/admin.mjs`：平台管理系统扩展的标志与标签页图标，标签页图标用 `favicon.svg`；
  - `node quizbuks-web/maintenance/build.mjs`：维护页。
- 「图标 + 字」：应用、后台、官网与维护页都是 `BrandMark` 加该语言的产品名（`BRAND.names.<语言>`，Q61，例如中文「好好学习吧」）。
  套件的组合（`lockup-*`、`wordmark-*`）的字是英文小写的 `quizbuks`，所以页面上不用；分享图本身就是组合。
