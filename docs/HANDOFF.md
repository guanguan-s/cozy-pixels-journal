# wechatmini 项目交接

> 当前说明（2026-11-12）：仓库已首次提交并推送至 GitHub 私有仓库 `guanguan-s/wechatmini`，默认分支 `main`（原 `codex/mvp-foundation` 重命名），初始 commit `10b8b0a`。下方历史条目中「无 commit/push、大量 untracked」均为当时状态，不再适用；分支名 `codex/mvp-foundation` 仅存在于历史记录。

> 当前说明（2026-11-10晚）：本节优先于下方历史；文字功能API已部署，开发测试内容已重置，照片继续关闭。

## 2026-11-10 空状态修复与干净验收起点

- 活动、日历、我们、日记及详情/编辑补齐加载、失败、空数据、无空间和内容不存在兜底；读取错误不再误导为填写问题，无分类新增先引导建分类。19份文件精准同步，实际465项测试通过，typecheck/verify通过。
- 开发环境旧测试空间1、纪念日1、分类2、operations 6已删除；用户身份1保留并清空空间引用，邀请4失效保留防重放。表、索引、权限、密钥保留；存储为空，未删照片。新增文字业务5集合和5索引，最新api已部署；session.get实际返回无空间，5个新列表路由对已删除旧空间返回FORBIDDEN。未重新制造测试内容。
- 三个Tab无空间状态已在模拟器观察，调试器Errors=0；不代表双账号/真机/有效空间读写通过。详细范围和证据见[本轮记录](ops/evidence/2026-11-10-empty-state-and-reset.md)。独立二次复核因额度中断未完成，主助手接手并复验。
- 用户从[文字验收起点](ops/acceptance-start.md)创建空间开始；不重复清理或部署。照片前后端关闭，不部署readiness/接收器，不改invoke=false/推送路由，无付费、发布、commit/push。当前临时副本`/private/tmp/wechatmini-empty-states-20261110-geiuwb8a`。

---


> 当前说明（2026-11-10）：最新源码与HANDOFF顶部优先；下方按日期保留历史证据，不把旧“preview/未实现/待配置”当当前状态。本轮副本与实际目录均459项通过，精准同步与复验见下；不当作平台验收。

## 2026-11-10当前续作：文字验收准备，照片继续关闭

- 实际项目`/Users/guan/Developer/wechatmini`，本轮副本`/private/tmp/wechatmini-acceptance-20261110-1cfrt739`。沿用原分支与未提交内容，无commit/push、部署、后台保存、真实数据/文件删除、付费或发布。本轮25份相关文件已精准同步实际目录，全部278份原文件同步前基线一致，逐份哈希读回一致。
- 从[文字模式验收起点](ops/acceptance-start.md)和[集中待办](ops/acceptance-todo.md)开始。源码仍cloud/businessEnabled=true，已有空间/邀请/资料/纪念日、收藏/活动、待办、文字/贴纸日记和分享代码。复用已有六集合、纪念日索引、环境变量、调用权限、session.get修复及邀请单按钮；A节仅补缺项并部署最新api。文字验收不等于决定首版发布范围。
- 关闭照片仍允许冷启动/隐藏/退出列目录并清理本应用旧照片缓存，不读取图片内容；这是保留隐私撤销，不开放照片功能。
- 前端`config/photos.ts`的photos.enabled=false；服务端`api/media/policy.js`的photoPolicy默认enabled=false、trustedPipelineReady=false，spaceBytes/environmentBytes/dailyAttempts为0。resolvePhotoPolicy必须双true且三个额度为正安全整数；index只读该服务端文件，event/环境变量不能开启。先完成可信回调/worker与平台验收，再经代码变更声明就绪并配置额度，不能现在只改enabled开放。
- 本轮已实现照片逐张阶段回调、作者对当前绑定failed的原请求重审排队及canRetryReview/retryVersion；unknown/accepted超时不重投。上传恢复与审核重试是两种不同操作，不把阶段提示称字节进度。
- 清理已有30天期限复核、photo detach、未提交意图关闭与文件回收阻断；扫描器已有seek游标、失败后下轮补偿。新增内部maintenance/controller用maintenance_jobs持久化租约和成功页游标，客户端不可读写；单次仅一页、失败保留游标、完成后下轮从null重扫。仍无生产可信入口、独立任务云函数或触发器，上传现有api不会自动审核/清理。实际SDK成本/执行窗口、未知上传协调与真实删除仍待后置。
- [媒体独立诊断方案](ops/media-diagnostic-plan.md)仅文档：独立边界、白名单、不依赖活跃探针、不采原文身份、不猜SOURCE，失败不证明无调用；不保存后台配置、不付费、不重投。Issue #1744截至本轮已知状态仍无新人工证据，不能声称已取得可信回调。
- 本轮副本全量459项通过、0失败；typecheck/verify及6份改动JS语法退出0，12页面/4组件/6Tab图标。配置文档、后台控制与照片/整体独立复核均无阻断；照片相关独立复跑109项通过。25份文件已精准同步；实际目录全量459项通过、0失败，typecheck/verify及6份改动JS语法退出0，12页面/4组件/6Tab图标。日志full-*.log及actual-test.log/actual-typecheck.log/actual-verify.log/actual-syntax.log留在副本，同步记录sync-record.json。Node ExperimentalWarning保留。下方432等数字属于既往轮次。本地检查不能替代微信编译/真实SDK/双账号/真机验收。

## 以下为历史交接（按日期保留）


## 2026-11-09续作：照片内部任务扫描器

- 用户确认范围并要求开始后，新增`media/repository.js`与`media/scanner.js`；每批按media_files的_id升序读取最多20条，整页校验后分派既有submit/expire/collect。满页返回末条ID游标，短页结束；下一轮从null重扫，覆盖游标之前新增、失败、租约到期与状态变化。扫描含已完成/无任务记录，不是数据库快照，真实成本与执行窗口尚未实测。
- 审核unknown与failed不自动重投；uploading/unknown、unbound、仍绑定文件和有效/非法回收租约不回收。不推定上传停止或未绑定意图过期，不手改状态退额。查询失败保留原游标重试；单条异常计failed后继续，worker未推进计skipped，下一轮头扫重新核对；返回只有计数和游标，不含身份、路径、trace或原始错误。
- 并发回归暴露原expire重复增加日记/空间revision的问题：两个扫描器旧快照曾均expired=1。已先失败再在原事务加“photoStatus为error则不重复过期”的最小守卫；35分钟阈值不变，同尝试可信迟到结果仍可应用，正文version不变。其余worker逻辑、生产index/handler及前后端开关未改。
- 本轮新增17项测试；新扫描测试与既有media测试36项通过，覆盖41条续扫、坏页零副作用、失败重扫、未知阻断、真实worker并发提交/回收/超时、超时迟到结果。副本全量432项通过、0失败；typecheck/verify及3份相关JS语法退出0，12页面/4组件/6Tab图标，Node ExperimentalWarning保留。独立任务及整体复核均通过，未发现有依据的P1/P2或阻塞项；这些结果均不是微信编译或云端验收。
- 本轮副本`/private/tmp/wechatmini-media-scanner-20261109-xjpdt58a`，272份原文件基线。方案`docs/superpowers/specs/2026-11-09-media-scanner-design.md`、计划`docs/superpowers/plans/2026-11-09-media-scanner.md`；红绿/并发复现/实现报告、全量日志均留副本，最终精准同步记录`sync-record.json`。不要重放旧同步脚本。
- 正式照片前后端继续关闭，无api工作action、生产扫描调用方、独立云函数、触发器或自动任务；部署现有api不会自动审核/清理。真实可信入口、成功页游标持久化、从头完整重扫调度、频率/成本/执行窗口、固定SDK查询、可信回调、未知上传协调与额度仍按L节后置。真实删除另行确认；本轮无部署、真实云业务/上传/审核/删除、付款、commit/push或发布。

---

### 扫描器实际目录精准同步与复验

2026-11-09：同步前272份原文件基线一致，6份新增目标无冲突。仅精准同步本轮10份实现/测试/方案/计划/操作与交接文件；实际目录全量432项通过、0失败，typecheck/verify及3份相关JS语法退出0，12页面/4组件/6Tab图标。日志为副本内actual-test.log、actual-typecheck.log、actual-verify.log、actual-syntax-*.log；同步记录sync-record.json逐份哈希核对。本地测试不替代真SDK、微信编译、云端或真机验收；保持原分支、不commit/push，无部署或真实云操作。

---

## 2026-11-09续作：照片客户端独立复核与冷启动缓存补修

- 补完上一轮未完成的独立复核：暂停替换目标隔离与跳过当前项保留后续队列未发现可复现缺陷；缓存修复仍有一项P2：退出删除失败后冷启动，内存旧空间ID已丢失，原路径不会扫描遗留文件。
- 最小修复：云模式App.onLaunch扫描应用私有目录中严格命名、属于旧运行的照片缓存，不依赖旧空间ID；保留当前运行文件，扫描/删除失败可在下次冷启动重试。共享文件名正则，未改批次或云端逻辑。
- 新增2条实际启动入口/迟到扫描回归，先观察20通过、2失败，再修到22通过；独立二次评审22通过，确认P2关闭、未发现新增可复现P1/P2。副本与实际目录全量415项通过、0失败；typecheck/verify退出0，12页面/4组件/6Tab图标，Node ExperimentalWarning保留。该结果是本地检查，真机文件系统与冷启动仍未验收。
- 本轮副本`/private/tmp/wechatmini-photo-recheck-20261109-hz22ez4f`；同步前272份基线一致，仅精准同步6份实现/测试/操作文档并补本交接。验证日志为副本内`actual-test.log`、`actual-typecheck.log`、`actual-verify.log`；同步记录`sync-record.json`。本节覆盖下方“最后两项未独立复核”的历史状态。
- 正式照片前后端继续关闭，未部署、未真实云调用/上传/审核/删除、未付款、未commit/push或发布。可信回调、未知上传协调、扫描调度、额度与平台验收仍按L节后置；不把本机缓存删除当成云端文件回收。

---

## 下次续作入口（2026-11-06正式照片本地代码后）

**本节与最新源码优先。用户已确认正式照片方案并要求开始；当前实现的是本地代码，正式照片仍关闭，没有部署或执行真实照片上传/审核/删除。**

### 本轮范围与当前边界

