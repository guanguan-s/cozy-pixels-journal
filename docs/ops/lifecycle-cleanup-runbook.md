# 关闭空间清理：本地实现与后续接入边界

最新源码与HANDOFF顶部优先（2026-11-10）。本文件说明本地内部能力，不是已部署/启用证明。本地已有清理、photo detach、媒体worker与扫描，以及本轮内部maintenance/controller租约/成功页游标控制；控制状态使用maintenance_jobs，客户端不可读写。`api/index.js`未接入它，`handler.js`没有清理动作，`config.json`没有新增触发器；没有独立清理云函数、开关或定时任务。上传现有api也不会自动执行清理。不要在控制台手动运行代码、修改旧空间时间或批量删除真实数据来测试。

## 当前能力

- `cloudfunctions/api/maintenance/repository.js`导出`createCleanupRepository(db)`，复用现有数据库事务适配器。
- `cloudfunctions/api/maintenance/cleanup.js`导出`createCleanupService({repo,now})`；`now`默认为`Date.now`，测试通过依赖注入控制时间。
- `service.runBatch()`开始一轮扫描，`service.runBatch({after: previous.nextCursor})`继续；完整扫描到`nextCursor=null`后，下轮从头开始。游标只是遍历位置，不是成功记录，失败空间必须在下一完整扫描重试。
- 每次最多5个候选空间，每空间最多20条记录；每批只处理首个非空集合，不在单次调用内循环清空整个空间。底层清理服务不自行持久化游标；本轮内部controller在maintenance_jobs保存租约和成功页游标，仍无生产调用方。
- 返回`scanned/removed/purged/skipped/failed/nextCursor`。`removed`包含删除业务记录及收缩邀请记录的条数；`purged`只计实际删除的空间文档。`skipped`表示事务复核不满足条件或快照已变化，不能当成清理成功。`failed`可能是查询/事务/不支持记录导致，不输出原始SDK异常、正文或身份。候选查询失败抛出固定`CLEANUP_SCAN_FAILED`。

## 删除条件与范围

每批事务重新核对：空间文档ID对应目标、state为closed、members是空数组、closedAt为合法服务端毫秒时间且已满30×24小时、purgeAfter不早于closedAt+30天且已到期、revision合法。缺失、异常、仍有成员或尚未到期均不删除。第一次查询到期不等于获得删除许可。

固定处理顺序：`diary_entries → media_files → media_usage → diaries → events → todos → collections → categories → anniversaries → operations → invites`。每条文档按查询所得真实文档ID重新读取并核对spaceId；事务还写space.revision，和退出/业务更新共享冲突点。候选快照变化则跳过本批，待下轮读取最新数据。

所有集合均查询为空、空间revision仍与查询前一致时，最后才删除空间文档。部分清理后发生异常不删除空间；单批事务失败整批回滚，可反复运行。执行成功但响应丢失时，下次按数据库现状继续，不补造已删除数据。

`users`及其currentSpaceId不被修改；其他空间、开发readiness探针、私有权限规则及小程序本地资源均不在范围内。旧成员进入新空间后，清理旧空间不会退出新空间或改其资料。

## 邀请与照片边界

邀请文档保留原哈希文档ID，只写`{revokedAt: 清理时间, tombstone: true}`，移除spaceId、consumedBy、时间历史和其他关联。接受旧token仍因revokedAt被拒，旧请求不能重新创建已存在的哈希文档。**不要删除这些tombstone，也不要给invites设置过期自动删除。** 清理不保存或输出明文邀请token。

清理支持text/sticker/photo：遇到photo条目先在事务中解除当前绑定；media_files的unbound意图关闭为detached，detached交由内部回收worker处理。只有媒体已标deleted且用量字节为0，才能移除相关归属/用量记录；回收未完成、上传在途或未知继续保留归属与空间，不能跳过。未知日记kind仍使该批失败回滚，更早已提交批次不恢复。内部worker已有引用核对、删除确认及失败重领，不等于真实云文件已回收；清理服务不扫描存储、不猜fileID、不手改状态退额。

## 后续需单独接入和授权的工作

当前没有可操作的清理云函数入口；**本轮无需用户部署或配置**。真实定时删除不属于本轮授权。后续接入任务必须做到：

1. 在固定服务端入口使用当前环境数据库，拒绝客户端调用及事件注入身份/集合/空间/保留期；保留现有完整函数权限，不触及图片接收器invoke=false。核实真实触发器上下文后接入，不能套用图片SOURCE猜测。
2. 内部controller已有短事务租约、成功页游标与失败补偿：页异常保留原游标，单条failed随页推进并在下一轮头扫补偿，nextCursor=null结束本轮，下次从null开始。仍须确定真实单次云函数预算、触发频率与执行窗口；维护集合maintenance_jobs客户端不可读写。内部库有界，不等于真实SDK耗时或资源点已经验收；本轮不创建调度器或自动唤醒。
3. 接入获准后，才在开发者工具顶部云开发→现有开发环境→数据库→目标集合→索引管理核对下表。非唯一、字段依次升序；已有同字段同方向索引复用，不删除原索引、不重建集合。无需现在提前操作。

| 集合 | 建议索引名 | 顺序（均升序） |
| --- | --- | --- |
| spaces | cleanup_state_due_id | state、purgeAfter、_id |
| diary_entries | cleanup_entry_space_id | spaceId、_id |
| media_files | cleanup_media_space_id | spaceId、_id |
| media_usage | cleanup_usage_space_id | spaceId、_id |
| diaries | cleanup_diary_space_id | spaceId、_id |
| events | cleanup_event_space_id | spaceId、_id |
| todos | cleanup_todo_space_id | spaceId、_id |
| collections | collection_space_id（已列于集中清单A） | spaceId、_id |
| categories | category_space_id（已列于集中清单A） | spaceId、_id |
| anniversaries | cleanup_anniversary_space_id | spaceId、_id |
| operations | cleanup_operation_space_id | spaceId、_id |
| invites | cleanup_invite_space_id | spaceId、_id |

日历使用的spaceId/date/_id和纪念日spaceId/order/_id索引不等同于此处spaceId/_id查询索引。上述仅为代码查询所需索引清单，真实控制台/SDK是否需要及能否创建仍待核实，不能记成已经建成。

4. 使用另行批准的合成数据验证到期前、刚到期、存活成员、跨空间、超过20条、并发触发、失败回滚和响应丢失。不要缩短真实空间保留期，不使用私人正文或照片。记录测试编号、计数、耗时和错误类别，不采集OPENID/token/正文/带权限链接。
5. 确认邀请哈希拒绝记录保留、旧请求无效、新空间会话不变、所有内容确实清空且没有文件漏回收后，才讨论启用真实定时删除。未知kind及未确认回收的媒体仍会阻断，不能为让任务通过而跳过它们。

集中待办见`acceptance-todo.md` H节。本地测试不代表云端部署、真实事务/索引/配额、定时触发或文件回收已经通过。
