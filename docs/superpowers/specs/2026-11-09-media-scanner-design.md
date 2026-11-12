# 照片内部任务扫描器方案

2026-11-09。用户已确认最小范围并要求开始。本方案仅本地实现；不授权真实云操作。

## 范围与架构

新增 media/repository.js 和 media/scanner.js。前者只提供 media_files 的有界ID升序查询，后者扫描候选后调用现有worker.submit/expire/collect；生产api/index、handler、前端开关、接收器、SDK版本、权限与触发器均不改。不提供客户端工作API。

选择按 `_id` 全集合seek扫描而不是可变状态的offset分页：每次最多20条，after为上一页末条ID，满页返回nextCursor，少于20条表示本轮到尾。使用既有文档ID排序，不按状态分组加新复合索引。本方案成本是每轮也读取无任务/未知/已删除媒体；后续真实接入前必须测量成本与执行窗口，当前不配置扫描频率。扫描过程中新增到游标之前、失败、租约占用或状态变为可处理的记录，由下一轮从null开始重新扫描，单轮不是数据库快照。

## 调度规则

- bound + uploaded + queued：submit。审核failed只支持既有显式retry，本扫描器不自动retry。unknown不自动重投。
- bound + uploaded + submitting/accepted，submittedAt是非负安全整数且已满35分钟，photoStatus不是error：expire。已显示error的accepted记录不反复改revision；仍可由可信迟到结果解决。
- detached + reserved/uploaded，collectUntil缺省或合法非负安全整数且到期：collect。绑定文件、unbound意图、uploading/unknown、有效或非法租约一律跳过。扫描器不推定未绑定意图过期，不解除绑定、不手动释放额度。
- 实际成员、空间、条目绑定、任务领取与存储确认继续由现有worker事务核对。扫描结果不是权限或租约证据；并发扫描依赖worker持久领取与令牌保证副作用与退额幂等。原expire事务补已error即不重复过期的守卫，确保并发旧快照不会重复增加日记/空间revision；35分钟阈值及可信迟到回调规则不变。

## 接口与错误

createMediaScanRepository(db).listMedia(after=null) 返回最多20个仅含id/binding/uploadState/reviewState/photoStatus/submittedAt/collectUntil的内部快照；id来自_id，不信正文id，不输出fileID/cloudPath/owner/原始错误。查询必须校验数组、数量、ID合法、严格升序且大于after，非法响应整页拒绝。

createMediaScanner({repo,worker,now=Date.now}).runBatch({after=null}={}) 返回 scanned/submitted/expired/collected/skipped/failed/nextCursor。每条最多一个worker调用，成功计对应动作；false计skipped，异常计failed并继续，本次不再次尝试。输入非法在查询前拒绝MEDIA_SCAN_INVALID_INPUT；查询或坏页报MEDIA_SCAN_FAILED，不伪造空页、不泄露原始错误。失败页不推进游标；单条失败不阻塞后续ID，下一轮头扫重试。计数不含路径、身份、审核trace和原始错误。now与worker时钟需同源；无真实执行时长保证。

## 验证与交付

先失败测试，覆盖41条完整续扫、空页/满页尾部、状态变更与晚插入下一轮补偿、单条失败不饿死后续项、查询失败无副作用、非法/乱序/重复页拒绝、超时边界、未知阻断、有效租约、两个scanner同时争抢同记录。使用真实worker与事务替身验证审核只提交一次、回收只删除/退额一次、超时更新不改正文版本且不重复revision。

完成后独立评审，跑全量测试、typecheck、verify、相关JS语法，基线核对后精准同步。保持原分支、无初始commit，不git add/commit/push。真实SDK查询、耗时、成本、可信入口、游标持久化和从头重扫调度、可信回调及真实删除仍按集中清单后置。