- 一份文件代次仅绑定一个日记条目；media_files保存归属/路径/上传与审核回收状态，media_usage按环境/空间/上海日期保存保守预占与尝试计数。pending/拒绝/技术失败/未知上传/待回收文件不凭隐藏退额，替换期间旧新文件均占用。
- media.prepare/upload/commit/status/read/cancel严格校验与可信会话鉴权，prepare及变更请求ID防换载荷。上传只尝试一次并完整回读；未知结果留路径和预占，不自动重投。绑定/替换/删除与日记顺序、计数、可展示计数同事务；审核更新不修改编辑版本/正文位置。
- 内部审核worker有持久领取/trace与代次、早到关联、35分钟超时、明确提交前失败的受控重试；result仅为内部可信适配边界，不存在对外审核结果API。无真实SOURCE证据，不把测试直接传入result当可信回调通过。
- 内部collect核对无绑定与上传完成、任务令牌、精确删除及不存在确认后才退额；30天空间清理先解除照片绑定并关闭未提交意图，回收未完成不能删归属/空间。未知上传协调工具、扫描器和真实调度尚未实现或启用，上传仍在途/未知时继续阻断，不能手改状态或靠一次404释放占用。
- 客户端已接入压缩校验、单次最多9张逐张保存与失败恢复、作者替换/删除、pending/拒绝/技术失败占位、已通过图的鉴权base64读取及应用本机文件撤销。客户端config/photos.enabled=false；api/index不传开放policy（环境或event也不能开启），正式照片入口继续准备中，不读相册/图片或发照片云调用。
- JPEG仅有界结构/尺寸/哈希校验，不是完整像素解码、不承诺移除EXIF；512KiB中转的真实callFunction包体/耗时、原生压缩/视觉/双账号/退出权限、本机文件清理均未真实验收。已交付到设备的像素、截图不能远程撤回。
- media/moderation.js仅为服务端取短期URL并请求审核受理的适配器，未接入实际worker、未新增api审核声明。原readiness及图片接收器/权限/路由未改；Issue #1744用户本轮确认仍无人工回复，不猜SOURCE、不重投、不启付费日志。

### 位置、验证与后续

- 实际项目/Users/guan/Developer/wechatmini，原分支codex/mvp-foundation、无初始commit、大量untracked；不git add全部、不清理/重置、不commit/push。cloud/businessEnabled=true及环境/密钥/依赖保持。
- 新副本/private/tmp/wechatmini-photos-20261106-vm98cz12，baseline.json包含255份原文件。已批准方案docs/superpowers/specs/2026-11-06-photo-design.md、计划docs/superpowers/plans/2026-11-06-photos.md。不要重放旧副本同步脚本。
- 2026-11-09副本全量413项通过、0失败，typecheck/verify及34份JS语法退出0；12页面/4组件/6Tab图标、Node ExperimentalWarning保留。后端两个评审P2已用红绿用例修复并独立复核；最终评审的缓存跨重启清理和替换目标错配两项P2由主助手接手修复，新增失败用例转通过。因子代理额度不足，最后两项修复未完成独立二次复核；实际同步后另记录验证结果。
- docs/ops/photos-runbook.md及acceptance-todo.md L节集中后置平台接入和人工验证。正式可信回调、未知上传恢复、任务扫描/调度、具体额度与实测仍待做；每月20元预算继续，不购买/升级/开按量或自动续费。
- 当前无需用户后台操作；真实平台动作先提供准确完整步骤由用户执行。本轮没有部署、真实云业务/文件操作、消息、新聊天/自动任务、付款、提审或发布。

### 2026-11-09实际目录精准同步与验证

本轮32份文件精准写回前，全部255份原文件基线一致；新增目标无冲突，写回逐份哈希一致。实际目录npm test：413项通过、0失败；typecheck/verify及34份JS语法检查退出0，12页面/4组件/6Tab图标。Node ExperimentalWarning保留。日志`/private/tmp/wechatmini-photos-actual-test.log`，同步记录`/private/tmp/wechatmini-photos-sync-record.json`。之后只补记此文档证据，不另算测试轮次。最后两项客户端修复已由主助手验证，但独立二次复核因额度中断未完成。无部署、真实云业务/照片上传/审核/文件删除、消息、付款、提审或发布；保持原分支，不commit/push。

---


## 下次续作入口（2026-11-06开发检查访问隔离后）

**本节与最新源码优先。用户已确认开发检查版本/开发者隔离并要求开始，本轮已本地实现；下面旧“是否隔离未定”“本轮仅资料”等均为历史。没有部署或执行任何真实检查。**

### 本轮实现与证据

- `cloud-readiness.ts`集中developmentChecksAvailable/assertDevelopmentChecks，只有开发版develop且配置环境ID可用；cloud/preview独立，体验/正式/版本未知或获取失败都拒绝。图片读取前即拒绝；直接调用服务也受限。“我们”页入口独立于是否已有空间，检查页非开发版只显示不可用，不自动query/运行按钮。
- `readiness/developer-access.js`以SHA256(APPID+':'+OPENID)匹配服务端READINESS_DEVELOPER_HASHES，可信微信上下文来自getWXContext，不信event名单/身份/版本。名单为空/非法/不匹配默认拒绝，在任何探针、数据库、存储或审核前返回DEVELOPER_REQUIRED；每次调用读取配置可轮换。服务端名单不表示能识别调用包版本。
- 新增`scripts/readiness-developer-hash.cjs`从本机标准输入读取身份、从project.config.json取AppID，只输出哈希，错误/EOF退出1不打印原值。无需向助手提供OPENID，名单不写客户端或仓库。
- 新增9项边界/CLI测试，最初8项均观察到旧实现失败后修复；旧协议替身显式提供授权开发上下文；副本全量**362项通过、0失败**，typecheck/verify及28份JS语法退出0（API18、readiness8、原接收器1、本机CLI1），12页面/4组件/6Tab图标，Node ExperimentalWarning保留。独立只读评审99项云相关测试通过，无有依据P1/P2。实际目录精准同步27份文件后复验同为362项通过、0失败，typecheck/verify及28份JS语法退出0。全部246份原文件同步前基线一致，逐份写回哈希一致；日志`/private/tmp/wechatmini-development-access-actual-test.log`，同步记录`/private/tmp/wechatmini-development-access-sync-record.json`。之后仅补记文档，不另算测试轮次。
- 图片接收器readiness-media-callback未改、invoke=false和推送路由不改，不猜SOURCE、不重投、不启付费日志。前端页面仍保留路由但功能被客户端版本守卫拒绝，服务端还要依赖名单；正常客户端限制不能代替服务端授权。

### 部署后置与已核对套餐

- `docs/ops/development-check-access-runbook.md`列本机确认自身users记录/生成哈希、readiness环境变量与一次部署、三个版本及未授权身份验证；集中清单新增K。**后续部署新版readiness前必须先配置名单，否则默认拒绝所有开发检查。** 业务api/session不受本名单影响，无需重复部署api/接收器或重做已通过探针。当前无需用户操作。
- 用户2026-11-06费用管理→套餐管理截图直接确认：微信体验版、40000点/月、页面标价19.9元/月，按量付费和自动续费均关闭；用户反馈“都没有订单”。标价不证明付款，无订单不能提供到期证据。概览只是最近1小时调用监控，不能当月用量。cost-model及清单I已补证据，不继续猜入口反复要求截图；到期/实际消耗仍留发布前待办，不阻塞本地开发。
- 20元/月预算保持，不购买/升级/开启自动续费，不写死空间容量/日张数。文字版先发布仍未决定。主体/隐私/备案/真实隔离及原生分享等仍按集中清单，照片回调继续等待Issue #1744人工回复。

### 工作位置与后续

- 实际项目`/Users/guan/Developer/wechatmini`，原分支`codex/mvp-foundation`，无初始commit且大量untracked；不迁项目、不git add全部、不清理/重置、不commit/push。原cloud/businessEnabled=true、环境/密钥/依赖及现有业务保持。
- 新副本`/private/tmp/wechatmini-development-access-20261106-pa_ooa6p`，246份文件新基线baseline.json；方案`docs/superpowers/specs/2026-11-06-development-check-access-design.md`，计划`docs/superpowers/plans/2026-11-06-development-check-access.md`。不要重放旧副本同步脚本；临时目录可能被清理，源码以实际目录为准。
- 本轮无部署、后台保存、真实云数据/文件操作、消息/新聊天、自动任务、付款或发布；微信编译/视觉/三个真实版本/云端名单拒绝未验收。人工操作依然由用户按准确完整步骤执行并集中后置。
- 功能剩余：正式照片与可信回调、文件归属/回收、真实生命周期调度、容量额度与实测、隐私/用户信息处理及发布条件。没有已实现用户导出/注销、预算硬闸或到期只读，不把准备文档当实现。后续新模块先明确范围，不能擅自发布/真实删除或重跑已通过检查。

---

## 以下为成本与发布资料准备后的上一轮交接

## 下次续作入口（2026-11-06成本与发布资料准备后）

**本节与最新源码优先。本轮只完成成本/容量与发布准备资料，没有新增功能实现或平台操作。用户已明确云服务预算为每月20元以内，不等于授权购买、开启超限按量或自动续费。**

### 最新产出与需要保持的边界

- 更新`docs/ops/cost-model.md`：保留历史微信体验版40000点/月和用户所述2026-12-31到期证据，补充2026-11-06官方规则核对、预算/套餐费/资源点口径、照片容量情景、当前代码成本来源和实测方法。历史证据不是账号当前套餐读回，不覆盖为普通3000点体验版。
- 官方价格表当前个人版19.9元/月为限时价、含40000点/月，只作为20元内候选；账号适用价格、续费及地域/计费版本未核实。免费体验发布后到期时间可能变化，普通体验续期不适用于微信体验版；**必须在发布前核对本账号，不能承诺发布后仍免费到12月31日。** 本轮没有查询私有账单或接受任何付费条款。
- 新增`docs/ops/capacity-policy-draft.md`：明确累计容量、日额度、环境总量、并发预占和文件确认回收后的退额；保留原1600像素/512KiB/单次9张约定。具体容量/日张数尚未决定或生效，不把50对估算场景当注册上限，不新增文字/日记条数限制。
- 新增`docs/ops/release-preparation.md`：简介、文字阶段功能/审核说明候选稿，真实数据处理盘点、退出/保留/删除边界及待补主体/联系渠道。不是已发布政策或合规结论；微信官方隐私说明页本轮未获取正文，不用第三方说明代替通过。正式类目/备案/隐私/审核要求以账号实际页面和可核对官方信息为准。
- 不擅自决定文字版先发布；不删除照片规划、不更改cloud-check入口/页面/配置。没有用户数据导出、到期只读、实时预算硬闸或已验证备份，不在发布材料中承诺；真实30天清理调度和照片文件回收仍未接入。
- 集中清单`docs/ops/acceptance-todo.md`新增I/J：将账号套餐/到期/分项成本、额度决策、主体/隐私/发布范围及真实验收统一后置。当前不要求用户立即操作、不重复六集合/索引/会话与已通过探针；后台操作偏好仍是先给准确完整步骤让用户执行。

