# CLAUDE.md — 模块 `region`

本目录的规则，自 `backend/quizbuks/CLAUDE.md` §4 原文移来（那里留有"主题 → 文件"的索引）。仓库根目录的 `CLAUDE.md` 与 `backend/quizbuks/CLAUDE.md`（命名、边界、通用约定、测试与命令）照常适用。

- **境外视频与中国大陆**（F-S11，包 `region`，`docs/quizbuks/plans/impl/F-S11.md`，平台决策 D74）：中国大陆的 IP 不能开始含境外视频的发布（422 `QB_PUBLICATION_REGION_VIDEO`），除非有例外 `QbRegionException`（按发布或按发起方，必填原因，到期日按 UTC 日期比较，只经 `QB_REGION_EXCEPTION_ADD` / `_EXPIRY_SET` / `_REVOKE`）。
  例外由总部（内容管理员，全部发起方）或运营商（只限自己的发起方，需求方 2026-11-07）设：`qb.admin.region.read` / `.write` 两者都有，行上的 `ownerId`（发起方，按发布的为发布方）经 `OperatorScopes` 限定范围，流程以 `OperatorChecks.memberWhenScoped` 与 `ownSponsor` 核对（别人的 404）；被拒次数与地址库的检查是全平台的，只给总部（`qb.admin.region.monitor`）。
  "境外"只由 `content.ForeignVideos` 判断（`VideoEmbeds.site` 不在受控参数 `qb.video.mainland-accessible-sites` 中或认不出，含其他语言的资料；F-S15：参数也可列主机名，视频文件与其他网页的主机在其中即不算境外，不写死任何主机），上线与版本切换时冻结到卡片 `foreignVideo`（空值按"含境外"）；前端 `qb/video.ts` 与管理系统扩展的 `video.ts` 照抄，同一组用例。F-S12 的共享视频并进 `ForeignVideos.videoLinks`。
  规则只在 `region.RegionRules`：这条按 IP（`LoadClientCountry`，查不到按 `qb.region.unknown-ip-country`，缺省 `CN`），地区定向、人数与受众费仍按资料中的国家（A3-19）；邀请制同样适用。开始答题在锁外先 `LoadClientCountry`（不发语句），只在"新开始 ∧ 卡片含境外 ∧ 中国大陆或查不到"时多读一条（参数与例外），`AttemptStatementBudgetIT` 不变；被拒的事务回滚，次数只在内存计数（`RegionRefusals`，任务 `qb.region-refusals` 写入）。
  列表（首页、迷你主页）与发布页、分享页按前端传的 `mainlandChina`（`qb/region.ts` 的 `useMainlandChina`，平台 `clientRegion()`）隐藏或说明；公开模板只按参数变，不按 IP。没有 IP 地址库时正式模式启动失败（`DeploySafetyCheck`），每日 `qb.region-check` 给 `qb.admin.region.monitor` 待办。含 IP 判断与 DB-IP 署名的隐私政策新版本勾选"须重新同意"发布（`operations.md` §7.24）。
- **限定地区同时看 IP**（IP-REGION，`region.AddressRegions`，`docs/quizbuks/plans/impl/IP-REGION.md`，需求方 2027-01-02）：发布限定了地区（不含 `GLOBAL`）时，新的开始与第一次打开电子奖品还要求 IP 的国家属于发布的地区，查不到即拒绝（不用 `qb.region.unknown-ip-country`）；与资料中的国家同时要求；没有开关、没有特例（需求方："尽量不要有特例"）。集成测试中开始限定地区的发布须给出地址（`geoip/test-countries.csv`）。模板 `qb.app.publication` 的 `addressBlocked` 写同一条件（改一处即改两处，`AddressRegionsIT`）。再加给出兑换码明文的途径时，同样要经这条规则。
