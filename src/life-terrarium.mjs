// Snapshots are observations, not a record of who caused a change.
const species=new Map(Object.entries({
  fern:'蕨类',clover:'三叶草',moss:'苔藓',basil:'罗勒',bean:'豆苗',sunflower:'向日葵',mint:'薄荷',daisy:'雏菊',
  lavender:'薰衣草',tomato:'番茄',strawberry:'草莓',mushroom:'蘑菇',watermelon:'西瓜',melon:'甜瓜',wheat:'小麦',
  guppy:'孔雀鱼',goldfish:'金鱼',perch:'鲈鱼',neon_tetra:'霓虹灯鱼',corydoras:'鼠鱼',medaka:'青鳉',
  shrimp:'小虾',aquatic_snail:'水螺',aphid:'蚜虫',beetle:'甲虫',ladybug:'瓢虫',spider:'蜘蛛',ant:'蚂蚁',
  woodlouse:'潮虫',snail:'蜗牛',bee:'蜜蜂',butterfly:'蝴蝶',fly:'苍蝇'
}))
const time=v=>Number.isSafeInteger(v)&&v>0
const list=(a,max=256)=>Array.isArray(a)?a.slice(-max):[]
const validId=value=>typeof value==='string'&&/^[A-Za-z0-9._:-]{1,96}$/.test(value)
const valid=m=>validId(m?.id)&&typeof m.species==='string'&&m.species.length>0&&m.species.length<=48
export function terrariumRows(state,habitat){
  if(!state||!['land','water'].includes(habitat))return []
  const water=habitat==='water',where=water?'水族箱':'陆地生态箱'
  const results=[],keys=new Set()
  const add=(tag,at,id,title,text,score)=>{
    const key=[habitat,tag,at,id].join(':')
    if(keys.has(key))return
    keys.add(key)
    results.push({key,at,tag,title,text,score})
  }
  for(const r of list(state.deaths)){
    if(!time(r?.recordedAtMs)||!valid(r.organism))continue
    const name=species.get(r.organism.species)||'小生命'
    add('departure',r.recordedAtMs,r.organism.id,'告别'+name,where+'里的一只'+name+'离开了。',67)
  }
  let prior
  for(const sample of list(state.history,168)){
    const at=sample?.recordedAtMs,values=sample?.[water?'fish':'plants']
    if(!time(at)||!Array.isArray(values)||values.length>256||values.some(x=>!valid(x))){prior=null;continue}
    const members=new Map(values.map(m=>[m.id,m]))
    if(members.size!==values.length){prior=null;continue}
    if(prior&&at>prior.at&&at-prior.at<=3*3600000){
      const arrivals=new Set()
      for(const item of values){
        const old=prior.members.get(item.id)
        const name=species.get(item.species)
        if(!name)continue
        if(!old&&!prior.species.has(item.species)&&!arrivals.has(item.species)){
          arrivals.add(item.species)
          add('change',at,item.id,'多了'+name,where+'里新出现了'+name+'，上一次记录里还没有。',56)
        }else if(!water&&old?.species===item.species&&Number.isInteger(old.stage)&&old.stage>=0&&
          Number.isInteger(item.stage)&&item.stage>old.stage&&item.stage<=3){
          add('growth',at,item.id,name+'长大了一点',where+'里的'+name+'进入了新的生长阶段。',54)
        }
      }
    }
    prior={at,members,species:new Set(values.map(x=>x.species))}
  }
  return results
}
