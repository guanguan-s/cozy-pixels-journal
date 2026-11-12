# 开发检查隔离：后续配置与验收

2026-11-06，本地实现，未部署。客户端仅envVersion=develop且有环境ID时允许；cloud/preview均保留开发入口，不受是否已创建空间影响。trial/release/未知/接口异常时不展示入口、检查页只显示不可用，按钮和自动恢复查询均不执行；直接调用服务在读取固定图或云调用前拒绝。

服务端readiness另核对可信AppID/OPENID，用SHA256(APPID+':'+OPENID)匹配环境变量READINESS_DEVELOPER_HASHES。名单缺失、为空、格式错误或身份不匹配返回DEVELOPER_REQUIRED，不读写探针、不调用审核。此为身份授权，不把客户端自报envVersion当服务器证据；获准开发者可以直接调用readiness，普通用户不能靠伪造开发版字段授权。

## 当前无需操作

人工动作集中acceptance-todo.md K节，之后需要开发检查时再执行。**部署新版readiness前先准备并配置名单，否则新版默认拒绝所有检查。** 业务api及用户会话不受此名单影响，不要求重新创建空间或跑已通过探针。

## 1. 在本机取得自己的身份哈希

不用将OPENID、用户文档ID或名单贴到聊天，也不写入仓库。若已能在数据库users中准确识别自己的记录，可直接使用其文档ID；不要凭显示名称猜另一人的记录。

不能确认记录时，在微信开发者工具打开实际项目，使用自己的开发者微信登录并确保已有正常会话。进入调试器Console，仅在本机执行下面这次会话查询；它只输出不具授权作用的publicId，失败不输出原始结果：

```js
wx.cloud.callFunction({
  name: 'api', config: { env: 'wechatmini-dev-d7gwuxyqt2ff2e0a2' },
  data: { action: 'session.get', payload: {}, requestId: 'developer-lookup-20261106' }
}).then(({ result }) => {
  if (result && result.ok === true && result.data && result.data.user) {
    console.log('仅在本机查找对应publicId：', result.data.user.id);
  } else console.log('当前会话读取失败，请先恢复既有会话。');
}).catch(() => console.log('当前会话读取失败。'));
```

此查询可能创建/更新自己的users记录，仍会消耗正常资源；不是只读数据库命令，不自动执行。随后顶部云开发→已有wechatmini-dev→数据库→users，找到publicId相等的记录，仅在本机复制其文档ID（_id），不要截图或发送原始身份。

本机终端执行：

```bash
cd /Users/guan/Developer/wechatmini
node scripts/readiness-developer-hash.cjs
```

按提示粘贴刚才的文档ID并回车。CLI从当前project.config.json读取AppID，通过标准输入读身份，只输出64位小写哈希；空输入/格式错误/未输入即结束均退出1，不打印原值。终端输入仅供本机操作，截图时不要包含输入行。若项目AppID不是当前正式账号，先核对项目，不生成其他账号的名单。

## 2. 配置和部署readiness一次

1. 微信开发者工具顶部云开发→现有wechatmini-dev→云函数→readiness函数详情→函数配置→环境变量。保留现有变量，只新增或更新READINESS_DEVELOPER_HASHES。页面与历史已确认路径不同则先停在实际页确认，不猜按钮或新建函数。
2. 一人填一条64位哈希；多人用英文逗号连接，每段仅允许小写64位十六进制，可有首尾空白，不能填JSON数组、OPENID、空段或尾逗号，总配置不超过4096字符。保存并读回，但不发名单截图。
3. 回到编辑器cloudfunctions根目录确认原环境，右键readiness→上传并部署：云端安装依赖，等待成功。包含新developer-access.js；不升级SDK，不重复部署无变化的api或readiness-media-callback。
4. 编译开发版。既有cloud/businessEnabled=true和环境保持；不配置新权限、不更改invoke=false、推送路由、SOURCE或付费日志。

轮换名单后下次调用按新值验证；撤销原检查者前，需先妥善回收其在途探针或保留其访问直到回收结束，不能为了处理残留临时放开所有身份。当前历史探针已清理，不要求重跑一遍确认。

## 3. 后续人工验证

- 开发版：有/无空间、cloud/preview入口可用；进入页仅恢复查询，不自动重投。使用已授权身份验证最小调用即可，不重跑此前通过的数据库/图片检查。
- 未授权身份：直接调用readiness应返回DEVELOPER_REQUIRED；客户端伪造OPENID、APPID、名单或envVersion不能修复授权。不把哈希列入客户端配置。
- 体验版、正式版：正常包不显示入口；直接打开路由仅不可用，不恢复探针或执行检查。改客户端代码本身不是服务端安全边界，服务端还要验证开发者身份。真实三个版本、页面和原生路由尚未验收，不将本地VM替身视作平台通过。
- 图片接收器与其权限/事件仍按原状态等待Issue #1744人工核查，不因为本轮授权改动重投合成图、猜SOURCE或放宽invoke=false。

记录版本、身份角色（已授权/未授权）、动作及有限错误码；不要采集私人正文、原始身份、邀请token、signed URL或完整SDK异常。本轮不调用任何远端接口。
