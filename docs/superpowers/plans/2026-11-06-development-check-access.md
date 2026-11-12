# 开发检查访问隔离执行计划

用户2026-11-06已确认方案并要求开始。使用writing-plans形成计划，executing-plans逐项执行，test-driven-development先失败测试后实现；不提交或推送。

**目标**：开发版可用检查；体验/正式/版本未知时页面和服务均拒绝；readiness只允许服务端配置的开发者，名单缺失或格式错误拒绝，图片回调接收器不改。

**结构**：cloud-readiness.ts集中客户端版本判断/断言；检查页与“我们”入口复用；图片读取前也断言。服务端新增developer-access.js对可信APPID/OPENID计算SHA256，匹配READINESS_DEVELOPER_HASHES（逗号分隔的小写64位哈希）。前端版本不是服务端授权依据。哈希生成CLI只接本机stdin、不打印原始身份。

## 1. 先写访问边界测试

- [x] tests/cloud/development-access.test.cjs：真实TS模块加载器覆盖develop/trial/release/未知/异常、cloud/preview独立、直达页面、所有检查入口零副作用；拒绝伪造event字段，检查默认空名单/非法名单/允许/拒绝/轮换及无身份泄露。
- [x] 运行node --test tests/cloud/development-access.test.cjs观察旧实现拒绝用例失败。
- [x] 新增scripts/readiness-developer-hash.cjs的CLI输入/输出测试，观察脚本缺失失败。

## 2. 最小实现与兼容回归

- [x] 新增cloudfunctions/readiness/developer-access.js；index.js可信身份后、任何probe/数据库/存储/审核前验证名单。
- [x] cloud-readiness.ts新增developmentChecksAvailable()/assertDevelopmentChecks()；requestReadiness与runStorageReadiness开头断言。privacy/startMedia读取文件前断言；query/finish及callback复用集中请求守卫。
- [x] cloud-check页增加checksAllowed及每动作检查，非开发版不自动查询、不显示测试UI；us开发版在cloud/preview均可进入，体验/正式不出现入口。
- [x] 调整旧边界替身显式提供开发版/已授权身份，只隔离协议细节；新测试通过真实模块验证守卫，不能用恒真替身证明授权。
- [x] CLI从本机输入OPENID，使用project.config.json的AppID生成名单哈希；不接受event身份自助授权。
- [x] 运行目标测试与全量npm test，修复有依据问题；独立只读评审。

## 3. 文档、同步与验证

- [x] 新增ops/development-check-access-runbook.md及集中待办K：身份哈希本机生成/云环境变量/一次readiness部署/三个版本及拒绝验证均后置；不索取或保存OPENID、哈希名单不写客户端、不修改invoke=false。
- [x] 将用户本轮截图确认的微信体验版/40000点/月/标价19.9/按量和自动续费关闭及无订单补记cost-model与I节；到期与实际已用量仍未知。
- [x] 全量npm test、typecheck、verify，检查全部readiness和API JS语法；保留Node实验性警告。
- [x] 基于246文件新baseline精准同步，写前哈希检查外部变化、写后读回；实际目录复验同组检查。
- [x] HANDOFF与implementation-progress补记实际结果，无部署/云写入/后台改动/新消息/自动任务/commit/push。

## 本地验证记录

- 原始新用例8项全部失败；完成访问控制后通过；CLI EOF退出状态用例先失败后修复，再加开发版只query不提交的正向用例，共9项。
- 相关协议61项通过；独立只读评审云相关99项通过，无有依据P1/P2。
- 副本全量362项通过、0失败，typecheck/verify及28份JS语法退出0，12页面/4组件/6Tab图标，Node ExperimentalWarning保留。日志/private/tmp/wechatmini-development-access-copy-test.log。
- 本轮未部署/后台保存/发消息/执行真实探针或云数据写入，不改接收器与invoke=false。实际目录精准同步27份文件后复验362项通过、0失败，typecheck/verify及28份JS语法退出0。同步前246份原文件基线一致，逐份读回一致；日志/private/tmp/wechatmini-development-access-actual-test.log。之后仅补记3份文档，不另算测试轮次。
