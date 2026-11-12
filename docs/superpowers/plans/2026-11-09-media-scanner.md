# 照片内部任务扫描器 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. 用户已要求开始，连续执行，不重复询问执行方式。

**Goal:** 为现有媒体worker提供有界完整续扫与失败补偿的内部模块。

**Architecture:** 每批最多20条，按不可变文档ID seek，候选状态只决定是否调用worker。实际领取与幂等由现有事务保障；不接生产入口。

**Tech Stack:** CommonJS、Node 24、固定wx-server-sdk 4.0.2查询风格、node:test。

## Global Constraints

- 以同目录spec为准；仅本地实现，不部署、不真实审核/删除、不触发定时任务、不改开关/权限/接收器、不改依赖。
- 保持原分支，无初始commit；不执行git add/commit/push。临时副本实现，精准同步。
- 未知结果不自动重投或释放额度；failed审核不自动retry；不新增unbound过期策略。

### Task 1: 内部扫描查询和调度，含回归测试

**Files:** Create cloudfunctions/api/media/repository.js, cloudfunctions/api/media/scanner.js, tests/api/media-scanner.test.cjs, tests/api/media-scan-repository.test.cjs；最小修改cloudfunctions/api/media/worker.js的expire幂等守卫。

**Interfaces:** createMediaScanRepository(db).listMedia(after=null); createMediaScanner({repo,worker,now}).runBatch({after=null}={})；精确返回与规则见spec。允许新增测试helper。复用worker；若实际并发超时用例证明原expire重复增加revision，仅在原事务加入已error时不重复过期的幂等守卫，不改变35分钟阈值、审核结果或入口。

- [x] 先写有失败证据的repository/状态机/真实worker集成用例。测试41条及第20/21/40/41边界；示例 `assert.equal(first.nextCursor,'m19'); assert.equal(last.nextCursor,null)`；坏页必须 `assert.rejects(scanner.runBatch(), /MEDIA_SCAN_FAILED/)` 且worker调用0。回收并发用真实worker+createFakeRepository证明预占只退一次。
- [x] `/Users/guan/.nvm/versions/node/v24.18.0/bin/node --test tests/api/media-scan-repository.test.cjs tests/api/media-scanner.test.cjs` 观察新功能缺失失败，记录日志。
- [x] 实现固定20条查询与严格顺序/游标校验；选择状态后只调用一次对应worker，异常计failed且继续。实现示例 `if(row.binding==='bound' && row.uploadState==='uploaded' && row.reviewState==='queued') await worker.submit(row.id)`；其余规则完全按spec。
- [x] 重跑定向测试，记录通过及自审；独立任务评审检查spec符合性、泄漏、并发与失败补偿，修复必须先有失败用例。

### Task 2: 操作文档与验证交接

**Files:** Modify docs/ops/photos-runbook.md, docs/ops/acceptance-todo.md, docs/HANDOFF.md；新增本spec/plan。

- [x] 更新“尚无扫描器”的当前状态，明确无真实入口/频率、成本与窗口未验收。集中清单写入从null开始重扫、游标保存和真SDK测试待办；修正照片runbook历史独立复核状态，以HANDOFF最新证据为准。
- [x] 运行 `/Users/guan/.nvm/versions/node/v24.18.0/bin/node --test`、同node运行typescript/bin/tsc --noEmit及scripts/verify-project.mjs；用node --check检查新增JS，日志留临时副本。
- [x] 最终独立复核实现及文档；核对原目录基线后只同步本轮文件，再在实际目录验证；将本地与真实平台边界写交接。不提交。
