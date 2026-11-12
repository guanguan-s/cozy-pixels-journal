# 情侣像素生活空间 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. If the user explicitly chooses delegated execution, superpowers:subagent-driven-development is an alternative. Steps use checkbox (`- [ ]`) syntax for tracking.

> **2026-11-05执行顺序调整（用户已确认）：** 图片异步回调仍待人工核查；先推进不依赖照片的空间、资料与纪念日，并允许按模块准备/执行开发环境联调，不再以图片回调未通过阻止这些模块。默认开关在后台准备前保持关闭；后台操作由用户按完整步骤执行。图片、整体云能力与发布验收仍需各自证据，不能连带放行。当前资料/纪念日执行补充见[2026-11-05计划](2026-11-05-anniversary-profile.md)，操作说明见[无照片开发联调](../../ops/nonphoto-dev-runbook.md)。

**Goal:** 完成可供不同情侣注册使用、数据彼此隔离的微信小程序首版：日历、纪念日、活动收藏、待办、共同图文日记、插入式贴纸、手动分享与安全退出。

**Architecture:** 微信原生小程序调用一个按业务模块拆分的 API 云函数，数据库和私有图片存储只由服务端访问。另设内容安全回调函数与定时维护函数。先验证正式账号、权限和成本，再构建完整业务；测试号阶段只验证本地界面，不承载真实两人共享数据。

**Tech Stack:** 小程序 TypeScript / WXML / WXSS；云函数 JavaScript CommonJS / `wx-server-sdk`；CloudBase 传统文档型数据库与私有存储；本地 Node 内置 `node:test`，前端 `tsc --noEmit`。具体 SDK 版本、Node 云端运行时与基础库版本在 Task 0 实测后记录并锁定，不使用未经核实的「latest」作为发布依赖。

## Global Constraints

- 设计基线：`docs/superpowers/specs/2026-10-29-couple-space-design.md`。当前只制定计划，没有实现或真实环境验证。
- 底部固定三个 Tab：**日历／活动／我们**。
- 首页从上到下：空间名、左右滑动的纪念日卡片、完整月历、选中日期的内容。
- 一天一页共同日记；只能修改、删除自己添加的内容；允许在已保存文字或照片之间插入贴纸，按内容位置展示。
- 照片提交成功即保存记录和归属关系，再后台检查、更新状态；检查失败不丢记录，重新打开可查询结果。
- 活动只需要日期，不需要几点；收藏可多次安排；待办可勾选完成。
- 一个微信账号同时只能属于一个正在使用的空间。
- 一人退出仅撤销其访问，剩余成员保留使用；最后一人退出后关闭，满 30 天清理。
- 首版免费使用，不放广告。不包含收费、公开社区、自动推荐、自动消息提醒、实时协同编辑、自由拖拽贴纸编辑器。
- 用户优先选择个人主体。截图是小程序测试号，不能视为正式小程序注册完成。
- 付费套餐、续费、升级和按量计费必须先讨论。不要用付费开通绕过计划前置条件。
- 不保存用户截图中的 AppSecret；不把密钥、access_token 或管理凭证放到前端、测试数据或仓库。
- 当前 Git 仓库无提交。执行时先检查工作区；按任务精确暂存，提交遵守实际权限，不顺带提交无关文件。

---

## 1. 实施顺序与可验收结果

| 顺序 | 交付 | 通过条件 |
| --- | --- | --- |
| 0 | 正式账号与云能力验证记录 | 主体、类目、云资源成本、内容安全与私有图片链路可行 |
| 1 | 可导入工具的项目、三个 Tab 与日期逻辑 | 工具编译成功，月历与纪念日跨月跨年正确 |
| 2 | 身份、空间、邀请与退出 | 两账号可加入且权限、并发与退出规则正确 |
| 3 | 纪念日管理与日历当天视图 | 可管理纪念日，切日切月无旧响应串入 |
| 4 | 收藏、日期活动和待办 | 收藏反复安排，改日期两端更新，待办幂等 |
| 5 | 共同文字日记和贴纸 | 同日唯一，已保存内容间可插贴纸，并发保留，位置稳定，仅作者可改删 |
| 6 | 私有照片、审核和回调 | 先保存归属后检查，重进可看状态；检查通过后共享图片，退出后不能读取 |
| 7 | 手动分享、入口恢复和异常状态 | 分享不泄露正文，非成员打不开，失效邀请可处理 |
| 8 | 定时清理、成本与运行维护 | 满 30 天清理可重试，资源有监测和停写策略 |
| 9 | 真机验收与发布准备 | 用户核心流程与另一空间隔离通过，发布条件逐项有证据 |

不预估审核通过日期。每一项先完成可独立验收的结果，再进入下一项；不把接口写完或模拟数据页面当作功能完成。

## 2. 文件布局与职责

以下路径是计划创建的文件，当前尚不存在。小程序页面目录中的四件套统一为 `index.ts`、`index.wxml`、`index.wxss`、`index.json`。

```text
project.config.json                    # 导入设置；不包含密钥
project.private.config.json            # 本机 AppID/工具配置，忽略提交
package.json / package-lock.json       # 类型检查与本地测试的锁定依赖
tsconfig.json / .gitignore / README.md
miniprogram/
  app.ts / app.json / app.wxss
  config/runtime.ts                    # 环境 ID、构建模式；没有服务端凭据
  types/api.ts                         # 请求、响应和页面展示类型
  services/api.ts                      # 云调用、错误转换、会话失效处理
  services/session.ts                  # 当前空间上下文、退出结果确认与按空间清理
  services/private-media.ts            # 图片压缩、逐张上传、内存缓存、临时文件清理
  utils/date.js / date.d.ts            # 纯日期函数，前端与本地测试复用
  utils/latest-request.js / .d.ts      # 页面的请求序号和日期切换防串页
  utils/share.js / share.d.ts          # 通用卡片标题与安全路径
  styles/tokens.wxss                   # 颜色、间距、像素边框
  assets/                             # 原创像素封面、头像、贴纸、Tab 图标
  components/
    month-calendar/                    # 完整月历、日期标记、选日事件
    anniversary-carousel/              # 横向滑动纪念日
    day-agenda/                        # 活动、待办、日记入口
    diary-entry/                       # 作者、正文／图片／贴纸与本人编辑菜单
    sticker-picker/                    # 随包贴纸选择
    activity-card/                     # 收藏卡片
  pages/
    onboarding/                       # 创建空间、隐私说明
    invite/                           # 明确接受邀请，不自动入空间
    calendar/                         # 首页 Tab
    activities/                       # 活动 Tab
    us/                               # 我们 Tab
    space-settings/                   # 名称、封面、成员、退出
    anniversaries/                    # 纪念日列表与编辑表单
    activity-detail/ / activity-edit/  # 收藏详情与编辑
    event-edit/                       # 日期活动编辑
    diary/                            # 选定日期的共同日记与条目编辑
    share-entry/                      # 内容卡片入口，鉴权后跳目标页
cloudfunctions/
  api/
    index.js / package.json / config.json
    lib/identity.js                   # 云上下文身份
    lib/errors.js / validate.js        # 错误码、字段白名单与长度／日期检查
    lib/repository.js                 # 云数据库访问与事务适配
    lib/access.js                     # 空间／对象权限和空间事务锁点
    lib/mutation.js                   # 幂等与版本冲突
    lib/moderation.js                 # 微信内容安全调用
    lib/media-store.js                # 私有文件读写，仅服务端使用
    modules/session.js / space.js / anniversary.js
    modules/calendar.js / collection.js / event.js / todo.js
    modules/diary.js / media.js
    domain/membership.js              # 纯空间状态规则
    domain/entry-policy.js            # 日记作者权限
    domain/entry-order.js             # 保存后插入贴纸的纯顺序操作
    domain/media-policy.js           # 检查状态、引用与回收条件
    domain/cleanup-policy.js          # 关闭与到期边界
  security-callback/index.js / package.json
  maintenance/index.js / package.json / config.json
scripts/
  prepare-functions.mjs               # 将服务端公共模块复制到辅助函数构建目录
  verify-project.mjs                  # 页面路径、贴纸目录与构建配置校验
tests/
  helpers/fake-repository.cjs         # 仅为事务业务测试提供带版本检查的内存适配
  helpers/harness.cjs                 # 构造固定时间、合成身份与注入依赖的服务
  domain/*.test.cjs                   # 日期、权限、成员、幂等、清理策略
  api/*.test.cjs                      # 带注入依赖的业务模块契约测试
  flows/*.test.cjs                    # 两个空间、退出和回调的组合测试
docs/ops/
  account-readiness.md                # 主体、能力与资源实测，禁止存密钥
  data-model.md / api-contracts.md
  database-indexes.json / access-rules.json
  devtools-runbook.md / release-checklist.md
  moderation-runbook.md / retention-runbook.md / cost-model.md
docs/acceptance/mvp-checklist.md
```

