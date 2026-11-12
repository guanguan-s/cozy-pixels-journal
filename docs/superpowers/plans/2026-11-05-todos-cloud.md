# 待办云接入实施计划

用户2026-11-05明确继续下个功能，人工测试写待办，先实现功能。沿用已批准产品设计及当前云接入；不commit/push、不部署、不写真实云数据。

**目标**：日历当天共享待办增改删、明确完成/未完成、月历未完成标记；草稿与不确定请求按空间保留，旧版本不静默覆盖。
**方案**：复用固定白名单api、鉴权/space.revision/版本/摘要幂等/审核终态机制，新增todos集合，date/_id seek分页；完成接口只改completed且不重新审核旧文字。UI保持现有待办面板，日记仍未开放。

- [x] Task 1：先写后端失败用例，扩展todo.list/save/complete/delete；验证非法文字/日期/完成值、版本、重复请求、跨空间/退出、审核终态及21/41分页。
- [x] Task 2：先写真实页面VM失败用例，协议与服务接入、待办独立加载、日期捕获/版本基线、输入草稿/不确定请求重试、隐藏/迟到/权限清空；完成/删除与月标记同步。
- [x] Task 3：独立只读复核，修正有依据问题；本地全量test/typecheck/verify/API语法；按基线哈希精准同步实际目录并验证。需要用户执行的部署/真机/双账号/视觉全部集中入docs/ops/acceptance-todo.md，不阻塞本地实现。

副本/private/tmp/wechatmini-todos-cloud-20261105；实际目录无初始commit，不建worktree、不迁项目，写回逐份哈希校验，保留现有变更。

## 本地验证记录

副本全量291通过、0失败；typecheck/verify与13份API JS语法检查退出0，静态11页面/4组件/6Tab图标，保留Node类型擦除ExperimentalWarning。新增后端7项、前端13项均经过能力缺失或边界失败复现再实现通过，旧预览与活动回归保留。独立只读评审29项相关回归通过，完成/编辑同版本并发额外30轮一成功一CONFLICT，未发现有依据P1/P2。

人工部署/真机/视觉/双账号/平台回调均列docs/ops/acceptance-todo.md；没有操作真实云环境或commit/push。实际目录同步后验证由同步脚本执行并据真实结果补记。

### 本轮实际目录验证记录

已按本轮baseline哈希精准同步16份文件并逐份读回一致；实际目录npm test 291通过、0失败，typecheck/verify及13份API JS语法均退出0。日志`/private/tmp/wechatmini-todos-actual-test.log`。独立只读评审无有依据P1/P2；Node ExperimentalWarning保留。之后只补记文档，不另算测试轮次；真实部署/人工验证仍待集中清单执行。

