# IP-REGION：限定地区的发布，IP 也要在这些地区

依据：需求方 2027-01-02："不但要选择国家是美国，而且 IP 地址也是美国"，"尽量不要有特例"（起因：送美国亚马逊礼品卡的知识问答，在日本上网的人不能答）。

## 1. 规则（一处定义：`region.AddressRegions`）

- 发布选了地区且不含"全球"，就是限定地区：学者资料里填写的国家与请求的 IP 所在国家**都**须属于这些地区。对所有国家、新旧发布都一样；没有开关，不存设置，没有迁移。
- **开始答题**（新的开始，含再挑战）：IP 不在其中或查不到国家 → 422 `QB_PUBLICATION_REGION_ADDRESS`。继续进行中的答题不再问。
- **第一次打开电子奖品**（`QB_DIGITAL_PRIZE_OPEN`，唯一给出兑换码明文的地方）：再查一次，422 `QB_DIGITAL_PRIZE_REGION_ADDRESS`；奖品保留，回到该地区后可再打开。已经打开过的，以后在哪里都能再看。
- 查不到国家一律拒绝；**不用** `qb.region.unknown-ip-country`（那是境外视频规则的参数）。
- 只给邀请的人的发布没有地区（卡片为 `GLOBAL`），所以不受影响，不是特例。选了洲（如欧洲）的，IP 所在国家属于该洲即可。
- **前提：该环境放好 IP 地址库**（`deploy/quizbuks/DEPLOY.md` 3c）。没有地址库时所有人都查不到国家，限定地区的发布谁也不能开始（宁可拒绝，不放行）；先看 `/api/client/region` 的 `known`。
- IP 与国家不保存、不进操作记录（平台 D74）。VPN 认不出来：按它出口的国家算。

## 2. 改动

| 位置 | 改动 |
|---|---|
| `AttemptProcesses.start`、`DigitalPrizeProcesses.open` | 见第 1 节；只有限定地区的卡片才多一条语句（读 IP 所在国家的地区），在开始锁之外，`AttemptStatementBudgetIT` 不变 |
| `qb.app.publication` | 参数 `addressCountry`（`GET /api/client/region`；`ZZ` = 查不到）、列 `addressBlocked`，进入 `canStart` |
| 学者 App 开始答题页 | `addressBlocked` 时整页说明原因（`detail-address-unavailable`），不先让人开始再拒绝 |
| 发起方页面「谁能看、谁能答」 | 限定地区时，地区一行下加一句说明（`publication-regions-address`） |

画板 S11 没有画这句说明：待需求方看截图确认。

## 3. 不在本次范围

- 首页照旧列出（按资料中的国家）：资料在该地区、人暂时在外地的学者打开后看到原因。
- 视频发布没有"开始答题"，也没有奖品：谁能看照旧只按资料中的国家。
- 现金、到店兑换与学分没有"打开"这一步，只在开始时检查。

删除的功能：无。

## 4. 测试

`AddressRegionsIT`（开始、开始页、第一次打开奖品）；发起方页面 `regionsAddress.test.tsx`；学者 App `Play.test.tsx`。集成测试的请求缺省来自日本（`geoip/this-machine.csv`）；场景回放没有客户端地址，其中要开始答题的发布为全球。
