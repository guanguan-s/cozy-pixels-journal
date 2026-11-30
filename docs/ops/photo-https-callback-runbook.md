# 照片审核 HTTPS 回调（2026-11-20，本地实现，未部署）

## 当前结论与边界

用户反馈社区工单已关闭。当前官方消息推送文档注明云函数接收目前仅支持客服消息；原event/wxa_media_check→readiness-media-callback配置与该支持范围不匹配。这是改用HTTPS接收的依据，不等于已经查到旧trace在微信内部的处理过程。原接收器依赖活跃探针留痕，也不能用无记录证明未被调用。

本轮只完成本地实现与测试，没有保存后台配置、开放HTTP路径、创建集合/索引、部署、提交审核、重投照片、付费或发布。照片前后端开关均继续关闭，原接收器invoke=false与现有推送配置未改变。


2026-11-20只读现场核对：现有环境为微信体验版；“设置→其他设置”仍显示启用的`event/wxa_media_check→readiness-media-callback`，页面也提示这些消息不会再推到微信后台配置域名。未点击停用或删除。原生控制台所见功能中未找到独立HTTP网关入口，不能据此断定套餐不支持；Web控制台入口、实际配额及费用仍待核对，未开通服务。

## 实现

- api/index.js通过http-entry.js分流：普通callFunction沿用可信WXContext鉴权；含httpMethod的请求只能走签名回调处理，不执行客户端业务action。
- HTTPS路径默认`/wechat/media-review`，仅GET/POST。GET按官方signature验证Token后回echostr；POST只接受JSON安全模式，用msg_signature（不是signature）验证密文，再按官方AES-256-CBC/32字节PKCS#7规则解密，校验尾部AppID及图片事件内appid。
- 限制请求时间偏差5分钟、解码后包体16KiB；拒绝明文、伪造/过期签名、错误填充、错误AppID或非法结果。HTTP返回标准statusCode/headers/body集成响应；不打印event、context、原始错误、密文或用户身份。
- `media_reviews`以SHA256(traceId)为文档ID，保存最小审核结论、照片ID、空间ID与审核代次。回调早到先落结论；worker接受trace的同一数据库事务登记关联并应用早到结果。重复结果幂等、冲突结果拒绝，旧代次/已解绑/关闭空间不获批准。
- `readiness_probes/media-http-latest`固定文档仅记录时间、media/other类别与observed/unmatched/applied/ignored，不记录原始消息、身份或trace。debug_demo成功仅证明HTTPS接收与验签，不能当成照片审核通过。
- 技术记录包含Date类型expiresAt，目标保留7日；**尚未配置真实TTL**，不是已自动清理。正式开启前须在当前账号核对TTL实际支持及Date读回；不支持时先实现明确有界清理，不把写expiresAt当作已启用删除。
- worker的reviewStore是可选依赖；新生产扫描器接入必须显式构造createMediaReviewStore({repo})并传给createMediaWorker。当前api回调接收已使用该store，但没有创建/启动审核提交worker、定时扫描或删除任务，上传现有api不会自动提交或清理照片。

## 后续部署顺序（用户操作，尚未执行）

