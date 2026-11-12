# 客户端私有权限修复后复测证据

日期：2026-11-02（Asia/Shanghai）。证据类型：通过原生微信开发者工具辅助功能树直接观察结果，非用户口述；截图接口不可用，因此没有截图附件。

- 实际打开项目：/Users/guan/Developer/wechatmini；当前分支 codex/mvp-foundation。
- 工具版本：2.02.2609240；调试器基础库记录为3.17.5。
- 操作：从日历点击“我们” → “开发环境检查” → “检查客户端私有权限”，只发起一次检查，观察到检查中后再读取最终结果。本轮未取得独立点击“编译”的证据，工具显示自动热重载；结果中的新增交叉验证说明和取址原因与修复后的客户端代码一致。
- 页面配置环境：wechatmini-dev-d7gwuxyqt2ff2e0a2。
- 总结果：客户端下载、取址与上传均被拒绝，清理通过。
- 直接下载：明确拒绝，返回码 -403003；说明“同文件取址权限拒绝交叉验证”。
- 获取图片地址：明确拒绝，返回码 1；原因“权限拒绝”。
- 直接新建上传：明确拒绝，返回码 -503002。
- 云端测试文件、本地临时副本：清理通过、清理通过。
- 测试编号：e63eb11fdad92caa68dd2b0ee21f01f7。

本地复核：实际项目npm test为100项通过、0失败，仍有Node stripTypeScriptTypes ExperimentalWarning；npm run typecheck、npm run verify以及node --check cloudfunctions/readiness/privacy-check.js均退出码0，静态检查为8页面、4组件、6个Tab图标。

边界：证明当前模拟器身份、当前环境、本次合成探针的客户端拒绝及程序返回的服务端对照与清理条件通过；没有另行遍历云存储确认，也不代表另一账号、真机、跨空间、退出或内容审核通过。本次未改代码、规则或部署云函数，业务仍preview，canStartCloudBusiness仍false。
