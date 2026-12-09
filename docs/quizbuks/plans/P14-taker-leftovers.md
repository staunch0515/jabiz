# P14: taker leftovers walk (2026-12-09)

Real jar from `1.3/quizbuks` @ e5cb84cd5 + this branch, port 8414, DB `quizbuks_e2e_p14`. 390 px, Chinese, light and dark.
Canvas version 1796799533-eac3. Pairs: the side-session notes folder, `P14-screenshots/side-*.png` (board | light | dark).
The walk spec (`P14-zz-p14-walk.spec.ts` in the same folder) is not committed.

| Board | Result | Notes |
|---|---|---|
| ㊻c VerifyOff | fixed | Words, pill and layout were already right. Changed: the board's diagonal chain-link icon (was lucide Link2Off); title and name at the font's normal line height (the page sat ~5 px high). The brand mark is drawn heavier than on the board: it is the brand file, the same on every page. |
| ① Feed | matches | The pill sits over the first card's sponsor row and no longer covers the title (P6). It counts to-collect prizes, then cash (11-28 decision), so it can say 1 while ⑨ says 3 (digital prizes wait on the sponsor). The store icon shows only for sponsors. |
| ③b ResultFail | fixed | 接着答 rows now soonest-ending first (6 天, then 12 天), as drawn; was the feed order (`qb.app.feed` may now sort by `endAt`). |
| ⑨ Prizes | fixed | 出示领奖码 had a QR icon the board doesn't draw. The 期限 / 发来 line wraps only when a date is longer (a year in it). Code C-XXXXXXXX vs 7K2F is data. |
| ⑯ Wallet | matches | 收款方式 says 转到… (P1 changed 提现 to 转到 to match ⑰'s 转出). No 尾号: see left. |
| ⑳ Referrals | matches | 「试饮装 1 份 × 2」 vs board 「试饮装 2 份」: the sponsor named the prize "试饮装 1 份"; the system doesn't rewrite the name. |
| ⑳b ReferralReward | matches | |
| ⑪ Inbox | fixed | The platform's row was the brand mark; the board draws 「好」 on green, like a sponsor's initial. |
| ⑪ message page (⑪e ⑪f) | matches | A reward message's button is 查看结果 (the server's ACTION_RESULT); ⑪e's 去学分 is a platform news item. |
| ⑰b Bank | left | 「普通 ****」 vs board 「普通 ****567」; ⑯ 「尾号 1234」 likewise. The platform's `MaskStyle.LAST4` shows nothing under 8 characters, and Japanese account numbers have 7 digits. Showing 3 digits needs a platform mask rule, so I asked the main session. |