API 函数内部模块化，不让每个动作都变成一个独立部署单元。辅助云函数不能跨部署目录 `require('../api/...')`；用 `prepare-functions.mjs` 复制实际使用的公共文件到各自 `generated/`，构建产物忽略提交并在部署前生成。不复制前端代码和任何密钥。

原生 `tabBar` 足够满足首版，暂不实现自定义 TabBar。页面和可复用组件各自管理自己的四件套，不建通用页面工厂或表单框架。

## 3. 数据模型与一致性

所有记录的 `createdAt/updatedAt` 为服务端时间戳。日期字符串固定为 `Asia/Shanghai` 的 `YYYY-MM-DD`。`version` 从 1 开始；更新、删除带 `expectedVersion`。

| 集合 | ID / 关键字段 | 用途 |
| --- | --- | --- |
| `users` | ID 为可信 OPENID；`currentSpaceId: string|null`，`displayName`，`avatarKey` | 服务端维护唯一当前空间，不向对方返回原始 OPENID |
| `spaces` | 随机 ID；`name`，`coverKey`，`members`，`everPaired`，`state: open|closed|purging`，`closedAt`，`purgeAfter`，`revision` | `members` 最多 2 人；保留作者展示快照，前端使用独立公开成员 ID |
| `invites` | `tokenHash`，`spaceId`，`expiresAt`，`consumedBy`，`revokedAt` | 原始随机 token 只发邀请方，不存明文；默认 24 小时有效、一次使用 |
| `anniversaries` | `spaceId`，`name`，`date`，`order`，`version` | 一次性公历日期；按 order、ID 稳定排序 |
| `categories` | `spaceId`，`name`，`order`，`version` | 创建空间事务同时放入美食、旅游 |
| `collections` | `spaceId`，`categoryId`，`title`，`note`，`addressText`，`referenceUrl`，`mediaIds`，`version` | 长期收藏；链接仅展示／复制，不抓取、不嵌 web-view |
| `events` | `spaceId`，`date`，`title`，`note`，`collectionId|null`，`collectionTitleSnapshot`，`version` | 日历活动；删除收藏不删除此记录 |
| `todos` | `spaceId`，`date`，`text`，`completed`，`version` | 日期待办；双方可改 |
| `diary_days` | ID 为 `spaceId:date`；`spaceId`，`date`，`createdBy`，`activeEntryCount`，`entryOrder: string[]`，`orderVersion`，`version` | 首条记录保存时创建；entryOrder 仅存条目 ID；检查中／未通过／失败均计入记录数，删光后取消月历标记 |
| `diary_entries` | `spaceId`，`dayId`，`authorId`，`kind: text|image|sticker`，`text|mediaId|stickerKey`，`version` | 独立条目，按 diary_days.entryOrder 展示；创建时间只作记录，不作为插入位置 |
| `media` | `spaceId`，`uploaderId`，`fileId`，`sha256`，`bytes`，`checkState`，`checkAttempt`，`traceId`，`checkSubmittedAt`，`attachedTo`，`gcState`，`gcQueuedAt`，`gcAttempts`，`lastGcError` | 检查状态 `unsubmitted|pending|pass|rejected|failed`；回收状态 `live|queued|deleting`；检查与回收分开，成功删文件后才删该索引 |
| `operations` | ID 为用户、动作、`requestId` 的摘要；`spaceId`，`result`，`expiresAt` | 幂等结果，不存正文；默认保留 7 天 |

需要的复合索引写入 `docs/ops/database-indexes.json`：`spaceId+date`（events/todos/diary_days），`spaceId+dayId+createdAt`（diary_entries），`spaceId+categoryId+createdAt`（collections），`spaceId+order`（categories/anniversaries），`tokenHash`（invites），`state+purgeAfter`（spaces），`checkState+checkSubmittedAt`、`gcState+gcQueuedAt`、`attachedTo+createdAt` 与 `traceId`（media），`expiresAt`（operations）。唯一约束优先用确定性文档 ID 和事务，不假定普通索引具有唯一性。

### 并发规则

- 创建／接受邀请／退出事务先读写 `users` 与 `spaces`，同一空间成员和 `currentSpaceId` 必须同时改变。
- 所有用户写操作在事务内重新读空间，并更新 spaces.revision，让并发退出与旧成员写操作发生冲突；文字检查在事务外、保存前执行，照片检查在归属事务提交后执行。外部调用均不放进数据库事务，保存时重新鉴权。
- 普通写操作提交成功后如网络断开，在仍有权限时重试同一 `requestId` 返回原业务结果，不再次弹分享提示；返回缓存前重新鉴权。退出响应丢失按后面的会话确认流程处理，不要求无权重试仍返回旧成功结果，也不恢复旧权限。
- 同日首条日记容器、条目、entryOrder、计数与照片归属在同一事务中保存。首次创建时有可展示内容才返回 `shareSuggested=true`；只有 pending 照片时返回 false。`diary.list.shareEntryAvailable` 根据当前可展示内容和 createdBy 计算，保证首次创建者重进仍能分享；补写、重进和重试不重复弹提示，删空再写不重置 createdBy。
- 收藏转日历保存标题快照；后续改收藏不自动改已经安排的活动。活动改日期，旧新日期数据都重新加载。
- 普通列表每页最多 20 条；category.list、anniversary.list 也支持 cursor 并返回 nextCursor，按 order、ID 稳定排序，不设置未经确认的 20 条总数上限。分类选择器、活动分类栏、纪念日管理与首页轮播按页读取，直到 nextCursor=null；后续页失败提供重试，不能把首 20 条当完整结果。月历按月汇总。日记按 entryOrder 切页，游标携带 orderVersion 与 lastEntryId；插入／删除使顺序版本变化时返回 CONFLICT，前端重新加载，不用过期游标漏掉插入项。Task 0 实测单日顺序索引的文档、事务包体，公开前以测得结果确定单日条目上限，不存正文／图片进顺序数组。

### 贴纸插入与位置规则

- 首版用日记容器中的 entryOrder ID 数组作为顺序索引。客户端只提交锚点，不上传整个顺序数组；服务端在同一日容器事务内重读并插入。
- `diary.add.beforeEntryId` 仅允许 kind=sticker：传相邻内容中右侧条目的 ID，表示插在该条目前；不传或为 null 表示末尾。可插在任意成员内容旁边，但不移动已有内容或改变作者。
- 锚点必须属于同空间同一天且仍在 entryOrder；锚点已删除返回 CONFLICT，让用户刷新并重新选位置；跨日／跨空间锚点返回不可访问。
- 双方并发插入同一锚点时，事务重试读取最新数组，均插在锚点前，按实际提交顺序稳定排列。删除仅移除本人条目 ID；替换图片沿用条目 ID；检查回调不修改 entryOrder 或 orderVersion。

### 已保存、检查与分享状态

- media.upload 先持久化上传意图与额度预留，再上传私有文件并确认元数据；成功后为 `checkState=unsubmitted, gcState=live, attachedTo=null`，不启动内容检查，此时显示「已上传，尚未提交」。检查状态不替代上传进度；未完成上传确认的媒体不可绑定。
- diary.add／diary.update／collection.save 提交时原子保存业务条目与 attachedTo，再将新照片置 pending、checkAttempt 从 1 开始。提交成功返回 saved=true，即使检查提交接口随后报错，也不回滚业务记录。
- 提交完成后发起异步检查；持久化的 pending 且 traceId 为空记录用于恢复未成功投递的任务，不能依赖云函数返回后的未等待 Promise。提交检查失败则将当前代次置 failed，并保留文件、条目和归属，供用户明确重试。
- checkState=pending／rejected／failed 都返回占位与状态，不向客户端返回实际图片；pass 且当前成员资格、当前引用与 gcState=live 均成立才可读。重新打开由服务端返回最新状态。
- activeEntryCount 统计已保存条目，与照片是否通过分开；所有已保存照片均计入日历标记。可展示内容指提交前检查通过的文字、白名单贴纸、或当前图片已 pass 的条目。
- 首次创建者的分享入口只在存在至少一项可展示内容时可用；只有 pending 照片时等待。diary.list 返回 shareEntryAvailable 供重进恢复按钮，后台结果到达不自动弹发送界面。已有文字／贴纸时，不必等待本页所有照片通过；卡片仍不含私人图片或正文。

