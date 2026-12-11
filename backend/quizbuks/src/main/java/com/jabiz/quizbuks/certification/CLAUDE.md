# CLAUDE.md — 模块 `certification`

本目录的规则，自 `backend/quizbuks/CLAUDE.md` §4 原文移来（那里留有"主题 → 文件"的索引）。仓库根目录的 `CLAUDE.md` 与 `backend/quizbuks/CLAUDE.md`（命名、边界、通用约定、测试与命令）照常适用。

- ~~**资格**（Q69、Q70：`Certifications` 目录、`CertificationHolding`、`CertificationProcesses`（`QB_CERTIFICATION_*`）、`RoundHolders`、轮 `QbCertificationRound`、权限 `qb.certification.manage` / `admin`、Q86 的三种协议理解与 `CertificationLegalCheck`）~~已由 F-S2c2b 删去（D1；D3、D2 在之前的 PR；两个权限码列在 `QbPermissions.RETIRED`，`QB_SETUP` 每次执行都从所有角色上删去它们的授予，经平台的写入路径与审计）：能做什么只由门槛节点决定（`tree.TreeGates`，见"知识结构图"）。
  **发起方申请资格**（F-S2c2b，D7）：只在注册守卫 `tree.SponsorApplyGuard`（已登录学者加入发起方入口）判断，规则同 `TreeGates`（运营商的直营发起方与入驻已通过的账号不受门槛，预读本人的 `QbSponsor`）；所需的行按平台 D80 以参数的值预读（`SignInLoad.global(…).whereParam`：节点与图；`SignInLoad.of(…, "subjectId").whereParam`：本人在该图与节点上的点亮；本人的撤销），比较的列都要有以它开头的索引（启动检查 `GuardLoadIndexCheck`，V98 为撤销加了 `subject_id`）。不在流程或前端另做判断。
  **只读留下的**（D8：已签发的证书照常有效）：`QbCertificationRecord`（之前记下的撤销仍使证书失效，核实页与学者公开页读它）、`QbSponsorCertification`（证书上的名称与签发方，键 `sp:<certificationId>`，`SponsorCertifications`），都没有写入的流程；F-S5a（总控 2026-11-10）起**长期保留**（旧证书仍可核实、过期与撤销），不再"迁移后再删"。"我的认证"（`QB_MY_CERTIFICATIONS`）只列仍有效的已签发证书（未到期、没有在持有开始之后的撤销，每种认证取最新的一张）。前端的名字只经 `qb/certifications.ts` 的 `certificationName`。