### 当前状态、后续顺序与验证

- 实际项目仍`/Users/guan/Developer/wechatmini`，分支`codex/mvp-foundation`，无初始commit且大量untracked；不git add全部、不清理/重置、不commit/push。cloud/businessEnabled=true、依赖/权限/环境与现有业务实现保持。
- 本轮文档副本`/private/tmp/wechatmini-cost-release-20261106-zdpddroz`，baseline.json包含4份原文档及183份代码/测试基线；只精准写回6份文档，写前外部变化需比较。临时目录可能被清理，不能重放旧实现同步脚本。
- 最新实现结果仍为生命周期轮实际目录353项测试通过、typecheck/verify与18份API JS语法退出0，Node ExperimentalWarning保留。**本轮仅文档，不重跑、不宣称新的测试/云验收通过。** 本轮已复算4组容量公式、核对文件引用；6份文档精准同步后逐份读回哈希一致，183份代码/测试基线未变。同步记录`/private/tmp/wechatmini-cost-release-sync-record.json`。
- 下一步先复用集中清单的账号与非照片验收取得实际套餐/用量，再形成可审批的容量/日额度数字与最小代码方案；20元预算不代表数字已定。图片回调Issue #1744用户本轮确认仍无人回复，继续等人工，不重投、不猜SOURCE、不放宽invoke=false、不启付费日志。
- 若继续可独立的本地实现，应先明确范围；照片、真实清理调度、隐私/删除/导出流程和发布范围不能靠资料稿视为完成。用户未授权真实删除、支付、提审或发布，本轮无后台保存、消息、新聊天或自动任务。

---

## 以下为生命周期清理后的上一轮交接

## 下次续作入口（2026-11-06生命周期清理后）

**本节与最新源码优先，下面旧轮次的“清理未实现”“只写交接”“preview”等说法仅作历史。用户已确认最小方案并要求开始，本轮已完成内部清理模块；真实定时删除未授权、未接入、未启用。**

### 本轮实现与验证边界

- 新增`cloudfunctions/api/maintenance/cleanup.js`与`repository.js`，只导出内部服务，不改`api/index.js`、动作白名单或配置，没有客户端清理API、独立云函数或触发器。上传现有api不会自动清理，当前无需用户执行后台操作。
- 关闭空成员空间必须同时满足合法closedAt已满30×24小时、purgeAfter不早于closedAt+30天且到期；每批重新读取空间及记录归属、校验revision。每次最多5空间，每空间20条；中断后重新查询推进，失败回滚可重试，查空全部固定集合才删除space。
- 清理文字/贴纸日记、活动、待办、收藏、分类、纪念日及旧操作记录。邀请原哈希文档ID保留，仅收缩为revokedAt/tombstone，不保留旧空间或成员关联；**不要给invites防重放记录设置TTL或批量删除。** users、新空间、readiness及像素资源不动。
- 正式照片尚无文件模型；遇到非text/sticker日记会阻断该批并保留归属，前面已提交批次不回滚。本轮没有存储文件删除、孤儿文件扫描或真实定时调度，不得称为照片回收/远端清理已经完成。
- 新增19项自动化，独立只读评审无有依据P1/P2；副本及同步后实际目录全量**353项通过、0失败**，typecheck/verify与18份API JS语法退出0；12页面/4组件/6Tab图标，保留Node ExperimentalWarning。本地结果不证明云端行为。

### 位置、集中待办与下一步

- 实际项目仍为`/Users/guan/Developer/wechatmini`，分支`codex/mvp-foundation`，无初始commit、大量untracked；不git add全部、不清理/重置、不commit/push。cloud/businessEnabled=true及现有环境/权限/密钥保持。
- 新副本`/private/tmp/wechatmini-lifecycle-20261106-a18qdy5a`，当前源码基线`baseline.json`；方案`docs/superpowers/specs/2026-11-06-lifecycle-cleanup-design.md`、计划`docs/superpowers/plans/2026-11-06-lifecycle-cleanup.md`。不要重放旧副本同步脚本；临时文件可能被清理，源码以实际目录为准。
- 用户偏好不变：先实现功能，人工部署/后台/真机/双账号/视觉统一写`docs/ops/acceptance-todo.md`。A–G保留现有未验收项，H新增清理后续接入/索引/真实SDK与失败重试；说明`docs/ops/lifecycle-cleanup-runbook.md`。当前不用先做H节，更不为测试修改真实空间期限或直接删数据。
- 后续可继续容量/上传额度/费用策略和发布材料准备；涉及产品取舍先明确方案。清理真实入口/调度、照片文件归属/引用核对/回收重试均仍待后续任务，不自动启用删除。
- 图片Issue #1744本轮无新人工证据；不猜SOURCE、不重投、不放宽接收器invoke=false、不启付费日志。正式照片、真实审核回调/可信SOURCE、分享封面、原生分享、最新API部署与双账号/真机/视觉均不能宣称通过。既有会话恢复证据不推广到全部新增接口。
- 本轮无部署、后台操作、云端业务数据/文件删除、消息发送、新聊天或自动任务；开发者工具未编译。本轮本地自动化和评审是新证据，真实验证仍集中后置。

### 本轮实际目录验证记录

已按本轮新baseline精准同步11份文件，写回前全部236份基线文件一致，新增目标不存在冲突；逐份写回哈希一致。实际目录运行npm test：353通过、0失败；typecheck/verify及18份API JS语法退出0。日志`/private/tmp/wechatmini-lifecycle-actual-test.log`，同步记录`/private/tmp/wechatmini-lifecycle-sync-record.json`。之后仅补记文档，不另算测试轮次；保持原分支，无commit/push。当前无需用户操作，真实清理仍未接入或启用。

---

## 以下为内容分享后的上一轮交接

## 下次续作入口（2026-11-06最终交接）

**本轮到此收束，只写交接，不继续开发、部署、后台操作、发送消息或创建自动任务。以下当前入口与最新源码优先，下方旧轮次中的preview/未实现/先验收再继续等说法只作历史。**

### 已实现与尚未上线

- 已本地实现并同步实际项目：身份/双人空间/邀请与退出、空间资料/纪念日、分类/收藏/日历活动、共享待办、文字/贴纸共同日记、内容分享“发给TA”。
- 最新分享实现：新活动保存成功后可主动分享或返回；日记仅首次创建者且有可展示内容时提供入口，重进可恢复。通用文案/白名单空间封面，不带正文、活动详情或邀请token；独立接收页再次鉴权，不自动加入空间。
- 最新实际目录验证为**334项测试通过、0失败**，typecheck/verify及16份API JS语法退出0；12页面/4组件/6Tab图标，保留Node ExperimentalWarning。独立评审中“分享metadata拖住主loading”P2已修复并确认关闭。
- 新增活动/待办/文字日记/内容分享仍**未部署、未做本轮微信编译、原生分享、双账号/真机或视觉验收**；没有实际发送卡片。原空间会话成功属于此前真实证据，不能推广为最新全部API远端通过。邀请/内容分享的封面图片均不可宣称已正常。
- 本次写交接仅改本文件，未重跑实现测试；334是上一实施步骤实际项目执行的结果，不另算验证轮次。

### 下一步与统一待办

1. 用户偏好继续有效：**先实现功能；需要用户操作的部署、后台、真机、双账号和视觉测试统一写`docs/ops/acceptance-todo.md`，不反复要求用户先验收再做下个已授权模块。** 本地自动化、代码复核仍由助手完成。
2. 后续建议先做生命周期清理：最后一人退出只关闭空间并记录30天期限，真正到期删除数据/文件、引用核对与失败重试尚未实现。开始前核对当前`space.leave`和已批准生命周期规则，先形成最小清理方案及本地验证；写代码不等于授权启用真实定时删除。invites防重放记录不能当临时数据随意删。
3. 尚未完成：正式照片上传/压缩/审核状态与回收、图片真实回调/可信SOURCE、生命周期清理、容量/上传额度/费用策略与上线材料。图片Issue #1744本轮没有新人工核查证据；不猜SOURCE、不重投、不放宽接收器invoke=false、不启付费日志。不能用AI答疑或本地测试放行正式照片。
4. 集中待办A节列缺失集合/索引及一次部署最新api；B–G节分别留空间/邀请/资料/纪念日、活动、待办、日记、内容分享的人工验证。已有六集合、纪念日索引、密钥、权限和会话修复不重做，用户后来若已执行，以其最新结果为准。

### 实际工作位置与保护边界

- 实际项目`/Users/guan/Developer/wechatmini`，分支`codex/mvp-foundation`，本次读回仍无初始commit且大量untracked；聊天cwd不是项目，不迁目录、不git add全部、不清理/重置、不commit/push。
- 开发配置保持cloud/businessEnabled=true，仅表示开发联调；不擅自更换环境、密钥或权限，不索取OPENID/邀请token/签名密钥，不输出 access-bearing 日志。
- 代码以实际目录为准。最新副本`/private/tmp/wechatmini-content-share-20261106`，基线baseline.json；同步及检查日志`/private/tmp/wechatmini-content-share-actual-test.log`。临时文件可能被清理，不盲目重放旧同步脚本；需要写回时按本轮新基线逐份核对，外部变化先合并。
- 最新计划`docs/superpowers/plans/2026-11-06-content-share.md`；真实测试总入口`docs/ops/acceptance-todo.md`。旧文档中的entryOrder整页数组已由独立条目邻接顺序替代，旧day缺失createdBy时不猜首次创建者。

新聊天续作可说：**“读取/Users/guan/Developer/wechatmini/docs/HANDOFF.md，从内容分享334项通过后的生命周期清理继续。人工部署/真机/双账号验证先写集中待办，先实现功能；图片回调没有新人工证据时继续等待，不重做已有准备。”**

---

更新：2026-11-06，**内容分享“发给TA”已本地实现**。人工部署/原生微信分享/两真机/双账号验证继续集中`docs/ops/acceptance-todo.md`，不以未验收阻塞已授权本地实现。

## 当前断点：内容分享已实现，照片/清理/容量与发布准备仍待做