### 上传失败补偿与额度预留

Task 6 开始时必须把以下失败分支落实到上传适配与测试中。执行默认路线为先持久化上传意图、再上传、最后确认元数据；可复用 media 记录保存意图，不强制新增任务集合。若实际 SDK 能力要求其他方案，仍须满足相同约束并记录选择，不把本条当成已实现或已证实的文件泄漏。

- 上传前，在数据库事务中登记 requestId 对应的固定 mediaId、可重复定位的文件路径、预期字节／摘要、上传进度与额度预留。同一 requestId 必须复用同一意图和目标路径；若字节、摘要或用途不匹配则返回 CONFLICT，不能覆盖原文件。首次登记或额度预留失败时，不创建存储文件。
- 文件创建成功但最终元数据确认失败时，上传前的持久化意图仍提供定位依据。重试先核对原路径和文件状态，继续确认同一媒体或执行补偿，不生成第二个随机文件。最终确认完成前不能返回 media.upload 成功，也不能绑定到日记或收藏。
- 文件创建结果不明、调用中断或响应丢失时，不立即认定文件不存在，不释放预留；恢复／补偿任务须考虑仍在执行的上传和迟到结果，保留定位依据直到结果可确认。
- 确认未创建文件时，原子释放预留；确认已创建时，将预留转换为实际占用且只转换一次。若放弃上传，先定位并回收文件，确认无文件且不会再由旧上传写入后，才释放预留或实际占用。存储或数据库暂时失败时保留可重试记录，不能先删定位信息。
- 每日上传量在确认文件创建成功时计入一次，后续元数据确认失败／重试不重复计量，删除已上传文件不返还每日上传量；累计容量只在确认无文件或回收完成后释放。相关额度数值仍按公开前实测决定。
- Task 8 维护扫描同时覆盖未完成上传意图、已确认但未提交的文件和待回收文件；operations 的常规过期不能导致未完成上传丢失恢复依据。校验上传与补偿并发、重复重试、响应丢失、额度确认／释放中断和重复执行，最终不多建文件、不漏计／重复释放额度。

### 图片引用与回收

- 首版不做文件去重或多目标复用：一个 mediaId 最多绑定一个日记条目或一个收藏；重复使用相同图片需独立上传。活动只持有收藏 ID 和文字快照，不新增图片引用，因此无需预设引用计数字段。
- 删除图片条目、替换照片、移除收藏照片或删除收藏时，在同一业务事务中解除旧 attachedTo，并置 gcState=queued、记录 gcQueuedAt。替换的新媒体绑定原条目 ID，entryOrder 不变；失败事务不改变旧引用。
- 绑定要求 gcState=live；回收任务在事务中再次核对业务引用、attachedTo、空间状态后领取为 deleting。不能仅凭一份过期的“待回收列表”删除文件，引用不一致时保留并记录异常。
- 物理删除成功或确认文件不存在后，才移除 media 索引并释放累计容量占用。删除失败保留 fileId、gcState、次数和错误，后续维护重试；不需要独立队列服务。
- 检查回调同时匹配 traceId、checkAttempt 和目标当前 mediaId；已解除引用、queued／deleting、空间已关闭或索引不存在均不恢复内容。仍绑定且 failed／rejected 的照片保留状态与文件，不能套用未绑定 24 小时清理。

### 邀请与退出结果确认

- space.invite 每次新生成邀请都在事务中使该空间旧的未使用邀请 revoked；相同 requestId 重试返回同一有效邀请，不再次轮换。token 由服务端 INVITE_TOKEN_KEY 对 spaceId、userId、requestId 的定长摘要做 HMAC-SHA256 派生，数据库只存 tokenHash，operations 不存原始 token；密钥只在云端环境变量中，轮换时撤销全部未使用邀请。space.accept 成功使其余邀请失效，space.leave 使剩余邀请失效。首版没有主动撤销接口或额外二次确认。
- 客户端调用 space.leave 时保存目标 spaceId 与页面上下文版本。超时／断网后重新调用 session.get：当前空间仍等于目标时可重试；为 null 或其他空间时完成旧空间退出流程，仅清理目标空间状态。
- session.get 也失败时显示「暂时无法确认退出结果」，不宣布成功。旧请求晚到只能更新相同目标与页面版本；服务端重试不得清空用户后来加入的新空间，不能为了返回旧结果跳过权限校验。

## 4. 接口契约

统一调用 `wx.cloud.callFunction({name:'api', data:{action,payload,requestId}})`。写请求必须有由客户端生成、重试时复用的 requestId；服务端拒绝未知字段和客户端身份字段。

```ts
type ApiResult<T> =
  | { ok: true; data: T; requestId: string }
  | { ok: false; error: { code: ErrorCode; message: string }; requestId: string };
type ErrorCode = 'UNAUTHENTICATED' | 'SPACE_REQUIRED' | 'FORBIDDEN'
  | 'NOT_FOUND' | 'INVALID_INPUT' | 'CONFLICT' | 'ALREADY_IN_SPACE'
  | 'SPACE_FULL' | 'INVITE_EXPIRED' | 'INVITE_REVOKED' | 'SPACE_CLOSED'
  | 'CONTENT_REJECTED' | 'CONTENT_PENDING' | 'SERVICE_UNAVAILABLE'
  | 'LIMIT_EXCEEDED' | 'UNKNOWN_ACTION';
type Context = { userId: string; appId: string; now: number };
type Deps = { repo: Repository; moderateText: ModerateText; mediaStore: MediaStore };
// JS 模块工厂：createXService(deps)，每个方法首参为可信 Context。
type Repository = {
  runTransaction<T>(fn:(tx:Transaction)=>Promise<T>):Promise<T>;
  get(collection:string,id:string):Promise<Record<string,unknown>|null>;
  list(collection:string,filters:Record<string,unknown>,cursor:string|null,limit:number):Promise<{
    items:Record<string,unknown>[]; nextCursor:string|null;
  }>;
  countByDate(collection:string,filters:Record<string,unknown>):Promise<{date:string;count:number}[]>;
};
type Transaction = {
  get(collection:string,id:string):Promise<Record<string,unknown>|null>;
  set(collection:string,id:string,data:Record<string,unknown>):Promise<void>;
  update(collection:string,id:string,patch:Record<string,unknown>):Promise<void>;
  remove(collection:string,id:string):Promise<void>;
};
type ModerateText = (input:{userId:string;text:string;scene:1|2|3|4})=>Promise<'pass'|'rejected'|'unavailable'>;
type MediaStore = {
  put(buffer:Uint8Array,key:string):Promise<{fileId:string}>;
  read(fileId:string):Promise<Uint8Array>;
  remove(fileId:string):Promise<void>;
  moderationUrl(fileId:string):Promise<string>;
};
// JS 中按此契约写 JSDoc；Repository 集合名由模块常量控制，不能直接采用客户端输入。
```

以下为闭合动作表。所有 id 都是不含私密正文的内部标识；读取不存在或无权对象时对客户端统一按不可访问处理。

