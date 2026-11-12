# 审核回调客户端隔离 Implementation Plan

> 使用executing-plans/TDD按任务执行，完成后按requesting-code-review独立只读评审。用户已批准media-callback-probe-design，先验收其中第一步；本计划不新增图片请求。

目标：部署readiness-media-callback，保留所有既有函数规则并仅新增精确invoke=false；真实验证同形伪造事件被平台拒绝，不能把接收函数内拒绝、函数不存在或网络错误记作平台权限通过。

- [x] tests/cloud/callback-isolation.test.cjs先覆盖实际接收函数客户端来源拒绝、伪造SOURCE无效、无原始身份返回；实际readiness入口可信身份后固定callFunction目标的存在对照，不接客户端指定函数；前端SDK明确PERMISSION_DENIED与普通故障、handler返回区分。观察失败后实现。
- [x] 新增cloudfunctions/readiness-media-callback/index.js及固定wx-server-sdk4.0.2包。接收器初版无业务／数据库／文件写入，未知来源不作为已验证回调；只允许有界来源诊断。客户端来源通过运行时SOURCE链拒绝。readiness新增callbackControl固定动作，通过服务端目标返回协议确认部署路径存在，只返回布尔结果，不泄漏SOURCE。
- [x] miniprogram/services/callback-isolation.ts新增检查：先存在对照，再直接以合成wxa_media_check事件调用接收函数；明确平台权限错误才passed，函数响应均不可通过。cloud-check新增独立按钮与六项互斥，重试清空旧状态。页面与SDK替身测试验证。
- [x] 全量115测试、typecheck、verify、三份语法检查通过，独立只读评审相关16项通过，已按哈希同步实际项目；接收函数创建及readiness上传已触发。
- [x] 用户真实结果截图确认服务端存在对照与客户端平台权限拒绝通过，数字码-1；证据docs/ops/evidence/2026-11-02-callback-isolation-passed.png。函数内返回拒绝不算平台阻断。
- [ ] 若后续需要，核对用户保存后的精确规则与event/wxa_media_check推送列表；当前截图不包含这两项，不声称已独立读回。无需盲目重复配置。

后续图片受理／真实SOURCE观察／traceId匹配／清理必须另有实现与真实证据，本步骤通过不等于完整可信审核链路通过。canStartCloudBusiness=false，preview，不修改SDK版本、已完成检查或无关README。繁琐界面操作按用户新偏好给完整步骤，由用户执行。