- 实际项目`/Users/guan/Developer/wechatmini`，分支`codex/mvp-foundation`，无初始commit、大量untracked；不commit/push、不清理、不git add全部。cloud与businessEnabled=true维持，最新api/前端尚未实际部署编译。
- 新增share.prepare/resolve只读接口：固定kind及空间/目标字段、当前成员与对象隔离、独立两次事务再读；元数据只返回分享资格、目标ID和白名单封面，不返回空间名/正文/活动详情/私有身份。接收解析只返回已授权内容路由键。
- 日记首个头创建时保存私有createdBy，首创建者且非空才显示主动分享入口；重进可恢复资格，另一成员可接收不能取得发送入口。旧头无createdBy时不根据当前条目猜原创建者，不做无证据回填。删空不放行，补写后仍保留原创建者。
- 日历新建活动确认保存后留在成功操作区，可发给TA/继续编辑/返回日历；同一已返回ID用于后续修改，编辑既有活动保存仍沿用返回。未保存草稿、结果不确定、隐藏/切空间禁用分享；元数据失败可重试，不重复创建活动。
- 分享卡片仅通用标题及空间白名单像素封面，query只有spaceId/kind/opaque target ID，没有正文/日期/邀请token；onShareAppMessage任何分支都返回安全卡片或通用入口fallback，避免平台默认截图。
- 新增`pages/shared-content`中性接收页（现在12页面），先刷新当前会话确认目标空间，再后端resolve后跳已有活动/日记页；卡片不授予权限、不自动加入、不调用space.accept。错误/失效/非成员只留通用界面，隐藏迟到不跳页。
- 修复独立复核P2：正文读取完成立刻结束主loading，再准备分享元数据，慢/失败不禁用原日记编辑；deferred先红后绿，独立复核关闭。分享本身从未自动发送，无弹窗催发，无短信/自动通知。

## 验证与集中待办

- 副本`/private/tmp/wechatmini-content-share-20261106`，baseline.json；计划`docs/superpowers/plans/2026-11-06-content-share.md`。全量334项通过0失败，typecheck/verify与16份API JS语法退出0；12页面/4组件/6Tab图标，保留Node ExperimentalWarning。实际目录同步后检查由脚本补记。
- 后端和前端独立只读复核无剩余有依据P1/P2；身份/creator/legacy/空页、通用卡片、生命周期/保存确认/接收权限及分享慢接口边界已覆盖。分享API6项、前端11项；不是原生微信分享证明。
- 集中待办新增G节：最新api部署/前端编译、卡片/封面/原生菜单/取消重分享、创建者/非成员/退出与伪造目标、默认截图隔离、分享失败不阻塞编辑、邀请回归。此前五个待补集合及索引仍按A节，不重复已建内容。本次分享无新增集合/索引。
- 本轮没有部署/后台/真实业务数据写入、密钥权限变更、实际发送卡片/消息、操作原生分享面板、新聊天或定时任务。模拟器/真机/两账号/微信编译和分享封面均未验收；既有邀请破图不能写为已解决。
- 后续可独立做生命周期清理（最后一人退出关闭满30天数据/文件回收及失败重试）、容量/额度/费用和发布准备；图片Issue #1744仍无本轮新人工证据，不能猜SOURCE、重投、放宽invoke=false或启付费日志。


### 本轮实际目录验证记录

已按本轮baseline哈希精准同步22份文件并逐份读回一致；实际目录npm test 334通过、0失败，typecheck/verify及16份API JS语法均退出0。日志`/private/tmp/wechatmini-content-share-actual-test.log`。独立只读评审无有依据P1/P2；Node ExperimentalWarning保留。之后只补记文档，不另算测试轮次；真实部署/人工验证仍待集中清单执行。


---

## 以下为文字日记云接入的上一轮交接

更新：2026-11-06，**文字共同日记云接入本地实现完成**。用户要求逐模块实现功能，人工部署/真机/双账号/视觉验证统一放`docs/ops/acceptance-todo.md`，不要求先做待办再继续。

## 当前断点：文字/贴纸已实现，照片与手动分享等未实现

- 实际项目`/Users/guan/Developer/wechatmini`，分支`codex/mvp-foundation`，无初始commit、大量untracked，未commit/push。cloud/businessEnabled=true维持原开发联调，不代表最新api已部署。
- 新增`diary.list/month/add/update/delete`：每天唯一头`hash(spaceId,date)`、独立正文/贴纸条目、可信作者身份及canEdit，只有作者可改删；文字最多2000 Unicode字符、6款固定贴纸、scene4审核及失败终态。客户端不能指定身份，API不返回私有ownerId。
- 新集合`diaries`存head/tail/count/day revision和公开作者计数，`diary_entries`独立正文/内容version与内部prev/next。中间插入/删除以事务改邻接指针，不改邻居正文版本；同锚点并发按提交顺序保留。不存整页entryOrder数组，不新增任意每天条数上限。
- 日列表每页最多20条读链，游标绑定空间/日期/日revision；读取快照后另开事务再鉴权并检查日revision，修复退出交错时返回旧快照正文的P2。月摘要按spaceId/date/_id有界分页，空头保留revision但不记标记；摘要为条数/作者通用说明，不扫描整页摘首段文字。
- 日记页保留像素UI，接入文字/贴纸增改删与指定位置插入；真实作者头像只用白名单asset，readonly按服务端canEdit。草稿按空间/日期/新文字/新贴纸/条目分槽，保留编辑version、锚点及不确定原payload/requestId。隐藏迟到不确认；明确载入最新失败不重开旧基线；权限撤销/切空间清掉旧私密视图。
- 缺失待编辑记录返回CONFLICT而非FORBIDDEN，修复同账号另一端删除目标导致有效空间及全部草稿被清空的P2。孤立草稿可由用户明确另存新段，保留内容、清零旧ID/version，已有新段草稿不会被覆盖；不会自动复活删除记录。
- 首页真实日记摘要/条数/标记及入口已接入，与活动/待办独立加载/失败；空日期可进入创建。照片仍准备中，未新增手动内容分享/自动消息/清理定时任务。

## 验证与后续操作

- 副本`/private/tmp/wechatmini-diary-cloud-20261106`，基线baseline.json，实施计划`docs/superpowers/plans/2026-11-06-diary-cloud.md`。全量317项通过0失败，typecheck/verify与15份API JS语法退出0，静态11页/4组件/6Tab图标；保留Node ExperimentalWarning。实际目录验证由同步脚本运行后补记。
- 独立只读复核确认上述快照/权限误判P2修复关闭；后端/前端26项最新回归通过，额外30轮链指针混合竞争及30日月摘要分页未见有依据问题。真实SDK事务耗时仍未验证，不把替身等同云平台通过。
- 集中待办新增F节文字日记人工验收；用户之后只补缺失集合`collections/events/todos/diaries/diary_entries`及列明索引，部署最新api一次即可包含所有新模块。保留已有六集合/纪念日索引/密钥/权限与接收器invoke=false，不重建空间，不开启付费日志。
- 本轮未部署、建集合/索引、改密钥/权限、写真实云数据、操作开发者工具/后台、发消息/新聊天/自动任务；微信编译/视觉/原生面板/两真机/双账号/云耗时/索引/成本未验收，全部待办。
- 下一步按用户明确指令继续。照片Issue #1744没有本轮人工新证据；不重投、不猜SOURCE、不放宽invoke=false。可独立实现的后续项包括通用手动内容分享与生命周期清理；照片须真实审核/可信回调证据，不能靠本地代码或AI回复放行。


### 本轮实际目录验证记录

已按本轮baseline哈希精准同步21份文件并逐份读回一致；实际目录npm test 317通过、0失败，typecheck/verify及15份API JS语法均退出0。日志`/private/tmp/wechatmini-diary-actual-test.log`。独立只读评审无有依据P1/P2；Node ExperimentalWarning保留。之后只补记文档，不另算测试轮次；真实部署/人工验证仍待集中清单执行。


---

## 以下为待办云接入的上一轮交接

更新：2026-11-05，**待办云接入本地实现完成**。用户最新明确：“下一步继续，需要测试的都写待办，你先实现功能。” 人工部署/真机/双账号/视觉验收统一记入`docs/ops/acceptance-todo.md`，不再以未验收为由阻塞已授权的下一模块本地实现。

## 当前断点：待办已实现，真实测试集中后置

- 实际项目`/Users/guan/Developer/wechatmini`，分支`codex/mvp-foundation`，无初始commit、大量untracked；不git add全部、不清理、不commit/push。前端维持cloud、businessEnabled=true，不代表新api已经部署。
- 本轮新增`todo.list/save/complete/delete`，复用固定API白名单、可信微信身份、事务成员鉴权/space.revision、版本、摘要幂等和审核失败终态。新增`todos`集合，按spaceId/date/_id有界分页；列表包含完成项，月标记只计未完成。
- 完成操作传明确boolean，只改完成值、不重新审核既有文字；编辑文字保留原日期、完成状态与expectedVersion，服务端拒绝把已有待办移到其他日期。不自动反转、不静默覆盖对方版本。
- 日历原待办面板已接云端新增/编辑/删除/勾选、重进刷新与月标记；空间内存草稿捕获打开日期和编辑基线。不确定保存冻结原文字/payload/requestId，完成/删除有原请求重试入口；隐藏迟到不确认、不清草稿，权限失败/切空间清掉旧私密视图。原预览保持独立。
- 活动与待办独立加载/失败显示，部分接口失败不冒充空列表或拖掉另一模块；共同日记仍准备中。
- 下一既定模块是**文字共同日记云接入**（作者权限、每天一页、贴纸有序插入）；照片/回调仍未放行。继续时先看当前源码与本段，不机械要求用户先做集中测试，也不擅自进入后台。

## 集中待办与验证边界

- 新统一清单：`docs/ops/acceptance-todo.md`，含既有空间/邀请/资料/纪念日、收藏/活动及本轮待办的所有未执行人工验证；现有分享封面破图、两真机/双账号、退出隔离、平台图片回调均保持未勾选。
- 用户之后只需补缺失的`collections/events/todos`集合及相应索引，部署最新api一次即可包含活动与待办；保留已有六集合、纪念日索引、环境变量、完整权限及接收器invoke=false。具体准确入口/字段/索引见集中清单，不重做已完成准备。
- 本轮未部署、未建集合/索引、未改密钥权限、未写真实云数据、未操作开发者工具/后台、未发平台消息/新聊天/自动任务；不声称云端、微信编译、真机或视觉通过。
- 新副本`/private/tmp/wechatmini-todos-cloud-20261105`，基线`baseline.json`；从最新实际目录复制，不重放活动旧副本。实现计划`docs/superpowers/plans/2026-11-05-todos-cloud.md`。
- 独立只读评审待办API/页面/预览29项通过，完成与编辑同版本并发额外30轮均一成功一CONFLICT，无依据P1/P2。副本全量291通过、0失败，typecheck/verify及13份API JS语法退出0，保留Node ExperimentalWarning；实际目录同步后结果由同步脚本运行检查后补记，不把副本结果当远端通过。


