// Selection is deterministic. A score is used only to order suggestions, never as an authorisation.
import {privateLine} from './writer.mjs'
import {hash} from './source.mjs'
import {isWorldChannel,permitsWorld,worldTopic} from './world-kind.mjs'
import {recentStories,repetition,storyKind} from './variety.mjs'

const DAY=86400000
const event=m=>['touch','figure','event','artwork'].includes(m.kind)
const time=p=>Date.parse(p.date+'T00:00:00Z')
const touch=p=>p.channel==='native'?p.messages?.find(m=>m.kind==='touch'):null
const action=p=>touch(p)?.text?.match(/^\[互动：([^\s×\]]+)/u)?.[1]||''
const spoken=p=>p.messages.filter(m=>!event(m)&&m.text?.trim()&&!/^\[(图片|表情包|画作)\]$/.test(m.text.trim()))
const concrete=/第一次|原来|没想到|记得|上次|这回|居然|终于|害羞|气笑|笑死|憋笑|舍不得|我怕|委屈|安心|惦记|嘀咕|偷偷|哼|呆毛|别乱|明明|嘴硬|差点|偏偏|脸红|想你|难过|怪我|对不起|谢谢你/
const routine=/^(?:好(?:的|吧|呀|哦)?|嗯+|哦+|哈+|嘿+|哇+|啊+|舒服|再来|摸摸|好棒|真棒|喜欢|好看|可爱|收到|知道了|晚安|早安|咦|喵+|汪+|OK)[呀呢啦哒哦啊~～…！!？?。，. ]*$/iu
const plain=s=>s.normalize('NFKC').replace(/[\s\p{P}\p{S}]/gu,'').toLowerCase()

export function canDraft(p,cfg) {
  if(isWorldChannel(p.channel))return permitsWorld(cfg,p.channel)&&p.source==='local'&&!!p.worldTag&&
    Array.isArray(p.messages)&&p.messages.length===1&&p.messages.every(m=>m.kind==='event'&&
      typeof m.text==='string'&&m.text.length>0&&m.text.length<=180&&!privateLine(m.text))
  return p.source==='local' && ['native','qq'].includes(p.channel||'qq') && Array.isArray(p.messages)
    && p.messages.length>0 && p.messages.length<=30
    && p.messages.every(m=>typeof m.text==='string'&&!privateLine(m.text))
    && spoken(p).length>0
}
export function foldIndex(pages) {
  const index=new Map()
  for(const page of pages)if(page.source==='pet'&&Array.isArray(page.woven)){
    for(const id of page.woven)if(typeof id==='string'&&id!==page.id)index.set(id,page)
  }
  return index
}
export function touchStrength(p){
  if(!touch(p))return null
  const reply=spoken(p).find(m=>m.role==='pet')?.text.trim()||''
  if(!reply||routine.test(reply))return 0
  if(concrete.test(reply))return 3
  if(/×(?:[2-9]|\d{2,})\]/.test(touch(p).text)&&plain(reply).length>=5)return 2
  return plain(reply).length>=10?2:1
}

// Unprompted live collection has a higher threshold than a deliberate history search.
export function keepLive(p,recent){
  const strength=touchStrength(p)
  if(strength===null)return true
  if(strength<2)return false
  const prior=recent.filter(q=>action(q)===action(p))
  if(!prior.length)return true
  const line=plain(spoken(p)[0]?.text||'')
  return strength===3&&!prior.some(q=>spoken(q).some(m=>plain(m.text)===line))
}

// Keep the best moment for each repeated touch in ordinary discovery.
// A specific word search still returns the original matching moments.
export function siftHistory(items,keyword){
  if(keyword)return items
  const kept=[],buckets=new Map()
  for(const p of items){
    const strength=touchStrength(p)
    if(strength===null){kept.push(p);continue}
    if(!strength)continue
    const key=action(p),list=buckets.get(key)||[]
    list.push({p,strength})
    buckets.set(key,list)
  }
  for(const list of buckets.values()){
    list.sort((a,b)=>b.strength-a.strength||b.p.score-a.p.score||Date.parse(b.p.messages[0].ts)-Date.parse(a.p.messages[0].ts))
    const used=new Set(),times=[]
    for(const {p} of list){
      const at=Date.parse(p.messages[0].ts),value=plain(spoken(p)[0].text)
      if(used.has(value)||times.some(t=>Math.abs(t-at)<2*DAY))continue
      kept.push(p);used.add(value);times.push(at)
      if(used.size===3)break
    }
  }
  return kept
}

export const sealPages=pages=>hash(JSON.stringify(pages.map(p=>[
  p.id,p.petName,p.date,p.channel,p.category,p.media,p.messages.map(m=>[m.id,m.ts,m.kind,m.role,m.text])
])))

