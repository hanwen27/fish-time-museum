import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {Museum} from '../src/index.mjs'
import {hash} from '../src/source.mjs'

const MINUTE=60000,HOUR=60*MINUTE,DAY=24*HOUR
const base=Date.parse('2026-12-16T08:00:00Z')
const response={text:JSON.stringify({title:'纸船里的一阵风',paragraphs:['我把那两句话念了两遍。哼，明明想笑，怎么偏要把嘴角藏好。'],format:'letter'})}
const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO1j3XwAAAAASUVORK5CYII='

// 模拟 historySave 已经落盘的旧页，不访问历史预览、真实档案或真实模型。
function page(n=1,extra={}){
  const at=base-n*DAY
  return {id:hash('quiet-page'+n),title:'临时素材',source:'local',recovered:true,channel:'native',category:'fun',
    date:new Date(at).toISOString().slice(0,10),savedAt:base,petName:'小墨',format:'chat',serial:String(n),
    messages:[{id:'p'+n,ts:at,role:'pet',text:'第'+n+'艘小纸船出发啦。'},{id:'u'+n,ts:at+200,role:'user',text:'哈哈哈又被你气笑了！'}],
    paragraphs:['原话'],favorite:false,...extra}
}

async function fixture(t,items=[page()],handler=async()=>response){
  const dataDir=mkdtempSync(join(tmpdir(),'museum-quiet-'))
  let now=base,m,reading=false
  const calls=[],events=[],forbidden=[]
  const deny=name=>(...args)=>{forbidden.push(name);assert.fail('禁止调用 '+name)}
  const host={
    cognition:{async request(arg){calls.push(arg);return handler(arg)}},
    store:{range(query){
      if(!reading)return deny('事件扫描')(query)
      assert.equal(query.source,'desktop-pet')
      return events
    }},
    blob:deny('图片读取')
  }
  async function open(){
    if(m)await m.stop()
    m=new Museum({botName:'小墨',dataDir,timezone:'Asia/Shanghai'},{clock:()=>now,
      draw:deny('绘图'),scan:deny('档案扫描'),loadSdk:deny('真实 SDK'),sendToWriter:deny('独立模型')})
    await m.start(host)
    // 只显式调用回看入口；假时钟不依赖真实定时器或墙钟等待。
    clearInterval(m.timer)
    clearTimeout(m.first)
    return m
  }
  t.after(async()=>{
    try{await m?.stop()}finally{rmSync(dataDir,{force:true,recursive:true})}
    assert.deepEqual(forbidden,[])
  })
  await open()
  m.save({...m.book,pages:items})
  const api=(name,arg)=>m.invoke('museum',name,[arg])
  function enable(extra={}){
    const result=m.configure({enabled:false,sources:['native'],allowWrite:true,revisit:true,
      revisitKey:m.status().onePage.key,...extra})
    assert.ok(!result.error,result.error)
    return result
  }
  function livePair(n){
    const push=(type,meta,delta)=>events.push({source:'desktop-pet',type:'desktop-pet.'+type,
      cursor:events.length+1,ts:new Date(now+delta).toISOString(),meta})
    push('self',{kind:'say',beats:[{text:'新互动第'+n+'艘小纸船出发啦。'}]},MINUTE)
    push('message',{text:'哈哈哈又被你气笑了！'},2*MINUTE)
  }
  async function collect(){
    reading=true
    try{await m.collect()}finally{reading=false}
  }
  return {get m(){return m},calls,api,open,enable,livePair,collect,advance:ms=>{now+=ms}}
}

function original(m,id){return m.book.pages.find(p=>p.id===id)}
function unchanged(m,p){
  const stored=original(m,p.id)
  assert.equal(stored.source,p.source)
  for(const key of ['date','recovered','messages','paragraphs','media','originalRef','favorite']){
    assert.deepEqual(stored[key],p[key],key+' 应保留原始记录')
  }
}

test('小事可以只记一句独白，落盘保留原话，打开不额外请求写作',async t=>{
  const p=page()
  const innerVoice='我想让那只小船慢一点到岸。'
  const f=await fixture(t,[p],async()=>({text:JSON.stringify({title:'小船靠岸',format:'chat',paragraphs:[],innerVoice})}))
  f.enable()
  f.advance(HOUR)
  await f.m.tick()
  await f.open()
  const record=await f.api('page',p.id)
  assert.deepEqual(record.messages,p.messages)
  assert.equal(record.innerVoice,innerVoice)
  assert.equal(record.shortEntry,true)
  assert.deepEqual(record.paragraphs,[])
  assert.equal(f.calls.length,1)
  assert.equal(f.m.status().onePage.remaining,1)
  assert.match(f.calls[0].brief,/innerVoice/)
})

