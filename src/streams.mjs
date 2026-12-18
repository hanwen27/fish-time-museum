import {join,isAbsolute,normalize,parse} from 'node:path'
import {readdirSync} from 'node:fs'
import {readConversation,validPeer,hash,safeFile,plainDir,originalImage,asImage,MEDIA_LIMIT} from './source.mjs'
import {desktopLine} from './native.mjs'
import {contributionLine} from './contribution.mjs'
import {selectMoments} from './editor.mjs'
import {privateLine} from './writer.mjs'
import {keepLive} from './curation.mjs'
import {recentStories,rankLive} from './variety.mjs'
import {deployment} from './coo-writer.mjs'

const DAY=86400000,QUIET=12*60000
const unique=a=>[...new Set(a)]
import {isWorldChannel,worldName} from './world-kind.mjs'
import {worldMoments,distinctStories,worldIdentity} from './world-stories.mjs'
export {validWorld} from './world-kind.mjs'
export const isRecord=m=>['touch','figure','event','artwork'].includes(m.kind)
export const channelOf=p=>p.channel||'qq'
export const labels={native:'桌面互动',studio:'生图工作室',qq:'QQ 私聊'}
export const describeChannel=id=>labels[id]||worldName(id)||'其他世界'

export function setupSources(ctx){
  const config=deployment(ctx),worlds=config?.worlds
  const custom=worlds?.imggen?.saveDir
  const dir=typeof custom==='string'&&custom.trim()?custom:join(ctx.dataDir,'imggen')
  const folder=isAbsolute(dir)&&!/^[/\\]{2}/.test(dir)&&normalize(dir)!==parse(dir).root?normalize(dir):''
  // Hostless fixtures can supply the sources themselves. In Coo, an absent
  // World or unreadable configuration must never enable a new reader.
  const available=key=>!ctx.botDir||!!worlds?.[key]&&worlds[key].enabled!==false
  return {
    folder,folderKey:folder?hash(folder):'',
    native:available('desktop-pet'),qq:available('qqbot'),
    studio:!!folder&&available('imggen'),custom:!!custom
  }
}
export function sourceList(cfg){
  if(!Array.isArray(cfg.sources))return validPeer(cfg.peer)?['qq']:[]
  return unique(cfg.sources.filter(s=>typeof s==='string'&&(Object.hasOwn(labels,s)||
    isWorldChannel(s))))
}
export function sourceStart(cfg,id,now){
  return Math.max(now-DAY,Number(cfg.from)||0,Number(cfg.since?.[id])||0)
}
const time=m=>typeof m.ts==='number'?m.ts:Date.parse(m.ts)
const ordered=messages=>[...new Map(messages.map(m=>[m.id,m])).values()].sort((a,b)=>time(a)-time(b))
export function eventLine(event,channel){
  const native=channel==='native',source=native?'desktop-pet':channel.slice(4)
  const m=native?desktopLine(event):contributionLine(event,[source])
  if(!m)return null
  m.ts=new Date(time(event)).toISOString()
  if(native&&m.role==='pet'&&event.type==='desktop-pet.self'&&event.meta?.kind==='say'){
    const image=Array.isArray(event.blobs)&&event.blobs.find(b=>typeof b?.handle==='string'&&b.handle.length>0&&b.handle.length<=240&&/^image\/(png|jpe?g|webp|gif)$/i.test(b.mime))
    if(image)m.image='blob:'+image.handle
  }
  return m
}
function scanEvents(host,channel,since,until,stats){
  const native=channel==='native'
  const source=native?'desktop-pet':channel.slice(4)
  const limit=native?800:150
  const events=host.store.range({source,fromTs:new Date(since).toISOString(),toTs:new Date(until).toISOString(),limit})
  if(events.length>=limit)stats.partial=true
  const result=[]
  for(const event of events.slice(-limit)){
    if(event?.source!==source||!(time(event)>=since&&time(event)<=until))continue
    const m=eventLine(event,channel)
    if(!m)continue
    result.push(m)
  }
  return ordered(result)
}
function quiet(messages,now){
  let end=messages.length
  while(end>0&&(end===messages.length?now:time(messages[end]))-time(messages[end-1])<QUIET)end--
  return messages.slice(0,end)
}
export function eventHighlights(messages,id){
  const candidates=[]
  for(const [idx,line] of messages.entries()){
    if(!isRecord(line))continue
    const reply=messages[idx+1]
    const pair=id==='native'&&reply?.role==='pet'&&!isRecord(reply)&&time(reply)-time(line)<=120000
    const touch=line.kind==='touch'
    if(touch&&!pair&&!/×(?:[2-9]|\d{2,})\]/.test(line.text))continue
    const scene=pair?[line,reply]:[line]
    candidates.push({messages:scene,key:JSON.stringify([id,line.id]),category:'other',score:pair?48:touch?18:32,
      format:pair?'chat':'ticket',reasons:[pair?'一次互动和随后两分钟内的桌宠回应':describeChannel(id)+'的事件记录']})
  }
  return candidates
}

