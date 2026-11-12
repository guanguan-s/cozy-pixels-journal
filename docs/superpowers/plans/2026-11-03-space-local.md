# 真实身份与双人空间：本地实现计划

> 按原2026-10-29实施方案Task2执行，使用executing-plans与subagent-driven-development逐项实现并审查。

**Goal:** 完成身份/空间API、事务成员规则、前端创建/邀请/确认/退出与本地验证；不部署或写真实云数据。
**Architecture:** 独立api云函数，可信微信身份，事务仓库，前端独立会话控制与页面；现有preview入口和业务数据不切换。
**Tech Stack:** wx-server-sdk4.0.2，云Node16.13，本地既有Node/TypeScript。

## Global Constraints

- 用户2026-11-03批准前置未齐时先完成代码及本地测试；不部署、不写真实云端业务数据。
- runtime.mode=preview，canStartCloudBusiness=false；图片回调平台Issue1744仍等待回复。
- 实际仓库无初始提交，保留全部无关文件；在新当前源码副本实现，以基线哈希精准同步；不commit/push。
- 原Task2及PRD空间规则全部保留：一个当前空间、最多两人、显式确认、24小时邀请、曾配对旧空间禁邀新人、最后退出关闭并保留30天。
- Token为服务端HMAC派生，数据库只存hash，operations不存明文token；同requestId重试不轮换，有效权限先于幂等缓存；云端密钥不生成或部署。
- 资料文字调用真实审核适配，审核在事务外，保存前重新鉴权，未知失败不可放行。
- 新页面必须在preview下不发业务云调用，不能把本地示例成员当真实身份；不迁移现有试填数据。

## 接口（本轮共同契约）

API action/payload遵循原计划：session.get {}；space.create {name,coverKey}；space.update {spaceId,name,coverKey,expectedVersion}；space.invite {spaceId}；space.accept {token}；space.leave {spaceId}。
统一ApiResult {ok:true,data,requestId} 或 {ok:false,error:{code,message},requestId}。
SpaceSummary={id,name,coverKey,version,members:[{id,displayName,avatarKey}],canInvite}；session.get返回{user:{id,displayName,avatarKey},currentSpace:SpaceSummary|null}。所有公开id独立于原始OPENID。
前端业务调用由独立配置businessEnabled=false额外关闭，不改runtime.mode。仅两个门都开启才可调用；开发页面说明不可用，不执行SDK。

## Task 1：服务端成员与事务

- [x] 先写真实domain与service测试：唯一空间、确认加入、邀请轮换/过期/重试、并发争抢、退出/关闭、旧请求不影响新空间、版本/鉴权、文字审核与脱敏。
- [x] 执行node --test tests/domain/membership.test.cjs tests/api/space.test.cjs观察缺失失败。
- [x] 实现cloudfunctions/api/{domain,lib,modules}与固定入口；测试替身仅代替云平台，事务读版本与原子性在测试适配器保留。
- [x] 定向通过，独立评审修正；真实云并发明确待验。

## Task 2：前端会话与页面

- [x] 先测试API模式门、协议拒绝、requestId复用、旧响应丢弃、退出丢响应会话确认与目标空间缓存清理。
- [x] 实现services/api.ts、session.ts及onboarding/invite/space-settings页面；“我们”仅新增独立入口，不替换现有内存业务；邀请卡片走确认页不自动加入。
- [x] 页面VM验证提交互斥、失败保留表单、创建/接受重试同requestId、邀请分享、退出确认与未知状态；preview零业务调用。
- [x] npm run typecheck与静态检查通过，UI/双账号/云端实际验收待后续。

## Task 3：集成与交接

- [x] 全量npm test、typecheck、verify，新增JS语法检查与独立最终评审。
- [x] 编写未来部署runbook：集合关闭客户端读写、固定SDK、审核权限、云端HMAC密钥、配置门与两账号验收；当前不执行。
- [x] 更新HANDOFF/进度，区别代码、本地测试和远端能力，保留官方回复提醒。
- [x] 基线哈希保护同步指定文件，实际项目复验；不commit/push。

## 2026-11-03 最终验证与评审

- 副本全量193测试通过、0失败；typecheck、verify及新增api全部JS语法检查退出0。静态检查覆盖11页面、4组件、6个Tab图标。仍有Node stripTypeScriptTypes ExperimentalWarning。
- 后端独立评审18项相关测试通过，无重要问题；固定SDK事务/文档适配已核对本机官方包源码，不等于真实云端验收。
- 最终独立评审发现并复现4项P2：资料更新结果未知后刷新无法重试、页面离开后的迟到回调跳转、内部错误被误判为确定失败、同空间旧响应回退新版本。均先补回归再修正；复核4项已解决，相关46项通过，无剩余重要问题。
- 本轮新增前端28项、后端/成员18项；既有147项保留。事务并发采用读版本替身，UI采用实际页面VM+微信边界替身，不声称微信真机/云端通过。
- 不部署、不创建云集合、不生成云密钥、不改runtime.mode或canStartCloudBusiness、不commit/push。待云前置齐备后按space-local-runbook.md单独远端验收；当前用户无需后台操作。

实际项目复核（2026-11-03）：按本轮清单哈希保护同步39份文件后，npm test为193项通过、0失败；typecheck、verify及api全部JS语法检查退出0。未部署/commit/push。