### 本轮实际目录验证记录

已按本轮baseline哈希精准同步16份文件并逐份读回一致；实际目录npm test 291通过、0失败，typecheck/verify及13份API JS语法均退出0。日志`/private/tmp/wechatmini-todos-actual-test.log`。独立只读评审无有依据P1/P2；Node ExperimentalWarning保留。之后只补记文档，不另算测试轮次；真实部署/人工验证仍待集中清单执行。


---

## 以下为活动云接入的上一轮交接

更新：2026-11-05，收藏/日历活动云接入本地交付。**以本节、当前源码为最新断点。用户明确“先开始下一个功能，复核之后来”，因此原有无照片模块真实验收后置，不作为继续本地开发的前置。**

## 当前接续入口（本轮）

- 实际项目仍为`/Users/guan/Developer/wechatmini`，分支`codex/mvp-foundation`；无初始提交、大量untracked，未commit/push。runtime保持cloud、businessEnabled=true；不是新增切换，也不表示新接口已部署。
- 新增分类/收藏/日历活动云API与前端接入：分类增改删及数量、收藏增改删/分类移动、收藏重复安排多日期、独立日历快照、直接新增/编辑/改期/删除日历活动、当月活动与日期标记。保留既有像素布局和独立预览分支，不迁移预览内容。
- 收藏删除不删已有安排；活动修改不回写收藏。分类非空禁止删除，计数与收藏移动同事务；写入沿用当前成员鉴权、space revision、版本与摘要幂等。分类名称映射用哈希键，已有两预置分类惰性兼容，无需重建空间。
- 列表20条分页，服务端取21；活动按date/_id seek匹配索引，分类/收藏按_id。后页网络失败原页重试，revision变化重启读取。同月选日复用已读活动，重进/下拉刷新重新读取。
- 编辑草稿、expectedVersion和不确定原payload/requestId按空间保留；显式放弃才加载新基线；结果不确定时冻结输入，原请求重试。隐藏后不跳转/不ack，切空间/权限失败清理。分类弹窗失败也可“重试上次分类修改”，重进恢复。
- 独立复核发现“旧审核仍在途→重试报审核不可用→换requestId→两次成功”重复创建风险，已通过服务端operations错误终态事务栅栏修复。成功先提交回放成功，失败先提交阻止迟到成功；unavailable/reject两种均有定序回归。分类__proto__重名缺口也先红后绿修复。
- 日历只开放活动云读写；待办、日记仍明确准备中。活动加载失败不隐藏已读到的真实空间/纪念日，不将失败说成活动为空。手动活动分享、照片、生命周期清理未在本轮实现。

## 验证与未执行项

- 新副本`/private/tmp/wechatmini-activities-cloud-20261105`，基线`baseline.json`；不使用旧副本覆盖项目。本轮全量271项通过、0失败，typecheck/verify/API新增与接线JS语法退出0；静态11页面/4组件/6Tab图标，保留Node ExperimentalWarning。实际目录同步后再次执行同样检查，271通过、0失败，typecheck/verify及13份API JS语法均退出0。
- 独立只读复核：后端权限/竞争/计数/分页/固定SDK查询与事务用法、前端基线/隐藏/权限清理均复核；原P2修复已确认两种提交顺序，不声称云端通过。最后分类失败草稿补充及刷新期间busy卡死P2均已先红后绿修正，独立复核确认关闭。
- **没有部署api、创建新集合/索引、改密钥或权限、写真实云业务数据、操作开发者工具/后台、发平台消息或新建聊天/定时任务。** 本轮未验证微信编译、原生选择器、视觉、真机/双账号、远端索引与持久化。
- 待用户之后按`docs/ops/activities-cloud-runbook.md`执行：补`collections/events`两个集合（客户端禁读写）、categories/collections的spaceId/_id组合索引、events的spaceId/date/_id组合索引，再右键api“上传并部署：云端安装依赖（不上传node_modules）”。不重做已有六集合、纪念日索引、环境变量、权限和会话修复。
- 原空间/邀请/资料/纪念日真实验收仍待用户，按上一轮交接及nonphoto runbook后半执行，单按钮流程优先。图片Issue #1744没有本轮新人工回复证据，继续等待；不重投、不猜SOURCE、不放宽invoke=false、不启付费日志。
- 下一步先等待用户反馈或明确指令，不自行部署、串做待办或文字日记。实现计划：`docs/superpowers/plans/2026-11-05-activities-cloud.md`；用户之后可集中验收，不再要求其先复核才能继续已授权本地工作。


### 本轮实际目录同步收束

已按本轮baseline哈希核对并精准同步30份变更，逐份读回哈希一致；实际目录测试日志`/private/tmp/wechatmini-activities-actual-test.log`记录271项通过、0失败，typecheck/verify与13份API JS语法退出0。独立复核指出的审核交错终态与分类刷新busy问题均修正并确认关闭。此后仅补记交接文档，不另算测试轮次。新部署与真实验收仍待用户之后执行。

---

## 以下为上一轮交接（邀请单按钮后的历史断点）

更新：2026-11-05，本轮最终收束。**以本节、当前源码及明确标注的真实证据为准。下方历史中的preview、238测试、待后台准备等状态已经过时，不据此重复操作。**

## 下次续作入口

**开发环境准备与云模式切换已完成；首次会话加载故障已定位并修复，真实云端session.get成功。“生成新的邀请/分享邀请”已合为“邀请另一半”，实际目录验证及模拟器编译/单按钮展示已完成。下一步是现有空间的真实功能验收，不是重新建集合、部署同版api、配密钥或切开关。**

用户本轮只要求写交接；到此收束，不自动开启新模块、后台操作、定时任务或新聊天。

### 当前配置与代码

- 实际项目：`/Users/guan/Developer/wechatmini`；分支`codex/mvp-foundation`，仍无初始提交、大量untracked；未commit/push。聊天cwd不是实际项目，不迁项目、不git add全部、不清理重置。
- 前端当前`miniprogram/config/runtime.ts`：`mode='cloud'`、环境`wechatmini-dev-d7gwuxyqt2ff2e0a2`；`miniprogram/config/business.ts`：`businessEnabled=true`。这表示开发联调启用，不等于完整云能力或公开发布验收通过。图片相关Task0结论仍未放行，不用该结论阻止无照片模块联调。
- 空间、资料、纪念日云API及相应页面已接入；活动/待办/日记云业务仍准备中，云模式不回退预览示例。不要把它们的现有本地预览误当真实持久化。

### 已完成的开发环境准备与证据级别

| 项目 | 本轮证据与边界 |
| --- | --- |
| 六业务集合 | 用户反馈已创建`users/spaces/invites/categories/operations/anniversaries`，创建时选“所有用户不可读写”；未逐集合独立读回权限，不写成已逐项截图核验 |
| 纪念日索引 | 用户截图确认`anniversaries`同一非唯一组合索引中依次为`spaceId↑/order↑/_id↑`；名称`anniversary_space_order_id`。此前单字段误建导致同名冲突，不再要求重建正确组合索引 |
| api部署 | 用户多次明确已按`api`文件夹右键“上传并部署：云端安装依赖（不上传node_modules）”执行；修复后的真实会话调用成功。工具顶部“上传”属于小程序代码上传，不能据该提示否认用户已经部署api |
| 环境变量 | 用户反馈已添加`ALLOWED_APP_ID=wx7f02dd2e11a071cb`、`BUSINESS_ENABLED=true`、私密`INVITE_TOKEN_KEY`。助手未读取密钥，不索要或截图明文；云端会话成功不单独证明邀请签名及全部配置验收 |
| 云函数权限 | 用户完整截图为通配`auth != null && auth.loginType != 'ANONYMOUS'`，接收器精确`invoke:false`；现有通配已覆盖api，未新增或放宽规则 |
| 会话与页面恢复 | 真实session.get返回`ok=true/hasUser=true/hasSpace=false`；助手点击“我们”重试后出现“还没有双人空间，请先创建或加入” |
| 后续现有空间读取 | 用户之后自行操作；助手在本轮重新编译后，实际首页读到空间名“测试文案”，并进入该空间管理页看到“邀请另一半”。只能确认现有空间可重新读取及页面展示，未全程观察创建/资料保存，不写成相关流程全验收 |

### 首次云端加载故障：已确认根因与修复

- 原页面只显示“请检查名称和封面”，实际为session.get返回`INVALID_INPUT`，并非用户填错名称或封面。
- 最初只兼容`userInfo`后仍失败；助手曾在没有足够依据时怀疑用户未部署，并多次要求重复操作，用户明确不接受这种猜测。后续先取实际响应，不再把本地测试通过当作云端修好。
- 添加有界诊断后，真实云端返回：`revision=entry-v2`、`stage=envelope`、`unexpectedKeys=[tcbContext]`。这同时证明诊断版本已生效，根因为平台附加`tcbContext`被入口顶层白名单误拒绝。
- `cloudfunctions/api/handler.js`现允许`userInfo/tcbContext`附加字段，但不使用其中身份；鉴权仍只来自`cloud.getWXContext()`，任意其他顶层字段及非法payload继续拒绝。`tests/api/entry.test.cjs`覆盖兼容、伪造身份不生效与有界诊断；不返回字段值/原始身份/密钥。
- 用户已部署最终修复，助手实调确认会话成功、页面恢复。该故障不用再次部署同一版本、改权限或让用户反复截图复现。

### 单按钮邀请：本轮交付

