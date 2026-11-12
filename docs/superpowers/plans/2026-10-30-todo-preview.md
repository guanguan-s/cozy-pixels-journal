# 当天待办本地交互实施计划

> 按已批准 PRD 5.3、总方案 Task 4.5 执行；在当前预览分支逐项实现，图形效果由用户验收。

**Goal:** 日历当天可新增、编辑、删除、勾选待办，列表和未完成标记同步。

**Architecture:** 延续原生 TypeScript／WXML／WXSS，新增独立内存待办仓库并由 `preview/store` 组合。复用当天清单和首页，输入面板不新增 Tab 或页面。

## 范围与约束

- 双方共用待办，不套用日记作者限制；当前无真实成员或云鉴权。
- 文本去首尾空白，1–100 Unicode 码点，严格日期校验；编辑保留日期与完成状态。
- 勾选携带目标布尔值，重复请求不反转；成功后刷新，失败保留原状态。
- 未完成项计入现有月历待办标记；完成项保留在当天列表，删光不留待办标记。不影响活动、日记。
- 表单绑定打开时的日期与条目，保存成功关闭，重复保存不新增；失败保留输入，取消需确认放弃修改。
- 仅内存预览，重启清空，不接云、不发提醒。视觉与真机由用户验收。

## 步骤与验收

- [x] `tests/preview/todos.test.cjs`：先确认缺少能力而失败。覆盖同日增改删、跨日隔离、显式完成重试、月标记、无效日期／空白／超长／非布尔值、返回副本隔离。
- [x] 新建 `preview/todos.js/.d.ts`，接口 `list(date)`、`save({date,id?,text,completed})`、`setCompleted({date,id,completed})`、`remove({date,id})`、`getDates()`；将静态示例移入仓库，`store.getDay/getMonthMarks` 从仓库读取。
- [x] `tests/preview/todo-page.test.cjs` 使用真实首页定义与仓库，验证重复保存、失败保留、完成失败不改显示、跨日期表单归属及旧删除确认不误删新日期内容；先红再绿。
- [x] `day-agenda` 发出新增／编辑／删除／目标完成事件；`pages/calendar` 处理表单、确认、保存和刷新，沿用像素样式。
- [x] 实际项目运行 `npm test`、`npm run typecheck`、`npm run verify`；只读代码评审、同步进度及 README，明确无 UI／真机验收结论。
