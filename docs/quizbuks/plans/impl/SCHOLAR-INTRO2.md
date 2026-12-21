# ㊹2 先成为学者（取代 ㊹）

依据：学者画布 `1JTTSLyfTm81D6mgTVG5V1` v294（1797875675-6b66）的 `ScholarIntro2.dc.html`、`ScholarIntro2Ja.dc.html`、`ScholarIntro2En.dc.html`，需求方 2026-12-22「确认，开始开发」。

| 画板上的部分 | 组件 / 文件 | testid |
|---|---|---|
| 标题、一句话（N = 官方问答答的题数） | `app/src/become/ScholarIntro.tsx` `ScholarIntro`，消息 `become.scholar.page.*` | `scholar-intro-text` |
| 16:9 视频首帧与播放圈（点了就地播放） | 同文件 `VideoStill` | `scholar-intro-video`、`scholar-intro-still`、`scholar-intro-play` |
| 问答块：标题、24px 圆形头像与发起方名、「N 题 · 答对 M 题合格」，打开 ㊹b | 同文件 `QuizBlock`；M 由 `become/model.ts` `rightToPass` 算出 | `scholar-intro-quiz`、`scholar-intro-quiz-name`、`scholar-intro-publisher`、`scholar-intro-facts` |
| 底部固定的「开始挑战」，直接到第一题 | `useStartAttempt`（`QB_ATTEMPT_START`，与其他开始按钮相同） | `scholar-intro-bar`、`scholar-intro-start` |

首帧：视频是文件（首发包里的官方视频都是 `.mp4`）时，就是视频本身的 `<video preload="metadata">`（`#t=0.1`，不播放时浏览器画出第一帧；这一页只有一个视频，2026-11-28 说的"很多 `<video>` 在 iPhone 上画不出来"不适用）；
其他网站的视频用该网站给的图（YouTube），没有即发布的封面，再没有即播放器的黑底。没有视频时不画这一块，不用色块代替。
满分不能平分到每题时（分值不同），事实行改写「N 题 · P 分合格」。
