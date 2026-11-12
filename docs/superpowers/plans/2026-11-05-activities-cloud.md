# 收藏与日历活动云接入实施计划

2026-11-05。用户明确将现有模块真实验收后置，授权继续下个功能。沿用已批准整体设计，不新增产品行为；不commit/push、不自动部署或写真实业务数据。

**目标**：分类、收藏、独立日历安排的共享读写与前端接入；预览保持独立。
**方案**：沿用api可信身份、space revision事务冲突点、版本与摘要幂等；新增collections/events集合，categories沿用。列表固定集合、20条分页、revision一致性。分类计数由收藏增删/移动事务维护，原有两分类缺省计数为0；分类重名在空间内维护名称映射，既有两预置分类惰性兼容。不迁移预览内容。

- [x] Task 1 后端：先写tests/api/activities.test.cjs，复现接口缺失；实现activity校验、服务、固定分页仓库、handler/index接线。验证权限、版本、审核、丢失响应重试、分类删除竞争、独立快照、分页21/41条。
- [x] Task 2 客户端：先写tests/activities/frontend.test.cjs；实现协议校验和分页服务、空间内草稿/请求身份保存，接入活动列表、收藏编辑/详情及活动编辑。验证隐藏/切空间迟到响应、重试、旧编辑基线、预览回归。
- [x] Task 3 日历：月范围分页读取活动并生成日标记/当天列表，改期旧新月份重读；待办/日记仍显示准备中。验证跨月、空列表、失败不伪装成功。
- [x] Task 4 复核与交付：npm test/typecheck/verify/API语法；定向复核并修正，再按基线哈希精准同步实际目录；写部署/验收runbook与HANDOFF。真实部署/双账号/视觉/真机待用户执行。

隔离：实际仓库无初始提交且不可直接写，本轮使用当前源码新副本 /private/tmp/wechatmini-activities-cloud-20261105；基线baseline.json，写回前核验变化。依赖复用现有node_modules，不升级SDK。

## 验证记录

副本全量271项通过、0失败；typecheck、verify及activities/activity-validate/repository/handler/index语法检查退出0。新增测试先复现能力缺失和异常边界，再实现通过。独立只读复核修正类别名称对象键和审核并发终态两项问题；后者已独立核验成功/失败先提交两种时序。最后分类失败草稿与busy解除回归通过。

无真实部署/集合索引操作、无云数据、无开发者工具编译或真机/视觉验收；用户之后执行runbook。同步清单由baseline哈希生成并读回核验，不commit/push。

实际目录最终验证：30份文件哈希同步/读回一致，npm test 271通过0失败；typecheck/verify与13份API JS语法检查退出0。日志/private/tmp/wechatmini-activities-actual-test.log。最终分类刷新busy P2已新增定序回归、修正并经独立复核关闭。仅文档补记后不重复运行实现测试。
