# 文字模式验收起点

2026-11-10。最新源码与HANDOFF顶部优先，旧runbook的preview、先切配置、待实现描述按日期视为历史。本页提供下一次人工验收顺序。最新api已部署、旧开发测试内容已重置；真实双账号/真机功能尚待验收，见[本轮证据](evidence/2026-11-10-empty-state-and-reset.md)。

## 范围与成功标准

先验收空间、邀请、资料、纪念日、分类/收藏、活动、待办、文字/贴纸日记与内容分享。成功须有最新api部署结果、开发者工具编译、双账号持久化/隔离与两台真机原生分享/界面证据；失败保留具体动作、时间、错误类别。照片继续关闭，定时生命周期清理与发布单独后置，不把文字验收当发布许可。

## 1. 复用已有准备

实际项目`/Users/guan/Developer/wechatmini`，已有开发环境`wechatmini-dev`；源码`runtime.mode=cloud`、`businessEnabled=true`。不要重新切回preview，不新建环境；旧测试空间已清空，从创建空间开始。

已记录完成：六集合`users/spaces/invites/categories/operations/anniversaries`、纪念日索引、api环境变量/调用权限、session.get修复及邀请单按钮。已有身份、数据库事务、512KiB传输、客户端私有权限、正常文本小样与回调客户端隔离证据分别保留，不重跑旧探针，也不由其推断图片可信回调已通过。

## 2. 已完成后台准备，从干净状态开始

已补齐collections/events/todos/diaries/diary_entries五集合，创建均选择所有用户不可读写；五个业务组合索引已建，最新api已部署。session.get读回当前无空间，新列表路由对已删除旧空间返回FORBIDDEN；不代表有效空间读写已验收。不要重复建集合、索引、部署或清理。readiness隔离部署仍是独立待办K。

三个Tab应显示无空间引导。先创建空间，再邀请第二账号；随后按功能少量录入验收内容。用户身份保留，旧内容已清理；旧邀请已失效，需要重新生成。文字模式无需media_files/media_usage/maintenance_jobs或后台任务。

## 3. 按功能验收并留证

按集中清单B（既有空间/邀请/资料/纪念日）→C（分类/收藏/活动）→D（待办）→F（文字/贴纸）→G（分享）。每项用少量合成内容：保存后重进/重启与另一端刷新，旧版本冲突、原请求重试、跨空间和退出撤权；分享另核验原生卡片与封面，不发送私人正文。

每项记录日期、版本/部署时间、账号角色（不用身份值）、动作、预期、实际与证据位置。明确区分用户反馈、直接观察和本地检查。失败保留未勾选，定位后复验；不靠改权限、升级规格、付费日志或批量审核绕过。

## 4. 照片与后台后置

照片前端关闭，禁止选图、读取图片内容与媒体云调用；冷启动/隐藏/退出仍清理本应用旧缓存（只列目录/删除），不因开关关闭而遗留私人图片。服务端`cloudfunctions/api/media/policy.js`的photoPolicy默认`enabled=false`、`trustedPipelineReady=false`及三个额度为0；`api/index.js`通过resolvePhotoPolicy读取该服务端文件，不读event或环境开关。可信链路就绪并经代码复核、配置正整数`spaceBytes/environmentBytes/dailyAttempts`及真实平台验收前，不能开放照片。内部扫描、游标/租约控制、重试和photo detach已有本地实现，生产可信入口、触发器、真实SDK成本/耗时、未知上传协调仍缺；不得据此执行真实删除。诊断仅见[独立方案](media-diagnostic-plan.md)，本轮不保存平台配置或重投图片。
