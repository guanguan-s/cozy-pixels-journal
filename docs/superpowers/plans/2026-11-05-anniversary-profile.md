# 资料与纪念日实施计划

> 使用executing-plans/subagent-driven-development逐项实现并独立评审，先失败测试后实现。沿用已批准PRD/原实施方案的资料、纪念日规则；用户2026-11-05同意先推进不依赖图片回调的部分。

**Goal:** 纪念日真实API及管理/首页轮播接入，资料沿用space.update；完成本地验证、精准同步和用户可执行的开发环境联调说明。
**Architecture:** 独立anniversary服务，固定API路由、事务鉴权/幂等、服务端分页，前端与现有预览显式分支。照片、日历活动/待办/日记云业务不在本轮接入。
**Tech Stack:** 保留wx-server-sdk4.0.2、现有Node/TypeScript和像素组件。

## Global Constraints

- 图片回调Issue1744仍无人工回复。该项不再阻止无照片模块的开发与单独开发环境联调；不标整体云能力通过。类目/费用/真机等仍逐项留证。
- 默认runtime.mode=preview、businessEnabled=false、服务端BUSINESS_ENABLED关闭；不自动部署/创建集合/写云数据。先完成可审查代码与操作步骤，再由用户执行繁琐后台操作。
- 不改图片接收器/日志服务/invoke=false，不重投图片，不收AppSecret；不commit/push。
- 本轮在最新源码副本/private/tmp/wechatmini-anniversary-20261105实现，基线哈希精准写回，不覆盖外部变化。
- 双方可维护纪念日；保存文字审核通过后才入库，失败保留输入；事务内复核当前空间成员，旧版本CONFLICT，退出与写入共用space.revision冲突点。
- 保留现有字段name/date/note/cover/tone，封面cat/couple/picnic/diary，色调pink/mint；名称1–30码点、备注0–1000码点，日期为0001–9999有效公历日；order非负安全整数。
- 分页每页20条、按order和_id升序，读取21条判nextCursor；游标绑定spaceId/revision/order/id，跨页revision变化返回CONFLICT，不把首20条当全部。

## Frozen API contracts

- anniversary.list {spaceId,cursor?} => {items:Anniversary[],nextCursor:string|null}。
- anniversary.save {spaceId,id?,name,date,note,cover,tone,order,expectedVersion?} => {item:Anniversary}。新增不带id/expectedVersion；编辑必须二者齐全。
- anniversary.delete {spaceId,id,expectedVersion} => {deleted:true}。
- Anniversary={id,spaceId,name,date,note,cover,tone,order,version}，不返回OPENID。requestId/response envelope沿用api。
- createAnniversaryService({repo,now,moderateText})提供list(ctx,payload)、save(ctx,payload,requestId)、delete(ctx,payload,requestId)。moderateText既有(ctx,text)=>true，纪念日使用scene4，空间名既有scene1不变；新增可选适配参数或独立factory实例。
- repo.listAnniversaries(spaceId,after:null|{order,id},limit)返回记录数组，生产使用固定where/orderBy/limit/游标seek，不把任意客户端字段传入集合/查询。读列表在查询前后事务鉴权并检查revision；最多21条返回到服务层。
- list失败不得缓存成空成功；前端继续读取到nextCursor=null，后续页失败可重试，重复游标/无效协议拒绝。
- operations只存请求摘要、itemId/版本等结果引用，不存纪念日正文/note；重试先鉴权，不能复活已删条目。

## Task 1: 后端纪念日

Files: cloudfunctions/api/modules/anniversary.js、domain/date.js；handler/index/validate/repository/errors的必要扩展；tests/api/anniversary.test.cjs及fake repository。

- [x] 写失败测试并运行node --test tests/api/anniversary.test.cjs：增改删/权限/验证/审核失败原子性/21与41条分页/游标错空间与变更冲突/幂等/退出竞争。
- [x] 实现固定路由、事务、摘要幂等与有界分页，沿用现有SDK包装及_id剔除；核对固定SDK查询接口。
- [x] 定向测试、Node语法通过，独立评审修正；本地替身不冒充云端事务证明。