1. **先只读检查实际环境**：现有wechatmini-dev能否使用HTTPS网关、套餐/额度是否包含该能力、是否提供满足微信443端口与证书要求的地址。若要求购买、升级、开超额扣费或新服务，停止并单独确认；不默认符合每月20元预算。不要先开放整个api或启用照片。
2. 本地569项测试、TypeScript、静态及JS语法验证通过后，部署变更后的api；保留所有既有环境变量。部署本身不开放HTTP、不提交图片、不启用照片。
3. 后台准备`media_reviews`集合，客户端所有用户不可读写；核对可用的7日Date型expiresAt TTL方案。现有readiness_probes复用，业务/邀请集合不清理，不给invites增加TTL。
4. 用户在云端私密设置`PHOTO_CALLBACK_TOKEN`（3–32位英文或数字）、`PHOTO_CALLBACK_AES_KEY`（43位EncodingAESKey），沿用`ALLOWED_APP_ID`。Token和密钥必须与微信平台配置一致；不要发到聊天、截图、日志或提交代码。`PHOTO_CALLBACK_PATH`可省略使用固定路径；只有实测网关传入path不同且核对配置后才设置为该精确路径。
5. `PHOTO_CALLBACK_ENABLED=true`仅开启接收器；不会修改日记照片开关。未配置、缺失/非法密钥时固定503且不写库。仅把专用路径映射到api函数，需启用/核对集成响应：微信实际收到的必须是原样echostr/success，不能是JSON包装的statusCode对象。映射无关路径被拒绝；不得改原callFunction权限绕过鉴权。
6. 在微信小程序后台实际页面配置开发者服务器消息推送URL、同一Token/EncodingAESKey，选择**安全模式、JSON**。先用官方URL验证及debug_demo验证GET回包、加密POST与有限摘要；只读核对HTTP状态、耗时，不保存凭据或整份请求。
7. **处理旧路由遮蔽**：官方说明，云函数中配置了某类消息时，该类消息不再推送到开发者服务器域名。须先保存现有配置的脱敏证据，再在明确授权切换时停用精确`event/wxa_media_check→readiness-media-callback`旧绑定；其他客服/业务路由及接收器invoke=false保持。切换是后台修改，不能由本地测试代为执行。
8. HTTPS运输验证通过后，另行形成一次合成图验收步骤：新审核请求、该trace的真实签名回调、有限摘要、结果关联及实际耗时。旧readiness探针不自动重放；如复用readiness发起新探针，必须先核对开发者隔离与清理状态，并显式授权该单次操作。原readiness页面仍读旧接收器观测，不能用它判定HTTPS无回调；用media_reviews的trace哈希文档与有限摘要核对。无映射的测试结果只作unmatched证据，不能批准业务照片。
9. 只有完成可信回调、审核提交worker及失败恢复入口、实际集合/索引、文件读取/回收验证与容量预算后，才决定启用正式照片。当前生产提交worker尚未接入，不能只改照片开关。

## 失败与恢复

- 403：核对时间、Token、EncodingAESKey、msg_signature、安全模式和AppID；不放宽校验。
- 400：核对JSON安全模式、包体/HTTP事件格式和实际媒体回调字段；不打印完整消息。
- 503：核对开启配置、集合/数据库和事务错误；服务端不回success，让微信按其机制重试。已持久接收的重复结果不会重复增量更新。
- observed/other：仅运输校验，不能当照片回调。
- unmatched：签名媒体事件已收到，但还无照片代次映射。若提交结果丢失导致trace未能持久关联，不猜照片、不自动重投、不人工改成通过；需独立核查已保存的提交状态。
- 应用失败或超过平台重试窗口：技术回执已持久化，但尚未新增生产补偿调度/公开重放API；正式启用前完成可信内部补偿入口。不得将回执集合开放给客户端。
- 回退时关闭PHOTO_CALLBACK_ENABLED并恢复经核对的原精确路由；不删除原探针/业务内容，不把回退当照片审核成功。

## 官方依据（2026-11-20核对）

- [微信消息推送：接入范围、GET验证、安全模式JSON与旧云函数路由遮蔽](https://developers.weixin.qq.com/miniprogram/dev/framework/server-ability/message-push.html)
- [微信mediaCheckAsync：异步结果推送到消息接收服务器及事件字段](https://developers.weixin.qq.com/miniprogram/dev/server/API/sec-center/sec-check/api_mediacheckasync.html)
- [CloudBase云函数消息推送支持范围](https://docs.cloudbase.net/practices/use-wechat-message)
- [CloudBase HTTP访问：事件结构与集成响应](https://docs.cloudbase.net/service/access-cloud-function)
