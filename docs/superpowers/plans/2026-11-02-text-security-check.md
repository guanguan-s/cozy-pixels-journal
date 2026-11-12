# 文本安全2.0小样 Implementation Plan

> 使用executing-plans按步骤执行；用户已确认moderation-runbook.md所述固定句、可信身份、手动按钮和一次实测范围。不委派实现、不创建提交；按requesting-code-review技能进行独立只读评审。

目标：readiness独立text动作只检查固定非个人句，返回有效性、综合建议和追踪编号，保持preview与canStartCloudBusiness=false。

- [x] 服务端：新增text-check.js；入口在可信AppID／OPENID校验后调用，忽略客户端正文和身份。使用cloud.openapi.security.msgSecCheck，version=2、scene=4。完整errcode=0、result.suggest属于pass/review/risky、有效trace_id才证明调用完成；仅pass表示正常样本通过。数字错误码脱敏，失败不自动重试。新增config.json仅声明security.msgSecCheck权限。
- [x] 客户端：cloud-readiness扩展协议和runTextReadiness，校验当前身份及文本协议、样本标识、版本／场景、合法建议／追踪编号；区分调用完成和样本结果，旧部署与错误不通过。页面新增手动按钮及结果，全部五项请求互斥，重试清空旧结果。
- [x] 先写测试观察失败，再实施：实际入口与SDK边界替身覆盖固定参数／可信身份、pass／review／risky、缺能力／异常／畸形响应／额度、客户端协议和页面状态。运行全量npm test、typecheck、verify与云函数语法检查，复核差异后按哈希保护同步实际项目。
- [x] 部署：开发者工具cloudfunctions/readiness上传并部署：云端安装依赖，保持wx-server-sdk4.0.2；编译后我们→开发环境检查→检查文本安全2.0，只运行一次。保留实际结果与traceId；未部署／未实测不能登记通过。

依据及已批准边界：docs/ops/moderation-runbook.md。官方文档： https://developers.weixin.qq.com/miniprogram/dev/server/API/sec-center/sec-check/api_msgseccheck.html 。未上架文本调用100次/天，固定句不包含用户日记；不实现图片审核或回调，不返回原始身份／异常。

实际结果：2026-11-02工具页面正常样本pass，traceId 6ae84549-0d8e1398-334f49a9。实际项目108测试与类型／静态／语法通过；独立只读评审相关15测试通过。范围边界见evidence记录，下一模块图片／可信回调尚未开始。
