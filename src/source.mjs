import { createHash } from 'node:crypto'
import { closeSync, fstatSync, lstatSync, openSync, readdirSync, readSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

export const hash = x => createHash('sha256').update(x).digest('hex')
export const MEDIA_LIMIT = 4 * 1024 * 1024
export const validPeer = s => typeof s === 'string' && /^[1-9]\d{4,11}$/.test(s)
export const safeFile = path => {
  try { const st=lstatSync(path); return st.isFile() && !st.isSymbolicLink() ? st : null } catch {return null}
}
export const plainDir = path => { try { return lstatSync(path).isDirectory() } catch { return false } }
export function asImage(bytes) {
  if (!bytes?.length || bytes.length>MEDIA_LIMIT) return null
  const hex = bytes.subarray(0,12).toString('hex')
  let mime = hex.startsWith('89504e470d0a1a0a') ? 'png' : hex.startsWith('ffd8ff') ? 'jpeg' :
    /^474946383[79]61/.test(hex) ? 'gif' : /^52494646.{8}57454250/.test(hex) ? 'webp' : null
  return mime ? 'data:image/'+mime+';base64,'+bytes.toString('base64') : null
}
function readImage(root, folder, name) {
  if(!/^[\p{L}\p{N} _().-]{1,155}\.(?:jpe?g|png|gif|webp)$/iu.test(name) || name.includes('..')) return null
  const dir = join(root,folder)
  if(!plainDir(dir))return null
  const path=join(dir,name), st=safeFile(path)
  if(!st || st.size>MEDIA_LIMIT || st.nlink!==1)return null
  try {return asImage(readFileSync(path))}catch{return null}
}
function compact(text) {
  return String(text||'').replace(/\u0000/g,'').trim().slice(0,900)
}
export function incoming(e,target) {
  if(e.type!=='qq.message'||e.origin!=='external'||e.source!=='qqbot'||e.senderKey!==target||
    e.meta?.conv!==target||e.meta?.self||e.meta?.role==='assistant'||(e.meta?.user && 'private:'+e.meta.user!==target))return null
  const text=compact(e.text).replace(/^【QQ私聊 [^\n】]*】(?:[^\n]*?\(QQ:\d+\))?[：:]?\s*/u,'')
    .replace(/^#-?\d+\s*/gm,'').trim()
  if(!text)return null
  return {id:'u'+hash([target,e.meta.platformMessageId||e.cursor,e.ts].join('|')).slice(0,22),role:'user',text,ts:e.ts}
}
// Studio sometimes sends directly instead of using qq_send. Require its actual destination receipt.
function studioMessage(row,target){
  const receipt=row.receipt
  if(row.failed||typeof receipt!=='string'||!['imggen_draw','imggen_send'].includes(row.tool))return null
  const recipient=receipt.match(/已发到私聊 (\d+)(?:（私聊 (\d+)）)?。$/u)
  if(!recipient||'private:'+recipient[1]!==target||(recipient[2]&&recipient[2]!==recipient[1]))return null
  if(row.args?.to&&row.args.to!==target)return null
  const sentFile=row.tool==='imggen_draw'?
    receipt.match(/存到：\r?\n[^\n]*[\\/]imggen[\\/](\d{4}-\d{2}-\d{2})[\\/](img-\d{6}-[a-f0-9]{8}\.(?:png|jpg|jpeg|webp))\r?\n/u):
    receipt.match(/^这张（(img-\d{6}-[a-f0-9]{8}\.(?:png|jpg|jpeg|webp))，/u)
  if(!sentFile)return null
  const image=row.tool==='imggen_draw'?'imggen/'+sentFile[1]+'/'+sentFile[2]:'studio/'+sentFile[1]
  return {id:'p'+hash([target,row.run,row.call||row.seq,row.ts].join('|')).slice(0,22),role:'pet',
    ts:row.ts,text:compact(row.args?.caption)||'[画作]',image}
}
export function outgoing(row,target) {
  if(row.mod==='imggen')return studioMessage(row,target)
  if(row.tool!=='qq_send'||row.mod!=='qqbot'||row.failed||row.args?.to!==target||
     typeof row.args.text!=='string'||!/^已向.+ (?:发送|用「合并转发」发出)/u.test(row.receipt)||
     /未发送|跳过|未获|失败|找不到|已忽略|未找到|不存在/.test(row.receipt))return null
  const delivery=row.receipt.match(/ 发送 (\d+)\/(\d+) 段/u)
  if(delivery&&(!Number(delivery[1])||delivery[1]!==delivery[2]))return null
  if(!delivery&&!/ (?:发送语音 [1-9]\d* 段|用「合并转发」发出 [1-9]\d* 段)/u.test(row.receipt))return null
  const raw=compact(row.args.text)
  if(!raw)return null
  const match=raw.match(/(?<!\\)\[(图片|表情包):([^\[\]\n]{1,160})\]/u)
  const text=raw.replace(/\[(图片|表情包):[^\[\]\n]{1,160}\]/gu,'[$1]')
  const msg={id:'p'+hash([target,row.run,row.call||row.seq,row.ts].join('|')).slice(0,22),role:'pet',ts:row.ts,text}
  if(match)msg.image=(match[1]==='图片'?'images':'emoji')+'/'+match[2]
  return msg
}
// Only regular files from the host's own run directories, newest first. Never open transcript history.
function sentRows(root, target, since, until, stats) {
  const dir=join(root,'runs'), result=[]
  if(!plainDir(dir)){stats.logsMissing=true;return result}
  let budget=8*1024*1024, touched=false
  const runs=readdirSync(dir).filter(v=>/^r-\d{8}-\d{6}-[a-f0-9]{4}$/.test(v)).sort().reverse()
  for(const run of runs.slice(0,32)){
    const sub=join(dir,run)
    if(!plainDir(sub))continue
    const file=join(sub,'toolcalls.jsonl'),st=safeFile(file)
    if(!st)continue
    touched=true
    if(st.mtimeMs < since-60000)continue
    if(!budget){stats.partial=true;break}
    const fd=openSync(file,'r')
    try{
      const size=fstatSync(fd).size, len=Math.min(size,budget), buf=Buffer.alloc(len)
      budget-=len
      const n=readSync(fd,buf,0,len,size-len)
      const lines=buf.toString('utf8',0,n).split('\n')
      if(size>len){lines.shift();stats.partial=true}
      for(const line of lines){
        if(!line.includes('"qq_send"')&&!line.includes('"imggen_draw"')&&!line.includes('"imggen_send"'))continue
        if(!line.includes(target)&&!line.includes('已发到私聊 '+target.slice(8)))continue
        let row
        try{row=JSON.parse(line)}catch{stats.partial=true;continue}
        if(!row||typeof row.ts!=='string'||!row.args||typeof row.args!=='object')continue
        const at=Date.parse(row.ts)
        if(!(at>=since&&at<=until))continue
        const msg=outgoing(row,target)
        if(msg)result.push(msg)
      }
    }finally{closeSync(fd)}
  }
  stats.logsMissing=!touched
  return result
}

export function readConversation(root,host,peer,since,until){
  if(!validPeer(peer)||!Number.isFinite(since)||!Number.isFinite(until))throw Error('请先指定一个 QQ 私聊')
  const target='private:'+peer
  const events=host.store.range({source:'qqbot',origin:'external',senderKey:target,
    fromTs:new Date(since).toISOString(),toTs:new Date(until).toISOString(),limit:600})
  const stats={partial:events.length>=600,logsMissing:false,received:0,sent:0}
  const received=events.map(e=>incoming(e,target)).filter(m=>m&&Date.parse(m.ts)>=since&&Date.parse(m.ts)<=until)
  const sent=sentRows(root,target,since,until,stats)
  const messages=[...new Map(received.concat(sent).map(m=>[m.id,m])).values()].sort((a,b)=>Date.parse(a.ts)-Date.parse(b.ts))
  stats.received=received.length;stats.sent=sent.length
  return {messages,stats}
}
export function originalImage(root,msg,outputDir){
  if(!msg?.image || msg.role!=='pet')return null
  const [folder,file,...rest]=msg.image.split('/')
  if(folder==='imggen'||folder==='studio'){
    const studio=outputDir||join(root,'imggen')
    if(!plainDir(studio))return null
    const name=folder==='imggen'?rest[0]:file
    const match=/^img-\d{6}-([a-f0-9]{8})\.(?:png|jpg|jpeg|webp)$/.exec(name)
    if(!match)return null
    const days=folder==='imggen'?[file]:readdirSync(studio).sort().reverse().slice(0,90)
    for(const day of days){
      if(!/^\d{4}-\d{2}-\d{2}$/.test(day))continue
      const image=readImage(studio,day,name)
      if(image&&hash(Buffer.from(image.split(',')[1],'base64')).startsWith(match[1]))return image
    }
    return null
  }
  return !rest.length&&['images','emoji'].includes(folder)&&file?readImage(root,folder,file):null
}
