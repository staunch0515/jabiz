# IP-REGION：发布可以按上网地址（IP）严格限制地区

依据：需求方 2027-01-02（送美国亚马逊礼品卡的知识问答，"日本的人不能打这个题"，包括 IP 在日本、用英文界面的人）。

## 1. 规则（一处定义：`region.AddressRegions`）

- 「居住的国家或地区」按学者资料里自己填写的国家。发布多一个开关 `regionsByAddress`（缺省关）：打开时，请求的 IP 所在国家**也**须属于发布所选的地区。两个条件同时要求，不是二选一。
- **开始答题**（新的开始，含再挑战）：不在其中或查不到国家 → 422 `QB_PUBLICATION_REGION_ADDRESS`。继续进行中的答题不再问。
- **第一次打开电子奖品**（`QB_DIGITAL_PRIZE_OPEN`，唯一给出兑换码明文的地方）：同样再查一次，422 `QB_DIGITAL_PRIZE_REGION_ADDRESS`；奖品保留，回到该地区后可再打开。已经打开过的，以后在哪里都能再看。
- 查不到国家一律拒绝；**不用** `qb.region.unknown-ip-country`（那是境外视频规则的参数）。
- 只在公开、且所选地区不含"全球"时有意义；其他情况保存时一律记为关（`AddressRegions.applies`）。视频发布没有它。
- **前提：该环境放好 IP 地址库**（`deploy/quizbuks/DEPLOY.md` 3c）。没有地址库时所有人都查不到国家，打开了开关的发布谁也不能开始（宁可拒绝，不放行）；先看 `/api/client/region` 的 `known`。
- IP 与国家不保存、不进操作记录（平台 D74）。VPN 认不出来：按它出口的国家算。
- 开关随草稿保存、提交冻结、随发布复制、写入审批内容（只在打开时，已有的内容哈希不变），上线冻结到卡片。

## 2. 改动

| 位置 | 改动 |
|---|---|
| 迁移 `V192` | `qb_publication_version.regions_by_address`（可空）、`qb_publication_card.regions_by_address`（缺省 false），只加列 |
| `AttemptProcesses.start`、`DigitalPrizeProcesses.open` | 见第 1 节；只有打开开关的卡片才多一条语句（读 IP 所在国家的地区），在开始锁之外，`AttemptStatementBudgetIT` 不变 |
| `qb.app.publication` | 参数 `addressCountry`（`GET /api/client/region`；`ZZ` = 查不到）、列 `addressBlocked`，进入 `canStart` |
| 学者 App 开始答题页 | `addressBlocked` 时整页说明原因（`detail-address-unavailable`），不先让人开始再拒绝 |
| 发起方页面「谁能看、谁能答」 | 地区一行下的勾选（`publication-regions-by-address`），只在选了地区且不含全球时出现；收起时的一行与 S12 的摘要写明 |
| 平台管理系统的审核页 | 地区一行写明 |

画板 S11 没有画这个勾选：新加的一项，外观照本页已有的勾选与说明文字，待需求方看截图确认。

## 3. 不在本次范围

- 首页照旧列出（按资料中的国家）：资料在该地区、人暂时在外地的学者打开后看到原因。
- 现金、到店兑换与学分没有"打开"这一步，只在开始时检查。
- 发布设置文件（导出 / 导入）不含它，同 `placement`。

删除的功能：无。

## 4. 测试

`AddressRegionsIT`（开始、开始页、第一次打开奖品、只在有意义时保留、复制）；发起方页面 `regionsByAddress.test.tsx`；学者 App `Play.test.tsx`。