test('后台旧事默认关闭，只有写作许可不能隐式开启',async t=>{
  const p=page(),f=await fixture(t,[p])
  assert.equal(f.m.status().options.revisit,false)
  await f.m.revisit()
  f.advance(2*DAY)
  await f.m.revisit()
  const state=f.m.configure({enabled:false,sources:['native'],allowWrite:true})
  assert.ok(!state.error,state.error)
  assert.equal(state.options.revisit,false)
  await f.m.revisit()
  f.advance(HOUR)
  await f.m.revisit()
  assert.equal(f.calls.length,0)
  unchanged(f.m,p)
})

test('单独开启历史自动日记：保存、阅读和初次回看不写，满一小时才写旧页',async t=>{
  const p=page(),f=await fixture(t,[p])
  const state=f.enable()
  assert.equal(state.options.enabled,false)
  assert.equal(state.options.revisit,true)
  assert.equal(state.options.allowWrite,true)
  assert.equal(f.calls.length,0)
  await f.api('list')
  await f.api('page',p.id)
  await f.m.revisit()
  assert.equal(f.calls.length,0)
  f.advance(HOUR-1)
  await f.m.revisit()
  assert.equal(f.calls.length,0)
  f.advance(1)
  await f.m.revisit()
  assert.equal(f.calls.length,1)
  assert.match(f.calls[0].brief,/第1艘小纸船/)
  assert.deepEqual(f.calls[0].tools,[])
  assert.equal(f.calls[0].hint.rounds,1)
  const written=await f.api('page',p.id)
  assert.equal(written.source,'pet')
  assert.equal(written.writtenOn,'2026-12-16')
  assert.equal(written.writtenAt,base+HOUR)
  assert.match(f.calls[0].brief,/不要把过去的事写成刚刚发生/)
  assert.equal(written.writingProvider,'persona')
  for(const key of ['id','date','recovered','messages','favorite'])assert.deepEqual(written[key],p[key])
  assert.equal(f.m.book.pages.length,1)
  assert.equal(f.m.status().options.enabled,false)
  assert.equal(f.m.book.last,null)
  assert.equal(f.m.status().batch.active,false)
})

test('保存设置和单纯阅读永远不调用回看入口，即使已过等待时间',async t=>{
  const p=page(),f=await fixture(t,[p])
  let revisits=0
  const revisit=f.m.revisit.bind(f.m)
  f.m.revisit=(...args)=>{revisits++;return revisit(...args)}
  f.enable()
  f.advance(3*DAY)
  for(let i=0;i<3;i++){
    f.enable()
    await f.api('list')
    await f.api('page',p.id)
    f.m.status()
  }
  assert.equal(revisits,0)
  assert.equal(f.calls.length,0)
  unchanged(f.m,p)
})

test('重复和并发回看只发一次请求，不重复装订',async t=>{
  let send
  const f=await fixture(t,[page(),page(2)],()=>new Promise(resolve=>{send=resolve}))
  f.enable()
  await f.m.revisit()
  f.advance(HOUR)
  const running=f.m.revisit(),duplicates=[]
  try{
    await new Promise(resolve=>setImmediate(resolve))
    assert.equal(f.calls.length,1)
    duplicates.push(f.m.revisit(),f.m.revisit())
    await f.api('list')
    assert.equal(f.calls.length,1)
  }finally{
    send?.(response)
    await Promise.all([running,...duplicates])
  }
  await Promise.all([f.m.revisit(),f.m.revisit()])
  assert.equal(f.calls.length,1)
  assert.equal(f.m.book.pages.filter(p=>p.source==='pet').length,1)
})

test('旧事最多一次滚动 24 小时，跨午夜和重启均不重置额度',async t=>{
  const f=await fixture(t,[page(),page(2),page(3)])
  f.enable()
  await f.m.revisit()
  f.advance(HOUR)
  await f.m.revisit()
  assert.equal(f.calls.length,1)
  await f.open()
  assert.equal(f.m.status().options.revisit,true)
  assert.equal(f.m.status().options.enabled,false)
  await f.m.revisit()
  f.advance(DAY-1)
  await f.m.revisit()
  assert.equal(f.calls.length,1)
  f.advance(1)
  await f.m.revisit()
  assert.equal(f.calls.length,2)
  assert.notEqual(f.calls[0].brief,f.calls[1].brief)
  assert.equal(f.m.book.pages.filter(p=>p.source==='pet').length,2)
  await f.open()
  await f.m.revisit()
  assert.equal(f.calls.length,2)
})