| action | payload | 返回 data |
| --- | --- | --- |
| `session.get` | `{}` | `{user, currentSpace:null|SpaceSummary}` |
| `space.create` | `{name, coverKey}` | `{space}` |
| `space.update` | `{spaceId,name,coverKey,expectedVersion}` | `{space}` |
| `space.invite` | `{spaceId}` | `{token,expiresAt}` |
| `space.accept` | `{token}` | `{space}` |
| `space.leave` | `{spaceId}` | `{left:true}` |
| `anniversary.list` | `{spaceId,cursor?}` | `{items,nextCursor}`，每页最多 20 条，结束为 null |
| `anniversary.save` | `{spaceId,id?,name,date,order,expectedVersion?}` | `{item}` |
| `anniversary.delete` | `{spaceId,id,expectedVersion}` | `{deleted:true}` |
| `calendar.month` | `{spaceId,month,cursor?}` | `{days:[{date,eventCount,incompleteTodoCount,hasDiary}],nextCursor}` |
| `calendar.day` | `{spaceId,date,eventCursor?,todoCursor?}` | `{events,todos,diary:{exists,entryCount},nextEventCursor,nextTodoCursor}` |
| `category.list` | `{spaceId,cursor?}` | `{items,nextCursor}`，每页最多 20 条，结束为 null |
| `category.save` | `{spaceId,id?,name,expectedVersion?}` | `{item}` |
| `category.delete` | `{spaceId,id,expectedVersion}` | `{deleted:true}`；非空返回 CONFLICT |
| `collection.list` | `{spaceId,categoryId?,cursor?}` | `{items,nextCursor}` |
| `collection.get` | `{spaceId,id}` | `{item}` |
| `collection.save` | `{spaceId,id?,categoryId,title,note,addressText,referenceUrl,mediaIds,expectedVersion?}` | `{item,saved:true,mediaStatuses}`，提交即绑定，后台检查 |
| `collection.delete` | `{spaceId,id,expectedVersion}` | `{deleted:true}` |
| `event.save` | `{spaceId,id?,date,title,note,collectionId?,expectedVersion?}` | `{item,shareSuggested}` |
| `event.delete` | `{spaceId,id,expectedVersion}` | `{deleted:true}` |
| `todo.save` | `{spaceId,id?,date,text,completed,expectedVersion?}` | `{item}` |
| `todo.delete` | `{spaceId,id,expectedVersion}` | `{deleted:true}` |
| `diary.list` | `{spaceId,date,cursor?}` | `{day,entries,orderVersion,shareEntryAvailable,nextCursor}`；条目含当前照片检查状态 |
| `diary.add` | `{spaceId,date,kind,text?|mediaId?|stickerKey?,beforeEntryId?}` | `{entry,saved:true,orderVersion,shareSuggested}`；beforeEntryId 仅贴纸可传 |
| `diary.update` | `{spaceId,id,text?|mediaId?|stickerKey?,expectedVersion}` | `{entry,saved:true}`；不能改变 kind、authorId、dayId 或位置 |
| `diary.delete` | `{spaceId,id,expectedVersion}` | `{deleted:true}` |
| `media.upload` | `{spaceId,base64,sha256,purpose:'diary'|'collection'}` | `{mediaId,checkState:'unsubmitted'}`，尚未提交业务记录 |
| `media.status` | `{spaceId,id}` | `{checkState,checkAttempt}` |
| `media.retryCheck` | `{spaceId,id,expectedCheckAttempt}` | `{saved:true,checkState:'pending',checkAttempt}`；仅 failed 且当前归属允许时可重试 |
| `media.read` | `{spaceId,id}` | `{base64,mime:'image/jpeg'}`，逐张读取 |

**校验默认值：**空间／纪念日／分类名 1–30 字符，活动／收藏标题 1–80，待办 1–100，备注与日记文字每条最多 2000 字符。服务器按 Unicode 码点计数；拒绝无效日历日期、未知 stickerKey/coverKey、非法分类与跨空间 mediaId。每张照片解码不超过 512 KiB，JPEG 白名单；同一份图片不能被客户端伪造绑定到别人的条目。所有文字进入审核，包括空间名、纪念日名、分类名、标题和备注。

**照片访问选择：**首版采用云函数传输逐张压缩图，私有存储客户端读写均关闭。服务端不向客户端返回 fileId 的可用下载授权或长期 URL；仅在审核调用时服务端生成检测所需临时地址，不记录和返回该地址。此路线增加云函数流量开销，Task 0 必须实测 512 KiB 的双向传输、耗时与费用；不满足时回到图片方案评审，不偷偷切为公开读。已经显示在设备上的图无法远程撤回，退出时清除应用临时文件。

数据库各业务集合及私有文件存储的客户端规则均设置为以下配置，并在实际控制台验证规则已经生效；云函数仍做独立鉴权：

```json
{"read": false, "write": false}
```

**测试工具契约：**Task 2 创建 `makeHarness({now?:number}={})`，返回 `{as(userId):Context, services, repo}`。`as` 只生成测试上下文，不在生产可调用；services 包含 space、anniversary、calendar、collection、event、todo、diary、media。业务服务成功时返回动作表的 data，失败抛出带 code 的业务错误，由 API 入口转成 ApiResult。测试审核适配默认 pass、文件适配使用合成字节，分别允许覆盖为失败行为。真实微信上下文只能由生产入口获取。

## 5. 分任务执行

### Task 0：正式账号、能力与费用验证（云业务前置）

**Files:** 创建 `docs/ops/account-readiness.md`、`docs/ops/devtools-runbook.md`、`docs/ops/moderation-runbook.md`、`docs/ops/cost-model.md`。

**Interfaces:** 消费用户后台实际能力；产出明确的 `canStartCloudBusiness` 结论及非密钥环境配置。没有正式账号不阻止 Task 1 的本地界面，但不进入真实共享后端开发。

- [ ] **0.1** 用户在微信公众平台正式注册个人小程序，取得正式 AppID；区分测试号、正式开发版、体验版、正式发布。记录完成状态，不收集身份证材料和 AppSecret。
- [ ] **0.2** 用户在后台核实可选类目及私密两人共享图文日记是否适配；如果文档不能明确覆盖，提交功能说明向平台确认。保留结论与日期；不因选择「日历」就认定日记能力已获允许。
- [ ] **0.3** 确认本人为管理员／开发者；按实际后台权限邀请另一半为开发测试成员。记录工具稳定版版本、基础库版本与云端支持的 Node LTS；本地测试使用同主版本。
- [ ] **0.4** 查看现有云环境、免费期、权益、到期后的行为与可用地域；记录到期日和控制台用量口径。出现付款、自动续费或升级步骤时先讨论，未获同意不继续该动作。
- [ ] **0.5** 在已授权且无新增费用的开发环境中做一次最小链路：可信 OPENID、事务冲突重试、私有文件上传／读取、512 KiB 压缩图经小程序云调用往返、单日 entryOrder ID 索引读写包体。记录包体、耗时、资源消耗，供公开前容量和单日条目额度决策；删除测试文件，不能使用真实情侣照片。
- [ ] **0.6** 实测文本内容安全 2.0；配置 `MsgType=event, Event=wxa_media_check` 到单独云函数，验证图片检查、trace_id 对应和实际回调来源。函数设置客户端不可直接调用；若控制台不能隔离调用来源，采用微信消息推送的签名／加密验证入口并补充方案，再开展 Task 6，不能仅凭 event 字段判真。
- [ ] **0.7** 在记录中逐条填写「通过／不通过＋证据＋日期」。云业务开始条件为：正式 AppID、类目适配结论、已授权资源、可信身份、事务、私有媒体、审核和可信回调全部通过。未通过则记录具体失败项，继续只做界面或调整方案。

### Task 1：项目、三个 Tab、日期与像素样式基础

**Files:** 根配置、`miniprogram/app.*`、`config/runtime.ts`、`styles/tokens.wxss`、三个 Tab 页面、`utils/date.js/date.d.ts`、`components/month-calendar/`、`components/anniversary-carousel/`、`tests/domain/date.test.cjs`、`scripts/verify-project.mjs`。

**Interfaces:** `monthGrid(month:string): {date:string,inMonth:boolean}[]`，周一为首列、固定 42 格；`anniversaryLabel(date:string,today:string):string`；`todayInShanghai(now:number):string`。页面事件 `selectdate.detail={date}`。三个 Tab 的 pagePath 分别为 `pages/calendar/index`、`pages/activities/index`、`pages/us/index`。

- [ ] **1.1** 先建立日期反例，不测试卡片颜色或复制实现的细节：

```js
const test = require('node:test');
const assert = require('node:assert/strict');
const { monthGrid, anniversaryLabel, todayInShanghai } = require('../../miniprogram/utils/date.js');
test('闰年、跨月和上海午夜', () => {
  const cells = monthGrid('2028-02');
  assert.equal(cells.length, 42);
  assert.equal(cells.filter(x => x.inMonth).length, 29);
  assert.equal(cells.some(x => x.date === '2028-02-29'), true);
  assert.equal(todayInShanghai(Date.parse('2026-10-28T16:00:00Z')), '2026-10-29');
  assert.equal(anniversaryLabel('2026-10-29', '2026-10-29'), '就是今天');
  assert.equal(anniversaryLabel('2026-10-30', '2026-10-29'), '还有 1 天');
});
```

- [ ] **1.2** 运行 `node --test tests/domain/date.test.cjs`，预期先因日期模块不存在失败；实现日期模块后重跑通过。日期差使用公历日序数，不把本地时区毫秒直接相减。
- [ ] **1.3** 创建原生项目与三个 Tab，设置 `miniprogramRoot=miniprogram/`、`cloudfunctionRoot=cloudfunctions/`；前端编译交给工具的 TypeScript 能力，本地 tsc 只做检查。
- [ ] **1.4** `package.json` 配置脚本 `typecheck: tsc --noEmit`、`test: node --test`、`verify: node scripts/verify-project.mjs`、`prepare:functions: node scripts/prepare-functions.mjs`。安装时锁定实际依赖并记录版本；不提前引入无用的 UI／状态管理包。prepare:functions 的脚本随 Task 6 创建，在那之前不将该命令加入已通过检查的报告。
- [ ] **1.5** 先用代码原生的像素边框与自制图标做可交互页面；首页完整保留空间名、左右滑动纪念日、月历和当天内容区。无真实后端时只放明确标识的开发演示数据，构建模式标志控制，正式模式禁止 fallback 到演示数据。
- [ ] **1.6** 运行日期测试、`npm run typecheck` 与 `npm run verify`；在工具导入项目并编译，手工确认三 Tab、选日期与左右滑纪念日。不把截图预览视为双人联通。按任务暂存并提交（仓库可写时）。

