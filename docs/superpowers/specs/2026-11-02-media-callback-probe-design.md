# 图片异步审核与可信回调能力探针设计

日期：2026-11-02。状态：实际配置入口已核验，用户已于2026-11-02回复“可以”确认设计；第一步隔离代码已实现，尚待部署与实际验收。承接Task0.6，不接正式照片或共享后端。

## 已观察到的环境证据

通过微信开发者工具原生云控制台v2.0.3读取：当前wechatmini-dev／微信体验版。设置→其他设置→消息推送，模式为云函数，已加载列表为空。打开“添加消息推送”表单，消息类型可选event，事件列表可选wxa_media_check，环境ID为wechatmini-dev-d7gwuxyqt2ff2e0a2。查看后取消表单，没有点击确定，没有保存推送配置。

云函数→云函数权限，页面说明云控制台和服务端始终有全部调用权限，规则只限制小程序端调用，变更1–3分钟生效。原有完整规则：

```json
{
  "*": {
    "invoke": "auth != null && auth.loginType != 'ANONYMOUS'"
  }
}
```

只读编辑器已直接读到上述内容；没有进入编辑保存。没有把尚不存在的接收函数登记为已隔离。

## 方案比较

推荐使用云函数消息推送，独立部署readiness-media-callback，只对它新增invoke=false，保留上面通配规则；readiness继续供当前身份运行探针与查询。备选为HTTPS签名／加密入口，需要额外公网入口与服务端凭据配置，当前原生路由入口已经存在，先不引入。若实际证明关闭客户端调用后平台推送也不可达，再评估备选，不放开接收函数迁就测试。

## 按三个可验收步骤实施

1. **来源与客户端隔离**：先部署独立接收函数及最小诊断入口，配置event/wxa_media_check到它，新增精确函数名invoke=false。小程序通过显式SDK调用尝试伪造同形事件，必须由平台在进入处理器前拒绝，网络／函数不存在不能代替拒绝。服务端处理器仍拒绝任何包含wx_client／wx_devtools等客户端链路的可信SOURCE；不信任event里自报的SOURCE或身份。首次真实回调仅登记为“来源观察”，不直接据此宣称完整可信校验通过。
2. **合成图片异步链路**：复用现有固定512KiB合成JPEG，不读相册。可信readiness先登记随机探针、调用者哈希、专用路径、阶段、期限和补偿依据，再服务端上传／校验。服务端生成检测可读的短期地址调用security.mediaCheckAsync(version2, mediaType2, scene4)，URL与fileID不返回客户端，不写普通日志。记录traceId；客户端查询只接探针ID并重新验证调用者。函数只等待接口受理，不持续等待回调、不使用返回后悬空Promise。提交响应丢失时保留可定位意图，不自动重复投递。
3. **回调匹配与回收**：只处理目标AppID、version2、wxa_media_check、合法traceId的事件；事务匹配该次探针与当前检查代次，重复／陌生／已关闭／已过期回调不得恢复内容。处理器使用运行时上下文，真实SOURCE先观察核对再锁定；官方没有明确给出该事件的SOURCE常量，不用wx_trigger猜测。若结果先于traceId持久化到达，先保留有界待关联结果，必须在服务端完成对应后才可显示。errcode=0且suggest=pass才算正常样本通过；review／risky仅表示结果到达，技术错误记失败。最后服务端删除测试图、确认不存在，再清理探针与待关联数据。清理失败保留定位记录，整体不得通过。

## 期限、异常与隐私边界

- 官方说明异步结果可在30分钟内推送；探针保留35分钟超时窗口。收到结果后可手动查询与清理，超时标失败并提供专用资源回收入口；当前不新增付费任务或恢复历史自动任务。页面关闭不取消服务端已登记任务，重新进入可按当前调用者恢复查找未完成探针。
- UI分开显示提交受理、回调到达、来源已确认／未确认、客户端伪造被拒绝及清理状态。只有全部有实际证据才标整项通过；不把一个traceId当审核已完成。
- 不返回原始OPENID、临时URL、任意事件包或运行时凭据。仅有界记录SOURCE、traceId、AppID、版本、结果、阶段及时间，诊断不允许任意目标／正文／图片。
- 保存云端规则前重新读全量并按函数名合并，外部规则变化则比较后处理，不覆盖未知配置。公开前移除开发探针；正式业务照片继续遵守先保存记录和归属、后台检查更新状态。

## 验证

先写失败测试再实现：可信身份、固定合成图、参数限制、任务早到／晚到／重复、未知来源、伪造event身份、过期、错误建议与errcode、补偿和清理失败；实际服务／页面代码配合SDK边界替身。保持已有108项基线，新增相应行为用例；全量test、typecheck、verify、云函数语法与独立只读评审后才部署。真实验收分别留档小程序直调平台拒绝、真实回调SOURCE、traceId对应和资源清理；本地替身通过不能替代任何远端证据。

## 依据

- 微信官方云函数消息推送：https://developers.weixin.qq.com/miniprogram/dev/wxcloudservice/wxcloud/guide/functions/openapi.html
- 云函数安全规则：https://developers.weixin.qq.com/miniprogram/dev/wxcloudservice/wxcloud/guide/functions/security-rules.html
- 可信上下文及SOURCE：https://developers.weixin.qq.com/miniprogram/dev/wxcloudservice/wxcloud/reference-sdk-api/utils/Cloud.getWXContext.html 。wx_trigger被定义为定时触发器，非本事件的已知标识。
- 多媒体检查：https://developers.weixin.qq.com/miniprogram/dev/server/API/sec-center/sec-check/api_mediacheckasync.html

本文为设计，尚未产生图片审核请求、云端安全规则修改或回调证据。canStartCloudBusiness=false，业务preview，固定SDK4.0.2。
