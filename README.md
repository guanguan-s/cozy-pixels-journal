# wechatmini

两个人的像素生活手账微信小程序。产品范围见[PRD](docs/PRD.md)。

当前状态以最新源码与[交接](docs/HANDOFF.md)顶部为准；各文档较早日期记录保留为历史，不代表当前配置、部署或验收结果。

## 当前实现与验收起点

当前源码为`cloud`模式、`businessEnabled=true`。空间/邀请/资料/纪念日、分类/收藏、日历活动、共享待办、文字与贴纸日记、内容分享均已有本地云接入代码；活动之后的新代码尚未取得部署与双账号/真机验收证据。云模式不等于云端已更新，失败也不会回退为示例数据。

从[文字模式验收起点](docs/ops/acceptance-start.md)开始，按[集中待办](docs/ops/acceptance-todo.md)只补缺少的集合、索引和最新api部署，再验证B–G。已有六集合、纪念日索引、环境变量、权限、session.get修复、邀请单按钮及已通过探针无需重复。

照片前端`miniprogram/config/photos.ts`的`photos.enabled=false`；服务端独立策略默认关闭，可信链路就绪声明也为false，不能靠event或环境变量绕过。文字模式可以独立验收；这不等于决定文字版先发布。照片本地归属、预占、上传/绑定、审核状态、内部扫描与回收已有实现，真实可信回调、生产任务入口、未知上传协调及平台验收仍后置，见[照片边界](docs/ops/photos-runbook.md)。

30天关闭空间清理、照片解除绑定与内部单批控制已有本地实现，仍无生产可信入口或触发器，上传api不会自动审核或删除。见[清理说明](docs/ops/lifecycle-cleanup-runbook.md)。

## 在开发者工具打开

1. 导入实际项目`/Users/guan/Developer/wechatmini`，使用已有小程序管理员/开发者账号，不新建环境。
2. 项目已配置正式AppID及开发环境；不填写AppSecret、不轮换已有邀请密钥。
3. 点击“编译”；新TS文件未识别时重新打开项目。运行时没有第三方npm依赖，无需“构建npm”。
4. 按文字验收起点确认当前云版本后，用合成内容检查保存、重进、重启、另一账号刷新、权限和原生分享。未提交草稿仅在本次JS运行内保留，重启清空不代表云数据丢失。

## 本地检查

```bash
npm ci
npm test
npm run typecheck
npm run verify
```

本地Node版本见`.node-version`；锁定TypeScript和微信API类型仅用于开发。像素素材由[生成脚本](scripts/generate-pixel-assets.mjs)绘制，可运行`npm run assets`，没有第三方图片或字体。本地检查不能替代微信编译、真实SDK、云部署或真机验收。

## 文档

- [交接与当前断点](docs/HANDOFF.md)
- [实施进度与历史证据](docs/ops/implementation-progress.md)
- [文字模式验收起点](docs/ops/acceptance-start.md)
- [集中部署与验收待办](docs/ops/acceptance-todo.md)
- [媒体独立诊断方案（未实施）](docs/ops/media-diagnostic-plan.md)
