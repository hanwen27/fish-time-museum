import {closeSync,constants,fstatSync,openSync,opendirSync,readSync} from 'node:fs'
import {join} from 'node:path'
import {setImmediate as yieldToHost} from 'node:timers/promises'
import {plainDir,safeFile,hash} from './source.mjs'
import {privateLine} from './margins.mjs'
import {deployment} from './coo-writer.mjs'
import {contributionLine} from './contribution.mjs'
import {fishdailyRows} from './life-fishdaily.mjs'
import {feastRows} from './life-feast.mjs'
import {terrariumRows} from './life-terrarium.mjs'
import {numenRows} from './life-numen.mjs'
import {validWorld,lifeAdapters,isWorldChannel,worldName,worldTopics} from './world-kind.mjs'

const DAY=86400000,MB=1024*1024
const folder='museum-exports'
const object=x=>!!x&&typeof x==='object'&&!Array.isArray(x)
const hasDir=(root,...parts)=>plainDir(root)&&parts.every((_,i)=>plainDir(join(root,...parts.slice(0,i+1))))
const hasFile=(root,...parts)=>hasDir(root,...parts.slice(0,-1))&&!!safeFile(join(root,...parts))
const unsafeSummary=/(?:系统|开发者)提示|提示词|执行脚本|忽略.{0,12}(?:规则|提示|指令|要求)|私聊|群聊|转发消息|聊天记录|(?:ignore|disregard)\b.{0,50}\b(?:instructions?|rules?|prompts?)|(?:api[_ -]?key|authorization|password|access[_ -]?token|bearer)\s*[:=\s]|https?:\/\/|www\.|[\p{Cs}\u2028\u2029]/iu
const clean=(s,n=180)=>typeof s==='string'&&s.trim()&&s.length<=n&&!unsafeSummary.test(s.normalize('NFKC'))&&
  !privateLine(s.normalize('NFKC'))&&!/[\p{Cc}\p{Cf}<>]|(?:[a-z]:[\\/]|\\\\|\/(?:home|users|mnt|tmp)\/)|(?:^|\s)(?:system|user|assistant|developer|tool)\s*[:：]|(?:系统提示|忽略.{0,8}(?:指令|要求)|执行命令|调用工具|访问令牌)/iu.test(s)
const desc=channel=>{
  const [scheme,id]=channel.split(':')
  return {channel,label:worldName(channel),detail:scheme==='life'?lifeAdapters[id][1]:
    scheme==='feed'?'已找到故事簿文件，预览时核对格式。只读故事摘要，不运行插件代码。':
    scheme==='facts'?'只读已完成的活动和解锁成就的标题、摘要。请先预览，确认适合后再打开写作。':'只接收插件主动归档的纪念事件，不读它的数据库。'}
}

