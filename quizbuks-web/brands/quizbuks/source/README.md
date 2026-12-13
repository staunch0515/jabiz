# 图标与标志的源文件（2026-12-14 换为对号标志套件）

来源：需求方 2026-12-14 给出的标志套件 `checkmark-logo.zip`（原话：「quizbuks的logo更换成这一套。」），取代 2026-11-24 的
「强调色上的白色大对号」（Q113 §9.5）。套件原样放在 `checkmark-logo/`（SVG、社交分享图与 favicon；其余 PNG 由下面的 SVG
渲染，不收录）。套件的规定（`checkmark-logo/README.md`）：不改色、不变形、不旋转、不加效果；深色背景上用白色版；
最小 16 px。品牌绿 `#2B5E4A` 只用于标志，应用的主题色（`--primary` `#047857`、`brand.json` 的 `themeColor`）不变。

- `build.py` 由套件生成下面三份与 `../mark.svg`，只复制套件的路径、不重画；改图形先换套件再运行它：
  - `icon-master.svg` ← `logo-primary.svg`（绿色圆角方块、对号镂空，与套件的 `android-chrome` 相同）：`public/icon-512.png`、
    `icon-192.png`，Android 的 `ic_launcher`（Android 8 以下；8 起用自适应图标，即 `ic_maskable`）与启动画面，iOS 的启动画面。
  - `icon-maskable.svg` ← `app-icon-maskable.svg`（铺满、对号在 80 % 的安全区内）：`public/icon-maskable-512.png`、Android 的 `ic_maskable`。
  - `icon-store.svg` ← `app-icon.svg`（铺满、不透明，系统自己加圆角）：iOS 的 `AppIcon`、商店上架。
  - `../mark.svg` ← `logo-tight.svg` 的方块（不留边），颜色用 token `--qb-mark`：`brand.css` 与 `site.css` 浅色为 `#2b5e4a`，深色为白色。
- `render.mjs` 由 SVG 按目标尺寸渲染全部 PNG（不缩放现有的 PNG；用 `quizbuks-web/e2e` 的 Playwright）：`public/` 的三个、Android 各密度的
  `ic_launcher` / `ic_maskable` / `splash`、iOS 的 `AppIcon` 与启动画面（启动画面与 iOS 图标不带透明通道）。
- 套件自己的文件原样复制到 `../public/`：`favicon.ico`、`favicon.svg`、`apple-touch-icon.png`（页面的标签页与主屏图标，
  `brands/brand.mjs` 的 `iconLinks`）与 `social-preview-1200x630.png`（官网的 `og:image`，`socialImage`）。
- 改了 `mark.svg` 或 `public/` 的图标之后运行 `node quizbuks-web/brands/admin.mjs`（平台管理系统扩展的标志与标签页图标；标签页图标用 `favicon.svg`）。
