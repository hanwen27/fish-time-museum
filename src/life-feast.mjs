// The dated schedule (life/YYYY-MM-DD.json) is a plan. Use only eaten,
// completed free-time activities and entries copied into an actual journal.
const list=(v,n)=>Array.isArray(v)?v.slice(-n):[]
const validAt=at=>Number.isSafeInteger(at)&&at>0
const label=(s,max)=>typeof s==='string'&&s.length<=max&&
  !/[\p{Cc}\p{Cf}<>]|(?:计划要|打算|还没|待办|聊天记录|私聊|转发消息|执行命令|提示词|尚未完成)/u.test(s)?s.trim():''
export function feastRows(state,journals=[],plays=[],since=0,until=Infinity){
  const rows=[],seen=new Set()
  function add(at,tag,title,text,score){
    if(!validAt(at)||!text||!title||text.length>180||title.length>20)return
    // A journal card may have copied the same source event.
    const key='feast:'+at+':'+(tag==='daily'?'activity':'meal')
    if(seen.has(key))return
    seen.add(key)
    const row={key,at,tag,title,text,score}
    rows.push(row)
    return row
  }
  // One meal and its nearby taste response belong on the same card. Match
  // the nearest previous serving of the same dish, never just a close clock.
  const served=new Map()
  for(const m of list(state?.eaten,512)){
    const name=label(m?.name,60)
    if(!name||!validAt(m.at)||typeof m.bite!=='boolean'||typeof m.miss!=='boolean')continue
    const action=m.bite?'尝了一口':'吃过'
    const row=add(m.at,'meal',name.length<=14?action+name:'这次的味道',action+name+(m.miss?'，这一口不太合口味。':'。'),m.miss?58:36)
    if(!row||m.at<since||m.at>until)continue
    if(!served.has(name))served.set(name,[])
    served.get(name).push({id:m.id,row,miss:m.miss})
  }
  for(const play of list(plays,36))for(const item of list(play?.done,80)){
    const activity=label(item?.activity,80)
    if(!activity)continue
    add(item.at,'daily',activity.length<=20?activity:'空下来做的事',activity,54)
  }
  for(const journal of list(journals,36)){
    if(journal?.version!==1)continue
    for(const card of list(journal.cards,32))for(const e of list(card?.entries,2)){
      const text=label(e?.text,170)
      if(!text)continue
      if(e.kind==='meal'&&['尝了一口','吃过'].includes(e.note))
        add(e.at,'meal','留在卡片里的味道',e.note+text+'。',48)
      if(e.kind==='activity')add(e.at,'daily',text.length<=20?text:'纪念卡里的小事',text,64)
    }
  }
  for(const r of list(state?.reactions,512)){
    const name=label(r?.name,60)
    if(!name||typeof r.liked!=='boolean'||!validAt(r.at)||r.at<since||r.at>until)continue
    const match=served.get(name)?.filter(m=>(!m.id||!r.id||m.id===r.id)&&r.at>=m.row.at&&r.at-m.row.at<=300000)
      .sort((a,b)=>b.row.at-a.row.at)[0]
    if(match){
      if(!match.miss&&!match.paired){
        match.row.text=match.row.text.slice(0,-1)+(r.liked?'，记下了喜欢的口味。':'，不太合口味。')
        match.row.score=r.liked?41:58
        match.paired=true
      }
      continue
    }
    if(seen.has('feast:'+r.at+':meal'))continue
    const key='taste:'+r.at
    if(seen.has(key))continue
    seen.add(key)
    rows.push({key,at:r.at,tag:'taste',title:r.liked?'合口味的那一道':'口味不太对',text:name+(r.liked?'，记下了喜欢的口味。':'，记下了不太喜欢的口味。'),score:38})
  }
  return rows
}
