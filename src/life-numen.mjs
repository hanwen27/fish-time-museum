// Numen's logout envelope also has an automatically generated fallback.
// Only retain a completed experience. No raw town stream, snapshots, chat,
// server requests, inventory dumps, position lines or default disconnects.
const skip=/下线|离线|结束.{0,6}小镇活动|存档|服务器|连接|心跳|状态更新|坐标|聊天|私信|消息|玩家|频道|群聊|发言|密钥|指令|代码|系统|提示词|执行|提交了|发送了|游戏内文字|工具调用|[<>@#\x60\\\/{}[\]=:]|[\p{Cc}\p{Cf}]|[“”「」『』"]|[a-zA-Z_]{2,}|\d{5,}|(?:-?\d{1,4}[ ,，]+){2}-?\d|(?:他说|她说|我说|说[：:]|告诉我)|打算|计划|明天要|还没|没能|准备去|待完成/iu
const actual=/种下|种了|收获|摘了|做了|做出|挖到|挖了|找到|发现|迷路|冒险|搭了|搭好|搭建|建了|盖了|造了|完成|修好|修了|摔了|失去|丢了|弄丢|走到|到过|到了|见到|遇见|遇到|捡到|捡了|带回|带了|钓到|抓到|看见|看了|看到了|探索了|回到|救了|花开|驯服|搬家|做完|终于|失败|经历了|下了雨|下雪了|跑了|去了|逛了|烤了|走了|睡了|喂了|坍塌|炸了|坏了|挖完|建成|爬上|看过|穿过|修完|淋了/
export function numenRows(events){
  const rows=[]
  for(const e of Array.isArray(events)?events.slice(-3000):[]){
    if(e?.source!=='numen'||e.type!=='numen.journal'||!Number.isSafeInteger(e.cursor)||e.cursor<=0||
       typeof e.text!=='string'||e.text.length>1500||!['string','number'].includes(typeof e.ts))continue
    const at=typeof e.ts==='number'?e.ts:Date.parse(e.ts)
    if(!Number.isSafeInteger(at)||at<=0)continue
    const lines=e.text.split(/\r?\n/).slice(0,3).map(x=>x.trim())
      .filter(x=>x.length>=4&&x.length<=180&&!skip.test(x.normalize('NFKC'))&&actual.test(x))
    if(!lines.length)continue
    const all=[...new Set(lines)].join('　')
    const text=all.length<=180?all:lines[0]
    const title=/迷路|丢了|失去|失败|摔了|坏了|炸了/.test(text)?'小镇里的意外':
      /搭|建|修好|盖了|造了/.test(text)?'在小镇动手做的事':
      /种|摘|收获/.test(text)?'小镇的田园时光':'小镇里的一天'
    rows.push({key:'journal:'+e.cursor,at,tag:'town',title,text,score:/终于|第一次|没想到|意外|迷路|救了/.test(text)?75:59})
  }
  return rows
}