test('新互动先占一次，旧事占第二次，后续新互动只能保留原稿',async t=>{
  const f=await fixture(t,[page()])
  f.enable({enabled:true})
  await f.m.revisit()
  f.livePair(1)
  f.advance(20*MINUTE)
  await f.collect()
  assert.equal(f.calls.length,1)
  assert.match(f.calls[0].brief,/新互动第1艘/)
  f.advance(40*MINUTE)
  await f.m.revisit()
  assert.equal(f.calls.length,2)
  assert.doesNotMatch(f.calls[1].brief,/新互动/)
  assert.equal(original(f.m,page().id).source,'pet')
  f.livePair(2)
  f.advance(20*MINUTE)
  await f.collect()
  assert.equal(f.calls.length,2)
  assert.equal(f.m.status().onePage.remaining,0)
  const live=f.m.book.pages.filter(p=>!p.recovered)
  assert.equal(live.length,2)
  assert.equal(live.filter(p=>p.source==='pet').length,1)
  assert.equal(live.filter(p=>p.source==='local').length,1)
})

test('两个新互动用尽共享额度，旧事在重启后也不能多写',async t=>{
  const p=page(),f=await fixture(t,[p])
  f.enable({enabled:true})
  await f.m.revisit()
  for(const n of [1,2]){
    f.livePair(n)
    f.advance(20*MINUTE)
    await f.collect()
  }
  assert.equal(f.calls.length,2)
  f.advance(20*MINUTE)
  await f.open()
  await f.m.revisit()
  assert.equal(f.calls.length,2)
  unchanged(f.m,p)
  // 额度自然过期后，仍可整理从未请求过的旧页。
  f.advance(DAY)
  await f.m.revisit()
  assert.equal(f.calls.length,3)
  assert.equal(original(f.m,p.id).source,'pet')
})

for(const [name,handler] of [
  ['失败',()=>{throw Error('mock offline')}],
  ['skip',()=>({text:JSON.stringify({skip:true})})]
]){
  test(name+' 消耗一次额度并永久记住同页，不因重启、过日或重新开启而重试',async t=>{
    const p=page(),f=await fixture(t,[p],handler)
    f.enable()
    await f.m.revisit()
    f.advance(HOUR)
    await f.m.revisit()
    assert.equal(f.calls.length,1)
    assert.equal(f.m.status().onePage.remaining,1)
    unchanged(f.m,p)
    await Promise.all([f.m.revisit(),f.m.revisit()])
    f.advance(2*DAY)
    await f.open()
    await f.m.revisit()
    f.enable({revisit:false})
    f.enable()
    await f.m.revisit()
    f.advance(HOUR)
    await f.m.revisit()
    assert.equal(f.calls.length,1)
    unchanged(f.m,p)
    const next=page(2)
    f.m.save({...f.m.book,pages:[...f.m.book.pages,next]})
    f.advance(DAY)
    await f.m.revisit()
    assert.equal(f.calls.length,2)
    assert.match(f.calls[1].brief,/第2艘/)
    assert.doesNotMatch(f.calls[1].brief,/第1艘/)
    unchanged(f.m,p)
    unchanged(f.m,next)
  })
}

test('只写授权来源的 recovered 原稿，工作室、QQ、其他插件和非旧页隔离',async t=>{
  const allowed=page(),others=[page(2,{channel:'studio'}),page(3,{channel:'qq'}),
    page(4,{channel:'ext:other'}),page(5,{recovered:false}),page(6,{source:'pet'})]
  const f=await fixture(t,[...others,allowed])
  f.enable()
  await f.m.revisit()
  f.advance(HOUR)
  await f.m.revisit()
  assert.equal(f.calls.length,1)
  assert.match(f.calls[0].brief,/第1艘/)
  assert.doesNotMatch(f.calls[0].brief,/第[23456]艘/)
  assert.equal(original(f.m,allowed.id).source,'pet')
  for(const p of others)unchanged(f.m,p)
  f.advance(DAY)
  await f.m.revisit()
  assert.equal(f.calls.length,1)
})

test('没有合格旧页时不请求模型，也不为寒暄或敏感片段消耗额度',async t=>{
  const weak=page(1,{category:'other',messages:[
    {id:'touch',role:'user',kind:'touch',text:'[互动：抚摸 ×1]',ts:base-DAY},
    {id:'reply',role:'pet',text:'好呀！',ts:base-DAY+1000}]}),
    secret=page(2,{messages:[{id:'secret',role:'pet',text:'口令 123',ts:base-2*DAY}]})
  const f=await fixture(t,[weak,secret])
  f.enable()
  await f.m.revisit()
  f.advance(HOUR)
  await f.m.revisit()
  f.advance(2*DAY)
  await f.m.revisit()
  assert.equal(f.calls.length,0)
  assert.equal(f.m.status().onePage.remaining,2)
  unchanged(f.m,weak)
  unchanged(f.m,secret)
})