### Task 2：可信身份、空间配对与退出事务

**Files:** `cloudfunctions/api/index.js`、`lib/{identity,errors,validate,repository,access,mutation,moderation}.js`、`domain/membership.js`、`modules/{session,space}.js`；前端 `services/{api,session}.ts`、`pages/{onboarding,invite,space-settings}/`；`tests/domain/membership.test.cjs`、`tests/api/space.test.cjs`、`tests/helpers/{fake-repository,harness}.cjs`。

**Interfaces:** `createSpaceService(deps)` 产出 `getSession(ctx)`、`create(ctx,input,requestId)`、`invite(ctx,input,requestId)`、`accept(ctx,input,requestId)`、`leave(ctx,input,requestId)`、`update(ctx,input,requestId)`。`canInvite({state,members,everPaired})` 仅 open＋一人＋从未配对返回 true。Repository 暴露 `runTransaction(fn)`，事务内 `get(collection,id)`、`set(collection,id,data)`、`update(collection,id,patch)`、`remove(collection,id)`；查询由 `list(collection,filters,cursor,limit)` 完成，内存适配需要验证事务读版本。

session 模块只把 session.get 动作转给 space.getSession，不另造第二套身份／成员逻辑。测试 harness 随模块增加而接入对应工厂，不在业务模块直接绑定测试数据。

- [ ] **2.1** 先写成员状态测试并确认红灯：

```js
const test = require('node:test');
const assert = require('node:assert/strict');
const { canInvite, leaveSpace } = require('../../cloudfunctions/api/domain/membership.js');
test('曾配对的单人旧空间不能引入新人', () => {
  assert.equal(canInvite({state:'open',members:['b'],everPaired:true}), false);
});
test('仅最后一人退出才启动三十天', () => {
  const now = Date.parse('2026-10-29T00:00:00Z');
  const one = leaveSpace({state:'open',members:['a','b'],everPaired:true}, 'a', now);
  assert.deepEqual(one.members, ['b']);
  assert.equal(one.state, 'open');
  assert.equal(one.purgeAfter, null);
  const closed = leaveSpace(one, 'b', now);
  assert.equal(closed.state, 'closed');
  assert.equal(closed.purgeAfter, now + 30 * 86400000);
});
```

- [ ] **2.2** 实现入口身份校验与固定 action 路由：

```js
const wx = cloud.getWXContext(); // 必须在 exports.main 中执行
if (!wx.OPENID || wx.APPID !== process.env.ALLOWED_APP_ID) {
  return failure('UNAUTHENTICATED', requestId);
}
// route 来自固定白名单；不根据客户端字符串 require 文件或拼接集合名。
return route({userId:wx.OPENID,appId:wx.APPID,now:Date.now()}, payload, requestId);
```

`failure(code,requestId)` 在 `errors.js` 定义为统一响应；公开 message 来自固定字典。前端不传 openid，API 不在结果中回传可信身份凭据。

- [ ] **2.3** `space.create` 在事务里检查 currentSpaceId、创建空间、预置分类并更新 users；space.invite 新请求使旧邀请失效，相同 requestId 重试不换 token。`space.accept` 检查邀请 hash、有效期、人数、everPaired、接受者当前空间，消耗 token 并使其他邀请失效；`space.leave` 仅当用户当前仍在目标空间时撤销该成员并清空 currentSpaceId，撤销剩余邀请，空空间才写关闭时间。
- [ ] **2.4** 幂等结果保存在 operations，requestId 重复不创建第二个空间；验证权限在返回缓存结果之前。版本旧返回 CONFLICT；没有权限不泄露是否存在空间。
- [ ] **2.5** 增加可执行契约测试：相同用户两次并发创建只有一个空间；两人并发抢邀请只有一人加入；用户并发接受两个空间最多一个成功；退出和日记写事务冲突时已经退出者不能新写。内存测试通过后，在云端实际并发再跑一次并留证，内存适配不能证明平台事务行为。
- [ ] **2.6** 完成创建／确认邀请／退出页面。退出前说明影响；退出响应丢失按 session.get 确认结果，查询失败保持「暂时无法确认」。成功或鉴权失败按 spaceId 清理旧页面和临时缓存，已切到新空间时不全局清空。增加验收：服务端退出成功但丢响应→加入新空间→旧退出重试／晚到，成员关系与新页面均保持；邀请轮换、旧 token 并发接受及相同请求重试不再次轮换。
- [ ] **2.7** 运行 `node --test tests/domain/membership.test.cjs tests/api/space.test.cjs`，工具两账号联调通过后按任务提交。

### Task 3：纪念日管理与日历当天视图

**Files:** `modules/{anniversary,calendar}.js`、`pages/{calendar,anniversaries}/`、`components/day-agenda/`、`utils/latest-request.js/.d.ts`、`tests/api/calendar.test.cjs`、`tests/domain/latest-request.test.cjs`。

**Interfaces:** `createAnniversaryService(deps)` 提供 `list/save/delete`；`createCalendarService(deps)` 提供 `month/day`，输入输出严格按动作表。`createLatestRequest()` 返回 `{start():number,isCurrent(id:number):boolean,invalidate():void}`，每次月／日／空间上下文切换都使之前请求失效。

- [ ] **3.1** 对请求序号写失败测试：

```js
const test = require('node:test');
const assert = require('node:assert/strict');
const { createLatestRequest } = require('../../miniprogram/utils/latest-request.js');
test('A→B→A 时最早的 A 也不能覆盖最后的 A', () => {
  const gate = createLatestRequest();
  const first = gate.start(); gate.start(); const last = gate.start();
  assert.equal(gate.isCurrent(first), false);
  assert.equal(gate.isCurrent(last), true);
  gate.invalidate();
  assert.equal(gate.isCurrent(last), false);
});
```

- [ ] **3.2** 实现请求序号与纪念日 API；名称审核通过才提交。save/delete 校验空间与版本。anniversary.list 接收 cursor，按 order、ID 返回最多 20 条和 nextCursor；管理页与首页轮播继续读取到 nextCursor=null，后续页失败可重试。新增 21 条与 41 条纪念日验收，列表与轮播能遍历全部记录，无重复或遗漏。
- [ ] **3.3** 实现按月标记和按日列表查询；日期范围包含月初、不包含次月月初。month 在服务端按日期分组统计，每月最多 31 个日期汇总。activeEntryCount>0 即有日记标记，包括已保存但 pending／rejected／failed 的照片；处理失败不删除标记，仅删光条目才取消。day 和 diary.list 返回状态占位，重新打开可见更新结果；列表分页不受默认数量截断。
- [ ] **3.4** 首页 `onShow`、选日、切月、下拉分别请求；开始刷新时更新选中态并清理旧日内容；响应必须匹配最新序号、spaceId、date 才 setData。失败展示重试，finally 停止下拉状态。
- [ ] **3.5** 运行 `node --test tests/domain/latest-request.test.cjs tests/api/calendar.test.cjs`、`npm run typecheck`；在工具验证跨月、无内容日期、纪念日增删和快速切日，不专门为装饰 CSS 编写测试。通过后按任务提交。

### Task 4：收藏分类、安排活动与待办

**Files:** `modules/{collection,event,todo}.js`、`pages/{activities,activity-detail,activity-edit,event-edit}/`、`components/activity-card/`；`tests/api/{collection,event,todo}.test.cjs`。

**Interfaces:** 工厂 `createCollectionService/createEventService/createTodoService`；方法与动作表一致。category 方法由 collection service 的 `categoryList/categorySave/categoryDelete` 提供。创建日历活动返回 `shareSuggested=true`，更新为 false；网络重复请求也为 false。

- [ ] **4.1** 先写以下「删除收藏不删活动」测试，另加「移动活动后旧日期不含／新日期包含」和「todo 重试 completed=true 仍为 true」断言；运行 `node --test tests/api/collection.test.cjs tests/api/event.test.cjs tests/api/todo.test.cjs`，确认红灯。

