const readline=require('node:readline');
const {developerHash}=require('../cloudfunctions/readiness/developer-access');
const {appid}=require('../project.config.json');
const input=readline.createInterface({input:process.stdin,output:process.stderr,terminal:false});
let answered=false;
input.on('close',()=>{if(!answered){process.stderr.write('没有读取到输入，未生成开发者哈希。\n');process.exitCode=1;}});
input.question('仅在本机粘贴当前开发者的用户文档ID（不要发送到聊天）：\n',value=>{
  answered=true;
  input.close();
  const openid=value.trim();
  if(typeof appid!=='string' || !/^wx[a-f0-9]{16}$/.test(appid) || !/^[A-Za-z0-9_-]{1,128}$/.test(openid)) {
    process.stderr.write('输入无效，未生成开发者哈希。\n');process.exitCode=1;return;
  }
  process.stdout.write(`${developerHash(appid,openid)}\n`);
});
