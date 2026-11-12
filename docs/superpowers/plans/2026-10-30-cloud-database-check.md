# 云数据库能力检查

承接已批准的总方案 Task 0 与用户本轮“开始吧”，仅推进数据库，不迁移业务。

## 实施与验收

- [x] 测试先行：非可信身份／未知动作不访问数据库；写入读回、双文档提交、显式回滚、故障清理和并行检查互不覆盖；任何阶段失败不得显示通过。
- [x] 在现有 `readiness` 增加固定 `action: database`，数据库细节放同目录 `database-check.js`。只操作 `readiness_probes`，每次服务器生成随机 probeId，对应两份无用户内容的临时文档；客户端不能指定环境、集合、文档或身份。身份检查保持原样。
- [x] 写入 value=0 并读回；runTransaction 在同一事务中读两份文档并更新为 1，提交后独立读回；startTransaction 将两份改为 2 后显式 rollback，独立读回应仍为 1。事务异常时尝试 rollback。此检查不代表业务并发／权限已验收。
- [x] finally 按本次生成的两个 ID 清理，失败各重试一次，再按 probeId count 确认无残留；清理失败也判失败。进程被强制终止不能保证 finally 执行，失败结果提供不含身份的 probeId，控制台仅在测试集合核对并删除残留。
- [x] 页面独立数据库按钮与状态；身份／数据库请求互斥，重试清除旧成功，校验全部检查结果及协议版本，只有主动点击才写入少量测试数据。runtime.mode 保持 preview。
- [x] 本地测试、类型／静态检查、只读评审；同步实际项目，更新进度及完整操作说明。真实环境结果单独记录，不用替身测试推断远端通过。
- [x] 真实基本链路：用户于 2026-10-30 提供结果截图，读写、事务提交、回滚与本次清理检查均通过，正式 AppID／云 Node 16.13.1 一致。证据保存在 docs/ops/evidence/2026-10-30-database-check.png。
- [ ] 客户端数据权限配置／拒绝访问的独立证据、事务并发冲突与重试，另行验证，不从上述通过结果推断。

## 运维边界

开发环境控制台预建文档型集合 `readiness_probes`，客户端读写均关闭（自定义规则 read=false、write=false），服务端 SDK 发起检查。不建业务集合／HTTP／定时触发器；不付费、不更换 SDK。检查接口仅为开发阶段，公开开放前移除数据库探针入口与部署能力；未完成这个步骤不得公开提供该探针。

核对依据：CloudBase 官方事务说明 https://docs.cloudbase.net/database/transaction ，以及官方 npm 中固定的 wx-server-sdk@4.0.2 源码（set/update 使用 {data}，get 返回 data 对象，支持 runTransaction/startTransaction）。