```js
const test = require('node:test');
const assert = require('node:assert/strict');
const { makeHarness } = require('../helpers/harness.cjs');
test('收藏删除后当天仍保留安排和标题快照', async () => {
  const h = makeHarness(); const ctx = h.as('a');
  const {space} = await h.services.space.create(ctx,{name:'猫与狗之家',coverKey:'cat-dog'},'s1');
  const {items} = await h.services.collection.categoryList(ctx,{spaceId:space.id});
  const {item:card} = await h.services.collection.save(ctx,{
    spaceId:space.id,categoryId:items[0].id,title:'火锅店',note:'',
    addressText:'',referenceUrl:'',mediaIds:[]
  },'c1');
  const {item:event} = await h.services.event.save(ctx,{
    spaceId:space.id,date:'2026-10-31',title:'火锅店',note:'',collectionId:card.id
  },'e1');
  await h.services.collection.delete(ctx,{
    spaceId:space.id,id:card.id,expectedVersion:card.version
  },'c2');
  const day = await h.services.calendar.day(ctx,{spaceId:space.id,date:'2026-10-31'});
  assert.equal(day.events.some(x=>x.id===event.id),true);
  assert.equal(day.events.find(x=>x.id===event.id).collectionTitleSnapshot,'火锅店');
});
```
- [ ] **4.2** 实现字段白名单和空间外键检查。收藏允许无日期；日历活动保留独立文字快照。非空分类删除返回 CONFLICT；分类删除、收藏新建与跨分类移动都在事务内验证分类并更新空间 revision。补并发验收：删除与新增／移入并发，只允许安全提交或冲突重试，不能留下指向已删除分类的收藏；是否需要计数字段由实际事务代码判断，不提前强制增加。
- [ ] **4.3** 使用 `expectedVersion` 比较并在同一事务改对象和空间 revision；版本不一致返回 CONFLICT。待办请求携带目标 completed，不把服务端当前值取反。
- [ ] **4.4** 完成活动 Tab 分类选择、列表与编辑；category.list 使用 cursor／nextCursor，分类栏与编辑选择器继续读取到结束，不能只显示首 20 条。用 21 条与 41 条分类验证所有入口可选到最后一项，后续页失败可重试。收藏详情「安排到日历」调用 event.save；日历也可直接添加，原收藏删除时活动仍可使用。
- [ ] **4.5** 完成当天待办的添加、勾选、修改、删除；两人都可以操作。保存失败回退勾选状态，冲突提示刷新后重试。跨空间 categoryId/collectionId 返回不可访问。
- [ ] **4.6** 重跑三组测试与类型检查；两账号验证同一收藏安排两次、改日期、编辑冲突、删除收藏保留安排；测试并发删除分类与新增／移入收藏后所有 categoryId 都能解析为现存同空间分类，再按任务提交。

### Task 5：共同文字日记与插入式贴纸

**Files:** `modules/diary.js`、`domain/{entry-policy,entry-order}.js`、`pages/diary/`、`components/{diary-entry,sticker-picker}/`、`assets/stickers/`；`tests/domain/{entry-policy,entry-order}.test.cjs`、`tests/api/diary.test.cjs`。

**Interfaces:** `canEditEntry({userId,activeMembers,entryAuthorId}):boolean`；`insertBefore(order:string[],entryId:string,beforeEntryId:string|null):string[]` 不修改输入，锚点缺失抛 CONFLICT；`createDiaryService(deps).list/add/update/delete` 按动作表。kind 区分 text/image/sticker，不做富文本 HTML 解析。

- [ ] **5.1** 作者权限先写红灯测试：

```js
const test = require('node:test');
const assert = require('node:assert/strict');
const { canEditEntry } = require('../../cloudfunctions/api/domain/entry-policy.js');
test('同页不等于可以修改对方条目，退出者不能编辑自己条目', () => {
  assert.equal(canEditEntry({userId:'a',activeMembers:['a','b'],entryAuthorId:'b'}), false);
  assert.equal(canEditEntry({userId:'a',activeMembers:['a','b'],entryAuthorId:'a'}), true);
  assert.equal(canEditEntry({userId:'a',activeMembers:['b'],entryAuthorId:'a'}), false);
});
```

- [ ] **5.2** diary.add 对文字先检查，再在事务内重新鉴权；以 spaceId:date 创建日容器，原子写独立条目、entryOrder 与计数。贴纸使用 beforeEntryId；已有条目内容及相对顺序不被改写。图片提交在 Task 6 同事务绑定并置 pending，不等待检查通过。
- [ ] **5.3** 新增 API 测试：并发首次写只有一个 dayId，首条文字／贴纸可分享，补写不重复提示；重试不重复、作者外改删失败、删光取消标记、删空再写不重置首次创建者。同锚点并发插贴纸均保留，锚点删除返回冲突，跨日锚点失败，旧分页游标需刷新。照片状态与分享恢复测试在 Task 6 接入后执行，不要求本任务依赖未实现的图片服务。
- [ ] **5.4** 页面按服务端 entryOrder 展示，内容间「＋」可插贴纸，包括对方内容旁边；不支持拖拽或移动原条目。只有本人条目显示改删按钮，服务端仍鉴权；照片入口在 Task 6 完成前明确标为准备中，不伪装成功。
- [ ] **5.5** 贴纸仅用固定 stickerKey 白名单，提供猫、狗、爱心、开心、干饭、出游原创素材。先运行以下顺序反例确认红灯，再实现 insertBefore；并发保留需另在真实事务与 API 测试验证，纯函数测试不能证明并发正确。

```js
const test = require('node:test');
const assert = require('node:assert/strict');
const { insertBefore } = require('../../cloudfunctions/api/domain/entry-order.js');
test('可在已保存内容之间插入，按提交顺序保留同锚点新增', () => {
  const original = ['text-a','photo-b'];
  const first = insertBefore(original,'sticker-a','photo-b');
  const second = insertBefore(first,'sticker-b','photo-b');
  assert.deepEqual(original,['text-a','photo-b']);
  assert.deepEqual(second,['text-a','sticker-a','sticker-b','photo-b']);
  assert.throws(()=>insertBefore(second,'sticker-c','deleted-anchor'),{code:'CONFLICT'});
});
```
- [ ] **5.6** 运行 `node --test tests/domain/entry-policy.test.cjs tests/domain/entry-order.test.cjs tests/api/diary.test.cjs` 和类型检查；两账号向已保存内容间插贴纸、同锚点并发提交、删除锚点后重试、退出返回旧页。通过后按任务提交。

### Task 6：私有照片、先保存后检查与引用回收

**Files:** `modules/{media,diary,collection}.js`、`domain/media-policy.js`、`lib/{moderation,media-store}.js`、`security-callback/`、`services/private-media.ts`、日记与收藏的图片状态展示、`scripts/prepare-functions.mjs`；`tests/domain/media-policy.test.cjs`、`tests/api/{media,moderation}.test.cjs`、`tests/flows/private-media.test.cjs`。

**Interfaces:** createMediaService(deps) 提供 upload/status/read/retryCheck；MediaStore 按接口契约。`applyMediaCheck(deps,{traceId,suggest,errcode},now)` 由可信入口调用，凭 traceId 匹配当前 checkAttempt 与目标引用；`canReadPhoto({activeMember,checkState,gcState,attached}):boolean` 仅四项均满足时返回 true。文件回收接口 collectUnusedMedia 在 Task 8 实现。

- [ ] **6.1** 先写以下状态策略测试，并给 API 增加「提交立即存在条目和 attachedTo、pending-only 计入日历、重进可查状态、跨空间／退出不可读、512 KiB+1 拒绝」测试。运行 `node --test tests/domain/media-policy.test.cjs tests/api/media.test.cjs tests/api/moderation.test.cjs tests/flows/private-media.test.cjs`，先确认缺少实现时失败。

```js
const test = require('node:test');
const assert = require('node:assert/strict');
const { canReadPhoto } = require('../../cloudfunctions/api/domain/media-policy.js');
test('有记录不等于可以返回图片；已移除引用的通过图片也不可读', () => {
  const base = {activeMember:true,gcState:'live',attached:true};
  for (const checkState of ['unsubmitted','pending','rejected','failed']) {
    assert.equal(canReadPhoto({...base,checkState}),false);
  }
  assert.equal(canReadPhoto({...base,checkState:'pass'}),true);
  assert.equal(canReadPhoto({...base,checkState:'pass',attached:false}),false);
  assert.equal(canReadPhoto({...base,checkState:'pass',activeMember:false}),false);
});
```

