# 审核回调调用隔离真实结果

日期：2026-11-02。证据来源：用户完成操作后提供的结果页截图，见同目录2026-11-02-callback-isolation-passed.png。

截图可直接读到：

- 审核回调调用隔离。
- 接收函数存在，客户端伪造调用被平台拒绝。
- 平台权限拒绝。
- 返回码：-1。

当前实现先由可信readiness的callbackControl固定动作通过服务端调用确认readiness-media-callback协议存在，再由小程序直接发同形合成事件；只有SDK异常含明确PERMISSION_DENIED／FUNCTIONS_PERMISSION_DENIED且无网络、超时或不存在等矛盾原因才标通过。接收函数内部返回拒绝不会算平台隔离通过。数字-1单独没有权限语义，不能把其他-1异常都当通过。

截图未显示原始SDK errMsg、AppID、环境ID、具体安全规则或消息推送列表；不反推这些未展示细节。此前操作针对已配置的wechatmini-dev，用户按完整指引后提供截图，本记录确认该次页面存在对照与客户端平台拒绝检查通过，不声称独立读回了规则或消息推送配置。

本地交付验证：实际项目115项测试通过、0失败，typecheck、verify与三份云函数语法通过；独立只读评审未发现有依据的阻断问题，相关16项测试通过。仍有Node stripTypeScriptTypes ExperimentalWarning。本次仅文档与截图归档，没有修改实现或重跑测试。

范围：只覆盖本次客户端调用隔离检查；独立接收函数仍是惰性初版，不保存／采纳审核结果。没有提交图片审核请求，没有真实回调SOURCE、traceId关联或回调结果证据，不能据此标Task0.6、照片审核或可信回调完整链路完成。preview与canStartCloudBusiness=false不变。
