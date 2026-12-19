# /biz/ B1 review, zh/ja review and B13 (12-19): screenshots

Prototype: /biz/ canvas version 1797658911-d639 (boards Main / HomePhone = B1, Compare / ComparePhone = B13,
CompareText = B13 text), string table `biz-strings-12-19.md` (268 rows). Built from this branch with
`node scripts/build.mjs` (base `/biz/`), Chromium, 1280 and 390 px wide.

| Board | Screenshot | Result |
|---|---|---|
| B1 home (Main, 1280) | `B1-home-zh-1280.jpg` | Same. Header nav spacing and the line breaks in the match card titles (地区、语言、⏎层级…) are left to #1172 (CJK line breaking). The AI consultation section stays a hidden mount point (B11 not shipped). |
| B1 home (HomePhone, 390) | `B1-home-zh-390.jpg` | Same (the "how" pictures hidden on phones, as on the board). |
| B1 ja (first screen) | `B1-home-ja-1280.jpg`, `B1-home-ja-390.jpg` | Same: 学者, the terms line under the lead. |
| B1 en (first screen) | `B1-home-en-1280.jpg` | Same structure; nav "Skills & achievements". |
| B2 sponsors, row to /compare/ | `B2-sponsors-row-zh-1280.jpg`, `B2-sponsors-row-zh-390.jpg` | Same: a whole clickable row under the hero. |
| B13 compare (Compare, 1280) | `B13-compare-zh-1280.jpg` | Same, except the "不知道哪一种适合你？" row: it is the cases page's AI-consultation row and stays hidden until B11 mounts it, so the section is not shown yet. |
| B13 compare (ComparePhone, 390) | `B13-compare-zh-390.jpg` | Same (the matrix scrolls sideways, first column sticky, with the swipe note). |
| B13 ja | `B13-compare-ja-1280.jpg` | Same, ja text from CompareText. |
