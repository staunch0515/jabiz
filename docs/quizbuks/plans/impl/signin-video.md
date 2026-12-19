# 学者端「看视频：怎么注册和登录」实施计划（分支 1.3/quizbuks-signin-video）

主会话 2026-12-19 确认（照写；入口行是独立组件，经 `SignInForm` 的 `below` 放置，以后电脑宽度的布局（v286 ㉞w/㉞x）可以移动它而不改这里的代码）。

依据：学者画布 v285（1797603190-2202），画板 ㉞ ㉞b ㉞g ㉟（入口行）、㉞h（播放中）、㉞i（播完）。

## 做法
1. **入口行** `quizbuks-web/app/src/signin/SignInVideo.tsx` 的 `SignInVideoRow`（`useSignInVideo` 给出行与播放器）（testid `signin-video-entry`）：整行按钮，40px 绿色圆形播放图标、
   「看视频：怎么注册和登录」15/700、小字「{时长} · 也教你把 QuizBuks 放到手机桌面」13px 灰、右侧 ›，细线圆角 14px，上距 24px。
   经 `SignInForm` 的 `below(step)` 放进 `start`（㉞ ㉞b ㉞g：表单与第三方按钮之下、页脚三行之上）与 `sent`（㉟：「换一个邮箱」之下）两步；
   ㉞c 密码步不放（画板没有）。㉟ 上「没收到？看看垃圾邮件文件夹」仍在页底：在 `index.css` 中对 `continue-sent-step` 的 spam 行用 flex `order` 排到入口行之后。
   已有的 `below`（密码被拒的提示）照旧，入口行在其后。
2. **播放** 同文件的 `SignInVideoPlayer`：入口行点按后在登录页之上叠一层全屏黑底（不换地址、不卸下登录表单 → 回到原来那一步，已填的邮箱、㉟ 的状态都还在）。
   复用视频流 ⑤ 的播放器：在这一层挂 `VideoStage` + `VideoSlot mode="short"`（点按里 `openWithSound`，有声播放）+ ⑤ 的 `Progress`；
   底部一行照 ㉞h：「× 返回登录」药丸按钮 + 右侧「0:58 / 1:45」。没有返回栏；返回键/手势也关掉（加一条历史记录，同 ④ 的应用内浏览器）。
   字幕常开：站点播放器（YouTube/Vimeo）经 `setCaptions(true, 界面语言)`；视频文件要求字幕烧进画面（PR 中写明）。
   播完（stage 的 `endedCount`）显示 ㉞i：「看完了」「回到登录，你填的邮箱还在。」主按钮「回到登录」、描边「再看一遍」（从头播），底部 × 照旧。
   不记播放记录（`publicationId` 为 null）。
3. **配置**：视频地址按语言是 taker SPA 的 index 值（平台 17g，与发起方的 `invitation-sends-per-day` 同法）：
   `application.yml` 的 `/taker` spa 加 `index-values: signin-video-zh/ja/en: ${QB_SIGNIN_VIDEO_ZH:}` 等与 `signin-video-seconds: ${QB_SIGNIN_VIDEO_SECONDS:105}`，
   `index.html` 加对应 `<meta>`（`signin/videoConfig.ts` 读取）。平台不接受空值，未设置的缺省为 `none`。按界面语言取；该语言没有地址（空、开发时的占位符、不是 https 或不是可播放的视频地址）即**入口不显示**。
   时长文字取 `signin-video-seconds`（缺省 105 = 1 分 45 秒），拍好的视频长度不同时只改配置。/biz/ 的 `ctx.videos.signIn` 至今没有来源，不在本包接上（列为后续）。
4. **文案**三语：`app` 命名空间 `entry.video.*`（标题、小字、返回登录、看完了、邮箱还在、回到登录、再看一遍、进度/时间的读屏）。
5. **部署说明**：`deploy/quizbuks/DEPLOY.md` 加一节「登录说明视频」：上传三个文件到 videos.quizbuks.com 后设 `QB_SIGNIN_VIDEO_ZH/JA/EN`（与时长）并重启即出现入口。

## 测试
- Vitest `signin/SignInVideo.test.tsx`：没有地址不显示；有地址时 ㉞ / ㉞b / ㉟ 显示入口行与画板文字（三语）；点开显示全屏层、无返回栏、「× 返回登录」；
  × 关掉回到同一步且邮箱保留（㉞ 与 ㉟ 各一例）；播完显示 ㉞i，「回到登录」回到原步骤、「再看一遍」从头；返回键关掉；axe 亮暗。
- e2e：`signin-video.spec.ts`（改写入口页的 `<meta>`、以样片回答视频地址）（本机只跑这一个，`env -u ANTHROPIC_API_KEY`）。
- 截图 390 宽：㉞ ㉞b ㉞g ㉟ ㉞h ㉞i，附在 PR。

## 不在本包
登录页电脑宽度的布局（大方标、通行密钥行）等原型确认后另做。

## 画板 → 组件与 testid

| 画板 | 组件 | testid |
|---|---|---|
| ㉞ ㉞b ㉞g | `SignInVideoRow`（`App.tsx` 的 `SignInPage` 经 `below('start')`） | `signin-video-entry`、`signin-video-title`、`signin-video-sub` |
| ㉟ | 同上（`below('sent')`；`index.css` 把「没收到？」排在其后） | 同上 |
| ㉞h | `SignInVideoPlayer`（`VideoStage` + `VideoSlot mode="short"` + ⑤ 的 `Progress`） | `signin-video`、`signin-video-close`、`signin-video-time`、`shorts-progress` |
| ㉞i | 同上，播完 | `signin-video-end`、`signin-video-return`、`signin-video-again` |

## 追加（主会话 2026-12-19）：电脑宽度 ㉞w（v286，方案甲）与 ㉞h 进度条

| 画板 | 实现 | testid |
|---|---|---|
| ㉞w（1280） | 平台入口页模板 open 外观在 ≥64rem 时由 `quizbuks-web/app/src/index.css` 重新排列：64px 顶栏（32px 标志 + 「好好学习吧」17/800，右侧语言选择，下方细线）；400px 居中单栏、上距 48px；不显示右半的大标志；口号 34px（`FromCard.tsx` 的 `useWideEntry`） | `signin-slogan`、`brand-mark` |
| ㉞w 通行密钥第二行 | `signin/wide.tsx` 的 `PasskeySubLine` 经 `SignInForm` 的 `passkeyHint` 给出「已设置过的账号」；宽屏时放进按钮（56px 两行），手机上只给读屏 | `login-passkey`、`login-passkey-hint` |
| ㉞h 进度条 | ⑤ 的 `Progress` 加 `plain`：4px、无圆点，拖动、点按与按键照旧 | `shorts-progress` |

画板 ㉞w 上没有语言选择与页脚；两者是现有功能，保留（语言选择在顶栏右侧，页脚在页底）。
