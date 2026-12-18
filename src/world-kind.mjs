// Portable descriptors shared by the panel and the local reader. No host data.
const blockedWorlds=new Set(['console','desktop-pet','qqbot','imggen','fish-time-museum','constructor','prototype','__proto__','con','prn','aux','nul','conin','conout'])
export const validWorld=id=>typeof id==='string'&&id.length<=63&&/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(id)
  &&!blockedWorlds.has(id)&&!/^(?:com|lpt)\d$/.test(id)
export const lifeAdapters={
  fishdaily:['肥鱼和你的日常','已记下的日常、做饭、点餐和外出。跳过计划与待办。'],
  feast:['鱼的每一天','吃过的东西、口味和已归档的纪念卡。日程不当成经历。'],
  numen:['星海湾小镇','本机留存的下线手账。过滤在线状态、动作计数和聊天，不连接服务器。'],
  terrarium:['Terrarium 生态箱','陆地和水域里有记录的变化与离别，略过重复的小时快照。']
}
export function isWorldChannel(id){
  if(typeof id!=='string')return false
  const [scheme,world,...extra]=id.split(':')
  return !extra.length&&validWorld(world)&&(['ext','feed','facts'].includes(scheme)||scheme==='life'&&Object.hasOwn(lifeAdapters,world))
}
export function worldName(channel){
  if(!isWorldChannel(channel))return ''
  const [mode,id]=channel.split(':')
  return mode==='life'?lifeAdapters[id][0]:(mode==='feed'?'故事簿 · ':mode==='facts'?'里程碑 · ':'插件 · ')+id
}
export const worldTopics={daily:'生活小事',meal:'今天吃了什么',cook:'下厨',outing:'出门走走',taste:'口味',departure:'离别',growth:'成长',change:'新的变化',town:'小镇手账',story:'一段经历',milestone:'特别的日子'}
export function worldTopic(p){
  return Object.hasOwn(worldTopics,p?.worldTag)?worldTopics[p.worldTag]:'自己的经历'
}
export function permitsWorld(cfg,channel){
  return isWorldChannel(channel)&&cfg?.allowWrite===true&&Array.isArray(cfg.sources)&&cfg.sources.includes(channel)&&
    Array.isArray(cfg.worldWriting)&&cfg.worldWriting.includes(channel)
}
