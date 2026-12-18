// Local, transient descriptions. Neither past excerpts nor their identifiers,
// dates, tags or counts belong in a model request.
const event=m=>['touch','event','figure','artwork'].includes(m.kind)
const spoken=(p,role)=>(p.messages||[]).filter(m=>m.role===role&&!event(m))
  .map(m=>(m.text||'').replace(/\[(?:图片|表情包|画作)(?::[^\]]*)?\]/gu,'').trim()).filter(Boolean).join('\n')
const praise=/好看|喜欢|漂亮|真棒|画得好|画得真|可爱|好美|绝了|惊艳|真美|太美|都美|很美|好萌|好厉害|太厉害|爱了|好帅|哇塞|夸你|太棒|好棒/
const change=/改一改|能不能改|要不改|换个|不(?:太|够|怎么|是很)?(?:好看|喜欢|合适|满意|可爱|漂亮)|不如|别画|不好|画错|不像|太丑|不对劲|看不清|怪怪的/
const teased=/气笑|哭笑不得|笑死|好气|故意的吧|拿你没办法|哈哈哈|绷不住|憋不住|服了你/
const milestone=/(?:今天|你的|我的|我们|明天|过|祝.{0,6})生日|生日快乐|周年|纪念日|毕业了|重逢|第一次(?:见面|叫|喊|一起|告白)/
const asks=/[？?]|哪(?:个|张|幅|种)|怎么样|喜不喜欢|觉得呢|选一|好不好|要不要|行不行|好看吗|想不想/
const light=/^(?:两[个张种幅]?|这[个张幅]?|你画的|每[个张幅]?|我)?(?:都|也|超|很|真|挺|最|好|太|一样|特别|非常|超级){0,4}(?:好看|漂亮|可爱|喜欢|美|棒|厉害|绝了|帅|萌|爱了|赞|可以|不错)[呀哇啊呢啦的了哦嘛哒诶嗯哈阿]*$/u

export function storyKind(p){
  if(p.worldTag)return 'world:'+p.worldTag
  const category=p.category||'other'
  if(p.channel==='studio')return 'studio'
  const touch=(p.messages||[]).find(m=>m.kind==='touch')
  if(touch)return 'touch:'+(/^\[互动：([^\s×\]]+)/u.exec(touch.text)?.[1]||'other')
  if(['heart','friction','nickname'].includes(category))return category
  const reply=spoken(p,'user')
  if(milestone.test(reply)||milestone.test(spoken(p,'pet')))return 'milestone'
  if(category!=='art')return category
  if(change.test(reply))return 'art:change'
  if(teased.test(reply))return 'art:tease'
  if(!praise.test(reply))return 'art:other'
  const plain=reply.replace(/[\s\p{P}\p{S}]/gu,'')
  return (plain.length<=5||light.test(plain))?'art:praise':'art:detail'
}

export function recentStories(pages,sources){
  const written=p=>p.writtenAt||p.savedAt||0
  return pages.filter(p=>p.source==='pet'&&(!sources||sources.includes(p.channel||'qq')))
    .sort((a,b)=>written(b)-written(a)).slice(0,3).map(storyKind)
}

// A repeated scene can still win on merit. Never remove a candidate or
// lower an eligibility threshold. An especially important day is exempt.
export function repetition(kind,recent){
  if(kind==='milestone'||kind==='nickname'||kind==='studio'||kind==='other')return 0
  let cost=0
  for(const [i,earlier] of recent.entries()){
    const weight=[1,.75,.4][i]||0
    if(kind===earlier)cost+=weight
    else if(kind.startsWith('art:')&&earlier.startsWith('art:')){
      const bothPraised=[kind,earlier].every(k=>k==='art:praise'||k==='art:detail')
      cost+=weight*(bothPraised ? .6 : .12)
    }
  }
  return Math.min(cost,2)
}

// Rerank the second place only after a first candidate actually passed
// every eligibility check. Preserve the existing order on ties.
export function rankLive(candidates,recent,first){
  const firstKind=first&&storyKind(first)
  return candidates.map(item=>{
    const kind=storyKind(item)
    const penalty=15*repetition(kind,recent)+(first?26*repetition(kind,[firstKind]):0)
    return {item,value:(item.score||0)-penalty}
  }).sort((a,b)=>b.value-a.value).map(x=>x.item)
}

export function reflectionGuide(moment,recent=[]){
  if(moment.worldTag){
    const nuance=moment.worldTag==='departure'?'如果是离别，不用解释原因或自责。':
      moment.worldTag==='growth'?'留住你注意到变化的那一刻。':
      ['meal','taste','cook'].includes(moment.worldTag)?'写一点自己的偏好或小小的意外，不要写菜单。':
      '这一瞬有什么是你想悄悄留给自己的？'
    return '这是你在一个世界里自己的经历。记录是素材，不是说出口的台词。只记实际发生的事和你自己的感受，不补写对话、同行者、原因或前后剧情。不编造对方在场、偏好或想念，不必联系主人。'+nuance
  }
  const kind=storyKind(moment), echo=repetition(kind,recent)>=.7
  const praiseScene=kind==='art:praise'||kind==='art:detail'
  const asked=asks.test(spoken(moment,'pet'))
  let focus=''
  if(kind==='art:praise'&&asked)
    focus='你当时问的，和对方实际答的，碰到一起了吗？留意自己原本等着听见的那一点。若答得笼统，也别猜对方敷衍。'
  else if(kind==='art:detail')
    focus='对方回应里的哪个小地方让你停了一下？可以写它为什么偏偏对你有分量，不用再交代一遍发图的经过。'
  else if(kind==='art:praise')
    focus='收到夸奖那一刻，除了高兴，自己有没有冒出别的念头？没有也不用硬找反差。'
  else if(kind==='art:change')
    focus='对方的反应和你自己的看法碰在一起时，你最在意哪里？没发生的修改不要写成事实。'
  else if(kind==='art:tease'||kind==='fun')
    focus='笑点留给原话。你当时是想继续闹，还是已经有点收不住场，或另有感受？顺着自己的反应写。'
  else if(kind.startsWith('touch:'))
    focus='想想那一瞬嘴上说的和心里想的有没有一点距离。一句就能写完时，留这一句。'
  else if(kind==='heart')
    focus='哪一句改变了你接下来想说的话？停在你自己的迟疑、松口气或没弄明白的地方，别替对方下结论。'
  else if(kind==='nickname')
    focus='叫出口前后，你在等什么反应？写称呼落到自己心里的那一刻。'
  else if(kind==='friction')
    focus='有哪一点你当时没有说透？保留事情结束时你自己的真实态度。'
  const vary=echo?(praiseScene?
    '这样的场景容易写得相像。避开从晒图写到被夸、以得意收尾的固定顺序。这句回应里，换成别的一次夸奖，哪个念头就不会有了？':
    '相似的小事只抓这一次不同的地方。没什么新话，可以就此打住。'):''
  return [focus,vary].filter(Boolean).join('')
}