const namePattern=/^img-(\d{2})(\d{2})(\d{2})-([0-9a-f]{8})\.(?:png|webp|jpg|jpeg)$/
function localDay(d){
  return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')
}
// Only the Studio's output convention. Do not enumerate reference folders,
// prompt logs, library entries, credential files or general image folders.
export function studioCandidates(folder,since,until,stats,{days:coveredDays,includeRecent=false}={}){
  if(!folder||!plainDir(folder)){stats.studioMissing=true;return []}
  const out=[]
  const days=coveredDays||unique([localDay(new Date(until)),localDay(new Date(since))])
  for(const day of days){
    const dir=join(folder,day)
    if(!plainDir(dir))continue
    const names=readdirSync(dir).filter(n=>namePattern.test(n)).sort().reverse()
    if(names.length>180)stats.partial=true
    for(const name of names.slice(0,180)){
      const [,h,m,s,digest]=namePattern.exec(name)
      if(Number(h)>23||Number(m)>59||Number(s)>59)continue
      const at=new Date(day+'T'+h+':'+m+':'+s).getTime()
      const file=safeFile(join(dir,name))
      // The filename is rounded to a second; mtime retains the consent boundary.
      if(!file||file.size<1||file.size>MEDIA_LIMIT||file.mtimeMs<since||file.mtimeMs>until||
        at+999<since||at>until||Math.abs(at-file.mtimeMs)>120000)continue
      const ev={id:'s'+hash(day+'/'+name).slice(0,24),role:'pet',text:'生图工作室保存了一幅新画。',ts:new Date(Math.floor(file.mtimeMs)).toISOString(),
        kind:'artwork',source:'studio',image:'imggen/'+day+'/'+name,digest}
      out.push(ev)
    }
  }
  stats.counts.studio=out.length
  return out.filter(m=>includeRecent||time(m)<=until-QUIET).map(m=>({messages:[m],key:'studio:'+m.id,category:'art',
    score:12,format:'photo',reasons:['工作室保存的本机画作，未推断聊天对象或发送状态。'],channel:'studio',context:[]}))
}
export function readArtwork(root,host,msg,folder){
  if(msg?.image?.startsWith('blob:')&&msg.source==='native'){
    try{
      const blob=host.blob?.(msg.image.slice(5))
      if(!blob?.bytes?.length||blob.bytes.length>MEDIA_LIMIT||!/^image\/(png|jpe?g|webp|gif)$/i.test(blob.mime))return null
      return asImage(Buffer.from(blob.bytes))
    }catch{return null}
  }
  if(msg?.source==='studio')return originalImage(root,msg,folder)
  return originalImage(root,msg)
}
export function gather(ctx,host,cfg,book,now,scan=readConversation){
  const active=sourceList(cfg)
  const stats={received:0,sent:0,partial:false,logsMissing:false,counts:{},unavailable:[],pending:false}
  const all=[],studioLinks=new Set()
  function reserveArtwork(messages){
    for(const m of messages){
      if(m.image&&/^(?:imggen|studio)\//.test(m.image))studioLinks.add(m.image.split('/').at(-1))
    }
  }
  const source=setupSources(ctx)
  for(const channel of active){
    const since=sourceStart(cfg,channel,now)
    if(!Number.isFinite(since)||since>now)continue
    try{
      if(source[channel]===false){stats.unavailable.push(describeChannel(channel));continue}
      if(isWorldChannel(channel)){
        const batch=worldMoments(ctx,host,channel,since,now,stats)
        for(const moment of distinctStories(batch,ctx.timezone)){
          const minor=['daily','cook','outing'].includes(moment.worldTag)&&moment.worldScore<48
          // Let ordinary activities accumulate before reserving a single world slot.
          if(now-time(moment.messages[0])<(minor?6*3600000:QUIET)){stats.pending=true;continue}
          all.push(moment)
        }
        continue
      }
      if(channel==='studio'){
        if(!source.folderKey||source.folderKey!==cfg.studioKey||!source.studio){stats.unavailable.push('生图工作室');continue}
        const batch=studioCandidates(source.folder,since,now,stats)
        for(const c of batch)c.folder=source.folder
        if(stats.counts.studio>batch.length)stats.pending=true
        all.push(...batch)
        continue
      }
      let messages
      if(channel==='qq'){
        if(!validPeer(cfg.peer))throw Error('no peer')
        const result=scan(ctx.dataDir,host,cfg.peer,since,now)
        const info=result.stats||{}
        stats.received=info.received||0;stats.sent=info.sent||0
        stats.partial||=!!info.partial
        stats.logsMissing=!!info.logsMissing
        messages=ordered(result.messages.filter(m=>time(m)>=since&&time(m)<=now))
      }else messages=scanEvents(host,channel,since,now,stats)
      const eligible=quiet(messages,now)
      // Keep an active QQ exchange together. Once quiet, only real story
      // candidates take priority over a standalone, independently opted-in picture.
      if(channel==='qq')reserveArtwork(messages.slice(eligible.length))
      stats.counts[channel]=messages.length
      if(eligible.length<messages.length)stats.pending=true

      const seen=channel==='qq'?book.seen:book.nativeSeen||[]
      const originals=new Map(eligible.map(m=>[m.id,m]))
      const highlights=channel==='qq'||channel==='native'?selectMoments(
        eligible.map(m=>isRecord(m)?{...m,text:''}:m),
        {nicknames:cfg.nicknames,seenNicknames:seen,limit:64}):[]
      const records=eventHighlights(eligible,channel)
      for(const c of [...highlights,...records]){
        c.messages=c.messages.map(m=>originals.get(m.id)||m)
        if(c.messages.some(m=>privateLine(m.text)))continue
        const start=time(c.messages[0])
        c.context=eligible.filter(m=>m.role==='pet'&&!isRecord(m)&&time(m)<start).slice(-32)
        c.channel=channel
        if(channel==='qq')reserveArtwork(c.messages)
        all.push(c)
      }
    }catch{stats.unavailable.push(describeChannel(channel))}
  }
  const candidates=all.filter(c=>c.channel!=='studio'||!studioLinks.has(c.messages[0].image.split('/').at(-1)))
    .sort((a,b)=>b.score-a.score||time(b.messages.at(-1))-time(a.messages.at(-1)))
  return {stats,candidates}
}
export function pickMoments({candidates,book,now,ctx,host,sources}){
  const recent=book.pages.filter(p=>!p.recovered&&p.savedAt>now-DAY)
  const room=Math.max(0,2-recent.length)
  const ids=new Set(book.pages.flatMap(p=>p.messages.map(m=>m.id)))
  const skipped=new Set(book.ignored)
  const media=new Set(book.pages.flatMap(p=>[p.media,p.originalRef]).filter(Boolean))
  const chosen=[],used=new Set()
  const prior=book.pages.filter(p=>p.channel==='native'&&p.messages.some(m=>m.kind==='touch')&&
    (p.recovered?time(p.messages.at(-1)):p.savedAt)>now-7*DAY)
  let left=8
  const stories=recentStories(book.pages,sources)
  const episodes=new Set(book.pages.map(worldIdentity).filter(Boolean))
  let pending=room?rankLive(candidates,stories).reverse():[]
  while(pending.length&&chosen.length<room){
    const item=pending.pop()
    const key=hash(item.key)
    if(skipped.has(key)||item.messages.some(m=>ids.has(m.id)))continue
    if(!keepLive(item,prior))continue
    // Leave space for a conversation. Similar hourly events never fill both daily places.
    if(isWorldChannel(item.channel)){
      // Routine meal / preference logs are searchable but should never
      // spend the day's only world slot as soon as breakfast is recorded.
      if(episodes.has(worldIdentity(item))||['meal','taste'].includes(item.worldTag)&&item.worldScore<48)continue
      if(chosen.some(p=>isWorldChannel(p.channel))||recent.some(p=>isWorldChannel(p.channel)))continue
      const line=item.messages[0].text
      if(book.pages.some(p=>p.channel===item.channel&&p.savedAt>now-7*DAY&&p.messages.some(m=>m.text===line)))continue
    }
    if(item.channel==='studio'&&(used.has('studio')||recent.some(p=>p.channel==='studio')||left--<=0))continue
    if(item.messages.some(m=>isRecord(m))&&used.has(item.channel))continue
    let image=null
    for(const m of item.messages)if(m.image){
      try{image=readArtwork(ctx.dataDir,host,m,item.folder)}catch{}
      if(image)break
    }
    if(item.channel==='studio'&&(!image||media.has(hash(image))))continue
    if(image)media.add(hash(image))
    chosen.push({...item,image})
    for(const m of item.messages)ids.add(m.id)
    used.add(item.channel)
    if(chosen.length<room)pending=rankLive(pending.reverse(),stories,item).reverse()
  }
  return {chosen:chosen.sort((a,b)=>time(a.messages.at(-1))-time(b.messages.at(-1))),room}
}