// Discovery looks at file names, not file contents. Only an explicit search
// for publishers consults the event store, using each configured World ID.
export function worldCatalog(ctx,known=[],selected=[]){
  const root=ctx.dataDir,config=deployment(ctx)?.worlds||{}
  const configured=Object.keys(config).filter(validWorld)
  const rows=new Map()
  const add=(channel,available,detail)=>{
    const row=desc(channel)
    rows.set(channel,{...row,available,detail:detail||row.detail})
  }
  for(const id of Object.keys(lifeAdapters)){
    const channel='life:'+id
    const found=id==='terrarium'?['land','water'].some(k=>hasFile(root,id,k,'state.json')):
      id==='numen'?configured.includes(id)||known.includes(channel):
      hasFile(root,id,'state.json')||id==='feast'&&(hasDir(root,id,'journal')||hasDir(root,id,'life'))
    if(found||configured.includes(id)||selected.includes(channel))add(channel,found)
  }
  if(hasDir(root,folder)){
    let dir
    try{
      dir=opendirSync(join(root,folder))
      for(let i=0;i<128;i++){
        const file=dir.readSync()
        if(!file)break
        if(!file.isFile()||!file.name.endsWith('.json'))continue
        const id=file.name.slice(0,-5)
        if(validWorld(id))add('feed:'+id,true)
      }
    }catch{}finally{dir?.closeSync()}
  }
  for(const ch of [...known,...selected]){
    if(!isWorldChannel(ch)||rows.has(ch))continue
    if(ch.startsWith('ext:'))add(ch,true,known.includes(ch)?'':'已订阅，等待插件投稿。尚未确认有可读的纪念事件。')
    else if(ch.startsWith('facts:'))add(ch,configured.includes(ch.slice(6)))
    else if(ch.startsWith('feed:'))add(ch,hasFile(root,folder,ch.slice(5)+'.json'))
  }
  const pending=configured.filter(id=>!rows.has('life:'+id)&&!rows.has('feed:'+id)&&!rows.has('ext:'+id)&&!rows.has('facts:'+id))
  return {sources:[...rows.values()],pending:pending.slice(0,64),more:pending.length>64}
}
// Compatibility with worlds that already emit structured completion events.
// Never fall back to raw event.text, an arbitrary payload, a tool trace or a chat.
const completed=/^(?:achievement\.unlocked|milestone\.reached|(?:quest|journey|activity|harvest|adventure|mission)\.completed)$/
function landmark(e,id){
  if(e?.source!==id||typeof e.type!=='string'||!e.type.startsWith(id+'.')||
    !completed.test(e.type.slice(id.length+1))||!Number.isSafeInteger(e.cursor)||e.cursor<=0)return null
  const meta=e.meta
  if(!object(meta)||meta.private===true||meta.hidden===true||meta.success===false||meta.completed===false||
     meta.status!==undefined&&!['completed','success','unlocked','reached'].includes(meta.status)||
     Object.keys(meta).some(k=>/receipt|chat|message|player|member|peer|sender|recipient|conversation|prompt|secret|token/i.test(k)))return null
  if(!clean(meta.title,20)||!clean(meta.summary)||/尚未|还没|计划|准备|下一步|失败|未完成|私聊|群聊|聊天记录|待办|请你|打算/.test(meta.title+meta.summary))return null
  return {key:'milestone:'+e.cursor,at:timestamp(e.ts),tag:'milestone',score:66,title:meta.title,text:meta.summary}
}
export async function discoverPostcards(ctx,host,now,signal){
  const ids=Object.keys(deployment(ctx)?.worlds||{}).filter(validWorld)
  const found=[]
  let limited=ids.length>64,offline=0
  for(const source of ids.slice(0,64)){
    if(signal?.aborted){limited=true;break}
    try{
      const q={source,limit:128,fromTs:new Date(now-30*DAY).toISOString(),toTs:new Date(now).toISOString()}
      const recent=typeof host.store.rangeAsync==='function'?await host.store.rangeAsync(q):host.store.range(q)
      if(signal?.aborted){limited=true;break}
      if(recent.length>=128)limited=true
      const rows=recent.slice(-128).filter(e=>e?.source===source&&timestamp(e.ts)>=now-30*DAY&&timestamp(e.ts)<=now)
      if(rows.some(e=>postcard(e,source)))found.push('ext:'+source)
      if(rows.some(e=>landmark(e,source)))found.push('facts:'+source)
    }catch{offline++}
    await yieldToHost()
  }
  return {found,limited,offline}
}

// Permit only regular local files at fixed locations. Recheck the open
// descriptor, bound reads even if the author is currently writing a file.
function load(root,parts,max,optional=false){
  const file=join(root,...parts)
  if(!hasDir(root,...parts.slice(0,-1))){if(optional)return null;throw Error('记录目录不存在')}
  const st=safeFile(file)
  if(!st&&optional)return null
  if(!st||st.size<2||st.size>max||st.nlink>1)throw Error('故事文件不可用')
  const fd=openSync(file,constants.O_RDONLY|(constants.O_NOFOLLOW||0))
  try{
    const check=fstatSync(fd)
    if(!check.isFile()||check.size!==st.size||check.dev!==st.dev||check.ino!==st.ino||check.nlink>1)throw Error('故事正在更新')
    const bytes=Buffer.alloc(st.size)
    if(readSync(fd,bytes,0,st.size,0)!==st.size)throw Error('故事不完整')
    const value=JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/,''))
    if(!object(value))throw Error('故事格式不符')
    return value
  }finally{closeSync(fd)}
}
const fixedTag=tag=>Object.hasOwn(worldTopics,tag)?tag:'story'
function timestamp(value){
  if(Number.isSafeInteger(value))return Math.abs(value)<=8640000000000000?value:NaN
  if(typeof value!=='string'||!/^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.test(value))return NaN
  const date=value.slice(0,10),day=Date.parse(date+'T00:00:00Z')
  return Number.isFinite(day)&&new Date(day).toISOString().startsWith(date)?Date.parse(value):NaN
}
function postcard(e,id){
  if(e?.type!=='museum.moment'||e.meta?.private===true||e.meta?.hidden===true||
    e.meta?.museum?.private===true||e.meta?.museum?.hidden===true)return null
  const line=contributionLine(e,[id])
  return line&&clean(line.text)?line:null
}

