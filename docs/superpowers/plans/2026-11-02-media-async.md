# 合成图片异步审核 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans逐模块执行，先失败测试后实现。已批准设计：../specs/2026-11-02-media-callback-probe-design.md。

**Goal:** 固定JPEG受理、跨页面恢复、真实来源观察、traceId与代次关联、补偿清理；真实来源核对后再锁定可信来源。

**Architecture:** readiness处理身份、提交、查询、清理；独立接收函数仅记录有界观察。readiness_probes中的固定media-active文档保留一份在途探针，随机probeId为代次；事务防止重复提交和旧代次污染。环境同时只运行一份开发探针，其他身份不能读取或替换；清理失败不释放占位。该限制只用于能力验收，不是正式照片架构。

**Tech Stack:** 云Node16.13.1、wx-server-sdk4.0.2，本地Node24，既有TypeScript版本。

## Global Constraints

- AppID wx7f02dd2e11a071cb；环境wechatmini-dev-d7gwuxyqt2ff2e0a2。
- runtime.mode=preview、canStartCloudBusiness=false；不改正式照片或共享后端。
- 固定512KiB JPEG，服务端复用testImage SHA256白名单；不接受相册、任意URL或路径。
- mediaCheckAsync version2/mediaType2/scene4，35分钟期限，受理后返回；不轮询、不自动重复投递。
- 不猜wx_trigger；本轮SOURCE只观察，整体始终未通过，待真实结果与推送配置核对后单独锁定。
- URL/fileID/OPENID不返回客户端、不打印原始事件。后台由用户操作。
- 无初始commit且实际目录不在写入沙箱：基线哈希+新临时副本，精准同步，不创建提交或清理无关内容。

### Task 1: 提交、恢复与身份

Files: cloudfunctions/readiness/media-check.js；readiness/index.js、config.json；tests/cloud/media-check.test.cjs。
Interfaces: startMedia(cloud,openid,imageBase64)、queryMedia(cloud,openid,probeId?)、finishMedia(cloud,openid,probeId)；返回mediaProtocolVersion=1及有界media字段。

- [x] 失败测试：无身份/错误图零副作用、记录先于上传、参数固定、URL不泄露、一次提交、响应丢失查询恢复、其他身份拒绝、异常保留意图。
- [x] 运行node --test tests/cloud/media-check.test.cjs确认功能不存在失败。
- [x] 实现登记后上传/下载SHA核验、临时取址、先登记submitting再调用接口、事务写traceId；重复start返回同一份已有探针而非再投递。
- [x] 定向测试通过；基础115项仍通过。

### Task 2: 来源观察与关联

Files: cloudfunctions/readiness-media-callback/index.js；tests/cloud/media-callback.test.cjs。
Interfaces: 平台事件MsgType/Event/appid/version/trace_id/errcode/result，可信SOURCE来自getWXContext；不接受event自报来源。

- [x] 失败测试：客户端链拒绝、坏事件不存储、早到有界保留、trace匹配才显示、晚到/重复/未知trace/过期/关闭无复活、review/risky和技术错误不通过。
- [x] 运行node --test tests/cloud/media-callback.test.cjs确认失败。
- [x] 实现事务关联当前代次，submitting时最多3份不重复trace观察；accepted时只接受匹配trace。未知来源只观察，不标可信、不存任意事件包。
- [x] 定向测试通过。保留既有isolationControl协议与客户端拒绝行为。

### Task 3: 清理与客户端入口

Files: media-check.js、miniprogram/services/media-readiness.ts、cloud-readiness.ts、pages/cloud-check/index.ts及wxml；tests/cloud/media-client.test.cjs和check-page.test.cjs。
Interfaces: 三按钮提交/恢复查询/清理，串行手动操作；查询缺省probeId由服务端按当前身份恢复；客户端代次只用服务端probeId。

- [x] 失败测试：文件删除后确认不存在才移除记录；未知fileID/删除失败留记录，关闭后回调不写入；旧代次清理不可删新代次；页面重入能查询恢复，提交失败不自动重试；七类检查互斥，重试清旧结果。
- [x] 实现关闭锁、文件删除及不存在确认、移除文档后count验证；异常保留专用路径，整体不通过。
- [x] 实现前端协议校验、固定图读取、三个手动按钮和各阶段独立显示；不后台轮询。
- [x] 全量npm test/typecheck/verify、node --check、独立只读评审。
- [x] 编写docs/ops/media-async-runbook.md，精确写回实际项目并校验哈希。

### Task 4: 用户远端验收与来源锁定

- [ ] 用户部署两个变更函数；核对既有消息推送列表和精确invoke=false规则，不重复创建。
- [ ] 一次提交，手动查询直至回调到达（官方最长30分钟），记录traceId与SOURCE；SOURCE未确认是预期状态。
- [ ] 核对真实运行时来源与路由，确认可信来源依据后再实现精确来源锁定；不把一次自报事件当认证。
- [ ] 用户清理；资源与记录确认消失后留档证据，Task0此项才可结案。

## 执行记录

2026-11-02：基线115项通过。各模块先观察失败再实现；最新全量137项通过、0失败，typecheck/verify及三份node --check退出0。独立只读评审相关35项通过、未发现阻断/重要问题；另补3项异常验证通过。仍有stripTypeScriptTypes ExperimentalWarning。未远端部署或真实图片受理，Task4等待用户证据。
