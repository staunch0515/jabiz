# 官方知识问答的学习资料

这里是平台官方发起方（好好学习吧平台官方 / クイズdeおトク公式 / QuizBuks Official）9 份知识问答的学习资料，题目来自首发样板包 `docs/quizbuks/first-launch-sample/sponsors/official/package.json`。

- 每份知识问答一个文件，文件名就是它在包中的 key。文件里有三种语言（中文、日本語、English）的视频脚本，三种语言讲的是同一件事。
- **每份知识问答做三个视频**：中文、日文、英文各一个，照对应语言的脚本录制。学者按自己的界面语言看到对应的视频。
- 学者看完视频，应当能答对这份知识问答的全部题目。脚本讲清每道题考的事实，但不逐题念出题目和选项。
- 每个文件最后的“覆盖的题目”列出每道题（中文）、正确答案和讲到它的段落，改脚本或改题目时用它核对。
- 脚本中的事实照现在的系统写（帮助文案 `docs/quizbuks/help/`、`operations.md`、有奖活动规则与隐私政策 `docs/quizbuks/legal/`、学者 App 的文字）。系统或题目改了，先改脚本再重录视频。
- 题目本身写错或与现在的系统不一致的地方，记在对应文件“覆盖的题目”的备注里。

## 视频链接（录好后填写）

| quiz key | 题目名 | zh 视频链接 | ja 视频链接 | en 视频链接 |
|---|---|---|---|---|
| become-scholar | 怎样成为学者 | https://videos.quizbuks.com/quizbuks/8537e50d025846e1.mp4 | https://videos.quizbuks.com/quizbuks/42c0fb577d1244eb.mp4 | https://videos.quizbuks.com/quizbuks/3ac6990141e445f0.mp4 |
| referrer | 怎样推荐朋友 | | | |
| how-to-answer | 怎么答题 | | | |
| kudos-rewards | 学分与奖励 | | | |
| safe-prizes | 安全领奖 | | | |
| account-privacy | 账号与隐私 | | | |
| terms | 了解条款 | | | |
| payout | 学分转出 | | | |
| become-sponsor | 怎样成为发起方 | | | |

## 放视频的网站

中国大陆的学者也要能看到这些视频（成为学者、成为发起方等都是门槛）。所以视频必须放在中国大陆能打开的网站上：受控参数 `qb.video.mainland-accessible-sites` 中列出的网站（缺省为哔哩哔哩、优酷、腾讯视频），或平台自己的 `videos.quizbuks.com`（正式与测试环境都已登记在该参数中，见 `operations.md` 中的说明）。
放在其他网站（例如 YouTube）的视频，在中国大陆会被判为境外：含这种视频的知识问答对中国大陆的学者不显示、不能开始作答（`docs/quizbuks/help/mainland-china.md`），首发的试运行也会对官方问答报错。
