# 照片 HTTPS 回调实现计划

目标：修正审核回调接收通道，完成本地安全接收、结果持久关联和回归；不把本地实现视为真实审核通过。

约束：保留全部未提交修改。不上线、不开放HTTP、不配置密钥、不提交新图片审核、不生成预览、不启用照片、不付费、不commit/push。

- [x] 加入独立密码学夹具和失败测试：官方JSON安全模式，GET验证、POST消息签名、AES-256-CBC/32字节填充、AppID、时间窗口、严格包体；错误请求不产生业务写入。
- [x] 实现media/https-callback.js。只认固定HTTPS路径；返回标准集成响应，拒绝明文结果；缺少PHOTO_CALLBACK_ENABLED/TOKEN/AES_KEY配置默认503。解密后允许wxa_media_check，其他已认证消息只记固定摘要并success，不当成审核结果。
- [x] 新增media/review-result.js复用原内部结果写入；media/review-store.js将SHA256(trace)映射到照片/代次，处理回调早到、重复、乱序与冲突。media_reviews仅服务端读写，每个trace一份、技术记录7日保留，正式启用前核对TTL能力与清理配置。
- [x] worker增加可选reviewStore，在持久接受trace的同一事务内登记映射并处理早到回调；不增加客户端提交结果或执行worker的API。
- [x] api/index增加独立HTTP分流，普通小程序调用仍走createHandler可信WXContext鉴权。回调路径不启动扫描器、不调用上传或删除，也不改变照片开关。
- [x] 本地全套测试、类型/静态/语法检查及独立审查；记录官方来源与部署步骤。实际环境HTTPS网关/安全模式配置、一次合成图受理→回调→应用均保留未验收。
- [x] 哈希核对后精准同步实际目录并复验；交付可审核改动和人工部署步骤。