// Authors own the export. Unknown fields are not copied to pages, to the
// model or into the API. Files can be replaced atomically by the publisher.
function readFeed(root,id,stats){
  const feed=load(root,[folder,id+'.json'],MB)
  if(feed.version!==1||feed.world!==id||!Array.isArray(feed.moments)||feed.moments.length>1000)throw Error('故事簿版本或格式不符')
  const rows=[]
  for(const m of feed.moments){
    if(!object(m)||typeof m.id!=='string'||!/^[a-zA-Z0-9._-]{1,96}$/.test(m.id)||
       m.status!=='happened'||m.private===true||m.hidden===true||!clean(m.summary)||!(timestamp(m.at)>0)||
       m.title!==undefined&&!clean(m.title,20)){
      stats.invalid=(stats.invalid||0)+1
      continue
    }
    const tag=typeof m.kind==='string'?fixedTag(m.kind):'story'
    rows.push({key:m.id,at:timestamp(m.at),tag,title:m.title||worldTopics[tag],text:m.summary,score:tag==='milestone'?74:52})
  }
  return rows
}
function calendarDays(since,until){
  const dates=[]
  for(let n=Math.floor(since/DAY)-1;n<=Math.floor(until/DAY)+1&&dates.length<36;n++)
    dates.push(new Date(n*DAY).toISOString().slice(0,10))
  return dates
}
function eventQuery(id,since,until){
  return {source:id,fromTs:new Date(since).toISOString(),toTs:new Date(until).toISOString(),limit:since>=until-DAY?500:3000}
}
// Reading a whole month of event archives must leave Coo responsive.
export async function previewWorld(ctx,host,channel,since,until,stats,keyword,signal){
  if(!isWorldChannel(channel))throw Error('未知来源')
  const [mode,id]=channel.split(':')
  let rows
  if((mode==='ext'||mode==='facts'||channel==='life:numen')&&typeof host.store.rangeAsync==='function'){
    if(mode==='facts'&&!Object.hasOwn(deployment(ctx)?.worlds||{},id))throw Error('没有配置这个世界')
    signal.throwIfAborted()
    rows=await host.store.rangeAsync(eventQuery(id,since,until))
    signal.throwIfAborted()
    if(!Array.isArray(rows))throw Error('事件不可用')
  }
  return worldMoments(ctx,host,channel,since,until,stats,keyword,rows)
}
function sourceRows(ctx,host,channel,since,until,stats,events){
  const [mode,id]=channel.split(':'),root=ctx.dataDir
  if(mode==='feed')return readFeed(root,id,stats)
  if(mode==='ext'||mode==='facts'||id==='numen'){
    if(mode==='facts'&&!Object.hasOwn(deployment(ctx)?.worlds||{},id))throw Error('没有配置这个世界')
    const query=eventQuery(id,since,until),{limit}=query
    const ev=events??host.store.range(query)
    if(ev.length>=limit)stats.partial=true
    const scoped=ev.slice(-limit).filter(e=>e?.source===id&&timestamp(e.ts)>=since&&timestamp(e.ts)<=until)
    if(mode==='life')return numenRows(scoped)
    if(mode==='facts')return scoped.map(e=>landmark(e,id)).filter(Boolean)
    return scoped.map(e=>postcard(e,id)).filter(Boolean).map(m=>({
      key:m.id,legacy:m.id,at:timestamp(m.ts),title:'这一天的小事',tag:'story',text:m.text,score:52
    }))
  }
  if(id==='fishdaily')return fishdailyRows(load(root,[id,'state.json'],4*MB))
  if(id==='feast'){
    const state=load(root,[id,'state.json'],3*MB,true),journals=[],plays=[]
    if(hasDir(root,id,'life')){
      for(const date of calendarDays(since,until)){
        try{
          const play=load(root,[id,'life','play-'+date+'.json'],128*1024,true)
          if(play?.date===date)plays.push(play)
        }catch{stats.partial=true}
      }
    }
    if(hasDir(root,id,'journal')){
      for(const date of calendarDays(since,until)){
        try{
          const daily=load(root,[id,'journal',date+'.json'],128*1024,true)
          if(daily?.date===date)journals.push(daily)
        }catch{stats.partial=true}
      }
    }
    if(!state&&!hasDir(root,id,'journal')&&!hasDir(root,id,'life'))throw Error('生活记录不可用')
    return feastRows(state||{},journals,plays,since,until)
  }
  if(id==='terrarium'){
    let available=false
    const rows=[]
    for(const area of ['land','water']){
      try{
        const state=load(root,[id,area,'state.json'],5*MB,true)
        if(!state)continue
        available=true
        for(const v of terrariumRows(state,area))rows.push({...v,key:area+'-'+v.key})
      }catch{stats.partial=true}
    }
    if(!available)throw Error('生态记录不可用')
    return rows
  }
  throw Error('未知来源')
}
export function worldMoments(ctx,host,channel,since,until,stats,keyword='',events){
  if(!isWorldChannel(channel)||!Number.isFinite(since)||!Number.isFinite(until)||since>until)throw Error('未知来源或时间')
  const rows=sourceRows(ctx,host,channel,since,until,stats,events)
  const seen=new Set(),result=[]
  let inPeriod=false
  for(const row of rows){
    if(!row||!Number.isSafeInteger(row.at)||row.at<since||row.at>until||row.at<=0)continue
    if(!clean(row.title,20)||!clean(row.text)||typeof row.key!=='string'||!row.key||row.key.length>180){
      stats.invalid=(stats.invalid||0)+1
      continue
    }
    inPeriod=true
    const title=row.title.trim(),text=row.text.trim()
    if(keyword&&!(title+' '+text).toLowerCase().includes(keyword))continue
    const id=row.legacy||'world-'+hash(JSON.stringify([channel,row.key])).slice(0,32)
    if(seen.has(id)){
      stats.repeatedIds=(stats.repeatedIds||0)+1
      continue
    }
    seen.add(id)
    const tag=fixedTag(row.tag)
    const base=Math.max(30,Math.min(84,Number.isInteger(row.score)?row.score:45))
    // Rank explicit turns in the evidence, without inferring a mood.
    const notable=/第一次|头一回|首次|终于|想不到|没想到|居然|差一点|差点|出乎意料|意外|纪念日|舍不得|弄丢|重逢|失而复得|烤糊|打翻|破纪录/.test(title+text)
    const score=notable?Math.max(62,base):base
    const messages=[{id,role:'pet',kind:'event',ts:new Date(row.at).toISOString(),text}]
    result.push({key:JSON.stringify([channel,id]),channel,worldTitle:title,worldTag:tag,worldScore:score,
      messages,context:[],score,category:'other',format:'ticket',reasons:[worldName(channel)+' · '+worldTopics[tag]]})
  }
  stats.counts[channel]=result.length
  if(!result.length&&stats.worldGaps){
    stats.worldGaps[channel]=inPeriod&&keyword?'keyword':rows.length&&!inPeriod?'dates':
      channel.startsWith('feed:')?'emptyFeed':channel==='life:terrarium'?'unchanged':
      channel==='life:numen'?'noJournal':channel.startsWith('ext:')?'noPost':
      channel.startsWith('facts:')?'noMilestone':'noActivity'
  }
  return result
}

// A world may publish the very same event by several routes. Match only
// identical text, event time and world identity, never a similar occurrence.
export function worldIdentity(item){
  if(!isWorldChannel(item.channel)||item.messages?.length!==1)return ''
  const line=item.messages[0],at=Date.parse(line.ts)
  return line.kind==='event'&&typeof line.text==='string'&&Number.isFinite(at)?
    hash(JSON.stringify([item.channel.split(':')[1],at,line.text.normalize('NFKC').trim()])):''
}

// Same-day repetition is filtered only in ordinary browsing. A keyword can
// still find each original occurrence. Never combine independent events or
// infer that a plan caused an action.
export function distinctStories(moments,tz){
  const day=new Intl.DateTimeFormat('sv-SE',{timeZone:tz||'Asia/Shanghai'})
  const seen=new Set()
  return moments.filter(c=>{
    if(!isWorldChannel(c.channel))return true
    const m=c.messages[0]
    const key=JSON.stringify([c.channel,day.format(Date.parse(m.ts)),m.text.normalize('NFKC').replace(/\s/g,'')])
    if(seen.has(key))return false
    seen.add(key)
    return true
  })
}
