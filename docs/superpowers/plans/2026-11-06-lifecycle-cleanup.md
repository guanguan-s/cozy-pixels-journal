# Lifecycle Cleanup Implementation Plan

> 使用executing-plans在本会话逐项实施。用户已确认方案并要求开始；不再增加方案审批或提交步骤。

**Goal:** 本地实现关闭满30天空间的有界数据清理、邀请最小失效记录及可重试事务。

**Architecture:** maintenance内部模块，复用API现有事务适配器，固定集合有界查询。每次最多5空间、每空间20条，删除后重新查询推进，不新增进度集合或客户端入口。

**Tech Stack:** CommonJS、Node test runner、wx-server-sdk 4.0.2现有数据库查询与事务接口。

## Global Constraints

- 保留30天；实际目录/分支不变，无初始commit，不提交、不清理现有文件。
- 不部署、不接入定时触发器、不执行真实删除、不修改图片回调或invoke=false。
- 不建立照片文件模型；非支持日记类型保留并报告失败，不声称文件回收。
- users/新空间/readiness不受影响；invites哈希失效记录不可删除。
- 副本基线baseline.json用于文件级冲突检查，同步前后逐份哈希核对。

## Task 1: 仓储查询

Files: 新增cloudfunctions/api/maintenance/repository.js；新增tests/api/cleanup-repository.test.cjs。

Interfaces: createCleanupRepository(db)返回runTransaction（复用lib/repository）、listClosedSpaces(time,after)、listSpaceRows(collection,spaceId)。前者返回最多5个{id,purgeAfter}，后者返回最多20个文档ID。只接受固定空间集合白名单，不允许users/spaces任意扫描。

- [x] 测试数据库调用契约：closed+purgeAfter上界、purgeAfter/_id seek、5条；spaceId+_id排序、20条；非法集合/输入和不合法响应/网络失败。
- [x] 运行node --test tests/api/cleanup-repository.test.cjs，确认因缺少仓储能力失败。
- [x] 实现固定查询及响应校验，不复制现有事务适配器。
- [x] 重跑目标测试，确认通过。

## Task 2: 清理服务

Files: 新增cloudfunctions/api/maintenance/cleanup.js；新增tests/api/cleanup.test.cjs；新增tests/helpers/cleanup-repository.cjs作为本地数据库替身。

Interfaces: createCleanupService({repo,now=Date.now}).runBatch({after=null}={})返回{scanned,removed,purged,skipped,failed,nextCursor}；removed为删除或收缩的业务记录数，purged为空空间文档数。无公共API注册。

- [x] 写失败测试：时间边界、非法期限/成员、全表清理/邀请tombstone/users及新空间保留、分页推进、空空间收尾、失败回滚/重试、查询失败及不支持photo条目。
- [x] 运行node --test tests/api/cleanup.test.cjs，确认因缺少服务失败。
- [x] 每空间先事务复核，再查询固定集合；非空批次再次事务复核、读记录归属、删除/收缩并更新space.revision；查空后事务删除space。异常只输出计数，扫描异常固定错误。
- [x] 重跑目标测试，追加并发事务/迟到写入/邀请旧token/已加入新空间的真实业务服务集成测试。

## Task 3: 复核、交付与实际验证

Files: docs/ops/lifecycle-cleanup-runbook.md、docs/ops/acceptance-todo.md、docs/ops/implementation-progress.md、docs/HANDOFF.md。

- [x] 独立只读评审本轮文件及测试，修复有依据重要问题；不评审或重构无关代码。
- [x] 副本运行npm test、npm run typecheck、npm run verify、逐份node --check cloudfunctions/api/**/*.js；记录完整日志。
- [x] 增加人工待办H：后续仅在单独授权后接入/启用定时入口；索引、权限、真实SDK事务/重试/多空间验证步骤；不要求现在部署。
- [x] 精准同步新增/修改文件，全部检查baseline哈希；外部变化则先合并。不覆盖无关文件或配置。
- [x] 实际目录再运行同组检查，读回一致后补记交接；报告本地与真实边界。

## 已取得的验证记录

- 基线334项通过，日志`/private/tmp/wechatmini-lifecycle-baseline-test.log`。
- 新增仓储/服务测试先因缺少模块失败，完成实现后19项通过；含真实space服务邀请/退出/新空间及迟到写入集成。
- 独立只读评审无有依据P1/P2，独立运行新增19项通过；未改文件或操作云端。
- 副本全量353项通过，typecheck/verify及18份API JS语法退出0，12页面/4组件/6Tab图标；Node ExperimentalWarning保留。日志`/private/tmp/wechatmini-lifecycle-copy-test.log`。
- 全部236份实际基线文件同步前无变化，11份目标精准写回并逐份哈希一致；同步记录`/private/tmp/wechatmini-lifecycle-sync-record.json`。
- 实际目录复验353项通过、0失败，typecheck/verify及18份API JS语法退出0，12页面/4组件/6Tab图标；Node ExperimentalWarning保留。日志`/private/tmp/wechatmini-lifecycle-actual-test.log`。之后只补记这三份进度/交接文档，不另算验证轮次。
- 保留codex/mvp-foundation及所有原有untracked文件，无git add/commit/push；无部署、云端删除、后台操作、微信编译、消息或定时任务。真实清理入口/调度与文件回收仍待后续，用户当前无需操作。
