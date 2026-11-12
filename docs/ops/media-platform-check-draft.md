# 平台排查信息（用户已提交）

2026-11-03：用户确认已提交，问题链接：https://cnb.cool/tencent/cloud/cloudbase/community/-/issues/1744。等待官方回复；助手未能独立读取帖子正文或回复。以下保留提交前草稿，不声称与已发布正文逐字一致。

我们在验证小程序合成JPEG的异步内容安全审核。接口受理成功，但未观察到匹配审核回调。请协助按以下traceId核查审核完成状态、消息推送是否触发、云函数投递状态及错误码。

- AppID：wx7f02dd2e11a071cb
- 环境：wechatmini-dev-d7gwuxyqt2ff2e0a2
- 接收函数：readiness-media-callback
- 推送配置：event / wxa_media_check，已启用；接收函数客户端调用规则invoke=false，其余规则保留。
- 旧traceId：6ae8615a-077c4c24-216fcfce（已超时并回收测试资源）。
- 新traceId：6ae93e06-62352252-21071620，2026-11-03 09:51受理（北京时间），10:26探针到期后已回收测试资源。
- 30分钟窗口结束时，当前探针仍无匹配结果或入口诊断。接收器09:38已更新，日志服务未启用。

请确认：该trace是否产生wxa_media_check事件？投递的环境和函数是否为上述目标？若已调用，能否提供调用时间、请求编号、执行结果/耗时，以及该类平台回调的可信SOURCE约定？invoke=false是否只拦客户端而允许该平台推送？

本草稿不含OPENID、签名URL、原始事件或正式照片。请勿补入这些内容。