## Task 2: 前端资料与纪念日

Files: services/api.ts、anniversaries.ts；pages/us、calendar、space-settings的精准接入；tests/anniversary/*。

- [x] 先失败测试：完整分页、后续失败重试、模式隔离、表单/版本重试、退出及旧响应、41条轮播。
- [x] 扩展API动作与协议校验，pending按空间/条目区分；不确定重试保留完整原payload+requestId，跨空间/旧响应不污染新上下文。
- [x] 预览沿用现有store。云模式“我们”展示真实成员/资料/纪念日，管理资料通过既有space.update；纪念日沿用既有样式表单。首页加载真实空间/完整纪念日轮播；尚未接入的当天活动/待办/日记明确显示准备中，不回退示例或伪报云端为空。
- [x] 云模式无空间时可进入创建/管理，失败明确重试；鉴权失败清理目标空间数据和草稿。新页在onHide/onUnload后不可被迟到回调更新/跳转。
- [x] 定向测试/typecheck/verify通过并独立评审。

## Task 3: 联调说明、集成与交接

- [x] 写完整开发环境步骤：业务集合客户端拒绝、api部署/权限、私密HMAC环境变量、文本审核声明、查询索引、前端开关、双账号验收与故障停点。允许先验收无照片模块，不强制等待图片回调。
- [x] 全量npm test、typecheck、verify和api语法检查；独立最终复核；记录实际测试数、警告与远端未验项。
- [x] 更新HANDOFF/进度，记录用户改变前置顺序的授权和下一步；精准同步后实际目录复验；不部署或commit/push。

## 2026-11-05最终本地验证与评审

- 基线193项通过。本轮最终副本npm test为238项通过、0失败；typecheck/verify/api全部JS语法检查退出0。静态覆盖11页面、4组件、6Tab图标；仍有Node stripTypeScriptTypes ExperimentalWarning。
- 独立评审核查后端身份/事务/有界查询与固定SDK，发现已提交重试在幂等返回前重新审核的P2，已修正并覆盖纪念日及资料更新。后端35项API用例通过，固定wx-server-sdk4.0.2及实际database1.4.3主动事务实现已核对。
- 前端独立评审发现编辑中刷新导致版本静默更新的P2，纪念日及资料均改为保留编辑基线；显式放弃草稿/读取最新用于冲突恢复。复核确认这些问题已修正。
- 最后独立复核发现本地取消重试误清既有不确定请求编号的P2；前端子代理已补回归并将本地取消改为不确定状态(CANCELLED,uncertain=true)。随后子代理额度耗尽，未完成其最终报告和独立再次复核。主助手接手读取实际修正和新增用例，执行独立复现脚本，确认save/delete的取消后重试都保留同一requestId与完整原payload；并完成238项全量/类型/静态/语法验证。不将主助手复核写成独立评审全量结案。
- 20/20/1分页、第二页失败恢复、并行读取共享分页链、游标/重复数据拒绝、退出/切空间/隐藏回调、首次保存版本基线、不确定/隐藏成功/取消重试均有本地用例。SDK/VM替身不是云端索引/事务/审核/两账号或真机证据。
- 默认preview/businessEnabled=false保持；未部署、写云数据或创建集合/密钥，未改图片路由/权限/付费日志，不commit/push。
- 下一步用户执行docs/ops/nonphoto-dev-runbook.md第1–4节后台准备；收到完成反馈后助手切换开发配置，再验收真实持久化/两账号。不再默认等待图片回调。

实际项目验证（2026-11-05）：32份指定文件通过基线哈希保护同步；npm test为238项通过、0失败；typecheck/verify及api全部JS语法检查退出0。所有同步文件与副本一致，未部署/写云数据/commit/push。