function quality(p){
  if(isWorldChannel(p.channel))return (p.favorite?14:0)+Math.max(4,Math.min(13,Math.floor((p.worldScore||40)/6)))
  const voices=spoken(p),user=voices.find(m=>m.role==='user'&&!routine.test(m.text))
  const value=voices.some(m=>concrete.test(m.text))
  const special=({nickname:10,heart:9,friction:8,fun:7,art:4})[p.category]||0
  return (p.favorite?14:0)+special+(user?4:0)+(value?4:0)+(p.media?2:0)+(voices.length>2?1:0)
}

export function propose(pages,attempted,now,stories=[],cfg){
  const covered=foldIndex(pages)
  const recent=new Set((attempted||[]).filter(x=>x.at>now-DAY).map(x=>x.key))
  const pool=pages.filter(p=>canDraft(p,cfg)&&!covered.has(p.id)&&!recent.has(p.id)&&Number.isFinite(time(p)))
    .sort((a,b)=>time(b)-time(a)||b.savedAt-a.savedAt||a.id.localeCompare(b.id))
  const open=new Map(),groups=[]
  for(const p of pool){
    const kind=action(p)
    const strength=touchStrength(p)
    if(!p.favorite&&strength===0)continue
    // Only fold native, text-only interactions of the same kind. Preserve all original pages.
    const match=kind&&!p.media&&p.messages.length<=3&&!p.originalRef&&p.messages.filter(event).length===1&&
      p.messages.every(m=>event(m)||m.role==='pet')&&['other',undefined].includes(p.category)
    const key=match?JSON.stringify([p.petName,kind]):''
    const prior=key&&open.get(key)
    if(prior&&prior.length<3&&time(prior[0])-time(p)<=14*DAY&&prior.every(q=>q.date!==p.date)){
      prior.push(p);continue
    }
    const group=[p]
    groups.push(group)
    if(key)open.set(key,group)
  }
  const proposals=[]
  for(const group of groups){
    const p=group[0],multi=group.length>1,star=group.some(q=>q.favorite)
    const score=Math.max(...group.map(quality))+(multi?6:0)
    const kind=action(p)
    if(!star&&!multi&&(kind?touchStrength(p)<3:score<4))continue
    const reason=multi?group.length+' 天的'+kind+'，合写一页':star?'你珍藏的片段':
      isWorldChannel(p.channel)?'独自经历 · '+worldTopic(p):
      ({nickname:'特别的称呼',heart:'一次谈心',friction:'有情绪的小事',fun:'让人气笑的瞬间',art:'画面和当时的回应'})[p.category]||
      (kind?'有个性的小反应':'有细节的对话')
    // Diversity affects order only, after the original quality threshold.
    const penalty=star||!stories.length?0:5*repetition(storyKind(p),stories)
    proposals.push({ids:group.map(q=>q.id),seal:sealPages(group),reason,score:score-penalty,star,
      tag:kind?'touch':isWorldChannel(p.channel)?storyKind(p):p.category||'other',date:p.date,channel:p.channel||'qq'})
  }
  proposals.sort((a,b)=>b.score-a.score||b.date.localeCompare(a.date))
  // Put different themes first. At most one ordinary moment per theme is preselected.
  const seen=new Set(),leading=[],rest=[]
  for(const item of proposals){
    const fresh=!seen.has(item.tag)
    seen.add(item.tag)
    const recommended=(item.star||fresh)&&leading.length<6
    const {score,star,tag,...row}=item
    ;(recommended?leading:rest).push({...row,recommended})
  }
  return [...leading,...rest].slice(0,12)
}

// A saved excerpt is not a standing request for prose. Only history that the
// user has already kept can be considered, and a favourite is never a command.
export function quietChoice(book,sources,now,blocked=new Set(),cfg){
  const covered=foldIndex(book.pages)
  const pool=book.pages.filter(p=>p.recovered===true&&p.historyTriedAt==null&&
    !blocked.has(p.id)&&!covered.has(p.id)&&sources.includes(p.channel||'qq')&&
    Number.isFinite(p.savedAt)&&now-p.savedAt>=60*60000&&canDraft(p,cfg))
  const byId=new Map(pool.map(p=>[p.id,p]))
  for(const group of propose(pool,book.attempted,now,recentStories(book.pages,sources),cfg)){
    const items=group.ids.map(id=>byId.get(id))
    const meaningful=items.some(p=>{
      if(isWorldChannel(p.channel))return p.favorite||p.worldScore>=48||concrete.test(p.messages[0].text)
      const lines=spoken(p).filter(m=>!routine.test(m.text.trim()))
      if(!lines.length)return false
      if(touch(p))return touchStrength(p)>=3||(items.length>1&&touchStrength(p)>=2)
      return lines.some(m=>concrete.test(m.text))||
        (['nickname','heart','friction','fun'].includes(p.category)&&lines.some(m=>plain(m.text).length>=4))||
        (p.category==='art'&&lines.some(m=>m.role==='user'&&plain(m.text).length>=4))||
        (lines.some(m=>m.role==='user')&&lines.some(m=>m.role==='pet')&&lines.length>=3)
    })
    if(meaningful)return items
  }
  return []
}