- 用户确认将两步合成一个**“邀请另一半”**按钮，不显示“生成新的邀请/分享邀请”。进入管理页自动准备邀请，准备时按钮loading/disabled，就绪后由用户点击原生share按钮打开分享。
- 同一空间有效邀请缓存在本次JS进程的`spaceCache[spaceId].invitation`，取消分享、隐藏/重进及重新打开页面复用，不因每次点击使已发卡片失效。过期才重建；退出/切换空间沿用既有缓存清理。不新增更换邀请入口，不承诺重启后仍保留token缓存。
- 准备失败显示错误并用同一按钮重试；不确定结果沿用原requestId。隐藏后的成功响应只允许写仍匹配当前身份上下文/空间的缓存，不改隐藏页面。
- 若邀请恰在点击分享时过期，异步刷新；失败或平台未及时采用异步结果时只回退不含token的通用邀请入口，不生成可加入的伪邀请。这种极端时序及原生分享面板仍需真机验证，不能把VM用例当作真实分享证明。
- 通用标题及白名单像素封面保留，邀请接收方仍须明确确认加入。模拟器“虚拟好友”是模拟对象；此前封面出现破图，虽路径对应PNG存在，**图片展示问题未确认解决**，不能承诺线上正常。
- 只改前端页面与相关回归；本次单按钮变更无需重新部署api。修改：`miniprogram/pages/space-settings/index.ts/.wxml`、`tests/space/frontend.test.cjs`、`tests/anniversary/frontend.test.cjs`。计划：`docs/superpowers/plans/2026-11-05-single-invite.md`。

### 本轮验证与边界

- 实际项目同步后：`npm test` **243通过、0失败**；`npm run typecheck`、`npm run verify`退出0，静态11页面/4组件/6Tab图标。仍有Node类型擦除ExperimentalWarning。
- 新增/调整用例先复现失败再实现通过：首屏准备、取消/隐藏/重进复用、过期更新、网络失败不可分享有效邀请、无token回退、原请求身份保留；原有隐藏响应/切空间/版本冲突回归保留。旧资料测试改为明确区分space.invite与space.update，未弱化版本断言。
- 助手已在开发者工具重新编译、进入“我们→双人空间管理”，实际看到一个“邀请另一半”按钮及新说明；当时调试器Errors=0、Warnings=5，不宣称零告警。
- 此次写交接只改文档，**没有重新执行实现测试**。243是上一步同步后实际验证结果，不另算测试轮次。未做本轮独立子代理评审，不写成独立评审全部结案。
- 未完成：两账号/两台真机、真实邀请接收并确认加入、取消后再次分享同卡片、纪念日真实增改删/重启后读取/另一端同步、分享封面图片、权限隔离/退出及完整视觉验收。空间管理页仍是功能页布局，用户指出简陋，尚未重做视觉。

### 接续顺序

1. 图片Issue #1744仍无人工回复（用户本轮再次确认）。下次可简短询问是否有新人工回复；没有则继续无照片功能，不重投图片、不启用付费日志、不猜SOURCE、不放宽接收器invoke=false。
2. 先读取当前源码及用户最新操作结果；已有环境准备、会话修复和单按钮实现不要重做。用户可能已创建/编辑测试空间，先读当前会话，不重复新建或清空数据。
3. 按`docs/ops/nonphoto-dev-runbook.md`第5–6节验收现有空间资料/纪念日、重进/重启与双账号；其中旧“生成再分享”的按钮说明已被本交接单按钮流程替代。分享图片破图单独诊断，不把“虚拟好友”模拟面板当线上展示证据。
4. 仅无照片模块真实验收完成后，再按既定顺序推进收藏/活动/待办和日记。不因本轮会话成功宣称后端/MVP/发布条件完整通过。

### 必须保留的协作与实现约束

- 用户非常在意token和操作成本：后台/开发者工具繁琐操作给完整准确步骤由用户做；先依据实际界面确认按钮名称，不猜“函数配置”等不存在入口。需要排查时先读真实诊断，别无依据要求重部署。用户已确认做过的操作不再反问或否认。
- 后续真要部署，具体入口为编辑器右键`cloudfunctions/api`→“上传并部署：云端安装依赖（不上传node_modules）”；配置入口为云函数列表api行“版本与配置”→$LATEST行“配置”。权限是独立“云函数权限”页，保留完整现有规则。无改动不重部署。
- 不索要AppSecret、OPENID、邀请签名密钥或邀请token明文；不默认接受付费条款，不自动发平台跟帖、消息、新聊天或自动任务。
- 不确定保存/删除保留完整原payload/requestId；取消本地重试不等于服务端确定失败。编辑基线版本/排序不能在刷新后悄悄更新覆盖对方。分页仍20条，21/41本地已覆盖，不用大量真实审核请求重复验证。
- invites失效hash兼作防重放凭据，不随意删。最后一人退出仅关闭并设置30天期限，真正定时清理未实现；不要把退出当作测试数据已回收。
- 像素UI保留，页面视觉由用户验收。不扩范围优化无关模块、不commit/push。

### 临时文件

- 最新前端副本：`/private/tmp/wechatmini-single-invite-20261105`；基线：其中`baseline-single-invite.json`。实际目录已精准同步，不盲目重放旧副本覆盖后续编辑。
- 实际验证日志：`/private/tmp/wechatmini-single-invite-actual-test.log`；修复副本：`/private/tmp/wechatmini-entry-fix-20261105`、`/private/tmp/wechatmini-entry-diagnostic-20261105`、`/private/tmp/wechatmini-tcbcontext-fix-20261105`。临时文件可能被清理，以实际项目及本交接为准。

新聊天续作可说：**“读取/Users/guan/Developer/wechatmini/docs/HANDOFF.md，从云模式单按钮邀请后的真实无照片模块验收继续。后台准备和tcbContext加载故障已处理，不重做；图片仍无人工回复。”**

---

## 以下为历史记录（配置与断点以顶部为准）

## 2026-11-05 当前任务：无照片模块先行

用户确认官方仍无人工回复，并明确要求“把能做的先做了”。**实施顺序已调整：图片回调未通过不再阻止空间、资料、纪念日的开发与单独开发环境联调；不得再机械要求全部Task0通过才能验证这些无照片功能。** 图片/整体云能力/公开发布仍各自待验，canStartCloudBusiness=false不代表本模块被禁止单独验收。

- 本轮新增纪念日anniversary.list/save/delete：真实空间鉴权、文字审核scene4、字段/公历日期校验、版本冲突、事务内与退出共用revision、摘要幂等、有界20条分页及游标一致性。完整保留名称/日期/备注/像素封面/色调，资料更新沿用space.update。
- 云模式“我们”接入真实成员、空间资料与纪念日管理；首页接入真实空间资料与完整纪念日轮播。21/41条不能被首20条截断，后续页失败可重试。预览分支保留；云模式不回退示例。
- 活动/待办/日记的云API仍未接入，首页云模式明确显示准备中，相关写入口不触发预览或伪造保存。本轮不宣称日历当天云视图已完成。
- 修复重试边界：已提交保存先鉴权并读取幂等结果，不因重试时审核故障误报未保存；保留原请求身份/版本，已删条目不复活。编辑开始时保留版本，后台刷新不悄悄用新版本覆盖对方修改。
- **接下来的实际动作：用户按docs/ops/nonphoto-dev-runbook.md第1–4节完成开发环境准备（六业务集合及客户端拒绝、纪念日组合索引、api部署/环境变量/调用权限），再回报完成；助手随后精准切换本地开发联调配置并验证，再由用户做第5节双账号/重进持久化检查。** 不是等图片人工回复，也不需要本轮重发图。
- 默认runtime.mode=preview、businessEnabled=false仍保留，api服务端BUSINESS_ENABLED默认关闭；本轮助手没有实际部署、创建集合、配置密钥或发起云业务请求。暂不自动改变模式是为了先完成可运行的后台准备，不是把图片回调当强制前置。本轮用户无需提供AppSecret、OPENID或邀请签名密钥。
- INVITE_TOKEN_KEY由用户在云端私密配置，保持已有值或自行生成，不发送给助手。回调接收器精确invoke=false、消息推送与付费日志均不改。图片Issue #1744继续等待人工；用户2026-11-05明确尚无人工回复。
- 本轮32份文件已同步实际项目并逐份哈希一致；副本及同步后实际目录均238项通过、0失败，typecheck/verify/api语法检查退出0，静态11页面/4组件/6Tab图标，保留Node实验性警告。独立评审发现的后端重试/前端编辑基线问题均已修正；最后取消重试P2修正后，子代理额度耗尽，主助手接手复现和全量验证，不能声称最后一处已获独立再次复核。详情见执行计划docs/superpowers/plans/2026-11-05-anniversary-profile.md末尾；真实部署/双账号/真机/分享仍待用户执行，不从VM或SDK替身推断远端已通过。
- 当前副本/private/tmp/wechatmini-anniversary-20261105，基线/private/tmp/wechatmini-anniversary-baseline-20261105.json。只用本次清单/哈希同步，不重放旧副本覆盖最新文件，不commit/push。

## 2026-11-04 社区AI回复：待人工核查

