# Acceptance Preparation Implementation Plan

> 使用 subagent-driven-development 逐项实现和独立复核。用户已要求开始，沿用既有不提交与临时副本流程。

**Goal:** 完成本地验收准备，照片可关闭，开放仍以可信平台条件为前提。
**Architecture:** 复用现有服务、媒体worker及扫描器；只补进度、受控重审、独立配置和后台单页控制。
**Tech Stack:** TypeScript / CommonJS / Node test / wx-server-sdk 4.0.2。

## Global Constraints
实际仓库无初始commit，全量untracked；只改本轮相关文件，无commit/push、部署、真实业务/删除、付款。真实SOURCE未知，不猜；正式照片保持关闭。原业务cloud/enabled不动。所有代码在本临时副本实现。

### Task 1: 照片阶段与受控重审
- [x] photos.ts及日记页面加入阶段回调；后端添加media.retry和canRetryReview，前端协议增加能力字段。
- [x] 先失败用例：只有当前作者对failed当前绑定可幂等排队，unknown/accepted/其他作者拒绝；进度和迟到页面不回写。
- [x] 实现最少变更，跑media/photos/diary/share相关测试及typecheck；报告精确红绿结果。

### Task 2: 后台单批控制
- [x] maintenance/controller.js和测试：固定cleanup/media，maintenance_jobs事务租约、成功页游标、失败保留、下一轮null重扫。
- [x] 先失败用例覆盖并发、租约接管、旧任务完成、页失败与满页/尾页；实现内部controller，不改生产入口。
- [x] 加服务端photo-policy.js和index装配，默认关闭+就绪代码守卫；行为测试开关/数字校验/绕过。

### Task 3: 文档与诊断方案
- [x] 修正README/implementation-progress/lifecycle runbook/acceptance/HANDOFF/photos runbook，补文字模式验收起点。
- [x] 新增受控诊断方案，字段白名单、不依赖活跃图片探针、不假定客服事件等价。
- [x] 与实际源码逐项核对路径、字段、默认值；不写本轮尚未执行的通过数字。

### Task 4: 合并验证与独立复核
- [x] 全量测试、typecheck、verify、改动JS语法，审查新增失败与开关。
- [x] 独立审查各任务与全量改动，修复可复现缺陷再复核。
- [x] 精准同步前核对原目录全部基线及新增目标无冲突，请求必要文件系统权限，逐份哈希读回；实际目录复验并记录准确结果。
