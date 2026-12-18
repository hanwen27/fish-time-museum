// One-off, local history. No background registration, AI, tool execution or write.
import {randomUUID} from 'node:crypto'
import {setImmediate as yieldToHost} from 'node:timers/promises'
import {hash,validPeer,incoming} from './source.mjs'
import {eventLine,eventHighlights,isRecord,studioCandidates,setupSources,readArtwork,labels} from './streams.mjs'
import {privateLine} from './writer.mjs'
import {ordinaryTask,selectMoments} from './editor.mjs'
import {siftHistory} from './curation.mjs'
import {keepsakeLabel} from './keepsake.mjs'
import {rankHistory} from './recall-rank.mjs'
import {isWorldChannel,worldName} from './world-kind.mjs'
import {worldCatalog,previewWorld,distinctStories,worldIdentity} from './world-stories.mjs'
import {historySent} from './recall-logs.mjs'

const DAY=86400000, TTL=10*60000, maxCards=24, maxSave=12
const time=m=>Date.parse(m.ts)
const calendar=tz=>new Intl.DateTimeFormat('sv-SE',{timeZone:tz,year:'numeric',month:'2-digit',day:'2-digit'})
const msgTime=(t,tz)=>new Intl.DateTimeFormat('zh-CN',{timeZone:tz,hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(t)
const keyOK=x=>typeof x==='string'&&/^[a-zA-Z0-9_-]{12,64}$/.test(x)
const expired=()=>({error:'本轮预览已过期或设置有变化，请重新找一次。'})
// Locate the midnight boundary in the pet's time zone (including DST changes).
function startMonth(utc,fmt){
  const wanted=new Date(utc).toISOString().slice(0,7)
  let l=utc-2*DAY,r=utc+2*DAY
  while(l<r){
    const m=Math.floor((l+r)/2)
    if(fmt.format(m).slice(0,7)<wanted)l=m+1
    else r=m
  }
  return l
}
export function historyRange(period,now,tz){
  if(period==='7'||period==='30')return {since:now-Number(period)*DAY,until:now}
  if(typeof period!=='string'||!/^20\d\d-(?:0[1-9]|1[0-2])$/.test(period))return null
  const [y,m]=period.split('-').map(Number),fmt=calendar(tz)
  const since=startMonth(Date.UTC(y,m-1,1),fmt)
  const until=Math.min(now,startMonth(Date.UTC(y,m,1),fmt)-1)
  return since>until?null:{since,until}
}
// Studio writes folders in system local time, which need not match the pet.
function studioDays({since,until}){
  const days=[],d=new Date(since)
  d.setHours(0,0,0,0)
  while(+d<=until&&days.length<34){
    days.push([d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-'))
    d.setDate(d.getDate()+1)
  }
  return days.reverse()
}
function historySources(m){
  const catalog=setupSources(m.ctx)
  for(const item of worldCatalog(m.ctx,m.publishers,m.cfg.sources).sources)catalog[item.channel]=item.available
  return catalog
}
function parseRequest(m,arg){
  const sources=arg?.sources
  if(!keyOK(arg?.requestId)||!Array.isArray(sources)||sources.length<1||sources.length>11||
     sources.filter(isWorldChannel).length>8||new Set(sources).size!==sources.length||
     !sources.every(id=>typeof id==='string'&&(Object.hasOwn(labels,id)||isWorldChannel(id))))
    return {error:'请至少选择一个可回顾的来源。'}
  const range=historyRange(arg.period,m.clock(),m.tz)
  if(!range)return {error:'请选择过去或当前的月份。'}
  const keyword=arg.keyword??''
  if(typeof keyword!=='string'||keyword.length>40||privateLine(keyword))return {error:'请用简短的词语查找，不要输入号码、密钥或链接。'}
  let peer=''
  if(sources.includes('qq')){
    peer=arg.peer||m.cfg.peer
    if(!validPeer(peer))return {error:'请填写与桌宠私聊的本人 QQ 号。'}
    if(m.cfg.peer&&peer!==m.cfg.peer)return {error:'请先在收藏设置中切换 QQ 联系人，再回顾这段私聊。'}
  }
  const catalog=historySources(m)
  if(sources.some(id=>!catalog[id]))return {error:'有来源暂不可用，请取消勾选或刷新后重试。'}
  if(sources.includes('studio')&&keyword.trim()&&sources.length===1)return {error:'工作室原画只有时间和图片。请清空关键词，用日期来找。'}
  return {sources,range,keyword:keyword.trim().toLowerCase(),peer,catalog}
}
const clean=messages=>!messages.some(m=>privateLine(m.text))
const matches=(messages,keyword)=>!keyword||messages.some(m=>m.text.toLowerCase().includes(keyword))

// Quiet, unspectacular exchanges are still worth finding on an explicit review.
// Do not label a keyword hit as a milestone or invent the other side of a chat.
function additionalMoments(lines,keyword){
  const found=[]
  for(let i=0;i<lines.length;i++){
    const line=lines[i],next=lines[i+1]
    if(isRecord(line)||!clean([line])||!line.text.trim()||/^(?:[!！/#＃]|【系统)/.test(line.text))continue
    const pair=next&&!isRecord(next)&&line.role!==next.role&&time(next)-time(line)<=8*60000&&clean([next])
      &&!/^(?:[!！/#＃]|【系统)/.test(next.text)
    if(!keyword&&(!pair||line.text.length+next.text.length<16||ordinaryTask(line.text)||ordinaryTask(next.text)))continue
    if(keyword&&!matches([line],keyword))continue
    const prev=lines[i-1]
    const before=keyword&&prev&&!isRecord(prev)&&clean([prev])&&line.role!==prev.role&&time(line)-time(prev)<=8*60000&&
      !/^(?:[!！/#＃]|【系统)/.test(prev.text)
    const messages=before?[prev,line]:pair?[line,next]:[line]
    found.push({messages,key:JSON.stringify([messages[0].id,messages.at(-1).id]),category:'other',
      score:keyword?43:15,soft:!keyword,format:messages.some(m=>m.image)?'photo':'chat',
      reasons:[keyword?'原文含有你查找的词':'当时有来有回的一小段']})
    if(!keyword)i++
  }
  return found
}
async function conversations(m,channel,options,stats,signal){
  const {range:{since,until},peer,keyword}=options,qq=channel==='qq',target='private:'+peer
  const limit=qq?3200:5500
  const q={source:qq?'qqbot':'desktop-pet',fromTs:new Date(since).toISOString(),toTs:new Date(until).toISOString(),limit,
    ...(qq?{origin:'external',senderKey:target}:{})}
  const store=m.host.store
  const rows=typeof store.rangeAsync==='function'?await store.rangeAsync(q):store.range(q)
  signal.throwIfAborted()
  stats.partial||=rows.length>=limit
  const raw=[]
  for(const e of rows.slice(0,limit)){
    if(e?.source!==q.source)continue
    const t=typeof e.ts==='number'?e.ts:Date.parse(e.ts)
    if(!(t>=since&&t<=until))continue
    const line=qq?incoming(e,target):eventLine(e,'native')
    if(line)raw.push(line)
  }
  if(qq){
    const sent=await historySent(m.root,peer,since,until,signal)
    raw.push(...sent.messages)
    stats.logsMissing=sent.logsMissing
    stats.partial||=sent.partial
    stats.sent=sent.messages.length
  }
  const messages=[...new Map(raw.map(line=>[line.id,line])).values()].sort((a,b)=>time(a)-time(b))
  stats.counts[channel]=messages.length
  const stories=[],topic=new Set()
  // Keep the scorer's work proportional to a small group, even after a busy month.
  const seenNicknames=new Set((qq?m.book.seen:m.book.nativeSeen)||[])
  for(let p=0;p<messages.length;p+=240){
    signal.throwIfAborted()
    const slice=messages.slice(p,p+249)
    const highlights=selectMoments(slice.map(line=>isRecord(line)?{...line,text:''}:line),
      {nicknames:m.cfg.nicknames,seenNicknames:[...seenNicknames],limit:240})
    const originals=new Map(slice.map(line=>[line.id,line]))
    for(const story of highlights){
      story.messages=story.messages.map(line=>originals.get(line.id))
      if(!clean(story.messages)||!matches(story.messages,keyword))continue
      stories.push(story)
      for(const line of story.messages)topic.add(line.id)
    }
    for(const line of slice.slice(0,240))if(line.role==='pet'&&!isRecord(line)){
      for(const nick of m.cfg.nicknames)if(line.text.toLowerCase().includes(nick.toLowerCase()))seenNicknames.add(nick)
    }
    await yieldToHost()
  }
  if(!qq)for(const story of eventHighlights(messages,'native')){
    if(clean(story.messages)&&matches(story.messages,keyword))stories.push(story)
  }
  const times=stories.map(s=>time(s.messages[0])).sort((x,y)=>x-y)
  let next=0,last=-Infinity
  for(const story of additionalMoments(messages,keyword)){
    if(story.messages.some(line=>topic.has(line.id)))continue
    if(story.soft){
      const at=time(story.messages[0])
      while(next<times.length&&times[next]<at-900000)next++
      if(times[next]<=at+900000||at-last<900000)continue
      last=at
    }
    stories.push(story)
  }
  for(const s of stories)s.channel=channel
  return stories
}

function oldIndex(book){
  return {ids:new Set(book.pages.flatMap(p=>p.messages.map(x=>x.id))),
    episodes:new Set(book.pages.map(worldIdentity).filter(Boolean)),
    keys:new Set(book.pages.map(p=>p.id)),
    images:new Set(book.pages.flatMap(p=>[p.media,p.originalRef]).filter(Boolean))}
}
function duplicate(c,index){
  return index.keys.has(hash(c.key))||c.messages.some(m=>index.ids.has(m.id))||index.episodes.has(worldIdentity(c))
}
function photo(m,c,options){
  for(const item of c.messages){
    if(!item.image)continue
    try{
      const dir=c.channel==='studio'?options.catalog.folder:undefined
      const image=readArtwork(m.root,m.host,item,dir)
      if(image)return image
    }catch{}
  }
  return null
}
function describe(m,c,fmt){
  const when=time(c.messages.at(-1)),date=fmt.format(when),hour=msgTime(when,m.tz)
  const plain=c.messages.map(({role,ts,kind,text})=>({role,ts,kind,text}))
  const hasImage=c.messages.some(x=>!!x.image)
  const {title,topic}=keepsakeLabel({...c,messages:plain,hasImage,hour,date})
  return {id:hash(c.key),channel:c.channel,title,date,hour,category:c.category,reason:c.reasons[0],
    messages:plain,hasImage,topic}
}
function cardValid(m,session){
  if(!m.live||session.expires<=Date.now()||session.cfg!==m.cfg)return false
  const {catalog,sources}=session.options,live=historySources(m)
  return sources.every(k=>live[k]&&(k!=='studio'||live.folderKey===catalog.folderKey))
}
export function discardReview(m,requestId){
  if(m.review&&(!requestId||m.review.id===requestId)){
    clearTimeout(m.review.timer)
    m.review.controller.abort()
    m.review=null
  }
}
async function preview(m,arg){
  if(m.busy||m.review?.scanning)return {error:'正在整理，请稍候再试。'}
  const options=parseRequest(m,arg)
  if(options.error)return options
  discardReview(m)
  const state={id:arg.requestId,controller:new AbortController(),cfg:m.cfg,scanning:true,options,
    token:randomUUID(),expires:Date.now()+TTL,cards:new Map()}
  m.review=state
  state.timer=setTimeout(()=>discardReview(m,state.id),TTL)
  state.timer.unref?.()
  const signal=AbortSignal.any([state.controller.signal,m.controller.signal,AbortSignal.timeout(45000)])
  const fmt=calendar(m.tz),{range}=options
  const stats={counts:{},partial:false,logsMissing:false,unavailable:[],duplicate:0}
  const candidates=[]
  try{
    for(const channel of options.sources){
      signal.throwIfAborted()
      try{
        if(isWorldChannel(channel)){
          stats.worldGaps??={}
          const moments=await previewWorld(m.ctx,m.host,channel,range.since,range.until,stats,options.keyword,signal)
          candidates.push(...(options.keyword?moments:distinctStories(moments,m.tz)))
          await yieldToHost()
        }else if(channel==='studio'){
          if(options.keyword){stats.artNotSearched=true;continue}
          for(const day of studioDays(range)){
            signal.throwIfAborted()
            const sub={counts:{}}
            const rows=studioCandidates(options.catalog.folder,range.since,range.until,sub,{days:[day],includeRecent:true})
            stats.counts.studio=(stats.counts.studio||0)+rows.length
            if(sub.studioMissing){stats.studioMissing=true;break}
            stats.partial||=!!sub.partial
            candidates.push(...rows)
            await yieldToHost()
          }
        }else candidates.push(...await conversations(m,channel,options,stats,signal))
      }catch{
        signal.throwIfAborted()
        stats.unavailable.push(labels[channel]||worldName(channel))
      }
    }
    if(m.review!==state||!cardValid(m,state))return expired()
    const seen=oldIndex(m.book),filtered=[],reserved=new Set(),artwork=[],episodes=new Set()
    for(const c of candidates){
      if(duplicate(c,seen)){stats.duplicate++;continue}
      const ep=worldIdentity(c)
      if(ep){
        if(episodes.has(ep)){stats.repeatedIds=(stats.repeatedIds||0)+1;continue}
        episodes.add(ep)
      }
      if(c.channel==='studio'){artwork.push(c);continue}
      for(const row of c.messages)if(row.image&&/^(?:imggen|studio)\//.test(row.image))reserved.add(row.image.split('/').at(-1))
      filtered.push(c)
    }
    const artworkRefs=new Set(seen.images)
    let tried=0
    for(const c of artwork){
      signal.throwIfAborted()
      if(reserved.has(c.messages[0].image.split('/').at(-1)))continue
      if(++tried>48){stats.partial=true;break}
      const img=photo(m,c,options)
      if(img){
        const ref=hash(img)
        if(artworkRefs.has(ref))stats.duplicate++
        else{c.original=ref;artworkRefs.add(ref);filtered.push(c)}
      }else stats.unreadable=(stats.unreadable||0)+1
      await yieldToHost()
    }
    signal.throwIfAborted()
    if(m.review!==state||!cardValid(m,state))return expired()
    const cards=[]
    const curated=siftHistory(filtered,options.keyword)
    stats.routine=filtered.length-curated.length
    for(const moment of rankHistory(curated,maxCards,m.tz)){
      const card=describe(m,moment,fmt)
      state.cards.set(card.id,{moment,card})
      cards.push(card)
    }
    state.scanning=false
    stats.more=cards.length===maxCards&&curated.length>cards.length
    return {token:state.token,cards,stats,from:fmt.format(range.since),to:fmt.format(range.until),
      bindTail:options.peer&&!m.cfg.peer?options.peer.slice(-4):''}
  }catch{
    return {error:signal.aborted?'查找已取消或超时，请缩短回顾范围。':'没能读到这段时间的记录，请换个时间范围。'}
  }finally{
    if(state.scanning&&m.review===state)discardReview(m,state.id)
  }
}
export async function reviewAction(m,method,arg){
  if(method==='historyPreview')return preview(m,arg)
  if(method==='historyClose'){
    if(keyOK(arg?.requestId))discardReview(m,arg.requestId)
    return {ok:true}
  }
  const session=m.review
  if(!session||!arg||arg.token!==session.token||session.scanning||!cardValid(m,session))return expired()
  if(method==='historyPhoto'){
    const item=session.cards.get(arg.id)
    if(!item)return expired()
    const url=photo(m,item.moment,session.options)
    if(!url)return {error:'没找到这张图的本机原件。'}
    const ref=hash(url)
    if(item.viewed&&item.viewed!==ref||item.moment.original&&item.moment.original!==ref)return expired()
    item.viewed=ref
    return {imageUrl:url}
  }
  if(method!=='historySave'||m.busy)return {error:'正在整理，请稍后再试。'}
  const ids=arg.ids
  if(!Array.isArray(ids)||!ids.length||ids.length>maxSave||new Set(ids).size!==ids.length||
     ids.some(id=>typeof id!=='string'||!session.cards.has(id)))return {error:'请重新选择要收藏的片段。'}
  const selected=ids.map(id=>session.cards.get(id))
  const bind=!m.cfg.peer&&selected.some(x=>x.card.channel==='qq')
  if(bind&&arg.bindPeer!==true)return {error:'请确认这次收藏的 QQ 联系人。'}
  const book=bind?m.open(session.options.peer):m.book
  const index=oldIndex(book),items=[]
  let missing=0
  for(const {moment,card,viewed} of selected){
    if(duplicate(moment,index))continue
    let image=card.hasImage?photo(m,moment,session.options):null
    if(image&&viewed&&hash(image)!==viewed)image=null
    if(card.channel==='studio'){
      if(!image||hash(image)!==moment.original){missing++;continue}
      if(index.images.has(moment.original))continue
    }
    if(image)index.images.add(hash(image))
    items.push({moment,card,image})
  }
  // Only previously previewed server-side records may reach disk. No client-
  // supplied text, pictures, account switches or prose requests are accepted.
  if(items.length)m.importPages(book,items,bind?session.options.peer:null)
  discardReview(m,session.id)
  return {added:items.length,missing,skipped:ids.length-items.length-missing,
    first:items[0]?.card.id||'',state:m.status()}
}