用户在本聊天粘贴了[Issue #1744](https://cnb.cool/tencent/cloud/cloudbase/community/-/issues/1744)的社区答疑Agent回复，并说明是AI回复。以下依据用户提供的正文整理，助手未独立读取网页回复或内部状态。

- **尚无人工核查结果**：答疑Agent表示其无法查询网关/投递日志，已发出待人工信号，建议保持帖子开启；现有traceId、时间、环境及函数信息完整，无需补充。这不证明内部人员已经接手，也不证明审核完成或投递成功。
- 问题1、2仍待人工按traceId `6ae93e06-62352252-21071620`核查：微信侧是否产生审核结果及wxa_media_check事件、环境网关是否收到、路由是否投递、函数是否执行及结果/时间。
- 关于invoke=false：AI根据CloudBase访问控制文档判断“不应影响平台消息推送”，但明确具体通道待内部确认。保留原精确invoke=false；不能将这条AI判断记成该trace的实测结论。
- 关于SOURCE：AI没有提供已验证的官方枚举，只建议以实际运行时观察为准。SOURCE仍未知，不猜wx_trigger、不新增经验白名单，mediaSourceConfirmed=false、mediaPassed=false保持。
- AI提及同类帖子[#1271](https://cnb.cool/tencent/cloud/cloudbase/community/-/issues/1271)和[#1587](https://cnb.cool/tencent/cloud/cloudbase/community/-/issues/1587)。其称前者无最终结论，后者有楼主转述的工单证词；助手未独立核实，均只作线索，不能据此断言微信侧故障或本环境从未被调用。
- AI建议临时改绑纯日志函数、开启日志后重发图片，以及另提腾讯云工单。本轮**暂不执行**这些建议：保持现有路由与客户端隔离，不默认接受日志付费模式/条款，不打印完整getWXContext或原始event，不重发合成图。先等待人工提供已有trace的投递/执行证据；若要求复测，再明确旧trace无法核查原因及最小复测步骤。
- 助手已在聊天给出可复制的跟帖文字，请人工优先核查现有trace和可信SOURCE约定；**未替用户发送，也未确认用户已跟帖或另提工单**。
- 本轮仅更新交接，不操作后台、不改代码/配置、不重跑实现测试，不新增部署或验收结论。空间模块193项本地通过仍为上轮结果，真实双人/云端验收仍待前置通过。

## 2026-11-03 身份与双人空间：本地实现范围

用户已明确批准：在Task0云前置未齐时，先完成本模块代码与本地测试，**不部署、不写真实业务数据、不切换预览模式**。此授权覆盖本地实现，不等于放行云端业务。

- 新增独立cloudfunctions/api：可信微信会话、创建空间、空间资料更新、生成邀请、明确确认加入、退出；最多两名成员、单一当前空间、版本/幂等/事务权限校验。
- 邀请24小时有效，HMAC派生token仅返回邀请方；数据库与operations不保存明文token。新邀请、成功加入和退出使原邀请失效；曾配对旧空间不能再邀请新人。invites失效hash记录作为防重放凭据保留，不能随operations过期一起清除。
- 最后一人退出只写closed/closedAt/purgeAfter（30天），真正定时删除数据和文件仍是后续任务。本轮不实现日记等业务API，写入与退出竞争用空间资料更新验证。
- 新增services/api.ts、session.ts与onboarding/invite/space-settings三页；“我们”增加独立双人空间管理入口。邀请打开不自动加入，需确认；分享卡片使用固定通用文案及白名单像素封面。
- 退出结果丢失通过session.get确认；无法确认时保留未知状态。旧空间请求/迟到响应不清空新空间。业务会话和按空间缓存独立于现有previewStore及其草稿，不迁移预览内容。
- 默认前端businessEnabled=false且runtime.mode=preview；服务端仅BUSINESS_ENABLED精确true才允许业务，另需ALLOWED_APP_ID与至少32字节INVITE_TOKEN_KEY。密钥未生成/配置，函数未部署，集合未创建。
- 当前页面在预览下显示“双人空间还在准备中”，不发业务云请求；这不是双账号真实联通。其余活动/日记等仍是本次运行内存预览。
- 执行计划docs/superpowers/plans/2026-11-03-space-local.md，后续验收说明docs/ops/space-local-runbook.md。图片回调Issue #1744已有社区AI回复，仍等待人工核查，下次继续先提醒用户提供人工回复。
- 本轮副本全量193测试通过、0失败，typecheck/verify及api全部JS语法退出0，静态覆盖11页面/4组件/6Tab图标；独立最终复核46项相关测试通过，4项P2已修正，无剩余重要问题。仍有Node实验性警告。实际目录同步后复核另见执行计划末尾；开发者工具编译、视觉、微信分享实效、云端Node16及两账号并发均未执行。
- 当前副本/private/tmp/wechatmini-space-20261103，基线/private/tmp/wechatmini-space-baseline-20261103.json；精准同步清单与结果见本轮同步记录，不重放旧同步脚本。

## 下次继续时先提醒用户（2026-11-05更新）

用户已提交平台排查问题：[https://cnb.cool/tencent/cloud/cloudbase/community/-/issues/1744](https://cnb.cool/tencent/cloud/cloudbase/community/-/issues/1744)（Issue #1744）。提交状态为用户确认；2026-11-04用户提供社区AI回复正文，内容见顶部。尚无人工核查结果，不把AI答疑记成平台投递证据。

**下次读取本交接并继续项目时，先提醒：“云开发回调问题已有AI答疑，人工有新的核查回复了吗？请把人工回复内容或截图发给我。”** 若尚无人工核查回复，仅图片验收保留等待状态；无照片模块按顶部步骤继续，不重复提交合成图、不重跑已通过检查、不默认开启付费日志或修改invoke=false。该提醒在助手继续项目时执行，不代表打开项目即有系统弹窗；未创建定时自动任务。

- [x] 用户提交平台咨询，Issue #1744。
- [x] 用户提供社区AI回复（2026-11-04）；仅转待人工与初步判断，不代表真实回调通过。
- [ ] 用户提供人工核查回复；核对审核结果、投递目标、调用/执行证据、invoke=false适用范围与可信SOURCE依据。
- [ ] 根据回复定位问题并决定最小修改；有依据后再做一次受控复测与资源回收。
- [ ] 真实回调关联及来源锁定通过后，更新Task0放行结论；当前仍未通过。

功能剩余清单见docs/ops/implementation-progress.md顶部“当前待办与尚未完成的功能”。

## 当前断点与下一步

**图片验收断点（2026-11-05仍未更新，非无照片模块阻塞）：Issue #1744已有社区AI答疑，仍等待人工核查现有trace；固定图接口受理已确认；真实回调与来源仍未确认。旧过期探针已实际回收，新单次探针已等过30分钟窗口，并于10:26到期后实际回收，恢复查询为空。日志服务未开启、invoke=false保留，不得标完整通过。**

1. 原客户端隔离证据保留：docs/ops/evidence/2026-11-02-callback-isolation-passed.png。-1单独不代表权限拒绝，严格分类逻辑未放宽。
2. 新执行计划：docs/superpowers/plans/2026-11-02-media-async.md；完整后台步骤：docs/ops/media-async-runbook.md。用户已批准的总体设计仍为2026-11-02-media-callback-probe-design.md，不需要重问范围。
3. 两函数部署、event/wxa_media_check路由启用及精确invoke=false规则已于2026-11-03读回，详见末尾复测记录；不再要求重复部署或配置。当前等待Issue #1744人工核查回复；AI答疑不构成实际单trace投递/执行证据。
4. readiness新增mediaStart/mediaQuery/mediaFinish。固定512KiB JPEG哈希白名单、服务端上传与读回、临时取址后mediaCheckAsync(version2/mediaType2/scene4)。受理立即返回，提交丢失不自动重试；页面进入时只恢复查询。
5. readiness_probes固定media-active文档保留一份在途开发探针，随机probeId为代次，ownerKey为SHA256身份。事务防止并发重复提交；其他身份不能读取／覆盖，过期不自动释放占位。此为验收探针限制，不是正式照片方案。
6. 接收器只观察可信运行时SOURCE，拒绝含wx_client/wx_devtools/wx_localdebug的来源链。校验事件AppID/version/类型/trace/结果，有界保留最多3个早到trace观察，trace持久化后仅保留匹配结果；重复、陌生、过期或关闭事件不复活记录。**SOURCE尚未锁定，mediaSourceConfirmed=false、mediaPassed=false始终成立；errcode=0/suggest=pass也只算匹配回调观察。**
7. 用户取得真实回调后，留档测试编号、traceId、SOURCE、errcode/suggest及推送对应行；再核对真实路由与运行时来源，单独实现精确来源锁定。官方未给出该事件SOURCE常量，不猜wx_trigger。未有证据前停在观察阶段。
8. 35分钟超时；匹配回调到达／失败／过期后可手动回收。先关闭代次、删除文件、服务端明确文件不存在，再删除占位并count确认；删除或确认失败留记录。上传返回丢失无法恢复fileID时按runbook精确路径人工补偿，不能删整集合或放开权限。
9. 后续真实受理、部署及清理已留档，旧uploading截图属于历史；助手曾操作后台，后续繁琐后台操作仍按用户偏好由其执行。未commit/push，业务preview与canStartCloudBusiness=false保持不变。

## 用户协作偏好（本轮新增，必须遵守）

用户明确说：“以后这种耗费token的都告诉我 我来做”。**后续繁琐或耗token的开发者工具／后台界面操作，先提供完整准确步骤，让用户操作，再核对结果；不要反复自动点击、截取巨大界面树或尝试窗口切换。** 代码修改、本地测试和文档由助手完成。不要只说“控制台”“上传一下”，要给入口、字段、保存方式、等待时间和预期结果。

此前“本轮只写交接、不继续开发”及空间模块仅本地的限制是旧轮次边界；用户2026-11-05已同意不依赖照片的模块先行，并准备独立开发环境联调。仍不创建新聊天/定时任务，旧“我们模块”自动唤醒保持暂停。

## 实际项目与约束

- 项目：/Users/guan/Developer/wechatmini；本聊天cwd /Users/guan/Documents/ChatGPT/小程序调研只是旧工作位置，不迁项目。
- 分支codex/mvp-foundation；仓库尚无提交，大量文件untracked，未commit／push。不要git add全部、清理或重置无关内容。
- AppID wx7f02dd2e11a071cb；环境wechatmini-dev-d7gwuxyqt2ff2e0a2，名称wechatmini-dev。无需AppSecret。
- 工具2.02.2609240，已观察基础库3.17.5；云Node16.13.1，本地Node24.18.0。wx-server-sdk固定4.0.2，TypeScript7.0.2、miniprogram-api-typings5.2.3，不擅自升latest。
- runtime.mode仍preview；canStartCloudBusiness=false。业务／草稿仅本次运行内存，重启清空；没有已启用或已远端验收的真实配对、共享持久化或正式照片；空间代码本地实现见顶部。
- 微信体验版，用户说明免费至2026-12-31，超额／到期／真实成本尚未核实。付费、升级、连续订阅先讨论。
- 页面样式、视觉和滑动手感由用户验收；已有可爱像素UI不要重搭。进度表原有z行保留。
- README曾有工具未保存缓冲区与磁盘冲突，已由用户处理；不再重复要求解决，不覆盖无关编辑。

## 已完成状态与证据边界

| 项目 | 当前证据 |
| --- | --- |
| 本地界面 | 日历／活动收藏／我们、资料与纪念日、共同文字日记与6贴纸、待办、日期活动增改删／改期、滑月与直接选年月；均为内存预览，不代表正式后端完成 |
| 云身份 | 正式AppID可信云调用已直接观察通过 |
| 数据库 | 读写／事务提交／回滚／清理截图通过，evidence/2026-10-30-database-check.png；不代表并发冲突重试验收 |
| 512KiB传输 | 用户反馈更新云函数后成功，缺结果截图、耗时和资源点增量，不重复要求重跑 |
| 私有图片客户端权限 | 修复后直接观察三项拒绝、两端清理通过；探针e63eb11fdad92caa68dd2b0ee21f01f7，evidence/2026-11-02-private-access-retest.md；仅当前身份与环境 |
| 文本安全2.0 | 固定句真实pass，traceId 6ae84549-0d8e1398-334f49a9，evidence/2026-11-02-text-security-check.md；未验真实模型负向识别 |
| 回调客户端调用隔离 | 用户最新截图通过，evidence/2026-11-02-callback-isolation-passed.png；不等于图片受理或真实回调通过 |
| 仍未完成 | 图片异步审核、可信回调与清理；类目及个人主体私密共享图文适配；事务冲突重试、entryOrder包体／容量、配额成本到期策略；真机、双人、另一空间、退出权限等 |

## 上轮隔离实现源码位置（历史基线）

| 文件 | 职责 |
| --- | --- |
| cloudfunctions/readiness/index.js | 可信上下文、AppID、固定动作入口；新增callbackControl |
| cloudfunctions/readiness/callback-control.js | 服务端固定目标存在对照，仅返回布尔协议，不接受任意函数名 |
| cloudfunctions/readiness-media-callback/index.js | 惰性独立接收函数；未实现图片回调处理，不持久化事件 |
| cloudfunctions/readiness-media-callback/package.json | 固定wx-server-sdk4.0.2 |
| miniprogram/services/callback-isolation.ts | 先存在对照，再客户端同形事件调用，严格平台权限拒绝分类 |
| miniprogram/services/cloud-readiness.ts | 显式环境、可信响应与callbackControl协议 |
| miniprogram/pages/cloud-check/index.* | 六项手动检查互斥、重试清旧状态；本轮新增隔离按钮 |
| tests/cloud/callback-isolation.test.cjs、check-page.test.cjs | 实际函数／服务／页面加SDK边界替身，不能替代真实远端 |

database-check、storage-check、privacy-check与text-check保持既有行为。本轮config.json新增security.mediaCheckAsync；图片模块代码已接入，真实受理与回调仍待部署验收。

## 验证记录

上一实现步骤已在实际项目运行npm test：115项通过、0失败；npm run typecheck、npm run verify和以下三份node --check均退出码0。静态覆盖8页面、4组件、6个Tab图标。独立只读评审未发现有依据的阻断问题，相关16项测试通过。仍有Node stripTypeScriptTypes ExperimentalWarning。

```bash
cd /Users/guan/Developer/wechatmini
npm test
npm run typecheck
npm run verify
node --check cloudfunctions/readiness/index.js
node --check cloudfunctions/readiness/callback-control.js
node --check cloudfunctions/readiness-media-callback/index.js
```

本次交接仅改文档、留档截图，未重跑实现测试；不要写成新的测试轮次或零告警。

## 后台操作路径（由用户执行）

- 进入云控制台：开发者工具右上角“上传”旁“云开发”（云朵）。选择环境与打开控制台是两回事，根目录已绑定，勿重建环境。
- 部署有变更函数：编辑器cloudfunctions→右键具体函数→上传并部署：云端安装依赖。源码同步不是部署；无变化不要重复部署。
- 调用权限：云控制台→云函数→云函数权限→编辑；重新读取完整规则，保留全部现有项，只合并目标函数。当前目标为readiness-media-callback的invoke=false，现网生效1–3分钟。
- 消息推送：设置→其他设置→添加消息推送，类型event、事件wxa_media_check、环境wechatmini-dev-d7gwuxyqt2ff2e0a2、函数readiness-media-callback。先核对现有列表，勿重复或覆盖未知配置。
- 检查入口：编译→我们→开发环境检查。只运行正在验收的单项，不重跑旧检查。
- 工具CLI安全端口此前关闭，不为普通复测开启。不得绕过曾有的公众平台浏览器访问限制；原生控制台是独立路径。

## 临时副本与写权限

当前实际源码已同步。最新实现暂存/private/tmp/wechatmini-callback-isolation-20261102；基线/private/tmp/wechatmini-callback-isolation-baseline.json，范围同步脚本/private/tmp/wechatmini-sync-callback-isolation.py。本次最终文档留档暂存/private/tmp/wechatmini-final-handoff-20261102。

新任务如在实际项目cwd且正常可写，直接精准修改实际项目。否则建立新的当前源码副本，经授权按哈希写回；外部变化先比较合并。不要盲目重放旧同步脚本，尤其不要用旧/private/tmp/wechatmini-foundation覆盖最新项目或project.config.json。

## 不可改变的产品约定与后续顺序

- 一个账号一个当前空间，可先单人再邀请确认；每对内容私密隔离。
- 同日共同一页日记，只能改删本人条目；贴纸按entryOrder插入已保存内容之间。
- 收藏可多次安排，活动只有日期；日历活动为独立快照，删收藏不删既有安排。待办独立、显式完成状态。
- 正式照片提交成功即保存记录与归属，再后台审核更新状态；pending／失败等保留并计入当天记录标记。
- 手动“发给TA”，卡片只通用文案与空间封面，不自动发消息、不泄露正文。
- 一人退出立即失去旧空间访问；另一人继续使用。曾配对旧空间不得邀请新人；最后一人退出关闭、30天后清理。
- 首版免费无广告，无公开社区、推荐、实时协作、自动通知。

完成Task0全部前置后，按模块继续：真实身份／空间／邀请配对→资料／纪念日→收藏／日历活动→待办→文字日记→正式照片→手动分享与生命周期→公开前隔离／真机／费用及平台材料。

新任务可直接说：**“请读取/Users/guan/Developer/wechatmini/docs/HANDOFF.md，从已通过客户端回调隔离后的合成图片异步审核继续，按已批准方案逐模块推进。繁琐的后台界面操作给我完整步骤，我来做。”**

## 2026-11-02 本轮实现增量

- 新增cloudfunctions/readiness/media-check.js，新增miniprogram/services/media-readiness.ts；readiness/index.js/config.json、接收器、cloud-readiness服务与cloud-check页面精准接入。config.json现已声明security.mediaCheckAsync，旧文中“尚未新增”仅指上轮基线。
- 新增tests/cloud/media-check.test.cjs、media-callback.test.cjs、media-client.test.cjs、tests/helpers/media-cloud.cjs并扩展check-page测试。
- 独立只读评审本轮相关35项通过，未发现阻断或重要问题；后续新增3项异常验证均通过。最终全量验证结果见执行计划，保留Node ExperimentalWarning。
- 暂存/private/tmp/wechatmini-media-async-20261102，基线/private/tmp/wechatmini-media-async-baseline.json；只按本轮清单与基线哈希精准同步，不重放旧脚本。

## 2026-11-02 uploading卡住修复

- 用户三张截图已留档docs/ops/evidence/2026-11-02-media-{route-enable-action,cleanup-pending,uploading-stuck}.png；阶段uploading、无traceId，不能说审核已受理。路由存在但操作显示“启用”，需用户启用既有项后读回，不重复添加。
- 核验固定wx-server-sdk4.0.2→@cloudbase/node-sdk3.17.2→@cloudbase/database1.4.3源码：Document.set拒绝data自带_id。旧替身未模拟get含_id，造成假阳性。修正替身后原媒体15项中13项失败；生产三处读回再set先剔除_id后通过。
- 旧uploading记录若uploadAttempted===false且fileID/traceId均为空，可事务关闭并清理，关闭后原请求无法继续上传（竞争测试）；已尝试上传仍遵守35分钟/回调条件。不自动重投，不让用户手改标志。
- 页面清理失败保留上次查询记录和编号，提示其非最新状态。其他查询失败仍清除旧结果。
- 本轮新副本/private/tmp/wechatmini-media-fix-20261102与新基线/private/tmp/wechatmini-media-fix-baseline.json；同步只用本次清单和哈希，不重放上轮脚本。
- 用户云端字段与修复部署结果待回报；不要把本地复现当远端根因已全部证实。

本次修复最终本地验证：140测试通过、0失败；typecheck/verify及两份node --check退出0。独立评审41相关测试通过，无重要问题。仍有Node stripTypeScriptTypes ExperimentalWarning。

## 2026-11-03 接收日志排查与诊断增量（进行中）

- 已由助手实际启用既有event/wxa_media_check→readiness-media-callback推送，读取操作为“停用”。只提交一份99ee084c1cc3db3eb3cfb4eaf0f7ad3c，已受理traceId=6ae8615a-077c4c24-216fcfce。2026-11-03读取数据库仍accepted、observations=[]、uploadAttempted=true，期限已过；不代表审核通过。
- 当前日志服务未启用，UI要求接受腾讯条款及日志付费模式，未开启。接收函数已部署，Node16.13、更新时间2026-11-02 17:48:45、超时3s；没有证据断言实际超时。
- 补有界数据库诊断，单事务最多3条stage/source/traceMatched/time，匹配当前trace优先；来源缺失可记录诊断但不记可信回调。客户端/对照/过期/关闭不写，仍不保存任意事件/身份/URL。全量144测试、typecheck、verify及语法检查通过。
- 下一步部署诊断版两个函数、回收过期旧资源，再单次新图验证。诊断不是SOURCE认证；不得开启付费日志、放宽invoke=false或猜wx_trigger。
- 副本/private/tmp/wechatmini-media-diagnostic-20261103，基线/private/tmp/wechatmini-media-diagnostic-baseline.json。

## 2026-11-03 本轮实际复测最新状态

- 代码全量147测试通过，独立评审覆盖诊断及SDK清理兼容，无重要问题；147为最新本地结果，保留Node实验性警告。
- 旧探针99ee084c1cc3db3eb3cfb4eaf0f7ad3c已真实cleaned，恢复查询为空。修复官方符号STORAGE_FILE_NONEXIST被包装为通用errCode=-1的清理误判；仅-1、权限或未知错误均不能通过。
- 当前唯一新探针6e963ff75b44a816053b64af00ba33fd，traceId=6ae93e06-62352252-21071620，09:51受理，30分钟窗口结束仍无回调/入口诊断，10:26到期。
- 新探针回收状态：2026-11-03 10:26到期后，已实际观察expired→cleaned、清理已确认；随后恢复查询为空。
- 云端已读回接收器09:38:18、readiness09:49:16，早于新请求；LATEST流量100%，Node16.13/256MB/3秒保持。当前云函数权限已读回精确invoke=false及原通配规则；路由启用。
- 现有监控近1小时接收器资源/时长/错误暂无数据、近24小时运行5ms/错误0，仅为旁证，不等同于单trace投递日志。
- 日志服务未启用，页面涉及条款及付费模式，未接受；用户表示不理解当前工作，助手已用提交/回调/清理三步解释，明确当前用户无需操作。本轮结束后先收束证据，不追加测试，不要求默认开付费日志。
- 详情：docs/ops/evidence/2026-11-03-media-async-diagnostic.md；平台排查草稿docs/ops/media-platform-check-draft.md未发送，不含OPENID/签名URL/原始事件。
- SOURCE仍未知，不能猜wx_trigger，不能放宽客户端规则；无诊断存在入口/上下文/客户端拒绝/事务或超时等盲区，不能据此声称平台从未调用。