- [ ] **6.2** canvas 重绘 JPEG，长边最多 1600、每张最多 512 KiB、单次最多 9 张，逐张上传。media.upload 校验字节、文件头、摘要、身份，按「上传失败补偿与额度预留」先登记意图和固定路径，再上传并确认元数据；只有确认完成才返回 unsubmitted。先编写故障注入测试：文件成功但最终数据库确认失败、上传响应丢失、首次登记失败、额度预留成功后中断、同 requestId 并发重试。验证可定位、可补偿、不多建文件，预留转换／释放恰好一次；未成功确认不能显示已保存或绑定业务记录。
- [ ] **6.3** diary.add／diary.update／collection.save 不要求新照片 pass：事务内检查上传已最终确认、本人上传、同空间、purpose 匹配、gcState=live、未绑定，原子保存条目和 attachedTo，置 pending、checkAttempt=1、traceId=null。替换在同笔事务解除旧引用并 queued，保留条目 ID 和位置；收藏编辑可保留该收藏已有的对方照片。事务失败不改变旧引用；上传已成功但未提交文件按未绑定规则处理。
- [ ] **6.4** 提交成功后尝试投递 security.mediaCheckAsync：事务内仅在 pending 且 traceId、checkSubmittedAt 都为空时，将 checkSubmittedAt 写为当前时间领取该代次，再调用平台并保存 traceId。只等待检查请求受理，不等待结果；失败置 failed、返回 saved=true，不要求重交内容。提交后中断且尚无投递占位，可在当前成员下次打开时恢复；已有投递占位则不重复提交，超过 35 分钟转 failed 后由用户开启新代次。不使用返回后悬空 Promise 保障工作。
- [ ] **6.5** 可信 wxa_media_check 回调仅在 appid、版本、traceId、checkAttempt、当前 attachedTo、目标 mediaId 和空间状态均有效时改变当前检查结果；只有 errcode=0 且 suggest=pass 可展示，review/risky 为 rejected，技术错误为 failed。重复结果幂等，已替换／删除／queued／deleting／已关闭目标忽略；检查完成不移动 entryOrder，也不创建新条目。
- [ ] **6.6** 页面区分已保存和 pending/pass/rejected/failed；保留占位并从服务端恢复，作者有权删除／替换，failed 可调用 media.retryCheck。retryCheck 需当前成员、有效归属、日记作者／收藏维护权限和 expectedCheckAttempt，原子递增代次再投递；rejected 不直接反复重试。新代次建立后旧 traceId 到达不能改新结果。pending-only 不可分享，通过后 diary.list 恢复首次创建者按钮，不弹发送界面。
- [ ] **6.7** media.read 仅在 pass＋当前成员＋当前业务引用＋gcState=live 时逐张返回 JPEG base64，返回前再次检查当前资格和引用。临时文件按 spaceId 管理，卸载／退出清理，不持久化私人离线库，不返回下载 URL。未提交媒体状态仅上传者可看，已绑定媒体向当前成员展示处理状态；占位不携带实际图片。
- [ ] **6.8** API 和流程测试还须覆盖：保存后页面关闭仍见 pending；risk 判定不返图片；检查接口失败仍有条目；旧失败代次回调在重试后被忽略；替换或删除后旧 pass 不能恢复；解除引用会 queued 且保留 fileId；顺序不随检查变化。先写失败断言再实现，物理回收与删除失败重试在 Task 8 验证，不形成任务依赖环。
- [ ] **6.9** 在真实云环境验证双方先提交、再异步检查、重进查看结果；记录投递失败／回调失败／超时的实际表现。数据库与存储客户端直接读写关闭，第三账号与退出者不能读图片。运行状态、媒体、审核、顺序和类型检查，记录成本后按任务提交；没有真实链路证据不宣称照片功能完成。

### Task 7：手动分享、入口鉴权与异常状态

**Files:** `utils/share.js/share.d.ts`、`pages/share-entry/`、`pages/invite/`、活动与日记保存结果区；`tests/domain/share.test.cjs`、`tests/flows/share-access.test.cjs`。

**Interfaces:** `contentShare({kind:'activity'|'diary',spaceId,targetId,date,coverKey}):{title,path,imageUrl}`；只接受本地封面白名单。邀请使用独立 invite 页及 token；普通内容 share-entry 只能读，不会触发加入。

- [ ] **7.1** 先写「卡片不带正文」反例：

```js
const test = require('node:test');
const assert = require('node:assert/strict');
const { contentShare } = require('../../miniprogram/utils/share.js');
test('日记卡片只暴露通用文案和定位信息', () => {
  const card = contentShare({kind:'diary',spaceId:'s1',date:'2026-10-29',coverKey:'cat-dog'});
  assert.equal(card.title, 'TA 新增了日记');
  assert.equal(card.path.startsWith('/pages/share-entry/index?'), true);
  assert.equal(card.imageUrl.startsWith('/assets/covers/'), true);
});
```

- [ ] **7.2** 用 `button open-type="share"` 与 onShareAppMessage 手动分享。新活动保存成功后显示按钮；日记首次创建者的按钮绑定 diary.list.shareEntryAvailable，有可展示内容才可用，重进也可恢复。shareSuggested 只用于首次保存时的一次提示，补写／检查回调／刷新不弹提示或自动发送；取消不影响保存。
- [ ] **7.3** share-entry 先 session.get、再目标接口鉴权；当前空间不匹配、已退出、目标已删统一显示不可访问并提供返回当前空间。所有查询参数验证格式，不把卡片中的 spaceId 当权限。
- [ ] **7.4** 邀请打开只显示说明，点击接受才调用 space.accept；过期／已满／已撤销／已有空间分别提示。重新生成邀请使旧卡片失效，配对成功或退出使剩余邀请失效；不额外增加主动撤销接口或二次确认，不自动退出原空间。
- [ ] **7.5** 全部表单补齐请求中禁止重复提交、弱网失败保留尚未提交文本、CONFLICT 刷新提示。私人草稿仅页面内存保留，退出清空；正式模式无法连接后端时显示不可用，不降级到本地假保存。
- [ ] **7.6** 运行分享测试和类型检查；真机验证 pending-only 日记暂不可分享、通过后重进按钮恢复、混合文字和 pending 照片可分享但不泄露图片、补写不重复提示；再验证卡片落点、转发无权、退出后失效与取消分享，按任务提交。

### Task 8：定时清理、资源与维护

**Files:** `domain/cleanup-policy.js`、`maintenance/`、`scripts/prepare-functions.mjs`、`docs/ops/{retention-runbook,cost-model,release-checklist}.md`；`tests/domain/cleanup-policy.test.cjs`、`tests/flows/{cleanup,media-reclamation}.test.cjs`。

**Interfaces:** `isPurgeDue({state,purgeAfter},now):boolean`；`purgeSpace(deps,spaceId,now):Promise<{done:boolean}>`；`collectUnusedMedia(deps,mediaId,now):Promise<{done:boolean}>` 按引用与 gcState 领取和回收文件。维护入口仅接受平台定时事件，不能由客户端指定任意时间清理。

- [ ] **8.1** 三十天边界写红灯：

```js
const test = require('node:test');
const assert = require('node:assert/strict');
const { isPurgeDue } = require('../../cloudfunctions/api/domain/cleanup-policy.js');
test('保留单人空间，关闭满三十天才清理', () => {
  assert.equal(isPurgeDue({state:'open',purgeAfter:1000}, 2000), false);
  assert.equal(isPurgeDue({state:'closed',purgeAfter:1000}, 999), false);
  assert.equal(isPurgeDue({state:'closed',purgeAfter:1000}, 1000), true);
});
```

