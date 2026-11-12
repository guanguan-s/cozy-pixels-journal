# 内容分享“发给TA”实施计划

用户确认开始，沿用已批准设计；不部署、不发送消息/卡片，原生分享/双账号/真机入集中待办；不commit/push。

目标：活动新建保存后可选分享；日记有可展示文字/贴纸时仅首次创建者提供分享入口，重进恢复；卡片仅白名单像素封面/通用标题，query为非授权凭证的空间/目标ID。独立接收页重新确认当前空间和后端成员资格后才跳已有内容页，不自动加入或泄露正文。

- [x] 后端：先写share.prepare/resolve失败测试，实现固定字段、成员/对象隔离、缺失/空页拒绝、日记creator判定与独立再鉴权；首次day创建保存私有createdBy，旧缺失字段不猜作者。
- [x] 前端：先写VM回归，实现安全卡片helper/元数据服务、活动新建成功分享操作区及日记入口、始终安全fallback、hide/space switch/异步失败禁用、shared-content接收页。
- [x] 复核：独立只读评审并修复，全量test/typecheck/verify/API语法；更新集中待办与HANDOFF；基线哈希精准同步，实际目录复验。

不增加分享token/授权旁路，不返回正文/私有身份到分享元数据。任何失效分享回退通用中性入口，避免默认截图。

## 本地验证

全量334通过0失败，typecheck/verify及16份API JS语法退出0；静态12页面/4组件/6Tab图标。新增API6项及前端11项经过失败复现后实现通过；独立复核P2（可选分享metadata拖住日记主loading）先红后绿并确认关闭，其余未发现有依据P1/P2。Node ExperimentalWarning保留。

真实部署、原生菜单/卡片/封面、双账号/真机/接收redirect等列集中待办G节。没有发送消息/卡片、后台/云数据/密钥权限操作或commit/push。精准同步后实际目录检查由脚本补记。

### 本轮实际目录验证记录

已按本轮baseline哈希精准同步22份文件并逐份读回一致；实际目录npm test 334通过、0失败，typecheck/verify及16份API JS语法均退出0。日志`/private/tmp/wechatmini-content-share-actual-test.log`。独立只读评审无有依据P1/P2；Node ExperimentalWarning保留。之后只补记文档，不另算测试轮次；真实部署/人工验证仍待集中清单执行。