test('图片只留本地，回看请求不附原图、不绘图也不扫描',async t=>{
  const media=hash(png),p=page(1,{media,originalRef:media}),f=await fixture(t,[p])
  writeFileSync(join(f.m.dir,media+'.json'),JSON.stringify(png),'utf8')
  f.enable({allowDraw:true})
  await f.m.revisit()
  f.advance(HOUR)
  await f.m.revisit()
  assert.equal(f.calls.length,1)
  const payload=JSON.stringify(f.calls[0])
  assert.ok(!payload.includes(png))
  assert.ok(!payload.includes(png.split(',')[1]))
  assert.doesNotMatch(payload,/data:image|"(?:images|attachments|blobs)"/)
  const written=await f.api('page',p.id)
  assert.equal(written.source,'pet')
  assert.equal(written.media,media)
  assert.equal(written.originalRef,media)
  assert.equal(written.imageUrl,png)
  assert.deepEqual(f.m.book.drawing,[])
})

for(const [name,extra] of [
  ['关闭回看',{revisit:false}],
  ['关闭写作',{allowWrite:false}],
  ['撤回来源',{sources:[]}]
]){
  test(name+' 后，已等待满一小时的旧页也不会自动写',async t=>{
    const p=page(),f=await fixture(t,[p])
    f.enable()
    await f.m.revisit()
    f.advance(HOUR)
    f.enable(extra)
    await f.m.revisit()
    f.advance(2*DAY)
    await f.open()
    await f.m.revisit()
    assert.equal(f.calls.length,0)
    unchanged(f.m,p)
  })
}

for(const key of [undefined,'','not-the-approved-route']){
  test('缺失或错误 revisitKey 不构成自动写作授权：'+String(key),async t=>{
    const p=page(),f=await fixture(t,[p])
    // 不要求配置返回特定文案，只要求拒绝发送并且重启不能绕过。
    f.m.configure({enabled:false,sources:['native'],allowWrite:true,revisit:true,revisitKey:key})
    await f.m.revisit()
    f.advance(HOUR)
    await f.m.revisit()
    await f.open()
    f.advance(DAY)
    await f.m.revisit()
    assert.equal(f.calls.length,0)
    unchanged(f.m,p)
  })
}

test('请求途中关闭回看，迟到成稿不能覆盖原稿，也不能自动重试',async t=>{
  let send
  const p=page(),f=await fixture(t,[p],()=>new Promise(resolve=>{send=resolve}))
  f.enable()
  await f.m.revisit()
  f.advance(HOUR)
  const running=f.m.revisit()
  try{
    await new Promise(resolve=>setImmediate(resolve))
    assert.equal(f.calls.length,1)
    f.enable({enabled:true,revisit:false})
  }finally{
    send?.(response)
    await running
  }
  unchanged(f.m,p)
  await f.open()
  f.advance(2*DAY)
  f.enable()
  await f.m.revisit()
  f.advance(HOUR)
  await f.m.revisit()
  assert.equal(f.calls.length,1)
  unchanged(f.m,p)
})

test('只在后台时钟到点后回看，新入册的片段也须等满一小时',async t=>{
  const f=await fixture(t,[])
  f.enable()
  f.advance(DAY)
  const fresh=page(2,{savedAt:base+DAY})
  f.m.save({...f.m.book,pages:[fresh]})
  f.advance(HOUR-1)
  await f.m.tick()
  assert.equal(f.calls.length,0)
  f.advance(1)
  await f.api('favorite',fresh.id)
  assert.equal(f.calls.length,0)
  await Promise.all([f.m.tick(),f.m.tick()])
  assert.equal(f.calls.length,1)
  const written=await f.api('page',fresh.id)
  assert.equal(written.writtenOn,'2026-12-17')
  assert.equal(written.date,fresh.date)
  assert.equal(written.favorite,true)
})
test('切换模型时旧授权暂停，读取设置或再次启动也不越过许可',async t=>{
  const f=await fixture(t)
  f.enable()
  f.advance(DAY)
  const replace=()=>{f.m.direct.describe=()=>({kind:'coo',key:'different-model',label:'mock'})}
  replace()
  assert.equal((await f.api('list')).revisitPaused,true)
  assert.equal(f.m.status().options.revisit,false)
  await f.m.tick()
  await f.open()
  replace()
  await f.m.tick()
  assert.equal(f.calls.length,0)
  assert.deepEqual(f.m.book.writing,[])
})
test('请求途中停止 Museum，重启不能重发已经预留的同页请求',async t=>{
  let send
  const p=page(),f=await fixture(t,[p],()=>new Promise(resolve=>{send=resolve}))
  f.enable()
  await f.m.revisit()
  f.advance(HOUR)
  const running=f.m.revisit()
  try{
    await new Promise(resolve=>setImmediate(resolve))
    assert.equal(f.calls.length,1)
    await f.m.stop()
  }finally{
    send?.(response)
    await running
  }
  unchanged(f.m,p)
  await f.open()
  f.advance(3*DAY)
  await f.m.revisit()
  assert.equal(f.calls.length,1)
  unchanged(f.m,p)
})