- [ ] **8.2** 每小时运行维护，平台七字段 cron 为 `0 0 * * * * *`；配置后核验下一次触发时间。只有源自定时触发器的入口可执行，代码中检查可信 source，不能信任 event 自称定时任务。测试通过依赖注入模拟时间；到期空间在满 30 天后的首次成功任务中清理，正常情况下延迟不超过一个调度周期。
- [ ] **8.3** 先把到期关闭空间标记 purging，分批每批最多 20 条删除；空间处于 purging 时所有用户 API 拒绝。先保留 media 索引删文件，确认文件不存在后删 media 文档，最后删业务集合、邀请、operations 和空间。任何一步失败保留进度，下次继续；不修改用户已经新建的 currentSpaceId。
- [ ] **8.4** 先按上传补偿约定恢复未完成上传意图，结果不明保留路径与预留，operations 到期不能移除唯一恢复依据；无文件或回收完成后才原子释放额度，重复执行不重复释放。再分开处理：unsubmitted 且未绑定满 24 小时的文件，核对无引用后进入 queued；删除／替换／删除收藏产生的 queued 文件按事务领取为 deleting，再物理删除，成功／已不存在才删索引。失败保留 fileId、次数和错误，下次维护重试并可人工排查；重新绑定与回收竞争时不能误删。已绑定 failed／rejected 文件保留，不当孤儿清理；checkSubmittedAt 超过 35 分钟仍 pending 的当前代次转 failed，供用户重新检查，旧回调不能覆盖新代次。pending 且 traceId、checkSubmittedAt 均为空的未投递任务可在下一次当前成员打开页面时提交；有投递占位则不重复投递同代次。过期邀请和 operations 单独清理，不改变已完成配对。
- [ ] **8.5** cost-model 按 50 对 × 每对每天 3 张 × 每张平均 0.5 MiB × 30 天 ≈ 2.2 GiB 新增/月做敏感性估算；另外计入读取次数、函数流量、数据库、审核和留存累积，不把新增量当全部存储量。记录正式资源配额、到期日和预算决定，不预填虚假的零成本。
- [ ] **8.6** 真实链路成本测出后、公开开放前，在 cost-model 与发布清单确定每空间累计存储、每日上传字节／张数、单日条目上限及超限／恢复行为，目前不猜数值，不阻塞本地开发。上传前服务端按已确定额度原子校验和预留，覆盖批量／并发；累计存储包含未提交、pending、failed 及待回收文件，物理删除确认后才释放容量。每日上传量按实际成功上传计，不因删除照片返还，以防反复上传绕过限制。资源 70%／90% 告警仅辅助运维，不能替代实时额度检查；临近耗尽时可关闭新照片上传并保留读取、文字功能。
- [ ] **8.7** 确定备份可用权益与实际保留周期后写明其清除策略；30 天先清理在线数据，备份里同样不能恢复已删除空间为可访问。若平台备份无法满足对外删除说明，先修订隐私文案和发布决定。支持用户注销／删除请求与问题反馈，首版可人工处理并记录验证步骤，不额外建设管理后台。
- [ ] **8.8** 运行清理测试，覆盖条目删除、照片替换、移除收藏照片和删除收藏→解除引用→物理删除失败→重试成功；仍被引用文件不清理，绑定与回收竞争不误删，重复回收幂等，旧回调不恢复内容，已绑定检查失败保留重试。另测空间未满期、新空间不受影响、批量并发上传不越额。测试时钟仅开发环境注入，生产不缩短保留期；通过后按任务提交。

### Task 9：真机、另一空间隔离与发布准备

**Files:** `docs/acceptance/mvp-checklist.md`、`docs/ops/{release-checklist,devtools-runbook,account-readiness}.md`、`tests/flows/cross-space.test.cjs`、`README.md`。

**Interfaces:** 消费已完成接口与部署产物；产出分层验收记录，分别写测试命令、环境、账号代号、版本和结果，不记原始密钥、私人内容或完整 OPENID。

- [ ] **9.1** 自动化使用 A/B 与 C/D 两个空间的固定合成数据，覆盖所有对象的跨空间列表、单条读取、修改删除、图片读取。绕过前端直接调用云函数也必须失败；测试不能仅验证按钮不可见。
- [ ] **9.2** 运行 `npm test`、`npm run typecheck`、`npm run verify`、`npm run prepare:functions`；检查开发演示模式、调试域名豁免、模拟审核通过开关均未进入正式构建。构建成功不等于真机通过。
- [ ] **9.3** 两台真机完成创建、配对、空间与纪念日、收藏安排、日期与待办、共同日记、本人改删、照片保存后检查、重进查看状态、已保存内容间插贴纸与同位置并发、首次分享入口恢复。另验删除替换图片及后台回收重试；第三账号转发不可读，四账号完成两空间隔离。
- [ ] **9.4** 验证退出后旧页、云 API、照片不可读；剩余成员仍可新增但不能改退出者条目或邀请新人。模拟退出成功丢响应，session.get 可确认；查询失败不假报成功，旧重试／晚到响应不影响新空间。最后退出后旧卡片打不开，再用测试时钟验证 30 天清理。
- [ ] **9.5** 按正式个人账号后台实际要求完成类目、备案／认证、隐私保护指引与授权配置、用户协议、内容安全、反馈与删除渠道、审核演示资料和实际体验者权限。拒绝／取消隐私授权时不调用需要授权的接口。
- [ ] **9.6** 公开开放前必须已有实测成本和确定的每空间累计容量、每日上传字节／张数、单日条目额度，服务端限制与并发验收通过；本地界面开发无需等待这些数值。另确认云环境到期、费用、备份删除说明和版本；用户决定支付与发布，没有实际审核发布证据不写已上线。
- [ ] **9.7** 回退方式为恢复上一个已验证代码版本、关闭新增写入或照片功能；保留数据，不靠清空数据库回退。首版数据结构只做向后兼容添加，紧急修复先重跑权限与退出测试。
- [ ] **9.8** 验收记录把未通过项写清责任人与实际阻塞原因；只有用户核心流程和隐私边界通过后，才标记 MVP 功能完成。

## 6. 文档自查与执行边界

- 产品每一项对应任务：空间与生命周期 T2，纪念日和首页 T1/T3，收藏与日程待办 T4，日记贴纸 T5，照片审核 T6，分享 T7，清理费用 T8，公开使用隔离与发布 T9。
- 不能先实现公共读的图片，再把权限当作发布前补丁；照片访问路线在 T0 验证，T6 才交付。
- 不需要先购买服务器、域名或跨端框架；若平台实际能力要求改变架构，先记录证据并更新此计划。
- 此计划中的测试样例是给执行者的起点；所有明确列出的分支必须写成实际断言。自动化侧重事务、隔离、所有权、日期与重试；装饰样式以人工视觉验收为主。
- 本轮只写设计基线与实施计划，不创建业务代码、不部署、不注册账号、不接受平台协议、不操作付费开通。
- 当前无硬截止；按每个可验收交付点推进，审核等待与用户后台操作另计。

## 7. 官方依据与核验边界

核验日期：2026-10-29。以下文档通过官方页面查阅；用户账号实际可用能力仍以 Task 0 的后台和联调证据为准。

1. [微信测试号](https://developers.weixin.qq.com/miniprogram/dev/devtools/sandbox.html)：说明使用测试账号在工具开发、真机预览。此页未给出完整云能力承诺，不据此认定可使用所有正式能力。
2. [服务类目与资质材料](https://developers.weixin.qq.com/miniprogram/product/material/)：个人工具类包含日历等；备忘录有原创内容传播与公开访问边界，不能推导本产品必定审核通过。
3. [CloudBase 环境创建](https://docs.cloudbase.net/quick-start/create-env)：正式后端环境与账号关联需要真实配置。
4. [CloudBase 资源点价格与免费体验](https://buy.cloud.tencent.cn/price/tcb/overview)：免费体验面向开发测试；发布后有效期规则需单独留意；不承诺长期正式免费。
5. [云存储安全规则](https://docs.cloudbase.net/storage/security-rules)：服务端不受客户端规则限制，因此云函数仍必须做业务鉴权。
6. [小程序链路响应包体](https://docs.cloudbase.net/error-code/EXCEED_MAX_RESPONSE_SIZE)：小程序链路与云函数响应限制不同；采用 512 KiB 图片仍要做实际往返验证。
7. [可信云函数上下文](https://developers.weixin.qq.com/miniprogram/dev/wxcloudservice/wxcloud/reference-sdk-api/utils/Cloud.getWXContext.html)：OPENID、APPID、SOURCE 必须从运行时取得，不能信任客户端传值。
8. [文本内容安全 2.0](https://developers.weixin.qq.com/miniprogram/dev/server/API/sec-center/sec-check/api_msgseccheck.html)：服务端调用，按 result.suggest 判断；未上架调用额度与正式情况有差别。
9. [图片异步内容安全](https://developers.weixin.qq.com/miniprogram/dev/server/API/sec-center/sec-check/api_mediacheckasync.html)：通过 trace_id 接收异步结果，不能上传完成就当审核通过。
10. [云函数接收消息推送](https://developers.weixin.qq.com/miniprogram/dev/wxcloudservice/wxcloud/guide/functions/openapi.html)：支持 wxa_media_check 事件，可信调用隔离要在账号环境验证。
11. [微信分享](https://developers.weixin.qq.com/miniprogram/dev/framework/open-ability/share.html)：采用用户主动发起的普通分享流程，能力与最终接收对象受微信交互约束。
12. [定时触发器说明](https://intl.cloud.tencent.com/document/product/583/9708?lang=en)：七字段 Cron 的格式与调度规则。

没有登录用户后台、创建环境、调用真实接口或进行真机验收。文档存在不等于账号有权限，测试号能预览不等于已具备正式发布条件。
