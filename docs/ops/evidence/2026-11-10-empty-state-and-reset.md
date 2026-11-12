# 2026-11-10 空状态与开发测试数据重置

用户明确授权访问微信开发者工具、清空此前开发测试内容，保留集合、索引、权限和密钥。首次自动审批拒绝已在用户明确授权后解除；下列均为原生开发者工具直接操作/观察。

## 数据重置

环境 wechatmini-dev。删除旧测试空间1条、纪念日1条、分类2条、操作幂等记录6条；保留1条用户身份并置currentSpaceId=null。4条旧邀请保留最小防重放记录并设置revokedAt及tombstone=true；读回失效记录数4。纪念日读回0、用户空引用读回1；分类/操作/空间删除结果分别2/6/1。未drop集合、删除索引或改密钥。readiness_probes未动。存储根目录显示暂无数据，未执行图片/文件删除。

## 云准备与部署

新增collections/events/todos/diaries/diary_entries，每次创建显式选择“所有用户不可读写”；diaries权限页另读回该选项为1，其余四个未单独二次打开权限页。新增五个非唯一升序组合索引：categories.category_space_id(spaceId,_id)、collections.collection_space_id(spaceId,_id)、events.event_space_date_id(spaceId,date,_id)、todos.todo_space_date_id(spaceId,date,_id)、diaries.diary_space_date_id(spaceId,date,_id)。均在索引表出现。

cloudfunctions/api使用“上传并部署：云端安装依赖”，上传35.1KB/35文件。部署后真实session.get返回ok=true/currentSpace=null；以已删除旧空间ID分别调用category.list/collection.list/event.list/todo.list/diary.month，正确各自参数均返回FORBIDDEN，证明新路由进入权限校验。第一次批量诊断误向category/collection传入month，被输入校验拒绝；纠正后两者为FORBIDDEN。部署前合法category.list返回entry-v2/envelope INVALID_INPUT，结合缺失集合判定云代码未同步。未创建新测试空间，不能据此声称有效空间的读写、索引执行、事务或双账号验收已通过。

只部署api；readiness与图片接收器、invoke=false、推送路由不变，不开付费日志、触发器或媒体扫描。照片客户端关闭；已部署源码photoPolicy仍enabled=false/trustedPipelineReady=false，额度0。

## 前端与本地证据

19份文件精准同步前286份原文件哈希基线一致，写回读回一致。实际目录npm test 465通过/0失败；typecheck/verify退出0，12页面/4组件/6Tab图标。当前临时副本的actual-test.log/actual-typecheck.log/actual-verify.log及sync-record.json保留证据。

模拟器实际显示：日历/我们“从一个小窝开始”；活动“先给小期待安个家”，带创建或加入空间按钮，不再显示误导表单校验的裸错误。三个Tab检查期间调试器Errors=0；微信预加载/热重载等警告不当作业务故障。活动截图activity-clean-start.png在本轮临时副本。其余状态由本地测试/源码检查覆盖，未逐页真机视觉验收。

最后实现由主助手接手并复验；独立二次复核因子代理额度中断未完成。原分支、未提交内容保留，无commit/push、提审、发布或付费操作。用户下一步从创建空间开始验收，双账号、真机分享与照片平台证据仍未通过。
