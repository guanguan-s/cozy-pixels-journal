# wechatmini 项目记忆快照

> 导出时间：2026-11-12
> 来源：DSH 记忆库（profile `desktop` 的 `memories.db`）
> 范围：仅本项目的事实类记忆（8 条，kind 为 `fact` / `other`）。不含个人反思、对话原文、跨项目规则和其他项目的记忆。
> 定位：这是**快照**，不是权威。使用时以 [`docs/HANDOFF.md`](../HANDOFF.md)、[`docs/ops/`](../ops/) 和当前源码为准；记忆条目会滞后于代码。

## 已知滞后项（导出时已核对）

- **测试数**：下面条目里的 238 / 243 / 432 均为历史轮次数字；HANDOFF 顶部为 2026-11-10 晚的 **465 项通过**。
- **git 状态**：条目中「无初始 commit、全 untracked」已过期；2026-11-12 已首次提交并推送 `main`（初始 commit `10b8b0a`）。
- **结构性事实未变**：照片前后端仍关闭、云模式配置、审核与权限判据均与源码一致。

---

## 1. 续接入口与生产照片门

> id `7eae57d1` · 2026-11-11

wechatmini（微信小程序，情侣空间）：续接先读 `docs/HANDOFF.md` 和 `docs/ops/acceptance-todo.md`，不要重做已通过的本地位检查。生产照片门是关的：`miniprogram/config/photos.ts` 里 `enabled:false`，客户端/事件/环境都无法打开正式照片。当前只有本地验证（432 个本地测试通过），没有真实 SDK、云环境、设备或平台审核验收；文档审查不等于发版验证。

## 2. 协作方式（用户在这个项目上的习惯）

> id `109ee2e3` · 2026-11-11

说「从当前断点继续，按模块推进」时，先读 `docs/HANDOFF.md`，只做已批准的当前模块，不重做已通过的 UI/配置检查；批准方式是「可以」这种短语，模块一个个验收，不要把客户端隔离说成整个审核系统。问「我没懂我们现在在干嘛」时，给一句话里程碑总结：过了什么、卡在哪、要不要他动手。说「ok 写交接文档 之后我另开任务」就更新交接和证据后停下，不继续下一模块。他纠正过「不是你问我你排查做到哪里的」——先查源码、日志、HANDOFF，再问他。官方没回复时不等，先做能做的非照片模块。

## 3. 照片流水线契约

> id `455e773c` · 2026-11-11

一次生成属于一篇日记，替换保留日记位置但产生新 `generation`/`version`，旧审核结果不能恢复已替换/删除的 generation。`media.prepare/upload/commit/status/read/cancel` 用可信成员/归属 + request-ID 载荷栅栏；未知上传结果保留证据/预占直到受控对账，删存储前必须确认对象确实不存在才能释放配额。扫描器用 `createMediaScanRepository(db).listMedia(after)` 做有界 `_id` 游标分页（每批最多 20），成功游标外部持久化，但完整扫描要能从 `null` 重启以捞回迟到插入；`worker.expire` 要守住 `photoStatus==='error'` 的事务幂等。`App.onLaunch` 冷启动只清理严格命名的照片缓存命名空间和旧 runId。

## 4. 审核与业务规则边界

> id `49214cdb` · 2026-11-11

1. `mediaCheckAsync` 的 accepted/cleaned 不等于回调送达，没观察到回调或可信 SOURCE 前，保持 `invoke=false`，不要猜 SOURCE、不要为过审开付费日志。
2. 情侣空间：提交即保存记录和归属，后台审核只更新状态，失败不回滚已保存数据；读取要求 pass + 当前成员 + 当前引用 + `gcState=live`。
3. 退出后立即失去旧空间权限是合理业务规则，不是缺陷；要测的是响应丢失时用 `session.get` 确认、以及旧请求不影响后续空间。
4. 贴纸插入用 `diary_days.entryOrder` + `beforeEntryId`，同一锚点并发按提交顺序稳定；顺序版本变化让旧游标失效。
5. 邀请重生成使旧邀请失效，配对或退出使剩余邀请失效。

## 5. 私有权限与回调隔离的验收判据

> id `e426af18` · 2026-11-11

1. **私有权限通过标准**：下载、URL 取文件、上传三项都被明确拒绝，服务端前后对比和过期时间要匹配同一个 `probeId`，云和本地清理都要确认；下载 `-403003` 只说明下载 URL 为空，还要同一文件的 URL 取用被拒；`status=1` 必须在无 URL 且有明确权限拒绝原因时才算通过；上传 `-503002` 是明确拒绝；文件不存在、网络、超时、未知错误都不算通过。
2. `readiness-media-callback` 是惰性接收器，不持久化不处理审核结果；`wx_client`/`wx_devtools`/`wx_localdebug` 来源会得到 `CLIENT_SOURCE_REJECTED`，其它来源是 `SOURCE_UNCONFIRMED`；`callbackControl` 只确认固定接收器，不接受任意函数名或客户端伪造 SOURCE。
3. **客户端隔离成功**要看到平台级 `PERMISSION_DENIED` 或 `FUNCTIONS_PERMISSION_DENIED`，且没有冲突的网络/超时/函数缺失信号；函数内部拒绝和裸 `-1` 不算。
4. **清理**要官方 `STORAGE_FILE_NONEXIST` 或明确 HTTP 404，SDK 可能把官方信号包成 `errCode=-1`，裸 `-1`、权限、403/500、网络错误都不能当「文件不存在」的证明。

## 6. 云模式与会话

> id `47c77c42` · 2026-11-11

云函数里用 `cloud.getWXContext()` 取 `tcbContext`，运行时 `runtime.mode='cloud'` 且 `businessEnabled=true` 时才算真正云模式。`session.get` 返回 `hasUser`/`hasSpace`，用来判断「有用户无空间」的初始态；修复后真实会话已恢复，但真正的双用户/双设备验收仍未做。邀请入口已收敛为单按钮「邀请另一半」。本地 243 个测试通过不等于云上事务/索引/权限验证。

## 7. 无照片模块（纪念日等）

> id `0f51e384` · 2026-11-11

`anniversary` 提供 list/save/delete，走成员鉴权、scene-4 文本检查、字段/日期校验、revision 事务、幂等、20 条分页，游标绑定 `spaceId/revision/order/id`。重试保存/删除要带原 `requestId` 和完整载荷；编辑版本/顺序要冻结，绝不静默 rebase。本地 VM/SDK 238 个测试通过，不是云事务/索引/权限/双账号/设备证据。

## 8. 仓库状态（2026-11-12 更新）

> id `e9b77248` · 2026-11-12

仓库已于 2026-11-12 首次推送到 GitHub 私有仓库 `guanguan-s/wechatmini`（<https://github.com/guanguan-s/wechatmini>），默认分支 `main`（原 `codex/mvp-foundation` 已重命名），初始 commit `10b8b0a`，共 285 个跟踪文件；HANDOFF 顶部已同步记录。原「零 commit、全 untracked、无 commit/push」的状态已结束，勿再引用。

---

## 恢复与更新方式

- **给新会话用**：把本文件交给新的 DSH 会话，或直接说「读 `docs/memory/wechatmini-memory.md` 再开工」。
- **回查原始条目**：按上面的 `id` 前缀在记忆库中检索即可（`memories.db` 的 `memories` 表，`id` 前缀唯一）。
- **保持新鲜**：源码或验收状态变化后，先改 HANDOFF，再回来更新本文件对应小节，并同步更新「已知滞后项」。
